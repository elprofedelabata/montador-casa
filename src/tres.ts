import * as THREE from 'three';
// la librería solo exporta un objeto por defecto (sus tipos declaran funciones sueltas)
import polygonClipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping';
import { C } from './comun';
import { objetoArmarios } from './armarios';
import { objetoVentanas } from './ventanas';
import { huella, type Muro3D, type Plano } from './geom';
import type { Mueble, Proyecto } from './store';

const lineaTinta = new THREE.LineBasicMaterial({ color: 0x3a3a3a });
const lineaAcento = new THREE.LineBasicMaterial({ color: C.acento });

// Geometrías unitarias compartidas: cada pieza es una de estas escalada.
export const cajaG = new THREE.BoxGeometry(1, 1, 1);
const cajaA = new THREE.EdgesGeometry(cajaG);
export const cilG = new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
const cilA = new THREE.EdgesGeometry(cilG, 30);

const materiales = new Map<string, THREE.MeshLambertMaterial>();
function material(color: string) {
  let m = materiales.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    materiales.set(color, m);
  }
  return m;
}

function bloque(cil: boolean, color: string, linea = lineaTinta) {
  const mesh = new THREE.Mesh(cil ? cilG : cajaG, material(color));
  mesh.add(new THREE.LineSegments(cil ? cilA : cajaA, linea));
  return mesh;
}

export function nuevaEscena() {
  const escena = new THREE.Scene();
  escena.background = new THREE.Color(C.papel);
  escena.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c3, 2.2));
  const sol = new THREE.DirectionalLight(0xffffff, 1.6);
  sol.position.set(0.6, 1, 0.35);
  escena.add(sol);
  return escena;
}

export type Estilo = 'boceto' | 'realista';

/** Materiales del estilo realista: sin aristas, con algo de brillo según el color */
const materialesReales = new Map<string, THREE.MeshStandardMaterial>();
export function materialReal(color: string, rugosidad = 0.8) {
  const k = color + rugosidad;
  let m = materialesReales.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rugosidad, metalness: 0 });
    materialesReales.set(k, m);
  }
  return m;
}

function sombreado<T extends THREE.Mesh>(m: T): T {
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Mueble centrado en el origen (centro de su huella), apoyado en y = 0 */
export function objetoMueble(m: Mueble, resaltar?: string | null, estilo: Estilo = 'boceto'): THREE.Group {
  const g = new THREE.Group();
  const h = huella(m);
  for (const p of m.piezas) {
    const sel = p.id === resaltar;
    const cil = p.tipo === 'cilindro';
    const mesh =
      estilo === 'realista'
        ? sombreado(new THREE.Mesh(cil ? cilG : cajaG, materialReal(m.color, 0.75)))
        : bloque(cil, sel ? '#a9c4f5' : m.color, sel ? lineaAcento : lineaTinta);
    mesh.scale.set(p.an, p.al, p.fo);
    mesh.position.set(p.x + p.an / 2 - h.cx, p.z + p.al / 2, p.y + p.fo / 2 - h.cy);
    mesh.userData.pieza = p.id;
    g.add(mesh);
  }
  return g;
}

export function objetoColocados(d: Proyecto, estilo: Estilo = 'boceto'): THREE.Group {
  const g = new THREE.Group();
  for (const c of d.colocados) {
    const m = d.muebles.find((x) => x.id === c.mueble);
    if (!m) continue;
    const o = objetoMueble(m, null, estilo);
    o.position.set(c.x, 0, c.y);
    o.rotation.y = (-c.rot * Math.PI) / 180;
    g.add(o);
  }
  return g;
}

/** Planta (rectángulo) de un tramo de muro en 3D */
export function plantaMuro(w: Muro3D): Polygon {
  const u = { x: Math.cos(w.ang), y: Math.sin(w.ang) };
  const n = { x: -u.y, y: u.x };
  const a = w.largo / 2;
  const b = w.grosor / 2;
  // redondeado a la centésima de cm: la unión de polígonos no lleva bien los errores de coma flotante
  const r = (v: number) => Math.round(v * 100) / 100;
  const esquina = (sa: number, sb: number): Pair => [
    r(w.c.x + u.x * a * sa + n.x * b * sb),
    r(w.c.y + u.y * a * sa + n.y * b * sb),
  ];
  return [[esquina(-1, -1), esquina(1, -1), esquina(1, 1), esquina(-1, 1), esquina(-1, -1)]];
}

export function unir(polys: Polygon[]): MultiPolygon {
  if (!polys.length) return [];
  const [p, ...resto] = polys;
  return polygonClipping.union(p, ...resto);
}

/** Vértices de un anillo que son esquina de verdad (no puntos alineados en mitad de un lado) */
function esquinas(anillo: Pair[]): Pair[] {
  const pts = anillo.slice(0, -1); // el último repite el primero
  return pts.filter((q, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const cruz = (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]);
    return Math.abs(cruz) > 1e-3 * Math.hypot(q[0] - a[0], q[1] - a[1]) * Math.hypot(b[0] - q[0], b[1] - q[1]);
  });
}

