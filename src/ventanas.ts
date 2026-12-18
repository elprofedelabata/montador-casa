import * as THREE from 'three';
import type { Plano } from './geom';
import { boceto, materiales, pieza } from './puertas';

/**
 * Ventanas: marco con parteluz (las de más de 80 cm, de dos hojas) y cristal.
 * En Realista, marco blanco y cristal azulado casi transparente; en Boceto, marco claro con sus
 * aristas y un cristal muy suave para que se lea como ventana y no como hueco.
 */

const MARCO = 6; // ancho del marco (cm)
const FONDO_MARCO = 7;

type Estilo = 'boceto' | 'realista';

let cristalReal: THREE.Material | null = null;
const cristalBoceto = new THREE.MeshBasicMaterial({
  color: '#cfe3ee',
  transparent: true,
  opacity: 0.35,
  side: THREE.DoubleSide,
  depthWrite: false,
});

export function objetoVentanas(pl: Plano, estilo: Estilo): THREE.Group {
  const g = new THREE.Group();
  const real = estilo === 'realista';
  const marco = real ? materiales().marco : boceto;
  cristalReal ??= new THREE.MeshStandardMaterial({
    color: '#cfe3ee',
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const cristal = real ? cristalReal : cristalBoceto;

  for (const h of pl.huecos3d) {
    if (h.z0 <= 0.01) continue; // las puertas tienen su propio objeto
    const [p0, p1, p2, p3] = h.poly;
    const a = { x: (p0.x + p3.x) / 2, y: (p0.y + p3.y) / 2 };
    const b = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    const alto = h.z1 - h.z0;
    const ventana = new THREE.Group();
    ventana.position.set((a.x + b.x) / 2, (h.z0 + h.z1) / 2, (a.y + b.y) / 2);
    ventana.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    ventana.userData.enMuro = true; // va con su muro (el simulador la oculta si oculta el muro)
    const M = MARCO;
    const conAristas = !real;
    pieza(ventana, marco, [largo, M, FONDO_MARCO], [0, alto / 2 - M / 2, 0], conAristas);
    pieza(ventana, marco, [largo, M, FONDO_MARCO], [0, -alto / 2 + M / 2, 0], conAristas);
    pieza(ventana, marco, [M, alto - 2 * M, FONDO_MARCO], [-largo / 2 + M / 2, 0, 0], conAristas);
    pieza(ventana, marco, [M, alto - 2 * M, FONDO_MARCO], [largo / 2 - M / 2, 0, 0], conAristas);
    if (largo > 80) pieza(ventana, marco, [M * 1.4, alto - 2 * M, FONDO_MARCO], [0, 0, 0], conAristas); // dos hojas
    const vidrio = new THREE.Mesh(new THREE.PlaneGeometry(largo - M, alto - M), cristal);
    vidrio.renderOrder = 1;
    ventana.add(vidrio);
    g.add(ventana);
  }
  return g;
}
