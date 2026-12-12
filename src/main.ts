import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/400-italic.css';
import '@fontsource/source-serif-4/500.css';
import '@fontsource/source-serif-4/600.css';
import './estilo.css';
import * as THREE from 'three';
import { ClienteWiki, IDIOMAS } from './wiki/cliente';
import { Recorrido, type Fuente, type NodoSala } from './motor/recorrido';
import { aplicar } from './motor/geometria';
import { ALTURA_OJOS, Jugador } from './motor/jugador';
import { SalaMalla } from './sala/construir';
import { procesar, pendientes } from './sala/tareas';
import { materiales } from './sala/materiales';
import { nombrePuerta, vestibulo } from './vestibulo';
import { textos } from './ui/textos';
import type { Imagen } from './wiki/tipos';

const params = new URLSearchParams(location.search);
const PRUEBA = params.has('prueba');
// Para las pruebas en máquinas sin GPU: poca resolución, se dibuja 1 de cada 6 cuadros y el tiempo avanza a pasos largos.
const LIGERO = PRUEBA && params.has('ligero');
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// ---------- Estado del idioma y del punto de partida (#/es/Faro) ----------
function leerHash(): { idioma: string | null; titulo: string | null } {
  const m = /^#\/([a-z]{2,3})(?:\/(.+))?$/.exec(location.hash);
  if (!m) return { idioma: null, titulo: null };
  return { idioma: m[1], titulo: m[2] ? decodeURIComponent(m[2]).replace(/_/g, ' ') : null };
}
const desdeHash = leerHash();
let idioma = desdeHash.idioma && IDIOMAS[desdeHash.idioma] ? desdeHash.idioma : (localStorage.getItem('wikimuseo.idioma') ?? 'es');
if (!IDIOMAS[idioma]) idioma = 'es';
let t = textos(idioma);

const cliente = new ClienteWiki();
const fuente = (): Fuente => {
  const id = idioma;
  return {
    articulo: (titulo) => cliente.articulo(id, titulo),
    azar: () => cliente.azar(id),
    vestibulo: (b) => vestibulo(id, b),
  };
};

// ---------- Escena ----------
const lienzo = $<HTMLCanvasElement>('#escena');
const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: devicePixelRatio <= 1, powerPreference: 'high-performance' });
renderer.setPixelRatio(LIGERO ? 0.4 : Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const escena = new THREE.Scene();
escena.background = new THREE.Color(0x1d1915);
escena.add(new THREE.HemisphereLight(0xfff6e8, 0x8c7a63, 2.4));
const sol = new THREE.DirectionalLight(0xfff2dc, 0.7);
sol.position.set(0.4, 1, 0.25);
escena.add(sol);
const camara = new THREE.PerspectiveCamera(70, 1, 0.05, 140);
camara.rotation.order = 'YXZ';

function ajustar(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camara.aspect = innerWidth / innerHeight;
  camara.updateProjectionMatrix();
}
addEventListener('resize', ajustar);
ajustar();

const jugador = new Jugador(lienzo);
let recorrido!: Recorrido;
const mallas = new Map<number, { nodo: NodoSala; malla: SalaMalla }>();
let ultimaSala = -1;

function empezar(titulo: string | null): void {
  for (const { malla } of mallas.values()) malla.liberar();
  mallas.clear();
  recorrido = new Recorrido(fuente(), titulo);
  jugador.colocar(titulo ? 0.0 : 0, titulo ? -1.2 : -1.5, 0);
  ultimaSala = -1;
}

// ---------- Interfaz ----------
const portada = $('#portada');
const hud = $('#hud');
const aviso = $('#aviso');
const ficha = $('#ficha');
const buscador = $('#buscador');
const entrada = $<HTMLInputElement>('#busqueda');
const resultados = $('#resultados');
const selector = $<HTMLSelectElement>('#idioma');
let pausado = true;

for (const [cod, nombre] of Object.entries(IDIOMAS)) selector.add(new Option(nombre, cod, cod === idioma, cod === idioma));

function pintarTextos(): void {
  document.documentElement.lang = idioma;
  $('#lema').textContent = t.lema;
  $('#controles').textContent = t.controles;
  $('#etiqueta-idioma').textContent = t.idioma;
  $('#creditos').textContent = t.creditos;
  $('#entrar').textContent = ultimaSala === -1 && pausado && !jugador.activo ? t.entrar : t.seguir;
  $('#abrir-buscador').textContent = t.buscar;
  entrada.placeholder = t.placeholder;
  $('#cerrar-buscador').textContent = t.cerrar;
  $('#solo-computador').textContent = t.soloComputador;
}

function bloquear(): void {
  // Pointer Lock puede fallar (navegador sin soporte, pruebas): entonces se mira arrastrando.
  try {
    const p = lienzo.requestPointerLock() as unknown as Promise<void> | undefined;
    p?.catch?.(() => undefined);
  } catch {
    /* se sigue con arrastrar */
  }
}

function reanudar(): void {
  pausado = false;
  jugador.activo = true;
  portada.hidden = true;
  buscador.hidden = true;
  hud.hidden = false;
  bloquear();
}

function pausar(): void {
  pausado = true;
  jugador.activo = false;
  jugador.soltarTeclas();
  portada.hidden = false;
  pintarTextos();
}

$('#entrar').addEventListener('click', reanudar);
$('#abrir-buscador').addEventListener('click', abrirBuscador);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== lienzo && !pausado && buscador.hidden) pausar();
});
selector.addEventListener('change', () => {
  idioma = selector.value;
  localStorage.setItem('wikimuseo.idioma', idioma);
  t = textos(idioma);
  pintarTextos();
  empezar(null);
});

