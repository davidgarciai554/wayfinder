import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { syncCapyUsage, readCapySync, type CapySyncOptions } from '../src/store/capy-usage.ts';
import { WayfinderError } from '../src/store/errors.ts';
import { appendLog } from '../src/store/log.ts';
import { createProject, readProject } from '../src/store/project.ts';
import { findSecrets } from '../src/store/secrets.ts';
import { createTask } from '../src/store/tasks.ts';
import { localDay } from '../src/store/time.ts';
import { readUsage, type UsageLine } from '../src/store/usage.ts';
import { readUsage as readUsage110 } from './fixtures/usage/usage-1.1.0.ts';
import { commitCount, gitOut, makeHome, tree } from './helpers.ts';

const KEY = `capy_${'A1b2C3d4E5'.repeat(4)}xyz`;
const NOW = new Date('2026-12-15T12:00:00.000Z');
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const stub = pathToFileURL(fileURLToPath(new URL('./fixtures/capy/stub-fetch.mjs', import.meta.url))).href;

interface FakeRow {
  start: string;
  threadId?: string | null;
  model?: string | null;
  itemType?: string;
  tokens?: Record<string, unknown>;
}
/** As the real API reports it: `inputTokens` includes both cache counters, so `i` is the uncached input. */
const tok = (i: number, o: number, r: number, w: number) => ({ inputTokens: i + r + w, outputTokens: o, cacheReadTokens: r, cacheWriteTokens: w });
const toRow = (r: FakeRow) => ({
  start: r.start,
  end: r.start,
  dimensions: { threadId: r.threadId === undefined ? 'thr_1' : r.threadId, itemType: r.itemType ?? 'llm', itemId: r.model ?? 'x', model: (r.itemType ?? 'llm') === 'llm' ? (r.model ?? null) : null, label: 'x' },
  llmDollars: 0, imageDollars: 0, vmDollars: 0, standaloneTokenFeeDollars: 0, billedDollars: 0, referenceDollars: {},
  tokens: r.tokens ?? tok(0, 0, 0, 0),
});

/** An in-memory Capy: projects, threads, one thread by id and the rows of the series, paginated like the real one. */
function fakeApi(config: { rows?: FakeRow[]; pageSize?: number; threads?: Array<{ id: string; title: string | null }>; byId?: Record<string, { title: string | null }>; fail?: (path: string, call: number) => Response | Error | undefined } = {}) {
  const calls: Array<{ path: string; params: URLSearchParams; auth: string }> = [];
  const state = { rows: config.rows ?? [], threads: config.threads ?? [], byId: config.byId ?? {}, pageSize: config.pageSize ?? 2 };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const page = <T>(items: T[], params: URLSearchParams) => {
    const offset = params.get('cursor') ? Number(params.get('cursor')!.split(':')[0]) : 0;
    const next = offset + state.pageSize;
    return { items: items.slice(offset, next), cursor: next < items.length ? `${next}:c` : null };
  };
  const fetchFake = async (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://api.capy.ai');
    const auth = String((init?.headers as Record<string, string>).authorization);
    calls.push({ path: url.pathname, params: url.searchParams, auth });
    const failure = config.fail?.(url.pathname, calls.filter((c) => c.path === url.pathname).length);
    if (failure instanceof Error) throw failure;
    if (failure) return failure;
    if (url.pathname === '/api/v1/projects') return json(200, { items: [{ id: 'prj_1', code: 'WAYF', name: 'Wayfinder', repos: [] }, { id: 'prj_2', code: 'OTRO', name: 'Otro', repos: [] }] });
    if (url.pathname === '/api/v1/threads') return json(200, page(state.threads, url.searchParams));
    if (url.pathname.startsWith('/api/v1/threads/')) {
      const thread = state.byId[decodeURIComponent(url.pathname.split('/').pop()!)];
      return thread ? json(200, { id: 'x', ...thread }) : json(404, { _tag: 'capy/ThreadNotFound' });
    }
    if (url.pathname === '/api/v1/usage/series') {
      // Both ends included: the worst case for a bucket that sits on the border of two windows.
      const from = Date.parse(url.searchParams.get('from')!);
      const to = Date.parse(url.searchParams.get('to')!);
      const inside = state.rows.filter((r) => Date.parse(r.start) >= from && Date.parse(r.start) <= to).map(toRow);
      return json(200, { currency: 'USD', from: '', to: '', granularity: 'hour', groupBy: ['thread', 'item'], ...page(inside, url.searchParams) });
    }
    return json(404, {});
  };
  return { fetch: fetchFake as typeof fetch, calls, state };
}

