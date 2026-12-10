'use client';

import {
  BACKGROUND_SLOT,
  CARD_MAX_ELEMENTS,
  CARD_MAX_HEIGHT,
  CARD_MAX_IMAGES,
  CARD_MIN_HEIGHT,
  CARD_WIDTH,
  type CardAvatarElement,
  type CardBackground,
  type CardDesign,
  type CardElement,
  type CardImageElement,
  type CardShapeElement,
  type CardTextElement,
  cardDesign,
  cardElement,
  cardFont,
  cardFontList,
  fitHeight,
  welcomeAssetKey,
} from '@maxwell/core/cards/design';
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useRef,
  useState,
  useTransition,
} from 'react';
import { type CardBoxes, CardCanvas, useLoadedImages } from '@/components/card-canvas';
import { NumberInput, rangeFill, Seg, Select, Switch, TextInput } from '@/components/controls';
import { useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import { useReadOnly } from '@/components/module-shell';
import { failed, type Status, StatusText } from '@/components/status-text';
import { TwoStep } from '@/components/two-step';
import { Field, Fields } from '@/components/ui';
import { shrinkImage } from '@/lib/image';
import { removeCardImage, uploadCardImage } from './actions';

type Kind = 'join' | 'leave';

const SNAP = 10;
const UPLOAD_LIMIT = 900_000;
const MAX_SIDE = 2000;
const TOKENS = ['name', 'username', 'server', 'count', 'ordinal', 'created'] as const;

interface Drag {
  id: string;
  mode: 'move' | 'resize';
  pointer: number;
  startX: number;
  startY: number;
  start: CardElement;
  centerX: number;
  centerY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.round(value), min), max);
}

function newId(taken: readonly CardElement[]): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8);
    if (/^[a-z]/.test(id) && !taken.some((element) => element.id === id)) return id;
  }
}

function scaled(element: CardElement, factor: number): CardElement {
  const f = Math.max(factor, 0.05);
  if (element.type === 'avatar') return { ...element, size: clamp(element.size * f, 24, 900) };
  if (element.type === 'text') {
    return {
      ...element,
      size: clamp(element.size * f, 8, 300),
      width: clamp(element.width * f, 20, CARD_WIDTH),
    };
  }
  const max = element.type === 'image' ? 2000 : 2400;
  return {
    ...element,
    width: clamp(element.width * f, 4, max),
    height: clamp(element.height * f, 4, max),
  };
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

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-stack" style={{ gap: 10 }}>
      <span className="mx-label">{title}</span>
      {children}
    </div>
  );
}

function useUpload(kind: Kind) {
  const { guildId } = useGuild();
  const t = useT();
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();

  const upload = (file: File, slot: string, done: (version: number, image: Blob) => void) =>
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
      const result = await uploadCardImage(guildId, kind, slot, form);
      if (result.ok) {
        setStatus(null);
        done(result.data?.version ?? Date.now(), blob);
      } else {
        setStatus(failed(result.error));
      }
    });

  const remove = (slot: string, done: () => void) =>
    start(async () => {
      const result = await removeCardImage(guildId, kind, slot);
      if (result.ok) {
        setStatus(null);
        done();
      } else {
        setStatus(failed(result.error));
      }
    });

  return { upload, remove, status, pending };
}

function FileButton({
  label,
  disabled,
  onFile,
}: {
  label: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label className="mx-btn" aria-disabled={disabled}>
      {label}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="mx-sr"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = '';
        }}
      />
    </label>
  );
}

function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  return createImageBitmap(blob).then((bitmap) => {
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  });
}

