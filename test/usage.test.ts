import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject } from '../src/store/project.ts';
import { createTask, setStatus } from '../src/store/tasks.ts';
import { localDay } from '../src/store/time.ts';
import { collectUsage, MAX_READ_BYTES, readUsage, type UsageLine } from '../src/store/usage.ts';
import { commitCount, makeHome } from './helpers.ts';

/**
 * Synthetic transcripts shaped like Claude Code 2.1.332 writes them (test/fixtures/usage/README.md).
 * Main session (claude-opus-5-5): msg_A twice (two content blocks), msg_B calls wf_set_status CO-1
 * in-progress, a <synthetic> message, msg_C, msg_D calls wf_log CO-2, msg_E, and msg_F cut halfway
 * (its rest is in tail.txt). Subagents: msg_S1 twice (claude-sonnet-5-5) and, nested, msg_S2 (haiku).
 */
const fixtures = fileURLToPath(new URL('./fixtures/usage/claude', import.meta.url));
const bundle = fileURLToPath(new URL('../plugin/dist/wayfinder.mjs', import.meta.url));
const SESSION = '0a1b2c3d-0000-4000-8000-000000000001';
const CANARY = 'CANARY-7f3a';
const DAY = localDay(new Date('2026-12-15T10:00:00.000Z'));
const MONTH = DAY.slice(0, 7);
const clock = () => new Date('2026-12-15T12:00:00.000Z');

function setup(t: Parameters<typeof makeHome>[0], inProgress = ['CO-1', 'CO-2']) {
  const home = makeHome(t);
  const repo = join(home, '..', 'consumer');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  createProject(home, { slug: 'consumer', name: 'Consumer', idPrefix: 'CO', localPath: repo });
  for (let i = 1; i <= 3; i++) createTask(home, 'consumer', { title: `Tarea ${i}` }, 'web');
  for (const id of inProgress) setStatus(home, 'consumer', id, 'in-progress', 'mcp', { trivial: true, note: 'cambio mínimo' });
  const transcripts = join(home, '..', 'transcripts');
  cpSync(fixtures, transcripts, { recursive: true });
  const main = join(transcripts, `${SESSION}.jsonl`);
  const tail = readFileSync(join(transcripts, 'tail.txt'), 'utf8');
  return { home, repo, transcripts, main, tail, input: { transcript_path: main, session_id: SESSION } };
}

const usageDir = (home: string) => join(home, 'projects', 'consumer', 'usage');
function lines(home: string): UsageLine[] {
  const file = join(usageDir(home), `${MONTH}.jsonl`);
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}
const project = { slug: 'consumer', idPrefix: 'CO' };
const sum = (rows: UsageLine[], key: keyof UsageLine) => rows.reduce((n, r) => n + (r[key] as number), 0);
const message = (id: string, tokens: number) =>
  `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', id, content: [{ type: 'text', text: CANARY }], usage: { input_tokens: tokens } }, requestId: `r-${id}`, timestamp: '2026-12-15T10:00:00.000Z' })}\n`;

test('counts each message once, skips <synthetic>, follows the session focus and attributes subagents to it', (t) => {
  const { home, input } = setup(t);
  collectUsage(home, project, input, clock);
  const rows = lines(home).map(({ in: i, out, cacheRead, cacheWrite, messages, model, task, via, shared, day, v, agent }) => ({ v, day, agent, model, task, via, shared, in: i, out, cacheRead, cacheWrite, messages }));
  const base = { v: 1, day: DAY, agent: 'claude' };
  assert.deepEqual(rows, [
    { ...base, model: 'claude-opus-5-5', task: null, via: 'shared', shared: ['CO-1', 'CO-2'], in: 13, out: 12, cacheRead: 300, cacheWrite: 20, messages: 2 },
    { ...base, model: 'claude-opus-5-5', task: 'CO-1', via: 'focus', shared: [], in: 5, out: 6, cacheRead: 700, cacheWrite: 40, messages: 2 },
    { ...base, model: 'claude-opus-5-5', task: 'CO-2', via: 'focus', shared: [], in: 5, out: 5, cacheRead: 500, cacheWrite: 0, messages: 1 },
    { ...base, model: 'claude-sonnet-5-5', task: 'CO-2', via: 'focus', shared: [], in: 2, out: 3, cacheRead: 50, cacheWrite: 10, messages: 1 },
    { ...base, model: 'claude-haiku-4-5-20251001', task: 'CO-2', via: 'focus', shared: [], in: 1, out: 1, cacheRead: 0, cacheWrite: 0, messages: 1 },
  ]);
});

