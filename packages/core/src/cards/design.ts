import { z } from 'zod';

export const CARD_WIDTH = 1000;
export const CARD_MIN_HEIGHT = 250;
export const CARD_MAX_HEIGHT = 1000;

export const cardFonts = ['display', 'body'] as const;
export type CardFont = (typeof cardFonts)[number];

export const cardFontFamilies: Record<CardFont, string> = {
  display: 'Space Grotesk',
  body: 'Inter',
};

const fontWeights: Record<CardFont, { regular: number; bold: number }> = {
  display: { regular: 500, bold: 700 },
  body: { regular: 400, bold: 600 },
};

export const cardFontFiles: Record<CardFont, { regular: string; bold: string }> = {
  display: { regular: 'SpaceGrotesk-Medium.ttf', bold: 'SpaceGrotesk-Bold.ttf' },
  body: { regular: 'Inter-Regular.ttf', bold: 'Inter-SemiBold.ttf' },
};

export function cardFontWeight(font: CardFont, weight: 'regular' | 'bold'): number {
  return fontWeights[font][weight];
}

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const x = z.number().int().min(0).max(CARD_WIDTH);
const y = z.number().int().min(0).max(CARD_MAX_HEIGHT);

function textElement(defaults: {
  y: number;
  size: number;
  font: CardFont;
  weight: 'regular' | 'bold';
  color: string;
}) {
  return z
    .object({
      show: z.boolean().default(true),
      x: x.default(500),
      y: y.default(defaults.y),
      size: z.number().int().min(12).max(200).default(defaults.size),
      width: z.number().int().min(50).max(CARD_WIDTH).default(880),
      font: z.enum(cardFonts).default(defaults.font),
      weight: z.enum(['regular', 'bold']).default(defaults.weight),
      color: hex.default(defaults.color),
      align: z.enum(['left', 'center', 'right']).default('center'),
      outline: z.boolean().default(false),
      shadow: z.boolean().default(false),
    })
    .prefault({});
}

function avatarElement(defaults: { ring: string; grayscale: boolean }) {
  return z
    .object({
      show: z.boolean().default(true),
      x: x.default(500),
      y: y.default(146),
      size: z.number().int().min(40).max(800).default(180),
      shape: z.enum(['circle', 'rounded', 'square']).default('circle'),
      ring: z.number().int().min(0).max(40).default(8),
      ringColor: hex.default(defaults.ring),
      grayscale: z.boolean().default(defaults.grayscale),
    })
    .prefault({});
}

export function cardDesign(kind: 'welcome' | 'goodbye') {
  const welcome = kind === 'welcome';
  const tone = welcome ? '#F26B3A' : '#8A8F98';
  return z
    .object({
      height: z.number().int().min(CARD_MIN_HEIGHT).max(CARD_MAX_HEIGHT).default(420),
      background: z.enum(['field', 'color', 'image']).default('field'),
      color: hex.default('#17171B'),
      accent: hex.default(tone),
      dim: z.number().min(0).max(0.9).default(0.2),
      radius: z.number().int().min(0).max(80).default(36),
      avatar: avatarElement({ ring: tone, grayscale: !welcome }),
      title: textElement({ y: 300, size: 60, font: 'display', weight: 'bold', color: '#F4F4F2' }),
      subtitle: textElement({
        y: 356,
        size: 28,
        font: 'body',
        weight: 'regular',
        color: '#8A8F98',
      }),
    })
    .prefault({});
}

export type CardDesign = z.infer<ReturnType<typeof cardDesign>>;
export type CardTextElement = CardDesign['title'];
export type CardAvatarElement = CardDesign['avatar'];
export type CardElementKey = 'avatar' | 'title' | 'subtitle';

export interface CardGradient {
  addColorStop(offset: number, color: string): void;
}

export interface CardContext<I> {
  save(): void;
  restore(): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, start: number, end: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  drawImage(image: I, dx: number, dy: number, dw: number, dh: number): void;
  measureText(text: string): { width: number };
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CardGradient;
  font: string;
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineJoin: string;
  textAlign: string;
  textBaseline: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  globalCompositeOperation: string;
}