addEventListener('keydown', (e) => {
  if (!buscador.hidden) {
    if (e.code === 'Escape') cerrarBuscador();
    return;
  }
  if (pausado) return;
  if (e.code === 'Escape' && document.pointerLockElement !== lienzo) pausar();
  if (e.code === 'KeyF') {
    e.preventDefault();
    abrirBuscador();
  }
  if (e.code === 'KeyE' && mirando) {
    window.open(mirando.paginaUrl, '_blank', 'noopener');
  }
});

// ---------- Buscador ----------
let consulta = 0;
let sugerencias: { titulo: string; descripcion: string }[] = [];
function abrirBuscador(): void {
  jugador.activo = false;
  jugador.soltarTeclas();
  if (document.pointerLockElement) document.exitPointerLock();
  portada.hidden = true;
  buscador.hidden = false;
  entrada.value = '';
  resultados.replaceChildren();
  setTimeout(() => entrada.focus(), 0);
}
function cerrarBuscador(): void {
  buscador.hidden = true;
  reanudar();
}
function viajar(titulo: string): void {
  empezar(titulo);
  cerrarBuscador();
}
let espera: number | undefined;
entrada.addEventListener('input', () => {
  clearTimeout(espera);
  espera = window.setTimeout(async () => {
    const n = ++consulta;
    const texto = entrada.value;
    try {
      const r = await cliente.sugerir(idioma, texto);
      if (n !== consulta) return;
      sugerencias = r;
      resultados.replaceChildren(
        ...(r.length
          ? r.map((s) => {
              const li = document.createElement('li');
              const b = document.createElement('button');
              b.type = 'button';
              const nombre = document.createElement('span');
              nombre.textContent = s.titulo;
              const desc = document.createElement('small');
              desc.textContent = s.descripcion;
              b.append(nombre, desc);
              b.addEventListener('click', () => viajar(s.titulo));
              li.append(b);
              return li;
            })
          : texto.trim().length >= 2
            ? [Object.assign(document.createElement('li'), { className: 'vacio', textContent: t.sinResultados })]
            : []),
      );
    } catch {
      /* sin red: la lista queda como estaba */
    }
  }, 250);
});
$('#form-busqueda').addEventListener('submit', (e) => {
  e.preventDefault();
  const primero = sugerencias[0]?.titulo ?? entrada.value.trim();
  if (primero) viajar(primero);
});
$('#cerrar-buscador').addEventListener('click', cerrarBuscador);

