import { type CardDesign, cardSize, drawCard } from '@maxwell/core/cards/design';
import { createCanvas, type Image } from '@napi-rs/canvas';
import { printable } from './glyphs.js';
import { registerFonts } from './theme.js';

const SCALE = 1.2;

export async function renderCustom(
  design: CardDesign,
  input: {
    text: (content: string) => string;
    avatar: Image | null;
    background: Image | null;
    images: Readonly<Record<string, Image | null>>;
  },
): Promise<Buffer> {
  registerFonts();
  const size = cardSize(design, SCALE);
  const canvas = createCanvas(size.width, size.height);
  drawCard<Image>(canvas.getContext('2d'), design, { ...input, prepare: printable }, SCALE);
  return canvas.encode('png');
}
