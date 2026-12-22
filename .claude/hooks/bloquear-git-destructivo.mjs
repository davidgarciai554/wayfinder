#!/usr/bin/env node
// Hook PreToolUse (Bash|PowerShell) de BatClaude: deniega forzados y comandos destructivos de Git.
// Contrato: exit 0 = permitir; exit 2 = denegar (el motivo va a stderr). Falla cerrado ante cualquier error interno.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const PROTECTED = new Set(['main', 'master']);

function deny(reason) {
  process.stderr.write(`BatClaude bloqueó el comando: ${reason}\n`);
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

// Elimina los cuerpos de heredoc para que su texto no se interprete como comandos.
function stripHeredocs(command) {
  const lines = command.split(/\r?\n/);
  const out = [];
  let terminator = null;
  for (const line of lines) {
    if (terminator !== null) {
      if (line.trim() === terminator) terminator = null;
      continue;
    }
    out.push(line);
    const match = line.match(/<<-?\s*(['"]?)([A-Za-z_][\w-]*)\1/);
    if (match) terminator = match[2];
  }
  return out.join('\n');
}

// Divide en segmentos por separadores fuera de comillas (; & | && || salto de línea) y tokeniza cada uno.
function segments(command) {
  const result = [];
  let tokens = [];
  let current = '';
  let hasToken = false;
  let quote = null;
  const pushToken = () => { if (hasToken) tokens.push(current); current = ''; hasToken = false; };
  const pushSegment = () => { pushToken(); if (tokens.length) result.push(tokens); tokens = []; };
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    // La barra invertida solo escapa caracteres especiales; así se conservan las rutas de Windows (C:\dir).
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && '"\\$`'.includes(command[i + 1] ?? '')) { current += command[i + 1]; i += 1; }
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; hasToken = true; continue; }
    if (ch === '\\' && ' "\'\\;&|$`'.includes(command[i + 1] ?? '\n')) { current += command[i + 1]; hasToken = true; i += 1; continue; }
    if (ch === ';' || ch === '&' || ch === '|' || ch === '\n') { pushSegment(); continue; }
    if (/\s/.test(ch)) { pushToken(); continue; }
    current += ch;
    hasToken = true;
  }
  pushSegment();
  return result;
}

const base = (token) => path.basename(token).toLowerCase().replace(/\.exe$/, '');

function currentBranch(dir) {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

const shortCluster = (arg) => /^-[A-Za-z]+$/.test(arg);
const hasShort = (args, letter) => args.some((a) => shortCluster(a) && a.slice(1).includes(letter));
const has = (args, ...names) => args.some((a) => names.some((n) => a === n || a.startsWith(`${n}=`)));
const stripRef = (ref) => ref.replace(/^refs\/heads\//, '');

function checkPush(args, dir) {
  if (has(args, '--force', '--force-with-lease', '--force-if-includes', '--mirror') || hasShort(args, 'f')) {
    deny('push forzado. Usa un push normal; si se rechaza, actualiza con `git merge origin/<base>` y vuelve a intentarlo.');
  }
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '-o' || a === '--push-option' || a === '--repo' || a === '--receive-pack' || a === '--exec') { i += 1; continue; }
    if (a.startsWith('-')) continue;
    positional.push(a);
  }
  const refspecs = positional.slice(1);
  if (refspecs.some((r) => r.startsWith('+'))) deny('refspec con `+` (forzado). Usa un push normal de tu rama.');
  const destinations = refspecs.map((r) => stripRef(r.includes(':') ? r.split(':').pop() : r));
  const needsCurrent = refspecs.length === 0 || destinations.includes('HEAD');
  if (needsCurrent) {
    const branch = currentBranch(dir);
    if (branch === null) deny('no se pudo determinar la rama actual para validar el push.');
    destinations.push(branch);
  }
  const target = destinations.find((d) => PROTECTED.has(d));
  if (target) deny(`push a \`${target}\`. Publica tu rama de tarea y abre un PR.`);
}

function checkGit(args, dir) {
  let i = 0;
  let effectiveDir = dir;
  while (i < args.length && args[i].startsWith('-')) {
    const a = args[i];
    if (a === '-C') { effectiveDir = path.resolve(effectiveDir, args[i + 1] ?? '.'); i += 2; continue; }
    if (a === '-c' || a === '--git-dir' || a === '--work-tree' || a === '--namespace') { i += 2; continue; }
    i += 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (!sub) return;
  if (has(rest, '--no-verify')) deny('`--no-verify` salta los hooks del repositorio. Corrige lo que falle.');
  switch (sub) {
    case 'push':
      checkPush(rest, effectiveDir);
      break;
    case 'commit':
      if (hasShort(rest, 'n')) deny('`git commit -n` equivale a `--no-verify`.');
      break;
    case 'reset':
      if (has(rest, '--hard')) deny('`git reset --hard` descarta cambios. Usa `git stash` o una rama nueva.');
      break;
    case 'branch':
      if (hasShort(rest, 'D') || (has(rest, '--delete', '-d') && (has(rest, '--force') || hasShort(rest, 'f')))) {
        deny('borrado forzado de rama. Usa `git branch -d`, que solo borra ramas fusionadas.');
      }
      break;
    case 'clean':
      if (has(rest, '--force') || hasShort(rest, 'f')) deny('`git clean -f` borra archivos sin seguimiento. Revisa antes con `git clean -n`.');
      break;
    case 'checkout':
      if (rest.includes('--') || rest.includes('.') || has(rest, '--force') || hasShort(rest, 'f')) {
        deny('`git checkout` sobre rutas descarta cambios. Usa `git stash` si necesitas apartarlos.');
      }
      break;
    case 'restore':
      if (!has(rest, '--staged', '-S') || has(rest, '--worktree') || hasShort(rest, 'W')) {
        deny('`git restore` sobre el árbol de trabajo descarta cambios. Usa `git restore --staged` para quitar del índice.');
      }
      break;
    default:
      break;
  }
}

function checkGh(args) {
  const words = args.filter((a) => !a.startsWith('-'));
  if (words[0] === 'pr' && words[1] === 'merge') deny('`gh pr merge`: el merge del PR lo decide el usuario.');
}

async function main() {
  const raw = await readStdin();
  let input;
  try { input = JSON.parse(raw); } catch { deny('entrada del hook no válida (JSON).'); }
  const command = input?.tool_input?.command;
  if (typeof command !== 'string') deny('entrada del hook sin `tool_input.command`.');
  if (!/\b(git|gh)(\.exe)?\b/i.test(command)) process.exit(0);

  let dir = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  for (const tokens of segments(stripHeredocs(command))) {
    const start = tokens.findIndex((t) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(t) && t !== 'sudo' && t !== 'command');
    if (start === -1) continue;
    const name = base(tokens[start]);
    const args = tokens.slice(start + 1);
    if (['cd', 'pushd', 'set-location', 'sl', 'chdir'].includes(name)) {
      const target = args.find((a) => !a.startsWith('-'));
      if (target) dir = path.resolve(dir, target);
    } else if (name === 'git') {
      checkGit(args, dir);
    } else if (name === 'gh') {
      checkGh(args);
    }
  }
  process.exit(0);
}

main().catch((error) => deny(`error interno del hook (${error?.message ?? error}); se deniega por seguridad.`));
