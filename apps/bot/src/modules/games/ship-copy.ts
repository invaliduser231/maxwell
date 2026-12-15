import { mention } from '../../commands/mentions.js';
import { catalog } from '../../i18n/catalog.js';
import en from '../../locales/en/ship.json' with { type: 'json' };

function any(lines: readonly string[]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? '';
}

export const shipCopy = catalog('ship', en, (m) => ({
  best: (userId: string) => m.best({ user: mention.user(userId) }),
  maxwell: (_userId: string) => any(m.maxwell()),
  bot: (_userId: string) => any(m.bot()),
  optedOut: (name: string) => m.optedOut({ name }),
  youOptedOut: (prefix: string) => m.youOptedOut({ prefix }),
  off: (prefix: string) => m.off({ prefix }),
  plain: (title: string, percent: number, verdict: string) => m.plain({ title, percent, verdict }),
}));
