'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { openCount } from '@/app/g/[guild]/inbox/actions';
import { lockedCount, type PageGroup, type PageInfo } from '@/lib/pages';
import { CommunitySwitcher, type SwitcherCommunity } from './community-switcher';
import { useT } from './i18n';
import { useLive } from './live';
import { SettingsSearch } from './settings-search';
import { Glyph, LockIcon } from './ui';

export type NavStyle = 'groups' | 'active' | 'areas';

export interface SidebarProps {
  guildId: string;
  guildName: string;
  guildIcon: string | null;
  memberCount: number | null;
  groups: PageGroup[];
  off: string[];
  voted: boolean;
  voteUrl: string | null;
  others: SwitcherCommunity[];
  inboxCount: number | null;
  look: NavStyle;
}

const OPEN_KEY = 'mx-nav-open';

function readOpen(): string[] {
  try {
    const stored = JSON.parse(window.localStorage.getItem(OPEN_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry) => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function useOpenGroups(active: string): [Set<string>, (title: string) => void] {
  const [open, setOpen] = useState<Set<string>>(() => new Set([active]));
  const [seen, setSeen] = useState(active);
  if (seen !== active) {
    setSeen(active);
    setOpen((previous) => new Set([...previous, active]));
  }
  useEffect(() => {
    setOpen((previous) => new Set([...previous, ...readOpen()]));
  }, []);
  const toggle = (title: string) =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (!next.delete(title)) next.add(title);
      try {
        window.localStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  return [open, toggle];
}

export function Sidebar(props: SidebarProps) {
  const { groups, look } = props;
  const pathname = usePathname();
  const t = useT();
  const base = `/g/${props.guildId}`;
  const active =
    pathname === base ? 'overview' : (pathname.slice(base.length + 1).split('/')[0] ?? '');
  const activeGroup =
    groups.find((group) => group.pages.some((page) => page.key === active))?.title ?? '';
  const [inbox, setInbox] = useState(props.inboxCount);
  const [query, setQuery] = useState('');
  const [open, toggle] = useOpenGroups(activeGroup || (groups[1]?.title ?? ''));
  const [more, setMore] = useState<string[]>([]);
  const nav = useRef<HTMLElement>(null);
  const searching = query.trim().length >= 2;
  const off = new Set(props.off);

  useLive(['moderation'], () => {
    if (props.inboxCount === null) return;
    openCount(props.guildId)
      .then((result) => {
        if (result.ok && result.data !== undefined) setInbox(result.data);
      })
      .catch(() => {});
  });

  useEffect(() => {
    if (!active) return;
    nav.current
      ?.querySelector('.mx-nav-item[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const item = (page: PageInfo) => (
    <Link
      key={page.key}
      className={off.has(page.key) ? 'mx-nav-item mx-nav-off' : 'mx-nav-item'}
      href={page.key === 'overview' ? base : `${base}/${page.key}`}
      aria-current={page.key === active ? 'page' : undefined}
    >
      <Glyph d={page.icon} />
      <span className="mx-ellipsis" style={{ flex: 1, minWidth: 0 }}>
        {t(page.name)}
      </span>
      {page.key === 'inbox' && inbox ? (
        <span className="mx-nav-count">{t.count(inbox)}</span>
      ) : null}
      {page.locked && !props.voted ? <LockIcon label={t('Locked until you vote')} /> : null}
    </Link>
  );

  const section = (group: PageGroup) => {
    if (!group.title) return <div key="top">{group.pages.map(item)}</div>;
    if (look === 'groups') {
      const shown = open.has(group.title);
      return (
        <div key={group.title} className="mx-nav-section">
          <button
            type="button"
            className="mx-nav-group"
            aria-expanded={shown}
            onClick={() => toggle(group.title)}
          >
            {t(group.title)}
            {!shown && inbox && group.pages.some((page) => page.key === 'inbox') ? (
              <span className="mx-nav-count">{t.count(inbox)}</span>
            ) : null}
            <Chevron />
          </button>
          {shown ? group.pages.map(item) : null}
        </div>
      );
    }
    if (look === 'active') {
      const all = more.includes(group.title);
      const shown = group.pages.filter((page) => all || !off.has(page.key) || page.key === active);
      const hidden = group.pages.length - shown.length;
      return (
        <div key={group.title} className="mx-nav-section">
          <span className="mx-nav-title">{t(group.title)}</span>
          {shown.map(item)}
          {hidden > 0 ? (
            <button
              type="button"
              className="mx-nav-more"
              onClick={() => setMore((previous) => [...previous, group.title])}
            >
              {t('{n, plural, one {# more} other {# more}}', { n: hidden })}
            </button>
          ) : null}
        </div>
      );
    }
    return (
      <div
        key={group.title}
        className="mx-nav-section"
        data-area={group.title === activeGroup ? 'on' : 'off'}
      >
        <span className="mx-nav-title">{t(group.title)}</span>
        {group.pages.map(item)}
      </div>
    );
  };

  return (
    <nav ref={nav} className="mx-side-nav" data-look={look} aria-label={t('Dashboard')}>
      <CommunitySwitcher
        current={{
          id: props.guildId,
          name: props.guildName,
          iconUrl: props.guildIcon,
          members: props.memberCount,
        }}
        others={props.others}
      />
      <SettingsSearch
        base={base}
        pages={groups.flatMap((group) => group.pages)}
        query={query}
        setQuery={setQuery}
        voted={props.voted}
      />
      <div className="mx-nav-list" hidden={searching}>
        {groups.map(section)}
      </div>
      {!props.voted && props.voteUrl ? (
        <a className="mx-nav-vote" href={props.voteUrl} target="_blank" rel="noreferrer">
          <span>{t('Vote on fluxerlist')}</span>
          <span className="mx-sub">
            {t('Unlocks {count} modules for you', { count: lockedCount })}
          </span>
        </a>
      ) : null}
    </nav>
  );
}

export function AreaTabs({ groups, guildId }: { groups: PageGroup[]; guildId: string }) {
  const t = useT();
  const pathname = usePathname();
  const base = `/g/${guildId}`;
  const active =
    pathname === base ? 'overview' : (pathname.slice(base.length + 1).split('/')[0] ?? '');
  return (
    <nav className="mx-areas" aria-label={t('Areas')}>
      {groups.map((group) => {
        const first = group.pages[0];
        if (!first) return null;
        const here = group.pages.some((page) => page.key === active);
        return (
          <Link
            key={group.title || 'top'}
            className="mx-area"
            href={first.key === 'overview' ? base : `${base}/${first.key}`}
            aria-current={here ? 'true' : undefined}
          >
            {t(group.title || first.name)}
          </Link>
        );
      })}
    </nav>
  );
}

function Chevron() {
  return (
    <svg className="mx-nav-chevron" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M9 6l6 6-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