// ---------- Ficha del cuadro que se mira ----------
let mirando: Imagen | null = null;
const rayo = new THREE.Raycaster();
rayo.far = 4.5;
const centro = new THREE.Vector2(0, 0);
function actualizarFicha(): void {
  const objetos: THREE.Object3D[] = [];
  const porMalla = new Map<THREE.Object3D, Imagen>();
  for (const { malla } of mallas.values())
    for (const c of malla.cuadros) {
      objetos.push(c.malla);
      porMalla.set(c.malla, c.imagen);
    }
  rayo.setFromCamera(centro, camara);
  const golpe = rayo.intersectObjects(objetos, false)[0];
  const img = golpe ? (porMalla.get(golpe.object) ?? null) : null;
  if (img === mirando) return;
  mirando = img;
  if (!img) {
    ficha.hidden = true;
    return;
  }
  $('#ficha-pie').textContent = img.pie || img.archivo.replace(/^[^:]+:/, '');
  $('#ficha-credito').textContent = `${img.autor} · ${img.licencia}`;
  $('#ficha-ayuda').textContent = t.fichaAbrir;
  ficha.hidden = false;
}

// ---------- Sincronizar salas con su geometría ----------
function sincronizar(): void {
  const quiero = recorrido.cargadas().filter((n) => n.disp);
  const ids = new Set(quiero.map((n) => n.id));
  for (const [id, m] of mallas) {
    if (!ids.has(id) || m.nodo.disp !== m.malla.disp) {
      m.malla.liberar();
      mallas.delete(id);
    }
  }
  for (const n of quiero) {
    if (mallas.has(n.id)) continue;
    const destinoEntrada = n.padre ? (n.padre.esVestibulo ? 'Wikimuseo' : (n.padre.articulo?.titulo ?? n.padre.titulo)) : '';
    const malla = new SalaMalla(n.disp!, {
      fuente: n.esVestibulo ? 'wikipedia.org' : `${idioma}.wikipedia.org · CC BY-SA 4.0`,
      nombrePuerta: (d) => nombrePuerta(d, idioma),
      destinoEntrada,
    });
    escena.add(malla.grupo);
    mallas.set(n.id, { nodo: n, malla });
  }
  for (const { nodo, malla } of mallas.values()) {
    malla.grupo.position.set(nodo.pose.x, 0, nodo.pose.z);
    malla.grupo.rotation.y = nodo.pose.rot;
    nodo.disp!.puertas.forEach((_, i) => {
      const h = nodo.hijos.get(i);
      SalaMalla.abrir(malla.hojas.get(i)!, h?.apertura ?? 0);
      const l = malla.letreros.get(i)!;
      const estado = !h ? '' : h.estado === 'cargando' ? t.preparando : h.estado === 'error' ? t.noDisponible : h.titulo !== l.destino && h.articulo ? h.articulo.titulo : '';
      malla.actualizarLetrero(l, estado);
    });
    const madreVisible = nodo.padre && mallas.has(nodo.padre.id);
    if (madreVisible) for (const h of malla.hojasEntrada) h.visible = false;
    else SalaMalla.abrir(malla.hojasEntrada, nodo.apertura);
  }
}

function avisar(): void {
  const a = recorrido.actual;
  if (a.estado === 'lista') {
    aviso.hidden = true;
    return;
  }
  aviso.hidden = false;
  if (a.estado === 'error') {
    aviso.textContent = t.noExiste(a.titulo);
    if (!aviso.dataset.vuelta) {
      aviso.dataset.vuelta = '1';
      setTimeout(() => {
        delete aviso.dataset.vuelta;
        if (recorrido.actual.estado === 'error') empezar(null);
      }, 2600);
    }
  } else aviso.textContent = t.abriendo(a.titulo);
}

function alEntrar(): void {
  const a = recorrido.actual;
  if (a.id === ultimaSala || a.estado !== 'lista') return;
  ultimaSala = a.id;
  const titulo = a.esVestibulo ? 'Wikimuseo' : a.articulo!.titulo;
  $('#sala').textContent = titulo;
  $('#ruta').textContent = recorrido.ruta().slice(-5, -1).join(' / ');
  const hash = a.esVestibulo ? `#/${idioma}` : `#/${idioma}/${encodeURIComponent(titulo.replace(/ /g, '_'))}`;
  history.replaceState(null, '', hash + '');
  document.title = a.esVestibulo ? 'Wikimuseo' : `${titulo} · Wikimuseo`;
}

