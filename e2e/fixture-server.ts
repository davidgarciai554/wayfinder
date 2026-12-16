// Starts `wayfinder serve` over deterministic test data for the Playwright suite.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setGitRunner } from '../src/store/git.ts';
import { initHome } from '../src/store/init.ts';
import { createProject } from '../src/store/project.ts';
import { appendLog } from '../src/store/log.ts';
import { createTask, logProgress, setStatus, updateTask } from '../src/store/tasks.ts';
import { startServer } from '../src/server.ts';
import { createError, discardError, noteError, resolveError } from '../src/store/error-records.ts';
import { isoLocal, localDay } from '../src/store/time.ts';
import { writeState } from '../src/store/state.ts';
import { e2eGitOffFlag, e2eHome, e2eKeyFile, E2E_PORTS } from './paths.ts';

const lang = process.env.WAYFINDER_LANG === 'en' ? 'en' : 'es';
const E2E_HOME = e2eHome(lang);
const E2E_PORT = E2E_PORTS[lang];
rmSync(E2E_HOME, { recursive: true, force: true, maxRetries: 5 });
initHome(E2E_HOME);
createProject(E2E_HOME, { slug: 'wayfinder', name: 'wayfinder', idPrefix: 'WF', repo: 'github.com/example/wayfinder', body: '## Qué es\n\nGestor de tareas en Markdown.\n\n![Tablero vacío](assets/20261021-board.png)\n' });
createProject(E2E_HOME, { slug: 'demo-app', name: 'demo-app', idPrefix: 'DEM', localPath: 'D:/demo-app' });

const clock = () => new Date('2026-10-21T10:00:00');
const plan = () => true;
const mk = (title: string, body = '', priority = 'medium', actor: 'mcp' | 'web' = 'web') =>
  createTask(E2E_HOME, 'wayfinder', { title, body, priority }, actor, clock).task.id;

mk('Exportar la bitácora a PDF', 'Propuesta de Claude.', 'medium', 'mcp');
const xss = mk('<img src=x onerror=window.__xss=1>', '<script>window.__xss=2</script>\n\n[enlace](javascript:window.__xss=3)\n\n# Encabezado', 'low', 'mcp');
const todo = mk('Añadir filtro por prioridad al tablero', 'Permitir filtrar el tablero.\n\n- Accesible con teclado\n\n![Filtro desplegado](../assets/20261021-filter.png)', 'high');
mk('Revisar contraste del modo oscuro', '', 'low');
const progress = mk('Galería de capturas por proyecto', 'En curso.', 'high');
updateTask(E2E_HOME, 'wayfinder', progress, { plan: 'Planes/2026-10-21-galeria.md' }, { planExists: plan, clock });
setStatus(E2E_HOME, 'wayfinder', progress, 'in-progress', 'mcp', { planExists: plan, clock });
for (let i = 1; i <= 12; i++) {
  const id = mk(`Tarea hecha número ${i}`);
  setStatus(E2E_HOME, 'wayfinder', id, 'in-progress', 'mcp', { trivial: true, note: 'trivial', clock });
  setStatus(E2E_HOME, 'wayfinder', id, 'done', 'mcp', { clock });
}
const discarded = mk('Idea descartada');
setStatus(E2E_HOME, 'wayfinder', discarded, 'discarded', 'web', { clock });
appendLog(E2E_HOME, 'wayfinder', 'Implementado el filtro; tests en verde.', { taskId: todo, clock });
// Hostile text in a history entry is rendered as data, like descriptions.
logProgress(E2E_HOME, 'wayfinder', xss, '<img src=x onerror=window.__xss=4>\n[x](javascript:window.__xss=5)', {}, clock);

// Approved-by-chat and risk flags, written as the store would leave them.
const tasksDir = join(E2E_HOME, 'projects', 'wayfinder', 'tasks');
const chat = mk('Optimizar el tiempo de build', 'Mejorar el build.', 'medium');
const chatFile = join(tasksDir, `${chat}-optimizar-el-tiempo-de-build.md`);
writeFileSync(chatFile, readFileSync(chatFile, 'utf8').replace('plan: ""', 'plan: ""\napprovedVia: chat\nriskAcknowledged: true'));
writeFileSync(join(tasksDir, 'WF-99-rota.md'), '---\ntitle: Sin id\n---\n');

