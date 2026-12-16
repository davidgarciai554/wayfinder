import { appendFileSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { ID_RE, safeJoin, assertSlug } from './paths.ts';
import { writeState } from './state.ts';
import { withLock } from './sync.ts';
import { listTasks } from './tasks.ts';
import { localDay, systemClock, type Clock } from './time.ts';
import { isStatus } from './transitions.ts';

/**
 * Token usage of Claude Code sessions (plan 2026-12-15, increment 1). Read from the transcript the
 * Stop and SessionEnd hooks receive; only integers, the model, the day and the task are kept,
 * never text, paths or session IDs. The transcript is not a public contract: anything this reader
 * does not understand is skipped.
 */

const CURSORS = 'usage-cursors.json';
/** Bytes read per run across the main transcript and its subagents; the rest waits for the next run. */
export const MAX_READ_BYTES = 16 * 1024 * 1024;
const KEPT_KEYS = 50;
const CURSOR_TTL_MS = 45 * 24 * 60 * 60 * 1000;
const SUBAGENT_DEPTH = 3;
const SESSION_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MODEL_RE = /^[A-Za-z0-9._:\[\]/-]{1,80}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WAYFINDER_TOOL = /^mcp__.+__(wf_set_status|wf_log)$/;

/** `title` (the WAY-n found in a Capy thread title) is only valid on lines of the `capy` agent. */
export type Via = 'focus' | 'single' | 'shared' | 'none' | 'title';
const VIAS: readonly Via[] = ['focus', 'single', 'shared', 'none', 'title'];

export type Agent = 'claude' | 'capy';
export const AGENTS: readonly Agent[] = ['claude', 'capy'];
export type AgentFilter = Agent | 'all';

export interface Counters {
  in: number;
  out: number;
  cacheRead: number;
  cacheWrite: number;
  messages: number;
}

/** One line of projects/<slug>/usage/AAAA-MM.jsonl (agent claude) or of usage/capy/AAAA-MM.jsonl (agent capy). */
export interface UsageLine extends Counters {
  v: 1;
  day: string;
  agent: Agent;
  model: string;
  task: string | null;
  via: Via;
  shared: string[];
}

interface Cursor {
  offset: number;
  keys: string[];
  focus: string | null;
  seen: number;
}

export interface UsageInput {
  transcript_path?: unknown;
  session_id?: unknown;
}

const count = (v: unknown) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0);
/** No single message comes near this; anything above it is not a token count and reads as 0. */
const MAX_TOKENS = 1e9;
const tokens = (v: unknown) => (count(v) <= MAX_TOKENS ? count(v) : 0);
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Cursors that exist but cannot be read are reported as such: restarting them at 0 would count twice. */
function readCursors(home: string): { cursors: Record<string, Cursor>; corrupt: boolean } {
  const file = join(home, '.state', CURSORS);
  if (!existsSync(file)) return { cursors: {}, corrupt: false };
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!isObject(parsed)) return { cursors: {}, corrupt: true };
    const cursors: Record<string, Cursor> = {};
    for (const [path, raw] of Object.entries(parsed)) {
      // One unreadable entry makes the whole file count as unreadable: its transcript must not restart at 0.
      if (!isObject(raw) || !Number.isSafeInteger(raw.offset) || (raw.offset as number) < 0) return { cursors: {}, corrupt: true };
      cursors[path] = {
        offset: raw.offset as number,
        keys: Array.isArray(raw.keys) ? raw.keys.filter((k): k is string => typeof k === 'string').slice(-KEPT_KEYS) : [],
        focus: typeof raw.focus === 'string' && ID_RE.test(raw.focus) ? raw.focus : null,
        seen: count(raw.seen),
      };
    }
    return { cursors, corrupt: false };
  } catch {
    return { cursors: {}, corrupt: true };
  }
}

const isRegularFile = (path: string) => {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
};

/** The session transcript, then its subagents' (<dir>/<session_id>/subagents/**\/*.jsonl), links skipped. */
function transcriptFiles(input: UsageInput): string[] {
  const main = input.transcript_path;
  if (typeof main !== 'string' || !isAbsolute(main) || !main.endsWith('.jsonl') || !isRegularFile(main)) return [];
  const files = [resolve(main)];
  const session = input.session_id;
  if (typeof session !== 'string' || !SESSION_RE.test(session)) return files;
  const walk = (dir: string, depth: number) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(dir, entry.name);
      if (entry.isFile() && entry.name.endsWith('.jsonl')) files.push(full);
      else if (entry.isDirectory() && depth < SUBAGENT_DEPTH) walk(full, depth + 1);
    }
  };
  const sessionDir = join(dirname(files[0]!), session);
  const isRealDir = (path: string) => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  if (isRealDir(sessionDir) && isRealDir(join(sessionDir, 'subagents'))) walk(join(sessionDir, 'subagents'), 0);
  return files;
}