function CardInspector({
  kind,
  design,
  onChange,
  version,
  onVersion,
  background,
}: {
  kind: Kind;
  design: CardDesign;
  onChange: (next: CardDesign) => void;
  version: number | null;
  onVersion: (next: number | null) => void;
  background: HTMLImageElement | null;
}) {
  const t = useT();
  const readOnly = useReadOnly();
  const bg = design.background;
  const files = useUpload(kind);
  const setBg = (patch: Partial<CardBackground>) =>
    onChange({ ...design, background: { ...bg, ...patch } });
  const resize = (height: number) => onChange({ ...design, height });
  const fitted = background ? fitHeight(background.naturalWidth, background.naturalHeight) : null;

  return (
    <>
      <Field label={t('Background')}>
        <Seg
          label={t('Background')}
          value={bg.kind}
          options={[
            { value: 'image', label: t('Image') },
            { value: 'color', label: t('Color') },
            { value: 'gradient', label: t('Gradient') },
            { value: 'field', label: t('Field lines') },
          ]}
          onChange={(next) => setBg({ kind: next })}
        />
      </Field>
      {bg.kind === 'image' ? (
        <Group title={t('Image')}>
          {readOnly ? null : (
            <div className="mx-inline" style={{ gap: 10, flexWrap: 'wrap' }}>
              <FileButton
                label={version ? t('Replace image') : t('Upload image')}
                disabled={files.pending}
                onFile={(file) =>
                  files.upload(file, BACKGROUND_SLOT, async (next, blob) => {
                    onVersion(next);
                    const size = await imageSize(blob).catch(() => null);
                    if (size && !version) resize(fitHeight(size.width, size.height));
                  })
                }
              />
              {fitted && fitted !== design.height ? (
                <button
                  type="button"
                  className="mx-btn mx-btn-ghost"
                  onClick={() => resize(fitted)}
                >
                  {t('Fit height to image')}
                </button>
              ) : null}
              {version ? (
                <TwoStep
                  label={t('Remove')}
                  confirm={t('Click again to remove')}
                  ghost
                  disabled={files.pending}
                  run={() => files.remove(BACKGROUND_SLOT, () => onVersion(null))}
                />
              ) : null}
            </div>
          )}
          <StatusText status={files.status} />
          <Fields>
            <Slider
              label={t('Zoom')}
              value={Math.round(bg.zoom * 100)}
              min={100}
              max={400}
              step={5}
              suffix="%"
              onChange={(zoom) => setBg({ zoom: zoom / 100 })}
            />
            <Slider
              label={t('Blur')}
              value={bg.blur}
              min={0}
              max={30}
              onChange={(blur) => setBg({ blur })}
            />
            <Slider
              label={t('Horizontal')}
              value={Math.round(bg.focusX * 100)}
              min={0}
              max={100}
              suffix="%"
              onChange={(focusX) => setBg({ focusX: focusX / 100 })}
            />
            <Slider
              label={t('Vertical')}
              value={Math.round(bg.focusY * 100)}
              min={0}
              max={100}
              suffix="%"
              onChange={(focusY) => setBg({ focusY: focusY / 100 })}
            />
            <Slider
              label={t('Dim')}
              value={Math.round(bg.dim * 100)}
              min={0}
              max={95}
              step={5}
              suffix="%"
              onChange={(dim) => setBg({ dim: dim / 100 })}
            />
          </Fields>
        </Group>
      ) : null}
      <Color
        label={bg.kind === 'gradient' ? t('First color') : t('Background color')}
        value={bg.color}
        onChange={(color) => setBg({ color })}
      />
      {bg.kind === 'gradient' ? (
        <>
          <Color
            label={t('Second color')}
            value={bg.color2}
            onChange={(color2) => setBg({ color2 })}
          />
          <Slider
            label={t('Angle')}
            value={bg.angle}
            min={0}
            max={359}
            suffix="°"
            onChange={(angle) => setBg({ angle })}
          />
        </>
      ) : null}
      {bg.kind === 'field' ? (
        <Color label={t('Line color')} value={bg.accent} onChange={(accent) => setBg({ accent })} />
      ) : null}
      <Fields>
        <Slider
          label={t('Height')}
          value={design.height}
          min={CARD_MIN_HEIGHT}
          max={CARD_MAX_HEIGHT}
          step={5}
          onChange={resize}
        />
        <Slider
          label={t('Corners')}
          value={design.radius}
          min={0}
          max={120}
          onChange={(radius) => onChange({ ...design, radius })}
        />
      </Fields>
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
  );
}

