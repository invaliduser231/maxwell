import type { MetricsRecorder, Sql } from '@maxwell/core';
import { ProcessSampler } from '@maxwell/core/metrics/sampler';
import { MetricsStore } from '@maxwell/core/stores/metrics';
import type { Logger } from '../log.js';
import type { Platform, PlatformEvents } from '../platform/types.js';

const TICK = 60_000;
const SYNC_EVERY = 10;

const counted: readonly (keyof PlatformEvents)[] = [
  'message',
  'messageEdit',
  'messageRemove',
  'messageBulkRemove',
  'reaction',
  'reactionRemove',
  'memberJoin',
  'memberLeave',
  'memberUpdate',
  'roleCreate',
  'roleUpdate',
  'roleDelete',
  'channelCreate',
  'channelUpdate',
  'channelDelete',
  'banAdd',
  'banRemove',
  'voiceUpdate',
  'inviteCreate',
  'inviteDelete',
  'auditLog',
];

export class MetricsService {
  readonly #store: MetricsStore;
  readonly #sampler = new ProcessSampler();
  #timer: NodeJS.Timeout | null = null;
  #runId: string | null = null;
  #ticks = 0;
  #running: Promise<void> | null = null;

  constructor(
    private readonly recorder: MetricsRecorder,
    sql: Sql,
    private readonly platform: Platform,
    private readonly log: Logger,
  ) {
    this.#store = new MetricsStore(sql);
    for (const event of counted) platform.on(event, () => recorder.count(`event.${event}`));
    platform.on('message', (message) => {
      if (message.guildId && !message.author.bot && !message.fromWebhook)
        recorder.message(message.guildId);
    });
    platform.on('ready', () => {
      this.#ticks = 0;
      void this.tick();
    });
  }

  async start(version: string | null): Promise<void> {
    this.#runId = await this.#store.startRun(version);
    this.#timer = setInterval(() => void this.tick(), TICK);
    this.#timer.unref();
  }

  tick(): Promise<void> {
    this.#running ??= this.#tick()
      .catch((error) => this.log.warn({ err: error }, 'metrics could not be saved'))
      .finally(() => {
        this.#running = null;
      });
    return this.#running;
  }

  async stop(): Promise<void> {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    this.#sampler.stop();
    await this.#running;
    await this.#flush().catch(() => {});
    if (this.#runId) await this.#store.stopRun(this.#runId).catch(() => {});
  }

  async #tick(): Promise<void> {
    await this.#flush();
    const sample = await this.#sampler.take();
    await this.#store.sample('bot', {
      ...sample,
      dbMs: await this.#store.latency(),
      ping: this.platform.gatewayPing(),
    });
    if (this.#runId) await this.#store.beat(this.#runId, sample.memory);
    if (this.#ticks++ % SYNC_EVERY === 0 && this.platform.isReady()) {
      const guilds = this.platform.guildRefs();
      if (guilds.length > 0) {
        await this.#store.guilds(
          guilds.map(({ id, name, iconUrl, memberCount }) => ({
            id,
            name,
            iconUrl,
            members: memberCount,
          })),
        );
      }
    }
  }

  async #flush(): Promise<void> {
    const batch = this.recorder.drain();
    try {
      await this.#store.write(batch);
    } catch (error) {
      this.recorder.restore(batch);
      throw error;
    }
  }
}
