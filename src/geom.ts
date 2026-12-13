import { CASA, type Casa } from './casa';
import type { Colocado, Mueble } from './store';

// ---------- Vectores ----------

export interface V {
  x: number;
  y: number;
}
export type Poly = V[];

export const v = (x: number, y: number): V => ({ x, y });
export const suma = (a: V, b: V) => v(a.x + b.x, a.y + b.y);
export const resta = (a: V, b: V) => v(a.x - b.x, a.y - b.y);
export const escalar = (a: V, k: number) => v(a.x * k, a.y * k);
export const punto = (a: V, b: V) => a.x * b.x + a.y * b.y;
const cruz = (a: V, b: V) => a.x * b.y - a.y * b.x;
export const largo = (a: V) => Math.hypot(a.x, a.y);
export const dist = (a: V, b: V) => largo(resta(a, b));

export function rotar(p: V, grados: number): V {
  const r = (grados * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return v(p.x * c - p.y * s, p.x * s + p.y * c);
}

export const normalizarGrados = (g: number) => ((g % 360) + 360) % 360;

// ---------- Utilidades geométricas ----------

export function distSeg(p: V, a: V, b: V): number {
  const ab = resta(b, a);
  const l2 = punto(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, punto(resta(p, a), ab) / l2)) : 0;
  return dist(p, suma(a, escalar(ab, t)));
}

export function puntoEnPoly(p: V, poly: Poly): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
}

function proyectar(P: Poly, eje: V): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const q of P) {
    const d = punto(q, eje);
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

/** Solape entre polígonos convexos (ejes separadores). Tocarse no cuenta. */
export function solapan(A: Poly, B: Poly, eps = 0.5): boolean {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      const n = v(a.y - b.y, b.x - a.x);
      const l = largo(n);
      if (l < 1e-9) continue;
      const eje = escalar(n, 1 / l);
      const [minA, maxA] = proyectar(A, eje);
      const [minB, maxB] = proyectar(B, eje);
      if (maxA - eps <= minB || maxB - eps <= minA) return false;
    }
  }
  return true;
}

/** Distancia desde `o` en dirección `d` (unitaria) hasta el primer borde de los polígonos. */
export function rayo(o: V, d: V, polys: Poly[]): number {
  let mejor = Infinity;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const e = resta(poly[(i + 1) % poly.length], a);
      const den = cruz(d, e);
      if (Math.abs(den) < 1e-12) continue;
      const w = resta(a, o);
      const t = cruz(w, e) / den;
      const s = cruz(w, d) / den;
      if (s >= 0 && s <= 1 && t >= -0.01 && t < mejor) mejor = t;
    }
  }
  return Math.max(0, mejor);
}

export function circuloChoca(c: V, r: number, polys: Poly[]): boolean {
  for (const poly of polys) {
    if (puntoEnPoly(c, poly)) return true;
    for (let i = 0; i < poly.length; i++) if (distSeg(c, poly[i], poly[(i + 1) % poly.length]) < r) return true;
  }
  return false;
}

/** Área de un polígono (en cm²) */
export function areaPoly(poly: Poly): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) a += cruz(poly[i], poly[(i + 1) % poly.length]);
  return Math.abs(a) / 2;
}

export function centroide(poly: Poly): V {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const f = cruz(p, q);
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-9) return poly[0];
  return v(cx / (3 * a), cy / (3 * a));
}

// ---------- Plano de la casa ----------

export interface Muro3D {
  c: V;
  largo: number;
  grosor: number;
  ang: number;
  z0: number;
  z1: number;
  color?: string;
  /** muro bajo (antepecho): no llega al techo */
  antepecho?: boolean;
}

export interface Puerta {
  poly: Poly;
  bisagra: V;
  hoja: V;
  cierre: V;
  /** altura del hueco */
  alto: number;
  acristalada: boolean;
  principal: boolean;
}

export interface Ventana {
  poly: Poly;
  a: V;
  b: V;
}

export interface Armario {
  /** hueco que ocupa (frente en la cara de la habitación, hacia dentro del muro) */
  poly: Poly;
  /** extremos del frente */
  a: V;
  b: V;
  /** altura y profundidad */
  alto: number;
  fondo: number;
}

