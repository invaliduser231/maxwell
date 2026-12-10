'use client';

import {
  type CardBox,
  type CardDesign,
  cardFont,
  cardFontFace,
  cardSize,
  drawCard,
} from '@maxwell/core/cards/design';
import { useEffect, useMemo, useRef, useState } from 'react';

const SCALE = 1.2;
const FALLBACK = 'cairo';

export type CardBoxes = Record<string, CardBox>;

const loaded = new Map<string, Promise<void>>();

export function loadCardFont(id: string, weight: 'regular' | 'bold'): Promise<void> {
  const face = cardFontFace(id, weight);
  const known = loaded.get(face.file);
  if (known) return known;
  const font = new FontFace(cardFont(id).family, `url(/card-fonts/${face.file})`, {
    weight: String(face.weight),
  });
  const done = font
    .load()
    .then((ready) => {
      document.fonts.add(ready);
    })
    .catch(() => undefined);
  loaded.set(face.file, done);
  return done;
}

function useFonts(design: CardDesign): number {
  const [version, setVersion] = useState(0);
  const wanted = useMemo(() => {
    const keys = new Set<string>([`${FALLBACK}:regular`, `${FALLBACK}:bold`]);
    for (const element of design.elements) {
      if (element.type === 'text') keys.add(`${element.font}:${element.weight}`);
    }
    return [...keys].sort().join(',');
  }, [design.elements]);

  useEffect(() => {
    let live = true;
    const jobs = wanted.split(',').map((key) => {
      const [id = 'display', weight] = key.split(':');
      return loadCardFont(id, weight === 'bold' ? 'bold' : 'regular');
    });
    Promise.all(jobs).then(() => {
      if (live) setVersion((count) => count + 1);
    });
    return () => {
      live = false;
    };
  }, [wanted]);
  return version;
}

export function useLoadedImages(
  urls: Readonly<Record<string, string | null>>,
): Record<string, HTMLImageElement | null> {
  const [images, setImages] = useState<Record<string, HTMLImageElement | null>>({});
  const key = JSON.stringify(urls);

  useEffect(() => {
    const wanted = JSON.parse(key) as Record<string, string | null>;
    let live = true;
    setImages((current) => {
      const next: Record<string, HTMLImageElement | null> = {};
      for (const [slot, url] of Object.entries(wanted)) {
        const have = current[slot];
        next[slot] = url && have?.dataset.url === url ? have : null;
      }
      return next;
    });
    for (const [slot, url] of Object.entries(wanted)) {
      if (!url) continue;
      const image = new Image();
      image.decoding = 'async';
      image.dataset.url = url;
      image.onload = () => {
        if (live) setImages((current) => ({ ...current, [slot]: image }));
      };
      image.src = url;
    }
    return () => {
      live = false;
    };
  }, [key]);
  return images;
}

const prepare = (text: string, font: string) => ({
  text,
  font: `${font}, "${cardFont(FALLBACK).family}"`,
});

export function CardCanvas({
  design,
  text,
  avatarUrl,
  imageUrls,
  label,
  onBoxes,
}: {
  design: CardDesign;
  text: (content: string) => string;
  avatarUrl: string | null;
  imageUrls: Readonly<Record<string, string | null>>;
  label: string;
  onBoxes?: (boxes: CardBoxes) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fonts = useFonts(design);
  const images = useLoadedImages({ ...imageUrls, $avatar: avatarUrl });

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
      {
        text,
        avatar: images.$avatar ?? null,
        background: images.background ?? null,
        images,
        prepare,
      },
      SCALE,
    );
    onBoxes?.(boxes);
  }, [design, text, images, fonts, onBoxes]);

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
