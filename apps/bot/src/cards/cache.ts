import type { Image } from '@napi-rs/canvas';

interface Entry<V> {
  value: V;
  bytes: number;
  at: number;
}

const OVERHEAD = 1_024;

export const MEGABYTE = 1024 * 1024;

export function imageBytes(image: Image | null): number {
  return image ? image.width * image.height * 4 : 0;
}

export class ByteCache<V> {
  readonly #entries = new Map<string, Entry<V>>();
  #bytes = 0;

  constructor(
    private readonly max: number,
    private readonly ttl: number,
    private readonly weigh: (value: V) => number,
  ) {}

  get bytes(): number {
    return this.#bytes;
  }

  get(key: string, now = Date.now()): V | undefined {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    if (now - entry.at >= this.ttl) {
      this.delete(key);
      return undefined;
    }
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, now = Date.now()): void {
    this.delete(key);
    const bytes = this.weigh(value) + OVERHEAD;
    if (bytes > this.max) return;
    this.#entries.set(key, { value, bytes, at: now });
    this.#bytes += bytes;
    for (const oldest of this.#entries.keys()) {
      if (this.#bytes <= this.max) break;
      this.delete(oldest);
    }
  }

  delete(key: string): void {
    const entry = this.#entries.get(key);
    if (!entry) return;
    this.#entries.delete(key);
    this.#bytes -= entry.bytes;
  }

  deletePrefix(prefix: string): void {
    for (const key of this.#entries.keys()) {
      if (key.startsWith(prefix)) this.delete(key);
    }
  }
}
