import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, type RunningServer } from '../src/server.ts';
import { createTask, logProgress, readTask, setStatus, updateTask } from '../src/store/tasks.ts';
import { createError, noteError, updateError } from '../src/store/error-records.ts';
import { setGitRunner } from '../src/store/git.ts';
import { WayfinderError } from '../src/store/errors.ts';
import { createServer as createNetServer } from 'node:net';
import { once } from 'node:events';
import { localDay } from '../src/store/time.ts';
import { commitCount, gitOut, makeHome, makeProject, tree } from './helpers.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

// Every request opens its own connection (agent: false): the store's synchronous git calls can block this
// process past the server's keep-alive timeout, and a reused idle socket then fails with ECONNRESET.
function get(port: number, path: string, host = `127.0.0.1:${port}`): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ agent: false, host: '127.0.0.1', port, path, headers: { Host: host } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

function waitForChange(port: number, timeoutMs = 4000): Promise<boolean> {
  return new Promise((resolve) => {
    const req = request({ agent: false, host: '127.0.0.1', port, path: '/api/events', headers: { Host: `127.0.0.1:${port}` } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (d: string) => {
        if (d.includes('event: change')) {
          req.destroy();
          resolve(true);
        }
      });
    });
    req.on('error', () => resolve(false));
    req.end();
    setTimeout(() => {
      req.destroy();
      resolve(false);
    }, timeoutMs);
  });
}

async function serve(t: Parameters<typeof makeHome>[0], extra: { poll?: boolean; publicPort?: number; lang?: 'es' | 'en' } = {}) {
  const home = makeHome(t);
  makeProject(home);
  const webDir = mkdtempSync(join(tmpdir(), 'wf-web-'));
  writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>x</title>');
  const server: RunningServer = await startServer({ home, lang: extra.lang ?? 'en', port: 0, webDir, ...extra });
  t.after(async () => {
    await server.close();
    rmSync(webDir, { recursive: true, force: true });
  });
  return { home, server, port: server.port };
}

test('binds to 127.0.0.1, sends security headers and rejects foreign Host headers', async (t) => {
  const { port } = await serve(t);
  const ok = await get(port, '/');
  assert.equal(ok.status, 200);
  assert.match(String(ok.headers['content-security-policy']), /default-src 'none'; script-src 'self'/);
  assert.equal(ok.headers['x-content-type-options'], 'nosniff');
  assert.equal(ok.headers['access-control-allow-origin'], undefined);
  assert.equal((await get(port, '/', `localhost:${port}`)).status, 200);
  for (const host of ['evil.example.com', `evil.example.com:${port}`, '127.0.0.1:1', `192.168.1.10:${port}`]) {
    assert.equal((await get(port, '/api/projects', host)).status, 403, host);
  }
});

test('refuses a port where another app already listens (even on 0.0.0.0), and serves /index.html', async (t) => {
  const other = createNetServer().listen(0, '0.0.0.0');
  await once(other, 'listening');
  t.after(() => other.close());
  const busyPort = (other.address() as { port: number }).port;
  const home = makeHome(t);
  await assert.rejects(startServer({ home, lang: 'es', port: busyPort, webDir: tmpdir() }), (error: WayfinderError) => {
    assert.equal(error.key, 'serve.portInUse');
    assert.equal(error.vars.port, busyPort);
    return true;
  });
  const { port, server } = await serve(t);
  assert.equal((await get(port, '/index.html')).status, 200);
  const landing = await get(port, `/index.html?k=${server.token}`);
  assert.equal(landing.status, 303);
  assert.match(String(landing.headers['set-cookie']), /HttpOnly/);
});

/**
 * A non-internal IPv4 of this machine, to exercise the second listener without leaving it.
 * Link-local 169.254/16 is skipped: a disconnected adapter (Tailscale, APIPA) can take seconds to answer.
 */
const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))?.address;

