import { cardDesign } from '@maxwell/core/cards/design';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { renderCustom } from '../src/cards/custom.js';
import { printable } from '../src/cards/glyphs.js';
import { registerFonts } from '../src/cards/theme.js';

async function solid(width: number, height: number, color: string) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return loadImage(await canvas.encode('png'));
}

async function pixel(png: Buffer, x: number, y: number): Promise<number[]> {
  const image = await loadImage(png);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
}

const text = (content: string) => content.replace('{name}', 'Lena');

describe('custom welcome card', () => {
  it('renders at the design size with an image background and layers', async () => {
    const design = cardDesign('welcome').parse({
      height: 333,
      radius: 0,
      background: { kind: 'image', dim: 0 },
      elements: [
        {
          type: 'shape',
          id: 'bar',
          x: 100,
          y: 100,
          width: 100,
          height: 100,
          color: '#EC5B78',
          radius: 0,
        },
        { type: 'image', id: 'logo', x: 900, y: 100, width: 100, height: 100 },
        {
          type: 'text',
          id: 'title',
          x: 500,
          y: 250,
          font: 'pixel',
          outline: 3,
          shadow: 10,
          content: 'Hi {name}',
        },
      ],
    });
    const png = await renderCustom(design, {
      text,
      avatar: null,
      background: await solid(1200, 400, '#2EB67D'),
      images: { logo: await solid(50, 50, '#3A9EEA') },
    });
    const image = await loadImage(png);
    expect([image.width, image.height]).toEqual([1200, 400]);
    expect(await pixel(png, 1190, 390)).toEqual([46, 182, 125]);
    expect(await pixel(png, 120, 120)).toEqual([236, 91, 120]);
    expect(await pixel(png, 1080, 120)).toEqual([58, 158, 234]);
  });

  it('turns the goodbye avatar gray', async () => {
    const design = cardDesign('goodbye').parse({ radius: 0, background: { kind: 'color' } });
    const png = await renderCustom(design, {
      text,
      avatar: await solid(64, 64, '#EC5B78'),
      background: null,
      images: {},
    });
    const [r, g, b] = await pixel(png, 600, 175);
    expect(Math.abs((r ?? 0) - (g ?? 0))).toBeLessThan(4);
    expect(Math.abs((g ?? 0) - (b ?? 0))).toBeLessThan(4);
  });

  it('switches to the Arabic font for Arabic names', () => {
    registerFonts();
    expect(printable('أنس', '700 40px "Space Grotesk"').font).toContain('Cairo');
    expect(printable('Lena', '700 40px "Space Grotesk"').font).toContain('Space Grotesk');
  });
});