function setup(t: Parameters<typeof makeHome>[0]) {
  const home = makeHome(t);
  const repo = join(home, '..', 'consumer');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  createProject(home, { slug: 'consumer', name: 'Consumer', idPrefix: 'CO', localPath: repo });
  for (let i = 1; i <= 3; i++) createTask(home, 'consumer', { title: `Tarea ${i}` }, 'web');
  return home;
}

const sleeps: number[] = [];
const options = (api: ReturnType<typeof fakeApi>, extra: Partial<CapySyncOptions> = {}): CapySyncOptions => ({
  env: { CAPY_API_KEY: KEY },
  capyProject: 'WAYF',
  now: NOW,
  fetch: api.fetch,
  sleep: async (ms) => void sleeps.push(ms),
  ...extra,
});

const capyFile = (home: string, month: string) => join(home, 'projects', 'consumer', 'usage', 'capy', `${month}.jsonl`);
const read = (home: string, month: string): UsageLine[] =>
  existsSync(capyFile(home, month)) ? readFileSync(capyFile(home, month), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
const MONTH = localDay(new Date('2026-12-14T12:00:00Z')).slice(0, 7);
const D1 = localDay(new Date('2026-12-14T12:00:00Z'));
const D2 = localDay(new Date('2026-12-15T10:00:00Z'));

const THREADS = [
  { id: 'thr_1', title: 'Plan del crew (CO-1)' },
  { id: 'thr_6', title: 'Otro crew de CO-1' },
  { id: 'thr_2', title: 'Compartido CO-3 y CO-2, otra vez CO-3' },
  { id: 'thr_3', title: 'Sin tarea' },
  { id: 'thr_4', title: 'Sobre CO-9 y WAYF-3' },
  { id: 'thr_5', title: null },
];
const ROWS: FakeRow[] = [
  { start: '2026-12-14T12:00:00Z', threadId: 'thr_1', model: 'anthropic/claude-opus-5-5', tokens: tok(10, 20, 30, 40) },
  { start: '2026-12-14T12:00:00Z', threadId: 'thr_6', model: 'anthropic/claude-opus-5-5', tokens: tok(1, 2, 3, 4) },
  { start: '2026-12-14T12:00:00Z', threadId: 'thr_2', model: 'anthropic/claude-sonnet-5-5', tokens: tok(5, 5, 5, 5) },
  { start: '2026-12-15T10:00:00Z', threadId: 'thr_3', model: 'anthropic/claude-opus-5-5', tokens: tok(100, 0, 0, 0) },
  { start: '2026-12-15T10:00:00Z', threadId: 'thr_4', model: 'anthropic/claude-opus-5-5', tokens: tok(0, 200, 0, 0) },
  { start: '2026-12-15T10:00:00Z', threadId: 'private', model: 'claude-haiku-4-5', tokens: tok(7, 7, 7, 7) },
  { start: '2026-12-15T10:00:00Z', threadId: null, model: 'anthropic/claude-haiku-4-5', tokens: tok(1, 1, 1, 1) },
  { start: '2026-12-15T10:00:00Z', threadId: 'thr_7', model: 'anthropic/claude-opus-5-5', tokens: tok(0, 0, 0, 300) },
  { start: '2026-12-15T10:00:00Z', threadId: 'thr_1', itemType: 'machine', model: null, tokens: tok(999, 999, 999, 999) },
  { start: '2026-12-15T10:00:00Z', threadId: 'thr_1', model: 'anthropic/claude-opus-5-5', tokens: { ...tok(1, 1, 1, 1), inputTokens: 'Infinity' } },
];
const api = (extra: Parameters<typeof fakeApi>[0] = {}) => fakeApi({ rows: ROWS, threads: THREADS, byId: { thr_7: { title: 'Revisión de CO-3' } }, ...extra });

const strip = ({ in: i, out, cacheRead, cacheWrite, messages, ...rest }: UsageLine) => ({ ...rest, in: i, out, cacheRead, cacheWrite, messages });

test('three pages of Capy become one line per local day × model × task, attributed by the thread title', async (t) => {
  const home = setup(t);
  const fake = api();
  const result = await syncCapyUsage(home, 'consumer', options(fake));
  const base = { v: 1, agent: 'capy', messages: 0 };
  assert.deepEqual(read(home, MONTH).map(strip), [
    { ...base, day: D1, model: 'claude-opus-5-5', task: 'CO-1', via: 'title', shared: [], in: 11, out: 22, cacheRead: 33, cacheWrite: 44 },
    { ...base, day: D1, model: 'claude-sonnet-5-5', task: null, via: 'shared', shared: ['CO-2', 'CO-3'], in: 5, out: 5, cacheRead: 5, cacheWrite: 5 },
    { ...base, day: D2, model: 'claude-haiku-4-5', task: null, via: 'none', shared: [], in: 8, out: 8, cacheRead: 8, cacheWrite: 8 },
    { ...base, day: D2, model: 'claude-opus-5-5', task: null, via: 'none', shared: [], in: 100, out: 200, cacheRead: 0, cacheWrite: 0 },
    { ...base, day: D2, model: 'claude-opus-5-5', task: 'CO-3', via: 'title', shared: [], in: 0, out: 0, cacheRead: 0, cacheWrite: 300 },
  ]);
  assert.equal(result.lines, 5);
  assert.equal(result.discarded, 1);
  assert.equal(fake.calls.filter((c) => c.path === '/api/v1/usage/series').length, 6, '5 pages of rows in the first 31-day window plus the empty page of the second');
  assert.deepEqual(fake.calls.filter((c) => c.path === '/api/v1/threads/thr_7').length, 1);
  const series = fake.calls.find((c) => c.path === '/api/v1/usage/series')!;
  assert.deepEqual([series.params.get('granularity'), series.params.getAll('groupBy'), series.params.get('projectIds')], ['hour', ['thread', 'item'], 'prj_1']);
  assert.ok(fake.calls.every((c) => c.auth === `Bearer ${KEY}`));
  assert.ok(existsSync(join(home, 'projects', 'consumer', 'usage', '.gitignore')));
  assert.deepEqual(readCapySync(home, 'consumer'), { at: result.at, from: '2026-11-11', to: '2026-12-15' });
});

test('inputTokens includes the cache: in is the uncached input, with the real figures of WAYF-28 (2026-12-15)', async (t) => {
  const home = setup(t);
  const real = { inputTokens: 3_474_448, outputTokens: 49_443, cacheReadTokens: 3_299_285, cacheWriteTokens: 175_083 };
  const fake = api({ rows: [{ start: '2026-12-15T10:00:00Z', threadId: 'thr_3', model: 'anthropic/claude-opus-5-5', tokens: real }] });
  await syncCapyUsage(home, 'consumer', options(fake));
  const [line, ...rest] = read(home, MONTH);
  assert.equal(rest.length, 0);
  assert.deepEqual([line!.in, line!.out, line!.cacheRead, line!.cacheWrite], [80, 49_443, 3_299_285, 175_083]);
});

test('when the cache is larger than inputTokens, in is 0 and never negative', async (t) => {
  const home = setup(t);
  const odd = { inputTokens: 100, outputTokens: 5, cacheReadTokens: 90, cacheWriteTokens: 30 };
  const fake = api({ rows: [{ start: '2026-12-15T10:00:00Z', threadId: 'thr_3', model: 'anthropic/claude-opus-5-5', tokens: odd }] });
  await syncCapyUsage(home, 'consumer', options(fake));
  const [line] = read(home, MONTH);
  assert.deepEqual([line!.in, line!.out, line!.cacheRead, line!.cacheWrite], [0, 5, 90, 30]);
});

test('syncing again leaves the files identical; a changed bucket is replaced and a vanished one disappears; days outside the window stay', async (t) => {
  const home = setup(t);
  const dir = join(home, 'projects', 'consumer', 'usage', 'capy');
  mkdirSync(dir, { recursive: true });
  const old = (day: string, n: number) => JSON.stringify({ v: 1, day, agent: 'capy', model: 'claude-opus-5-5', task: null, via: 'none', shared: [], in: n, out: 0, cacheRead: 0, cacheWrite: 0, messages: 0 });
  writeFileSync(capyFile(home, MONTH), `${old('2026-12-02', 77)}\n${old('2026-12-12', 88)}\nnot json\n`);
  const opts = (fake: ReturnType<typeof fakeApi>) => options(fake, { from: '2026-12-10' });
  await syncCapyUsage(home, 'consumer', opts(api()));
  const first = readFileSync(capyFile(home, MONTH), 'utf8');
  const lines = first.trim().split('\n');
  assert.equal(lines[0], old('2026-12-02', 77), 'a day before the window is untouched');
  assert.equal(lines[1], 'not json', 'what this version cannot read is kept as it is');
  assert.ok(!first.includes('"in":88'), 'a line inside the window the API no longer returns is gone');
  await syncCapyUsage(home, 'consumer', opts(api()));
  assert.equal(readFileSync(capyFile(home, MONTH), 'utf8'), first);

  const changed = ROWS.map((r) => (r.threadId === 'thr_1' && r.model && r.tokens?.inputTokens === 80 ? { ...r, tokens: tok(11, 20, 30, 40) } : r));
  await syncCapyUsage(home, 'consumer', opts(api({ rows: changed })));
  const second = readFileSync(capyFile(home, MONTH), 'utf8').trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as UsageLine);
  assert.equal(second.find((l) => l.task === 'CO-1')!.in, 12, 'replaced (11 + 1), never added to the old value');

  await syncCapyUsage(home, 'consumer', opts(api({ rows: changed.filter((r) => r.threadId !== 'thr_3' && r.threadId !== 'thr_4') })));
  assert.ok(!readFileSync(capyFile(home, MONTH), 'utf8').trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as UsageLine).some((l) => l.day === D2 && l.model === 'claude-opus-5-5' && l.via === 'none'));
});

