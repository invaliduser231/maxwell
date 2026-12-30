import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountMenu } from './account-menu';
import { Logo } from './ui';

export function TopBar({
  user,
  operator = false,
  overlay = false,
  menu,
  children,
}: {
  user?: { name: string; avatarUrl: string } | null;
  operator?: boolean;
  overlay?: boolean;
  menu?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header
      className="mx-between mx-topbar"
      style={{
        gap: 12,
        ...(overlay ? { position: 'absolute', left: 0, right: 0, zIndex: 2 } : {}),
      }}
    >
      <div className="mx-topbar-start">
        {menu}
        <Link className="mx-wordmark" href={user ? '/communities' : '/'}>
          <Logo />
          <span>Maxwell</span>
        </Link>
      </div>
      {children}
      <AccountMenu user={user ?? null} operator={operator} />
    </header>
  );
}
