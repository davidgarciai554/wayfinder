import { expect, test, type Page } from '@playwright/test';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { e2eHome, E2E_PORTS, type E2ELang } from './paths.ts';
import { localDay } from '../src/store/time.ts';

// Usage tab (increment 2 of the token panel): the fixture project «consumo» has synthetic usage dated
// from today (e2e/fixture-server.ts): 0, 2, 3 and 5 days ago, then 60 and 120 days ago.
const base = (lang: E2ELang) => `http://127.0.0.1:${E2E_PORTS[lang]}`;
const TEXT = {
  es: {
    tab: 'Consumo', views: 'Vistas', period: 'Periodo', last7: 'Últimos 7 días', last30: 'Últimos 30 días', last90: 'Últimos 90 días', allTime: 'Todo',
    byModel: 'Por modelo', byTask: 'Por tarea', byDay: 'Por día', empty: 'Aún no hay consumo registrado en este periodo.',
    shared: 'Compartido entre CON-1, CON-2', noTask: 'Sin tarea', missing: '(tarea no encontrada)', retry: 'Reintentar', total: 'Total',
    cols: ['Modelo', 'Entrada', 'Salida', 'Caché leída', 'Caché escrita', 'Total'], announce: 'Periodo: Últimos 7 días.',
    chartTitle: 'Gráfico de tokens por día', models: 'Modelos:', daysWith: 'Días con consumo: 4', tableHint: 'tabla «Por día»',
    source: 'Origen', all: 'Todos', claude: 'Claude Code', capy: 'Capy', noCapyNote: 'wayfinder usage sync-capy --project consumo', syncedNote: 'Capy: sincronizado el 2026-12-14.', announceCapy: 'Origen: Capy.',
  },
  en: {
    tab: 'Usage', views: 'Views', period: 'Period', last7: 'Last 7 days', last30: 'Last 30 days', last90: 'Last 90 days', allTime: 'All time',
    byModel: 'By model', byTask: 'By task', byDay: 'By day', empty: 'No usage recorded in this period yet.',
    shared: 'Shared among CON-1, CON-2', noTask: 'No task', missing: '(task not found)', retry: 'Retry', total: 'Total',
    cols: ['Model', 'Input', 'Output', 'Cache read', 'Cache written', 'Total'], announce: 'Period: Last 7 days.',
    chartTitle: 'Chart of tokens per day', models: 'Models:', daysWith: 'Days with usage: 4', tableHint: '“By day” table',
    source: 'Source', all: 'All', claude: 'Claude Code', capy: 'Capy', noCapyNote: 'wayfinder usage sync-capy --project consumo', syncedNote: 'Capy: synced on 2026-12-14.', announceCapy: 'Source: Capy.',
  },
} as const;

async function noHorizontalScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll, 'no horizontal page scroll').toBeLessThanOrEqual(client);
}

/** The Total cell of a table; assert it with web-first matchers so a repaint after a control change is awaited. */
const totalOf = (page: Page, region: string) => page.locator(`[role="region"][aria-labelledby="usage-${region}"] tfoot td`).last();

