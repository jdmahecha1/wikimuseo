import { expect, test, type Page } from '@playwright/test';
import { PNG, responder } from '../tests/fixtures/responder';

interface Estado {
  sala: string | null;
  estado: string;
  ruta: string[];
  jugador: { x: number; z: number; yaw: number };
  puertas: { destino: string; x: number; z: number; rot: number; estado: string }[];
  salas: number;
  cuadros: number;
  geometrias: number;
  texturas: number;
  peticiones: number;
  mirando: string | null;
}

/** Sirve Wikipedia desde las respuestas grabadas y cuenta lo que intentó salir a la red. */
async function prepararRed(page: Page) {
  const externas: string[] = [];
  await page.route(/wikipedia\.org/, (route) => {
    const { status, cuerpo } = responder(route.request().url());
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route(/wikimedia\.org/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', 'es.wikipedia.org', 'thumb.wikimedia.org', 'upload.wikimedia.org'].includes(u.hostname) && !u.protocol.startsWith('data')) externas.push(r.url());
  });
  return externas;
}

const estado = (page: Page) => page.evaluate(() => (window as any).__museo.estado() as Estado);

async function entrar(page: Page, ruta: string) {
  await page.goto(`/?prueba&ligero${ruta}`);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect.poll(async () => (await estado(page)).estado).toBe('lista');
}

/**
 * Camina con la tecla W de verdad (colisiones incluidas), apuntando cada poco hacia `destino`,
 * hasta que cambie la sala o se acabe el tiempo.
 */
async function caminar(page: Page, destino: (e: Estado) => { x: number; z: number }, ms = 60_000): Promise<Estado> {
  const inicial = (await estado(page)).sala;
  await page.keyboard.down('KeyW');
  const t0 = Date.now();
  let e = await estado(page);
  try {
    while (Date.now() - t0 < ms) {
      const d = destino(e);
      await page.evaluate(([x, z]) => (window as any).__museo.mirar(x, z), [d.x, d.z]);
      await page.waitForTimeout(80);
      e = await estado(page);
      if (e.sala !== inicial) break;
      if (Math.hypot(d.x - e.jugador.x, d.z - e.jugador.z) < 0.3) break;
    }
  } finally {
    await page.keyboard.up('KeyW');
  }
  return e;
}

/** Punto frente a una puerta: adentro > 0 queda en la sala actual, < 0 al otro lado. */
function frente(e: Estado, destino: string, adentro: number) {
  const p = e.puertas.find((q) => q.destino === destino)!;
  return { x: p.x + Math.sin(p.rot) * adentro, z: p.z + Math.cos(p.rot) * adentro };
}

/** El atril está en el eje de la sala, frente a la entrada: se rodea por un lado. */
const ladoDelAtril = () => ({ x: 2.2, z: -4.5 });

async function cruzar(page: Page, destino: string): Promise<Estado> {
  await caminar(page, ladoDelAtril);
  await caminar(page, (e) => frente(e, destino, 1.6));
  return caminar(page, (e) => (e.puertas.some((p) => p.destino === destino) ? frente(e, destino, -9) : { x: 0, z: -9 }));
}

async function volver(page: Page): Promise<Estado> {
  await caminar(page, ladoDelAtril);
  await caminar(page, () => ({ x: 0, z: -1.5 }));
  return caminar(page, () => ({ x: 0, z: 14 }));
}

test('desde un artículo se arma su sala y se camina de puerta en puerta', async ({ page }) => {
  const externas = await prepararRed(page);
  await entrar(page, '#/es/Faro');
  let e = await estado(page);
  expect(e.sala).toBe('Faro');
  expect(e.ruta).toEqual(['Wikimuseo', 'Faro']);
  expect(e.cuadros).toBeGreaterThan(2);
  expect(e.puertas.map((p) => p.destino).slice(0, 3)).toEqual(['Navegación', 'Luz característica', 'Lámpara']);
  await expect(page.locator('#sala')).toHaveText('Faro');

  // Bajo demanda: al entrar solo se pidió Faro (4 peticiones), ninguna puerta todavía.
  expect(e.peticiones).toBe(4);
  expect(e.puertas.every((p) => p.estado === 'pendiente')).toBe(true);

  e = await cruzar(page, 'Navegación');
  expect(e.sala).toBe('Navegación');
  expect(e.ruta).toEqual(['Wikimuseo', 'Faro', 'Navegación']);
  await expect(page.locator('#sala')).toHaveText('Navegación');
  expect(page.url()).toContain('#/es/Navegaci%C3%B3n');

  // Y de vuelta por la entrada.
  e = await volver(page);
  expect(e.sala).toBe('Faro');
  expect(externas).toEqual([]);
});

test('la memoria no crece al ir y volver entre salas', async ({ page }) => {
  await prepararRed(page);
  await entrar(page, '#/es/Faro');
  const medidas: { geometrias: number; texturas: number; salas: number }[] = [];
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    expect((await cruzar(page, 'Navegación')).sala).toBe('Navegación');
    expect((await volver(page)).sala).toBe('Faro');
    // Alejarse de la puerta para que se cierre y la sala vecina se descargue.
    await caminar(page, ladoDelAtril);
    await expect.poll(async () => (await estado(page)).salas).toBe(1);
    const { geometrias, texturas, salas } = await estado(page);
    medidas.push({ geometrias, texturas, salas });
  }
  // Lo que se vigila es que no crezca: según el momento de la medida puede quedar algo menos.
  expect(medidas[1].salas).toBe(1);
  expect(medidas[1].geometrias).toBeLessThanOrEqual(medidas[0].geometrias);
  expect(medidas[1].texturas).toBeLessThanOrEqual(medidas[0].texturas);
});

test('el vestíbulo lleva a los artículos de inicio', async ({ page }) => {
  await prepararRed(page);
  await entrar(page, '');
  let e = await estado(page);
  expect(e.sala).toBe('Wikimuseo');
  expect(e.puertas.map((p) => p.destino)).toContain('Faro');
  e = await cruzar(page, 'Faro');
  expect(e.sala).toBe('Faro');
});

test('el buscador lleva a la sala del artículo elegido', async ({ page }) => {
  await prepararRed(page);
  await entrar(page, '');
  await page.keyboard.press('KeyF');
  await page.locator('#busqueda').fill('Luz');
  await page.getByRole('button', { name: /Luz característica/ }).click();
  await expect.poll(async () => (await estado(page)).sala).toBe('Luz característica');
  expect((await estado(page)).ruta).toEqual(['Wikimuseo', 'Luz característica']);
});

test('mirar un cuadro muestra su pie, autor y licencia', async ({ page }) => {
  await prepararRed(page);
  await entrar(page, '#/es/Faro');
  // El primer cuadro cuelga en el muro oeste, junto a la entrada.
  await page.evaluate(() => {
    const m = (window as any).__museo;
    m.colocar(-4.8, -2.4);
    m.mirar(-7, -2.4);
  });
  await expect(page.locator('#ficha')).toBeVisible();
  await expect(page.locator('#ficha-credito')).toContainText(/CC|Public domain|Dominio/i);
});

test('un artículo que no existe vuelve al vestíbulo', async ({ page }) => {
  await prepararRed(page);
  await page.goto('/?prueba&ligero#/es/Esto_no_existe');
  await expect(page.locator('#aviso')).toContainText('Esto no existe');
  await expect.poll(async () => (await estado(page)).sala, { timeout: 20_000 }).toBe('Wikimuseo');
});
