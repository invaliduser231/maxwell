import type { Key, Translator } from '@/lib/i18n';

export const ACTION_COLORS: Record<string, string> = {
  ban: '#F2849A',
  kick: '#F2849A',
  timeout: '#F2C14E',
  warn: '#F2C14E',
  flag: '#3A9EEA',
  unban: '#2EB67D',
  untimeout: '#2EB67D',
};

export const ACTION_NAMES: Record<string, Key> = {
  ban: 'Ban',
  unban: 'Unban',
  kick: 'Kick',
  timeout: 'Timeout',
  untimeout: 'Timeout lifted',
  warn: 'Warn',
  flag: 'Review',
};

export function actionName(t: Translator, action: string): string {
  const key = ACTION_NAMES[action];
  return key ? t(key) : action;
}
