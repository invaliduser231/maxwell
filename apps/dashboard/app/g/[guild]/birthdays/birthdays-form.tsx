'use client';

import { type BirthdaysConfig, birthdayVariables } from '@maxwell/core/modules/birthdays';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { ChannelSelect, RoleMulti, RoleSelect, Select, Switch } from '@/components/controls';
import { useChannelName, useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import { MessagePreview } from '@/components/message-preview';
import { useDraft } from '@/components/module-shell';
import { outcome, type Status, StatusText } from '@/components/status-text';
import { TwoStep } from '@/components/two-step';
import { Avatar, Column, Empty, Field, Fields, Grid, Panel, PanelBody, Row } from '@/components/ui';
import { removeBirthday } from './actions';

export interface Upcoming {
  userId: string;
  month: number;
  day: number;
  days: number;
  name: string;
  avatar: string | null;
}

const hours = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: `${String(hour).padStart(2, '0')}:00`,
}));

function useDate() {
  const t = useT();
  const format = new Intl.DateTimeFormat(t.lang, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  return (month: number, day: number) => format.format(Date.UTC(2000, month - 1, day));
}

function WishesPanel() {
  const t = useT();
  const { value, set, readOnly } = useDraft<BirthdaysConfig>();
  const area = useRef<HTMLTextAreaElement>(null);

  const insert = (token: string) => {
    const text = `{${token}}`;
    const start = area.current?.selectionStart ?? value.message.length;
    const end = area.current?.selectionEnd ?? value.message.length;
    set({
      message: `${value.message.slice(0, start)}${text}${value.message.slice(end)}`.slice(0, 2000),
    });
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <Panel
      title={t('Birthday wishes')}
      id="b-wishes"
      actions={
        <span className="mx-sub">
          {t.count(value.message.length)} / {t.count(2000)}
        </span>
      }
    >
      <PanelBody>
        <Fields>
          <Field label={t('Channel')}>
            <ChannelSelect value={value.channelId} onChange={(channelId) => set({ channelId })} />
          </Field>
          <Field label={t('Time of day')} hint={t('In the timezone of the community.')}>
            <Select
              label={t('Time of day')}
              value={String(value.hour)}
              options={hours}
              onChange={(hour) => set({ hour: Number(hour) })}
            />
          </Field>
        </Fields>
        <label className="mx-field">
          <span className="mx-label">{t('Message')}</span>
          <textarea
            ref={area}
            className="mx-textarea"
            rows={3}
            maxLength={2000}
            value={value.message}
            readOnly={readOnly}
            onChange={(event) => set({ message: event.target.value })}
          />
        </label>
        {readOnly ? null : (
          <div className="mx-chips" role="group" aria-label={t('Insert a variable')}>
            {birthdayVariables.map((token) => (
              <button
                key={token}
                type="button"
                className="mx-chip mx-mono"
                style={{ border: 0, cursor: 'pointer', color: 'var(--mx-text-2)' }}
                onClick={() => insert(token)}
              >
                {`{${token}}`}
              </button>
            ))}
          </div>
        )}
      </PanelBody>
      <div style={{ borderTop: '1px solid var(--mx-line)' }}>
        <Row title={t('Ping the member')}>
          <Switch
            label={t('Ping the member')}
            checked={value.ping}
            onChange={(ping) => set({ ping })}
          />
        </Row>
      </div>
    </Panel>
  );
}

function RolePanel() {
  const t = useT();
  const { value, set } = useDraft<BirthdaysConfig>();
  return (
    <Panel title={t('Birthday role')} id="b-role">
      <PanelBody>
        <Field label={t('Role')} hint={t('Members keep it for 24 hours.')}>
          <RoleSelect value={value.roleId} onChange={(roleId) => set({ roleId })} />
        </Field>
        <Field label={t('Who can save a birthday')} hint={t('Everyone when no role is picked.')}>
          <RoleMulti
            value={value.requiredRoleIds}
            onChange={(requiredRoleIds) => set({ requiredRoleIds })}
          />
        </Field>
      </PanelBody>
    </Panel>
  );
}

function PreviewPanel({ viewer }: { viewer: { id: string; name: string } }) {
  const t = useT();
  const { value } = useDraft<BirthdaysConfig>();
  const { guildName } = useGuild();
  const channelName = useChannelName();
  const vars = { user: `@${viewer.name}`, name: viewer.name, server: guildName };
  return (
    <Panel title={t('Preview')} id="b-preview">
      {value.channelId && value.message.trim() ? (
        <PanelBody>
          <div className="mx-preview">
            <span className="mx-sub">{channelName(value.channelId)}</span>
            <MessagePreview content={value.message} vars={vars} />
          </div>
        </PanelBody>
      ) : (
        <Empty mood="sleeping">{t('Nothing is sent yet.')}</Empty>
      )}
    </Panel>
  );
}

function UpcomingPanel({ upcoming, total }: { upcoming: Upcoming[]; total: number }) {
  const t = useT();
  const { guildId } = useGuild();
  const { readOnly } = useDraft<BirthdaysConfig>();
  const router = useRouter();
  const date = useDate();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<Status>(null);

  const remove = (userId: string) =>
    start(async () => {
      const result = await removeBirthday(guildId, userId);
      setStatus(outcome(result));
      if (result.ok) router.refresh();
    });

  const when = (days: number) =>
    days === 0
      ? t('Today')
      : days === 1
        ? t('Tomorrow')
        : t('{n, plural, one {in # day} other {in # days}}', { n: days });

  return (
    <Panel
      title={t('Upcoming birthdays')}
      id="b-list"
      actions={
        <>
          {total > 0 ? (
            <span className="mx-sub">{t('{count} saved', { count: t.count(total) })}</span>
          ) : null}
          <StatusText status={status} />
        </>
      }
    >
      {upcoming.length === 0 ? (
        <Empty mood="sleeping">
          <div className="mx-stack" style={{ alignItems: 'center' }}>
            <span>{t('No birthdays saved yet.')}</span>
            <span className="mx-sub">
              {t('Members save theirs with {command}.', { command: 'm!birthday 14.03' })}
            </span>
          </div>
        </Empty>
      ) : (
        <div>
          {upcoming.map((entry) => (
            <Row
              key={entry.userId}
              leading={<Avatar src={entry.avatar} name={entry.name} size={28} />}
              title={entry.name}
              sub={`${date(entry.month, entry.day)}, ${when(entry.days)}`}
            >
              {readOnly ? null : (
                <TwoStep
                  label={t('Remove')}
                  ghost
                  disabled={pending}
                  ariaLabel={t('Remove {name}', { name: entry.name })}
                  run={() => remove(entry.userId)}
                />
              )}
            </Row>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function BirthdaysForm({
  upcoming,
  total,
  viewer,
}: {
  upcoming: Upcoming[];
  total: number;
  viewer: { id: string; name: string };
}) {
  return (
    <Grid>
      <Column span={7}>
        <WishesPanel />
        <RolePanel />
      </Column>
      <Column span={5}>
        <PreviewPanel viewer={viewer} />
        <UpcomingPanel upcoming={upcoming} total={total} />
      </Column>
    </Grid>
  );
}
