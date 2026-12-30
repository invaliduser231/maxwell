import { generalConfig } from '@maxwell/core';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Drawer, DrawerButton, DrawerProvider } from '@/components/drawer';
import { GuildProvider } from '@/components/guild';
import { LiveProvider } from '@/components/live';
import { AreaTabs, type NavStyle, Sidebar } from '@/components/sidebar';
import { TopBar } from '@/components/top-bar';
import { canSee, requireGuild } from '@/lib/access';
import { communities } from '@/lib/communities';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { guildChannels, guildEmojis, guildRoles } from '@/lib/fluxer';
import { isOperator } from '@/lib/operator';
import { pageGroups } from '@/lib/pages';
import { inboxCounts } from './inbox/data';
import { moduleOverview } from './overview-data';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ guild: string }>;
}): Promise<Metadata> {
  const { guild } = await params;
  const access = await requireGuild(guild);
  return { title: { default: access.guild.name, template: `%s | ${access.guild.name}` } };
}

export default async function GuildLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ guild: string }>;
}) {
  const { guild: guildId } = await params;
  const access = await requireGuild(guildId);
  const [channels, roles, emojis, general, all, modules] = await Promise.all([
    guildChannels(guildId).catch(() => []),
    guildRoles(guildId).catch(() => []),
    guildEmojis(guildId).catch(() => []),
    db().modules.get(guildId, 'general', generalConfig),
    communities(access.user),
    moduleOverview(guildId),
  ]);
  const others = all
    .filter((entry) => entry.id !== guildId)
    .map(({ id, name, iconUrl, members, invite }) => ({ id, name, iconUrl, members, invite }));
  const groups = pageGroups
    .map((group) => ({ ...group, pages: group.pages.filter((page) => canSee(access, page.key)) }))
    .filter((group) => group.pages.length > 0);
  const off = groups.flatMap((group) =>
    group.pages
      .filter((page) => page.module === page.key && modules.get(page.key)?.enabled === false)
      .map((page) => page.key),
  );
  const chosen = (await cookies()).get('mx_nav')?.value;
  const look: NavStyle = chosen === 'active' || chosen === 'areas' ? chosen : 'groups';
  const voteUrl = env().VOTE_URL ?? null;
  const inbox = canSee(access, 'inbox')
    ? await inboxCounts(guildId, access.user.id).catch(() => null)
    : null;

  return (
    <GuildProvider
      value={{
        guildId,
        guildName: access.guild.name,
        channels,
        roles,
        emojis,
        voted: access.voted,
        admin: access.admin,
        userId: access.user.id,
        voteUrl,
        timezone: general.timezone,
        timezones: Intl.supportedValuesOf('timeZone'),
      }}
    >
      <LiveProvider guildId={guildId}>
        <DrawerProvider>
          <TopBar
            user={{ name: access.user.displayName, avatarUrl: access.user.avatarUrl }}
            operator={isOperator(access.user.id)}
            menu={<DrawerButton />}
          >
            {look === 'areas' ? <AreaTabs groups={groups} guildId={guildId} /> : null}
          </TopBar>
          <div className="mx-app">
            <Drawer>
              <Sidebar
                guildId={guildId}
                guildName={access.guild.name}
                guildIcon={access.guild.iconUrl}
                memberCount={access.guild.memberCount}
                groups={groups}
                voted={access.voted}
                voteUrl={voteUrl}
                others={others}
                inboxCount={inbox ? inbox.open + inbox.claimed : null}
                off={off}
                look={look}
              />
            </Drawer>
            <main className="mx-main">{children}</main>
          </div>
        </DrawerProvider>
      </LiveProvider>
    </GuildProvider>
  );
}
