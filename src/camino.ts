import { puntoEnPoly, v, type Poly, type V } from './geom';

/**
 * Búsqueda de camino para el paseo "tocando el suelo": una rejilla de celdas de 10 cm que marca por
 * dónde cabe una persona (un círculo de radio `radio`) y un Dijkstra sobre ella. El camino resultante
 * se suaviza uniendo puntos que se ven en línea recta.
 */
export class Rejilla {
  readonly paso: number;
  readonly x0: number;
  readonly y0: number;
  readonly nx: number;
  readonly ny: number;
  private libre: Uint8Array;

  constructor(caja: { x0: number; y0: number; x1: number; y1: number }, margen: number, paso = 10) {
    this.paso = paso;
    this.x0 = caja.x0 - margen;
    this.y0 = caja.y0 - margen;
    this.nx = Math.ceil((caja.x1 - caja.x0 + 2 * margen) / paso);
    this.ny = Math.ceil((caja.y1 - caja.y0 + 2 * margen) / paso);
    this.libre = new Uint8Array(this.nx * this.ny).fill(1);
  }

  /** Marca como ocupadas las celdas donde un círculo de radio `radio` tocaría alguno de los polígonos */
  bloquear(polys: Poly[], radio: number) {
    const r2 = radio * radio;
    for (const poly of polys) {
      const xs = poly.map((q) => q.x);
      const ys = poly.map((q) => q.y);
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - radio - this.x0) / this.paso));
      const i1 = Math.min(this.nx - 1, Math.ceil((Math.max(...xs) + radio - this.x0) / this.paso));
      const j0 = Math.max(0, Math.floor((Math.min(...ys) - radio - this.y0) / this.paso));
      const j1 = Math.min(this.ny - 1, Math.ceil((Math.max(...ys) + radio - this.y0) / this.paso));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * this.nx + i;
          if (!this.libre[k]) continue;
          const c = this.centro(i, j);
          if (puntoEnPoly(c, poly) || dist2APoly(c, poly) < r2) this.libre[k] = 0;
        }
      }
    }
  }

  centro(i: number, j: number): V {
    return v(this.x0 + (i + 0.5) * this.paso, this.y0 + (j + 0.5) * this.paso);
  }

  celda(p: V): [number, number] {
    return [
      Math.min(this.nx - 1, Math.max(0, Math.floor((p.x - this.x0) / this.paso))),
      Math.min(this.ny - 1, Math.max(0, Math.floor((p.y - this.y0) / this.paso))),
    ];
  }

  esLibre(i: number, j: number) {
    return i >= 0 && j >= 0 && i < this.nx && j < this.ny && this.libre[j * this.nx + i] === 1;
  }

  /** ¿Se puede ir en línea recta de a a b sin pasar por celdas ocupadas? */
  seVe(a: V, b: V) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(d / (this.paso * 0.4)));
    for (let s = 0; s <= n; s++) {
      const x = a.x + ((b.x - a.x) * s) / n;
      const y = a.y + ((b.y - a.y) * s) / n;
      const i = Math.floor((x - this.x0) / this.paso);
      const j = Math.floor((y - this.y0) / this.paso);
      if (!this.esLibre(i, j)) return false; // fuera de la rejilla cuenta como ocupado
    }
    return true;
  }

  /** Celda libre más cercana a p (búsqueda en anillos) */
  libreCercana(p: V): [number, number] | null {
    const [ci, cj] = this.celda(p);
    if (this.esLibre(ci, cj)) return [ci, cj];
    for (let r = 1; r < 40; r++) {
      let mejor: [number, number] | null = null;
      let md = Infinity;
      for (let j = cj - r; j <= cj + r; j++)
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !this.esLibre(i, j)) continue;
          const c = this.centro(i, j);
          const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
          if (d < md) {
            md = d;
            mejor = [i, j];
          }
        }
      if (mejor) return mejor;
    }
    return null;
  }

  /**
   * Camino de `desde` a `hasta`. Si `hasta` no es alcanzable (dentro de un mueble, fuera de la casa…),
   * va al punto alcanzable más cercano. Devuelve los puntos por los que pasar (sin el de salida).
   */
  camino(desde: V, hasta: V): V[] | null {
    // un destino fuera de la rejilla se acerca a su borde
    hasta = v(
      Math.min(this.x0 + (this.nx - 1) * this.paso, Math.max(this.x0 + this.paso, hasta.x)),
      Math.min(this.y0 + (this.ny - 1) * this.paso, Math.max(this.y0 + this.paso, hasta.y)),
    );
    const ini = this.libreCercana(desde);
    if (!ini) return null;
    const N = this.nx * this.ny;
    // precisión doble: con Float32 el redondeo hace que una celda se "mejore" sin fin
    const coste = new Float64Array(N).fill(Infinity);
    const padre = new Int32Array(N).fill(-1);
    const k0 = ini[1] * this.nx + ini[0];
    coste[k0] = 0;
    const cola = new Monticulo();
    cola.meter(k0, 0);
    const [ti, tj] = this.celda(hasta);
    const kDestino = tj * this.nx + ti;
    let mejor = k0;
    let mejorD = Infinity;
    const vecinos = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];
    while (cola.tam) {
      const [k, c] = cola.sacar();
      if (c > coste[k]) continue;
      const i = k % this.nx;
      const j = (k - i) / this.nx;
      const cc = this.centro(i, j);
      const d = (cc.x - hasta.x) ** 2 + (cc.y - hasta.y) ** 2;
      if (d < mejorD) {
        mejorD = d;
        mejor = k;
      }
      if (k === kDestino) break;
      for (const [di, dj, w] of vecinos) {
        const ni = i + di;
        const nj = j + dj;
        if (!this.esLibre(ni, nj)) continue;
        // sin cortar esquinas en diagonal
        if (di && dj && (!this.esLibre(i + di, j) || !this.esLibre(i, j + dj))) continue;
        const nk = nj * this.nx + ni;
        const nc = c + w;
        if (nc < coste[nk]) {
          coste[nk] = nc;
          padre[nk] = k;
          cola.meter(nk, nc);
        }
      }
    }
    // reconstruir y suavizar
    const celdas: V[] = [];
    for (let k = mejor; k !== -1; k = padre[k]) {
      const i = k % this.nx;
      celdas.push(this.centro(i, (k - i) / this.nx));
    }
    celdas.reverse();
    const finalExacto = mejor === kDestino && this.seVe(celdas[celdas.length - 1], hasta);
    const pts = [desde, ...celdas.slice(1), ...(finalExacto ? [hasta] : [])];
    if (pts.length < 2) return [];
    const ruta: V[] = [];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.seVe(pts[a], pts[b])) b--;
      ruta.push(pts[b]);
      a = b;
    }
    return ruta;
  }
}

