import type { Imagen, Seccion } from './tipos';

/** Secciones que no aportan a una sala: referencias, enlaces, bibliografía. */
const SECCIONES_IGNORADAS = new Set(
  [
    'referencias', 'notas', 'véase también', 'vease tambien', 'enlaces externos', 'bibliografía', 'bibliografia',
    'fuentes', 'notas y referencias', 'lecturas adicionales', 'galería', 'galeria',
    'references', 'notes', 'see also', 'external links', 'bibliography', 'further reading', 'sources', 'gallery',
    'referências', 'ver também', 'ligações externas', 'bibliografia', 'notes et références', 'voir aussi',
    'liens externes', 'annexes', 'note', 'voci correlate', 'collegamenti esterni', 'altri progetti', 'einzelnachweise', 'weblinks', 'literatur',
    'siehe auch', 'referències', 'vegeu també', 'enllaços externs', 'notes i referències',
  ].map((s) => s.toLowerCase()),
);

/** Espacios de nombres que no son artículos, en los idiomas del selector. */
const ESPACIOS = new Set(
  [
    'archivo', 'file', 'imagen', 'image', 'categoría', 'category', 'plantilla', 'template', 'wikipedia', 'ayuda', 'help',
    'especial', 'special', 'portal', 'anexo', 'usuario', 'user', 'discusión', 'talk', 'wikiproyecto', 'módulo', 'module',
    'mediawiki', 'wikcionario', 'wiktionary', 'arquivo', 'ficheiro', 'categoria', 'predefinição', 'fichier', 'catégorie',
    'modèle', 'aide', 'spécial', 'utilisateur', 'projet', 'datei', 'bild', 'kategorie', 'vorlage', 'hilfe', 'spezial', 'benutzer', 'benutzerin', 'modul',
    'immagine', 'aiuto', 'speciale', 'utente', 'progetto', 'modulo', 'ajuda', 'usuário', 'usuária', 'utilizador', 'wikiprojeto',
    'fitxer', 'imatge', 'categoria', 'plantilla', 'viquipèdia', 'viquiprojecte', 'usuari', 'usuària', 'discussió', 'mòdul',
    'wp', 'w', 'wikt', 'commons', 's', 'q', 'b', 'n', 'd',
  ].map((s) => s.toLowerCase()),
);

const ENTIDADES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
  copy: '©', reg: '®', ndash: '-', mdash: '-', hellip: '...', laquo: '«', raquo: '»', middot: '·',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', ccedil: 'ç',
  agrave: 'à', egrave: 'è', ograve: 'ò', auml: 'ä', ouml: 'ö', szlig: 'ß',
};

export function decodificarEntidades(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+|#39);/gi, (todo, cod: string) => {
    const c = cod.toLowerCase();
    if (c in ENTIDADES) return ENTIDADES[c];
    if (c.startsWith('#x')) return String.fromCodePoint(parseInt(c.slice(2), 16));
    if (c.startsWith('#')) return String.fromCodePoint(parseInt(c.slice(1), 10));
    return todo;
  });
}

/** Quita etiquetas HTML y deja texto plano en una línea. */
export function textoDeHtml(html: string): string {
  const sinEstilos = html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ');
  return limpiarTexto(decodificarEntidades(sinEstilos.replace(/<[^>]*>/g, ' ')));
}