test('only what is new is added: the cut line waits for its end, and a second run with nothing new writes nothing', (t) => {
  const { home, main, tail, input } = setup(t);
  collectUsage(home, project, input, clock);
  const first = readFileSync(join(usageDir(home), `${MONTH}.jsonl`), 'utf8');
  collectUsage(home, project, input, clock);
  assert.equal(readFileSync(join(usageDir(home), `${MONTH}.jsonl`), 'utf8'), first);
  appendFileSync(main, tail);
  collectUsage(home, project, input, clock);
  const added = lines(home).slice(5);
  assert.deepEqual(added.map((r) => [r.task, r.via, r.in, r.out, r.messages]), [['CO-2', 'focus', 1000, 1000, 1]]);
});

test('a message split across two runs is still counted once', (t) => {
  const { home, main } = setup(t, []);
  const text = readFileSync(main, 'utf8');
  const cut = text.indexOf('\n', text.indexOf('"msg_A"')) + 1;
  writeFileSync(main, text.slice(0, cut));
  collectUsage(home, project, { transcript_path: main }, clock);
  assert.deepEqual(lines(home).map((r) => [r.via, r.in, r.messages]), [['none', 10, 1]]);
  writeFileSync(main, text);
  collectUsage(home, project, { transcript_path: main }, clock);
  assert.equal(sum(lines(home).filter((r) => r.model === 'claude-opus-5-5'), 'in'), 10 + 3 + 1 + 4 + 5);
});

test('the usage folder keeps integers, models, days and task IDs only: no text, path or session ID', (t) => {
  const { home, input, transcripts } = setup(t);
  collectUsage(home, project, input, clock);
  const dir = usageDir(home);
  assert.deepEqual(readdirSync(dir).sort(), ['.gitignore', `${MONTH}.jsonl`]);
  const stored = readFileSync(join(dir, `${MONTH}.jsonl`), 'utf8');
  for (const forbidden of [CANARY, SESSION, 'synthetic', 'msg_', 'req_', 'toolu', 'wf_log', 'Bash', transcripts.replaceAll('\\', '\\\\'), 'transcripts']) {
    assert.ok(!stored.includes(forbidden), forbidden);
  }
  for (const row of lines(home)) assert.deepEqual(Object.keys(row), ['v', 'day', 'agent', 'model', 'task', 'via', 'shared', 'in', 'out', 'cacheRead', 'cacheWrite', 'messages']);
  assert.ok(!readFileSync(join(home, '.state', 'usage-cursors.json'), 'utf8').includes(CANARY));
});

test('usage stays out of the data repository: no commit and a clean git status', (t) => {
  const { home, input, main, tail } = setup(t);
  const commits = commitCount(home);
  collectUsage(home, project, input, clock);
  appendFileSync(main, tail);
  collectUsage(home, project, input, clock);
  assert.equal(commitCount(home), commits);
  assert.equal(execFileSync('git', ['-C', home, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }), '');
});

test('without a focus: the only in-progress task, or no task at all', (t) => {
  const single = setup(t, ['CO-3']);
  collectUsage(single.home, project, { transcript_path: single.main }, clock);
  const rows = lines(single.home);
  // CO-1 and CO-2 are focused by the transcript but not in progress, so the snapshot decides.
  assert.deepEqual([...new Set(rows.map((r) => `${r.task}/${r.via}`))], ['CO-3/single']);
  const none = setup(t, []);
  collectUsage(none.home, project, none.input, clock);
  assert.deepEqual([...new Set(lines(none.home).map((r) => `${r.task}/${r.via}`))], ['null/none']);
});

test('two sessions focused on different in-progress tasks each keep their own; stop then session-end counts nothing twice', (t) => {
  const { home, transcripts } = setup(t);
  const assistant = (id: string, tool: object | null, tokens: number) =>
    JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', id, content: tool ? [{ type: 'tool_use', name: 'mcp__wayfinder__wf_set_status', input: tool }] : [{ type: 'text', text: CANARY }], usage: { input_tokens: tokens, output_tokens: 0 } }, requestId: `r${id}`, timestamp: '2026-12-15T10:00:00.000Z' }) + '\n';
  const one = join(transcripts, 'one.jsonl');
  const two = join(transcripts, 'two.jsonl');
  writeFileSync(one, assistant('m1', { id: 'CO-1', status: 'in-progress' }, 0) + assistant('m2', null, 7));
  writeFileSync(two, assistant('m3', { id: 'CO-2', status: 'in-progress' }, 0) + assistant('m4', null, 11));
  for (const transcript_path of [one, two, one, two]) collectUsage(home, project, { transcript_path, session_id: 'x' }, clock);
  assert.deepEqual(lines(home).map((r) => [r.task, r.in]), [['CO-1', 7], ['CO-2', 11]]);
  appendFileSync(one, assistant('m5', null, 5));
  collectUsage(home, project, { transcript_path: one }, clock);
  collectUsage(home, project, { transcript_path: one }, clock);
  appendFileSync(one, assistant('m6', { id: 'CO-1', status: 'done' }, 3) + assistant('m7', null, 2));
  collectUsage(home, project, { transcript_path: one }, clock);
  assert.deepEqual(lines(home).map((r) => [r.task, r.via, r.in]), [['CO-1', 'focus', 7], ['CO-2', 'focus', 11], ['CO-1', 'focus', 5], ['CO-1', 'focus', 3], [null, 'shared', 2]]);
});

