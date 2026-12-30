import { createHash } from 'node:crypto';

export type ProblemLevel = 'warn' | 'error';

export interface Problem {
  fingerprint: string;
  level: ProblemLevel;
  title: string;
  detail: string | null;
  context: string | null;
  stack: string | null;
  guildId: string | null;
  code: string | null;
}

const TITLE_MAX = 200;
const DETAIL_MAX = 500;
const STACK_MAX = 4_000;
const CONTEXT_KEYS = ['module', 'command', 'kind', 'event', 'path'] as const;

export function scrub(text: string): string {
  return text
    .replace(/:\/\/[^\s/@]+@/g, '://<secret>@')
    .replace(/(webhooks\/[^/\s]+\/)[^/\s?]+/g, '$1<token>')
    .replace(/\b\d{15,21}\b/g, '<id>');
}

function errorOf(fields: Record<string, unknown>): Error | null {
  const found = fields.err ?? fields.error;
  return found instanceof Error ? found : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function firstFrame(stack: string | null): string {
  const line = stack?.split('\n').find((entry) => entry.trim().startsWith('at '));
  return line?.trim().replace(/:\d+:\d+\)?$/, '') ?? '';
}

export function describeProblem(
  level: ProblemLevel,
  message: string,
  fields: Record<string, unknown> = {},
): Problem {
  const error = errorOf(fields);
  const context = CONTEXT_KEYS.map((key) => text(fields[key]))
    .filter((value): value is string => value !== null && !/^\d+$/.test(value))
    .join(', ');
  const title = scrub(message || error?.name || 'Unknown').slice(0, TITLE_MAX);
  const detail = error ? scrub(`${error.name}: ${error.message}`).slice(0, DETAIL_MAX) : null;
  const stack = error?.stack ? scrub(error.stack).slice(0, STACK_MAX) : null;
  const fingerprint = createHash('sha256')
    .update([level, title, detail?.replace(/\d+/g, '#'), context, firstFrame(stack)].join('\n'))
    .digest('hex')
    .slice(0, 32);
  const guild = text(fields.guild) ?? text(fields.guildId);
  return {
    fingerprint,
    level,
    title,
    detail,
    context: context || null,
    stack,
    guildId: guild && /^\d{1,20}$/.test(guild) ? guild : null,
    code: text(fields.code),
  };
}
