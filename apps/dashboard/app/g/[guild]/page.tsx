import { canUndo, catalog, generalConfig } from '@maxwell/core';
import { levelsConfig } from '@maxwell/core/modules/levels';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BLUE, Chart, ORANGE } from '@/components/chart';
import { GuildIcon } from '@/components/community-switcher';
import { Figures, type Trend } from '@/components/figures';
import { PageHeader } from '@/components/module-shell';
import { Empty, Glyph, Panel } from '@/components/ui';
import { canSee, levelOf, requirePage, voteBlocked } from '@/lib/access';
import { db } from '@/lib/db';
import { botPermissions, inviteUrl, PERMISSION } from '@/lib/fluxer';
import type { Key, Translator } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { allPages } from '@/lib/pages';
import { people, personOf } from '@/lib/people';
import { changeText } from '@/lib/summary';
import { ago, clock, inSentence, since, waited } from '@/lib/time';
import { moduleName } from './audit/data';
import { RecentChanges } from './overview-changes';
import {
  type DayNumbers,
  dailyNumbers,
  inviteQuality,
  moduleOverview,
  waiting,
  weekNumbers,
} from './overview-data';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ guild: string }>;
}): Promise<Metadata> {
  const { guild } = await params;
  const access = await requirePage(guild, 'overview');
  const t = await getT();
  return { title: { absolute: `${t('Overview')} | ${access.guild.name}` } };
}

interface StatItem {
  label: string;
  value: string;
  raw: number;
  delta: number | null;
  percent?: boolean;
  goodWhenDown?: boolean;
  spark: number[];
}

interface AttentionItem {
  key: string;
  title: string;
  detail: string;
  icon: string;
  href: string;
}

function trendOf(item: StatItem, t: Translator): Trend | null {
  if (!item.delta) return null;
  const up = item.delta > 0;
  return {
    text: `${up ? '+' : ''}${t.count(item.delta)}${item.percent ? '%' : ''}`,
    up,
    good: item.goodWhenDown ? !up : up,
  };
}

function noteOf(item: StatItem, t: Translator): string | null {
  if (item.delta === null || (item.raw === 0 && item.delta === 0)) return null;
  return item.delta === 0 ? t('Same as last week') : t('vs last week');
}

const toggleable = new Set(catalog.filter((entry) => entry.toggleable).map((entry) => entry.key));

function memberCurve(days: DayNumbers[]): number[] {
  let total = 0;
  return days.map((day) => {
    total += day.joins - day.leaves;
    return total;
  });
}

