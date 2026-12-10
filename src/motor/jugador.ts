import type { Segmento } from '../sala/disposicion';
import { mover } from './geometria';

export const RADIO = 0.3;
export const ALTURA_OJOS = 1.62;
const CAMINAR = 3.0;
const CORRER = 5.4;
const ACELERACION = 14;

/**
 * Primera persona: ratón con Pointer Lock (o arrastrar si el navegador no lo da),
 * W A S D o flechas para caminar y Mayús para correr.
 */
export class Jugador {
  x = 0;
  z = -1.5;
  yaw = 0;
  pitch = 0;
  activo = false;
  sensibilidad = 0.0022;
  private vx = 0;
  private vz = 0;
  private teclas = new Set<string>();
  private arrastrando = false;

  constructor(private elemento: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!this.activo) return;
      this.teclas.add(e.code);
    });
    addEventListener('keyup', (e) => this.teclas.delete(e.code));
    addEventListener('blur', () => this.teclas.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.activo) return;
      if (document.pointerLockElement === this.elemento || this.arrastrando) this.girar(e.movementX, e.movementY);
    });
    elemento.addEventListener('mousedown', () => {
      if (this.activo && document.pointerLockElement !== this.elemento) this.arrastrando = true;
    });
    addEventListener('mouseup', () => (this.arrastrando = false));
  }

  girar(dx: number, dy: number): void {
    this.yaw -= dx * this.sensibilidad;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - dy * this.sensibilidad));
  }

  soltarTeclas(): void {
    this.teclas.clear();
  }

  actualizar(dt: number, muros: Segmento[]): void {
    const t = this.teclas;
    let f = 0;
    let l = 0;
    if (this.activo) {
      if (t.has('KeyW') || t.has('ArrowUp')) f += 1;
      if (t.has('KeyS') || t.has('ArrowDown')) f -= 1;
      if (t.has('KeyD') || t.has('ArrowRight')) l += 1;
      if (t.has('KeyA') || t.has('ArrowLeft')) l -= 1;
    }
    const largo = Math.hypot(f, l) || 1;
    const vel = t.has('ShiftLeft') || t.has('ShiftRight') ? CORRER : CAMINAR;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    // Adelante es -z girado por yaw; derecha es +x girado.
    const ox = ((-s * f + c * l) / largo) * vel;
    const oz = ((-c * f - s * l) / largo) * vel;
    const k = 1 - Math.exp(-ACELERACION * dt);
    this.vx += (ox - this.vx) * k;
    this.vz += (oz - this.vz) * k;
    if (Math.abs(this.vx) + Math.abs(this.vz) < 1e-4) return;
    const p = mover(this.x, this.z, this.vx * dt, this.vz * dt, muros, RADIO);
    this.x = p.x;
    this.z = p.z;
  }

  /** Lleva al jugador a otro sistema de coordenadas (cuando la sala nueva pasa al origen). */
  cambiarOrigen(x: number, z: number, giro: number): void {
    this.x = x;
    this.z = z;
    this.yaw += giro;
    const c = Math.cos(giro);
    const s = Math.sin(giro);
    const vx = this.vx * c + this.vz * s;
    this.vz = -this.vx * s + this.vz * c;
    this.vx = vx;
  }

  colocar(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.pitch = 0;
    this.vx = this.vz = 0;
  }
}
