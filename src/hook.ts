import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { resolveLang, t, type Lang } from './i18n/index.ts';
import { ERROR_KINDS, listErrors, type ErrorKind, type ErrorRecord } from './store/error-records.ts';
import { checkFormat, formatWarning } from './store/format.ts';
import { initHome, isInitialized } from './store/init.ts';
import { hasHistoryFor, isCreationEntry, parseEntries } from './store/history.ts';
import { hasFreeLogFor } from './store/log.ts';
import { extractOrders, extractRegisterOrder, extractWebOrder, isAutomatedTurn, isBareApproval, ORDER_TTL_MS, recordOrders, recordRegisterOrder, recordWebOrder } from './store/mentions.ts';
import { getHome, isWithin } from './store/paths.ts';
import { isDeclined } from './store/register.ts';
import { reviewedSince } from './store/review.ts';
import { matchProject, findRepoRoot, rootKey } from './store/resolve.ts';
import { listTasks, readTask, type Task } from './store/tasks.ts';
import { flatten, neutralize } from './store/text.ts';
import { localDay } from './store/time.ts';
import { isStatus } from './store/transitions.ts';
import { collectUsage } from './store/usage.ts';

export const HOOK_EVENTS = ['session-start', 'prompt', 'pre-tool', 'post-tool-failure', 'stop', 'session-end'] as const;
export type HookEvent = (typeof HOOK_EVENTS)[number];

export interface HookIo {
  stdin: () => string;
  out: (text: string) => void;
}

const MAX_CONTEXT = 4000;
const MAX_TITLE = 80;
const MAX_HISTORY_BLOCK = 1200;
const HISTORY_TASKS = 2;
const MAX_ERRORS_BLOCK = 600;
const ERRORS_SHOWN = 5;

