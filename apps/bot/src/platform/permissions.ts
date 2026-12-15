import { PermissionFlags } from '@fluxerjs/core';
import { type Permission, permissions, type RawOverwrite } from './types.js';

export function permissionNames(bits: string): Permission[] {
  let value: bigint;
  try {
    value = BigInt(bits);
  } catch {
    return [];
  }
  return permissions.filter((name) => (value & PermissionFlags[name]) !== 0n);
}

export function permissionBits(names: readonly Permission[]): string {
  return names.reduce((acc, name) => acc | PermissionFlags[name], 0n).toString();
}

export function namedOverwrite(raw: RawOverwrite): {
  id: string;
  type: 'role' | 'member';
  allow: Permission[];
  deny: Permission[];
} {
  return {
    id: raw.id,
    type: raw.type,
    allow: permissionNames(raw.allow),
    deny: permissionNames(raw.deny),
  };
}

export interface WireOverwrite {
  id: string;
  type: number;
  allow?: string | null;
  deny?: string | null;
}

const ROLE_OVERWRITE = 0;
const MEMBER_OVERWRITE = 1;

function wireBits(value: string | null | undefined): bigint {
  try {
    return BigInt(value || '0');
  } catch {
    return 0n;
  }
}

export function channelPermissions(
  base: bigint,
  overwrites: readonly WireOverwrite[],
  guildId: string,
  memberId: string,
  roleIds: readonly string[],
): bigint {
  if ((base & PermissionFlags.Administrator) !== 0n) return base;
  let granted = base;
  const everyone = overwrites.find(
    (entry) => entry.type === ROLE_OVERWRITE && entry.id === guildId,
  );
  if (everyone) granted = (granted & ~wireBits(everyone.deny)) | wireBits(everyone.allow);
  let allow = 0n;
  let deny = 0n;
  for (const entry of overwrites) {
    if (entry.type !== ROLE_OVERWRITE || entry.id === guildId || !roleIds.includes(entry.id)) {
      continue;
    }
    allow |= wireBits(entry.allow);
    deny |= wireBits(entry.deny);
  }
  granted = (granted & ~deny) | allow;
  const own = overwrites.find((entry) => entry.type === MEMBER_OVERWRITE && entry.id === memberId);
  if (own) granted = (granted & ~wireBits(own.deny)) | wireBits(own.allow);
  return granted;
}
