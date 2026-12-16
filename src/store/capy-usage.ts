import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { WayfinderError, type Warning } from './errors.ts';
import { parseFrontmatter, serializeFrontmatter } from './frontmatter.ts';
import { commitPaths } from './git.ts';
import { ID_RE, projectDir } from './paths.ts';
import { requireProject } from './project.ts';
import { readState, writeState } from './state.ts';
import { withLock, writeFileAtomic } from './sync.ts';
import { listTasks } from './tasks.ts';
import { isoLocal, localDay, systemClock } from './time.ts';
import { usageDir, validLine, type UsageLine, type Via } from './usage.ts';

/**
 * Capy's token usage (plan 2026-12-15-consumo-de-capy v1): the hourly usage series of one Capy project,
 * turned into lines of usage/capy/AAAA-MM.jsonl. The file is rewritten for the whole window on every
 * sync, because Capy settles recent buckets after the fact. The API key only lives in the environment
 * of the process: it is not stored, not logged and not part of any error, which are picked from a fixed
 * list by status or kind, never taken from the response or from what `fetch` throws.
 */

/** Fixed on purpose: a configurable host could send the key somewhere else. */
const API = 'https://api.capy.ai';
const KEY_RE = /^capy_[A-Za-z0-9]{43}$/;
const REF_RE = /^[A-Za-z0-9._-]{1,255}$/;
const MODEL_RE = /^[A-Za-z0-9._:\[\]/-]{1,80}$/;
const THREAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TAG_RE = /^[A-Za-z0-9/._-]{1,64}$/;
const DEFAULT_DAYS = 35;
const CHUNK_DAYS = 31;
const MAX_PAGES = 500;
const MAX_RETRIES = 3;
const MAX_WAIT_SECONDS = 60;
const TIMEOUT_MS = 30_000;
const MAX_THREAD_LOOKUPS = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const STATE_FILE = 'capy-sync.json';

export interface CapySync {
  at: string;
  from: string;
  to: string;
}

export interface CapySyncOptions {
  env: NodeJS.ProcessEnv;
  /** Capy project code or id; kept in PROJECT.md (`capyProject`) once a sync worked. */
  capyProject?: string;
  /** First local day (AAAA-MM-DD) of the window; by default the last 35 days. */
  from?: string;
  now?: Date;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface CapySyncResult extends CapySync {
  lines: number;
  discarded: number;
  warnings: Warning[];
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const realDay = (value: string) => DAY_RE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const startOfLocalDay = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Every failure is a WayfinderError with a fixed message: nothing from `fetch` or from a response body is passed on. */
class Client {
  private requests = 0;
  private readonly key: string;
  private readonly doFetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(key: string, doFetch: typeof fetch, sleep: (ms: number) => Promise<void>) {
    this.key = key;
    this.doFetch = doFetch;
    this.sleep = sleep;
  }

  async get(path: string, params: Array<[string, string]> = [], options: { notFound?: boolean } = {}): Promise<unknown> {
    const url = new URL(path, API);
    for (const [name, value] of params) url.searchParams.append(name, value);
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.doFetch(url, {
          headers: { authorization: `Bearer ${this.key}`, accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          redirect: 'error',
        });
      } catch {
        throw new WayfinderError('capy.network');
      }
      if (res.status === 200) {
        try {
          return await res.json();
        } catch {
          throw new WayfinderError('capy.badResponse');
        }
      }
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        // A status without a readable body is still told apart by the status.
      }
      const tag = isObject(body) && typeof body._tag === 'string' && TAG_RE.test(body._tag) ? body._tag : 'unknown';
      if (res.status === 401 || res.status === 403) throw new WayfinderError('capy.unauthorized');
      if (res.status === 404 && options.notFound) return null;
      if (res.status === 503) throw new WayfinderError('capy.unavailable');
      if (res.status === 400) throw new WayfinderError('capy.badRequest', { tag });
      if (res.status === 429) {
        if (attempt >= MAX_RETRIES) throw new WayfinderError('capy.rateLimited');
        const seconds = isObject(body) && Number.isInteger(body.retryAfterSeconds) ? (body.retryAfterSeconds as number) : 1;
        await this.sleep(Math.min(Math.max(seconds, 1), MAX_WAIT_SECONDS) * 1000);
        continue;
      }
      throw new WayfinderError('capy.http', { status: res.status });
    }
  }

  /** Follows `cursor` until it is null, with the same window and filters. */
  async *paginate(path: string, params: Array<[string, string]>): AsyncGenerator<Record<string, unknown>[]> {
    let cursor: string | null = null;
    do {
      if (++this.requests > MAX_PAGES) throw new WayfinderError('capy.tooManyPages', { max: MAX_PAGES });
      const page: unknown = await this.get(path, cursor ? [...params, ['cursor', cursor]] : params);
      if (!isObject(page) || !Array.isArray(page.items) || !(page.cursor === null || typeof page.cursor === 'string')) throw new WayfinderError('capy.badResponse');
      yield page.items.filter(isObject);
      cursor = page.cursor;
    } while (cursor);
  }
}