test('Stop and SessionEnd racing over the same transcript count it once', async (t) => {
  const { home, repo, input } = setup(t);
  const env = { ...process.env, WAYFINDER_HOME: home, CLAUDE_PROJECT_DIR: repo };
  const run = (event: string) =>
    new Promise<number>((done) => {
      const child = spawn(process.execPath, [bundle, 'hook', event], { env, stdio: ['pipe', 'ignore', 'ignore'] });
      child.stdin.end(JSON.stringify({ ...input, cwd: repo, hook_event_name: event }));
      child.on('close', (code) => done(code ?? -1));
    });
  assert.deepEqual(await Promise.all([run('stop'), run('session-end'), run('stop')]), [0, 0, 0]);
  assert.equal(sum(lines(home), 'messages'), 7);
  assert.equal(sum(lines(home), 'in'), 13 + 5 + 5 + 2 + 1);
});

test('unreadable cursors restart every transcript at its current size; a transcript that shrinks is skipped to its end', (t) => {
  const { home, main, tail, input } = setup(t);
  mkdirSync(join(home, '.state'), { recursive: true });
  writeFileSync(join(home, '.state', 'usage-cursors.json'), '{ not json');
  collectUsage(home, project, input, clock);
  assert.deepEqual(lines(home), [], 'nothing already in the transcript is counted again');
  // msg_F started before the restarted cursor, so only msg_G counts.
  appendFileSync(main, tail + message('msg_G', 1000));
  collectUsage(home, project, input, clock);
  assert.deepEqual(lines(home).map((r) => [r.in, r.messages]), [[1000, 1]]);
  truncateSync(main, 100);
  collectUsage(home, project, input, clock);
  appendFileSync(main, `\n${message('msg_H', 1000)}`);
  collectUsage(home, project, input, clock);
  assert.deepEqual(lines(home).map((r) => r.in), [1000, 1000]);
});

test('odd input writes nothing: missing, relative, non-jsonl or folder transcripts, and a session ID that escapes', (t) => {
  const { home, main, transcripts } = setup(t);
  mkdirSync(join(transcripts, 'folder.jsonl'));
  for (const transcript_path of [undefined, 42, 'relative.jsonl', join(transcripts, 'missing.jsonl'), join(transcripts, 'tail.txt'), join(transcripts, 'folder.jsonl')]) {
    collectUsage(home, project, { transcript_path, session_id: SESSION }, clock);
  }
  assert.ok(!existsSync(usageDir(home)));
  assert.ok(!existsSync(join(home, '.state', 'usage-cursors.json')));
  collectUsage(home, project, { transcript_path: main, session_id: `../${SESSION}` }, clock);
  assert.deepEqual([...new Set(lines(home).map((r) => r.model))], ['claude-opus-5-5'], 'no subagents read through an invalid session ID');
});

test('models outside the allowed shape become unknown; lines without usage or with zero usage are ignored', (t) => {
  const { home, transcripts } = setup(t, []);
  const file = join(transcripts, 'odd.jsonl');
  const row = (model: unknown, usage: unknown, id: string) => JSON.stringify({ type: 'assistant', message: { model, id, usage }, requestId: id }) + '\n';
  writeFileSync(file, row('x y <script>', { input_tokens: 4 }, 'a') + row('claude-opus-5-5', null, 'b') + row('claude-opus-5-5', { input_tokens: 0, output_tokens: -3 }, 'c') + 'garbage\n{"type":"assistant"}\n');
  collectUsage(home, project, { transcript_path: file }, clock);
  assert.deepEqual(lines(home).map((r) => [r.model, r.in, r.via]), [['unknown', 4, 'none']]);
});

test('a Codex rollout passed by its Stop hook counts nothing (Codex comes in increment 3)', (t) => {
  const { home, transcripts } = setup(t);
  const file = join(transcripts, 'rollout.jsonl');
  writeFileSync(file, [
    { timestamp: '2026-12-15T10:00:00.000Z', type: 'turn_context', payload: { model: 'gpt-6-luna' } },
    { timestamp: '2026-12-15T10:00:01.000Z', type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: CANARY }] } },
    { timestamp: '2026-12-15T10:00:02.000Z', type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 9, output_tokens: 9 } } } },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');
  collectUsage(home, project, { transcript_path: file, session_id: 'x' }, clock);
  assert.ok(!existsSync(usageDir(home)));
});