/** Quita caracteres invisibles que deja TextExtracts y junta espacios. */
export function limpiarTexto(s: string): string {
  return s
    .replace(/[​‎‏﻿]/g, '')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Limpia un bloque de varios párrafos: conserva los saltos dobles. */
function limpiarParrafos(s: string): string {
  return s
    .split(/\n+/)
    .map(limpiarTexto)
    .filter((p) => p.length > 0)
    .join('\n\n');
}

/**
 * Parte el texto plano de TextExtracts (exsectionformat=wiki) en resumen y secciones.
 * Los índices siguen la numeración de MediaWiki para cruzarlos con las imágenes.
 */
export function partirSecciones(extracto: string): { resumen: string; secciones: Seccion[] } {
  const lineas = extracto.split('\n');
  const secciones: Seccion[] = [];
  const resumen: string[] = [];
  let actual: { indice: number; titulo: string; nivel: number; lineas: string[] } | null = null;
  let indice = 0;
  for (const linea of lineas) {
    const m = /^(={2,6})\s*(.+?)\s*\1\s*$/.exec(linea);
    if (m) {
      if (actual) secciones.push(cerrar(actual));
      indice++;
      actual = { indice, titulo: limpiarTexto(m[2]), nivel: m[1].length, lineas: [] };
    } else if (actual) actual.lineas.push(linea);
    else resumen.push(linea);
  }
  if (actual) secciones.push(cerrar(actual));
  return { resumen: limpiarParrafos(resumen.join('\n')), secciones };
}

function cerrar(s: { indice: number; titulo: string; nivel: number; lineas: string[] }): Seccion {
  return { indice: s.indice, titulo: s.titulo, nivel: s.nivel, texto: limpiarParrafos(s.lineas.join('\n')) };
}

export function seccionUtil(s: Seccion): boolean {
  return !SECCIONES_IGNORADAS.has(s.titulo.toLowerCase());
}

/** Título legible a partir del href de un enlace interno («/wiki/Faro_de_Alejandr%C3%ADa#Historia»). */
export function tituloDeHref(href: string): string | null {
  const m = /^\/wiki\/([^?#]+)/.exec(href);
  if (!m) return null;
  let t: string;
  try {
    t = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  t = t.replace(/_/g, ' ').trim();
  if (!t) return null;
  const dos = t.indexOf(':');
  if (dos > 0 && ESPACIOS.has(t.slice(0, dos).toLowerCase())) return null;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Años, siglos sueltos y fechas: enlaces muy comunes que no hacen buenas salas. */
function esFecha(t: string): boolean {
  return /^\d{1,4}( a\. ?C\.| BC| AD)?$/.test(t) || /^\d{1,2} de [a-záéíóú]+$/i.test(t) || /^siglo [ivxlc]+/i.test(t);
}

/**
 * Enlaces a otros artículos en el orden del texto, primero los de los párrafos
 * (lo que el artículo cuenta) y después los demás (fichas, notas).
 */
export function extraerEnlaces(html: string, propio: string): string[] {
  const sinNotas = html
    .replace(/<div[^>]*class="[^"]*hatnote[^"]*"[^>]*>[\s\S]*?<\/div>/g, '')
    .replace(/<sup[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '');
  const parrafos = (sinNotas.match(/<p[\s>][\s\S]*?<\/p>/g) ?? []).join('\n');
  const vistos = new Set<string>([propio.toLowerCase()]);
  const salida: string[] = [];
  for (const fuente of [parrafos, sinNotas]) {
    const re = /<a\s([^>]*)>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(fuente))) {
      const attrs = m[1];
      if (/class="[^"]*\b(new|mw-disambig|external|extiw|mw-file-description|image)\b/.test(attrs)) continue;
      const href = /href="([^"]+)"/.exec(attrs)?.[1];
      if (!href) continue;
      const t = tituloDeHref(decodificarEntidades(href));
      if (!t || esFecha(t)) continue;
      const clave = t.toLowerCase();
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      salida.push(t);
    }
  }
  return salida;
}

/** Elemento de /page/media-list de la API REST. */
export interface ElementoMedio {
  title: string;
  type: string;
  section_id?: number;
  showInGallery?: boolean;
  caption?: { text?: string };
}

/** Respuesta de prop=imageinfo para un archivo. */
export interface InfoArchivo {
  title: string;
  missing?: boolean;
  imageinfo?: {
    width: number;
    height: number;
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: Record<string, { value?: string } | undefined>;
  }[];
}

/** Nombre de archivo sin prefijo de espacio de nombres ni guiones bajos, para cruzar ambas respuestas. */
export function claveArchivo(t: string): string {
  return t.replace(/^[^:]+:/, '').replace(/_/g, ' ').trim().toLowerCase();
}

/**
 * Cruza la lista de medios del artículo con los datos de Commons y deja solo
 * imágenes con autor, licencia y tamaño suficiente para verse en la pared.
 */
export function armarImagenes(medios: ElementoMedio[], infos: InfoArchivo[], maximo: number): Imagen[] {
  const porClave = new Map<string, InfoArchivo>();
  for (const i of infos) porClave.set(claveArchivo(i.title), i);
  const salida: Imagen[] = [];
  const vistas = new Set<string>();
  for (const m of medios) {
    if (m.type !== 'image' || m.showInGallery === false) continue;
    const clave = claveArchivo(m.title);
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    const ii = porClave.get(clave)?.imageinfo?.[0];
    if (!ii || !ii.thumburl) continue;
    if (ii.width < 180 || ii.height < 140) continue;
    // Proporciones extremas (cintas, columnas) se ven mal como cuadro.
    const prop = ii.width / ii.height;
    if (prop > 3.5 || prop < 0.3) continue;
    const meta = ii.extmetadata ?? {};
    // Los archivos de uso no libre (fair use en en.wikipedia) no se exhiben.
    const noLibre = String(meta.NonFree?.value ?? '').toLowerCase();
    if (noLibre === 'true' || noLibre === '1') continue;
    const licencia = textoDeHtml(meta.LicenseShortName?.value ?? '');
    if (!licencia || /fair use|non-free|uso justo/i.test(licencia)) continue;
    const autor = textoDeHtml(meta.Artist?.value ?? '') || textoDeHtml(meta.Credit?.value ?? '') || 'Autor desconocido';
    salida.push({
      archivo: m.title,
      url: ii.thumburl,
      ancho: ii.thumbwidth ?? ii.width,
      alto: ii.thumbheight ?? ii.height,
      pie: limpiarTexto(m.caption?.text ?? ''),
      autor: autor.length > 80 ? autor.slice(0, 77) + '...' : autor,
      licencia,
      paginaUrl: ii.descriptionurl ?? '',
      seccion: m.section_id ?? 0,
    });
    if (salida.length >= maximo) break;
  }
  return salida;
}

/** Recorta en el último final de frase antes del límite. */
export function recortar(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto;
  const corte = texto.slice(0, maximo);
  const punto = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('.\n'));
  if (punto > maximo * 0.5) return corte.slice(0, punto + 1);
  const espacio = corte.lastIndexOf(' ');
  return corte.slice(0, espacio > 0 ? espacio : maximo).replace(/[,;:]$/, '') + '...';
}
