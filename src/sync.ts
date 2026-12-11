import { esProyecto, store, type Proyecto } from './store';

/**
 * Sincronización de los muebles y su colocación a través del propio repositorio de GitHub.
 *
 * - Leer no necesita nada: el repositorio es público y se usa la API de GitHub (respuesta al
 *   momento, sin esperar a que se vuelva a publicar la web).
 * - Escribir necesita un token de GitHub con permiso de escritura en el contenido del repositorio.
 *   Se guarda solo en el navegador de este equipo y solo se envía a api.github.com.
 * - Gana la copia más reciente (campo `actualizado`). Los cambios de aquí se suben unos segundos
 *   después de dejar de tocar.
 */

const REPO = 'elprofedelabata/montador-casa';
const RUTA = 'datos/proyecto.json';
const RAMA = 'main';
const URL_API = `https://api.github.com/repos/${REPO}/contents/${RUTA}`;
const CLAVE_TOKEN = 'montador-casa/token-github';
const ESPERA_SUBIDA = 3000;

export type EstadoSync = 'sin-token' | 'cargando' | 'al-dia' | 'pendiente' | 'subiendo' | 'error' | 'solo-lectura';

let estado: EstadoSync = 'cargando';
let detalle = '';
let sha: string | null = null;
let temporizador = 0;
const oyentes = new Set<(e: EstadoSync, detalle: string) => void>();

export const token = () => localStorage.getItem(CLAVE_TOKEN) || '';

export function ponerToken(t: string) {
  if (t) localStorage.setItem(CLAVE_TOKEN, t.trim());
  else localStorage.removeItem(CLAVE_TOKEN);
}

export function alCambiarEstado(f: (e: EstadoSync, detalle: string) => void) {
  oyentes.add(f);
  f(estado, detalle);
}

function poner(e: EstadoSync, d = '') {
  estado = e;
  detalle = d;
  oyentes.forEach((f) => f(e, d));
}

const cabeceras = (conToken: boolean): HeadersInit => ({
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  ...(conToken && token() ? { Authorization: `Bearer ${token()}` } : {}),
});

function aBase64(texto: string) {
  const bytes = new TextEncoder().encode(texto);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function deBase64(b64: string) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Lee la copia de GitHub. `null` si aún no existe. */
async function leer(): Promise<Proyecto | null> {
  const r = await fetch(`${URL_API}?ref=${RAMA}`, { headers: cabeceras(true), cache: 'no-store' });
  if (r.status === 404) {
    sha = null;
    return null;
  }
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} al leer`);
  const j = await r.json();
  sha = j.sha;
  const d = JSON.parse(deBase64(j.content));
  if (!esProyecto(d)) throw new Error('La copia de GitHub no tiene el formato esperado');
  return d;
}

async function escribir(intento = 0): Promise<void> {
  const cuerpo = {
    message: 'Datos: muebles y colocación (guardado desde la app)',
    content: aBase64(JSON.stringify(store.datos, null, 2) + '\n'),
    branch: RAMA,
    ...(sha ? { sha } : {}),
  };
  const r = await fetch(URL_API, { method: 'PUT', headers: cabeceras(true), body: JSON.stringify(cuerpo) });
  if ((r.status === 409 || r.status === 422) && intento === 0) {
    // la copia cambió por otro lado (u otro sha): se relee y, si la de aquí sigue siendo más nueva, se reintenta
    const remoto = await leer();
    if (remoto && (remoto.actualizado ?? 0) > (store.datos.actualizado ?? 0)) {
      store.aplicarRemoto(remoto);
      return;
    }
    return escribir(1);
  }
  if (r.status === 401 || r.status === 403) throw new Error('El token no es válido o no tiene permiso de escritura');
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} al guardar`);
  sha = (await r.json()).content?.sha ?? sha;
}

async function subir() {
  if (!token()) return poner('sin-token');
  poner('subiendo');
  try {
    await escribir();
    poner('al-dia');
  } catch (e) {
    poner('error', (e as Error).message);
  }
}

/** Trae la copia de GitHub y se queda con la más reciente */
export async function traer(soloLectura: boolean) {
  poner('cargando');
  try {
    const remoto = await leer();
    const local = store.datos;
    if (remoto && (soloLectura || (remoto.actualizado ?? 0) >= (local.actualizado ?? 0))) {
      store.aplicarRemoto(remoto);
      poner(soloLectura ? 'solo-lectura' : token() ? 'al-dia' : 'sin-token');
    } else if (!soloLectura && token()) {
      // aquí hay cambios más nuevos (o aún no hay copia en GitHub): se suben
      await subir();
    } else {
      poner(soloLectura ? 'solo-lectura' : 'sin-token');
    }
  } catch (e) {
    poner('error', (e as Error).message);
  }
}

/** Arranca la sincronización (en modo visita solo se lee). Devuelve la primera carga. */
export function iniciarSync(soloLectura: boolean): Promise<void> {
  if (!soloLectura) {
    store.on((origen) => {
      if (origen !== 'local' || !token()) return;
      poner('pendiente');
      clearTimeout(temporizador);
      temporizador = window.setTimeout(subir, ESPERA_SUBIDA);
    });
    // al cerrar con cambios sin subir, se intenta subirlos ya
    addEventListener('pagehide', () => {
      if (estado === 'pendiente') {
        clearTimeout(temporizador);
        void subir();
      }
    });
  }
  // al volver a la app (p. ej. en el móvil) se buscan cambios hechos en otro dispositivo
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && estado !== 'pendiente' && estado !== 'subiendo') void traer(soloLectura);
  });
  return traer(soloLectura);
}
