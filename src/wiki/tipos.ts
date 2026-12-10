/** Una imagen de Commons (o local) lista para colgar en la pared. */
export interface Imagen {
  archivo: string;
  url: string;
  ancho: number;
  alto: number;
  pie: string;
  autor: string;
  licencia: string;
  paginaUrl: string;
  /** Índice de la sección donde aparece (0 = introducción). */
  seccion: number;
}

export interface Seccion {
  /** Índice tal como lo cuenta MediaWiki: 1 es el primer encabezado. */
  indice: number;
  titulo: string;
  nivel: number;
  texto: string;
}

export interface Articulo {
  idioma: string;
  titulo: string;
  resumen: string;
  secciones: Seccion[];
  imagenes: Imagen[];
  /** Títulos enlazados, en el orden en que aparecen. */
  enlaces: string[];
  url: string;
}
