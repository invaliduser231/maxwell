import { createCanvas, type Image } from '@napi-rs/canvas';
import { avatar, backdrop, type Ctx, fadeDown, fitText, shade, text, withAlpha } from './draw.js';
import { type CardStyle, defaultStyle, fonts, registerFonts } from './theme.js';

export interface ShipSide {
  name: string;
  avatar: Image;
}

export interface ShipCard {
  left: ShipSide;
  right: ShipSide;
  percent: number;
  title: string;
  verdict: string;
  style?: CardStyle;
}

const W = 1000;
const H = 460;
const FACE = 190;
const FACE_Y = 78;
const LEFT_X = 92;
const RIGHT_X = W - 92 - FACE;
const HEART = { x: 500, y: 172, w: 230, h: 210 };

function heart(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const top = y - h / 2;
  const half = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, top + h * 0.24);
  ctx.bezierCurveTo(x, top + h * 0.06, x - half * 0.28, top, x - half * 0.52, top);
  ctx.bezierCurveTo(x - half * 0.86, top, x - half, top + h * 0.2, x - half, top + h * 0.34);
  ctx.bezierCurveTo(x - half, top + h * 0.58, x - half * 0.42, top + h * 0.78, x, top + h);
  ctx.bezierCurveTo(
    x + half * 0.42,
    top + h * 0.78,
    x + half,
    top + h * 0.58,
    x + half,
    top + h * 0.34,
  );
  ctx.bezierCurveTo(x + half, top + h * 0.2, x + half * 0.86, top, x + half * 0.52, top);
  ctx.bezierCurveTo(x + half * 0.28, top, x, top + h * 0.06, x, top + h * 0.24);
  ctx.closePath();
}

function fill(ctx: Ctx, percent: number, accent: string): void {
  const { x, y, w, h } = HEART;
  const top = y - h / 2;
  const level = top + h * (1 - Math.min(Math.max(percent, 0), 100) / 100);
  const left = x - w / 2 - 4;
  const right = x + w / 2 + 4;
  const wave = percent > 0 && percent < 100 ? 7 : 0;
  ctx.beginPath();
  ctx.moveTo(left, top + h + 4);
  ctx.lineTo(left, level);
  const steps = 24;
  for (let step = 0; step <= steps; step++) {
    const at = left + ((right - left) * step) / steps;
    ctx.lineTo(at, level + Math.sin((step / steps) * Math.PI * 2.4 + 0.9) * wave);
  }
  ctx.lineTo(right, top + h + 4);
  ctx.closePath();
  const gradient = ctx.createLinearGradient(0, level, 0, top + h);
  gradient.addColorStop(0, accent);
  gradient.addColorStop(1, shade(accent, -0.28));
  ctx.fillStyle = gradient;
  ctx.fill();
}

function crack(ctx: Ctx, color: string): void {
  const { x, y, h } = HEART;
  const top = y - h / 2;
  ctx.beginPath();
  ctx.moveTo(x, top + h * 0.3);
  ctx.lineTo(x - 16, top + h * 0.46);
  ctx.lineTo(x + 12, top + h * 0.6);
  ctx.lineTo(x - 10, top + h * 0.76);
  ctx.lineTo(x, top + h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineJoin = 'miter';
  ctx.stroke();
}

function bond(ctx: Ctx, percent: number, color: string): void {
  const y = FACE_Y + FACE / 2;
  ctx.save();
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = withAlpha(color, percent >= 50 ? 0.7 : 0.4);
  ctx.setLineDash(percent >= 50 ? [] : [4, 18]);
  ctx.beginPath();
  ctx.moveTo(LEFT_X + FACE + 14, y);
  ctx.lineTo(RIGHT_X - 14, y);
  ctx.stroke();
  ctx.restore();
}

export async function renderShip(card: ShipCard): Promise<Buffer> {
  registerFonts();
  const style = card.style ?? defaultStyle;
  const { theme } = style;
  const percent = Math.round(Math.min(Math.max(card.percent, 0), 100));
  const tone = percent >= 30 ? theme.accent : theme.muted;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  backdrop(
    ctx,
    W,
    H,
    style,
    {
      glow: { x: HEART.x, y: HEART.y, r: 300 + percent * 2, alpha: 0.08 + percent / 500 },
      lines: { cx: HEART.x, baseline: HEART.y + 20, radii: [150, 205, 265, 330], start: 0.3 },
    },
    tone,
  );
  fadeDown(ctx, W, 250, 345, theme.background);
  ctx.fillStyle = withAlpha(theme.background, 0.92);
  ctx.fillRect(0, 345, W, H - 345);

  bond(ctx, percent, tone);
  avatar(ctx, card.left.avatar, LEFT_X, FACE_Y, FACE, tone, 7);
  avatar(ctx, card.right.avatar, RIGHT_X, FACE_Y, FACE, tone, 7);

  heart(ctx, HEART.x, HEART.y, HEART.w, HEART.h);
  ctx.fillStyle = theme.track;
  ctx.fill();
  ctx.save();
  heart(ctx, HEART.x, HEART.y, HEART.w, HEART.h);
  ctx.clip();
  fill(ctx, percent, theme.accent);
  ctx.restore();
  if (percent < 10) crack(ctx, theme.background);
  heart(ctx, HEART.x, HEART.y, HEART.w, HEART.h);
  ctx.lineWidth = 6;
  ctx.strokeStyle = tone;
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = withAlpha(theme.background, 0.6);
  ctx.shadowBlur = 12;
  text(
    ctx,
    `${percent}%`,
    HEART.x,
    HEART.y + 14,
    `700 52px "${fonts.display}"`,
    theme.text,
    'center',
  );
  ctx.restore();

  for (const [side, x] of [
    [card.left, LEFT_X],
    [card.right, RIGHT_X],
  ] as const) {
    const name = fitText(ctx, side.name, 250, (s) => `500 ${s}px "${fonts.body}"`, [26, 22, 19]);
    text(ctx, name.text, x + FACE / 2, FACE_Y + FACE + 50, name.font, theme.muted, 'center');
  }

  const title = fitText(ctx, card.title, 900, (s) => `700 ${s}px "${fonts.display}"`, [52, 44, 38]);
  text(ctx, title.text, W / 2, 392, title.font, theme.text, 'center');
  const verdict = fitText(
    ctx,
    card.verdict,
    900,
    (s) => `500 ${s}px "${fonts.body}"`,
    [25, 22, 19],
  );
  text(ctx, verdict.text, W / 2, 432, verdict.font, theme.muted, 'center');

  return canvas.encode('png');
}