/** Integers only: "Infinity", "NaN", negatives, fractions and absurd values make the row unusable. */
const tokenCount = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);

interface Attribution {
  task: string | null;
  via: Via;
  shared: string[];
}

const NONE: Attribution = { task: null, via: 'none', shared: [] };

/** The tasks of the project named in a thread title; a title is only read here, never stored. */
function attributeTitle(title: unknown, idPrefix: string, tasks: ReadonlySet<string>): Attribution {
  const found = typeof title === 'string' ? [...new Set(title.match(new RegExp(`\\b${idPrefix}-[1-9]\\d{0,8}\\b`, 'g')) ?? [])].filter((id) => ID_RE.test(id) && tasks.has(id)) : [];
  if (found.length === 1) return { task: found[0]!, via: 'title', shared: [] };
  if (found.length > 1) return { task: null, via: 'shared', shared: found.sort() };
  return NONE;
}

export function readCapySync(home: string, slug: string): CapySync | null {
  const entry = readState<Record<string, unknown>>(home, STATE_FILE)[slug];
  if (!isObject(entry) || typeof entry.at !== 'string' || typeof entry.from !== 'string' || typeof entry.to !== 'string') return null;
  return { at: entry.at, from: entry.from, to: entry.to };
}

/**
 * Downloads the window, aggregates it by local day × model × task and replaces that window in
 * usage/capy/. Everything is fetched before anything is written: if one page fails, nothing changes.
 */
