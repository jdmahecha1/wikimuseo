// Responde como la API de Wikipedia con las respuestas grabadas en tests/fixtures/es.
// Lo usan las pruebas de Vitest (fetch falso) y las de Playwright (page.route).
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Grabacion {
  titulo: string;
  extracto: any;
  intro: any;
  medios: any;
  imagenes: any;
}

const carpeta = join(dirname(fileURLToPath(import.meta.url)), 'es');
const grabaciones: Grabacion[] = readdirSync(carpeta)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(carpeta, f), 'utf8')) as Grabacion);

const norm = (t: string) => t.replace(/_/g, ' ').trim().toLowerCase();
const buscar = (t: string) => grabaciones.find((g) => norm(g.titulo) === norm(t) || norm(g.extracto?.query?.pages?.[0]?.title ?? '') === norm(t));

export const titulosGrabados = grabaciones.map((g) => g.titulo);

/** Imagen PNG de 4x3 para no descargar fotos en las pruebas. */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAK0lEQVR4nAXBIQEAAAgDQXJ+iGn0NHqaEATkrlqMWHGi2oxZc6Y6TNhw4QFJlhFZ3Z+L1wAAAABJRU5ErkJggg==',
  'base64',
);

export function responder(url: string): { status: number; cuerpo: unknown } {
  const u = new URL(url);
  if (u.pathname.includes('/api/rest_v1/page/media-list/')) {
    const t = decodeURIComponent(u.pathname.split('/media-list/')[1]);
    const g = buscar(t);
    return g ? { status: 200, cuerpo: g.medios } : { status: 404, cuerpo: { type: 'not_found' } };
  }
  const p = u.searchParams;
  if (p.get('action') === 'parse') {
    const g = buscar(p.get('page') ?? '');
    return { status: 200, cuerpo: g ? g.intro : { error: { code: 'missingtitle' } } };
  }
  if (p.get('prop') === 'imageinfo') {
    const pedidos = new Set((p.get('titles') ?? '').split('|').map((t) => norm(t.replace(/^[^:]+:/, ''))));
    const paginas = grabaciones
      .flatMap((g) => g.imagenes?.query?.pages ?? [])
      .filter((pg: any) => pedidos.has(norm(String(pg.title).replace(/^[^:]+:/, ''))));
    return { status: 200, cuerpo: { query: { pages: paginas } } };
  }
  if (p.get('prop')?.includes('extracts')) {
    const t = p.get('titles') ?? '';
    const g = buscar(t);
    return { status: 200, cuerpo: g ? g.extracto : { query: { pages: [{ ns: 0, title: t, missing: true }] } } };
  }
  if (p.get('list') === 'random') {
    return { status: 200, cuerpo: { query: { random: [{ id: 1, ns: 0, title: 'Navegación' }] } } };
  }
  if (p.get('generator') === 'prefixsearch') {
    const q = norm(p.get('gpssearch') ?? '');
    const paginas = grabaciones
      .filter((g) => norm(g.titulo).startsWith(q))
      .map((g, i) => ({ title: g.titulo, index: i + 1, description: 'Grabado para pruebas' }));
    return { status: 200, cuerpo: { query: { pages: paginas } } };
  }
  return { status: 400, cuerpo: { error: 'consulta no grabada: ' + url } };
}

/** fetch falso para el cliente en Vitest. */
export function fetchGrabado(registro: string[] = []) {
  return async (url: string): Promise<Response> => {
    registro.push(url);
    const { status, cuerpo } = responder(url);
    return new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json' } });
  };
}