export interface Plano {
  altura: number;
  /** tramos de pared macizos (en planta, sin huecos) */
  muros: Poly[];
  /** lo que no se puede atravesar a ras de suelo: muros + paños bajo ventanas */
  obstaculos: Poly[];
  muros3d: Muro3D[];
  puertas: Puerta[];
  ventanas: Ventana[];
  armarios: Armario[];
  /** puertas y ventanas como huecos en 3D: planta del hueco y alturas de abajo y arriba */
  huecos3d: { poly: Poly; z0: number; z1: number }[];
  estancias: { nombre: string; poly: Poly; etiqueta: V; exterior: boolean }[];
  caja: { x0: number; y0: number; x1: number; y1: number };
  esquinas: V[];
  inicio: V;
}

export function procesarCasa(casa: Casa): Plano {
  const H = casa.alturaParedes;
  const pl: Plano = {
    altura: H,
    muros: [],
    obstaculos: [],
    muros3d: [],
    puertas: [],
    ventanas: [],
    armarios: [],
    huecos3d: [],
    estancias: [],
    caja: { x0: 0, y0: 0, x1: 0, y1: 0 },
    esquinas: [],
    inicio: v(0, 0),
  };

  for (const p of casa.paredes) {
    const a = v(...p.de);
    const b = v(...p.a);
    const L = dist(a, b);
    if (L < 1) continue;
    const u = escalar(resta(b, a), 1 / L);
    const n = v(-u.y, u.x);
    const t = p.grosor;
    const ang = Math.atan2(u.y, u.x);
    // Si un extremo apoya en otra pared, se alarga medio grosor para cerrar la esquina.
    const apoya = (q: V) =>
      casa.paredes.some((o) => o !== p && distSeg(q, v(...o.de), v(...o.a)) <= o.grosor / 2 + 1);
    const e0 = apoya(a) ? t / 2 : 0;
    const e1 = apoya(b) ? t / 2 : 0;
    const enPared = (s: number) => suma(a, escalar(u, s));
    const rect = (s0: number, s1: number): Poly => {
      const f = escalar(n, t / 2);
      const p0 = enPared(s0);
      const p1 = enPared(s1);
      return [suma(p0, f), suma(p1, f), resta(p1, f), resta(p0, f)];
    };
    const bajo = p.alto !== undefined && p.alto < H;
    const m3 = (s0: number, s1: number, z0: number, z1: number) =>
      pl.muros3d.push({ c: enPared((s0 + s1) / 2), largo: s1 - s0, grosor: t, ang, z0, z1, antepecho: bajo || undefined });
    const macizo = (s0: number, s1: number) => {
      if (s1 - s0 < 0.1) return;
      const r = rect(s0, s1);
      pl.muros.push(r);
      pl.obstaculos.push(r);
      m3(s0, s1, 0, bajo ? p.alto! : H);
    };

    let s = -e0;
    const huecos = casa.huecos.filter((h) => h.pared === p.id).sort((x, y) => x.desde - y.desde);
    for (const h of huecos) {
      const h0 = h.desde;
      const h1 = h.desde + h.ancho;
      macizo(s, h0);
      s = Math.max(s, h1);
      if (h.tipo === 'armario') {
        // Empotrado: el frente queda en la cara del muro que da a la habitación (lado `abre`)
        // y el armario se mete `fondo` cm hacia el otro lado.
        const lado = h.abre ?? 1;
        const fondo = h.fondo ?? 60;
        const alto = Math.min(h.alto ?? H, H);
        const cara = (lado * t) / 2;
        const atras = cara - lado * fondo;
        const P = (sv: number, off: number) => suma(enPared(sv), escalar(n, off));
        const poly = [P(h0, cara), P(h1, cara), P(h1, atras), P(h0, atras)];
        pl.armarios.push({ poly, a: P(h0, cara), b: P(h1, cara), alto, fondo });
        pl.obstaculos.push(poly);
        pl.muros3d.push({
          c: P((h0 + h1) / 2, (cara + atras) / 2),
          largo: h.ancho,
          grosor: fondo,
          ang,
          z0: 0,
          z1: alto,
          color: '#e6d8bf',
        });
        if (alto < H) m3(h0, h1, alto, H);
        continue;
      }
      const esPuerta = h.tipo === 'puerta';
      const alto = h.alto ?? (esPuerta ? 210 : 120);
      const alf = h.alfeizar ?? (esPuerta ? 0 : 90);
      const r = rect(h0, h1);
      if (alf > 0) {
        m3(h0, h1, 0, alf);
        pl.obstaculos.push(r);
      }
      if (alf + alto < H) m3(h0, h1, alf + alto, H);
      pl.huecos3d.push({ poly: r, z0: alf, z1: Math.min(alf + alto, H) });
      if (esPuerta) {
        const lado = h.abre ?? 1;
        const f = escalar(n, (lado * t) / 2);
        const hoja = (sBis: number, sCierre: number) => {
          const bis = suma(enPared(sBis), f);
          pl.puertas.push({
            poly: r,
            bisagra: bis,
            hoja: suma(bis, escalar(n, lado * Math.abs(sCierre - sBis))),
            cierre: suma(enPared(sCierre), f),
            alto: Math.min(alto, H),
            acristalada: !!h.acristalada,
            principal: !!h.principal,
          });
        };
        if (h.hojas === 2) {
          const mid = (h0 + h1) / 2;
          hoja(h0, mid);
          hoja(h1, mid);
        } else if (h.bisagra === 'fin') hoja(h1, h0);
        else hoja(h0, h1);
      } else {
        pl.ventanas.push({ poly: r, a: enPared(h0), b: enPared(h1) });
      }
    }
    macizo(s, L + e1);
  }

  for (const c of casa.pilares ?? []) {
    const poly = [v(c.x, c.y), v(c.x + c.an, c.y), v(c.x + c.an, c.y + c.fo), v(c.x, c.y + c.fo)];
    pl.muros.push(poly);
    pl.obstaculos.push(poly);
    pl.muros3d.push({ c: v(c.x + c.an / 2, c.y + c.fo / 2), largo: c.an, grosor: c.fo, ang: 0, z0: 0, z1: H });
  }

  const todos = [...pl.muros, ...pl.obstaculos].flat();
  pl.caja = {
    x0: Math.min(...todos.map((q) => q.x)),
    y0: Math.min(...todos.map((q) => q.y)),
    x1: Math.max(...todos.map((q) => q.x)),
    y1: Math.max(...todos.map((q) => q.y)),
  };
  pl.esquinas = [
    ...pl.muros,
    ...pl.puertas.map((d) => d.poly),
    ...pl.ventanas.map((w) => w.poly),
    ...pl.armarios.map((w) => w.poly),
  ].flat();
  pl.estancias = casa.estancias.map((e) => {
    const poly = e.poligono.map((q) => v(...q));
    return {
      nombre: e.nombre,
      poly,
      etiqueta: e.etiqueta ? v(...e.etiqueta) : centroide(poly),
      exterior: !!e.exterior,
    };
  });
  pl.inicio = casa.inicioPaseo
    ? v(...casa.inicioPaseo)
    : v((pl.caja.x0 + pl.caja.x1) / 2, (pl.caja.y0 + pl.caja.y1) / 2);
  return pl;
}

