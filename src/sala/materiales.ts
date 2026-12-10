import * as THREE from 'three';

// Texturas del edificio hechas en canvas una sola vez y compartidas por todas las salas.
// No se liberan al descargar una sala: son pocas y pequeñas.

function ruido(g: CanvasRenderingContext2D, w: number, h: number, fuerza: number, semilla = 1): void {
  const datos = g.getImageData(0, 0, w, h);
  let s = semilla;
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < datos.data.length; i += 4) {
    const n = (azar() - 0.5) * fuerza;
    datos.data[i] += n;
    datos.data[i + 1] += n;
    datos.data[i + 2] += n;
  }
  g.putImageData(datos, 0, 0);
}

function lienzo(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

function tex(c: HTMLCanvasElement, repetir = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Yeso cálido: más claro arriba (la luz del lucernario) y un poco más oscuro cerca del zócalo. */
function yeso(): THREE.CanvasTexture {
  const { c, g } = lienzo(256, 512);
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#f1ece2');
  gr.addColorStop(0.45, '#e8e1d4');
  gr.addColorStop(1, '#d6cdbd');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 512);
  ruido(g, 256, 512, 6, 7);
  const t = tex(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Tablas de roble de 2 m de largo en hileras desfasadas. */
function piso(): THREE.CanvasTexture {
  const { c, g } = lienzo(512, 512);
  const filas = 8;
  const alto = 512 / filas;
  let s = 3;
  const azar = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let f = 0; f < filas; f++) {
    const desfase = (f % 2) * 256 + (f % 3) * 60;
    for (let k = -2; k < 3; k++) {
      const x = k * 256 + desfase;
      const tono = 0.85 + azar() * 0.2;
      g.fillStyle = `rgb(${Math.round(150 * tono)},${Math.round(112 * tono)},${Math.round(76 * tono)})`;
      g.fillRect(x, f * alto, 256, alto);
      // Veta
      g.strokeStyle = `rgba(70,45,25,${0.08 + azar() * 0.08})`;
      g.lineWidth = 1;
      for (let v = 0; v < 5; v++) {
        g.beginPath();
        const y0 = f * alto + 6 + azar() * (alto - 12);
        g.moveTo(x, y0);
        g.bezierCurveTo(x + 80, y0 + (azar() - 0.5) * 6, x + 170, y0 + (azar() - 0.5) * 6, x + 256, y0);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,25,15,0.55)';
      g.fillRect(x, f * alto, 2, alto);
    }
    g.fillStyle = 'rgba(40,25,15,0.5)';
    g.fillRect(0, f * alto, 512, 2);
  }
  ruido(g, 512, 512, 10, 11);
  return tex(c);
}

/** Madera oscura de marcos, zócalos y atril. */
function nogal(): THREE.CanvasTexture {
  const { c, g } = lienzo(128, 128);
  g.fillStyle = '#3a2a1e';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(20,12,6,0.35)';
  for (let i = 0; i < 20; i++) {
    g.beginPath();
    g.moveTo(0, i * 6.4 + 2);
    g.lineTo(128, i * 6.4 + 3);
    g.stroke();
  }
  ruido(g, 128, 128, 8, 5);
  return tex(c);
}

/** Hoja de puerta con dos tableros. */
function hoja(): THREE.CanvasTexture {
  const { c, g } = lienzo(128, 384);
  g.fillStyle = '#6b4a30';
  g.fillRect(0, 0, 128, 384);
  g.strokeStyle = 'rgba(30,18,8,0.55)';
  g.lineWidth = 4;
  g.strokeRect(18, 22, 92, 150);
  g.strokeRect(18, 200, 92, 160);
  g.strokeStyle = 'rgba(255,230,200,0.12)';
  g.lineWidth = 2;
  g.strokeRect(22, 26, 84, 142);
  g.strokeRect(22, 204, 84, 152);
  ruido(g, 128, 384, 10, 9);
  return tex(c, false);
}

/** Mancha de luz suave sobre la pared, encima de cada cuadro. */
function mancha(): THREE.CanvasTexture {
  const { c, g } = lienzo(256, 256);
  const gr = g.createRadialGradient(128, 90, 10, 128, 120, 128);
  gr.addColorStop(0, 'rgba(255,244,220,0.9)');
  gr.addColorStop(0.5, 'rgba(255,240,210,0.35)');
  gr.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return tex(c, false);
}

export interface Materiales {
  muro: THREE.MeshLambertMaterial;
  piso: THREE.MeshLambertMaterial;
  techo: THREE.MeshLambertMaterial;
  lucernario: THREE.MeshBasicMaterial;
  nogal: THREE.MeshLambertMaterial;
  hoja: THREE.MeshLambertMaterial;
  paspartu: THREE.MeshLambertMaterial;
  mancha: THREE.MeshBasicMaterial;
  lienzoVacio: THREE.MeshBasicMaterial;
}

let compartidos: Materiales | null = null;

export function materiales(): Materiales {
  if (compartidos) return compartidos;
  compartidos = {
    muro: new THREE.MeshLambertMaterial({ map: yeso() }),
    piso: new THREE.MeshLambertMaterial({ map: piso() }),
    // El techo mira hacia abajo y la luz hemisférica lo oscurece: se le suma brillo propio.
    techo: new THREE.MeshLambertMaterial({ color: 0xe6e0d4, emissive: 0x5e574d }),
    lucernario: new THREE.MeshBasicMaterial({ color: 0xf7f1e4 }),
    nogal: new THREE.MeshLambertMaterial({ map: nogal() }),
    hoja: new THREE.MeshLambertMaterial({ map: hoja() }),
    paspartu: new THREE.MeshLambertMaterial({ color: 0xf2ede3 }),
    mancha: new THREE.MeshBasicMaterial({ map: mancha(), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
    lienzoVacio: new THREE.MeshBasicMaterial({ color: 0xcfc6b6 }),
  };
  return compartidos;
}