/** userConfig defaults declared by the plugin itself (CLAUDE_PLUGIN_ROOT/.claude-plugin/plugin.json). */
function manifestDefaults(env: NodeJS.ProcessEnv): { home?: string; language?: string } {
  if (!env.CLAUDE_PLUGIN_ROOT) return {};
  try {
    const manifest = JSON.parse(readFileSync(join(env.CLAUDE_PLUGIN_ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
    const value = (key: string) => {
      const v = manifest?.userConfig?.[key]?.default;
      return typeof v === 'string' ? v : undefined;
    };
    return { home: value('home'), language: value('language') };
  } catch {
    return {};
  }
}

/**
 * Plugin options reach command hooks as CLAUDE_PLUGIN_OPTION_<KEY> only once the person saved them;
 * unsaved options are neither exported nor substituted in hook args (verified in a real session),
 * so the manifest defaults are the last fallback, matching what .mcp.json receives.
 * WAYFINDER_* wins when set explicitly (tests, manual use). Empty or unexpanded values are ignored.
 */
export function hookEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const pick = (...values: Array<string | undefined>) => values.find((v) => v !== undefined && v.trim() !== '' && !v.includes('${'));
  const defaults = manifestDefaults(env);
  return {
    ...env,
    WAYFINDER_HOME: pick(env.WAYFINDER_HOME, env.CLAUDE_PLUGIN_OPTION_HOME, defaults.home),
    WAYFINDER_LANG: pick(env.WAYFINDER_LANG, env.CLAUDE_PLUGIN_OPTION_LANGUAGE, defaults.language),
  };
}


function consumerDir(input: Record<string, unknown>, env: NodeJS.ProcessEnv): string {
  return env.CLAUDE_PROJECT_DIR?.trim() || (typeof input.cwd === 'string' ? input.cwd : '');
}

function projectFor(home: string, input: Record<string, unknown>, env: NodeJS.ProcessEnv) {
  const dir = consumerDir(input, env);
  if (!dir) return null;
  const root = findRepoRoot(dir) ?? resolve(dir);
  return matchProject(home, root);
}

/**
 * Ask only in a git repository with an identifiable root that the person has not declined. With no
 * data folder yet (fresh install) nothing can be declined, so it asks; a folder outside git is silent.
 */
function shouldAskRegistration(home: string, input: Record<string, unknown>, env: NodeJS.ProcessEnv): boolean {
  const dir = consumerDir(input, env);
  const root = dir ? findRepoRoot(dir) : null;
  if (!root) return false;
  return !(isInitialized(home) && isDeclined(home, root));
}

/**
 * In an unregistered repository, the person's own «registra este proyecto» is recorded as a
 * register order for wf_project register. The data folder is created only then (the order lives in
 * its `.state/`); a message without the order writes nothing, or clears an earlier order.
 */
function recordRegistration(home: string, lang: Lang, input: Record<string, unknown>, env: NodeJS.ProcessEnv, nowMs: number): void {
  const root = consumerRoot(input, env);
  if (!root) return;
  const ordered = extractRegisterOrder(typeof input.prompt === 'string' ? input.prompt : '');
  if (!ordered && !isInitialized(home)) return;
  if (ordered) initHome(home, { lang });
  recordRegisterOrder(home, rootKey(root), ordered, nowMs);
}

/**
 * «abre Wayfinder», in any repository (registered or not): wf_web starts the board only with this
 * order from the person's own message. Same storage rules as the register order.
 */
function recordWebOpening(home: string, lang: Lang, input: Record<string, unknown>, env: NodeJS.ProcessEnv, nowMs: number): void {
  const root = consumerRoot(input, env);
  if (!root) return;
  const ordered = extractWebOrder(typeof input.prompt === 'string' ? input.prompt : '');
  if (!ordered && !isInitialized(home)) return;
  if (ordered) initHome(home, { lang });
  recordWebOrder(home, rootKey(root), ordered, nowMs);
}

/** Same root as wf_project and wf_web: the git root, or the folder itself outside git. */
function consumerRoot(input: Record<string, unknown>, env: NodeJS.ProcessEnv): string | null {
  const dir = consumerDir(input, env);
  return dir ? (findRepoRoot(dir) ?? resolve(dir)) : null;
}

/**
 * Metadata plus the recent history of in-progress tasks; never descriptions: they may carry text from the web (prompt injection).
 * notice: the data-format notice (WAY-24), first so the truncation never drops it.
 */
export function sessionContext(lang: Lang, slug: string, tasks: Task[], errors: ErrorRecord[] = [], notice = ''): string {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => t(lang, key, vars);
  // WAY-13: a blocked task carries a fixed mark before its title. The reason is free text written
  // by Claude, so it stays out of this context: Claude reads it with wf_list or wf_get.
  const row = (x: Task) => `- ${x.id} [${x.status}] (${x.priority}) ${x.blocked ? `${tr('hook.session.blocked')} ` : ''}${flatten(x.title, MAX_TITLE)}`;
  const active = tasks.filter((x) => x.status === 'in-progress' || x.status === 'todo');
  const proposed = tasks.filter((x) => x.status === 'proposed');
  // WAY-24: written by a newer version. Only ID and status (it matches STATUS_RE): the title may not be approved.
  const unknown = tasks.filter((x) => !isStatus(x.status));
  const lines = [...(notice ? [notice, ''] : []), tr('hook.session.header', { slug }), `language: ${lang}`, tr('hook.session.skill')];
  lines.push('', tr('hook.session.active'), ...(active.length ? active.map(row) : [tr('hook.session.none')]));
  if (proposed.length) lines.push('', tr('hook.session.proposed'), ...proposed.map(row));
  if (unknown.length) lines.push('', tr('hook.session.unknownStatus'), ...unknown.map((x) => `- ${x.id} [${x.status}]`));
  let text = lines.join('\n');
  if (text.length > MAX_CONTEXT) {
    const note = `\n${tr('hook.session.truncated')}`;
    text = `${text.slice(0, MAX_CONTEXT - note.length)}${note}`;
  }
  // Recent history goes last and only while it fits: it never pushes the metadata out.
  const history = historyLines(tasks);
  if (history.length) {
    let block = `\n\n${tr('hook.session.history')}`;
    for (const row of history) {
      const next = `${block}\n${row}`;
      if (next.length > MAX_HISTORY_BLOCK || text.length + next.length > MAX_CONTEXT) break;
      block = next;
    }
    if (block.includes('\n- ')) text += block;
  }
  // Open errors go after the history, again only while they fit: ID, task, kind and title, never
  // their output or cause (free text that may come from tool output). The kind comes from a closed
  // list (unknown values read as unclassified), so it carries no free text.
  const open = errors.filter((e) => e.status === 'open').sort((a, b) => b.updated.localeCompare(a.updated));
  if (open.length) {
    const kindLabel = (kind: ErrorKind | null) => tr(kind ? `errorKind.${kind}` : 'errorKind.none');
    const counts = [...ERROR_KINDS, null]
      .map((kind) => [kindLabel(kind), open.filter((e) => e.kind === kind).length] as const)
      .filter(([, n]) => n > 0);
    const summary = `\n${tr('hook.session.errorsByKind', { kinds: counts.map(([label, n]) => `${label} ${n}`).join(', ') })}`;
    const build = (withSummary: boolean) => {
      let block = `\n\n${tr('hook.session.errors')}${withSummary ? summary : ''}`;
      let shown = 0;
      for (const e of open.slice(0, ERRORS_SHOWN)) {
        const kind = e.kind ? ` [${kindLabel(e.kind)}]` : '';
        const next = `${block}\n- ${e.id} (${e.task})${kind} ${neutralize(flatten(e.title, MAX_TITLE))}`;
        if (next.length > MAX_ERRORS_BLOCK || text.length + next.length > MAX_CONTEXT) break;
        block = next;
        shown++;
      }
      return { block, shown };
    };
    // The summary is dropped before any error line: the IDs are what Claude needs to look them up.
    const withSummary = build(true);
    const withoutSummary = build(false);
    let { block, shown } = withSummary.shown >= withoutSummary.shown ? withSummary : withoutSummary;
    const more = `\n${tr('hook.session.errorsMore', { count: open.length - shown })}`;
    if (shown < open.length && block.length + more.length <= MAX_ERRORS_BLOCK && text.length + block.length + more.length <= MAX_CONTEXT) block += more;
    if (shown > 0) text += block;
  }
  return text;
}

/**
 * The latest progress of up to two in-progress tasks, one line per entry. Entries are written
 * only through wf_log (the description cannot hold the history heading), but Claude may have
 * summarised untrusted content, so everything is flattened, defused and labelled as data.
 */
function historyLines(tasks: Task[]): string[] {
  const field = (text: string, label: string) => new RegExp(`^- ${label}: (.*)$`, 'm').exec(text)?.[1] ?? '';
  const line = (text: string, max: number) => flatten(neutralize(text.split('\n')[0] ?? ''), max);
  return tasks
    .filter((x) => x.status === 'in-progress')
    .map((task) => ({ task, entries: parseEntries(task.history).filter((e) => !isCreationEntry(e)) }))
    .filter((x) => x.entries.length > 0)
    .map((x) => ({ ...x, last: `${x.entries.at(-1)!.date} ${x.entries.at(-1)!.time}` }))
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, HISTORY_TASKS)
    .flatMap(({ task, entries }) => {
      const latest = entries.at(-1)!;
      const extra = [['next', field(latest.text, 'Next')], ['blockers', field(latest.text, 'Blockers')]]
        .filter(([, v]) => v)
        .map(([k, v]) => ` | ${k}: ${flatten(neutralize(v), 150)}`)
        .join('');
      const earlier = entries.slice(-3, -1).reverse().map((e) => `  ${e.date} ${e.time}: ${line(e.text, 100)}`);
      return [`- ${task.id} ${latest.date} ${latest.time}: ${line(latest.text, 200)}${extra}`, ...earlier];
    });
}

const COVERED_MCP_TOOL = /^mcp__.+__(navigate|preview_start|javascript_tool|browser_batch|run_in_terminal)$/;

/** The text a PreToolUse check can inspect: the shell command, or the whole input of a covered MCP tool (WAY-36). */
function inspectableText(input: Record<string, unknown>): string | null {
  const tool = String(input.tool_name ?? '');
  const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;
  if (tool === 'Bash' || tool === 'PowerShell') return typeof toolInput.command === 'string' ? toolInput.command : '';
  return COVERED_MCP_TOOL.test(tool) ? JSON.stringify(toolInput) : null;
}

/** Backslashes become slashes and runs of them collapse, so JSON-escaped Windows paths compare like plain ones. */
const normalizeSlashes = (s: string) => s.replace(/[\\/]+/g, '/').toLowerCase();

/** Codex apply_patch (WAY-7): the files named by the patch headers, as in `*** Update File: src/a.ts`. */
function patchTargets(patch: string): string[] {
  return [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map((m) => m[1]!.trim());
}

function denyReason(home: string, input: Record<string, unknown>): string | null {
  const tool = String(input.tool_name ?? '');
  const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;
  if (tool === 'apply_patch') {
    const patch = typeof toolInput.command === 'string' ? toolInput.command : '';
    return patchTargets(patch).find((target) => isWithin(home, resolve(String(input.cwd ?? '.'), target))) ?? null;
  }
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') {
    const target = toolInput.file_path ?? toolInput.notebook_path;
    if (typeof target === 'string' && target && isWithin(home, resolve(String(input.cwd ?? '.'), target))) return target;
    return null;
  }
  const shell = tool === 'Bash' || tool === 'PowerShell';
  const text = inspectableText(input);
  // Browser tools are left out: URLs naming `.wayfinder` would be false positives.
  if (text === null || !(shell || tool.endsWith('__run_in_terminal'))) return null;
  const cwd = shell && typeof input.cwd === 'string' ? input.cwd : '';
  if (cwd && isWithin(home, cwd)) return cwd;
  const cmd = normalizeSlashes(text);
  const homeNorm = normalizeSlashes(resolve(home)).replace(/\/+$/, '');
  const msysHome = homeNorm.replace(/^([a-z]):/, '/$1'); // Git Bash spelling: /c/Users/...
  // Heuristic (documented as best effort): variables, relative paths or aliases can evade it.
  if (cmd.includes(homeNorm) || cmd.includes(msysHome) || cmd.includes('wayfinder_home') || /(^|[\s/~"'`=:(])\.wayfinder(?=$|[\s/"'`);])/.test(cmd)) return text;
  return null;
}

/**
 * SEC-1: a command or covered MCP tool that asks the local web for the links with the key
 * (`/api/share`), forges the browser headers that endpoint requires, or carries the key itself in
 * `k=` (WAY-36). Heuristic, like denyReason: it raises the bar against an agent steered by untrusted
 * text; it cannot stop one determined to obfuscate the call.
 */
function asksForWebKey(input: Record<string, unknown>): boolean {
  const text = inspectableText(input);
  if (text === null) return false;
  const cmd = normalizeSlashes(text);
  return cmd.includes('/api/share') || cmd.includes('sec-fetch-') || /[?&]k=[0-9a-f]{6}\.[0-9a-f]{48}/i.test(text);
}

const MAX_COMMAND = 2000;
/**
 * WAY-17: build, test and analysis commands, matched at the start of each segment of the command.
 * A closed list on purpose (plan 2026-11-13, D3): widen it when a real case is missed. No nested
 * quantifiers, and the command is cut to MAX_COMMAND first.
 */
const BUILD_COMMANDS: readonly RegExp[] = [
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|typecheck|lint|check)(?:[:-][\w:.-]*)?(?=\s|$)/,
  /^(?:npm|pnpm|yarn|bun)\s+t(?=\s|$)/,
  /^npx\s+(?:tsc|vitest|jest|eslint|playwright\s+test)(?=\s|$)/,
  /^(?:tsc|vitest|jest|pytest|make)(?=\s|$)/,
  /^playwright\s+test(?=\s|$)/,
  /^cargo\s+(?:build|test|check|clippy)(?=\s|$)/,
  /^go\s+(?:build|test|vet)(?=\s|$)/,
  /^dotnet\s+(?:build|test)(?=\s|$)/,
];
const ENV_PREFIX = /^[A-Za-z_]\w*=\S*\s+/;

export function isBuildOrTestCommand(command: string): boolean {
  return command
    .slice(0, MAX_COMMAND)
    .split(/&&|\|\||[;|\n]/)
    .some((part) => {
      let segment = part.trim();
      // `CI=1 npm test`: leading variable assignments, removed one at a time.
      while (ENV_PREFIX.test(segment)) segment = segment.replace(ENV_PREFIX, '');
      if (/^node\s/.test(segment) && /\s--test(?=\s|$)/.test(segment)) return true;
      return BUILD_COMMANDS.some((re) => re.test(segment));
    });
}

/**
 * A reminder only when a build or test command exited with a non-zero code (PostToolUseFailure
 * puts "Exit code N" on the first line of `error`). The text is fixed: nothing from the command
 * or its output reaches Claude's context.
 */
function failureReminder(input: Record<string, unknown>): boolean {
  const tool = input.tool_name;
  if (tool !== 'Bash' && tool !== 'PowerShell') return false;
  if (input.is_interrupt === true) return false;
  const error = typeof input.error === 'string' ? input.error : '';
  const code = /^Exit code (\d+)/.exec(error.split('\n')[0] ?? '');
  if (!code || Number(code[1]) === 0) return false;
  const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;
  return typeof toolInput.command === 'string' && isBuildOrTestCommand(toolInput.command);
}

/** Fixed text only: nothing from the message reaches Claude's context. */
function promptNotice(io: HookIo, lang: Lang, key: 'hook.prompt.automatedOrder' | 'hook.prompt.bareApprovalAmbiguous'): void {
  io.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: t(lang, key) } }));
}

