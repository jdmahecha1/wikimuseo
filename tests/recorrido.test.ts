import { describe, expect, it } from 'vitest';
import { AZAR, Recorrido, type Fuente } from '../src/motor/recorrido';
import { aplicar, mover } from '../src/motor/geometria';
import { PASILLO_LARGO } from '../src/sala/disposicion';
import type { Articulo } from '../src/wiki/tipos';
import { vestibulo } from '../src/vestibulo';

/** Cada artículo enlaza a tres más con nombres derivados: un museo infinito de juguete. */
function fuenteFalsa(pedidos: string[] = []): Fuente {
  return {
    async articulo(t: string): Promise<Articulo> {
      pedidos.push(t);
      if (t === 'Roto') throw new Error('falló');
      return { idioma: 'es', titulo: t, resumen: `Sala ${t}.`, secciones: [], imagenes: [], enlaces: [`${t}/a`, `${t}/b`, `${t}/c`], url: '' };
    },
    async azar() {
      return 'Sorpresa';
    },
    vestibulo: (b) => vestibulo('es', b),
  };
}

const esperar = () => new Promise((r) => setTimeout(r, 0));

/**
 * Camina hacia un punto (en el mundo) con colisiones, como lo haría el jugador.
 * Devuelve los cambios de sala que ocurrieron.
 */
async function caminar(r: Recorrido, j: { x: number; z: number }, destino: () => { x: number; z: number }, pasos = 600) {
  const entradas: string[] = [];
  for (let i = 0; i < pasos; i++) {
    const d = destino();
    const dx = d.x - j.x;
    const dz = d.z - j.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.05) break;
    const v = Math.min(l, 0.06);
    const p = mover(j.x, j.z, (dx / l) * v, (dz / l) * v, r.muros(), 0.3);
    j.x = p.x;
    j.z = p.z;
    const paso = r.actualizar(1 / 60, j);
    if (paso.cambio) {
      const n = aplicar(paso.cambio, j.x, j.z);
      j.x = n.x;
      j.z = n.z;
      entradas.push(paso.entro!.articulo!.titulo);
      // El destino se calcula sobre la sala actual: al cambiar de sala, se para.
      break;
    }
    if (i % 20 === 0) await esperar();
  }
  return entradas;
}

/** Punto frente a la puerta i de la sala actual: adentro > 0 queda dentro de la sala, < 0 al otro lado. */
const puntoDePuerta = (r: Recorrido, i: number, adentro: number): (() => { x: number; z: number }) => () => {
  const p = r.actual.disp!.puertas[i];
  return { x: p.x + Math.sin(p.rot) * adentro, z: p.z + Math.cos(p.rot) * adentro };
};

