import { describe, expect, it } from 'vitest';
import {
  ANCHO,
  FONDO_MAX,
  FONDO_MIN,
  MAX_PUERTAS,
  PUERTA_ANCHO,
  capacidad,
  disponer,
  fondoPara,
  hojaDePuerta,
  medidaCuadro,
  piezas,
  type Pose,
} from '../src/sala/disposicion';
import type { Articulo, Imagen } from '../src/wiki/tipos';
import { aplicar, componer, invertir, mover, poseHija, rayoSegmento } from '../src/motor/geometria';

function imagen(seccion: number, ancho = 500, alto = 375): Imagen {
  return { archivo: `Archivo:${seccion}-${Math.random()}.jpg`, url: 'https://x/y.jpg', ancho, alto, pie: '', autor: 'A', licencia: 'CC BY 4.0', paginaUrl: '', seccion };
}

function articulo(nImgs: number, nEnlaces: number, nSecciones = 4): Articulo {
  return {
    idioma: 'es',
    titulo: 'Prueba',
    resumen: 'Resumen.',
    secciones: Array.from({ length: nSecciones }, (_, i) => ({ indice: i + 1, titulo: `Sección ${i + 1}`, nivel: 2, texto: 'x'.repeat(200) })),
    imagenes: Array.from({ length: nImgs }, (_, i) => imagen(i % (nSecciones + 1))),
    enlaces: Array.from({ length: nEnlaces }, (_, i) => `Enlace ${i}`),
    url: '',
  };
}

/** Distancia entre dos poses sobre las paredes. */
const dist = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z);

describe('disposición de una sala', () => {
  it('ordena las piezas: imágenes de la introducción, luego cada sección con su placa', () => {
    const a = articulo(0, 0, 2);
    a.imagenes = [imagen(2), imagen(0), imagen(1)];
    a.secciones.push({ indice: 3, titulo: 'Referencias', nivel: 2, texto: 'x'.repeat(200) });
    const p = piezas(a).map((x) => (x.tipo === 'placa' ? x.titulo : `img${x.imagen.seccion}`));
    expect(p).toEqual(['img0', 'Sección 1', 'img1', 'Sección 2', 'img2']);
  });

  it('cada pieza y cada puerta tiene su propia ranura y queda dentro de la sala', () => {
    const d = disponer(articulo(14, 20));
    expect(d.puertas).toHaveLength(MAX_PUERTAS);
    const todas: Pose[] = [...d.puertas, ...d.cuadros, ...d.placas];
    for (let i = 0; i < todas.length; i++) {
      expect(Math.abs(todas[i].x)).toBeLessThanOrEqual(ANCHO / 2 + 1e-9);
      expect(todas[i].z).toBeLessThanOrEqual(1e-9);
      expect(todas[i].z).toBeGreaterThanOrEqual(-d.fondo - 1e-9);
      for (let j = i + 1; j < todas.length; j++) expect(dist(todas[i], todas[j])).toBeGreaterThan(2);
    }
  });

  it('el fondo crece con el contenido y respeta los límites', () => {
    expect(disponer(articulo(0, 2, 0)).fondo).toBe(FONDO_MIN);
    const grande = disponer(articulo(14, 9, 6));
    expect(grande.fondo).toBeGreaterThan(FONDO_MIN);
    expect(grande.fondo).toBeLessThanOrEqual(FONDO_MAX);
    expect(capacidad(fondoPara(20))).toBeGreaterThanOrEqual(20);
  });

  it('las puertas empiezan por el fondo de la sala, lejos de la entrada', () => {
    const d = disponer(articulo(0, 3, 0));
    for (const p of d.puertas) expect(p.z).toBeCloseTo(-d.fondo);
    expect(d.puertas[0].x).toBeCloseTo(0);
  });

  it('la imagen principal ocupa el centro del fondo, frente a la entrada, y ahí no va puerta', () => {
    const a = articulo(5, 9);
    const d = disponer(a);
    const centro = d.cuadros.find((c) => Math.abs(c.x) < 1e-9 && Math.abs(c.z + d.fondo) < 1e-9);
    expect(centro).toBeDefined();
    // Es la primera imagen de la introducción.
    expect(centro!.imagen).toBe(a.imagenes[0]);
    expect(d.puertas.some((p) => Math.abs(p.x) < 1e-9 && Math.abs(p.z + d.fondo) < 1e-9)).toBe(false);
    expect(centro!.ancho).toBeGreaterThan(2.4);
  });

  it('los muros dejan un hueco del ancho de la puerta frente a cada puerta', () => {
    const d = disponer(articulo(2, 5));
    for (const p of d.puertas) {
      // Un rayo desde dentro hacia la puerta no choca con ningún muro.
      const dx = -Math.sin(p.rot);
      const dz = -Math.cos(p.rot);
      const desde = { x: p.x - dx * 2, z: p.z - dz * 2 };
      const choques = d.muros.map((m) => rayoSegmento(desde.x, desde.z, dx, dz, m)).filter((t) => t !== null && t < 2.5);
      expect(choques).toEqual([]);
      // Y la hoja de la puerta sí lo cierra.
      expect(rayoSegmento(desde.x, desde.z, dx, dz, hojaDePuerta(p))).toBeCloseTo(2);
    }
  });

  it('el vestíbulo no tiene entrada', () => {
    const d = disponer(articulo(0, 4, 0), { conEntrada: false });
    const centroSur = d.muros.map((m) => rayoSegmento(0, -2, 0, 1, m)).filter((t) => t !== null);
    expect(centroSur.length).toBeGreaterThan(0);
  });

  it('los cuadros conservan la proporción de la imagen y caben en su ranura', () => {
    const ancho = medidaCuadro({ ancho: 1000, alto: 250 }, 3.4);
    expect(ancho.ancho / ancho.alto).toBeCloseTo(4);
    expect(ancho.ancho).toBeLessThanOrEqual(2.5);
    const alto = medidaCuadro({ ancho: 300, alto: 900 }, 3.4);
    expect(alto.alto).toBeLessThanOrEqual(2.1);
    expect(alto.ancho / alto.alto).toBeCloseTo(1 / 3);
  });
});

