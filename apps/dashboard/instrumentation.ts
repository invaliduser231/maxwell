import type { Instrumentation } from 'next';

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { catalogMigrations, migrate, silentLogger } = await import('@maxwell/core');
  const { db } = await import('./lib/db');
  await migrate(db().sql, silentLogger, catalogMigrations());
  const { startMetrics } = await import('./lib/metrics');
  startMetrics();
}

export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recordError } = await import('./lib/metrics');
  recordError(error, context.routePath);
};