function at(
  address: string,
  port: number,
  path: string,
  options: { host?: string; cookie?: string; method?: string; body?: string; origin?: string; browserFetch?: boolean } = {},
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { Host: options.host ?? `${address}:${port}` };
    // What a browser adds to the page's own same-origin fetch.
    if (options.browserFetch) Object.assign(headers, { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' });
    if (options.cookie) headers.Cookie = options.cookie;
    if (options.origin) headers.Origin = options.origin;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const req = request({ agent: false, host: address, port, path, method: options.method ?? 'GET', headers }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    // SSE never ends: give up quickly, the status line is enough.
    req.setTimeout(3000, () => req.destroy(new Error('timeout')));
    req.end(options.body);
  });
}

test('the key is <gen>.<secret> and changes on every start; an earlier key is reported as expired', async (t) => {
  const first = await serve(t);
  const second = await serve(t);
  assert.match(first.server.token, /^[0-9a-f]{6}\.[0-9a-f]{48}$/);
  assert.notEqual(first.server.token.split('.')[0], second.server.token.split('.')[0]);
  const expired = await get(second.port, `/?k=${first.server.token}`);
  assert.equal(expired.status, 401);
  assert.match(expired.body, /<h1>Wayfinder access<\/h1><p role="alert">This link is no longer valid/);
  assert.equal(expired.headers['set-cookie'], undefined);
  const [gen] = second.server.token.split('.');
  assert.match((await get(second.port, `/?k=${gen}.${'0'.repeat(48)}`)).body, /not correct/);
});

test('a second address needs the key for every route; loopback keeps anonymous reads and alone gets the links', { skip: lanAddress ? false : 'no non-internal, non-link-local IPv4 interface' }, async (t) => {
  const lan = lanAddress as string;
  const home = makeHome(t);
  makeProject(home);
  createTask(home, 'demo', { title: 'Secret plan', body: 'x' }, 'web');
  const webDir = mkdtempSync(join(tmpdir(), 'wf-web-'));
  writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>x</title>');
  writeFileSync(join(webDir, 'styles.css'), 'body{}');
  const server = await startServer({ home, lang: 'en', port: 0, webDir, remoteHost: lan });
  t.after(async () => {
    await server.close();
    rmSync(webDir, { recursive: true, force: true });
  });
  const port = server.port;
  assert.equal(server.remoteUrl, `http://${lan}:${port}/?k=${server.token}`);

  for (const path of ['/api/projects', '/api/projects/demo/tasks', '/api/projects/demo/tasks/DEM-1', '/api/i18n', '/api/session', '/app.js']) {
    const r = await at(lan, port, path);
    assert.equal(r.status, 401, path);
    assert.doesNotMatch(r.body, /Secret plan|demo/, path);
  }
  assert.equal((await at(lan, port, '/api/events')).status, 401, 'SSE is not opened without the key');
  const page = await at(lan, port, '/');
  assert.equal(page.status, 401);
  assert.match(page.body, /role="alert">This page needs the key/);
  assert.equal((await at(lan, port, '/styles.css')).status, 200, 'the access page can be styled');
  assert.equal((await at(lan, port, '/api/projects', { host: `evil.example.com:${port}` })).status, 403);

  const landing = await at(lan, port, `/?k=${server.token}`);
  assert.equal(landing.status, 303);
  const cookie = String((landing.headers['set-cookie'] as string[])[0]).split(';')[0];
  assert.match((await at(lan, port, '/api/projects', { cookie })).body, /demo/);
  assert.equal((await at(lan, port, '/api/share', { cookie })).status, 404, 'the links never leave this PC');

  // SEC-1: a plain client on this PC (an agent running curl) does not get the keys...
  const plain = await get(port, '/api/share');
  assert.equal(plain.status, 403);
  assert.doesNotMatch(plain.body, /k=|[0-9a-f]{6}\.[0-9a-f]{48}/);
  // ...only the page's own fetch, which the browser marks with Sec-Fetch-* headers.
  const share = JSON.parse((await at('127.0.0.1', port, '/api/share', { host: `127.0.0.1:${port}`, browserFetch: true })).body);
  assert.deepEqual(share, { local: server.writeUrl, remote: server.remoteUrl });
  assert.equal((await get(port, '/api/projects')).status, 200, 'loopback reads stay anonymous');

  const before = commitCount(home);
  const body = JSON.stringify({ title: 'From the phone' });
  const origin = `http://${lan}:${port}`;
  assert.equal((await at(lan, port, '/api/projects/demo/tasks', { method: 'POST', body, origin })).status, 401);
  assert.equal((await at(lan, port, '/api/projects/demo/tasks', { method: 'POST', body, cookie, origin: 'http://evil.example.com' })).status, 403);
  assert.equal(commitCount(home), before);
  const created = await at(lan, port, '/api/projects/demo/tasks', { method: 'POST', body, cookie, origin });
  assert.equal(created.status, 201, created.body);
  assert.equal(commitCount(home), before + 1);
});

test('a second address that is not on this machine is refused with a clear error', async (t) => {
  const home = makeHome(t);
  // 203.0.113.0/24 is reserved for documentation (TEST-NET-3): never a local interface.
  await assert.rejects(startServer({ home, lang: 'en', port: 0, webDir: tmpdir(), remoteHost: '203.0.113.7' }), (error: WayfinderError) => {
    assert.equal(error.key, 'web.hostUnavailable');
    return true;
  });
});

test('WAYFINDER_PUBLIC_PORT is accepted in the Host header (Docker port mapping)', async (t) => {
  const { port } = await serve(t, { publicPort: 8080 });
  assert.equal((await get(port, '/api/projects', '127.0.0.1:8080')).status, 200);
  assert.equal((await get(port, '/api/projects', 'localhost:8080')).status, 200);
  assert.equal((await get(port, '/api/projects', 'evil.example.com:8080')).status, 403);
});

test('lists projects and tasks with flags, and renders task Markdown safely', async (t) => {
  const { home, port } = await serve(t);
  createTask(home, 'demo', {
    title: '<img src=x onerror=alert(1)>',
    body: [
      '# Heading',
      '<script>alert(1)</script>',
      '<img src=x onerror="alert(2)">',
      '[bad](javascript:alert(3)) [data](data:text/html;base64,AAAA) [ok](https://example.com)',
      '![remote](https://evil.example.com/pixel.png) ![local](../assets/pic.png)',
      // WAY-37: application schemes and paths that browsers send to another site are not links.
      '[app](vscode://file/x) [xls](ms-excel:ofe|u|https://e.example) [find](search-ms:query=a) [off](/\\evil.example.org) [proto](//evil.example.org) [enc](/%5Cevil.example.org)',
      '[doc](docs/plan.md) [up](../README.md) [root](/tasks) [top](#top) [mail](mailto:a@example.com)',
    ].join('\n\n'),
  }, 'mcp');
  const projects = JSON.parse((await get(port, '/api/projects')).body);
  assert.equal(projects.projects[0].slug, 'demo');
  assert.equal(projects.projects[0].counts.proposed, 1);
  const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body);
  assert.equal(list.tasks[0].id, 'WF-1');
  assert.equal(list.tasks[0].modifiedOutside, false);
  const task = JSON.parse((await get(port, '/api/projects/demo/tasks/WF-1')).body);
  const html: string = task.html;
  // Raw HTML survives only as escaped text: no live tags, handlers or dangerous link targets.
  assert.doesNotMatch(html, /<script|<img[^>]*onerror|href="(javascript|data):/i);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<h2>Heading<\/h2>/);
  assert.match(html, /href="https:\/\/example\.com" rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /evil\.example\.com/);
  assert.match(html, /src="\/api\/projects\/demo\/assets\/pic\.png"/);
  assert.doesNotMatch(html, /href="(vscode|ms-excel|search-ms):|href="[^"]*evil\.example\.org/i);
  for (const href of ['docs/plan.md', '../README.md', '/tasks', '#top', 'mailto:a@example.com']) assert.ok(html.includes(`href="${href}"`), href);
  assert.equal(task.title, '<img src=x onerror=alert(1)>', 'titles are data; the client renders them with textContent');
});

test('WAY-23: the task list flags the file edited outside Wayfinder with two git processes, whatever the number of tasks', async (t) => {
  const { home, port } = await serve(t);
  const make = (n: number) => {
    for (let i = 0; i < n; i++) createTask(home, 'demo', { title: 'Tarea' }, 'web');
  };
  make(5);
  const edited = readTask(home, 'demo', 'WF-2');
  writeFileSync(join(home, edited.file), `${readFileSync(join(home, edited.file), 'utf8')}editado a mano\n`);
  // Real git, counted.
  const calls: string[][] = [];
  const restore = setGitRunner((args) => {
    calls.push(args);
    try {
      return { ok: true, missing: false, stdout: execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), stderr: '' };
    } catch (error) {
      return { ok: false, missing: false, stdout: '', stderr: String((error as Error).message) };
    }
  });
  t.after(restore);
  const flagged = async (): Promise<string[]> => {
    calls.length = 0;
    const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body);
    return list.tasks.filter((x: { modifiedOutside: boolean }) => x.modifiedOutside).map((x: { id: string }) => x.id);
  };
  assert.deepEqual(await flagged(), ['WF-2']);
  assert.equal(calls.length, 2, '5 tasks');
  make(15);
  assert.deepEqual(await flagged(), ['WF-2']);
  assert.equal(calls.length, 2, '20 tasks');
  // One task alone still asks git for its own file.
  assert.equal(JSON.parse((await get(port, '/api/projects/demo/tasks/WF-2')).body).modifiedOutside, true);
  assert.equal(JSON.parse((await get(port, '/api/projects/demo/tasks/WF-1')).body).modifiedOutside, false);
});

test('assets are served only from the project assets folder', async (t) => {
  const { home, port } = await serve(t);
  writeFileSync(join(home, 'projects/demo/assets/pic.png'), PNG);
  writeFileSync(join(home, 'projects/demo/PROJECT-copy.png'), PNG);
  const ok = await get(port, '/api/projects/demo/assets/pic.png');
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['content-type'], 'image/png');
  for (const path of [
    '/api/projects/demo/assets/..%2FPROJECT-copy.png',
    '/api/projects/demo/assets/..%5CPROJECT-copy.png',
    '/api/projects/demo/assets/%2e%2e%2f%2e%2e%2f.gitignore',
    '/api/projects/..%2F..%2F/assets/pic.png',
    '/api/projects/demo/assets/PROJECT.md',
    '/api/projects/demo/assets/missing.png',
    '/../../.gitignore',
    '/api/projects/demo/tasks/..%2F..%2FPROJECT',
  ]) {
    const r = await get(port, path);
    assert.ok(r.status === 404 || r.status === 400, `${path} → ${r.status}`);
  }
});