function dist2APoly(p: V, poly: Poly) {
  let m = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const l2 = abx * abx + aby * aby;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2)) : 0;
    const dx = p.x - (a.x + abx * t);
    const dy = p.y - (a.y + aby * t);
    m = Math.min(m, dx * dx + dy * dy);
  }
  return m;
}

/** Montículo binario mínimo de pares (clave, prioridad) */
class Monticulo {
  private k: number[] = [];
  private p: number[] = [];
  get tam() {
    return this.k.length;
  }
  meter(k: number, p: number) {
    this.k.push(k);
    this.p.push(p);
    let i = this.k.length - 1;
    while (i > 0) {
      const pa = (i - 1) >> 1;
      if (this.p[pa] <= this.p[i]) break;
      this.cambiar(i, pa);
      i = pa;
    }
  }
  sacar(): [number, number] {
    const r: [number, number] = [this.k[0], this.p[0]];
    const ul = this.k.length - 1;
    this.cambiar(0, ul);
    this.k.pop();
    this.p.pop();
    let i = 0;
    for (;;) {
      const a = 2 * i + 1;
      const b = a + 1;
      let m = i;
      if (a < this.k.length && this.p[a] < this.p[m]) m = a;
      if (b < this.k.length && this.p[b] < this.p[m]) m = b;
      if (m === i) break;
      this.cambiar(i, m);
      i = m;
    }
    return r;
  }
  private cambiar(a: number, b: number) {
    [this.k[a], this.k[b]] = [this.k[b], this.k[a]];
    [this.p[a], this.p[b]] = [this.p[b], this.p[a]];
  }
}
