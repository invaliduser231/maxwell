import type { SkipReason } from './names.js';
import { describeProblem, type ProblemLevel } from './problems.js';

export type MetricsSource = 'bot' | 'dashboard';

export interface CommandUse {
  command: string;
  module: string;
  guildId: string | null;
  ms: number;
  ok: boolean;
}

export interface CommandRow {
  hour: Date;
  command: string;
  module: string;
  uses: number;
  failures: number;
  ms: number;
  slowest: number;
}

export interface GuildCommandRow {
  guildId: string;
  day: string;
  command: string;
  uses: number;
  failures: number;
}

export interface GuildDayRow {
  guildId: string;
  day: string;
  messages: number;
  commands: number;
}

export interface CounterRow {
  hour: Date;
  name: string;
  value: number;
}

export interface DayRow {
  day: string;
  joined: number;
  lost: number;
}

export interface ProblemHit {
  at: Date;
  code: string | null;
  guildId: string | null;
}

export interface ProblemRow {
  fingerprint: string;
  source: MetricsSource;
  level: ProblemLevel;
  title: string;
  detail: string | null;
  context: string | null;
  stack: string | null;
  count: number;
  firstAt: Date;
  lastAt: Date;
  hits: ProblemHit[];
}

export interface MetricsBatch {
  commands: CommandRow[];
  guildCommands: GuildCommandRow[];
  guildDays: GuildDayRow[];
  counters: CounterRow[];
  days: DayRow[];
  problems: ProblemRow[];
}

const HOUR = 3_600_000;
const MAX_ROWS = 20_000;
const MAX_PROBLEMS = 200;
const MAX_HITS = 20;

function hourOf(at: Date): Date {
  return new Date(Math.floor(at.getTime() / HOUR) * HOUR);
}

function dayOf(at: Date): string {
  return at.toISOString().slice(0, 10);
}

class Tally<R> {
  readonly #rows = new Map<string, R>();

  constructor(
    private readonly key: (row: R) => string,
    private readonly merge: (into: R, row: R) => void,
    private readonly max = MAX_ROWS,
  ) {}

  add(row: R): void {
    const key = this.key(row);
    const found = this.#rows.get(key);
    if (found) this.merge(found, row);
    else if (this.#rows.size < this.max) this.#rows.set(key, row);
  }

  take(): R[] {
    const rows = [...this.#rows.values()];
    this.#rows.clear();
    return rows;
  }
}

export class MetricsRecorder {
  readonly #commands = new Tally<CommandRow>(
    (row) => `${row.hour.getTime()}|${row.command}`,
    (into, row) => {
      into.uses += row.uses;
      into.failures += row.failures;
      into.ms += row.ms;
      into.slowest = Math.max(into.slowest, row.slowest);
    },
  );
  readonly #guildCommands = new Tally<GuildCommandRow>(
    (row) => `${row.guildId}|${row.day}|${row.command}`,
    (into, row) => {
      into.uses += row.uses;
      into.failures += row.failures;
    },
  );
  readonly #guildDays = new Tally<GuildDayRow>(
    (row) => `${row.guildId}|${row.day}`,
    (into, row) => {
      into.messages += row.messages;
      into.commands += row.commands;
    },
  );
  readonly #counters = new Tally<CounterRow>(
    (row) => `${row.hour.getTime()}|${row.name}`,
    (into, row) => {
      into.value += row.value;
    },
  );
  readonly #days = new Tally<DayRow>(
    (row) => row.day,
    (into, row) => {
      into.joined += row.joined;
      into.lost += row.lost;
    },
  );
  readonly #problems = new Tally<ProblemRow>(
    (row) => row.fingerprint,
    (into, row) => {
      into.count += row.count;
      into.stack = row.stack;
      into.firstAt = row.firstAt < into.firstAt ? row.firstAt : into.firstAt;
      into.lastAt = row.lastAt > into.lastAt ? row.lastAt : into.lastAt;
      into.hits = [...into.hits, ...row.hits].slice(-MAX_HITS);
    },
    MAX_PROBLEMS,
  );

  constructor(readonly source: MetricsSource) {}

  command(use: CommandUse, at = new Date()): void {
    const ms = Math.max(0, Math.round(use.ms));
    const failures = use.ok ? 0 : 1;
    const { command, module, guildId } = use;
    this.#commands.add({
      hour: hourOf(at),
      command,
      module,
      uses: 1,
      failures,
      ms,
      slowest: ms,
    });
    if (!guildId) return;
    const day = dayOf(at);
    this.#guildCommands.add({ guildId, day, command, uses: 1, failures });
    this.#guildDays.add({ guildId, day, messages: 0, commands: 1 });
  }

  message(guildId: string, at = new Date()): void {
    this.#guildDays.add({ guildId, day: dayOf(at), messages: 1, commands: 0 });
  }

  skip(reason: SkipReason, at = new Date()): void {
    this.count(`skip.${reason}`, 1, at);
  }

  count(name: string, value = 1, at = new Date()): void {
    this.#counters.add({ hour: hourOf(at), name, value });
  }

  guild(change: 'joined' | 'lost', at = new Date()): void {
    this.#days.add({
      day: dayOf(at),
      joined: change === 'joined' ? 1 : 0,
      lost: change === 'lost' ? 1 : 0,
    });
  }

  problem(
    level: ProblemLevel,
    message: string,
    fields: Record<string, unknown> = {},
    at = new Date(),
  ): void {
    const { guildId, code, ...problem } = describeProblem(level, message, fields);
    this.count(level === 'error' ? 'problem.error' : 'problem.warn', 1, at);
    this.#problems.add({
      ...problem,
      source: this.source,
      count: 1,
      firstAt: at,
      lastAt: at,
      hits: [{ at, code, guildId }],
    });
  }

  drain(): MetricsBatch {
    return {
      commands: this.#commands.take(),
      guildCommands: this.#guildCommands.take(),
      guildDays: this.#guildDays.take(),
      counters: this.#counters.take(),
      days: this.#days.take(),
      problems: this.#problems.take(),
    };
  }

  restore(batch: MetricsBatch): void {
    for (const row of batch.commands) this.#commands.add(row);
    for (const row of batch.guildCommands) this.#guildCommands.add(row);
    for (const row of batch.guildDays) this.#guildDays.add(row);
    for (const row of batch.counters) this.#counters.add(row);
    for (const row of batch.days) this.#days.add(row);
    for (const row of batch.problems) this.#problems.add(row);
  }
}
