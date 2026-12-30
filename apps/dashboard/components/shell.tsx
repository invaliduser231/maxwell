import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountMenu } from './account-menu';
import { Drawer, DrawerButton, DrawerProvider } from './drawer';
import { TopBar } from './top-bar';
import { Logo } from './ui';

export function Shell({
  user,
  operator,
  nav,
  mainClass,
  children,
}: {
  user: { name: string; avatarUrl: string };
  operator: boolean;
  nav: ReactNode;
  mainClass?: string;
  children: ReactNode;
}) {
  return (
    <DrawerProvider>
      <TopBar user={user} operator={operator} menu={<DrawerButton />} />
      <div className="mx-app mx-shell">
        <Drawer>
          <aside className="mx-side">
            <Link className="mx-wordmark mx-side-brand" href="/communities">
              <Logo size={30} />
              <span>Maxwell</span>
            </Link>
            {nav}
            <div className="mx-side-account">
              <AccountMenu user={user} operator={operator} />
            </div>
          </aside>
        </Drawer>
        <main className={mainClass ? `mx-main ${mainClass}` : 'mx-main'}>{children}</main>
      </div>
    </DrawerProvider>
  );
}