test('a window of several months is cut in pieces and a bucket on the border is neither lost nor counted twice', async (t) => {
  const home = setup(t);
  const probe = api({ rows: [] });
  await syncCapyUsage(home, 'consumer', options(probe, { from: '2026-09-01' }));
  const windows = probe.calls.filter((c) => c.path === '/api/v1/usage/series').map((c) => [c.params.get('from')!, c.params.get('to')!]);
  assert.ok(windows.length >= 4, 'cut in windows of at most 31 days');
  for (const [from, to] of windows) assert.ok(Date.parse(to) - Date.parse(from) <= 31 * 24 * 3600 * 1000);
  assert.equal(windows[1]![0], windows[0]![1]);
  const border = windows[0]![1];
  const fake = api({ rows: [{ start: border, threadId: 'thr_3', model: 'anthropic/claude-opus-5-5', tokens: tok(5, 0, 0, 0) }, ...ROWS] });
  await syncCapyUsage(home, 'consumer', options(fake, { from: '2026-09-01' }));
  const borderDay = localDay(new Date(border));
  const mine = readUsage(home, 'consumer', borderDay, borderDay, 'capy');
  assert.equal(mine.totals.in, 5);
});

test('429 waits what Capy asks and retries; every other failure stops with a fixed message and writes nothing', async (t) => {
  const home = setup(t);
  sleeps.length = 0;
  await syncCapyUsage(home, 'consumer', options(api({ fail: (p, n) => (p === '/api/v1/usage/series' && n === 1 ? new Response(JSON.stringify({ _tag: 'capy/RateLimited', retryAfterSeconds: 2 }), { status: 429 }) : undefined) })));
  assert.deepEqual(sleeps, [2000]);

  const before = tree(home);
  const reject = async (fake: ReturnType<typeof fakeApi>, key: string, extra: Partial<CapySyncOptions> = {}) => {
    await assert.rejects(syncCapyUsage(home, 'consumer', options(fake, extra)), (error: unknown) => {
      assert.ok(error instanceof WayfinderError);
      assert.equal(error.key, key);
      assert.ok(!`${error.message}${error.stack}${JSON.stringify(error)}`.includes(KEY));
      return true;
    });
    assert.deepEqual(tree(home), before, `${key}: nothing changed`);
  };
  sleeps.length = 0;
  await reject(api({ fail: (p) => (p === '/api/v1/usage/series' ? new Response(JSON.stringify({ retryAfterSeconds: 500 }), { status: 429 }) : undefined) }), 'capy.rateLimited');
  assert.deepEqual(sleeps, [60_000, 60_000, 60_000], 'three retries, each at most 60 s');
  await reject(api({ fail: (p) => (p === '/api/v1/usage/series' ? new Response(JSON.stringify({ _tag: 'capy/UsageUnavailable' }), { status: 503 }) : undefined) }), 'capy.unavailable');
  await reject(api({ fail: () => new Response('{}', { status: 401 }) }), 'capy.unauthorized');
  await reject(api({ fail: () => new Response('{}', { status: 403 }) }), 'capy.unauthorized');
  await reject(api({ fail: (p) => (p === '/api/v1/usage/series' ? new Response(JSON.stringify({ _tag: 'capy/InvalidRequest', message: KEY }), { status: 400 }) : undefined) }), 'capy.badRequest');
  await reject(api({ fail: () => new Response('<html>' + KEY, { status: 502 }) }), 'capy.http');
  await reject(api({ fail: () => Object.assign(new Error(`connect failed with ${KEY}`), { cause: new Error(KEY) }) }), 'capy.network');
  await reject(api({ fail: (p) => (p === '/api/v1/usage/series' ? new Response('not json ' + KEY, { status: 200 }) : undefined) }), 'capy.badResponse');
  await reject(api({ fail: (p, n) => (p === '/api/v1/usage/series' && n === 3 ? new Response('{}', { status: 500 }) : undefined) }), 'capy.http');
  await reject(api({ fail: (p) => (p === '/api/v1/threads/thr_7' ? new Response('{}', { status: 500 }) : undefined) }), 'capy.http');
  await reject(api({ pageSize: 1000, rows: ROWS, fail: (p) => (p === '/api/v1/usage/series' ? new Response(JSON.stringify({ items: [], cursor: '1:again' }), { status: 200 }) : undefined) }), 'capy.tooManyPages');
  await reject(api(), 'capy.projectNotFound', { capyProject: 'NOPE' });
});

