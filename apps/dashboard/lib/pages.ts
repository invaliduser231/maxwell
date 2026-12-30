import type { Key } from './i18n';

export type Pole = 'north' | 'south' | 'neutral';

export interface PageInfo {
  key: string;
  name: Key;
  module: string | null;
  pole: Pole;
  locked: boolean;
  icon: string;
  adminOnly?: boolean;
}

export interface PageGroup {
  title: Key | '';
  pages: PageInfo[];
}

export const POLE_COLOR: Record<Pole, string> = {
  north: '#F26B3A',
  south: '#3A9EEA',
  neutral: '#A4A8B0',
};

const LOCKED = new Set([
  'backups',
  'forms',
  'economy',
  'collection',
  'feeds',
  'commands',
  'insights',
]);

function page(
  key: string,
  name: Key,
  pole: Pole,
  module: string | null = key,
  adminOnly = false,
): PageInfo {
  return { key, name, module, pole, locked: LOCKED.has(key), icon: key, adminOnly };
}

export const pageGroups: PageGroup[] = [
  {
    title: '',
    pages: [
      page('overview', 'Overview', 'neutral', null),
      page('modules', 'Modules', 'neutral', null),
    ],
  },
  {
    title: 'Keeping order',
    pages: [
      page('inbox', 'Inbox', 'south', 'moderation'),
      page('moderation', 'Moderation', 'south'),
      page('members', 'Member files', 'south', 'moderation'),
      page('automod', 'AutoMod', 'south'),
      page('security', 'Security', 'south'),
      page('logs', 'Logs', 'south'),
      page('backups', 'Backups', 'south'),
    ],
  },
  {
    title: 'Community',
    pages: [
      page('welcome', 'Welcome', 'north'),
      page('invites', 'Invites', 'north'),
      page('levels', 'Levels', 'north'),
      page('roles', 'Roles', 'north'),
      page('tickets', 'Tickets', 'north'),
      page('forms', 'Forms', 'north'),
      page('suggestions', 'Suggestions', 'north'),
      page('giveaways', 'Giveaways', 'north'),
      page('events', 'Events and polls', 'north'),
      page('birthdays', 'Birthdays', 'north'),
      page('starboard', 'Starboard', 'north'),
      page('counters', 'Counters', 'north'),
    ],
  },
  {
    title: 'Play',
    pages: [
      page('economy', 'Economy', 'north'),
      page('collection', 'Collection', 'north'),
      page('games', 'Games', 'north'),
    ],
  },
  {
    title: 'Tools',
    pages: [
      page('feeds', 'Feeds', 'south'),
      page('commands', 'Custom commands', 'south'),
      page('scheduler', 'Scheduler', 'south'),
      page('insights', 'Insights', 'south'),
      page('voice', 'Voice rooms', 'south'),
    ],
  },
  {
    title: 'Settings',
    pages: [
      page('cards', 'Cards', 'neutral'),
      page('general', 'General', 'neutral'),
      page('public', 'Public page', 'neutral', 'general'),
      page('access', 'Dashboard access', 'neutral', null, true),
      page('audit', 'Audit trail', 'neutral', null, true),
    ],
  },
];

export const allPages: PageInfo[] = pageGroups.flatMap((group) => group.pages);

export function pageByKey(key: string): PageInfo | undefined {
  return allPages.find((entry) => entry.key === key);
}

export const lockedCount = LOCKED.size;
