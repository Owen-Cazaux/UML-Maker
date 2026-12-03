import { NODE_KINDS } from './registry';
import { LINE_HEIGHT, lines, measureText } from './text';
import type { Diagram, Point, Rect, UmlNode } from './types';

export const NAME_SIZE = 14;

export interface ClassLayout {
  w: number;
  h: number;
  headerH: number;
  stereotype?: string;
  sections: ClassSection[];
}

export type CompartmentKind = 'attributes' | 'operations' | 'literals';

export interface ClassSection {
  kind: CompartmentKind;
  lines: string[];
  y: number;
  h: number;
}

/** Disposition d'une classe, interface ou énumération (hauteur automatique). */
export function classLayout(node: UmlNode): ClassLayout {
  const stereotype = node.stereotype?.trim() || undefined;
  const headerH = 10 + (stereotype ? 15 : 0) + 18;
  const attrs = lines(node.attributes);
  const ops = lines(node.operations);
  const lits = lines(node.literals);

  const compartments: { kind: CompartmentKind; lines: string[] }[] = [];
  if (node.kind === 'class') {
    compartments.push({ kind: 'attributes', lines: attrs }, { kind: 'operations', lines: ops });
  } else if (node.kind === 'interface') {
    if (attrs.length) compartments.push({ kind: 'attributes', lines: attrs });
    compartments.push({ kind: 'operations', lines: ops });
  } else {
    compartments.push({ kind: 'literals', lines: lits });
    if (ops.length) compartments.push({ kind: 'operations', lines: ops });
  }

  let textW = Math.max(measureText(node.name || ' ', NAME_SIZE, true), stereotype ? measureText(`«${stereotype}»`) : 0);
  for (const c of compartments) for (const l of c.lines) textW = Math.max(textW, measureText(l));
  const w = Math.max(node.w, Math.ceil(textW + 20));

  const sections: ClassSection[] = [];
  let y = headerH;
  for (const c of compartments) {
    const h = c.lines.length ? c.lines.length * LINE_HEIGHT + 8 : 16;
    sections.push({ kind: c.kind, lines: c.lines, y, h });
    y += h;
  }
  return { w, h: y, headerH, stereotype, sections };
}

export function isClassifier(node: UmlNode): boolean {
  return node.kind === 'class' || node.kind === 'interface' || node.kind === 'enumeration';
}

/** Rectangle occupé par un élément (taille calculée pour les classes). */
export function nodeBounds(node: UmlNode): Rect {
  if (isClassifier(node)) {
    const l = classLayout(node);
    return { x: node.x, y: node.y, w: l.w, h: l.h };
  }
  const meta = NODE_KINDS[node.kind];
  if (meta.fixedSize) return { x: node.x, y: node.y, w: meta.w, h: meta.h };
  return { x: node.x, y: node.y, w: node.w, h: node.h };
}

export function center(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export function containsRect(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

export function containsPoint(r: Rect, p: Point, margin = 0): boolean {
  return p.x >= r.x - margin && p.x <= r.x + r.w + margin && p.y >= r.y - margin && p.y <= r.y + r.h + margin;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function normalizeRect(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const r of rects) {
    x1 = Math.min(x1, r.x);
    y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.w);
    y2 = Math.max(y2, r.y + r.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

type ShapeKind = 'rect' | 'ellipse' | 'diamond';

function shapeOf(node: UmlNode): ShapeKind {
  switch (node.kind) {
    case 'useCase':
    case 'initial':
    case 'activityFinal':
    case 'flowFinal':
      return 'ellipse';
    case 'decision':
    case 'merge':
      return 'diamond';
    default:
      return 'rect';
  }
}

/**
 * Point du contour de l'élément sur la demi-droite allant de son centre vers `toward`.
 */
export function clipToNode(node: UmlNode, toward: Point): Point {
  const r = nodeBounds(node);
  const c = center(r);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = r.w / 2;
  const hh = r.h / 2;
  let t: number;
  switch (shapeOf(node)) {
    case 'ellipse':
      t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
      break;
    case 'diamond':
      t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
      break;
    default:
      t = Math.min(dx !== 0 ? hw / Math.abs(dx) : Infinity, dy !== 0 ? hh / Math.abs(dy) : Infinity);
  }
  return { x: c.x + dx * t, y: c.y + dy * t };
}

export function byId(diagram: Diagram): Map<string, UmlNode> {
  return new Map(diagram.nodes.map((n) => [n.id, n]));
}

/** Tous les descendants (conteneurs imbriqués) d'un élément. */
export function descendants(diagram: Diagram, id: string): Set<string> {
  const result = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const current = stack.pop()!;
    for (const n of diagram.nodes) {
      if (n.parentId === current && !result.has(n.id)) {
        result.add(n.id);
        stack.push(n.id);
      }
    }
  }
  return result;
}

export function depth(diagram: Diagram, node: UmlNode, index = byId(diagram)): number {
  let d = 0;
  let p = node.parentId ? index.get(node.parentId) : undefined;
  const seen = new Set<string>();
  while (p && !seen.has(p.id)) {
    seen.add(p.id);
    d++;
    p = p.parentId ? index.get(p.parentId) : undefined;
  }
  return d;
}

/** Plus petit conteneur englobant entièrement l'élément. */
export function findContainer(diagram: Diagram, node: UmlNode): UmlNode | undefined {
  if (diagram.type === 'sequence') return undefined;
  const r = nodeBounds(node);
  const excluded = descendants(diagram, node.id);
  excluded.add(node.id);
  let best: UmlNode | undefined;
  let bestArea = Infinity;
  for (const candidate of diagram.nodes) {
    if (excluded.has(candidate.id) || !NODE_KINDS[candidate.kind].container) continue;
    const cr = nodeBounds(candidate);
    if (!containsRect(cr, r)) continue;
    const area = cr.w * cr.h;
    if (area < bestArea) {
      best = candidate;
      bestArea = area;
    }
  }
  return best;
}

/** Ordre d'affichage : conteneurs (du plus externe au plus interne), puis les autres. */
export function renderOrder(diagram: Diagram): UmlNode[] {
  const index = byId(diagram);
  const containers = diagram.nodes.filter((n) => NODE_KINDS[n.kind].container);
  const others = diagram.nodes.filter((n) => !NODE_KINDS[n.kind].container);
  containers.sort((a, b) => depth(diagram, a, index) - depth(diagram, b, index));
  // Les fragments de séquence se dessinent au-dessus des lignes de vie
  others.sort((a, b) => Number(a.kind === 'fragment') - Number(b.kind === 'fragment'));
  return [...containers, ...others];
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + t * dx;
  const y = a.y + t * dy;
  return Math.hypot(p.x - x, p.y - y);
}

/** Point au milieu d'une polyligne (en longueur). */
export function polylineMidpoint(points: Point[]): { point: Point; angle: number } {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  let half = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (half <= len || i === points.length - 1) {
      const t = len ? half / len : 0;
      return { point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    half -= len;
  }
  return { point: points[0], angle: 0 };
}
