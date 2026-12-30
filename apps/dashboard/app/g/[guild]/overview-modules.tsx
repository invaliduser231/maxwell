'use client';

import type { SetupGap } from '@maxwell/core/modules/setup';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Switch } from '@/components/controls';
import { useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import { Glyph, LockIcon } from '@/components/ui';
import { VoteBanner } from '@/components/vote-lock';
import { setModuleEnabled } from '@/lib/actions';
import type { Key } from '@/lib/i18n';

export interface ModuleTile {
  key: string;
  name: string;
  icon: string;
  enabled: boolean;
  gap: SetupGap | null;
  editable: boolean;
  locked: boolean;
}

export interface TileGroup {
  title: string;
  tiles: ModuleTile[];
}

const gapNames: Record<SetupGap, Key> = {
  channel: 'No channel yet',
  panel: 'No panel yet',
  rules: 'Nothing active yet',
  empty: 'Not set up yet',
};

export function ModuleList({ groups }: { groups: TileGroup[] }) {
  const { guildId } = useGuild();
  const t = useT();
  const tiles = groups.flatMap((group) => group.tiles);
  const [states, setStates] = useState(() =>
    Object.fromEntries(tiles.map((tile) => [tile.key, tile.enabled])),
  );
  const [failed, setFailed] = useState<{ key: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const incoming = tiles.map((tile) => `${tile.key}:${tile.enabled}`).join(',');
  const seen = useRef(incoming);

  useEffect(() => {
    if (incoming === seen.current) return;
    seen.current = incoming;
    setStates(
      Object.fromEntries(
        incoming.split(',').map((entry) => {
          const [key = '', on] = entry.split(':');
          return [key, on === 'true'];
        }),
      ),
    );
  }, [incoming]);

  const toggle = (tile: ModuleTile) => {
    const next = !states[tile.key];
    setStates((previous) => ({ ...previous, [tile.key]: next }));
    setFailed(null);
    setBusy(tile.key);
    start(async () => {
      const result = await setModuleEnabled(guildId, tile.key, next).catch(() => null);
      setBusy(null);
      if (!result?.ok) {
        setStates((previous) => ({ ...previous, [tile.key]: !next }));
        setFailed({
          key: tile.key,
          text: result && !result.ok ? t.raw(result.error) : t('That did not work.'),
        });
      }
    });
  };

  return (
    <div className="mx-modules">
      {tiles.some((tile) => tile.locked) ? <VoteBanner /> : null}
      {groups.map((group) => (
        <section key={group.title} className="mx-panel" aria-label={group.title}>
          <div className="mx-panel-head">
            <h2>{group.title}</h2>
          </div>
          <ul className="mx-module-list">
            {group.tiles.map((tile) => {
              const on = states[tile.key] ?? false;
              const note =
                failed?.key === tile.key
                  ? failed.text
                  : on && tile.gap
                    ? t(gapNames[tile.gap])
                    : null;
              return (
                <li key={tile.key} className={on ? 'mx-module' : 'mx-module mx-module-off'}>
                  <Link className="mx-pick" href={`/g/${guildId}/${tile.key}`}>
                    <Glyph name={tile.icon} size={22} />
                    <span className="mx-module-name">
                      <span className="mx-ellipsis">{tile.name}</span>
                      {note ? <span className="mx-module-note">{note}</span> : null}
                    </span>
                  </Link>
                  {tile.locked ? <LockIcon label={t('Locked until you vote')} /> : null}
                  <Switch
                    checked={on}
                    label={
                      on
                        ? t('{name} on', { name: tile.name })
                        : t('{name} off', { name: tile.name })
                    }
                    disabled={!tile.editable || tile.locked || busy === tile.key}
                    onChange={() => toggle(tile)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
