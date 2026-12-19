import { test, expect, type Page } from '@playwright/test';
import path from 'path';

// TEC12 — pantalla encendida mientras hay un libro abierto. `navigator.wakeLock` va simulado:
// cuenta peticiones y bloqueos vivos, y se comporta como el navegador (suelta al ocultarse la
// página, deniega si está oculta). Lo que decide es `live`: 1 leyendo, 0 fuera.

const EPUB_PATH = path.join(__dirname, 'test.epub');
const PDF_PATH = path.join(__dirname, 'test.pdf');

async function fakeWakeLock(page: Page, mode: 'ok' | 'denied' | 'slow' | 'missing' = 'ok') {
  await page.addInitScript((mode) => {
    const w = window as any;
    let vis = 'visible';
    const locks = new Set<any>();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
    w.__wl = { requests: 0, live: () => locks.size, settle: [] as (() => void)[], errors: [] as string[], mode };
    w.__setVisible = (on: boolean) => {
      vis = on ? 'visible' : 'hidden';
      if (!on) for (const l of [...locks]) l.release();
      document.dispatchEvent(new Event('visibilitychange'));
    };
    window.addEventListener('unhandledrejection', (e) => w.__wl.errors.push(String(e.reason)));
    const api = {
      request: async () => {
        w.__wl.requests++;
        if (w.__wl.mode === 'slow') await new Promise<void>((r) => w.__wl.settle.push(r));
        if (w.__wl.mode === 'denied' || vis !== 'visible') throw new DOMException('denegado', 'NotAllowedError');
        const l = new EventTarget() as any;
        l.released = false;
        l.release = async () => {
          if (l.released) return;
          l.released = true; locks.delete(l); l.dispatchEvent(new Event('release'));
        };
        locks.add(l);
        return l;
      },
    };
    Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => (mode === 'missing' ? undefined : api) });
  }, mode);
}

async function openFile(page: Page, file: string) {
  await page.goto('/index.html');
  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(file);
  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 30000 });
}

const live = (page: Page) => page.evaluate(() => (window as any).__wl.live());
const requests = (page: Page) => page.evaluate(() => (window as any).__wl.requests);
const setVisible = (page: Page, on: boolean) => page.evaluate((on) => (window as any).__setVisible(on), on);
async function closeBook(page: Page) {
  await page.evaluate(() => document.getElementById('library-btn')!.click());
  await expect(page.locator('body')).not.toHaveClass(/reading/);
}

for (const [name, file] of [['EPUB', EPUB_PATH], ['PDF', PDF_PATH]]) {
  test(`${name}: se pide al abrir y se suelta al cerrar`, async ({ page }) => {
    await fakeWakeLock(page);
    await openFile(page, file);
    await expect.poll(() => live(page)).toBe(1);
    await closeBook(page);
    await expect.poll(() => live(page)).toBe(0);
  });
}

test('en la biblioteca no se pide, tampoco al volver a primer plano', async ({ page }) => {
  await fakeWakeLock(page);
  await page.goto('/index.html');
  await page.waitForSelector('.lib-empty .lib-upload');
  await setVisible(page, false);
  await setVisible(page, true);
  expect(await requests(page)).toBe(0);
});

test('al volver a primer plano se pide otra vez; con el libro ya cerrado, no', async ({ page }) => {
  await fakeWakeLock(page);
  await openFile(page, EPUB_PATH);
  await expect.poll(() => live(page)).toBe(1);
  await setVisible(page, false);
  expect(await live(page)).toBe(0);
  await setVisible(page, true);
  await expect.poll(() => live(page)).toBe(1);

  await closeBook(page);
  const before = await requests(page);
  await setVisible(page, false);
  await setVisible(page, true);
  expect(await requests(page)).toBe(before);
  expect(await live(page)).toBe(0);
});

test('cerrar el libro con la petición en vuelo no deja la pantalla retenida', async ({ page }) => {
  await fakeWakeLock(page, 'slow');
  await openFile(page, EPUB_PATH);
  await expect.poll(() => requests(page)).toBe(1);
  await closeBook(page);
  const got = await page.evaluate(async () => {
    const wl = (window as any).__wl;
    wl.settle.forEach((r: () => void) => r());
    await new Promise((r) => setTimeout(r, 50));
    return wl.live();
  });
  expect(got).toBe(0);
});

test('ocultar y volver con la petición en vuelo acaba con un solo bloqueo', async ({ page }) => {
  await fakeWakeLock(page, 'slow');
  await openFile(page, EPUB_PATH);
  await expect.poll(() => requests(page)).toBe(1);
  // La primera se deniega (el sistema la resuelve tarde) y el lector ya ha vuelto: hay que reintentar.
  await setVisible(page, false);
  await setVisible(page, true);
  await page.evaluate(() => {
    const wl = (window as any).__wl;
    wl.mode = 'denied';
    wl.settle.shift()();
    queueMicrotask(() => { wl.mode = 'ok'; });
  });
  await expect.poll(() => live(page)).toBe(1);
  expect(await requests(page)).toBe(2);
});

for (const [name, mode] of [['denegado (batería baja)', 'denied'], ['sin la API', 'missing']] as const) {
  test(`${name}: se lee igual y sin error visible`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fakeWakeLock(page, mode);
    await openFile(page, EPUB_PATH);
    if (mode === 'denied') await expect.poll(() => requests(page)).toBe(1);
    await setVisible(page, false);
    await setVisible(page, true);
    await expect(page.locator('body')).toHaveClass(/reading/);
    await expect(page.locator('.ai-toast, .dlg-ok')).toHaveCount(0);
    await closeBook(page);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => (window as any).__wl.errors)).toEqual([]);
  });
}