function clip(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 3)}...` : flat;
}

const NEEDS: { name: Key; bit: bigint; modules: string[] }[] = [
  { name: 'Manage Roles', bit: PERMISSION.ManageRoles, modules: ['roles', 'welcome', 'levels'] },
  { name: 'Ban Members', bit: PERMISSION.BanMembers, modules: ['moderation', 'automod'] },
  { name: 'Kick Members', bit: PERMISSION.KickMembers, modules: ['moderation', 'automod'] },
  { name: 'Timeout Members', bit: PERMISSION.ModerateMembers, modules: ['moderation', 'automod'] },
  {
    name: 'Manage Channels',
    bit: PERMISSION.ManageChannels,
    modules: ['tickets', 'voice', 'moderation'],
  },
  { name: 'Manage Messages', bit: PERMISSION.ManageMessages, modules: ['automod', 'moderation'] },
  { name: 'View Audit Log', bit: PERMISSION.ViewAuditLog, modules: ['logs'] },
];

function quality(stayed: number, eligible: number): { pct: number; color: string } | null {
  if (eligible === 0) return null;
  const pct = Math.round((stayed / eligible) * 100);
  const color =
    pct >= 70 ? 'var(--mx-success)' : pct >= 50 ? 'var(--mx-warning)' : 'var(--mx-danger)';
  return { pct, color };
}

export default async function Overview({ params }: { params: Promise<{ guild: string }> }) {
  const { guild } = await params;
  const access = await requirePage(guild, 'overview');
  const t = await getT();
  const sees = (page: string) => canSee(access, page);
  const visibleModules = catalog
    .filter((definition) => access.admin || levelOf(access, definition.key) !== 'none')
    .map((definition) => definition.key);

  const [general, week, wait, modules, days, entries, invites, granted, levels] = await Promise.all(
    [
      db().modules.get(guild, 'general', generalConfig),
      weekNumbers(guild),
      waiting(guild),
      moduleOverview(guild),
      dailyNumbers(guild),
      db().audit.list(guild, { limit: 5, modules: access.admin ? undefined : visibleModules }),
      sees('invites') ? inviteQuality(guild, 5) : Promise.resolve([]),
      botPermissions(guild),
      db().modules.get(guild, 'levels', levelsConfig),
    ],
  );
  const timezone = general.timezone;
  const now = new Date();
  const nowIso = now.toISOString();
  const known = await people([
    ...entries.map((entry) => entry.actorId),
    ...invites.map((invite) => invite.inviterId),
  ]);
  const nameOf = (module: string) => t.raw(moduleName(module));

  const recent = days.slice(-15, -1);
  const stats: StatItem[] = [];
  if (access.guild.memberCount !== null) {
    stats.push({
      label: t('Members'),
      value: t.count(access.guild.memberCount),
      raw: access.guild.memberCount,
      delta: week.joins - week.leaves,
      spark: memberCurve(recent),
    });
  }
  if (week.messages !== null) {
    stats.push({
      label: t('Messages, 7 days'),
      value: t.count(week.messages),
      raw: week.messages,
      delta: week.messagesBefore
        ? Math.round(((week.messages - week.messagesBefore) / week.messagesBefore) * 100)
        : null,
      percent: true,
      spark: recent.map((day) => day.messages),
    });
  }
  stats.push({
    label: t('Joins, 7 days'),
    value: t.count(week.joins),
    raw: week.joins,
    delta: week.joins - week.joinsBefore,
    spark: recent.map((day) => day.joins),
  });
  if (week.cases !== null && week.casesBefore !== null && sees('moderation')) {
    stats.push({
      label: t('Cases, 7 days'),
      value: t.count(week.cases),
      raw: week.cases,
      delta: week.cases - week.casesBefore,
      goodWhenDown: true,
      spark: recent.map((day) => day.cases),
    });
  }
  if (week.hits !== null && week.hitsBefore !== null && sees('automod')) {
    stats.push({
      label: t('AutoMod hits, 7 days'),
      value: t.count(week.hits),
      raw: week.hits,
      delta: week.hits - week.hitsBefore,
      goodWhenDown: true,
      spark: recent.map((day) => day.hits),
    });
  }

  const href = (page: string) => `/g/${guild}/${page}`;
  const attention: AttentionItem[] = [];
  const needed = (module: string) =>
    (modules.get(module)?.enabled ?? false) &&
    sees(module) &&
    (module !== 'levels' || levels.rewards.length > 0);
  const missing =
    granted === null
      ? []
      : NEEDS.filter((need) => (granted & need.bit) === 0n)
          .map((need) => ({ ...need, modules: need.modules.filter(needed) }))
          .filter((need) => need.modules.length > 0);
  if (missing.length > 0) {
    const modules = [...new Set(missing.flatMap((need) => need.modules))].map(nameOf);
    const names = t.list(missing.map((need) => t(need.name)));
    attention.push({
      key: 'permissions',
      title:
        missing.length <= 2
          ? t('Maxwell is missing {names}', { names })
          : t('Maxwell is missing {count} permissions', { count: missing.length }),
      detail:
        missing.length <= 2
          ? t('Needed for {modules}', { modules: t.list(modules) })
          : t('{names}, needed for {modules}', { names, modules: t.list(modules) }),
      icon: 'general',
      href: inviteUrl(guild) ?? href('general'),
    });
  }
  if (wait.flags.count > 0 && sees('moderation')) {
    attention.push({
      key: 'flags',
      title: t(
        '{n, plural, one {# escalation waiting for review} other {# escalations waiting for review}}',
        { n: wait.flags.count },
      ),
      detail: wait.flags.oldest
        ? t('Oldest flagged {when}', {
            when: since(t, Date.parse(nowIso) - wait.flags.oldest.getTime()),
          })
        : t('Flagged by the escalation ladder'),
      icon: 'moderation',
      href: href('moderation'),
    });
  }
  if (sees('automod') && (wait.held.count > 0 || wait.lockdown)) {
    const parts: string[] = [];
    if (wait.lockdown) {
      parts.push(
        wait.lockdown.endsAt
          ? t('Lockdown on until {time}', { time: clock(wait.lockdown.endsAt, timezone) })
          : t('Lockdown on with no end set'),
      );
    }
    if (wait.held.count > 0 && wait.held.oldest) {
      const longest = waited(t, wait.held.oldest.toISOString(), nowIso);
      parts.push(
        parts.length > 0
          ? t('longest wait {span}', { span: longest })
          : t('Longest wait {span}', { span: longest }),
      );
    }
    attention.push({
      key: 'gate',
      title:
        wait.held.count > 0
          ? t('{n, plural, one {# person held at the gate} other {# people held at the gate}}', {
              n: wait.held.count,
            })
          : t('Lockdown is on'),
      detail: parts.join(', ') || t('Raid shield'),
      icon: 'automod',
      href: href('automod'),
    });
  }
  if (wait.tickets.count > 0 && sees('tickets')) {
    const oldest = wait.tickets.oldest
      ? t('Oldest open for {span}', { span: waited(t, wait.tickets.oldest.toISOString(), nowIso) })
      : t('Waiting for staff');
    attention.push({
      key: 'tickets',
      title: t('{n, plural, one {# open ticket} other {# open tickets}}', {
        n: wait.tickets.count,
      }),
      detail:
        wait.tickets.unclaimed > 0
          ? t('{oldest}, {count} unclaimed', { oldest, count: wait.tickets.unclaimed })
          : oldest,
      icon: 'tickets',
      href: href('tickets'),
    });
  }
  if (sees('forms')) {
    for (const form of wait.forms) {
      attention.push({
        key: `form-${form.name}`,
        title: t('{n, plural, one {# answer to {form}} other {# answers to {form}}}', {
          n: form.count,
          form: form.name,
        }),
        detail: t('Newest {when}', {
          when: inSentence(t, ago(t, form.newest.toISOString(), nowIso, timezone)),
        }),
        icon: 'forms',
        href: href('forms'),
      });
    }
  }
  for (const job of wait.failing) {
    if (!sees(job.module)) continue;
    attention.push({
      key: `job-${job.module}`,
      title: t(
        '{n, plural, one {A {module} task keeps failing} other {# {module} tasks keep failing}}',
        { n: job.count, module: nameOf(job.module) },
      ),
      detail: clip(job.error),
      icon: job.module,
      href: href(job.module),
    });
  }

  const unfinished = allPages.filter(
    (page) =>
      page.module === page.key &&
      levelOf(access, page.key) === 'edit' &&
      !voteBlocked(access, page.key) &&
      modules.get(page.key)?.gap,
  );
  const lone = unfinished.length === 1 ? unfinished[0] : null;
  if (unfinished.length > 0) {
    attention.push({
      key: 'setup',
      title: t(
        '{n, plural, one {# module is on but not set up} other {# modules are on but not set up}}',
        { n: unfinished.length },
      ),
      detail: t.list(unfinished.map((page) => t(page.name))),
      icon: 'modules',
      href: href(lone ? lone.key : 'modules'),
    });
  }

  const changes = entries.map((entry) => {
    const actor = entry.actorId ? personOf(known, entry.actorId) : null;
    return {
      id: String(entry.id),
      actorId: entry.actorId ? String(entry.actorId) : null,
      actorName: actor ? actor.name : 'Maxwell',
      actorAvatar: actor ? actor.avatar : '/mascot/neutral.svg',
      summary: changeText(t, entry.summary),
      createdAt: entry.createdAt.toISOString(),
      undone: entry.undoneAt !== null,
      undoable:
        canUndo(entry, now.getTime()) && (access.admin || levelOf(access, entry.module) === 'edit'),
    };
  });

  const switchable = allPages.filter(
    (page) => page.module === page.key && toggleable.has(page.key) && sees(page.key),
  );
  const running = switchable.filter((page) => modules.get(page.key)?.enabled).length;
  if (access.admin && running < 5) {
    attention.push({
      key: 'modules',
      title: t('{on} of {total} modules are on', { on: running, total: switchable.length }),
      detail: t('Welcome, Logs and AutoMod are a good start.'),
      icon: 'modules',
      href: href('modules'),
    });
  }

  const showInvites = sees('invites') && invites.length > 0;
  const showChanges = changes.length > 0;
  const talked = days.some((day) => day.messages > 0);
  const moved = days.slice(-14).some((day) => day.joins > 0 || day.leaves > 0);
  const times = days.map((day) => day.day);
  const fortnight = days.slice(-14);
  const flow = moved ? (
    <Panel title={t('Joins and leaves, 14 days')} span={12} id="overview-flow">
      <Chart
        label={t('Joins and leaves, 14 days')}
        kind="grouped"
        height={talked ? 170 : 240}
        times={fortnight.map((day) => day.day)}
        series={[
          { name: t('Joins'), color: BLUE, values: fortnight.map((day) => day.joins) },
          { name: t('Leaves'), color: ORANGE, values: fortnight.map((day) => day.leaves) },
        ]}
      />
    </Panel>
  ) : null;

  return (
    <>
      <PageHeader
        title={access.guild.name}
        page="overview"
        mark={
          <GuildIcon
            community={{ id: guild, name: access.guild.name, iconUrl: access.guild.iconUrl }}
            size={40}
          />
        }
      />

      <Figures
        label={t('Key numbers')}
        items={stats.map((item) => ({
          label: item.label,
          value: item.value,
          trend: trendOf(item, t),
          note: noteOf(item, t),
          spark: item.spark,
        }))}
      />

      <div className={talked || moved || showInvites ? 'mx-overview' : undefined}>
        {talked || moved || showInvites ? (
          <div>
            {talked ? (
              <Panel
                title={t('Messages, 30 days')}
                span={12}
                id="overview-activity"
                actions={
                  sees('insights') ? (
                    <Link className="mx-btn mx-btn-ghost" href={href('insights')}>
                      {t('Insights')}
                    </Link>
                  ) : null
                }
              >
                <Chart
                  label={t('Messages, 30 days')}
                  kind="bars"
                  height={250}
                  times={times}
                  series={[
                    { name: t('Messages'), color: BLUE, values: days.map((day) => day.messages) },
                  ]}
                />
              </Panel>
            ) : (
              flow
            )}
            {(talked && flow) || showInvites ? (
              <div className="mx-overview-pair">
                {talked ? flow : null}
                {showInvites ? (
                  <Panel
                    title={t('Invites that keep people')}
                    span={12}
                    id="overview-invites"
                    actions={
                      <Link className="mx-btn mx-btn-ghost" href={href('invites')}>
                        {t('All invites')}
                      </Link>
                    }
                  >
                    <div className="mx-scroll">
                      <table className="mx-table">
                        <thead>
                          <tr>
                            <th scope="col">{t('Invite code')}</th>
                            <th scope="col">{t('Joined')}</th>
                            <th scope="col">{t('Stayed 7 days')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invites.map((invite) => {
                            const score = quality(invite.stayed7, invite.eligible7);
                            const owner = invite.vanity
                              ? t('vanity')
                              : invite.inviterId
                                ? personOf(known, invite.inviterId).name
                                : null;
                            return (
                              <tr key={invite.code}>
                                <td>
                                  <span className="mx-mono">{invite.code}</span>
                                  {owner ? <span className="mx-sub"> {owner}</span> : null}
                                </td>
                                <td>{t.count(invite.joins)}</td>
                                <td>
                                  {score ? (
                                    <div className="mx-inline" style={{ flexWrap: 'nowrap' }}>
                                      <div className="mx-bar" style={{ flex: 1, minWidth: 60 }}>
                                        <span
                                          style={{
                                            width: `${score.pct}%`,
                                            background: score.color,
                                          }}
                                        />
                                      </div>
                                      <span style={{ width: 36, textAlign: 'right' }}>
                                        {score.pct}%
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="mx-sub">{t('Too new')}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="mx-overview-lists">
          <Panel
            title={t('Needs attention')}
            span={12}
            id="overview-attention"
            actions={
              attention.length > 0 ? (
                <span className="mx-nav-count">{t.count(attention.length)}</span>
              ) : null
            }
          >
            {attention.length === 0 ? (
              <Empty mood="happy">{t('Nothing needs you right now.')}</Empty>
            ) : null}
            {attention.map((item) => (
              <Link key={item.key} className="mx-todo" href={item.href}>
                <span className="mx-todo-icon">
                  <Glyph name={item.icon} size={22} />
                </span>
                <span className="mx-row-main">
                  <span className="mx-row-title">{item.title}</span>
                  <span className="mx-sub">{item.detail}</span>
                </span>
                <svg
                  className="mx-todo-go"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M9 6l6 6-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            ))}
          </Panel>

          {showChanges ? (
            <RecentChanges rows={changes} now={nowIso} auditLink={sees('audit')} span={12} />
          ) : null}
        </div>
      </div>
    </>
  );
}
