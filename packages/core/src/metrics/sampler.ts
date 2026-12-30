import { readFile } from 'node:fs/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';

export interface ProcessSample {
  rss: number;
  heap: number;
  external: number;
  memory: number;
  memoryLimit: number | null;
  cpu: number;
  lag: number;
}

const CGROUP = '/sys/fs/cgroup';
const RESOLUTION = 20;

async function read(path: string): Promise<string | null> {
  return readFile(path, 'utf8').catch(() => null);
}

export function workingSet(current: string | null, stat: string | null): number | null {
  const used = Number(current?.trim() || Number.NaN);
  if (!Number.isFinite(used)) return null;
  const inactive = Number(/^inactive_file (\d+)$/m.exec(stat ?? '')?.[1] ?? 0);
  return Math.max(0, used - inactive);
}

export function memoryLimit(max: string | null): number | null {
  const limit = Number(max?.trim() || Number.NaN);
  return Number.isFinite(limit) ? limit : null;
}

export class ProcessSampler {
  readonly #delay = monitorEventLoopDelay({ resolution: RESOLUTION });
  #cpu = process.cpuUsage();
  #at = performance.now();

  constructor(private readonly cgroup = CGROUP) {
    this.#delay.enable();
  }

  async take(): Promise<ProcessSample> {
    const now = performance.now();
    const used = process.cpuUsage(this.#cpu);
    const elapsed = Math.max(1, now - this.#at);
    this.#cpu = process.cpuUsage();
    this.#at = now;
    const lag = this.#delay.count > 0 ? this.#delay.percentile(99) / 1e6 - RESOLUTION : 0;
    this.#delay.reset();

    const [current, stat, max] = await Promise.all([
      read(`${this.cgroup}/memory.current`),
      read(`${this.cgroup}/memory.stat`),
      read(`${this.cgroup}/memory.max`),
    ]);
    const { rss, heapUsed, external } = process.memoryUsage();
    return {
      rss,
      heap: heapUsed,
      external,
      memory: workingSet(current, stat) ?? rss,
      memoryLimit: memoryLimit(max),
      cpu: ((used.user + used.system) / 1000 / elapsed) * 100,
      lag: Math.max(0, lag),
    };
  }

  stop(): void {
    this.#delay.disable();
  }
}
