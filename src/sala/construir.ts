import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ALTO_PASILLO,
  PASILLO_ANCHO,
  PASILLO_LARGO,
  PUERTA_ALTO,
  PUERTA_ANCHO,
  puertaDeEntrada,
  type Disposicion,
  type Pose,
  type Segmento,
} from './disposicion';
import { materiales } from './materiales';
import { atril, cartela, dibujarLetrero, placa, rotulo } from './lienzos';
import { descargarImagen, encolar } from './tareas';
import type { Imagen } from '../wiki/tipos';

const GROSOR = 0.2;
const CARA = GROSOR / 2 + 0.005;

/** Caja con su eje largo sobre x, ubicada y girada como una pieza de la sala. */
function caja(w: number, h: number, d: number, x: number, y: number, z: number, rot: number, uvMetros = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uvMetros > 0) {
    // Repetir la textura a lo largo según los metros, para que no se estire en muros largos.
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (w / uvMetros));
  }
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(1, 1, 1)));
  return g;
}

function cajaSegmento(s: Segmento, alto: number, y0: number, grosor: number, uvMetros = 0): THREE.BufferGeometry {
  const dx = s.x2 - s.x1;
  const dz = s.z2 - s.z1;
  const largo = Math.hypot(dx, dz);
  return caja(largo + grosor * 0.999, alto, grosor, (s.x1 + s.x2) / 2, y0 + alto / 2, (s.z1 + s.z2) / 2, Math.atan2(-dz, dx), uvMetros);
}

/** Pieza colgada: posición sobre la cara del muro según la pose de la ranura. */
function colgar(o: THREE.Object3D, p: Pose, y = 0, separacion = CARA): THREE.Object3D {
  o.position.set(p.x + Math.sin(p.rot) * separacion, y, p.z + Math.cos(p.rot) * separacion);
  o.rotation.y = p.rot;
  return o;
}

export interface Letrero {
  lienzo: HTMLCanvasElement;
  textura: THREE.CanvasTexture;
  destino: string;
  estado: string;
}

export interface CuadroMalla {
  malla: THREE.Mesh;
  imagen: Imagen;
}

/** La geometría de una sala, con lo necesario para animar sus puertas y liberarla después. */
export class SalaMalla {
  readonly grupo = new THREE.Group();
  readonly hojas = new Map<number, THREE.Object3D[]>();
  readonly hojasEntrada: THREE.Object3D[] = [];
  readonly letreros = new Map<number, Letrero>();
  letreroEntrada: Letrero | null = null;
  readonly cuadros: CuadroMalla[] = [];
  private propios: { dispose(): void }[] = [];
  private bitmaps = new Set<ImageBitmap>();
  private abortar = new AbortController();
  private viva = true;