function CommonInspector({
  element,
  onChange,
}: {
  element: CardElement;
  onChange: (patch: Partial<CardElement>) => void;
}) {
  const t = useT();
  return (
    <Group title={t('Placement')}>
      <Fields>
        <Field label="X">
          <NumberInput
            label="X"
            value={element.x}
            min={-200}
            max={CARD_WIDTH + 200}
            onChange={(x) => onChange({ x: clamp(x, -200, CARD_WIDTH + 200) })}
          />
        </Field>
        <Field label="Y">
          <NumberInput
            label="Y"
            value={element.y}
            min={-200}
            max={CARD_MAX_HEIGHT + 200}
            onChange={(y) => onChange({ y: clamp(y, -200, CARD_MAX_HEIGHT + 200) })}
          />
        </Field>
        <Slider
          label={t('Rotation')}
          value={element.rotation}
          min={-180}
          max={180}
          suffix="°"
          onChange={(rotation) => onChange({ rotation })}
        />
        <Slider
          label={t('Opacity')}
          value={Math.round(element.opacity * 100)}
          min={0}
          max={100}
          step={5}
          suffix="%"
          onChange={(opacity) => onChange({ opacity: opacity / 100 })}
        />
        <Slider
          label={t('Shadow')}
          value={element.shadow}
          min={0}
          max={60}
          onChange={(shadow) => onChange({ shadow })}
        />
      </Fields>
      {element.shadow > 0 ? (
        <Color
          label={t('Shadow color')}
          value={element.shadowColor}
          onChange={(shadowColor) => onChange({ shadowColor })}
        />
      ) : null}
    </Group>
  );
}

function TextInspector({
  element,
  onChange,
}: {
  element: CardTextElement;
  onChange: (patch: Partial<CardTextElement>) => void;
}) {
  const t = useT();
  const readOnly = useReadOnly();
  const font = cardFont(element.font);
  return (
    <Group title={t('Text')}>
      <TextInput
        label={t('Text')}
        value={element.content}
        maxLength={200}
        onChange={(content) => onChange({ content })}
      />
      {readOnly ? null : (
        <div className="mx-chips" role="group" aria-label={t('Insert a variable')}>
          {TOKENS.map((token) => (
            <button
              key={token}
              type="button"
              className="mx-chip mx-mono"
              style={{ border: 0, cursor: 'pointer', color: 'var(--mx-text-2)' }}
              onClick={() => onChange({ content: `${element.content}{${token}}`.slice(0, 200) })}
            >
              {`{${token}}`}
            </button>
          ))}
        </div>
      )}
      <Fields>
        <Field label={t('Font')}>
          <Select
            label={t('Font')}
            value={element.font}
            searchable
            options={cardFontList.map((entry) => ({
              value: entry.id,
              label: entry.family,
              hint: 'arabic' in entry ? t('Arabic') : undefined,
            }))}
            onChange={(next) => onChange({ font: next })}
          />
        </Field>
        {'bold' in font ? (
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
        ) : null}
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
        <Slider
          label={t('Size')}
          value={element.size}
          min={8}
          max={200}
          onChange={(size) => onChange({ size })}
        />
        <Slider
          label={t('Max width')}
          value={element.width}
          min={20}
          max={CARD_WIDTH}
          step={10}
          onChange={(width) => onChange({ width })}
        />
        <Slider
          label={t('Letter spacing')}
          value={element.spacing}
          min={-20}
          max={60}
          onChange={(spacing) => onChange({ spacing })}
        />
        <Slider
          label={t('Outline')}
          value={element.outline}
          min={0}
          max={30}
          onChange={(outline) => onChange({ outline })}
        />
      </Fields>
      <Color label={t('Color')} value={element.color} onChange={(color) => onChange({ color })} />
      {element.outline > 0 ? (
        <Color
          label={t('Outline color')}
          value={element.outlineColor}
          onChange={(outlineColor) => onChange({ outlineColor })}
        />
      ) : null}
      <Toggle
        label={t('Capital letters')}
        checked={element.uppercase}
        onChange={(uppercase) => onChange({ uppercase })}
      />
    </Group>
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
    <Group title={t('Avatar')}>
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
      <Fields>
        <Slider
          label={t('Size')}
          value={element.size}
          min={24}
          max={700}
          step={2}
          onChange={(size) => onChange({ size })}
        />
        <Slider
          label={t('Ring')}
          value={element.ring}
          min={0}
          max={60}
          onChange={(ring) => onChange({ ring })}
        />
      </Fields>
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
    </Group>
  );
}

