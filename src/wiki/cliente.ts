import type { Articulo } from './tipos';
import { armarImagenes, extraerEnlaces, partirSecciones, type ElementoMedio, type InfoArchivo } from './parseo';

/** Identificación pública del proyecto, sin datos personales (política de la API de Wikimedia). */
export const AGENTE = 'Wikimuseo/0.1 (museo 3D educativo hecho con la API publica de Wikipedia)';

export const IDIOMAS: Record<string, string> = {
  es: 'Español',
  en: 'English',
  pt: 'Português',
  fr: 'Français',
  it: 'Italiano',
  de: 'Deutsch',
  ca: 'Català',
};

export const MAX_IMAGENES = 14;

type Buscador = (url: string, init?: RequestInit) => Promise<Response>;

export class ErrorWiki extends Error {
  constructor(
    public tipo: 'no-existe' | 'red' | 'limite',
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Cola que deja pasar pocas peticiones a la vez: la API pide no saturarla. */
export class Cola {
  private activas = 0;
  private espera: (() => void)[] = [];
  constructor(private maximo: number) {}
  async correr<T>(tarea: () => Promise<T>): Promise<T> {
    if (this.activas >= this.maximo) await new Promise<void>((r) => this.espera.push(r));
    this.activas++;
    try {
      return await tarea();
    } finally {
      this.activas--;
      this.espera.shift()?.();
    }
  }
}

/** Caché con desalojo del menos usado: así la memoria no crece al recorrer muchas salas. */
export class Lru<K, V> {
  private mapa = new Map<K, V>();
  constructor(private capacidad: number) {}
  get(k: K): V | undefined {
    const v = this.mapa.get(k);
    if (v !== undefined) {
      this.mapa.delete(k);
      this.mapa.set(k, v);
    }
    return v;
  }
  set(k: K, v: V): void {
    this.mapa.delete(k);
    this.mapa.set(k, v);
    while (this.mapa.size > this.capacidad) this.mapa.delete(this.mapa.keys().next().value as K);
  }
  get tamano(): number {
    return this.mapa.size;
  }
}

/** Retry-After puede venir en segundos o como fecha HTTP. */
export function segundosDeEspera(valor: string | null, ahora = Date.now()): number | null {
  if (!valor) return null;
  const n = Number(valor);
  if (Number.isFinite(n)) return Math.max(0, n);
  const fecha = Date.parse(valor);
  return Number.isNaN(fecha) ? null : Math.max(0, (fecha - ahora) / 1000);
}

export function normalizarTitulo(t: string): string {
  const limpio = t.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

export class ClienteWiki {
  private cache = new Lru<string, Articulo>(40);
  private enCurso = new Map<string, Promise<Articulo>>();
  private cola = new Cola(3);
  /** Cuántas peticiones salieron a la red (para las pruebas y el panel de depuración). */
  peticiones = 0;

  constructor(private buscar: Buscador = (u, i) => fetch(u, i)) {}

  /** Hasta cuándo esperar antes de pedir más: un 429 pausa todas las peticiones, no solo la que lo recibió. */
  private pausaHasta = 0;

  private async json<T>(url: string): Promise<T> {
    for (let intento = 0; ; intento++) {
      const falta = this.pausaHasta - Date.now();
      if (falta > 0) await this.dormir(falta);
      const r = await this.cola.correr(async () => {
        this.peticiones++;
        try {
          return await this.buscar(url, { headers: { 'Api-User-Agent': AGENTE } });
        } catch (e) {
          throw new ErrorWiki('red', `Sin conexión con Wikipedia (${(e as Error).message})`);
        }
      });
      if (r.status === 429 || r.status === 503) {
        // La API pide respetar Retry-After o esperar al menos 5 s con espera creciente.
        if (intento >= 2) throw new ErrorWiki('limite', 'Wikipedia pidió ir más despacio');
        const segundos = segundosDeEspera(r.headers.get('retry-after')) ?? 5 * 2 ** intento;
        this.pausaHasta = Math.max(this.pausaHasta, Date.now() + Math.min(segundos, 60) * 1000);
        continue;
      }
      if (r.status === 404) throw new ErrorWiki('no-existe', 'El artículo no existe');
      if (!r.ok) throw new ErrorWiki('red', `Wikipedia respondió ${r.status}`);
      const datos = (await r.json()) as T & { error?: { code?: string } };
      // La API de acción responde 200 con un objeto de error (por ejemplo, ratelimited o maxlag).
      const codigo = datos?.error?.code;
      if (codigo === 'ratelimited' || codigo === 'maxlag') {
        if (intento >= 2) throw new ErrorWiki('limite', 'Wikipedia pidió ir más despacio');
        this.pausaHasta = Math.max(this.pausaHasta, Date.now() + 5000 * 2 ** intento);
        continue;
      }
      if (codigo === 'missingtitle' || codigo === 'invalidtitle') throw new ErrorWiki('no-existe', 'El artículo no existe');
      return datos;
    }
  }

  /** Reemplazable en las pruebas para no esperar de verdad. */
  dormir = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

  private api(idioma: string, params: Record<string, string>): string {
    const q = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', maxage: '3600', smaxage: '3600', ...params });
    return `https://${idioma}.wikipedia.org/w/api.php?${q}`;
  }

  /** Artículo listo para armar su sala. Usa la caché y comparte las peticiones repetidas. */
  articulo(idioma: string, titulo: string): Promise<Articulo> {
    const clave = `${idioma}:${normalizarTitulo(titulo)}`;
    const guardado = this.cache.get(clave);
    if (guardado) return Promise.resolve(guardado);
    const ya = this.enCurso.get(clave);
    if (ya) return ya;
    const p = this.descargar(idioma, normalizarTitulo(titulo))
      .then(({ articulo: a, completo }) => {
        if (completo) {
          this.cache.set(clave, a);
          this.cache.set(`${idioma}:${a.titulo}`, a);
        }
        return a;
      })
      .finally(() => {
        if (this.enCurso.get(clave) === p) this.enCurso.delete(clave);
      });
    this.enCurso.set(clave, p);
    return p;
  }

  private async descargar(idioma: string, titulo: string): Promise<{ articulo: Articulo; completo: boolean }> {
    let completo = true;
    // Un artículo sin introducción o sin imágenes es normal (404 o error de la API); un límite o un corte de red, no.
    const parcial = <T>(respaldo: T) => (e: unknown): T => {
      if (!(e instanceof ErrorWiki && e.tipo === 'no-existe')) completo = false;
      return respaldo;
    };
    const ruta = encodeURIComponent(titulo.replace(/ /g, '_'));
    const [texto, intro, medios] = await Promise.all([
      this.json<RespuestaExtracto>(
        this.api(idioma, { action: 'query', prop: 'extracts|info', inprop: 'url', explaintext: '1', exsectionformat: 'wiki', redirects: '1', titles: titulo }),
      ),
      this.json<RespuestaParse>(
        this.api(idioma, { action: 'parse', page: titulo, section: '0', prop: 'text', redirects: '1', disableeditsection: '1', disablelimitreport: '1' }),
      ).catch(parcial(null)),
      this.json<{ items?: ElementoMedio[] }>(`https://${idioma}.wikipedia.org/api/rest_v1/page/media-list/${ruta}`).catch(parcial({ items: [] as ElementoMedio[] })),
    ]);
    const pagina = texto.query?.pages?.[0];
    if (!pagina || pagina.missing || pagina.invalid) throw new ErrorWiki('no-existe', `No hay un artículo llamado «${titulo}»`);
    const { resumen, secciones } = partirSecciones(pagina.extract ?? '');

    // Solo se piden datos de Commons para las imágenes que podrían colgarse.
    const candidatos = (medios.items ?? []).filter((m) => m.type === 'image' && m.showInGallery !== false).slice(0, MAX_IMAGENES * 2);
    let infos: InfoArchivo[] = [];
    if (candidatos.length) {
      const r = await this.json<{ query?: { pages?: InfoArchivo[] } }>(
        this.api(idioma, {
          action: 'query',
          prop: 'imageinfo',
          iiprop: 'url|size|extmetadata|mime',
          iiurlwidth: '500',
          iiextmetadatafilter: 'Artist|LicenseShortName|Credit|NonFree',
          iiextmetadatalanguage: idioma,
          titles: candidatos.map((c) => c.title).join('|'),
        }),
      ).catch(parcial(null));
      infos = r?.query?.pages ?? [];
    }
    const articulo: Articulo = {
      idioma,
      titulo: pagina.title,
      resumen,
      secciones,
      imagenes: armarImagenes(candidatos, infos, MAX_IMAGENES),
      enlaces: intro?.parse?.text ? extraerEnlaces(intro.parse.text, pagina.title) : [],
      url: pagina.fullurl ?? `https://${idioma}.wikipedia.org/wiki/${ruta}`,
    };
    return { articulo, completo };
  }

  /** Sugerencias para el buscador del vestíbulo. */
  async sugerir(idioma: string, texto: string): Promise<{ titulo: string; descripcion: string }[]> {
    const q = texto.trim();
    if (q.length < 2) return [];
    const r = await this.json<{ query?: { pages?: { title: string; index?: number; description?: string }[] } }>(
      this.api(idioma, {
        action: 'query',
        generator: 'prefixsearch',
        gpssearch: q,
        gpslimit: '8',
        gpsnamespace: '0',
        prop: 'description',
        redirects: '1',
      }),
    );
    return (r.query?.pages ?? [])
      .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
      .map((p) => ({ titulo: p.title, descripcion: p.description ?? '' }));
  }

  async azar(idioma: string): Promise<string> {
    const r = await this.json<{ query?: { random?: { title: string }[] } }>(
      this.api(idioma, { action: 'query', list: 'random', rnnamespace: '0', rnlimit: '1', maxage: '0', smaxage: '0' }),
    );
    const t = r.query?.random?.[0]?.title;
    if (!t) throw new ErrorWiki('red', 'No llegó un artículo al azar');
    return t;
  }
}

interface RespuestaExtracto {
  query?: { pages?: { title: string; extract?: string; missing?: boolean; invalid?: boolean; fullurl?: string }[] };
}
interface RespuestaParse {
  parse?: { title: string; text: string };
}
