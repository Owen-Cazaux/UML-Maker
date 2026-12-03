import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as RPointerEvent } from 'react';
import { edgePoints } from '../model/edgeGeometry';
import { center, containsRect, descendants, findContainer, isClassifier, nodeBounds, normalizeRect, unionRect } from '../model/geometry';
import { DIAGRAM_TYPES, NODE_KINDS, isMessage, suggestEdgeKind } from '../model/registry';
import { lifelineAt } from '../model/sequence';
import type { DiagramType, Issue, NodeKind, Point, Rect, UmlNode } from '../model/types';
import { buildRenderContext, DiagramContent } from '../render/DiagramContent';
import { Markers } from '../render/Markers';
import { COLORS, type MarkerColor } from '../render/theme';
import { GRID, snapValue, useEditor } from '../store/editorStore';
import { editAt } from './editTarget';
import { alignGuides, type Guides } from './guides';
import { InlineEditor } from './InlineEditor';
import { Minimap } from './Minimap';
import { usePrefs } from '../store/prefs';

type Gesture =
  | { type: 'move'; start: Point; ids: string[]; origin: Map<string, Point>; edgeOrigin: Map<string, { y?: number; waypoints?: Point[] }>; moved: boolean; clickedId: string; shift: boolean; box: Rect; targets: Rect[] }
  | { type: 'resize'; id: string; start: Point; orig: Rect }
  | { type: 'connect'; source: string; start: Point; y?: number }
  | { type: 'marquee'; start: Point; additive: boolean }
  | { type: 'pan'; startScreen: Point; origin: { x: number; y: number } }
  | { type: 'waypoint'; edgeId: string; index: number; insert: boolean; moved: boolean }
  | { type: 'message'; edgeId: string; start: Point; origY: number }
  | { type: 'divider'; id: string; index: number };

interface Preview {
  connect?: { from: Point; to: Point; target?: string };
  marquee?: Rect;
}

/** Élément créé quand on relâche un lien dans le vide. */
function quickTargetKind(type: DiagramType, source: NodeKind): NodeKind | null {
  switch (type) {
    case 'useCase':
      return source === 'actor' || source === 'useCase' ? 'useCase' : null;
    case 'activity':
      return source === 'note' || source === 'partition' || source === 'activityFinal' || source === 'flowFinal' ? null : 'action';
    case 'class':
      return source === 'class' || source === 'interface' ? 'class' : null;
    case 'deployment':
      return source === 'device' || source === 'node' || source === 'executionEnvironment' ? source : null;
    case 'sequence':
      return 'lifeline';
  }
}

function isLifelineKind(k: NodeKind) {
  return k === 'lifeline' || k === 'actorLifeline';
}

/** Zone de préhension d'un conteneur : en-tête ou bordure (l'intérieur reste libre). */
function inContainerGrabZone(node: UmlNode, p: Point): boolean {
  const r = nodeBounds(node);
  const header = node.kind === 'node' || node.kind === 'device' || node.kind === 'executionEnvironment' ? 50 : 34;
  if (p.y <= r.y + header) return true;
  const m = 7;
  return p.x <= r.x + m || p.x >= r.x + r.w - m || p.y >= r.y + r.h - m;
}

interface Props {
  issues: Issue[];
}

