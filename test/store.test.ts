import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attachCapture } from '../src/store/attach.ts';
import { parseFrontmatter, serializeFrontmatter } from '../src/store/frontmatter.ts';
import { initHome } from '../src/store/init.ts';
import { appendLog } from '../src/store/log.ts';
import { assertSlug, isWithin, safeJoin } from '../src/store/paths.ts';
import { createProject } from '../src/store/project.ts';
import { compareReady, createTask, dependencyStates, isBlocking, isReady, listTasks, logProgress, readTask, reopenTarget, setStatus, updateTask } from '../src/store/tasks.ts';
import { parseEntries } from '../src/store/history.ts';
import { findSecrets } from '../src/store/secrets.ts';
import { WayfinderError } from '../src/store/errors.ts';
import { commitCount, fixedClock, gitOut, makeHome, makeProject, sha, tree } from './helpers.ts';

const isKey = (key: string) => (e: unknown) => e instanceof WayfinderError && e.key === key;

test('frontmatter tolerates BOM/CRLF, keeps unknown keys and is idempotent', () => {
  const raw = '\uFEFF---\r\nid: WF-1\r\ntitle: Ñandú con acentos\r\ncustom: keep me\r\n---\r\n\r\nCuerpo\r\n';
  const parsed = parseFrontmatter(raw);
  assert.ok(!('error' in parsed));
  assert.equal(parsed.data.custom, 'keep me');
  assert.equal(parsed.body, 'Cuerpo\n');
  const once = serializeFrontmatter(parsed.data, parsed.body);
  assert.doesNotMatch(once, /\r|\uFEFF/);
  const again = parseFrontmatter(once);
  assert.ok(!('error' in again));
  assert.equal(serializeFrontmatter(again.data, again.body), once);
});

test('init is idempotent and an existing home is left untouched', (t) => {
  const home = makeHome(t);
  const before = tree(home);
  const commits = commitCount(home);
  const second = initHome(home);
  assert.equal(second.created, false);
  assert.deepEqual(tree(home), before);
  assert.equal(commitCount(home), commits);
  assert.match(readFileSync(join(home, '.gitignore'), 'utf8'), /\.state\//);
  assert.equal(gitOut(home, 'log', '-1', '--format=%s'), 'wf: init');
  assert.equal(gitOut(home, 'remote'), '');
});

test('init refuses a non-empty folder that is not a Wayfinder home', (t) => {
  const home = makeHome(t);
  const other = join(home, '..', 'other');
  mkdirSync(other);
  writeFileSync(join(other, 'notes.txt'), 'x');
  assert.throws(() => initHome(other), isKey('init.notEmpty'));
});

test('MCP creates proposed/claude and the web creates todo/user, with all 8 fields', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const a = createTask(home, 'demo', { title: 'Añadir filtro', body: 'Detalle' }, 'mcp', clock).task;
  const b = createTask(home, 'demo', { title: 'Otra', priority: 'high' }, 'web', clock).task;
  assert.equal(a.id, 'WF-1');
  assert.equal(a.status, 'proposed');
  assert.equal(a.origin, 'claude');
  assert.equal(b.id, 'WF-2');
  assert.equal(b.status, 'todo');
  assert.equal(b.origin, 'user');
  const parsed = parseFrontmatter(readFileSync(join(home, a.file), 'utf8'));
  assert.ok(!('error' in parsed));
  assert.deepEqual(Object.keys(parsed.data), ['id', 'title', 'status', 'priority', 'origin', 'created', 'updated', 'plan']);
  assert.match(a.file, /^projects\/demo\/tasks\/WF-1-anadir-filtro\.md$/);
});

test('created never changes and updated changes on every write', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const { task } = createTask(home, 'demo', { title: 'T' }, 'web', clock);
  const updated = updateTask(home, 'demo', task.id, { priority: 'high' }, { clock }).task;
  assert.equal(updated.created, task.created);
  assert.notEqual(updated.updated, task.updated);
});

test('an invalid transition is rejected and leaves the file and history intact', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const { task } = createTask(home, 'demo', { title: 'T' }, 'mcp');
  const file = join(home, task.file);
  const hash = sha(file);
  const commits = commitCount(home);
  assert.throws(() => setStatus(home, 'demo', task.id, 'done', 'mcp'), isKey('store.invalidTransition'));
  assert.throws(() => setStatus(home, 'demo', task.id, 'in-progress', 'mcp'), isKey('store.invalidTransition'));
  assert.throws(() => setStatus(home, 'demo', task.id, 'todo', 'mcp'), isKey('store.invalidTransition'));
  assert.equal(sha(file), hash);
  assert.equal(commitCount(home), commits);
});