/**
 * Las paredes se pintan como un solo bloque: las caras son las cajas de cada tramo (sin aristas
 * propias) y las líneas se calculan aparte, a partir del contorno unido de todas ellas. Así solo se
 * ven las esquinas reales, el borde de arriba, la base y el contorno de puertas y ventanas.
 */
export function objetoCasa(pl: Plano): THREE.Group {
  const g = new THREE.Group();
  // las líneas unidas son solo para las paredes que llegan al techo; los antepechos llevan las suyas
  const paredes = pl.muros3d.filter((w) => !w.color && !w.antepecho);
  for (const w of pl.muros3d) {
    if (w.color) continue; // armarios empotrados: se dibujan aparte, como armarios
    const b = w.antepecho ? bloque(false, '#fbfaf6') : new THREE.Mesh(cajaG, material('#fbfaf6'));
    b.scale.set(w.largo, w.z1 - w.z0, w.grosor);
    b.position.set(w.c.x, (w.z0 + w.z1) / 2, w.c.y);
    b.rotation.y = -w.ang;
    g.add(b);
  }

  const lineas: number[] = [];
  try {
    aristasParedes(pl, paredes, lineas);
  } catch (err) {
    // si la unión de polígonos falla, se vuelve a las aristas de cada tramo por separado
    console.warn('No se pudo unir el contorno de las paredes', err);
    lineas.length = 0;
    for (const m of g.children)
      if (m instanceof THREE.Mesh && !m.children.length) m.add(new THREE.LineSegments(cajaA, lineaTinta));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(lineas, 3));
  g.add(new THREE.LineSegments(geo, lineaTinta));
  g.add(objetoArmarios(pl, 'boceto'));
  g.add(objetoVentanas(pl, 'boceto'));

  const suelo = new THREE.MeshLambertMaterial({ color: '#e7e0d2' });
  const sueloFuera = new THREE.MeshLambertMaterial({ color: '#d9d3c7' });
  for (const e of pl.estancias) {
    const forma = new THREE.Shape(e.poly.map((q) => new THREE.Vector2(q.x, -q.y)));
    const geoS = new THREE.ShapeGeometry(forma);
    geoS.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geoS, e.exterior ? sueloFuera : suelo);
    mesh.position.y = 0.2;
    g.add(mesh);
  }
  return g;
}

