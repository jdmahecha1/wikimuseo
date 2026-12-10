import type { Articulo } from '../wiki/tipos';
import { disponer, dentroDeSala, hojaDePuerta, puertaDeEntrada, type Disposicion, type Pose, type Segmento } from '../sala/disposicion';
import { aplicar, aplicarSegmento, componer, invertir, poseHija } from './geometria';

export const PREPARAR = 6;
export const ABRIR = 3.6;
export const VELOCIDAD_PUERTA = 1 / 0.7;
export const REINTENTO = 12;
export const AZAR = '__azar';

export type Estado = 'pendiente' | 'cargando' | 'lista' | 'error';

export interface NodoSala {
  id: number;
  /** Título pedido (puede ser una redirección o AZAR). */
  titulo: string;
  padre: NodoSala | null;
  /** Índice de la puerta de la madre que lleva a esta sala. */
  puertaEnPadre: number;
  estado: Estado;
  articulo?: Articulo;
  disp?: Disposicion;
  error?: string;
  reintentarEn: number;
  /** Pose en el mundo; la sala actual siempre está en el origen. */
  pose: Pose;
  hijos: Map<number, NodoSala>;
  /** Apertura (0 a 1) de la puerta que une esta sala con su madre. */
  apertura: number;
  esVestibulo: boolean;
}

export interface Fuente {
  articulo(titulo: string): Promise<Articulo>;
  azar(): Promise<string>;
  vestibulo(destinoBusqueda: string | null): Articulo;
}

export interface Jugador {
  x: number;
  z: number;
}

/** Lo que pasó en un paso: si hubo cambio de sala, cómo mover al jugador al nuevo origen. */
export interface Paso {
  cambio: Pose | null;
  entro: NodoSala | null;
}

const ORIGEN: Pose = { x: 0, z: 0, rot: 0 };

/**
 * El grafo de salas que se recorre: cuál es la actual, cuál vecina se está preparando,
 * qué puertas están abiertas y qué muros hay. No sabe nada de Three.js.
 */
export class Recorrido {
  actual: NodoSala;
  /** Vecina hacia la que va el jugador (por una puerta o por la entrada). */
  objetivo: NodoSala | null = null;
  private siguienteId = 1;
  private reloj = 0;

  constructor(
    private fuente: Fuente,
    inicio: string | null,
  ) {
    const vest = this.nodo('Vestíbulo', null, -1);
    vest.esVestibulo = true;
    this.asignar(vest, fuente.vestibulo(inicio));
    if (inicio) {
      const hija = this.nodo(inicio, vest, 0);
      vest.hijos.set(0, hija);
      this.actual = hija;
      this.cargar(hija);
    } else this.actual = vest;
  }

  private nodo(titulo: string, padre: NodoSala | null, puerta: number): NodoSala {
    return {
      id: this.siguienteId++,
      titulo,
      padre,
      puertaEnPadre: puerta,
      estado: 'pendiente',
      reintentarEn: 0,
      pose: { ...ORIGEN },
      hijos: new Map(),
      apertura: 0,
      esVestibulo: false,
    };
  }

  private asignar(n: NodoSala, a: Articulo): void {
    n.articulo = a;
    n.disp = disponer(a, n.esVestibulo ? { maxPuertas: 12, conEntrada: false } : {});
    n.estado = 'lista';
    n.error = undefined;
  }

  /** Pide los datos de una sala si aún no los tiene. */
  cargar(n: NodoSala): void {
    if (n.estado === 'lista' || n.estado === 'cargando') return;
    if (n.estado === 'error' && this.reloj < n.reintentarEn) return;
    if (n.esVestibulo) {
      this.asignar(n, this.fuente.vestibulo(null));
      return;
    }
    n.estado = 'cargando';
    const pedir = n.titulo === AZAR ? this.fuente.azar().then((t) => ((n.titulo = t), this.fuente.articulo(t))) : this.fuente.articulo(n.titulo);
    pedir.then(
      (a) => this.asignar(n, a),
      (e: Error) => {
        n.estado = 'error';
        n.error = e.message;
        n.reintentarEn = this.reloj + REINTENTO;
      },
    );
  }

  /** Vecinas de la sala actual con la posición de la puerta que las une. */
  vecinas(): { nodo: NodoSala; puerta: Pose }[] {
    const a = this.actual;
    const salida: { nodo: NodoSala; puerta: Pose }[] = [];
    if (a.disp) {
      a.disp.puertas.forEach((p, i) => {
        let h = a.hijos.get(i);
        if (!h) {
          h = this.nodo(p.destino, a, i);
          a.hijos.set(i, h);
        }
        salida.push({ nodo: h, puerta: p });
      });
      if (a.padre && a.disp.conEntrada) salida.push({ nodo: a.padre, puerta: puertaDeEntrada() });
    }
    return salida;
  }

  /** Apertura de la puerta que une la actual con una vecina. */
  private conexion(v: NodoSala): NodoSala {
    return v === this.actual.padre ? this.actual : v;
  }

  aperturaHacia(v: NodoSala): number {
    return this.conexion(v).apertura;
  }