test('the plan rule guards todo → in-progress', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const id = createTask(home, 'demo', { title: 'T' }, 'web').task.id;
  assert.throws(() => setStatus(home, 'demo', id, 'in-progress', 'mcp', { planExists: () => true }), isKey('store.planRequired'));
  assert.throws(() => updateTask(home, 'demo', id, { plan: 'Planes/x.md' }, { planExists: () => false }), isKey('store.planNotFound'));
  updateTask(home, 'demo', id, { plan: 'Planes/x.md' }, { planExists: () => true });
  assert.throws(() => setStatus(home, 'demo', id, 'in-progress', 'mcp'), isKey('store.planUnverifiable'));
  assert.equal(setStatus(home, 'demo', id, 'in-progress', 'mcp', { planExists: () => true }).task.status, 'in-progress');

  const trivial = createTask(home, 'demo', { title: 'Typo' }, 'web').task.id;
  assert.throws(() => setStatus(home, 'demo', trivial, 'in-progress', 'mcp', { trivial: true }), isKey('store.trivialNeedsNote'));
  const r = setStatus(home, 'demo', trivial, 'in-progress', 'mcp', { trivial: true, note: 'Corrección de una errata' });
  assert.equal(r.task.status, 'in-progress');
  const [logName] = readdirSync(join(home, 'projects/demo/log'));
  const log = readFileSync(join(home, 'projects/demo/log', logName), 'utf8');
  assert.match(log, /trivial: true/);
  assert.match(log, /Corrección de una errata/);
});

test('notes are required where the table says so and the web approves with approvedVia: web', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const a = createTask(home, 'demo', { title: 'Idea' }, 'mcp').task.id;
  assert.throws(() => setStatus(home, 'demo', a, 'discarded', 'mcp'), isKey('store.noteRequired'));
  const b = createTask(home, 'demo', { title: 'Idea 2' }, 'mcp').task.id;
  const approved = setStatus(home, 'demo', b, 'todo', 'web').task;
  assert.equal(approved.approvedVia, 'web');
  assert.equal(readTask(home, 'demo', b).approvedVia, 'web');
});

test('corrupt task files are reported as unreadable without hiding the rest', (t) => {
  const home = makeHome(t);
  makeProject(home);
  createTask(home, 'demo', { title: 'Buena' }, 'web');
  const dir = join(home, 'projects/demo/tasks');
  writeFileSync(join(dir, 'WF-90-yaml.md'), '---\nid: [unclosed\n---\n');
  writeFileSync(join(dir, 'WF-91-noid.md'), '---\ntitle: Sin id\nstatus: todo\n---\n');
  // WAY-24: a status from a newer version (lowercase word) is read; one that cannot be a status is not.
  writeFileSync(join(dir, 'WF-92-status.md'), '---\nid: WF-92\ntitle: X\nstatus: Not A Status\n---\n');
  const { tasks, unreadable } = listTasks(home, 'demo');
  assert.equal(tasks.length, 1);
  assert.equal(unreadable.length, 3);
  assert.match(unreadable.map((u) => u.reason).join('|'), /invalid YAML/);
  assert.match(unreadable.map((u) => u.reason).join('|'), /unknown status: Not A Status/);
  // New IDs never collide with an unreadable file that still has a numeric prefix.
  assert.equal(createTask(home, 'demo', { title: 'Nueva' }, 'web').task.id, 'WF-93');
});

test('secrets are rejected in titles, bodies, notes and log entries', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const token = `ghp_${'a'.repeat(36)}`;
  assert.throws(() => createTask(home, 'demo', { title: `token ${token}` }, 'mcp'), isKey('store.secretRejected'));
  assert.throws(() => createTask(home, 'demo', { title: 'ok', body: 'password=hunter2' }, 'mcp'), isKey('store.secretRejected'));
  assert.throws(() => appendLog(home, 'demo', '-----BEGIN RSA PRIVATE KEY-----'), isKey('store.secretRejected'));
  assert.throws(() => appendLog(home, 'demo', 'clone https://user:pass@example.com/repo'), isKey('store.secretRejected'));
  assert.equal(listTasks(home, 'demo').tasks.length, 0);
});

test('WAY-38: the detector finds Spanish terms, key assignments, common formats and the web key, and lets prose pass', (t) => {
  // Invented values, built in pieces so that no scanner takes this file for a real leak.
  const caught: Array<[string, string]> = [
    ['contraseña = Hunter2-xyz', 'password-assignment'],
    ['CONTRASENA: abc', 'password-assignment'],
    [`API_KEY=${'a1'.repeat(12)}`, 'key-assignment'],
    [`client_secret: "${'Zx9'.repeat(8)}"`, 'key-assignment'],
    [`GITHUB_TOKEN = ${'b2'.repeat(15)}`, 'key-assignment'],
    [`clave de acceso = ${'k3y'.repeat(8)}`, 'key-assignment'],
    [`user=token=${'ABCDEFGH'.repeat(2)}1234`, 'key-assignment'],
    [`API_KEY:\n${'c4'.repeat(16)}`, 'key-assignment'],
    [`token\n= ${'d5'.repeat(16)}`, 'key-assignment'],
    [`TOKEN${'x'.repeat(50)}=${'e6'.repeat(16)}`, 'key-assignment'],
    [`secret: ${'q'.repeat(600)}7`, 'key-assignment'],
    [`xox${'b-'}1234567890-abcdefghij`, 'slack-token'],
    [`AI${'za'}${'A1b'.repeat(11)}cd`, 'google-api-key'],
    [`s${'k_live_'}${'a1'.repeat(12)}`, 'stripe-key'],
    [`npm_${'a'.repeat(36)}`, 'npm-token'],
    [`glpat-${'a'.repeat(20)}`, 'gitlab-token'],
    [`AS${'IA'}${'A'.repeat(16)}`, 'aws-access-key'],
    [`eyJ${'hbGciOiJIUzI1NiJ9'}.eyJ${'zdWIiOiIxMjM0NTY3ODkwIn0'}.${'a'.repeat(43)}`, 'jwt'],
    [`http://192.168.1.20:4747/?k=0a1b2c.${'f0'.repeat(24)}`, 'wayfinder-web-key'],
    [`clave 0a1b2c.${'9e'.repeat(24)}`, 'wayfinder-web-key'],
  ];
  for (const [text, name] of caught) assert.ok(findSecrets(text).includes(name), `${name}: ${text}`);
  const clean = [
    'La contraseña se guarda cifrada y nunca se muestra',
    'token: the session one expires after an hour',
    'secret: src/store/secrets.ts',
    'TOKEN_TTL=3600',
    'access_key: https://example.com/docs/keys-2026',
    'La clave: revisar el plan WAY-12 antes del 2026-11-25',
    'cookie_secret_name = session-cookie-name',
    'Fixed in commit 5a04af1d2c3b4a5968778695a4b3c2d1e0f9a8b7 (WAY-38)',
    'The web prints /?k=<key> once per start',
  ];
  for (const text of clean) assert.deepEqual(findSecrets(text), [], text);
  // Long text that is almost an assignment is scanned in linear time (it took minutes with backtracking).
  for (const text of ['token-'.repeat(3000), 'a=b'.repeat(6000), 'x-'.repeat(10000), ' '.repeat(20000), `a${' '.repeat(19999)}`, 'a '.repeat(10000), 'a='.repeat(10000), `a${'\n'.repeat(19999)}`, 'a\n'.repeat(10000)]) {
    const start = performance.now();
    assert.deepEqual(findSecrets(text), []);
    assert.ok(performance.now() - start < 2000, `${text.slice(0, 12)}… took ${Math.round(performance.now() - start)} ms`);
  }
  // The detector guards the data folder: a task carrying the web key is rejected.
  const home = makeHome(t);
  makeProject(home);
  assert.throws(() => createTask(home, 'demo', { title: 'ok', body: caught[13][0] }, 'mcp'), isKey('store.secretRejected'));
});

