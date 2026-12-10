import { z } from 'zod';

export const CARD_WIDTH = 1000;
export const CARD_MIN_HEIGHT = 200;
export const CARD_MAX_HEIGHT = 1000;
export const CARD_MAX_ELEMENTS = 24;
export const CARD_MAX_IMAGES = 8;

export interface CardFontFile {
  file: string;
  weight: number;
}

export interface CardFont {
  id: string;
  family: string;
  regular: CardFontFile;
  bold?: CardFontFile;
  arabic?: boolean;
}

export const cardFontList = [
  {
    id: 'display',
    family: 'Space Grotesk',
    regular: { file: 'SpaceGrotesk-Medium.ttf', weight: 500 },
    bold: { file: 'SpaceGrotesk-Bold.ttf', weight: 700 },
  },
  {
    id: 'body',
    family: 'Inter',
    regular: { file: 'Inter-Regular.ttf', weight: 400 },
    bold: { file: 'Inter-SemiBold.ttf', weight: 600 },
  },
  {
    id: 'oswald',
    family: 'Oswald',
    regular: { file: 'Oswald-Regular.ttf', weight: 400 },
    bold: { file: 'Oswald-Bold.ttf', weight: 700 },
  },
  { id: 'bebas', family: 'Bebas Neue', regular: { file: 'BebasNeue-Regular.ttf', weight: 400 } },
  { id: 'anton', family: 'Anton', regular: { file: 'Anton-Regular.ttf', weight: 400 } },
  { id: 'bangers', family: 'Bangers', regular: { file: 'Bangers-Regular.ttf', weight: 400 } },
  { id: 'righteous', family: 'Righteous', regular: { file: 'Righteous-Regular.ttf', weight: 400 } },
  {
    id: 'fredoka',
    family: 'Fredoka',
    regular: { file: 'Fredoka-Regular.ttf', weight: 400 },
    bold: { file: 'Fredoka-Bold.ttf', weight: 700 },
  },
  {
    id: 'playfair',
    family: 'Playfair Display',
    regular: { file: 'PlayfairDisplay-Regular.ttf', weight: 400 },
    bold: { file: 'PlayfairDisplay-Bold.ttf', weight: 700 },
  },
  {
    id: 'cinzel',
    family: 'Cinzel',
    regular: { file: 'Cinzel-Regular.ttf', weight: 400 },
    bold: { file: 'Cinzel-Bold.ttf', weight: 700 },
  },
  { id: 'lobster', family: 'Lobster', regular: { file: 'Lobster-Regular.ttf', weight: 400 } },
  { id: 'pacifico', family: 'Pacifico', regular: { file: 'Pacifico-Regular.ttf', weight: 400 } },
  {
    id: 'caveat',
    family: 'Caveat',
    regular: { file: 'Caveat-Regular.ttf', weight: 400 },
    bold: { file: 'Caveat-Bold.ttf', weight: 700 },
  },
  {
    id: 'marker',
    family: 'Permanent Marker',
    regular: { file: 'PermanentMarker-Regular.ttf', weight: 400 },
  },
  {
    id: 'pixel',
    family: 'Press Start 2P',
    regular: { file: 'PressStart2P-Regular.ttf', weight: 400 },
  },
  {
    id: 'silkscreen',
    family: 'Silkscreen',
    regular: { file: 'Silkscreen-Regular.ttf', weight: 400 },
    bold: { file: 'Silkscreen-Bold.ttf', weight: 700 },
  },
  {
    id: 'mono',
    family: 'Space Mono',
    regular: { file: 'SpaceMono-Regular.ttf', weight: 400 },
    bold: { file: 'SpaceMono-Bold.ttf', weight: 700 },
  },
  {
    id: 'cairo',
    family: 'Cairo',
    regular: { file: 'Cairo-Regular.ttf', weight: 400 },
    bold: { file: 'Cairo-Bold.ttf', weight: 700 },
    arabic: true,
  },
] as const satisfies readonly CardFont[];

export type CardFontId = (typeof cardFontList)[number]['id'];

const fontIds = cardFontList.map((font) => font.id) as [CardFontId, ...CardFontId[]];

export function cardFont(id: string): CardFont {
  return cardFontList.find((font) => font.id === id) ?? cardFontList[0];
}

