import { generalConfig, type Language } from '@maxwell/core';
import type { Metadata } from 'next';
import { GuildProvider } from '@/components/guild';
import { LiveProvider } from '@/components/live';
import { Shell } from '@/components/shell';
import { Sidebar } from '@/components/sidebar';
import { canSee, requireGuild } from '@/lib/access';
import { communities } from '@/lib/communities';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { guildChannels, guildEmojis, guildRoles } from '@/lib/fluxer';
import { isOperator } from '@/lib/operator';
import { pageGroups } from '@/lib/pages';
import { inboxCounts } from './inbox/data';
import { moduleOverview } from './overview-data';

const botLocales: Record<Language, string> = { en: 'en-US', de: 'de-DE', es: 'es-ES' };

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
        locale: botLocales[general.language],
        timezone: general.timezone,
        timezones: Intl.supportedValuesOf('timeZone'),
      }}
    >
      <LiveProvider guildId={guildId}>
        <Shell
          user={{ name: access.user.displayName, avatarUrl: access.user.avatarUrl }}
          operator={isOperator(access.user.id)}
          nav={
            <Sidebar
              guildId={guildId}
              guildName={access.guild.name}
              guildIcon={access.guild.iconUrl}
              memberCount={access.guild.memberCount}
              groups={groups}
              off={off}
              voted={access.voted}
              voteUrl={voteUrl}
              others={others}
              inboxCount={inbox ? inbox.open + inbox.claimed : null}
            />
          }
        >
          {children}
        </Shell>
      </LiveProvider>
    </GuildProvider>
  );
}
