import type { Metadata } from 'next';
import { TopBar } from '@/components/top-bar';
import { getT } from '@/lib/i18n/server';
import { reader } from '@/lib/metrics';
import { requireOperator } from '@/lib/operator';
import { AdminNav } from './nav';
import './admin.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: { default: t('Admin'), template: `%s | ${t('Admin')}` } };
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOperator('/admin');
  const problems = await reader().openProblems();
  return (
    <>
      <TopBar user={{ name: user.displayName, avatarUrl: user.avatarUrl }} operator />
      <div className="mx-app">
        <div className="mx-side-slot">
          <AdminNav problems={problems} />
        </div>
        <main className="mx-main mx-admin">{children}</main>
      </div>
    </>
  );
}
