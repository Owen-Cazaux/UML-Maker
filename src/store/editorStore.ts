import { produce, type Draft } from 'immer';
import { create } from 'zustand';
import { createEdge, createNode, newId } from '../model/factory';
import { descendants, findContainer, nodeBounds } from '../model/geometry';
import { autoLayout } from '../model/layout';
import { NODE_KINDS } from '../model/registry';
import type { Diagram, EdgeKind, NodeKind, UmlEdge, UmlNode } from '../model/types';

export type Tool = { type: 'select' } | { type: 'node'; kind: NodeKind } | { type: 'edge'; kind: EdgeKind };

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface InlineEdit {
  id: string;
  field:
    | 'name'
    | 'attributes'
    | 'operations'
    | 'literals'
    | 'text'
    | 'lifelineLabel'
    | 'fragmentGuard'
    | 'edgeName'
    | 'guard'
    | 'sourceMultiplicity'
    | 'targetMultiplicity';
  /** Opérande d'un fragment combiné. */
  index?: number;
  /** Ligne cliquée dans un compartiment (elle est présélectionnée). */
  line?: number;
  /** Caractère tapé au clavier qui a lancé l'édition (remplace le texte). */
  seed?: string;
}

interface Clipboard {
  nodes: UmlNode[];
  edges: UmlEdge[];
}

interface MutateOptions {
  /** Enregistre l'état précédent dans l'historique (défaut : oui). */
  record?: boolean;
  /** Regroupe les modifications successives de même clé (saisie au clavier). */
  coalesceKey?: string;
}

export const GRID = 10;
const HISTORY_LIMIT = 200;

export interface EditorState {
  diagram: Diagram | null;
  past: Diagram[];
  future: Diagram[];
  selection: string[];
  tool: Tool;
  viewport: Viewport;
  editing: InlineEdit | null;
  snap: boolean;
  revision: number;
  clipboard: Clipboard | null;
  lastCoalesce: { key: string; at: number } | null;
  gestureBase: Diagram | null;

  load(diagram: Diagram): void;
  close(): void;
  mutate(recipe: (d: Draft<Diagram>) => void, options?: MutateOptions): void;
  beginGesture(): void;
  endGesture(): void;
  undo(): void;
  redo(): void;

  setSelection(ids: string[]): void;
  toggleSelection(id: string): void;
  setTool(tool: Tool): void;
  setViewport(v: Viewport): void;
  setEditing(e: InlineEdit | null): void;
  setSnap(v: boolean): void;

  addNode(kind: NodeKind, x: number, y: number): string;
  addEdge(kind: EdgeKind, source: string, target: string, y?: number): string;
  updateNode(id: string, patch: Partial<UmlNode>, coalesceKey?: string): void;
  updateEdge(id: string, patch: Partial<UmlEdge>, coalesceKey?: string): void;
  updateDiagram(patch: Partial<Pick<Diagram, 'name'>>): void;
  deleteSelection(): void;
  copy(): void;
  paste(): void;
  duplicate(): void;
  selectAll(): void;
  nudge(dx: number, dy: number): void;
  /** Recalcule les conteneurs des éléments déplacés. */
  reparent(ids: string[], d?: Draft<Diagram>): void;
  /** Réorganise automatiquement tout le diagramme. */
  autoLayout(): void;
}

export const snapValue = (v: number, on: boolean) => (on ? Math.round(v / GRID) * GRID : Math.round(v));

function applyReparent(d: Draft<Diagram>, ids: string[]): void {
  for (const id of ids) {
    const node = d.nodes.find((n) => n.id === id);
    if (!node) continue;
    const container = findContainer(d as Diagram, node as UmlNode);
    if (container) node.parentId = container.id;
    else delete node.parentId;
  }
}