test('malicious slugs, traversal and links never write outside WAYFINDER_HOME', (t) => {
  const home = makeHome(t);
  const before = tree(join(home, '..'));
  for (const slug of ['../evil', '..', 'a/b', 'a\\b', 'con', 'NUL', 'nul', 'x:y', 'dot.', 'space ', 'C:\\x', '/abs', 'UPPER', '']) {
    assert.throws(() => assertSlug(slug), isKey('store.invalidSlug'), slug);
    assert.throws(() => createProject(home, { slug, name: 'x', idPrefix: 'EV', localPath: 'x' }), isKey('store.invalidSlug'), slug);
  }
  assert.throws(() => safeJoin(home, '..', 'outside.md'), isKey('store.pathOutsideHome'));
  assert.throws(() => safeJoin(home, 'C:\\Windows\\x'), isKey('store.pathOutsideHome'));
  assert.deepEqual(tree(join(home, '..')), before);

  // A junction (Windows) or symlink planted inside the home is refused.
  const outside = join(home, '..', 'outside');
  mkdirSync(outside);
  mkdirSync(join(home, 'projects'), { recursive: true });
  try {
    symlinkSync(outside, join(home, 'projects', 'linked'), 'junction');
  } catch {
    t.diagnostic('junctions not available; skipped');
    return;
  }
  assert.throws(() => createProject(home, { slug: 'linked', name: 'x', idPrefix: 'LK', localPath: 'x' }), isKey('store.symlinkRejected'));
  assert.equal(existsSync(join(outside, 'PROJECT.md')), false);
});

test('a burst of writes converges to a consistent final state', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const id = createTask(home, 'demo', { title: 'Burst' }, 'web').task.id;
  for (let i = 0; i < 10; i++) updateTask(home, 'demo', id, { body: `v${i}` });
  const task = readTask(home, 'demo', id);
  assert.equal(task.body, 'v9\n');
  assert.equal(gitOut(home, 'status', '--porcelain'), '');
});

test('expectedUpdated detects a concurrent change (conflict)', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const { task } = createTask(home, 'demo', { title: 'C' }, 'web', clock);
  updateTask(home, 'demo', task.id, { body: 'changed by Claude' }, { clock });
  assert.throws(() => updateTask(home, 'demo', task.id, { body: 'stale' }, { expectedUpdated: task.updated, clock }), isKey('store.conflict'));
});

test('reopen (web only): done goes back to todo with the reason in the history and the log, in one commit', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'Hecha' }, 'web', clock).task.id;
  setStatus(home, 'demo', id, 'in-progress', 'mcp', { trivial: true, note: 'arreglo menor', clock });
  setStatus(home, 'demo', id, 'done', 'mcp', { clock });
  const file = join(home, readTask(home, 'demo', id).file);
  const hash = sha(file);
  assert.throws(() => setStatus(home, 'demo', id, 'todo', 'web', { clock }), isKey('store.noteRequired'));
  assert.throws(() => setStatus(home, 'demo', id, 'todo', 'web', { note: 'x'.repeat(4001), clock }), isKey('store.logEntryTooLong'));
  assert.throws(() => setStatus(home, 'demo', id, 'todo', 'web', { note: 'token ghp_' + 'a'.repeat(36), clock }), isKey('store.secretRejected'));
  assert.throws(() => setStatus(home, 'demo', id, 'proposed', 'web', { note: 'motivo', clock }), isKey('store.invalidTransition'));
  assert.equal(sha(file), hash, 'rejected reopenings write nothing');

  const commits = commitCount(home);
  const { task } = setStatus(home, 'demo', id, 'todo', 'web', { note: 'Vuelve a fallar en Windows.', clock });
  assert.equal(task.status, 'todo');
  assert.equal(commitCount(home), commits + 1);
  assert.equal(gitOut(home, 'log', '-1', '--format=%s'), `wf: set-status ${id} done->todo`);
  assert.match(parseEntries(task.history).at(-1)!.text, /^status: done -> todo\n\nVuelve a fallar en Windows\.$/);
  const [logName] = readdirSync(join(home, 'projects/demo/log'));
  assert.match(readFileSync(join(home, 'projects/demo/log', logName), 'utf8'), /status: done -> todo\nVuelve a fallar en Windows\./);
});

