'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { AddPicker, Seg } from '@/components/controls';
import { useGuild } from '@/components/guild';
import { useT } from '@/components/i18n';
import {
  DirtyActions,
  PageHeader,
  useLeaveWarning,
  useReadOnly,
  useSortedFade,
} from '@/components/module-shell';
import { failed, type Status, StatusText, sorted } from '@/components/status-text';
import { Avatar, Chip, CloseIcon, Empty, Grid, Panel, Row, roleColor } from '@/components/ui';
import { saveAccess } from '@/lib/actions';
import type { Key } from '@/lib/i18n';
import { type FoundPerson, searchMembers } from './actions';

type Level = 'view' | 'edit';
type SubjectType = 'role' | 'user';

export interface GrantRow {
  subjectType: SubjectType;
  subjectId: string;
  module: string;
  level: Level;
}

export interface ModuleGroupRow {
  title: string;
  color: string;
  modules: { key: string; name: string }[];
}

interface Principal {
  type: SubjectType;
  id: string;
  name: string;
  color: string;
}

const ALL = '*';
const PERSON_COLOR = '#9A9EA6';

const levelKeys: { value: Level | 'none'; label: Key }[] = [
  { value: 'none', label: 'None' },
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
];

const rank: Record<Level | 'none', number> = { none: 0, view: 1, edit: 2 };

function principalKey(principal: Principal): string {
  return `${principal.type}:${principal.id}`;
}

function cellKey(type: SubjectType, id: string, module: string): string {
  return `${type}:${id}:${module}`;
}

function toMap(grants: GrantRow[]): Record<string, Level> {
  return Object.fromEntries(
    grants.map((grant) => [cellKey(grant.subjectType, grant.subjectId, grant.module), grant.level]),
  );
}

function toGrants(map: Record<string, Level>): GrantRow[] {
  return Object.entries(map)
    .map(([key, level]) => {
      const [subjectType, subjectId, ...rest] = key.split(':');
      return {
        subjectType: subjectType as SubjectType,
        subjectId: subjectId ?? '',
        module: rest.join(':'),
        level,
      };
    })
    .sort((a, b) =>
      `${a.subjectType}${a.subjectId}${a.module}`.localeCompare(
        `${b.subjectType}${b.subjectId}${b.module}`,
      ),
    );
}

function sameMap(a: Record<string, Level>, b: Record<string, Level>): boolean {
  return JSON.stringify(toGrants(a)) === JSON.stringify(toGrants(b));
}