export function Canvas({ issues }: Props) {
  const diagram = useEditor((s) => s.diagram)!;
  const selection = useEditor((s) => s.selection);
  const viewport = useEditor((s) => s.viewport);
  const tool = useEditor((s) => s.tool);
  const editing = useEditor((s) => s.editing);
  const showMinimap = usePrefs((s) => s.minimap);

  const svgRef = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const spaceDown = useRef(false);
  const [preview, setPreview] = useState<Preview>({});
  const [hover, setHover] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guides>({});

  const ctx = useMemo(() => buildRenderContext(diagram), [diagram]);
  const selected = useMemo(() => new Set(selection), [selection]);

  const severity = useMemo(() => {
    const map = new Map<string, 'error' | 'warning'>();
    for (const i of issues) {
      for (const id of i.elementIds) {
        if (map.get(id) !== 'error') map.set(id, i.severity);
      }
    }
    return map;
  }, [issues]);

  const edgeColor = useCallback(
    (id: string): MarkerColor => (selected.has(id) ? 'selected' : severity.get(id) ?? 'default'),
    [selected, severity],
  );

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    const v = useEditor.getState().viewport;
    return { x: (clientX - rect.left - v.x) / v.zoom, y: (clientY - rect.top - v.y) / v.zoom };
  }, []);

  // --- Zoom / défilement à la molette -------------------------------------------------
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = useEditor.getState().viewport;
      if (e.ctrlKey || e.metaKey) {
        const rect = svg.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const zoom = Math.min(4, Math.max(0.2, v.zoom * Math.exp(-e.deltaY * 0.0015)));
        const k = zoom / v.zoom;
        useEditor.getState().setViewport({ zoom, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k });
      } else {
        useEditor.getState().setViewport({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) });
      }
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) {
        spaceDown.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // --- Création rapide --------------------------------------------------------------
  const startEditingNode = useCallback((id: string) => {
    const n = useEditor.getState().diagram?.nodes.find((x) => x.id === id);
    if (!n) return;
    if (n.kind === 'note') useEditor.getState().setEditing({ id, field: 'text' });
    else if (!NODE_KINDS[n.kind].unnamed) useEditor.getState().setEditing({ id, field: 'name' });
  }, []);

  const createNodeAt = useCallback(
    (kind: NodeKind, p: Point, edit = true) => {
      const id = useEditor.getState().addNode(kind, p.x, p.y);
      if (edit) startEditingNode(id);
      return id;
    },
    [startEditingNode],
  );

  // --- Pointeur -------------------------------------------------------------------
  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    const store = useEditor.getState();
    // Quitte tout champ de saisie (édition en cours, propriétés, titre) : le blur enregistre
    // la valeur et les raccourcis (Suppr, Retour arrière…) s'appliquent de nouveau au canevas
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable="true"]')) active.blur();
    const p = toWorld(e.clientX, e.clientY);
    const target = e.target as Element;
    svgRef.current?.setPointerCapture(e.pointerId);

    if (e.button === 1 || (e.button === 0 && spaceDown.current)) {
      gesture.current = { type: 'pan', startScreen: { x: e.clientX, y: e.clientY }, origin: { x: store.viewport.x, y: store.viewport.y } };
      return;
    }
    if (e.button !== 0) return;

    const handle = target.closest('[data-handle]');
    if (handle) {
      const kind = handle.getAttribute('data-handle');
      const id = handle.getAttribute('data-for')!;
      const index = Number(handle.getAttribute('data-index') ?? 0);
      store.beginGesture();
      if (kind === 'resize') {
        const n = store.diagram!.nodes.find((x) => x.id === id)!;
        gesture.current = { type: 'resize', id, start: p, orig: nodeBounds(n) };
      } else if (kind === 'connect') {
        gesture.current = { type: 'connect', source: id, start: p };
      } else if (kind === 'waypoint' || kind === 'waypoint-new') {
        gesture.current = { type: 'waypoint', edgeId: id, index, insert: kind === 'waypoint-new', moved: false };
      } else if (kind === 'divider') {
        gesture.current = { type: 'divider', id, index };
      }
      return;
    }

    const hit = target.closest('[data-id]');
    let hitId = hit?.getAttribute('data-id') ?? null;
    const hitType = hit?.getAttribute('data-type');
    let node = hitType === 'node' ? store.diagram!.nodes.find((n) => n.id === hitId) : undefined;

    // L'intérieur d'un conteneur se comporte comme le fond (sélection, création)
    if (node && NODE_KINDS[node.kind].container && !selected.has(node.id) && !inContainerGrabZone(node, p)) {
      node = undefined;
      hitId = null;
    }

    // Outil de création d'élément
    if (store.tool.type === 'node') {
      createNodeAt(store.tool.kind, p);
      if (!e.shiftKey) store.setTool({ type: 'select' });
      return;
    }

    if (node) {
      const lifelineBody = isLifelineKind(node.kind) && target.getAttribute('data-part') === 'body';
      if (store.tool.type === 'edge' || lifelineBody) {
        store.beginGesture();
        gesture.current = { type: 'connect', source: node.id, start: p, y: diagram.type === 'sequence' ? snapValue(p.y, store.snap) : undefined };
        return;
      }
      if (e.shiftKey) store.toggleSelection(node.id);
      else if (!selected.has(node.id)) store.setSelection([node.id]);
      const current = useEditor.getState().selection;
      const ids = new Set(current.filter((id) => store.diagram!.nodes.some((n) => n.id === id)));
      if (!ids.has(node.id)) return;
      for (const id of [...ids]) for (const c of descendants(store.diagram!, id)) ids.add(c);
      const origin = new Map<string, Point>();
      for (const n of store.diagram!.nodes) if (ids.has(n.id)) origin.set(n.id, { x: n.x, y: n.y });
      const edgeOrigin = new Map<string, { y?: number; waypoints?: Point[] }>();
      for (const ed of store.diagram!.edges) {
        if (ids.has(ed.source) && ids.has(ed.target) && ed.waypoints?.length) edgeOrigin.set(ed.id, { waypoints: ed.waypoints });
      }
      // Guides d'alignement : bords et centres des autres éléments
      const moving = store.diagram!.nodes.filter((n) => ids.has(n.id));
      const box = unionRect(moving.map(outline))!;
      const targets = store.diagram!.nodes.filter((n) => !ids.has(n.id) && n.kind !== 'fragment').map(outline);
      store.beginGesture();
      gesture.current = { type: 'move', start: p, ids: [...ids], origin, edgeOrigin, moved: false, clickedId: node.id, shift: e.shiftKey, box, targets };
      return;
    }

    if (hitId && hitType === 'edge') {
      const edge = store.diagram!.edges.find((x) => x.id === hitId)!;
      if (e.shiftKey) store.toggleSelection(edge.id);
      else store.setSelection([edge.id]);
      if (isMessage(edge.kind)) {
        store.beginGesture();
        gesture.current = { type: 'message', edgeId: edge.id, start: p, origY: edge.y ?? 0 };
      }
      return;
    }

    // Séquence : sous une ligne de vie (même au-delà de sa fin), on trace un message
    if (diagram.type === 'sequence') {
      const l = lifelineAt(ctx.lifelines, p.x, p.y, 12 / store.viewport.zoom);
      if (l && p.y > l.top + l.headerH && Math.abs(l.cx - p.x) <= 12 / store.viewport.zoom) {
        store.beginGesture();
        gesture.current = { type: 'connect', source: l.node.id, start: p, y: snapValue(p.y, store.snap) };
        return;
      }
    }

    // Fond
    gesture.current = { type: 'marquee', start: p, additive: e.shiftKey };
    if (!e.shiftKey) store.setSelection([]);
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    const store = useEditor.getState();
    const p = toWorld(e.clientX, e.clientY);
    if (!g) {
      const hit = (e.target as Element).closest('[data-id]');
      const id = hit?.getAttribute('data-type') === 'node' ? hit.getAttribute('data-id') : null;
      if (id !== hover) setHover(id);
      return;
    }
    const snap = store.snap && !e.altKey;
    switch (g.type) {
      case 'pan':
        store.setViewport({ ...store.viewport, x: g.origin.x + e.clientX - g.startScreen.x, y: g.origin.y + e.clientY - g.startScreen.y });
        break;
      case 'move': {
        let dx = p.x - g.start.x;
        let dy = p.y - g.start.y;
        if (!g.moved && Math.hypot(dx, dy) * store.viewport.zoom < 3) return;
        g.moved = true;
        const lead = g.origin.get(g.clickedId)!;
        const fixedY = diagram.type === 'sequence' && g.ids.every((id) => isLifelineKind(store.diagram!.nodes.find((n) => n.id === id)?.kind ?? 'note'));
        // L'alignement sur un autre élément l'emporte sur la grille (Alt : ni l'un ni l'autre)
        const found = e.altKey ? {} : alignGuides(g.box, g.targets, dx, dy, 6 / store.viewport.zoom);
        dx = found.dx ?? snapValue(lead.x + dx, snap) - lead.x;
        dy = found.dy ?? snapValue(lead.y + dy, snap) - lead.y;
        const next: Guides = { x: found.guides?.x, y: fixedY ? undefined : found.guides?.y };
        if (next.x !== guides.x || next.y !== guides.y) setGuides(next);
        store.mutate(
          (d) => {
            for (const n of d.nodes) {
              const o = g.origin.get(n.id);
              if (!o) continue;
              n.x = o.x + dx;
              if (!(d.type === 'sequence' && isLifelineKind(n.kind))) n.y = o.y + dy;
            }
            for (const ed of d.edges) {
              const o = g.edgeOrigin.get(ed.id);
              if (o?.waypoints) ed.waypoints = o.waypoints.map((w) => ({ x: w.x + dx, y: w.y + dy }));
            }
          },
          { record: false },
        );
        break;
      }
      case 'resize': {
        const n = store.diagram!.nodes.find((x) => x.id === g.id);
        if (!n) return;
        const vertical = (n.kind === 'fork' || n.kind === 'join') && n.orientation === 'vertical';
        const minW = isClassifier(n) ? 80 : n.kind === 'fork' || n.kind === 'join' ? (vertical ? 4 : 30) : 30;
        const minH = n.kind === 'fork' || n.kind === 'join' ? (vertical ? 30 : 4) : 20;
        const w = Math.max(minW, snapValue(g.orig.w + p.x - g.start.x, snap));
        const h = Math.max(minH, snapValue(g.orig.h + p.y - g.start.y, snap));
        store.mutate(
          (d) => {
            const m = d.nodes.find((x) => x.id === g.id)!;
            m.w = w;
            if (!isClassifier(m)) m.h = h;
          },
          { record: false },
        );
        break;
      }
      case 'connect': {
        const src = ctx.nodes.get(g.source);
        if (!src) return;
        let from: Point;
        let to = p;
        let targetId: string | undefined;
        if (diagram.type === 'sequence' && g.y !== undefined) {
          const l = ctx.lifelines.get(g.source);
          from = { x: l?.cx ?? p.x, y: g.y };
          to = { x: p.x, y: g.y };
          targetId = lifelineAt(ctx.lifelines, p.x, g.y)?.node.id;
        } else {
          from = center(nodeBounds(src));
          const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-type="node"]');
          targetId = el?.getAttribute('data-id') ?? undefined;
        }
        setPreview({ connect: { from, to, target: targetId } });
        break;
      }
      case 'marquee':
        setPreview({ marquee: normalizeRect(g.start, p) });
        break;
      case 'waypoint': {
        const x = snapValue(p.x, snap);
        const y = snapValue(p.y, snap);
        store.mutate(
          (d) => {
            const ed = d.edges.find((x2) => x2.id === g.edgeId);
            if (!ed) return;
            const list = ed.waypoints ?? [];
            if (g.insert && !g.moved) list.splice(g.index, 0, { x, y });
            else list[g.index] = { x, y };
            ed.waypoints = list;
          },
          { record: false },
        );
        g.moved = true;
        break;
      }
      case 'message': {
        const y = snapValue(g.origY + p.y - g.start.y, snap);
        store.mutate(
          (d) => {
            const ed = d.edges.find((x) => x.id === g.edgeId);
            if (ed) ed.y = y;
          },
          { record: false },
        );
        break;
      }
      case 'divider': {
        store.mutate(
          (d) => {
            const n = d.nodes.find((x) => x.id === g.id);
            if (!n || !n.dividers) return;
            const prev = g.index > 0 ? n.dividers[g.index - 1] + 0.05 : 0.08;
            const next = g.index < n.dividers.length - 1 ? n.dividers[g.index + 1] - 0.05 : 0.95;
            n.dividers[g.index] = Math.min(next, Math.max(prev, (p.y - n.y) / n.h));
          },
          { record: false },
        );
        break;
      }
    }
  };

  const onPointerUp = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    gesture.current = null;
    setPreview({});
    if (guides.x || guides.y) setGuides({});
    if (!g) return;
    const store = useEditor.getState();
    const p = toWorld(e.clientX, e.clientY);
    switch (g.type) {
      case 'move':
        if (g.moved) {
          store.mutate((d) => store.reparent(d.nodes.map((n) => n.id), d), { record: false });
        } else if (!g.shift && store.selection.length > 1) {
          store.setSelection([g.clickedId]);
        }
        store.endGesture();
        break;
      case 'resize':
      case 'divider':
      case 'message':
        if (g.type === 'resize') store.mutate((d) => store.reparent(d.nodes.map((n) => n.id), d), { record: false });
        store.endGesture();
        break;
      case 'waypoint':
        store.endGesture();
        break;
      case 'marquee': {
        const r = normalizeRect(g.start, p);
        if (r.w < 3 && r.h < 3) break;
        const ids = diagram.nodes.filter((n) => containsRect(r, nodeBounds(n))).map((n) => n.id);
        const idSet = new Set(ids);
        const edges = diagram.edges.filter((ed) => idSet.has(ed.source) && idSet.has(ed.target)).map((ed) => ed.id);
        const base = g.additive ? store.selection : [];
        store.setSelection([...new Set([...base, ...ids, ...edges])]);
        break;
      }
      case 'connect':
        finishConnect(g, p, e);
        break;
      case 'pan':
        break;
    }
  };

  const finishConnect = (g: Extract<Gesture, { type: 'connect' }>, p: Point, e: RPointerEvent<SVGSVGElement>) => {
    const store = useEditor.getState();
    const d = store.diagram!;
    const src = d.nodes.find((n) => n.id === g.source);
    if (!src) return store.endGesture();
    const dist = Math.hypot(p.x - g.start.x, p.y - g.start.y) * store.viewport.zoom;
    let targetId: string | undefined;
    if (d.type === 'sequence' && g.y !== undefined) {
      targetId = lifelineAt(ctx.lifelines, p.x, g.y)?.node.id;
      if (targetId === src.id && Math.abs(p.y - g.start.y) * store.viewport.zoom < 15 && Math.abs(p.x - g.start.x) * store.viewport.zoom < 20) targetId = undefined;
    } else {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-type="node"]');
      targetId = el?.getAttribute('data-id') ?? undefined;
    }
    const explicit = store.tool.type === 'edge' ? store.tool.kind : undefined;

    if (!targetId) {
      if (dist < 30) {
        // Simple clic sur le corps d'une ligne de vie : sélection
        store.setSelection([src.id]);
        return store.endGesture();
      }
      const kind = quickTargetKind(d.type, src.kind);
      if (!kind) return store.endGesture();
      const newId = store.addNode(kind, p.x, d.type === 'sequence' ? p.y : p.y);
      const tgt = useEditor.getState().diagram!.nodes.find((n) => n.id === newId)!;
      const edgeKind = explicit ?? suggestEdgeKind(d.type, src.kind, tgt.kind, false);
      store.addEdge(edgeKind, src.id, newId, g.y);
      store.endGesture();
      store.setSelection([newId]);
      startEditingNode(newId);
      return;
    }

    const tgt = d.nodes.find((n) => n.id === targetId)!;
    const same = tgt.id === src.id;
    if (same && d.type !== 'sequence' && !explicit) {
      store.setSelection([src.id]);
      return store.endGesture();
    }
    const kind = explicit ?? suggestEdgeKind(d.type, src.kind, tgt.kind, same);
    const id = store.addEdge(kind, src.id, tgt.id, g.y);
    store.endGesture();
    if (kind === 'syncMessage' || kind === 'asyncMessage') store.setEditing({ id, field: 'edgeName' });
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const store = useEditor.getState();
    const p = toWorld(e.clientX, e.clientY);
    // La capture du pointeur redirige l'événement vers le <svg> : on retrouve l'élément sous la souris
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (under?.closest('[data-handle]')) return;
    const hit = under?.closest('[data-id]');
    const id = hit?.getAttribute('data-id');
    let node = id && hit?.getAttribute('data-type') === 'node' ? store.diagram!.nodes.find((n) => n.id === id) : undefined;
    // Intérieur d'un conteneur : on crée un élément dedans plutôt que de renommer le conteneur
    if (node && NODE_KINDS[node.kind].container && !inContainerGrabZone(node, p)) node = undefined;

    if (id && (node || hit?.getAttribute('data-type') === 'edge')) {
      const edit = editAt(store.diagram!, ctx, id, p);
      store.setSelection([id]);
      if (edit) store.setEditing(edit);
      return;
    }
    // Double-clic sur le fond : création de l'élément principal
    createNodeAt(DIAGRAM_TYPES[diagram.type].primaryNode, p);
  };

  // --- Glisser-déposer depuis la palette -------------------------------------------
  const onDragOver = (e: DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-uml-node')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDrop = (e: DragEvent) => {
    const kind = e.dataTransfer.getData('application/x-uml-node') as NodeKind;
    if (!kind) return;
    e.preventDefault();
    createNodeAt(kind, toWorld(e.clientX, e.clientY));
  };

  // --- Superpositions -----------------------------------------------------------------
  const z = viewport.zoom;
  const hs = 8 / z;
  const selectedNodesList = diagram.nodes.filter((n) => selected.has(n.id));
  const single = selectedNodesList.length === 1 && selection.length === 1 ? selectedNodesList[0] : undefined;
  const selectedEdge = selection.length === 1 ? diagram.edges.find((ed) => ed.id === selection[0]) : undefined;

  const outline = (n: UmlNode) => {
    const l = ctx.lifelines.get(n.id);
    if (l) return { x: n.x, y: l.top, w: n.w, h: l.bottom - l.top };
    return nodeBounds(n);
  };

  const dropTarget = preview.connect?.target ? diagram.nodes.find((n) => n.id === preview.connect!.target) : undefined;
  const containerHint = (() => {
    const g = gesture.current;
    if (g?.type !== 'move' || !g.moved || !single) return undefined;
    return findContainer(diagram, single);
  })();

  const cursor = tool.type === 'node' ? 'crosshair' : tool.type === 'edge' ? 'alias' : undefined;

  return (
    <div className="canvas-wrap" onDragOver={onDragOver} onDrop={onDrop}>
      <svg
        ref={svgRef}
        className="canvas"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="grid" width={GRID * z} height={GRID * z} patternUnits="userSpaceOnUse" x={viewport.x} y={viewport.y}>
            <circle cx={0.75} cy={0.75} r={0.75} fill="#cbd5e1" />
          </pattern>
        </defs>
        <rect x={0} y={0} width="100%" height="100%" fill="url(#grid)" />
        <Markers />
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${z})`}>
          <DiagramContent diagram={diagram} ctx={ctx} interactive edgeColor={edgeColor} />

          {/* Problèmes de validation */}
          {diagram.nodes.map((n) => {
            const sev = severity.get(n.id);
            if (!sev || selected.has(n.id)) return null;
            const r = outline(n);
            return (
              <rect key={`iss-${n.id}`} x={r.x - 4} y={r.y - 4} width={r.w + 8} height={r.h + 8} rx={4} fill="none" stroke={sev === 'error' ? COLORS.error : COLORS.warning} strokeWidth={1.5 / z} strokeDasharray={`${4 / z} ${3 / z}`} pointerEvents="none" />
            );
          })}

          {containerHint && (() => {
            const r = nodeBounds(containerHint);
            return <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="rgba(37,99,235,0.06)" stroke={COLORS.selected} strokeWidth={2 / z} pointerEvents="none" />;
          })()}

          {/* Sélection */}
          {selectedNodesList.map((n) => {
            const r = outline(n);
            return <rect key={`sel-${n.id}`} x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} fill="none" stroke={COLORS.selected} strokeWidth={1.5 / z} pointerEvents="none" />;
          })}

          {hover && !selected.has(hover) && !gesture.current && (() => {
            const n = diagram.nodes.find((x) => x.id === hover);
            if (!n) return null;
            const r = outline(n);
            return <rect x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} fill="none" stroke={COLORS.selected} strokeOpacity={0.35} strokeWidth={1.5 / z} pointerEvents="none" />;
          })()}

          {single && !NODE_KINDS[single.kind].fixedSize && (() => {
            const r = outline(single);
            return <rect data-handle="resize" data-for={single.id} x={r.x + r.w - hs / 2} y={r.y + r.h - hs / 2} width={hs} height={hs} fill="#fff" stroke={COLORS.selected} strokeWidth={1.5 / z} style={{ cursor: 'nwse-resize' }} />;
          })()}

          {single && diagram.type !== 'sequence' && (() => {
            const r = outline(single);
            const cx = r.x + r.w + 14 / z;
            const cy = r.y + Math.min(r.h / 2, 40);
            return (
              <g data-handle="connect" data-for={single.id} style={{ cursor: 'crosshair' }}>
                <circle cx={cx} cy={cy} r={8 / z} fill={COLORS.selected} />
                <path d={`M${cx - 4 / z},${cy} h${8 / z} M${cx},${cy - 4 / z} v${8 / z}`} stroke="#fff" strokeWidth={1.6 / z} />
                <title>Glisser pour relier à un autre élément</title>
              </g>
            );
          })()}

          {single?.kind === 'fragment' &&
            (single.dividers ?? []).map((dv, i) => (
              <rect key={`div-${i}`} data-handle="divider" data-for={single.id} data-index={i} x={single.x + single.w / 2 - hs} y={single.y + single.h * dv - hs / 2} width={hs * 2} height={hs} fill="#fff" stroke={COLORS.selected} strokeWidth={1.5 / z} style={{ cursor: 'ns-resize' }} />
            ))}

          {selectedEdge && !isMessage(selectedEdge.kind) && (() => {
            const pts = edgePoints(selectedEdge, ctx);
            if (!pts) return null;
            const way = selectedEdge.waypoints ?? [];
            const handles = [];
            for (let i = 0; i < way.length; i++) {
              handles.push(<circle key={`w${i}`} data-handle="waypoint" data-for={selectedEdge.id} data-index={i} cx={way[i].x} cy={way[i].y} r={hs / 1.6} fill={COLORS.selected} stroke="#fff" strokeWidth={1 / z} style={{ cursor: 'move' }} />);
            }
            if (selectedEdge.source !== selectedEdge.target || way.length) {
              for (let i = 0; i < pts.length - 1; i++) {
                const mx = (pts[i].x + pts[i + 1].x) / 2;
                const my = (pts[i].y + pts[i + 1].y) / 2;
                handles.push(<circle key={`n${i}`} data-handle="waypoint-new" data-for={selectedEdge.id} data-index={i} cx={mx} cy={my} r={hs / 2} fill="#fff" stroke={COLORS.selected} strokeWidth={1.2 / z} style={{ cursor: 'copy' }}><title>Glisser pour courber le lien</title></circle>);
              }
            }
            return <g>{handles}</g>;
          })()}

          {preview.connect && (
            <g pointerEvents="none">
              {dropTarget && (() => {
                const r = outline(dropTarget);
                return <rect x={r.x - 4} y={r.y - 4} width={r.w + 8} height={r.h + 8} fill="none" stroke={COLORS.selected} strokeWidth={2 / z} />;
              })()}
              <line x1={preview.connect.from.x} y1={preview.connect.from.y} x2={preview.connect.to.x} y2={preview.connect.to.y} stroke={COLORS.selected} strokeWidth={1.5 / z} strokeDasharray={`${5 / z} ${4 / z}`} />
            </g>
          )}

          {guides.x && <line className="guide" x1={guides.x.v} y1={guides.x.from - 12 / z} x2={guides.x.v} y2={guides.x.to + 12 / z} strokeWidth={1 / z} />}
          {guides.y && <line className="guide" x1={guides.y.from - 12 / z} y1={guides.y.v} x2={guides.y.to + 12 / z} y2={guides.y.v} strokeWidth={1 / z} />}

          {preview.marquee && (
            <rect x={preview.marquee.x} y={preview.marquee.y} width={preview.marquee.w} height={preview.marquee.h} fill="rgba(37,99,235,0.08)" stroke={COLORS.selected} strokeWidth={1 / z} pointerEvents="none" />
          )}
        </g>
      </svg>
      {showMinimap && diagram.nodes.length > 0 && <Minimap diagram={diagram} ctx={ctx} />}
      {editing && <InlineEditor key={`${editing.id}:${editing.field}:${editing.index ?? ''}`} editing={editing} ctx={ctx} />}
    </div>
  );
}