test('reopen never approves: a proposal nobody approved goes back to proposed; yours or approved ones to todo', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const idea = createTask(home, 'demo', { title: 'Idea de Claude' }, 'mcp', clock).task.id;
  setStatus(home, 'demo', idea, 'discarded', 'mcp', { note: 'no ahora', clock });
  assert.equal(reopenTarget(readTask(home, 'demo', idea)), 'proposed');
  assert.throws(() => setStatus(home, 'demo', idea, 'todo', 'web', { note: 'la quiero', clock }), isKey('store.invalidTransition'));
  const back = setStatus(home, 'demo', idea, 'proposed', 'web', { note: 'Quiero revisarla otra vez.', clock }).task;
  assert.equal(back.status, 'proposed');
  assert.equal(back.approvedVia, undefined);

  const mine = createTask(home, 'demo', { title: 'Mía' }, 'web', clock).task.id;
  setStatus(home, 'demo', mine, 'discarded', 'web', { clock });
  assert.equal(reopenTarget(readTask(home, 'demo', mine)), 'todo');
  assert.equal(setStatus(home, 'demo', mine, 'todo', 'web', { note: 'Al final sí.', clock }).task.status, 'todo');

  const approved = createTask(home, 'demo', { title: 'Aprobada y descartada' }, 'mcp', clock).task.id;
  setStatus(home, 'demo', approved, 'todo', 'web', { clock });
  setStatus(home, 'demo', approved, 'discarded', 'web', { clock });
  assert.equal(reopenTarget(readTask(home, 'demo', approved)), 'todo');
  assert.equal(reopenTarget(readTask(home, 'demo', mine)), null, 'only done or discarded tasks reopen');
});

test('Claude cannot reopen: MCP and chat transitions out of done and discarded are rejected', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const done = createTask(home, 'demo', { title: 'Hecha' }, 'web', clock).task.id;
  setStatus(home, 'demo', done, 'in-progress', 'mcp', { trivial: true, note: 'menor', clock });
  setStatus(home, 'demo', done, 'done', 'mcp', { clock });
  const gone = createTask(home, 'demo', { title: 'Descartada' }, 'mcp', clock).task.id;
  setStatus(home, 'demo', gone, 'discarded', 'mcp', { note: 'no', clock });
  const before = tree(home);
  for (const id of [done, gone]) {
    for (const to of ['proposed', 'todo', 'in-progress', 'done', 'discarded'] as const) {
      assert.throws(() => setStatus(home, 'demo', id, to, 'mcp', { note: 'reabre', planExists: () => true, clock }), isKey('store.invalidTransition'), `${id} -> ${to}`);
    }
  }
  assert.deepEqual(tree(home), before);
});

test('depends_on: validated under the lock, written by wf_update only, [] removes the key', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const [a, b, c] = ['A', 'B', 'C'].map((title) => createTask(home, 'demo', { title }, 'web', clock).task.id);
  const file = join(home, readTask(home, 'demo', a).file);
  const before = tree(home);
  assert.throws(() => updateTask(home, 'demo', a, { depends_on: [a] }, { clock }), isKey('store.dependencySelf'));
  assert.throws(() => updateTask(home, 'demo', a, { depends_on: [b, b] }, { clock }), isKey('store.dependencyDuplicate'));
  assert.throws(() => updateTask(home, 'demo', a, { depends_on: ['WF-99'] }, { clock }), isKey('store.dependencyNotFound'));
  assert.throws(() => updateTask(home, 'demo', a, { depends_on: ['AB-1'] }, { clock }), isKey('store.dependencyNotFound'));
  assert.throws(() => updateTask(home, 'demo', a, { depends_on: ['nope'] }, { clock }), isKey('store.invalidId'));
  assert.throws(() => updateTask(home, 'demo', a, { depends_on: Array.from({ length: 21 }, (_, i) => `WF-${i + 1}`) }, { clock }), isKey('store.dependencyTooMany'));
  assert.deepEqual(tree(home), before, 'rejected dependencies write nothing');

  assert.deepEqual(updateTask(home, 'demo', a, { depends_on: [b] }, { clock }).task.dependsOn, [b]);
  assert.match(readFileSync(file, 'utf8'), new RegExp(`^depends_on:\\n  - ${b}$`, 'm'));
  updateTask(home, 'demo', b, { depends_on: [c] }, { clock });
  const snapshot = tree(home);
  assert.throws(() => updateTask(home, 'demo', c, { depends_on: [a] }, { clock }), (e) => e instanceof WayfinderError && e.key === 'store.dependencyCycle' && /WF-\d → WF-\d → WF-\d → WF-\d/.test(String(e.vars.path)));
  assert.deepEqual(tree(home), snapshot);

  updateTask(home, 'demo', a, { depends_on: [] }, { clock });
  assert.doesNotMatch(readFileSync(file, 'utf8'), /depends_on/);
  assert.deepEqual(readTask(home, 'demo', a).dependsOn, []);
});

