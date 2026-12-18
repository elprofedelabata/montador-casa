import * as THREE from 'three';
import { punto, resta, type Plano, type Puerta, type V } from './geom';

/**
 * Hojas de puerta (cerradas) para el visor 3D.
 * - Boceto: una tabla lisa con sus aristas.
 * - Realista: hoja lacada en blanco con una ranura horizontal, manilla de acero en las dos caras,
 *   forro blanco en el grueso del muro y tapajuntas en las dos caras. Las balconeras llevan cristal.
 * Las hojas no frenan al pasear: se atraviesan.
 */

const caja = new THREE.BoxGeometry(1, 1, 1);
const aristas = new THREE.EdgesGeometry(caja);
const cil = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
const linea = new THREE.LineBasicMaterial({ color: 0x3a3a3a });

const GRUESO_HOJA = 4;
const ALTURA_MANILLA = 105;

type Estilo = 'boceto' | 'realista';

interface Materiales {
  hoja: THREE.Material;
  marco: THREE.Material;
  ranura: THREE.Material;
  metal: THREE.Material;
  cristal: THREE.Material;
}

let mats: Materiales | null = null;
export function materiales(): Materiales {
  return (mats ??= {
    hoja: new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.45 }),
    marco: new THREE.MeshStandardMaterial({ color: '#f6f5f1', roughness: 0.5 }),
    ranura: new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.6 }),
    metal: new THREE.MeshStandardMaterial({ color: '#b9b8b3', metalness: 0.85, roughness: 0.3 }),
    cristal: new THREE.MeshStandardMaterial({
      color: '#cfe3ee',
      roughness: 0.05,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  });
}

const manillaBoceto = new THREE.MeshLambertMaterial({ color: '#6b645a' });

export const boceto = new THREE.MeshLambertMaterial({
  color: '#efe9dd',
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});

/** Caja en coordenadas locales de la puerta: x a lo largo del muro, y hacia arriba, z a través del muro */
export function pieza(
  padre: THREE.Object3D,
  mat: THREE.Material,
  tam: [number, number, number],
  pos: [number, number, number],
  conAristas = false,
) {
  const m = new THREE.Mesh(caja, mat);
  m.scale.set(...tam);
  m.position.set(...pos);
  m.castShadow = m.receiveShadow = true;
  if (conAristas) m.add(new THREE.LineSegments(aristas, linea));
  padre.add(m);
  return m;
}

/** Manilla de palanca: roseta redonda y palanca horizontal hacia la bisagra */
function manilla(padre: THREE.Object3D, x: number, z: number, haciaBisagra: number, mat: THREE.Material) {
  const lado = Math.sign(z);
  const roseta = new THREE.Mesh(cil, mat);
  roseta.scale.set(5, 1, 5);
  roseta.rotation.x = Math.PI / 2;
  roseta.position.set(x, ALTURA_MANILLA, z + lado * 0.5);
  padre.add(roseta);
  const cuello = new THREE.Mesh(cil, mat);
  cuello.scale.set(1.6, 5, 1.6);
  cuello.rotation.x = Math.PI / 2;
  cuello.position.set(x, ALTURA_MANILLA, z + lado * 3);
  padre.add(cuello);
  pieza(padre, mat, [12, 1.8, 1.8], [x + haciaBisagra * 6, ALTURA_MANILLA, z + lado * 5.2]);
}

/** Una hoja que gira sobre su bisagra: `pivote.rotation.y = abierta * progreso` */
export interface Hoja {
  pivote: THREE.Group;
  abierta: number;
}

/** Un hueco de puerta con sus hojas (una o dos) */
export interface HuecoPuerta {
  poly: V[];
  hojas: Hoja[];
  principal: boolean;
}

