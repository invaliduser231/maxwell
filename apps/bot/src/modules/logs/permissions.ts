import { type PermissionName, permissionBits } from '@maxwell/core/modules/backups';
import { permissionNames } from '../../ui/voice.js';
import { copy } from './copy.js';

const namesByBit = new Map(
  Object.entries(permissionBits).map(([name, bit]) => [
    bit as number,
    permissionNames[name as PermissionName],
  ]),
);

function parse(value: string): bigint {
  try {
    return BigInt(value || '0');
  } catch {
    return 0n;
  }
}

function names(bits: bigint): string[] {
  const out: string[] = [];
  for (let bit = 0; bits >> BigInt(bit) > 0n; bit++) {
    if (((bits >> BigInt(bit)) & 1n) === 0n) continue;
    out.push(namesByBit.get(bit) ?? copy.newPermission(bit));
  }
  return out;
}

export function permissionDiff(
  before: string,
  after: string,
): { added: string[]; removed: string[] } {
  const a = parse(before);
  const b = parse(after);
  return { added: names(b & ~a), removed: names(a & ~b) };
}
