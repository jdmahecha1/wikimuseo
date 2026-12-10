// Graba respuestas reales de Wikipedia para las pruebas, así no dependen de la red.
// Uso: node scripts/fixtures.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extraerEnlaces } from '../src/wiki/parseo.ts';

const AGENTE = 'Wikimuseo/0.1 (museo 3D educativo hecho con la API publica de Wikipedia)';
const idioma = 'es';
const inicio = 'Faro';

// Un script sin contacto en el User-Agent tiene 10 peticiones por minuto: una cada 7 s.
const espera = (ms: number) => new Promise((res) => setTimeout(res, ms));
async function json(url: string): Promise<any> {
  for (let intento = 0; intento < 4; intento++) {
    await espera(7000);
    const r = await fetch(url, { headers: { 'User-Agent': AGENTE } });
    if (r.status === 429) {
      const s = Number(r.headers.get('retry-after') ?? 30);
      console.log('429, esperando', s, 's');
      await espera(s * 1000);
      continue;
    }
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  }
  throw new Error('demasiados 429: ' + url);
}

function api(params: Record<string, string>): string {
  return `https://${idioma}.wikipedia.org/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
}

const archivo = (t: string) => `tests/fixtures/${idioma}/${t.replace(/[^\p{L}\p{N}]+/gu, '_')}.json`;
async function grabar(titulo: string): Promise<any> {
  if (existsSync(archivo(titulo))) return JSON.parse(readFileSync(archivo(titulo), 'utf8'));
  const extracto = await json(api({ action: 'query', prop: 'extracts|info', inprop: 'url', explaintext: '1', exsectionformat: 'wiki', redirects: '1', titles: titulo }));
  const intro = await json(api({ action: 'parse', page: titulo, section: '0', prop: 'text', redirects: '1', disableeditsection: '1', disablelimitreport: '1' }));
  const medios = await json(`https://${idioma}.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(titulo.replace(/ /g, '_'))}`);
  const candidatos = (medios.items ?? []).filter((m: any) => m.type === 'image' && m.showInGallery !== false).slice(0, 28);
  const imagenes = candidatos.length
    ? await json(api({ action: 'query', prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', iiurlwidth: '500', iiextmetadatafilter: 'Artist|LicenseShortName|Credit', titles: candidatos.map((c: any) => c.title).join('|') }))
    : { query: { pages: [] } };
  const datos = { titulo, extracto, intro, medios, imagenes };
  writeFileSync(archivo(titulo), JSON.stringify(datos));
  console.log('grabado', titulo, (medios.items ?? []).length, 'medios');
  return datos;
}

mkdirSync(`tests/fixtures/${idioma}`, { recursive: true });
const faro = await grabar(inicio);
const enlaces = extraerEnlaces(faro.intro.parse.text, inicio);
console.log('primeros enlaces:', enlaces.slice(0, 6).join(' | '));
for (const t of enlaces.slice(0, 2)) await grabar(t);
