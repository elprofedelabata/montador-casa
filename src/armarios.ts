import * as THREE from 'three';
import type { Plano } from './geom';
import { boceto, materiales, pieza } from './puertas';

/**
 * Armarios empotrados como armarios de verdad: cuerpo dentro del muro, frente con hojas de unos
 * 55 cm, zócalo, altillo si llegan hasta arriba y tiradores verticales. En Realista, lacado blanco
 * con tiradores de acero y tapajuntas; en Boceto, madera clara con sus aristas.
 */

const ANCHO_HOJA = 55; // ancho aproximado de cada hoja (cm)
const ZOCALO = 8;
const RANURA = 0.4; // separación entre hojas
const ALTILLO = 45; // alto de las puertas del altillo, si el armario pasa de 240 cm

type Estilo = 'boceto' | 'realista';

const maderaBoceto = new THREE.MeshLambertMaterial({
  color: '#e6d8bf',
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});
const interiorBoceto = new THREE.MeshLambertMaterial({ color: '#cbbda3' });
const tiradorBoceto = new THREE.MeshLambertMaterial({ color: '#6b645a' });

export function objetoArmarios(pl: Plano, estilo: Estilo): THREE.Group {
  const g = new THREE.Group();
  const real = estilo === 'realista';
  const M = real ? materiales() : null;
  const hoja = real ? M!.hoja : maderaBoceto;
  const cuerpo = real ? new THREE.MeshStandardMaterial({ color: '#e9e5dc', roughness: 0.7 }) : interiorBoceto;
  const tirador = real ? M!.metal : tiradorBoceto;
  const marco = real ? M!.marco : boceto;

  for (const ar of pl.armarios) {
    let a = ar.a;
    let b = ar.b;
    // el eje z local debe apuntar hacia la habitación (del fondo del armario hacia el frente)
    const fx = ar.poly[0].x - ar.poly[3].x;
    const fy = ar.poly[0].y - ar.poly[3].y;
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    if (-uy * fx + ux * fy < 0) [a, b] = [b, a];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const H = ar.alto;
    const F = ar.fondo;

    const grupo = new THREE.Group();
    grupo.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
    grupo.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    g.add(grupo);

    // cuerpo (se ve por arriba en la maqueta y por las ranuras)
    pieza(grupo, cuerpo, [L, H, F - 2], [0, H / 2, -(F - 2) / 2 - 2], !real);
    // zócalo, algo metido
    pieza(grupo, real ? M!.marco : maderaBoceto, [L, ZOCALO, 1.5], [0, ZOCALO / 2, -2.2], !real);

    // hojas: puertas principales y, si es alto, altillo encima
    const n = Math.max(1, Math.round(L / ANCHO_HOJA));
    const an = (L - RANURA * (n + 1)) / n;
    const conAltillo = H > 240;
    const topePrincipal = conAltillo ? H - ALTILLO - RANURA : H - 0.5;
    const filas: [number, number, boolean][] = [[ZOCALO + RANURA, topePrincipal, true]];
    if (conAltillo) filas.push([topePrincipal + RANURA, H - 0.5, false]);
    for (const [y0, y1, conTirador] of filas) {
      for (let k = 0; k < n; k++) {
        const x = -L / 2 + RANURA + an / 2 + k * (an + RANURA);
        pieza(grupo, hoja, [an, y1 - y0, 2], [x, (y0 + y1) / 2, -0.5], !real);
        if (!conTirador) continue;
        // tirador vertical junto al canto que abre: en parejas, en los cantos que se juntan
        const haciaDerecha = n === 1 ? true : k % 2 === 0 ? k + 1 < n : false;
        const tx = x + (haciaDerecha ? an / 2 - 5 : -an / 2 + 5);
        pieza(grupo, tirador, [1.2, 30, 1.2], [tx, 105, 2.2]);
        for (const dy of [-13, 13]) pieza(grupo, tirador, [1, 1, 2], [tx, 105 + dy, 1.2]);
      }
    }

    // tapajuntas alrededor del frente
    if (real) {
      pieza(grupo, marco, [5, H, 1.5], [-L / 2 - 2.5, H / 2, 0.75]);
      pieza(grupo, marco, [5, H, 1.5], [L / 2 + 2.5, H / 2, 0.75]);
    }
  }
  return g;
}
