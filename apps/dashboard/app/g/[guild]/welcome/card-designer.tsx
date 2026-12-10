'use client';

import {
  CARD_MAX_HEIGHT,
  CARD_MIN_HEIGHT,
  CARD_WIDTH,
  type CardAvatarElement,
  type CardDesign,
  type CardElementKey,
  type CardTextElement,
  cardDesign,
  fitHeight,
} from '@maxwell/core/cards/design';
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useRef,
  useState,
  useTransition,
} from 'react';
import { type CardBoxes, CardCanvas, useLoadedImage } from '@/components/card-canvas';
import { rangeFill, Seg, Switch, Tabs, TextInput } from '@/components/controls';
import { useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import { useReadOnly } from '@/components/module-shell';
import { failed, type Status, StatusText } from '@/components/status-text';
import { TwoStep } from '@/components/two-step';
import { Field, Fields } from '@/components/ui';
import { shrinkImage } from '@/lib/image';
import { removeCardImage, uploadCardImage } from './actions';

type Kind = 'join' | 'leave';
type Part = 'card' | CardElementKey;

const SNAP = 12;
const UPLOAD_LIMIT = 900_000;
const MAX_SIDE = 2000;

interface Drag {
  key: CardElementKey;
  pointer: number;
  startX: number;
  startY: number;
  fromX: number;
  fromY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.round(value), min), max);
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (next: number) => void;
}) {
  const readOnly = useReadOnly();
  return (
    <Field label={label} aside={`${value}${suffix}`}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={readOnly}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ width: '100%', ...rangeFill(value, min, max) }}
      />
    </Field>
  );
}

