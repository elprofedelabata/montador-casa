import '@fontsource/architects-daughter/400.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { $, type Contexto, type Modo, type ModoUI } from './comun';
import { crearConstruir, type ModoConstruir } from './construir';
import { crearMontar } from './montar';
import { store } from './store';
import { crearVer } from './ver';

registerSW({ immediate: true });

// En móvil/tablet solo se habilita el visor
const movil = matchMedia('(hover: none) and (pointer: coarse)').matches;
document.documentElement.classList.toggle('movil', movil);

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <span class="marca">montador·casa</span>
    <nav class="modos">
      <button data-modo="montar" title="Colocar los muebles en el plano">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="1"/><path d="M3.5 12h7M13.5 3.5v6.5M13.5 14v6.5M10.5 12v3"/></svg>
        <span>Montar</span>
      </button>
      <button data-modo="construir" title="Diseñar muebles">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="12.5" width="8" height="8" rx="1"/><rect x="12.5" y="12.5" width="8" height="8" rx="1"/><rect x="8" y="3.5" width="8" height="8" rx="1"/></svg>
        <span>Construir</span>
      </button>
      <button data-modo="ver" title="Ver la casa en 3D">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>
        <span>Ver</span>
      </button>
    </nav>
  </header>
  <main></main>`;
const main = $(app, 'main');

let construir: ModoConstruir | undefined;
const creados: Partial<Record<Modo, ModoUI>> = {};
let actual: Modo | null = null;

const ctx: Contexto = {
  irA,
  editarMueble(id) {
    irA('construir');
    construir?.editar(id);
  },
  nuevoMueble() {
    irA('construir');
    construir?.nuevo();
  },
};

function crear(m: Modo): ModoUI {
  if (m === 'montar') return crearMontar(ctx);
  if (m === 'construir') return (construir = crearConstruir(ctx));
  return crearVer(movil);
}

function irA(m: Modo) {
  if (movil) m = 'ver';
  if (m === actual) return;
  if (actual) {
    creados[actual]!.desactivar();
    creados[actual]!.el.classList.remove('activo');
  }
  let ui = creados[m];
  if (!ui) {
    ui = creados[m] = crear(m);
    main.append(ui.el);
  }
  ui.el.classList.add('activo');
  ui.activar();
  actual = m;
  app.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => b.classList.toggle('activo', b.dataset.modo === m));
  history.replaceState(null, '', '#' + m);
}

app.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) =>
  b.addEventListener('click', () => irA(b.dataset.modo as Modo)),
);

// ----- Deshacer / rehacer (solo con el teclado) y teclado de cada modo -----

addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('input, textarea, select')) return;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (ctrl && k === 'z') {
    e.preventDefault();
    if (e.shiftKey) store.rehacer();
    else store.deshacer();
  } else if (ctrl && k === 'y') {
    e.preventDefault();
    store.rehacer();
  } else if (actual) creados[actual]?.teclado?.(e);
});

const inicial = location.hash.slice(1) as Modo;
irA(['montar', 'construir', 'ver'].includes(inicial) ? inicial : 'montar');
