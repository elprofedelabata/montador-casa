import * as THREE from 'three';
import { puntoEnPoly, v, type Plano } from './geom';
import { objetoArmarios } from './armarios';
import { objetoVentanas } from './ventanas';
import { cajaG, materialReal, plantaMuro, unir } from './tres';

/**
 * Estilo "Realista" del visor: tarima de roble claro, paredes pintadas en un gris cálido, rodapié
 * blanco, ventanas con marco blanco y cristal, y techo (solo visible al pasear). Sin texturas
 * descargadas: la tarima se dibuja aquí mismo en un canvas.
 */

export const PARED = '#e4ded3';
const BLANCO = '#f6f5f1';
const ARMARIO = '#efece6';

// Tamaño real que cubre una repetición de la textura de tarima (cm)
const TARIMA_AN = 100; // 5 lamas de 20 cm
const TARIMA_LA = 260; // dos lamas de 130 cm a lo largo

/** Tarima laminada de roble claro: lamas de 20 × 130 cm con veta, juntas al tresbolillo. */
function texturaTarima(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1024;
  const H = Math.round((W * TARIMA_LA) / TARIMA_AN);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  let semilla = 12345;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const columnas = 5;
  const an = W / columnas;

  /** Una lama de y0 a y1 (puede salirse por abajo: se repite arriba para que la textura case) */
  const lama = (x: number, y0: number, largo: number) => {
    for (const desp of [0, -H]) {
      const y = y0 + desp;
      if (y + largo < 0 || y > H) continue;
      g.save();
      g.beginPath();
      g.rect(x, y, an, largo);
      g.clip();
      // tono base con ligeras variaciones entre lamas
      const l = 66 + azar() * 7;
      const sat = 32 + azar() * 10;
      g.fillStyle = `hsl(${32 + azar() * 5}, ${sat}%, ${l}%)`;
      g.fillRect(x, y, an, largo);
      // vetas: líneas largas onduladas, muy suaves
      const vetas = 26 + Math.floor(azar() * 12);
      for (let k = 0; k < vetas; k++) {
        const vx = x + azar() * an;
        const amp = 2 + azar() * 6;
        const per = 120 + azar() * 260;
        const fase = azar() * Math.PI * 2;
        g.beginPath();
        for (let t = 0; t <= largo; t += 8) {
          const px = vx + Math.sin(t / per + fase) * amp;
          if (t) g.lineTo(px, y + t);
          else g.moveTo(px, y + t);
        }
        g.strokeStyle = `rgba(${110 + azar() * 30}, ${70 + azar() * 20}, 40, ${0.05 + azar() * 0.09})`;
        g.lineWidth = 0.8 + azar() * 2.2;
        g.stroke();
      }
      // algún nudo suave
      if (azar() < 0.5) {
        const nx = x + an * (0.2 + azar() * 0.6);
        const ny = y + largo * azar();
        const grad = g.createRadialGradient(nx, ny, 0, nx, ny, 10 + azar() * 10);
        grad.addColorStop(0, 'rgba(110,70,35,0.28)');
        grad.addColorStop(1, 'rgba(110,70,35,0)');
        g.fillStyle = grad;
        g.fillRect(nx - 30, ny - 30, 60, 60);
      }
      // juntas: un poco más oscuras en los bordes de la lama
      g.strokeStyle = 'rgba(90,62,35,0.35)';
      g.lineWidth = 2;
      g.strokeRect(x + 1, y + 1, an - 2, largo - 2);
      g.restore();
    }
  };

  const largo = H / 2; // dos lamas por columna en cada repetición
  for (let i = 0; i < columnas; i++) {
    const inicio = azar() * H;
    lama(i * an, inicio, largo);
    lama(i * an, inicio + largo, largo);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // las UV del suelo están en cm: una repetición cada TARIMA_AN × TARIMA_LA
  tex.repeat.set(1 / TARIMA_AN, 1 / TARIMA_LA);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

/** Baldosa de exterior: piezas de 30 × 30 cm en gris piedra cálido, cada una con su matiz */
function texturaBaldosa(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const N = 512;
  const piezas = 4; // por lado: la textura cubre 120 × 120 cm
  const lado = N / piezas;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  let semilla = 4242;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  for (let j = 0; j < piezas; j++)
    for (let i = 0; i < piezas; i++) {
      g.fillStyle = `hsl(${30 + azar() * 8}, ${9 + azar() * 6}%, ${64 + azar() * 6}%)`;
      g.fillRect(i * lado, j * lado, lado, lado);
      for (let k = 0; k < 500; k++) {
        g.fillStyle = `rgba(${azar() < 0.5 ? '255,255,255' : '70,60,50'},${azar() * 0.08})`;
        g.fillRect(i * lado + azar() * lado, j * lado + azar() * lado, 2, 2);
      }
    }
  // juntas
  g.strokeStyle = 'rgba(90,82,72,0.55)';
  g.lineWidth = 3;
  for (let k = 0; k <= piezas; k++) {
    g.beginPath();
    g.moveTo(k * lado, 0);
    g.lineTo(k * lado, N);
    g.moveTo(0, k * lado);
    g.lineTo(N, k * lado);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 120, 1 / 120);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

/** Casa en estilo realista. El techo va en un grupo aparte (`techo`) para mostrarlo solo al pasear. */
export function objetoCasaRealista(pl: Plano, renderer: THREE.WebGLRenderer) {
  const g = new THREE.Group();
  const H = pl.altura;
  const pared = materialReal(PARED, 0.95);
  const blanco = materialReal(BLANCO, 0.6);

  // muros (las caras de cajas solapadas coinciden y no se notan)
  for (const w of pl.muros3d) {
    if (w.color) continue; // armarios empotrados: se dibujan aparte, como armarios
    const b = new THREE.Mesh(cajaG, pared);
    b.scale.set(w.largo, w.z1 - w.z0, w.grosor);
    b.position.set(w.c.x, (w.z0 + w.z1) / 2, w.c.y);
    b.rotation.y = -w.ang;
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  }

  // remate gris en lo alto de los muros, como el corte de una maqueta (ayuda a leerla desde arriba)
  try {
    const arriba = unir(pl.muros3d.filter((w) => !w.color && w.z1 >= H - 0.01).map(plantaMuro));
    const corte = materialReal('#8f8a82', 0.9);
    for (const poly of arriba) {
      const [exterior, ...huecos] = poly.map((anillo) => anillo.map(([x, y]) => new THREE.Vector2(x, -y)));
      const forma = new THREE.Shape(exterior);
      forma.holes = huecos.map((h) => new THREE.Path(h));
      const geo = new THREE.ShapeGeometry(forma);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, corte);
      m.position.y = H + 0.3;
      g.add(m);
    }
  } catch (err) {
    console.warn('No se pudo calcular el remate de los muros', err);
  }

  // suelo de tarima en las estancias; baldosa de exterior en la terraza
  const suelo = new THREE.MeshStandardMaterial({ map: texturaTarima(renderer), roughness: 0.55, metalness: 0 });
  const sueloFuera = new THREE.MeshStandardMaterial({ map: texturaBaldosa(renderer), roughness: 0.85, metalness: 0 });
  // al techo apenas le llega luz desde abajo: algo de luz propia para que se vea blanco
  const techoMat = new THREE.MeshStandardMaterial({
    color: '#fbfbf9',
    emissive: '#cfccc5',
    roughness: 1,
    side: THREE.DoubleSide,
  });
  const techo = new THREE.Group();
  for (const e of pl.estancias) {
    const forma = new THREE.Shape(e.poly.map((q) => new THREE.Vector2(q.x, -q.y)));
    const geo = new THREE.ShapeGeometry(forma);
    geo.rotateX(-Math.PI / 2);
    const s = new THREE.Mesh(geo, e.exterior ? sueloFuera : suelo);
    s.position.y = 0.2;
    s.receiveShadow = true;
    g.add(s);
    if (e.exterior) continue; // al aire libre: sin techo
    const t = new THREE.Mesh(geo, techoMat); // por las dos caras: se ve desde abajo
    t.position.y = H;
    techo.add(t);
  }

  // rodapié blanco de 7 cm en la cara de las paredes que da a una estancia
  try {
    const base = unir(pl.muros3d.filter((w) => !w.color && !w.antepecho && w.z0 <= 0.01).map(plantaMuro));
    const interiores = pl.estancias.filter((e) => !e.exterior); // fuera no hay rodapié
    for (const poly of base)
      for (const anillo of poly)
        for (let i = 0; i + 1 < anillo.length; i++) {
          const [ax, ay] = anillo[i];
          const [bx, by] = anillo[i + 1];
          const largo = Math.hypot(bx - ax, by - ay);
          if (largo < 2) continue;
          const ux = (bx - ax) / largo;
          const uy = (by - ay) / largo;
          const mx = (ax + bx) / 2;
          const my = (ay + by) / 2;
          for (const lado of [1, -1]) {
            const q = v(mx - uy * lado * 3, my + ux * lado * 3);
            if (!interiores.some((e) => puntoEnPoly(q, e.poly))) continue;
            const r = new THREE.Mesh(cajaG, blanco);
            r.scale.set(largo, 7, 1.2);
            r.position.set(mx - uy * lado * 0.6, 3.5, my + ux * lado * 0.6);
            r.rotation.y = -Math.atan2(uy, ux);
            g.add(r);
            break;
          }
        }
  } catch (err) {
    console.warn('No se pudo calcular el rodapié', err);
  }

  g.add(objetoVentanas(pl, 'realista'));
  g.add(objetoArmarios(pl, 'realista'));

  return { casa: g, techo };
}