test('log days and project page are rendered; unknown routes are 404 and writes are refused', async (t) => {
  const { home, port } = await serve(t, { lang: 'es' });
  mkdirSync(join(home, 'projects/demo/log'), { recursive: true });
  writeFileSync(join(home, 'projects/demo/log/2026-10-21.md'), '# 2026-10-21\n\n## 13:40 · WF-1\n\nHecho\n');
  assert.deepEqual(JSON.parse((await get(port, '/api/projects/demo/log')).body).days, ['2026-10-21']);
  const day = JSON.parse((await get(port, '/api/projects/demo/log/2026-10-21')).body);
  assert.match(day.html, /<h3>13:40 · WF-1<\/h3>/);
  assert.doesNotMatch(day.html, /<h2>2026-10-21/);
  assert.equal((await get(port, '/api/projects/nope')).status, 404);
  assert.match(JSON.parse((await get(port, '/api/projects/nope')).body).error, /No existe el proyecto/);
  assert.equal((await get(port, '/api/whatever')).status, 404);
  const i18n = JSON.parse((await get(port, '/api/i18n')).body);
  assert.equal(i18n.lang, 'es');
  assert.equal(i18n.messages['status.todo'], 'por hacer');
  const post = await new Promise<number>((resolve) => {
    const req = request({ agent: false, host: '127.0.0.1', port, path: '/api/projects', method: 'POST', headers: { Host: `127.0.0.1:${port}` } }, (res) => resolve(res.statusCode ?? 0));
    req.end();
  });
  assert.equal(post, 405);
});

for (const poll of [false, true]) {
  test(`an external edit emits a change event (${poll ? 'polling' : 'fs.watch'})`, { timeout: 15_000 }, async (t) => {
    const { home, port } = await serve(t, { poll });
    const { task } = createTask(home, 'demo', { title: 'Editable' }, 'web');
    await new Promise((r) => setTimeout(r, 300));
    const changed = waitForChange(port, poll ? 6000 : 3000);
    await new Promise((r) => setTimeout(r, 200));
    const file = join(home, task.file);
    writeFileSync(file, readFileSync(file, 'utf8').replace('Editable', 'Editado fuera'));
    assert.equal(await changed, true);
  });
}

// ---------- writes (increment 5) ----------

interface Reply {
  status: number;
  headers: Record<string, unknown>;
  body: string;
}

function post(port: number, path: string, body: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = request({ agent: false, host: '127.0.0.1', port, path, method: 'POST', headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (text += d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
    });
    // The server may answer (413) before reading the whole body.
    req.on('error', (error: NodeJS.ErrnoException) => (error.code === 'ECONNRESET' || error.code === 'EPIPE' ? undefined : reject(error)));
    req.end(payload);
  });
}

function getWithCookie(port: number, path: string, cookie: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request({ agent: false, host: '127.0.0.1', port, path, headers: { Host: `127.0.0.1:${port}`, Cookie: cookie } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (text += d));
      res.on('end', () => resolve(text));
    });
    req.on('error', reject);
    req.end();
  });
}

/** Headers of a legitimate write from the page: own Origin, JSON and the key cookie. */
async function writer(t: Parameters<typeof makeHome>[0], extra: { lang?: 'es' | 'en' } = {}) {
  const ctx = await serve(t, extra);
  const landing = await get(ctx.port, `/?k=${ctx.server.token}`);
  assert.equal(landing.status, 303);
  assert.equal(landing.headers.location, '/');
  const setCookie = String((landing.headers['set-cookie'] as string[])[0]);
  assert.match(setCookie, /; Path=\/; HttpOnly; SameSite=Lax$/);
  const headers = { Origin: `http://127.0.0.1:${ctx.port}`, 'Content-Type': 'application/json', Cookie: setCookie.split(';')[0] };
  return { ...ctx, headers };
}

