'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useT } from '@/components/i18n';
import { Glyph } from '@/components/ui';
import type { Key } from '@/lib/i18n';

const REFRESH = 30_000;

const pages: { href: string; name: Key; icon: string }[] = [
  { href: '/admin', name: 'Overview', icon: 'overview' },
  { href: '/admin/servers', name: 'Servers', icon: 'members' },
  { href: '/admin/commands', name: 'Commands', icon: 'commands' },
  { href: '/admin/errors', name: 'Errors', icon: 'automod' },
  { href: '/admin/system', name: 'System', icon: 'insights' },
  { href: '/shield/review', name: 'Shield disputes', icon: 'moderation' },
];

export function AdminNav({ problems }: { problems: number }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const range = useSearchParams().get('range');

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, REFRESH);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <nav className="mx-side-list" aria-label={t('Admin')}>
      {pages.map((page) => {
        const current =
          page.href === '/admin' ? pathname === page.href : pathname.startsWith(page.href);
        return (
          <Link
            key={page.href}
            className="mx-nav-item"
            href={
              range && page.href.startsWith('/admin') ? `${page.href}?range=${range}` : page.href
            }
            aria-current={current ? 'page' : undefined}
          >
            <Glyph name={page.icon} />
            <span style={{ flex: 1, minWidth: 0 }}>{t(page.name)}</span>
            {page.href === '/admin/errors' && problems > 0 ? (
              <span className="mx-nav-count">{t.count(problems)}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