export function AccessView({
  grants,
  people,
  ownerName,
  groups,
}: {
  grants: GrantRow[];
  people: { id: string; name: string; avatar: string | null }[];
  ownerName: string;
  groups: ModuleGroupRow[];
}) {
  const { guildId, roles } = useGuild();
  const t = useT();
  const [baseline, setBaseline] = useState(() => toMap(grants));
  const [cells, setCells] = useState(() => toMap(grants));
  const [principals, setPrincipals] = useState<Principal[]>(() => {
    const roleIds = new Set(
      grants.filter((grant) => grant.subjectType === 'role').map((g) => g.subjectId),
    );
    const userIds = new Set(
      grants.filter((grant) => grant.subjectType === 'user').map((g) => g.subjectId),
    );
    const known = roles
      .filter((role) => roleIds.has(role.id))
      .map((role) => ({
        type: 'role' as const,
        id: role.id,
        name: role.name,
        color: roleColor(role.color),
      }));
    const missing = [...roleIds]
      .filter((id) => !roles.some((role) => role.id === id))
      .map((id) => ({ type: 'role' as const, id, name: t('Deleted role'), color: PERSON_COLOR }));
    const users = [...userIds].map((id) => ({
      type: 'user' as const,
      id,
      name: people.find((person) => person.id === id)?.name ?? t('Unknown member'),
      color: PERSON_COLOR,
    }));
    return [...known, ...missing, ...users];
  });
  const [savedPrincipals, setSavedPrincipals] = useState(principals);
  const readOnly = useReadOnly();
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FoundPerson[]>([]);
  const [searching, setSearching] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();

  const dirty =
    !sameMap(cells, baseline) ||
    principals.map((p) => `${p.type}:${p.id}`).join() !==
      savedPrincipals.map((p) => `${p.type}:${p.id}`).join();

  const clearStatus = useCallback(() => setStatus(null), []);
  useLeaveWarning(dirty);
  useSortedFade(status, clearStatus);

  const candidates = useMemo(
    () =>
      roles.filter(
        (role) =>
          role.id !== guildId &&
          !role.managed &&
          !principals.some((p) => p.type === 'role' && p.id === role.id),
      ),
    [roles, guildId, principals],
  );
  const roleOptions = candidates.map((role) => ({
    value: role.id,
    label: role.name,
    color: roleColor(role.color),
  }));

  const setLevel = (principal: Principal, module: string, level: Level | 'none') => {
    setStatus(null);
    setCells((previous) => {
      const next = { ...previous };
      const key = cellKey(principal.type, principal.id, module);
      if (level === 'none') delete next[key];
      else next[key] = level;
      return next;
    });
  };

  const remove = (principal: Principal) => {
    setStatus(null);
    setPrincipals((previous) =>
      previous.filter((p) => !(p.type === principal.type && p.id === principal.id)),
    );
    setCells((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(
          ([key]) => !key.startsWith(`${principal.type}:${principal.id}:`),
        ),
      ),
    );
  };

  const closeAdd = () => {
    setAdding(false);
    setAddError(null);
    setQuery('');
    setFound([]);
  };

  useEffect(() => {
    const text = query.trim();
    if (!adding || text.length < 2) {
      setFound([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let live = true;
    const timer = setTimeout(async () => {
      const result = await searchMembers(guildId, text).catch(() => null);
      if (!live) return;
      setSearching(false);
      if (!result?.ok) {
        setFound([]);
        setAddError(result ? result.error : 'That did not work.');
        return;
      }
      setAddError(null);
      setFound(result.data ?? []);
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, adding, guildId]);

  const addPerson = (person: FoundPerson) => {
    if (principals.some((p) => p.type === 'user' && p.id === person.id)) {
      setAddError(t('Already on the list.'));
      return;
    }
    setPrincipals((previous) => [
      ...previous,
      { type: 'user', id: person.id, name: person.name, color: PERSON_COLOR },
    ]);
    setPicked(`user:${person.id}`);
    closeAdd();
  };

  const addRole = (roleId: string) => {
    setAddError(null);
    const role = roles.find((entry) => entry.id === roleId);
    if (!role) return;
    setPrincipals((previous) => [
      ...previous,
      { type: 'role', id: role.id, name: role.name, color: roleColor(role.color) },
    ]);
    setPicked(`role:${role.id}`);
    closeAdd();
  };

  const save = () =>
    start(async () => {
      const result = await saveAccess(guildId, toGrants(cells));
      if (result.ok) {
        setBaseline(cells);
        setSavedPrincipals(principals);
        setStatus(sorted());
      } else {
        setStatus(failed(result.error));
      }
    });

  const discard = () => {
    setCells(baseline);
    setPrincipals(savedPrincipals);
    setStatus(null);
    closeAdd();
  };

  const chosen =
    principals.find((principal) => principalKey(principal) === picked) ?? principals[0] ?? null;

  const summary = (principal: Principal) => {
    const prefix = `${principal.type}:${principal.id}:`;
    const own = Object.entries(cells).filter(([key]) => key.startsWith(prefix));
    if (own.length === 0) return t('no access yet');
    if (cells[`${prefix}${ALL}`] === 'edit') return t('edits everything');
    if (cells[`${prefix}${ALL}`] === 'view') {
      const edit = own.filter(([, level]) => level === 'edit').length;
      return edit ? t('sees everything, edits {count}', { count: edit }) : t('sees everything');
    }
    const edit = own.filter(([, level]) => level === 'edit').length;
    const view = own.filter(([, level]) => level === 'view').length;
    return [
      edit ? t('edits {count}', { count: edit }) : '',
      view ? t('sees {count}', { count: view }) : '',
    ]
      .filter(Boolean)
      .join(', ');
  };

  const addControls = (
    <>
      {roleOptions.length > 0 ? (
        <AddPicker options={roleOptions} label={t('Add role')} onPick={addRole} />
      ) : null}
      <button
        type="button"
        className="mx-btn"
        aria-expanded={adding}
        onClick={() => (adding ? closeAdd() : setAdding(true))}
      >
        {t('Add person')}
      </button>
    </>
  );

  return (
    <>
      <PageHeader title={t('Dashboard access')} page="access">
        <DirtyActions
          dirty={dirty}
          pending={pending}
          status={status}
          onDiscard={discard}
          onSave={save}
        />
      </PageHeader>

      <Grid>
        <Panel
          title={t('Who can open the dashboard')}
          id="access-who"
          span={principals.length > 0 ? 5 : 12}
          actions={principals.length > 0 && !readOnly ? addControls : null}
        >
          <Row
            title={t('Owner and admins')}
            sub={t('{owner} and everyone with Manage Community', { owner: ownerName })}
          >
            <Chip>{t('Full access')}</Chip>
          </Row>
          {principals.map((principal) => (
            <div key={principalKey(principal)} className="mx-row">
              {principal.type === 'role' ? (
                <span className="mx-dot" style={{ background: principal.color }} />
              ) : null}
              <button
                type="button"
                className="mx-pick mx-row-main"
                aria-pressed={principal === chosen}
                onClick={() => setPicked(principalKey(principal))}
              >
                <span className="mx-row-title">{principal.name}</span>
                <span className="mx-sub">
                  {`${principal.type === 'role' ? t('Role') : t('Member')}, ${summary(principal)}`}
                </span>
              </button>
              {readOnly ? null : (
                <button
                  type="button"
                  className="mx-btn mx-btn-ghost"
                  aria-label={t('Remove {name}', { name: principal.name })}
                  onClick={() => remove(principal)}
                >
                  <CloseIcon />
                </button>
              )}
            </div>
          ))}
          {adding ? (
            <div className="mx-row">
              <div className="mx-inset mx-stack" style={{ flex: 1, padding: 12, gap: 10 }}>
                <div className="mx-inline">
                  <input
                    className="mx-input"
                    type="text"
                    role="searchbox"
                    aria-label={t('Find a member')}
                    value={query}
                    maxLength={64}
                    placeholder={t('Name or ID')}
                    style={{ flex: '1 1 220px', maxWidth: 320 }}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        const first = found[0];
                        if (first) addPerson(first);
                      }
                    }}
                  />
                  <button type="button" className="mx-btn mx-btn-ghost" onClick={closeAdd}>
                    {t('Cancel')}
                  </button>
                  <StatusText status={addError ? failed(addError) : null} />
                </div>
                {query.trim().length >= 2 ? (
                  <div className="mx-chips">
                    {found.map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        className="mx-chip"
                        style={{ border: 0, color: 'inherit', font: 'inherit', cursor: 'pointer' }}
                        onClick={() => addPerson(person)}
                      >
                        <Avatar src={person.avatar} name={person.name} size={18} />
                        {person.name}
                      </button>
                    ))}
                    {found.length === 0 ? (
                      <span className="mx-sub">
                        {searching ? t('Searching') : t('Nobody found')}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
          {principals.length === 0 && !adding ? (
            <Empty mood="sleeping">
              <div className="mx-stack" style={{ alignItems: 'center' }}>
                <span>{t('Nobody else has access yet.')}</span>
                {readOnly ? null : <div className="mx-inline">{addControls}</div>}
              </div>
            </Empty>
          ) : null}
        </Panel>

        {chosen ? (
          <Panel title={t('What {name} may do', { name: chosen.name })} span={7} id="access-levels">
            <Levels principal={chosen} groups={groups} cells={cells} onLevel={setLevel} />
          </Panel>
        ) : null}
      </Grid>
    </>
  );
}

function Levels({
  principal,
  groups,
  cells,
  onLevel,
}: {
  principal: Principal;
  groups: ModuleGroupRow[];
  cells: Record<string, Level>;
  onLevel: (principal: Principal, module: string, level: Level | 'none') => void;
}) {
  const t = useT();
  const own = (module: string) =>
    cells[cellKey(principal.type, principal.id, module)] ?? ('none' as const);
  const everywhere = own(ALL);
  const floor = rank[everywhere];
  const row = (module: { key: string; name: string }) => {
    const all = module.key === ALL;
    const level = all || rank[own(module.key)] > floor ? own(module.key) : everywhere;
    return (
      <div key={module.key} className="mx-row mx-access-row">
        <span className={all ? 'mx-row-title mx-row-main' : 'mx-row-main'}>{module.name}</span>
        <Seg
          label={t('{name} access to {module}', { name: principal.name, module: module.name })}
          value={level}
          options={levelKeys.map((entry) => ({
            value: entry.value,
            label: t(entry.label),
            disabled: !all && rank[entry.value] < floor,
          }))}
          onChange={(next) =>
            onLevel(principal, module.key, !all && rank[next] <= floor ? 'none' : next)
          }
        />
      </div>
    );
  };
  return (
    <>
      {row({ key: ALL, name: t('All modules') })}
      {groups.map((group) => (
        <div key={group.title}>
          <h3 className="mx-row-heading">{group.title}</h3>
          {group.modules.map(row)}
        </div>
      ))}
    </>
  );
}