/** Complete lines from `offset`, at most `budget` bytes. A single line longer than the budget is skipped. */
function readNew(path: string, offset: number, budget: number): { text: string; next: number; size: number } | null {
  let fd: number;
  try {
    fd = openSync(path, 'r');
  } catch {
    return null;
  }
  try {
    const size = lstatSync(path).size;
    if (size <= offset) return { text: '', next: size < offset ? size : offset, size };
    const length = Math.min(size - offset, budget);
    const buffer = Buffer.alloc(length);
    const read = readSync(fd, buffer, 0, length, offset);
    const end = buffer.lastIndexOf(0x0a, read - 1);
    if (end < 0) return { text: '', next: read === budget ? offset + read : offset, size };
    return { text: buffer.subarray(0, end + 1).toString('utf8'), next: offset + end + 1, size };
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

interface Attribution {
  task: string | null;
  via: Via;
  shared: string[];
}

function attribute(focus: string | null, inProgress: string[]): Attribution {
  if (focus && inProgress.includes(focus)) return { task: focus, via: 'focus', shared: [] };
  if (inProgress.length === 1) return { task: inProgress[0]!, via: 'single', shared: [] };
  if (inProgress.length > 1) return { task: null, via: 'shared', shared: inProgress };
  return { task: null, via: 'none', shared: [] };
}

/** Only the ID and the status of Wayfinder's own tool calls: a call to another task moves the focus. */
function nextFocus(focus: string | null, content: unknown, idPrefix: string): string | null {
  if (!Array.isArray(content)) return focus;
  const own = (id: unknown): id is string => typeof id === 'string' && ID_RE.test(id) && id.split('-')[0] === idPrefix;
  for (const block of content) {
    if (!isObject(block) || block.type !== 'tool_use' || typeof block.name !== 'string' || !isObject(block.input)) continue;
    const tool = WAYFINDER_TOOL.exec(block.name)?.[1];
    if (tool === 'wf_log' && own(block.input.task_id)) focus = block.input.task_id;
    if (tool === 'wf_set_status' && own(block.input.id) && isStatus(block.input.status)) {
      if (block.input.status === 'in-progress') focus = block.input.id;
      else if (focus === block.input.id) focus = null;
    }
  }
  return focus;
}

interface Pending {
  start: number | undefined;
  cursor: Cursor;
}

/**
 * Adds the usage written since the last run to projects/<slug>/usage/. Reading and aggregating
 * happen outside the lock (its TTL is 10 s); inside, the cursors are read again: if another
 * process moved one meanwhile nothing is written, otherwise the cursors are saved before the
 * lines, so a crash between both loses that stretch instead of counting it twice.
 */
export function collectUsage(home: string, project: { slug: string; idPrefix: string }, input: UsageInput, clock: Clock = systemClock): void {
  assertSlug(project.slug);
  const files = transcriptFiles(input);
  if (!files.length) return;
  const { cursors, corrupt } = readCursors(home);
  let inProgress: string[] = [];
  try {
    inProgress = listTasks(home, project.slug).tasks.filter((x) => x.status === 'in-progress').map((x) => x.id);
  } catch {
    // An unreadable tasks folder leaves the usage without a task, never without a count.
  }
  const nowMs = clock().getTime();
  const seenKeys = new Set(files.flatMap((f) => cursors[f]?.keys ?? []));
  const totals = new Map<string, UsageLine>();
  const pending = new Map<string, Pending>();
  let budget = MAX_READ_BYTES;
  let sessionFocus = cursors[files[0]!]?.focus ?? null;

  files.forEach((file, index) => {
    const saved = cursors[file];
    const main = index === 0;
    let start = saved?.offset;
    if (start === undefined && corrupt) {
      try {
        start = lstatSync(file).size;
      } catch {
        return;
      }
    }
    const chunk = budget > 0 ? readNew(file, start ?? 0, budget) : null;
    if (!chunk) return;
    budget -= Math.max(0, chunk.next - (start ?? 0));
    const keys = [...(saved?.keys ?? [])];
    let focus = main ? sessionFocus : null;
    for (const line of chunk.text.split('\n')) {
      if (!line.includes('"assistant"')) continue;
      let entry: unknown;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (!isObject(entry) || entry.type !== 'assistant' || !isObject(entry.message)) continue;
      const message = entry.message;
      const usage = isObject(message.usage) ? message.usage : null;
      const model = typeof message.model === 'string' ? message.model : '';
      const messageId = typeof message.id === 'string' ? message.id : '';
      const requestId = typeof entry.requestId === 'string' ? entry.requestId : '';
      const key = messageId || requestId ? `${messageId}|${requestId}`.slice(0, 200) : null;
      if (usage && model !== '<synthetic>' && !(key && seenKeys.has(key))) {
        const counters = { in: tokens(usage.input_tokens), out: tokens(usage.output_tokens), cacheRead: tokens(usage.cache_read_input_tokens), cacheWrite: tokens(usage.cache_creation_input_tokens) };
        if (counters.in + counters.out + counters.cacheRead + counters.cacheWrite > 0) {
          if (key) {
            seenKeys.add(key);
            keys.push(key);
          }
          const at = new Date(typeof entry.timestamp === 'string' ? entry.timestamp : NaN);
          const day = localDay(Number.isNaN(at.getTime()) ? clock() : at);
          const who = attribute(main ? focus : sessionFocus, inProgress);
          const line: UsageLine = { v: 1, day, agent: 'claude', model: MODEL_RE.test(model) ? model : 'unknown', ...who, in: 0, out: 0, cacheRead: 0, cacheWrite: 0, messages: 0 };
          const id = JSON.stringify([line.day, line.model, line.task, line.via, line.shared]);
          const sum = totals.get(id) ?? line;
          sum.in += counters.in;
          sum.out += counters.out;
          sum.cacheRead += counters.cacheRead;
          sum.cacheWrite += counters.cacheWrite;
          sum.messages += 1;
          totals.set(id, sum);
        }
      }
      if (main) focus = nextFocus(focus, message.content, project.idPrefix);
    }
    if (main) sessionFocus = focus;
    // Unreadable cursors are replaced, starting each transcript at the size it has now.
    if (corrupt || chunk.next !== start || (main && focus !== (saved?.focus ?? null))) {
      pending.set(file, { start: saved?.offset, cursor: { offset: chunk.next, keys: keys.slice(-KEPT_KEYS), focus: main ? focus : null, seen: nowMs } });
    }
  });
  if (!pending.size) return;

  withLock(home, () => {
    const again = readCursors(home);
    for (const [file, { start }] of pending) if (again.cursors[file]?.offset !== start) return;
    const next: Record<string, Cursor> = {};
    for (const [file, cursor] of Object.entries(again.cursors)) if (nowMs - cursor.seen <= CURSOR_TTL_MS) next[file] = cursor;
    for (const [file, { cursor }] of pending) next[file] = cursor;
    writeState(home, CURSORS, next);
    if (!totals.size) return;
    const dir = safeJoin(home, 'projects', project.slug, 'usage');
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, '.gitignore'))) writeFileSync(join(dir, '.gitignore'), '*\n');
    const byMonth = new Map<string, string>();
    for (const line of totals.values()) byMonth.set(line.day.slice(0, 7), `${byMonth.get(line.day.slice(0, 7)) ?? ''}${JSON.stringify(line)}\n`);
    for (const [month, text] of byMonth) appendFileSync(safeJoin(home, 'projects', project.slug, 'usage', `${month}.jsonl`), text);
  });
}

