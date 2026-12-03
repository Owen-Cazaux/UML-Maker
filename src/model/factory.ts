import { nanoid } from 'nanoid';
import { DIAGRAM_TYPES, EDGE_KINDS, NODE_KINDS } from './registry';
import type { Diagram, DiagramType, EdgeKind, NodeKind, UmlEdge, UmlNode } from './types';

export function newId(): string {
  return nanoid(10);
}

export function createDiagram(type: DiagramType, name?: string): Diagram {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: name?.trim() || `Diagramme de ${DIAGRAM_TYPES[type].label.toLowerCase()}`,
    type,
    nodes: [],
    edges: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createNode(kind: NodeKind, x: number, y: number, name?: string): UmlNode {
  const meta = NODE_KINDS[kind];
  const node: UmlNode = {
    id: newId(),
    kind,
    x: Math.round(x),
    y: Math.round(y),
    w: meta.w,
    h: meta.h,
    name: name ?? meta.defaultName,
  };
  if (meta.defaultStereotype) node.stereotype = meta.defaultStereotype;
  switch (kind) {
    case 'class':
      node.attributes = '';
      node.operations = '';
      break;
    case 'interface':
      node.operations = '';
      break;
    case 'enumeration':
      node.literals = 'VALEUR_1\nVALEUR_2';
      break;
    case 'fork':
    case 'join':
      node.orientation = 'horizontal';
      break;
    case 'fragment':
      node.operator = 'alt';
      node.guards = ['condition', 'else'];
      node.dividers = [0.5];
      break;
    case 'note':
      node.text = 'Note';
      break;
    case 'lifeline':
      node.typeName = '';
      break;
  }
  return node;
}

export function createEdge(kind: EdgeKind, source: string, target: string, y?: number): UmlEdge {
  const edge: UmlEdge = { id: newId(), kind, source, target };
  if (y !== undefined) edge.y = Math.round(y);
  if (kind === 'association') edge.navigability = 'none';
  if (kind === 'syncMessage' || kind === 'asyncMessage') edge.name = 'message()';
  if (kind === 'replyMessage') edge.name = '';
  if (EDGE_KINDS[kind].keyword) edge.name = edge.name ?? '';
  return edge;
}