test('the key link sets an HttpOnly SameSite=Lax cookie; a wrong key sets nothing', async (t) => {
  const { port, server, headers } = await writer(t);
  assert.equal(server.writeUrl, `${server.url}?k=${server.token}`);
  const wrong = await get(port, '/?k=nope');
  assert.equal(wrong.status, 401, 'a wrong key gets the access page instead of a silent redirect');
  assert.match(wrong.body, /role="alert">The key of this link is not correct/);
  assert.equal(wrong.headers['set-cookie'], undefined);
  assert.equal(JSON.parse((await get(port, '/api/session')).body).canWrite, false);
  assert.equal(JSON.parse(await getWithCookie(port, '/api/session', headers.Cookie)).canWrite, true);
});

test('create, approve and discard from the web: one commit each, approvedVia web', async (t) => {
  const { home, port, headers } = await writer(t);
  const before = commitCount(home);
  const created = await post(port, '/api/projects/demo/tasks', { title: 'Desde la web', body: 'Detalle', priority: 'high' }, headers);
  assert.equal(created.status, 201, created.body);
  const task = JSON.parse(created.body).task;
  assert.equal(task.status, 'todo');
  assert.equal(task.origin, 'user');
  assert.equal(task.priority, 'high');
  assert.deepEqual(JSON.parse(created.body).warnings, []);

  const proposal = createTask(home, 'demo', { title: 'Idea de Claude' }, 'mcp').task;
  const approved = await post(port, `/api/projects/demo/tasks/${proposal.id}/approve`, { expectedUpdated: proposal.updated }, headers);
  assert.equal(approved.status, 200, approved.body);
  assert.equal(JSON.parse(approved.body).task.status, 'todo');
  assert.equal(JSON.parse(approved.body).task.approvedVia, 'web');

  const fresh = JSON.parse((await get(port, `/api/projects/demo/tasks/${task.id}`)).body);
  const discarded = await post(port, `/api/projects/demo/tasks/${task.id}/discard`, { expectedUpdated: fresh.updated }, headers);
  assert.equal(discarded.status, 200, discarded.body);
  assert.equal(JSON.parse(discarded.body).task.status, 'discarded');

  // create (web) + create (mcp, above) + approve + discard
  assert.equal(commitCount(home), before + 4);
  assert.equal(gitOut(home, 'log', '-3', '--format=%s'), 'wf: set-status WF-1 todo->discarded\nwf: set-status WF-2 proposed->todo\nwf: create WF-2');
});