/** `agent` is the one the file's folder stands for: a line of another agent in it is not read. */
export function validLine(raw: unknown, agent: Agent): UsageLine | null {
  if (!isObject(raw) || raw.v !== 1 || raw.agent !== agent || (raw.via === 'title' && agent !== 'capy')) return null;
  if (typeof raw.day !== 'string' || !DAY_RE.test(raw.day) || typeof raw.model !== 'string' || !MODEL_RE.test(raw.model)) return null;
  if (!VIAS.includes(raw.via as Via) || !(raw.task === null || (typeof raw.task === 'string' && ID_RE.test(raw.task)))) return null;
  if (!Array.isArray(raw.shared) || !raw.shared.every((id) => typeof id === 'string' && ID_RE.test(id))) return null;
  const fields = ['in', 'out', 'cacheRead', 'cacheWrite', 'messages'] as const;
  if (!fields.every((f) => Number.isSafeInteger(raw[f]) && (raw[f] as number) >= 0)) return null;
  return raw as unknown as UsageLine;
}

const zero = (): Counters => ({ in: 0, out: 0, cacheRead: 0, cacheWrite: 0, messages: 0 });
const add = (sum: Counters, line: Counters) => {
  sum.in += line.in;
  sum.out += line.out;
  sum.cacheRead += line.cacheRead;
  sum.cacheWrite += line.cacheWrite;
  sum.messages += line.messages;
};

