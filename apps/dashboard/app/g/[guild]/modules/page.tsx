import { catalog } from '@maxwell/core';
import { PageHeader } from '@/components/module-shell';
import { canSee, levelOf, requirePage, voteBlocked } from '@/lib/access';
import { getT, titled } from '@/lib/i18n/server';
import { pageGroups } from '@/lib/pages';
import { moduleOverview } from '../overview-data';
import { ModuleList, type TileGroup } from '../overview-modules';

export const generateMetadata = titled('Modules');

export default async function ModulesPage({ params }: { params: Promise<{ guild: string }> }) {
  const { guild } = await params;
  const access = await requirePage(guild, 'modules');
  const [t, modules] = await Promise.all([getT(), moduleOverview(guild)]);
  const toggleable = new Set(catalog.filter((entry) => entry.toggleable).map((entry) => entry.key));
  const groups: TileGroup[] = pageGroups
    .map((group) => ({
      title: group.title ? t(group.title) : '',
      tiles: group.pages
        .filter((page) => page.module === page.key && toggleable.has(page.key))
        .filter((page) => canSee(access, page.key))
        .map((page) => ({
          key: page.key,
          name: t(page.name),
          icon: page.icon,
          enabled: modules.get(page.key)?.enabled ?? false,
          gap: modules.get(page.key)?.gap ?? null,
          editable: levelOf(access, page.key) === 'edit',
          locked: voteBlocked(access, page.key),
        })),
    }))
    .filter((group) => group.tiles.length > 0);

  return (
    <>
      <PageHeader title={t('Modules')} page="modules" />
      <ModuleList groups={groups} />
    </>
  );
}