test('writes without the key, from another Origin or without JSON are rejected with no effect', async (t) => {
  const { home, port, headers } = await writer(t, { lang: 'es' });
  const proposal = createTask(home, 'demo', { title: 'Intacta' }, 'mcp').task;
  const files = tree(home);
  const commits = commitCount(home);
  const approve = `/api/projects/demo/tasks/${proposal.id}/approve`;
  const body = { expectedUpdated: proposal.updated };
  const cases: Array<[string, Record<string, string>, number]> = [
    ['no key', { ...headers, Cookie: '' }, 401],
    ['wrong key', { ...headers, Cookie: `wayfinder_${port}=${'0'.repeat(48)}` }, 401],
    ['foreign Origin', { ...headers, Origin: 'http://evil.example.com' }, 403],
    ['other local port', { ...headers, Origin: 'http://127.0.0.1:1' }, 403],
    ['no Origin', { 'Content-Type': headers['Content-Type'], Cookie: headers.Cookie }, 403],
    ['text/plain', { ...headers, 'Content-Type': 'text/plain' }, 415],
    ['form', { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, 415],
    ['foreign Host', { ...headers, Host: 'evil.example.com' }, 403],
  ];
  for (const [name, h, status] of cases) {
    assert.equal((await post(port, approve, body, h)).status, status, name);
  }
  assert.match(JSON.parse((await post(port, approve, body, { ...headers, Cookie: '' })).body).error, /clave de escritura/);
  assert.equal((await post(port, approve, '{not json', headers)).status, 400);
  assert.equal((await post(port, approve, {}, headers)).status, 400, 'expectedUpdated is required');
  assert.equal((await post(port, '/api/projects/demo/tasks', 'x'.repeat(300 * 1024), headers)).status, 413);
  assert.equal((await post(port, `/api/projects/demo/tasks/${proposal.id}/start`, body, headers)).status, 405);
  assert.deepEqual(tree(home), files);
  assert.equal(commitCount(home), commits);
});

test('stale or invalid state answers 409; invalid input names the field', async (t) => {
  const { home, port, headers } = await writer(t, { lang: 'es' });
  const proposal = createTask(home, 'demo', { title: 'Cambiante' }, 'mcp').task;
  const stale = await post(port, `/api/projects/demo/tasks/${proposal.id}/approve`, { expectedUpdated: '2000-01-01T00:00:00' }, headers);
  assert.equal(stale.status, 409);
  assert.match(JSON.parse(stale.body).error, /cambió/);
  const todo = createTask(home, 'demo', { title: 'Ya aprobada' }, 'web').task;
  assert.equal((await post(port, `/api/projects/demo/tasks/${todo.id}/approve`, { expectedUpdated: todo.updated }, headers)).status, 409);
  assert.equal((await post(port, '/api/projects/demo/tasks/WF-99/approve', { expectedUpdated: 'x' }, headers)).status, 404);
  assert.equal((await post(port, '/api/projects/nope/tasks', { title: 'x' }, headers)).status, 404);

  const empty = await post(port, '/api/projects/demo/tasks', { title: '   ' }, headers);
  assert.equal(empty.status, 400);
  assert.equal(JSON.parse(empty.body).field, 'title');
  const secretBody = await post(port, '/api/projects/demo/tasks', { title: 'Bien', body: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789' }, headers);
  assert.equal(secretBody.status, 400);
  assert.equal(JSON.parse(secretBody.body).field, 'body');
  assert.equal(JSON.parse((await post(port, '/api/projects/demo/tasks', { title: 'Bien', priority: 'urgent' }, headers)).body).field, 'priority');
});

test('reopen from the web: needs the key, the Origin, a fresh expectedUpdated and a reason; the store picks the target', async (t) => {
  const { home, port, headers } = await writer(t);
  const idea = createTask(home, 'demo', { title: 'Idea' }, 'mcp').task.id;
  setStatus(home, 'demo', idea, 'discarded', 'mcp', { note: 'no' });
  const tasks = JSON.parse((await get(port, '/api/projects/demo/tasks')).body).tasks;
  const meta = tasks.find((x: { id: string }) => x.id === idea);
  assert.equal(meta.reopensTo, 'proposed');
  const path = `/api/projects/demo/tasks/${idea}/reopen`;
  const files = tree(home);
  assert.equal((await post(port, path, { expectedUpdated: meta.updated, note: 'otra vez' }, { ...headers, Origin: 'http://evil.example' })).status, 403);
  assert.equal((await post(port, path, { expectedUpdated: meta.updated, note: 'otra vez' }, { Origin: headers.Origin, 'Content-Type': 'application/json' })).status, 401);
  const noNote = await post(port, path, { expectedUpdated: meta.updated }, headers);
  assert.equal(noNote.status, 400);
  assert.equal(JSON.parse(noNote.body).field, 'note');
  assert.equal((await post(port, path, { expectedUpdated: '2000-01-01T00:00:00+01:00', note: 'otra vez' }, headers)).status, 409);
  assert.deepEqual(tree(home), files);
  const ok = await post(port, path, { expectedUpdated: meta.updated, note: 'La quiero revisar.' }, headers);
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(ok.body).task.status, 'proposed');
  assert.equal(JSON.parse(ok.body).task.reopensTo, null);
  assert.equal((await post(port, path, { expectedUpdated: JSON.parse(ok.body).task.updated, note: 'x' }, headers)).status, 409, 'an open task cannot be reopened');
});

test('git missing: the write is kept and answers 201 with a visible warning', async (t) => {
  const { port, headers } = await writer(t, { lang: 'es' });
  const restore = setGitRunner(() => ({ ok: false, missing: true, stdout: '', stderr: 'spawn git ENOENT' }));
  t.after(restore);
  const res = await post(port, '/api/projects/demo/tasks', { title: 'Sin git' }, headers);
  assert.equal(res.status, 201);
  const { task, warnings } = JSON.parse(res.body);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /git/i);
  assert.equal(JSON.parse((await get(port, `/api/projects/demo/tasks/${task.id}`)).body).title, 'Sin git');
});

test('the task detail includes its history: the creation entry as data, the rest rendered safely', async (t) => {
  const { home, port } = await serve(t);
  createTask(home, 'demo', { title: 'Con historial', body: 'Descripción' }, 'web');
  logProgress(home, 'demo', 'WF-1', 'Avanzamos.\n<script>alert(1)</script> [x](javascript:alert(2))\n# no es cabecera', { next: 'seguir' }, () => new Date('2026-10-22T13:40:00'));
  const task = JSON.parse((await get(port, '/api/projects/demo/tasks/WF-1')).body);
  assert.equal(task.html.includes('Historial'), false, 'the description html does not contain the history');
  assert.equal(task.history.length, 2);
  assert.deepEqual({ ...task.history[0], date: 'd', time: 't' }, { n: 1, date: 'd', time: 't', created: true });
  const entry = task.history[1];
  assert.equal(entry.n, 2);
  assert.equal(entry.date, '2026-10-22');
  assert.equal(entry.time, '13:40');
  assert.doesNotMatch(entry.html, /<script|href="javascript:|<h1/i);
  assert.match(entry.html, /# no es cabecera/);
  assert.match(entry.html, /<span lang="en">Next:<\/span> seguir/);
});

test('errors: list and detail are read-only, rendered safely, and the task lists its errors', async (t) => {
  const { home, port, headers } = await writer(t);
  assert.deepEqual(JSON.parse((await get(port, '/api/projects/demo/errors')).body), { errors: [], unreadable: [] });
  createTask(home, 'demo', { title: 'Build' }, 'web');
  const clock = () => new Date('2026-10-23T10:00:00');
  createError(home, 'demo', {
    title: 'Falla <img src=x onerror=alert(1)>',
    task: 'WF-1',
    context: 'Al compilar\n<script>alert(1)</script> [x](javascript:alert(2))',
    output: '# línea con almohadilla\n<b>no es html</b>',
    kind: 'build',
  }, clock);
  noteError(home, 'demo', 'ERR-1', 'Recurrencia', clock);

  const list = JSON.parse((await get(port, '/api/projects/demo/errors')).body);
  assert.deepEqual(list.errors.map((e: { id: string; status: string; task: string; kind: string }) => [e.id, e.status, e.task, e.kind]), [['ERR-1', 'open', 'WF-1', 'build']]);

  const detail = JSON.parse((await get(port, '/api/projects/demo/errors/ERR-1')).body);
  assert.equal(detail.taskTitle, 'Build');
  assert.equal(detail.kind, 'build');
  const field = (key: string) => detail.fields.find((f: { key: string }) => f.key === key);
  assert.doesNotMatch(field('context').html, /<script|href="javascript:/i);
  assert.equal(field('output').text, '# línea con almohadilla\n<b>no es html</b>');
  assert.equal(field('cause').html, '');
  assert.equal(detail.history.length, 2);
  assert.match(detail.history[1].html, /Recurrencia/);

  const task = JSON.parse((await get(port, '/api/projects/demo/tasks/WF-1')).body);
  assert.deepEqual(task.errors, [{ id: 'ERR-1', title: 'Falla <img src=x onerror=alert(1)>', status: 'open', kind: 'build' }]);

  for (const path of ['/api/projects/demo/errors/ERR-9', '/api/projects/demo/errors/WF-1', '/api/projects/demo/errors/..%2Fx', '/api/projects/nope/errors']) {
    assert.equal((await get(port, path)).status, 404, path);
  }
  const files = tree(home);
  assert.equal((await post(port, '/api/projects/demo/errors', { title: 'x' }, headers)).status, 405);
  assert.equal((await post(port, '/api/projects/demo/errors/ERR-1/resolve', {}, headers)).status, 405);
  assert.deepEqual(tree(home), files);
});

test('WAY-15: tasks carry their dependencies with title and status; a missing one has status null', async (t) => {
  const { home, port } = await writer(t);
  const base = createTask(home, 'demo', { title: 'Base' }, 'web').task.id;
  const user = createTask(home, 'demo', { title: 'Usa la base' }, 'web').task.id;
  updateTask(home, 'demo', user, { depends_on: [base] });
  const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body).tasks;
  assert.deepEqual(list.find((x: { id: string }) => x.id === user).dependsOn, [{ id: base, status: 'todo', title: 'Base' }]);
  assert.deepEqual(list.find((x: { id: string }) => x.id === base).dependsOn, []);
  const file = join(home, readTask(home, 'demo', user).file);
  writeFileSync(file, readFileSync(file, 'utf8').replace(`  - ${base}`, `  - ${base}\n  - WF-99`));
  const detail = JSON.parse((await get(port, `/api/projects/demo/tasks/${user}`)).body);
  assert.deepEqual(detail.dependsOn, [{ id: base, status: 'todo', title: 'Base' }, { id: 'WF-99', status: null, title: null }]);
});

test('WAY-42: tasks carry ready in the list and the detail', async (t) => {
  const { home, port } = await writer(t);
  const base = createTask(home, 'demo', { title: 'Base' }, 'web').task.id;
  const waiting = createTask(home, 'demo', { title: 'Espera' }, 'web').task.id;
  updateTask(home, 'demo', waiting, { depends_on: [base] });
  const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body).tasks;
  assert.equal(list.find((x: { id: string }) => x.id === base).ready, true);
  assert.equal(list.find((x: { id: string }) => x.id === waiting).ready, false);
  assert.equal(JSON.parse((await get(port, `/api/projects/demo/tasks/${waiting}`)).body).ready, false);
  assert.equal(JSON.parse((await get(port, `/api/projects/demo/tasks/${base}`)).body).ready, true);
});

test('WAY-14: tasks carry their tags in the list and the detail; the web create form takes none', async (t) => {
  const { home, port } = await writer(t);
  const tagged = createTask(home, 'demo', { title: 'Con etiquetas', tags: ['web', 'docs'] }, 'web').task.id;
  const plain = createTask(home, 'demo', { title: 'Sin etiquetas' }, 'web').task.id;
  const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body).tasks;
  assert.deepEqual(list.find((x: { id: string }) => x.id === tagged).tags, ['web', 'docs']);
  assert.deepEqual(list.find((x: { id: string }) => x.id === plain).tags, []);
  assert.deepEqual(JSON.parse((await get(port, `/api/projects/demo/tasks/${tagged}`)).body).tags, ['web', 'docs']);
});

test('WAY-13: tasks carry the block reason in the list and the detail (null when free); the web has no route to change it', async (t) => {
  const { home, port, headers } = await writer(t);
  const stuck = createTask(home, 'demo', { title: 'Parada' }, 'web').task.id;
  const free = createTask(home, 'demo', { title: 'Libre' }, 'web').task.id;
  logProgress(home, 'demo', stuck, 'Avanzamos: parada.', { blockers: 'Espera <b>la</b> clave' }, undefined, true);
  const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body).tasks;
  assert.equal(list.find((x: { id: string }) => x.id === stuck).blocked, 'Espera <b>la</b> clave');
  assert.equal(list.find((x: { id: string }) => x.id === free).blocked, null);
  assert.equal(JSON.parse((await get(port, `/api/projects/demo/tasks/${stuck}`)).body).blocked, 'Espera <b>la</b> clave');

  const files = tree(home);
  const updated = readTask(home, 'demo', stuck).updated;
  for (const action of ['block', 'unblock']) {
    assert.equal((await post(port, `/api/projects/demo/tasks/${stuck}/${action}`, { expectedUpdated: updated, note: 'x' }, headers)).status, 405, action);
  }
  assert.deepEqual(tree(home), files);
});