/** Token usage (plan 2026-12-15): its own try, so a failure never changes what the hook answers. */
function recordUsage(home: string, project: { slug: string; idPrefix: string }, input: Record<string, unknown>, now: () => number): void {
  try {
    collectUsage(home, project, input, () => new Date(now()));
  } catch {
    // Unreadable transcript, a newer data format (withLock refuses) or a busy lock: nothing is counted this time.
  }
}

/** Hooks never break the session: any failure exits 0 without output. */
export function runHook(event: string, io: HookIo, baseEnv: NodeJS.ProcessEnv = process.env, now: () => number = Date.now): number {
  try {
    const env = hookEnv(baseEnv);
    const home = getHome(env);
    const lang = resolveLang(env);
    let input: Record<string, unknown> = {};
    try {
      const raw = io.stdin();
      input = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      input = {};
    }

    if (event === 'pre-tool') {
      const reason = denyReason(home, input) !== null ? 'hook.preTool.denied' : asksForWebKey(input) ? 'hook.preTool.deniedKey' : null;
      if (reason) {
        io.out(JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: t(lang, reason),
          },
        }));
      }
      return 0;
    }

    // WAY-24: read on every session start, never cached. Fixed text plus the validated integers only.
    const warning = event === 'session-start' ? formatWarning(home) : null;
    const notice = warning ? t(lang, 'hook.session.formatNotice', { message: t(lang, warning.key, warning.vars) }) : '';

    const project = projectFor(home, input, env);
    if (!project) {
      if (event === 'session-start' && shouldAskRegistration(home, input, env)) {
        // Fixed text: nothing from the repository (folder name, remote) reaches the context.
        const ask = `${notice ? `${notice}\n\n` : ''}${t(lang, 'hook.session.askRegister')}\nlanguage: ${lang}`;
        io.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: ask } }));
      }
      if (event === 'prompt') {
        const prompt = typeof input.prompt === 'string' ? input.prompt : '';
        if (isAutomatedTurn(prompt)) {
          if (extractRegisterOrder(prompt) || extractWebOrder(prompt)) promptNotice(io, lang, 'hook.prompt.automatedOrder');
          return 0;
        }
        recordRegistration(home, lang, input, env, now());
        recordWebOpening(home, lang, input, env, now());
      }
      return 0;
    }

    if (event === 'post-tool-failure') {
      // Only reminds: it creates nothing and never blocks (plan 2026-11-13, WAY-17).
      if (failureReminder(input)) {
        io.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUseFailure', additionalContext: t(lang, 'hook.postToolFailure.reminder') } }));
      }
      return 0;
    }
    if (event === 'session-start') {
      const { tasks } = listTasks(home, project.slug);
      let errors: ErrorRecord[] = [];
      try {
        errors = listErrors(home, project.slug).errors;
      } catch {
        // An unreadable errors folder must not hide the tasks.
      }
      io.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: sessionContext(lang, project.slug, tasks, errors, notice) } }));
      return 0;
    }
    if (event === 'prompt') {
      const prompt = typeof input.prompt === 'string' ? input.prompt : '';
      // WAY-33: an automated turn neither gives nor clears orders; Claude is told why it does not count.
      if (isAutomatedTurn(prompt)) {
        if (extractOrders(prompt, project.idPrefix).length > 0 || isBareApproval(prompt) || extractWebOrder(prompt)) promptNotice(io, lang, 'hook.prompt.automatedOrder');
        return 0;
      }
      let ids = extractOrders(prompt, project.idPrefix);
      const bare = ids.length === 0 && isBareApproval(prompt);
      if (bare) {
        // Plan v2, D10: the one proposal Claude presented with wf_review in the last 15 minutes.
        const reviewed = reviewedSince(home, project.slug, now() - ORDER_TTL_MS).filter((id) => {
          try {
            return readTask(home, project.slug, id).status === 'proposed';
          } catch {
            return false;
          }
        });
        if (reviewed.length === 1) ids = reviewed;
        else promptNotice(io, lang, 'hook.prompt.bareApprovalAmbiguous');
      }
      // Every message replaces the previous orders, so only the latest message counts.
      recordOrders(home, project.slug, ids, now(), bare && ids.length > 0);
      recordWebOpening(home, lang, input, env, now());
      return 0;
    }
    if (event === 'session-end') {
      recordUsage(home, project, input, now);
      return 0;
    }
    if (event === 'stop') {
      recordUsage(home, project, input, now);
      if (input.stop_hook_active === true) return 0;
      // Data from a newer format is read only (WAY-24): wf_log cannot record anything, so asking for it would only loop.
      if (checkFormat(home).state === 'newer') return 0;
      // Without the transcript the hook cannot tell which task was worked on: progress on any
      // in-progress task, or a free log entry for minor work, is enough.
      const inProgress = listTasks(home, project.slug).tasks.filter((x) => x.status === 'in-progress');
      const day = localDay(new Date(now()));
      const recorded = inProgress.some((x) => hasHistoryFor(x.history, day)) || hasFreeLogFor(home, project.slug, day);
      if (inProgress.length > 0 && !recorded) {
        io.out(JSON.stringify({ decision: 'block', reason: t(lang, 'hook.stop.reason') }));
      }
      return 0;
    }
    return 0;
  } catch {
    return 0;
  }
}

export function readStdin(): string {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}
