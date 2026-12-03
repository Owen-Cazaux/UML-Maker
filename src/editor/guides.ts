import type { Rect } from '../model/types';

/** Ligne d'aide : position (x ou y) et étendue sur l'autre axe. */
export interface Guide {
  v: number;
  from: number;
  to: number;
}

export interface Guides {
  x?: Guide;
  y?: Guide;
}

interface Found {
  dx?: number;
  dy?: number;
  guides?: Guides;
}

const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w];
const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h];

/**
 * Cherche l'alignement le plus proche (bords et centres) entre la sélection déplacée
 * et les autres éléments. Renvoie le déplacement corrigé sur chaque axe aligné.
 */
export function alignGuides(box: Rect, targets: Rect[], dx: number, dy: number, threshold: number): Found {
  const moved: Rect = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
  let bestX: { diff: number; v: number } | null = null;
  let bestY: { diff: number; v: number } | null = null;

  for (const t of targets) {
    for (const a of xs(moved)) {
      for (const b of xs(t)) {
        const diff = b - a;
        if (Math.abs(diff) <= threshold && (!bestX || Math.abs(diff) < Math.abs(bestX.diff))) bestX = { diff, v: b };
      }
    }
    for (const a of ys(moved)) {
      for (const b of ys(t)) {
        const diff = b - a;
        if (Math.abs(diff) <= threshold && (!bestY || Math.abs(diff) < Math.abs(bestY.diff))) bestY = { diff, v: b };
      }
    }
  }

  const result: Found = { guides: {} };
  const final: Rect = { ...moved, x: moved.x + (bestX?.diff ?? 0), y: moved.y + (bestY?.diff ?? 0) };
  if (bestX) {
    result.dx = dx + bestX.diff;
    // Étendue : tous les éléments alignés sur cette verticale
    let from = final.y;
    let to = final.y + final.h;
    for (const t of targets) {
      if (xs(t).some((v) => Math.abs(v - bestX!.v) < 0.5)) {
        from = Math.min(from, t.y);
        to = Math.max(to, t.y + t.h);
      }
    }
    result.guides!.x = { v: bestX.v, from, to };
  }
  if (bestY) {
    result.dy = dy + bestY.diff;
    let from = final.x;
    let to = final.x + final.w;
    for (const t of targets) {
      if (ys(t).some((v) => Math.abs(v - bestY!.v) < 0.5)) {
        from = Math.min(from, t.x);
        to = Math.max(to, t.x + t.w);
      }
    }
    result.guides!.y = { v: bestY.v, from, to };
  }
  return result;
}
