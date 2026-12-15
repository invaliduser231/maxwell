import { PermissionFlags } from '@fluxerjs/core';
import { describe, expect, it } from 'vitest';
import { channelPermissions } from '../src/platform/permissions.js';

const guild = '100000000000000001';
const bot = '200000000000000001';
const botRole = '300000000000000001';
const helper = '300000000000000002';
const send = PermissionFlags.SendMessages;
const view = PermissionFlags.ViewChannel;
const base = send | view;

const role = (id: string, allow: bigint, deny: bigint) => ({
  id,
  type: 0,
  allow: allow.toString(),
  deny: deny.toString(),
});

describe('channel permissions', () => {
  it('applies the @everyone overwrite even though members do not list it as a role', () => {
    const granted = channelPermissions(base, [role(guild, 0n, send)], guild, bot, [botRole]);
    expect(granted & send).toBe(0n);
    expect(granted & view).toBe(view);
  });

  it('lets a role overwrite win over @everyone no matter the order', () => {
    const overwrites = [role(botRole, send, 0n), role(guild, 0n, send)];
    expect(channelPermissions(base, overwrites, guild, bot, [botRole]) & send).toBe(send);
  });

  it('ignores overwrites for roles the member does not have', () => {
    const overwrites = [role(guild, 0n, send), role(helper, send, 0n)];
    expect(channelPermissions(base, overwrites, guild, bot, [botRole]) & send).toBe(0n);
  });

  it('prefers allow over deny between roles and lets the member overwrite decide last', () => {
    const roles = [role(botRole, 0n, send), role(helper, send, 0n)];
    expect(channelPermissions(0n, roles, guild, bot, [botRole, helper]) & send).toBe(send);
    const member = { id: bot, type: 1, allow: '0', deny: send.toString() };
    expect(channelPermissions(base, [...roles, member], guild, bot, [botRole, helper]) & send).toBe(
      0n,
    );
  });

  it('keeps everything for administrators', () => {
    const admin = base | PermissionFlags.Administrator;
    expect(channelPermissions(admin, [role(guild, 0n, base)], guild, bot, [])).toBe(admin);
  });
});