export async function syncCapyUsage(home: string, slug: string, options: CapySyncOptions): Promise<CapySyncResult> {
  const project = requireProject(home, slug);
  const key = options.env.CAPY_API_KEY?.trim() ?? '';
  if (!KEY_RE.test(key)) throw new WayfinderError('capy.noKey');
  const stored = typeof project.data.capyProject === 'string' ? project.data.capyProject : undefined;
  const ref = options.capyProject ?? stored;
  if (!ref) throw new WayfinderError('capy.projectRequired', { slug });
  if (!REF_RE.test(ref) || KEY_RE.test(ref)) throw new WayfinderError('capy.invalidProject');
  const now = options.now ?? systemClock();
  const today = localDay(now);
  const first = options.from ?? localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DEFAULT_DAYS - 1)));
  if (!realDay(first) || first > today) throw new WayfinderError('capy.invalidFrom', { value: first.slice(0, 40) });

  const client = new Client(key, options.fetch ?? fetch, options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))));
  let capyId: string | null = null;
  const projects = await client.get('/api/v1/projects');
  for (const item of isObject(projects) && Array.isArray(projects.items) ? projects.items : []) {
    if (isObject(item) && typeof item.id === 'string' && (item.id === ref || item.code === ref)) capyId = item.id;
  }
  if (!capyId) throw new WayfinderError('capy.projectNotFound', { value: ref });

  const titles = new Map<string, unknown>();
  for await (const items of client.paginate('/api/v1/threads', [['projectId', capyId]])) {
    for (const thread of items) if (typeof thread.id === 'string') titles.set(thread.id, thread.title);
  }

  // Hourly buckets, so each one lands on the local day of its start. Consecutive windows of at most 31 days;
  // a bucket on the border of two of them can arrive twice and is kept once.
  const windowEnd = now.getTime();
  const rows = new Map<string, Record<string, unknown>>();
  for (let from = startOfLocalDay(first).getTime(); from < windowEnd; from += CHUNK_DAYS * DAY_MS) {
    const to = Math.min(from + CHUNK_DAYS * DAY_MS, windowEnd);
    const params: Array<[string, string]> = [['granularity', 'hour'], ['groupBy', 'thread'], ['groupBy', 'item'], ['projectIds', capyId], ['from', new Date(from).toISOString()], ['to', new Date(to).toISOString()]];
    for await (const items of client.paginate('/api/v1/usage/series', params)) {
      for (const row of items) {
        const dimensions = isObject(row.dimensions) ? row.dimensions : {};
        if (dimensions.itemType !== 'llm') continue;
        rows.set(JSON.stringify([row.start, dimensions.threadId ?? null, dimensions.model ?? null]), row);
      }
    }
  }

  // A thread the list did not carry is asked for one by one, in a fixed order, up to a limit; the rest has no task.
  const wanted = [...new Set([...rows.values()].map((row) => (row.dimensions as Record<string, unknown>).threadId))].filter((id): id is string => typeof id === 'string' && THREAD_RE.test(id) && id !== 'private' && !titles.has(id)).sort();
  for (const id of wanted.slice(0, MAX_THREAD_LOOKUPS)) {
    const thread = await client.get(`/api/v1/threads/${encodeURIComponent(id)}`, [], { notFound: true });
    titles.set(id, isObject(thread) ? thread.title : null);
  }
  const tasks = new Set(listTasks(home, slug).tasks.map((task) => task.id));
  const attribution = (threadId: unknown) => (typeof threadId === 'string' && titles.has(threadId) ? attributeTitle(titles.get(threadId), project.idPrefix, tasks) : NONE);

  const totals = new Map<string, UsageLine>();
  let discarded = 0;
  for (const row of rows.values()) {
    const dimensions = row.dimensions as Record<string, unknown>;
    const at = typeof row.start === 'string' ? new Date(row.start) : null;
    const model = typeof dimensions.model === 'string' ? dimensions.model.replace(/^[^/]+\//, '') : '';
    const tokens = isObject(row.tokens) ? row.tokens : {};
    const counters = [tokens.inputTokens, tokens.outputTokens, tokens.cacheReadTokens, tokens.cacheWriteTokens].map(tokenCount);
    if (!at || Number.isNaN(at.getTime()) || !MODEL_RE.test(model) || counters.includes(null)) {
      discarded++;
      continue;
    }
    const [apiInput, out, cacheRead, cacheWrite] = counters as number[] as [number, number, number, number];
    // The API's inputTokens already includes both cache counters (verified with a real key, 2026-12-16); `in` is the uncached input, as in Claude Code's records.
    const input = Math.max(0, apiInput - cacheRead - cacheWrite);
    const day = localDay(at);
    if (day < first || day > today || apiInput + out + cacheRead + cacheWrite === 0) continue;
    const who = attribution(dimensions.threadId);
    const id = JSON.stringify([day, model, who.task, who.via, who.shared]);
    const sum = totals.get(id) ?? { v: 1, day, agent: 'capy', model, ...who, in: 0, out: 0, cacheRead: 0, cacheWrite: 0, messages: 0 };
    sum.in += input;
    sum.out += out;
    sum.cacheRead += cacheRead;
    sum.cacheWrite += cacheWrite;
    totals.set(id, sum);
  }
  // Plain code-unit order, not locale order: the file must not depend on the machine.
  const order = (line: UsageLine) => [line.day, line.model, line.task ?? '', line.shared.join(',')].join('\0');
  const lines = [...totals.values()].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));

  const warnings: Warning[] = [];
  const sync: CapySync = { at: isoLocal(now), from: first, to: today };
  withLock(home, () => {
    const dir = usageDir(home, slug, 'capy');
    mkdirSync(dir, { recursive: true });
    const ignore = join(dir, '..', '.gitignore');
    if (!existsSync(ignore)) writeFileAtomic(ignore, '*\n');
    for (let month = first.slice(0, 7); month <= today.slice(0, 7); month = nextMonth(month)) {
      const file = join(dir, `${month}.jsonl`);
      const kept: string[] = [];
      if (existsSync(file)) {
        for (const raw of readFileSync(file, 'utf8').split('\n')) {
          if (!raw.trim()) continue;
          let parsed: UsageLine | null = null;
          try {
            parsed = validLine(JSON.parse(raw), 'capy');
          } catch {
            parsed = null;
          }
          // Lines outside the window, and any this version cannot read, are not ours to touch.
          if (!parsed || parsed.day < first || parsed.day > today) kept.push(raw);
        }
      }
      const added = lines.filter((line) => line.day.slice(0, 7) === month).map((line) => JSON.stringify(line));
      const next = [...kept, ...added];
      if (next.length === 0) rmSync(file, { force: true });
      else writeFileAtomic(file, `${next.join('\n')}\n`);
    }
    writeState(home, STATE_FILE, { ...readState<Record<string, unknown>>(home, STATE_FILE), [slug]: sync });
    if (options.capyProject && options.capyProject !== stored) warnings.push(...saveCapyProject(home, slug, options.capyProject));
  });
  return { ...sync, lines: lines.length, discarded, warnings };
}

const nextMonth = (month: string) => {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/** Inside the store lock. Only the project code or id the person typed is written, never the key. */
function saveCapyProject(home: string, slug: string, ref: string): Warning[] {
  const file = join(projectDir(home, slug), 'PROJECT.md');
  const parsed = parseFrontmatter(readFileSync(file, 'utf8'));
  if ('error' in parsed) return [];
  writeFileAtomic(file, serializeFrontmatter({ ...parsed.data, capyProject: ref }, parsed.body));
  return commitPaths(home, [`projects/${slug}/PROJECT.md`], `wf: capyProject ${slug}`);
}
