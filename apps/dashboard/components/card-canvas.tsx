'use client';

import {
  type CardBox,
  type CardDesign,
  type CardElementKey,
  cardFontFamilies,
  cardFontFiles,
  cardFonts,
  cardFontWeight,
  cardSize,
  drawCard,
} from '@maxwell/core/cards/design';
import { useEffect, useRef, useState } from 'react';

const SCALE = 1.2;

export type CardBoxes = Record<CardElementKey, CardBox | null>;

let fontsLoading: Promise<void> | null = null;

function loadFonts(): Promise<void> {
  fontsLoading ??= Promise.all(
    cardFonts.flatMap((font) =>
      (['regular', 'bold'] as const).map(async (weight) => {
        const face = new FontFace(
          cardFontFamilies[font],
          `url(/card-fonts/${cardFontFiles[font][weight]})`,
          { weight: String(cardFontWeight(font, weight)) },
        );
        document.fonts.add(await face.load());
      }),
    ),
  )
    .then(() => undefined)
    .catch(() => undefined);
  return fontsLoading;
}

export function useLoadedImage(url: string | null): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) {
      setImage(null);
      return;
    }
    let live = true;
    const next = new Image();
    next.decoding = 'async';
    next.onload = () => {
      if (live) setImage(next);
    };
    next.onerror = () => {
      if (live) setImage(null);
    };
    next.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return image;
}

export function CardCanvas({
  design,
  title,
  subtitle,
  avatarUrl,
  imageUrl,
  label,
  onBoxes,
}: {
  design: CardDesign;
  title: string;
  subtitle: string;
  avatarUrl: string | null;
  imageUrl: string | null;
  label: string;
  onBoxes?: (boxes: CardBoxes) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fonts, setFonts] = useState(0);
  const avatar = useLoadedImage(avatarUrl);
  const background = useLoadedImage(design.background === 'image' ? imageUrl : null);

  useEffect(() => {
    let live = true;
    loadFonts().then(() => {
      if (live) setFonts((count) => count + 1);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    void fonts;
    const size = cardSize(design, SCALE);
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const boxes = drawCard<HTMLImageElement>(
      ctx,
      design,
      { title, subtitle, avatar, background },
      SCALE,
    );
    onBoxes?.(boxes);
  }, [design, title, subtitle, avatar, background, fonts, onBoxes]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      style={{
        display: 'block',
        width: '100%',
        height: 'auto',
        aspectRatio: `1000 / ${design.height}`,
      }}
    />
  );
}