test('WAY-11: an error moved to another task is listed in that task and its page links to it', async (t) => {
  const { home, port } = await writer(t);
  const wrong = createTask(home, 'demo', { title: 'Equivocada' }, 'web').task.id;
  const right = createTask(home, 'demo', { title: 'Correcta' }, 'web').task.id;
  const { error } = createError(home, 'demo', { title: 'Falla el build', task: wrong, context: 'npm run build' });
  updateError(home, 'demo', error.id, { task: right }, { note: 'Mal ligado.' });
  assert.deepEqual(JSON.parse((await get(port, `/api/projects/demo/tasks/${wrong}`)).body).errors, []);
  assert.deepEqual(JSON.parse((await get(port, `/api/projects/demo/tasks/${right}`)).body).errors.map((e: { id: string }) => e.id), [error.id]);
  const page = JSON.parse((await get(port, `/api/projects/demo/errors/${error.id}`)).body);
  assert.equal(page.task, right);
  assert.equal(page.taskTitle, 'Correcta');
});

test('WAY-24: /api/projects carries the data format on every request; with a newer one, writes answer 409 and change nothing', async (t) => {
  const { home, port, headers } = await writer(t);
  const idea = createTask(home, 'demo', { title: 'Idea' }, 'mcp').task.id;
  const first = JSON.parse((await get(port, '/api/projects')).body);
  assert.equal('format' in first, false, 'format 1: no field');

  // The same live server: the mark changes on disk and the next request says so (no cache, ERR-9).
  writeFileSync(join(home, 'FORMAT'), '2\n');
  const newer = JSON.parse((await get(port, '/api/projects')).body);
  assert.equal(newer.format.state, 'newer');
  assert.equal(newer.format.found, 2);
  assert.equal(newer.format.supported, 1);
  assert.match(newer.format.message, /^The data folder uses format 2 and this version of Wayfinder only understands up to 1/);
  for (const value of Object.values(newer.format)) {
    assert.equal(String(value).includes(home) || String(value).includes(home.replaceAll('\\', '/')), false, 'no path of the data folder');
  }
  assert.deepEqual(newer.projects.map((p: { slug: string }) => p.slug), ['demo'], 'the projects are still listed');

  const files = tree(home);
  const meta = JSON.parse((await get(port, `/api/projects/demo/tasks/${idea}`)).body);
  for (const [path, body] of [
    ['/api/projects/demo/tasks', { title: 'Nueva' }],
    [`/api/projects/demo/tasks/${idea}/approve`, { expectedUpdated: meta.updated }],
    [`/api/projects/demo/tasks/${idea}/discard`, { expectedUpdated: meta.updated }],
  ] as const) {
    const reply = await post(port, path, body, headers);
    assert.equal(reply.status, 409, path);
    assert.match(JSON.parse(reply.body).error, /^The data folder uses format 2/);
  }
  assert.deepEqual(tree(home), files);

  writeFileSync(join(home, 'FORMAT'), 'abc');
  const unreadable = JSON.parse((await get(port, '/api/projects')).body);
  assert.deepEqual({ state: unreadable.format.state, supported: unreadable.format.supported }, { state: 'unreadable', supported: 1 });
  assert.doesNotMatch(unreadable.format.message, /abc/);
  assert.equal((await post(port, '/api/projects/demo/tasks', { title: 'Sí se puede' }, headers)).status, 201, 'an unreadable mark does not block');
});

