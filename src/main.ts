import '@fontsource/architects-daughter/400.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { $, type Contexto, type Modo, type ModoUI } from './comun';
import { crearConstruir, type ModoConstruir } from './construir';
import { crearMontar } from './montar';
import { store } from './store';
import { alCambiarEstado, iniciarSync, ponerToken, token, traer, type EstadoSync } from './sync';
import { crearVer } from './ver';

registerSW({ immediate: true });

// En móvil/tablet no se edita
const movil = matchMedia('(hover: none) and (pointer: coarse)').matches;
document.documentElement.classList.toggle('movil', movil);
// Sin token de GitHub la app es solo de visita, también en el ordenador: quien abre el enlace
// ve la casa en 3D y el plano, con sus herramientas de medir, pero no puede cambiar nada.
const visita = movil || !token();
document.documentElement.classList.toggle('visita', visita);

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <span class="marca">montador·casa</span>
    <nav class="modos">
      <button data-modo="montar" title="${visita ? 'Ver el plano y medir' : 'Colocar los muebles en el plano'}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="1"/><path d="M3.5 12h7M13.5 3.5v6.5M13.5 14v6.5M10.5 12v3"/></svg>
        <span>${visita ? 'Plano' : 'Montar'}</span>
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
    <button class="nube" aria-label="Sincronización con GitHub"></button>
  </header>
  <main></main>
  <dialog class="dlg-sync">
    <form method="dialog">
      <h3>Sincronizar con GitHub</h3>
      <p>Los muebles y su colocación se guardan en el repositorio del proyecto, y el móvil (o cualquier otro equipo) los lee desde ahí.</p>
      <p>Para <b>editar y guardar</b> desde este equipo hace falta un token de GitHub con permiso de escritura en el repositorio. Sin él, la app es solo de visita.</p>
      <ol>
        <li>Abre <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">crear un token (fine-grained)</a>.</li>
        <li>En <i>Repository access</i>, elige <i>Only select repositories</i> → <b>montador-casa</b>.</li>
        <li>En <i>Permissions → Repository permissions</i>, pon <i>Contents</i> en <b>Read and write</b>.</li>
        <li>Créalo, cópialo y pégalo aquí.</li>
      </ol>
      <input class="i-token" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false">
      <p class="nota">El token se queda solo en este navegador y solo se envía a GitHub.</p>
      <div class="botones">
        <button value="quitar" class="b-quitar">Desconectar</button>
        <span></span>
        <button value="cancelar">Cancelar</button>
        <button value="guardar" class="principal">Guardar</button>
      </div>
    </form>
  </dialog>`;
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
  if (m === 'montar') return crearMontar(ctx, visita);
  if (m === 'construir') return (construir = crearConstruir(ctx));
  return crearVer(movil);
}

function irA(m: Modo) {
  if (visita && m === 'construir') m = 'ver';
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
  if (visita && ctrl && (k === 'z' || k === 'y')) return; // nada que deshacer
  if (ctrl && k === 'z') {
    e.preventDefault();
    if (e.shiftKey) store.rehacer();
    else store.deshacer();
  } else if (ctrl && k === 'y') {
    e.preventDefault();
    store.rehacer();
  } else if (actual) creados[actual]?.teclado?.(e);
});

// ----- Sincronización con GitHub -----

const NUBE = 'M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.9 9.2 4.7 4.7 0 0 0 7 18.5z';
const MARCAS: Record<EstadoSync, string> = {
  'sin-token': 'M4 4l16 16',
  cargando: 'M12 11v5M9.8 13.8 12 16l2.2-2.2',
  'al-dia': 'M9.5 14.2l1.8 1.8 3.4-3.6',
  pendiente: 'M12 16.5v-5M9.8 13.7 12 11.5l2.2 2.2',
  subiendo: 'M12 16.5v-5M9.8 13.7 12 11.5l2.2 2.2',
  error: 'M12 11.3v3M12 16.6v.01',
  'solo-lectura': 'M9.5 14.2l1.8 1.8 3.4-3.6',
};
const TEXTOS: Record<EstadoSync, string> = {
  'sin-token': 'Sin guardar en GitHub: pulsa para conectar',
  cargando: 'Buscando cambios en GitHub…',
  'al-dia': 'Guardado en GitHub',
  pendiente: 'Cambios pendientes de guardar en GitHub…',
  subiendo: 'Guardando en GitHub…',
  error: 'Error al sincronizar',
  'solo-lectura': movil
    ? 'Datos cargados desde GitHub (pulsa para actualizar)'
    : 'Modo visita: pulsa para editar con tu token de GitHub',
};
const nube = $<HTMLButtonElement>(app, '.nube');
alCambiarEstado((e, detalle) => {
  nube.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${NUBE}"/><path d="${MARCAS[e]}"/></svg>`;
  nube.title = TEXTOS[e] + (detalle ? `: ${detalle}` : '');
  nube.dataset.estado = e;
});
const dlg = $<HTMLDialogElement>(app, '.dlg-sync');
const inToken = $<HTMLInputElement>(app, '.i-token');
nube.addEventListener('click', () => {
  if (movil) {
    void traer(true);
    return;
  }
  inToken.value = '';
  inToken.placeholder = token() ? 'Ya hay un token guardado (pega otro para cambiarlo)' : 'github_pat_…';
  $<HTMLButtonElement>(app, '.b-quitar').hidden = !token();
  dlg.showModal();
});
dlg.addEventListener('close', () => {
  if (dlg.returnValue === 'guardar' && inToken.value.trim()) ponerToken(inToken.value);
  else if (dlg.returnValue === 'quitar') ponerToken('');
  else return;
  inToken.value = '';
  // con o sin token cambia el modo (edición o visita): se recarga para empezar limpio
  location.reload();
});
// ----- Arranque: primero los datos, luego la app -----

const DURACION_MINIMA_CARGA = 2500; // ms

async function arrancar() {
  const primeraCarga = iniciarSync(visita);
  const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await Promise.all([
    // si GitHub tarda o no hay conexión, se arranca igualmente con lo que haya en este navegador
    Promise.race([primeraCarga, esperar(8000)]),
    // la pantalla de carga se ve al menos 2,5 s desde que se abre la página
    esperar(DURACION_MINIMA_CARGA - performance.now()),
  ]);
  await document.fonts?.ready;
  const inicial = location.hash.slice(1) as Modo;
  irA(['montar', 'construir', 'ver'].includes(inicial) ? inicial : visita ? 'ver' : 'montar');
  // se deja pintar la app un momento antes de quitar la pantalla de carga
  setTimeout(() => {
    const carga = document.getElementById('carga');
    carga?.classList.add('fuera');
    setTimeout(() => carga?.remove(), 400);
  }, 60);
}
void arrancar();