export function cardFontFace(id: string, weight: 'regular' | 'bold'): CardFontFile {
  const font = cardFont(id);
  return weight === 'bold' && font.bold ? font.bold : font.regular;
}

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const elementId = z
  .string()
  .regex(/^[a-z0-9]{1,12}$/)
  .refine((id) => id !== 'background');

const base = {
  id: elementId,
  x: z
    .number()
    .int()
    .min(-200)
    .max(CARD_WIDTH + 200),
  y: z
    .number()
    .int()
    .min(-200)
    .max(CARD_MAX_HEIGHT + 200),
  rotation: z.number().int().min(-180).max(180).default(0),
  opacity: z.number().min(0).max(1).default(1),
  hidden: z.boolean().default(false),
  shadow: z.number().int().min(0).max(60).default(0),
  shadowColor: hex.default('#000000'),
};

const avatarElement = z.object({
  ...base,
  type: z.literal('avatar'),
  size: z.number().int().min(24).max(900).default(180),
  shape: z.enum(['circle', 'rounded', 'square']).default('circle'),
  ring: z.number().int().min(0).max(60).default(8),
  ringColor: hex.default('#F26B3A'),
  grayscale: z.boolean().default(false),
});

const textElement = z.object({
  ...base,
  type: z.literal('text'),
  content: z.string().max(200).default(''),
  size: z.number().int().min(8).max(300).default(48),
  width: z.number().int().min(20).max(CARD_WIDTH).default(880),
  font: z.enum(fontIds).default('display'),
  weight: z.enum(['regular', 'bold']).default('bold'),
  color: hex.default('#F4F4F2'),
  align: z.enum(['left', 'center', 'right']).default('center'),
  spacing: z.number().int().min(-20).max(60).default(0),
  uppercase: z.boolean().default(false),
  outline: z.number().int().min(0).max(30).default(0),
  outlineColor: hex.default('#0A0A0C'),
});

const imageElement = z.object({
  ...base,
  type: z.literal('image'),
  width: z.number().int().min(8).max(2000).default(200),
  height: z.number().int().min(8).max(2000).default(200),
  radius: z.number().int().min(0).max(500).default(0),
});

const shapeElement = z.object({
  ...base,
  type: z.literal('shape'),
  width: z.number().int().min(4).max(2400).default(400),
  height: z.number().int().min(4).max(2400).default(120),
  radius: z.number().int().min(0).max(600).default(24),
  color: hex.default('#17171B'),
  border: z.number().int().min(0).max(40).default(0),
  borderColor: hex.default('#F4F4F2'),
});

export const cardElement = z.discriminatedUnion('type', [
  avatarElement,
  textElement,
  imageElement,
  shapeElement,
]);

export type CardElement = z.infer<typeof cardElement>;
export type CardAvatarElement = z.infer<typeof avatarElement>;
export type CardTextElement = z.infer<typeof textElement>;
export type CardImageElement = z.infer<typeof imageElement>;
export type CardShapeElement = z.infer<typeof shapeElement>;
export type CardElementType = CardElement['type'];

const background = (accent: string) =>
  z
    .object({
      kind: z.enum(['color', 'gradient', 'image', 'field']).default('field'),
      color: hex.default('#17171B'),
      color2: hex.default('#2B2B33'),
      angle: z.number().int().min(0).max(359).default(135),
      accent: hex.default(accent),
      dim: z.number().min(0).max(0.95).default(0.2),
      blur: z.number().int().min(0).max(30).default(0),
      zoom: z.number().min(1).max(4).default(1),
      focusX: z.number().min(0).max(1).default(0.5),
      focusY: z.number().min(0).max(1).default(0.5),
    })
    .prefault({});

export function cardElementDefaults(kind: 'welcome' | 'goodbye'): CardElement[] {
  const welcome = kind === 'welcome';
  const tone = welcome ? '#F26B3A' : '#8A8F98';
  return [
    cardElement.parse({
      type: 'avatar',
      id: 'avatar',
      x: 500,
      y: 146,
      ringColor: tone,
      grayscale: !welcome,
    }),
    cardElement.parse({
      type: 'text',
      id: 'title',
      x: 500,
      y: 300,
      size: 60,
      content: welcome ? 'Welcome, {name}' : 'Goodbye, {name}',
    }),
    cardElement.parse({
      type: 'text',
      id: 'subtitle',
      x: 500,
      y: 356,
      size: 28,
      font: 'body',
      weight: 'regular',
      color: '#8A8F98',
      content: welcome ? 'Member #{count}' : '{count} members now',
    }),
  ];
}

