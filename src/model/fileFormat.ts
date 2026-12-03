import { DIAGRAM_TYPES, EDGE_KINDS, NODE_KINDS } from './registry';
import type { Diagram, DiagramType, EdgeKind, NodeKind, Point, UmlEdge, UmlNode } from './types';

/** Format natif « .umlmaker » : JSON lisible, rouvrable par l'application. */
export const FILE_FORMAT = 'uml-maker';
export const FILE_VERSION = 1;
export const FILE_EXTENSION = '.umlmaker';

export interface DiagramFile {
  format: typeof FILE_FORMAT;
  version: number;
  exportedAt: string;
  diagram: Diagram;
}

export function serializeDiagram(diagram: Diagram): string {
  const file: DiagramFile = { format: FILE_FORMAT, version: FILE_VERSION, exportedAt: new Date().toISOString(), diagram };
  return JSON.stringify(file, null, 2);
}

export class DiagramFormatError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

const COLOR = /^#[0-9a-f]{6}$/i;
const NODE_STRING_FIELDS = ['stereotype', 'parentId', 'attributes', 'operations', 'literals', 'typeName', 'text'] as const;
const EDGE_STRING_FIELDS = ['name', 'guard', 'sourceMultiplicity', 'targetMultiplicity', 'sourceRole', 'targetRole'] as const;

function sanitizeNode(raw: unknown, type: DiagramType): UmlNode | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.kind !== 'string') return null;
  const kind = raw.kind as NodeKind;
  if (!(kind in NODE_KINDS) || !DIAGRAM_TYPES[type].nodes.includes(kind)) return null;
  const meta = NODE_KINDS[kind];
  const node: UmlNode = {
    id: raw.id,
    kind,
    x: num(raw.x),
    y: num(raw.y),
    w: Math.max(4, num(raw.w, meta.w)),
    h: Math.max(4, num(raw.h, meta.h)),
    name: str(raw.name) ?? '',
  };
  for (const f of NODE_STRING_FIELDS) {
    const v = str(raw[f]);
    if (v !== undefined) node[f] = v;
  }
  if (typeof raw.isAbstract === 'boolean') node.isAbstract = raw.isAbstract;
  for (const f of ['fill', 'stroke'] as const) {
    const v = str(raw[f]);
    if (v && COLOR.test(v)) node[f] = v;
  }
  if (raw.orientation === 'horizontal' || raw.orientation === 'vertical') node.orientation = raw.orientation;
  if (typeof raw.operator === 'string') node.operator = raw.operator as UmlNode['operator'];
  if (Array.isArray(raw.guards)) node.guards = raw.guards.map((g) => (typeof g === 'string' ? g : ''));
  if (Array.isArray(raw.dividers)) node.dividers = raw.dividers.map((d) => Math.min(0.95, Math.max(0.05, num(d, 0.5))));
  return node;
}

function sanitizeEdge(raw: unknown, type: DiagramType, ids: Set<string>): UmlEdge | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.kind !== 'string') return null;
  const kind = raw.kind as EdgeKind;
  if (!(kind in EDGE_KINDS) || !DIAGRAM_TYPES[type].edges.includes(kind)) return null;
  if (typeof raw.source !== 'string' || typeof raw.target !== 'string') return null;
  if (!ids.has(raw.source) || !ids.has(raw.target)) return null;
  const edge: UmlEdge = { id: raw.id, kind, source: raw.source, target: raw.target };
  for (const f of EDGE_STRING_FIELDS) {
    const v = str(raw[f]);
    if (v !== undefined) edge[f] = v;
  }
  if (raw.navigability === 'none' || raw.navigability === 'target' || raw.navigability === 'source' || raw.navigability === 'both') {
    edge.navigability = raw.navigability;
  }
  if (typeof raw.y === 'number') edge.y = num(raw.y);
  if (Array.isArray(raw.waypoints)) {
    edge.waypoints = raw.waypoints.filter(isObj).map((p): Point => ({ x: num(p.x), y: num(p.y) }));
  }
  return edge;
}

/** Vérifie et normalise un diagramme (fichier importé ou réponse du serveur). */
export function sanitizeDiagram(raw: unknown): Diagram {
  if (!isObj(raw)) throw new DiagramFormatError('Le diagramme est vide ou illisible.');
  const type = raw.type as DiagramType;
  if (typeof type !== 'string' || !(type in DIAGRAM_TYPES)) {
    throw new DiagramFormatError(`Type de diagramme inconnu : « ${String(raw.type)} ».`);
  }
  if (typeof raw.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw.id)) {
    throw new DiagramFormatError('Identifiant de diagramme invalide.');
  }
  const nodesRaw = Array.isArray(raw.nodes) ? raw.nodes : [];
  const edgesRaw = Array.isArray(raw.edges) ? raw.edges : [];
  const nodes = nodesRaw.map((n) => sanitizeNode(n, type)).filter((n): n is UmlNode => n !== null);
  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) if (n.parentId && !ids.has(n.parentId)) delete n.parentId;
  const edges = edgesRaw.map((e) => sanitizeEdge(e, type, ids)).filter((e): e is UmlEdge => e !== null);
  const now = new Date().toISOString();
  return {
    id: raw.id,
    name: str(raw.name)?.trim() || 'Sans titre',
    type,
    nodes,
    edges,
    createdAt: str(raw.createdAt) ?? now,
    updatedAt: str(raw.updatedAt) ?? now,
  };
}

/** Lit un fichier .umlmaker (ou un diagramme JSON brut). */
export function parseDiagramFile(text: string): Diagram {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new DiagramFormatError('Le fichier n\'est pas un fichier UML Maker valide (JSON illisible).');
  }
  if (isObj(data) && data.format === FILE_FORMAT) {
    if (typeof data.version !== 'number' || data.version > FILE_VERSION) {
      throw new DiagramFormatError('Ce fichier provient d\'une version plus récente d\'UML Maker.');
    }
    return sanitizeDiagram(data.diagram);
  }
  if (isObj(data) && 'nodes' in data && 'type' in data) return sanitizeDiagram(data);
  throw new DiagramFormatError('Le fichier n\'est pas un fichier UML Maker.');
}
