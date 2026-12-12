import type { RoleMenu } from '@maxwell/core/modules/roles';
import type { RoleSection } from '../../platform/types.js';

export const SECTION_LIMIT = 10;
const ROLE_LIMIT = 25;
const CONTENT_LIMIT = 1000;
const DESCRIPTION_LIMIT = 100;

export function menuSection(menu: RoleMenu, id?: string | null): RoleSection {
  const title = menu.title.trim();
  const text = menu.description.trim();
  const seen = new Set<string>();
  const roles = menu.entries
    .filter((entry) => !seen.has(entry.roleId) && seen.add(entry.roleId))
    .slice(0, ROLE_LIMIT)
    .map((entry) => ({ id: entry.roleId, description: entry.label.slice(0, DESCRIPTION_LIMIT) }));
  return {
    ...(id ? { id } : {}),
    content: [title ? `**${title}**` : '', text]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, CONTENT_LIMIT),
    roles,
    maxRoles:
      menu.type === 'unique' ? 1 : menu.type === 'limit' ? Math.min(menu.limit, ROLE_LIMIT) : null,
    requiredRoleIds: menu.requiredRoleIds.slice(0, ROLE_LIMIT),
  };
}

export function placeSection(
  current: readonly RoleSection[],
  section: RoleSection,
  ownId: string | null,
): { sections: RoleSection[]; index: number } | null {
  const taken = new Set(section.roles.map((role) => role.id));
  const others = current.filter((entry) => entry.id !== ownId);
  if (others.some((entry) => entry.roles.some((role) => taken.has(role.id)))) return null;
  const kept = others.filter((entry) => entry.roles.length > 0);
  const at = current.findIndex((entry) => entry.id === ownId);
  const index = at >= 0 ? Math.min(at, kept.length) : kept.length;
  const sections = [...kept.slice(0, index), section, ...kept.slice(index)];
  return sections.length > SECTION_LIMIT ? null : { sections, index };
}

export function withoutSection(
  current: readonly RoleSection[],
  ownId: string,
): RoleSection[] | null {
  if (!current.some((entry) => entry.id === ownId)) return null;
  return current.filter((entry) => entry.id !== ownId && entry.roles.length > 0);
}