export const PLANO = procesarCasa(CASA);

// ---------- Muebles ----------

export interface Huella {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  an: number;
  fo: number;
  al: number;
  cx: number;
  cy: number;
}

export function huella(m: Mueble): Huella {
  if (!m.piezas.length) return { x0: 0, y0: 0, z0: 0, x1: 10, y1: 10, z1: 10, an: 10, fo: 10, al: 10, cx: 5, cy: 5 };
  const x0 = Math.min(...m.piezas.map((p) => p.x));
  const y0 = Math.min(...m.piezas.map((p) => p.y));
  const z0 = Math.min(...m.piezas.map((p) => p.z));
  const x1 = Math.max(...m.piezas.map((p) => p.x + p.an));
  const y1 = Math.max(...m.piezas.map((p) => p.y + p.fo));
  const z1 = Math.max(...m.piezas.map((p) => p.z + p.al));
  return { x0, y0, z0, x1, y1, z1, an: x1 - x0, fo: y1 - y0, al: z1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

type Pos = Pick<Colocado, 'x' | 'y' | 'rot'>;

export function obb(cx: number, cy: number, hw: number, hd: number, rot: number): Poly {
  return [v(-hw, -hd), v(hw, -hd), v(hw, hd), v(-hw, hd)].map((q) => suma(v(cx, cy), rotar(q, rot)));
}

/** Rectángulo que envuelve el mueble colocado */
export function caja(m: Mueble, c: Pos): Poly {
  const h = huella(m);
  return obb(c.x, c.y, h.an / 2, h.fo / 2, c.rot);
}

export interface PiezaPlano {
  poly: Poly;
  z0: number;
  z1: number;
}

export function piezasPlano(m: Mueble, c: Pos): PiezaPlano[] {
  const h = huella(m);
  const o = v(c.x, c.y);
  return m.piezas.map((p) => {
    let loc: Poly;
    if (p.tipo === 'cilindro') {
      const cx = p.x + p.an / 2 - h.cx;
      const cy = p.y + p.fo / 2 - h.cy;
      loc = Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return v(cx + (Math.cos(a) * p.an) / 2, cy + (Math.sin(a) * p.fo) / 2);
      });
    } else {
      const x0 = p.x - h.cx;
      const y0 = p.y - h.cy;
      loc = [v(x0, y0), v(x0 + p.an, y0), v(x0 + p.an, y0 + p.fo), v(x0, y0 + p.fo)];
    }
    return { poly: loc.map((q) => suma(o, rotar(q, c.rot))), z0: p.z, z1: p.z + p.al };
  });
}

