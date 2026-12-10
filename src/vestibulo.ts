import type { Articulo } from './wiki/tipos';
import { AZAR } from './motor/recorrido';

/** Artículos de inicio del vestíbulo, por idioma: temas con buenas imágenes en Commons. */
export const INICIO: Record<string, string[]> = {
  es: ['Faro', 'Sistema solar', 'Antiguo Egipto', 'Dinosauria', 'Océano', 'Pintura', 'Música', 'Arquitectura'],
  en: ['Lighthouse', 'Solar System', 'Ancient Egypt', 'Dinosaur', 'Ocean', 'Painting', 'Music', 'Architecture'],
  pt: ['Farol', 'Sistema Solar', 'Antigo Egito', 'Dinossauro', 'Oceano', 'Pintura', 'Música', 'Arquitetura'],
  fr: ['Phare', 'Système solaire', 'Égypte antique', 'Dinosauria', 'Océan', 'Peinture', 'Musique', 'Architecture'],
  it: ['Faro', 'Sistema solare', 'Antico Egitto', 'Dinosauri', 'Oceano', 'Pittura', 'Musica', 'Architettura'],
  de: ['Leuchtturm', 'Sonnensystem', 'Altes Ägypten', 'Dinosaurier', 'Ozean', 'Malerei', 'Musik', 'Architektur'],
  ca: ['Far', 'Sistema solar', 'Antic Egipte', 'Dinosaures', 'Oceà', 'Pintura', 'Música', 'Arquitectura'],
};

const TEXTOS: Record<string, { resumen: string; recorrer: string; origen: string; azar: string }> = {
  es: {
    resumen:
      'Cada artículo de Wikipedia es una sala. Sus imágenes cuelgan en las paredes con su autor y su licencia, el texto va en placas y cada enlace es una puerta hacia la sala de ese artículo. Las salas se arman cuando uno se acerca a la puerta, así que el museo no tiene fin. Elija una puerta o busque un tema con la tecla F.',
    recorrer:
      'Mire con el ratón y camine con W A S D o las flechas; Mayús para ir más rápido. Acérquese a una puerta y se abrirá cuando la sala esté lista. Mire un cuadro de cerca para leer su ficha. Esc pausa el recorrido.',
    origen:
      'Los textos son de Wikipedia (CC BY-SA 4.0) y las imágenes de Wikimedia Commons, cada una con la licencia que indica su cartela. Todo se pide en el momento a la API pública de Wikipedia, sin servidor propio.',
    azar: 'Sala al azar',
  },
  en: {
    resumen:
      'Every Wikipedia article is a room. Its images hang on the walls with their author and license, the text sits on plaques and every link is a door to that article’s room. Rooms are built as you approach a door, so the museum never ends. Pick a door or search a topic with the F key.',
    recorrer:
      'Look with the mouse and walk with W A S D or the arrow keys; Shift to go faster. Walk up to a door and it opens once the room is ready. Look closely at a picture to read its label. Esc pauses.',
    origen:
      'Texts come from Wikipedia (CC BY-SA 4.0) and images from Wikimedia Commons, each under the license shown on its label. Everything is requested on the spot from the public Wikipedia API, with no server of our own.',
    azar: 'Random room',
  },
};

export function textosVestibulo(idioma: string) {
  return TEXTOS[idioma] ?? TEXTOS.en;
}

/** El vestíbulo es una sala más: su «artículo» tiene la bienvenida, dos placas y las puertas de inicio. */
export function vestibulo(idioma: string, busqueda: string | null): Articulo {
  const t = textosVestibulo(idioma);
  const inicio = INICIO[idioma] ?? INICIO.en;
  const enlaces = [...(busqueda ? [busqueda] : []), ...inicio.filter((x) => x !== busqueda), AZAR];
  return {
    idioma,
    titulo: 'Wikimuseo',
    resumen: t.resumen,
    secciones: [
      { indice: 1, titulo: idioma === 'es' ? 'Cómo se recorre' : 'How to visit', nivel: 2, texto: t.recorrer },
      { indice: 2, titulo: idioma === 'es' ? 'De dónde sale todo' : 'Where it comes from', nivel: 2, texto: t.origen },
    ],
    imagenes: [],
    enlaces,
    url: `https://${idioma}.wikipedia.org/`,
  };
}

export function nombrePuerta(destino: string, idioma: string): string {
  return destino === AZAR ? textosVestibulo(idioma).azar : destino;
}
