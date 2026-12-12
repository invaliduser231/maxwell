import { rolesConfig } from '@maxwell/core/modules/roles';
import { RolesStore } from '@maxwell/core/stores/roles';
import { ModuleShell } from '@/components/module-shell';
import { db } from '@/lib/db';
import { getT, titled } from '@/lib/i18n/server';
import { loadModule } from '@/lib/module';
import { people, personOf } from '@/lib/people';
import { ago } from '@/lib/time';
import { type Kept, type Posted, RolesForm } from './roles-form';

export const generateMetadata = titled('Roles');

export default async function RolesPage({ params }: { params: Promise<{ guild: string }> }) {
  const { guild } = await params;
  const loaded = await loadModule(guild, 'roles', rolesConfig);
  const store = new RolesStore(db().sql);
  const timeRoleIds = [...new Set(loaded.config.timeRoles.map((step) => step.roleId))];
  const activityRoleIds = loaded.config.activityRoles.map((rule) => rule.roleId);

  const [messages, sections, counts, granted, sticky, t] = await Promise.all([
    store.menuMessages(guild),
    store.menuSections(guild),
    Promise.all(timeRoleIds.map((roleId) => store.timeGrantedCount(guild, roleId))),
    Promise.all(activityRoleIds.map((roleId) => store.activityGranted(guild, roleId))),
    store.stickyMembers(guild, 8),
    getT(),
  ]);

  const profiles = await people(sticky.map((member) => member.userId));
  const now = Date.now();

  const posted: Posted[] = [
    ...messages.map((message) => ({ menuId: message.menuId, channelId: message.channelId })),
    ...sections
      .filter((menuId) => !messages.some((message) => message.menuId === menuId))
      .map((menuId) => ({ menuId, channelId: '', section: true })),
  ];
  const holders = Object.fromEntries(timeRoleIds.map((id, index) => [id, counts[index] ?? 0]));
  const active = Object.fromEntries(
    activityRoleIds.map((id, index) => [id, granted[index]?.length ?? 0]),
  );
  const kept: Kept[] = sticky.map((member) => ({
    userId: member.userId,
    name: personOf(profiles, member.userId).name,
    avatarUrl: personOf(profiles, member.userId).avatar,
    roleIds: member.stickyRoleIds.map(String),
    left: member.leftAt ? ago(t, member.leftAt, now) : '',
  }));

  return (
    <ModuleShell {...loaded.shell}>
      <RolesForm posted={posted} holders={holders} active={active} kept={kept} />
    </ModuleShell>
  );
}
