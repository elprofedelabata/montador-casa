import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { $, crearEl, type ModoUI } from './comun';
import { PLANO, caja, centroide, circuloChoca, puntoEnPoly, rayo, v, type Poly, type V } from './geom';
import { Rejilla } from './camino';
import { objetoPuertas, type HuecoPuerta } from './puertas';
import { store } from './store';
import { objetoCasaRealista } from './realista';
import { nuevaEscena, objetoCasa, objetoColocados, objetoTerreno, type Estilo } from './tres';
import { C } from './comun';

const OJOS = 160; // altura de la vista al pasear (cm)
const RADIO = 22; // "grosor" de la persona para no atravesar paredes
const VELOCIDAD = 150; // andando, cm/s (corriendo, el doble)
const VELOCIDAD_MOVIL = 210; // en el móvil se anda algo más rápido
const RETROCESO_MOVIL = 45; // en el móvil la cámara va un poco por detrás de los ojos: se ve más espacio
const ANCHO_VISTA_MIN = 70; // ángulo de visión horizontal mínimo al pasear (grados), para pantallas en vertical

// iconos del botón de puertas (móvil): la puerta como quedará al pulsar
const ICONO_ABRIR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M5 21V3h10v18"/><path d="M15 3l4.5 1.6v15.2L15 21" /><circle cx="12.5" cy="12.5" r=".9" fill="currentColor"/></svg>';
const ICONO_CERRAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M6 21V3h12v18"/><circle cx="15" cy="12.5" r=".9" fill="currentColor"/></svg>';
const ALCANCE = 220; // distancia máxima para abrir una puerta (cm)

