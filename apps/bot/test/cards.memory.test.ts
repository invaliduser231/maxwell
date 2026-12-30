import type { CollectionConfig } from '@maxwell/core/modules/collection';
import type { Card, CollectionStore } from '@maxwell/core/stores/collection';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { ByteCache } from '../src/cards/cache.js';
import { shrinkTo } from '../src/cards/shrink.js';
import { defaultStyle } from '../src/cards/theme.js';
import { slotBox } from '../src/modules/collection/album.js';
import { Faces } from '../src/modules/collection/faces.js';
import type { Services } from '../src/services.js';

async function picture(width: number, height: number): Promise<Buffer> {
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').fillRect(0, 0, width, height);
  return canvas.encode('png');
}

describe('ByteCache', () => {
  const cache = () => new ByteCache<number>(10_000, 1_000, (value) => value);

  it('drops the least recently used entries once the bytes run out', () => {
    const c = cache();
    c.set('a', 3_000, 0);
    c.set('b', 3_000, 0);
    expect(c.get('a', 1)).toBe(3_000);
    c.set('c', 3_000, 2);
    expect(c.get('b', 3)).toBeUndefined();
    expect(c.get('a', 3)).toBe(3_000);
    expect(c.get('c', 3)).toBe(3_000);
    expect(c.bytes).toBeLessThanOrEqual(10_000);
  });

  it('does not keep values larger than the whole cache', () => {
    const c = cache();
    c.set('a', 100, 0);
    c.set('b', 20_000, 0);
    expect(c.get('b', 1)).toBeUndefined();
    expect(c.get('a', 1)).toBe(100);
  });

  it('forgets expired, replaced and deleted entries', () => {
    const c = cache();
    c.set('g:a', 100, 0);
    c.set('g:a', 200, 500);
    expect(c.bytes).toBe(200 + 1_024);
    expect(c.get('g:a', 1_499)).toBe(200);
    expect(c.get('g:a', 1_500)).toBeUndefined();
    c.set('g:b', 100, 0);
    c.set('h:b', 100, 0);
    c.deletePrefix('g:');
    expect(c.get('g:b', 1)).toBeUndefined();
    expect(c.get('h:b', 1)).toBe(100);
    c.delete('h:b');
    expect(c.bytes).toBe(0);
  });
});

describe('card images', () => {
  it('shrinks large images to the box and leaves small ones alone', async () => {
    const large = await shrinkTo(await loadImage(await picture(1_000, 1_400)), { w: 190, h: 266 });
    expect([large.width, large.height]).toEqual([190, 266]);
    const small = await loadImage(await picture(100, 120));
    expect(await shrinkTo(small, { w: 190, h: 266 })).toBe(small);
  });

  it('keeps a card image only as large as it is drawn', async () => {
    let reads = 0;
    const store = {
      asset: async () => {
        reads++;
        return picture(1_000, 1_400);
      },
    } as unknown as CollectionStore;
    const config = {
      tiers: [{ id: 'common', name: 'Common', color: '#ffaa00', weight: 1 }],
      decks: [],
    } as unknown as CollectionConfig;
    const card = { id: '1', number: 1, name: 'A', deck: 'd', rarity: 'common', assetKey: 'card-1' };
    const faces = new Faces({} as Services, store);
    const face = (box?: { w: number; h: number }) =>
      faces.face('9', card as unknown as Card, config, defaultStyle, box);

    const full = await face();
    expect([full.image?.width, full.image?.height]).toEqual([444, 430]);
    expect((await face()).image).toBe(full.image);
    expect(reads).toBe(1);

    const box = slotBox(240);
    const thumb = await face(box);
    expect([thumb.image?.width, thumb.image?.height]).toEqual([box.w, box.h]);
    expect(reads).toBe(2);
  });
});
