// Trabajo pesado del hilo principal (dibujar letreros, subir imágenes) repartido entre cuadros
// para que abrir una puerta no congele la imagen.

type Tarea = () => void;
const cola: Tarea[] = [];

export function encolar(t: Tarea): void {
  cola.push(t);
}

/** Ejecuta tareas hasta gastar el presupuesto de milisegundos de este cuadro. */
export function procesar(presupuesto = 4): number {
  const inicio = performance.now();
  let hechas = 0;
  while (cola.length && (hechas === 0 || performance.now() - inicio < presupuesto)) {
    cola.shift()!();
    hechas++;
  }
  return cola.length;
}

export function pendientes(): number {
  return cola.length;
}

/** Descarga de imágenes con pocas conexiones a la vez y decodificación fuera del hilo principal. */
const MAX_DESCARGAS = 4;
let activas = 0;
const espera: (() => void)[] = [];

export async function descargarImagen(url: string, senal: AbortSignal): Promise<ImageBitmap> {
  if (activas >= MAX_DESCARGAS) await new Promise<void>((r) => espera.push(r));
  activas++;
  try {
    senal.throwIfAborted();
    const r = await fetch(url, { mode: 'cors', signal: senal });
    if (!r.ok) throw new Error(`imagen ${r.status}`);
    const blob = await r.blob();
    senal.throwIfAborted();
    return await createImageBitmap(blob, { imageOrientation: 'flipY' });
  } finally {
    activas--;
    espera.shift()?.();
  }
}