test('without a key, with a key of the wrong shape, or with a key as project there is no request at all', async (t) => {
  const home = setup(t);
  const fake = api();
  for (const [env, key] of [[{}, 'capy.noKey'], [{ CAPY_API_KEY: 'capy_short' }, 'capy.noKey'], [{ CAPY_API_KEY: '  ' }, 'capy.noKey']] as const) {
    await assert.rejects(syncCapyUsage(home, 'consumer', options(fake, { env })), (e: unknown) => e instanceof WayfinderError && e.key === key);
  }
  await assert.rejects(syncCapyUsage(home, 'consumer', options(fake, { capyProject: KEY })), (e: unknown) => e instanceof WayfinderError && e.key === 'capy.invalidProject' && !e.message.includes(KEY));
  await assert.rejects(syncCapyUsage(home, 'consumer', options(fake, { capyProject: undefined })), (e: unknown) => e instanceof WayfinderError && e.key === 'capy.projectRequired');
  await assert.rejects(syncCapyUsage(home, 'consumer', options(fake, { from: '2026-02-31' })), (e: unknown) => e instanceof WayfinderError && e.key === 'capy.invalidFrom');
  await assert.rejects(syncCapyUsage(home, 'consumer', options(fake, { from: '2027-01-01' })), (e: unknown) => e instanceof WayfinderError && e.key === 'capy.invalidFrom');
  assert.equal(fake.calls.length, 0);
});

