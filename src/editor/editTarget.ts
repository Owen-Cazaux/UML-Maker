import { edgePoints, type RenderContext } from '../model/edgeGeometry';
import { classLayout, isClassifier, nodeBounds } from '../model/geometry';
import { NODE_KINDS } from '../model/registry';
import type { Diagram, Point, UmlEdge, UmlNode } from '../model/types';
import type { InlineEdit } from '../store/editorStore';

/** Liens dont les extrémités portent des multiplicités. */
export function hasMultiplicities(edge: UmlEdge): boolean {
  return ['association', 'aggregation', 'composition', 'communicationPath'].includes(edge.kind);
}

function isFlow(edge: UmlEdge): boolean {
  return edge.kind === 'controlFlow' || edge.kind === 'objectFlow';
}

/** Texte principal d'un élément (Entrée, F2, saisie directe au clavier). */
export function defaultEdit(diagram: Diagram, id: string): InlineEdit | null {
  const node = diagram.nodes.find((n) => n.id === id);
  if (node) {
    if (node.kind === 'note') return { id, field: 'text' };
    if (node.kind === 'lifeline') return { id, field: 'lifelineLabel' };
    if (node.kind === 'fragment') return node.operator === 'ref' ? { id, field: 'name' } : { id, field: 'fragmentGuard', index: 0 };
    if (node.kind === 'decision' || node.kind === 'merge') return { id, field: 'name' };
    if (NODE_KINDS[node.kind].unnamed) return null;
    return { id, field: 'name' };
  }
  const edge = diagram.edges.find((e) => e.id === id);
  if (edge) {
    if (edge.kind === 'noteLink') return null;
    return { id, field: isFlow(edge) ? 'guard' : 'edgeName' };
  }
  return null;
}

/** Champ à modifier selon l'endroit exact du double-clic. */
export function editAt(diagram: Diagram, ctx: RenderContext, id: string, p: Point): InlineEdit | null {
  const node = diagram.nodes.find((n) => n.id === id);
  if (node) return nodeEditAt(node, p) ?? defaultEdit(diagram, id);
  const edge = diagram.edges.find((e) => e.id === id);
  if (!edge) return null;
  if (hasMultiplicities(edge)) {
    const pts = edgePoints(edge, ctx);
    if (pts && pts.length >= 2) {
      const near = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y) < 30;
      if (near(pts[0])) return { id, field: 'sourceMultiplicity' };
      if (near(pts[pts.length - 1])) return { id, field: 'targetMultiplicity' };
    }
  }
  return defaultEdit(diagram, id);
}

function nodeEditAt(node: UmlNode, p: Point): InlineEdit | null {
  const b = nodeBounds(node);
  if (isClassifier(node)) {
    const l = classLayout(node);
    const section = l.sections.find((s) => p.y >= b.y + s.y && p.y <= b.y + s.y + s.h);
    if (!section) return { id: node.id, field: 'name' };
    const line = Math.floor((p.y - (b.y + section.y + 4)) / 16);
    return { id: node.id, field: section.kind, line: line >= 0 && line < section.lines.length ? line : undefined };
  }
  if (node.kind === 'fragment' && node.operator !== 'ref') {
    const tops = [0, ...(node.dividers ?? [])].map((d) => b.y + b.h * d);
    let index = 0;
    tops.forEach((t, i) => {
      if (p.y >= t) index = i;
    });
    return { id: node.id, field: 'fragmentGuard', index };
  }
  return null;
}

/** Ordre de passage avec Tab dans une classe : nom → attributs/littéraux → opérations. */
export function nextClassField(node: UmlNode, field: InlineEdit['field'], backwards: boolean): InlineEdit['field'] | null {
  const order: InlineEdit['field'][] = node.kind === 'enumeration' ? ['name', 'literals', 'operations'] : ['name', 'attributes', 'operations'];
  const i = order.indexOf(field);
  if (i < 0) return null;
  const j = i + (backwards ? -1 : 1);
  return j >= 0 && j < order.length ? order[j] : null;
}