const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201d6e8a0e20000000049454e44ae426082', 'hex');
mkdirSync(join(E2E_HOME, 'projects', 'wayfinder', 'assets'), { recursive: true });
writeFileSync(join(E2E_HOME, 'projects', 'wayfinder', 'assets', '20261021-board.png'), png);
writeFileSync(join(E2E_HOME, 'projects', 'wayfinder', 'assets', '20261021-filter.png'), png);

// Write specs (increment 5) use their own project so the read specs keep their counts.
createProject(E2E_HOME, { slug: 'escritura', name: 'escritura', idPrefix: 'ESC', localPath: 'D:/escritura' });
for (const title of ['Propuesta para aprobar', 'Propuesta para descartar', 'Propuesta en conflicto', 'Propuesta sin git']) {
  createTask(E2E_HOME, 'escritura', { title, body: 'Idea de Claude.' }, 'mcp', clock);
}

// Reopening (WAY-12): one task of the person that is done and one proposal discarded before anyone approved it.
createProject(E2E_HOME, { slug: 'reapertura', name: 'reapertura', idPrefix: 'REA', localPath: 'D:/reapertura' });
const finished = createTask(E2E_HOME, 'reapertura', { title: 'Tarea terminada' }, 'web', clock).task.id;
setStatus(E2E_HOME, 'reapertura', finished, 'in-progress', 'mcp', { trivial: true, note: 'Prueba e2e.', clock });
setStatus(E2E_HOME, 'reapertura', finished, 'done', 'mcp', { clock });
const dropped = createTask(E2E_HOME, 'reapertura', { title: 'Idea descartada', body: 'Idea de Claude.' }, 'mcp', clock).task.id;
setStatus(E2E_HOME, 'reapertura', dropped, 'discarded', 'mcp', { note: 'Ahora no.', clock });

// Dependencies (WAY-15): one task blocked by an open one, and one whose dependency is done (free).
createProject(E2E_HOME, { slug: 'dependencias', name: 'dependencias', idPrefix: 'DEP', localPath: 'D:/dependencias' });
const base = createTask(E2E_HOME, 'dependencias', { title: 'Preparar la base' }, 'web', clock).task.id;
const blocked = createTask(E2E_HOME, 'dependencias', { title: 'Usar la base' }, 'web', clock).task.id;
updateTask(E2E_HOME, 'dependencias', blocked, { depends_on: [base] }, { clock });
const earlier = createTask(E2E_HOME, 'dependencias', { title: 'Hecha antes' }, 'web', clock).task.id;
setStatus(E2E_HOME, 'dependencias', earlier, 'in-progress', 'mcp', { trivial: true, note: 'Prueba e2e.', clock });
setStatus(E2E_HOME, 'dependencias', earlier, 'done', 'mcp', { clock });
const free = createTask(E2E_HOME, 'dependencias', { title: 'Ya libre' }, 'web', clock).task.id;
updateTask(E2E_HOME, 'dependencias', free, { depends_on: [earlier] }, { clock });

// Blocks (WAY-13): a blocked task with a long reason, one blocked and also waiting for a
// dependency, a free one, hostile text as a reason and a value written by hand that is not text.
createProject(E2E_HOME, { slug: 'bloqueos', name: 'bloqueos', idPrefix: 'BLO', localPath: 'D:/bloqueos' });
const blockTask = (title: string, reason?: string) => {
  const task = createTask(E2E_HOME, 'bloqueos', { title }, 'web', clock).task;
  if (reason) logProgress(E2E_HOME, 'bloqueos', task.id, 'Avanzamos: la tarea queda bloqueada.', { blockers: reason }, clock, true);
  return task;
};
blockTask('Publicar la versión', `Falta la clave de firma del paquete: la tiene el equipo de plataforma y hay que pedirla en https://intranet.example/solicitudes/${'firmadepaquetes/'.repeat(3)} antes del viernes.`);
const domain = blockTask('Comprar el dominio').id;
const dns = blockTask('Configurar el dominio', 'Espera la decisión sobre el proveedor de DNS.').id;
updateTask(E2E_HOME, 'bloqueos', dns, { depends_on: [domain] }, { clock });
blockTask('Texto hostil', '<img src=x onerror=window.__xss=8>');
const handWritten = join(E2E_HOME, blockTask('Valor escrito a mano').file);
writeFileSync(handWritten, readFileSync(handWritten, 'utf8').replace('plan: ""', 'plan: ""\nblocked: 7'));