test('the key is not in any file of the data folder nor in its git history, and the project is remembered only after a sync worked', async (t) => {
  const home = setup(t);
  const commits = commitCount(home);
  await assert.rejects(syncCapyUsage(home, 'consumer', options(api({ fail: (p) => (p === '/api/v1/usage/series' ? new Response('{}', { status: 500 }) : undefined) }))));
  assert.equal(readProject(home, 'consumer')!.data.capyProject, undefined);
  assert.equal(readCapySync(home, 'consumer'), null);

  await syncCapyUsage(home, 'consumer', options(api()));
  assert.equal(readProject(home, 'consumer')!.data.capyProject, 'WAYF');
  assert.equal(commitCount(home), commits + 1);
  const fake = api();
  await syncCapyUsage(home, 'consumer', options(fake, { capyProject: undefined }));
  assert.equal(fake.calls.find((c) => c.path === '/api/v1/usage/series')!.params.get('projectIds'), 'prj_1', 'the stored project is reused');
  assert.equal(commitCount(home), commits + 1, 'nothing new to remember: no new commit');

  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '.git' ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  const files = walk(home);
  assert.ok(files.some((f) => f.endsWith('capy-sync.json')) && files.some((f) => f.endsWith('.jsonl')));
  for (const file of files) assert.ok(!readFileSync(file, 'utf8').includes(KEY), file);
  assert.ok(!gitOut(home, 'log', '-p', '--all').includes(KEY));
});

