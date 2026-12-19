import { test, expect, type Page } from '@playwright/test';

// TEC13 — un trabajo del agente que termina con la página oculta deja señal en el icono, y
// convive con el número de tarjetas pendientes, que usa el mismo badge. `setAppBadge` va
// simulado; el trabajo es uno real de jobs.js con un `run` que el test resuelve a mano.

const DUE = 3;

async function fakes(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    let vis = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
    w.__setVisible = (on: boolean) => { vis = on ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); };
    w.__badge = null;      // lo que enseña el icono; null = nada
    w.__writes = 0;
    Object.assign(Navigator.prototype, {
      setAppBadge: async (n?: number) => { w.__badge = n; w.__writes++; },
      clearAppBadge: async () => { w.__badge = null; w.__writes++; },
    });
    // Ni permiso ni notificación: solo el badge.
    w.__notif = 0;
    if (w.Notification) w.Notification.requestPermission = async () => { w.__notif++; return 'denied'; };
    if (w.ServiceWorkerRegistration) w.ServiceWorkerRegistration.prototype.showNotification = async () => { w.__notif++; };
  });
}

async function setup(page: Page, due = DUE) {
  await fakes(page);
  await page.goto('/index.html');
  await page.waitForSelector('.lib-empty .lib-upload');
  await page.evaluate(async (due) => {
    const DB: any = await import('/js/ai/db.js');
    const Lib: any = await import('/js/library/store.js');
    const Srs: any = await import('/js/ai/srs.js');
    const Study: any = await import('/js/ai/study.js');
    if (due) {
      const now = Date.now();
      await Lib.putBook({ id: 'bk', title: 'Libro', format: 'epub', fileName: 'bk.epub', addedAt: now, lastOpenedAt: now, progress: 0, status: 'reading', shelfIds: [] });
      const cards = Array.from({ length: due }, (_, i) => ({
        uid: `c${i}`, type: 'basic', front: `q${i}`, back: 'a', chapter: '', src: '',
        srs: { reps: 2, lapses: 0, interval: 3, due: Srs.dayOf(now), lastReview: now - 3 * 86400000, stability: 3, difficulty: 5 },
      }));
      await DB.addDeck({ bookId: 'bk', name: 'Mazo', cardType: 'basic', scope: '', cards });
    }
    await Study.syncBadge();
  }, due);
  expect(await badge(page)).toBe(due || null);
}

const badge = (page: Page) => page.evaluate(() => (window as any).__badge);
const setVisible = (page: Page, on: boolean) => page.evaluate((on) => (window as any).__setVisible(on), on);

async function startJob(page: Page) {
  await page.evaluate(async () => {
    const Jobs: any = await import('/js/ai/jobs.js');
    const w = window as any;
    Jobs.start({
      bookId: 'bk', kind: 'summary', label: 'el resumen', params: {}, persist: false,
      run: ({ signal }: any) => new Promise((ok, ko) => {
        w.__finish = () => ok({ ok: true });
        w.__fail = () => ko(new Error('sin red'));
        signal.addEventListener('abort', () => ko(new DOMException('x', 'AbortError')));
      }),
    });
  });
}
const finish = (page: Page) => page.evaluate(() => (window as any).__finish());
// Deja correr lo que hubiera pendiente, para poder afirmar que algo NO pasó.
const settle = (page: Page) => page.evaluate(() => new Promise((r) => setTimeout(r, 200)));

test('termina oculta: se suma a las tarjetas, y al volver queda solo su número', async ({ page }) => {
  await setup(page);
  await startJob(page);
  await setVisible(page, false);
  await finish(page);
  await expect.poll(() => badge(page)).toBe(DUE + 1);
  await setVisible(page, true);
  await expect.poll(() => badge(page)).toBe(DUE);
  expect(await page.evaluate(() => (window as any).__notif)).toBe(0);
});

test('sin tarjetas pendientes: señal al terminar y el icono limpio al volver', async ({ page }) => {
  await setup(page, 0);
  await startJob(page);
  await setVisible(page, false);
  await finish(page);
  await expect.poll(() => badge(page)).toBe(1);
  await setVisible(page, true);
  await expect.poll(() => badge(page)).toBe(null);
});

test('un trabajo que falla con la página oculta también avisa', async ({ page }) => {
  await setup(page);
  await startJob(page);
  await setVisible(page, false);
  await page.evaluate(() => (window as any).__fail());
  await expect.poll(() => badge(page)).toBe(DUE + 1);
});

test('termina a la vista: no marca, ni al ocultar la app después', async ({ page }) => {
  await setup(page);
  await startJob(page);
  await finish(page);
  await settle(page);
  expect(await badge(page)).toBe(DUE);
  await setVisible(page, false);
  // jobs.js re-emite el mismo trabajo al recargar artefactos (p. ej. tras un sync).
  await page.evaluate(async () => { const J: any = await import('/js/ai/jobs.js'); await J.loadForBook('bk'); });
  await settle(page);
  expect(await badge(page)).toBe(DUE);
});

test('cancelarlo no deja señal', async ({ page }) => {
  await setup(page);
  await startJob(page);
  await setVisible(page, false);
  await page.evaluate(async () => { const J: any = await import('/js/ai/jobs.js'); J.cancel(); });
  await settle(page);
  expect(await badge(page)).toBe(DUE);
});

test('repintar las tarjetas con la app oculta no borra la señal del trabajo', async ({ page }) => {
  await setup(page);
  await startJob(page);
  await setVisible(page, false);
  await finish(page);
  await expect.poll(() => badge(page)).toBe(DUE + 1);
  await page.evaluate(async () => { const S: any = await import('/js/ai/study.js'); await S.syncBadge(); });
  expect(await badge(page)).toBe(DUE + 1);
});

test('si el sistema mata la página después de avisar, al reabrir se quita la señal', async ({ page }) => {
  await setup(page);
  await startJob(page);
  await setVisible(page, false);
  await finish(page);
  await expect.poll(() => badge(page)).toBe(DUE + 1);
  await page.reload();       // página nueva, sin memoria de la anterior
  await expect.poll(() => badge(page)).toBe(DUE);
  expect(await page.evaluate(() => localStorage.getItem('bookreader_badge_job'))).toBe(null);
});

test('sin la API del badge no hay error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    delete (Navigator.prototype as any).setAppBadge;
    delete (Navigator.prototype as any).clearAppBadge;
    let vis = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
    (window as any).__setVisible = (on: boolean) => { vis = on ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); };
  });
  await page.goto('/index.html');
  await page.waitForSelector('.lib-empty .lib-upload');
  expect(await page.evaluate(() => 'setAppBadge' in navigator)).toBe(false);
  await startJob(page);
  await setVisible(page, false);
  await finish(page);
  await setVisible(page, true);
  await settle(page);
  expect(errors).toEqual([]);
});
