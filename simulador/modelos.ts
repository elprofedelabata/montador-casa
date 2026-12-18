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