/** ids de los muebles colocados que se meten en una pared o en otro mueble (pieza a pieza, teniendo en cuenta la altura) */
export function choques(muebles: Mueble[], colocados: Colocado[]): Set<string> {
  const res = new Set<string>();
  const info = colocados.flatMap((c) => {
    const m = muebles.find((x) => x.id === c.mueble);
    return m ? [{ c, caja: caja(m, c), piezas: piezasPlano(m, c) }] : [];
  });
  for (const a of info) {
    for (const o of PLANO.obstaculos) {
      if (solapan(a.caja, o) && a.piezas.some((p) => solapan(p.poly, o))) {
        res.add(a.c.id);
        break;
      }
    }
  }
  for (let i = 0; i < info.length; i++) {
    for (let j = i + 1; j < info.length; j++) {
      const a = info[i];
      const b = info[j];
      if (!solapan(a.caja, b.caja)) continue;
      const choca = a.piezas.some((p) =>
        b.piezas.some((q) => p.z0 < q.z1 - 0.5 && q.z0 < p.z1 - 0.5 && solapan(p.poly, q.poly)),
      );
      if (choca) {
        res.add(a.c.id);
        res.add(b.c.id);
      }
    }
  }
  return res;
}

export interface Cota {
  o: V;
  f: V;
  d: number;
}

/** Direcciones locales de los 4 lados: +x, +y, -x, -y */
export const DIRS = [v(1, 0), v(0, 1), v(-1, 0), v(0, -1)];

/**
 * Distancia libre desde cada lado del mueble (+x, +y, -x, -y locales) hasta el obstáculo más cercano.
 * Los puntos de partida que caen dentro de un obstáculo se ignoran.
 */
export function cotasLibres(
  cx: number,
  cy: number,
  hw: number,
  hd: number,
  rot: number,
  polys: Poly[],
  max = 2500,
): (Cota | null)[] {
  const c = v(cx, cy);
  return DIRS.map((dl, k) => {
    const horizontal = k % 2 === 0;
    const sobre = horizontal ? hw : hd;
    const ancho = horizontal ? hd : hw;
    const tang = horizontal ? v(0, 1) : v(1, 0);
    const d = rotar(dl, rot);
    let cota: Cota | null = null;
    for (const s of [-0.97, 0, 0.97]) {
      const o = suma(c, rotar(suma(escalar(dl, sobre), escalar(tang, ancho * s)), rot));
      if (polys.some((p) => puntoEnPoly(o, p))) continue;
      const t = rayo(o, d, polys);
      if (t <= max && (!cota || t < cota.d)) cota = { o, f: suma(o, escalar(d, t)), d: t };
    }
    return cota;
  });
}

/** Desplazamiento mínimo para sacar el polígono A del B (null si no se solapan). Ambos convexos. */
export function separar(A: Poly, B: Poly): V | null {
  let mejor: V | null = null;
  let min = Infinity;
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      const n = v(a.y - b.y, b.x - a.x);
      const l = largo(n);
      if (l < 1e-9) continue;
      const eje = escalar(n, 1 / l);
      const [a0, a1] = proyectar(A, eje);
      const [b0, b1] = proyectar(B, eje);
      const avanzar = b1 - a0;
      const retroceder = a1 - b0;
      if (avanzar <= 0.01 || retroceder <= 0.01) return null;
      if (avanzar < min) {
        min = avanzar;
        mejor = escalar(eje, avanzar);
      }
      if (retroceder < min) {
        min = retroceder;
        mejor = escalar(eje, -retroceder);
      }
    }
  }
  return mejor;
}
