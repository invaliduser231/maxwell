import { createCanvas, type Image } from '@napi-rs/canvas';
import {
  backdrop,
  type Ctx,
  cover,
  fitText,
  progress,
  roundRect,
  text,
  withAlpha,
} from '../../cards/draw.js';
import type { Box } from '../../cards/shrink.js';
import { type CardStyle, defaultStyle, fonts, registerFonts } from '../../cards/theme.js';

export interface AlbumSlot {
  number: number;
  name: string;
  color: string;
  image: Image | null;
  owned: boolean;
}

export interface Album {
  title: string;
  reward: string | null;
  slots: AlbumSlot[];
}

export const ALBUM_MAX = 240;
const W = 1200;
const PAD = 48;
const HEADER = 196;
const SLOT_MAX = 190;
const RATIO = 1.4;

function balanced(count: number, wanted: number): number {
  let best = wanted;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let columns = Math.max(4, wanted - 2); columns <= Math.min(16, wanted + 2); columns++) {
    const empty = (columns - (count % columns)) % columns;
    const score = empty * 10 + Math.abs(columns - wanted) - (columns > wanted ? 0.5 : 0);
    if (score < bestScore) {
      best = columns;
      bestScore = score;
    }
  }
  return best;
}

export function albumLayout(count: number): {
  columns: number;
  slot: number;
  gap: number;
  left: number;
  height: number;
} {
  const wanted = Math.min(Math.max(Math.ceil(Math.sqrt(count * 1.9)), 4), 16);
  const columns = Math.max(1, Math.min(count, balanced(count, wanted)));
  const inner = W - PAD * 2;
  const fit = inner / (columns + (columns - 1) * 0.08);
  const slot = Math.min(SLOT_MAX, fit);
  const gap = Math.max(6, slot * 0.08);
  const rows = Math.max(1, Math.ceil(count / columns));
  const used = columns * slot + (columns - 1) * gap;
  return {
    columns,
    slot,
    gap,
    left: PAD + (inner - used) / 2,
    height: Math.round(HEADER + rows * (slot * RATIO + gap) - gap + PAD),
  };
}

export function slotBox(count: number): Box {
  const { slot } = albumLayout(count);
  return { w: Math.ceil(slot), h: Math.ceil(slot * RATIO) };
}

function owned(ctx: Ctx, slot: AlbumSlot, w: number, h: number, style: CardStyle): void {
  const radius = w * 0.08;
  ctx.save();
  roundRect(ctx, 0, 0, w, h, radius);
  ctx.clip();
  if (slot.image) {
    cover(ctx, slot.image, w, h);
  } else {
    ctx.fillStyle = style.theme.track;
    ctx.fillRect(0, 0, w, h);
    const initial = [...slot.name.trim()][0]?.toUpperCase() ?? '?';
    text(
      ctx,
      initial,
      w / 2,
      h / 2 + w * 0.18,
      `700 ${Math.round(w * 0.5)}px "${fonts.display}"`,
      slot.color,
      'center',
    );
  }
  if (w >= 96) {
    const shade = ctx.createLinearGradient(0, h * 0.62, 0, h);
    shade.addColorStop(0, withAlpha(style.theme.background, 0));
    shade.addColorStop(1, withAlpha(style.theme.background, 0.85));
    ctx.fillStyle = shade;
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    text(
      ctx,
      `#${slot.number}`,
      w - w * 0.08,
      h - w * 0.08,
      `500 ${Math.round(w * 0.12)}px "${fonts.display}"`,
      style.theme.text,
      'right',
    );
  }
  ctx.restore();
  roundRect(ctx, 1.5, 1.5, w - 3, h - 3, radius);
  ctx.lineWidth = Math.max(2, w * 0.025);
  ctx.strokeStyle = slot.color;
  ctx.stroke();
}

