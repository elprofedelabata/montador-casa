/**
 * PLANO DE LA CASA — fijo: se edita aquí, a mano, no desde la app.
 *
 * Unidades: centímetros.
 * Origen (0,0) arriba a la izquierda del plano; x crece hacia la derecha, y hacia abajo.
 * Cada pared se define por su EJE (la línea central) y su grosor.
 *
 * Se va completando estancia a estancia con las medidas reales.
 */

export type P = [number, number];

export interface Pared {
  id: string;
  de: P;
  a: P;
  grosor: number;
  /** altura, si es un muro bajo (antepecho de terraza…); por defecto, hasta el techo */
  alto?: number;
}

export interface Hueco {
  /** id de la pared donde está el hueco */
  pared: string;
  /** distancia (cm) desde el punto `de` de la pared hasta donde empieza el hueco */
  desde: number;
  ancho: number;
  tipo: 'puerta' | 'ventana' | 'armario';
  /** altura del hueco; por defecto puerta 210, ventana 120, armario hasta el techo */
  alto?: number;
  /** altura desde el suelo; por defecto puerta 0, ventana 90 */
  alfeizar?: number;
  /** puertas: la de entrada a la casa (el paseo empieza delante de ella, por fuera) */
  principal?: boolean;
  /** puertas: con cristal (balconeras), en vez de hoja maciza */
  acristalada?: boolean;
  /** puertas: número de hojas (por defecto 1; con 2, cada hoja mide la mitad y abren desde los extremos) */
  hojas?: 1 | 2;
  /** puertas: en qué extremo del hueco está la bisagra (por defecto 'inicio'; no se usa con 2 hojas) */
  bisagra?: 'inicio' | 'fin';
  /** puertas y armarios: hacia qué lado de la pared abre (1 o -1; si sale al revés, cámbialo) */
  abre?: 1 | -1;
  /** armarios empotrados: profundidad hacia dentro del muro, desde la cara de la habitación (por defecto 60) */
  fondo?: number;
}

export interface Estancia {
  nombre: string;
  poligono: P[];
  /** dónde escribir el nombre (por defecto, el centro del polígono) */
  etiqueta?: P;
  /** al aire libre (terraza): suelo de exterior y sin techo */
  exterior?: boolean;
}

/** Pilar o columna: rectángulo macizo de suelo a techo. x, y: esquina superior izquierda. */
export interface Pilar {
  x: number;
  y: number;
  an: number;
  fo: number;
}

export interface Casa {
  alturaParedes: number;
  paredes: Pared[];
  huecos: Hueco[];
  pilares?: Pilar[];
  estancias: Estancia[];
  /** punto donde empieza el paseo en el modo Ver */
  inicioPaseo?: P;
}

