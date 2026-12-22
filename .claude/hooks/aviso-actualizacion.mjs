#!/usr/bin/env node
// Hook SessionStart de BatClaude: avisa de actualizaciones del preset pendientes en este repo.
// Contrato: exit 0 siempre; no usa la red ni escribe nada. Sin ~/.batclaude/repos.json no dice nada.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STALE_MS = 3 * 24 * 60 * 60 * 1000;
const COMMAND = 'npx @davidgarciai554/batclaude@latest update';

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
const find = (list, root) => (Array.isArray(list) ? list.find((r) => typeof r?.path === 'string' && samePath(r.path, root)) : undefined);

function older(a, b) {
  const [x, y] = [a, b].map((v) => /^(\d+)\.(\d+)\.(\d+)$/.exec(v ?? '')?.slice(1).map(Number));
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] < y[i];
}

// En un worktree, el repo registrado es el checkout principal.
function mainCheckout(dir) {
  const git = spawnSync('git', ['-C', dir, 'rev-parse', '--git-common-dir'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  const common = git.status === 0 ? path.resolve(dir, git.stdout.trim()) : null;
  return realpathSync.native(common && path.basename(common) === '.git' ? path.dirname(common) : dir);
}

function notices(project, home) {
  const list = readJson(path.join(home, 'repos.json'));
  const state = readJson(path.join(project, '.claude', '.batclaude-state.json'));
  if (!list) return [];
  const root = mainCheckout(project);
  const repo = find(list.repos, root);
  if (!repo) return state ? [`este repo no recibe actualizaciones. Regístralo con «${COMMAND} --register», o añade --ignore para no volver a verlo.`] : [];
  if (repo.mode === 'ignorado') return [];

  const status = readJson(path.join(home, 'estado.json')) ?? {};
  const entry = find(status.repos, root) ?? {};
  const out = [];
  const lastRun = Date.parse(status.lastRun);
  if (Number.isNaN(lastRun)) {
    out.push('no consta ninguna ejecución de la tarea diaria de actualización. Revisa que esté creada (README de BatClaude, «Tarea diaria en Windows»).');
  } else if (Date.now() - lastRun > STALE_MS) {
    out.push(`las actualizaciones no se ejecutan desde el ${String(status.lastRun).slice(0, 10)}. Revisa la tarea programada y el acceso a GitHub Packages.`);
  }
  if (entry.result === 'pr-abierto') out.push(`hay un PR de actualización por fusionar: ${entry.pr}`);
  if (entry.result === 'omitido' || entry.result === 'error') out.push(`no se pudo actualizar (${entry.result}): ${entry.reason}`);
  for (const plugin of Array.isArray(status.plugins) ? status.plugins : []) {
    if (plugin?.result === 'omitido' || plugin?.result === 'error') out.push(`no se pudo actualizar el plugin ${plugin.id}: ${plugin.reason}`);
  }
  if (state && older(state.version, entry.version)) {
    out.push(`la ${entry.version} ya está fusionada, pero esta carpeta tiene la ${state.version}: falta traer ${repo.base ?? 'los cambios'}.`);
  }
  if (Array.isArray(entry.conflicts) && entry.conflicts.length > 0) {
    out.push(`archivos con cambios tuyos por integrar: ${entry.conflicts.map((c) => c.path).join(', ')}. Al terminar: «${COMMAND} --resolved <ruta>».`);
  }
  return out;
}

try {
  const home = process.env.BATCLAUDE_HOME || path.join(os.homedir(), '.batclaude');
  const found = notices(process.env.CLAUDE_PROJECT_DIR || process.cwd(), home);
  if (found.length > 0) process.stdout.write(JSON.stringify({ systemMessage: found.map((text) => `BatClaude: ${text}`).join('\n') }));
} catch { /* un aviso nunca debe impedir abrir la sesión */ }