  constructor(
    readonly disp: Disposicion,
    textos: { fuente: string; nombrePuerta: (d: string) => string; destinoEntrada: string },
  ) {
    const m = materiales();
    const d = disp;
    const muros: THREE.BufferGeometry[] = [];
    const madera: THREE.BufferGeometry[] = [];

    // Muros: los de la sala llegan al techo; los del pasillo son más bajos.
    for (const s of d.muros) {
      const esAtril = Math.abs(s.x1) < 1 && Math.abs(s.x2) < 1 && s.z1 < -2 && s.z2 < -2 && s.z1 > -4.5;
      if (esAtril) continue;
      const pasillo = s.z1 >= -1e-6 && s.z2 >= -1e-6 && d.conEntrada && Math.abs(Math.abs(s.x1) - PASILLO_ANCHO / 2) < 1e-6;
      const alto = pasillo ? ALTO_PASILLO : d.alto;
      muros.push(cajaSegmento(s, alto, 0, GROSOR, 3));
      madera.push(cajaSegmento(s, 0.16, 0, GROSOR + 0.03));
    }

    // Dinteles y marcos de cada puerta.
    const marcos = (p: Pose, altoMuro: number) => {
      const r = p.rot;
      const ax = Math.cos(r);
      const az = -Math.sin(r);
      muros.push(caja(PUERTA_ANCHO, altoMuro - PUERTA_ALTO, GROSOR, p.x, PUERTA_ALTO + (altoMuro - PUERTA_ALTO) / 2, p.z, r, 3));
      for (const lado of [-1, 1]) {
        const o = (PUERTA_ANCHO / 2 + 0.06) * lado;
        madera.push(caja(0.12, PUERTA_ALTO, GROSOR + 0.08, p.x + ax * o, PUERTA_ALTO / 2, p.z + az * o, r));
      }
      madera.push(caja(PUERTA_ANCHO + 0.24, 0.12, GROSOR + 0.08, p.x, PUERTA_ALTO + 0.06, p.z, r));
    };
    d.puertas.forEach((p) => marcos(p, d.alto));
    if (d.conEntrada) {
      marcos({ x: 0, z: 0, rot: Math.PI }, d.alto);
      // Fin del pasillo: tramos de muro a los lados de la puerta y dintel bajo.
      const fin = puertaDeEntrada();
      const resto = (PASILLO_ANCHO - PUERTA_ANCHO) / 2;
      for (const lado of [-1, 1]) {
        muros.push(caja(resto, ALTO_PASILLO, GROSOR, lado * (PUERTA_ANCHO / 2 + resto / 2), ALTO_PASILLO / 2, fin.z, 0, 3));
      }
      marcos(fin, ALTO_PASILLO);
    }

    this.agregar(new THREE.Mesh(mergeGeometries(muros), m.muro));
    this.agregar(new THREE.Mesh(mergeGeometries(madera), m.nogal));

    // Piso y techo de la sala y del pasillo.
    const piso = new THREE.PlaneGeometry(d.ancho, d.fondo);
    piso.getAttribute('uv').array.forEach((_, i, a) => ((a as Float32Array)[i] *= i % 2 === 0 ? d.ancho / 4 : d.fondo / 4));
    piso.rotateX(-Math.PI / 2).translate(0, 0, -d.fondo / 2);
    const pisos = [piso];
    const techo = new THREE.PlaneGeometry(d.ancho, d.fondo).rotateX(Math.PI / 2).translate(0, d.alto, -d.fondo / 2);
    const techos = [techo];
    if (d.conEntrada) {
      const pp = new THREE.PlaneGeometry(PASILLO_ANCHO, PASILLO_LARGO);
      pp.getAttribute('uv').array.forEach((_, i, a) => ((a as Float32Array)[i] *= i % 2 === 0 ? PASILLO_ANCHO / 4 : PASILLO_LARGO / 4));
      pisos.push(pp.rotateX(-Math.PI / 2).translate(0, 0, PASILLO_LARGO / 2));
      techos.push(new THREE.PlaneGeometry(PASILLO_ANCHO, PASILLO_LARGO).rotateX(Math.PI / 2).translate(0, ALTO_PASILLO, PASILLO_LARGO / 2));
    }
    this.agregar(new THREE.Mesh(mergeGeometries(pisos), m.piso));
    this.agregar(new THREE.Mesh(mergeGeometries(techos), m.techo));
    // Lucernarios: paneles separados por vigas a lo largo de la sala.
    const paneles: THREE.BufferGeometry[] = [];
    const n = Math.max(1, Math.round((d.fondo - 4) / 3.2));
    const paso = (d.fondo - 4) / n;
    for (let k = 0; k < n; k++) {
      paneles.push(new THREE.PlaneGeometry(2.2, paso - 0.5).rotateX(Math.PI / 2).translate(0, d.alto - 0.02, -2 - paso * (k + 0.5)));
    }
    this.agregar(new THREE.Mesh(mergeGeometries(paneles), m.lucernario));

    // Hojas de las puertas (corredizas, se esconden dentro del muro).
    const hojasDe = (p: Pose): THREE.Object3D[] => {
      const g = new THREE.Group();
      colgar(g, p, 0, 0);
      const salida: THREE.Object3D[] = [];
      for (const lado of [-1, 1]) {
        const h = new THREE.Mesh(this.propio(new THREE.BoxGeometry(PUERTA_ANCHO / 2, PUERTA_ALTO - 0.02, 0.05)), m.hoja);
        h.position.set((lado * PUERTA_ANCHO) / 4, PUERTA_ALTO / 2, 0);
        h.userData.lado = lado;
        g.add(h);
        salida.push(h);
      }
      this.grupo.add(g);
      return salida;
    };
    d.puertas.forEach((p, i) => {
      this.hojas.set(i, hojasDe(p));
      this.letreros.set(i, this.letrero(p, textos.nombrePuerta(p.destino)));
    });
    if (d.conEntrada) {
      this.hojasEntrada.push(...hojasDe(puertaDeEntrada()));
      this.letreroEntrada = this.letrero({ ...puertaDeEntrada(), z: PASILLO_LARGO - 0.06 }, textos.destinoEntrada, true);
    }

    // Título sobre el muro del fondo.
    const ancho = Math.min(d.ancho - 1, 11);
    const rot = this.plano(ancho, ancho * (220 / 2048), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    colgar(rot, { x: 0, z: -d.fondo, rot: 0 }, d.alto - 0.75);
    encolar(() => this.viva && this.pintar(rot, rotulo(d.titulo)));

    // Atril con el resumen.
    const atr = new THREE.Group();
    atr.position.set(d.atril.x, 0, d.atril.z);
    atr.rotation.y = d.atril.rot;
    const pata = new THREE.Mesh(this.propio(new THREE.BoxGeometry(0.14, 1.0, 0.14)), m.nogal);
    pata.position.y = 0.5;
    const base = new THREE.Mesh(this.propio(new THREE.BoxGeometry(0.7, 0.05, 0.5)), m.nogal);
    base.position.y = 0.025;
    const tablero = new THREE.Group();
    tablero.position.set(0, 1.12, 0);
    tablero.rotation.x = -0.62;
    const tabla = new THREE.Mesh(this.propio(new THREE.BoxGeometry(1.02, 1.24, 0.05)), m.nogal);
    const hoja = this.plano(0.92, 0.92 * (1100 / 900), new THREE.MeshBasicMaterial({ color: 0xf6f1e7 }));
    hoja.position.z = 0.027;
    tablero.add(tabla, hoja);
    atr.add(pata, base, tablero);
    this.grupo.add(atr);
    encolar(() => this.viva && this.pintar(hoja, atril(d.titulo, d.resumen, textos.fuente)));

    // Placas de las secciones.
    for (const p of d.placas) {
      const g = colgar(new THREE.Group(), p, 1.75);
      const fondo = new THREE.Mesh(this.propio(new THREE.BoxGeometry(1.28, 1.68, 0.03)), m.nogal);
      fondo.position.z = 0.015;
      const papel = this.plano(1.2, 1.6, new THREE.MeshBasicMaterial({ color: 0xf6f1e7 }));
      papel.position.z = 0.032;
      g.add(fondo, papel);
      this.grupo.add(g);
      encolar(() => this.viva && this.pintar(papel, placa(p.titulo, p.texto)));
    }

    // Cuadros con marco, paspartú, mancha de luz y cartela.
    for (const c of d.cuadros) {
      const g = colgar(new THREE.Group(), c, c.y);
      const marco = new THREE.Mesh(this.propio(new THREE.BoxGeometry(c.ancho + 0.3, c.alto + 0.3, 0.06)), m.nogal);
      marco.position.z = 0.03;
      const paspartu = new THREE.Mesh(this.propio(new THREE.PlaneGeometry(c.ancho + 0.18, c.alto + 0.18)), m.paspartu);
      paspartu.position.z = 0.061;
      const lienzo = new THREE.Mesh(this.propio(new THREE.PlaneGeometry(c.ancho, c.alto)), m.lienzoVacio);
      lienzo.position.z = 0.063;
      const mancha = new THREE.Mesh(this.propio(new THREE.PlaneGeometry(c.ancho + 1.6, c.alto + 1.4)), m.mancha);
      mancha.position.set(0, 0.45, 0.002);
      mancha.renderOrder = 1;
      const tarjeta = this.plano(0.42, 0.26, new THREE.MeshBasicMaterial({ color: 0xf6f1e7 }));
      // Cartela a la derecha del marco, a la altura de la vista (1,15 m del piso).
      const derecha = c.ancho / 2 + 0.15 + 0.26;
      tarjeta.position.set(derecha, 1.15 - c.y, 0.003);
      g.add(mancha, marco, paspartu, lienzo, tarjeta);
      this.grupo.add(g);
      this.cuadros.push({ malla: lienzo, imagen: c.imagen });
      encolar(() => this.viva && this.pintar(tarjeta, cartela(c.imagen)));
      this.cargarImagen(lienzo, c.imagen.url);
    }
  }

  private propio<T extends { dispose(): void }>(x: T): T {
    this.propios.push(x);
    return x;
  }

  private agregar(o: THREE.Mesh): void {
    this.propios.push(o.geometry);
    this.grupo.add(o);
  }

  private plano(w: number, h: number, mat: THREE.MeshBasicMaterial): THREE.Mesh {
    const malla = new THREE.Mesh(this.propio(new THREE.PlaneGeometry(w, h)), this.propio(mat));
    this.grupo.add(malla);
    return malla;
  }

  /** Pone una textura de canvas que no cambia más: tras subirla a la GPU se suelta la copia en RAM. */
  private pintar(malla: THREE.Mesh, t: THREE.CanvasTexture): void {
    t.onUpdate = () => {
      const c = t.image as HTMLCanvasElement;
      c.width = c.height = 0;
      t.onUpdate = null;
    };
    const mat = malla.material as THREE.MeshBasicMaterial;
    mat.map = this.propio(t);
    mat.color.set(0xffffff);
    mat.needsUpdate = true;
  }

  private letrero(p: Pose, destino: string, haciaAtras = false): Letrero {
    const c = document.createElement('canvas');
    c.width = 760;
    c.height = 190;
    const t = this.propio(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    // En el pasillo el techo es bajo: el letrero va más chico, justo sobre el marco.
    const ancho = haciaAtras ? 1.3 : 1.9;
    const malla = this.plano(ancho, ancho * (190 / 760), new THREE.MeshBasicMaterial({ map: t }));
    colgar(malla, p, haciaAtras ? PUERTA_ALTO + 0.2 : PUERTA_ALTO + 0.5, haciaAtras ? 0.11 : CARA + 0.01);
    const l: Letrero = { lienzo: c, textura: t, destino, estado: '\u0000' };
    encolar(() => this.viva && this.actualizarLetrero(l, '', true));
    return l;
  }

  actualizarLetrero(l: Letrero, estado: string, primera = false): void {
    // Hasta que la cola lo dibuje por primera vez no se pinta aquí: así no se dibujan diez letreros en un solo cuadro.
    if (l.estado === estado || (l.estado === '\u0000' && !primera)) return;
    l.estado = estado;
    dibujarLetrero(l.lienzo.getContext('2d')!, l.lienzo.width, l.lienzo.height, l.destino, estado);
    l.textura.needsUpdate = true;
  }

  private cargarImagen(malla: THREE.Mesh, url: string): void {
    descargarImagen(url, this.abortar.signal).then(
      (bmp) => {
        if (!this.viva) return bmp.close();
        this.bitmaps.add(bmp);
        encolar(() => {
          if (!this.viva) return;
          const t = this.propio(new THREE.Texture(bmp));
          t.flipY = false;
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 4;
          t.needsUpdate = true;
          malla.material = this.propio(new THREE.MeshBasicMaterial({ map: t, color: 0xf4f1ec }));
        });
      },
      () => {
        /* Sin imagen queda el lienzo neutro; la cartela sigue mostrando el crédito. */
      },
    );
  }

  /** Abre o cierra las hojas: se deslizan hacia los lados dentro del muro. */
  static abrir(hojas: THREE.Object3D[], apertura: number): void {
    const e = apertura * apertura * (3 - 2 * apertura);
    for (const h of hojas) {
      h.position.x = (h.userData.lado * PUERTA_ANCHO) / 4 + h.userData.lado * e * (PUERTA_ANCHO / 2 - 0.02);
      h.visible = e < 0.999;
    }
  }

  liberar(): void {
    this.viva = false;
    this.abortar.abort();
    for (const x of this.propios) x.dispose();
    for (const b of this.bitmaps) b.close();
    this.propios = [];
    this.bitmaps.clear();
    this.grupo.removeFromParent();
    this.grupo.clear();
    this.cuadros.length = 0;
    this.hojas.clear();
    this.letreros.clear();
  }
}
