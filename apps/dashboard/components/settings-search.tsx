'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Translator } from '@/lib/i18n';
import type { PageInfo } from '@/lib/pages';
import settings from '@/lib/settings-index.json';
import { useT } from './i18n';
import { Glyph, LockIcon } from './ui';

interface Hit {
  page: PageInfo;
  label: string | null;
  text: string;
  score: number;
}

const LIMIT = 40;
const FIND_TIMEOUT = 5_000;
const SETTLE = 250;

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function score(query: string, candidates: string[]): number {
  let best = 0;
  for (const candidate of candidates) {
    const folded = fold(candidate);
    if (folded === query) return 4;
    if (folded.startsWith(query)) best = Math.max(best, 3);
    else if (folded.includes(` ${query}`)) best = Math.max(best, 2);
    else if (folded.includes(query)) best = Math.max(best, 1);
  }
  return best;
}

function search(t: Translator, pages: PageInfo[], current: string, input: string): Hit[] {
  const query = fold(input.trim());
  if (query.length < 2) return [];
  const byKey = new Map(pages.map((page) => [page.key, page]));
  const hits: Hit[] = [];
  for (const page of pages) {
    const name = t(page.name);
    const value = score(query, [name, page.name]);
    if (value > 0) hits.push({ page, label: null, text: name, score: value + 1 });
  }
  for (const entry of settings) {
    const page = byKey.get(entry.page);
    if (!page) continue;
    const text = t.raw(entry.label);
    const value = score(query, t.lang === 'en' ? [text] : [text, entry.label]);
    if (value > 0) {
      hits.push({ page, label: entry.label, text, score: value + (page.key === current ? 1 : 0) });
    }
  }
  const here = (hit: Hit) => (hit.page.key === current ? 1 : 0);
  return hits.sort((a, b) => b.score - a.score || here(b) - here(a)).slice(0, LIMIT);
}

function locate(root: Element, text: string): HTMLElement | null {
  const wanted = text.trim();
  let found: HTMLElement | null = null;
  for (const element of root.querySelectorAll<HTMLElement>('h2, span, button, label, legend')) {
    if (element.textContent?.trim() !== wanted) continue;
    if (element.offsetParent === null) continue;
    found = element;
    break;
  }
  if (!found) return null;
  return (
    found.closest<HTMLElement>('.mx-field, .mx-toggle-row, .mx-row') ??
    found.closest<HTMLElement>('.mx-panel') ??
    found
  );
}

function reveal(text: string): () => void {
  const root = document.querySelector('main');
  if (!root) return () => {};
  let observer: MutationObserver | null = null;
  const show = () => {
    const target = locate(root, text);
    if (!target) return false;
    observer?.disconnect();
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.classList.remove('mx-found');
    void target.offsetWidth;
    target.classList.add('mx-found');
    window.setTimeout(() => target.classList.remove('mx-found'), 2_400);
    return true;
  };
  let stopped = false;
  const tabs = () => [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
  const search = async () => {
    const until = Date.now() + FIND_TIMEOUT;
    do {
      await pause(SETTLE);
      if (stopped || show()) return;
    } while (tabs().length === 0 && Date.now() < until);
    const first = tabs().find((tab) => tab.getAttribute('aria-selected') === 'true');
    for (const tab of tabs()) {
      if (tab === first) continue;
      tab.click();
      await pause(SETTLE);
      if (stopped || show()) return;
    }
    first?.click();
  };
  if (show()) return () => {};
  observer = new MutationObserver(() => {
    show();
  });
  observer.observe(root, { childList: true, subtree: true });
  void search();
  const timer = window.setTimeout(() => observer?.disconnect(), FIND_TIMEOUT);
  return () => {
    stopped = true;
    observer?.disconnect();
    window.clearTimeout(timer);
  };
}

export function useSettingFinder(): (text: string, href: string) => void {
  const pathname = usePathname();
  const router = useRouter();
  const [wanted, setWanted] = useState<{ text: string; path: string } | null>(null);

  useEffect(() => {
    if (!wanted || wanted.path !== pathname) return;
    return reveal(wanted.text);
  }, [pathname, wanted]);

  return (text, href) => {
    setWanted(text ? { text, path: href } : null);
    if (href !== pathname) router.push(href);
  };
}

export function SearchField({
  query,
  setQuery,
}: {
  query: string;
  setQuery: (next: string) => void;
}) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="mx-search">
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        ref={input}
        type="search"
        className="mx-input mx-nav-search"
        placeholder={t('Search settings')}
        aria-label={t('Search settings')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setQuery('');
          if (event.key === 'Enter') {
            event.preventDefault();
            document.querySelector<HTMLElement>('[data-search-hit]')?.click();
          }
        }}
      />
    </div>
  );
}

export function SearchHits({
  base,
  pages,
  query,
  clear,
  find,
  voted,
}: {
  base: string;
  pages: PageInfo[];
  query: string;
  clear: () => void;
  find: (text: string, href: string) => void;
  voted: boolean;
}) {
  const t = useT();
  const pathname = usePathname();
  const current = pathname.slice(base.length + 1).split('/')[0] ?? '';
  const hits = useMemo(() => search(t, pages, current, query), [t, pages, current, query]);

  const href = (page: PageInfo) => (page.key === 'overview' ? base : `${base}/${page.key}`);
  if (hits.length === 0)
    return <span className="mx-sub mx-nav-empty">{t('No settings found.')}</span>;
  return hits.map((hit) => (
    <Link
      key={`${hit.page.key}:${hit.label ?? ''}`}
      data-search-hit
      className="mx-nav-item"
      href={href(hit.page)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        clear();
        find(hit.label ? hit.text : '', href(hit.page));
      }}
    >
      <Glyph name={hit.page.icon} />
      <span className="mx-nav-hit">
        <span>{hit.text}</span>
        {hit.label ? <span className="mx-sub">{t(hit.page.name)}</span> : null}
      </span>
      {hit.page.locked && !voted ? <LockIcon label={t('Locked until you vote')} /> : null}
    </Link>
  ));
}
