export const CUSTOM_COMMAND = '*custom';

export const skipReasons = ['unknown', 'usage', 'denied', 'off', 'cooldown', 'bot'] as const;

export type SkipReason = (typeof skipReasons)[number];