export function objetoPuertas(pl: Plano, estilo: Estilo): { grupo: THREE.Group; huecos: HuecoPuerta[] } {
  const g = new THREE.Group();
  const real = estilo === 'realista';
  const M = real ? materiales() : null;
  const huecos: HuecoPuerta[] = [];

  // las puertas de dos hojas comparten hueco: se agrupan por hueco
  const porHueco = new Map<V[], Puerta[]>();
  for (const d of pl.puertas) porHueco.set(d.poly, [...(porHueco.get(d.poly) ?? []), d]);

  for (const [poly, hojasPlano] of porHueco) {
    const indice = huecos.length;
    const [p0, p1, , p3] = poly;
    // eje del hueco (línea central del muro), dirección y grueso
    const a = { x: (p0.x + p3.x) / 2, y: (p0.y + p3.y) / 2 };
    const fin = { x: (p1.x + poly[2].x) / 2, y: (p1.y + poly[2].y) / 2 };
    const L = Math.hypot(fin.x - a.x, fin.y - a.y);
    const u = { x: (fin.x - a.x) / L, y: (fin.y - a.y) / L };
    const n = { x: -u.y, y: u.x }; // en coordenadas locales de la puerta es el eje z
    const t = Math.hypot(p0.x - p3.x, p0.y - p3.y);
    const h = hojasPlano[0].alto;
    const s = (q: V) => Math.min(L, Math.max(0, punto(resta(q, a), u))) - L / 2; // posición a lo largo del hueco

    const grupo = new THREE.Group();
    grupo.position.set((a.x + fin.x) / 2, 0, (a.y + fin.y) / 2);
    grupo.rotation.y = -Math.atan2(u.y, u.x);
    grupo.userData.enMuro = true; // va con su muro (el simulador la oculta si oculta el muro)
    g.add(grupo);

    const F = 2; // grueso del forro del hueco
    if (real && M) {
      // forro blanco por dentro del hueco y tapajuntas de 7 cm en las dos caras
      pieza(grupo, M.marco, [F, h, t + 0.4], [-L / 2 + F / 2, h / 2, 0]);
      pieza(grupo, M.marco, [F, h, t + 0.4], [L / 2 - F / 2, h / 2, 0]);
      pieza(grupo, M.marco, [L, F, t + 0.4], [0, h - F / 2, 0]);
      for (const z of [t / 2 + 0.75, -t / 2 - 0.75]) {
        pieza(grupo, M.marco, [7, h + 7, 1.5], [-L / 2 - 3.5 + F, (h + 7) / 2, z]);
        pieza(grupo, M.marco, [7, h + 7, 1.5], [L / 2 + 3.5 - F, (h + 7) / 2, z]);
        pieza(grupo, M.marco, [L + 14 - 2 * F, 7, 1.5], [0, h + 3.5 - F, z]);
      }
    }

    const hojas: Hoja[] = [];
    for (const d of hojasPlano) {
      const sb = s(d.bisagra);
      const sc = s(d.cierre);
      const holgura = real ? F + 0.3 : 0.3; // junto al marco
      // en las puertas dobles el canto de cierre da a la otra hoja, no al marco: casi sin holgura
      const holguraCierre = hojasPlano.length > 1 ? 0.2 : holgura;
      const hacia = Math.sign(sc - sb) || 1; // de la bisagra hacia el canto de cierre
      const ancho = Math.abs(sc - sb) - holgura - holguraCierre;
      const alto = h - (real ? F + 0.5 : 0.5);
      // lado del muro hacia el que abre
      const lado = Math.sign((d.hoja.x - d.bisagra.x) * n.x + (d.hoja.y - d.bisagra.y) * n.y) || 1;

      // la hoja cuelga de un pivote en la bisagra; dentro, x va de 0 (bisagra) a hacia·ancho
      const pivote = new THREE.Group();
      pivote.position.set(sb + hacia * holgura, 0, 0);
      grupo.add(pivote);
      const cx = (hacia * ancho) / 2;

      if (!real || !M) {
        pieza(pivote, boceto, [ancho, alto, GRUESO_HOJA], [cx, alto / 2, 0], true);
      } else if (d.acristalada) {
        // balconera: marco blanco y cristal
        const mk = 7;
        pieza(pivote, M.marco, [ancho, mk, 6], [cx, alto - mk / 2, 0]);
        pieza(pivote, M.marco, [ancho, mk * 1.6, 6], [cx, (mk * 1.6) / 2, 0]);
        pieza(pivote, M.marco, [mk, alto, 6], [hacia * (mk / 2), alto / 2, 0]);
        pieza(pivote, M.marco, [mk, alto, 6], [hacia * (ancho - mk / 2), alto / 2, 0]);
        const vidrio = new THREE.Mesh(new THREE.PlaneGeometry(ancho - mk * 2, alto - mk * 2.6), M.cristal);
        vidrio.position.set(cx, alto / 2 + mk * 0.3, 0);
        pivote.add(vidrio);
      } else {
        // hoja lisa lacada con una ranura horizontal cerca de arriba, en las dos caras
        pieza(pivote, M.hoja, [ancho, alto, GRUESO_HOJA], [cx, alto / 2, 0]);
        for (const z of [GRUESO_HOJA / 2, -GRUESO_HOJA / 2])
          pieza(pivote, M.ranura, [ancho - 0.4, 0.5, 0.3], [cx, alto - 38, z]);
      }
      // manilla en las dos caras, cerca del canto de cierre, con la palanca hacia la bisagra
      const xm = hacia * (ancho - 7);
      for (const z of [GRUESO_HOJA / 2, -GRUESO_HOJA / 2]) manilla(pivote, xm, z, -hacia, M ? M.metal : manillaBoceto);
      pivote.traverse((o) => (o.userData.hueco = indice));
      // girando el pivote un ángulo θ, el canto (hacia·ancho, 0) pasa a z = -hacia·ancho·sen θ:
      // para que acabe en el lado `lado`, θ = -hacia·lado·90°
      hojas.push({ pivote, abierta: (-hacia * lado * Math.PI) / 2 });
    }
    huecos.push({ poly, hojas, principal: hojasPlano.some((d) => d.principal) });
  }
  return { grupo: g, huecos };
}
