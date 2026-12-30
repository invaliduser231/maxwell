import { RetentionStore } from '@maxwell/core';
import general from '@maxwell/core/modules/general';
import { AfkStore } from '@maxwell/core/stores/afk';
import { MetricsStore } from '@maxwell/core/stores/metrics';
import { defineBotModule } from '../../runtime/module.js';
import { Confirmations } from '../moderation/confirm.js';
import { AfkTracker, afkCommand } from './afk.js';
import { generalCommands } from './commands.js';
import { greet } from './onboarding.js';
import { privacyCommands } from './privacy.js';

const VOTE_SYNC_MS = 60 * 60_000;
const STATS_CHECK_MS = 60 * 60_000;
const STATS_REPEAT_MS = 12 * 60 * 60_000;
const DAY = 86_400_000;

function retentionAt(at: number): { runAt: Date; dedupeKey: string } {
  return { runAt: new Date(at), dedupeKey: `general.retention:${Math.floor(at / DAY)}` };
}

export default defineBotModule({
  definition: general,
  commands: generalCommands,
  setup(ctx) {
    const { services } = ctx;
    const { platform, guilds, listing, log, votes, metrics } = services;

    const afk = new AfkTracker(services, new AfkStore(services.sql));
    const confirmations = new Confirmations();
    ctx.on('reaction', (reaction) => void confirmations.handle(reaction), { always: true });
    ctx.onShutdown(() => confirmations.stop());
    ctx.on('message', (message) => afk.onMessage(message), { always: true });
    ctx.privacy({
      export: async (guildId, userId) => {
        const [entry] = await new AfkStore(services.sql).get(guildId, [userId]);
        return entry ? { afk: { reason: entry.reason, since: entry.since.toISOString() } } : null;
      },
      forget: (guildId, userId) => afk.forget(guildId, userId),
    });

    ctx.on('ready', () => platform.setStatus('Mention me for help'), { always: true });
    const joined = async (guildId: string) => {
      const fresh = await guilds.joined(guildId);
      if (fresh) metrics.guild('joined');
      return fresh;
    };
    ctx.on('guildAvailable', (guild) => joined(guild.id).then(() => undefined), { always: true });
    ctx.on(
      'guildJoin',
      async (guild) => {
        log.info({ guild: guild.id, name: guild.name }, 'joined guild');
        if (await joined(guild.id)) await greet(services, guild);
      },
      { always: true },
    );
    ctx.on(
      'guildLeave',
      async (guildId) => {
        log.info({ guild: guildId }, 'left guild');
        await guilds.left(guildId);
        metrics.guild('lost');
      },
      { always: true },
    );

    ctx.job('votes.sync', async () => {
      const added = await votes.sync();
      if (added) log.info({ added }, 'new voters');
      await ctx.schedule('votes.sync', {
        runAt: new Date(Date.now() + VOTE_SYNC_MS),
        dedupeKey: 'general.votes.sync',
      });
    });
    let posted = { count: -1, at: 0 };
    ctx.job('listing.stats', async () => {
      const count = platform.guildRefs().length;
      const due = count !== posted.count || Date.now() - posted.at > STATS_REPEAT_MS;
      try {
        if (listing && count > 0 && due) {
          await listing.postServerCount(count);
          posted = { count, at: Date.now() };
        }
      } catch (error) {
        log.warn({ err: error }, 'server count not sent to fluxerlist');
      } finally {
        await ctx.schedule('listing.stats', {
          runAt: new Date(Date.now() + STATS_CHECK_MS),
          dedupeKey: 'general.listing.stats',
        });
      }
    });
    const retention = new RetentionStore(services.sql);
    ctx.job('retention', async () => {
      const now = Date.now();
      try {
        const removed = await retention.run(now);
        if (Object.values(removed).some((count) => count > 0))
          log.info(removed, 'old data removed');
        await new MetricsStore(services.sql).prune(now);
      } finally {
        await ctx.schedule('retention', retentionAt(now + DAY));
      }
    });

    ctx.on(
      'ready',
      async () => {
        await ctx.schedule('votes.sync', { dedupeKey: 'general.votes.sync' });
        if (listing) {
          await ctx.schedule('listing.stats', {
            runAt: new Date(Date.now() + 60_000),
            dedupeKey: 'general.listing.stats',
          });
        }
        await ctx.schedule('retention', retentionAt(Date.now() + 60_000));
      },
      { always: true },
    );

    return [afkCommand(afk), ...privacyCommands(confirmations)];
  },
});
