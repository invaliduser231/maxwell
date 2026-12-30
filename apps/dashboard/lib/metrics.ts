import 'server-only';
import { catalog, MetricsRecorder } from '@maxwell/core';
import { ProcessSampler } from '@maxwell/core/metrics/sampler';
import { MetricsStore } from '@maxwell/core/stores/metrics';
import { MetricsReader } from '@maxwell/core/stores/metrics-read';
import { db } from './db';

const TICK = 60_000;

const holder = globalThis as typeof globalThis & {
  __maxwellMetrics?: { recorder: MetricsRecorder; timer: NodeJS.Timeout };
};

export function startMetrics(): void {
  if (holder.__maxwellMetrics) return;
  const recorder = new MetricsRecorder('dashboard');
  const sampler = new ProcessSampler();
  const store = new MetricsStore(db().sql);
  const tick = async () => {
    const batch = recorder.drain();
    try {
      await store.write(batch);
      const sample = await sampler.take();
      await store.sample('dashboard', { ...sample, dbMs: await store.latency(), ping: null });
    } catch (error) {
      console.error('metrics could not be saved', error);
    }
  };
  const timer = setInterval(() => void tick(), TICK);
  timer.unref();
  holder.__maxwellMetrics = { recorder, timer };
}

export function recordError(error: unknown, path: string): void {
  holder.__maxwellMetrics?.recorder.problem('error', 'page failed', { err: error, path });
}

export function reader(): MetricsReader {
  return new MetricsReader(db().sql);
}

export const toggleable = catalog.filter((definition) => definition.toggleable);
export const defaultModules = toggleable
  .filter((definition) => definition.defaultEnabled)
  .map((definition) => definition.key);