function ImageInspector({
  kind,
  element,
  image,
  onChange,
  onVersion,
}: {
  kind: Kind;
  element: CardImageElement;
  image: HTMLImageElement | null;
  onChange: (patch: Partial<CardImageElement>) => void;
  onVersion: (next: number) => void;
}) {
  const t = useT();
  const readOnly = useReadOnly();
  const files = useUpload(kind);
  const ratio = image ? image.naturalWidth / image.naturalHeight : null;
  return (
    <Group title={t('Image')}>
      {readOnly ? null : (
        <div className="mx-inline" style={{ gap: 10, flexWrap: 'wrap' }}>
          <FileButton
            label={t('Replace image')}
            disabled={files.pending}
            onFile={(file) => files.upload(file, element.id, (next) => onVersion(next))}
          />
          {ratio && Math.abs(element.width / element.height - ratio) > 0.01 ? (
            <button
              type="button"
              className="mx-btn mx-btn-ghost"
              onClick={() => onChange({ height: clamp(element.width / ratio, 8, 2000) })}
            >
              {t('Original ratio')}
            </button>
          ) : null}
        </div>
      )}
      <StatusText status={files.status} />
      <Fields>
        <Slider
          label={t('Width')}
          value={element.width}
          min={8}
          max={1200}
          onChange={(width) => onChange({ width })}
        />
        <Slider
          label={t('Height')}
          value={element.height}
          min={8}
          max={1200}
          onChange={(height) => onChange({ height })}
        />
        <Slider
          label={t('Corners')}
          value={element.radius}
          min={0}
          max={Math.ceil(Math.min(element.width, element.height) / 2)}
          onChange={(radius) => onChange({ radius })}
        />
      </Fields>
    </Group>
  );
}

function ShapeInspector({
  element,
  onChange,
}: {
  element: CardShapeElement;
  onChange: (patch: Partial<CardShapeElement>) => void;
}) {
  const t = useT();
  return (
    <Group title={t('Shape')}>
      <Fields>
        <Slider
          label={t('Width')}
          value={element.width}
          min={4}
          max={1200}
          onChange={(width) => onChange({ width })}
        />
        <Slider
          label={t('Height')}
          value={element.height}
          min={4}
          max={1200}
          onChange={(height) => onChange({ height })}
        />
        <Slider
          label={t('Corners')}
          value={element.radius}
          min={0}
          max={Math.ceil(Math.min(element.width, element.height) / 2)}
          onChange={(radius) => onChange({ radius })}
        />
        <Slider
          label={t('Border')}
          value={element.border}
          min={0}
          max={40}
          onChange={(border) => onChange({ border })}
        />
      </Fields>
      <Color label={t('Color')} value={element.color} onChange={(color) => onChange({ color })} />
      {element.border > 0 ? (
        <Color
          label={t('Border color')}
          value={element.borderColor}
          onChange={(borderColor) => onChange({ borderColor })}
        />
      ) : null}
    </Group>
  );
}

