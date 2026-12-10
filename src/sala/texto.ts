/**
 * Parte un texto en líneas que caben en `ancho`, respetando los párrafos.
 * `medir` se inyecta para poder probarlo sin canvas.
 */
export function partirLineas(texto: string, medir: (s: string) => number, ancho: number): string[] {
  const salida: string[] = [];
  const parrafos = texto.split(/\n\s*\n/);
  parrafos.forEach((p, i) => {
    const palabras = p.split(/\s+/).filter(Boolean);
    let linea = '';
    for (const palabra of palabras) {
      const prueba = linea ? `${linea} ${palabra}` : palabra;
      if (medir(prueba) <= ancho || !linea) linea = prueba;
      else {
        salida.push(linea);
        linea = palabra;
      }
    }
    if (linea) salida.push(linea);
    if (i < parrafos.length - 1) salida.push('');
  });
  return salida;
}

/**
 * Busca el tamaño de letra más grande (entre max y min) con el que el texto cabe en el alto dado.
 * Si ni con el mínimo cabe, corta las líneas que sobran y cierra con puntos suspensivos.
 */
export function ajustarTexto(
  texto: string,
  medirCon: (tam: number) => (s: string) => number,
  ancho: number,
  alto: number,
  max: number,
  min: number,
  interlineado = 1.38,
): { tam: number; lineas: string[] } {
  for (let tam = max; tam >= min; tam -= 1) {
    const lineas = partirLineas(texto, medirCon(tam), ancho);
    if (lineas.length * tam * interlineado <= alto) return { tam, lineas };
  }
  const medir = medirCon(min);
  const caben = Math.max(1, Math.floor(alto / (min * interlineado)));
  const lineas = partirLineas(texto, medir, ancho).slice(0, caben);
  while (lineas.length && lineas[lineas.length - 1] === '') lineas.pop();
  const ultima = lineas.length - 1;
  if (ultima >= 0) {
    let l = lineas[ultima];
    while (l.length > 0 && medir(l + '...') > ancho) l = l.slice(0, l.lastIndexOf(' ') > 0 ? l.lastIndexOf(' ') : l.length - 1);
    lineas[ultima] = l.replace(/[,;:.]$/, '') + '...';
  }
  return { tam: min, lineas };
}
