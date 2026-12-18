import '@fontsource/architects-daughter/400.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  DIRS,
  PLANO,
  caja,
  choques,
  cotasLibres,
  escalar,
  huella,
  largo,
  normalizarGrados,
  obb,
  puntoEnPoly,
  rotar,
  separar,
  suma,
  v,
  type Poly,
  type V,
} from '../src/geom';
import { store, uid, type Colocado, type Mueble } from '../src/store';
import { traer } from '../src/sync';
import { objetoMueble } from '../src/tres';
import { crearFoto } from './foto';
import { DIR_SOL, HABITACION, apartarParedes, crearHabitacion } from './habitacion';
import { MODELOS, comoMueble, esModelo, modelo } from './modelos';
import './estilo.css';

/**
 * Simulador de una habitación: banco de pruebas en 3D para probar distribuciones de muebles.
 * Los muebles salen de Construir (copia de GitHub); la distribución se guarda aparte, en este
 * navegador, y no toca la colocación de la casa.
 */

const CLAVE = 'montador-casa/simulador/v1';
const IMAN = 8; // cm: distancia a la que un mueble se pega a pared o a otro mueble
const SACAR = 40; // cm: si se suelta metido en una pared hasta esto, se saca

// ---------- Interfaz ----------

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <span class="marca">Simulador · ${HABITACION}</span>
    <div class="herr">
      <button class="b-3d on" title="Vista en perspectiva">3D</button>
      <button class="b-planta" title="Vista desde arriba">Planta</button>
      <span class="sep"></span>
      <button class="b-medir" title="Medir entre dos puntos (M)">Medir</button>
      <button class="b-foto" title="Imagen fotorrealista del encuadre actual (trazado de rayos)">Foto</button>
      <button class="b-blender" title="Guardar la escena y este encuadre para renderizarlos en Blender">Exportar a Blender</button>
      <span class="sep"></span>
      <button class="b-traer" title="Copiar aquí los muebles colocados en esta habitación en la app">Traer de la casa</button>
      <button class="b-vaciar" title="Quitar todos los muebles">Vaciar</button>
    </div>
  </header>
  <div class="cuerpo">
    <aside class="lista"><div class="titulo">Muebles</div><ul></ul><p class="nota">Pulsa uno para añadirlo a la habitación.</p></aside>
    <div class="vista">
      <div class="sel" hidden>
        <b class="s-nombre"></b><span class="s-dim"></span>
        <button class="s-izq" title="Girar 15° (Q)">⟲ 15°</button>
        <button class="s-der" title="Girar 15° (E)">⟳ 15°</button>
        <button class="s-90" title="Girar 90° (R)">↻ 90°</button>
        <button class="s-colchon" title="Poner o quitar colchón y ropa de cama (C)">Colchón</button>
        <button class="s-dup" title="Duplicar (Ctrl+D)">Duplicar</button>
        <button class="s-quitar" title="Quitar (Supr)">Quitar</button>
      </div>
      <div class="ayuda"></div>
      <div class="foto-barra" hidden>
        <span class="f-estado"></span>
        <button class="f-guardar">Guardar imagen</button>
        <button class="f-salir">Volver (Esc)</button>
      </div>
    </div>
  </div>`;
const vista = app.querySelector<HTMLDivElement>('.vista')!;
const lista = app.querySelector<HTMLUListElement>('.lista ul')!;
const panelSel = app.querySelector<HTMLDivElement>('.sel')!;
const ayuda = app.querySelector<HTMLDivElement>('.ayuda')!;

// ---------- Escena ----------

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
vista.prepend(renderer.domElement);
const etiquetas = new CSS2DRenderer();
etiquetas.domElement.className = 'etiquetas';
vista.append(etiquetas.domElement);

const escena = new THREE.Scene();
const hab = crearHabitacion(renderer, escena);
const camara = new THREE.PerspectiveCamera(50, 1, 5, 20000);
const orbita = new OrbitControls(camara, renderer.domElement);
orbita.enableDamping = true;
orbita.maxPolarAngle = Math.PI / 2 - 0.02;
orbita.minDistance = 60;
orbita.maxDistance = 2500;
const tamHab = Math.max(hab.caja.x1 - hab.caja.x0, hab.caja.y1 - hab.caja.y0);

/** Distancia para que la habitación quepa entera, también en ventanas estrechas */
function distanciaEncuadre(margen: number) {
  const vfov = (camara.fov * Math.PI) / 180;
  const ajuste = Math.min(1, camara.aspect);
  return ((tamHab / 2) * margen) / Math.tan(vfov / 2) / ajuste;
}
function vista3D() {
  const d = distanciaEncuadre(1.25);
  const dir = new THREE.Vector3(0.35, 0.75, 0.85).normalize();
  orbita.target.set(hab.centro.x, 60, hab.centro.y);
  camara.position.set(hab.centro.x + dir.x * d, dir.y * d, hab.centro.y + dir.z * d);
  orbita.update();
  apartarParedes(hab, camara);
}
function vistaPlanta() {
  orbita.target.set(hab.centro.x, 0, hab.centro.y);
  camara.position.set(hab.centro.x, distanciaEncuadre(1.15), hab.centro.y + 1);
  orbita.update();
  apartarParedes(hab, camara);
}
let encuadrada = false;
new ResizeObserver(() => {
  const w = vista.clientWidth;
  const h = vista.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h);
  etiquetas.setSize(w, h);
  camara.aspect = w / h;
  camara.updateProjectionMatrix();
  if (!encuadrada) {
    encuadrada = true;
    vista3D();
  }
}).observe(vista);

// ---------- Distribución (guardada en este navegador) ----------

/** En el simulador, un mueble colocado puede llevar opciones del modelo (p. ej. colchón) */
type ColocadoSim = Colocado & { colchon?: boolean };
let dist: ColocadoSim[] = [];
try {
  const d = JSON.parse(localStorage.getItem(CLAVE) || 'null');
  if (Array.isArray(d?.colocados)) dist = d.colocados;
} catch {
  /* sin datos */
}
const atras: string[] = [];
const adelante: string[] = [];
let ultimaClave = '';
let ultimaVez = 0;

function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify({ colocados: dist }));
}
/** Cambia la distribución; los cambios seguidos con la misma clave (un arrastre) son un solo deshacer */
function cambiar(f: () => void, clave = '') {
  const ahora = Date.now();
  if (!clave || clave !== ultimaClave || ahora - ultimaVez > 1500) {
    atras.push(JSON.stringify(dist));
    if (atras.length > 100) atras.shift();
    adelante.length = 0;
  }
  ultimaClave = clave;
  ultimaVez = ahora;
  f();
  guardar();
  actualizar();
}
function deshacer() {
  const prev = atras.pop();
  if (prev === undefined) return;
  adelante.push(JSON.stringify(dist));
  dist = JSON.parse(prev);
  ultimaClave = '';
  guardar();
  reconstruir();
}
function rehacer() {
  const sig = adelante.pop();
  if (sig === undefined) return;
  atras.push(JSON.stringify(dist));
  dist = JSON.parse(sig);
  ultimaClave = '';
  guardar();
  reconstruir();
}

const mueble = (id: string): Mueble | undefined => {
  if (esModelo(id)) {
    const md = modelo(id);
    return md && comoMueble(md);
  }
  return store.datos.muebles.find((m) => m.id === id);
};
/** Todos los muebles que pueden aparecer: los de Construir y los modelos detallados */
const todosMuebles = (): Mueble[] => [...store.datos.muebles, ...MODELOS.map(comoMueble)];
const colocado = (id: string | null) => dist.find((c) => c.id === id);

// ---------- Muebles en 3D ----------

const grupoMuebles = new THREE.Group();
escena.add(grupoMuebles);
const objetos = new Map<string, THREE.Group>();
const resaltes = new THREE.Group(); // cajas de selección y de choque
escena.add(resaltes);
let sel: string | null = null;

function reconstruir() {
  grupoMuebles.clear();
  objetos.clear();
  for (const c of dist) {
    const md = modelo(c.mueble);
    const m = mueble(c.mueble);
    if (!m) continue;
    const o = md ? md.crear({ colchon: c.colchon }) : objetoMueble(m, null, 'realista');
    o.userData.colocado = c.id;
    grupoMuebles.add(o);
    objetos.set(c.id, o);
  }
  if (sel && !colocado(sel)) sel = null;
  actualizar();
}

/** Lleva los objetos a su sitio y repinta selección, choques y cotas */
function actualizar() {
  for (const c of dist) {
    const o = objetos.get(c.id);
    if (!o) continue;
    o.position.set(c.x, 0, c.y);
    o.rotation.y = (-c.rot * Math.PI) / 180;
  }
  resaltes.clear();
  const choc = choques(todosMuebles(), dist);
  for (const c of dist) {
    const o = objetos.get(c.id);
    if (!o) continue;
    if (c.id === sel || choc.has(c.id)) {
      const ayudante = new THREE.BoxHelper(o, c.id === sel ? 0x2f6fde : 0xd64545);
      resaltes.add(ayudante);
    }
  }
  pintarCotas();
  pintarPanel();
}

// ---------- Imán y obstáculos (como en Montar, pero en 3D) ----------

function obstaculosSin(id: string): Poly[] {
  return [
    ...PLANO.obstaculos,
    ...dist.flatMap((c) => {
      if (c.id === id) return [];
      const m = mueble(c.mueble);
      return m ? [caja(m, c)] : [];
    }),
  ];
}

function conIman(c: Colocado, x: number, y: number, sinIman: boolean): V {
  let pos = v(x, y);
  const m = mueble(c.mueble);
  if (!m || sinIman) return pos;
  const h = huella(m);
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    let movido = false;
    for (const o of PLANO.obstaculos) {
      const s = separar(obb(pos.x, pos.y, h.an / 2, h.fo / 2, c.rot), o);
      if (s && largo(s) < SACAR) {
        pos = suma(pos, s);
        movido = true;
      }
    }
    if (!movido) break;
  }
  const cs = cotasLibres(pos.x, pos.y, h.an / 2, h.fo / 2, c.rot, obstaculosSin(c.id));
  for (const [i, j] of [[0, 2], [1, 3]]) {
    const a = cs[i];
    const b = cs[j];
    const k = a && (!b || a.d <= b.d) ? i : j;
    const ck = cs[k];
    if (ck && ck.d > 0.01 && ck.d < IMAN) pos = suma(pos, escalar(rotar(DIRS[k], c.rot), ck.d));
  }
  return pos;
}

// ---------- Cotas del mueble seleccionado ----------

const cotas = new THREE.Group();
escena.add(cotas);
const matCota = new THREE.LineBasicMaterial({ color: 0x2f6fde, depthTest: false });

function etiqueta(texto: string, clase = 'cota') {
  const d = document.createElement('div');
  d.className = clase;
  d.textContent = texto;
  return new CSS2DObject(d);
}

function linea(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.LineBasicMaterial) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat);
  l.renderOrder = 10;
  return l;
}

function pintarCotas() {
  for (const o of [...cotas.children]) {
    o.removeFromParent();
    if (o instanceof CSS2DObject) o.element.remove();
  }
  const c = colocado(sel);
  const m = c && mueble(c.mueble);
  if (!c || !m) return;
  const h = huella(m);
  const Y = 2;
  for (const k of cotasLibres(c.x, c.y, h.an / 2, h.fo / 2, c.rot, obstaculosSin(c.id))) {
    if (!k || k.d < 0.5) continue;
    const a = new THREE.Vector3(k.o.x, Y, k.o.y);
    const b = new THREE.Vector3(k.f.x, Y, k.f.y);
    cotas.add(linea(a, b, matCota));
    const e = etiqueta(`${Math.round(k.d)} cm`);
    e.position.copy(a).add(b).multiplyScalar(0.5);
    cotas.add(e);
  }
}

// ---------- Medir entre dos puntos ----------

let medir = false;
let puntoA: THREE.Vector3 | null = null;
const medida = new THREE.Group();
escena.add(medida);
const matMedida = new THREE.LineBasicMaterial({ color: 0x2b2b2b, depthTest: false });
const bolitaG = new THREE.SphereGeometry(2.2, 16, 12);
const bolitaM = new THREE.MeshBasicMaterial({ color: 0x2b2b2b, depthTest: false });

function limpiarMedida() {
  for (const o of [...medida.children]) {
    o.removeFromParent();
    if (o instanceof CSS2DObject) o.element.remove();
  }
  puntoA = null;
}
function bolita(p: THREE.Vector3) {
  const b = new THREE.Mesh(bolitaG, bolitaM);
  b.position.copy(p);
  b.renderOrder = 11;
  medida.add(b);
}
function ponerMedir(on = !medir) {
  medir = on;
  limpiarMedida();
  app.querySelector('.b-medir')!.classList.toggle('on', on);
  renderer.domElement.style.cursor = on ? 'crosshair' : '';
  pintarAyuda();
}

// ---------- Ratón ----------

const rayo = new THREE.Raycaster();
const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function apuntar(e: PointerEvent) {
  const r = renderer.domElement.getBoundingClientRect();
  rayo.setFromCamera(
    new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
    camara,
  );
}
function puntoSuelo(): V | null {
  const p = rayo.ray.intersectPlane(suelo, new THREE.Vector3());
  return p ? v(p.x, p.z) : null;
}
function colocadoBajo(): string | null {
  grupoMuebles.updateMatrixWorld(true); // por si aún no se ha pintado un fotograma desde el último cambio
  const hit = rayo.intersectObject(grupoMuebles, true)[0];
  let o: THREE.Object3D | null = hit?.object ?? null;
  while (o && !o.userData.colocado) o = o.parent;
  return (o?.userData.colocado as string) ?? null;
}

let arrastre: { id: string; dx: number; dy: number; clave: string; x0: number; y0: number; movido: boolean } | null =
  null;
let pulsado: { x: number; y: number } | null = null;

// en captura: se decide antes que los controles de órbita si el gesto es nuestro (arrastrar un mueble)
renderer.domElement.addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0 || foto.activo) return;
    pulsado = { x: e.clientX, y: e.clientY };
    apuntar(e);
    if (medir) return;
    const id = colocadoBajo();
    const c = colocado(id);
    const p = puntoSuelo();
    if (!c || !p) return;
    sel = c.id;
    arrastre = { id: c.id, dx: p.x - c.x, dy: p.y - c.y, clave: 'mover-' + uid(), x0: e.clientX, y0: e.clientY, movido: false };
    orbita.enabled = false;
    try {
      renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* puntero sintético o ya soltado */
    }
    actualizar();
  },
  { capture: true },
);

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!arrastre) {
    if (!medir) {
      apuntar(e);
      renderer.domElement.style.cursor = colocadoBajo() ? 'move' : '';
    }
    return;
  }
  const a = arrastre;
  if (!a.movido && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 3) return;
  a.movido = true;
  apuntar(e);
  const p = puntoSuelo();
  const c = colocado(a.id);
  if (!p || !c) return;
  const q = conIman(c, p.x - a.dx, p.y - a.dy, e.altKey);
  cambiar(() => {
    c.x = Math.round(q.x * 10) / 10;
    c.y = Math.round(q.y * 10) / 10;
  }, a.clave);
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const fueClic = pulsado && Math.hypot(e.clientX - pulsado.x, e.clientY - pulsado.y) < 4;
  pulsado = null;
  if (arrastre) {
    arrastre = null;
    orbita.enabled = true;
    return;
  }
  if (!fueClic) return;
  apuntar(e);
  if (medir) {
    const hit = rayo.intersectObjects([hab.grupo, grupoMuebles], true).find((h) => h.object.visible);
    if (!hit) return;
    const p = hit.point.clone();
    if (!puntoA || medida.children.length > 2) {
      limpiarMedida();
      puntoA = p;
      bolita(p);
    } else {
      bolita(p);
      medida.add(linea(puntoA, p, matMedida));
      const e2 = etiqueta(`${Math.round(puntoA.distanceTo(p))} cm`, 'cota medida');
      e2.position.copy(puntoA).add(p).multiplyScalar(0.5);
      medida.add(e2);
    }
    return;
  }
  // clic en el vacío: se deselecciona
  sel = null;
  actualizar();
});

orbita.addEventListener('change', () => apartarParedes(hab, camara));

// ---------- Panel del mueble seleccionado ----------

function pintarPanel() {
  const c = colocado(sel);
  const m = c && mueble(c.mueble);
  panelSel.hidden = !m;
  if (!c || !m) return;
  const h = huella(m);
  panelSel.querySelector('.s-nombre')!.textContent = m.nombre;
  const md = modelo(c.mueble);
  const bColchon = panelSel.querySelector<HTMLButtonElement>('.s-colchon')!;
  bColchon.hidden = !md?.vestible;
  bColchon.classList.toggle('on', !!c.colchon);
  panelSel.title = md ? md.fuente : '';
  panelSel.querySelector('.s-dim')!.textContent = `${Math.round(h.an)} × ${Math.round(h.fo)} × ${Math.round(h.al)} cm · ${Math.round(c.rot)}°`;
}

function girar(grados: number) {
  const c = colocado(sel);
  if (!c) return;
  cambiar(() => {
    c.rot = normalizarGrados(c.rot + grados);
    const q = conIman(c, c.x, c.y, false);
    c.x = q.x;
    c.y = q.y;
  });
}
function duplicar() {
  const c = colocado(sel);
  if (!c) return;
  const nuevo = { ...c, id: uid(), x: c.x + 20, y: c.y + 20 };
  cambiar(() => dist.push(nuevo));
  sel = nuevo.id;
  reconstruir();
}
function quitar() {
  const id = sel;
  if (!id) return;
  sel = null;
  cambiar(() => (dist = dist.filter((c) => c.id !== id)));
  reconstruir();
}
panelSel.querySelector('.s-izq')!.addEventListener('click', () => girar(-15));
panelSel.querySelector('.s-der')!.addEventListener('click', () => girar(15));
panelSel.querySelector('.s-90')!.addEventListener('click', () => girar(90));
panelSel.querySelector('.s-dup')!.addEventListener('click', duplicar);
function alternarColchon() {
  const c = colocado(sel);
  if (!c || !modelo(c.mueble)?.vestible) return;
  cambiar(() => (c.colchon = !c.colchon));
  reconstruir();
}
panelSel.querySelector('.s-colchon')!.addEventListener('click', alternarColchon);
panelSel.querySelector('.s-quitar')!.addEventListener('click', quitar);

// ---------- Lista de muebles ----------

function pintarLista() {
  lista.replaceChildren();
  // modelos detallados de muebles reales
  for (const md of MODELOS) {
    const li = document.createElement('li');
    li.className = 'modelo';
    li.innerHTML = `<span class="color"></span><span class="nombre"></span><span class="dim"></span>`;
    (li.querySelector('.color') as HTMLElement).style.background = md.color;
    li.querySelector('.nombre')!.textContent = md.nombre;
    li.querySelector('.dim')!.textContent = `${md.ancho}×${md.fondo}`;
    li.title = `${md.fuente} · añadir a la habitación`;
    li.addEventListener('click', () => anadir(comoMueble(md)));
    lista.append(li);
  }
  for (const m of store.datos.muebles) {
    const h = huella(m);
    const li = document.createElement('li');
    li.innerHTML = `<span class="color"></span><span class="nombre"></span><span class="dim"></span>`;
    (li.querySelector('.color') as HTMLElement).style.background = m.color;
    li.querySelector('.nombre')!.textContent = m.nombre;
    li.querySelector('.dim')!.textContent = `${Math.round(h.an)}×${Math.round(h.fo)}`;
    li.title = 'Añadir a la habitación';
    li.addEventListener('click', () => anadir(m));
    lista.append(li);
  }
}

function anadir(m: Mueble) {
  const base: Colocado = { id: uid(), mueble: m.id, x: hab.centro.x, y: hab.centro.y, rot: 0 };
  const q = conIman(base, base.x, base.y, false);
  base.x = q.x;
  base.y = q.y;
  cambiar(() => dist.push(base));
  sel = base.id;
  reconstruir();
}

// ---------- Barra de herramientas y teclado ----------

const b3d = app.querySelector<HTMLButtonElement>('.b-3d')!;
const bPlanta = app.querySelector<HTMLButtonElement>('.b-planta')!;
b3d.addEventListener('click', () => {
  vista3D();
  b3d.classList.add('on');
  bPlanta.classList.remove('on');
});
bPlanta.addEventListener('click', () => {
  vistaPlanta();
  bPlanta.classList.add('on');
  b3d.classList.remove('on');
});
app.querySelector('.b-medir')!.addEventListener('click', () => ponerMedir());
app.querySelector('.b-traer')!.addEventListener('click', () => {
  // los muebles colocados en la app cuyo centro cae en esta habitación
  const deCasa = store.datos.colocados.filter((c) => puntoEnPoly(v(c.x, c.y), hab.estancia.poly));
  if (!deCasa.length) {
    alert('En la app no hay muebles colocados en esta habitación.');
    return;
  }
  if (dist.length && !confirm(`Se sustituirá la distribución actual por los ${deCasa.length} muebles de la casa. ¿Seguir?`)) return;
  cambiar(() => (dist = deCasa.map((c) => ({ ...c, id: uid() }))));
  sel = null;
  reconstruir();
});
app.querySelector('.b-vaciar')!.addEventListener('click', () => {
  if (!dist.length || !confirm('¿Quitar todos los muebles de la habitación?')) return;
  cambiar(() => (dist = []));
  sel = null;
  reconstruir();
});

function pintarAyuda() {
  ayuda.textContent = medir
    ? 'Clic en dos puntos para medir · Esc: salir'
    : 'Arrastra un mueble para moverlo (Alt: sin imán) · Q/E: girar 15° · R: 90° · Supr: quitar · Ctrl+Z: deshacer · arrastra el fondo para girar la vista';
}

addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('input, textarea')) return;
  if (foto.activo) {
    if (e.key === 'Escape') salirFoto();
    return;
  }
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (ctrl && k === 'z') {
    e.preventDefault();
    if (e.shiftKey) rehacer();
    else deshacer();
  } else if (ctrl && k === 'y') {
    e.preventDefault();
    rehacer();
  } else if (ctrl && k === 'd') {
    e.preventDefault();
    duplicar();
  } else if (e.key === 'Escape') {
    if (medir) ponerMedir(false);
    sel = null;
    actualizar();
  } else if (k === 'm' && !ctrl) ponerMedir();
  else if (k === 'c' && !ctrl) alternarColchon();
  else if (k === 'q') girar(-15);
  else if (k === 'e') girar(15);
  else if (k === 'r') girar(e.shiftKey ? -90 : 90);
  else if (e.key === 'Delete' || e.key === 'Backspace') quitar();
});

// ---------- Modo Foto (trazado de rayos) ----------

const barraFoto = app.querySelector<HTMLDivElement>('.foto-barra')!;
const estadoFoto = app.querySelector<HTMLSpanElement>('.f-estado')!;
const bFoto = app.querySelector<HTMLButtonElement>('.b-foto')!;
const foto = crearFoto(vista, escena, camara, (t) => (estadoFoto.textContent = t));

/** Lo que es de trabajo (cajas de selección, cotas, regla) no sale en la foto */
function ayudasVisibles(si: boolean) {
  resaltes.visible = cotas.visible = medida.visible = si;
  etiquetas.domElement.hidden = !si;
  panelSel.style.visibility = si ? '' : 'hidden';
  ayuda.hidden = !si;
}

async function entrarFoto() {
  if (medir) ponerMedir(false);
  ayudasVisibles(false);
  orbita.enabled = false;
  bFoto.classList.add('on');
  barraFoto.hidden = false;
  try {
    await foto.iniciar();
  } catch (err) {
    salirFoto();
    alert((err as Error).message || 'No se pudo preparar la foto.');
  }
}
function salirFoto() {
  foto.parar();
  ayudasVisibles(true);
  orbita.enabled = true;
  bFoto.classList.remove('on');
  barraFoto.hidden = true;
}
bFoto.addEventListener('click', () => (foto.activo ? salirFoto() : void entrarFoto()));
app.querySelector('.f-salir')!.addEventListener('click', salirFoto);
app.querySelector('.f-guardar')!.addEventListener('click', () => {
  const fecha = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  foto.guardar(`habitacion-2-${fecha}.png`);
});

// ---------- Exportar a Blender ----------

/**
 * Guarda en un .glb lo que se ve ahora: la habitación (sin las paredes ocultas), los muebles y la
 * cámara del encuadre, en metros. El script blender/render.py lo carga, pone el sol y el cielo, y
 * renderiza con Cycles.
 */
function exportarBlender() {
  const raiz = new THREE.Group();
  raiz.name = 'Simulador';
  raiz.scale.setScalar(0.01); // la escena está en cm; Blender trabaja en metros
  const cam = camara.clone();
  cam.name = 'Camara';
  cam.near = 0.05 / 0.01; // los planos de recorte se escalan con la raíz
  cam.far = 200 / 0.01;
  cam.updateProjectionMatrix();
  const datos = {
    habitacion: HABITACION,
    sol: [DIR_SOL.x, DIR_SOL.y, DIR_SOL.z], // en ejes de three.js (y hacia arriba)
    aspecto: camara.aspect,
    fov: camara.fov,
  };
  raiz.userData = datos;
  cam.userData = datos;
  raiz.add(hab.grupo.clone(), grupoMuebles.clone(), cam);
  raiz.updateMatrixWorld(true);
  new GLTFExporter().parse(
    raiz,
    (glb) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([glb as ArrayBuffer], { type: 'model/gltf-binary' }));
      a.download = 'simulador-habitacion-2.glb';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    },
    (err) => alert('No se pudo exportar la escena: ' + err.message),
    { binary: true, onlyVisible: true },
  );
}
app.querySelector('.b-blender')!.addEventListener('click', exportarBlender);

// ---------- Arranque ----------

renderer.setAnimationLoop(() => {
  if (foto.activo) return; // mientras tanto pinta el trazado de rayos
  orbita.update();
  renderer.render(escena, camara);
  etiquetas.render(escena, camara);
});
apartarParedes(hab, camara);
pintarAyuda();
pintarLista();
reconstruir();
// los muebles de Construir están en la copia de GitHub: se traen y se repinta
void traer(true).then(() => {
  pintarLista();
  reconstruir();
});