for (const lang of ['es', 'en'] as const) {
  const text = TEXT[lang];
  const nf = new Intl.NumberFormat(lang, { useGrouping: 'always' });
  const open = async (page: Page, slug = 'consumo') => {
    await page.goto(`${base(lang)}/#/${slug}/usage`);
    await expect(page.locator('main h1')).toHaveText(text.tab);
  };

  test.describe(`usage tab (${lang})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
    });

    test('the tab follows Errors and the page has a heading, a period, a note and three named tables', async ({ page }) => {
      await open(page);
      const tabs = page.getByRole('navigation', { name: text.views }).getByRole('link');
      const names = await tabs.allInnerTexts();
      expect(names.indexOf(text.tab)).toBe(names.length - 3);
      await expect(page.getByRole('link', { name: text.tab, exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(page).toHaveTitle(`${text.tab} · consumo · Wayfinder`);
      await expect(page.getByRole('combobox', { name: text.period })).toHaveValue('30');
      await expect(page.locator('main h2')).toHaveText([text.byModel, text.byTask, text.byDay]);
      for (const name of [text.byModel, text.byTask, text.byDay]) {
        const region = page.getByRole('region', { name });
        await expect(region).toHaveAttribute('tabindex', '0');
        await expect(region.locator('table caption')).toHaveCount(1);
        await expect(region.locator('thead th[scope="col"]').first()).toBeVisible();
      }
      const model = page.getByRole('region', { name: text.byModel });
      await expect(model.locator('thead th')).toHaveText([...text.cols]);
      await expect(model.locator('tbody th[scope="row"]')).toHaveText([`claude-opus-5-5 · ${text.claude}`, `claude-sonnet-5-5 · ${text.claude}`, `claude-haiku-4-5-20251001 · ${text.claude}`]);
      await expect(page.locator('.usage-note')).toContainText('/usage');
      await expect(page.locator('.usage-note')).toContainText(text.noCapyNote);
      await expect(page.getByRole('combobox', { name: text.source })).toHaveValue('all');
    });

    test('the totals agree across the three tables and the numbers use the language format', async ({ page }) => {
      await open(page);
      const model = await totalOf(page, 'model').innerText();
      await expect(totalOf(page, 'task')).toHaveText(model);
      await expect(totalOf(page, 'day')).toHaveText(model);
      // Today: opus 1234 in; its row starts with the formatted figure.
      const row = page.getByRole('region', { name: text.byDay }).locator('tbody tr').filter({ hasText: localDay(new Date()) });
      await expect(row.locator('td').first()).toHaveText(nf.format(1234 + 87));
      expect(await page.locator('.usage-table .num').first().evaluate((n) => getComputedStyle(n).fontVariantNumeric)).toContain('tabular-nums');
    });

    test('by task: a header row per task with its models, shared, missing and no-task rows', async ({ page }) => {
      await open(page);
      const tasks = page.getByRole('region', { name: text.byTask });
      const headers = tasks.locator('tbody tr.usage-task th');
      await expect(headers).toHaveCount(5);
      await expect(headers.nth(0)).toContainText('CON-1 · Tarea con consumo <img src=x onerror=window.__xss=10>');
      await expect(headers.nth(0).locator('a')).toHaveAttribute('href', '#/consumo/task/CON-1');
      await expect(tasks.locator('th[scope="rowgroup"]').filter({ hasText: text.shared })).toHaveCount(1);
      await expect(tasks.locator('th[scope="rowgroup"]').filter({ hasText: 'CON-9' })).toContainText(text.missing);
      await expect(tasks.locator('th[scope="rowgroup"]').filter({ hasText: text.noTask })).toHaveCount(1);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
      await headers.nth(0).locator('a').click();
      await expect(page).toHaveURL(/#\/consumo\/task\/CON-1$/);
      await expect(page.locator('#task-title')).toContainText('Tarea con consumo');
    });

    test('colour is an extra: bars and marks are decorative, patterned and proportional, and the legend and figures stay in text', async ({ page }) => {
      await open(page);
      const model = page.getByRole('region', { name: text.byModel });
      const rows = model.locator('tbody tr');
      await expect(page.locator('.usage-legend')).toHaveCount(3);
      await expect(page.locator('.usage-legend').first()).toBeVisible();
      await expect(page.locator('.usage-legend').first()).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('.usage-legend').first().locator('.usage-legend-item')).toHaveText([text.cols[1], text.cols[2], text.cols[3], text.cols[4]]);
      for (const decorative of await page.locator('.usage-bar, .usage-mark').all()) await expect(decorative).toHaveAttribute('aria-hidden', 'true');
      // One bar and one mark per model row; the figure stays in the cell.
      await expect(rows.locator('.usage-bar')).toHaveCount(3);
      await expect(rows.locator('.usage-mark')).toHaveCount(3);
      await expect(rows.nth(0).locator('td').last()).toHaveText(nf.format((1234 + 300 + 55) * 3171));
      // Proportional: the biggest model fills the track; the smaller ones are shorter, in the order of their totals.
      const widths = await rows.locator('.usage-bar-fill').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width));
      const track = await rows.first().locator('.usage-bar').evaluate((n) => n.getBoundingClientRect().width);
      expect(widths[0]).toBeCloseTo(track, 0);
      expect(widths[1]).toBeLessThan(widths[0]);
      expect(widths[2]).toBeLessThan(widths[1]);
      // Each segment has a pattern or a solid colour that differs from its neighbours, and the marks differ by colour and shape.
      const styles = await page.locator('.usage-legend').first().locator('.usage-swatch').evaluateAll((nodes) => nodes.map((n) => {
        const s = getComputedStyle(n);
        return `${s.backgroundColor}|${s.backgroundImage}`;
      }));
      expect(new Set(styles).size).toBe(4);
      expect(styles[0]).toMatch(/\|none$/);
      for (const other of styles.slice(1)) expect(other).not.toMatch(/\|none$/);
      const marks = await rows.locator('.usage-mark').evaluateAll((nodes) => nodes.map((n) => {
        const s = getComputedStyle(n);
        return `${s.backgroundColor}|${s.borderRadius}|${s.clipPath}`;
      }));
      expect(new Set(marks).size).toBe(3);
      // Segments hold a share of the bar in the model's counters, and the task rows have a bar too.
      expect(await rows.first().locator('.usage-seg').count()).toBeGreaterThan(0);
      const taskRegion = page.getByRole('region', { name: text.byTask });
      await expect(taskRegion.locator('.usage-bar')).toHaveCount(await taskRegion.locator('tbody tr').count());
      await expect(page.getByRole('region', { name: text.byDay }).locator('tbody .usage-bar')).toHaveCount(4);
    });

    test('chart per day: one decorative column per day stacked by model with the colours of the marks, a text summary and the figures in the table', async ({ page }) => {
      await open(page);
      const title = page.locator('.usage-chart-title');
      await expect(title).toHaveText(text.chartTitle);
      // Not a heading: «main h2» stays the three tables.
      await expect(page.locator('main h2')).toHaveCount(3);
      const summary = page.locator('#usage-chart-summary');
      const total = (1234 + 300 + 55 + 87 + 9 + 41) * 3171;
      await expect(summary).toContainText(nf.format(total));
      await expect(summary).toContainText(text.daysWith);
      await expect(summary).toContainText(`${localDay(new Date())}`);
      await expect(summary).toContainText(nf.format((1234 + 87) * 3171));
      await expect(summary).toContainText(text.tableHint);
      const chart = page.locator('.usage-chart');
      await expect(chart).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('.usage-chart-legend')).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('.usage-chart-legend .usage-legend-item')).toHaveText(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-4-5-20251001']);
      await expect(page.locator('.usage-chart-legend .usage-mark')).toHaveCount(3);
      // The 30 days of the period, empty days included; only the 4 days with usage have segments.
      const cols = chart.locator('.usage-chart-col');
      await expect(cols).toHaveCount(30);
      await expect(chart.locator('.usage-chart-bar')).toHaveCount(4);
      await expect(cols.last().locator('.usage-chart-seg')).toHaveCount(2);
      await expect(cols.last().locator('.usage-chart-seg').first()).toHaveClass(/usage-chart-seg-opus/);
      await expect(cols.last().locator('.usage-chart-seg').last()).toHaveClass(/usage-chart-seg-sonnet/);
      await expect(cols.last().locator('.usage-chart-day')).toHaveText(String(new Date().getDate()));
      // Heights are proportional to the day total and the biggest day fills the plot.
      const heights = await chart.locator('.usage-chart-bar').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
      const plot = await cols.last().locator('.usage-chart-plot').evaluate((n) => n.getBoundingClientRect().height);
      expect(Math.max(...heights)).toBeCloseTo(plot - 1, 0);
      expect(heights.slice().sort((a, b) => b - a)[1] / Math.max(...heights)).toBeCloseTo(3550 / 13210, 1);
      // Same colours as the marks of the legend, one per family.
      const colours = await page.evaluate(() => {
        const bg = (n: Element) => getComputedStyle(n).backgroundColor;
        const marks = [...document.querySelectorAll('.usage-chart-legend .usage-mark')].map(bg);
        const segs = ['opus', 'sonnet', 'haiku'].map((f) => bg(document.querySelector(`.usage-chart-seg-${f}`)!));
        return { marks, segs };
      });
      expect(colours.segs).toEqual(colours.marks);
      expect(new Set(colours.segs).size).toBe(3);
      // The «Por día» table has the models of each day (mark, name and total), and the figures.
      const dayRow = page.getByRole('region', { name: text.byDay }).locator('tbody tr').filter({ hasText: localDay(new Date()) });
      await expect(dayRow.locator('th .usage-day-models li')).toHaveText([`claude-opus-5-5 · ${text.claude} · ${nf.format(1234 * 3171)}`, `claude-sonnet-5-5 · ${text.claude} · ${nf.format(87 * 3171)}`]);
      await expect(dayRow.locator('th .usage-mark')).toHaveCount(2);
      for (const mark of await dayRow.locator('th .usage-mark').all()) await expect(mark).toHaveAttribute('aria-hidden', 'true');
      // 30 days fit: the chart is not a tab stop nor a region.
      const scroller = page.locator('.usage-chart-scroll');
      await expect(scroller).not.toHaveAttribute('tabindex', /.*/);
      await expect(scroller).not.toHaveAttribute('role', /.*/);
    });

    test('chart per day: many days scroll inside their own region, which the keyboard reaches, and the page never scrolls sideways', async ({ page }) => {
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 800 });
        await open(page);
        await page.getByRole('combobox', { name: text.period }).selectOption({ label: text.allTime });
        const cols = page.locator('.usage-chart-col');
        await expect(cols).toHaveCount(121);
        const region = page.getByRole('region', { name: text.chartTitle });
        await expect(region).toHaveAttribute('tabindex', '0');
        await expect(region).toHaveAccessibleDescription(new RegExp(text.tableHint));
        const { scroll, client, left } = await region.evaluate((n) => ({ scroll: n.scrollWidth, client: n.clientWidth, left: n.scrollLeft }));
        expect(scroll).toBeGreaterThan(client);
        expect(left, 'the latest days are in view').toBeGreaterThan(0);
        await region.focus();
        await expect(region).toBeFocused();
        await noHorizontalScroll(page);
        // Each month shows its name at its first day.
        expect(await page.locator('.usage-chart-month').allInnerTexts()).toContain(new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), 1))));
      }
    });

    test('the period changes the data, is announced, and is remembered per project', async ({ page }) => {
      await open(page);
      const period = page.getByRole('combobox', { name: text.period });
      const days = page.getByRole('region', { name: text.byDay }).locator('tbody tr');
      await expect(days).toHaveCount(4);
      await period.selectOption({ label: text.last7 });
      await expect(days).toHaveCount(4);
      await expect(page.locator('#live-text')).toContainText(text.announce);
      await expect(period).toBeFocused();
      await period.selectOption({ label: text.last90 });
      await expect(days).toHaveCount(5);
      await period.selectOption({ label: text.allTime });
      await expect(days).toHaveCount(6);
      await expect(page.getByRole('region', { name: text.byModel }).locator('tfoot td').last()).toHaveText(nf.format(5_002_426 * 3171));
      await page.reload();
      await expect(page.getByRole('combobox', { name: text.period })).toHaveValue('all');
      await expect(days).toHaveCount(6);
    });

    test('source: both sources by default with a text label per row, a native selector with a label, announced and remembered', async ({ page }) => {
      await open(page, 'consumo-capy');
      const source = page.getByRole('combobox', { name: text.source });
      await expect(source).toHaveValue('all');
      await expect(source.locator('option')).toHaveText([text.all, text.claude, text.capy]);
      await expect(page.locator('.usage-note')).toContainText(text.syncedNote);
      const model = page.getByRole('region', { name: text.byModel });
      await expect(model.locator('tbody th[scope="row"]')).toHaveText([`claude-opus-5-5 · ${text.claude}`, `claude-opus-5-5 · ${text.capy}`, `claude-sonnet-5-5 · ${text.capy}`]);
      await expect(totalOf(page, 'model')).toHaveText(nf.format(1500));
      await expect(totalOf(page, 'task')).toHaveText(nf.format(1500));
      await expect(totalOf(page, 'day')).toHaveText(nf.format(1500));
      await expect(page.locator('#usage-chart-summary')).toContainText(nf.format(1500));

      await source.selectOption({ label: text.capy });
      await expect(page.locator('#live-text')).toContainText(text.announceCapy);
      await expect(source).toBeFocused();
      await expect(model.locator('tbody th[scope="row"]')).toHaveText(['claude-opus-5-5', 'claude-sonnet-5-5']);
      await expect(page.locator('.usage-agent-tag')).toHaveCount(0);
      await expect(totalOf(page, 'model')).toHaveText(nf.format(500));
      await expect(page.locator('#usage-chart-summary')).toContainText(text.capy);
      await expect(page.getByRole('region', { name: text.byTask }).locator('tbody tr.usage-task th').first()).toContainText('CAP-1');

      await page.reload();
      await expect(page.getByRole('combobox', { name: text.source })).toHaveValue('capy');
      await page.getByRole('combobox', { name: text.source }).selectOption({ label: text.claude });
      await expect(totalOf(page, 'model')).toHaveText(nf.format(1000));
      await expect(model.locator('tbody th[scope="row"]')).toHaveText(['claude-opus-5-5']);
    });

    test('source: the selector works with the keyboard and the controls wrap without sideways scroll at 320 px', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await open(page, 'consumo-capy');
      const period = page.getByRole('combobox', { name: text.period });
      const source = page.getByRole('combobox', { name: text.source });
      await period.focus();
      await page.keyboard.press('Tab');
      await expect(source).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(source).toHaveValue('claude');
      await expect(source).toBeFocused();
      await noHorizontalScroll(page);
      for (const box of [await period.boundingBox(), await source.boundingBox()]) expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    });

    test('no usage in the project shows the empty state and no tables', async ({ page }) => {
      await open(page, 'demo-app');
      await expect(page.locator('main .empty')).toHaveText(text.empty);
      await expect(page.locator('main table')).toHaveCount(0);
      await expect(page.getByRole('combobox', { name: text.period })).toBeVisible();
    });

    test('a read error shows the alert with a retry that recovers', async ({ page }) => {
      let fail = true;
      await page.route('**/api/projects/consumo/usage*', (route) => (fail ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.continue()));
      await page.goto(`${base(lang)}/#/consumo/usage`);
      await expect(page.getByRole('alert')).toBeVisible();
      fail = false;
      await page.getByRole('button', { name: text.retry }).click();
      await expect(page.locator('main h1')).toHaveText(text.tab);
      await expect(page.locator('main table')).toHaveCount(3);
    });

    test('keyboard: Tab walks the source, each table and the task links in order', async ({ page }) => {
      await open(page);
      await page.getByRole('combobox', { name: text.source }).focus();
      const seen: string[] = [];
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press('Tab');
        seen.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-labelledby') ?? document.activeElement?.tagName ?? ''));
      }
      expect(seen).toEqual(['usage-model', 'usage-task', 'A', 'A', 'usage-day']);
    });

    for (const width of [320, 640]) {
      test(`at ${width} px the page does not scroll sideways and the tables scroll inside their region`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await open(page);
        await noHorizontalScroll(page);
        const region = page.getByRole('region', { name: text.byTask });
        const { scroll, client } = await region.evaluate((n) => ({ scroll: n.scrollWidth, client: n.clientWidth }));
        if (width === 320) expect(scroll).toBeGreaterThan(client);
        await region.focus();
        await expect(region).toBeFocused();
        await noHorizontalScroll(page);
      });
    }

    test('a refresh with the page open keeps the period and the focus', async ({ page }) => {
      await open(page);
      const period = page.getByRole('combobox', { name: text.period });
      await period.selectOption({ label: text.last90 });
      await period.focus();
      const dir = join(e2eHome(lang), 'projects', 'consumo', 'usage');
      const file = join(dir, readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort().at(-1)!);
      const original = readFileSync(file);
      const today = localDay(new Date());
      appendFileSync(file, `${JSON.stringify({ v: 1, day: today, agent: 'claude', model: 'claude-live-test', task: null, via: 'none', shared: [], in: 1, out: 1, cacheRead: 1, cacheWrite: 1, messages: 1 })}\n`);
      try {
        await expect(page.getByRole('region', { name: text.byModel }).getByText('claude-live-test')).toBeVisible({ timeout: 10_000 });
        await expect(period).toHaveValue('90');
        await expect(period).toBeFocused();
      } finally {
        writeFileSync(file, original);
      }
    });
  });
}
