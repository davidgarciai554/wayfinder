// Wayfinder web board. Design: docs/design/DESIGN.md.
// Everything that comes from data is written with textContent; only Markdown rendered and
// sanitised by the server (markdown-it, html: false) is inserted as HTML.
// Writes (create, approve, discard) need the per-start key cookie, set by opening the link with
// the key (on this PC the page offers it; `serve` also prints it). Outside this PC every request
// needs that cookie.

const DONE_LIMIT = 10;
const LOG_PAGE = 7;
const STATUS_ORDER = ['proposed', 'todo', 'in-progress', 'done'];
/** WAY-24: any other status was written by a newer version; it is shown as text, never as a class. */
const KNOWN_STATUSES = [...STATUS_ORDER, 'discarded'];
const isKnownStatus = (status) => KNOWN_STATUSES.includes(status);

let messages = {};
let lang = 'es';
let projects = [];
let view = null; // { slug, page, id }
let showAllDone = false;
let logShown = LOG_PAGE;
let refreshTimer;
let pendingChanges = 0;
let returnFocusTo = null;
/** The project picker started this navigation: focus stays on it, so the arrows keep walking the list. */
let fromPicker = false;
/** This browser holds the key (/api/session). */
let keyCanWrite = false;
/** WAY-24: the data folder is from a newer format, so it is read only whatever the key. */
let dataNewer = false;
let canWrite = false;
/** canWrite changed since the last render: the board cannot be kept as it is. */
let writeModeChanged = false;
/** Links with the key, only when this page is served on this PC (loopback): { local, remote }. */
let share = null;
let lastOwnWrite = 0;
let flashTimer;

const $ = (id) => document.getElementById(id);
const main = $('main');

function t(key, vars = {}) {
  const template = messages[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
  return node;
}

function readPref(key, fallback) {
  try {
    const v = localStorage.getItem(`wayfinder.${key}`);
    return v === null ? fallback : v === 'true';
  } catch {
    return fallback;
  }
}
/** A text preference; null when missing or when storage is unavailable. */
function readTextPref(key) {
  try {
    return localStorage.getItem(`wayfinder.${key}`);
  } catch {
    return null;
  }
}

function writePref(key, value) {
  try {
    localStorage.setItem(`wayfinder.${key}`, String(value));
  } catch {
    // Storage may be unavailable (private mode); the preference simply is not kept.
  }
}

async function api(path) {
  let res;
  try {
    res = await fetch(path, { headers: { Accept: 'application/json' } });
  } catch {
    // No answer at all: the PC is off, on another network, or the Claude session closed the web.
    const error = new Error(t('web.disconnected'));
    error.status = 0;
    throw error;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 401: the key of this page is missing, expired or wrong (another device, a new session).
    // Reloading shows the server's access page, which says which one and what to do.
    if (res.status === 401 && body.reason) {
      location.reload();
      return new Promise(() => {});
    }
    const error = new Error(body.error || t('web.error'));
    error.status = res.status;
    throw error;
  }
  return body;
}

async function post(path, payload) {
  let res;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
  } catch {
    throw new Error(t('web.disconnected'));
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(body.error || t('web.error'));
    error.status = res.status;
    error.field = body.field;
    throw error;
  }
  lastOwnWrite = Date.now();
  return body;
}

/** Result message under the top bar. Successes stay 6 s (≥ 5 s); errors stay until the next one. */
function flash(message, kind = 'ok', warnings = []) {
  const box = $('flash');
  clearTimeout(flashTimer);
  const text = warnings.length ? t('web.withWarning', { message, warning: warnings.join(' ') }) : message;
  box.dataset.kind = warnings.length ? 'warn' : kind;
  box.textContent = text;
  if (kind === 'ok' && !warnings.length) flashTimer = setTimeout(() => { box.textContent = ''; }, 6000);
}