test('WAY-24: a task status unknown to this version is listed with its literal status and cannot be changed from the web', async (t) => {
  const { home, port, headers } = await writer(t);
  const file = join(home, 'projects/demo/tasks/WF-3-later.md');
  writeFileSync(file, '---\nid: WF-3\ntitle: Later\nstatus: snoozed\nupdated: 2026-11-01T10:00:00+01:00\n---\n');
  const list = JSON.parse((await get(port, '/api/projects/demo/tasks')).body);
  assert.deepEqual(list.tasks.map((x: { id: string; status: string }) => `${x.id}:${x.status}`), ['WF-3:snoozed']);
  assert.equal(list.unreadable.length, 0);
  const detail = JSON.parse((await get(port, '/api/projects/demo/tasks/WF-3')).body);
  assert.equal(detail.status, 'snoozed');
  assert.equal(detail.reopensTo, null);
  assert.equal(JSON.parse((await get(port, '/api/projects')).body).projects[0].counts.snoozed, 1);
  const before = readFileSync(file, 'utf8');
  for (const action of ['approve', 'discard', 'reopen']) {
    const reply = await post(port, `/api/projects/demo/tasks/WF-3/${action}`, { expectedUpdated: detail.updated, note: 'x' }, headers);
    assert.equal(reply.status, 409, action);
    assert.match(JSON.parse(reply.body).error, /WF-3 has a status this version does not know \("snoozed"\)/, action);
  }
  assert.equal(readFileSync(file, 'utf8'), before);
});

test('WAY-34: an asset under a Windows reserved slug answers 4xx and the server keeps serving', async (t) => {
  const { port } = await serve(t);
  for (const slug of ['con', 'nul', 'aux', 'com1']) {
    const r = await get(port, `/api/projects/${slug}/assets/x.png`);
    assert.ok(r.status >= 400 && r.status < 500, `${slug} → ${r.status}`);
  }
  const after = await get(port, '/api/projects');
  assert.equal(after.status, 200);
});