export const useEditor = create<EditorState>((set, get) => ({
  diagram: null,
  past: [],
  future: [],
  selection: [],
  tool: { type: 'select' },
  viewport: { x: 40, y: 40, zoom: 1 },
  editing: null,
  snap: true,
  revision: 0,
  clipboard: null,
  lastCoalesce: null,
  gestureBase: null,

  load(diagram) {
    set({ diagram, past: [], future: [], selection: [], tool: { type: 'select' }, editing: null, viewport: { x: 40, y: 40, zoom: 1 }, revision: 0, lastCoalesce: null });
  },

  close() {
    set({ diagram: null, past: [], future: [], selection: [], editing: null });
  },

  mutate(recipe, options = {}) {
    const { diagram, past, lastCoalesce, revision } = get();
    if (!diagram) return;
    const next = produce(diagram, (d) => {
      recipe(d);
    });
    if (next === diagram) return;
    const stamped = { ...next, updatedAt: new Date().toISOString() };
    const record = options.record !== false;
    const now = Date.now();
    const coalesce = !!options.coalesceKey && lastCoalesce?.key === options.coalesceKey && now - lastCoalesce.at < 1500;
    set({
      diagram: stamped,
      past: record && !coalesce ? [...past, diagram].slice(-HISTORY_LIMIT) : past,
      future: record ? [] : get().future,
      lastCoalesce: options.coalesceKey ? { key: options.coalesceKey, at: now } : null,
      revision: revision + 1,
    });
  },

  beginGesture() {
    set({ gestureBase: get().diagram, lastCoalesce: null });
  },

  endGesture() {
    const { gestureBase, diagram, past } = get();
    if (gestureBase && diagram && gestureBase !== diagram) {
      set({ past: [...past, gestureBase].slice(-HISTORY_LIMIT), future: [] });
    }
    set({ gestureBase: null });
  },

  undo() {
    const { past, diagram, future, revision } = get();
    if (!past.length || !diagram) return;
    const prev = past[past.length - 1];
    const ids = new Set([...prev.nodes.map((n) => n.id), ...prev.edges.map((e) => e.id)]);
    set({
      diagram: prev,
      past: past.slice(0, -1),
      future: [diagram, ...future],
      selection: get().selection.filter((id) => ids.has(id)),
      revision: revision + 1,
      lastCoalesce: null,
      editing: null,
    });
  },

  redo() {
    const { past, diagram, future, revision } = get();
    if (!future.length || !diagram) return;
    const next = future[0];
    const ids = new Set([...next.nodes.map((n) => n.id), ...next.edges.map((e) => e.id)]);
    set({
      diagram: next,
      past: [...past, diagram],
      future: future.slice(1),
      selection: get().selection.filter((id) => ids.has(id)),
      revision: revision + 1,
      lastCoalesce: null,
      editing: null,
    });
  },

  setSelection(ids) {
    set({ selection: ids });
  },
  toggleSelection(id) {
    const sel = get().selection;
    set({ selection: sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id] });
  },
  setTool(tool) {
    set({ tool });
  },
  setViewport(viewport) {
    set({ viewport });
  },
  setEditing(editing) {
    set({ editing });
  },
  setSnap(snap) {
    set({ snap });
  },

  addNode(kind, x, y) {
    const meta = NODE_KINDS[kind];
    const snap = get().snap;
    const node = createNode(kind, snapValue(x - meta.w / 2, snap), snapValue(y - meta.h / 2, snap));
    const diagram = get().diagram;
    if (diagram?.type === 'sequence' && (kind === 'lifeline' || kind === 'actorLifeline')) {
      // Les lignes de vie s'alignent en haut du diagramme
      const lifelines = diagram.nodes.filter((n) => n.kind === 'lifeline' || n.kind === 'actorLifeline');
      node.y = lifelines.length ? Math.min(...lifelines.map((l) => l.y)) : 40;
      const maxH = Math.max(meta.h, ...lifelines.map((l) => l.h));
      node.h = maxH;
    }
    if (kind === 'lifeline') node.name = `objet${(diagram?.nodes.filter((n) => n.kind === 'lifeline').length ?? 0) + 1}`;
    get().mutate((d) => {
      d.nodes.push(node);
      applyReparent(d, [node.id]);
    });
    set({ selection: [node.id] });
    return node.id;
  },

  addEdge(kind, source, target, y) {
    const edge = createEdge(kind, source, target, y);
    get().mutate((d) => {
      d.edges.push(edge);
    });
    set({ selection: [edge.id] });
    return edge.id;
  },

  updateNode(id, patch, coalesceKey) {
    get().mutate(
      (d) => {
        const n = d.nodes.find((x) => x.id === id);
        if (n) Object.assign(n, patch);
      },
      { coalesceKey },
    );
  },

  updateEdge(id, patch, coalesceKey) {
    get().mutate(
      (d) => {
        const e = d.edges.find((x) => x.id === id);
        if (e) Object.assign(e, patch);
      },
      { coalesceKey },
    );
  },

  updateDiagram(patch) {
    get().mutate(
      (d) => {
        Object.assign(d, patch);
      },
      { coalesceKey: 'diagram-name' },
    );
  },

  deleteSelection() {
    const sel = new Set(get().selection);
    if (!sel.size) return;
    get().mutate((d) => {
      const removed = new Set(d.nodes.filter((n) => sel.has(n.id)).map((n) => n.id));
      for (const n of d.nodes) {
        if (n.parentId && removed.has(n.parentId)) {
          // Les éléments contenus remontent dans le conteneur parent
          const parent = d.nodes.find((p) => p.id === n.parentId);
          if (parent?.parentId && !removed.has(parent.parentId)) n.parentId = parent.parentId;
          else delete n.parentId;
        }
      }
      d.nodes = d.nodes.filter((n) => !removed.has(n.id));
      d.edges = d.edges.filter((e) => !sel.has(e.id) && !removed.has(e.source) && !removed.has(e.target));
    });
    set({ selection: [], editing: null });
  },

  copy() {
    const { diagram, selection } = get();
    if (!diagram) return;
    const ids = new Set(selection);
    for (const id of selection) for (const c of descendants(diagram, id)) ids.add(c);
    const nodes = diagram.nodes.filter((n) => ids.has(n.id));
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = diagram.edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));
    if (nodes.length) set({ clipboard: structuredClone({ nodes, edges }) });
  },

  paste() {
    const { clipboard } = get();
    if (!clipboard) return;
    const map = new Map<string, string>();
    for (const n of clipboard.nodes) map.set(n.id, newId());
    const offset = 30;
    const nodes = clipboard.nodes.map((n) => ({
      ...structuredClone(n),
      id: map.get(n.id)!,
      x: n.x + offset,
      y: get().diagram?.type === 'sequence' && (n.kind === 'lifeline' || n.kind === 'actorLifeline') ? n.y : n.y + offset,
      parentId: n.parentId && map.has(n.parentId) ? map.get(n.parentId) : undefined,
    }));
    const edges = clipboard.edges.map((e) => ({
      ...structuredClone(e),
      id: newId(),
      source: map.get(e.source)!,
      target: map.get(e.target)!,
      y: e.y !== undefined ? e.y + offset : undefined,
      waypoints: e.waypoints?.map((p) => ({ x: p.x + offset, y: p.y + offset })),
    }));
    get().mutate((d) => {
      d.nodes.push(...nodes);
      d.edges.push(...edges);
      applyReparent(d, nodes.filter((n) => !n.parentId).map((n) => n.id));
    });
    // Le prochain collage se décale encore
    set({
      selection: nodes.map((n) => n.id),
      clipboard: {
        nodes: nodes.map((n) => structuredClone(n)),
        edges: edges.map((e) => structuredClone(e)),
      },
    });
  },

  duplicate() {
    get().copy();
    get().paste();
  },

  selectAll() {
    const d = get().diagram;
    if (d) set({ selection: [...d.nodes.map((n) => n.id), ...d.edges.map((e) => e.id)] });
  },

  nudge(dx, dy) {
    const { diagram, selection } = get();
    if (!diagram) return;
    const ids = new Set(selection);
    for (const id of selection) for (const c of descendants(diagram, id)) ids.add(c);
    get().mutate(
      (d) => {
        for (const n of d.nodes) {
          if (!ids.has(n.id)) continue;
          n.x += dx;
          if (!(d.type === 'sequence' && (n.kind === 'lifeline' || n.kind === 'actorLifeline'))) n.y += dy;
        }
        for (const e of d.edges) {
          if (ids.has(e.id) && e.y !== undefined) e.y += dy;
        }
        applyReparent(d, selection);
      },
      { coalesceKey: 'nudge' },
    );
  },

  autoLayout() {
    get().mutate((d) => {
      autoLayout(d as Diagram);
      applyReparent(d, d.nodes.map((n) => n.id));
    });
  },

  reparent(ids, draft) {
    if (draft) {
      applyReparent(draft, ids);
      return;
    }
    get().mutate((d) => applyReparent(d, ids), { record: false });
  },
}));

/** Éléments sélectionnés (nœuds) avec leur rectangle. */
export function selectedNodes(state: EditorState): UmlNode[] {
  const sel = new Set(state.selection);
  return state.diagram?.nodes.filter((n) => sel.has(n.id)) ?? [];
}

export function selectedBounds(state: EditorState) {
  return selectedNodes(state).map(nodeBounds);
}
