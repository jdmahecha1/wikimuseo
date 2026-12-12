import type { Pose, Segmento } from '../sala/disposicion';
import { PASILLO_LARGO } from '../sala/disposicion';

// Transformaciones en el plano del piso. Un giro rot en Y lleva el vector local (x, z) a
// (x cos + z sin, -x sin + z cos), igual que Object3D.rotation.y en Three.js.

export function aplicar(p: Pose, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c };
}

export function componer(a: Pose, b: Pose): Pose {
  const { x, z } = aplicar(a, b.x, b.z);
  return { x, z, rot: normalizarAngulo(a.rot + b.rot) };
}

export function invertir(p: Pose): Pose {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return { x: -(p.x * c - p.z * s), z: -(p.x * s + p.z * c), rot: normalizarAngulo(-p.rot) };
}

export function normalizarAngulo(a: number): number {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

export function aplicarSegmento(p: Pose, s: Segmento): Segmento {
  const a = aplicar(p, s.x1, s.z1);
  const b = aplicar(p, s.x2, s.z2);
  return { x1: a.x, z1: a.z, x2: b.x, z2: b.z };
}

/**
 * Pose de la sala hija vista desde la sala madre: su pasillo de entrada termina justo en la puerta.
 * La puerta mira hacia dentro de la madre; la hija queda detrás, a un pasillo de distancia.
 */
export function poseHija(puerta: Pose, largo = PASILLO_LARGO): Pose {
  return { x: puerta.x - largo * Math.sin(puerta.rot), z: puerta.z - largo * Math.cos(puerta.rot), rot: normalizarAngulo(puerta.rot) };
}

/** Punto del segmento más cercano a (x, z). */
export function cercano(s: Segmento, x: number, z: number): { x: number; z: number } {
  const dx = s.x2 - s.x1;
  const dz = s.z2 - s.z1;
  const l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / l2));
  return { x: s.x1 + t * dx, z: s.z1 + t * dz };
}

/**
 * Mueve un círculo y lo saca de los muros que toque, de modo que se desliza a lo largo
 * de ellos en vez de frenarse en seco. Se divide en pasos cortos para no atravesar muros delgados.
 */
export function mover(x: number, z: number, dx: number, dz: number, muros: Segmento[], radio: number): { x: number; z: number } {
  const largo = Math.hypot(dx, dz);
  const pasos = Math.max(1, Math.ceil(largo / (radio * 0.5)));
  let px = x;
  let pz = z;
  for (let i = 0; i < pasos; i++) {
    const antesX = px;
    const antesZ = pz;
    px += dx / pasos;
    pz += dz / pasos;
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      let empujado = false;
      for (const m of muros) {
        const c = cercano(m, px, pz);
        const ex = px - c.x;
        const ez = pz - c.z;
        const d = Math.hypot(ex, ez);
        if (d < radio) {
          if (d < 1e-6) {
            // Justo encima de la línea: volver por el lado del muro desde el que se venía.
            let nx = -(m.z2 - m.z1);
            let nz = m.x2 - m.x1;
            const nl = Math.hypot(nx, nz) || 1;
            if ((antesX - c.x) * nx + (antesZ - c.z) * nz < 0) {
              nx = -nx;
              nz = -nz;
            }
            px = c.x + (nx / nl) * radio;
            pz = c.z + (nz / nl) * radio;
          } else {
            px = c.x + (ex / d) * radio;
            pz = c.z + (ez / d) * radio;
          }
          empujado = true;
        }
      }
      if (!empujado) break;
    }
  }
  return { x: px, z: pz };
}

/** Si el rayo desde (x, z) en dirección (dx, dz) choca con el segmento, devuelve la distancia. */
export function rayoSegmento(x: number, z: number, dx: number, dz: number, s: Segmento): number | null {
  const ex = s.x2 - s.x1;
  const ez = s.z2 - s.z1;
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((s.x1 - x) * ez - (s.z1 - z) * ex) / den;
  const u = ((s.x1 - x) * dz - (s.z1 - z) * dx) / den;
  return t >= 0 && u >= 0 && u <= 1 ? t : null;
}