export function crearVer(movil: boolean): ModoUI {
  const el = crearEl(`
    <section class="modo ver">
      <div class="vista3d"></div>
      <div class="flotante ver-modos" role="group" aria-label="Modo de visualización">
        <button data-m="maqueta" class="on" title="Ver la casa entera desde fuera">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3.5 7.8v8.4L12 21l8.5-4.8V7.8z"/><path d="M3.5 7.8 12 12.6l8.5-4.8M12 12.6V21"/></svg>
          <span>Maqueta</span>
        </button>
        <button data-m="paseo" title="Recorrer la casa por dentro">
          <svg viewBox="0 0 24 24" aria-hidden="true" class="silueta"><circle cx="13.4" cy="3.9" r="2.3" fill="currentColor" stroke="none"/><path d="m12.7 8.4-1 5.4" stroke-width="3.8"/><path d="m11.6 14 2.1 3.1.3 4M11.6 14l-1.9 3.3-2.3 3.2M12.5 9.4l2.3 2.1 2.2 1M12.3 9.5l-2.6 1.8-1 2.6" stroke-width="2.4"/></svg>
          <span>Pasear</span>
        </button>
      </div>
      <div class="flotante ver-estilos" role="group" aria-label="Estilo">
        <button data-e="boceto" title="Boceto: dibujo a línea, sin texturas" aria-label="Boceto">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M11.8 4.2 4.2 11.8M16 5.3 5.3 16M18.7 8 8 18.7M19.8 12.2l-7.6 7.6" stroke-width="1.1"/></svg>
        </button>
        <button data-e="realista" title="Realista: materiales y texturas sencillas" aria-label="Realista">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" class="relleno"/><circle cx="9" cy="8.8" r="2.4" class="brillo"/></svg>
        </button>
      </div>
      <div class="aviso" hidden></div>
      <div class="mira" hidden></div>
      <button class="accion" hidden></button>
    </section>`);
  const vista = $<HTMLDivElement>(el, '.vista3d');
  const aviso = $<HTMLDivElement>(el, '.aviso');
  const mira = $<HTMLDivElement>(el, '.mira');
  const accion = $<HTMLButtonElement>(el, '.accion');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  vista.append(renderer.domElement);
  const escena = nuevaEscena();
  const lucesBoceto = escena.children.filter((o) => o instanceof THREE.Light);
  const casaBoceto = objetoCasa(PLANO);
  const terrenoBoceto = objetoTerreno(PLANO, 'boceto');
  const puertasBoceto = objetoPuertas(PLANO, 'boceto');
  escena.add(casaBoceto, terrenoBoceto, puertasBoceto.grupo);

  // estado de cada puerta (mismo orden en los dos estilos): si está abierta y cuánto (0–1, animado)
  const abierta = puertasBoceto.huecos.map(() => false);
  const progreso = puertasBoceto.huecos.map(() => 0);

  // Estilo realista: se construye la primera vez que se usa
  const CLAVE_ESTILO = 'montador-casa/estilo-ver';
  let estilo: Estilo = localStorage.getItem(CLAVE_ESTILO) === 'realista' ? 'realista' : 'boceto';
  let real: {
    casa: THREE.Group;
    techo: THREE.Group;
    terreno: THREE.Mesh;
    puertas: { grupo: THREE.Group; huecos: HuecoPuerta[] };
    luces: THREE.Light[];
    entorno: THREE.Texture;
  } | null = null;
  function prepararRealista() {
    if (real) return real;
    const { casa, techo } = objetoCasaRealista(PLANO, renderer);
    const cielo = new THREE.HemisphereLight(0xffffff, 0xa48a66, 0.55);
    // sol con sombras suaves que cubren toda la casa
    const sol = new THREE.DirectionalLight(0xfff1dc, 1.9);
    const dir = new THREE.Vector3(0.45, 1, 0.3).normalize();
    sol.position.copy(centro).addScaledVector(dir, R * 2);
    sol.target.position.copy(centro);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    const sc = sol.shadow.camera;
    sc.left = sc.bottom = -R * 0.8;
    sc.right = sc.top = R * 0.8;
    sc.near = R * 0.5;
    sc.far = R * 4;
    sol.shadow.bias = -0.0005;
    sol.shadow.normalBias = 1.5;
    sol.shadow.radius = 3;
    escena.add(sol.target);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap; // (PCFSoft ya no existe en esta versión de three)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    const terreno = objetoTerreno(PLANO, 'realista');
    const puertas = objetoPuertas(PLANO, 'realista');
    real = { casa, techo, terreno, puertas, luces: [cielo, sol], entorno };
    escena.add(casa, techo, terreno, puertas.grupo, cielo, sol);
    moverPuertas(); // que salgan como estén las del boceto
    return real;
  }

  let estiloListo = false;
  function aplicarEstilo() {
    const esReal = estilo === 'realista';
    const r = esReal ? prepararRealista() : real;
    casaBoceto.visible = terrenoBoceto.visible = puertasBoceto.grupo.visible = !esReal;
    lucesBoceto.forEach((l) => (l.visible = !esReal));
    if (r) {
      r.casa.visible = r.terreno.visible = r.puertas.grupo.visible = esReal;
      r.luces.forEach((l) => (l.visible = esReal));
      r.techo.visible = esReal && modo === 'paseo';
    }
    escena.environment = esReal && r ? r.entorno : null;
    escena.environmentIntensity = 0.35;
    escena.background = new THREE.Color(esReal ? '#e3eaef' : C.papel);
    renderer.toneMapping = esReal ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = 0.95;
    el.querySelectorAll<HTMLButtonElement>('[data-e]').forEach((b) => b.classList.toggle('on', b.dataset.e === estilo));
    rehacerMuebles();
  }
  const camara = new THREE.PerspectiveCamera(55, 1, 5, 30000);
  camara.rotation.order = 'YXZ';

  const k = PLANO.caja;
  const centro = new THREE.Vector3((k.x0 + k.x1) / 2, 0, (k.y0 + k.y1) / 2);
  // tamaño de referencia para la vista general (en casas pequeñas manda la altura de las paredes)
  const R = Math.max(k.x1 - k.x0, k.y1 - k.y0, PLANO.altura * 2.4);
  const orbita = new OrbitControls(camara, renderer.domElement);
  orbita.enableDamping = true;
  orbita.maxPolarAngle = Math.PI / 2 - 0.05;
  orbita.minDistance = 100;
  orbita.maxDistance = R * 4;
  /** Vista general: se aleja más en pantallas estrechas (móvil en vertical) para que quepa la casa */
  function vistaGeneral() {
    const f = Math.max(1, 1 / (camara.aspect * 1.1));
    orbita.target.copy(centro);
    camara.position.set(centro.x, R * 0.95 * f, centro.z + R * 0.85 * f);
    orbita.update();
  }
  let encuadrada = false;

  // Ratón capturado (pointer lock) gestionado aquí: la mirada usa el mismo yaw/pitch que el táctil
  const SENSIBILIDAD = 0.0022; // radianes por píxel
  let bloqueado = false;
  function capturar() {
    try {
      const r = renderer.domElement.requestPointerLock() as unknown;
      if (r instanceof Promise) r.catch(() => errorCaptura());
    } catch {
      errorCaptura();
    }
  }
  function soltar() {
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  }
  function errorCaptura() {
    aviso.innerHTML = '<b>El navegador no ha dejado capturar el ratón</b><br>Haz clic otra vez en la vista';
    aviso.hidden = false;
  }

  let activo = false;
  let sucio = true;
  let modo: 'maqueta' | 'paseo' = 'maqueta';
  let muebles: THREE.Group | null = null;
  let guardada: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  const teclas = new Set<string>();
  let yaw = 0;
  let pitch = 0;

  new ResizeObserver(() => {
    const w = vista.clientWidth;
    const h = vista.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camara.aspect = w / h;
    if (modo === 'paseo') camara.fov = fovPaseo();
    camara.updateProjectionMatrix();
    if (!encuadrada) {
      encuadrada = true;
      vistaGeneral();
    }
  }).observe(vista);

  function rehacerMuebles() {
    if (muebles) escena.remove(muebles);
    muebles = objetoColocados(store.datos, estilo);
    escena.add(muebles);
    sucio = false;
  }
  store.on(() => {
    sucio = true;
    if (activo) rehacerMuebles();
  });

  // ----- Modos de cámara -----

  function ponerModo(m: 'maqueta' | 'paseo') {
    if (m === modo) return;
    modo = m;
    el.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    if (real) real.techo.visible = estilo === 'realista' && m === 'paseo';
    if (m === 'paseo') {
      guardada = { pos: camara.position.clone(), target: orbita.target.clone() };
      orbita.enabled = false;
      const { pos, hacia } = puntoDeInicio();
      jugador.set(pos.x, OJOS, pos.y);
      camara.position.copy(jugador);
      camara.lookAt(hacia.x, OJOS, hacia.y);
      vel.set(0, 0);
      camara.fov = fovPaseo();
      camara.updateProjectionMatrix();
      const e = new THREE.Euler().setFromQuaternion(camara.quaternion, 'YXZ');
      yaw = e.y;
      pitch = 0;
      aplicarMirada();
      cancelarRuta();
      paso = 0;
      mostrarAviso();
    } else {
      soltar();
      teclas.clear();
      orbita.enabled = true;
      camara.fov = 55;
      camara.updateProjectionMatrix();
      if (guardada) {
        camara.position.copy(guardada.pos);
        orbita.target.copy(guardada.target);
      }
      orbita.update();
      cancelarRuta();
      aviso.hidden = true;
      mira.hidden = accion.hidden = true;
    }
  }

  /** El paseo empieza fuera de la casa, delante de la puerta principal y mirándola */
  function puntoDeInicio(): { pos: V; hacia: V } {
    const d = PLANO.puertas.find((p) => p.principal);
    if (d) {
      const [p0, p1, , p3] = d.poly;
      const L = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const u = v((p1.x - p0.x) / L, (p1.y - p0.y) / L);
      const n = v(-u.y, u.x);
      const t = Math.hypot(p0.x - p3.x, p0.y - p3.y);
      // la puerta abre hacia dentro: fuera es el lado contrario
      const dentro = Math.sign((d.hoja.x - d.bisagra.x) * n.x + (d.hoja.y - d.bisagra.y) * n.y) || 1;
      const c = centroide(d.poly);
      const lejos = t / 2 + 110;
      return { pos: v(c.x - n.x * dentro * lejos, c.y - n.y * dentro * lejos), hacia: c };
    }
    // sin puerta principal: desde el inicio del plano, mirando hacia donde hay más espacio libre
    let mejor = v(0, -1);
    let lejos = -1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const dir = v(Math.cos(a), Math.sin(a));
      const t = rayo(PLANO.inicio, dir, PLANO.obstaculos);
      if (isFinite(t) && t > lejos) {
        lejos = t;
        mejor = dir;
      }
    }
    return { pos: PLANO.inicio, hacia: v(PLANO.inicio.x + mejor.x, PLANO.inicio.y + mejor.y) };
  }

  // ----- Puertas -----

  const huecosActuales = () => (estilo === 'realista' && real ? real.puertas : puertasBoceto);
  let apuntada: number | null = null;
  const rayoMira = new THREE.Raycaster();
  rayoMira.far = ALCANCE + (movil ? RETROCESO_MOVIL : 0);

  /** Gira las hojas según el progreso de cada puerta, en los dos estilos */
  function moverPuertas() {
    for (const conjunto of [puertasBoceto, real?.puertas]) {
      if (!conjunto) continue;
      conjunto.huecos.forEach((h, i) => {
        const p = progreso[i];
        const suave = p * p * (3 - 2 * p);
        for (const hoja of h.hojas) hoja.pivote.rotation.y = hoja.abierta * suave;
      });
    }
  }

  function alternarPuerta(i: number) {
    // no se cierra encima de alguien que está en el hueco
    if (abierta[i] && circuloChoca(v(jugador.x, jugador.z), RADIO, [puertasBoceto.huecos[i].poly])) return;
    abierta[i] = !abierta[i];
  }

  /** Qué puerta hay en el centro de la vista, cerca */
  function actualizarMira() {
    const enPaseo = modo === 'paseo' && (movil || bloqueado);
    mira.hidden = !enPaseo;
    apuntada = null;
    if (enPaseo) {
      rayoMira.setFromCamera(new THREE.Vector2(0, 0), camara);
      const hit = rayoMira.intersectObject(huecosActuales().grupo, true)[0];
      const i = hit?.object.userData.hueco;
      if (typeof i === 'number') apuntada = i;
    }
    accion.hidden = apuntada === null;
    if (apuntada !== null) {
      const texto = abierta[apuntada] ? 'Cerrar puerta' : 'Abrir puerta';
      accion.innerHTML = movil
        ? `${abierta[apuntada] ? ICONO_CERRAR : ICONO_ABRIR}<span>${texto}</span>`
        : `<kbd>E</kbd> ${texto}`;
    }
    mira.classList.toggle('activa', apuntada !== null);
  }
  accion.addEventListener('click', () => {
    if (apuntada !== null) alternarPuerta(apuntada);
  });

  function mostrarAviso() {
    if (movil) {
      pista();
      return;
    }
    aviso.innerHTML =
      '<b>Haz clic para pasear</b><br>WASD o flechas: moverte · ratón: mirar · E: abrir y cerrar puertas<br>Mayús: correr · Esc: soltar el ratón';
    aviso.hidden = bloqueado;
  }

  function aplicarMirada() {
    camara.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  el.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) =>
    b.addEventListener('click', () => ponerModo(b.dataset.m as 'maqueta' | 'paseo')),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-e]').forEach((b) =>
    b.addEventListener('click', () => {
      estilo = b.dataset.e as Estilo;
      localStorage.setItem(CLAVE_ESTILO, estilo);
      aplicarEstilo();
    }),
  );

  renderer.domElement.addEventListener('click', () => {
    if (modo === 'paseo' && !movil && !bloqueado) capturar();
  });
  document.addEventListener('pointerlockchange', () => {
    bloqueado = document.pointerLockElement === renderer.domElement;
    if (bloqueado) aviso.hidden = true;
    else {
      teclas.clear();
      if (modo === 'paseo' && activo) mostrarAviso();
    }
  });
  document.addEventListener('pointerlockerror', errorCaptura);
  document.addEventListener('mousemove', (e) => {
    if (!bloqueado || modo !== 'paseo') return;
    // algunos navegadores mandan un salto enorme justo al capturar: se recorta
    const dx = Math.max(-200, Math.min(200, e.movementX || 0));
    const dy = Math.max(-200, Math.min(200, e.movementY || 0));
    yaw -= dx * SENSIBILIDAD;
    pitch = Math.max(-1.4, Math.min(1.4, pitch - dy * SENSIBILIDAD));
    aplicarMirada();
  });

  addEventListener('keydown', (e) => {
    if (!activo || modo !== 'paseo') return;
    teclas.add(e.code);
    if (e.code === 'KeyE' && !e.repeat && apuntada !== null) alternarPuerta(apuntada);
  });
  addEventListener('keyup', (e) => teclas.delete(e.code));
  addEventListener('blur', () => teclas.clear());

  // ----- Táctil: arrastrar para mirar, tocar para ir -----

  let tocando: { id: number; x: number; y: number; x0: number; y0: number; t0: number } | null = null;
  let miradaManual = 0; // momento del último giro con el dedo (pausa el giro automático)
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (modo !== 'paseo' || !movil) return;
    tocando = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() };
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!tocando || e.pointerId !== tocando.id) return;
    yaw -= (e.clientX - tocando.x) * 0.005;
    pitch = Math.max(-1.3, Math.min(1.3, pitch - (e.clientY - tocando.y) * 0.005));
    tocando.x = e.clientX;
    tocando.y = e.clientY;
    if (Math.hypot(e.clientX - tocando.x0, e.clientY - tocando.y0) > 10) miradaManual = performance.now();
    aplicarMirada();
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (tocando?.id !== e.pointerId) return;
    const t = tocando;
    tocando = null;
    // un toque corto y sin arrastrar: ir allí (o abrir la puerta tocada)
    if (Math.hypot(e.clientX - t.x0, e.clientY - t.y0) < 10 && performance.now() - t.t0 < 500) tocar(e.clientX, e.clientY);
  });
  renderer.domElement.addEventListener('pointercancel', () => (tocando = null));

  /** Pista breve al empezar a pasear en el móvil */
  let pistaT = 0;
  function pista() {
    aviso.innerHTML = '<b>Toca el suelo para ir</b><br>Arrastra para mirar · toca una puerta para abrirla';
    aviso.hidden = false;
    clearTimeout(pistaT);
    pistaT = window.setTimeout(() => (aviso.hidden = true), 3500);
  }

  // ----- Ir tocando: ruta, marcador de destino y puertas -----

  let ruta: V[] | null = null;
  let puertaAlLlegar: number | null = null;
  let atascado = 0;
  const marcador = new THREE.Mesh(
    new THREE.RingGeometry(13, 19, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: C.acento, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  marcador.visible = false;
  marcador.renderOrder = 2;
  escena.add(marcador);

  function cancelarRuta() {
    ruta = null;
    puertaAlLlegar = null;
    marcador.visible = false;
  }

  /** Huellas de los muebles colocados: no se atraviesan */
  function obstaculosMuebles(): Poly[] {
    return store.datos.colocados.flatMap((c) => {
      const m = store.mueble(c.mueble);
      return m ? [caja(m, c)] : [];
    });
  }

  function irA(destino: V) {
    const rej = new Rejilla(PLANO.caja, 400);
    // las puertas cerradas no cuentan: se abren solas al llegar a ellas
    rej.bloquear([...PLANO.obstaculos, ...obstaculosMuebles()], RADIO + 2);
    const r = rej.camino(v(jugador.x, jugador.z), destino);
    if (!r || !r.length) {
      cancelarRuta();
      return;
    }
    ruta = r;
    atascado = 0;
    const fin = r[r.length - 1];
    marcador.position.set(fin.x, 1, fin.y);
    marcador.visible = true;
  }

  function tocar(cx: number, cy: number) {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    const r = new THREE.Raycaster();
    r.setFromCamera(ndc, camara);
    const esReal = estilo === 'realista' && real;
    const objetos: THREE.Object3D[] = [
      huecosActuales().grupo,
      esReal ? real!.casa : casaBoceto,
      esReal ? real!.terreno : terrenoBoceto,
    ];
    if (muebles) objetos.push(muebles);
    const hit = r.intersectObjects(objetos, true).find((h) => !(h.object instanceof THREE.LineSegments));
    if (!hit) return;
    const hueco = hit.object.userData.hueco;
    if (typeof hueco === 'number') {
      tocarPuerta(hueco);
      return;
    }
    let destino = v(hit.point.x, hit.point.z);
    // si se toca una pared o un mueble, se va al pie, por este lado
    if (hit.face && Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y) < 0.5) {
      const d = v(r.ray.direction.x, r.ray.direction.z);
      const l = Math.hypot(d.x, d.y) || 1;
      destino = v(destino.x - (d.x / l) * 35, destino.y - (d.y / l) * 35);
    }
    irA(destino);
  }

  /** Puerta tocada: si está cerca se abre o cierra; si no, se va hasta ella y luego se abre o cierra */
  function tocarPuerta(i: number) {
    const poly = puertasBoceto.huecos[i].poly;
    const c = centroide(poly);
    if (Math.hypot(c.x - jugador.x, c.y - jugador.z) <= ALCANCE) {
      cancelarRuta();
      alternarPuerta(i);
      return;
    }
    // delante de la puerta, por el lado en el que se está
    const [p0, p1, , p3] = poly;
    const L = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const n = v(-(p1.y - p0.y) / L, (p1.x - p0.x) / L);
    const t = Math.hypot(p0.x - p3.x, p0.y - p3.y);
    const lado = Math.sign((jugador.x - c.x) * n.x + (jugador.z - c.y) * n.y) || 1;
    irA(v(c.x + n.x * lado * (t / 2 + 60), c.y + n.y * lado * (t / 2 + 60)));
    if (ruta) puertaAlLlegar = i;
  }

  /** ¿Cruza el tramo a→b el polígono? (por muestreo) */
  function cruza(a: V, b: V, poly: Poly) {
    for (let s = 0; s <= 12; s++) {
      if (puntoEnPoly(v(a.x + ((b.x - a.x) * s) / 12, a.y + ((b.y - a.y) * s) / 12), poly)) return true;
    }
    return false;
  }

  // ----- Bucle -----

  const vel = new THREE.Vector2(); // velocidad en planta (cm/s), con aceleración y frenada suaves
  let paso = 0; // fase del balanceo al andar
  const jugador = new THREE.Vector3(); // posición de los ojos de quien pasea (la cámara puede ir detrás)

  /** Velocidad hacia el siguiente punto de la ruta, abriendo puertas por el camino y girando la vista */
  function seguirRuta(objetivo: THREE.Vector2, rapidez: number, dt: number) {
    if (!ruta) return;
    const pos = v(jugador.x, jugador.z);
    let sig = ruta[0];
    while (ruta.length > 1 && Math.hypot(sig.x - pos.x, sig.y - pos.y) < 12) {
      ruta.shift();
      sig = ruta[0];
    }
    const dx = sig.x - pos.x;
    const dz = sig.y - pos.y;
    const d = Math.hypot(dx, dz);
    if (ruta.length === 1 && d < 6) {
      // llegada
      const i = puertaAlLlegar;
      cancelarRuta();
      if (i !== null) alternarPuerta(i);
      return;
    }
    const frenada = ruta.length === 1 ? Math.min(1, d / 50) : 1;
    objetivo.set((dx / d) * rapidez * Math.max(0.25, frenada), (dz / d) * rapidez * Math.max(0.25, frenada));
    // puertas cerradas que se cruzan en el siguiente tramo: se abren al acercarse
    puertasBoceto.huecos.forEach((h, i) => {
      if (abierta[i] || !cruza(pos, sig, h.poly)) return;
      const c = centroide(h.poly);
      if (Math.hypot(c.x - pos.x, c.y - pos.y) < RADIO + 110) abierta[i] = true;
    });
    // la vista gira sola hacia donde se va (salvo si se acaba de mirar con el dedo)
    if (performance.now() - miradaManual > 1500) {
      const meta = Math.atan2(-dx, -dz);
      let dif = meta - yaw;
      dif = Math.atan2(Math.sin(dif), Math.cos(dif));
      yaw += dif * Math.min(1, dt * 3);
      pitch += (-0.08 - pitch) * Math.min(1, dt * 2);
      aplicarMirada();
    }
  }

  /** Ángulo de visión vertical: en pantallas en vertical se abre para no ver la casa "por un tubo" */
  function fovPaseo() {
    const base = 75;
    if (camara.aspect >= 1) return base;
    const necesario = (2 * Math.atan(Math.tan(((ANCHO_VISTA_MIN / 2) * Math.PI) / 180) / camara.aspect) * 180) / Math.PI;
    return Math.min(110, Math.max(base, necesario));
  }

  /** Coloca la cámara: en el móvil, un poco por detrás de los ojos sin atravesar paredes */
  function colocarCamara(obstaculos: V[][]) {
    camara.position.copy(jugador);
    if (!movil) return;
    const atras = v(Math.sin(yaw), Math.cos(yaw));
    const libre = rayo(v(jugador.x, jugador.z), atras, obstaculos);
    const d = Math.max(0, Math.min(RETROCESO_MOVIL, libre - 12));
    camara.position.x += atras.x * d;
    camara.position.z += atras.y * d;
  }

  function andar(dt: number) {
    let f = 0;
    let r = 0;
    if (teclas.has('KeyW') || teclas.has('ArrowUp')) f += 1;
    if (teclas.has('KeyS') || teclas.has('ArrowDown')) f -= 1;
    if (teclas.has('KeyD') || teclas.has('ArrowRight')) r += 1;
    if (teclas.has('KeyA') || teclas.has('ArrowLeft')) r -= 1;
    const l = Math.hypot(f, r);
    if (l > 1) {
      f /= l;
      r /= l;
    }
    const corre = teclas.has('ShiftLeft') || teclas.has('ShiftRight');
    const rapidez = (movil ? VELOCIDAD_MOVIL : VELOCIDAD) * (corre ? 2 : 1);
    const dir = new THREE.Vector3();
    camara.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const objetivo = new THREE.Vector2((dir.x * f - dir.z * r) * rapidez, (dir.z * f + dir.x * r) * rapidez);
    if (f || r) cancelarRuta(); // mover a mano anula el ir tocando
    else if (ruta) seguirRuta(objetivo, rapidez, dt);
    vel.lerp(objetivo, 1 - Math.exp(-dt * 10));
    if (vel.lengthSq() < 1) vel.set(0, 0);

    // paredes, muebles y puertas cerradas (o a medio abrir)
    const obstaculos = [...PLANO.obstaculos, ...obstaculosMuebles()];
    puertasBoceto.huecos.forEach((h, i) => {
      if (progreso[i] < 0.9) obstaculos.push(h.poly);
    });
    const p = jugador;
    const dx = vel.x * dt;
    const dz = vel.y * dt;
    const antesX = p.x;
    const antesZ = p.z;
    if (!circuloChoca(v(p.x + dx, p.z), RADIO, obstaculos)) p.x += dx;
    else vel.x = 0;
    if (!circuloChoca(v(p.x, p.z + dz), RADIO, obstaculos)) p.z += dz;
    else vel.y = 0;
    // si siguiendo una ruta no se avanza durante un rato (algo en medio), se abandona
    if (ruta) {
      const avance = Math.hypot(p.x - antesX, p.z - antesZ) / Math.max(dt, 1e-3);
      atascado = avance < 8 ? atascado + dt : 0;
      if (atascado > 1.5) cancelarRuta();
    }

    // balanceo suave de la cabeza al andar
    const v01 = Math.min(1, vel.length() / VELOCIDAD);
    if (v01 > 0.05) paso += dt * vel.length() * 0.045;
    const objetivoY = OJOS + Math.sin(paso) * 1.3 * v01;
    p.y += (objetivoY - p.y) * Math.min(1, dt * 12);
    colocarCamara(obstaculos);
  }

  let antes = 0;
  function bucle(t: number) {
    const dt = Math.min(0.1, (t - (antes || t)) / 1000);
    antes = t;
    // puertas: avanzan hacia abiertas o cerradas (≈0,45 s)
    let cambia = false;
    for (let i = 0; i < progreso.length; i++) {
      const meta = abierta[i] ? 1 : 0;
      if (progreso[i] !== meta) {
        progreso[i] = meta > progreso[i] ? Math.min(1, progreso[i] + dt * 2.2) : Math.max(0, progreso[i] - dt * 2.2);
        cambia = true;
      }
    }
    if (cambia) moverPuertas();
    if (modo === 'paseo') {
      andar(dt);
      actualizarMira();
      if (marcador.visible) marcador.scale.setScalar(1 + Math.sin(t / 180) * 0.08);
    } else orbita.update();
    renderer.render(escena, camara);
  }

  return {
    el,
    activar() {
      activo = true;
      if (!estiloListo) {
        estiloListo = true;
        aplicarEstilo();
      } else if (sucio) rehacerMuebles();
      antes = 0;
      renderer.setAnimationLoop(bucle);
      if (modo === 'paseo') mostrarAviso();
    },
    desactivar() {
      activo = false;
      soltar();
      teclas.clear();
      renderer.setAnimationLoop(null);
    },
  };
}
