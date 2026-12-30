'use client';

import type {
  AutomodAction,
  AutomodConfig,
  AutomodMode,
  AutomodRuleKey,
} from '@maxwell/core/modules/automod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState, useTransition } from 'react';
import {
  ChannelMulti,
  ChannelSelect,
  NumberInput,
  RoleMulti,
  RoleSelect,
  Seg,
  Select,
  Switch,
  Tabs,
  ToggleRow,
  WordList,
} from '@/components/controls';
import { useChannelName, useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import { useDraft } from '@/components/module-shell';
import { Split } from '@/components/split';
import { type Status, StatusText } from '@/components/status-text';
import { TwoStep } from '@/components/two-step';
import { Avatar, Empty, Field, Fields, Grid, Panel, PanelBody } from '@/components/ui';
import { usePoll } from '@/components/use-poll';
import { runAction, undoEntry } from '@/lib/actions';
import type { Key, Translator } from '@/lib/i18n';
import { clock, dayTime, hoursLabel, inSentence, span } from '@/lib/time';
import { dryRunResult, gateRole, gateStatus, startDryRun } from './actions';
import type { DryRunView, GateView, PhishingListView } from './data';

type Rules = AutomodConfig['rules'];
type Raid = AutomodConfig['raid'];
type Slowmode = AutomodConfig['slowmode'];
type AnyRule = Rules[AutomodRuleKey];

function translated<T extends string>(t: Translator, list: { value: T; label: Key }[]) {
  return list.map((entry) => ({ value: entry.value, label: t(entry.label) }));
}

const RULES: { key: AutomodRuleKey; name: Key }[] = [
  { key: 'spam', name: 'Spam' },
  { key: 'invites', name: 'Invite links' },
  { key: 'links', name: 'Links' },
  { key: 'mentions', name: 'Mass mentions' },
  { key: 'caps', name: 'Caps' },
  { key: 'words', name: 'Word list' },
  { key: 'repeats', name: 'Repeated messages' },
  { key: 'emoji', name: 'Emoji spam' },
  { key: 'newAccountLinks', name: 'New accounts posting links' },
  { key: 'phishing', name: 'Phishing links' },
];

const MODES: { value: AutomodMode; label: Key }[] = [
  { value: 'off', label: 'Off' },
  { value: 'log', label: 'Log' },
  { value: 'enforce', label: 'Enforce' },
];

const ACTIONS: { value: AutomodAction; label: Key }[] = [
  { value: 'delete', label: 'Delete' },
  { value: 'warn', label: 'Warn' },
  { value: 'timeout', label: 'Timeout' },
  { value: 'kick', label: 'Kick' },
  { value: 'ban', label: 'Ban' },
];

type Tab = 'rules' | 'raid' | 'slowmode' | 'settings';

const TABS: { value: Tab; label: Key }[] = [
  { value: 'rules', label: 'Rules' },
  { value: 'raid', label: 'Lockdown' },
  { value: 'slowmode', label: 'Slowmode' },
  { value: 'settings', label: 'Settings' },
];

function Pair({ children }: { children: ReactNode }) {
  return (
    <div className="mx-fields" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
      {children}
    </div>
  );
}

const AGE_OPTIONS = [1, 6, 24, 72, 168, 720];
const HOLD_OPTIONS = [0, 24, 72, 168];
const LOCKDOWN_OPTIONS = [5, 15, 30, 60, 120, 360];
const TRIGGERS = [
  [5, 10],
  [10, 10],
  [20, 30],
  [30, 60],
];

function summary(t: Translator, key: AutomodRuleKey, rules: Rules): string {
  switch (key) {
    case 'spam':
      return t('More than {max} messages in {seconds} seconds', {
        max: rules.spam.maxMessages,
        seconds: rules.spam.perSeconds,
      });
    case 'invites':
      return rules.invites.allowedCodes.length > 0
        ? t('Invites to other communities, {count} allowed', {
            count: rules.invites.allowedCodes.length,
          })
        : t('Invites to other communities');
    case 'links': {
      const count = rules.links.domains.length;
      if (rules.links.listMode === 'allow') {
        return t('{n, plural, one {Only # allowed domain} other {Only # allowed domains}}', {
          n: count,
        });
      }
      return count > 0
        ? t('{n, plural, one {# blocked domain} other {# blocked domains}}', { n: count })
        : t('No domains listed yet');
    }
    case 'mentions':
      return t('More than {max} mentions in one message', { max: rules.mentions.maxMentions });
    case 'caps':
      return t('Over {percent}% capitals, {length} characters or more', {
        percent: rules.caps.maxPercent,
        length: rules.caps.minLength,
      });
    case 'words':
      return rules.words.patterns.length > 0
        ? t(
            '{n, plural, one {# pattern, wildcards allowed} other {# patterns, wildcards allowed}}',
            { n: rules.words.patterns.length },
          )
        : t('No patterns yet');
    case 'repeats':
      return t('Same text more than {max} times in {seconds} seconds', {
        max: rules.repeats.maxRepeats,
        seconds: rules.repeats.perSeconds,
      });
    case 'emoji':
      return t('More than {max} emojis', { max: rules.emoji.maxEmojis });
    case 'newAccountLinks':
      return t('Accounts under {age}', {
        age: hoursLabel(t, rules.newAccountLinks.minAccountAgeHours),
      });
    case 'phishing':
      return rules.phishing.lookalikes
        ? t('Known phishing domains and lookalikes')
        : t('Known phishing domains');
  }
}

function withCurrent<T extends string>(
  options: { value: T; label: string }[],
  value: T,
  label: string,
): { value: T; label: string }[] {
  return options.some((option) => option.value === value)
    ? options
    : [...options, { value, label }];
}

function ShieldIcon({ color }: { color: string }) {
  return (
    <svg width="26" height="26" viewBox="0 0 160 160" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M18 152V80a62 62 0 0 1 124 0v72H95v-14a15 15 0 0 0-30 0v14z" fill={color} />
      <path d="M18 138h47v14H18zM95 138h47v14H95z" fill="#E6E6EA" />
      <g transform="translate(80 78) scale(.74) translate(-80 -80)">
        <path
          d="M80 36l38 14v28c0 25-17 42-38 48-21-6-38-23-38-48V50z"
          fill="none"
          stroke="#17171B"
          strokeWidth="15"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

function Gate({ initial }: { initial: GateView }) {
  const { guildId, timezone } = useGuild();
  const t = useT();
  const { readOnly } = useDraft<AutomodConfig>();
  const [gate, setGate] = useState(initial);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const poll = usePoll();

  const refresh = (until: (next: GateView) => boolean) =>
    poll(
      async () => {
        const result = await gateStatus(guildId);
        if (!result.ok || !result.data) return false;
        const next = result.data;
        if (!until(next)) return false;
        setGate(next);
        setBusy(false);
        return true;
      },
      () => {
        setBusy(false);
        setStatus({ message: t('Maxwell has not answered yet. Reload in a moment.'), error: true });
      },
      40,
    );

  const act = (action: 'gate.letin' | 'gate.banall' | 'lockdown.end') => {
    setBusy(true);
    setStatus(null);
    setOpen(false);
    const before = gate;
    runAction(
      guildId,
      'automod',
      action,
      action === 'lockdown.end' ? { incidentId: before.incident?.id ?? null } : { userIds: null },
    ).then((result) => {
      if (!result.ok) {
        setBusy(false);
        setStatus({ message: result.error, error: true });
        return;
      }
      refresh((next) =>
        action === 'lockdown.end'
          ? next.incident?.id !== before.incident?.id
          : next.heldCount < before.heldCount || next.last?.entryId !== before.last?.entryId,
      );
    });
  };

  const undo = (entryId: string) => {
    setBusy(true);
    setStatus(null);
    undoEntry(guildId, entryId).then((result) => {
      if (!result.ok) {
        setBusy(false);
        setStatus({ message: result.error, error: true });
        return;
      }
      refresh((next) => next.last?.entryId !== entryId);
    });
  };

  const held = gate.heldCount;
  const active = held > 0 || gate.incident !== null;
  if (!active && !gate.last) return null;

  let title: string;
  let detail: string;
  if (active && held > 0) {
    title = gate.incident
      ? t(
          '{n, plural, one {Raid shield held # account at the gate} other {Raid shield held # accounts at the gate}}',
          { n: held },
        )
      : t(
          '{n, plural, one {# account waiting at the gate} other {# accounts waiting at the gate}}',
          { n: held },
        );
    const started = inSentence(
      t,
      dayTime(t, gate.incident?.startedAt ?? gate.held[0]?.heldAt ?? gate.now, gate.now, timezone),
    );
    const parts = [t('Held since {when}.', { when: started })];
    if (gate.incident?.endsAt) {
      parts.push(
        t('New joins wait until {time}.', { time: clock(gate.incident.endsAt, timezone) }),
      );
    }
    detail = parts.join(' ');
  } else if (active && gate.incident) {
    title = gate.incident.endsAt
      ? t('Lockdown until {time}', { time: clock(gate.incident.endsAt, timezone) })
      : t('Lockdown is on');
    detail = t('Nobody joined since it started.');
  } else {
    title = gate.last?.summary ?? '';
    detail = gate.last ? dayTime(t, gate.last.createdAt, gate.now, timezone) : '';
  }

  return (
    <>
      <div className={`mx-callout ${active ? 'mx-callout-warn' : 'mx-callout-info'}`} role="status">
        <ShieldIcon color={active ? '#F2C14E' : '#3A9EEA'} />
        <div style={{ flex: '1 1 360px', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="mx-row-title">{title}</span>
          <span className="mx-sub" style={{ color: 'var(--mx-text-2)' }}>
            {detail}
          </span>
          <StatusText status={status} />
        </div>
        {held > 0 ? (
          <button
            type="button"
            className="mx-btn"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? t('Hide list') : t('Show {count}', { count: held })}
          </button>
        ) : null}
        {!readOnly && held > 0 ? (
          <>
            <button
              type="button"
              className="mx-btn"
              disabled={busy}
              onClick={() => act('gate.letin')}
            >
              {t('Let all in')}
            </button>
            <TwoStep label={t('Ban all')} danger disabled={busy} run={() => act('gate.banall')} />
          </>
        ) : null}
        {!readOnly && held === 0 && gate.incident ? (
          <button
            type="button"
            className="mx-btn"
            disabled={busy}
            onClick={() => act('lockdown.end')}
          >
            {t('End lockdown')}
          </button>
        ) : null}
        {!readOnly && !active && gate.last ? (
          <button
            type="button"
            className="mx-btn"
            disabled={busy}
            onClick={() => gate.last && undo(gate.last.entryId)}
          >
            {t('Undo')}
          </button>
        ) : null}
      </div>

      {open && held > 0 ? (
        <section className="mx-panel" aria-label={t('Held at the gate')}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            }}
          >
            {gate.held.map((member) => (
              <div
                key={member.userId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px var(--mx-pad)',
                  borderTop: '1px solid var(--mx-line)',
                  fontSize: 13,
                }}
              >
                <Avatar src={member.avatar} name={member.name} size={22} />
                <span className="mx-ellipsis" style={{ flex: 1, minWidth: 0 }}>
                  {member.name}
                </span>
                {member.accountAge !== null ? (
                  <span className="mx-sub">
                    {t('{age} old', { age: span(t, member.accountAge) })}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          {held > gate.held.length ? (
            <div className="mx-panel-body" style={{ borderTop: '1px solid var(--mx-line)' }}>
              <span className="mx-sub">
                {t('{n, plural, one {# more account} other {# more accounts}}', {
                  n: held - gate.held.length,
                })}
              </span>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

function RuleParams({
  ruleKey,
  rules,
  phishing,
  set,
}: {
  ruleKey: AutomodRuleKey;
  rules: Rules;
  phishing: PhishingListView | null;
  set: (patch: Partial<AnyRule>) => void;
}) {
  const t = useT();
  const { timezone } = useGuild();
  switch (ruleKey) {
    case 'spam':
      return (
        <Pair>
          <Field label={t('Messages')}>
            <NumberInput
              value={rules.spam.maxMessages}
              min={1}
              max={50}
              onChange={(maxMessages) => set({ maxMessages })}
            />
          </Field>
          <Field label={t('Seconds')}>
            <NumberInput
              value={rules.spam.perSeconds}
              min={2}
              max={120}
              onChange={(perSeconds) => set({ perSeconds })}
            />
          </Field>
        </Pair>
      );
    case 'invites':
      return (
        <div className="mx-field">
          <span className="mx-label">{t('Allowed invites')}</span>
          <WordList
            value={rules.invites.allowedCodes}
            mono
            placeholder={t('Invite code or link')}
            onChange={(allowedCodes) => set({ allowedCodes })}
          />
        </div>
      );
    case 'links':
      return (
        <>
          <div className="mx-field">
            <span className="mx-label">{t('Domains')}</span>
            <Seg
              label={t('Domain list')}
              value={rules.links.listMode}
              options={[
                { value: 'deny', label: t('Block these') },
                { value: 'allow', label: t('Allow only these') },
              ]}
              onChange={(listMode) => set({ listMode })}
            />
          </div>
          <WordList
            value={rules.links.domains}
            mono
            placeholder="example.com"
            onChange={(domains) => set({ domains })}
          />
        </>
      );
    case 'mentions':
      return (
        <>
          <Pair>
            <Field label={t('Mentions')}>
              <NumberInput
                value={rules.mentions.maxMentions}
                min={1}
                max={100}
                onChange={(maxMentions) => set({ maxMentions })}
              />
            </Field>
          </Pair>
          <ToggleRow
            title={t('Count role mentions')}
            checked={rules.mentions.countRoles}
            onChange={(countRoles) => set({ countRoles })}
          />
        </>
      );
    case 'caps':
      return (
        <Pair>
          <Field label={t('Percent')}>
            <NumberInput
              value={rules.caps.maxPercent}
              min={50}
              max={100}
              onChange={(maxPercent) => set({ maxPercent })}
            />
          </Field>
          <Field label={t('Min length')}>
            <NumberInput
              value={rules.caps.minLength}
              min={4}
              max={2000}
              onChange={(minLength) => set({ minLength })}
            />
          </Field>
        </Pair>
      );
    case 'words':
      return (
        <div className="mx-field">
          <span className="mx-label">{t('Patterns')}</span>
          <WordList
            value={rules.words.patterns}
            mono
            placeholder={t('spam* or *scam*')}
            onChange={(patterns) => set({ patterns })}
          />
        </div>
      );
    case 'repeats':
      return (
        <Pair>
          <Field label={t('Repeats')}>
            <NumberInput
              value={rules.repeats.maxRepeats}
              min={1}
              max={20}
              onChange={(maxRepeats) => set({ maxRepeats })}
            />
          </Field>
          <Field label={t('Seconds')}>
            <NumberInput
              value={rules.repeats.perSeconds}
              min={5}
              max={3600}
              onChange={(perSeconds) => set({ perSeconds })}
            />
          </Field>
        </Pair>
      );
    case 'emoji':
      return (
        <Pair>
          <Field label={t('Emojis')}>
            <NumberInput
              value={rules.emoji.maxEmojis}
              min={1}
              max={200}
              onChange={(maxEmojis) => set({ maxEmojis })}
            />
          </Field>
        </Pair>
      );
    case 'newAccountLinks': {
      const hours = rules.newAccountLinks.minAccountAgeHours;
      return (
        <Pair>
          <Field label={t('Account age under')}>
            <Select
              value={String(hours)}
              options={withCurrent(
                AGE_OPTIONS.map((value) => ({ value: String(value), label: hoursLabel(t, value) })),
                String(hours),
                hoursLabel(t, hours),
              )}
              onChange={(next) => set({ minAccountAgeHours: Number(next) })}
            />
          </Field>
        </Pair>
      );
    }
    case 'phishing':
      return (
        <>
          <span className="mx-sub">
            {phishing
              ? t('{count} known domains, updated {when}', {
                  count: phishing.domains,
                  when: inSentence(t, dayTime(t, phishing.updatedAt, phishing.now, timezone)),
                })
              : t('The domain list has not been loaded yet.')}
          </span>
          <ToggleRow
            title={t('Catch lookalike domains')}
            checked={rules.phishing.lookalikes}
            onChange={(lookalikes) => set({ lookalikes })}
          />
          <div className="mx-field">
            <span className="mx-label">{t('Allowed domains')}</span>
            <WordList
              value={rules.phishing.allowedDomains}
              mono
              placeholder="example.com"
              onChange={(allowedDomains) => set({ allowedDomains })}
            />
          </div>
        </>
      );
  }
}

function DryRunPanel({
  run,
  name,
  setMode,
}: {
  run: DryRunView;
  name: string;
  setMode: (mode: AutomodMode) => void;
}) {
  const { timezone } = useGuild();
  const t = useT();
  const { readOnly } = useDraft<AutomodConfig>();
  const channelName = useChannelName();
  const now = run.finishedAt ?? run.createdAt;
  const stats: [string, string][] = [
    [t('Would have caught'), t.count(run.caught)],
    [t('Messages checked'), t.count(run.scanned)],
    [t('From moderators'), t.count(run.byMods)],
  ];
  return (
    <section className="mx-panel mx-s12" aria-labelledby="dry-title">
      <div className="mx-panel-head">
        <h2 id="dry-title">{t('Dry run: {name}, last 7 days', { name })}</h2>
        {readOnly ? null : (
          <div className="mx-inline">
            <button type="button" className="mx-btn" onClick={() => setMode('log')}>
              {t('Log only')}
            </button>
            <button
              type="button"
              className="mx-btn mx-btn-primary"
              onClick={() => setMode('enforce')}
            >
              {t('Enforce')}
            </button>
          </div>
        )}
      </div>
      <div
        className={run.caught === 0 ? 'mx-stat-quiet' : undefined}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          borderBottom: '1px solid var(--mx-line)',
        }}
      >
        {stats.map(([label, value]) => (
          <div key={label} className="mx-stat">
            <span className="mx-stat-label">{label}</span>
            <span className="mx-stat-value">{value}</span>
          </div>
        ))}
      </div>
      {run.samples.length === 0 ? (
        <Empty mood="happy">{t('Nothing would have been caught.')}</Empty>
      ) : (
        <div className="mx-scroll">
          <table className="mx-table mx-table-stack">
            <thead>
              <tr>
                <th scope="col">{t('Member')}</th>
                <th scope="col">{t('Channel')}</th>
                <th scope="col">{t('Message')}</th>
                <th scope="col">{t('When')}</th>
              </tr>
            </thead>
            <tbody>
              {run.samples.map((sample) => (
                <tr key={sample.messageId}>
                  <td>
                    {sample.name}{' '}
                    {sample.byMod ? <span className="mx-sub">{t('Moderator')}</span> : null}
                  </td>
                  <td data-label={t('Channel')} className="mx-muted">
                    {channelName(sample.channelId)}
                  </td>
                  <td
                    data-label={t('Message')}
                    className="mx-mono"
                    title={sample.content}
                    style={{
                      maxWidth: 420,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sample.content}
                  </td>
                  <td data-label={t('When')} className="mx-muted" style={{ whiteSpace: 'nowrap' }}>
                    {dayTime(t, sample.createdAt, now, timezone)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mx-field">
      <span className="mx-label">{label}</span>
      {children}
    </div>
  );
}

export function AutomodForm({
  hits,
  runs,
  gate,
  phishing,
  saved,
  raidWatch,
}: {
  hits: Record<string, number>;
  runs: DryRunView[];
  gate: GateView;
  phishing: PhishingListView | null;
  saved: AutomodConfig;
  raidWatch: boolean;
}) {
  const { guildId } = useGuild();
  const t = useT();
  const router = useRouter();
  const { value, update, readOnly } = useDraft<AutomodConfig>();
  const [tab, setTab] = useState<Tab>('rules');
  const [selected, setSelected] = useState<AutomodRuleKey>('spam');
  const [opened, setOpened] = useState(false);
  const [results, setResults] = useState<Record<string, DryRunView>>(() =>
    Object.fromEntries(runs.map((run) => [run.ruleKey, run])),
  );
  const [running, setRunning] = useState<AutomodRuleKey | null>(null);
  const [dryStatus, setDryStatus] = useState<Status>(null);
  const [gateStatusText, setGateStatusText] = useState<Status>(null);
  const [setupPending, startSetup] = useTransition();
  const poll = usePoll();
  const gatePoll = usePoll();

  const rules = value.rules;
  const raid = value.raid;
  const rule = rules[selected];
  const ruleKey = RULES.find((entry) => entry.key === selected)?.name;
  const ruleName = ruleKey ? t(ruleKey) : selected;
  const result = results[selected];
  const enforced = RULES.filter((entry) => rules[entry.key].mode === 'enforce').length;
  const logged = RULES.filter((entry) => rules[entry.key].mode === 'log').length;

  const setRule = (key: AutomodRuleKey, patch: Partial<AnyRule>) =>
    update((previous) => ({
      ...previous,
      rules: { ...previous.rules, [key]: { ...previous.rules[key], ...patch } } as Rules,
    }));
  const setRaid = (patch: Partial<Raid>) =>
    update((previous) => ({ ...previous, raid: { ...previous.raid, ...patch } }));
  const setSlowmode = (patch: Partial<Slowmode>) =>
    update((previous) => ({ ...previous, slowmode: { ...previous.slowmode, ...patch } }));

  const dryRun = () => {
    const key = selected;
    setRunning(key);
    setDryStatus(null);
    startDryRun(guildId, key, rules[key]).then((started) => {
      if (!started.ok || !started.data) {
        setRunning(null);
        setDryStatus({
          message: started.ok ? t('That did not work.') : started.error,
          error: true,
        });
        return;
      }
      const id = started.data.id;
      poll(
        async () => {
          const next = await dryRunResult(guildId, id);
          if (!next.ok || !next.data) return false;
          const run = next.data;
          if (run.status === 'failed') {
            setRunning(null);
            setDryStatus({ message: t('The dry run failed. Try again.'), error: true });
            return true;
          }
          if (run.status !== 'done') return false;
          setResults((previous) => ({ ...previous, [key]: run }));
          setRunning(null);
          return true;
        },
        () => {
          setRunning(null);
          setDryStatus({ message: t('Still running. Check back in a minute.'), error: true });
        },
        40,
      );
    });
  };

  const setupGate = () => {
    if (JSON.stringify(value) !== JSON.stringify(saved)) {
      setGateStatusText({ message: t('Save or discard your changes first.'), error: true });
      return;
    }
    setGateStatusText(null);
    startSetup(async () => {
      const queued = await runAction(guildId, 'automod', 'gate.setup');
      if (!queued.ok) {
        setGateStatusText({ message: queued.error, error: true });
        return;
      }
      gatePoll(
        async () => {
          const next = await gateRole(guildId);
          if (!next.ok || !next.data?.roleId) return false;
          router.refresh();
          return true;
        },
        () =>
          setGateStatusText({
            message: t('Maxwell has not answered yet. Reload in a moment.'),
            error: true,
          }),
        40,
      );
    });
  };

  const trigger = `${raid.joins}:${raid.perSeconds}`;
  const triggerLabel = (joins: number, seconds: number) =>
    t('{joins} joins in {seconds} seconds', { joins, seconds });
  const minutesText = (minutes: number) => t('{count} minutes', { count: minutes });

  return (
    <div className="mx-stack" style={{ gap: 'var(--mx-gap)' }}>
      <Gate initial={gate} />

      <Tabs label="AutoMod" value={tab} options={translated(t, TABS)} onChange={setTab} />

      {tab === 'rules' ? (
        <Split open={opened} onBack={() => setOpened(false)}>
          <Panel
            title={t('Rules')}
            span={7}
            id="rules"
            actions={
              <span className="mx-sub">
                {t('{enforced} enforced, {logged} logging only', { enforced, logged })}
              </span>
            }
          >
            {RULES.map((entry) => {
              const mode = rules[entry.key].mode;
              const count = hits[entry.key] ?? 0;
              const current = entry.key === selected;
              return (
                <div key={entry.key} className="mx-row mx-rule-row">
                  <div className="mx-row-main">
                    <button
                      type="button"
                      className="mx-pick mx-row-title"
                      aria-current={current ? 'true' : undefined}
                      onClick={() => {
                        setSelected(entry.key);
                        setOpened(true);
                        setDryStatus(null);
                      }}
                    >
                      {t(entry.name)}
                    </button>
                    <span className="mx-sub">
                      {summary(t, entry.key, rules)}
                      {mode === 'off' || count === 0
                        ? null
                        : `, ${t('{count} this week', { count })}`}
                    </span>
                  </div>
                  <Seg
                    label={t('Mode for {name}', { name: t(entry.name) })}
                    value={mode}
                    options={translated(t, MODES)}
                    onChange={(next) => setRule(entry.key, { mode: next })}
                  />
                </div>
              );
            })}
          </Panel>

          <Panel title={ruleName} span={5} id="edit">
            <PanelBody>
              <RuleParams
                ruleKey={selected}
                rules={rules}
                phishing={phishing}
                set={(patch) => setRule(selected, patch)}
              />
              <Pair>
                <Field label={t('Action')}>
                  <Select
                    value={rule.action}
                    options={translated(t, ACTIONS)}
                    onChange={(action) => setRule(selected, { action })}
                  />
                </Field>
                {rule.action === 'timeout' ? (
                  <Field label={t('Timeout')}>
                    <NumberInput
                      value={rule.timeoutMinutes}
                      min={1}
                      max={525_600}
                      suffix={t('minutes')}
                      onChange={(timeoutMinutes) => setRule(selected, { timeoutMinutes })}
                    />
                  </Field>
                ) : null}
              </Pair>
              {rule.action === 'delete' ? null : (
                <ToggleRow
                  title={t('Delete the message too')}
                  checked={rule.deleteMessage}
                  onChange={(deleteMessage) => setRule(selected, { deleteMessage })}
                />
              )}
              <Labelled label={t('Ignored channels')}>
                <ChannelMulti
                  value={rule.exemptChannelIds}
                  onChange={(exemptChannelIds) => setRule(selected, { exemptChannelIds })}
                />
              </Labelled>
              <Labelled label={t('Ignored roles')}>
                <RoleMulti
                  bots
                  value={rule.exemptRoleIds}
                  onChange={(exemptRoleIds) => setRule(selected, { exemptRoleIds })}
                />
              </Labelled>
              <ToggleRow
                title={t('Ignore moderators')}
                checked={rule.exemptMods}
                onChange={(exemptMods) => setRule(selected, { exemptMods })}
              />
              {readOnly ? null : (
                <div className="mx-inline">
                  <button
                    type="button"
                    className="mx-btn mx-btn-primary"
                    disabled={running !== null || !saved.keepHistory}
                    onClick={dryRun}
                  >
                    {running === selected
                      ? t('Running')
                      : result
                        ? t('Run dry run again')
                        : t('Dry run on the last 7 days')}
                  </button>
                  <StatusText status={dryStatus} />
                  {saved.keepHistory || value.keepHistory ? null : (
                    <>
                      <span className="mx-sub">
                        {t('Maxwell only keeps messages for this when you allow it.')}
                      </span>
                      <button
                        type="button"
                        className="mx-btn"
                        onClick={() => update((previous) => ({ ...previous, keepHistory: true }))}
                      >
                        {t('Keep 7 days of messages')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </PanelBody>
          </Panel>

          {result ? (
            <DryRunPanel
              run={result}
              name={ruleName}
              setMode={(mode) => setRule(selected, { mode })}
            />
          ) : null}
        </Split>
      ) : null}

      {tab === 'raid' ? (
        <Panel
          title={t('Lockdown on a wave of joins')}
          id="shield"
          actions={
            <Switch
              label={t('Lockdown on a wave of joins')}
              checked={raid.enabled}
              onChange={(enabled) => setRaid({ enabled })}
            />
          }
        >
          <PanelBody>
            <Fields>
              <Field label={t('Trigger')}>
                <Select
                  value={trigger}
                  options={withCurrent(
                    TRIGGERS.map(([joins = 0, seconds = 0]) => ({
                      value: `${joins}:${seconds}`,
                      label: triggerLabel(joins, seconds),
                    })),
                    trigger,
                    triggerLabel(raid.joins, raid.perSeconds),
                  )}
                  onChange={(next) => {
                    const [joins, perSeconds] = next.split(':').map(Number);
                    if (joins && perSeconds) setRaid({ joins, perSeconds });
                  }}
                />
              </Field>
              <Field label={t('Lockdown length')}>
                <Select
                  value={String(raid.lockdownMinutes)}
                  options={withCurrent(
                    LOCKDOWN_OPTIONS.map((minutes) => ({
                      value: String(minutes),
                      label: minutes < 60 ? minutesText(minutes) : hoursLabel(t, minutes / 60),
                    })),
                    String(raid.lockdownMinutes),
                    minutesText(raid.lockdownMinutes),
                  )}
                  onChange={(next) => setRaid({ lockdownMinutes: Number(next) })}
                />
              </Field>
              <Field label={t('Hold accounts younger than')}>
                <Select
                  value={String(raid.minAccountAgeHours)}
                  options={withCurrent(
                    HOLD_OPTIONS.map((hours) => ({
                      value: String(hours),
                      label: hours === 0 ? t('Off') : hoursLabel(t, hours),
                    })),
                    String(raid.minAccountAgeHours),
                    hoursLabel(t, raid.minAccountAgeHours),
                  )}
                  onChange={(next) => setRaid({ minAccountAgeHours: Number(next) })}
                />
              </Field>
              <Labelled label={t('Gate role')}>
                <div className="mx-inline" style={{ flexWrap: 'nowrap' }}>
                  <RoleSelect
                    label={t('Gate role')}
                    value={raid.gateRoleId}
                    onChange={(gateRoleId) => setRaid({ gateRoleId })}
                  />
                  {readOnly || raid.gateRoleId ? null : (
                    <button
                      type="button"
                      className="mx-btn"
                      disabled={setupPending}
                      onClick={setupGate}
                    >
                      {t('Create')}
                    </button>
                  )}
                </div>
                <StatusText status={gateStatusText} />
              </Labelled>
              <Field label={t('Waiting room')}>
                <ChannelSelect
                  value={raid.gateChannelId}
                  onChange={(gateChannelId) => setRaid({ gateChannelId })}
                />
              </Field>
              <Field label={t('Ping')}>
                <RoleSelect
                  value={raid.alertRoleId}
                  none={t('Nobody')}
                  onChange={(alertRoleId) => setRaid({ alertRoleId })}
                />
              </Field>
            </Fields>
          </PanelBody>
          {raid.enabled && raidWatch ? (
            <div className="mx-row">
              <span className="mx-row-main">
                {t('Security also starts its raid mode on a wave of joins.')}
              </span>
              <Link className="mx-btn" href={`/g/${guildId}/security`}>
                {t('Open Security')}
              </Link>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === 'slowmode' ? (
        <Panel
          title={t('Adaptive slowmode')}
          id="slowmode"
          actions={
            <Switch
              label={t('Adaptive slowmode')}
              checked={value.slowmode.enabled}
              onChange={(enabled) => setSlowmode({ enabled })}
            />
          }
        >
          <PanelBody>
            <span className="mx-sub">
              {t(
                'Maxwell only changes slowmode it set itself and puts the old value back when it gets quiet.',
              )}
            </span>
            <Labelled label={t('Channels')}>
              <ChannelMulti
                value={value.slowmode.channelIds}
                onChange={(channelIds) => setSlowmode({ channelIds })}
              />
            </Labelled>
            <Fields>
              <Field label={t('Messages per minute')}>
                <NumberInput
                  value={value.slowmode.maxPerMinute}
                  min={5}
                  max={1000}
                  onChange={(maxPerMinute) => setSlowmode({ maxPerMinute })}
                />
              </Field>
              <Field label={t('Lowest slowmode')}>
                <NumberInput
                  value={value.slowmode.minSeconds}
                  min={1}
                  max={21_600}
                  suffix={t('seconds')}
                  onChange={(minSeconds) => setSlowmode({ minSeconds })}
                />
              </Field>
              <Field label={t('Highest slowmode')}>
                <NumberInput
                  value={value.slowmode.maxSeconds}
                  min={1}
                  max={21_600}
                  suffix={t('seconds')}
                  onChange={(maxSeconds) => setSlowmode({ maxSeconds })}
                />
              </Field>
              <Field label={t('Step')}>
                <NumberInput
                  value={value.slowmode.stepSeconds}
                  min={1}
                  max={3_600}
                  suffix={t('seconds')}
                  onChange={(stepSeconds) => setSlowmode({ stepSeconds })}
                />
              </Field>
              <Field label={t('Wait between changes')}>
                <NumberInput
                  value={value.slowmode.cooldownSeconds}
                  min={30}
                  max={3_600}
                  suffix={t('seconds')}
                  onChange={(cooldownSeconds) => setSlowmode({ cooldownSeconds })}
                />
              </Field>
            </Fields>
          </PanelBody>
        </Panel>
      ) : null}

      {tab === 'settings' ? (
        <Grid>
          <Panel title={t('General')} span={7} id="settings">
            <PanelBody>
              <Field label={t('Log channel')}>
                <ChannelSelect
                  value={value.logChannelId}
                  onChange={(logChannelId) => update((previous) => ({ ...previous, logChannelId }))}
                />
              </Field>
              <Labelled label={t('Moderator roles')}>
                <RoleMulti
                  bots
                  value={value.modRoleIds}
                  onChange={(modRoleIds) => update((previous) => ({ ...previous, modRoleIds }))}
                />
              </Labelled>
              <Labelled label={t('Channels ignored everywhere')}>
                <ChannelMulti
                  value={value.exemptChannelIds}
                  onChange={(exemptChannelIds) =>
                    update((previous) => ({ ...previous, exemptChannelIds }))
                  }
                />
              </Labelled>
              <Labelled label={t('Roles ignored everywhere')}>
                <RoleMulti
                  bots
                  value={value.exemptRoleIds}
                  onChange={(exemptRoleIds) =>
                    update((previous) => ({ ...previous, exemptRoleIds }))
                  }
                />
              </Labelled>
            </PanelBody>
          </Panel>
          <Panel title={t('Options')} span={5} id="options">
            <PanelBody>
              <ToggleRow
                title={t('Ignore bots and webhooks')}
                checked={value.ignoreBots}
                onChange={(ignoreBots) => update((previous) => ({ ...previous, ignoreBots }))}
              />
              <ToggleRow
                title={t('Tell members why')}
                checked={value.notifyMembers}
                onChange={(notifyMembers) => update((previous) => ({ ...previous, notifyMembers }))}
              />
              <ToggleRow
                title={t('Keep 7 days of messages for dry runs')}
                checked={value.keepHistory}
                onChange={(keepHistory) => update((previous) => ({ ...previous, keepHistory }))}
              />
            </PanelBody>
          </Panel>
        </Grid>
      ) : null}
    </div>
  );
}
