import { edgePoints } from '../model/edgeGeometry';
import { nodeBounds, unionRect } from '../model/geometry';
import type { Diagram, Rect } from '../model/types';
import { buildRenderContext } from '../render/DiagramContent';

/** Rectangle englobant tout le contenu du diagramme. */
export function contentBounds(diagram: Diagram): Rect | null {
  const ctx = buildRenderContext(diagram);
  const rects: Rect[] = [];
  for (const n of diagram.nodes) {
    const l = ctx.lifelines.get(n.id);
    rects.push(l ? { x: n.x, y: l.top, w: n.w, h: l.bottom - l.top + 12 } : nodeBounds(n));
  }
  for (const e of diagram.edges) {
    const pts = edgePoints(e, ctx);
    if (!pts) continue;
    for (const p of pts) rects.push({ x: p.x - 30, y: p.y - 20, w: 60, h: 40 });
  }
  return unionRect(rects);
}
