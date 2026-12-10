import { describe, expect, it } from 'vitest';
import { ClienteWiki, Cola, ErrorWiki, Lru, normalizarTitulo } from '../src/wiki/cliente';
import { extraerEnlaces, limpiarTexto, partirSecciones, recortar, textoDeHtml, tituloDeHref } from '../src/wiki/parseo';
import { fetchGrabado } from './fixtures/responder';

describe('parseo', () => {
  it('parte el extracto en resumen y secciones con la numeración de MediaWiki', () => {
    const { resumen, secciones } = partirSecciones('Intro uno.\n\nIntro dos.\n\n== Historia ==\nTexto.\n=== Antigüedad ===\nMás.\n== Referencias ==\n');
    expect(resumen).toBe('Intro uno.\n\nIntro dos.');
    expect(secciones.map((s) => [s.indice, s.titulo, s.nivel])).toEqual([
      [1, 'Historia', 2],
      [2, 'Antigüedad', 3],
      [3, 'Referencias', 2],
    ]);
  });

  it('limpia los espacios invisibles que deja TextExtracts', () => {
    expect(limpiarTexto('navegantes,​ siguiendo  un código .')).toBe('navegantes, siguiendo un código.');
  });

  it('convierte HTML de autor en texto plano', () => {
    expect(textoDeHtml('<a href="x" class="new">Gastón &amp; Cuello</a>')).toBe('Gastón & Cuello');
  });

  it('lee títulos de enlaces y descarta otros espacios de nombres', () => {
    expect(tituloDeHref('/wiki/Faro_de_Alejandr%C3%ADa#Historia')).toBe('Faro de Alejandría');
    expect(tituloDeHref('/wiki/Archivo:Faro.jpg')).toBeNull();
    expect(tituloDeHref('/wiki/Star_Wars:_Episodio_IV')).toBe('Star Wars: Episodio IV');
    expect(tituloDeHref('https://example.org')).toBeNull();
  });

  it('extrae enlaces en orden, primero los de párrafos, sin repetidos, rojos ni años', () => {
    const html =
      '<div class="hatnote"><a href="/wiki/Faro_(desambiguaci%C3%B3n)">x</a></div>' +
      '<table><tr><td><a href="/wiki/Ficha">Ficha</a></td></tr></table>' +
      '<p>Un <a href="/wiki/Faro" title="Faro">faro</a> guía la <a href="/wiki/Navegaci%C3%B3n">navegación</a> desde ' +
      '<a href="/wiki/1999">1999</a>, como la <a href="/wiki/L%C3%A1mpara">lámpara</a> y la ' +
      '<a href="/w/index.php?title=Nada&action=edit" class="new">nada</a> y la <a href="/wiki/Navegaci%C3%B3n">otra vez</a>.</p>';
    expect(extraerEnlaces(html, 'Faro')).toEqual(['Navegación', 'Lámpara', 'Ficha']);
  });

  it('recorta en el final de una frase cuando puede', () => {
    expect(recortar('Uno dos tres. Cuatro cinco seis siete.', 20)).toBe('Uno dos tres.');
    expect(recortar('corto', 20)).toBe('corto');
    expect(recortar('palabras sin ningún punto al final', 20).endsWith('...')).toBe(true);
  });
});

describe('utilidades del cliente', () => {
  it('normaliza títulos como MediaWiki', () => {
    expect(normalizarTitulo('faro_de  alejandría ')).toBe('Faro de alejandría');
  });

  it('la caché desaloja lo menos usado', () => {
    const c = new Lru<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.tamano).toBe(2);
  });

  it('la cola no deja pasar más tareas de las permitidas', async () => {
    const cola = new Cola(2);
    let activas = 0;
    let maximo = 0;
    const tarea = () =>
      cola.correr(async () => {
        activas++;
        maximo = Math.max(maximo, activas);
        await new Promise((r) => setTimeout(r, 5));
        activas--;
      });
    await Promise.all([tarea(), tarea(), tarea(), tarea(), tarea()]);
    expect(maximo).toBe(2);
  });
});

describe('cliente con respuestas grabadas', () => {
  it('arma el artículo Faro con resumen, secciones, imágenes con licencia y enlaces', async () => {
    const urls: string[] = [];
    const c = new ClienteWiki(fetchGrabado(urls));
    const a = await c.articulo('es', 'faro');
    expect(a.titulo).toBe('Faro');
    expect(a.resumen.startsWith('Un faro es una torre')).toBe(true);
    expect(a.resumen).not.toContain('​');
    expect(a.secciones.length).toBeGreaterThan(3);
    expect(a.imagenes.length).toBeGreaterThan(2);
    for (const img of a.imagenes) {
      expect(img.licencia).not.toBe('');
      expect(img.autor).not.toBe('');
      expect(img.url).toMatch(/^https:\/\//);
    }
    expect(a.enlaces.slice(0, 3)).toEqual(['Navegación', 'Luz característica', 'Lámpara']);
    // Todas las peticiones a la API van con origin=* (CORS) y piden caché a la CDN.
    for (const u of urls.filter((u) => u.includes('api.php'))) expect(u).toContain('origin=*');
  });

  it('no repite peticiones: la segunda vez sale de la caché y las simultáneas se comparten', async () => {
    const c = new ClienteWiki(fetchGrabado());
    await Promise.all([c.articulo('es', 'Faro'), c.articulo('es', 'Faro')]);
    const antes = c.peticiones;
    await c.articulo('es', 'Faro');
    expect(c.peticiones).toBe(antes);
    expect(antes).toBe(4);
  });

  it('avisa cuando el artículo no existe', async () => {
    const c = new ClienteWiki(fetchGrabado());
    await expect(c.articulo('es', 'Artículo que no existe')).rejects.toBeInstanceOf(ErrorWiki);
  });

  it('respeta Retry-After cuando Wikipedia responde 429', async () => {
    let llamadas = 0;
    const esperas: number[] = [];
    const base = fetchGrabado();
    const c = new ClienteWiki(async (u) => {
      llamadas++;
      if (llamadas === 1) return new Response('lento', { status: 429, headers: { 'retry-after': '7' } });
      return base(u);
    });
    c.dormir = async (ms) => void esperas.push(ms);
    const a = await c.articulo('es', 'Navegación');
    expect(a.titulo).toBe('Navegación');
    expect(esperas).toEqual([7000]);
  });

  it('sugiere títulos para el buscador', async () => {
    const c = new ClienteWiki(fetchGrabado());
    const s = await c.sugerir('es', 'fa');
    expect(s[0].titulo).toBe('Faro');
    expect(await c.sugerir('es', 'f')).toEqual([]);
  });
});