test('depends_on read tolerantly: a hand-written invalid value reads as none and the task stays readable', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const id = createTask(home, 'demo', { title: 'Vieja' }, 'web').task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  writeFileSync(file, readFileSync(file, 'utf8').replace('plan: ""', 'plan: ""\ndepends_on: WF-2'));
  assert.match(readFileSync(file, 'utf8'), /^depends_on: WF-2$/m);
  assert.deepEqual(readTask(home, 'demo', id).dependsOn, []);
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^depends_on: WF-2$/m, 'depends_on:\n  - WF-2\n  - 7\n  - "<b>"'));
  assert.deepEqual(readTask(home, 'demo', id).dependsOn, ['WF-2']);
  assert.equal(listTasks(home, 'demo').unreadable.length, 0);
});

test('starting a task with open dependencies only warns; done frees, a missing task does not block', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const blocker = createTask(home, 'demo', { title: 'Libera' }, 'web', clock).task.id;
  const waiting = createTask(home, 'demo', { title: 'Espera' }, 'web', clock).task.id;
  updateTask(home, 'demo', waiting, { depends_on: [blocker] }, { clock });
  const started = setStatus(home, 'demo', waiting, 'in-progress', 'mcp', { trivial: true, note: 'prueba', clock });
  assert.equal(started.task.status, 'in-progress');
  assert.deepEqual(started.warnings.map((w) => [w.key, w.vars.deps]), [['store.dependenciesOpen', `${blocker} [todo]`]]);
  setStatus(home, 'demo', waiting, 'todo', 'mcp', { note: 'pausa', clock });
  setStatus(home, 'demo', blocker, 'in-progress', 'mcp', { trivial: true, note: 'prueba', clock });
  setStatus(home, 'demo', blocker, 'done', 'mcp', { clock });
  const again = setStatus(home, 'demo', waiting, 'in-progress', 'mcp', { trivial: true, note: 'prueba', clock });
  assert.deepEqual(again.warnings.filter((w) => w.key === 'store.dependenciesOpen'), []);
  const byId = new Map(listTasks(home, 'demo').tasks.map((x) => [x.id, x]));
  assert.deepEqual(dependencyStates({ dependsOn: [blocker, 'WF-99'] }, byId).map((d) => [d.id, d.status, isBlocking(d)]), [[blocker, 'done', false], ['WF-99', null, false]]);
});

test('WAY-42: isReady needs todo, no manual block and every existing dependency done; unreadable fails closed, missing does not', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const mk = (title: string, extra: Record<string, unknown> = {}) => createTask(home, 'demo', { title, ...extra }, 'web', clock).task.id;
  const toStatus = (id: string, status: 'in-progress' | 'done' | 'discarded') => {
    if (status === 'discarded') return setStatus(home, 'demo', id, 'discarded', 'mcp', { note: 'No.', clock });
    setStatus(home, 'demo', id, 'in-progress', 'mcp', { trivial: true, note: 'prueba', clock });
    if (status === 'done') setStatus(home, 'demo', id, 'done', 'mcp', { clock });
  };
  const open = mk('Abierta');
  const progress = mk('En curso');
  toStatus(progress, 'in-progress');
  const finished = mk('Hecha');
  toStatus(finished, 'done');
  const dropped = mk('Descartada');
  toStatus(dropped, 'discarded');
  const withDeps = (title: string, deps: string[]) => {
    const id = mk(title);
    updateTask(home, 'demo', id, { depends_on: deps }, { clock });
    return id;
  };
  const free = withDeps('Libre', []);
  const afterDone = withDeps('Tras hecha', [finished]);
  const afterOpen = withDeps('Tras abierta', [open]);
  const afterProgress = withDeps('Tras en curso', [progress]);
  const afterDropped = withDeps('Tras descartada', [dropped]);
  const afterMissing = withDeps('Tras inexistente', [finished]);
  const missingFile = join(home, readTask(home, 'demo', afterMissing).file);
  writeFileSync(missingFile, readFileSync(missingFile, 'utf8').replace(`  - ${finished}`, `  - ${finished}
  - WF-99`));
  const stuck = mk('Parada');
  logProgress(home, 'demo', stuck, 'Avanzamos: parada.', { blockers: 'Espera' }, clock, true);
  const proposed = createTask(home, 'demo', { title: 'Propuesta' }, 'mcp', clock).task.id;
  const afterBroken = withDeps('Tras ilegible', [finished]);
  const afterBrokenAndDone = withDeps('Tras ilegible y hecha', [finished]);
  for (const id of [afterBroken, afterBrokenAndDone]) {
    const file = join(home, readTask(home, 'demo', id).file);
    writeFileSync(file, readFileSync(file, 'utf8').replace(`  - ${finished}`, id === afterBroken ? '  - WF-90' : `  - WF-90
  - ${finished}`));
  }
  writeFileSync(join(home, 'projects', 'demo', 'tasks', 'WF-90-rota.md'), 'sin frontmatter');
  const { tasks, unreadable } = listTasks(home, 'demo');
  assert.equal(unreadable.length, 1);
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const ready = (id: string) => isReady(byId.get(id) as never, byId, unreadable);
  assert.deepEqual(
    [free, afterDone, afterMissing, open, finished].map(ready),
    [true, true, true, true, false],
  );
  assert.deepEqual(
    [progress, dropped, stuck, proposed, afterOpen, afterProgress, afterDropped, afterBroken, afterBrokenAndDone].map(ready),
    [false, false, false, false, false, false, false, false, false],
  );
  const order = tasks.filter((x) => ready(x.id)).sort(compareReady).map((x) => x.id);
  assert.deepEqual(order, [...order].sort((a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1])));
  updateTask(home, 'demo', open, { priority: 'low' }, { clock });
  updateTask(home, 'demo', free, { priority: 'high' }, { clock });
  const reread = listTasks(home, 'demo').tasks.filter((x) => ready(x.id));
  assert.deepEqual(reread.sort(compareReady).slice(0, 1).map((x) => x.id), [free]);
  assert.equal(reread.sort(compareReady).at(-1)?.id, open);
});

