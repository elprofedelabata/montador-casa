import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PLANO, centroide, type Muro3D, type Plano, type Poly, type V } from '../src/geom';
import { objetoPuertas } from '../src/puertas';
import { PARED, objetoCasaRealista } from '../src/realista';
import { materialReal } from '../src/tres';

/**
 * La habitación del simulador, sacada del plano de la casa: sus paredes (recortadas a su entorno,
 * como una maqueta cortada), suelo, rodapié, ventanas y puertas, con los materiales del estilo
 * realista. Todo lo que tiene que ver con materiales e iluminación vive aquí, para poder cambiarlo
 * más adelante por texturas y shaders más realistas sin tocar el resto.
 */

export const HABITACION = 'Habitación 2';
/** dirección de la que viene el sol (hacia la luz), la misma para la vista y para Blender */
export const DIR_SOL = new THREE.Vector3(-0.8, 1.6, 0.5).normalize();
const MARGEN = 25; // cuánto se deja de las paredes vecinas alrededor de la habitación (cm)

export interface Habitacion {
  estancia: Plano['estancias'][number];
  caja: { x0: number; y0: number; x1: number; y1: number };
  centro: V;
  grupo: THREE.Group;
  /** paredes, puertas y ventanas que pueden ocultarse cuando tapan la vista */
  paredes: THREE.Object3D[];
}

/** Recorta el eje de un tramo de muro al rectángulo (Liang–Barsky). null si queda fuera. */
function recortar(w: Muro3D, r: { x0: number; y0: number; x1: number; y1: number }): Muro3D | null {
  const ux = Math.cos(w.ang);
  const uy = Math.sin(w.ang);
  const p0 = { x: w.c.x - (ux * w.largo) / 2, y: w.c.y - (uy * w.largo) / 2 };
  const d = { x: ux * w.largo, y: uy * w.largo };
  let t0 = 0;
  let t1 = 1;
  const lados: [number, number][] = [
    [-d.x, p0.x - r.x0],
    [d.x, r.x1 - p0.x],
    [-d.y, p0.y - r.y0],
    [d.y, r.y1 - p0.y],
  ];
  for (const [p, q] of lados) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  const largo = (t1 - t0) * w.largo;
  if (largo < 0.5) return null;
  const tm = (t0 + t1) / 2;
  return { ...w, c: { x: p0.x + d.x * tm, y: p0.y + d.y * tm }, largo };
}

export function crearHabitacion(renderer: THREE.WebGLRenderer, escena: THREE.Scene): Habitacion {
  const estancia = PLANO.estancias.find((e) => e.nombre === HABITACION);
  if (!estancia) throw new Error(`No hay ninguna estancia "${HABITACION}" en el plano`);
  const xs = estancia.poly.map((q) => q.x);
  const ys = estancia.poly.map((q) => q.y);
  const caja = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const ampliada = { x0: caja.x0 - MARGEN, y0: caja.y0 - MARGEN, x1: caja.x1 + MARGEN, y1: caja.y1 + MARGEN };
  const dentro = (poly: Poly) => {
    const c = centroide(poly);
    return c.x >= ampliada.x0 && c.x <= ampliada.x1 && c.y >= ampliada.y0 && c.y <= ampliada.y1;
  };

  // el plano reducido a la habitación y su entorno inmediato
  const pl: Plano = {
    ...PLANO,
    muros3d: PLANO.muros3d.flatMap((w) => {
      const r = recortar(w, ampliada);
      return r ? [r] : [];
    }),
    puertas: PLANO.puertas.filter((d) => dentro(d.poly)),
    ventanas: PLANO.ventanas.filter((w) => dentro(w.poly)),
    huecos3d: PLANO.huecos3d.filter((h) => dentro(h.poly)),
    armarios: PLANO.armarios.filter((a) => dentro(a.poly)),
    estancias: [estancia],
  };

  const { casa } = objetoCasaRealista(pl, renderer);
  const grupo = new THREE.Group();
  grupo.add(casa, objetoPuertas(pl, 'realista').grupo);
  escena.add(grupo);

  // las paredes llevan el material de pared (compartido): se reconocen por él
  const matPared = materialReal(PARED, 0.95);
  const matRemate = materialReal('#8f8a82', 0.9); // remate gris de lo alto de los muros (de la maqueta)
  const paredes: THREE.Object3D[] = [];
  grupo.traverse((o) => {
    if (o.userData.enMuro) paredes.push(o);
    if (!(o instanceof THREE.Mesh)) return;
    if (o.material === matPared) paredes.push(o);
    // el remate es una sola pieza para todos los muros: al ocultar una pared se quedaría flotando
    if (o.material === matRemate) o.visible = false;
  });

  iluminar(renderer, escena, caja);
  return { estancia, caja, centro: centroide(estancia.poly), grupo, paredes };
}

/** Luz de día suave con sombras, igual que el estilo realista del visor */
function iluminar(renderer: THREE.WebGLRenderer, escena: THREE.Scene, caja: Habitacion['caja']) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  escena.background = new THREE.Color('#e3e7ea');
  const pmrem = new THREE.PMREMGenerator(renderer);
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.45;
  pmrem.dispose();

  escena.add(new THREE.HemisphereLight(0xffffff, 0xa48a66, 0.6));
  const cx = (caja.x0 + caja.x1) / 2;
  const cz = (caja.y0 + caja.y1) / 2;
  const R = Math.max(caja.x1 - caja.x0, caja.y1 - caja.y0);
  const sol = new THREE.DirectionalLight(0xfff1dc, 1.7);
  sol.position.set(cx, 0, cz).addScaledVector(DIR_SOL, R * 1.9);
  sol.target.position.set(cx, 0, cz);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  const sc = sol.shadow.camera;
  sc.left = sc.bottom = -R;
  sc.right = sc.top = R;
  sc.near = 10;
  sc.far = R * 5;
  sol.shadow.bias = -0.0005;
  sol.shadow.normalBias = 1.5;
  escena.add(sol, sol.target);
}

/**
 * Oculta (deja casi transparentes) las paredes que quedan entre la cámara y la habitación, como en
 * las maquetas "de casa de muñecas", para ver siempre el interior.
 */
export function apartarParedes(h: Habitacion, camara: THREE.Camera) {
  const cam = camara.position;
  // mirando casi en vertical (vista de planta) no hace falta apartar nada
  const horizontal = Math.hypot(cam.x - h.centro.x, cam.z - h.centro.y);
  const cenital = horizontal < cam.y * 0.35;
  for (const m of h.paredes) {
    const ang = -m.rotation.y;
    const nx = -Math.sin(ang);
    const nz = Math.cos(ang);
    const haciaCam = (cam.x - m.position.x) * nx + (cam.z - m.position.z) * nz;
    const haciaHab = (h.centro.x - m.position.x) * nx + (h.centro.y - m.position.z) * nz;
    // la pared separa la cámara del centro de la habitación
    const tapa = !cenital && haciaCam * haciaHab < 0;
    m.visible = !tapa;
  }
}