// Tags (WAY-14): its own project, so the counts of the other specs do not change.
createProject(E2E_HOME, { slug: 'etiquetas', name: 'etiquetas', idPrefix: 'ETI', localPath: 'D:/etiquetas' });
createTask(E2E_HOME, 'etiquetas', { title: 'Filtro del tablero', tags: ['web'] }, 'web', clock);
createTask(E2E_HOME, 'etiquetas', { title: 'Aviso del hook', tags: ['hooks', 'mcp'] }, 'web', clock);
createTask(E2E_HOME, 'etiquetas', { title: 'Sin etiquetas' }, 'web', clock);
// Discarded and hidden by default: the filter notice must not count it.
const droppedTag = createTask(E2E_HOME, 'etiquetas', { title: 'Idea descartada', tags: ['mcp'] }, 'web', clock).task.id;
setStatus(E2E_HOME, 'etiquetas', droppedTag, 'discarded', 'mcp', { note: 'Ahora no.', clock });

// Ready to start (WAY-42): its own project. Ready: Lista alta, Libre por hecha, Lista baja (in that order).
createProject(E2E_HOME, { slug: 'listas', name: 'listas', idPrefix: 'LIS', localPath: 'D:/listas' });
const baseDep = createTask(E2E_HOME, 'listas', { title: 'Lista baja', priority: 'low', tags: ['web'] }, 'web', clock).task.id;
createTask(E2E_HOME, 'listas', { title: 'Lista alta', priority: 'high', tags: ['web'] }, 'web', clock);
const waits = createTask(E2E_HOME, 'listas', { title: 'Espera a otra' }, 'web', clock).task.id;
updateTask(E2E_HOME, 'listas', waits, { depends_on: [baseDep] }, { clock });
const finishedDep = createTask(E2E_HOME, 'listas', { title: 'Dependencia hecha' }, 'web', clock).task.id;
setStatus(E2E_HOME, 'listas', finishedDep, 'in-progress', 'mcp', { trivial: true, note: 'Prueba e2e.', clock });
setStatus(E2E_HOME, 'listas', finishedDep, 'done', 'mcp', { clock });
const freed = createTask(E2E_HOME, 'listas', { title: 'Libre por hecha', tags: ['docs'] }, 'web', clock).task.id;
updateTask(E2E_HOME, 'listas', freed, { depends_on: [finishedDep] }, { clock });
const stuckReady = createTask(E2E_HOME, 'listas', { title: 'Parada a mano' }, 'web', clock).task.id;
logProgress(E2E_HOME, 'listas', stuckReady, 'Avanzamos: la tarea queda bloqueada.', { blockers: 'Espera una clave.' }, clock, true);
const running = createTask(E2E_HOME, 'listas', { title: 'Ya en curso' }, 'web', clock).task.id;
setStatus(E2E_HOME, 'listas', running, 'in-progress', 'mcp', { trivial: true, note: 'Prueba e2e.', clock });

