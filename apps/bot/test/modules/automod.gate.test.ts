import { automodConfig } from '@maxwell/core/modules/automod';
import type { AutomodStore } from '@maxwell/core/stores/automod';
import { describe, expect, it, vi } from 'vitest';
import { RaidShield } from '../../src/modules/automod/shield.js';
import type { ModuleContext } from '../../src/runtime/module.js';

const guildId = '900000000000000001';
const gate = '700000000000000001';

function setup(roleIds: string[]) {
  const config = automodConfig.parse({ raid: { enabled: true, gateRoleId: gate } });
  const update = vi.fn(async (_guild: string, patch: Partial<typeof config>) => {
    Object.assign(config, patch);
  });
  const warn = vi.fn();
  const platform = {
    roles: vi.fn(async () => roleIds.map((id) => ({ id }))),
    setOverwrite: vi.fn(async () => {
      throw new Error('Invalid role ID');
    }),
  };
  const ctx = {
    config: async () => config,
    update,
    services: { platform, sql: {}, log: { warn, info() {}, debug() {}, error() {} } },
  } as unknown as ModuleContext<typeof automodConfig>;
  return { shield: new RaidShield(ctx, {} as AutomodStore), config, update, warn, platform };
}

const channel = { guildId, channel: { id: '500000000000000001' } } as never;

describe('gate role', () => {
  it('clears the gate when its role is deleted', async () => {
    const { shield, config, update } = setup([guildId]);
    expect(await shield.forgetGate(guildId, '700000000000000009')).toBe(false);
    expect(await shield.forgetGate(guildId, gate)).toBe(true);
    expect(config.raid.gateRoleId).toBeNull();
    expect(update).toHaveBeenCalledWith(
      guildId,
      { raid: expect.objectContaining({ gateRoleId: null, enabled: true }) },
      { id: null },
      expect.any(String),
    );
  });

  it('notices a gate role that went missing while Maxwell was away', async () => {
    const { shield, config, warn } = setup([guildId]);
    await shield.onChannelCreate(channel);
    expect(config.raid.gateRoleId).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the gate when the role still exists or roles could not be read', async () => {
    const present = setup([guildId, gate]);
    await present.shield.onChannelCreate(channel);
    expect(present.config.raid.gateRoleId).toBe(gate);
    expect(present.warn).toHaveBeenCalledWith(expect.anything(), 'gate overwrite failed');

    const unknown = setup([]);
    expect(await unknown.shield.checkGate(guildId)).toBe(false);
    expect(unknown.config.raid.gateRoleId).toBe(gate);
  });
});
