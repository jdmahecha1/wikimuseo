import type { Articulo, Imagen } from '../wiki/tipos';
import { recortar, seccionUtil } from '../wiki/parseo';

// Medidas en metros. La sala va de z = 0 (entrada, muro sur) a z = -fondo (muro norte).
export const ANCHO = 14;
export const ALTO = 5;
export const RANURA = 3.4;
export const MARGEN = 0.6;
export const PUERTA_ANCHO = 1.8;
export const PUERTA_ALTO = 2.8;
export const PASILLO_LARGO = 6;
export const PASILLO_ANCHO = 2.6;
export const FONDO_MIN = 14;
export const FONDO_MAX = 44;
export const MAX_PUERTAS = 9;
export const MAX_PLACAS = 6;
export const RADIO_ATRIL = 0.7;
export const ATRIL: Pose = { x: 0, z: -3.2, rot: 0 };
export const ALTO_PASILLO = 3.2;

/** Posición sobre una pared. rot es el giro en Y que deja la cara (+z local) mirando hacia dentro de la sala. */
export interface Pose {
  x: number;
  z: number;
  rot: number;
}

export interface Segmento {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface Puerta extends Pose {
  ranura: number;
  /** Índice dentro de la lista de enlaces, o -1 si la puerta es especial (vestíbulo). */
  enlace: number;
  destino: string;
}

export interface Cuadro extends Pose {
  imagen: Imagen;
  ancho: number;
  alto: number;
  /** Altura del centro del cuadro. */
  y: number;
}

export interface Placa extends Pose {
  titulo: string;
  texto: string;
}

export interface Disposicion {
  titulo: string;
  ancho: number;
  fondo: number;
  alto: number;
  /** El vestíbulo no tiene entrada ni pasillo. */
  conEntrada: boolean;
  resumen: string;
  atril: Pose;
  puertas: Puerta[];
  cuadros: Cuadro[];
  placas: Placa[];
  /** Muros fijos de la sala y del pasillo de entrada, para dibujar y para chocar. */
  muros: Segmento[];
}

interface Pared {
  inicio: [number, number];
  dir: [number, number];
  largo: number;
  rot: number;
}

const HUECO_ENTRADA = PUERTA_ANCHO / 2 + 0.7;

/** Paredes en el orden en que se recorre la sala: izquierda, fondo, derecha y vuelta a la entrada. */
export function paredes(fondo: number, ancho = ANCHO): Pared[] {
  const m = ancho / 2;
  return [
    { inicio: [-m, 0], dir: [0, -1], largo: fondo, rot: Math.PI / 2 },
    { inicio: [-m, -fondo], dir: [1, 0], largo: ancho, rot: 0 },
    { inicio: [m, -fondo], dir: [0, 1], largo: fondo, rot: -Math.PI / 2 },
    { inicio: [m, 0], dir: [-1, 0], largo: m - HUECO_ENTRADA, rot: Math.PI },
    { inicio: [-HUECO_ENTRADA, 0], dir: [-1, 0], largo: m - HUECO_ENTRADA, rot: Math.PI },
  ];
}

export function ranurasDePared(largo: number): number {
  return Math.max(0, Math.floor((largo - 2 * MARGEN) / RANURA));
}

interface Ranura extends Pose {
  pared: number;
  /** Distancia desde el inicio de la pared. */
  s: number;
  ancho: number;
}

export function ranuras(fondo: number, ancho = ANCHO): Ranura[] {
  const salida: Ranura[] = [];
  paredes(fondo, ancho).forEach((p, i) => {
    const n = ranurasDePared(p.largo);
    for (let k = 0; k < n; k++) {
      const s = (p.largo * (k + 0.5)) / n;
      salida.push({ pared: i, s, ancho: p.largo / n, x: p.inicio[0] + p.dir[0] * s, z: p.inicio[1] + p.dir[1] * s, rot: p.rot });
    }
  });
  return salida;
}

export function capacidad(fondo: number): number {
  return ranuras(fondo).length;
}

/** El fondo más corto que da cabida a `necesarias` ranuras, entre el mínimo y el máximo. */
export function fondoPara(necesarias: number): number {
  for (let f = FONDO_MIN; f <= FONDO_MAX; f += RANURA / 2) if (capacidad(f) >= necesarias) return Math.round(f * 10) / 10;
  return FONDO_MAX;
}

type Pieza = { tipo: 'imagen'; imagen: Imagen } | { tipo: 'placa'; titulo: string; texto: string };

/** Contenido en orden de lectura: imágenes de la introducción, luego cada sección con su placa y sus imágenes. */
export function piezas(a: Pick<Articulo, 'secciones' | 'imagenes'>): Pieza[] {
  const utiles = a.secciones.filter(seccionUtil);
  // Cada imagen va con la sección útil más cercana hacia atrás (las subsecciones se suman a su sección).
  const dueño = (indice: number): number => {
    let mejor = 0;
    for (const s of utiles) if (s.indice <= indice) mejor = s.indice;
    return mejor;
  };
  const porSeccion = new Map<number, Imagen[]>();
  for (const img of a.imagenes) {
    const d = dueño(img.seccion);
    porSeccion.set(d, [...(porSeccion.get(d) ?? []), img]);
  }
  const salida: Pieza[] = (porSeccion.get(0) ?? []).map((imagen) => ({ tipo: 'imagen' as const, imagen }));
  let placas = 0;
  for (const s of utiles) {
    const imgs = porSeccion.get(s.indice) ?? [];
    const conTexto = s.texto.length >= 60;
    if (!conTexto && imgs.length === 0) continue;
    if (conTexto && placas < MAX_PLACAS) {
      salida.push({ tipo: 'placa', titulo: s.titulo, texto: recortar(s.texto, 520) });
      placas++;
    }
    for (const imagen of imgs) salida.push({ tipo: 'imagen', imagen });
  }
  return salida;
}

/** Ranura del centro del muro del fondo: lo primero que se ve al entrar. */
function centroNorte(rs: Ranura[]): Ranura | undefined {
  const norte = rs.filter((r) => r.pared === 1);
  return norte[Math.floor(norte.length / 2)];
}

/** Orden en que las puertas toman ranuras: el fondo primero, luego los extremos lejanos de las paredes laterales. */
function ordenPuertas(rs: Ranura[], reservada?: Ranura): Ranura[] {
  const norte = rs.filter((r) => r.pared === 1 && r !== reservada);
  const centroPrimero = norte.length ? [norte[Math.floor(norte.length / 2)], ...norte.filter((_, i) => i !== Math.floor(norte.length / 2))] : [];
  const centro = reservada ? norte : centroPrimero;
  const oeste = rs.filter((r) => r.pared === 0).reverse();
  const este = rs.filter((r) => r.pared === 2);
  const lados: Ranura[] = [];
  for (let i = 0; i < Math.max(oeste.length, este.length); i++) {
    if (oeste[i]) lados.push(oeste[i]);
    if (este[i]) lados.push(este[i]);
  }
  return [...centro, ...lados];
}

export interface OpcionesDisposicion {
  maxPuertas?: number;
  conEntrada?: boolean;
}

/**
 * Arma la sala de un artículo: decide el fondo según el contenido, reparte puertas y piezas
 * en las ranuras de las paredes y calcula los muros con sus huecos.
 */
export function disponer(a: Pick<Articulo, 'titulo' | 'resumen' | 'secciones' | 'imagenes' | 'enlaces'>, op: OpcionesDisposicion = {}): Disposicion {
  const conEntrada = op.conEntrada ?? true;
  const nPuertas = Math.min(a.enlaces.length, op.maxPuertas ?? MAX_PUERTAS);
  const contenido = piezas(a);
  const fondo = fondoPara(nPuertas + contenido.length);
  const todas = ranuras(fondo);
  // La imagen principal (la primera del artículo) va en el centro del fondo, frente a la entrada.
  const iPrincipal = contenido.findIndex((p) => p.tipo === 'imagen');
  const reservada = iPrincipal >= 0 ? centroNorte(todas) : undefined;
  const principal = reservada ? contenido.splice(iPrincipal, 1)[0] : undefined;
  const paraPuertas = ordenPuertas(todas, reservada).slice(0, nPuertas);
  const usadas = new Set<Ranura>(paraPuertas);
  if (reservada) usadas.add(reservada);

  const puertas: Puerta[] = paraPuertas.map((r, i) => ({
    x: r.x,
    z: r.z,
    rot: r.rot,
    ranura: todas.indexOf(r),
    enlace: i,
    destino: a.enlaces[i],
  }));

  const cuadros: Cuadro[] = [];
  const placas: Placa[] = [];
  if (reservada && principal?.tipo === 'imagen') {
    cuadros.push({ ...medidaCuadro(principal.imagen, reservada.ancho, true), x: reservada.x, z: reservada.z, rot: reservada.rot, imagen: principal.imagen });
  }
  const libres = todas.filter((r) => !usadas.has(r));
  contenido.slice(0, libres.length).forEach((p, i) => {
    const r = libres[i];
    if (p.tipo === 'placa') placas.push({ x: r.x, z: r.z, rot: r.rot, titulo: p.titulo, texto: p.texto });
    else cuadros.push({ ...medidaCuadro(p.imagen, r.ancho), x: r.x, z: r.z, rot: r.rot, imagen: p.imagen });
  });

  return {
    titulo: a.titulo,
    ancho: ANCHO,
    fondo,
    alto: ALTO,
    conEntrada,
    resumen: recortar(a.resumen, 900),
    atril: ATRIL,
    puertas,
    cuadros,
    placas,
    muros: muros(fondo, puertas, conEntrada),
  };
}

/** Tamaño del cuadro según la proporción de la imagen, sin pasarse del ancho de la ranura ni de la altura cómoda. */
export function medidaCuadro(img: Pick<Imagen, 'ancho' | 'alto'>, anchoRanura: number, principal = false): { ancho: number; alto: number; y: number } {
  const maxAncho = Math.min(principal ? 3.4 : 2.4, anchoRanura - 0.9);
  const maxAlto = principal ? 2.5 : 2.1;
  const prop = img.ancho / img.alto;
  let ancho = maxAncho;
  let alto = ancho / prop;
  if (alto > maxAlto) {
    alto = maxAlto;
    ancho = alto * prop;
  }
  return { ancho, alto, y: principal ? Math.max(1.75, alto / 2 + 0.75) : 1.75 };
}

/** Muros de la sala con huecos en puertas y entrada, más las paredes del pasillo de entrada. */
export function muros(fondo: number, puertas: Pose[], conEntrada: boolean, ancho = ANCHO): Segmento[] {
  const m = ancho / 2;
  const salida: Segmento[] = [];
  const huecos = (p: Pared): [number, number][] => {
    const h: [number, number][] = [];
    for (const pu of puertas) {
      const dx = pu.x - p.inicio[0];
      const dz = pu.z - p.inicio[1];
      const s = dx * p.dir[0] + dz * p.dir[1];
      const fuera = Math.abs(dx * p.dir[1] - dz * p.dir[0]);
      if (fuera < 0.01 && s > 0 && s < p.largo) h.push([s - PUERTA_ANCHO / 2, s + PUERTA_ANCHO / 2]);
    }
    return h.sort((a, b) => a[0] - b[0]);
  };
  const tramos = (p: Pared) => {
    let desde = 0;
    for (const [a, b] of huecos(p)) {
      if (a > desde) salida.push(tramo(p, desde, a));
      desde = b;
    }
    if (desde < p.largo) salida.push(tramo(p, desde, p.largo));
  };
  const [oeste, norte, este] = paredes(fondo, ancho);
  tramos(oeste);
  tramos(norte);
  tramos(este);
  // Muro sur: con o sin el hueco de la entrada.
  const sur: Pared = { inicio: [m, 0], dir: [-1, 0], largo: ancho, rot: Math.PI };
  if (conEntrada) {
    salida.push(tramo(sur, 0, m - PUERTA_ANCHO / 2), tramo(sur, m + PUERTA_ANCHO / 2, ancho));
    const w = PASILLO_ANCHO / 2;
    salida.push({ x1: -w, z1: 0, x2: -w, z2: PASILLO_LARGO }, { x1: w, z1: 0, x2: w, z2: PASILLO_LARGO });
  } else salida.push(tramo(sur, 0, ancho));
  // El atril del resumen, frente a la entrada.
  const a = ATRIL;
  const r = RADIO_ATRIL / 1.6;
  salida.push(
    { x1: a.x - r, z1: a.z - r, x2: a.x + r, z2: a.z - r },
    { x1: a.x + r, z1: a.z - r, x2: a.x + r, z2: a.z + r },
    { x1: a.x + r, z1: a.z + r, x2: a.x - r, z2: a.z + r },
    { x1: a.x - r, z1: a.z + r, x2: a.x - r, z2: a.z - r },
  );
  return salida;
}

function tramo(p: Pared, a: number, b: number): Segmento {
  return {
    x1: p.inicio[0] + p.dir[0] * a,
    z1: p.inicio[1] + p.dir[1] * a,
    x2: p.inicio[0] + p.dir[0] * b,
    z2: p.inicio[1] + p.dir[1] * b,
  };
}

/** Segmento que cierra una puerta (la hoja cerrada), en coordenadas de la sala. */
export function hojaDePuerta(p: Pose): Segmento {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  const h = PUERTA_ANCHO / 2;
  // El eje de la pared es perpendicular a la normal (sin rot, cos rot).
  return { x1: p.x - c * h, z1: p.z + s * h, x2: p.x + c * h, z2: p.z - s * h };
}

/** Puerta al final del pasillo de entrada, vista desde la sala (se cruza hacia +z). */
export function puertaDeEntrada(): Pose {
  return { x: 0, z: PASILLO_LARGO, rot: Math.PI };
}

export function dentroDeSala(d: Pick<Disposicion, 'ancho' | 'fondo'>, x: number, z: number, margen = 0): boolean {
  return Math.abs(x) < d.ancho / 2 - margen && z < -margen && z > -d.fondo + margen;
}