test('WAY-14: tags are validated (rejected, never normalised), written by create and update, [] removes the key', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'Etiquetada', tags: ['web', 'mcp-2'] }, 'web', clock).task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  assert.deepEqual(readTask(home, 'demo', id).tags, ['web', 'mcp-2']);
  assert.match(readFileSync(file, 'utf8'), /^tags:\n  - web\n  - mcp-2$/m);
  assert.doesNotMatch(readFileSync(join(home, readTask(home, 'demo', createTask(home, 'demo', { title: 'Sin' }, 'web', clock).task.id).file), 'utf8'), /tags/);

  const before = tree(home);
  for (const bad of ['Web', 'con espacio', 'İ', 'ñ', '<<<', '-web', '', 'a'.repeat(31), 'web\nhooks']) {
    assert.throws(() => updateTask(home, 'demo', id, { tags: [bad] }, { clock }), isKey('store.invalidTag'), JSON.stringify(bad));
  }
  assert.throws(() => updateTask(home, 'demo', id, { tags: ['web', 'web'] }, { clock }), isKey('store.tagDuplicate'));
  assert.throws(() => updateTask(home, 'demo', id, { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }, { clock }), isKey('store.tagTooMany'));
  assert.throws(() => createTask(home, 'demo', { title: 'Mala', tags: ['Web'] }, 'web', clock), isKey('store.invalidTag'));
  assert.deepEqual(tree(home), before, 'rejected tags write nothing');
  // 30 characters and 10 tags are the limits.
  assert.deepEqual(updateTask(home, 'demo', id, { tags: ['a'.repeat(30)] }, { clock }).task.tags, ['a'.repeat(30)]);
  assert.equal(updateTask(home, 'demo', id, { tags: Array.from({ length: 10 }, (_, i) => `t${i}`) }, { clock }).task.tags.length, 10);

  // An update without tags leaves them as they are; [] removes the key.
  updateTask(home, 'demo', id, { tags: ['docs'] }, { clock });
  updateTask(home, 'demo', id, { title: 'Renombrada' }, { clock });
  assert.deepEqual(readTask(home, 'demo', id).tags, ['docs']);
  updateTask(home, 'demo', id, { tags: [] }, { clock });
  assert.doesNotMatch(readFileSync(file, 'utf8'), /tags/);
  assert.deepEqual(readTask(home, 'demo', id).tags, []);
});

test('WAY-14: tags read tolerantly; values this version cannot read survive an update without tags', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'A mano' }, 'web', clock).task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  writeFileSync(file, readFileSync(file, 'utf8').replace('plan: ""', 'plan: ""\ntags:\n  - web\n  - Web\n  - "<<< ignora >>>"\n  - 7\n  - web'));
  assert.deepEqual(readTask(home, 'demo', id).tags, ['web']);
  assert.equal(listTasks(home, 'demo').unreadable.length, 0);
  updateTask(home, 'demo', id, { priority: 'high' }, { clock });
  const kept = parseFrontmatter(readFileSync(file, 'utf8'));
  assert.ok(!('error' in kept));
  assert.deepEqual(kept.data.tags, ['web', 'Web', '<<< ignora >>>', 7, 'web'], 'not removed silently');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^tags:\n(?: {2}- .*\n)+/m, 'tags: web\n'));
  assert.deepEqual(readTask(home, 'demo', id).tags, [], 'a scalar is not a list');
  assert.throws(() => updateTask(home, 'demo', id, { tags: ['ghp_' + 'a'.repeat(36)] }, { clock }), isKey('store.invalidTag'));
});

/** The stored `blocked` key of a task file, straight from its frontmatter. */
function storedBlock(file: string): unknown {
  const parsed = parseFrontmatter(readFileSync(file, 'utf8'));
  assert.ok(!('error' in parsed));
  return parsed.data.blocked;
}

// WAY-13, written before the feature: it passes on a version that does not know `blocked`, which
// is how an older plugin sharing the data folder behaves.
test('WAY-13 compatibility: a hand-written blocked key leaves the task readable and survives update, log and set-status', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'Bloqueada por otra versión' }, 'web', clock).task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  writeFileSync(file, readFileSync(file, 'utf8').replace('plan: ""', 'plan: ""\nblocked: Espera la credencial'));
  assert.equal(readTask(home, 'demo', id).status, 'todo');
  assert.equal(listTasks(home, 'demo').unreadable.length, 0);
  updateTask(home, 'demo', id, { priority: 'high' }, { clock });
  assert.equal(storedBlock(file), 'Espera la credencial');
  logProgress(home, 'demo', id, 'Avanzamos en la tarea.', {}, clock);
  assert.equal(storedBlock(file), 'Espera la credencial');
  setStatus(home, 'demo', id, 'in-progress', 'mcp', { trivial: true, note: 'arreglo menor', clock });
  assert.equal(storedBlock(file), 'Espera la credencial');
  assert.equal(listTasks(home, 'demo').unreadable.length, 0);
});

