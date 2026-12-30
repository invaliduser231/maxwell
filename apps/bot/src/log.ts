import type { ProblemLevel } from '@maxwell/core/metrics/problems';
import { pino } from 'pino';

export type Logger = pino.Logger;

export type ProblemSink = (
  level: ProblemLevel,
  message: string,
  fields: Record<string, unknown>,
) => void;

function report(sink: ProblemSink, args: readonly unknown[], level: number): void {
  const [first, second] = args;
  const fields =
    first instanceof Error
      ? { err: first }
      : first && typeof first === 'object'
        ? (first as Record<string, unknown>)
        : {};
  const message = typeof first === 'string' ? first : typeof second === 'string' ? second : '';
  sink(level >= 50 ? 'error' : 'warn', message, fields);
}

export function createLogger(level: string, pretty: boolean, sink?: ProblemSink): Logger {
  return pino({
    level,
    base: undefined,
    ...(sink && {
      hooks: {
        logMethod(args, method, value) {
          if (value >= 40) report(sink, args, value);
          method.apply(this, args);
        },
      },
    }),
    transport: pretty
      ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } }
      : undefined,
  });
}
