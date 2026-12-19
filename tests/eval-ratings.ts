import { expect, type Page } from '@playwright/test';

// Las puntuaciones de la atenuación para el runner de evals (tests/evals.spec.ts). Viven aparte
// para poder probar la espera sin API (tests/attenuation.spec.ts): ver TEC9.

export const countRatings = (page: Page): Promise<number> => page.evaluate(async () => {
  const DB: any = await import('/js/ai/db.js' as any);
  return (await DB.getAll('ratings')).length;
});

// Espera a que haya puntuaciones; devuelve si llegaron. `expect.poll` y NO
// `page.waitForFunction(async …)`: ese no espera a la promesa del predicado, la ve como un valor
// verdadero y vuelve a la primera. Así el runner anotaba «ratings a los 680 ms» con la llamada
// aún en el aire, y su ausencia final parecía un borrado.
export async function waitForRatings(page: Page, timeout: number): Promise<boolean> {
  try {
    await expect.poll(() => countRatings(page), { timeout }).toBeGreaterThan(0);
    return true;
  } catch {
    return false;
  }
}
