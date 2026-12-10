import { describe, expect, it } from 'vitest';
import {
  type CardContext,
  type CardImage,
  cardDesign,
  drawCard,
  fitHeight,
} from '../src/cards/design.js';
import { welcomeConfig } from '../src/modules/welcome.js';

function fakeContext() {
  const calls: string[] = [];
  const ctx: CardContext<CardImage> & { calls: string[] } = {
    calls,
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    scale: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    arcTo: () => {},
    rect: () => {},
    fill: () => {},
    stroke: () => calls.push('stroke'),
    clip: () => {},
    fillRect: () => {},
    drawImage: () => calls.push('drawImage'),
    measureText(text: string) {
      const size = Number(/(\d+)px/.exec(this.font)?.[1] ?? 10);
      return { width: text.length * size * 0.5 };
    },
    fillText: (text: string) => calls.push(`fillText:${text}`),
    strokeText: () => calls.push('strokeText'),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
  };
  return ctx;
}

describe('card design', () => {
  it('fills the welcome and goodbye defaults', () => {
    const config = welcomeConfig.parse({});
    expect(config.join.cardLook).toBe('style');
    expect(config.join.design.avatar.grayscale).toBe(false);
    expect(config.leave.design.avatar.grayscale).toBe(true);
    expect(config.join.design.title).toMatchObject({ x: 500, y: 300, size: 60 });
  });

  it('keeps stored designs and fills missing parts', () => {
    const design = cardDesign('welcome').parse({ height: 333, title: { y: 40, outline: true } });
    expect(design.height).toBe(333);
    expect(design.title).toMatchObject({ y: 40, outline: true, size: 60 });
    expect(design.subtitle.y).toBe(356);
  });

  it('rejects colors and sizes out of range', () => {
    expect(cardDesign('welcome').safeParse({ color: 'red' }).success).toBe(false);
    expect(cardDesign('welcome').safeParse({ height: 100 }).success).toBe(false);
  });

  it('fits the card height to an image', () => {
    expect(fitHeight(1200, 400)).toBe(333);
    expect(fitHeight(400, 1600)).toBe(1000);
    expect(fitHeight(4000, 100)).toBe(250);
  });

  it('draws every shown element and returns their boxes', () => {
    const ctx = fakeContext();
    const design = cardDesign('welcome').parse({ title: { align: 'left', x: 100, outline: true } });
    const boxes = drawCard(ctx, design, {
      title: 'Welcome, Lena',
      subtitle: 'Member #7',
      avatar: { width: 64, height: 64 },
      background: null,
    });
    expect(ctx.calls).toContain('fillText:Welcome, Lena');
    expect(ctx.calls).toContain('strokeText');
    expect(boxes.title?.x).toBe(100);
    expect(boxes.avatar).toEqual({ x: 402, y: 48, w: 196, h: 196 });
    expect(ctx.calls.filter((call) => call === 'save').length).toBe(
      ctx.calls.filter((call) => call === 'restore').length,
    );
  });

  it('shrinks long text and cuts it when it still does not fit', () => {
    const ctx = fakeContext();
    const design = cardDesign('welcome').parse({ title: { width: 200 } });
    drawCard(ctx, design, {
      title: 'A very long name that will never fit into two hundred units',
      subtitle: '',
      avatar: null,
      background: null,
    });
    const drawn = ctx.calls.find((call) => call.startsWith('fillText:A'));
    expect(drawn?.endsWith('…')).toBe(true);
  });

  it('skips hidden elements', () => {
    const ctx = fakeContext();
    const design = cardDesign('goodbye').parse({
      avatar: { show: false },
      subtitle: { show: false },
    });
    const boxes = drawCard(ctx, design, {
      title: 'Bye',
      subtitle: 'gone',
      avatar: null,
      background: null,
    });
    expect(boxes.avatar).toBeNull();
    expect(boxes.subtitle).toBeNull();
    expect(ctx.calls).not.toContain('fillText:gone');
  });
});
