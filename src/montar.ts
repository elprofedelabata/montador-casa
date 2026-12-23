import rough from 'roughjs';
import { $, C, MANO, crearEl, fmt, semilla, type Contexto, type ModoUI } from './comun';
import {
  DIRS,
  PLANO,
  areaPoly,
  centroide,
  caja,
  choques,
  cotasLibres,
  largo,
  obb,
  separar,
  dist,
  distSeg,
  escalar,
  huella,
  normalizarGrados,
  piezasPlano,
  puntoEnPoly,
  resta,
  rotar,
  suma,
  v,
  type Poly,
  type V,
} from './geom';
import { store, uid, type Colocado, type Mueble } from './store';

type Arrastre =
  | { tipo: 'mover'; id: string; dx: number; dy: number; sx: number; sy: number; clave: string; movido: boolean }
  | { tipo: 'girar'; id: string; clave: string }
  | { tipo: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { tipo: 'medir' }
  /** dedo apoyado con la herramienta de superficie: si no se mueve es un punto; si se mueve, desplaza */
  | { tipo: 'toque'; sx: number; sy: number; ox: number; oy: number; movido: boolean };

type Herramienta = 'mover' | 'estancia' | 'medir' | 'superficie';

const FANTASMA = '__fantasma';

/**
 * El plano. Con `soloLectura` (visitas) es de consulta: se puede desplazar, ampliar, ver la
 * información de las estancias y medir, pero no hay bandeja ni forma de tocar los muebles.
 */
export function crearMontar(ctx: Contexto, soloLectura = false): ModoUI {
  const el = crearEl(`
    <section class="modo montar">
      <div class="lienzo">
        <canvas></canvas>
        <div class="flotante seleccion" hidden>
          <b class="s-nombre"></b><span class="s-dim"></span>
          <label class="s-giro">Giro <input class="s-rot" type="number" step="15"> °</label>
          <button class="s-girar" title="Girar 90° (R)">↻ 90°</button>
          <button class="s-dup" title="Duplicar (Ctrl+D)">Duplicar</button>
          <button class="s-quitar" title="Quitar del plano (Supr)">Quitar</button>
        </div>
        <div class="flotante herramientas">
          <button class="b-estancia icono" title="Información de una estancia (E)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 15.5v-12h13v6" /><path d="M3.5 15.5h6" stroke-dasharray="2 2.2"/><path d="M11.5 11.5v9.2l2.6-2.4 1.9 3.9 2-1-1.9-3.8 3.6-.3z" fill="currentColor" stroke-width="1.2"/></svg></button>
          <button class="b-medir icono" title="Medir distancia (M)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M3 8v8M21 8v8M7 9.5 4.5 12 7 14.5M17 9.5l2.5 2.5-2.5 2.5"/></svg></button>
          <button class="b-area icono" title="Medir superficie (S)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5 14 4l6 6.5-3.5 9.5L5 18z"/><path d="M8 18.3 15.6 6.2M5.2 13.6 11.5 4.9M12.3 19.1l5.3-8.5" stroke-width="1" opacity=".6"/></svg></button>
          <button class="b-encuadrar icono" title="Ver toda la casa (F)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="M9 10.5 12 8l3 2.5V16H9z" stroke-width="1.3"/></svg></button>
        </div>
        <div class="ayuda"></div>
        <div class="ficha-estancia" hidden></div>
      </div>
      <div class="bandeja"></div>
    </section>`);
  const lienzo = $<HTMLDivElement>(el, '.lienzo');
  const canvas = $<HTMLCanvasElement>(el, 'canvas');
  const bandeja = $<HTMLDivElement>(el, '.bandeja');
  const panelSel = $<HTMLDivElement>(el, '.seleccion');
  const inRot = $<HTMLInputElement>(el, '.s-rot');
  const bMedir = $<HTMLButtonElement>(el, '.b-medir');
  const bArea = $<HTMLButtonElement>(el, '.b-area');
  const bEstancia = $<HTMLButtonElement>(el, '.b-estancia');
  const fichaEst = $<HTMLDivElement>(el, '.ficha-estancia');
  const ayuda = $<HTMLDivElement>(el, '.ayuda');
  const g = canvas.getContext('2d')!;
  const rc = rough.canvas(canvas);
  const capa = document.createElement('canvas');
  const gc = capa.getContext('2d')!;
  const rcc = rough.canvas(capa);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let escala = 1;
  let ox = 0;
  let oy = 0;
  let encuadrado = false;
  let activo = false;
  let sel: string | null = null;
  let herramienta: Herramienta = 'mover';
  let medida: { a: V; b: V } | null = null;
  /** superficie que se está midiendo: puntos del polígono, si ya está cerrado y, si es una estancia, su nombre */
  let area: { pts: V[]; cerrada: boolean; nombre?: string; etiqueta?: V } | null = null;
  let cursorMundo: V | null = null;
  /** herramienta de información: estancia fijada al pulsar y estancia bajo el ratón */
  let estFija: number | null = null;
  let estHover: number | null = null;
  let arr: Arrastre | null = null;
  let fantasma: Colocado | null = null;
  let espacio = false;
  let pendiente = false;
  /** el último gesto ha sido con el dedo: más margen para acertar y otros textos de ayuda */
  let tactil = matchMedia('(pointer: coarse)').matches;
  const dedos = new Map<number, V>();
  let pinza: { d: number; centro: V; escala: number } | null = null;
  let ultimoToque = { t: 0, p: v(0, 0) };
  bandeja.hidden = soloLectura;

  const pedir = () => {
    if (!pendiente) {
      pendiente = true;
      requestAnimationFrame(dibujar);
    }
  };
  const aMundo = (sx: number, sy: number) => v((sx - ox) / escala, (sy - oy) / escala);
  const aPant = (p: V) => v(p.x * escala + ox, p.y * escala + oy);
  const pts = (poly: Poly): [number, number][] => poly.map((q) => {
    const s = aPant(q);
    return [s.x, s.y];
  });
  const colocado = (id: string | null) => store.datos.colocados.find((c) => c.id === id);

  function encuadrar() {
    const k = PLANO.caja;
    const w = k.x1 - k.x0;
    const h = k.y1 - k.y0;
    // margen extra arriba para los paneles flotantes
    escala = Math.min((W - Math.min(80, W * 0.07)) / w, (H - 110) / h);
    ox = (W - w * escala) / 2 - k.x0 * escala;
    oy = 60 + (H - 90 - h * escala) / 2 - k.y0 * escala;
    pedir();
  }

  new ResizeObserver(() => {
    // al girar el móvil cambia el ancho: se vuelve a encuadrar
    if (tactil && W && lienzo.clientWidth && lienzo.clientWidth !== W) encuadrado = false;
    W = lienzo.clientWidth;
    H = lienzo.clientHeight;
    if (!W || !H) return;
    dpr = devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    if (!encuadrado) {
      encuadrado = true;
      encuadrar();
    }
    pedir();
  }).observe(lienzo);

  // ---------- Obstáculos ----------

  function obstaculosSin(id: string): Poly[] {
    const otros = store.datos.colocados.flatMap((c) => {
      if (c.id === id) return [];
      const m = store.mueble(c.mueble);
      return m ? [caja(m, c)] : [];
    });
    return [...PLANO.obstaculos, ...otros];
  }

  /** Posición final al soltar en (x, y): el imán pega el mueble a paredes y muebles cercanos. */
  function conIman(c: Colocado, x: number, y: number, sinIman: boolean): V {
    let pos = v(x, y);
    const m = store.mueble(c.mueble);
    if (!m || sinIman) return pos;
    const h = huella(m);
    const lim = 10 / escala;
    // 1) si se ha soltado montado en una pared, sacarlo por el camino más corto
    const limSacar = Math.max(lim, 50);
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      let movido = false;
      for (const o of PLANO.obstaculos) {
        const s = separar(obb(pos.x, pos.y, h.an / 2, h.fo / 2, c.rot), o);
        if (s && largo(s) < limSacar) {
          pos = suma(pos, s);
          movido = true;
        }
      }
      if (!movido) break;
    }
    // 2) pegarlo a la pared o mueble más cercano si está a menos de 10 px
    const cs = cotasLibres(pos.x, pos.y, h.an / 2, h.fo / 2, c.rot, obstaculosSin(c.id));
    for (const [i, j] of [[0, 2], [1, 3]]) {
      const a = cs[i];
      const b = cs[j];
      const k = a && (!b || a.d <= b.d) ? i : j;
      const ck = cs[k];
      if (ck && ck.d > 0.01 && ck.d < lim) pos = suma(pos, escalar(rotar(DIRS[k], c.rot), ck.d));
    }
    return pos;
  }

  function imanPunto(p: V, ortoDesde?: V): V {
    const lim = (tactil ? 18 : 10) / escala;
    let mejor: V | null = null;
    let md = lim;
    const esquinas = [
      ...PLANO.esquinas,
      ...store.datos.colocados.flatMap((c) => {
        const m = store.mueble(c.mueble);
        return m ? caja(m, c) : [];
      }),
    ];
    for (const q of esquinas) {
      const d = dist(p, q);
      if (d < md) {
        md = d;
        mejor = q;
      }
    }
    if (mejor) return mejor;
    if (ortoDesde) {
      const d = resta(p, ortoDesde);
      return Math.abs(d.x) > Math.abs(d.y) ? v(p.x, ortoDesde.y) : v(ortoDesde.x, p.y);
    }
    return p;
  }

  // ---------- Dibujo ----------

  let claveCapa = '';
  function pintarCapa() {
    const k = [escala, ox, oy, W, H, dpr].join('|');
    if (k === claveCapa) return;
    claveCapa = k;
    capa.width = W * dpr;
    capa.height = H * dpr;
    gc.setTransform(dpr, 0, 0, dpr, 0, 0);

    // rejilla de 1 m
    const paso = 100 * escala;
    if (paso >= 14) {
      gc.strokeStyle = 'rgba(0,0,0,0.05)';
      gc.lineWidth = 1;
      gc.beginPath();
      for (let x = ((ox % paso) + paso) % paso; x < W; x += paso) {
        gc.moveTo(Math.round(x) + 0.5, 0);
        gc.lineTo(Math.round(x) + 0.5, H);
      }
      for (let y = ((oy % paso) + paso) % paso; y < H; y += paso) {
        gc.moveTo(0, Math.round(y) + 0.5);
        gc.lineTo(W, Math.round(y) + 0.5);
      }
      gc.stroke();
    }

    // nombres de estancias
    gc.font = `${Math.max(12, Math.min(26, escala * 40))}px ${MANO}`;
    gc.fillStyle = '#b3ada2';
    gc.textAlign = 'center';
    gc.textBaseline = 'middle';
    for (const e of PLANO.estancias) {
      const p = aPant(e.etiqueta);
      // en estancias estrechas y alargadas en vertical (pasillos), el nombre va girado
      const xs = e.poly.map((q) => q.x);
      const ys = e.poly.map((q) => q.y);
      const ancho = (Math.max(...xs) - Math.min(...xs)) * escala;
      const alto = (Math.max(...ys) - Math.min(...ys)) * escala;
      const tw = gc.measureText(e.nombre).width;
      const girar = tw > ancho * 0.9 && alto > ancho;
      // si ni girado cabe, se reduce la letra
      const sitio = (girar ? alto : ancho) * 0.9;
      const k = tw > sitio ? Math.max(0.45, sitio / tw) : 1;
      gc.save();
      gc.translate(p.x, p.y);
      if (girar) gc.rotate(-Math.PI / 2);
      gc.scale(k, k);
      gc.fillText(e.nombre, 0, 0);
      gc.restore();
    }

    // muros
    const grueso = Math.max(0.8, Math.min(1.8, escala * 3));
    PLANO.muros.forEach((poly, i) =>
      rcc.polygon(pts(poly), {
        seed: 11 + i,
        roughness: 0.9,
        bowing: 0.5,
        stroke: C.tinta,
        strokeWidth: grueso,
        fill: C.tinta,
        fillStyle: 'hachure',
        hachureGap: 4.5,
        hachureAngle: -41,
        fillWeight: 0.6,
      }),
    );

    // ventanas
    PLANO.ventanas.forEach((w, i) => {
      rcc.polygon(pts(w.poly), { seed: 300 + i, roughness: 0.5, stroke: C.tinta, strokeWidth: 0.9 });
      const a = aPant(w.a);
      const b = aPant(w.b);
      rcc.line(a.x, a.y, b.x, b.y, { seed: 400 + i, roughness: 0.4, stroke: C.tinta, strokeWidth: 0.9 });
    });

    // armarios empotrados: rectángulo con aspa
    PLANO.armarios.forEach((w, i) => {
      const q = pts(w.poly);
      rcc.polygon(q, {
        seed: 700 + i,
        roughness: 0.6,
        stroke: C.tinta,
        strokeWidth: 1.2,
        fill: '#e6d8bf',
        fillStyle: 'solid',
      });
      const o = { seed: 800 + i, roughness: 0.5, stroke: C.suave, strokeWidth: 0.8 };
      rcc.line(q[0][0], q[0][1], q[2][0], q[2][1], o);
      rcc.line(q[1][0], q[1][1], q[3][0], q[3][1], o);
    });

    // puertas: hoja + arco de apertura
    PLANO.puertas.forEach((d, i) => {
      const b = aPant(d.bisagra);
      const h = aPant(d.hoja);
      const c = aPant(d.cierre);
      rcc.line(b.x, b.y, h.x, h.y, { seed: 500 + i, roughness: 0.5, stroke: C.tinta, strokeWidth: 1.2 });
      const r = dist(b, h);
      const a1 = Math.atan2(h.y - b.y, h.x - b.x);
      const a2 = Math.atan2(c.y - b.y, c.x - b.x);
      const dif = (((a2 - a1) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const [ini, fin] = dif <= Math.PI ? [a1, a1 + dif] : [a2, a2 + 2 * Math.PI - dif];
      rcc.arc(b.x, b.y, 2 * r, 2 * r, ini, fin, false, {
        seed: 600 + i,
        roughness: 0.4,
        stroke: C.suave,
        strokeWidth: 0.8,
      });
    });
  }

  function dibujar() {
    pendiente = false;
    if (!activo || !W) return;
    pintarCapa();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(capa, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const d = store.datos;
    const lista = fantasma ? [...d.colocados, fantasma] : d.colocados;
    const choc = choques(d.muebles, lista);
    for (const c of lista) pintarMueble(c, choc.has(c.id), c === fantasma);

    const cs = colocado(sel);
    if (cs) pintarSeleccion(cs);
    else sel = null;
    if (fantasma) pintarCotas(fantasma);
    if (medida) pintarMedida();
    if (area) pintarArea();
    pintarEstancia();
    actualizarPanel();
  }

  function pintarMueble(c: Colocado, choca: boolean, esFantasma: boolean) {
    const m = store.mueble(c.mueble);
    if (!m) return;
    const s = semilla(c.id === FANTASMA ? m.id : c.id);
    const piezas = piezasPlano(m, c)
      .map((p, i) => ({ ...p, i }))
      .sort((a, b) => a.z1 - b.z1 || a.i - b.i);
    g.save();
    if (esFantasma) g.globalAlpha = 0.6;
    for (const p of piezas) {
      rc.polygon(pts(p.poly), {
        seed: s + p.i,
        roughness: 0.6,
        bowing: 0.4,
        stroke: choca ? C.rojo : C.tinta,
        strokeWidth: 1.1,
        fill: choca ? C.rojoClaro : m.color,
        fillStyle: 'solid',
      });
    }
    // nombre, si cabe
    const sp = caja(m, c).map(aPant);
    const bw = Math.max(...sp.map((q) => q.x)) - Math.min(...sp.map((q) => q.x));
    const bh = Math.max(...sp.map((q) => q.y)) - Math.min(...sp.map((q) => q.y));
    g.font = `13px ${MANO}`;
    const tw = g.measureText(m.nombre).width;
    if (tw < bw - 10 && bh > 20) {
      const ctr = aPant(v(c.x, c.y));
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.strokeText(m.nombre, ctr.x, ctr.y);
      g.fillStyle = C.tinta;
      g.fillText(m.nombre, ctr.x, ctr.y);
    }
    g.restore();
  }

  function asa(c: Colocado, m: Mueble) {
    const h = huella(m);
    const arriba = aPant(suma(v(c.x, c.y), rotar(v(0, -h.fo / 2), c.rot)));
    return { arriba, asa: suma(arriba, escalar(rotar(v(0, -1), c.rot), 24)) };
  }

  function pintarSeleccion(c: Colocado) {
    const m = store.mueble(c.mueble);
    if (!m) return;
    const poly = caja(m, c).map(aPant);
    g.save();
    g.strokeStyle = C.acento;
    g.lineWidth = 1.2;
    g.setLineDash([5, 4]);
    g.beginPath();
    poly.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.stroke();
    g.setLineDash([]);
    const { arriba, asa: a } = asa(c, m);
    g.beginPath();
    g.moveTo(arriba.x, arriba.y);
    g.lineTo(a.x, a.y);
    g.stroke();
    g.beginPath();
    g.arc(a.x, a.y, 6, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.stroke();
    g.restore();
    pintarCotas(c);
  }

  function pintarCotas(c: Colocado) {
    const m = store.mueble(c.mueble);
    if (!m) return;
    const h = huella(m);
    for (const k of cotasLibres(c.x, c.y, h.an / 2, h.fo / 2, c.rot, obstaculosSin(c.id)))
      if (k && k.d >= 0.5) cota(aPant(k.o), aPant(k.f), fmt(k.d), C.acento);
  }

  function cota(a: V, b: V, texto: string, color: string) {
    const l = dist(a, b);
    g.save();
    g.strokeStyle = color;
    g.lineWidth = 1;
    if (l > 2) {
      const t = escalar(rotar(escalar(resta(b, a), 1 / l), 90), 4);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      for (const q of [a, b]) {
        g.moveTo(q.x - t.x, q.y - t.y);
        g.lineTo(q.x + t.x, q.y + t.y);
      }
      g.stroke();
    }
    const mid = escalar(suma(a, b), 0.5);
    g.font = '600 11px system-ui, sans-serif';
    const w = g.measureText(texto).width + 10;
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(mid.x - w / 2, mid.y - 9, w, 18, 9);
    g.fill();
    g.stroke();
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(texto, mid.x, mid.y + 0.5);
    g.restore();
  }

  function pintarMedida() {
    if (!medida) return;
    const a = aPant(medida.a);
    const b = aPant(medida.b);
    g.save();
    g.fillStyle = C.tinta;
    for (const q of [a, b]) {
      g.beginPath();
      g.arc(q.x, q.y, 3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    cota(a, b, fmt(dist(medida.a, medida.b)), C.tinta);
  }

  function pintarArea() {
    if (!area) return;
    const abierta = !area.cerrada;
    const pts = abierta && cursorMundo ? [...area.pts, cursorMundo] : area.pts;
    const sp = pts.map(aPant);
    g.save();
    g.beginPath();
    sp.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    if (sp.length >= 3) {
      g.closePath();
      g.fillStyle = 'rgba(47,111,222,0.12)';
      g.fill();
    }
    g.strokeStyle = C.acento;
    g.lineWidth = 1.5;
    g.setLineDash(abierta ? [6, 4] : []);
    g.stroke();
    g.setLineDash([]);
    if (abierta) {
      area.pts.forEach((q, i) => {
        const s = aPant(q);
        g.beginPath();
        g.arc(s.x, s.y, i === 0 && area!.pts.length >= 3 ? 5.5 : 3.5, 0, Math.PI * 2);
        g.fillStyle = '#fff';
        g.fill();
        g.stroke();
      });
    }
    if (pts.length >= 3) {
      const m2 = (areaPoly(pts) / 10000).toFixed(2).replace('.', ',');
      const texto = (area.nombre ? area.nombre + ' · ' : '') + m2 + ' m²';
      const c = aPant(area.etiqueta ?? centroide(pts));
      g.font = '600 13px system-ui, sans-serif';
      const w = g.measureText(texto).width + 14;
      g.fillStyle = '#fff';
      g.beginPath();
      g.roundRect(c.x - w / 2, c.y - 11, w, 22, 11);
      g.fill();
      g.stroke();
      g.fillStyle = C.acento;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(texto, c.x, c.y + 0.5);
    }
    g.restore();
  }

  function clicArea(p: V, e: MouseEvent) {
    if (!area || area.cerrada) {
      area = { pts: [imanPunto(p)], cerrada: false };
      cursorMundo = null;
      pedir();
      return;
    }
    const ult = area.pts[area.pts.length - 1];
    const primero = aPant(area.pts[0]);
    if (area.pts.length >= 3 && dist(primero, v(e.offsetX, e.offsetY)) < (tactil ? 24 : 10)) {
      cerrarArea();
      return;
    }
    const q = imanPunto(p, e.shiftKey ? ult : undefined);
    if (dist(q, ult) > 0.5) area.pts.push(q);
    pedir();
  }

  function cerrarArea() {
    if (!area || area.pts.length < 3) return;
    area.cerrada = true;
    cursorMundo = null;
    pedir();
  }

  canvas.addEventListener('dblclick', (e) => {
    // con el dedo, el doble toque se detecta aparte (no todos los navegadores lanzan dblclick)
    if (herramienta === 'superficie' && !tactil) dobleClicArea(e);
  });

  function dobleClicArea(e: MouseEvent) {
    if (area && !area.cerrada && area.pts.length >= 3) {
      cerrarArea();
      return;
    }
    // doble clic sin polígono a medias: se mide la estancia que hay debajo
    const p = aMundo(e.offsetX, e.offsetY);
    const est = PLANO.estancias.find((s) => puntoEnPoly(p, s.poly));
    area = est ? { pts: est.poly, cerrada: true, nombre: est.nombre, etiqueta: est.etiqueta } : null;
    pedir();
  }

  // ---------- Información de estancias ----------

  const m2 = (cm2: number) => (cm2 / 10000).toFixed(2).replace('.', ',') + ' m²';

  /** Cuenta los huecos (puertas, ventanas, armarios) cuyo punto de referencia está en el borde de la estancia */
  function enBorde(poly: Poly, puntos: V[]) {
    let n = 0;
    for (const c of puntos) {
      for (let i = 0; i < poly.length; i++) {
        if (distSeg(c, poly[i], poly[(i + 1) % poly.length]) <= 10) {
          n++;
          break;
        }
      }
    }
    return n;
  }

  function infoEstancia(i: number): [string, string][] {
    const e = PLANO.estancias[i];
    const xs = e.poly.map((q) => q.x);
    const ys = e.poly.map((q) => q.y);
    let perimetro = 0;
    e.poly.forEach((q, k) => (perimetro += dist(q, e.poly[(k + 1) % e.poly.length])));
    const filas: [string, string][] = [
      ['Superficie', m2(areaPoly(e.poly))],
      ['Medidas', `${Math.round(Math.max(...xs) - Math.min(...xs))} × ${Math.round(Math.max(...ys) - Math.min(...ys))} cm`],
      ['Perímetro', (perimetro / 100).toFixed(2).replace('.', ',') + ' m'],
    ];
    // las puertas de dos hojas comparten hueco: se cuentan una vez
    const puertas = enBorde(e.poly, [...new Set(PLANO.puertas.map((d) => d.poly))].map(centroide));
    const ventanas = enBorde(e.poly, PLANO.ventanas.map((w) => centroide(w.poly)));
    // los armarios, por el centro de su frente (el resto queda dentro del muro)
    const armarios = enBorde(e.poly, PLANO.armarios.map((w) => escalar(suma(w.a, w.b), 0.5)));
    if (puertas) filas.push(['Puertas', String(puertas)]);
    if (ventanas) filas.push(['Ventanas', String(ventanas)]);
    if (armarios) filas.push(['Armarios empotrados', String(armarios)]);
    // muebles cuyo centro cae dentro de la estancia
    const dentro = store.datos.colocados.flatMap((c) => {
      const m = store.mueble(c.mueble);
      return m && puntoEnPoly(v(c.x, c.y), e.poly) ? [huella(m)] : [];
    });
    if (dentro.length) {
      const ocupado = dentro.reduce((s, h) => s + h.an * h.fo, 0);
      const pct = Math.round((ocupado / areaPoly(e.poly)) * 100);
      filas.push(['Muebles', `${dentro.length} · ocupan ${m2(ocupado)} (${pct} %)`]);
    }
    return filas;
  }

  function contornoEstancia(i: number, fija: boolean) {
    const sp = PLANO.estancias[i].poly.map(aPant);
    g.save();
    g.beginPath();
    sp.forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.fillStyle = fija ? 'rgba(47,111,222,0.12)' : 'rgba(47,111,222,0.07)';
    g.fill();
    g.strokeStyle = C.acento;
    g.lineWidth = fija ? 2 : 1.5;
    if (!fija) g.setLineDash([6, 4]);
    g.stroke();
    g.restore();
    return sp;
  }

  function pintarEstancia() {
    if (herramienta !== 'estancia') {
      fichaEst.hidden = true;
      return;
    }
    let sp: V[] | null = null;
    if (estFija !== null) sp = contornoEstancia(estFija, true);
    if (estHover !== null && estHover !== estFija) sp = contornoEstancia(estHover, false);
    // la ficha es la de la estancia bajo el ratón o, si no hay, la de la fijada
    const i = estHover ?? estFija;
    if (i === null || !sp) {
      fichaEst.hidden = true;
      return;
    }

    fichaEst.replaceChildren();
    const titulo = document.createElement('div');
    titulo.className = 'fe-nombre';
    titulo.textContent = PLANO.estancias[i].nombre;
    const dl = document.createElement('dl');
    for (const [k, val] of infoEstancia(i)) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = val;
      dl.append(dt, dd);
    }
    fichaEst.append(titulo, dl);
    fichaEst.hidden = false;
    colocarFicha(sp);
  }

  /** Coloca la ficha junto a la estancia, por fuera de ella: a la derecha, izquierda, abajo o arriba */
  function colocarFicha(sp: V[]) {
    const w = fichaEst.offsetWidth;
    const h = fichaEst.offsetHeight;
    const xs = sp.map((q) => q.x);
    const ys = sp.map((q) => q.y);
    const b = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), d: Math.max(...ys) };
    const M = 12; // separación con la estancia
    const B = 8; // margen con el borde del plano
    const encajarX = (x: number) => Math.min(Math.max(B, x), W - w - B);
    const encajarY = (y: number) => Math.min(Math.max(B, y), H - h - B);
    const cy = (b.t + b.d) / 2 - h / 2;
    const cx = (b.l + b.r) / 2 - w / 2;
    const opciones = [
      { x: b.r + M, y: encajarY(cy), sitio: W - B - (b.r + M) - w },
      { x: b.l - M - w, y: encajarY(cy), sitio: b.l - M - w - B },
      { x: encajarX(cx), y: b.d + M, sitio: H - B - (b.d + M) - h },
      { x: encajarX(cx), y: b.t - M - h, sitio: b.t - M - h - B },
    ];
    // la primera que quepa entera; si ninguna cabe, la que tenga más sitio
    const o = opciones.find((k) => k.sitio >= 0) ?? opciones.reduce((a, k) => (k.sitio > a.sitio ? k : a));
    fichaEst.style.left = `${encajarX(o.x)}px`;
    fichaEst.style.top = `${encajarY(o.y)}px`;
  }

  // ---------- Panel de selección ----------

  function actualizarPanel() {
    const c = colocado(sel);
    const m = c && store.mueble(c.mueble);
    panelSel.hidden = !m;
    if (!c || !m) return;
    const h = huella(m);
    $(panelSel, '.s-nombre').textContent = m.nombre;
    $(panelSel, '.s-dim').textContent = `${Math.round(h.an)} × ${Math.round(h.fo)} × ${Math.round(h.al)} cm`;
    if (document.activeElement !== inRot) inRot.value = String(Math.round(c.rot * 10) / 10);
  }

  function girar(grados: number, clave = '') {
    const id = sel;
    if (!id) return;
    store.cambiar((d) => {
      const c = d.colocados.find((x) => x.id === id);
      if (c) c.rot = normalizarGrados(c.rot + grados);
    }, clave);
  }

  function duplicar() {
    const c = colocado(sel);
    if (!c) return;
    const nuevo = { ...c, id: uid(), x: c.x + 20, y: c.y + 20 };
    store.cambiar((d) => {
      d.colocados.push(nuevo);
    });
    sel = nuevo.id;
    pedir();
  }

  function quitar() {
    const id = sel;
    if (!id) return;
    sel = null;
    store.cambiar((d) => {
      d.colocados = d.colocados.filter((c) => c.id !== id);
    });
  }

  const AYUDAS: Record<Herramienta, string> = {
    mover: 'Rueda: zoom · arrastra el fondo para desplazar · R: girar · Alt: sin imán',
    estancia: 'Clic en una estancia para ver su información · Esc: salir',
    medir: 'Arrastra entre dos puntos para medir · Mayús: en horizontal o vertical · Esc: salir',
    superficie:
      'Clic: añadir punto · doble clic o clic en el primero: cerrar · doble clic en una estancia: su superficie · Retroceso: quitar punto · Esc: salir',
  };

  const AYUDAS_TACTIL: Record<Herramienta, string> = {
    mover: 'Pellizca para ampliar · arrastra para desplazar',
    estancia: 'Toca una estancia para ver su información',
    medir: 'Arrastra entre dos puntos para medir · con dos dedos: ampliar y desplazar',
    superficie: 'Toca para poner puntos y el primero para cerrar · doble toque en una estancia: su superficie',
  };
  function ponerAyuda() {
    ayuda.textContent = tactil
      ? AYUDAS_TACTIL[herramienta]
      : soloLectura && herramienta === 'mover'
        ? 'Rueda: zoom · arrastra para desplazar'
        : AYUDAS[herramienta];
  }

  /** Activa una herramienta; si ya estaba activa, vuelve a mover muebles */
  function ponerHerramienta(h: Herramienta) {
    herramienta = herramienta === h ? 'mover' : h;
    medida = null;
    area = null;
    estFija = null;
    estHover = null;
    if (herramienta !== 'mover') sel = null;
    bEstancia.classList.toggle('on', herramienta === 'estancia');
    bMedir.classList.toggle('on', herramienta === 'medir');
    bArea.classList.toggle('on', herramienta === 'superficie');
    canvas.style.cursor = herramienta === 'mover' ? '' : herramienta === 'estancia' ? 'pointer' : 'crosshair';
    ponerAyuda();
    pedir();
  }
  ponerAyuda();

  inRot.addEventListener('change', () => {
    const val = parseFloat(inRot.value);
    const id = sel;
    if (!isFinite(val) || !id) return;
    store.cambiar((d) => {
      const c = d.colocados.find((x) => x.id === id);
      if (c) c.rot = normalizarGrados(val);
    });
  });
  $(el, '.s-girar').addEventListener('click', () => girar(90));
  $(el, '.s-dup').addEventListener('click', duplicar);
  $(el, '.s-quitar').addEventListener('click', quitar);
  bEstancia.addEventListener('click', () => ponerHerramienta('estancia'));
  bMedir.addEventListener('click', () => ponerHerramienta('medir'));
  bArea.addEventListener('click', () => ponerHerramienta('superficie'));
  $(el, '.b-encuadrar').addEventListener('click', encuadrar);

  // ---------- Ratón sobre el plano ----------

  function golpe(p: V): Colocado | undefined {
    if (soloLectura) return;
    const lista = store.datos.colocados;
    for (let i = lista.length - 1; i >= 0; i--) {
      const m = store.mueble(lista[i].mueble);
      if (m && puntoEnPoly(p, caja(m, lista[i]))) return lista[i];
    }
  }

  function sobreAsa(sx: number, sy: number) {
    const c = colocado(sel);
    const m = c && store.mueble(c.mueble);
    return !!(c && m && dist(asa(c, m).asa, v(sx, sy)) < 10);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerleave', () => {
    if (estHover !== null) {
      estHover = null;
      pedir();
    }
  });

  /** Dos dedos: el punto del plano que queda entre ellos los sigue, y la separación marca el zoom */
  function moverPinza() {
    const [a, b] = [...dedos.values()];
    if (!pinza || !b) return;
    const c = escalar(suma(a, b), 0.5);
    escala = Math.max(0.05, Math.min(20, (pinza.escala * dist(a, b)) / pinza.d));
    ox = c.x - pinza.centro.x * escala;
    oy = c.y - pinza.centro.y * escala;
    pedir();
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = aMundo(e.offsetX, e.offsetY);
    if (tactil !== (e.pointerType === 'touch')) {
      tactil = !tactil;
      ponerAyuda();
    }
    if (tactil) {
      dedos.set(e.pointerId, v(e.offsetX, e.offsetY));
      if (dedos.size === 2) {
        // el segundo dedo convierte el gesto en zoom y anula lo que empezó el primero
        if (arr?.tipo === 'medir') medida = null;
        arr = null;
        const [a, b] = [...dedos.values()];
        const c = escalar(suma(a, b), 0.5);
        pinza = { d: Math.max(1, dist(a, b)), centro: aMundo(c.x, c.y), escala };
        pedir();
      }
      if (dedos.size > 1) return;
    }
    if (e.button === 1 || e.button === 2 || espacio) {
      arr = { tipo: 'pan', sx: e.offsetX, sy: e.offsetY, ox, oy };
      return;
    }
    if (herramienta === 'medir') {
      const a = imanPunto(p);
      medida = { a, b: a };
      arr = { tipo: 'medir' };
      pedir();
      return;
    }
    if (herramienta === 'superficie') {
      if (tactil) arr = { tipo: 'toque', sx: e.offsetX, sy: e.offsetY, ox, oy, movido: false };
      else clicArea(p, e);
      return;
    }
    if (herramienta === 'estancia') {
      const i = PLANO.estancias.findIndex((s) => puntoEnPoly(p, s.poly));
      estFija = i >= 0 ? i : null;
      estHover = estFija;
      arr = { tipo: 'pan', sx: e.offsetX, sy: e.offsetY, ox, oy }; // arrastrar sigue desplazando
      pedir();
      return;
    }
    if (sobreAsa(e.offsetX, e.offsetY) && sel) {
      arr = { tipo: 'girar', id: sel, clave: 'girar-' + uid() };
      return;
    }
    const hit = golpe(p);
    if (hit) {
      sel = hit.id;
      arr = {
        tipo: 'mover',
        id: hit.id,
        dx: p.x - hit.x,
        dy: p.y - hit.y,
        sx: e.offsetX,
        sy: e.offsetY,
        clave: 'mover-' + uid(),
        movido: false,
      };
    } else {
      sel = null;
      arr = { tipo: 'pan', sx: e.offsetX, sy: e.offsetY, ox, oy };
    }
    pedir();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (dedos.has(e.pointerId)) dedos.set(e.pointerId, v(e.offsetX, e.offsetY));
    if (pinza) {
      moverPinza();
      return;
    }
    const p = aMundo(e.offsetX, e.offsetY);
    if (!arr) {
      if (e.pointerType === 'touch') return; // con el dedo no hay «pasar por encima»
      if (herramienta === 'mover') {
        canvas.style.cursor = sobreAsa(e.offsetX, e.offsetY) ? 'alias' : golpe(p) ? 'move' : '';
      } else if (herramienta === 'estancia') {
        const i = PLANO.estancias.findIndex((s) => puntoEnPoly(p, s.poly));
        const nuevo = i >= 0 ? i : null;
        if (nuevo !== estHover) {
          estHover = nuevo;
          pedir();
        }
      } else if (herramienta === 'superficie' && area && !area.cerrada) {
        cursorMundo = imanPunto(p, e.shiftKey ? area.pts[area.pts.length - 1] : undefined);
        pedir();
      }
      return;
    }
    switch (arr.tipo) {
      case 'pan':
        ox = arr.ox + e.offsetX - arr.sx;
        oy = arr.oy + e.offsetY - arr.sy;
        pedir();
        break;
      case 'toque':
        if (!arr.movido && Math.hypot(e.offsetX - arr.sx, e.offsetY - arr.sy) < 8) return;
        arr.movido = true;
        ox = arr.ox + e.offsetX - arr.sx;
        oy = arr.oy + e.offsetY - arr.sy;
        pedir();
        break;
      case 'medir':
        if (medida) medida.b = imanPunto(p, e.shiftKey ? medida.a : undefined);
        pedir();
        break;
      case 'mover': {
        const a = arr;
        if (!a.movido && Math.hypot(e.offsetX - a.sx, e.offsetY - a.sy) < 3) return;
        a.movido = true;
        const c = colocado(a.id);
        if (!c) return;
        const q = conIman(c, p.x - a.dx, p.y - a.dy, e.altKey);
        store.cambiar((d) => {
          const x = d.colocados.find((k) => k.id === a.id);
          if (x) {
            x.x = Math.round(q.x * 10) / 10;
            x.y = Math.round(q.y * 10) / 10;
          }
        }, a.clave);
        break;
      }
      case 'girar': {
        const a = arr;
        const c = colocado(a.id);
        if (!c) return;
        let ang = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90;
        if (!e.shiftKey) ang = Math.round(ang / 15) * 15;
        store.cambiar((d) => {
          const x = d.colocados.find((k) => k.id === a.id);
          if (x) x.rot = normalizarGrados(ang);
        }, a.clave);
        break;
      }
    }
  });

  const soltar = (e: PointerEvent) => {
    dedos.delete(e.pointerId);
    if (dedos.size < 2) pinza = null;
    const a = arr;
    arr = null;
    if (a?.tipo !== 'toque' || a.movido || e.type !== 'pointerup') return;
    const aqui = v(e.offsetX, e.offsetY);
    if (e.timeStamp - ultimoToque.t < 350 && dist(aqui, ultimoToque.p) < 25) {
      ultimoToque.t = 0;
      dobleClicArea(e);
    } else {
      ultimoToque = { t: e.timeStamp, p: aqui };
      clicArea(aMundo(aqui.x, aqui.y), e);
    }
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const f = Math.exp(-e.deltaY * 0.0015);
      const nueva = Math.max(0.05, Math.min(20, escala * f));
      const p = aMundo(e.offsetX, e.offsetY);
      escala = nueva;
      ox = e.offsetX - p.x * escala;
      oy = e.offsetY - p.y * escala;
      pedir();
    },
    { passive: false },
  );

  // ---------- Bandeja de muebles ----------

  let claveBandeja = '';
  function pintarBandeja() {
    if (soloLectura) return;
    const d = store.datos;
    const k = JSON.stringify([d.muebles, d.colocados.map((c) => c.mueble)]);
    if (k === claveBandeja) return;
    claveBandeja = k;
    bandeja.replaceChildren();
    for (const m of d.muebles) {
      const n = d.colocados.filter((c) => c.mueble === m.id).length;
      const h = huella(m);
      const ficha = crearEl(`
        <div class="ficha" title="Arrastra al plano · doble clic para editar">
          <canvas width="176" height="120"></canvas>
          <div class="f-nombre"></div>
          <div class="f-dim"></div>
          <div class="f-num" title="Colocados en el plano"></div>
        </div>`);
      $(ficha, '.f-nombre').textContent = m.nombre;
      $(ficha, '.f-dim').textContent = `${Math.round(h.an)}×${Math.round(h.fo)}×${Math.round(h.al)}`;
      $(ficha, '.f-num').textContent = n ? `×${n}` : '';
      miniatura($(ficha, 'canvas'), m);
      ficha.addEventListener('pointerdown', (e) => arrastrarDesdeBandeja(e, ficha, m));
      ficha.addEventListener('dblclick', () => ctx.editarMueble(m.id));
      bandeja.append(ficha);
    }
    const nueva = crearEl(`<button class="ficha nueva">+ Nuevo mueble</button>`);
    nueva.addEventListener('click', () => ctx.nuevoMueble());
    bandeja.append(nueva);
  }

  function miniatura(cv: HTMLCanvasElement, m: Mueble) {
    const h = huella(m);
    const mg = 10;
    const k = Math.min((cv.width - 2 * mg) / h.an, (cv.height - 2 * mg) / h.fo);
    const r = rough.canvas(cv);
    const piezas = [...m.piezas].sort((a, b) => a.z + a.al - (b.z + b.al));
    const x0 = cv.width / 2 - (h.an * k) / 2;
    const y0 = cv.height / 2 - (h.fo * k) / 2;
    piezas.forEach((p, i) => {
      const x = x0 + (p.x - h.x0) * k;
      const y = y0 + (p.y - h.y0) * k;
      const o = { seed: semilla(m.id) + i, roughness: 0.6, stroke: C.tinta, strokeWidth: 1.6, fill: m.color, fillStyle: 'solid' };
      if (p.tipo === 'cilindro') r.ellipse(x + (p.an * k) / 2, y + (p.fo * k) / 2, p.an * k, p.fo * k, o);
      else r.rectangle(x, y, p.an * k, p.fo * k, o);
    });
  }

  function arrastrarDesdeBandeja(e: PointerEvent, ficha: HTMLElement, m: Mueble) {
    if (e.button !== 0) return;
    e.preventDefault();
    ficha.setPointerCapture(e.pointerId);
    const mover = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const dentro = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      if (!dentro) {
        if (fantasma) {
          fantasma = null;
          pedir();
        }
        return;
      }
      const p = aMundo(ev.clientX - r.left, ev.clientY - r.top);
      const base: Colocado = fantasma ?? { id: FANTASMA, mueble: m.id, x: p.x, y: p.y, rot: 0 };
      const q = conIman(base, p.x, p.y, ev.altKey);
      fantasma = { ...base, x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 };
      pedir();
    };
    const fin = () => {
      ficha.removeEventListener('pointermove', mover);
      ficha.removeEventListener('pointerup', fin);
      ficha.removeEventListener('pointercancel', fin);
      if (fantasma) {
        const nuevo = { ...fantasma, id: uid() };
        fantasma = null;
        store.cambiar((d) => {
          d.colocados.push(nuevo);
        });
        sel = nuevo.id;
        if (herramienta !== 'mover') ponerHerramienta(herramienta);
      }
      pedir();
    };
    ficha.addEventListener('pointermove', mover);
    ficha.addEventListener('pointerup', fin);
    ficha.addEventListener('pointercancel', fin);
  }

  store.on(() => {
    if (!activo) return;
    pintarBandeja();
    pedir();
  });

  document.fonts?.load(`16px ${MANO}`).then(() => {
    claveCapa = '';
    pedir();
  });

  return {
    el,
    activar() {
      activo = true;
      pintarBandeja();
      pedir();
    },
    desactivar() {
      activo = false;
      espacio = false;
    },
    teclado(e) {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === ' ') {
        espacio = true;
        e.preventDefault();
        const off = (ev: KeyboardEvent) => {
          if (ev.key === ' ') {
            espacio = false;
            removeEventListener('keyup', off);
          }
        };
        addEventListener('keyup', off);
      } else if (e.key === 'Escape') {
        sel = null;
        if (herramienta === 'superficie' && area && !area.cerrada) area = null;
        else if (herramienta !== 'mover') ponerHerramienta(herramienta);
      } else if (herramienta === 'superficie' && area && !area.cerrada && e.key === 'Backspace') {
        area.pts.pop();
        if (!area.pts.length) area = null;
      } else if (herramienta === 'superficie' && area && e.key === 'Enter') cerrarArea();
      else if (k === 'm' && !ctrl) ponerHerramienta('medir');
      else if (k === 's' && !ctrl) ponerHerramienta('superficie');
      else if (k === 'e' && !ctrl) ponerHerramienta('estancia');
      else if (k === 'f' && !ctrl) encuadrar();
      else if (!sel) return;
      else if (e.key === 'Delete' || e.key === 'Backspace') quitar();
      else if (k === 'r' && !ctrl) girar(e.shiftKey ? -90 : 90);
      else if (k === 'd' && ctrl) {
        e.preventDefault();
        duplicar();
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const paso = e.shiftKey ? 10 : 1;
        const dd = { ArrowLeft: v(-paso, 0), ArrowRight: v(paso, 0), ArrowUp: v(0, -paso), ArrowDown: v(0, paso) }[e.key];
        const id = sel;
        if (dd)
          store.cambiar((d) => {
            const c = d.colocados.find((x) => x.id === id);
            if (c) {
              c.x += dd.x;
              c.y += dd.y;
            }
          }, 'flechas-' + id);
      }
      pedir();
    },
  };
}

