import '@fontsource/architects-daughter/400.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { $, type Contexto, type Modo, type ModoUI } from './comun';
import { crearConstruir, type ModoConstruir } from './construir';
import { crearMontar } from './montar';
import { esProyecto, store } from './store';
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
      <button data-modo="montar">Montar</button>
      <button data-modo="construir">Construir</button>
      <button data-modo="ver">Ver</button>
    </nav>
    <div class="acciones">
      <button class="b-deshacer escritorio" title="Deshacer (Ctrl+Z)">↶</button>
      <button class="b-rehacer escritorio" title="Rehacer (Ctrl+Y)">↷</button>
      <button class="b-exportar escritorio" title="Descargar los muebles y su colocación en un archivo">Exportar</button>
      <button class="b-importar" title="Cargar un archivo exportado">Importar</button>
    </div>
  </header>
  <main></main>
  <input class="f-importar" type="file" accept=".json,application/json" hidden>`;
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

// ----- Deshacer / rehacer y teclado -----

$(app, '.b-deshacer').addEventListener('click', () => store.deshacer());
$(app, '.b-rehacer').addEventListener('click', () => store.rehacer());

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

// ----- Exportar / importar -----

$(app, '.b-exportar').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(store.datos, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `casa-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

const fImportar = $<HTMLInputElement>(app, '.f-importar');
$(app, '.b-importar').addEventListener('click', () => fImportar.click());
fImportar.addEventListener('change', async () => {
  const f = fImportar.files?.[0];
  fImportar.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!esProyecto(d)) throw new Error('formato');
    if (!movil && !confirm('Se sustituirán los muebles y su colocación actuales. ¿Continuar?')) return;
    store.reemplazar(d);
  } catch {
    alert('Ese archivo no es una exportación válida de montador·casa.');
  }
});

const inicial = location.hash.slice(1) as Modo;
irA(['montar', 'construir', 'ver'].includes(inicial) ? inicial : 'montar');