test('usage: aggregates by model, task and day, names tasks as they are now, and validates the period', async (t) => {
  const { home, port } = await serve(t);
  createTask(home, 'demo', { title: 'Primera tarea' }, 'web');
  const line = (day: string, model: string, task: string | null, n: number, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ v: 1, day, agent: 'claude', model, task, via: task ? 'focus' : 'none', shared: [], in: n, out: n * 2, cacheRead: n * 3, cacheWrite: n * 4, messages: 1, ...extra });
  const dir = join(home, 'projects', 'demo', 'usage');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '2026-12.jsonl'), [
    line('2026-12-10', 'claude-opus-5-5', 'WF-1', 1),
    line('2026-12-10', 'claude-sonnet-5-5', 'WF-1', 2),
    line('2026-12-11', 'claude-opus-5-5', 'WF-9', 4),
    line('2026-12-11', 'claude-opus-5-5', null, 8, { via: 'shared', shared: ['WF-2', 'WF-1'] }),
    line('2026-12-12', 'claude-opus-5-5', null, 16),
    'not json',
    line('2026-12-12', 'claude-opus-5-5', 'WF-1', 32, { v: 2 }),
  ].join('\n') + '\n');
  writeFileSync(join(dir, '2026-11.jsonl'), line('2026-11-30', 'claude-haiku-4-5-20251001', 'WF-1', 64) + '\n');

  const read = async (query: string) => {
    const r = await get(port, `/api/projects/demo/usage${query}`);
    return { status: r.status, body: JSON.parse(r.body) };
  };
  const total = (c: { in: number; out: number; cacheRead: number; cacheWrite: number }) => c.in + c.out + c.cacheRead + c.cacheWrite;

  const december = await read('?from=2026-12-01&to=2026-12-31');
  assert.equal(december.status, 200);
  assert.deepEqual([december.body.from, december.body.to, december.body.all], ['2026-12-01', '2026-12-31', false]);
  assert.equal(december.body.totals.messages, 5);
  assert.equal(december.body.totals.in, 31);
  assert.deepEqual(december.body.byModel.map((m: { model: string; in: number }) => [m.model, m.in]), [['claude-opus-5-5', 29], ['claude-sonnet-5-5', 2]]);
  assert.deepEqual(
    december.body.byTask.map((r: { task: string | null; shared: string[]; title: string | null; status: string | null; found: boolean | null }) => [r.task, r.shared, r.title, r.status, r.found]),
    [
      ['WF-9', [], null, null, false],
      ['WF-1', [], 'Primera tarea', 'todo', true],
      [null, ['WF-1', 'WF-2'], null, null, null],
      [null, [], null, null, null],
    ],
  );
  assert.deepEqual(december.body.byTask[1].models.map((m: { model: string }) => m.model), ['claude-sonnet-5-5', 'claude-opus-5-5']);
  assert.deepEqual(december.body.byDay.map((d: { day: string }) => d.day), ['2026-12-10', '2026-12-11', '2026-12-12']);
  // Day × model (the chart of the Usage tab): each day splits by model, largest first, and the split adds up to the day.
  assert.deepEqual(
    december.body.byDay.map((d: { day: string; models: Array<{ model: string; in: number }> }) => [d.day, d.models.map((m) => [m.model, m.in])]),
    [
      ['2026-12-10', [['claude-sonnet-5-5', 2], ['claude-opus-5-5', 1]]],
      ['2026-12-11', [['claude-opus-5-5', 12]]],
      ['2026-12-12', [['claude-opus-5-5', 16]]],
    ],
  );
  for (const day of december.body.byDay) {
    assert.equal(day.models.reduce((n: number, m: { in: number; out: number; cacheRead: number; cacheWrite: number }) => n + total(m), 0), total(day), day.day);
    assert.equal(day.models.reduce((n: number, m: { messages: number }) => n + m.messages, 0), day.messages, day.day);
  }
  assert.deepEqual(Object.keys(december.body.byDay[0]).sort(), ['cacheRead', 'cacheWrite', 'day', 'in', 'messages', 'models', 'out']);
  for (const key of ['byModel', 'byTask', 'byDay']) {
    const sumOf = december.body[key].reduce((n: number, row: { in: number; out: number; cacheRead: number; cacheWrite: number }) => n + total(row), 0);
    assert.equal(sumOf, total(december.body.totals), key);
  }

  const narrow = await read('?from=2026-12-11&to=2026-12-11');
  assert.equal(narrow.body.totals.messages, 2);
  assert.equal((await read('?from=all&to=2026-12-31')).body.totals.messages, 6);
  assert.equal((await read('?from=all&to=2026-12-31')).body.all, true);

  makeProject(home, 'recent', 'RE');
  const todayDay = localDay(new Date());
  const longAgo = localDay(new Date(Date.now() - 40 * 86_400_000));
  const recentDir = join(home, 'projects', 'recent', 'usage');
  mkdirSync(recentDir, { recursive: true });
  writeFileSync(join(recentDir, `${todayDay.slice(0, 7)}.jsonl`), `${line(todayDay, 'claude-opus-5-5', null, 1)}\n`);
  const olderFile = join(recentDir, `${longAgo.slice(0, 7)}.jsonl`);
  appendFileSync(olderFile, `${line(longAgo, 'claude-opus-5-5', null, 1)}\n`);
  const recent = JSON.parse((await get(port, '/api/projects/recent/usage')).body);
  assert.equal(recent.all, false);
  assert.equal(recent.to, todayDay);
  assert.equal((Date.parse(`${recent.to}T00:00:00Z`) - Date.parse(`${recent.from}T00:00:00Z`)) / 86_400_000 + 1, 30);
  assert.equal(recent.totals.messages, 1);
  assert.deepEqual(recent.byDay.map((d: { day: string }) => d.day), [todayDay]);
  const empty = JSON.parse((await get(port, '/api/projects/demo/usage?from=2026-01-01&to=2026-01-31')).body);
  assert.equal(empty.totals.messages, 0);
  assert.deepEqual(empty.byModel, []);
  assert.deepEqual(empty.byDay, []);

  for (const bad of ['?from=2026-12-02&to=2026-12-01', '?from=2026-02-31&to=2026-03-01', '?from=hoy', '?to=ayer', '?from=2025-12-01&to=2026-12-31', '?from=2026-12-01&to=2026-12-01x']) {
    const r = await get(port, `/api/projects/demo/usage${bad}`);
    assert.equal(r.status, 400, bad);
    assert.match(JSON.parse(r.body).error, /Invalid usage period/, bad);
  }
  assert.equal((await read('?from=2025-12-01&to=2026-11-30')).status, 200);
  assert.equal((await get(port, '/api/projects/nope/usage')).status, 404);
  assert.equal((await get(port, '/api/projects/demo/usage/extra')).status, 404);
});

test('usage: the source filter splits Claude Code from Capy, adds both by default and reports the last Capy sync', async (t) => {
  const { home, port } = await serve(t);
  const line = (agent: 'claude' | 'capy', n: number) =>
    JSON.stringify({ v: 1, day: '2026-12-10', agent, model: 'claude-opus-5-5', task: null, via: 'none', shared: [], in: n, out: 0, cacheRead: 0, cacheWrite: 0, messages: agent === 'claude' ? 1 : 0 });
  const dir = join(home, 'projects', 'demo', 'usage');
  mkdirSync(join(dir, 'capy'), { recursive: true });
  writeFileSync(join(dir, '2026-12.jsonl'), `${line('claude', 10)}\n`);
  writeFileSync(join(dir, 'capy', '2026-12.jsonl'), `${line('capy', 5)}\n`);
  const read = async (query: string) => {
    const r = await get(port, `/api/projects/demo/usage?from=2026-12-01&to=2026-12-31${query}`);
    return { status: r.status, body: JSON.parse(r.body) };
  };
  const all = await read('');
  assert.deepEqual([all.body.agent, all.body.totals.in, all.body.capySync], ['all', 15, null]);
  assert.deepEqual(all.body.byModel.map((m: { agent: string; in: number }) => [m.agent, m.in]), [['claude', 10], ['capy', 5]]);
  assert.deepEqual((await read('&agent=claude')).body.totals.in, 10);
  assert.deepEqual((await read('&agent=capy')).body.byDay[0].models, [{ agent: 'capy', model: 'claude-opus-5-5', in: 5, out: 0, cacheRead: 0, cacheWrite: 0, messages: 0 }]);
  const bad = await read('&agent=codex');
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /Invalid usage source/);
  mkdirSync(join(home, '.state'), { recursive: true });
  writeFileSync(join(home, '.state', 'capy-sync.json'), JSON.stringify({ demo: { at: '2026-12-14T09:30:00+01:00', from: '2026-11-10', to: '2026-12-14' }, other: 1 }));
  assert.deepEqual((await read('')).body.capySync, { at: '2026-12-14T09:30:00+01:00', from: '2026-11-10', to: '2026-12-14' });
});