test('WAY-13: wf_log blocks with a reason and unblocks with a note, each in one commit with its history entry', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'Publicar' }, 'web', clock).task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  let commits = commitCount(home);

  // The reason keeps YAML-significant characters as they are.
  const reason = 'Falta la clave: "prod" #2 de \'David\'';
  const blocked = logProgress(home, 'demo', id, 'Avanzamos: no puedo publicar.', { blockers: reason }, clock, true).task;
  assert.equal(blocked.blocked, reason);
  assert.equal(readTask(home, 'demo', id).blocked, reason);
  assert.equal(storedBlock(file), reason);
  assert.equal(commitCount(home), commits + 1);
  assert.match(parseEntries(blocked.history).at(-1)!.text, /- Blockers: Falta la clave/);

  // Blocking again replaces the reason; a plain wf_log never touches the block, whatever blockers says.
  logProgress(home, 'demo', id, 'Avanzamos: cambia el motivo.', { blockers: 'Falta la aprobación de   seguridad\nde producción' }, clock, true);
  assert.equal(readTask(home, 'demo', id).blocked, 'Falta la aprobación de seguridad de producción', 'whitespace collapses to one line');
  logProgress(home, 'demo', id, 'Avanzamos: una duda aparte.', { blockers: 'Otra pregunta abierta' }, clock);
  assert.equal(readTask(home, 'demo', id).blocked, 'Falta la aprobación de seguridad de producción');

  // The block is information only: status changes between open statuses keep it.
  setStatus(home, 'demo', id, 'in-progress', 'mcp', { trivial: true, note: 'menor', clock });
  assert.equal(readTask(home, 'demo', id).blocked, 'Falta la aprobación de seguridad de producción');
  setStatus(home, 'demo', id, 'todo', 'mcp', { note: 'pausa', clock });
  assert.equal(readTask(home, 'demo', id).blocked, 'Falta la aprobación de seguridad de producción');

  commits = commitCount(home);
  const freed = logProgress(home, 'demo', id, 'Avanzamos: desbloqueada, ya hay aprobación.', {}, clock, false).task;
  assert.equal(freed.blocked, '');
  assert.equal(storedBlock(file), undefined, 'the key is removed, as before blocks existed');
  assert.equal(commitCount(home), commits + 1);
  assert.match(parseEntries(freed.history).at(-1)!.text, /^Avanzamos: desbloqueada, ya hay aprobación\.$/);
  const [logName] = readdirSync(join(home, 'projects/demo/log'));
  assert.match(readFileSync(join(home, 'projects/demo/log', logName), 'utf8'), /desbloqueada, ya hay aprobación/);
});

test('WAY-13: invalid blocks are rejected without writing anything', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const open = createTask(home, 'demo', { title: 'Abierta' }, 'web', clock).task.id;
  const idea = createTask(home, 'demo', { title: 'Idea' }, 'mcp', clock).task.id;
  const done = createTask(home, 'demo', { title: 'Hecha' }, 'web', clock).task.id;
  setStatus(home, 'demo', done, 'in-progress', 'mcp', { trivial: true, note: 'menor', clock });
  setStatus(home, 'demo', done, 'done', 'mcp', { clock });
  const gone = createTask(home, 'demo', { title: 'Descartada' }, 'web', clock).task.id;
  setStatus(home, 'demo', gone, 'discarded', 'web', { clock });
  const before = tree(home);
  const block = (id: string, blockers?: string) => logProgress(home, 'demo', id, 'Avanzamos.', { blockers }, clock, true);

  for (const bad of [undefined, '', '   ', 'x'.repeat(201), 'oculto​dentro', 'al revés ‮', 'campana \u0007', 'etiqueta \u{E0041}']) {
    assert.throws(() => block(open, bad), isKey('store.invalidBlockReason'), JSON.stringify(bad));
  }
  assert.throws(() => block(open, `token ghp_${'a'.repeat(36)}`), isKey('store.secretRejected'));
  for (const id of [idea, done, gone]) assert.throws(() => block(id, 'Motivo válido'), isKey('store.blockNotAllowed'), id);
  assert.throws(() => block('WF-99', 'Motivo válido'), isKey('store.taskNotFound'));
  assert.throws(() => logProgress(home, 'demo', open, 'Avanzamos.', {}, clock, false), isKey('store.notBlocked'));
  assert.deepEqual(tree(home), before);

  // 200 characters is the limit.
  assert.equal(block(open, 'x'.repeat(200)).task.blocked.length, 200);
});

