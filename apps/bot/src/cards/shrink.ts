import { createCanvas, type Image, loadImage } from '@napi-rs/canvas';
import { cover } from './draw.js';

export interface Box {
  w: number;
  h: number;
}

export async function shrinkTo(image: Image, box: Box): Promise<Image> {
  if (Math.max(box.w / image.width, box.h / image.height) >= 1) return image;
  const canvas = createCanvas(box.w, box.h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  cover(ctx, image, box.w, box.h);
  return loadImage(await canvas.encode('png'));
}
