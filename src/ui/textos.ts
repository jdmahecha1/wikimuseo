const ES = {
  entrar: 'Entrar',
  seguir: 'Seguir',
  buscar: 'Buscar un tema',
  idioma: 'Wikipedia en',
  lema: 'Un museo sin final hecho con Wikipedia. Cada artículo es una sala, cada enlace es una puerta.',
  controles: 'Ratón para mirar · W A S D para caminar · Mayús para ir más rápido · F para buscar · Esc para pausar',
  abriendo: (t: string) => `Abriendo la sala «${t}»`,
  noExiste: (t: string) => `No se pudo abrir «${t}». Se vuelve al vestíbulo.`,
  preparando: 'Preparando la sala',
  noDisponible: 'No disponible por ahora',
  fichaAbrir: 'E abre la página del archivo en Commons',
  placeholder: 'Escriba un tema, por ejemplo «Ballena azul»',
  sinResultados: 'Sin resultados',
  cerrar: 'Esc para volver',
  creditos: 'Textos de Wikipedia (CC BY-SA 4.0). Imágenes de Wikimedia Commons con la licencia de cada cartela.',
  soloComputador: 'Wikimuseo se recorre con teclado y ratón. Ábralo en un computador.',
  sala: 'Sala',
};

const EN: typeof ES = {
  entrar: 'Enter',
  seguir: 'Resume',
  buscar: 'Search a topic',
  idioma: 'Wikipedia in',
  lema: 'An endless museum built from Wikipedia. Every article is a room, every link is a door.',
  controles: 'Mouse to look · W A S D to walk · Shift to go faster · F to search · Esc to pause',
  abriendo: (t: string) => `Opening the room “${t}”`,
  noExiste: (t: string) => `Could not open “${t}”. Back to the hall.`,
  preparando: 'Preparing the room',
  noDisponible: 'Not available right now',
  fichaAbrir: 'E opens the file page on Commons',
  placeholder: 'Type a topic, for example “Blue whale”',
  sinResultados: 'No results',
  cerrar: 'Esc to go back',
  creditos: 'Text from Wikipedia (CC BY-SA 4.0). Images from Wikimedia Commons under the license on each label.',
  soloComputador: 'Wikimuseo is explored with keyboard and mouse. Open it on a computer.',
  sala: 'Room',
};

export type Textos = typeof ES;

export function textos(idioma: string): Textos {
  return idioma === 'es' ? ES : EN;
}
