export type SetupGap = 'channel' | 'panel' | 'rules' | 'empty';

type Config = Record<string, unknown>;

const at = (config: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (node, key) => (node && typeof node === 'object' ? (node as Config)[key] : undefined),
      config,
    );
const on = (config: unknown, path: string) => at(config, path) === true;
const some = (config: unknown, path: string) => {
  const value = at(config, path);
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
};
const values = (config: unknown, path: string) => Object.values((at(config, path) ?? {}) as Config);

const checks: Record<string, (config: unknown) => SetupGap | null> = {
  welcome: (c) =>
    on(c, 'dm.enabled') ||
    some(c, 'delayedRoles') ||
    ['join', 'leave', 'rules'].some(
      (part) => on(c, `${part}.enabled`) && some(c, `${part}.channelId`),
    )
      ? null
      : 'channel',
  logs: (c) =>
    values(c, 'routes').some(
      (route) => on(route, 'enabled') && (some(route, 'channelId') || some(c, 'defaultChannelId')),
    )
      ? null
      : 'channel',
  starboard: (c) => (some(c, 'channelId') ? null : 'channel'),
  suggestions: (c) => (some(c, 'channelId') ? null : 'channel'),
  birthdays: (c) => (some(c, 'channelId') || some(c, 'roleId') ? null : 'channel'),
  tickets: (c) => (some(c, 'panels') || on(c, 'modmail.enabled') ? null : 'panel'),
  automod: (c) =>
    values(c, 'rules').some((rule) => at(rule, 'mode') !== 'off') ||
    on(c, 'raid.enabled') ||
    on(c, 'slowmode.enabled')
      ? null
      : 'rules',
  security: (c) =>
    ['verification', 'raid', 'nuke', 'honeypot'].some((part) => on(c, `${part}.enabled`))
      ? null
      : 'rules',
  roles: (c) =>
    ['menus', 'autoroles.roleIds', 'autoroles.botRoleIds', 'timeRoles', 'activityRoles'].some(
      (path) => some(c, path),
    ) || on(c, 'sticky.enabled')
      ? null
      : 'empty',
  counters: (c) => (some(c, 'counters') ? null : 'empty'),
  feeds: (c) => (some(c, 'feeds') ? null : 'empty'),
  commands: (c) => (some(c, 'commands') ? null : 'empty'),
  forms: (c) => (some(c, 'forms') ? null : 'empty'),
  voice: (c) => (some(c, 'lobbies') ? null : 'empty'),
};

export function setupGap(module: string, config: unknown): SetupGap | null {
  return checks[module]?.(config) ?? null;
}