function Color({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const readOnly = useReadOnly();
  return (
    <div className="mx-toggle-row">
      <div className="mx-row-main">
        <span className="mx-row-title">{label}</span>
      </div>
      <input
        type="color"
        aria-label={label}
        value={value.toLowerCase()}
        disabled={readOnly}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
      />
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="mx-toggle-row">
      <div className="mx-row-main">
        <span className="mx-row-title">{label}</span>
      </div>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

function ImageControls({
  kind,
  version,
  onVersion,
  onFit,
}: {
  kind: Kind;
  version: number | null;
  onVersion: (next: number | null) => void;
  onFit: (() => void) | null;
}) {
  const { guildId } = useGuild();
  const t = useT();
  const readOnly = useReadOnly();
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();

  const upload = (file: File) =>
    start(async () => {
      let blob: Blob;
      try {
        blob = await shrinkImage(file, { maxSide: MAX_SIDE, limit: UPLOAD_LIMIT });
      } catch {
        setStatus(failed(t('That image could not be read.')));
        return;
      }
      const form = new FormData();
      form.set('image', blob);
      const result = await uploadCardImage(guildId, kind, form);
      if (result.ok) {
        onVersion(result.data?.version ?? Date.now());
        setStatus(null);
      } else {
        setStatus(failed(result.error));
      }
    });

  return (
    <div className="mx-stack" style={{ gap: 8 }}>
      <div className="mx-inline" style={{ gap: 10, flexWrap: 'wrap' }}>
        {readOnly ? null : (
          <label className="mx-btn" aria-disabled={pending}>
            {version ? t('Replace image') : t('Upload image')}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="mx-sr"
              disabled={pending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) upload(file);
                event.target.value = '';
              }}
            />
          </label>
        )}
        {onFit && !readOnly ? (
          <button type="button" className="mx-btn mx-btn-ghost" onClick={onFit}>
            {t('Fit height to image')}
          </button>
        ) : null}
        {version && !readOnly ? (
          <TwoStep
            label={t('Remove')}
            confirm={t('Click again to remove')}
            ghost
            disabled={pending}
            run={() =>
              start(async () => {
                const result = await removeCardImage(guildId, kind);
                if (result.ok) {
                  onVersion(null);
                  setStatus(null);
                } else {
                  setStatus(failed(result.error));
                }
              })
            }
          />
        ) : null}
      </div>
      <StatusText status={status} />
    </div>
  );
}

function TextInspector({
  element,
  text,
  textLimit,
  onText,
  onChange,
}: {
  element: CardTextElement;
  text: string;
  textLimit: number;
  onText: (next: string) => void;
  onChange: (patch: Partial<CardTextElement>) => void;
}) {
  const t = useT();
  return (
    <>
      <Toggle label={t('Show')} checked={element.show} onChange={(show) => onChange({ show })} />
      {element.show ? (
        <>
          <Field label={t('Text')}>
            <TextInput value={text} maxLength={textLimit} onChange={onText} />
          </Field>
          <Fields>
            <Slider
              label={t('Size')}
              value={element.size}
              min={12}
              max={160}
              onChange={(size) => onChange({ size })}
            />
            <Slider
              label={t('Max width')}
              value={element.width}
              min={100}
              max={CARD_WIDTH}
              step={10}
              onChange={(width) => onChange({ width })}
            />
          </Fields>
          <Fields>
            <Field label={t('Font')}>
              <Seg
                label={t('Font')}
                value={element.font}
                options={[
                  { value: 'display', label: 'Space Grotesk' },
                  { value: 'body', label: 'Inter' },
                ]}
                onChange={(font) => onChange({ font })}
              />
            </Field>
            <Field label={t('Weight')}>
              <Seg
                label={t('Weight')}
                value={element.weight}
                options={[
                  { value: 'regular', label: t('Normal') },
                  { value: 'bold', label: t('Bold') },
                ]}
                onChange={(weight) => onChange({ weight })}
              />
            </Field>
            <Field label={t('Alignment')}>
              <Seg
                label={t('Alignment')}
                value={element.align}
                options={[
                  { value: 'left', label: t('Align left') },
                  { value: 'center', label: t('Centered') },
                  { value: 'right', label: t('Align right') },
                ]}
                onChange={(align) => onChange({ align })}
              />
            </Field>
          </Fields>
          <Color
            label={t('Color')}
            value={element.color}
            onChange={(color) => onChange({ color })}
          />
          <Toggle
            label={t('Outline')}
            checked={element.outline}
            onChange={(outline) => onChange({ outline })}
          />
          <Toggle
            label={t('Shadow')}
            checked={element.shadow}
            onChange={(shadow) => onChange({ shadow })}
          />
        </>
      ) : null}
    </>
  );
}

function AvatarInspector({
  element,
  onChange,
}: {
  element: CardAvatarElement;
  onChange: (patch: Partial<CardAvatarElement>) => void;
}) {
  const t = useT();
  return (
    <>
      <Toggle label={t('Show')} checked={element.show} onChange={(show) => onChange({ show })} />
      {element.show ? (
        <>
          <Fields>
            <Slider
              label={t('Size')}
              value={element.size}
              min={40}
              max={500}
              step={2}
              onChange={(size) => onChange({ size })}
            />
            <Slider
              label={t('Ring')}
              value={element.ring}
              min={0}
              max={40}
              onChange={(ring) => onChange({ ring })}
            />
          </Fields>
          <Field label={t('Shape')}>
            <Seg
              label={t('Shape')}
              value={element.shape}
              options={[
                { value: 'circle', label: t('Circle') },
                { value: 'rounded', label: t('Rounded') },
                { value: 'square', label: t('Square') },
              ]}
              onChange={(shape) => onChange({ shape })}
            />
          </Field>
          {element.ring > 0 ? (
            <Color
              label={t('Ring color')}
              value={element.ringColor}
              onChange={(ringColor) => onChange({ ringColor })}
            />
          ) : null}
          <Toggle
            label={t('Grayscale')}
            checked={element.grayscale}
            onChange={(grayscale) => onChange({ grayscale })}
          />
        </>
      ) : null}
    </>
  );
}

export function CardDesigner({
  kind,
  design,
  onChange,
  title,
  subtitle,
  titleText,
  subtitleText,
  onTitleText,
  onSubtitleText,
  avatarUrl,
  imageVersion,
  onImageVersion,
}: {
  kind: Kind;
  design: CardDesign;
  onChange: (next: CardDesign) => void;
  title: string;
  subtitle: string;
  titleText: string;
  subtitleText: string;
  onTitleText: (next: string) => void;
  onSubtitleText: (next: string) => void;
  avatarUrl: string | null;
  imageVersion: number | null;
  onImageVersion: (next: number | null) => void;
}) {
  const t = useT();
  const { guildId } = useGuild();
  const readOnly = useReadOnly();
  const [part, setPart] = useState<Part>('card');
  const [boxes, setBoxes] = useState<CardBoxes | null>(null);
  const [guides, setGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const imageUrl = imageVersion
    ? `/g/${guildId}/welcome/background/${kind}?v=${imageVersion}`
    : null;
  const image = useLoadedImage(design.background === 'image' ? imageUrl : null);
  const height = design.height;

  const onBoxes = useCallback((next: CardBoxes) => setBoxes(next), []);

  const patch = (key: CardElementKey, values: Partial<CardDesign[CardElementKey]>) =>
    onChange({ ...design, [key]: { ...design[key], ...values } });

  const resize = (next: number) => {
    const limit = (value: number) => Math.min(value, next);
    onChange({
      ...design,
      height: next,
      avatar: { ...design.avatar, y: limit(design.avatar.y) },
      title: { ...design.title, y: limit(design.title.y) },
      subtitle: { ...design.subtitle, y: limit(design.subtitle.y) },
    });
  };

  const move = (key: CardElementKey, x: number, y: number, snap: boolean) => {
    let nextX = clamp(x, 0, CARD_WIDTH);
    let nextY = clamp(y, 0, height);
    const centerX = snap && Math.abs(nextX - CARD_WIDTH / 2) < SNAP;
    const centerY = snap && Math.abs(nextY - height / 2) < SNAP;
    if (centerX) nextX = CARD_WIDTH / 2;
    if (centerY) nextY = Math.round(height / 2);
    setGuides({ x: centerX, y: centerY });
    patch(key, { x: nextX, y: nextY });
  };

  const down = (key: CardElementKey) => (event: PointerEvent<HTMLButtonElement>) => {
    setPart(key);
    if (readOnly) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      key,
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      fromX: design[key].x,
      fromY: design[key].y,
    };
  };

  const moveDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    const rect = stage.current?.getBoundingClientRect();
    if (!current || current.pointer !== event.pointerId || !rect || rect.width === 0) return;
    const ratio = CARD_WIDTH / rect.width;
    move(
      current.key,
      current.fromX + (event.clientX - current.startX) * ratio,
      current.fromY + (event.clientY - current.startY) * ratio,
      !event.altKey,
    );
  };

  const up = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    setGuides({ x: false, y: false });
  };

  const nudge = (key: CardElementKey) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (readOnly) return;
    const step = event.shiftKey ? 10 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const shift = delta[event.key];
    if (!shift) return;
    event.preventDefault();
    move(key, design[key].x + shift[0], design[key].y + shift[1], false);
    setGuides({ x: false, y: false });
  };

  const labels: Record<CardElementKey, string> = {
    avatar: t('Avatar'),
    title: t('Title'),
    subtitle: t('Subtitle'),
  };

  const handle = (key: CardElementKey) => {
    const box = boxes?.[key];
    if (!box) return null;
    const active = part === key;
    return (
      <button
        key={key}
        type="button"
        aria-label={labels[key]}
        aria-pressed={active}
        onPointerDown={down(key)}
        onPointerMove={moveDrag}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={nudge(key)}
        onFocus={() => setPart(key)}
        style={{
          position: 'absolute',
          left: `${(box.x / CARD_WIDTH) * 100}%`,
          top: `${(box.y / height) * 100}%`,
          width: `${(box.w / CARD_WIDTH) * 100}%`,
          height: `${(box.h / height) * 100}%`,
          minWidth: 24,
          minHeight: 24,
          padding: 0,
          background: 'transparent',
          border: active ? '2px solid #F4F4F2' : '1px dashed rgba(244, 244, 242, 0.35)',
          borderRadius: key === 'avatar' && design.avatar.shape === 'circle' ? '50%' : 6,
          cursor: readOnly ? 'pointer' : 'move',
          touchAction: 'none',
          zIndex: active ? 2 : 1,
        }}
      />
    );
  };

  const element = part === 'card' ? null : design[part];

  return (
    <div className="mx-stack" style={{ gap: 12, minWidth: 0 }}>
      <div ref={stage} style={{ position: 'relative', borderRadius: 8, userSelect: 'none' }}>
        <CardCanvas
          design={design}
          title={title}
          subtitle={subtitle}
          avatarUrl={avatarUrl}
          imageUrl={imageUrl}
          label={t('Card design')}
          onBoxes={onBoxes}
        />
        {guides.x ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '50%',
              width: 1,
              background: 'var(--mx-north)',
            }}
          />
        ) : null}
        {guides.y ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: '50%',
              height: 1,
              background: 'var(--mx-north)',
            }}
          />
        ) : null}
        {(['subtitle', 'title', 'avatar'] as const).map(handle)}
      </div>
      <Tabs
        label={t('Card part')}
        value={part}
        options={[
          { value: 'card', label: t('Card') },
          { value: 'avatar', label: labels.avatar },
          { value: 'title', label: labels.title },
          { value: 'subtitle', label: labels.subtitle },
        ]}
        onChange={setPart}
      />
      {part === 'card' ? (
        <>
          <Field label={t('Background')}>
            <Seg
              label={t('Background')}
              value={design.background}
              options={[
                { value: 'image', label: t('Image') },
                { value: 'color', label: t('Color') },
                { value: 'field', label: t('Field lines') },
              ]}
              onChange={(background) => onChange({ ...design, background })}
            />
          </Field>
          {design.background === 'image' ? (
            <ImageControls
              kind={kind}
              version={imageVersion}
              onVersion={onImageVersion}
              onFit={
                image && fitHeight(image.naturalWidth, image.naturalHeight) !== height
                  ? () => resize(fitHeight(image.naturalWidth, image.naturalHeight))
                  : null
              }
            />
          ) : null}
          <Fields>
            <Slider
              label={t('Height')}
              value={height}
              min={CARD_MIN_HEIGHT}
              max={CARD_MAX_HEIGHT}
              step={5}
              onChange={resize}
            />
            <Slider
              label={t('Corners')}
              value={design.radius}
              min={0}
              max={80}
              onChange={(radius) => onChange({ ...design, radius })}
            />
            {design.background === 'image' ? (
              <Slider
                label={t('Dim')}
                value={Math.round(design.dim * 100)}
                min={0}
                max={90}
                step={5}
                suffix="%"
                onChange={(dim) => onChange({ ...design, dim: dim / 100 })}
              />
            ) : null}
          </Fields>
          <Color
            label={t('Background color')}
            value={design.color}
            onChange={(color) => onChange({ ...design, color })}
          />
          {design.background === 'field' ? (
            <Color
              label={t('Line color')}
              value={design.accent}
              onChange={(accent) => onChange({ ...design, accent })}
            />
          ) : null}
          {readOnly ? null : (
            <div className="mx-inline">
              <TwoStep
                label={t('Start over')}
                confirm={t('Click again to reset the design')}
                ghost
                run={() => onChange(cardDesign(kind === 'join' ? 'welcome' : 'goodbye').parse({}))}
              />
            </div>
          )}
        </>
      ) : part === 'avatar' ? (
        <AvatarInspector element={design.avatar} onChange={(values) => patch('avatar', values)} />
      ) : element ? (
        <TextInspector
          element={element as CardTextElement}
          text={part === 'title' ? titleText : subtitleText}
          textLimit={part === 'title' ? 80 : 120}
          onText={part === 'title' ? onTitleText : onSubtitleText}
          onChange={(values) => patch(part, values)}
        />
      ) : null}
    </div>
  );
}