function missing(ctx: Ctx, slot: AlbumSlot, w: number, h: number, style: CardStyle): void {
  const { theme } = style;
  const radius = w * 0.08;
  roundRect(ctx, 0, 0, w, h, radius);
  ctx.fillStyle = withAlpha(theme.track, 0.45);
  ctx.fill();
  ctx.save();
  ctx.setLineDash([Math.max(4, w * 0.06), Math.max(3, w * 0.045)]);
  roundRect(ctx, 1.5, 1.5, w - 3, h - 3, radius);
  ctx.lineWidth = Math.max(1.5, w * 0.014);
  ctx.strokeStyle = withAlpha(theme.muted, 0.55);
  ctx.stroke();
  ctx.restore();

  const number = fitText(
    ctx,
    `#${slot.number}`,
    w * 0.84,
    (s) => `600 ${s}px "${fonts.display}"`,
    [0.3, 0.26, 0.22, 0.18].map((f) => Math.round(w * f)),
  );
  text(ctx, number.text, w / 2, h * 0.5, number.font, withAlpha(theme.text, 0.72), 'center');
  if (w >= 84) {
    const name = fitText(
      ctx,
      slot.name,
      w * 0.86,
      (s) => `500 ${s}px "${fonts.body}"`,
      [0.12, 0.105, 0.09].map((f) => Math.round(w * f)),
    );
    text(ctx, name.text, w / 2, h * 0.5 + w * 0.2, name.font, theme.muted, 'center');
  }
  ctx.beginPath();
  ctx.arc(w / 2, h - w * 0.13, Math.max(3, w * 0.035), 0, Math.PI * 2);
  ctx.fillStyle = slot.color;
  ctx.fill();
}

export async function renderAlbum(album: Album, style: CardStyle = defaultStyle): Promise<Buffer> {
  registerFonts();
  const slots = album.slots.slice(0, ALBUM_MAX);
  const layout = albumLayout(slots.length);
  const canvas = createCanvas(W, layout.height);
  const ctx = canvas.getContext('2d');
  const { theme } = style;
  const calm: CardStyle =
    style.backdrop.kind === 'field' ? { ...style, backdrop: { kind: 'plain' } } : style;
  backdrop(ctx, W, layout.height, calm, {
    glow: { x: W * 0.18, y: 40, r: 560, alpha: 0.2 },
    lines: { cx: W * 0.82, baseline: -120, radii: [220, 300, 390, 490], start: 0.22 },
  });

  const have = slots.filter((slot) => slot.owned).length;
  const count = `${have} / ${slots.length}`;
  ctx.font = `600 52px "${fonts.display}"`;
  const countWidth = ctx.measureText(count).width;
  const title = fitText(
    ctx,
    album.title,
    W - PAD * 2 - countWidth - 40,
    (s) => `600 ${s}px "${fonts.display}"`,
    [60, 52, 44, 38],
  );
  text(ctx, title.text, PAD, 104, title.font, theme.text);
  text(ctx, count, W - PAD, 104, `600 52px "${fonts.display}"`, theme.accent, 'right');
  if (album.reward) {
    const reward = fitText(
      ctx,
      album.reward,
      W - PAD * 2,
      (s) => `400 ${s}px "${fonts.body}"`,
      [26, 22],
    );
    text(ctx, reward.text, PAD, 144, reward.font, theme.muted);
  }
  progress(ctx, PAD, 164, W - PAD * 2, 10, slots.length > 0 ? have / slots.length : 0, theme);
  ctx.restore();

  const h = layout.slot * RATIO;
  slots.forEach((slot, index) => {
    const column = index % layout.columns;
    const row = Math.floor(index / layout.columns);
    ctx.save();
    ctx.translate(
      layout.left + column * (layout.slot + layout.gap),
      HEADER + row * (h + layout.gap),
    );
    if (slot.owned) owned(ctx, slot, layout.slot, h, style);
    else missing(ctx, slot, layout.slot, h, style);
    ctx.restore();
  });
  return canvas.encode('png');
}