test('the Claude Code files do not change, and the source filter splits and adds up', async (t) => {
  const home = setup(t);
  const claudeDir = join(home, 'projects', 'consumer', 'usage');
  mkdirSync(claudeDir, { recursive: true });
  const claude = (day: string, model: string, n: number) => JSON.stringify({ v: 1, day, agent: 'claude', model, task: 'CO-1', via: 'focus', shared: [], in: n, out: n, cacheRead: n, cacheWrite: n, messages: 2 });
  const text = `${claude(D1, 'claude-opus-5-5', 1000)}\n${claude(D2, 'claude-fable-9', 3)}\n`;
  writeFileSync(join(claudeDir, `${MONTH}.jsonl`), text);
  const before = readUsage(home, 'consumer', '2026-01-01', '2026-12-31', 'claude');
  await syncCapyUsage(home, 'consumer', options(api()));
  assert.equal(readFileSync(join(claudeDir, `${MONTH}.jsonl`), 'utf8'), text);
  assert.deepEqual(readUsage(home, 'consumer', '2026-01-01', '2026-12-31', 'claude'), before);

  const all = readUsage(home, 'consumer', '2026-01-01', '2026-12-31');
  const capy = readUsage(home, 'consumer', '2026-01-01', '2026-12-31', 'capy');
  assert.equal(all.totals.in, before.totals.in + capy.totals.in);
  assert.equal(all.totals.messages, 4);
  assert.deepEqual(all.byModel.map((m) => `${m.agent}:${m.model}`).sort(), ['capy:claude-haiku-4-5', 'capy:claude-opus-5-5', 'capy:claude-sonnet-5-5', 'claude:claude-fable-9', 'claude:claude-opus-5-5']);
  const sum = (rows: Array<{ in: number }>) => rows.reduce((n, r) => n + r.in, 0);
  assert.equal(sum(all.byModel), all.totals.in);
  assert.equal(sum(all.byDay), all.totals.in);
  assert.equal(sum(all.byDay.flatMap((d) => d.models)), all.totals.in);
  assert.equal(sum(all.byTask), all.totals.in);
  assert.equal(sum(all.byTask.flatMap((x) => x.models)), all.totals.in);
  assert.ok(all.byDay.find((d) => d.day === D1)!.models.some((m) => m.agent === 'capy' && m.model === 'claude-opus-5-5') && all.byDay.find((d) => d.day === D1)!.models.some((m) => m.agent === 'claude' && m.model === 'claude-opus-5-5'), 'the same model of two sources stays in two rows');
});

