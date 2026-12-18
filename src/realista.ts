import * as THREE from 'three';
import { puntoEnPoly, v, type Plano } from './geom';
import { objetoArmarios } from './armarios';
import { objetoVentanas } from './ventanas';
import { cajaG, materialReal, plantaMuro, unir } from './tres';

/**
 * Estilo "Realista" del visor: tarima de roble natural, paredes pintadas en un gris cálido, rodapié
 * blanco, ventanas con marco blanco y cristal, y techo (solo visible al pasear). Sin texturas
 * descargadas: la tarima se dibuja aquí mismo en un canvas.
 */

export const PARED = '#e4ded3';
const BLANCO = '#f6f5f1';
const ARMARIO = '#efece6';

// Tamaño real que cubre una repetición de la textura de tarima (cm)
const TARIMA_LA = 260; // a lo largo de las lamas: dos lamas de 130 cm
const TARIMA_AN = 100; // a lo ancho: 5 lamas de 20 cm

/**
 * Laminado de roble natural como el de la casa (sacado de la foto): beige tostado apagado, poco
 * contraste entre lamas, veta en llama («catedral») y vetas rectas finas, poro, y juntas muy
 * discretas. Lamas de 20 × 130 cm al tresbolillo, a lo largo del eje x del plano (las habitaciones
 * con ventana al fondo las tienen hacia la ventana, como en la foto).
 * El canvas va con las lamas en horizontal: x = a lo largo, y = a lo ancho.
 */
function texturaTarima(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const PX = 6; // píxeles por cm
  const W = TARIMA_LA * PX;
  const H = TARIMA_AN * PX;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  let semilla = 4242;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const filas = 5;
  const an = H / filas;
  const largo = W / 2;

  /** Una lama de x0 a x0 + largo y de y a y + an; si se sale por la derecha se repite por la izquierda */
  const lama = (x0: number, y: number) => {
    // tono propio de la lama: roble natural apagado, unas más claras que otras
    const tono = 33 + azar() * 5;
    const sat = 21 + azar() * 8;
    const luz = 55 + azar() * 7;
    // dibujo de la lama: líneas de veta (se reutiliza en las dos copias)
    const finas = Array.from({ length: 14 + Math.floor(azar() * 10) }, () => ({
      y: azar() * an,
      amp: 1 + azar() * 4,
      per: 80 + azar() * 260,
      fase: azar() * 6.3,
      a: 0.025 + azar() * 0.05,
      w: 0.8 + azar() * 1.6,
      osc: azar() < 0.7,
    }));
    const llamas = azar() < 0.85 ? 1 + Math.floor(azar() * 2) : 0;
    const catedrales = Array.from({ length: llamas }, () => ({
      x: largo * (0.1 + azar() * 0.8),
      y: an * (0.3 + azar() * 0.4),
      L: largo * (0.12 + azar() * 0.16),
      capas: 4 + Math.floor(azar() * 4),
      paso: 5 + azar() * 6, // separación entre anillos, en px
    }));
    // manchas largas y difusas: el «dibujo» que se ve de lejos
    const vetasAnchas = Array.from({ length: 4 + Math.floor(azar() * 4) }, () => ({
      y: azar() * an,
      w: 8 + azar() * 30,
      x0: azar() * largo * 0.6,
      l: largo * (0.3 + azar() * 0.7),
      a: 0.05 + azar() * 0.08,
      claro: azar() < 0.45,
    }));
    const poro = Array.from({ length: 700 }, () => [azar() * largo, azar() * an, 2 + azar() * 7, azar()]);

    for (const desp of [0, -W]) {
      const x = x0 + desp;
      if (x + largo < 0 || x > W) continue;
      g.save();
      g.beginPath();
      g.rect(x, y, largo, an);
      g.clip();
      // base con una variación suave a lo largo
      const grad = g.createLinearGradient(x, 0, x + largo, 0);
      grad.addColorStop(0, `hsl(${tono}, ${sat}%, ${luz - 1.5}%)`);
      grad.addColorStop(0.5, `hsl(${tono + 1}, ${sat + 2}%, ${luz + 1.5}%)`);
      grad.addColorStop(1, `hsl(${tono}, ${sat}%, ${luz - 1}%)`);
      g.fillStyle = grad;
      g.fillRect(x, y, largo, an);
      // vetas anchas y difusas
      g.save();
      g.filter = 'blur(6px)';
      for (const v of vetasAnchas) {
        g.fillStyle = v.claro ? `rgba(232,216,190,${v.a})` : `rgba(88,70,50,${v.a})`;
        g.fillRect(x + v.x0, y + v.y - v.w / 2, v.l, v.w);
      }
      g.restore();
      // vetas finas casi rectas
      for (const v of finas) {
        g.beginPath();
        for (let t = 0; t <= largo; t += 10) {
          const py = y + v.y + Math.sin(t / v.per + v.fase) * v.amp;
          if (t) g.lineTo(x + t, py);
          else g.moveTo(x + t, py);
        }
        g.strokeStyle = v.osc ? `rgba(92,74,52,${v.a})` : `rgba(240,228,208,${v.a})`;
        g.lineWidth = v.w;
        g.stroke();
      }
      // veta en llama: líneas que se cierran en arco hacia un punto
      for (const c of catedrales) {
        for (let k = -c.capas; k <= c.capas; k++) {
          if (!k) continue;
          const o = k * c.paso;
          g.beginPath();
          for (let t = -c.L * 3; t <= c.L * 3; t += 6) {
            const bulto = Math.exp(-((t / c.L) ** 2));
            const py = y + c.y + o * (1 - 0.85 * bulto) + Math.sign(k) * bulto * 2;
            const px = x + c.x + t;
            if (t === -c.L * 3) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.strokeStyle = `rgba(84,66,45,${0.08 + (1 - Math.abs(k) / c.capas) * 0.12})`;
          g.lineWidth = 1.5 + azar() * 2;
          g.stroke();
        }
      }
      // poro: trazos muy cortos a lo largo de la veta
      for (const [px, py, l, a] of poro) {
        g.fillStyle = `rgba(80,64,46,${0.05 + a * 0.1})`;
        g.fillRect(x + px, y + py, l, 0.8);
      }
      // juntas: microbisel apenas marcado en los cantos largos, más suave en las testas
      g.fillStyle = 'rgba(70,56,40,0.28)';
      g.fillRect(x, y, largo, 1.2);
      g.fillStyle = 'rgba(255,245,228,0.10)';
      g.fillRect(x, y + 1.2, largo, 1);
      g.fillStyle = 'rgba(70,56,40,0.16)';
      g.fillRect(x, y, 1.2, an);
      g.restore();
    }
  };

  for (let i = 0; i < filas; i++) {
    const inicio = azar() * W;
    lama(inicio, i * an);
    lama(inicio + largo, i * an);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // las UV del suelo están en cm: una repetición cada TARIMA_LA (x) × TARIMA_AN (y)
  tex.repeat.set(1 / TARIMA_LA, 1 / TARIMA_AN);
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
  // laminado de acabado satinado (en la foto da un reflejo suave de la ventana)
  const suelo = new THREE.MeshStandardMaterial({ map: texturaTarima(renderer), roughness: 0.48, metalness: 0 });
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
