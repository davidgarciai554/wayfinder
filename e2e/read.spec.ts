import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { E2E_HOME, E2E_PORTS } from './paths.ts';

async function noHorizontalScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll, 'no horizontal page scroll').toBeLessThanOrEqual(client);
}

test.describe('web board (read-only)', () => {
  test('home lists both projects and the board shows columns, counts and flags', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible();
    await page.getByRole('link', { name: 'wayfinder', exact: true }).last().click();
    await expect(page).toHaveURL(/#\/wayfinder\/board$/);
    await expect(page.getByRole('heading', { level: 1, name: 'wayfinder' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');

    for (const name of ['Propuestas', 'Por hacer', 'En curso', 'Hechas']) {
      await expect(page.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await expect(page.locator('#col-proposed .count')).toHaveText('2');
    await expect(page.locator('#column-done .card')).toHaveCount(10);
    await expect(page.getByRole('button', { name: 'Ver todas las hechas (12)' })).toBeVisible();
    await expect(page.getByText('Aprobada por chat').first()).toBeVisible();
    await expect(page.getByText('Aprobada pese a aviso').first()).toBeVisible();
    await expect(page.getByText('Modificada fuera de Wayfinder').first()).toBeVisible();
    await expect(page.getByText(/Tareas ilegibles: 1/)).toBeVisible();
    await expect(page.getByText('projects/wayfinder/tasks/WF-99-rota.md')).toBeVisible();
    await expect(page.locator('main .notice')).toContainText('falta el id o no es válido');
    await expect(page.locator('#column-discarded')).toHaveCount(0);
    await expect(page.locator('#banner')).toBeHidden();

    await page.getByRole('button', { name: 'Ver todas las hechas (12)' }).click();
    await expect(page.locator('#column-done .card')).toHaveCount(12);
    await page.getByLabel('Mostrar descartadas').check();
    await expect(page.locator('#column-discarded .card-title')).toHaveText('Idea descartada');
  });

  test('task content is rendered as safe Markdown and titles as text', async ({ page }) => {
    page.on('dialog', (d) => d.dismiss());
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/wayfinder/board');
    await page.getByRole('link', { name: '<img src=x onerror=window.__xss=1>' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '<img src=x onerror=window.__xss=1>' })).toBeVisible();
    await expect(page.locator('#task-description .prose')).toContainText('<script>window.__xss=2</script>');
    await expect(page.locator('.history .prose').last()).toContainText('<img src=x onerror=window.__xss=4>');
    await expect(page.locator('.detail .prose a[href^="javascript"]')).toHaveCount(0);
    await expect(page.locator('.detail .prose h2', { hasText: 'Encabezado' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test('keyboard only: open a task in a modal over the board and return focus to its card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/wayfinder/board');
    await expect(page.locator('.card').first()).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();
    const target = page.getByRole('link', { name: 'Añadir filtro por prioridad al tablero' });
    await target.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/task\/WF-3$/);
    const dialog = page.getByRole('dialog', { name: 'Añadir filtro por prioridad al tablero' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#task-title')).toBeFocused();
    await expect(page.locator('.detail')).toContainText('Alta');
    await expect(page.locator('.detail img')).toHaveAttribute('alt', 'Filtro desplegado');
    await expect(page.locator('.card[aria-current="true"] .card-title')).toHaveText('Añadir filtro por prioridad al tablero');
    await page.getByRole('button', { name: 'Cerrar el detalle' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/board$/);
    await expect(dialog).toBeHidden();
    await expect(target).toBeFocused();
    // Esc closes it too.
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/board$/);
    await expect(target).toBeFocused();
  });

  test('narrow screens open the task as a full-screen modal and never scroll horizontally', async ({ page }) => {
    for (const width of [320, 640]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/#/wayfinder/board');
      await expect(page.locator('.card').first()).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Ir a columna' })).toBeVisible();
      await noHorizontalScroll(page);
    }
    await page.goto('/#/wayfinder/task/WF-3');
    const dialog = page.getByRole('dialog', { name: 'Añadir filtro por prioridad al tablero' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#task-title')).toBeFocused();
    const box = await dialog.boundingBox();
    expect(box?.width).toBe(640);
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
    await noHorizontalScroll(page);
  });

  test('an external edit appears without reloading and keeps focus', async ({ page }) => {
    await page.goto('/#/wayfinder/board');
    const toggle = page.getByLabel('Mostrar descartadas');
    await toggle.focus();
    const dir = join(E2E_HOME, 'projects', 'wayfinder', 'tasks');
    const file = join(dir, 'WF-4-revisar-contraste-del-modo-oscuro.md');
    writeFileSync(file, readFileSync(file, 'utf8').replace('Revisar contraste del modo oscuro', 'Contraste revisado desde fuera'));
    await expect(page.getByRole('link', { name: 'Contraste revisado desde fuera' })).toBeVisible({ timeout: 3000 });
    await expect(toggle).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: /Actualizado/ })).toBeVisible();
  });

  test('a lost connection shows a persistent banner with Retry', async ({ page }) => {
    await page.goto('/#/wayfinder/board');
    await expect(page.locator('.card').first()).toBeVisible();
    await expect(page.locator('#banner')).toBeHidden();
    await page.route('**/api/events', (route) => route.abort());
    await page.reload();
    await expect(page.getByRole('alert').filter({ hasText: 'Sin conexión con Wayfinder' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  });

  test('log, screenshots (with viewer) and project pages', async ({ page }) => {
    await page.goto('/#/wayfinder/log');
    await expect(page.getByRole('heading', { level: 1, name: 'Bitácora' })).toBeVisible();
    await expect(page.locator('.day').first()).toContainText('Implementado el filtro');

    await page.getByRole('link', { name: 'Capturas' }).click();
    const opener = page.getByRole('button', { name: 'Ampliar: Filtro desplegado' });
    await expect(opener).toBeVisible();
    await opener.click();
    await expect(page.getByRole('dialog', { name: 'Filtro desplegado' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(opener).toBeFocused();

    await page.getByRole('link', { name: 'Proyecto', exact: true }).click();
    await expect(page.getByText('Gestor de tareas en Markdown.')).toBeVisible();
    await expect(page.getByText('github.com/example/wayfinder · prefijo WF')).toBeVisible();
  });

  test('empty project shows an actionable empty state', async ({ page }) => {
    await page.goto('/#/demo-app/board');
    await expect(page.getByText('Aún no hay tareas. Pide a Claude que proponga ideas.')).toBeVisible();
    await page.goto('/#/nope/board');
    await expect(page.locator('main').getByRole('alert')).toContainText('No existe el proyecto «nope»');
  });

  test('accessibility tree of the board columns', async ({ page }) => {
    await page.goto('/#/wayfinder/board');
    await expect(page.locator('#column-in-progress')).toMatchAriaSnapshot(`
      - region "En curso 1":
        - heading "En curso 1" [level=2]
        - list:
          - listitem:
            - link "Galería de capturas por proyecto"
    `);
  });

  test('screenshots for visual review (light/dark, 320/768/1280)', async ({ browser }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      for (const width of [320, 768, 1280]) {
        const context = await browser.newContext({ colorScheme, reducedMotion: 'reduce', viewport: { width, height: 900 } });
        const page = await context.newPage();
        await page.goto('/#/wayfinder/board');
        await expect(page.locator('.card').first()).toBeVisible();
        await page.screenshot({ path: `test-results/review/board-${colorScheme}-${width}.png`, fullPage: true });
        if (width === 1280) {
          await page.goto('/#/wayfinder/task/WF-3');
          await expect(page.locator('#task-title')).toBeVisible();
          await page.screenshot({ path: `test-results/review/task-${colorScheme}-${width}.png` });
        }
        await context.close();
      }
    }
  });

  test('English board: same flow, no Spanish text and no raw keys', async ({ page }) => {
    await page.goto(`http://127.0.0.1:${E2E_PORTS.en}/#/wayfinder/board`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    for (const name of ['Proposals', 'To do', 'In progress', 'Done']) {
      await expect(page.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await expect(page.locator('main .notice')).toContainText('missing or invalid id');
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/\b(web|status|reason)\.[a-z]/);
    expect(text).not.toMatch(/Propuestas|Por hacer|Tablero|Bitácora|Mostrar descartadas|Sin aprobar/);
  });

  test('WAY-15: a blocked task says so in text on its card, and the detail links each dependency with its status', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/dependencias/board');
    const blockedCard = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Usar la base' }) });
    await expect(blockedCard).toContainText('Bloqueada por DEP-1');
    const freeCard = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Ya libre' }) });
    await expect(freeCard).not.toContainText('Bloqueada');

    await page.getByRole('link', { name: 'Usar la base' }).click();
    const dialog = page.getByRole('dialog', { name: 'Usar la base' });
    const deps = dialog.locator('dd .dep-list');
    await expect(deps.getByRole('listitem')).toHaveCount(1);
    await expect(deps).toContainText('DEP-1 · Preparar la base');
    await expect(deps.locator('.pill')).toHaveText('Por hacer');
    await deps.getByRole('link', { name: /DEP-1 · Preparar la base/ }).click();
    await expect(page).toHaveURL(/#\/dependencias\/task\/DEP-1$/);
    await expect(page.getByRole('dialog', { name: 'Preparar la base' })).toBeVisible();
    await expect(page.getByRole('dialog').locator('.dep-list')).toHaveCount(0);

    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/#/dependencias/task/DEP-2');
    await expect(page.getByRole('dialog').locator('.dep-list')).toBeVisible();
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll).toBeLessThanOrEqual(client);

    await page.goto(`http://127.0.0.1:${E2E_PORTS.en}/#/dependencias/board`);
    await expect(page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Usar la base' }) })).toContainText('Blocked by DEP-1');
  });

  test('WAY-42: «Solo listas para empezar» works by keyboard, sorts by priority, says it is on and is kept per project', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/listas/board');
    await expect(page.locator('.card')).toHaveCount(7);
    const toggle = page.getByLabel('Solo listas para empezar');
    await toggle.focus();
    await page.keyboard.press('Space');
    const note = page.locator('.board-area').getByRole('status');
    await expect(note.locator('span')).toHaveText('Filtro activo: listas para empezar. Tareas visibles: 3.');
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeFocused();
    await expect(page.locator('.card .card-title')).toHaveText(['Lista alta', 'Libre por hecha', 'Lista baja']);
    await expect(page.locator('#col-proposed')).toHaveCount(0);
    await expect(page.locator('.jump a')).toHaveCount(1);

    // Combined with the tag filter.
    await page.getByLabel('Etiqueta', { exact: true }).selectOption('web');
    await expect(note.locator('span')).toHaveText('Filtros activos: listas para empezar y etiqueta «web». Tareas visibles: 2.');
    await expect(page.locator('.card .card-title')).toHaveText(['Lista alta', 'Lista baja']);

    await page.reload();
    await expect(page.getByLabel('Solo listas para empezar')).toBeChecked();
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(page.locator('.board-area').getByRole('status')).toHaveCount(0);
    await expect(page.getByLabel('Solo listas para empezar')).not.toBeChecked();
    await expect(page.locator('.card')).toHaveCount(7);

    // Another project keeps its own choice.
    await page.goto('/#/dependencias/board');
    await expect(page.getByLabel('Solo listas para empezar')).not.toBeChecked();
  });

  test('WAY-14: tags show as a named list on the card and the detail; the tag filter works by keyboard and says it is on', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/etiquetas/board');
    const card = (title: string) => page.locator('.card').filter({ has: page.getByRole('link', { name: title }) });
    await expect(card('Aviso del hook').getByRole('list', { name: 'Etiquetas' }).getByRole('listitem')).toHaveText(['hooks', 'mcp']);
    await expect(card('Sin etiquetas').getByRole('list', { name: 'Etiquetas' })).toHaveCount(0);

    // A native select with its label: options sorted, «Todas» first.
    const filter = page.getByLabel('Etiqueta', { exact: true });
    await expect(filter.locator('option')).toHaveText(['Todas', 'hooks', 'mcp', 'web']);
    await filter.focus();
    await filter.selectOption('mcp');
    const note = page.locator('.board-area').getByRole('status');
    await expect(note.locator('span')).toHaveText('Filtro activo: etiqueta «mcp». Tareas visibles: 1.');
    await expect(note.getByRole('button', { name: 'Quitar filtro' })).toBeVisible();
    await expect(page.locator('.card')).toHaveCount(1);
    await expect(page.locator('#col-proposed .count')).toHaveText('0');
    await expect(page.locator('#col-todo .count')).toHaveText('1');
    await expect(filter).toBeFocused();
    // The discarded «mcp» task counts only once its column is shown.
    await page.getByLabel('Mostrar descartadas').check();
    await expect(note.locator('span')).toHaveText('Filtro activo: etiqueta «mcp». Tareas visibles: 2.');
    await expect(page.locator('.card')).toHaveCount(2);
    await page.getByLabel('Mostrar descartadas').uncheck();
    await expect(note.locator('span')).toHaveText('Filtro activo: etiqueta «mcp». Tareas visibles: 1.');

    // The choice survives a reload; a stored value that is not a tag falls back to all.
    await page.reload();
    await expect(page.getByLabel('Etiqueta', { exact: true })).toHaveValue('mcp');
    await page.getByRole('button', { name: 'Quitar filtro' }).click();
    await expect(page.locator('.board-area').getByRole('status')).toHaveCount(0);
    await expect(page.locator('.card')).toHaveCount(3);
    await expect(page.getByLabel('Etiqueta', { exact: true })).toBeFocused();
    await page.evaluate(() => localStorage.setItem('wayfinder.tagFilter.etiquetas', '<img src=x>'));
    await page.reload();
    await expect(page.getByLabel('Etiqueta', { exact: true })).toHaveValue('');
    await expect(page.locator('.card')).toHaveCount(3);

    await page.getByRole('link', { name: 'Filtro del tablero' }).click();
    await expect(page.getByRole('dialog', { name: 'Filtro del tablero' }).getByRole('list', { name: 'Etiquetas' })).toHaveText('web');

    // A project without tags shows no filter.
    await page.goto('/#/dependencias/board');
    await expect(page.getByLabel('Etiqueta', { exact: true })).toHaveCount(0);

    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/#/etiquetas/board');
    await page.getByLabel('Etiqueta', { exact: true }).selectOption('hooks');
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll).toBeLessThanOrEqual(client);
    const box = await page.getByLabel('Etiqueta', { exact: true }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // The clear button sizes to its text, it does not stretch across the notice.
    const clear = await page.getByRole('button', { name: 'Quitar filtro' }).boundingBox();
    expect(clear?.width ?? 999).toBeLessThan(200);
    expect(clear?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.goto(`http://127.0.0.1:${E2E_PORTS.en}/#/etiquetas/board`);
    await page.getByLabel('Tag', { exact: true }).selectOption('web');
    await expect(page.locator('.board-area').getByRole('status')).toContainText('Filter on: tag "web". Tasks shown: 1.');
    await expect(page.locator('.card').filter({ has: page.getByRole('link', { name: 'Filtro del tablero' }) }).getByRole('list', { name: 'Tags' })).toHaveText('web');
  });

  test('WAY-13: a blocked task says «Bloqueada» with its reason on the card and the detail, as text and read-only', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/bloqueos/board');
    const card = (title: string) => page.locator('.card').filter({ has: page.getByRole('link', { name: title }) });

    // Text and icon, never colour alone; the reason sits under the flags, cut to two lines.
    const stuck = card('Publicar la versión');
    await expect(stuck.locator('.tag.f-risk')).toHaveText('Bloqueada');
    await expect(stuck.locator('.tag.f-risk svg')).toHaveAttribute('aria-hidden', 'true');
    const reason = stuck.locator('.card-reason');
    await expect(reason).toContainText('Falta la clave de firma del paquete');
    const clamp = await reason.evaluate((node) => ({ shown: node.clientHeight, full: node.scrollHeight, line: parseFloat(getComputedStyle(node).lineHeight) }));
    expect(clamp.shown).toBeLessThanOrEqual(Math.ceil(clamp.line * 2) + 1);
    expect(clamp.full).toBeGreaterThan(clamp.shown);

    // A manual block and a dependency are two different flags, the manual one first.
    await expect(card('Configurar el dominio').locator('.tags .tag')).toHaveText(['Bloqueada', 'Bloqueada por BLO-2']);
    for (const title of ['Comprar el dominio', 'Valor escrito a mano']) {
      await expect(card(title)).not.toContainText('Bloqueada');
      await expect(card(title).locator('.card-reason')).toHaveCount(0);
    }
    // A hostile reason is shown as the text it is.
    await expect(card('Texto hostil').locator('.card-reason')).toHaveText('<img src=x onerror=window.__xss=8>');
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    // The web only reads the block.
    await expect(page.getByRole('button', { name: /bloque/i })).toHaveCount(0);

    // Detail: the flag in the header and the whole reason in the data, before the dependencies.
    await page.getByRole('link', { name: 'Configurar el dominio' }).click();
    const dialog = page.getByRole('dialog', { name: 'Configurar el dominio' });
    await expect(dialog.locator('.detail-head .tag.f-risk')).toHaveText('Bloqueada');
    const terms = await dialog.locator('dl.meta dt').allTextContents();
    expect(terms.indexOf('Motivo del bloqueo')).toBeGreaterThan(-1);
    expect(terms.indexOf('Motivo del bloqueo')).toBeLessThan(terms.indexOf('Depende de'));
    await expect(dialog.locator('dl.meta dt', { hasText: 'Motivo del bloqueo' }).locator('+ dd')).toHaveText('Espera la decisión sobre el proveedor de DNS.');
    await expect(dialog.getByRole('button', { name: /bloque/i })).toHaveCount(0);
    await page.goto('/#/bloqueos/task/BLO-1');
    await expect(page.getByRole('dialog').locator('dl.meta')).toContainText('antes del viernes.');
    await page.goto('/#/bloqueos/task/BLO-2');
    await expect(page.getByRole('dialog').locator('dl.meta')).not.toContainText('Motivo del bloqueo');

    // A long reason with an unbreakable address never widens the page.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/#/bloqueos/board');
    await expect(card('Publicar la versión').locator('.card-reason')).toBeVisible();
    await noHorizontalScroll(page);
    await page.goto('/#/bloqueos/task/BLO-1');
    await expect(page.getByRole('dialog').locator('dl.meta')).toContainText('antes del viernes.');
    await noHorizontalScroll(page);

    await page.goto(`http://127.0.0.1:${E2E_PORTS.en}/#/bloqueos/board`);
    await expect(card('Configurar el dominio').locator('.tags .tag')).toHaveText(['Blocked', 'Blocked by BLO-2']);
    await page.getByRole('link', { name: 'Configurar el dominio' }).click();
    await expect(page.getByRole('dialog').locator('dl.meta')).toContainText('Block reason');
    expect(await page.locator('body').innerText()).not.toMatch(/\b(web|status|reason)\.[a-z]/);
  });
});