export function cardDesign(kind: 'welcome' | 'goodbye') {
  const welcome = kind === 'welcome';
  return z
    .object({
      height: z.number().int().min(CARD_MIN_HEIGHT).max(CARD_MAX_HEIGHT).default(420),
      radius: z.number().int().min(0).max(120).default(36),
      background: background(welcome ? '#F26B3A' : '#8A8F98'),
      elements: z
        .array(cardElement)
        .max(CARD_MAX_ELEMENTS)
        .default(() => cardElementDefaults(kind))
        .refine((list) => new Set(list.map((element) => element.id)).size === list.length)
        .refine(
          (list) => list.filter((element) => element.type === 'image').length <= CARD_MAX_IMAGES,
        ),
    })
    .prefault({});
}

export type CardDesign = z.infer<ReturnType<typeof cardDesign>>;
export type CardBackground = CardDesign['background'];

export const BACKGROUND_SLOT = 'background';

export function welcomeAssetKey(kind: 'join' | 'leave', slot = BACKGROUND_SLOT): string {
  return slot === BACKGROUND_SLOT ? `welcome-${kind}` : `welcome-${kind}-${slot}`;
}

export function fitHeight(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 420;
  const raw = Math.round((CARD_WIDTH * height) / width);
  return Math.min(Math.max(raw, CARD_MIN_HEIGHT), CARD_MAX_HEIGHT);
}

export function cardSize(design: CardDesign, scale = 1): { width: number; height: number } {
  return { width: Math.round(CARD_WIDTH * scale), height: Math.round(design.height * scale) };
}

export interface CardGradient {
  addColorStop(offset: number, color: string): void;
}

export interface CardContext<I> {
  save(): void;
  restore(): void;
  scale(x: number, y: number): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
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
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CardGradient;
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
  globalAlpha: number;
  globalCompositeOperation: string;
  filter?: string;
  letterSpacing?: string;
}

export interface CardImage {
  width: number;
  height: number;
}

export type PrepareText = (text: string, font: string) => { text: string; font: string };

export interface CardInput<I extends CardImage> {
  text: (content: string) => string;
  avatar: I | null;
  background: I | null;
  images?: Readonly<Record<string, I | null>>;
  prepare?: PrepareText;
}

