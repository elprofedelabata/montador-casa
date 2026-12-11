import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { $, PALETA, crearEl, type Contexto, type ModoUI } from './comun';
import { huella } from './geom';
import { store, uid, type Mueble, type Pieza, type Tipo } from './store';
import { nuevaEscena, objetoMueble } from './tres';

export interface ModoConstruir extends ModoUI {
  editar(id: string): void;
  nuevo(): void;
}

const CAMPOS: [keyof Pieza, string][] = [
  ['x', 'X'],
  ['y', 'Y'],
  ['z', 'Z (altura)'],
  ['an', 'Ancho'],
  ['fo', 'Fondo'],
  ['al', 'Alto'],
];

export function crearConstruir(_ctx: Contexto): ModoConstruir {
  const el = crearEl(`
    <section class="modo construir">
      <aside class="lista">
        <div class="titulo">Muebles</div>
        <ul></ul>
        <button class="b-nuevo">+ Nuevo mueble</button>
      </aside>
      <div class="vista3d"><div class="medidas"></div></div>
      <aside class="props"></aside>
    </section>`);
  const ul = $<HTMLUListElement>(el, 'ul');
  const vista = $<HTMLDivElement>(el, '.vista3d');
  const props = $<HTMLElement>(el, '.props');
  const medidas = $<HTMLDivElement>(el, '.medidas');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(devicePixelRatio);
  vista.prepend(renderer.domElement);
  const escena = nuevaEscena();
  const camara = new THREE.PerspectiveCamera(40, 1, 1, 20000);
  const controles = new OrbitControls(camara, renderer.domElement);
  controles.maxPolarAngle = Math.PI / 2 - 0.02;

  let activo = false;
  let actual: string | null = null;
  let piezaSel: string | null = null;
  let propio = false;
  let grupo: THREE.Group | null = null;
  let rejilla: THREE.GridHelper | null = null;
  let tamRejilla = 0;

  const render = () => {
    if (activo) renderer.render(escena, camara);
  };
  controles.addEventListener('change', render);

  new ResizeObserver(() => {
    const w = vista.clientWidth;
    const h = vista.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    render();
  }).observe(vista);

  const mueble = (): Mueble | undefined => (actual ? store.mueble(actual) : undefined);

  function asegurarActual() {
    if (!mueble()) {
      actual = store.datos.muebles[0]?.id ?? null;
      piezaSel = null;
      encuadrar();
    }
    const m = mueble();
    if (m && piezaSel && !m.piezas.some((p) => p.id === piezaSel)) piezaSel = null;
  }

  function encuadrar() {
    const m = mueble();
    const h = m ? huella(m) : null;
    const R = h ? Math.max(h.an, h.fo, h.al, 40) : 100;
    const d = R * 2.2;
    controles.target.set(0, (h?.al ?? 50) / 2, 0);
    camara.position.set(d * 0.75, d * 0.65, d * 0.95);
    controles.update();
  }

  function pintar3d() {
    if (grupo) escena.remove(grupo);
    grupo = null;
    const m = mueble();
    const h = m ? huella(m) : null;
    if (m) {
      grupo = objetoMueble(m, piezaSel);
      escena.add(grupo);
    }
    const tam = Math.ceil(Math.max(h?.an ?? 100, h?.fo ?? 100) / 100) * 100 + 200;
    if (tam !== tamRejilla) {
      if (rejilla) escena.remove(rejilla);
      rejilla = new THREE.GridHelper(tam, tam / 10, 0xd3ccbf, 0xe8e3d9);
      escena.add(rejilla);
      tamRejilla = tam;
    }
    medidas.textContent = h ? `${Math.round(h.an)} × ${Math.round(h.fo)} × ${Math.round(h.al)} cm` : '';
    render();
  }

  function pintarLista() {
    ul.replaceChildren();
    for (const m of store.datos.muebles) {
      const h = huella(m);
      const li = crearEl(`<li><span class="l-nombre"></span><span class="l-dim"></span></li>`);
      li.classList.toggle('activo', m.id === actual);
      $(li, '.l-nombre').textContent = m.nombre;
      $(li, '.l-dim').textContent = `${Math.round(h.an)}×${Math.round(h.fo)}`;
      li.addEventListener('click', () => editar(m.id));
      ul.append(li);
    }
  }

  function pintarProps() {
    const m = mueble();
    props.replaceChildren();
    if (!m) {
      props.append(crearEl(`<p class="vacio">Crea un mueble para empezar.</p>`));
      return;
    }
    const cab = crearEl(`
      <div>
        <div class="titulo">Mueble</div>
        <label class="campo">Nombre <input class="p-nombre" type="text"></label>
        <label class="campo">Color <input class="p-color" type="color"></label>
        <div class="titulo">Piezas <span class="nota">medidas en cm</span></div>
      </div>`);
    $<HTMLInputElement>(cab, '.p-nombre').value = m.nombre;
    $<HTMLInputElement>(cab, '.p-color').value = m.color;
    props.append(cab);

    for (const p of m.piezas) {
      const fila = crearEl(`
        <div class="pieza" data-id="${p.id}">
          <div class="cab"><span>${p.tipo === 'caja' ? 'Caja' : 'Cilindro'}</span>
            <button data-acc="dup" title="Duplicar pieza">Duplicar</button>
            <button data-acc="del" title="Eliminar pieza">✕</button>
          </div>
          <div class="rejilla6">
            ${CAMPOS.map(([k, n]) => `<label>${n}<input type="number" step="1" data-k="${k}" value="${p[k]}"></label>`).join('')}
          </div>
        </div>`);
      fila.classList.toggle('sel', p.id === piezaSel);
      props.append(fila);
    }

    const pie = crearEl(`
      <div>
        <div class="botones">
          <button class="b-caja">+ Caja</button>
          <button class="b-cil">+ Cilindro</button>
        </div>
        <p class="nota">Las piezas nuevas se apoyan encima de la pieza seleccionada.</p>
        <div class="botones pie">
          <button class="b-dupm">Duplicar mueble</button>
          <button class="b-delm peligro">Eliminar mueble</button>
        </div>
      </div>`);
    props.append(pie);
  }

  function seleccionarPieza(id: string | null) {
    piezaSel = id;
    props.querySelectorAll<HTMLElement>('.pieza').forEach((f) => f.classList.toggle('sel', f.dataset.id === id));
    if (id) props.querySelector(`.pieza[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    pintar3d();
  }

  function cambiarMueble(f: (m: Mueble) => void, clave = '') {
    const id = actual;
    store.cambiar((d) => {
      const m = d.muebles.find((x) => x.id === id);
      if (m) f(m);
    }, clave);
  }

  function anadirPieza(tipo: Tipo) {
    const m = mueble();
    if (!m) return;
    const base = m.piezas.find((p) => p.id === piezaSel);
    const nueva: Pieza = base
      ? { id: uid(), tipo, x: base.x, y: base.y, z: base.z + base.al, an: base.an, fo: base.fo, al: 10 }
      : { id: uid(), tipo, x: 0, y: 0, z: 0, an: 50, fo: 50, al: 50 };
    cambiarMueble((x) => x.piezas.push(nueva));
    seleccionarPieza(nueva.id);
  }

  // ----- Eventos del panel -----

  props.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    propio = true;
    try {
      if (t.classList.contains('p-nombre')) cambiarMueble((m) => (m.nombre = t.value), 'nombre-' + actual);
      else if (t.classList.contains('p-color')) cambiarMueble((m) => (m.color = t.value), 'color-' + actual);
      else if (t.dataset.k) {
        const id = t.closest<HTMLElement>('.pieza')!.dataset.id!;
        const k = t.dataset.k as 'x' | 'y' | 'z' | 'an' | 'fo' | 'al';
        let val = parseFloat(t.value);
        if (!isFinite(val)) return;
        if (k === 'an' || k === 'fo' || k === 'al') val = Math.max(0.5, val);
        if (k === 'z') val = Math.max(0, val);
        cambiarMueble((m) => {
          const p = m.piezas.find((x) => x.id === id);
          if (p) p[k] = val;
        }, `pieza-${id}-${k}`);
      }
    } finally {
      propio = false;
    }
  });

  props.addEventListener('focusin', (e) => {
    const fila = (e.target as HTMLElement).closest<HTMLElement>('.pieza');
    if (fila && fila.dataset.id !== piezaSel) seleccionarPieza(fila.dataset.id!);
  });

  props.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const fila = t.closest<HTMLElement>('.pieza');
    const acc = t.closest<HTMLElement>('[data-acc]')?.dataset.acc;
    if (fila && acc === 'del') {
      const id = fila.dataset.id;
      cambiarMueble((m) => (m.piezas = m.piezas.filter((p) => p.id !== id)));
    } else if (fila && acc === 'dup') {
      const p = mueble()?.piezas.find((x) => x.id === fila.dataset.id);
      if (!p) return;
      const copia = { ...p, id: uid(), x: p.x + p.an };
      cambiarMueble((m) => m.piezas.push(copia));
      seleccionarPieza(copia.id);
    } else if (fila && t.tagName !== 'INPUT') {
      seleccionarPieza(fila.dataset.id!);
    } else if (t.closest('.b-caja')) anadirPieza('caja');
    else if (t.closest('.b-cil')) anadirPieza('cilindro');
    else if (t.closest('.b-dupm')) {
      const m = mueble();
      if (!m) return;
      const copia: Mueble = {
        ...structuredClone(m),
        id: uid(),
        nombre: m.nombre + ' (copia)',
      };
      copia.piezas.forEach((p) => (p.id = uid()));
      store.cambiar((d) => {
        d.muebles.push(copia);
      });
      editar(copia.id);
    } else if (t.closest('.b-delm')) {
      const m = mueble();
      if (!m) return;
      const n = store.datos.colocados.filter((c) => c.mueble === m.id).length;
      const aviso = n ? `\nTambién se quitará del plano (${n} ${n === 1 ? 'colocado' : 'colocados'}).` : '';
      if (!confirm(`¿Eliminar «${m.nombre}»?${aviso}`)) return;
      store.cambiar((d) => {
        d.muebles = d.muebles.filter((x) => x.id !== m.id);
        d.colocados = d.colocados.filter((c) => c.mueble !== m.id);
      });
    }
  });

  $(el, '.b-nuevo').addEventListener('click', () => nuevo());

  // ----- Clic en la vista 3D para elegir pieza -----
  let abajo = { x: 0, y: 0 };
  renderer.domElement.addEventListener('pointerdown', (e) => (abajo = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 4 || !grupo) return;
    const r = renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
      camara,
    );
    const hit = ray.intersectObjects(grupo.children, false)[0];
    seleccionarPieza((hit?.object.userData.pieza as string) ?? null);
  });

  store.on(() => {
    if (!activo) return;
    asegurarActual();
    pintar3d();
    pintarLista();
    if (!propio) pintarProps();
  });

  function editar(id: string) {
    actual = id;
    piezaSel = null;
    asegurarActual();
    encuadrar();
    if (activo) {
      pintarLista();
      pintarProps();
      pintar3d();
    }
  }

  function nuevo() {
    const id = uid();
    const usados = new Set(store.datos.muebles.map((m) => m.color));
    const color = PALETA.find((c) => !usados.has(c)) ?? PALETA[store.datos.muebles.length % PALETA.length];
    store.cambiar((d) => {
      d.muebles.push({
        id,
        nombre: 'Mueble nuevo',
        color,
        piezas: [{ id: uid(), tipo: 'caja', x: 0, y: 0, z: 0, an: 100, fo: 50, al: 75 }],
      });
    });
    editar(id);
    const nombre = props.querySelector<HTMLInputElement>('.p-nombre');
    nombre?.focus();
    nombre?.select();
  }

  return {
    el,
    editar,
    nuevo,
    activar() {
      activo = true;
      asegurarActual();
      pintarLista();
      pintarProps();
      pintar3d();
    },
    desactivar() {
      activo = false;
    },
    teclado(e) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && piezaSel) {
        const id = piezaSel;
        cambiarMueble((m) => (m.piezas = m.piezas.filter((p) => p.id !== id)));
      } else if (e.key === 'Escape') seleccionarPieza(null);
    },
  };
}
