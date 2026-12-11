export type Tipo = 'caja' | 'cilindro';

/** Pieza de un mueble. x, y: esquina en planta; z: altura desde el suelo; an/fo/al: ancho (x), fondo (y), alto (z). */
export interface Pieza {
  id: string;
  tipo: Tipo;
  x: number;
  y: number;
  z: number;
  an: number;
  fo: number;
  al: number;
}

export interface Mueble {
  id: string;
  nombre: string;
  color: string;
  piezas: Pieza[];
}

/** Un mueble colocado en el plano: x, y es el centro de su huella; rot en grados. */
export interface Colocado {
  id: string;
  mueble: string;
  x: number;
  y: number;
  rot: number;
}

export interface Proyecto {
  version: 1;
  muebles: Mueble[];
  colocados: Colocado[];
  /** momento del último cambio (ms); sirve para saber qué copia es más reciente al sincronizar */
  actualizado?: number;
}

/** De dónde viene un cambio: hecho aquí o traído de la copia guardada en GitHub */
export type Origen = 'local' | 'remoto';

export const uid = () => Math.random().toString(36).slice(2, 10);

const CLAVE = 'montador-casa/v1';

function pz(tipo: Tipo, x: number, y: number, z: number, an: number, fo: number, al: number): Pieza {
  return { id: uid(), tipo, x, y, z, an, fo, al };
}

function patas(an: number, fo: number, alto: number, g = 5, m = 3): Pieza[] {
  return [
    pz('caja', m, m, 0, g, g, alto),
    pz('caja', an - m - g, m, 0, g, g, alto),
    pz('caja', m, fo - m - g, 0, g, g, alto),
    pz('caja', an - m - g, fo - m - g, 0, g, g, alto),
  ];
}

function ejemplo(): Proyecto {
  const m = (nombre: string, color: string, piezas: Pieza[]): Mueble => ({ id: uid(), nombre, color, piezas });
  return {
    version: 1,
    colocados: [],
    muebles: [
      m('Sofá', '#8fa8c8', [
        pz('caja', 0, 0, 0, 210, 90, 42),
        pz('caja', 0, 0, 42, 210, 20, 40),
        pz('caja', 0, 20, 42, 18, 70, 22),
        pz('caja', 192, 20, 42, 18, 70, 22),
      ]),
      m('Cama 150', '#c9b48f', [
        pz('caja', 0, 0, 0, 150, 6, 110),
        pz('caja', 0, 6, 0, 150, 190, 30),
        pz('caja', 0, 6, 30, 150, 190, 22),
      ]),
      m('Mesa comedor', '#b08d6a', [pz('caja', 0, 0, 72, 160, 90, 3), ...patas(160, 90, 72, 6)]),
      m('Silla', '#b08d6a', [pz('caja', 0, 0, 44, 44, 44, 4), pz('caja', 0, 0, 48, 44, 4, 40), ...patas(44, 44, 44, 4, 2)]),
      m('Mesa redonda', '#e0c78a', [
        pz('cilindro', 0, 0, 72, 90, 90, 3),
        pz('cilindro', 40, 40, 3, 10, 10, 69),
        pz('cilindro', 25, 25, 0, 40, 40, 3),
      ]),
      m('Armario', '#d8d2c4', [pz('caja', 0, 0, 0, 120, 60, 220)]),
      m('Escritorio', '#a8c49a', [
        pz('caja', 0, 0, 72, 120, 60, 3),
        pz('caja', 0, 0, 0, 3, 60, 72),
        pz('caja', 117, 0, 0, 3, 60, 72),
      ]),
      m('Nevera', '#e8e8e8', [pz('caja', 0, 0, 0, 60, 65, 185)]),
    ],
  };
}

export function esProyecto(d: unknown): d is Proyecto {
  const p = d as Proyecto;
  return !!p && p.version === 1 && Array.isArray(p.muebles) && Array.isArray(p.colocados);
}

class Store {
  datos: Proyecto;
  private atras: string[] = [];
  private adelante: string[] = [];
  private ultimaClave = '';
  private ultimaVez = 0;
  private oyentes = new Set<(origen: Origen) => void>();
  private temporizador = 0;

  constructor() {
    let d: unknown = null;
    try {
      d = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    } catch {
      /* datos corruptos: se empieza de cero */
    }
    this.datos = esProyecto(d) ? d : ejemplo();
    addEventListener('pagehide', () => this.guardar());
  }

  on(f: (origen: Origen) => void) {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  }

  /**
   * Aplica un cambio. Los cambios seguidos con la misma `clave` (p. ej. un arrastre o
   * escribir en un campo) se agrupan en un solo paso de deshacer.
   */
  cambiar(f: (d: Proyecto) => void, clave = '') {
    const ahora = Date.now();
    if (!clave || clave !== this.ultimaClave || ahora - this.ultimaVez > 1500) {
      this.atras.push(JSON.stringify(this.datos));
      if (this.atras.length > 150) this.atras.shift();
      this.adelante.length = 0;
    }
    this.ultimaClave = clave;
    this.ultimaVez = ahora;
    f(this.datos);
    this.avisar();
  }

  deshacer() {
    const prev = this.atras.pop();
    if (!prev) return;
    this.adelante.push(JSON.stringify(this.datos));
    this.datos = JSON.parse(prev);
    this.ultimaClave = '';
    this.avisar();
  }

  rehacer() {
    const sig = this.adelante.pop();
    if (!sig) return;
    this.atras.push(JSON.stringify(this.datos));
    this.datos = JSON.parse(sig);
    this.ultimaClave = '';
    this.avisar();
  }

  reemplazar(p: Proyecto) {
    this.cambiar((d) => {
      d.muebles = p.muebles;
      d.colocados = p.colocados;
    });
  }

  /** Pone los datos traídos de la copia remota (sin tocar su fecha ni el historial de deshacer) */
  aplicarRemoto(p: Proyecto) {
    this.datos = { version: 1, muebles: p.muebles, colocados: p.colocados, actualizado: p.actualizado ?? 0 };
    this.atras.length = 0;
    this.adelante.length = 0;
    this.ultimaClave = '';
    this.avisar('remoto');
  }

  mueble(id: string): Mueble | undefined {
    return this.datos.muebles.find((m) => m.id === id);
  }

  private avisar(origen: Origen = 'local') {
    if (origen === 'local') this.datos.actualizado = Date.now();
    this.oyentes.forEach((f) => f(origen));
    clearTimeout(this.temporizador);
    this.temporizador = window.setTimeout(() => this.guardar(), 300);
  }

  private guardar() {
    localStorage.setItem(CLAVE, JSON.stringify(this.datos));
  }
}

export const store = new Store();