test('the 1.1.0 reader gives the same totals with or without usage/capy/ beside the Claude Code files, and a capy line in the Claude file is not read', async (t) => {
  const home = setup(t);
  const claudeDir = join(home, 'projects', 'consumer', 'usage');
  mkdirSync(claudeDir, { recursive: true });
  const line = (agent: string, via: string) => JSON.stringify({ v: 1, day: D1, agent, model: 'claude-opus-5-5', task: null, via, shared: [], in: 4, out: 3, cacheRead: 2, cacheWrite: 1, messages: 1 });
  writeFileSync(join(claudeDir, `${MONTH}.jsonl`), `${line('claude', 'none')}\n${line('capy', 'none')}\n${line('claude', 'title')}\n`);
  const without = readUsage110(home, 'consumer', '2026-01-01', '2026-12-31');
  await syncCapyUsage(home, 'consumer', options(api()));
  assert.ok(existsSync(capyFile(home, MONTH)));
  assert.deepEqual(readUsage110(home, 'consumer', '2026-01-01', '2026-12-31'), without);
  assert.equal(without.totals.in, 4);
  assert.deepEqual(readUsage(home, 'consumer', '2026-01-01', '2026-12-31', 'claude').totals, without.totals, 'the new reader agrees with the old one on Claude Code');
});

test('without the store lock nothing is written', async (t) => {
  const home = setup(t);
  const lock = join(home, '.wayfinder.lock');
  mkdirSync(lock);
  const future = new Date(Date.now() + 3600_000);
  utimesSync(lock, future, future);
  const before = tree(home);
  await assert.rejects(syncCapyUsage(home, 'consumer', options(api())), (e: unknown) => e instanceof WayfinderError && e.key === 'store.lockTimeout');
  assert.deepEqual(tree(home), before);
});

test('a Capy key in a log text is flagged like any other secret', (t) => {
  const home = setup(t);
  assert.ok(findSecrets(`la clave es ${KEY} ok`).includes('capy-api-key'));
  assert.ok(!findSecrets('capy_short y capy_').includes('capy-api-key'));
  assert.throws(() => appendLog(home, 'consumer', `probando ${KEY}`), (e: unknown) => e instanceof WayfinderError && e.key === 'store.secretRejected');
});

function runCli(home: string, args: string[], env: Record<string, string>) {
  const { WAYFINDER_LANG: _lang, WAYFINDER_HOME: _home, CAPY_API_KEY: _key, ...base } = process.env;
  return spawnSync(process.execPath, ['--import', stub, cli, 'usage', 'sync-capy', ...args], { encoding: 'utf8', env: { ...base, WAYFINDER_HOME: home, ...env }, timeout: 60_000 });
}

test('the command: usage errors, no key, a failing fetch and a good sync, without the key on any output', (t) => {
  const home = setup(t);
  const bare = runCli(home, [], {});
  assert.equal(bare.status, 2);
  assert.match(bare.stderr, /sync-capy --project/);

  const missing = runCli(home, ['--project', 'consumer', '--capy-project', 'WAYF'], {});
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /CAPY_API_KEY/);

  const failing = runCli(home, ['--project', 'consumer', '--capy-project', 'WAYF'], { CAPY_API_KEY: KEY, CAPY_STUB: 'throw' });
  assert.equal(failing.status, 1);
  assert.match(failing.stderr, /No se pudo hablar con Capy/);
  assert.ok(!(failing.stdout + failing.stderr).includes(KEY));
  assert.ok(!existsSync(join(home, 'projects', 'consumer', 'usage', 'capy')));

  const ok = runCli(home, ['--project', 'consumer', '--capy-project', 'WAYF'], { CAPY_API_KEY: KEY, CAPY_STUB: 'ok' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /1 líneas/);
  assert.ok(!(ok.stdout + ok.stderr).includes(KEY));
  const total = readUsage(home, 'consumer', '2020-01-01', '2030-01-01', 'capy');
  assert.deepEqual([total.totals.in, total.byTask[0]!.task], [10, 'CO-1']);
  assert.equal(readProject(home, 'consumer')!.data.capyProject, 'WAYF');
});
