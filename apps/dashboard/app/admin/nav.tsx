'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useT } from '@/components/i18n';
import { ModuleIcon } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { POLE_COLOR, type Pole, pageByKey } from '@/lib/pages';

const REFRESH = 30_000;

const pages: { href: string; name: Key; icon: string; pole: Pole }[] = [
  { href: '/admin', name: 'Overview', icon: 'overview', pole: 'neutral' },
  { href: '/admin/servers', name: 'Servers', icon: 'members', pole: 'north' },
  { href: '/admin/commands', name: 'Commands', icon: 'commands', pole: 'south' },
  { href: '/admin/errors', name: 'Errors', icon: 'automod', pole: 'north' },
  { href: '/admin/system', name: 'System', icon: 'insights', pole: 'south' },
  { href: '/shield/review', name: 'Shield disputes', icon: 'moderation', pole: 'neutral' },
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
    <nav className="mx-side-nav mx-admin-nav" aria-label={t('Admin')}>
      {pages.map((page) => {
        const current =
          page.href === '/admin' ? pathname === page.href : pathname.startsWith(page.href);
        return (
          <Link
            key={page.href}
            className="mx-nav-item"
            style={{ '--pole': POLE_COLOR[page.pole] } as React.CSSProperties}
            href={
              range && page.href.startsWith('/admin') ? `${page.href}?range=${range}` : page.href
            }
            aria-current={current ? 'page' : undefined}
          >
            <ModuleIcon d={pageByKey(page.icon)?.icon ?? ''} fill="var(--pole)" size={22} />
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
