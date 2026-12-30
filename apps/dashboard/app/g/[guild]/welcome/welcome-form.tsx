'use client';

import { welcomeAssetKey } from '@maxwell/core/cards/design';
import type { WelcomeConfig } from '@maxwell/core/modules/welcome';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { CardCanvas } from '@/components/card-canvas';
import {
  ChannelSelect,
  RoleMulti,
  RoleSelect,
  Seg,
  Select,
  Switch,
  Tabs,
  TextArea,
  TextInput,
  ToggleRow,
} from '@/components/controls';
import { EmojiPicker } from '@/components/emoji-picker';
import { Figures } from '@/components/figures';
import { useChannelName, useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import { MessagePreview } from '@/components/message-preview';
import { useDraft } from '@/components/module-shell';
import { outcome, type Status, StatusText } from '@/components/status-text';
import { TwoStep } from '@/components/two-step';
import { Avatar, Column, Empty, Field, Fields, Grid, Panel, PanelBody, Row } from '@/components/ui';
import { runAction } from '@/lib/actions';
import type { Key, Translator } from '@/lib/i18n';
import { minutesLabel } from '@/lib/time';
import { CardDesigner } from './card-designer';

export interface Sample {
  id: string;
  name: string;
  username: string;
  avatarUrl: string;
  server: string;
  members: number | null;
  created: string;
}

type SendAs = 'channel' | 'dm' | 'both' | 'none';
type Target = 'join' | 'dm';
type CardKind = 'join' | 'leave';

export type ImageVersions = Record<string, number>;

interface Images {
  versions: ImageVersions;
  setVersion: (key: string, version: number | null) => void;
}

const lookOptions: { value: 'style' | 'custom'; label: Key }[] = [
  { value: 'style', label: 'Cards style' },
  { value: 'custom', label: 'Own design' },
];

const sendAsOptions: { value: SendAs; label: Key }[] = [
  { value: 'channel', label: 'Channel message' },
  { value: 'dm', label: 'Direct message' },
  { value: 'both', label: 'Both' },
  { value: 'none', label: 'Nothing' },
];

const tokens = ['user', 'name', 'username', 'server', 'count', 'ordinal', 'created'] as const;

const delays = [5, 10, 30, 60, 1440, 10080];

function ordinal(t: Translator, value: number): string {
  if (t.lang === 'de') return `${t.count(value)}.`;
  if (t.lang === 'es') return `${t.count(value)}.º`;
  const tens = value % 100;
  if (tens >= 11 && tens <= 13) return `${t.count(value)}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th';
  return `${t.count(value)}${suffix}`;
}

function variables(t: Translator, sample: Sample, offset = 0): Record<string, string> {
  const members = sample.members === null ? null : Math.max(sample.members + offset, 0);
  return {
    user: `@${sample.name}`,
    name: sample.name,
    username: sample.username,
    id: sample.id,
    server: sample.server,
    count: members === null ? '?' : t.count(members),
    ordinal: members === null ? '?' : ordinal(t, members),
    created: sample.created,
  };
}

function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{([a-z]+)\}/gi, (match, key: string) => vars[key.toLowerCase()] ?? match);
}

function cardVars(t: Translator, sample: Sample, kind: CardKind): Record<string, string> {
  const vars = variables(t, sample, kind === 'leave' ? -1 : 0);
  return { ...vars, user: sample.name };
}

function useCardText(sample: Sample, kind: CardKind): (content: string) => string {
  const t = useT();
  const key = JSON.stringify(cardVars(t, sample, kind));
  return useMemo(() => {
    const vars = JSON.parse(key) as Record<string, string>;
    return (content: string) => fill(content, vars);
  }, [key]);
}

function CardSettings({
  kind,
  settings,
  onChange,
  sample,
  images,
}: {
  kind: CardKind;
  settings: WelcomeConfig['join'] | WelcomeConfig['leave'];
  onChange: (patch: Partial<WelcomeConfig['join'] & WelcomeConfig['leave']>) => void;
  sample: Sample;
  images: Images;
}) {
  const t = useT();
  const text = useCardText(sample, kind);
  return (
    <>
      <Field label={t('Look')}>
        <Seg
          label={t('Look')}
          value={settings.cardLook}
          options={lookOptions.map((option) => ({ ...option, label: t(option.label) }))}
          onChange={(cardLook) => onChange({ cardLook })}
        />
      </Field>
      {settings.cardLook === 'custom' ? (
        <CardDesigner
          kind={kind}
          design={settings.design}
          onChange={(design) => onChange({ design })}
          text={text}
          avatarUrl={sample.avatarUrl}
          versions={images.versions}
          onVersion={images.setVersion}
        />
      ) : (
        <Fields>
          <Field label={t('Card title')}>
            <TextInput
              value={settings.cardTitle}
              maxLength={80}
              onChange={(cardTitle) => onChange({ cardTitle })}
            />
          </Field>
          <Field label={t('Card subtitle')}>
            <TextInput
              value={settings.cardSubtitle}
              maxLength={120}
              onChange={(cardSubtitle) => onChange({ cardSubtitle })}
            />
          </Field>
        </Fields>
      )}
    </>
  );
}

function CustomCard({
  kind,
  settings,
  sample,
  versions,
}: {
  kind: CardKind;
  settings: WelcomeConfig['join'] | WelcomeConfig['leave'];
  sample: Sample;
  versions: ImageVersions;
}) {
  const { guildId } = useGuild();
  const text = useCardText(sample, kind);
  const url = (slot: string) => {
    const version = versions[welcomeAssetKey(kind, slot)];
    return version ? `/g/${guildId}/welcome/image/${kind}/${slot}?v=${version}` : null;
  };
  const imageUrls: Record<string, string | null> = { background: url('background') };
  for (const element of settings.design.elements) {
    if (element.type === 'image') imageUrls[element.id] = url(element.id);
  }
  return (
    <div style={{ width: '100%', maxWidth: 420 }}>
      <CardCanvas
        design={settings.design}
        text={text}
        avatarUrl={sample.avatarUrl}
        imageUrls={imageUrls}
        label={kind === 'join' ? settings.cardTitle : settings.cardSubtitle}
      />
    </div>
  );
}

function Card({
  title,
  subtitle,
  sample,
  muted,
}: {
  title: string;
  subtitle: string;
  sample: Sample;
  muted?: boolean;
}) {
  return (
    <div
      role="img"
      aria-label={`${title}, ${subtitle}`}
      style={{
        width: '100%',
        maxWidth: 420,
        borderRadius: 8,
        background: muted ? 'var(--mx-field)' : 'var(--mx-raised)',
        borderLeft: `4px solid ${muted ? 'var(--mx-faint)' : 'var(--mx-north)'}`,
        padding: '16px 18px',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
      }}
    >
      <Avatar src={sample.avatarUrl} name={sample.name} size={56} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span
          className="mx-ellipsis"
          style={{ fontFamily: 'var(--mx-display)', fontWeight: 700, fontSize: 18 }}
        >
          {title}
        </span>
        <span className="mx-sub mx-ellipsis">{subtitle}</span>
      </div>
    </div>
  );
}

function sendAsOf(value: WelcomeConfig): SendAs {
  if (value.join.enabled && value.dm.enabled) return 'both';
  if (value.join.enabled) return 'channel';
  if (value.dm.enabled) return 'dm';
  return 'none';
}

function MessagePanel({ sample, images }: { sample: Sample; images: Images }) {
  const t = useT();
  const { value, set, readOnly } = useDraft<WelcomeConfig>();
  const sendAs = sendAsOf(value);
  const channel = sendAs === 'channel' || sendAs === 'both';
  const direct = sendAs === 'dm' || sendAs === 'both';
  const [target, setTarget] = useState<Target>('join');
  const active: Target = channel && direct ? target : direct ? 'dm' : 'join';
  const refs = { join: useRef<HTMLTextAreaElement>(null), dm: useRef<HTMLTextAreaElement>(null) };
  const length = (active === 'dm' ? value.dm.message : value.join.message).length;

  const setJoin = (patch: Partial<WelcomeConfig['join']>) =>
    set({ join: { ...value.join, ...patch } });
  const setDm = (patch: Partial<WelcomeConfig['dm']>) => set({ dm: { ...value.dm, ...patch } });

  const insert = (token: string) => {
    const text = `{${token}}`;
    const current = active === 'dm' ? value.dm.message : value.join.message;
    const area = refs[active].current;
    const start = area?.selectionStart ?? current.length;
    const end = area?.selectionEnd ?? current.length;
    const next = `${current.slice(0, start)}${text}${current.slice(end)}`.slice(0, 2000);
    if (active === 'dm') setDm({ message: next });
    else setJoin({ message: next });
    requestAnimationFrame(() => {
      if (!area) return;
      area.focus();
      area.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const box = (which: Target, label: string, message: string, onChange: (v: string) => void) => (
    <label className="mx-field">
      <span className="mx-label">{label}</span>
      <textarea
        ref={refs[which]}
        className="mx-textarea"
        rows={4}
        maxLength={2000}
        value={message}
        readOnly={readOnly}
        onFocus={() => setTarget(which)}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );

  return (
    <Panel
      title={t('Welcome message')}
      id="w-msg"
      actions={
        <span className="mx-sub">
          {t.count(length)} / {t.count(2000)}
        </span>
      }
    >
      <PanelBody>
        <Fields>
          <Field label={t('Send as')}>
            <Select
              value={sendAs}
              options={sendAsOptions.map((option) => ({ ...option, label: t(option.label) }))}
              onChange={(next) =>
                set({
                  join: { ...value.join, enabled: next === 'channel' || next === 'both' },
                  dm: { ...value.dm, enabled: next === 'dm' || next === 'both' },
                })
              }
            />
          </Field>
          {channel ? (
            <Field label={t('Channel')}>
              <ChannelSelect
                value={value.join.channelId}
                onChange={(channelId) => setJoin({ channelId })}
              />
            </Field>
          ) : null}
        </Fields>
        {channel
          ? box('join', t('Message'), value.join.message, (message) => setJoin({ message }))
          : null}
        {direct
          ? box('dm', t('Direct message'), value.dm.message, (message) => setDm({ message }))
          : null}
        {(channel || direct) && !readOnly ? (
          <div className="mx-chips" role="group" aria-label={t('Insert a variable')}>
            {tokens.map((token) => (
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
        ) : null}
      </PanelBody>
      {channel ? (
        <div style={{ borderTop: '1px solid var(--mx-line)' }}>
          <Row title={t('Ping the member')}>
            <Switch
              label={t('Ping the member')}
              checked={value.join.ping}
              onChange={(ping) => setJoin({ ping })}
            />
          </Row>
          <Row title={t('Welcome card')}>
            <Switch
              label={t('Welcome card')}
              checked={value.join.card}
              onChange={(card) => setJoin({ card })}
            />
          </Row>
          {value.join.card ? (
            <PanelBody>
              <CardSettings
                kind="join"
                settings={value.join}
                onChange={setJoin}
                sample={sample}
                images={images}
              />
            </PanelBody>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}

function RulesGate({ posted }: { posted: { channelId: string; messageId: string } | null }) {
  const t = useT();
  const { value, set, readOnly } = useDraft<WelcomeConfig>();
  const { guildId } = useGuild();
  const channelName = useChannelName();
  const router = useRouter();
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();
  const rules = value.rules;
  const setRules = (patch: Partial<WelcomeConfig['rules']>) =>
    set({ rules: { ...rules, ...patch } });

  useEffect(() => {
    if (!status || status.error) return;
    const timer = setTimeout(() => router.refresh(), 2500);
    return () => clearTimeout(timer);
  }, [status, router]);

  const run = (action: 'rules.publish' | 'rules.remove', done: string) =>
    start(async () => {
      const result = await runAction(guildId, 'welcome', action);
      setStatus(outcome(result, done));
    });

  const ready = Boolean(rules.channelId && rules.roleId && rules.emoji);
  const where = rules.channelId ? channelName(rules.channelId) : null;

  return (
    <>
      <Row
        title={t('Rules gate')}
        sub={where ? t('A reaction on the rules post in {channel}', { channel: where }) : undefined}
      >
        <Switch
          label={t('Rules gate')}
          checked={rules.enabled}
          onChange={(enabled) => setRules({ enabled })}
        />
      </Row>
      {rules.enabled ? (
        <PanelBody>
          <Fields>
            <Field label={t('Rules channel')}>
              <ChannelSelect
                value={rules.channelId}
                onChange={(channelId) => setRules({ channelId })}
              />
            </Field>
            <Field label={t('Role for accepting')}>
              <RoleSelect value={rules.roleId} onChange={(roleId) => setRules({ roleId })} />
            </Field>
            <Field label={t('Reaction')}>
              <EmojiPicker
                value={rules.emoji || null}
                label={t('Reaction')}
                onChange={(emoji) => setRules({ emoji: emoji ?? '' })}
              />
            </Field>
            <Field label={t('Existing message ID')}>
              <TextInput
                mono
                value={rules.messageId ?? ''}
                placeholder={t('Optional')}
                maxLength={21}
                onChange={(next) => {
                  const id = next.replace(/\D/g, '');
                  setRules({ messageId: id || null });
                }}
              />
            </Field>
          </Fields>
          {rules.messageId ? null : (
            <>
              <Field label={t('Title')}>
                <TextInput
                  value={rules.title}
                  maxLength={256}
                  onChange={(title) => setRules({ title })}
                />
              </Field>
              <Field
                label={t('Rules')}
                aside={`${t.count(rules.content.length)} / ${t.count(3800)}`}
              >
                <TextArea
                  value={rules.content}
                  rows={5}
                  maxLength={3800}
                  onChange={(content) => setRules({ content })}
                />
              </Field>
            </>
          )}
          <ToggleRow
            title={t('Take the role back when the reaction goes')}
            checked={rules.removeOnUnreact}
            onChange={(removeOnUnreact) => setRules({ removeOnUnreact })}
          />
          {readOnly ? (
            posted ? (
              <span className="mx-sub">
                {t('Posted in {channel}', { channel: channelName(posted.channelId) })}
              </span>
            ) : null
          ) : (
            <div className="mx-inline">
              <button
                type="button"
                className="mx-btn"
                disabled={pending || !ready}
                onClick={() =>
                  run('rules.publish', rules.messageId || posted ? 'Updating.' : 'Posting.')
                }
              >
                {rules.messageId
                  ? t('Add the reaction')
                  : posted
                    ? t('Update post')
                    : t('Post rules')}
              </button>
              {posted && !rules.messageId ? (
                <TwoStep
                  label={t('Remove post')}
                  danger
                  disabled={pending}
                  run={() => run('rules.remove', 'Removing.')}
                />
              ) : null}
              {status ? (
                <StatusText status={status} />
              ) : posted && !rules.messageId ? (
                <span className="mx-sub">
                  {t('Posted in {channel}', { channel: channelName(posted.channelId) })}
                </span>
              ) : null}
            </div>
          )}
        </PanelBody>
      ) : null}
    </>
  );
}

function JoinPanel({ posted }: { posted: { channelId: string; messageId: string } | null }) {
  const t = useT();
  const { value, set, update } = useDraft<WelcomeConfig>();
  const delay = value.delayedRoles[0]?.delayMinutes ?? 10;
  const gate = value.rules.enabled && value.rules.roleId !== null;
  const options = (delays.includes(delay) ? delays : [...delays, delay].sort((a, b) => a - b)).map(
    (minutes) => {
      const span = minutesLabel(t, minutes);
      return {
        value: String(minutes),
        label: gate ? t('{span} after the rules', { span }) : t('{span} after joining', { span }),
      };
    },
  );

  return (
    <Panel title={t('On join')} id="w-join">
      <PanelBody>
        <div className="mx-field">
          <span className="mx-label">{t('Roles later')}</span>
          <RoleMulti
            value={value.delayedRoles.map((entry) => entry.roleId)}
            onChange={(ids) =>
              update((previous) => ({
                ...previous,
                delayedRoles: ids.slice(0, 10).map((roleId) => ({
                  roleId,
                  delayMinutes:
                    previous.delayedRoles.find((entry) => entry.roleId === roleId)?.delayMinutes ??
                    delay,
                })),
              }))
            }
          />
        </div>
        {value.delayedRoles.length > 0 ? (
          <Fields>
            <Field label={t('Give roles')}>
              <Select
                label={t('Give roles')}
                value={String(delay)}
                options={options}
                onChange={(next) =>
                  update((previous) => ({
                    ...previous,
                    delayedRoles: previous.delayedRoles.map((entry) => ({
                      ...entry,
                      delayMinutes: Number(next),
                    })),
                  }))
                }
              />
            </Field>
          </Fields>
        ) : null}
      </PanelBody>
      <div style={{ borderTop: '1px solid var(--mx-line)' }}>
        <Row title={t('Skip bots')}>
          <Switch
            label={t('Skip bots')}
            checked={value.ignoreBots}
            onChange={(ignoreBots) => set({ ignoreBots })}
          />
        </Row>
        <RulesGate posted={posted} />
      </div>
    </Panel>
  );
}

function GoodbyePanel({ sample, images }: { sample: Sample; images: Images }) {
  const t = useT();
  const { value, set } = useDraft<WelcomeConfig>();
  const leave = value.leave;
  const setLeave = (patch: Partial<WelcomeConfig['leave']>) =>
    set({ leave: { ...leave, ...patch } });

  return (
    <Panel
      title={t('Goodbye')}
      id="w-bye"
      actions={
        <Switch
          label={t('Goodbye message')}
          checked={leave.enabled}
          onChange={(enabled) => setLeave({ enabled })}
        />
      }
    >
      {leave.enabled ? (
        <PanelBody>
          <Fields>
            <Field label={t('Channel')}>
              <ChannelSelect
                value={leave.channelId}
                onChange={(channelId) => setLeave({ channelId })}
              />
            </Field>
          </Fields>
          <Field label={t('Message')}>
            <TextInput
              value={leave.message}
              maxLength={2000}
              onChange={(message) => setLeave({ message })}
            />
          </Field>
          <ToggleRow
            title={t('Goodbye card')}
            checked={leave.card}
            onChange={(card) => setLeave({ card })}
          />
          {leave.card ? (
            <CardSettings
              kind="leave"
              settings={leave}
              onChange={setLeave}
              sample={sample}
              images={images}
            />
          ) : null}
        </PanelBody>
      ) : null}
    </Panel>
  );
}

function PreviewPanel({
  kind: side,
  sample,
  versions,
}: {
  kind: 'join' | 'leave';
  sample: Sample;
  versions: ImageVersions;
}) {
  const t = useT();
  const { value, readOnly } = useDraft<WelcomeConfig>();
  const { guildId, userId } = useGuild();
  const channelName = useChannelName();
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();
  const vars = variables(t, sample);
  const leaveVars = variables(t, sample, -1);
  const plain = { ...vars, user: sample.name };
  const plainLeave = { ...leaveVars, user: sample.name };
  const arriving = side === 'join';
  const kind = !arriving ? null : value.join.enabled ? 'join' : value.dm.enabled ? 'dm' : null;
  const empty = arriving ? !value.join.enabled && !value.dm.enabled : !value.leave.enabled;

  const test = () =>
    start(async () => {
      if (!kind) return;
      const result = await runAction(guildId, 'welcome', 'preview', { userId, kind });
      setStatus(outcome(result, 'Sent.'));
    });

  return (
    <Panel
      title={t('Preview')}
      id="w-prev"
      actions={
        <>
          <span className="mx-sub">{t('As @{name}', { name: sample.username })}</span>
          {readOnly || !kind ? null : (
            <button type="button" className="mx-btn mx-btn-ghost" disabled={pending} onClick={test}>
              {t('Send test')}
            </button>
          )}
          <StatusText status={status} />
        </>
      }
    >
      {empty ? (
        <Empty mood="sleeping">{t('Nothing is sent yet.')}</Empty>
      ) : (
        <PanelBody>
          <div className="mx-preview">
            {arriving && value.join.enabled ? (
              <>
                <span className="mx-sub">
                  {value.join.channelId ? channelName(value.join.channelId) : t('No channel')}
                </span>
                <MessagePreview content={value.join.message} vars={vars}>
                  {value.join.card && value.join.cardLook === 'custom' ? (
                    <CustomCard
                      kind="join"
                      settings={value.join}
                      sample={sample}
                      versions={versions}
                    />
                  ) : value.join.card ? (
                    <Card
                      title={fill(value.join.cardTitle, plain)}
                      subtitle={fill(value.join.cardSubtitle, plain)}
                      sample={sample}
                    />
                  ) : null}
                </MessagePreview>
              </>
            ) : null}
            {arriving && value.dm.enabled ? (
              <>
                <span className="mx-sub">
                  {t('Direct message to {name}', { name: sample.name })}
                </span>
                <MessagePreview
                  content={value.dm.message}
                  vars={vars}
                  divided={value.join.enabled}
                />
              </>
            ) : null}
            {!arriving && value.leave.enabled ? (
              <>
                <span className="mx-sub">
                  {value.leave.channelId ? channelName(value.leave.channelId) : t('No channel')}
                </span>
                <MessagePreview
                  content={value.leave.message}
                  vars={leaveVars}
                  divided={value.join.enabled || value.dm.enabled}
                >
                  {value.leave.card && value.leave.cardLook === 'custom' ? (
                    <CustomCard
                      kind="leave"
                      settings={value.leave}
                      sample={sample}
                      versions={versions}
                    />
                  ) : value.leave.card ? (
                    <Card
                      title={fill(value.leave.cardTitle, plainLeave)}
                      subtitle={fill(value.leave.cardSubtitle, plainLeave)}
                      sample={sample}
                      muted
                    />
                  ) : null}
                </MessagePreview>
              </>
            ) : null}
          </div>
        </PanelBody>
      )}
    </Panel>
  );
}

type Tab = 'join' | 'rules' | 'leave';

export function WelcomeForm({
  rulesPost,
  recent,
  sample,
  imageVersions,
}: {
  rulesPost: { channelId: string; messageId: string } | null;
  recent: { joined: number; accepted: number; quickLeaves: number };
  sample: Sample;
  imageVersions: ImageVersions;
}) {
  const t = useT();
  const [versions, setVersions] = useState(imageVersions);
  const images: Images = {
    versions,
    setVersion: (key, version) =>
      setVersions((current) => {
        const next = { ...current };
        if (version === null) delete next[key];
        else next[key] = version;
        return next;
      }),
  };
  const [tab, setTab] = useState<Tab>('join');
  return (
    <>
      <Tabs
        label={t('Welcome')}
        value={tab}
        options={[
          { value: 'join', label: t('Welcome') },
          { value: 'rules', label: t('Rules and roles') },
          { value: 'leave', label: t('Goodbye') },
        ]}
        onChange={setTab}
      />
      {tab === 'join' ? (
        <Figures
          label={t('Last 7 days')}
          items={[
            { label: t('Joined, 7 days'), value: t.count(recent.joined) },
            { label: t('Passed the gate'), value: t.count(recent.accepted) },
            { label: t('Left within a day'), value: t.count(recent.quickLeaves) },
          ]}
        />
      ) : null}
      <Grid>
        <Column span={tab === 'rules' ? 8 : 7}>
          {tab === 'join' ? <MessagePanel sample={sample} images={images} /> : null}
          {tab === 'rules' ? <JoinPanel posted={rulesPost} /> : null}
          {tab === 'leave' ? <GoodbyePanel sample={sample} images={images} /> : null}
        </Column>
        {tab === 'rules' ? null : (
          <Column span={5}>
            <PreviewPanel kind={tab} sample={sample} versions={versions} />
          </Column>
        )}
      </Grid>
    </>
  );
}
