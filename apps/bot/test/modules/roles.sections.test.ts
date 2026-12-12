import { type RoleMenu, rolesConfig } from '@maxwell/core/modules/roles';
import type { RolesStore } from '@maxwell/core/stores/roles';
import { describe, expect, it, vi } from 'vitest';
import { Menus } from '../../src/modules/roles/menus.js';
import { menuSection, placeSection, withoutSection } from '../../src/modules/roles/sections.js';
import type { RoleSection } from '../../src/platform/types.js';
import type { ModuleContext } from '../../src/runtime/module.js';

const guildId = '900000000000000001';
const red = '100000000000000001';
const blue = '100000000000000002';
const member = '100000000000000009';

function menu(extra: Partial<RoleMenu> = {}): RoleMenu {
  return rolesConfig.parse({
    menus: [
      {
        id: 'colors',
        channelId: '200000000000000001',
        title: 'Colors',
        description: 'Pick one.',
        type: 'unique',
        native: true,
        requiredRoleIds: [member],
        entries: [
          { emoji: '🔴', roleId: red, label: 'Red' },
          { emoji: '🔵', roleId: blue },
        ],
        ...extra,
      },
    ],
  }).menus[0] as RoleMenu;
}

function section(id: string, roles: string[]): RoleSection {
  return {
    id,
    content: '',
    roles: roles.map((role) => ({ id: role, description: '' })),
    maxRoles: null,
    requiredRoleIds: [],
  };
}

describe('role sections', () => {
  it('turns a menu into a section', () => {
    expect(menuSection(menu())).toEqual({
      content: '**Colors**\n\nPick one.',
      roles: [
        { id: red, description: 'Red' },
        { id: blue, description: '' },
      ],
      maxRoles: 1,
      requiredRoleIds: [member],
    });
    expect(menuSection(menu({ type: 'limit', limit: 3 }), '5').maxRoles).toBe(3);
    expect(menuSection(menu({ type: 'normal' }), '5')).toMatchObject({ id: '5', maxRoles: null });
  });

  it('keeps the sections admins made and replaces its own in place', () => {
    const own = section('2', [red]);
    const current = [section('1', ['7']), own, section('3', ['8'])];
    const placed = placeSection(current, menuSection(menu(), '2'), '2');
    expect(placed?.index).toBe(1);
    expect(placed?.sections.map((entry) => entry.id)).toEqual(['1', '2', '3']);
    const added = placeSection([section('1', ['7'])], menuSection(menu()), null);
    expect(added?.index).toBe(1);
  });

  it('refuses roles that already sit in another section and more than ten sections', () => {
    expect(placeSection([section('1', [red])], menuSection(menu()), null)).toBeNull();
    const full = Array.from({ length: 10 }, (_, index) => section(String(index), [`7${index}`]));
    expect(placeSection(full, menuSection(menu()), null)).toBeNull();
  });

  it('removes only its own section', () => {
    expect(withoutSection([section('1', ['7']), section('2', [red])], '2')).toEqual([
      section('1', ['7']),
    ]);
    expect(withoutSection([section('1', ['7'])], '2')).toBeNull();
  });
});

describe('native role menus', () => {
  function setup(available: boolean) {
    const config = rolesConfig.parse({ menus: [menu()] });
    const saved: RoleSection[][] = [];
    const platform = {
      selfRolesAvailable: async () => available,
      roleSections: async () => [section('1', ['7'])],
      setRoleSections: async (_guild: string, sections: RoleSection[]) => {
        saved.push(sections);
        return sections.map((entry, index) => ({ ...entry, id: entry.id ?? `new${index}` }));
      },
      setGuildFeature: vi.fn(async () => true),
      send: vi.fn(async () => '700000000000000001'),
      react: async () => {},
      delete: vi.fn(async () => {}),
    };
    const sections = new Map<string, string>();
    const store = {
      menuSection: async (_guild: string, menuId: string) => sections.get(menuId) ?? null,
      saveMenuSection: async (_guild: string, menuId: string, id: string) => {
        sections.set(menuId, id);
      },
      removeMenuSection: async (_guild: string, menuId: string) => sections.delete(menuId),
      menuMessage: async () => null,
      saveMenuMessage: async () => {},
    };
    const ctx = {
      config: async () => config,
      record: vi.fn(async () => '1'),
      services: { platform, log: { warn() {}, info() {}, debug() {}, error() {} } },
    } as unknown as ModuleContext<typeof rolesConfig>;
    return { menus: new Menus(ctx, store as unknown as RolesStore), platform, saved, sections };
  }

  it('publishes a section and switches self roles on', async () => {
    const { menus, platform, saved, sections } = setup(true);
    expect(await menus.publish(guildId, 'colors', { id: '5' })).toBe(true);
    expect(saved[0]?.map((entry) => entry.id)).toEqual(['1', undefined]);
    expect(sections.get('colors')).toBe('new1');
    expect(platform.setGuildFeature).toHaveBeenCalledWith(
      guildId,
      'SELF_ASSIGNABLE_ROLES_ENABLED',
      true,
      expect.any(String),
    );
    expect(platform.send).not.toHaveBeenCalled();
  });

  it('posts a message when Fluxer does not allow sections', async () => {
    const { menus, platform, saved } = setup(false);
    expect(await menus.publish(guildId, 'colors', { id: '5' })).toBe(true);
    expect(saved).toEqual([]);
    expect(platform.send).toHaveBeenCalled();
  });
});
