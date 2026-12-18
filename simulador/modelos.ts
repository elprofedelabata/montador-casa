import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Mueble, Pieza } from '../src/store';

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
  /**
   * Huella para choques e imán cuando no es una sola caja (p. ej. un armario en L). Piezas en cm con
   * x/y desde la esquina de la huella (x = ancho, y = fondo hacia el frente) y z = altura.
   */
  piezas?: Omit<Pieza, 'id' | 'tipo'>[];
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

/**
 * Panel de la puerta GULLABERG: machihembrado vertical (ranuras en V cada ~4,5 cm).
 * Como las ranuras solo cambian a lo ancho, basta una tira de 1024 × 4 px: mapa de normales (para
 * que la luz marque las ranuras, también en Blender) y mapa de color con la ranura algo más oscura.
 * `borde` es el ancho del bastidor (cm) y `ancho` el de la puerta: las ranuras caen dentro del panel.
 */
function texturasRanuras(ancho: number, borde: number, ranuras: number) {
  const W = 1024;
  const H = 4;
  const cmPx = ancho / W;
  const paso = (ancho - 2 * borde) / ranuras;
  const centros = Array.from({ length: ranuras - 1 }, (_, k) => borde + paso * (k + 1));
  const medio = 0.28; // semiancho de la ranura (cm)
  const pendiente = 0.65; // profundidad / semiancho: unos 33° de inclinación
  const normal = document.createElement('canvas');
  const color = document.createElement('canvas');
  normal.width = color.width = W;
  normal.height = color.height = H;
  const gn = normal.getContext('2d')!;
  const gc = color.getContext('2d')!;
  const dn = gn.createImageData(W, H);
  const dc = gc.createImageData(W, H);
  for (let i = 0; i < W; i++) {
    const x = (i + 0.5) * cmPx;
    let nx = 0;
    let osc = 0;
    for (const c of centros) {
      const d = x - c;
      if (Math.abs(d) < medio) {
        nx = -Math.sign(d) * pendiente;
        osc = 1 - Math.abs(d) / medio;
      }
    }
    const l = Math.hypot(nx, 1);
    for (let j = 0; j < H; j++) {
      const k = (j * W + i) * 4;
      dn.data[k] = Math.round(((nx / l) * 0.5 + 0.5) * 255);
      dn.data[k + 1] = 128;
      dn.data[k + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      dn.data[k + 3] = 255;
      const v = Math.round(255 - osc * 34);
      dc.data[k] = dc.data[k + 1] = dc.data[k + 2] = v;
      dc.data[k + 3] = 255;
    }
  }
  gn.putImageData(dn, 0, 0);
  gc.putImageData(dc, 0, 0);
  const tn = new THREE.CanvasTexture(normal);
  const tc = new THREE.CanvasTexture(color);
  tc.colorSpace = THREE.SRGBColorSpace;
  return { normal: tn, color: tc };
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
  // PAX/GULLABERG blanco: estructura con lámina blanca y puertas lacadas en blanco roto satinado
  mats.blancoEstructura = new THREE.MeshStandardMaterial({ color: '#f3f3f0', roughness: 0.5 });
  mats.blancoInterior = new THREE.MeshStandardMaterial({ color: '#e9e8e4', roughness: 0.6 });
  mats.lacaBlanca = new THREE.MeshStandardMaterial({ color: '#f1f0eb', roughness: 0.4 });
  const r = texturasRanuras(GULLABERG.ancho, GULLABERG.borde, GULLABERG.ranuras);
  mats.lacaRanurada = new THREE.MeshStandardMaterial({
    color: '#f1f0eb',
    map: r.color,
    normalMap: r.normal,
    roughness: 0.4,
  });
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

// ---------- Armario esquinero PAX / GULLABERG 161/111 × 201, blanco (IKEA) ----------

/** Puerta GULLABERG 50 × 195 (la de las estructuras de 201): bastidor de ~6,5 cm con moldura y panel machihembrado */
const GULLABERG = { ancho: 49.6, alto: 195, grueso: 1.6, borde: 6.5, ranuras: 8 };

/** Una puerta GULLABERG con la cara delantera hacia +z y la trasera en z = 0, centrada en x e y */
function puertaGullaberg(): THREE.Group {
  const M = materiales();
  const { ancho: an, alto: al, grueso, borde: B } = GULLABERG;
  const g = new THREE.Group();
  // tablero: solo la cara delantera lleva las ranuras (grupos de BoxGeometry: +x −x +y −y +z −z)
  const liso = M.lacaBlanca;
  pieza(g, new THREE.BoxGeometry(an, al, grueso), [liso, liso, liso, liso, M.lacaRanurada, liso] as unknown as THREE.Material, 0, 0, grueso / 2);
  // bastidor en relieve: largueros a los lados y travesaños arriba y abajo
  const RELIEVE = 0.5;
  const z = grueso + RELIEVE / 2;
  for (const x of [-(an - B) / 2, (an - B) / 2]) pieza(g, new THREE.BoxGeometry(B, al, RELIEVE), liso, x, 0, z);
  for (const y of [-(al - B) / 2, (al - B) / 2]) pieza(g, new THREE.BoxGeometry(an - 2 * B, B, RELIEVE), liso, 0, y, z);
  // moldura: un escalón fino por dentro del bastidor
  const M_AN = 0.9;
  const M_GR = 0.25;
  const zi = grueso + M_GR / 2;
  const inAn = an - 2 * B;
  const inAl = al - 2 * B;
  for (const x of [-(inAn - M_AN) / 2, (inAn - M_AN) / 2]) pieza(g, new THREE.BoxGeometry(M_AN, inAl, M_GR), liso, x, 0, zi);
  for (const y of [-(inAl - M_AN) / 2, (inAl - M_AN) / 2]) pieza(g, new THREE.BoxGeometry(inAn - 2 * M_AN, M_AN, M_GR), liso, 0, y, zi);
  return g;
}

/**
 * Según la ficha y las fotos de IKEA: armario esquinero en L de 161 y 111 cm de lado, en la versión
 * baja de 201 cm de alto (estructuras PAX de 201 y puertas de 195), blanco, con tres puertas GULLABERG (dos en el lado largo y una en el corto). Los pomos y tiradores
 * se venden aparte, así que no lleva. Fondo de estructura PAX de 58 cm + puertas.
 * Lado largo contra la pared del fondo (z negativo) y lado corto contra la de la derecha (x positivo),
 * como en la foto; con `espejo`, el lado corto va contra la de la izquierda (se monta de las dos formas).
 * Supuestos: tableros de 1,8 cm, zócalo de 5 cm; dentro, barra y estante en el lado largo y estantes
 * en el corto, como en la foto.
 */
const ESQ = { largo: 161, corto: 111, fondo: 60, alto: 201 };
function armarioEsquineroPax(espejo: boolean): THREE.Group {
  const M = materiales();
  const g = new THREE.Group();
  const sx = espejo ? -1 : 1; // simetría respecto al plano x = 0
  const T = 1.8;
  const AL = ESQ.alto;
  const ZOC = 5;
  const xI = -ESQ.largo / 2; // extremo izquierdo
  const xD = ESQ.largo / 2; // costado contra la pared derecha
  const zA = -ESQ.corto / 2; // trasera contra la pared del fondo
  const zF = ESQ.corto / 2; // extremo del lado corto
  const FE = 58; // fondo de la estructura
  const frenteLargo = zA + FE; // frente de la estructura del lado largo (z)
  const frenteCorto = xD - FE; // frente de la estructura del lado corto (x)
  const caja = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: THREE.Material) =>
    pieza(g, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (sx * (x0 + x1)) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const E = M.blancoEstructura;
  const I = M.blancoInterior;

  // costados: extremo izquierdo, costado contra la pared derecha y extremo del lado corto
  caja(xI, xI + T, 0, AL, zA, frenteLargo, E);
  caja(xD - T, xD, 0, AL, zA, zF, E);
  caja(frenteCorto, xD - T, 0, AL, zF - T, zF, E);
  // traseras (contra las paredes)
  caja(xI + T, xD - T, ZOC, AL - T, zA, zA + 0.4, I);
  // techo y base en L
  for (const [y0, y1, mat] of [
    [AL - T, AL, E],
    [ZOC, ZOC + T, I],
  ] as const) {
    caja(xI + T, xD - T, y0, y1, zA, frenteLargo, mat);
    caja(frenteCorto, xD - T, y0, y1, frenteLargo, zF - T, mat);
  }
  // zócalos delanteros, algo metidos
  caja(xI + T, frenteCorto + T, 0, ZOC, frenteLargo - T - 1, frenteLargo - 1, E);
  caja(frenteCorto + 1, frenteCorto + 1 + T, 0, ZOC, frenteLargo - 1, zF - T, E);

  // interior: barra con estante encima en el lado largo; estantes en el corto
  caja(xI + T, frenteCorto, 168, 168 + T, zA + 1, frenteLargo - 2, I);
  const barra = pieza(g, new THREE.CylinderGeometry(1.2, 1.2, frenteCorto - xI - T, 16), M.metal, (sx * (xI + T + frenteCorto)) / 2, 160, (zA + frenteLargo) / 2);
  barra.rotation.z = Math.PI / 2;
  for (const y of [40, 82, 124, 166]) caja(frenteCorto + 2, xD - T, y, y + T, frenteLargo, zF - T, I);

  // puertas: dos en el lado largo (mirando a +z) y una en el corto (mirando a −x)
  const yP = ZOC + 0.2 + GULLABERG.alto / 2;
  const holgura = 0.6;
  for (let i = 0; i < 2; i++) {
    const p = puertaGullaberg();
    p.position.set(sx * (xI + holgura + GULLABERG.ancho / 2 + i * (GULLABERG.ancho + 0.4)), yP, frenteLargo + 0.1);
    g.add(p);
  }
  const pc = puertaGullaberg();
  pc.rotation.y = (-sx * Math.PI) / 2; // su frente (+z) pasa a mirar hacia el hueco de la esquina
  pc.position.set(sx * (frenteCorto - 0.1), yP, frenteLargo + 2 + holgura + GULLABERG.ancho / 2);
  g.add(pc);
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
  ...[false, true].map(
    (espejo): Modelo => ({
      id: espejo ? 'modelo:ikea-pax-gullaberg-esquina-izq' : 'modelo:ikea-pax-gullaberg-esquina',
      nombre: `Armario esquinero PAX/GULLABERG 161/111×201 (esquina ${espejo ? 'izquierda' : 'derecha'})`,
      fuente: 'IKEA · PAX / GULLABERG armario esquinero, blanco/blanco, 161/111x201 (s59600019)',
      ancho: ESQ.largo,
      fondo: ESQ.corto,
      alto: ESQ.alto,
      color: '#f1f0eb',
      crear: () => armarioEsquineroPax(espejo),
      // en L: el lado largo atrás y el corto en un costado; el hueco de la esquina queda libre
      piezas: [
        { x: 0, y: 0, z: 0, an: ESQ.largo, fo: ESQ.fondo, al: ESQ.alto },
        {
          x: espejo ? 0 : ESQ.largo - ESQ.fondo,
          y: ESQ.fondo,
          z: 0,
          an: ESQ.fondo,
          fo: ESQ.corto - ESQ.fondo,
          al: ESQ.alto,
        },
      ],
    }),
  ),
];

export const esModelo = (id: string) => id.startsWith('modelo:');
export const modelo = (id: string) => MODELOS.find((m) => m.id === id);

/** El modelo descrito como un mueble de una sola caja (huella y altura) para imán, choques y cotas */
export function comoMueble(m: Modelo): Mueble {
  return {
    id: m.id,
    nombre: m.nombre,
    color: m.color,
    piezas: m.piezas
      ? m.piezas.map((p, i) => ({ id: `${m.id}:${i}`, tipo: 'caja' as const, ...p }))
      : [{ id: m.id + ':caja', tipo: 'caja', x: 0, y: 0, z: 0, an: m.ancho, fo: m.fondo, al: m.alto }],
  };
}