export interface CardBox {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

const TRACK = '#2B2B33';
const ARCHES = [130, 185, 245, 310, 380, 455];

export function drawCard<I extends CardImage>(
  ctx: CardContext<I>,
  design: CardDesign,
  input: CardInput<I>,
  scale = 1,
): Record<string, CardBox> {
  const w = CARD_WIDTH;
  const h = design.height;
  ctx.save();
  ctx.scale(scale, scale);
  shapePath(ctx, 0, 0, w, h, design.radius);
  ctx.clip();
  drawBackground(ctx, design, input.background, scale);

  const boxes: Record<string, CardBox> = {};
  for (const element of design.elements) {
    const box = measure(ctx, element, input);
    boxes[element.id] = box;
    if (element.hidden || element.opacity <= 0) continue;
    ctx.save();
    ctx.globalAlpha = element.opacity;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    if (element.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate((element.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }
    if (element.type === 'avatar') drawAvatar(ctx, element, input.avatar);
    else if (element.type === 'text') drawText(ctx, element, input, box);
    else if (element.type === 'image') drawImageElement(ctx, element, input.images?.[element.id]);
    else drawShape(ctx, element);
    ctx.restore();
  }
  ctx.restore();
  return boxes;
}

function drawBackground<I extends CardImage>(
  ctx: CardContext<I>,
  design: CardDesign,
  image: I | null,
  scale: number,
): void {
  const w = CARD_WIDTH;
  const h = design.height;
  const bg = design.background;
  ctx.fillStyle = bg.color;
  ctx.fillRect(0, 0, w, h);
  if (bg.kind === 'gradient') {
    const angle = (bg.angle * Math.PI) / 180;
    const reach = (Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle))) / 2;
    const dx = Math.cos(angle) * reach;
    const dy = Math.sin(angle) * reach;
    const gradient = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
    gradient.addColorStop(0, bg.color);
    gradient.addColorStop(1, bg.color2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  } else if (bg.kind === 'image' && image) {
    ctx.save();
    if (bg.blur > 0 && 'filter' in ctx) ctx.filter = `blur(${bg.blur * scale}px)`;
    const ratio = Math.max(w / image.width, h / image.height) * bg.zoom;
    const dw = image.width * ratio;
    const dh = image.height * ratio;
    const left = (w - dw) * bg.focusX;
    const top = (h - dh) * bg.focusY;
    const pad = bg.blur > 0 ? bg.blur * 2 : 0;
    ctx.drawImage(image, left - pad, top - pad, dw + pad * 2, dh + pad * 2);
    if ('filter' in ctx) ctx.filter = 'none';
    ctx.restore();
    ctx.fillStyle = withAlpha(bg.color, bg.dim);
    ctx.fillRect(0, 0, w, h);
  } else if (bg.kind === 'field') {
    field(ctx, design);
  }
}

function field<I>(ctx: CardContext<I>, design: CardDesign): void {
  const avatar = design.elements.find(
    (element): element is CardAvatarElement => element.type === 'avatar' && !element.hidden,
  );
  const cx = avatar ? avatar.x : CARD_WIDTH / 2;
  const cy = avatar ? avatar.y : design.height * 0.35;
  const unit = (avatar ? avatar.size : 180) / 180;
  const accent = design.background.accent;
  const reach = 460 * unit;
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
  gradient.addColorStop(0, withAlpha(accent, 0.22));
  gradient.addColorStop(1, withAlpha(accent, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);
  ctx.lineWidth = 4;
  ARCHES.forEach((radius, i) => {
    const r = radius * unit;
    ctx.strokeStyle = withAlpha(accent, 0.42 * 0.68 ** i);
    ctx.beginPath();
    ctx.moveTo(cx - r, design.height + 10);
    ctx.lineTo(cx - r, cy);
    ctx.arc(cx, cy, r, Math.PI, 0);
    ctx.lineTo(cx + r, design.height + 10);
    ctx.stroke();
  });
}

function measure<I extends CardImage>(
  ctx: CardContext<I>,
  element: CardElement,
  input: CardInput<I>,
): CardBox {
  const rotation = element.rotation;
  if (element.type === 'avatar') {
    const outer = element.size / 2 + element.ring;
    return { x: element.x - outer, y: element.y - outer, w: outer * 2, h: outer * 2, rotation };
  }
  if (element.type === 'text') {
    const fitted = fitText(ctx, element, textOf(element, input), input.prepare);
    const width = Math.max(fitted.width, fitted.size * 0.5);
    const left =
      element.align === 'left'
        ? element.x
        : element.align === 'right'
          ? element.x - width
          : element.x - width / 2;
    const height = fitted.size * 1.25;
    return { x: left, y: element.y - height / 2, w: width, h: height, rotation };
  }
  return {
    x: element.x - element.width / 2,
    y: element.y - element.height / 2,
    w: element.width,
    h: element.height,
    rotation,
  };
}

function shadow<I>(ctx: CardContext<I>, element: CardElement): void {
  if (element.shadow <= 0) return;
  ctx.shadowColor = withAlpha(element.shadowColor, 0.75);
  ctx.shadowBlur = element.shadow;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = element.shadow * 0.2;
}

function noShadow<I>(ctx: CardContext<I>): void {
  ctx.shadowColor = 'rgba(0, 0, 0, 0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function drawAvatar<I extends CardImage>(
  ctx: CardContext<I>,
  avatar: CardAvatarElement,
  image: I | null,
): void {
  const half = avatar.size / 2;
  const left = avatar.x - half;
  const top = avatar.y - half;
  const outer = half + avatar.ring;
  avatarPath(ctx, avatar.x - outer, avatar.y - outer, outer * 2, avatar.shape);
  ctx.fillStyle = avatar.ring > 0 ? avatar.ringColor : TRACK;
  shadow(ctx, avatar);
  ctx.fill();
  noShadow(ctx);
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

function textOf<I extends CardImage>(element: CardTextElement, input: CardInput<I>): string {
  const value = input.text(element.content).replace(/\s+/g, ' ').trim();
  return element.uppercase ? value.toUpperCase() : value;
}

function fontString(element: CardTextElement, size: number): string {
  const face = cardFontFace(element.font, element.weight);
  return `${face.weight} ${size}px "${cardFont(element.font).family}"`;
}

interface Fitted {
  text: string;
  font: string;
  size: number;
  width: number;
}

function spaced<I>(ctx: CardContext<I>, spacing: number): void {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
}

function fitText<I>(
  ctx: CardContext<I>,
  element: CardTextElement,
  value: string,
  prepare: PrepareText = (text, font) => ({ text, font }),
): Fitted {
  spaced(ctx, element.spacing);
  const smallest = Math.max(8, Math.round(element.size * 0.5));
  const step = Math.max(1, Math.round(element.size * 0.05));
  const width = (text: string) => ctx.measureText(text).width;
  let result: Fitted | null = null;
  for (let size = element.size; size >= smallest; size -= step) {
    const ready = prepare(value, fontString(element, size));
    ctx.font = ready.font;
    const measured = width(ready.text);
    if (measured <= element.width) {
      result = { ...ready, size, width: measured };
      break;
    }
  }
  if (!result) {
    const ready = prepare(value, fontString(element, smallest));
    ctx.font = ready.font;
    let cut = ready.text;
    while (cut.length > 1 && width(`${cut}…`) > element.width) cut = cut.slice(0, -1);
    const text = `${cut.trimEnd()}…`;
    result = { text, font: ready.font, size: smallest, width: width(text) };
  }
  spaced(ctx, 0);
  return result;
}

function drawText<I extends CardImage>(
  ctx: CardContext<I>,
  element: CardTextElement,
  input: CardInput<I>,
  box: CardBox,
): void {
  const fitted = fitText(ctx, element, textOf(element, input), input.prepare);
  if (!fitted.text) return;
  ctx.font = fitted.font;
  spaced(ctx, element.spacing);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const left = box.x + (box.w - fitted.width) / 2;
  shadow(ctx, element);
  if (element.outline > 0) {
    ctx.lineWidth = element.outline * 2;
    ctx.strokeStyle = element.outlineColor;
    ctx.strokeText(fitted.text, left, element.y);
    noShadow(ctx);
  }
  ctx.fillStyle = element.color;
  ctx.fillText(fitted.text, left, element.y);
  noShadow(ctx);
  spaced(ctx, 0);
}

function drawImageElement<I extends CardImage>(
  ctx: CardContext<I>,
  element: CardImageElement,
  image: I | null | undefined,
): void {
  const left = element.x - element.width / 2;
  const top = element.y - element.height / 2;
  if (!image) {
    shapePath(ctx, left, top, element.width, element.height, element.radius);
    ctx.fillStyle = 'rgba(244, 244, 242, 0.08)';
    ctx.fill();
    return;
  }
  if (element.shadow > 0) {
    shapePath(ctx, left, top, element.width, element.height, element.radius);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.01)';
    shadow(ctx, element);
    ctx.fill();
    noShadow(ctx);
  }
  ctx.save();
  shapePath(ctx, left, top, element.width, element.height, element.radius);
  ctx.clip();
  const ratio = Math.max(element.width / image.width, element.height / image.height);
  const dw = image.width * ratio;
  const dh = image.height * ratio;
  ctx.drawImage(image, element.x - dw / 2, element.y - dh / 2, dw, dh);
  ctx.restore();
}

function drawShape<I>(ctx: CardContext<I>, element: CardShapeElement): void {
  const left = element.x - element.width / 2;
  const top = element.y - element.height / 2;
  shapePath(ctx, left, top, element.width, element.height, element.radius);
  ctx.fillStyle = element.color;
  shadow(ctx, element);
  ctx.fill();
  noShadow(ctx);
  if (element.border > 0) {
    ctx.lineWidth = element.border;
    ctx.strokeStyle = element.borderColor;
    ctx.stroke();
  }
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