// History plan: a task with progress entries on two days and a task written before histories existed.
createProject(E2E_HOME, { slug: 'historial', name: 'historial', idPrefix: 'HIS', localPath: 'D:/historial' });
const memory = createTask(E2E_HOME, 'historial', { title: 'Filtro con memoria', body: 'Descripción de la tarea.' }, 'web', () => new Date('2026-10-19T08:00:00')).task.id;
setStatus(E2E_HOME, 'historial', memory, 'in-progress', 'mcp', { trivial: true, note: 'trivial', clock: () => new Date('2026-10-19T08:05:00') });
logProgress(E2E_HOME, 'historial', memory, 'Avanzamos en el filtro: primer paso.', { files: 'web/app.js' }, () => new Date('2026-10-20T09:15:00'));
logProgress(E2E_HOME, 'historial', memory, 'Avanzamos en el filtro: tests en verde.', { next: 'revisión visual' }, () => new Date('2026-10-21T11:30:00'));
const legacy = createTask(E2E_HOME, 'historial', { title: 'Tarea antigua sin historial', body: 'Escrita antes del historial.' }, 'web', clock).task;
const legacyFile = join(E2E_HOME, legacy.file);
writeFileSync(legacyFile, readFileSync(legacyFile, 'utf8').replace(/\n## Historial[\s\S]*$/, '\n'));

// Error records plan: its own project, so the counts of the other specs do not change.
createProject(E2E_HOME, { slug: 'errores', name: 'errores', idPrefix: 'FAL', localPath: 'D:/errores' });
const build = createTask(E2E_HOME, 'errores', { title: 'Compilar el bundle' }, 'web', clock).task.id;
createTask(E2E_HOME, 'errores', { title: 'Tarea sin errores' }, 'web', clock);
const at = (minute: number) => () => new Date(2026, 9, 21, 12, minute);
createError(E2E_HOME, 'errores', {
  title: 'El bundle falla con require dinámico <img src=x onerror=window.__xss=6>',
  task: build,
  context: 'npm run build en Windows.\n\n<script>window.__xss=7</script>',
  output: 'Error: Dynamic require of "process" is not supported\n    at node_modules/yaml/dist/compose/composer.js:12:5 una línea muy larga que obliga a desplazar el bloque en horizontal',
  files: ['scripts/build.mjs'],
  kind: 'build',
}, at(0));
noteError(E2E_HOME, 'errores', 'ERR-1', 'Recurrencia: también en Node 24.', at(1));
for (let i = 2; i <= 13; i++) {
  // Kinds (WAY-8): the two newest resolved ones are classified, the rest stay unclassified.
  const kind = i === 13 ? 'test' : i === 12 ? 'environment' : undefined;
  createError(E2E_HOME, 'errores', { title: `Error resuelto número ${i}`, task: build, context: 'Contexto.', kind }, at(i));
  resolveError(E2E_HOME, 'errores', `ERR-${i}`, { solution: 'Corregido.', validation: 'npm test' }, { clock: at(i) });
}
// A discarded error (WAY-9) on its own task, so the counts of FAL-1 and FAL-2 do not change.
const port = createTask(E2E_HOME, 'errores', { title: 'Revisar el puerto de pruebas' }, 'web', clock).task.id;
createError(E2E_HOME, 'errores', { title: 'El puerto 4555 estaba ocupado', task: port, context: 'npm run test:e2e.', kind: 'environment' }, at(20));
discardError(E2E_HOME, 'errores', 'ERR-14', 'Falsa alarma: otra prueba seguía abierta.', at(21));

// Data format (WAY-24): its own project, with two tasks whose status only a newer version knows
// (one with a hostile title), written as that version would leave them. The format mark itself is
// global: format.spec.ts changes FORMAT and puts it back.
createProject(E2E_HOME, { slug: 'formato', name: 'formato', idPrefix: 'FOR', localPath: 'D:/formato' });
createTask(E2E_HOME, 'formato', { title: 'Tarea normal' }, 'web', clock);
const formatTasks = join(E2E_HOME, 'projects', 'formato', 'tasks');
const newerTask = (id: string, title: string, status: string) =>
  writeFileSync(join(formatTasks, `${id}-newer.md`), `---\nid: ${id}\ntitle: ${JSON.stringify(title)}\nstatus: ${status}\npriority: medium\norigin: user\ncreated: 2026-10-21T10:00:00+02:00\nupdated: 2026-10-21T10:00:00+02:00\nplan: ""\n---\n\nEscrita por una versión más nueva.\n`);
newerTask('FOR-8', 'Pospuesta hasta diciembre', 'snoozed');
newerTask('FOR-9', '<img src=x onerror=window.__xss=9>', 'review');

// Usage (increment 2 of the token panel): synthetic lines, dated from today because the period
// selector counts back from the day the page is opened. «demo-app» keeps no usage (empty state).
createProject(E2E_HOME, { slug: 'consumo', name: 'consumo', idPrefix: 'CON', localPath: 'D:/consumo' });
const working = createTask(E2E_HOME, 'consumo', { title: 'Tarea con consumo <img src=x onerror=window.__xss=10>' }, 'web', clock).task.id;
setStatus(E2E_HOME, 'consumo', working, 'in-progress', 'mcp', { trivial: true, note: 'Prueba e2e.', clock });
const finishedWork = createTask(E2E_HOME, 'consumo', { title: 'Tarea ya terminada' }, 'web', clock).task.id;
setStatus(E2E_HOME, 'consumo', finishedWork, 'in-progress', 'mcp', { trivial: true, note: 'Prueba e2e.', clock });
setStatus(E2E_HOME, 'consumo', finishedWork, 'done', 'mcp', { clock });
const daysAgo = (n: number) => localDay(new Date(Date.now() - n * 86_400_000));
const usageLine = (day: string, model: string, task: string | null, n: number, shared: string[] = []) =>
  JSON.stringify({ v: 1, day, agent: 'claude', model, task, via: task ? 'focus' : shared.length ? 'shared' : 'none', shared, in: n, out: n * 20, cacheRead: n * 3000, cacheWrite: n * 150, messages: 1 });
const usageRows = [
  usageLine(daysAgo(0), 'claude-opus-5-5', working, 1234),
  usageLine(daysAgo(0), 'claude-sonnet-5-5', working, 87),
  usageLine(daysAgo(2), 'claude-opus-5-5', finishedWork, 300),
  usageLine(daysAgo(2), 'claude-opus-5-5', null, 55, [working, finishedWork]),
  usageLine(daysAgo(3), 'claude-haiku-4-5-20251001', null, 9),
  usageLine(daysAgo(5), 'claude-sonnet-5-5', 'CON-9', 41),
  usageLine(daysAgo(60), 'claude-opus-5-5', working, 700),
  usageLine(daysAgo(120), 'claude-opus-5-5', finishedWork, 5_000_000),
];
const usageDir = join(E2E_HOME, 'projects', 'consumo', 'usage');
mkdirSync(usageDir, { recursive: true });
const byMonth = new Map<string, string[]>();
for (const row of usageRows) byMonth.set(JSON.parse(row).day.slice(0, 7), [...(byMonth.get(JSON.parse(row).day.slice(0, 7)) ?? []), row]);
for (const [month, rows] of byMonth) writeFileSync(join(usageDir, `${month}.jsonl`), `${rows.join('\n')}\n`);
writeFileSync(join(usageDir, '.gitignore'), '*\n');

// Capy usage (plan 2026-12-15-consumo-de-capy): «consumo-capy» has both sources, the Capy one synced from today back.
createProject(E2E_HOME, { slug: 'consumo-capy', name: 'consumo-capy', idPrefix: 'CAP', localPath: 'D:/consumo-capy' });
const capyTask = createTask(E2E_HOME, 'consumo-capy', { title: 'Tarea del crew en Capy' }, 'web', clock).task.id;
const sourceLine = (agent: 'claude' | 'capy', day: string, model: string, task: string | null, n: number) =>
  JSON.stringify({ v: 1, day, agent, model, task, via: task ? (agent === 'capy' ? 'title' : 'focus') : 'none', shared: [], in: n, out: n * 2, cacheRead: n * 3, cacheWrite: n * 4, messages: agent === 'capy' ? 0 : 1 });
const capyUsage = join(E2E_HOME, 'projects', 'consumo-capy', 'usage');
mkdirSync(join(capyUsage, 'capy'), { recursive: true });
writeFileSync(join(capyUsage, '.gitignore'), '*\n');
const sourceFile = (dir: string, rows: string[]) => {
  const months = new Map<string, string[]>();
  for (const row of rows) months.set(JSON.parse(row).day.slice(0, 7), [...(months.get(JSON.parse(row).day.slice(0, 7)) ?? []), row]);
  for (const [month, lines] of months) writeFileSync(join(dir, `${month}.jsonl`), `${lines.join('\n')}\n`);
};
sourceFile(capyUsage, [sourceLine('claude', daysAgo(0), 'claude-opus-5-5', capyTask, 100)]);
sourceFile(join(capyUsage, 'capy'), [sourceLine('capy', daysAgo(0), 'claude-opus-5-5', capyTask, 40), sourceLine('capy', daysAgo(1), 'claude-sonnet-5-5', null, 10)]);
writeState(E2E_HOME, 'capy-sync.json', { 'consumo-capy': { at: isoLocal(new Date('2026-12-14T09:30:00')), from: daysAgo(34), to: daysAgo(0) } });

// Real git, unless a spec switches it "off" with the flag file (git missing → 200 with a warning).
rmSync(e2eGitOffFlag(lang), { force: true });
setGitRunner((args) => {
  if (existsSync(e2eGitOffFlag(lang))) return { ok: false, missing: true, stdout: '', stderr: 'spawn git ENOENT' };
  try {
    return { ok: true, missing: false, stdout: execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), stderr: '' };
  } catch (error) {
    return { ok: false, missing: false, stdout: '', stderr: String((error as Error).message) };
  }
});

const webDir = fileURLToPath(new URL('../web', import.meta.url));
const server = await startServer({ home: E2E_HOME, lang, port: E2E_PORT, webDir });
writeFileSync(e2eKeyFile(lang), server.token);
console.log(`e2e server ${server.url}`);