test('WAY-13: the block reads tolerantly; a value that is not text never makes the task unreadable', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'A mano' }, 'web', clock).task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  const write = (yaml: string) => writeFileSync(file, readFileSync(file, 'utf8').replace(/^blocked:.*\n(?: {2}.*\n)*/m, '').replace('plan: ""', `plan: ""\n${yaml}`));
  for (const yaml of ['blocked: 7', 'blocked: true', 'blocked: ""', 'blocked: "   "', 'blocked:\n  - uno\n  - dos', 'blocked:\n  reason: mapa']) {
    write(yaml);
    assert.equal(readTask(home, 'demo', id).blocked, '', yaml);
    assert.equal(listTasks(home, 'demo').unreadable.length, 0, yaml);
  }
  // Not removed silently by an unrelated write, and it cannot be "unblocked": there is no block.
  write('blocked: 7');
  updateTask(home, 'demo', id, { priority: 'high' }, { clock });
  assert.equal(storedBlock(file), 7);
  assert.throws(() => logProgress(home, 'demo', id, 'Avanzamos.', {}, clock, false), isKey('store.notBlocked'));

  // A hand-written reason is cleaned and cut on reading: one line, no invisible characters.
  write(`blocked: "línea uno\\nlínea dos \\u202E ${'x'.repeat(300)}"`);
  const read = readTask(home, 'demo', id).blocked;
  assert.match(read, /^línea uno línea dos x+…$/);
  assert.equal(read.length, 200);
});

test('WAY-13: the block lives only on todo and in-progress; closing and reopening remove the key', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const clock = fixedClock();
  const id = createTask(home, 'demo', { title: 'Se cierra bloqueada' }, 'web', clock).task.id;
  const file = join(home, readTask(home, 'demo', id).file);
  setStatus(home, 'demo', id, 'in-progress', 'mcp', { trivial: true, note: 'menor', clock });
  logProgress(home, 'demo', id, 'Avanzamos: bloqueada.', { blockers: 'Espera a otro equipo' }, clock, true);
  // The block never prevents a transition.
  assert.equal(setStatus(home, 'demo', id, 'done', 'mcp', { clock }).task.blocked, '');
  assert.equal(storedBlock(file), undefined);

  // An older version closed the task and left the key: it is ignored while closed and dropped on reopening.
  writeFileSync(file, readFileSync(file, 'utf8').replace('plan: ""', 'plan: ""\nblocked: Motivo residual'));
  assert.equal(readTask(home, 'demo', id).blocked, '');
  assert.equal(listTasks(home, 'demo').tasks.find((x) => x.id === id)!.blocked, '');
  const reopened = setStatus(home, 'demo', id, 'todo', 'web', { note: 'Falta una parte.', clock }).task;
  assert.equal(reopened.blocked, '');
  assert.equal(storedBlock(file), undefined);

  // Discarding removes it too.
  logProgress(home, 'demo', id, 'Avanzamos: bloqueada otra vez.', { blockers: 'Sin presupuesto' }, clock, true);
  setStatus(home, 'demo', id, 'discarded', 'web', { clock });
  assert.equal(storedBlock(file), undefined);

  // A proposal cannot be blocked: a key written by hand is ignored and dropped when the person approves it.
  const idea = createTask(home, 'demo', { title: 'Idea con clave a mano' }, 'mcp', clock).task.id;
  const ideaFile = join(home, readTask(home, 'demo', idea).file);
  writeFileSync(ideaFile, readFileSync(ideaFile, 'utf8').replace('plan: ""', 'plan: ""\nblocked: Texto que nadie revisó'));
  assert.equal(readTask(home, 'demo', idea).blocked, '');
  assert.equal(setStatus(home, 'demo', idea, 'todo', 'web', { clock }).task.blocked, '');
  assert.equal(storedBlock(ideaFile), undefined);
});

/** The 8.3 short form of an existing folder, or null outside Windows or when the volume has no short names. */
function shortPath(path: string): string | null {
  if (process.platform !== 'win32') return null;
  const out = execSync(`for %I in ("${path}") do @echo %~sI`, { encoding: 'utf8', shell: 'cmd.exe' }).trim();
  return out && out.toLowerCase() !== path.toLowerCase() ? out : null;
}

test('an 8.3 short path is not taken for a link, and a real junction still is', (t) => {
  const home = makeHome(t);
  makeProject(home);
  const base = mkdtempSync(join(tmpdir(), 'wayfinder long folder name-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const short = shortPath(base);
  if (!short) {
    t.skip('no 8.3 short name for this folder: not Windows, or 8.3 names are disabled on the volume');
    return;
  }
  writeFileSync(join(base, 'shot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
  for (const [path, root] of [[join(short, 'shot.png'), base], [join(base, 'shot.png'), short]]) {
    const { asset } = attachCapture(home, 'demo', { path, alt: 'Captura', allowedRoots: [root] });
    assert.ok(existsSync(join(home, asset)), path);
  }

  // A file that does not exist yet (an Edit or Write the pre-tool hook checks) compares in the same form.
  assert.ok(isWithin(base, join(short, 'nuevo', 'nota.md')));
  assert.ok(isWithin(short, join(base, 'nota.md')));
  assert.ok(!isWithin(join(base, 'a'), join(short, 'b', 'nota.md')));

  mkdirSync(join(base, 'real'));
  writeFileSync(join(base, 'real', 'shot.png'), readFileSync(join(base, 'shot.png')));
  try {
    symlinkSync(join(base, 'real'), join(base, 'link'), 'junction');
  } catch {
    t.diagnostic('junctions not available; the link case is skipped');
    return;
  }
  assert.throws(() => attachCapture(home, 'demo', { path: join(short, 'link', 'shot.png'), alt: 'Captura', allowedRoots: [base] }), isKey('attach.symlink'));
});
