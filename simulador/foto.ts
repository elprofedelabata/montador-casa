import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';

/**
 * Modo Foto: imagen fotorrealista del encuadre actual con trazado de rayos (three-gpu-pathtracer).
 * Usa su propio lienzo WebGPU encima de la vista normal, con la misma escena y cámara; la imagen se
 * va afinando muestra a muestra mientras la cámara está quieta.
 */

const MUESTRAS = 800;

export interface Foto {
  readonly activo: boolean;
  iniciar(): Promise<void>;
  parar(): void;
  guardar(nombre: string): void;
}

/** Cielo de día como mapa de entorno: cenit azul claro, horizonte luminoso y suelo cálido y oscuro */
function cielo(): THREE.DataTexture {
  const W = 256;
  const H = 128;
  const datos = new Float32Array(W * H * 4);
  const mezcla = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
  const cenit = [0.42, 0.6, 0.95];
  const horizonte = [1.25, 1.22, 1.15];
  const suelo = [0.32, 0.28, 0.24];
  for (let y = 0; y < H; y++) {
    const alt = 1 - y / (H - 1); // 1 arriba, 0 abajo
    const c =
      alt > 0.5 ? mezcla(horizonte, cenit, Math.pow((alt - 0.5) / 0.5, 0.6)) : mezcla(suelo, horizonte, Math.pow(alt / 0.5, 3));
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      datos[k] = c[0];
      datos[k + 1] = c[1];
      datos[k + 2] = c[2];
      datos[k + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(datos, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function crearFoto(
  contenedor: HTMLElement,
  escena: THREE.Scene,
  camara: THREE.PerspectiveCamera,
  avisar: (texto: string) => void,
): Foto {
  let renderer: WebGPURenderer | null = null;
  let trazador: WebGPUPathTracer | null = null;
  let activo = false;
  let guardarComo: string | null = null;
  const entorno = cielo();
  let antes: { env: THREE.Texture | null; intensidad: number } | null = null;

  async function preparar() {
    if (renderer && trazador) return;
    if (!('gpu' in navigator)) throw new Error('Este navegador no tiene WebGPU, que hace falta para el modo Foto.');
    // en portátiles con dos gráficas, pedir la potente (si no, el navegador suele dar la integrada)
    renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
    await renderer.init();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.domElement.className = 'lienzo-foto';
    renderer.domElement.hidden = true;
    contenedor.append(renderer.domElement);
    trazador = new WebGPUPathTracer(renderer);
    trazador.maxSamples = MUESTRAS;
    trazador.maxBounces = 8;
    trazador.addEventListener('progress', (e: { stage: string; progress: number | null; samples?: { avg: number } }) => {
      if (!activo) return;
      if (e.stage === 'building') avisar('Preparando la escena…');
      else if (e.stage === 'compiling') avisar('Compilando (solo la primera vez, puede tardar)…');
      else if (e.stage === 'rendering' && e.samples) avisar(`Afinando la imagen · ${Math.round(e.samples.avg)} / ${MUESTRAS} muestras`);
    });
    trazador.addEventListener('complete', () => activo && avisar('Imagen terminada'));
  }

  return {
    get activo() {
      return activo;
    },

    async iniciar() {
      await preparar();
      const r = renderer!;
      const t = trazador!;
      r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      r.setSize(contenedor.clientWidth, contenedor.clientHeight);
      // la luz del cielo para el trazado de rayos (el entorno de la vista normal es de otro tipo)
      antes = { env: escena.environment, intensidad: escena.environmentIntensity };
      escena.environment = entorno;
      escena.environmentIntensity = 1;
      activo = true;
      r.domElement.hidden = false;
      avisar('Preparando la escena…');
      await t.setScene(escena, camara);
      r.setAnimationLoop(() => {
        t.renderSample();
        if (guardarComo) {
          const nombre = guardarComo;
          guardarComo = null;
          // en el mismo fotograma en que se ha pintado, para que el lienzo tenga la imagen
          r.domElement.toBlob((b) => {
            if (!b) return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            a.download = nombre;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          }, 'image/png');
        }
      });
    },

    parar() {
      activo = false;
      renderer?.setAnimationLoop(null);
      if (renderer) renderer.domElement.hidden = true;
      if (antes) {
        escena.environment = antes.env;
        escena.environmentIntensity = antes.intensidad;
        antes = null;
      }
    },

    guardar(nombre: string) {
      guardarComo = nombre;
    },
  };
}
