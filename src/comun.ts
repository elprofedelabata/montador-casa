export type Modo = 'montar' | 'construir' | 'ver';

export interface Contexto {
  irA(m: Modo): void;
  editarMueble(id: string): void;
  nuevoMueble(): void;
}

export interface ModoUI {
  el: HTMLElement;
  activar(): void;
  desactivar(): void;
  teclado?(e: KeyboardEvent): void;
}

export const C = {
  papel: '#f7f5f0',
  tinta: '#2b2b2b',
  suave: '#8a857c',
  linea: '#ddd8ce',
  acento: '#2f6fde',
  rojo: '#d64545',
  rojoClaro: '#f3c4c4',
};

export const MANO = '"Architects Daughter", "Segoe Print", cursive';

export const PALETA = ['#8fa8c8', '#c9b48f', '#a8c49a', '#d4a5a5', '#b7a6d1', '#e0c78a', '#9cc5c0', '#c8c8c8'];

export const fmt = (cm: number) => `${Math.round(cm)} cm`;

/** Semilla estable para que el trazo "a mano" no tiemble al redibujar */
export function semilla(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (Math.abs(h) % 2_000_000) + 1;
}

export function crearEl<T extends HTMLElement = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

export function $<T extends Element = HTMLElement>(raiz: ParentNode, sel: string): T {
  return raiz.querySelector(sel) as T;
}