describe('geometría', () => {
  it('componer con la inversa devuelve la identidad', () => {
    const p = { x: 3, z: -7, rot: 1.1 };
    const q = componer(p, invertir(p));
    expect(q.x).toBeCloseTo(0);
    expect(q.z).toBeCloseTo(0);
    expect(q.rot).toBeCloseTo(0);
  });

  it('la sala hija queda detrás de la puerta, con su pasillo llegando justo a ella', () => {
    // Puerta en el muro oeste, mirando hacia dentro (+x).
    const puerta = { x: -7, z: -10, rot: Math.PI / 2 };
    const hija = poseHija(puerta, 6);
    const finPasillo = aplicar(hija, 0, 6);
    expect(finPasillo.x).toBeCloseTo(-7);
    expect(finPasillo.z).toBeCloseTo(-10);
    // El fondo de la hija queda más al oeste.
    expect(aplicar(hija, 0, -10).x).toBeLessThan(-7);
  });

  it('el jugador se desliza a lo largo de un muro sin atravesarlo', () => {
    const muro = { x1: -5, z1: 0, x2: 5, z2: 0 };
    const p = mover(0, -1, 1, 3, [muro], 0.3);
    expect(p.z).toBeLessThanOrEqual(-0.3 + 1e-6);
    expect(p.x).toBeCloseTo(1);
  });

  it('no atraviesa un muro aunque el paso sea largo', () => {
    const muro = { x1: -5, z1: 0, x2: 5, z2: 0 };
    expect(mover(0, -0.5, 0, 5, [muro], 0.3).z).toBeLessThan(0);
  });

  it('si el centro cae justo sobre el muro, vuelve por el lado desde el que venía', () => {
    const muro = { x1: -5, z1: 0, x2: 5, z2: 0 };
    // Un paso que deja el centro exactamente sobre la línea, viniendo desde z > 0 y desde z < 0.
    expect(mover(0, 0.1, 0, -0.1, [muro], 0.3).z).toBeGreaterThan(0);
    expect(mover(0, -0.1, 0, 0.1, [muro], 0.3).z).toBeLessThan(0);
  });

  it('cabe por el hueco de una puerta', () => {
    const h = PUERTA_ANCHO / 2;
    const muros = [
      { x1: -5, z1: 0, x2: -h, z2: 0 },
      { x1: h, z1: 0, x2: 5, z2: 0 },
    ];
    expect(mover(0, -1, 0, 2, muros, 0.3).z).toBeCloseTo(1);
  });
});