export interface CardImage {
  width: number;
  height: number;
}

export type PrepareText = (text: string, font: string) => { text: string; font: string };

export interface CardInput<I extends CardImage> {
  title: string;
  subtitle: string;
  avatar: I | null;
  background: I | null;
  prepare?: PrepareText;
}

export interface CardBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TRACK = '#2B2B33';
const ARCHES = [130, 185, 245, 310, 380, 455];

export function cardSize(design: CardDesign, scale = 1): { width: number; height: number } {
  return { width: Math.round(CARD_WIDTH * scale), height: Math.round(design.height * scale) };
}

export function fitHeight(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 420;
  const raw = Math.round((CARD_WIDTH * height) / width);
  return Math.min(Math.max(raw, CARD_MIN_HEIGHT), CARD_MAX_HEIGHT);
}

export function drawCard<I extends CardImage>(
  ctx: CardContext<I>,
  design: CardDesign,
  input: CardInput<I>,
  scale = 1,
): Record<CardElementKey, CardBox | null> {
  const w = CARD_WIDTH;
  const h = design.height;
  ctx.save();
  ctx.scale(scale, scale);
  shapePath(ctx, 0, 0, w, h, design.radius);
  ctx.clip();
  ctx.fillStyle = design.color;
  ctx.fillRect(0, 0, w, h);

  if (design.background === 'image' && input.background) {
    cover(ctx, input.background, w, h);
    ctx.fillStyle = withAlpha(design.color, design.dim);
    ctx.fillRect(0, 0, w, h);
  } else if (design.background === 'field') {
    field(ctx, design);
  }

  const boxes: Record<CardElementKey, CardBox | null> = {
    avatar: design.avatar.show ? drawAvatar(ctx, design.avatar, input.avatar) : null,
    title: design.title.show ? drawText(ctx, design.title, input.title, input.prepare) : null,
    subtitle: design.subtitle.show
      ? drawText(ctx, design.subtitle, input.subtitle, input.prepare)
      : null,
  };
  ctx.restore();
  return boxes;
}

function field<I>(ctx: CardContext<I>, design: CardDesign): void {
  const avatar = design.avatar;
  const cx = avatar.show ? avatar.x : CARD_WIDTH / 2;
  const cy = avatar.show ? avatar.y : design.height * 0.35;
  const unit = (avatar.show ? avatar.size : 180) / 180;
  const reach = 460 * unit;
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
  gradient.addColorStop(0, withAlpha(design.accent, 0.22));
  gradient.addColorStop(1, withAlpha(design.accent, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);
  ctx.lineWidth = 4;
  ARCHES.forEach((base, i) => {
    const r = base * unit;
    ctx.strokeStyle = withAlpha(design.accent, 0.42 * 0.68 ** i);
    ctx.beginPath();
    ctx.moveTo(cx - r, design.height + 10);
    ctx.lineTo(cx - r, cy);
    ctx.arc(cx, cy, r, Math.PI, 0);
    ctx.lineTo(cx + r, design.height + 10);
    ctx.stroke();
  });
}

function drawAvatar<I extends CardImage>(
  ctx: CardContext<I>,
  avatar: CardAvatarElement,
  image: I | null,
): CardBox {
  const half = avatar.size / 2;
  const left = avatar.x - half;
  const top = avatar.y - half;
  if (avatar.ring > 0) {
    const outer = half + avatar.ring;
    avatarPath(ctx, avatar.x - outer, avatar.y - outer, outer * 2, avatar.shape);
    ctx.fillStyle = avatar.ringColor;
    ctx.fill();
  }
  ctx.save();
  avatarPath(ctx, left, top, avatar.size, avatar.shape);
  ctx.clip();
  if (image) {
    ctx.drawImage(image, left, top, avatar.size, avatar.size);
    if (avatar.grayscale) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#808080';
      ctx.fillRect(left, top, avatar.size, avatar.size);
      ctx.globalCompositeOperation = 'source-over';
    }
  } else {
    ctx.fillStyle = TRACK;
    ctx.fillRect(left, top, avatar.size, avatar.size);
  }
  ctx.restore();
  const outer = half + avatar.ring;
  return { x: avatar.x - outer, y: avatar.y - outer, w: outer * 2, h: outer * 2 };
}

