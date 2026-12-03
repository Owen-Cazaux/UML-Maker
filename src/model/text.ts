export const FONT_FAMILY = 'Arial, Helvetica, sans-serif';
export const FONT_SIZE = 13;
export const LINE_HEIGHT = 16;

let ctx: CanvasRenderingContext2D | null | undefined;

function context(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx;
  if (typeof document === 'undefined') {
    ctx = null;
  } else {
    ctx = document.createElement('canvas').getContext('2d');
  }
  return ctx;
}

const cache = new Map<string, number>();

/** Largeur approximative d'un texte (en px) avec la police des diagrammes. */
export function measureText(text: string, size = FONT_SIZE, bold = false): number {
  const key = `${size}|${bold ? 1 : 0}|${text}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const c = context();
  let w: number;
  if (c) {
    c.font = `${bold ? 'bold ' : ''}${size}px ${FONT_FAMILY}`;
    w = c.measureText(text).width;
  } else {
    w = text.length * size * 0.55 * (bold ? 1.08 : 1);
  }
  if (cache.size > 5000) cache.clear();
  cache.set(key, w);
  return w;
}

/** Découpe un texte en lignes tenant dans une largeur donnée. */
export function wrapText(text: string, maxWidth: number, size = FONT_SIZE, bold = false): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measureText(candidate, size, bold) > maxWidth) {
        out.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function lines(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
}