export function CardDesigner({
  kind,
  design,
  onChange,
  text,
  avatarUrl,
  versions,
  onVersion,
}: {
  kind: Kind;
  design: CardDesign;
  onChange: (next: CardDesign) => void;
  text: (content: string) => string;
  avatarUrl: string | null;
  versions: Readonly<Record<string, number>>;
  onVersion: (key: string, version: number | null) => void;
}) {
  const t = useT();
  const { guildId } = useGuild();
  const readOnly = useReadOnly();
  const files = useUpload(kind);
  const [selected, setSelected] = useState<string>('card');
  const [boxes, setBoxes] = useState<CardBoxes>({});
  const [guides, setGuides] = useState({ x: false, y: false });
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const height = design.height;
  const elements = design.elements;

  const urlOf = (slot: string) => {
    const version = versions[welcomeAssetKey(kind, slot)];
    return version ? `/g/${guildId}/welcome/image/${kind}/${slot}?v=${version}` : null;
  };
  const imageUrls: Record<string, string | null> = {
    [BACKGROUND_SLOT]: design.background.kind === 'image' ? urlOf(BACKGROUND_SLOT) : null,
  };
  for (const element of elements) {
    if (element.type === 'image') imageUrls[element.id] = urlOf(element.id);
  }
  const images = useLoadedImages(imageUrls);
  const onBoxes = useCallback((next: CardBoxes) => setBoxes(next), []);

  const current = elements.find((element) => element.id === selected) ?? null;
  const part = current ? current.id : 'card';
  const imageCount = elements.filter((element) => element.type === 'image').length;
  const full = elements.length >= CARD_MAX_ELEMENTS;

  const replace = (id: string, next: CardElement) =>
    onChange({
      ...design,
      elements: elements.map((element) => (element.id === id ? next : element)),
    });

  const patch = (id: string, values: Partial<CardElement>) => {
    const element = elements.find((entry) => entry.id === id);
    if (element) replace(id, { ...element, ...values } as CardElement);
  };

  const add = (element: CardElement) => {
    onChange({ ...design, elements: [...elements, element] });
    setSelected(element.id);
  };

  const addText = () =>
    add(
      cardElement.parse({
        type: 'text',
        id: newId(elements),
        x: CARD_WIDTH / 2,
        y: Math.round(height / 2),
        content: t('New text'),
      }),
    );

  const addShape = () =>
    add(
      cardElement.parse({
        type: 'shape',
        id: newId(elements),
        x: CARD_WIDTH / 2,
        y: Math.round(height / 2),
        opacity: 0.8,
      }),
    );

  const addAvatar = () =>
    add(
      cardElement.parse({
        type: 'avatar',
        id: newId(elements),
        x: CARD_WIDTH / 2,
        y: Math.round(height / 2),
      }),
    );

  const addImage = (file: File) => {
    const id = newId(elements);
    files.upload(file, id, async (version, blob) => {
      onVersion(welcomeAssetKey(kind, id), version);
      const size = await imageSize(blob).catch(() => ({ width: 200, height: 200 }));
      const fit = Math.min(1, 300 / Math.max(size.width, size.height));
      add(
        cardElement.parse({
          type: 'image',
          id,
          x: CARD_WIDTH / 2,
          y: Math.round(height / 2),
          width: clamp(size.width * fit, 8, 2000),
          height: clamp(size.height * fit, 8, 2000),
        }),
      );
    });
  };

  const remove = (element: CardElement) => {
    const drop = () => {
      onChange({ ...design, elements: elements.filter((entry) => entry.id !== element.id) });
      setSelected('card');
    };
    if (element.type === 'image') {
      files.remove(element.id, () => {
        onVersion(welcomeAssetKey(kind, element.id), null);
        drop();
      });
    } else {
      drop();
    }
  };

  const duplicate = (element: CardElement) =>
    add({ ...element, id: newId(elements), x: element.x + 24, y: element.y + 24 });

  const shift = (element: CardElement, by: number) => {
    const index = elements.findIndex((entry) => entry.id === element.id);
    const target = index + by;
    if (index < 0 || target < 0 || target >= elements.length) return;
    const next = [...elements];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    onChange({ ...design, elements: next });
  };

  const moveTo = (element: CardElement, x: number, y: number, snap: boolean) => {
    let nextX = clamp(x, -200, CARD_WIDTH + 200);
    let nextY = clamp(y, -200, height + 200);
    const centerX = snap && Math.abs(nextX - CARD_WIDTH / 2) < SNAP;
    const centerY = snap && Math.abs(nextY - height / 2) < SNAP;
    if (centerX) nextX = CARD_WIDTH / 2;
    if (centerY) nextY = Math.round(height / 2);
    setGuides({ x: centerX, y: centerY });
    replace(element.id, { ...element, x: nextX, y: nextY });
  };

  const begin =
    (element: CardElement, mode: Drag['mode']) => (event: PointerEvent<HTMLElement>) => {
      setSelected(element.id);
      if (readOnly) return;
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      const rect = stage.current?.getBoundingClientRect();
      const box = boxes[element.id];
      const ratio = rect ? rect.width / CARD_WIDTH : 1;
      drag.current = {
        id: element.id,
        mode,
        pointer: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        start: element,
        centerX: rect && box ? rect.left + (box.x + box.w / 2) * ratio : event.clientX,
        centerY: rect && box ? rect.top + (box.y + box.h / 2) * ratio : event.clientY,
      };
    };

  const follow = (event: PointerEvent<HTMLElement>) => {
    const active = drag.current;
    const rect = stage.current?.getBoundingClientRect();
    if (!active || active.pointer !== event.pointerId || !rect || rect.width === 0) return;
    if (active.mode === 'move') {
      const ratio = CARD_WIDTH / rect.width;
      moveTo(
        active.start,
        active.start.x + (event.clientX - active.startX) * ratio,
        active.start.y + (event.clientY - active.startY) * ratio,
        !event.altKey,
      );
      return;
    }
    const from = Math.hypot(active.startX - active.centerX, active.startY - active.centerY);
    const to = Math.hypot(event.clientX - active.centerX, event.clientY - active.centerY);
    if (from > 4) replace(active.id, scaled(active.start, to / from));
  };

  const end = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    setGuides({ x: false, y: false });
  };

  const nudge = (element: CardElement) => (event: KeyboardEvent<HTMLElement>) => {
    if (readOnly) return;
    const step = event.shiftKey ? 10 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();
    moveTo(element, element.x + move[0], element.y + move[1], false);
    setGuides({ x: false, y: false });
  };

  const labelOf = (element: CardElement) => {
    if (element.type === 'text') return element.content.trim() || t('Text');
    if (element.type === 'avatar') return t('Avatar');
    if (element.type === 'image') return t('Image');
    return t('Shape');
  };

  const handle = (element: CardElement) => {
    const box = boxes[element.id];
    if (!box || element.hidden) return null;
    const active = part === element.id;
    return (
      <div
        key={element.id}
        role="button"
        tabIndex={0}
        aria-label={labelOf(element)}
        aria-pressed={active}
        className={active ? 'mx-card-handle mx-card-handle-on' : 'mx-card-handle'}
        onPointerDown={begin(element, 'move')}
        onPointerMove={follow}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={nudge(element)}
        onFocus={() => setSelected(element.id)}
        style={{
          left: `${(box.x / CARD_WIDTH) * 100}%`,
          top: `${(box.y / height) * 100}%`,
          width: `${(box.w / CARD_WIDTH) * 100}%`,
          height: `${(box.h / height) * 100}%`,
          transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
          borderRadius: element.type === 'avatar' && element.shape === 'circle' ? '50%' : 6,
          cursor: readOnly ? 'pointer' : 'move',
          zIndex: active ? 3 : 1,
        }}
      >
        {active && !readOnly ? (
          <span
            className="mx-card-knob"
            aria-hidden="true"
            onPointerDown={begin(element, 'resize')}
            onPointerMove={follow}
            onPointerUp={end}
            onPointerCancel={end}
          />
        ) : null}
      </div>
    );
  };

  const layers = [...elements].reverse();

  return (
    <div className="mx-stack" style={{ gap: 12, minWidth: 0 }}>
      <div className="mx-card-stage">
        <div ref={stage} style={{ position: 'relative', userSelect: 'none' }}>
          <CardCanvas
            design={design}
            text={text}
            avatarUrl={avatarUrl}
            imageUrls={imageUrls}
            label={t('Card design')}
            onBoxes={onBoxes}
          />
          {guides.x ? <div className="mx-card-guide mx-card-guide-x" aria-hidden="true" /> : null}
          {guides.y ? <div className="mx-card-guide mx-card-guide-y" aria-hidden="true" /> : null}
          {elements.map(handle)}
        </div>
        <div className="mx-card-layers" role="group" aria-label={t('Layers')}>
          <button
            type="button"
            className="mx-chip"
            aria-pressed={part === 'card'}
            onClick={() => setSelected('card')}
          >
            {t('Card')}
          </button>
          {layers.map((element) => (
            <button
              key={element.id}
              type="button"
              className="mx-chip"
              aria-pressed={part === element.id}
              onClick={() => setSelected(element.id)}
              style={element.hidden ? { opacity: 0.5 } : undefined}
            >
              {labelOf(element).slice(0, 24)}
            </button>
          ))}
        </div>
      </div>

      {readOnly ? null : (
        <div className="mx-inline" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="mx-btn mx-btn-ghost" disabled={full} onClick={addText}>
            {t('Add text')}
          </button>
          <FileButton
            label={t('Add image')}
            disabled={full || imageCount >= CARD_MAX_IMAGES || files.pending}
            onFile={addImage}
          />
          <button type="button" className="mx-btn mx-btn-ghost" disabled={full} onClick={addShape}>
            {t('Add shape')}
          </button>
          {elements.some((element) => element.type === 'avatar') ? null : (
            <button
              type="button"
              className="mx-btn mx-btn-ghost"
              disabled={full}
              onClick={addAvatar}
            >
              {t('Add avatar')}
            </button>
          )}
          <StatusText status={files.status} />
        </div>
      )}

      {current ? (
        <>
          {readOnly ? null : (
            <div className="mx-inline" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mx-btn mx-btn-ghost"
                disabled={elements.at(-1)?.id === current.id}
                onClick={() => shift(current, 1)}
              >
                {t('Bring forward')}
              </button>
              <button
                type="button"
                className="mx-btn mx-btn-ghost"
                disabled={elements[0]?.id === current.id}
                onClick={() => shift(current, -1)}
              >
                {t('Send backward')}
              </button>
              {current.type === 'image' ? null : (
                <button
                  type="button"
                  className="mx-btn mx-btn-ghost"
                  disabled={full}
                  onClick={() => duplicate(current)}
                >
                  {t('Duplicate')}
                </button>
              )}
              <button
                type="button"
                className="mx-btn mx-btn-ghost"
                onClick={() => patch(current.id, { hidden: !current.hidden })}
              >
                {current.hidden ? t('Show') : t('Hide')}
              </button>
              <TwoStep
                label={t('Delete')}
                confirm={t('Click again to delete')}
                danger
                disabled={files.pending}
                run={() => remove(current)}
              />
            </div>
          )}
          {current.type === 'text' ? (
            <TextInspector element={current} onChange={(values) => patch(current.id, values)} />
          ) : current.type === 'avatar' ? (
            <AvatarInspector element={current} onChange={(values) => patch(current.id, values)} />
          ) : current.type === 'image' ? (
            <ImageInspector
              kind={kind}
              element={current}
              image={images[current.id] ?? null}
              onChange={(values) => patch(current.id, values)}
              onVersion={(version) => onVersion(welcomeAssetKey(kind, current.id), version)}
            />
          ) : (
            <ShapeInspector element={current} onChange={(values) => patch(current.id, values)} />
          )}
          <CommonInspector element={current} onChange={(values) => patch(current.id, values)} />
        </>
      ) : (
        <CardInspector
          kind={kind}
          design={design}
          onChange={onChange}
          version={versions[welcomeAssetKey(kind)] ?? null}
          onVersion={(version) => onVersion(welcomeAssetKey(kind), version)}
          background={images[BACKGROUND_SLOT] ?? null}
        />
      )}
    </div>
  );
}