function avatarPath<I>(
  ctx: CardContext<I>,
  left: number,
  top: number,
  size: number,
  shape: CardAvatarElement['shape'],
): void {
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.arc(left + size / 2, top + size / 2, size / 2, 0, Math.PI * 2);
    return;
  }
  shapePath(ctx, left, top, size, size, shape === 'rounded' ? size * 0.22 : 0);
}

function fontString(element: CardTextElement, size: number): string {
  return `${cardFontWeight(element.font, element.weight)} ${size}px "${cardFontFamilies[element.font]}"`;
}

function drawText<I>(
  ctx: CardContext<I>,
  element: CardTextElement,
  value: string,
  prepare: PrepareText = (text, font) => ({ text, font }),
): CardBox {
  const fitted = fitText(ctx, element, value, prepare);
  ctx.font = fitted.font;
  ctx.textAlign = element.align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (element.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = fitted.size * 0.3;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = fitted.size * 0.06;
  }
  if (element.outline) {
    ctx.lineWidth = Math.max(2, fitted.size * 0.14);
    ctx.strokeStyle = 'rgba(10, 10, 12, 0.9)';
    ctx.strokeText(fitted.text, element.x, element.y);
    ctx.shadowColor = 'rgba(0, 0, 0, 0)';
  }
  ctx.fillStyle = element.color;
  ctx.fillText(fitted.text, element.x, element.y);
  ctx.shadowColor = 'rgba(0, 0, 0, 0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const width = Math.max(ctx.measureText(fitted.text).width, fitted.size);
  const left =
    element.align === 'left'
      ? element.x
      : element.align === 'right'
        ? element.x - width
        : element.x - width / 2;
  const height = fitted.size * 1.25;
  return { x: left, y: element.y - height / 2, w: width, h: height };
}

function fitText<I>(
  ctx: CardContext<I>,
  element: CardTextElement,
  value: string,
  prepare: PrepareText,
): { text: string; font: string; size: number } {
  const smallest = Math.max(12, Math.round(element.size * 0.6));
  const step = Math.max(1, Math.round(element.size * 0.05));
  for (let size = element.size; size >= smallest; size -= step) {
    const ready = prepare(value, fontString(element, size));
    ctx.font = ready.font;
    if (ctx.measureText(ready.text).width <= element.width) return { ...ready, size };
  }
  const ready = prepare(value, fontString(element, smallest));
  ctx.font = ready.font;
  let cut = ready.text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > element.width) {
    cut = cut.slice(0, -1);
  }
  return { text: `${cut.trimEnd()}…`, font: ready.font, size: smallest };
}

function cover<I extends CardImage>(ctx: CardContext<I>, image: I, w: number, h: number): void {
  const ratio = Math.max(w / image.width, h / image.height);
  const dw = image.width * ratio;
  const dh = image.height * ratio;
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function shapePath<I>(
  ctx: CardContext<I>,
  left: number,
  top: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(left, top, w, h);
    return;
  }
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(left + radius, top);
  ctx.arcTo(left + w, top, left + w, top + h, radius);
  ctx.arcTo(left + w, top + h, left, top + h, radius);
  ctx.arcTo(left, top + h, left, top, radius);
  ctx.arcTo(left, top, left + w, top, radius);
  ctx.closePath();
}

function withAlpha(color: string, alpha: number): string {
  const value = Number.parseInt(color.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

export function welcomeAssetKey(kind: 'join' | 'leave'): string {
  return `welcome-${kind}`;
}