test('data from a newer format: nothing is written, not even the cursors', (t) => {
  const { home, input } = setup(t);
  writeFileSync(join(home, 'FORMAT'), '2\n');
  assert.throws(() => collectUsage(home, project, input, clock), (e: { key?: string }) => e.key === 'store.dataNewer');
  assert.ok(!existsSync(usageDir(home)));
  assert.ok(!existsSync(join(home, '.state', 'usage-cursors.json')));
});

test(`one run reads at most ${MAX_READ_BYTES} bytes; the rest is read by the next one`, (t) => {
  const { home, transcripts } = setup(t, []);
  const file = join(transcripts, 'big.jsonl');
  const filler = `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'x'.repeat(1000) } })}\n`;
  writeFileSync(file, filler.repeat(Math.ceil(MAX_READ_BYTES / filler.length) + 10));
  appendFileSync(file, JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', id: 'big', usage: { input_tokens: 9 } }, requestId: 'big' }) + '\n');
  collectUsage(home, project, { transcript_path: file }, clock);
  assert.deepEqual(lines(home), []);
  collectUsage(home, project, { transcript_path: file }, clock);
  assert.deepEqual(lines(home).map((r) => r.in), [9]);
});

test('readUsage adds up by model, task and day within the range and skips unreadable lines', (t) => {
  const { home, input, main, tail } = setup(t);
  collectUsage(home, project, input, clock);
  appendFileSync(main, tail);
  collectUsage(home, project, input, clock);
  appendFileSync(join(usageDir(home), `${MONTH}.jsonl`), 'garbage\n{"v":2,"day":"2026-12-15"}\n{"v":1,"day":"2026-12-15","agent":"claude","model":"m","task":"CO-1","via":"focus","shared":[],"in":-1,"out":0,"cacheRead":0,"cacheWrite":0,"messages":1}\n');
  const report = readUsage(home, 'consumer', DAY, DAY);
  const total = (c: { in: number; out: number; cacheRead: number; cacheWrite: number }) => c.in + c.out + c.cacheRead + c.cacheWrite;
  assert.equal(report.totals.messages, 8);
  assert.equal(total(report.totals), report.byModel.reduce((n, m) => n + total(m), 0));
  assert.equal(total(report.totals), report.byTask.reduce((n, m) => n + total(m), 0));
  assert.equal(total(report.totals), report.byDay.reduce((n, m) => n + total(m), 0));
  assert.deepEqual(report.byModel.map((m) => m.model), ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-4-5-20251001']);
  assert.deepEqual(report.byTask.map((x) => [x.task, x.shared, x.models.length]), [['CO-2', [], 3], ['CO-1', [], 1], [null, ['CO-1', 'CO-2'], 1]]);
  assert.deepEqual(report.byDay.map((d) => d.day), [DAY]);
  assert.equal(readUsage(home, 'consumer', '2027-01-01', '2027-01-31').totals.messages, 0);
  assert.equal(readUsage(home, 'nothing-here', DAY, DAY).totals.messages, 0);
});

test('a usage folder without its .gitignore gets it back; a linked subagents folder is not followed', (t) => {
  const { home, main, transcripts } = setup(t, []);
  mkdirSync(usageDir(home), { recursive: true });
  const session = join(transcripts, SESSION);
  const elsewhere = join(transcripts, 'elsewhere');
  renameSync(join(session, 'subagents'), join(elsewhere));
  symlinkSync(elsewhere, join(session, 'subagents'), 'junction');
  collectUsage(home, project, { transcript_path: main, session_id: SESSION }, clock);
  assert.equal(readFileSync(join(usageDir(home), '.gitignore'), 'utf8'), '*\n');
  assert.deepEqual([...new Set(lines(home).map((r) => r.model))], ['claude-opus-5-5']);
});

test('counts above any real message read as 0, and one unreadable cursor entry restarts nothing at 0', (t) => {
  const { home, transcripts } = setup(t, []);
  const file = join(transcripts, 'huge.jsonl');
  writeFileSync(file, `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', id: 'h', usage: { input_tokens: 9e15, output_tokens: 4 } }, requestId: 'h' })}\n`);
  collectUsage(home, project, { transcript_path: file }, clock);
  assert.deepEqual(lines(home).map((r) => [r.in, r.out]), [[0, 4]]);
  writeFileSync(join(home, '.state', 'usage-cursors.json'), JSON.stringify({ [file]: { offset: 'x' } }));
  collectUsage(home, project, { transcript_path: file }, clock);
  assert.equal(lines(home).length, 1, 'the message is not counted again');
});