// ---------- dates ----------
function parseDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
function relative(iso) {
  const d = parseDate(iso);
  if (!d) return '';
  const minutes = Math.round((Date.now() - d.getTime()) / 60000);
  if (minutes < 1) return t('web.time.now');
  if (minutes < 60) return t('web.time.minutes', { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('web.time.hours', { n: hours });
  const days = Math.round(hours / 24);
  if (days === 1) return t('web.time.yesterday');
  return t('web.time.days', { n: days });
}
function exact(iso) {
  const d = parseDate(iso);
  if (!d) return iso || '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function timeEl(iso) {
  return el('time', { datetime: iso, title: exact(iso), text: relative(iso) });
}

// ---------- routing ----------
const PAGES = ['board', 'task', 'log', 'errors', 'usage', 'assets', 'project'];
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [slug, page = 'board', id, sub] = parts;
  // sub: the history entry of a task (#/slug/task/WF-1/3), reached from the log.
  const entry = page === 'task' && /^[1-9]\d{0,5}$/.test(sub ?? '') ? Number(sub) : null;
  return { slug: slug || null, page: PAGES.includes(page) ? page : 'board', id: id || null, entry };
}
function href(slug, page = 'board', id) {
  return `#/${encodeURIComponent(slug)}/${page}${id ? `/${encodeURIComponent(id)}` : ''}`;
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------- chrome ----------
function renderChrome() {
  const picker = $('project-picker');
  const select = $('project-select');
  const tabs = $('tabs');
  const hasProject = Boolean(view.slug);
  picker.hidden = projects.length === 0;
  select.replaceChildren(...projects.map((p) => el('option', { value: p.slug, text: p.name, selected: p.slug === view.slug })));
  if (!hasProject) select.prepend(el('option', { value: '', text: t('web.chooseProject'), selected: true }));
  tabs.hidden = !hasProject;
  tabs.setAttribute('aria-label', t('web.views'));
  if (!hasProject) return;
  const current = view.page === 'task' ? 'board' : view.page;
  tabs.replaceChildren(
    ...['board', 'log', 'errors', 'usage', 'assets', 'project'].map((page) =>
      el('a', { href: href(view.slug, page), 'aria-current': page === current ? 'page' : null, text: t(`web.tab.${page}`) }),
    ),
  );
}

function setLive(text, state = 'online') {
  $('live-text').textContent = text;
  $('live-dot').dataset.state = state;
}

function statusLabel(status) {
  return isKnownStatus(status) ? t(`web.status.${status}`) : t('web.status.unknown', { status });
}

/** A status pill; an unknown status gets a neutral pill (DESIGN.md: in text, without colour). */
function statusPill(status) {
  return el('span', { class: isKnownStatus(status) ? `pill s-${status}` : 'pill', text: statusLabel(status) });
}

function loading() {
  main.replaceChildren(el('p', { class: 'status-text', role: 'status', text: t('web.loading') }));
}

function failure(error, retry) {
  main.replaceChildren(
    el('div', { class: 'notice', role: 'alert' },
      el('p', { text: error.message || t('web.error') }),
      el('button', { type: 'button', class: 'button', text: t('web.retry'), onclick: retry }),
    ),
  );
}

// ---------- board ----------
/** status: the real status, when task.status was blanked to hide its own tag (detail header). */
function tagsFor(task, status = task.status) {
  const tags = [];
  if (task.status === 'proposed') tags.push(el('span', { class: 'tag s-proposed', text: t('web.flag.unapproved') }));
  // WAY-24: the literal status, as text in a neutral tag ('' is the detail header, which has its own pill).
  if (task.status && !isKnownStatus(task.status)) tags.push(el('span', { class: 'tag', text: statusLabel(task.status) }));
  if (task.approvedVia === 'chat') tags.push(el('span', { class: 'tag f-chat', text: t('web.flag.chat') }));
  if (task.riskAcknowledged) {
    tags.push(el('span', { class: 'tag f-risk' }, warningIcon(), t('web.flag.risk')));
  }
  if (task.modifiedOutside) tags.push(el('span', { class: 'tag f-outside', text: t('web.flag.outside') }));
  // WAY-13: blocked by hand, with a reason shown next to it. Icon and text, never colour alone; it
  // goes before «Bloqueada por WAY-n» (a dependency), which keeps the neutral style.
  if (task.blocked) tags.push(el('span', { class: 'tag f-risk' }, lockIcon(), t('web.flag.blocked')));
  // WAY-15: only done frees a dependency; a missing task does not block. Text and icon, never colour alone.
  // A done or discarded task is no longer waiting for anything.
  const waiting = ['proposed', 'todo', 'in-progress'].includes(status);
  const blocking = waiting ? (task.dependsOn ?? []).filter((d) => d.status && d.status !== 'done') : [];
  if (blocking.length) {
    const text = blocking.length > 1
      ? t('web.flag.blockedByMore', { id: blocking[0].id, n: blocking.length - 1 })
      : t('web.flag.blockedBy', { id: blocking[0].id });
    tags.push(el('span', { class: 'tag f-outside' }, lockIcon(), text));
  }
  return tags;
}

function icon(size, paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) {
    svg.setAttribute(k, String(v));
  }
  for (const d of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
const warningIcon = () => icon(14, ['M12 3 2 21h20L12 3z', 'M12 10v5', 'M12 18h.01']);
const closeIcon = () => icon(18, ['M6 6l12 12', 'M18 6 6 18']);
const lockIcon = () => icon(14, ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z']);

/** The tasks this one depends on: a link with its status in text; a missing one is marked, without link. */
function dependencyList(task) {
  return el('ul', { class: 'dep-list' }, task.dependsOn.map((d) => d.status === null
    ? el('li', {}, el('span', { class: 'mono', text: d.id }), ` ${t('web.dependencyMissing')}`)
    : el('li', {},
        el('a', { href: href(view.slug, 'task', d.id), 'data-focus': `task:${d.id}` }, el('span', { class: 'mono', text: d.id }), ` · ${d.title}`),
        ' ', statusPill(d.status),
        d.status === 'discarded' ? el('span', { class: 'muted', text: ` ${t('web.dependencyDiscarded')}` }) : null)));
}

/** WAY-14: the task's labels as a named list of text chips (they match [a-z0-9-], set by Claude). */
function labelList(task) {
  if (!task.tags?.length) return null;
  return el('ul', { class: 'labels', 'aria-label': t('web.tags') }, task.tags.map((tag) => el('li', { class: 'tag t-label', text: tag })));
}

function card(task, selectedId) {
  const tags = tagsFor(task);
  return el('li', { class: 'card', 'data-status': task.status, 'aria-current': task.id === selectedId ? 'true' : null },
    el('div', { class: 'card-meta' },
      el('span', { text: `${task.id} · ${t(`web.priority.${task.priority}`)}` }),
      timeEl(task.updated),
    ),
    el('a', { class: 'card-title', href: href(view.slug, 'task', task.id), 'data-focus': `task:${task.id}`, text: task.title }),
    labelList(task),
    tags.length ? el('div', { class: 'tags' }, tags) : null,
    // WAY-13: the reason as plain text, cut to two lines by CSS; the detail shows it whole.
    task.blocked ? el('p', { class: 'card-reason', text: task.blocked }) : null,
    task.status === 'proposed' || task.reopensTo ? actions(task, 'card-actions') : null,
  );
}

// ---------- actions (increment 5) ----------
/** Approve (proposals), Discard (anything still open) and Reopen (done or discarded). Buttons are named with the title. */
function actions(task, className) {
  if (!canWrite) return null;
  const buttons = [];
  if (task.status === 'proposed') {
    buttons.push(el('button', {
      type: 'button', class: 'button button-small', 'data-focus': `approve:${task.id}`,
      'aria-label': t('web.approveLabel', { title: task.title }), text: t('web.approve'),
      onclick: (e) => approve(task, e.currentTarget),
    }));
  }
  if (['proposed', 'todo', 'in-progress'].includes(task.status)) {
    buttons.push(el('button', {
      type: 'button', class: 'button button-small button-danger-quiet', 'data-focus': `discard:${task.id}`,
      'aria-label': t('web.discardLabel', { title: task.title }), text: t('web.discard'),
      onclick: (e) => openDiscard(task, e.currentTarget),
    }));
  }
  if (task.reopensTo) {
    buttons.push(el('button', {
      type: 'button', class: 'button button-small', 'data-focus': `reopen:${task.id}`,
      'aria-label': t('web.reopenLabel', { title: task.title }), text: t('web.reopen'),
      onclick: (e) => openReopen(task, e.currentTarget),
    }));
  }
  return buttons.length ? el('div', { class: className }, buttons) : null;
}

const taskPath = (task, action) => `/api/projects/${encodeURIComponent(view.slug)}/tasks/${encodeURIComponent(task.id)}/${action}`;

async function approve(task, button) {
  button.disabled = true;
  try {
    const result = await post(taskPath(task, 'approve'), { expectedUpdated: task.updated });
    flash(t('web.approved', { id: task.id }), 'ok', result.warnings);
    await reload(view.page === 'task' ? 'task-title' : `task:${task.id}`);
  } catch (error) {
    button.disabled = false;
    flash(error.message, 'error');
    if (error.status === 409 || error.status === 404) await reload(null);
  }
}

// Discard: alertdialog with the consequence, initial focus on Cancel, Esc cancels.
let discarding = null; // { task, done }
function openDiscard(task, opener) {
  discarding = { task, done: false };
  $('discard-title').textContent = t('web.discardTitle', { title: task.title });
  $('discard-text').textContent = t('web.discardText', { id: task.id });
  $('discard-error').hidden = true;
  setBusy($('discard-confirm'), false, 'web.discard');
  $('discard-cancel').disabled = false;
  returnFocusTo = opener;
  $('discard-dialog').showModal();
  $('discard-cancel').focus();
}

async function confirmDiscard() {
  const { task } = discarding;
  const confirm = $('discard-confirm');
  setBusy(confirm, true, 'web.discarding');
  $('discard-cancel').disabled = true;
  try {
    const result = await post(taskPath(task, 'discard'), { expectedUpdated: task.updated });
    discarding.done = true;
    $('discard-dialog').close();
    flash(t('web.discarded', { id: task.id }), 'ok', result.warnings);
    if (view.page === 'task' && view.id === task.id) {
      await loadProjects();
      location.hash = href(view.slug); // the router renders the board and focuses its heading
    } else {
      await reload(`col-${task.status}`);
    }
  } catch (error) {
    setBusy(confirm, false, 'web.discard');
    $('discard-cancel').disabled = false;
    $('discard-error').textContent = error.message;
    $('discard-error').hidden = false;
    confirm.focus();
    if (error.status === 409 || error.status === 404) pendingChanges += 1;
  }
}

// Reopen (WAY-12): not destructive, so a plain dialog with the focus on the reason. The text says
// where the task goes back to; the server decides it again (reopensTo) and keeps the reason.
let reopening = null; // { task, done }
function openReopen(task, opener) {
  reopening = { task, done: false };
  $('reopen-title').textContent = t('web.reopenTitle', { title: task.title });
  $('reopen-text').textContent = t(`web.reopenText.${task.reopensTo}`, { id: task.id });
  $('reopen-error').hidden = true;
  $('reopen-note').value = '';
  setNoteError(null);
  setBusy($('reopen-confirm'), false, 'web.reopen');
  $('reopen-cancel').disabled = false;
  returnFocusTo = opener;
  $('reopen-dialog').showModal();
  $('reopen-note').focus();
}

function setNoteError(message) {
  $('reopen-note-error').textContent = message ?? '';
  $('reopen-note-error').hidden = !message;
  if (message) $('reopen-note').setAttribute('aria-invalid', 'true');
  else $('reopen-note').removeAttribute('aria-invalid');
}

async function submitReopen(event) {
  event.preventDefault();
  const { task } = reopening;
  const note = $('reopen-note').value.trim();
  $('reopen-error').hidden = true;
  if (!note) {
    setNoteError(t('web.reopenNoteRequired'));
    $('reopen-note').focus();
    return;
  }
  setNoteError(null);
  const confirm = $('reopen-confirm');
  setBusy(confirm, true, 'web.reopening');
  $('reopen-cancel').disabled = true;
  try {
    const result = await post(taskPath(task, 'reopen'), { expectedUpdated: task.updated, note });
    reopening.done = true;
    $('reopen-dialog').close();
    flash(t('web.reopened', { id: task.id, status: statusLabel(result.task.status) }), 'ok', result.warnings);
    await reload(view.page === 'task' && view.id === task.id ? 'task-title' : `col-${result.task.status}`);
  } catch (error) {
    // The reason stays in the field: a conflict or a rejected note never loses it.
    setBusy(confirm, false, 'web.reopen');
    $('reopen-cancel').disabled = false;
    if (error.field === 'note') {
      setNoteError(error.message);
      $('reopen-note').focus();
    } else {
      $('reopen-error').textContent = error.message;
      $('reopen-error').hidden = false;
      confirm.focus();
    }
    if (error.status === 409 || error.status === 404) pendingChanges += 1;
  }
}

function setBusy(button, busy, labelKey) {
  button.disabled = busy;
  button.textContent = t(labelKey);
}

// Create: dialog form. The draft survives closing the dialog and failed submits.
function openCreate(opener) {
  returnFocusTo = opener;
  $('create-dialog').showModal();
  $('create-name').focus();
}

const FIELDS = { title: 'create-name', body: 'create-body', priority: 'create-priority' };

function showErrors(errors) {
  const summary = $('create-errors');
  for (const [field, id] of Object.entries(FIELDS)) {
    const message = errors.find((e) => e.field === field)?.message;
    const input = $(id);
    const note = $(`${id}-error`);
    note.textContent = message ?? '';
    note.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
  if (errors.length === 0) {
    summary.hidden = true;
    summary.replaceChildren();
    return;
  }
  summary.replaceChildren(
    el('p', { text: t('web.form.errors') }),
    el('ul', {}, errors.map((e) => el('li', {}, e.field
      ? el('a', { href: `#${FIELDS[e.field]}`, text: e.message, onclick: (ev) => { ev.preventDefault(); $(FIELDS[e.field]).focus(); } })
      : e.message))),
  );
  summary.hidden = false;
  const first = errors.find((e) => e.field);
  (first ? $(FIELDS[first.field]) : summary).focus();
}

async function submitCreate(event) {
  event.preventDefault();
  const title = $('create-name').value;
  if (!title.trim()) return showErrors([{ field: 'title', message: t('web.form.titleRequired') }]);
  const submit = $('create-submit');
  setBusy(submit, true, 'web.form.creating');
  try {
    const result = await post(`/api/projects/${encodeURIComponent(view.slug)}/tasks`, {
      title, body: $('create-body').value, priority: $('create-priority').value,
    });
    showErrors([]);
    $('create-form').reset();
    returnFocusTo = null;
    $('create-dialog').close();
    flash(t('web.created', { id: result.task.id }), 'ok', result.warnings);
    await reload(`task:${result.task.id}`);
  } catch (error) {
    showErrors([{ field: error.field, message: error.message }]);
  } finally {
    setBusy(submit, false, 'web.form.create');
  }
}

/** Re-reads the data after a write and puts focus on `focusKey` (data-focus or element id). */
async function reload(focusKey) {
  try {
    await loadProjects();
  } catch {
    return;
  }
  await render({ keepFocus: true, focus: focusKey });
}

/** count: the column's total, which may be more than the cards shown (Done shows the 10 latest). */
function column(id, title, tasks, selectedId, extra, count = tasks.length) {
  const headingId = `col-${id}`;
  return el('section', { class: 'column', 'aria-labelledby': headingId, id: `column-${id}`, 'data-status': id },
    // Focusable from script (jump links, after a discard) so a refresh can restore that focus.
    el('h2', { id: headingId, tabindex: '-1', 'data-focus': headingId }, el('span', { text: title }), el('span', { class: 'count', text: String(count) })),
    el('ul', { class: 'cards' },
      tasks.length ? tasks.map((x) => card(x, selectedId)) : el('li', { class: 'none', text: t('web.none') }),
    ),
    extra,
  );
}

async function renderBoard() {
  const project = projects.find((p) => p.slug === view.slug);
  if (!project) return renderNotFound();
  const showDiscarded = readPref('showDiscarded', false);
  const data = await api(`/api/projects/${encodeURIComponent(view.slug)}/tasks`);
  // WAY-14: filter by one label. The choice is kept per project; a label no task has any more
  // (or a stored value that is not one of them) falls back to all.
  const labels = [...new Set(data.tasks.flatMap((x) => x.tags ?? []))].sort();
  const filterKey = `tagFilter.${view.slug}`;
  const stored = readTextPref(filterKey);
  const tagFilter = stored && labels.includes(stored) ? stored : '';
  const idNumber = (id) => Number(id.split('-')[1]) || 0;
  const setTagFilter = (value, focus) => { writePref(filterKey, value); render({ keepFocus: true, focus }); };
  // WAY-42: only the tasks ready to start (the server decides which), shown in the todo column.
  const readyOnly = readPref(`readyFilter.${view.slug}`, false);
  const setReadyOnly = (value) => { writePref(`readyFilter.${view.slug}`, value); render({ keepFocus: true, focus: 'ready-filter' }); };
  const clearFilters = () => { writePref(filterKey, ''); writePref(`readyFilter.${view.slug}`, false); render({ keepFocus: true, focus: 'ready-filter' }); };
  const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
  const byPriority = (a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) || idNumber(a.id) - idNumber(b.id);
  const tagged = tagFilter ? data.tasks.filter((x) => (x.tags ?? []).includes(tagFilter)) : data.tasks;
  const visible = readyOnly ? tagged.filter((x) => x.ready) : tagged;
  const byStatus = (s) => visible.filter((x) => x.status === s);
  // Most recent first; equal timestamps fall back to the higher ID (created later).
  const recentFirst = (a, b) => (b.updated || '').localeCompare(a.updated || '') || idNumber(b.id) - idNumber(a.id);
  const done = byStatus('done').sort(recentFirst);
  const doneShown = showAllDone ? done : done.slice(0, DONE_LIMIT);
  const selectedId = view.page === 'task' ? view.id : null;

  const columns = readyOnly ? [column('todo', t('web.column.todo'), byStatus('todo').sort(byPriority), selectedId)] : [
    column('proposed', t('web.column.proposed'), byStatus('proposed'), selectedId),
    column('todo', t('web.column.todo'), byStatus('todo'), selectedId),
    column('in-progress', t('web.column.in-progress'), byStatus('in-progress'), selectedId),
    column('done', t('web.column.done'), doneShown, selectedId,
      done.length > DONE_LIMIT && !showAllDone
        ? el('button', { type: 'button', class: 'button button-quiet', 'data-focus': 'show-all-done', text: t('web.showAllDone', { n: done.length }), onclick: () => { showAllDone = true; render({ keepFocus: true }); } })
        : null,
      done.length),
  ];
  if (showDiscarded && !readyOnly) columns.push(column('discarded', t('web.column.discarded'), byStatus('discarded').sort(recentFirst), selectedId));
  // WAY-24: a status written by a newer version gets no column of its own (that would be false):
  // they go together at the end, read only, each with its literal status as text.
  const others = readyOnly ? [] : visible.filter((x) => !isKnownStatus(x.status)).sort(recentFirst);

  // Jump links for the stacked (compact) layout. They move focus instead of changing the hash,
  // which belongs to the router.
  const jumpTo = (event, status) => {
    event.preventDefault();
    const heading = $(`col-${status}`);
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  };
  const totals = { proposed: byStatus('proposed').length, todo: byStatus('todo').length, 'in-progress': byStatus('in-progress').length, done: done.length };
  const jump = el('nav', { class: 'jump', 'aria-label': t('web.jumpTo') },
    STATUS_ORDER.filter((s) => !readyOnly || s === 'todo').map((s) => el('a', { href: `#column-${s}`, onclick: (e) => jumpTo(e, s), text: `${t(`web.column.${s}`)} (${totals[s]})` })),
  );

  const unreadable = data.unreadable.length
    ? el('div', { class: 'notice', role: 'note' },
        el('strong', { text: t('web.unreadable', { n: data.unreadable.length }) }),
        el('ul', {}, data.unreadable.map((u) => el('li', {}, el('span', { class: 'mono', text: u.file }), ` · ${u.reason}`))))
    : null;

  const toggle = el('label', { class: 'checkbox' },
    el('input', { type: 'checkbox', checked: showDiscarded, 'data-focus': 'toggle-discarded', onchange: (e) => { writePref('showDiscarded', e.target.checked); render({ keepFocus: true }); } }),
    t('web.showDiscarded'),
  );

  const readyToggle = el('label', { class: 'checkbox' },
    el('input', { type: 'checkbox', id: 'ready-filter', checked: readyOnly, 'data-focus': 'ready-filter', onchange: (e) => setReadyOnly(e.target.checked) }),
    t('web.readyFilter.label'),
  );

  // Native <select>: keyboard, focus and an accessible name without custom code.
  const filter = labels.length
    ? el('span', { class: 'field-inline' },
        // for/id rather than a wrapping label: the name stays «Etiqueta», without the selected option.
        el('label', { for: 'tag-filter', text: t('web.tagFilter.label') }),
        el('select', { id: 'tag-filter', 'data-focus': 'tag-filter', onchange: (e) => setTagFilter(e.target.value, 'tag-filter') },
          el('option', { value: '', text: t('web.tagFilter.all') }),
          labels.map((tag) => el('option', { value: tag, selected: tag === tagFilter, text: tag }))))
    : null;
  // The active filter is said in text, not only by the select: the columns show fewer tasks.
  // Hidden discarded tasks are not counted: the number matches what the columns can show.
  const shownCount = visible.filter((x) => (showDiscarded && !readyOnly) || x.status !== 'discarded').length;
  const filtering = tagFilter || readyOnly
    ? el('p', { class: 'info filter-note', role: 'status' },
        el('span', { text: readyOnly
          ? t(tagFilter ? 'web.readyFilter.activeTag' : 'web.readyFilter.active', { tag: tagFilter, n: shownCount })
          : t('web.tagFilter.active', { tag: tagFilter, n: shownCount }) }),
        el('button', { type: 'button', class: 'button', 'data-focus': 'tag-filter-clear', text: t(readyOnly && tagFilter ? 'web.readyFilter.clearAll' : 'web.tagFilter.clear'),
          onclick: () => (readyOnly ? (tagFilter ? clearFilters() : setReadyOnly(false)) : setTagFilter('', 'tag-filter')) }))
    : null;

  const boardArea = el('div', { class: 'board-area' },
    el('div', { class: 'page-head' },
      el('div', {},
        el('h1', { text: project.name }),
        el('p', { class: 'mono muted', text: `${t('web.prefix')} ${project.idPrefix}` }),
      ),
      el('div', { class: 'toolbar' },
        filter,
        readyToggle,
        toggle,
        canWrite ? el('button', { type: 'button', class: 'button button-primary', 'data-focus': 'new-task', text: t('web.newTask'), onclick: (e) => openCreate(e.currentTarget) }) : null,
      ),
    ),
    canWrite ? null : dataNewer
      // No key can help here: the notice above says what to do.
      ? el('p', { class: 'info', text: t('web.readOnlyDataNewer') })
      : el('p', { class: 'info' },
          t('web.readOnly'),
          // On this PC the page can get its own key: one click enables writing here.
          share?.local ? [' ', el('a', { href: share.local, 'data-focus': 'enable-write', text: t('web.enableWrite') })] : null,
        ),
    unreadable,
    filtering,
    data.tasks.length === 0 ? el('p', { class: 'empty', text: t('web.emptyBoard') }) : null,
    jump,
    el('div', { class: 'columns' }, columns),
    others.length ? el('div', { class: 'columns' }, column('other', t('web.column.other'), others, selectedId)) : null,
  );

  main.replaceChildren(el('div', { class: 'workspace' }, boardArea));
}

// ---------- task detail (modal over the board) ----------
// One <dialog> for the task: header, then description and history beside the metadata.
// The URL stays #/<slug>/task/<ID>[/<n>]; closing goes back where the person came from.
let taskFromApp = false; // opened by navigating inside the app (history.back() returns there)
let leaving = false; // a navigation away from the task is under way: do not start another
let closedByRouter = false; // the router closed the dialog: its late "close" event is not a request to leave
let taskClosed = null; // ID of the task just closed (Esc or the button), to focus the link that opened it
let errorOpenedFrom = null; // { task, error }: Back from that error to that task focuses the error link
let errorShown = null; // { id, status } of the last error page: Back to a folded list focuses its group

async function taskDetail() {
  let task;
  const close = el('button', { type: 'button', class: 'button icon-button', 'data-focus': 'task-close', 'aria-label': t('web.closeDetail'), title: t('web.closeDetail'), onclick: leaveTask }, closeIcon());
  try {
    task = await api(`/api/projects/${encodeURIComponent(view.slug)}/tasks/${encodeURIComponent(view.id)}`);
  } catch (error) {
    return el('div', { class: 'detail' },
      el('div', { class: 'detail-top' }, el('span', { class: 'mono muted', text: view.id }), close),
      el('h1', { id: 'task-title', tabindex: '-1', text: t('web.taskNotFoundTitle') }),
      el('p', { role: 'alert', text: error.status === 404 ? t('web.taskNotFound', { id: view.id }) : error.message }),
      el('a', { href: href(view.slug), text: t('web.backToBoard') }));
  }
  const description = el('div', { class: 'prose' });
  if (task.html.trim()) description.innerHTML = task.html; // Sanitised by the server (markdown-it, html: false).
  else description.append(el('p', { class: 'muted', text: t('web.noDescription') }));
  const row = (label, value) => [el('dt', { text: label }), el('dd', {}, value)];
  return el('div', { class: 'detail' },
    el('header', { class: 'detail-head' },
      el('div', { class: 'detail-top' }, el('span', { class: 'mono muted', text: task.id }), close),
      el('h1', { id: 'task-title', tabindex: '-1', 'data-focus': 'task-title', text: task.title }),
      el('div', { class: 'tags' }, statusPill(task.status), tagsFor({ ...task, status: '' }, task.status)),
      labelList(task),
      isKnownStatus(task.status) ? null : el('p', { class: 'info', text: t('web.unknownStatusNote') }),
      actions(task, 'detail-actions'),
    ),
    el('div', { class: 'detail-grid' },
      el('aside', { class: 'detail-side', 'aria-label': t('web.details') },
        el('dl', { class: 'meta' },
          row(t('web.meta.priority'), t(`web.priority.${task.priority}`)),
          row(t('web.meta.origin'), t(`web.origin.${task.origin}`)),
          row(t('web.meta.plan'), task.plan ? el('span', { class: 'mono', text: task.plan }) : '—'),
          ...(task.blocked ? row(t('web.meta.blockReason'), task.blocked) : []),
          ...(task.dependsOn?.length ? row(t('web.meta.dependsOn'), dependencyList(task)) : []),
          row(t('web.meta.created'), el('span', { class: 'mono', text: exact(task.created) })),
          row(t('web.meta.updated'), el('span', { class: 'mono', text: exact(task.updated) })),
        ),
      ),
      el('div', { class: 'detail-main' },
        el('section', { id: 'task-description', 'aria-labelledby': 'task-description-title' },
          el('h2', { id: 'task-description-title', text: t('web.description') }),
          description,
        ),
        historySection(task),
        taskErrorsSection(task),
      ),
    ),
  );
}

/** The errors recorded on the task; each one opens its own page (Back returns to the task). */
function taskErrorsSection(task) {
  const errors = task.errors ?? [];
  return el('section', { class: 'history', 'aria-labelledby': 'task-errors' },
    el('h2', { id: 'task-errors', text: t('web.errors.inTask', { n: errors.length }) }),
    errors.length
      ? el('ul', { class: 'error-links' }, errors.map((e) => el('li', {},
          el('a', { href: href(view.slug, 'errors', e.id), 'data-focus': `error:${e.id}`, onclick: () => { errorOpenedFrom = { task: task.id, error: e.id }; } },
            el('span', { class: 'mono', text: e.id }), ` · ${e.title}`),
          ' ', el('span', { class: 'muted', text: kindLabel(e.kind) }),
          ' ', errorPill(e.status))))
      : el('p', { class: 'muted', text: t('web.errors.noneInTask') }),
  );
}

/** Marks the card of the open task without re-rendering the board. */
function markSelected() {
  const selected = view.page === 'task' ? `task:${view.id}` : null;
  for (const item of main.querySelectorAll('.card')) {
    if (item.querySelector('.card-title')?.dataset.focus === selected) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  }
}

/** Opens (or refreshes in place) the task dialog for the current route. */
async function showTask(firstPaint) {
  const dialog = $('task-dialog');
  const sameTask = dialog.open && dialog.dataset.task === `${view.slug}/${view.id}`;
  const scroll = sameTask ? dialog.scrollTop : 0;
  dialog.replaceChildren(await taskDetail());
  dialog.dataset.task = `${view.slug}/${view.id}`;
  if (!dialog.open) {
    taskFromApp = !firstPaint;
    dialog.showModal();
  }
  dialog.scrollTop = scroll;
}

function hideTask() {
  if (!$('task-dialog').open) return;
  // Its "close" event may arrive after the task was opened again: it must not navigate then.
  closedByRouter = true;
  $('task-dialog').close();
}

/** Fallback for a dialog closed by the browser itself; closes made by the router are ignored. */
function onTaskDialogClose() {
  if (closedByRouter) {
    closedByRouter = false;
    return;
  }
  leaveTask();
}

/**
 * Esc or the close button: leave the task route; the router then closes the dialog. The dialog's
 * own "close" event is only a fallback: browsers may deliver it late (hidden tabs).
 */
function leaveTask() {
  if (leaving || parseHash().page !== 'task') return;
  leaving = true;
  taskClosed = view.id;
  if (taskFromApp) history.back();
  else location.hash = href(view.slug);
}

/** Every task has a history; each entry links to the log day where it was recorded. */
function historySection(task) {
  const entries = (task.history ?? []).map((e) => {
    const text = el('div', { class: 'prose' });
    if (e.created) text.append(el('p', { text: t('web.historyCreated', { origin: t(`web.origin.${task.origin}`) }) }));
    else text.innerHTML = e.html; // Sanitised by the server (markdown-it, html: false).
    return el('article', { class: 'entry', id: `entry-${e.n}`, tabindex: '-1', 'aria-labelledby': `entry-${e.n}-time` },
      el('h3', { id: `entry-${e.n}-time` }, el('time', { class: 'mono', datetime: `${e.date}T${e.time}`, text: `${e.date} ${e.time}` })),
      text,
      e.created ? null : el('p', { class: 'entry-log' }, el('a', { href: href(view.slug, 'log', e.date), text: t('web.entryInLog', { day: e.date }) })),
    );
  });
  return el('section', { class: 'history', 'aria-labelledby': 'task-history' },
    el('h2', { id: 'task-history', text: t('web.history') }),
    entries.length ? el('div', { class: 'entries' }, entries) : el('p', { class: 'muted', text: t('web.noHistory') }),
  );
}

// ---------- log ----------
async function renderLog() {
  const { days } = await api(`/api/projects/${encodeURIComponent(view.slug)}/log`);
  // One day (#/slug/log/2026-10-22), reached from a history entry.
  const day = DAY.test(view.id ?? '') ? view.id : null;
  const head = el('div', { class: 'page-head' },
    el('h1', { text: day ? t('web.logDay', { day }) : t('web.tab.log') }),
    day ? el('a', { href: href(view.slug, 'log'), text: t('web.wholeLog') }) : null);
  if (day && !days.includes(day)) return main.replaceChildren(head, el('p', { class: 'empty', text: t('web.noLogDay', { day }) }));
  if (days.length === 0) return main.replaceChildren(head, el('p', { class: 'empty', text: t('web.noLog') }));
  const shown = day ? [day] : days.slice(0, logShown);
  const entries = await Promise.all(shown.map((day) => api(`/api/projects/${encodeURIComponent(view.slug)}/log/${day}`)));
  const list = el('div', { class: 'days' },
    entries.map((entry) => {
      const prose = el('div', { class: 'prose' });
      prose.innerHTML = entry.html; // Sanitised by the server.
      return el('section', { class: 'day', 'aria-labelledby': `day-${entry.day}` }, el('h2', { id: `day-${entry.day}`, text: entry.day }), prose);
    }),
  );
  const more = !day && days.length > logShown
    ? el('button', { type: 'button', class: 'button', 'data-focus': 'older-days', text: t('web.olderDays'), onclick: () => { logShown += LOG_PAGE; render({ keepFocus: true }); } })
    : null;
  // replaceChildren() would print a null child as the text "null".
  main.replaceChildren(head, list, ...(more ? [el('p', {}, more)] : []));
}

// ---------- errors (read only) ----------
/** Closed groups show their 10 latest errors until the person asks for all of them. */
const showAllClosed = { resolved: false, discarded: false };
/** Same order as ERROR_KINDS in src/store/error-records.ts; unclassified (null) goes last. */
const ERROR_KIND_ORDER = ['build', 'test', 'analysis', 'runtime', 'behavior', 'environment', null];

function kindLabel(kind) {
  return t(`errorKind.${kind ?? 'none'}`);
}

/**
 * The status in text, never colour alone: open carries the warning icon, discarded is struck
 * through. A status this version does not know (a newer one) is shown as it is, never as resolved.
 */
const ERROR_PILLS = { open: 'f-risk', resolved: 's-done', discarded: 's-discarded' };
function errorPill(status) {
  const known = Object.hasOwn(ERROR_PILLS, status);
  return el('span', { class: `pill ${known ? ERROR_PILLS[status] : ''}` }, status === 'open' ? warningIcon() : null, known ? t(`web.errorStatus.${status}`) : status);
}

function errorItem(e) {
  return el('li', { class: 'error-item' },
    el('div', { class: 'card-meta' }, el('span', { class: 'mono', text: e.id }), timeEl(e.updated)),
    el('a', { class: 'card-title', href: href(view.slug, 'errors', e.id), 'data-focus': `error:${e.id}`, text: e.title }),
    el('div', { class: 'tags' }, errorPill(e.status), el('span', { class: 'muted', text: t('web.errors.task', { id: e.task }) })),
  );
}

async function renderErrors() {
  if (view.id) return renderErrorDetail();
  const data = await api(`/api/projects/${encodeURIComponent(view.slug)}/errors`);
  const recentFirst = (a, b) => (b.updated || '').localeCompare(a.updated || '') || Number(b.id.split('-')[1]) - Number(a.id.split('-')[1]);
  const withStatus = (status) => data.errors.filter((e) => e.status === status).sort(recentFirst);
  const open = withStatus('open');
  const other = data.errors.filter((e) => !Object.hasOwn(ERROR_PILLS, e.status)).sort(recentFirst);
  const head = el('div', { class: 'page-head' }, el('h1', { text: t('web.tab.errors') }));
  const unreadable = data.unreadable.length
    ? [el('div', { class: 'notice', role: 'note' },
        el('strong', { text: t('web.errors.unreadable', { n: data.unreadable.length }) }),
        el('ul', {}, data.unreadable.map((u) => el('li', {}, el('span', { class: 'mono', text: u.file }), ` · ${u.reason}`))))]
    : [];
  if (data.errors.length === 0) return main.replaceChildren(head, ...unreadable, el('p', { class: 'empty', text: t('web.errors.empty') }));
  // Each state is an h2; inside it, one h3 per kind that has errors (unclassified last).
  const byKind = (id, items) => ERROR_KIND_ORDER.map((kind) => [kind, items.filter((e) => (e.kind ?? null) === kind)])
    .filter(([, list]) => list.length)
    .map(([kind, list]) => {
      const kindId = `${id}-${kind ?? 'none'}`;
      return el('section', { class: 'error-kind', 'aria-labelledby': kindId },
        el('h3', { id: kindId }, el('span', { text: kindLabel(kind) }), el('span', { class: 'count', text: String(list.length) })),
        el('ul', { class: 'error-list' }, list.map(errorItem)));
    });
  const group = (id, title, items, extra) => el('section', { class: 'error-group', 'aria-labelledby': id },
    el('h2', { id, tabindex: '-1', 'data-focus': id }, el('span', { text: title }), el('span', { class: 'count', text: String(items.length) })),
    ...(items.length ? byKind(id, items) : [el('p', { class: 'muted', text: t('web.errors.noneInGroup') })]),
    ...(extra ? [extra] : []),
  );
  // Resolved and discarded: the 10 latest, then a button for the rest.
  const closed = (status, titleKey, moreKey) => {
    const items = withStatus(status);
    const all = showAllClosed[status] || items.length <= DONE_LIMIT;
    const more = all ? null
      : el('button', { type: 'button', class: 'button button-quiet', 'data-focus': `show-all-${status}`, text: t(moreKey, { n: items.length }),
          onclick: () => { showAllClosed[status] = true; render({ keepFocus: true, focus: `errors-${status}` }); } });
    return group(`errors-${status}`, t(titleKey), all ? items : items.slice(0, DONE_LIMIT), more);
  };
  main.replaceChildren(head, ...unreadable,
    group('errors-open', t('web.errors.open'), open),
    closed('resolved', 'web.errors.resolved', 'web.errors.showAllResolved'),
    closed('discarded', 'web.errors.discarded', 'web.errors.showAllDiscarded'),
    ...(other.length ? [group('errors-other', t('web.errors.other'), other)] : []),
  );
}

async function renderErrorDetail() {
  const back = el('a', { href: href(view.slug, 'errors'), text: t('web.errors.back') });
  let e;
  try {
    e = await api(`/api/projects/${encodeURIComponent(view.slug)}/errors/${encodeURIComponent(view.id)}`);
  } catch (error) {
    if (error.status !== 404) throw error;
    errorShown = null;
    return main.replaceChildren(el('p', {}, back), el('h1', { text: t('web.errors.notFoundTitle') }), el('p', { role: 'alert', text: t('web.errors.notFound', { id: view.id }) }));
  }
  errorShown = { id: e.id, status: e.status };
  const row = (label, value) => [el('dt', { text: label }), el('dd', {}, value)];
  const task = e.taskTitle !== null
    ? el('a', { href: href(view.slug, 'task', e.task), 'data-focus': `task:${e.task}`, onclick: () => { errorOpenedFrom = null; } },
        el('span', { class: 'mono', text: e.task }), ` · ${e.taskTitle}`)
    : el('span', {}, el('span', { class: 'mono', text: e.task }), ` ${t('web.errors.taskMissing')}`);
  const fields = e.fields.map((f) => {
    let body;
    if (f.key === 'output' && f.text) body = el('pre', { class: 'output', tabindex: '0', 'aria-labelledby': `field-${f.key}`, text: f.text });
    else if (f.html) {
      body = el('div', { class: 'prose' });
      body.innerHTML = f.html; // Sanitised by the server (markdown-it, html: false).
    } else body = el('p', { class: 'muted', text: t('web.errors.noData') });
    const label = f.key === 'cause' ? `${t('web.errorField.cause')} · ${t(`web.causeKind.${e.causeKind}`)}` : t(`web.errorField.${f.key}`);
    return el('section', { class: 'error-field', 'aria-labelledby': `field-${f.key}` }, el('h2', { id: `field-${f.key}`, text: label }), body);
  });
  const notes = e.history.map((n) => {
    const text = el('div', { class: 'prose' });
    text.innerHTML = n.html; // Sanitised by the server.
    return el('article', { class: 'entry', 'aria-labelledby': `note-${n.n}-time` },
      el('h3', { id: `note-${n.n}-time` }, el('time', { class: 'mono', datetime: `${n.date}T${n.time}`, text: `${n.date} ${n.time}` })),
      text);
  });
  main.replaceChildren(el('div', { class: 'detail error-detail' },
    el('p', {}, back),
    el('header', { class: 'detail-head' },
      el('span', { class: 'mono muted', text: e.id }),
      el('h1', { id: 'error-title', tabindex: '-1', text: e.title }),
      el('div', { class: 'tags' }, errorPill(e.status)),
    ),
    el('dl', { class: 'meta' },
      row(t('web.errors.meta.task'), task),
      row(t('web.errors.meta.kind'), kindLabel(e.kind)),
      row(t('web.errors.meta.files'), e.files.length ? el('ul', { class: 'file-list' }, e.files.map((f) => el('li', { class: 'mono', text: f }))) : '—'),
      row(t('web.meta.created'), el('span', { class: 'mono', text: exact(e.created) })),
      row(t('web.meta.updated'), el('span', { class: 'mono', text: exact(e.updated) })),
    ),
    ...fields,
    el('section', { class: 'history', 'aria-labelledby': 'error-history' },
      el('h2', { id: 'error-history', text: t('web.errors.history') }),
      el('div', { class: 'entries' }, notes)),
  ));
}

// ---------- assets ----------
async function renderAssets() {
  const { assets } = await api(`/api/projects/${encodeURIComponent(view.slug)}/assets`);
  const head = el('div', { class: 'page-head' }, el('h1', { text: t('web.tab.assets') }));
  if (assets.length === 0) return main.replaceChildren(head, el('p', { class: 'empty', text: t('web.noAssets') }));
  const src = (name) => `/api/projects/${encodeURIComponent(view.slug)}/assets/${encodeURIComponent(name)}`;
  main.replaceChildren(head, el('ul', { class: 'gallery' },
    assets.map((a) => {
      const description = a.alt || `${a.name} · ${t('web.noAltText')}`;
      return el('li', {},
        el('figure', { class: 'shot' },
          el('button', { type: 'button', 'aria-label': t('web.enlarge', { name: description }), 'data-focus': `asset:${a.name}`, onclick: (e) => openViewer(src(a.name), description, e.currentTarget) },
            el('img', { src: src(a.name), alt: description, loading: 'lazy' })),
          el('figcaption', {}, description, a.taskId ? el('span', {}, ' · ', el('a', { href: href(view.slug, 'task', a.taskId), text: a.taskId })) : null),
        ),
      );
    }),
  ));
}

function openViewer(src, description, opener) {
  const viewer = $('viewer');
  $('viewer-title').textContent = description;
  const img = $('viewer-img');
  img.src = src;
  img.alt = description;
  returnFocusTo = opener;
  viewer.showModal();
}

// ---------- project ----------
async function renderProject() {
  const p = await api(`/api/projects/${encodeURIComponent(view.slug)}`);
  const prose = el('div', { class: 'prose detail', 'aria-label': p.name });
  if (p.html.trim()) prose.innerHTML = p.html; // Sanitised by the server.
  else prose.append(el('p', { class: 'muted', text: t('web.noDescription') }));
  main.replaceChildren(
    el('div', { class: 'page-head' },
      el('div', {}, el('h1', { text: p.name }), el('p', { class: 'mono muted', text: [p.repo, `${t('web.prefix')} ${p.idPrefix}`].filter(Boolean).join(' · ') })),
    ),
    prose,
  );
}

// ---------- usage (read only) ----------
const USAGE_PERIODS = ['7', '30', '90', 'all'];
const USAGE_AGENTS = ['all', 'claude', 'capy'];
const USAGE_COUNTERS = ['in', 'out', 'cacheRead', 'cacheWrite'];
/** The person changed the period: the next paint says so in the status region. */
let announceUsage = false;

function localDay(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** The days of a period, counted back from today on this browser's clock; 'all' asks for every recorded day. */
function usageQuery(period) {
  if (period === 'all') return 'from=all';
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (Number(period) - 1));
  return `from=${localDay(first)}&to=${localDay(today)}`;
}

const usageTotal = (c) => c.in + c.out + c.cacheRead + c.cacheWrite;

/** A model keeps one colour and one shape for its family (docs/design/DESIGN.md, «Consumo»); the name stays in the cell. */
const modelFamily = (model) => (/opus/i.test(model) ? 'opus' : /sonnet/i.test(model) ? 'sonnet' : /haiku/i.test(model) ? 'haiku' : 'other');
const modelMark = (model) => el('span', { class: `usage-mark usage-mark-${modelFamily(model)}`, 'aria-hidden': 'true' });

/** Decorative bar: its length is the row total against the largest of the table, split by counter. The figures stay in the cells. */
function usageBar(c, max) {
  const fill = el('div', { class: 'usage-bar-fill' });
  const total = usageTotal(c);
  if (max > 0 && total > 0) {
    fill.style.width = `${(total / max) * 100}%`;
    for (const key of USAGE_COUNTERS) {
      if (c[key] <= 0) continue;
      const seg = el('span', { class: `usage-seg usage-seg-${key}` });
      seg.style.flexGrow = String(c[key]);
      fill.append(seg);
    }
  }
  return el('div', { class: 'usage-bar', 'aria-hidden': 'true' }, fill);
}

function usageLegend() {
  return el('p', { class: 'usage-legend', 'aria-hidden': 'true' }, el('span', { text: t('web.usage.legend') }),
    ...USAGE_COUNTERS.map((key) => el('span', { class: 'usage-legend-item' }, el('span', { class: `usage-swatch usage-seg-${key}` }), t(`web.usage.col.${key}`))));
}

const MODEL_FAMILIES = ['opus', 'sonnet', 'haiku', 'other'];
const DAY_MS = 24 * 60 * 60 * 1000;
const dayMs = (day) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Every calendar day from the first to the last, so a gap in the usage is an empty slot and not a squeezed axis. */
function daysBetween(first, last) {
  const days = [];
  for (let ms = dayMs(first); ms <= dayMs(last); ms += DAY_MS) days.push(new Date(ms).toISOString().slice(0, 10));
  return days;
}

/**
 * One column per day, stacked by model with the colours of the model marks. Decorative (aria-hidden): the
 * summary above it says the same in words and the figures stay in the «Por día» table.
 */
function usageChart(data, period, fmt, periodLabel, agentLabel) {
  const byDay = new Map(data.byDay.map((d) => [d.day, d]));
  const days = data.byDay.length ? daysBetween(period === 'all' ? data.byDay[0].day : data.from, data.to) : [];
  const max = Math.max(0, ...data.byDay.map(usageTotal));
  const peak = data.byDay.find((d) => usageTotal(d) === max);
  const family = (model) => MODEL_FAMILIES.indexOf(modelFamily(model));
  const month = new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' });
  const models = [...new Set(data.byDay.flatMap((d) => d.models.map((m) => m.model)))].sort((a, b) => family(a) - family(b) || a.localeCompare(b));

  const column = (day, index) => {
    const entry = byDay.get(day);
    const bar = entry && max > 0 ? el('div', { class: 'usage-chart-bar' }) : null;
    if (bar) {
      bar.style.height = `${Math.max((usageTotal(entry) / max) * 100, 2)}%`;
      for (const m of [...entry.models].sort((a, b) => family(a.model) - family(b.model) || a.model.localeCompare(b.model))) {
        const seg = el('span', { class: `usage-chart-seg usage-chart-seg-${modelFamily(m.model)}` });
        seg.style.flexGrow = String(usageTotal(m));
        bar.append(seg);
      }
    }
    const first = index === 0 || day.endsWith('-01');
    return el('div', { class: 'usage-chart-col' },
      el('div', { class: 'usage-chart-plot' }, bar),
      el('span', { class: 'usage-chart-day', text: String(Number(day.slice(8, 10))) }),
      el('span', { class: 'usage-chart-month', text: first ? month.format(new Date(dayMs(day))) : '' }));
  };

  const summary = el('p', { id: 'usage-chart-summary', class: 'hint usage-chart-summary',
    text: t('web.usage.chart.summary', { period: periodLabel, agent: agentLabel, days: data.byDay.length, total: fmt(usageTotal(data.totals)), peak: peak.day, peakTotal: fmt(max) }) });
  const legend = el('p', { class: 'usage-chart-legend', 'aria-hidden': 'true' }, el('span', { text: t('web.usage.chart.legend') }),
    ...models.map((m) => el('span', { class: 'usage-legend-item' }, modelMark(m), el('span', { class: 'mono', text: m }))));
  const scroller = el('div', { class: 'usage-chart-scroll' }, el('div', { class: 'usage-chart', 'aria-hidden': 'true' }, ...days.map(column)));
  // A scroll area is a tab stop and a named region only while it does not fit (so the keyboard can reach it).
  const sync = () => {
    const overflows = scroller.scrollWidth > scroller.clientWidth;
    for (const [name, value] of Object.entries({ role: 'region', 'aria-labelledby': 'usage-chart-title', 'aria-describedby': 'usage-chart-summary', tabindex: '0', 'data-focus': 'usage-chart' })) {
      if (overflows) scroller.setAttribute(name, value);
      else scroller.removeAttribute(name);
    }
  };
  new ResizeObserver(sync).observe(scroller);
  const section = el('div', { class: 'usage-section usage-chart-section' },
    el('p', { id: 'usage-chart-title', class: 'usage-chart-title', text: t('web.usage.chart.title') }), summary, legend, scroller);
  // After it is in the page: most recent days in view when the chart scrolls.
  return { section, reveal: () => { sync(); scroller.scrollLeft = scroller.scrollWidth; } };
}

async function renderUsage() {
  const slug = encodeURIComponent(view.slug);
  const prefKey = `usagePeriod.${view.slug}`;
  const stored = readTextPref(prefKey);
  const period = USAGE_PERIODS.includes(stored) ? stored : '30';
  const periodLabel = t(`web.usage.period.${period}`);
  const agentKey = `usageAgent.${view.slug}`;
  const storedAgent = readTextPref(agentKey);
  const agent = USAGE_AGENTS.includes(storedAgent) ? storedAgent : 'all';
  const agentLabel = t(`web.usage.agent.${agent}`);
  const data = await api(`/api/projects/${slug}/usage?${usageQuery(period)}&agent=${agent}`);
  const number = new Intl.NumberFormat(lang, { useGrouping: 'always' });
  const fmt = (n) => number.format(n);

  const head = el('div', { class: 'page-head' }, el('h1', { text: t('web.tab.usage') }));
  const select = el('select', {
    id: 'usage-period', 'data-focus': 'usage-period',
    onchange: (e) => { writePref(prefKey, e.currentTarget.value); announceUsage = true; render({ keepFocus: true, focus: 'usage-period' }); },
  }, USAGE_PERIODS.map((p) => el('option', { value: p, selected: p === period, text: t(`web.usage.period.${p}`) })));
  const agentSelect = el('select', {
    id: 'usage-agent', 'data-focus': 'usage-agent',
    onchange: (e) => { writePref(agentKey, e.currentTarget.value); announceUsage = true; render({ keepFocus: true, focus: 'usage-agent' }); },
  }, USAGE_AGENTS.map((a) => el('option', { value: a, selected: a === agent, text: t(`web.usage.agent.${a}`) })));
  const controls = el('div', { class: 'usage-controls' },
    el('div', { class: 'usage-control' }, el('label', { for: 'usage-period', text: t('web.usage.period') }), select),
    el('div', { class: 'usage-control' }, el('label', { for: 'usage-agent', text: t('web.usage.agent') }), agentSelect));
  const capyNote = data.capySync
    ? t('web.usage.noteCapy', { date: data.capySync.at.slice(0, 10), slug: view.slug })
    : t('web.usage.noteNoCapy', { slug: view.slug });
  const note = el('p', { class: 'hint usage-note', text: `${t('web.usage.note')} ${capyNote}` });
  const announce = () => {
    if (!announceUsage) return;
    announceUsage = false;
    setLive(t('web.usage.announce', { period: periodLabel, agent: agentLabel, total: fmt(usageTotal(data.totals)) }));
  };

  if (data.byModel.length === 0) {
    main.replaceChildren(head, controls, note, el('p', { class: 'empty', text: t('web.usage.empty') }));
    announce();
    return;
  }

  const numberCells = (c, tag = 'td') => [...USAGE_COUNTERS, 'total'].map((key) =>
    el(tag, { class: 'num', text: fmt(key === 'total' ? usageTotal(c) : c[key]) }));
  const headRow = (firstLabel) => el('tr', {},
    el('th', { scope: 'col', text: firstLabel }),
    ...[...USAGE_COUNTERS, 'total'].map((key) => el('th', { scope: 'col', class: 'num', text: t(`web.usage.col.${key}`) })));
  const totalRow = () => el('tr', {}, el('th', { scope: 'row', text: t('web.usage.col.total') }), ...numberCells(data.totals));
  // Each table is its own named region, so it can scroll sideways and be reached with the keyboard
  // when it does not fit; the page itself never scrolls sideways (WCAG 1.4.10).
  const section = (id, title, caption, table) => el('div', { class: 'usage-section' },
    el('h2', { id: `usage-${id}`, tabindex: '-1', 'data-focus': `usage-${id}`, text: title }),
    usageLegend(),
    el('div', { class: 'table-scroll', role: 'region', 'aria-labelledby': `usage-${id}`, tabindex: '0', 'data-focus': `usage-${id}-table` },
      el('table', { class: 'usage-table' }, el('caption', { class: 'visually-hidden', text: t(caption, { period: periodLabel }) }), ...table)));
  const modelRows = (rows, max, sub) => rows.map((m) => el('tr', { class: sub ? 'usage-model' : null },
    el('th', { scope: 'row', class: 'mono' }, el('div', { class: 'usage-name' }, modelMark(m.model), m.model, agentTag(m)), usageBar(m, max)), ...numberCells(m)));
  const maxOf = (rows) => Math.max(0, ...rows.map(usageTotal));
  // With every source in view each model says in words where it comes from; colour and shape stay for the model family.
  const agentTag = (m) => (agent === 'all' ? el('span', { class: 'muted usage-agent-tag', text: ` · ${t(`web.usage.agent.${m.agent}`)}` }) : null);

  const byModel = section('model', t('web.usage.byModel'), 'web.usage.caption.model', [
    el('thead', {}, headRow(t('web.usage.col.model'))),
    el('tbody', {}, modelRows(data.byModel, maxOf(data.byModel))),
    el('tfoot', {}, totalRow()),
  ]);

  const taskHeader = (row) => {
    if (row.task && row.found) {
      return [el('a', { href: href(view.slug, 'task', row.task), 'data-focus': `task:${row.task}` }, el('span', { class: 'mono', text: row.task }), ` · ${row.title}`), ' ', statusPill(row.status)];
    }
    if (row.task) return [el('span', { class: 'mono', text: row.task }), el('span', { class: 'muted', text: ` ${t('web.usage.taskMissing')}` })];
    return [t(row.shared.length ? 'web.usage.shared' : 'web.usage.noTask', { ids: row.shared.join(', ') })];
  };
  const taskMax = maxOf(data.byTask);
  const byTask = section('task', t('web.usage.byTask'), 'web.usage.caption.task', [
    el('thead', {}, headRow(t('web.usage.col.task'))),
    ...data.byTask.map((row) => el('tbody', {},
      el('tr', { class: 'usage-task' }, el('th', { scope: 'rowgroup' }, el('div', {}, ...taskHeader(row)), usageBar(row, taskMax)), ...numberCells(row)),
      ...modelRows(row.models, taskMax, true))),
    el('tfoot', {}, totalRow()),
  ]);

  const dayMax = maxOf(data.byDay);
  const byDay = section('day', t('web.usage.byDay'), 'web.usage.caption.day', [
    el('thead', {}, headRow(t('web.usage.col.day'))),
    el('tbody', {}, data.byDay.map((d) => el('tr', {},
      el('th', { scope: 'row', class: 'mono' }, el('div', { text: d.day }), usageBar(d, dayMax),
        el('ul', { class: 'usage-day-models' }, d.models.map((m) => el('li', { class: 'usage-name' }, modelMark(m.model), `${m.model}${agent === 'all' ? ` · ${t(`web.usage.agent.${m.agent}`)}` : ''} · ${fmt(usageTotal(m))}`)))),
      ...numberCells(d)))),
    el('tfoot', {}, totalRow()),
  ]);

  const chart = usageChart(data, period, fmt, periodLabel, agentLabel);
  main.replaceChildren(head, controls, note, chart.section, byModel, byTask, byDay);
  chart.reveal();
  announce();
}

// ---------- projects ----------
function renderProjects() {
  if (projects.length === 0) {
    main.replaceChildren(el('h1', { text: t('web.projectsTitle') }), el('p', { class: 'empty', text: t('web.noProjects') }));
    return;
  }
  main.replaceChildren(
    el('div', { class: 'page-head' }, el('h1', { text: t('web.projectsTitle') })),
    el('ul', { class: 'project-list' },
      projects.map((p) => el('li', { class: 'project-item' },
        el('a', { href: href(p.slug), text: p.name }),
        el('div', { class: 'tags' }, STATUS_ORDER.map((s) => el('span', { class: `tag s-${s}`, text: `${statusLabel(s)} ${p.counts[s] ?? 0}` }))),
      )),
    ),
  );
}

function renderNotFound() {
  main.replaceChildren(el('p', { role: 'alert', text: t('web.projectNotFound', { slug: view.slug }) }), el('a', { href: '#/', text: t('web.projectsTitle') }));
}

// ---------- render loop ----------
let rendering = Promise.resolve();
function render({ keepFocus = false, firstPaint = false, focus = null } = {}) {
  rendering = rendering.then(() => doRender(keepFocus, firstPaint, focus)).catch(() => undefined);
  return rendering;
}

async function doRender(keepFocus, firstPaint, focus) {
  const previous = view;
  view = parseHash();
  leaving = false;
  const closedTask = taskClosed;
  taskClosed = null;
  const pickerNavigation = fromPicker;
  fromPicker = false;
  if (!view.slug && projects.length === 1) {
    location.replace(href(projects[0].slug));
    return;
  }
  // Remember focus so a refresh never moves it.
  const focusKey = keepFocus ? document.activeElement?.getAttribute('data-focus') : null;
  renderChrome();
  // Opening or closing a task keeps the board that is already underneath: only the dialog changes.
  const onBoard = (v) => v && (v.page === 'board' || v.page === 'task');
  // …unless writing was switched on or off since (WAY-24): its buttons must come or go.
  const keepBoard = !writeModeChanged && !firstPaint && !keepFocus && onBoard(previous) && onBoard(view) && previous.slug === view.slug && main.querySelector('.workspace');
  writeModeChanged = false;
  if (!keepBoard && (firstPaint || !keepFocus)) loading();
  try {
    if (!view.slug) renderProjects();
    else if (!projects.some((p) => p.slug === view.slug)) renderNotFound();
    else if (keepBoard) markSelected();
    else if (view.page === 'board') await renderBoard();
    else if (view.page === 'task') await renderBoard();
    else if (view.page === 'log') await renderLog();
    else if (view.page === 'errors') await renderErrors();
    else if (view.page === 'usage') await renderUsage();
    else if (view.page === 'assets') await renderAssets();
    else if (view.page === 'project') await renderProject();
    const onTask = view.page === 'task' && projects.some((p) => p.slug === view.slug);
    if (onTask) await showTask(firstPaint);
    else hideTask();
  } catch (error) {
    hideTask();
    failure(error, () => render());
    return;
  }
  document.title = pageTitle();
  // With the task dialog open, focus lives inside it.
  const scope = $('task-dialog').open ? $('task-dialog') : main;
  if (focus) {
    // After a write: the moved card, the column it left or the task title; else the page heading.
    const target = scope.querySelector(`[data-focus="${CSS.escape(focus)}"]`) ?? scope.querySelector(`#${CSS.escape(focus)}`) ?? scope.querySelector('h1');
    if (target && !target.matches('a, button, input, select, textarea')) target.setAttribute('tabindex', '-1');
    target?.focus();
  } else if (focusKey) {
    scope.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus();
  } else if (!keepFocus && (!firstPaint || view.page === 'task')) {
    // Opening a task (also from a link that opens the app) focuses its title or the linked entry.
    // Coming back puts focus on the link that was followed: the card (board), the task link of an
    // error page (after closing the task), or the task's link to the error it opened (after Back).
    const sameProject = previous && previous.slug === view.slug && previous.id;
    const sameBoard = sameProject && previous.page === 'task' && view.page === 'board';
    const closedTo = sameProject && closedTask === previous.id && view.page === 'errors' && main.querySelector(`[data-focus="task:${CSS.escape(previous.id)}"]`);
    const backToTask = sameProject && view.page === 'task' && errorOpenedFrom?.task === view.id && errorOpenedFrom.error === previous.id
      && scope.querySelector(`[data-focus="error:${CSS.escape(previous.id)}"]`);
    // Back from an error to the list: its link, or the heading of its group while that is folded.
    const backToErrors = sameProject && previous.page === 'errors' && view.page === 'errors' && !view.id
      && (main.querySelector(`[data-focus="error:${CSS.escape(previous.id)}"]`)
        ?? (errorShown?.id === previous.id ? main.querySelector(`#errors-${CSS.escape(errorShown.status)}`) : null));
    if (backToTask) backToTask.focus();
    else if (view.page === 'task') (view.entry && scope.querySelector(`#entry-${view.entry}`) || scope.querySelector('#task-title'))?.focus();
    else if (sameBoard) main.querySelector(`[data-focus="task:${CSS.escape(previous.id)}"]`)?.focus();
    else if (closedTo) closedTo.focus();
    else if (backToErrors) backToErrors.focus();
    else if (pickerNavigation) $('project-select').focus();
    else {
      const heading = main.querySelector('h1');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus();
    }
  }
}

/** «<view or title> · <project> · Wayfinder»: tabs and history say where each page is. */
function pageTitle() {
  if (!view.slug) return `${t('web.projectsTitle')} · Wayfinder`;
  const project = projects.find((p) => p.slug === view.slug);
  if (!project) return 'Wayfinder';
  const title = view.page === 'task' ? $('task-title') : view.page === 'errors' && view.id ? $('error-title') : null;
  return [title?.textContent || t(`web.tab.${view.page}`), project.name, 'Wayfinder'].join(' · ');
}

async function loadProjects() {
  const data = await api('/api/projects');
  projects = data.projects;
  paintFormat(data.format ?? null);
}

/**
 * WAY-24: the data-format notice, repainted on every /api/projects answer (each refresh and
 * navigation, and the 30 s safety net). Apart from #banner, whose hidden flag is the connection.
 * The role=status region stays in the page and only its content changes, and only when the text
 * does, so screen readers announce it once.
 */
function paintFormat(format) {
  const before = canWrite;
  dataNewer = format?.state === 'newer';
  canWrite = keyCanWrite && !dataNewer;
  if (canWrite !== before) writeModeChanged = true;
  const text = typeof format?.message === 'string' ? format.message : '';
  const region = $('format-notice');
  if (region.textContent !== text) region.replaceChildren(...(text ? [el('div', { class: 'banner', text })] : []));
}

async function refresh({ announce = true } = {}) {
  // Never disturb an open form or confirmation: apply the update once it closes. The task dialog
  // is only for reading, so it refreshes in place.
  if (document.querySelector('dialog[open]:not(#task-dialog)')) {
    if (announce) pendingChanges += 1;
    return;
  }
  try {
    await loadProjects();
  } catch {
    return;
  }
  await render({ keepFocus: true });
  // Our own write already has its message; do not announce its echo from the file watcher.
  if (announce && Date.now() - lastOwnWrite > 2000) {
    const n = Math.max(pendingChanges, 1);
    setLive(t(n === 1 ? 'web.updated.one' : 'web.updated', { n }));
  }
  pendingChanges = 0;
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 250);
}

// ---------- live updates ----------
let source;
let offline = false;
function connect() {
  source?.close();
  source = new EventSource('/api/events');
  source.addEventListener('open', () => {
    if (offline) {
      offline = false;
      $('banner').hidden = true;
      setLive(t('web.reconnected'));
      scheduleRefresh();
    }
  });
  source.addEventListener('change', () => {
    pendingChanges += 1;
    scheduleRefresh();
  });
  source.addEventListener('error', () => {
    if (!offline) {
      offline = true;
      $('banner').hidden = false;
      setLive(t('web.offline'), 'offline');
    }
    // While the server is down the browser keeps retrying by itself. A server that answers without
    // the stream (401 after a new session, with another key) closes it for good: ask the API, which
    // reloads into the access page on 401, and otherwise reconnect shortly.
    if (source.readyState === EventSource.CLOSED) {
      setTimeout(() => {
        api('/api/session').then(connect, connect);
      }, 3000);
    }
  });
}

// ---------- open on another device ----------
/** The panel exists only on this PC: elsewhere /api/share answers 404 and the panel stays hidden. */
async function setupShare() {
  try {
    share = await api('/api/share');
  } catch {
    share = null;
    return;
  }
  $('share').hidden = false;
  if (!share.remote) {
    $('share-text').textContent = t('web.share.noRemote');
    return;
  }
  $('share-text').textContent = t('web.share.text');
  $('share-note').textContent = t('web.share.note');
  $('share-link').value = share.remote;
  $('share-row').hidden = false;
  $('share-copy').addEventListener('click', async () => {
    const status = $('share-status');
    try {
      await navigator.clipboard.writeText(share.remote);
      status.textContent = t('web.share.copied');
    } catch {
      // No clipboard access: leave the link selected so it can be copied by hand.
      $('share-link').select();
      status.textContent = t('web.share.copyFailed');
    }
  });
  $('share-link').addEventListener('focus', (e) => e.target.select());
}

// ---------- start ----------
async function start() {
  try {
    const i18n = await api('/api/i18n');
    messages = i18n.messages;
    lang = i18n.lang;
  } catch {
    // Without translations the keys are shown; the board still works.
  }
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  $('viewer-close').setAttribute('aria-label', t('web.close'));
  // The router owns the hash, so "#main" would be read as a project: move the focus instead.
  document.querySelector('.skip-link').addEventListener('click', (e) => {
    e.preventDefault();
    main.focus();
  });
  $('project-select').addEventListener('change', (e) => {
    if (!e.target.value) return;
    fromPicker = true;
    location.hash = href(e.target.value);
  });
  $('banner-retry').addEventListener('click', () => {
    connect();
    refresh();
  });
  $('viewer-close').addEventListener('click', () => $('viewer').close());
  $('create-form').addEventListener('submit', submitCreate);
  $('create-cancel').addEventListener('click', () => $('create-dialog').close());
  $('discard-cancel').addEventListener('click', () => $('discard-dialog').close());
  $('discard-confirm').addEventListener('click', confirmDiscard);
  // Esc must not cancel a discard that is already being sent.
  $('discard-dialog').addEventListener('cancel', (e) => {
    if ($('discard-confirm').disabled) e.preventDefault();
  });
  $('reopen-form').addEventListener('submit', submitReopen);
  $('reopen-cancel').addEventListener('click', () => $('reopen-dialog').close());
  $('reopen-dialog').addEventListener('cancel', (e) => {
    if ($('reopen-confirm').disabled) e.preventDefault();
  });
  $('task-dialog').addEventListener('cancel', (e) => {
    e.preventDefault(); // Esc: navigate instead, so the URL and the dialog never disagree
    leaveTask();
  });
  $('task-dialog').addEventListener('close', onTaskDialogClose);
  for (const dialog of document.querySelectorAll('dialog:not(#task-dialog)')) {
    dialog.addEventListener('close', () => {
      // Restore focus unless the action that closed the dialog moves it itself.
      const movedByAction = (dialog.id === 'discard-dialog' && discarding?.done) || (dialog.id === 'reopen-dialog' && reopening?.done);
      if (!movedByAction) returnFocusTo?.focus();
      returnFocusTo = null;
      if (pendingChanges > 0) refresh();
    });
  }
  try {
    keyCanWrite = (await api('/api/session')).canWrite === true;
  } catch {
    keyCanWrite = false;
  }
  await setupShare();
  window.addEventListener('hashchange', () => {
    render();
    // WAY-24: each navigation also asks for the projects, so the data-format notice is current. The
    // page is not held for it; only a change of the write mode draws the view again, never over an
    // open form (like refresh). Offline, the connection banner already says so.
    loadProjects().then(() => {
      if (!writeModeChanged) return;
      if (document.querySelector('dialog[open]:not(#task-dialog)')) pendingChanges += 1;
      else render({ keepFocus: true });
    }, () => undefined);
  });
  // Phones suspend background pages and may drop the live connection: on return, reconnect if it
  // closed and refresh the data, without moving the focus.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (!source || source.readyState === EventSource.CLOSED) connect();
    refresh({ announce: false });
  });
  try {
    await loadProjects();
  } catch (error) {
    failure(error, () => location.reload());
    return;
  }
  await render({ firstPaint: true });
  setLive(t('web.live'));
  connect();
  // Safety net when file events are missed (network drives, Docker): refetch every 30 s.
  setInterval(() => {
    if (!document.hidden) refresh({ announce: false });
  }, 30_000);
}

start();
