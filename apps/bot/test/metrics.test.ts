import { connect, MetricsRecorder, migrate, type Sql } from '@maxwell/core';
import { MetricsReader } from '@maxwell/core/stores/metrics-read';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dispatcher } from '../src/commands/dispatcher.js';
import { Registry } from '../src/commands/registry.js';
import type { Command } from '../src/commands/types.js';
import { createLogger } from '../src/log.js';
import type { GuildRef, IncomingMessage, Platform } from '../src/platform/types.js';
import { MetricsService } from '../src/runtime/metrics.js';
import type { Services } from '../src/services.js';
import { parseIconSet } from '../src/ui/icons.js';
import { Voice } from '../src/ui/voice.js';

const guildId = '900000000000000321';

function message(content: string, patch: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    id: String(Math.random()),
    channelId: '700',
    guildId,
    content,
    author: { id: '5', username: 'lena', displayName: 'Lena', bot: false, avatarUrl: '' },
    memberRoles: [],
    fromWebhook: false,
    attachments: [],
    embeds: [],
    mentionUsers: [],
    mentionRoles: [],
    mentionEveryone: false,
    replyTo: null,
    createdAt: new Date(),
    ...patch,
  };
}

describe('command usage', () => {
  function setup() {
    const recorder = new MetricsRecorder('bot');
    const registry = new Registry();
    const commands: Command[] = [
      { name: 'ping', aliases: ['p'], description: '', run: async () => {} },
      {
        name: 'broken',
        description: '',
        run: async () => {
          throw new Error('boom');
        },
      },
      {
        name: 'staff',
        description: '',
        permissions: ['ManageGuild'],
        run: async () => {},
      },
    ];
    registry.add({ key: 'general', name: 'General', description: '', commands });
    const services = {
      registry,
      metrics: recorder,
      log: createLogger('error', false, (level, text, fields) =>
        recorder.problem(level, text, fields),
      ),
      config: { OWNER_IDS: [] },
      guilds: { prefix: async () => 'm!' },
      settings: {
        config: async () => ({ disabledCommands: [], commandChannels: [] }),
        enabled: async () => true,
      },
      voice: new Voice(parseIconSet('')),
      platform: {
        selfId: '1',
        reply: async () => '1',
        hasPermissions: async () => false,
      },
    } as unknown as Services;
    return { recorder, dispatcher: new Dispatcher(services) };
  }

  it('counts runs under the real name and failures with their code', async () => {
    const { recorder, dispatcher } = setup();
    await dispatcher.handle(message('m!ping'));
    await dispatcher.handle(message('m!p'));
    await dispatcher.handle(message('m!broken'));
    const batch = recorder.drain();
    expect(batch.commands.map((row) => [row.command, row.uses, row.failures])).toEqual([
      ['ping', 2, 0],
      ['broken', 1, 1],
    ]);
    expect(batch.problems).toMatchObject([
      { level: 'error', title: 'command failed', detail: 'Error: boom', context: 'broken' },
    ]);
    expect(batch.problems[0]?.hits[0]).toMatchObject({
      guildId,
      code: expect.stringMatching(/^E-/),
    });
  });

  it('notes why a command did not run', async () => {
    const { recorder, dispatcher } = setup();
    await dispatcher.handle(message('m!nope'));
    await dispatcher.handle(message('m!staff'));
    await dispatcher.handle(message('just talking'));
    const batch = recorder.drain();
    expect(batch.commands).toEqual([]);
    expect(batch.counters.map((row) => row.name).sort()).toEqual(['skip.denied', 'skip.unknown']);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('metrics service', () => {
  let sql: Sql;

  beforeAll(async () => {
    sql = connect(url as string);
    await migrate(sql, createLogger('silent', false));
    await sql`delete from metrics_guild_days where guild_id = ${guildId}`;
  });

  afterAll(async () => {
    await sql`delete from metrics_guilds where guild_id = ${guildId}`;
    await sql.end();
  });

  it('saves usage, servers and the state of the process', async () => {
    const listeners = new Map<string, ((payload: unknown) => void)[]>();
    const guild: GuildRef = { id: guildId, name: 'Magnets', memberCount: 42, iconUrl: null };
    const platform = {
      on: (event: string, listener: (payload: unknown) => void) =>
        listeners.set(event, [...(listeners.get(event) ?? []), listener]),
      isReady: () => true,
      gatewayPing: () => 31,
      guildRefs: () => [guild],
    } as unknown as Platform;
    const emit = (event: string, payload?: unknown) => {
      for (const listener of listeners.get(event) ?? []) listener(payload);
    };
    const service = new MetricsService(
      new MetricsRecorder('bot'),
      sql,
      platform,
      createLogger('silent', false),
    );
    await service.start('abc1234');
    emit('message', message('hi'));
    emit('message', message('beep', { fromWebhook: true }));
    await service.tick();
    await service.stop();

    const reader = new MetricsReader(sql);
    const span = {
      from: new Date(Date.now() - 86_400_000),
      to: new Date(Date.now() + 86_400_000),
    };
    const server = (await reader.servers(span, [])).find((entry) => entry.id === guildId);
    expect(server).toMatchObject({ name: 'Magnets', members: 42, messages: 1, active: true });
    expect((await reader.latest()).find((entry) => entry.source === 'bot')?.ping).toBe(31);
    const run = (await reader.runs()).find((entry) => entry.version === 'abc1234');
    expect(run?.stoppedAt).not.toBeNull();
    expect(run?.peak).toBeGreaterThan(0);
  });
});