describe('recorrido entre salas', () => {
  it('empieza en el vestíbulo, con una puerta por artículo de inicio y una al azar', () => {
    const r = new Recorrido(fuenteFalsa(), null);
    expect(r.actual.esVestibulo).toBe(true);
    const destinos = r.actual.disp!.puertas.map((p) => p.destino);
    expect(destinos[0]).toBe('Faro');
    expect(destinos.at(-1)).toBe(AZAR);
  });

  it('carga la sala solo al acercarse a su puerta', async () => {
    const pedidos: string[] = [];
    const r = new Recorrido(fuenteFalsa(pedidos), null);
    const j = { x: 0, z: -1 };
    r.actualizar(1 / 60, j);
    await esperar();
    expect(pedidos).toEqual([]);
    j.x = 2; // a un lado del atril
    await caminar(r, j, puntoDePuerta(r, 0, -5));
    expect(pedidos).toContain('Faro');
  });

  it('abre la puerta, cruza el pasillo y cambia de sala, que queda en el origen', async () => {
    const r = new Recorrido(fuenteFalsa(), null);
    const j = { x: 2, z: -2 }; // a un lado del atril
    // Atravesar la puerta del centro y seguir derecho dentro de la sala siguiente.
    const entradas = await caminar(r, j, puntoDePuerta(r, 0, -(PASILLO_LARGO + 3)), 900);
    expect(entradas).toEqual(['Faro']);
    expect(r.actual.articulo!.titulo).toBe('Faro');
    expect(r.actual.pose).toEqual({ x: 0, z: 0, rot: 0 });
    // Tras el cambio, el jugador está dentro de la sala nueva, cerca de la entrada.
    expect(j.z).toBeLessThan(0);
    expect(j.z).toBeGreaterThan(-6);
    expect(r.ruta()).toEqual(['Wikimuseo', 'Faro']);
  });

  it('se puede ir de puerta en puerta y volver por la entrada', async () => {
    const r = new Recorrido(fuenteFalsa(), 'Inicio');
    await esperar();
    const j = { x: 2, z: -1 }; // a un lado del atril
    for (const esperado of ['Inicio/a', 'Inicio/a/b']) {
      const i = r.actual.disp!.puertas.findIndex((p) => p.destino === esperado);
      // Ir hasta el frente de la puerta y luego cruzarla.
      await caminar(r, j, puntoDePuerta(r, i, 1.5));
      const entradas = await caminar(r, j, puntoDePuerta(r, i, -(PASILLO_LARGO + 3)), 900);
      expect(entradas).toEqual([esperado]);
    }
    // Volver: la entrada está en el muro sur, al final del pasillo.
    await caminar(r, j, () => ({ x: 0, z: 1 }));
    const entradas = await caminar(r, j, () => {
      const fuera = aplicar(r.actual.pose, 0, PASILLO_LARGO + 3);
      return fuera;
    }, 900);
    expect(entradas).toEqual(['Inicio/a']);
    expect(r.ruta()).toEqual(['Wikimuseo', 'Inicio', 'Inicio/a']);
  });

  it('nunca tiene más de dos salas con geometría y suelta los datos de las lejanas', async () => {
    const r = new Recorrido(fuenteFalsa(), 'Inicio');
    await esperar();
    const j = { x: 2, z: -1 }; // a un lado del atril
    let maximo = 0;
    for (let k = 0; k < 4; k++) {
      const i = 0;
      await caminar(r, j, () => ({ x: 2, z: -2 }));
      await caminar(r, j, puntoDePuerta(r, i, 1.5));
      await caminar(r, j, () => {
        maximo = Math.max(maximo, r.cargadas().length);
        return puntoDePuerta(r, i, -(PASILLO_LARGO + 3))();
      }, 900);
    }
    expect(r.ruta()).toHaveLength(6);
    expect(maximo).toBeLessThanOrEqual(2);
    // Solo la madre conserva su artículo; de la abuela para arriba quedan los títulos.
    let conDatos = 0;
    for (let n = r.actual.padre; n; n = n.padre) if (n.articulo && !n.esVestibulo) conDatos++;
    expect(conDatos).toBe(1);
  });

  it('una sala que falla deja la puerta cerrada y no se puede cruzar', async () => {
    const f = fuenteFalsa();
    const orig = f.articulo;
    f.articulo = async (t) => (t.endsWith('/a') ? orig('Roto') : orig(t));
    const r = new Recorrido(f, 'Inicio');
    await esperar();
    const j = { x: 2, z: -1 }; // a un lado del atril
    const i = r.actual.disp!.puertas.findIndex((p) => p.destino === 'Inicio/a');
    const entradas = await caminar(r, j, puntoDePuerta(r, i, -(PASILLO_LARGO + 3)), 900);
    expect(entradas).toEqual([]);
    const hija = r.actual.hijos.get(i)!;
    expect(hija.estado).toBe('error');
    expect(hija.apertura).toBe(0);
  });

  it('la puerta al azar pide un título y lleva a esa sala', async () => {
    const r = new Recorrido(fuenteFalsa(), null);
    const i = r.actual.disp!.puertas.findIndex((p) => p.destino === AZAR);
    const j = { x: 2, z: -2 }; // a un lado del atril
    await caminar(r, j, puntoDePuerta(r, i, 1.5));
    const entradas = await caminar(r, j, puntoDePuerta(r, i, -(PASILLO_LARGO + 3)), 900);
    expect(entradas).toEqual(['Sorpresa']);
  });
});

