import { describe, expect, it } from 'vitest';
import {
  type CardContext,
  type CardImage,
  cardDesign,
  cardFont,
  cardFontFace,
  drawCard,
  fitHeight,
  welcomeAssetKey,
} from '../src/cards/design.js';
import { welcomeConfig } from '../src/modules/welcome.js';

function fakeContext() {
  const calls: string[] = [];
  const ctx: CardContext<CardImage> & { calls: string[] } = {
    calls,
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    scale: () => {},
    translate: () => {},
    rotate: () => calls.push('rotate'),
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
    createLinearGradient: () => ({ addColorStop: () => calls.push('gradient') }),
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
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  };
  return ctx;
}

const plain = (content: string) => content.replace('{name}', 'Lena').replace('{count}', '7');

describe('card design', () => {
  it('fills the welcome and goodbye defaults', () => {
    const config = welcomeConfig.parse({});
    expect(config.join.cardLook).toBe('style');
    expect(config.join.design.elements.map((element) => element.id)).toEqual([
      'avatar',
      'title',
      'subtitle',
    ]);
    expect(config.leave.design.elements[0]).toMatchObject({ type: 'avatar', grayscale: true });
    expect(config.leave.design.background.accent).toBe('#8A8F98');
    expect(config.join.design.elements[1]).toMatchObject({ content: 'Welcome, {name}', size: 60 });
  });

  it('keeps stored designs and fills missing fields', () => {
    const design = cardDesign('welcome').parse({
      height: 333,
      elements: [{ type: 'text', id: 'a', x: 10, y: 40, content: 'Hi' }],
    });
    expect(design.height).toBe(333);
    expect(design.background.kind).toBe('field');
    expect(design.elements[0]).toMatchObject({ font: 'display', outline: 0, rotation: 0 });
  });

  it('rejects broken designs', () => {
    const schema = cardDesign('welcome');
    expect(schema.safeParse({ background: { color: 'red' } }).success).toBe(false);
    expect(schema.safeParse({ height: 100 }).success).toBe(false);
    expect(
      schema.safeParse({
        elements: [
          { type: 'shape', id: 'a', x: 0, y: 0 },
          { type: 'shape', id: 'a', x: 0, y: 0 },
        ],
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ elements: [{ type: 'text', id: 'a', x: 0, y: 0, font: 'comic' }] })
        .success,
    ).toBe(false);
  });

  it('falls back to the regular face when a font has no bold', () => {
    expect(cardFontFace('bebas', 'bold').file).toBe('BebasNeue-Regular.ttf');
    expect(cardFontFace('display', 'bold').file).toBe('SpaceGrotesk-Bold.ttf');
    expect(cardFont('missing').id).toBe('display');
  });

  it('fits the card height to an image', () => {
    expect(fitHeight(1200, 400)).toBe(333);
    expect(fitHeight(400, 1600)).toBe(1000);
    expect(fitHeight(8000, 100)).toBe(200);
  });

  it('names image assets per card and slot', () => {
    expect(welcomeAssetKey('join')).toBe('welcome-join');
    expect(welcomeAssetKey('leave', 'logo')).toBe('welcome-leave-logo');
  });

  it('draws the layers in order and returns their boxes', () => {
    const ctx = fakeContext();
    const design = cardDesign('welcome').parse({
      background: { kind: 'gradient' },
      elements: [
        { type: 'shape', id: 'bar', x: 500, y: 300, width: 600, height: 100 },
        { type: 'avatar', id: 'avatar', x: 500, y: 146 },
        {
          type: 'text',
          id: 'title',
          x: 100,
          y: 300,
          align: 'left',
          outline: 3,
          rotation: 10,
          content: 'Welcome, {name}',
        },
        { type: 'image', id: 'logo', x: 900, y: 80, width: 100, height: 50 },
      ],
    });
    const boxes = drawCard(ctx, design, {
      text: plain,
      avatar: { width: 64, height: 64 },
      background: null,
      images: { logo: { width: 200, height: 100 } },
    });
    expect(ctx.calls).toContain('gradient');
    expect(ctx.calls).toContain('fillText:Welcome, Lena');
    expect(ctx.calls).toContain('strokeText');
    expect(ctx.calls).toContain('rotate');
    expect(ctx.calls.filter((call) => call === 'drawImage')).toHaveLength(2);
    expect(boxes.title).toMatchObject({ x: 100, rotation: 10 });
    expect(boxes.avatar).toEqual({ x: 402, y: 48, w: 196, h: 196, rotation: 0 });
    expect(boxes.bar).toEqual({ x: 200, y: 250, w: 600, h: 100, rotation: 0 });
    expect(ctx.calls.filter((call) => call === 'save').length).toBe(
      ctx.calls.filter((call) => call === 'restore').length,
    );
  });

  it('shrinks long text and cuts it when it still does not fit', () => {
    const ctx = fakeContext();
    const design = cardDesign('welcome').parse({
      elements: [
        {
          type: 'text',
          id: 't',
          x: 500,
          y: 100,
          width: 200,
          uppercase: true,
          content: 'A very long name that will never fit',
        },
      ],
    });
    drawCard(ctx, design, { text: plain, avatar: null, background: null });
    const drawn = ctx.calls.find((call) => call.startsWith('fillText:A'));
    expect(drawn?.endsWith('…')).toBe(true);
    expect(drawn).toContain('A VERY LONG');
  });

  it('skips hidden layers but still reports where they are', () => {
    const ctx = fakeContext();
    const design = cardDesign('goodbye').parse({
      elements: [{ type: 'text', id: 't', x: 500, y: 100, hidden: true, content: 'gone' }],
    });
    const boxes = drawCard(ctx, design, { text: plain, avatar: null, background: null });
    expect(ctx.calls).not.toContain('fillText:gone');
    expect(boxes.t).toBeDefined();
  });
});
