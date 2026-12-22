#!/usr/bin/env node
// Hook PreToolUse (Edit|Write|NotebookEdit) de BatClaude: con `claude.mode equipo`, deniega escribir en el checkout compartido.
// Sin ese ajuste no actúa: por defecto se trabaja en la carpeta de siempre.
// Contrato: exit 0 = permitir; exit 2 = denegar (motivo en stderr). Falla cerrado ante cualquier error interno.
// Límite conocido: no ve escrituras hechas con Bash o PowerShell.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

function deny(reason) {
  process.stderr.write(`BatClaude bloqueó la escritura: ${reason}\n`);
  process.exit(2);
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', reject);
  });
}

function git(dir, ...args) {
  return spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
}

// Directorio existente más cercano a la ruta destino (el archivo puede no existir aún).
function nearestExistingDir(target) {
  let cursor = target;
  while (!existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) return cursor;
    cursor = parent;
  }
  return statSync(cursor).isDirectory() ? cursor : path.dirname(cursor);
}

async function main() {
  let input;
  try { input = JSON.parse(await readStdin()); } catch { deny('entrada del hook no válida (JSON).'); }
  const raw = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path;
  if (typeof raw !== 'string' || !raw) deny('entrada del hook sin ruta de destino.');
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const dir = nearestExistingDir(path.resolve(cwd, raw));

  const dirs = git(dir, 'rev-parse', '--absolute-git-dir', '--git-common-dir');
  if (dirs.status !== 0) {
    if (/not a git repository/i.test(dirs.stderr)) process.exit(0);
    deny(`no se pudo inspeccionar el repositorio (${dirs.stderr.trim()}).`);
  }
  const mode = git(dir, 'config', '--get', 'claude.mode');
  if (mode.status !== 0 && mode.status !== 1) deny(`no se pudo leer claude.mode (${mode.stderr.trim()}).`);
  if (mode.stdout.trim() !== 'equipo') process.exit(0);

  const [gitDir, commonRaw] = dirs.stdout.trim().split(/\r?\n/);
  const commonDir = path.resolve(dir, commonRaw);
  if (path.resolve(gitDir) !== commonDir) process.exit(0);
  deny('modo equipo: no se edita en el checkout compartido. Trabaja en un worktree (`EnterWorktree` o `claude -w <tarea>`) o desactiva el modo con `git config --unset claude.mode`.');
}

main().catch((error) => deny(`error interno del hook (${error?.message ?? error}); se deniega por seguridad.`));