function aristasParedes(pl: Plano, paredes: Muro3D[], lineas: number[]) {
  const H = pl.altura;
  const seg = (a: Pair, za: number, b: Pair, zb: number) => lineas.push(a[0], za, a[1], b[0], zb, b[1]);
  const contorno = (mp: MultiPolygon, z: number) => {
    for (const poly of mp)
      for (const anillo of poly) for (let i = 0; i + 1 < anillo.length; i++) seg(anillo[i], z, anillo[i + 1], z);
  };
  // borde de arriba: todo lo que llega al techo (incluye dinteles de puertas y ventanas)
  const arriba = unir(paredes.filter((w) => w.z1 >= H - 0.01).map(plantaMuro));
  contorno(arriba, H);
  // aristas verticales en las esquinas del contorno
  for (const poly of arriba) for (const anillo of poly) for (const q of esquinas(anillo)) seg(q, 0, q, H);
  // base: lo que arranca del suelo (sin los huecos de las puertas)
  contorno(unir(paredes.filter((w) => w.z0 <= 0.01).map(plantaMuro)), 0);
  // puertas y ventanas: jambas, dintel y alféizar
  for (const h of pl.huecos3d) {
    const p: Pair[] = h.poly.map((q) => [q.x, q.y]);
    for (const q of p) seg(q, h.z0, q, h.z1);
    for (const z of [h.z0, h.z1]) {
      if (z <= 0.01 || z >= H - 0.01) continue;
      for (let i = 0; i < 4; i++) seg(p[i], z, p[(i + 1) % 4], z);
    }
  }
}

/**
 * Suelo exterior bajo la casa para que no flote: un plano grande que se difumina hacia los bordes
 * hasta confundirse con el fondo. En Boceto lleva una cuadrícula suave de 1 m, como el plano de Montar;
 * en Realista es un pavimento claro que recibe las sombras.
 */
export function objetoTerreno(pl: Plano, estilo: Estilo): THREE.Mesh {
  const k = pl.caja;
  const R = Math.max(k.x1 - k.x0, k.y1 - k.y0, 600);
  const S = R * 5; // lado del plano (cm)
  const N = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  const real = estilo === 'realista';
  // en Realista, un gris piedra bastante más oscuro que las paredes para que la casa destaque
  g.fillStyle = real ? '#9c978d' : '#ebe6db';
  g.fillRect(0, 0, N, N);
  if (real) {
    // grano suave para que no sea un color plano
    for (let i = 0; i < 12000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '50,45,35'},${Math.random() * 0.08})`;
      g.fillRect(Math.random() * N, Math.random() * N, 2, 2);
    }
    // juntas de losas de 60 cm
    const paso = (60 / S) * N;
    g.strokeStyle = 'rgba(60,55,45,0.12)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x < N; x += paso) {
      g.moveTo(x, 0);
      g.lineTo(x, N);
    }
    for (let y = 0; y < N; y += paso) {
      g.moveTo(0, y);
      g.lineTo(N, y);
    }
    g.stroke();
  } else {
    const paso = (100 / S) * N; // 1 m
    g.strokeStyle = 'rgba(0,0,0,0.07)';
    g.lineWidth = 1;
    g.beginPath();
    // la cuadrícula se alinea con el origen del plano de la casa
    const x0 = ((((k.x0 + k.x1) / 2 - S / 2) % 100) / 100) * -paso;
    const y0 = ((((k.y0 + k.y1) / 2 - S / 2) % 100) / 100) * -paso;
    for (let x = x0; x < N; x += paso) {
      g.moveTo(x, 0);
      g.lineTo(x, N);
    }
    for (let y = y0; y < N; y += paso) {
      g.moveTo(0, y);
      g.lineTo(N, y);
    }
    g.stroke();
  }
  // borde difuminado: se recorta con un degradado radial de opacidad
  g.globalCompositeOperation = 'destination-in';
  const grad = g.createRadialGradient(N / 2, N / 2, N * 0.22, N / 2, N / 2, N / 2);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, N, N);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = real
    ? new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, depthWrite: false })
    : new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const geo = new THREE.PlaneGeometry(S, S);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set((k.x0 + k.x1) / 2, -0.5, (k.y0 + k.y1) / 2);
  m.receiveShadow = real;
  m.renderOrder = -1; // antes que el resto de transparentes (cristales)
  return m;
}
