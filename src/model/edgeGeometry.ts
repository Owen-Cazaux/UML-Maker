import { center, clipToNode, nodeBounds } from './geometry';
import { isMessage } from './registry';
import { messageGeometry, SELF_MESSAGE_H, SELF_MESSAGE_W, type LifelineInfo } from './sequence';
import type { Point, UmlEdge, UmlNode } from './types';

export interface RenderContext {
  nodes: Map<string, UmlNode>;
  lifelines: Map<string, LifelineInfo>;
}

/** Points de la polyligne d'un lien, de la source vers la cible. */
export function edgePoints(edge: UmlEdge, ctx: RenderContext): Point[] | null {
  if (isMessage(edge.kind)) {
    const g = messageGeometry(edge, ctx.lifelines);
    if (!g) return null;
    if (g.self) {
      return [
        { x: g.x1, y: g.y },
        { x: g.x1 + SELF_MESSAGE_W, y: g.y },
        { x: g.x1 + SELF_MESSAGE_W, y: g.y + SELF_MESSAGE_H },
        { x: g.x2, y: g.y + SELF_MESSAGE_H },
      ];
    }
    return [
      { x: g.x1, y: g.y },
      { x: g.x2, y: g.y },
    ];
  }

  const s = ctx.nodes.get(edge.source);
  const t = ctx.nodes.get(edge.target);
  if (!s || !t) return null;

  const way = edge.waypoints ?? [];
  if (s.id === t.id && way.length === 0) {
    const r = nodeBounds(s);
    const ax = r.x + r.w * 0.75;
    const ay = r.y + r.h * 0.3;
    return [
      { x: ax, y: r.y },
      { x: ax, y: r.y - 28 },
      { x: r.x + r.w + 28, y: r.y - 28 },
      { x: r.x + r.w + 28, y: ay },
      { x: r.x + r.w, y: ay },
    ];
  }
  const sc = anchorOf(s, ctx);
  const tc = anchorOf(t, ctx);
  const first = way[0] ?? tc;
  const last = way[way.length - 1] ?? sc;
  return [clip(s, first, ctx), ...way, clip(t, last, ctx)];
}

/** Point visé : centre de l'élément, ou de l'en-tête pour une ligne de vie. */
function anchorOf(node: UmlNode, ctx: RenderContext): Point {
  const l = ctx.lifelines.get(node.id);
  if (l) return { x: l.cx, y: l.top + l.headerH / 2 };
  return center(nodeBounds(node));
}

function clip(node: UmlNode, toward: Point, ctx: RenderContext): Point {
  const l = ctx.lifelines.get(node.id);
  if (l) {
    const header = { ...node, y: l.top, h: l.headerH };
    return clipToNode(header, toward);
  }
  return clipToNode(node, toward);
}