// ---------- Bucle ----------
let antes = performance.now();
let cuadro = 0;
const fps = { cuenta: 0, desde: performance.now(), valor: 0 };
function bucle(ahora: number): void {
  requestAnimationFrame(bucle);
  // Con menos de 10 cuadros por segundo el mundo va más lento en vez de dar saltos.
  const dt = Math.min(LIGERO ? 0.25 : 0.1, (ahora - antes) / 1000);
  antes = ahora;
  cuadro++;
  if (recorrido.actual.estado === 'lista' || recorrido.actual.estado === 'error') {
    jugador.actualizar(dt, recorrido.muros());
  }
  if (recorrido.actual.estado === 'pendiente' || recorrido.actual.estado === 'error') recorrido.cargar(recorrido.actual);
  const paso = recorrido.actualizar(dt, jugador);
  if (paso.cambio) {
    const p = aplicar(paso.cambio, jugador.x, jugador.z);
    jugador.cambiarOrigen(p.x, p.z, paso.cambio.rot);
  }
  sincronizar();
  alEntrar();
  avisar();
  procesar(pausado ? 8 : 4);
  camara.position.set(jugador.x, ALTURA_OJOS, jugador.z);
  camara.rotation.set(jugador.pitch, jugador.yaw, 0);
  if (cuadro % 6 === 0 && !pausado) actualizarFicha();
  // En pausa se dibuja menos para no gastar batería.
  if (LIGERO ? cuadro % 6 === 0 : !pausado || cuadro % 4 === 0) renderer.render(escena, camara);
  fps.cuenta++;
  if (ahora - fps.desde > 1000) {
    fps.valor = Math.round((fps.cuenta * 1000) / (ahora - fps.desde));
    fps.cuenta = 0;
    fps.desde = ahora;
    if (params.has('fps')) $('#fps').textContent = `${fps.valor} fps · ${renderer.info.render.calls} llamadas · ${renderer.info.memory.textures} texturas`;
  }
}

// ---------- Inicio ----------
async function iniciar(): Promise<void> {
  if (!matchMedia('(pointer: fine)').matches && !PRUEBA) $('#solo-computador').hidden = false;
  pintarTextos();
  await Promise.all(['400', '600', 'italic 400', '500'].map((p) => document.fonts.load(`${p} 20px "Source Serif 4"`))).catch(() => undefined);
  materiales();
  empezar(desdeHash.titulo);
  if (params.has('fps')) $('#fps').hidden = false;
  requestAnimationFrame(bucle);
}
void iniciar();

// ---------- Ganchos para las pruebas de punta a punta ----------
if (PRUEBA) {
  (window as unknown as { __museo: unknown }).__museo = {
    estado() {
      const a = recorrido.actual;
      return {
        sala: a.esVestibulo ? 'Wikimuseo' : (a.articulo?.titulo ?? null),
        estado: a.estado,
        ruta: recorrido.ruta(),
        jugador: { x: jugador.x, z: jugador.z, yaw: jugador.yaw },
        puertas: (a.disp?.puertas ?? []).map((p, i) => ({ destino: p.destino, x: p.x, z: p.z, rot: p.rot, estado: a.hijos.get(i)?.estado ?? 'pendiente' })),
        entrada: a.disp?.conEntrada ? { x: 0, z: 6, rot: Math.PI } : null,
        salas: mallas.size,
        cuadros: [...mallas.values()].reduce((s, m) => s + m.malla.cuadros.length, 0),
        geometrias: renderer.info.memory.geometries,
        texturas: renderer.info.memory.textures,
        peticiones: cliente.peticiones,
        tareas: pendientes(),
        fps: fps.valor,
        mirando: mirando?.archivo ?? null,
      };
    },
    /** Gira la vista hacia un punto del piso. */
    mirar(x: number, z: number) {
      jugador.yaw = Math.atan2(-(x - jugador.x), -(z - jugador.z));
      jugador.pitch = 0;
    },
    colocar(x: number, z: number) {
      jugador.colocar(x, z, jugador.yaw);
    },
  };
}