export type ModelUsage = Counters & { agent: Agent; model: string };

export interface UsageReport {
  totals: Counters;
  /** One row per agent × model. */
  byModel: ModelUsage[];
  /** One row per task, then one per set of tasks that shared the usage, then the usage without a task. */
  byTask: Array<Counters & { task: string | null; shared: string[]; models: ModelUsage[] }>;
  /** Each day also carries its split by agent × model, largest first (same shape as byTask[].models). */
  byDay: Array<Counters & { day: string; models: ModelUsage[] }>;
}

/** The monthly files of each agent: Claude Code's hooks append to usage/, the Capy sync rewrites usage/capy/. */
export const usageDir = (home: string, slug: string, agent: Agent) =>
  agent === 'capy' ? safeJoin(home, 'projects', slug, 'usage', 'capy') : safeJoin(home, 'projects', slug, 'usage');

/**
 * Usage between two local days (AAAA-MM-DD, both included) of one agent or of all of them.
 * Unreadable lines and unknown versions are skipped.
 */
export function readUsage(home: string, slug: string, from: string, to: string, agent: AgentFilter = 'all'): UsageReport {
  assertSlug(slug);
  const report: UsageReport = { totals: zero(), byModel: [], byTask: [], byDay: [] };
  const models = new Map<string, ModelUsage>();
  const tasks = new Map<string, UsageReport['byTask'][number]>();
  const days = new Map<string, UsageReport['byDay'][number]>();
  const split = (rows: ModelUsage[], line: UsageLine) =>
    rows.find((m) => m.agent === line.agent && m.model === line.model) ?? rows[rows.push({ agent: line.agent, model: line.model, ...zero() }) - 1]!;
  for (const source of AGENTS.filter((a) => agent === 'all' || agent === a)) {
    const dir = usageDir(home, slug, source);
    if (!existsSync(dir)) continue;
    const months = readdirSync(dir).filter((n) => /^\d{4}-\d{2}\.jsonl$/.test(n) && n.slice(0, 7) >= from.slice(0, 7) && n.slice(0, 7) <= to.slice(0, 7)).sort();
    for (const month of months) {
      let text: string;
      try {
        text = readFileSync(join(dir, month), 'utf8');
      } catch {
        continue;
      }
      for (const raw of text.split('\n')) {
        let line: UsageLine | null = null;
        try {
          line = raw.trim() ? validLine(JSON.parse(raw), source) : null;
        } catch {
          line = null;
        }
        if (!line || line.day < from || line.day > to) continue;
        add(report.totals, line);
        const key = `${line.agent}\0${line.model}`;
        const model = models.get(key) ?? { agent: line.agent, model: line.model, ...zero() };
        add(model, line);
        models.set(key, model);
        const shared = line.task ? [] : [...line.shared].sort();
        const taskKey = line.task ?? `shared:${shared.join(',')}`;
        const task = tasks.get(taskKey) ?? { task: line.task, shared, models: [], ...zero() };
        add(task, line);
        add(split(task.models, line), line);
        tasks.set(taskKey, task);
        const day = days.get(line.day) ?? { day: line.day, models: [], ...zero() };
        add(day, line);
        add(split(day.models, line), line);
        days.set(line.day, day);
      }
    }
  }
  const total = (c: Counters) => c.in + c.out + c.cacheRead + c.cacheWrite;
  const byTotal = (a: Counters, b: Counters) => total(b) - total(a);
  report.byModel = [...models.values()].sort(byTotal);
  report.byTask = [...tasks.values()].sort((a, b) => Number(!a.task) - Number(!b.task) || Number(!a.shared.length) - Number(!b.shared.length) || byTotal(a, b));
  for (const task of report.byTask) task.models.sort(byTotal);
  report.byDay = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
  for (const day of report.byDay) day.models.sort(byTotal);
  return report;
}