  /** Avanza el estado: elige la vecina más cercana, la carga, abre o cierra puertas y cambia de sala al cruzar. */
  actualizar(dt: number, j: Jugador): Paso {
    this.reloj += dt;
    const a = this.actual;
    let mejor: { nodo: NodoSala; d: number } | null = null;
    for (const { nodo, puerta } of this.vecinas()) {
      const d = Math.hypot(puerta.x - j.x, puerta.z - j.z);
      if (d < PREPARAR && (!mejor || d < mejor.d)) mejor = { nodo, d };
    }
    // Si se está cruzando una puerta abierta, esa sigue siendo el objetivo aunque otra quede más cerca.
    if (this.objetivo && this.aperturaHacia(this.objetivo) > 0 && this.enPasillo(j)) mejor = { nodo: this.objetivo, d: 0 };
    this.objetivo = mejor?.nodo ?? null;
    if (this.objetivo) {
      this.cargar(this.objetivo);
      if (this.objetivo.estado === 'lista') this.ubicar(this.objetivo);
    }

    for (const { nodo } of this.vecinas()) {
      const con = this.conexion(nodo);
      const abrir = nodo === this.objetivo && nodo.estado === 'lista' && (mejor?.d ?? 99) < ABRIR;
      con.apertura = Math.max(0, Math.min(1, con.apertura + (abrir ? 1 : -1) * VELOCIDAD_PUERTA * dt));
    }

    // Cambio de sala: el jugador ya está dentro de la vecina.
    const v = this.objetivo;
    if (v && v.disp && v.estado === 'lista' && this.aperturaHacia(v) > 0.5) {
      const local = aplicar(invertir(v.pose), j.x, j.z);
      if (dentroDeSala(v.disp, local.x, local.z, 0.05)) {
        const cambio = invertir(v.pose);
        for (const n of [a, v]) n.pose = componer(cambio, n.pose);
        v.pose = { ...ORIGEN };
        this.actual = v;
        this.objetivo = a;
        this.podar();
        return { cambio, entro: v };
      }
    }
    return { cambio: null, entro: null };
  }

  /** Pose de la vecina respecto a la actual (que está en el origen). */
  private ubicar(v: NodoSala): void {
    const a = this.actual;
    if (v === a.padre) {
      if (!v.disp) return;
      const desdeMadre = poseHija(v.disp.puertas[a.puertaEnPadre]);
      v.pose = componer(a.pose, invertir(desdeMadre));
    } else if (a.disp) v.pose = componer(a.pose, poseHija(a.disp.puertas[v.puertaEnPadre]));
  }

  private enPasillo(j: Jugador): boolean {
    const a = this.actual;
    if (!a.disp) return false;
    const l = aplicar(invertir(a.pose), j.x, j.z);
    return !dentroDeSala(a.disp, l.x, l.z, -0.01);
  }

  /** Salas que deben tener geometría: la actual y la vecina en uso. */
  cargadas(): NodoSala[] {
    const salida = [this.actual];
    for (const { nodo } of this.vecinas()) {
      if (nodo.estado !== 'lista') continue;
      if (nodo === this.objetivo || this.aperturaHacia(nodo) > 0) salida.push(nodo);
    }
    return salida;
  }

  /** Muros en coordenadas del mundo, con las hojas de las puertas que no están abiertas. */
  muros(): Segmento[] {
    const salida: Segmento[] = [];
    const cargadas = new Set(this.cargadas());
    for (const n of cargadas) {
      if (!n.disp) continue;
      const locales: Segmento[] = [...n.disp.muros];
      n.disp.puertas.forEach((p, i) => {
        const h = n.hijos.get(i);
        if (!(h && cargadas.has(h) && h.apertura > 0.9)) locales.push(hojaDePuerta(p));
      });
      if (n.disp.conEntrada && !(n.padre && cargadas.has(n.padre) && n.apertura > 0.9)) locales.push(hojaDePuerta(puertaDeEntrada()));
      for (const s of locales) salida.push(aplicarSegmento(n.pose, s));
    }
    return salida;
  }

  /** Suelta los datos de salas lejanas: la memoria no crece aunque el recorrido sea largo. */
  private podar(): void {
    const a = this.actual;
    // Cada antepasado conserva solo el enlace hacia el camino que lleva a la actual.
    let hijo: NodoSala = a;
    for (let n = a.padre; n; hijo = n, n = n.padre) {
      for (const [i, h] of n.hijos) if (h !== hijo) n.hijos.delete(i);
      // De la abuela para arriba quedan solo los títulos; se recargan (de la caché) si se vuelve.
      if (n !== a.padre && !n.esVestibulo && n.estado === 'lista') {
        n.estado = 'pendiente';
        n.articulo = undefined;
        n.disp = undefined;
      }
    }
    // Las hijas que no están en uso pierden su sala cargada.
    for (const h of a.hijos.values()) {
      if (h !== this.objetivo) h.apertura = 0;
      h.hijos.clear();
    }
  }

  /** Recorrido de títulos desde el vestíbulo hasta la sala actual. */
  ruta(): string[] {
    const salida: string[] = [];
    for (let n: NodoSala | null = this.actual; n; n = n.padre) salida.unshift(n.articulo?.titulo ?? n.titulo);
    return salida;
  }
}
