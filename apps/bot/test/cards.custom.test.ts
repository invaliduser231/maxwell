import { cardDesign } from '@maxwell/core/cards/design';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { renderCustom } from '../src/cards/custom.js';

async function solid(width: number, height: number, color: string) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return loadImage(await canvas.encode('png'));
}

describe('custom welcome card', () => {
  it('renders at the design size with an image background', async () => {
    const design = cardDesign('welcome').parse({
      height: 333,
      background: 'image',
      dim: 0,
      radius: 0,
      avatar: { x: 150, y: 200, shape: 'rounded' },
      title: { align: 'left', x: 300, outline: true, shadow: true },
    });
    const png = await renderCustom(design, {
      title: 'Welcome, Lena',
      subtitle: 'Member #7',
      avatar: await solid(64, 64, '#3A9EEA'),
      background: await solid(1200, 400, '#2EB67D'),
    });
    const image = await loadImage(png);
    expect(image.width).toBe(1200);
    expect(image.height).toBe(400);

    const check = createCanvas(image.width, image.height);
    const ctx = check.getContext('2d');
    ctx.drawImage(image, 0, 0);
    expect([...ctx.getImageData(1190, 10, 1, 1).data.slice(0, 3)]).toEqual([46, 182, 125]);
  });

  it('turns the goodbye avatar gray', async () => {
    const design = cardDesign('goodbye').parse({ background: 'color', radius: 0 });
    const png = await renderCustom(design, {
      title: 'Goodbye',
      subtitle: '',
      avatar: await solid(64, 64, '#EC5B78'),
      background: null,
    });
    const image = await loadImage(png);
    const check = createCanvas(image.width, image.height);
    const ctx = check.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const [r, g, b] = ctx.getImageData(600, 175, 1, 1).data;
    expect(Math.abs((r ?? 0) - (g ?? 0))).toBeLessThan(4);
    expect(Math.abs((g ?? 0) - (b ?? 0))).toBeLessThan(4);
  });
});