/** Paredes consecutivas uniendo puntos. Los ids quedan prefijo1, prefijo2, … */
export function tramo(prefijo: string, puntos: P[], grosor: number, cerrado = false): Pared[] {
  const n = cerrado ? puntos.length : puntos.length - 1;
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefijo}${i + 1}`,
    de: puntos[i],
    a: puntos[(i + 1) % puntos.length],
    grosor,
  }));
}

// Medidas INTERIORES en cm. Las paredes se definen por su eje, así que el eje
// queda medio grosor (E) por fuera de la cara interior.
// Origen (0,0): esquina interior superior izquierda de la entrada.
const G = 15; // grosor de los muros (provisional, hasta saber el real)
const E = G / 2;

// ---- Entrada: 161 × 195 ----  interior de (0,0) a (161,195)
const ENTRADA = { an: 161, fo: 195 };
// ---- Pasillo 1: 107 de ancho, 302 de largo ----  sale hacia la izquierda desde la esquina
// superior izquierda de la entrada: interior de (-302,0) a (0,107)
const PASILLO1 = { an: 107, largo: 302 };
// ---- Pasillo 2: 102 de ancho, 617 de largo ----  sale hacia arriba desde la esquina
// superior izquierda del pasillo 1: interior de (-302,-617) a (-200,0)
const PASILLO2 = { an: 102, largo: 617 };
// ---- Habitación 1: 429 × 221 ----  encima del pasillo 1 y la entrada, pegada al pasillo 2
// (comparte con él su pared izquierda y con el pasillo 1 la de abajo)
const HAB1 = { an: 429, fo: 221 };

const X1 = -PASILLO1.largo; // cara izquierda de los dos pasillos
const X2 = X1 + PASILLO2.an; // cara derecha del pasillo 2
const Y2 = -PASILLO2.largo; // fondo del pasillo 2
const H1x0 = X2 + G; // cara izquierda de la habitación 1 (al otro lado del muro del pasillo 2)
const H1x1 = H1x0 + HAB1.an; // cara derecha
const H1y1 = -G; // cara de abajo (al otro lado del muro del pasillo 1)
const H1y0 = H1y1 - HAB1.fo; // cara de arriba
const COL = 21; // columna cuadrada en la esquina superior derecha de la habitación 1
// ---- Habitación 2: 576 × 236 ----  a la izquierda del pasillo 2 (comparte con él su pared derecha).
// Su borde de abajo está alineado con el de la habitación 1. Su puerta está a 134 cm de la esquina
// inferior derecha de la habitación (medida a la esquina de los pasillos: 257, sale 256 al alinear).
const HAB2 = { an: 576, fo: 236 };
const H2x1 = X1 - G; // cara derecha
const H2x0 = H2x1 - HAB2.an; // cara izquierda
const H2y1 = H1y1; // cara de abajo, alineada con la habitación 1
const H2y0 = H2y1 - HAB2.fo; // cara de arriba
const P2y = H2y1 - 134; // extremo inferior de la puerta de la habitación 2
// ---- Salón ----  encima de la habitación 2 (comparte con ella su pared de abajo) y a la izquierda
// del pasillo 2 (comparte con él su pared derecha). Medido 579 × 361 provisionalmente; alineado
// a la izquierda con la habitación 2 y arriba con el fondo del pasillo 2, queda en 576 × 351.
const SLx1 = X1 - G; // cara derecha
const SLx0 = H2x0; // cara izquierda, alineada con la habitación 2
const SLy1 = H2y0 - G; // cara de abajo
const SLy0 = Y2; // cara de arriba, alineada con el fondo del pasillo 2
// La esquina superior izquierda del salón tiene un entrante de 138 de ancho. Su borde de abajo está
// a 63 del techo en los primeros 105 cm desde la pared izquierda y baja 11 cm más en el resto (33 cm),
// junto a la pared vertical del entrante.
const SLmx = SLx0 + 138; // cara vertical del entrante
const SLmy = SLy0 + 63; // borde de abajo, tramo izquierdo
const SLm2x = SLx0 + 105; // donde baja el escalón
const SLm2y = SLmy + 11; // borde de abajo, tramo derecho
const SLcol = { an: 29, fo: 67 }; // saliente de pared en la esquina superior derecha del salón
// ---- Cocina: 429 × 196 ----  encima de la habitación 1 (comparte con ella su pared de abajo) y a la
// derecha del pasillo 2 (comparte con él su pared izquierda). Medida de 425 de ancho, igualada con la
// habitación 1. Su puerta está a 13 cm de su esquina superior izquierda (medida a la esquina entre
// pasillos: 347; al cuadrar con la cocina sale 345).
const COCINA = { fo: 196 };
const CCx0 = X2 + G; // cara izquierda
const CCx1 = H1x1; // cara derecha, alineada con la habitación 1
const CCy1 = H1y0 - G; // cara de abajo
const CCy0 = CCy1 - COCINA.fo; // cara de arriba
// ---- Baño 1: 244 × 150 ----  encima de la cocina y a la derecha del pasillo 2 (comparte con él su pared
// izquierda). Su puerta está 5 cm por encima de su esquina inferior izquierda y 29 cm por encima de la
// puerta de la cocina: las dos medidas cuadran si el tabique entre cocina y baño mide 11 cm (13 + 11 + 5 = 29).
const TAB_CB = 11; // tabique cocina–baño 1
const BANO1 = { an: 244, fo: 150 };
const B1x0 = X2 + G; // cara izquierda
const B1x1 = B1x0 + BANO1.an; // cara derecha
const B1y1 = CCy0 - TAB_CB; // cara de abajo
const B1y0 = B1y1 - BANO1.fo; // cara de arriba
const PB1y = B1y1 - 5; // extremo inferior de la puerta del baño 1
// ---- Dormitorio principal ----  de momento solo su entrada: un rectángulo estrecho de 101 × 301 justo
// encima del pasillo 2 (comparten la pared del fondo del pasillo, donde está la puerta) y alineado
// con su pared izquierda. Más adelante se amplía con el resto del dormitorio.
const DORM_ENTRADA = { an: 101, fo: 301 };
const DPx0 = X1; // cara izquierda, en línea con la de los pasillos
const DPx1 = DPx0 + DORM_ENTRADA.an; // cara derecha
const DPy1 = Y2 - G; // cara de abajo (al otro lado del muro del fondo del pasillo 2)
const DPy0 = DPy1 - DORM_ENTRADA.fo; // cara de arriba
// Ampliación: rectángulo abierto a la derecha de la entrada, alineado con su pared de arriba. Medido
// 243 × 245; su esquina inferior derecha se alinea con la pared derecha del baño 1, así que el ancho
// queda en 260.
const DORM_ZONA2 = { fo: 245 };
const DZx1 = B1x1; // cara derecha, en línea con la del baño 1
const DZy1 = DPy0 + DORM_ZONA2.fo; // cara de abajo
// Ampliación 2: rectángulo abierto de 122 × 118 a la derecha de la zona anterior, 75 cm por debajo
// de la pared de arriba del dormitorio
const DORM_ZONA3 = { an: 122, fo: 118, bajada: 75 };
const D3x1 = DZx1 + DORM_ZONA3.an; // cara derecha
const D3y0 = DPy0 + DORM_ZONA3.bajada; // cara de arriba
const D3y1 = D3y0 + DORM_ZONA3.fo; // cara de abajo
const DPcol = { an: 9, fo: 12 }; // columna en la esquina superior izquierda del dormitorio principal
const DPvent = 111; // la ventana de la pared izquierda empieza 111 cm por encima de la esquina inferior izquierda
// ---- Terraza ----  trapecio delante de la puerta doble del salón. Abajo, el muro de arriba del salón;
// a la izquierda, un lado de 95 cm que sigue recta la pared del entrante del salón (la que queda cerca
// de la puerta); a la derecha, la pared izquierda del dormitorio principal, hasta el punto medio entre
// lo alto de su ventana y su esquina superior izquierda; arriba, el borde inclinado que une los dos.
// Los lados libres llevan un antepecho de obra de 100 cm.
const TERRAZA = { izq: 95 };
const ANTEPECHO = { grosor: 10, alto: 100 };
const TRy1 = Y2 - G; // suelo de la terraza: al otro lado del muro de arriba del salón
const TRx0 = SLmx; // lado izquierdo, en línea con la cara de la pared del entrante del salón
const TRx1 = X1 - G; // lado derecho: cara exterior de la pared izquierda del dormitorio
const TRyDer = (DPy1 - DPvent - 127 + DPy0) / 2; // entre lo alto de la ventana del dormitorio y su esquina superior
const TRa: P = [TRx0, TRy1 - TERRAZA.izq]; // esquina de arriba a la izquierda
const TRb: P = [TRx1, TRyDer]; // esquina de arriba a la derecha
const TRant = (() => {
  // antepecho del borde inclinado: su eje va medio grosor por fuera de la terraza
  const AE = ANTEPECHO.grosor / 2;
  const dx = TRb[0] - TRa[0];
  const dy = TRb[1] - TRa[1];
  const l = Math.hypot(dx, dy);
  const nx = dy / l; // normal hacia fuera del borde inclinado
  const ny = -dx / l;
  const enBorde = (x: number): P => {
    const t = (x - (TRa[0] + nx * AE)) / dx;
    return [x, TRa[1] + ny * AE + dy * t];
  };
  // el lado izquierdo es la prolongación de la pared del entrante del salón (mismo eje y grosor)
  return { xIzq: SLmx - E, esquina: enBorde(SLmx - E), contraDormitorio: enBorde(X1 - E) };
})();
// Armarios empotrados alrededor de la zona de 122 (fondos deducidos del plano, pendientes de medir):
// uno encima, hasta la pared de arriba del dormitorio, y otro a la derecha, hasta la línea de la
// pared derecha de la cocina y el baño en suite.
const ARM_ARRIBA_FONDO = DORM_ZONA3.bajada; // 75
// ---- Baño en suite: 170 × 216 ----  debajo de la zona de 122 del dormitorio (su puerta está en la pared
// de abajo de esa zona) y a la derecha de la pared recta que separa el dormitorio y el baño 1.
// Medido 164 de ancho; se amplía 6 cm para alinear su pared derecha con la de la cocina, y esos 6 cm
// quedan a la izquierda de la puerta. Desde el dormitorio la puerta queda a 12 cm de la pared derecha
// (medido: 3; la diferencia está pendiente de revisar).
const SUITE = { fo: 216, puertaDesdeIzq: 6 };
const BSx0 = DZx1 + G; // cara izquierda (al otro lado de la pared del dormitorio / baño 1)
const BSx1 = CCx1; // cara derecha, en línea con la de la cocina
const BSy0 = D3y1 + G; // cara de arriba (al otro lado de la pared de abajo de la zona de 122)
const BSy1 = BSy0 + SUITE.fo; // cara de abajo

export const CASA: Casa = {
  alturaParedes: 250,

  paredes: [
    // pared de arriba del pasillo 1 y la entrada, que es también la de abajo de la habitación 1 (de izquierda a derecha)
    { id: 'arriba', de: [X2 + E, -E], a: [H1x1 + E, -E], grosor: G },
    // entrada
    { id: 'ent-der', de: [ENTRADA.an + E, -E], a: [ENTRADA.an + E, ENTRADA.fo + E], grosor: G }, // de arriba abajo
    { id: 'ent-abajo', de: [ENTRADA.an + E, ENTRADA.fo + E], a: [-E, ENTRADA.fo + E], grosor: G }, // de derecha a izquierda
    { id: 'ent-izq', de: [-E, ENTRADA.fo + E], a: [-E, PASILLO1.an + E], grosor: G }, // de abajo arriba
    // pasillo 1
    { id: 'p1-abajo', de: [-E, PASILLO1.an + E], a: [X1 - E, PASILLO1.an + E], grosor: G }, // de derecha a izquierda
    // pared izquierda corrida de los dos pasillos, que es también la derecha del salón (de abajo arriba)
    { id: 'pas-izq', de: [X1 - E, PASILLO1.an + E], a: [X1 - E, Y2 - E], grosor: G },
    // pasillo 2
    { id: 'p2-fondo', de: [X1 - E, Y2 - E], a: [X2 + E, Y2 - E], grosor: G }, // de izquierda a derecha
    // dormitorio principal (en construcción): parte estrecha de la entrada + zona a su derecha
    { id: 'dp-izq', de: [X1 - E, Y2 - E], a: [X1 - E, DPy0 - E], grosor: G }, // de abajo arriba
    // pared de arriba del dormitorio, que sigue por detrás de los armarios (de izquierda a derecha)
    { id: 'dp-arriba', de: [X1 - E, DPy0 - E], a: [BSx1 + E, DPy0 - E], grosor: G },
    // pared derecha exterior, por detrás del armario de la derecha, hasta el baño en suite (de arriba abajo)
    { id: 'dp-der-ext', de: [BSx1 + E, DPy0 - E], a: [BSx1 + E, D3y1 + E], grosor: G },
    // derecha de la zona 2, interrumpida donde se abre la zona 3 (de arriba abajo)
    { id: 'dp-zona2-der', de: [DZx1 + E, DPy0 - E], a: [DZx1 + E, D3y0 - E], grosor: G },
    { id: 'dp-zona3-arriba', de: [DZx1 + E, D3y0 - E], a: [D3x1 + E, D3y0 - E], grosor: G },
    { id: 'dp-zona3-der', de: [D3x1 + E, D3y0 - E], a: [D3x1 + E, D3y1 + E], grosor: G },
    // pared de abajo de la zona de 122, que sigue a la derecha como pared de arriba del baño en suite
    // (de derecha a izquierda)
    { id: 'dp-zona3-abajo', de: [BSx1 + E, D3y1 + E], a: [DZx1 + E, D3y1 + E], grosor: G },
    // pared recta entre el dormitorio (y el baño 1) y el baño en suite; abajo enlaza con la del baño 1
    { id: 'dp-zona2-der-b', de: [DZx1 + E, D3y1 + E], a: [DZx1 + E, B1y0 - E], grosor: G },
    { id: 'dp-zona2-abajo', de: [DZx1 + E, DZy1 + E], a: [DPx1 + E, DZy1 + E], grosor: G }, // de derecha a izquierda
    { id: 'dp-der', de: [DPx1 + E, DZy1 + E], a: [DPx1 + E, Y2 - E], grosor: G }, // de arriba abajo
    { id: 'p2-der', de: [X2 + E, Y2 - E], a: [X2 + E, -E], grosor: G }, // de arriba abajo
    // habitación 1
    { id: 'h1-arriba', de: [X2 + E, H1y0 - E], a: [H1x1 + E, H1y0 - E], grosor: G }, // de izquierda a derecha
    { id: 'h1-der', de: [H1x1 + E, H1y0 - E], a: [H1x1 + E, -E], grosor: G }, // de arriba abajo
    // habitación 2
    { id: 'h2-arriba', de: [H2x0 - E, H2y0 - E], a: [X1 - E, H2y0 - E], grosor: G }, // de izquierda a derecha
    { id: 'h2-izq', de: [H2x0 - E, H2y1 + E], a: [H2x0 - E, H2y0 - E], grosor: G }, // de abajo arriba
    { id: 'h2-abajo', de: [H2x0 - E, H2y1 + E], a: [X1 - E, H2y1 + E], grosor: G }, // de izquierda a derecha
    // cocina (la de abajo es h1-arriba y la izquierda p2-der)
    // tabique entre la cocina y el baño 1 (de izquierda a derecha)
    { id: 'coc-arriba', de: [X2 + E, CCy0 - TAB_CB / 2], a: [CCx1 + E, CCy0 - TAB_CB / 2], grosor: TAB_CB },
    // pared derecha de la cocina, en línea con la de la habitación 1 (de arriba abajo)
    { id: 'coc-der', de: [CCx1 + E, CCy0 - E], a: [CCx1 + E, H1y0 - E], grosor: G },
    // baño 1 (la de abajo es coc-arriba y la izquierda p2-der)
    { id: 'b1-arriba', de: [X2 + E, B1y0 - E], a: [B1x1 + E, B1y0 - E], grosor: G }, // de izquierda a derecha
    { id: 'b1-der', de: [B1x1 + E, B1y0 - E], a: [B1x1 + E, CCy0 - TAB_CB / 2], grosor: G }, // de arriba abajo
    // baño en suite (arriba: dp-zona3-abajo; izquierda: dp-zona2-der-b / b1-der)
    { id: 'bs-der', de: [BSx1 + E, D3y1 + E], a: [BSx1 + E, BSy1 + E], grosor: G }, // de arriba abajo
    { id: 'bs-abajo', de: [BSx1 + E, BSy1 + E], a: [DZx1 + E, BSy1 + E], grosor: G }, // de derecha a izquierda
    // terraza: antepecho del lado izquierdo y del borde inclinado
    { id: 'ter-izq', de: [TRant.xIzq, Y2 - E], a: TRant.esquina, grosor: G, alto: ANTEPECHO.alto },
    { id: 'ter-borde', de: TRant.esquina, a: TRant.contraDormitorio, grosor: ANTEPECHO.grosor, alto: ANTEPECHO.alto },
    // salón (la de abajo es h2-arriba y la derecha pas-izq)
    { id: 'sal-arriba', de: [SLmx - E, SLy0 - E], a: [X1 - E, SLy0 - E], grosor: G }, // de izquierda a derecha
    { id: 'sal-izq', de: [SLx0 - E, SLy1 + E], a: [SLx0 - E, SLmy - E], grosor: G }, // de abajo arriba
    // contorno del entrante, de la pared izquierda a la de arriba
    { id: 'sal-entrante-h1', de: [SLx0 - E, SLmy - E], a: [SLm2x + E, SLmy - E], grosor: G },
    { id: 'sal-entrante-escalon', de: [SLm2x + E, SLmy - E], a: [SLm2x + E, SLm2y - E], grosor: G },
    { id: 'sal-entrante-h2', de: [SLm2x + E, SLm2y - E], a: [SLmx - E, SLm2y - E], grosor: G },
    { id: 'sal-entrante-v', de: [SLmx - E, SLm2y - E], a: [SLmx - E, SLy0 - E], grosor: G },
  ],

  huecos: [
    // puerta de 99 cm en la pared corta de abajo de la entrada, a 10 cm de la esquina izquierda
    // (interior x 10 → 109), bisagra junto a esa esquina, abre hacia dentro
    { pared: 'ent-abajo', desde: ENTRADA.an + E - 109, ancho: 99, tipo: 'puerta', bisagra: 'fin', abre: 1, principal: true },
    // armario empotrado de 136 cm centrado en la pared derecha de la entrada (29,5 cm a cada esquina)
    { pared: 'ent-der', desde: E + (ENTRADA.fo - 136) / 2, ancho: 136, tipo: 'armario', abre: 1 },
    // puerta de 89 cm entre el fondo del pasillo 2 y el dormitorio principal, centrada en la pared de abajo
    // del dormitorio (6 cm a cada lado); abre hacia el dormitorio
    { pared: 'p2-fondo', desde: E + 6, ancho: 89, tipo: 'puerta', abre: -1 },
    // puerta de 89 cm de la habitación 1, en la pared de arriba del pasillo 1, a 108 cm de la esquina
    // donde gira el pasillo (cara del pasillo 2, x = X2); abre hacia la habitación
    { pared: 'arriba', desde: 108 - E, ancho: 89, tipo: 'puerta', abre: -1 },
    // ventana doble de 127 cm en la pared derecha de la habitación 1, a 48 cm de la esquina inferior derecha
    // (la pared va de arriba abajo, así que se mide desde su extremo de arriba)
    { pared: 'h1-der', desde: HAB1.fo + E - 48 - 127, ancho: 127, tipo: 'ventana' },
    // puerta de 89 cm de la habitación 2, en la pared izquierda de los pasillos (que va de abajo arriba
    // desde y = 107 + E); abre hacia la habitación
    { pared: 'pas-izq', desde: PASILLO1.an + E - P2y, ancho: 89, tipo: 'puerta', abre: -1 },
    // ventana doble de 127 cm en la pared izquierda de la habitación 2, a 50 cm de la esquina inferior izquierda
    // (la pared va de abajo arriba)
    { pared: 'h2-izq', desde: E + 50, ancho: 127, tipo: 'ventana' },
    // puerta doble de 142 cm del salón al pasillo, 10 cm por encima de la esquina inferior derecha del salón;
    // abre hacia el salón
    { pared: 'pas-izq', desde: PASILLO1.an + E - (SLy1 - 10), ancho: 142, tipo: 'puerta', hojas: 2, abre: -1 },
    // puerta doble de 160 cm a la terraza, en la pared de arriba del salón, a 52 cm de la esquina que forma
    // la pared del entrante; abre hacia el salón
    { pared: 'sal-arriba', desde: E + 52, ancho: 160, tipo: 'puerta', hojas: 2, abre: 1, acristalada: true },
    // puerta de 89 cm de la cocina, en la pared derecha del pasillo 2 (que va de arriba abajo desde
    // y = Y2 - E), 13 cm por debajo de la esquina superior izquierda de la cocina; abre hacia la cocina
    { pared: 'p2-der', desde: CCy0 + 13 - (Y2 - E), ancho: 89, tipo: 'puerta', abre: -1 },
    // ventana de 127 cm en la pared derecha de la cocina, a 32 cm de su esquina superior derecha
    // (la pared va de arriba abajo)
    { pared: 'coc-der', desde: E + 32, ancho: 127, tipo: 'ventana' },
    // puerta de 89 cm del baño 1, en la pared derecha del pasillo 2, 5 cm por encima de la esquina
    // inferior izquierda del baño; abre hacia el baño
    { pared: 'p2-der', desde: PB1y - 89 - (Y2 - E), ancho: 89, tipo: 'puerta', abre: -1 },
    // ventana doble de 127 cm en la pared izquierda del salón, 44 cm por encima de su esquina inferior
    // izquierda (la pared va de abajo arriba)
    { pared: 'sal-izq', desde: E + 44, ancho: 127, tipo: 'ventana' },
    // ventana doble de 127 cm en la pared izquierda del dormitorio principal, 111 cm por encima de su esquina
    // inferior izquierda (la pared va de abajo arriba desde el fondo del pasillo 2)
    { pared: 'dp-izq', desde: Y2 - E - (DPy1 - DPvent), ancho: 127, tipo: 'ventana' },
    // armario empotrado encima de la zona de 122 del dormitorio (todo su ancho), hasta la pared de arriba
    { pared: 'dp-zona3-arriba', desde: -E, ancho: DORM_ZONA3.an, tipo: 'armario', abre: 1, fondo: ARM_ARRIBA_FONDO },
    // armario empotrado a la derecha de la zona de 122 (todo su alto), hasta la pared derecha exterior
    { pared: 'dp-zona3-der', desde: E, ancho: DORM_ZONA3.fo, tipo: 'armario', abre: 1, fondo: BSx1 - D3x1 },
    // puerta de 89 cm del baño en suite, en la pared de abajo de la zona de 122 del dormitorio, a 6 cm de la
    // pared izquierda del baño (la pared va de derecha a izquierda); bisagra en ese lado, abre hacia el baño
    {
      pared: 'dp-zona3-abajo',
      desde: BSx1 + E - (BSx0 + SUITE.puertaDesdeIzq + 89),
      ancho: 89,
      tipo: 'puerta',
      bisagra: 'fin',
      abre: -1,
    },
  ],

  pilares: [
    // columna de 21 × 21 metida en la esquina superior derecha de la habitación 1
    { x: H1x1 - COL, y: H1y0, an: COL, fo: COL },
    // saliente de 29 × 67 en la esquina superior derecha del salón
    { x: SLx1 - SLcol.an, y: SLy0, an: SLcol.an, fo: SLcol.fo },
    // columna de 9 × 12 en la esquina superior izquierda del dormitorio principal
    { x: DPx0, y: DPy0, an: DPcol.an, fo: DPcol.fo },
    // esquina maciza entre los dos armarios del dormitorio principal
    { x: D3x1, y: DPy0, an: BSx1 - D3x1, fo: D3y0 - DPy0 },
    // relleno macizo entre el dormitorio principal y el baño 1 (hueco sin medir, de unos 50 cm)
    { x: DPx1 + G, y: DZy1 + G, an: DZx1 - (DPx1 + G), fo: B1y0 - G - (DZy1 + G) },
    // relleno macizo a la derecha del baño 1, entre el baño en suite y la cocina (hueco sin medir)
    { x: DZx1 + G, y: BSy1 + G, an: CCx1 + G - (DZx1 + G), fo: CCy0 - TAB_CB - (BSy1 + G) },
  ],

  estancias: [
    { nombre: 'Entrada', poligono: [[0, 0], [ENTRADA.an, 0], [ENTRADA.an, ENTRADA.fo], [0, ENTRADA.fo]] },
    // un solo pasillo en L: el tramo horizontal (pasillo 1) y el vertical (pasillo 2)
    {
      nombre: 'Pasillo',
      poligono: [[X1, Y2], [X2, Y2], [X2, 0], [0, 0], [0, PASILLO1.an], [X1, PASILLO1.an]],
      etiqueta: [X1 / 2, PASILLO1.an / 2],
    },
    {
      nombre: 'Habitación 1',
      poligono: [[H1x0, H1y0], [H1x1 - COL, H1y0], [H1x1 - COL, H1y0 + COL], [H1x1, H1y0 + COL], [H1x1, H1y1], [H1x0, H1y1]],
      etiqueta: [(H1x0 + H1x1) / 2, (H1y0 + H1y1) / 2],
    },
    { nombre: 'Habitación 2', poligono: [[H2x0, H2y0], [H2x1, H2y0], [H2x1, H2y1], [H2x0, H2y1]] },
    { nombre: 'Cocina', poligono: [[CCx0, CCy0], [CCx1, CCy0], [CCx1, CCy1], [CCx0, CCy1]] },
    {
      nombre: 'Dormitorio principal',
      poligono: [
        [DPx0 + DPcol.an, DPy0], [DZx1, DPy0], [DZx1, D3y0], [D3x1, D3y0], [D3x1, D3y1], [DZx1, D3y1],
        [DZx1, DZy1], [DPx1, DZy1], [DPx1, DPy1], [DPx0, DPy1], [DPx0, DPy0 + DPcol.fo], [DPx0 + DPcol.an, DPy0 + DPcol.fo],
      ],
      etiqueta: [(DPx0 + D3x1) / 2, (D3y0 + D3y1) / 2],
    },
    { nombre: 'Baño 1', poligono: [[B1x0, B1y0], [B1x1, B1y0], [B1x1, B1y1], [B1x0, B1y1]] },
    { nombre: 'Terraza', poligono: [[TRx0, TRy1], [TRx1, TRy1], TRb, TRa], exterior: true },
    { nombre: 'Baño en suite', poligono: [[BSx0, BSy0], [BSx1, BSy0], [BSx1, BSy1], [BSx0, BSy1]] },
    {
      nombre: 'Salón',
      poligono: [
        [SLmx, SLy0], [SLx1 - SLcol.an, SLy0], [SLx1 - SLcol.an, SLy0 + SLcol.fo], [SLx1, SLy0 + SLcol.fo],
        [SLx1, SLy1], [SLx0, SLy1],
        [SLx0, SLmy], [SLm2x, SLmy], [SLm2x, SLm2y], [SLmx, SLm2y],
      ],
      etiqueta: [(SLx0 + SLx1) / 2, (SLm2y + SLy1) / 2],
    },
  ],

  inicioPaseo: [60, 160],
};
