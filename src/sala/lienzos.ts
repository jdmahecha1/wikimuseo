import * as THREE from 'three';
import { ajustarTexto } from './texto';
import type { Imagen } from '../wiki/tipos';

// Todo lo que lleva letra (placas, cartelas, letreros de puertas) se dibuja en canvas.
// Paleta del museo: papel crema, tinta casi negra y un dorado apagado para los filetes.
export const PAPEL = '#efe8da';
export const TINTA = '#2a231c';
export const TINTA_SUAVE = '#5e5345';
export const FILETE = '#9a7d4e';
export const SERIF = '"Source Serif 4", Georgia, serif';

function lienzo(ancho: number, alto: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = ancho;
  c.height = alto;
  const g = c.getContext('2d')!;
  return { c, g };
}

function textura(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const medidor = lienzo(8, 8).g;
const medirCon = (peso: number, estilo = '') => (tam: number) => {
  medidor.font = `${estilo} ${peso} ${tam}px ${SERIF}`;
  return (s: string) => medidor.measureText(s).width;
};

function fondoPapel(g: CanvasRenderingContext2D, w: number, h: number, borde = true): void {
  g.fillStyle = PAPEL;
  g.fillRect(0, 0, w, h);
  if (borde) {
    g.strokeStyle = FILETE;
    g.lineWidth = Math.max(2, w / 260);
    const m = w * 0.035;
    g.strokeRect(m, m, w - 2 * m, h - 2 * m);
  }
}

/** Placa de una sección: título y texto ajustado al espacio. */
export function placa(titulo: string, texto: string, w = 600, h = 800): THREE.CanvasTexture {
  const { c, g } = lienzo(w, h);
  fondoPapel(g, w, h);
  const m = w * 0.1;
  const t = ajustarTexto(titulo, medirCon(600), w - 2 * m, h * 0.2, 44, 26, 1.2);
  g.fillStyle = TINTA;
  g.textBaseline = 'top';
  g.font = `600 ${t.tam}px ${SERIF}`;
  let y = m;
  for (const l of t.lineas) {
    g.fillText(l, m, y);
    y += t.tam * 1.2;
  }
  y += 10;
  g.fillStyle = FILETE;
  g.fillRect(m, y, w * 0.18, 3);
  y += 26;
  const cuerpo = ajustarTexto(texto, medirCon(400), w - 2 * m, h - y - m, 27, 17);
  g.fillStyle = TINTA;
  g.font = `400 ${cuerpo.tam}px ${SERIF}`;
  for (const l of cuerpo.lineas) {
    g.fillText(l, m, y);
    y += cuerpo.tam * 1.38;
  }
  return textura(c);
}

/** Panel del atril: título del artículo, resumen y la fuente. */
export function atril(titulo: string, resumen: string, pie: string, w = 900, h = 1100): THREE.CanvasTexture {
  const { c, g } = lienzo(w, h);
  fondoPapel(g, w, h);
  const m = w * 0.09;
  g.textBaseline = 'top';
  const t = ajustarTexto(titulo, medirCon(600), w - 2 * m, h * 0.22, 72, 34, 1.15);
  g.fillStyle = TINTA;
  g.font = `600 ${t.tam}px ${SERIF}`;
  let y = m;
  for (const l of t.lineas) {
    g.fillText(l, m, y);
    y += t.tam * 1.15;
  }
  y += 16;
  g.fillStyle = FILETE;
  g.fillRect(m, y, w * 0.16, 4);
  y += 34;
  const cuerpo = ajustarTexto(resumen, medirCon(400), w - 2 * m, h - y - m - 50, 34, 19);
  g.fillStyle = TINTA;
  g.font = `400 ${cuerpo.tam}px ${SERIF}`;
  for (const l of cuerpo.lineas) {
    g.fillText(l, m, y);
    y += cuerpo.tam * 1.38;
  }
  g.fillStyle = TINTA_SUAVE;
  g.font = `italic 400 22px ${SERIF}`;
  g.fillText(pie, m, h - m - 10);
  return textura(c);
}

/** Cartela de un cuadro: pie de foto, autor y licencia. */
export function cartela(img: Imagen, w = 420, h = 260): THREE.CanvasTexture {
  const { c, g } = lienzo(w, h);
  fondoPapel(g, w, h, false);
  const m = 26;
  g.textBaseline = 'top';
  const pie = img.pie || img.archivo.replace(/^[^:]+:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ');
  const t = ajustarTexto(pie, medirCon(600), w - 2 * m, h - 2 * m - 70, 26, 16, 1.25);
  g.fillStyle = TINTA;
  g.font = `600 ${t.tam}px ${SERIF}`;
  let y = m;
  for (const l of t.lineas) {
    g.fillText(l, m, y);
    y += t.tam * 1.25;
  }
  g.fillStyle = TINTA_SUAVE;
  const autor = ajustarTexto(img.autor, medirCon(400), w - 2 * m, 24, 18, 14, 1.2);
  g.font = `400 ${autor.tam}px ${SERIF}`;
  g.fillText(autor.lineas[0] ?? '', m, h - m - 48);
  g.font = `italic 400 17px ${SERIF}`;
  g.fillText(`${img.licencia} · Wikimedia Commons`, m, h - m - 20);
  return textura(c);
}

/** Letrero sobre una puerta: el destino y, debajo, el estado de la sala. */
export function letrero(destino: string, estado: string, w = 760, h = 190): THREE.CanvasTexture {
  const { c, g } = lienzo(w, h);
  dibujarLetrero(g, w, h, destino, estado);
  return textura(c);
}

export function dibujarLetrero(g: CanvasRenderingContext2D, w: number, h: number, destino: string, estado: string): void {
  g.fillStyle = '#2b2219';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = FILETE;
  g.lineWidth = 3;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const t = ajustarTexto(destino, medirCon(600), w - 60, estado ? h * 0.52 : h * 0.7, 54, 26, 1.1);
  g.fillStyle = PAPEL;
  g.font = `600 ${t.tam}px ${SERIF}`;
  const bloque = t.lineas.length * t.tam * 1.1;
  let y = (estado ? h * 0.42 : h / 2) - bloque / 2 + (t.tam * 1.1) / 2;
  for (const l of t.lineas) {
    g.fillText(l, w / 2, y);
    y += t.tam * 1.1;
  }
  if (estado) {
    g.fillStyle = '#c9b48a';
    g.font = `italic 400 26px ${SERIF}`;
    g.fillText(estado, w / 2, h * 0.8);
  }
}

/** Título grande pintado sobre el muro del fondo. */
export function rotulo(titulo: string, w = 2048, h = 220): THREE.CanvasTexture {
  const { c, g } = lienzo(w, h);
  g.clearRect(0, 0, w, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Una sola línea: se achica la letra hasta que quepa y, si ni así, se corta con puntos suspensivos.
  const MIN = 56;
  let tam = 130;
  while (tam > MIN && medirCon(500)(tam)(titulo) > w - 80) tam -= 4;
  const linea = medirCon(500)(tam)(titulo) <= w - 80 ? titulo : ajustarTexto(titulo, medirCon(500), w - 80, MIN, MIN, MIN, 1).lineas[0];
  g.fillStyle = '#4a3f33';
  g.font = `500 ${tam}px ${SERIF}`;
  g.fillText(linea, w / 2, h / 2);
  return textura(c);
}
