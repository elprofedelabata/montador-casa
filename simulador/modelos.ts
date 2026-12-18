import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Mueble } from '../src/store';

/**
 * Modelos detallados de muebles reales, para el simulador. Cada uno se construye con sus medidas y
 * su diseño, y además se describe como un mueble "de bloques" (una caja con su huella y su altura)
 * para que funcionen igual el imán, los choques y las cotas.
 *
 * Coordenadas del modelo: centrado en su huella, apoyado en y = 0; x es el ancho, z el fondo
 * (z negativo = cabecero / parte de atrás, z positivo = pies / frente).
 */

export interface OpcionesModelo {
  /** cama vestida: colchón, edredón y almohadas */
  colchon?: boolean;
}

export interface Modelo {
  id: string;
  nombre: string;
  /** de dónde salen las medidas */
  fuente: string;
  ancho: number;
  fondo: number;
  alto: number;
  color: string;
  /** admite colchón y ropa de cama */
  vestible?: boolean;
  crear(op: OpcionesModelo): THREE.Group;
}

// ---------- Materiales ----------

/** Trama de tela: hilos finos cruzados con algo de irregularidad (sirve de color y de relieve) */
function texturaTela(claro = 1): THREE.CanvasTexture {
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  const base = Math.round(200 * claro);
  g.fillStyle = `rgb(${base},${base},${base})`;
  g.fillRect(0, 0, N, N);
  let s = 99;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i += 2) {
    g.fillStyle = `rgba(255,255,255,${0.05 + azar() * 0.08})`;
    g.fillRect(0, i, N, 1);
    g.fillStyle = `rgba(0,0,0,${0.04 + azar() * 0.07})`;
    g.fillRect(i, 0, 1, N);
  }
  for (let k = 0; k < 2500; k++) {
    g.fillStyle = `rgba(${azar() < 0.5 ? '255,255,255' : '0,0,0'},${azar() * 0.08})`;
    g.fillRect(azar() * N, azar() * N, 1 + azar() * 2, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 14);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Veta de roble para las patas */
function texturaRoble(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#c39a68';
  g.fillRect(0, 0, 64, 256);
  let s = 7;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    const x = azar() * 64;
    g.strokeStyle = `rgba(110,72,38,${0.12 + azar() * 0.2})`;
    g.lineWidth = 0.6 + azar() * 1.6;
    g.beginPath();
    for (let y = 0; y <= 256; y += 8) g.lineTo(x + Math.sin(y / 40 + i) * 2.5, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Lámina «efecto roble tinte blanco» (IKEA): roble claro lavado en blanco, veta recta vertical,
 * lamas de unos 4-9 cm con tonos algo distintos, poro fino y algún radio brillante.
 * La imagen representa un tablero de 50 × 230 cm (256 × 1024 px, unos 2 mm por píxel).
 */
function texturaRobleBlanco(semilla: number): THREE.CanvasTexture {
  const W = 256;
  const H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  let s = semilla * 7919 + 13;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#e3cb9c';
  g.fillRect(0, 0, W, H);

  // lamas: franjas verticales con su propio tono
  let x = -azar() * 20;
  while (x < W) {
    const an = 18 + azar() * 28;
    const claro = azar() < 0.5;
    g.fillStyle = claro ? `rgba(252,240,212,${0.12 + azar() * 0.25})` : `rgba(176,140,96,${0.06 + azar() * 0.14})`;
    g.fillRect(x, 0, an, H);
    // veta dentro de la lama: líneas casi rectas con una ondulación lenta
    const lineas = Math.round(an * (0.7 + azar() * 0.6));
    for (let i = 0; i < lineas; i++) {
      const lx = x + azar() * an;
      const fase = azar() * 10;
      const amp = 0.4 + azar() * 1.6;
      g.strokeStyle = `rgba(140,104,62,${0.05 + azar() * 0.16})`;
      g.lineWidth = 0.4 + azar() * 1.1;
      g.beginPath();
      for (let y = 0; y <= H; y += 16) g.lineTo(lx + Math.sin(y / (90 + azar() * 4) + fase) * amp, y);
      g.stroke();
    }
    x += an;
  }
  // poro: trazos cortos oscuros a lo largo de la veta
  for (let k = 0; k < 2600; k++) {
    g.fillStyle = `rgba(110,80,45,${0.08 + azar() * 0.14})`;
    g.fillRect(azar() * W, azar() * H, 0.8, 2 + azar() * 7);
  }
  // radios del roble: motas claras alargadas
  for (let k = 0; k < 220; k++) {
    g.fillStyle = `rgba(255,250,238,${0.18 + azar() * 0.25})`;
    g.fillRect(azar() * W, azar() * H, 1 + azar() * 2.5, 3 + azar() * 10);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let mats: Record<string, THREE.Material> | null = null;
function materiales() {
  if (mats) return mats;
  const trama = texturaTela();
  const tela = (color: string, brillo: string) =>
    new THREE.MeshPhysicalMaterial({
      color,
      map: trama,
      bumpMap: trama,
      bumpScale: 0.35,
      roughness: 0.92,
      sheen: 1,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(brillo),
    });
  mats = {
    perla: tela('#d6cfc2', '#f3eee5'),
    juntura: new THREE.MeshStandardMaterial({ color: '#8f877a', roughness: 1 }),
    roble: new THREE.MeshStandardMaterial({ map: texturaRoble(), roughness: 0.55 }),
    colchon: tela('#f4f2ed', '#ffffff'),
    edredon: tela('#e9e3d8', '#ffffff'),
    almohada: tela('#f7f5f1', '#ffffff'),
  };
  // PAX/FORSAND: cada puerta con su propia lámina, para que no se repita el dibujo
  const lamina = (semilla: number, tono = '#ffffff') => {
    const t = texturaRobleBlanco(semilla);
    return new THREE.MeshStandardMaterial({ color: tono, map: t, bumpMap: t, bumpScale: 0.15, roughness: 0.62 });
  };
  mats.paxPuerta1 = lamina(1);
  mats.paxPuerta2 = lamina(2);
  mats.paxPuerta3 = lamina(3);
  mats.paxEstructura = lamina(4);
  mats.paxInterior = lamina(5, '#ece4d6'); // dentro llega menos luz; un poco más apagado
  mats.paxTrasera = new THREE.MeshStandardMaterial({ color: '#cdb996', roughness: 0.85 });
  mats.metal = new THREE.MeshStandardMaterial({ color: '#c9c9c6', metalness: 0.9, roughness: 0.35 });
  return mats;
}

function pieza(g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

// ---------- Canapé abatible Lys 150 × 190, tapizado perla (Kenay Home) ----------

/**
 * Según la ficha del producto: 150 × 190 × 40 cm (tolerancia ±2 cm), patas de madera maciza de roble
 * natural de 10 cm, hueco de almacenaje de 144 × 185 × 28 cm, tapa tapizada que se abre con tiradores
 * de madera, tapizado 100 % poliéster en color perla. Sin cabecero ni colchón.
 * La ficha no detalla forma de patas, número ni posición de los tiradores: se han supuesto patas
 * cilíndricas algo afiladas (6, con dos centrales de refuerzo) y dos tiradores a los pies.
 */
function canapeLys(op: OpcionesModelo): THREE.Group {
  const M = materiales();
  const g = new THREE.Group();
  const AN = 150;
  const FO = 190;
  const PATAS = 10;
  const CAJA = 26; // laterales de la caja (con el hueco de 28 cm por dentro, contando el fondo)
  const TAPA = 4; // tapa tapizada: 10 + 26 + 4 = 40 cm

  // patas de roble, algo más finas abajo
  const pata = new THREE.CylinderGeometry(2.3, 1.7, PATAS, 20);
  for (const [x, z] of [
    [-AN / 2 + 9, -FO / 2 + 9],
    [AN / 2 - 9, -FO / 2 + 9],
    [-AN / 2 + 9, FO / 2 - 9],
    [AN / 2 - 9, FO / 2 - 9],
    [-AN / 2 + 9, 0],
    [AN / 2 - 9, 0],
  ])
    pieza(g, pata, M.roble, x, PATAS / 2, z);

  // caja tapizada
  pieza(g, new RoundedBoxGeometry(AN, CAJA, FO, 4, 1.6), M.perla, 0, PATAS + CAJA / 2, 0);
  // junta entre caja y tapa (la tapa se separa al abrir)
  pieza(g, new THREE.BoxGeometry(AN - 0.8, 0.5, FO - 0.8), M.juntura, 0, PATAS + CAJA, 0);
  // tapa tapizada, un poco más redondeada y apenas más ancha
  pieza(g, new RoundedBoxGeometry(AN + 0.6, TAPA, FO + 0.6, 4, 1.9), M.perla, 0, PATAS + CAJA + TAPA / 2 + 0.25, 0);

  // tiradores de madera a los pies, bajo el canto de la tapa
  const tirador = new RoundedBoxGeometry(9, 2.2, 1.6, 2, 0.5);
  for (const x of [-AN / 2 + 22, AN / 2 - 22]) pieza(g, tirador, M.roble, x, PATAS + CAJA - 2.2, FO / 2 + 0.6);

  if (op.colchon) {
    const base = PATAS + CAJA + TAPA + 0.5;
    const COL = 25;
    // colchón 150 × 190 × 25
    pieza(g, new RoundedBoxGeometry(AN, COL, FO, 5, 5), M.colchon, 0, base + COL / 2, 0);
    // edredón, cayendo un poco por los lados, desde los pies hasta antes de las almohadas
    const largoEdredon = 150;
    pieza(
      g,
      new RoundedBoxGeometry(AN + 8, 5, largoEdredon, 5, 2.4),
      M.edredon,
      0,
      base + COL + 2,
      FO / 2 - largoEdredon / 2 + 2,
    );
    // dos almohadas en el cabecero
    const almohada = new RoundedBoxGeometry(66, 12, 44, 6, 5.5);
    for (const x of [-AN / 4, AN / 4]) {
      const a = pieza(g, almohada, M.almohada, x, base + COL + 5, -FO / 2 + 26);
      a.scale.y = 0.85;
    }
  }
  return g;
}

// ---------- Armario PAX / FORSAND 150 × 60 × 236, efecto roble tinte blanco (IKEA) ----------

/**
 * Según la ficha y la foto del producto: 150 × 60 × 236 cm. Son dos estructuras PAX (50 y 100 cm de
 * ancho, 58 de fondo) con tres puertas FORSAND lisas de 50 × 229 cm con bisagras ocultas; los tiradores
 * se venden aparte, así que no lleva. Dentro (según la foto): estantes en el módulo de 50 y barra de
 * colgar con un estante encima en el de 100.
 * Supuesto: tableros de 1,8 cm, zócalo de 5 cm y alturas de estantes medidas sobre la foto.
 */
function armarioPax(): THREE.Group {
  const M = materiales();
  const g = new THREE.Group();
  const AN = 150;
  const AL = 236;
  const FO_EST = 58; // estructura
  const T = 1.8; // grueso de los tableros
  const PUERTA = 1.9;
  const ZOCALO = 5;
  const z0 = -30; // trasera
  const zF = z0 + FO_EST; // frente de la estructura
  const caja = (an: number, al: number, fo: number) => new THREE.BoxGeometry(an, al, fo);

  // una estructura PAX: dos costados, techo, base sobre zócalo, zócalo delantero y trasera
  const estructura = (x0: number, ancho: number) => {
    const cx = x0 + ancho / 2;
    const zc = z0 + FO_EST / 2;
    for (const x of [x0 + T / 2, x0 + ancho - T / 2]) pieza(g, caja(T, AL, FO_EST), M.paxEstructura, x, AL / 2, zc);
    const dentro = ancho - 2 * T;
    pieza(g, caja(dentro, T, FO_EST), M.paxEstructura, cx, AL - T / 2, zc);
    pieza(g, caja(dentro, T, FO_EST - 1), M.paxInterior, cx, ZOCALO + T / 2, zc - 0.5);
    pieza(g, caja(dentro, ZOCALO, T), M.paxEstructura, cx, ZOCALO / 2, zF - T / 2 - 1);
    pieza(g, caja(dentro, AL - ZOCALO - T, 0.4), M.paxTrasera, cx, (AL + ZOCALO) / 2, z0 + 0.6);
    return { cx, dentro };
  };
  const izq = estructura(-AN / 2, 50);
  const der = estructura(-AN / 2 + 50, 100);

  // estantes: cuatro en el módulo de 50; uno arriba y la barra debajo en el de 100
  const estante = (cx: number, ancho: number, y: number) =>
    pieza(g, caja(ancho - 0.4, T, FO_EST - 4), M.paxInterior, cx, y, z0 + 1 + (FO_EST - 4) / 2);
  for (const y of [45, 95, 143, 197]) estante(izq.cx, izq.dentro, y);
  estante(der.cx, der.dentro, 200);
  const barra = pieza(g, new THREE.CylinderGeometry(1.2, 1.2, der.dentro - 0.4, 16), M.metal, der.cx, 192, z0 + FO_EST / 2);
  barra.rotation.z = Math.PI / 2;

  // tres puertas FORSAND lisas, cerradas, con juntas de 4 mm entre ellas
  const AN_P = 49.6;
  const AL_P = 229;
  const yP = ZOCALO + 0.2 + AL_P / 2;
  const puertas = [M.paxPuerta1, M.paxPuerta2, M.paxPuerta3];
  [-50, 0, 50].forEach((x, i) => pieza(g, caja(AN_P, AL_P, PUERTA), puertas[i], x, yP, zF + 0.1 + PUERTA / 2));
  return g;
}

export const MODELOS: Modelo[] = [
  {
    id: 'modelo:kenay-lys-150',
    nombre: 'Canapé Lys 150×190 (perla)',
    fuente: 'Kenay Home · Lys canapé abatible 150×190 tapizado perla',
    ancho: 150,
    fondo: 190,
    alto: 40,
    color: '#d6cfc2',
    vestible: true,
    crear: canapeLys,
  },
  {
    id: 'modelo:ikea-pax-forsand-150',
    nombre: 'Armario PAX/FORSAND 150×60×236',
    fuente: 'IKEA · PAX / FORSAND combinación armario, efecto roble tinte blanco (s09502771)',
    ancho: 150,
    fondo: 60,
    alto: 236,
    color: '#dcc7a0',
    crear: armarioPax,
  },
];

export const esModelo = (id: string) => id.startsWith('modelo:');
export const modelo = (id: string) => MODELOS.find((m) => m.id === id);

/** El modelo descrito como un mueble de una sola caja (huella y altura) para imán, choques y cotas */
export function comoMueble(m: Modelo): Mueble {
  return {
    id: m.id,
    nombre: m.nombre,
    color: m.color,
    piezas: [{ id: m.id + ':caja', tipo: 'caja', x: 0, y: 0, z: 0, an: m.ancho, fo: m.fondo, al: m.alto }],
  };
}
