import { useEffect, useRef, useState } from 'react';
import { edgePoints, type RenderContext } from '../model/edgeGeometry';
import { classLayout, isClassifier, nodeBounds, polylineMidpoint } from '../model/geometry';
import type { Rect } from '../model/types';
import { useEditor, type InlineEdit } from '../store/editorStore';

const MULTILINE: InlineEdit['field'][] = ['attributes', 'operations', 'literals', 'text'];

const PLACEHOLDER: Partial<Record<InlineEdit['field'], string>> = {
  attributes: '- nom : String\n+ age : int = 0',
  operations: '+ calculer(x : int) : int',
  literals: 'VALEUR_1\nVALEUR_2',
  guard: 'condition',
  edgeName: 'message(arg)',
};

/** Champ de saisie posé sur le canevas pour modifier un texte directement. */
export function InlineEditor({ editing, ctx }: { editing: InlineEdit; ctx: RenderContext }) {
  const diagram = useEditor((s) => s.diagram)!;
  const viewport = useEditor((s) => s.viewport);
  const node = diagram.nodes.find((n) => n.id === editing.id);
  const edge = diagram.edges.find((e) => e.id === editing.id);

  const initial = (() => {
    if (node) {
      if (editing.field === 'name') return node.name;
      if (editing.field === 'text') return node.text ?? '';
      if (editing.field === 'attributes' || editing.field === 'operations' || editing.field === 'literals') return node[editing.field] ?? '';
    }
    if (edge) return (editing.field === 'guard' ? edge.guard : edge.name) ?? '';
    return '';
  })();

  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  if (!node && !edge) return null;

  // Zone à recouvrir (coordonnées du monde)
  let area: Rect;
  if (node) {
    const b = nodeBounds(node);
    area = b;
    if (isClassifier(node)) {
      const l = classLayout(node);
      const s = l.sections.find((x) => x.kind === editing.field);
      area = s ? { x: b.x, y: b.y + s.y, w: l.w, h: Math.max(s.h, 60) } : { x: b.x, y: b.y, w: l.w, h: l.headerH };
    } else if (node.kind === 'lifeline' || node.kind === 'actorLifeline') {
      const info = ctx.lifelines.get(node.id);
      area = { x: node.x, y: info?.top ?? node.y, w: node.w, h: info?.headerH ?? 40 };
    } else if (node.kind === 'actor') {
      area = { x: b.x - 40, y: b.y + b.h - 22, w: b.w + 80, h: 24 };
    } else if (node.kind === 'systemBoundary' || node.kind === 'partition' || node.kind === 'package' || node.kind === 'device' || node.kind === 'node' || node.kind === 'executionEnvironment') {
      area = { x: b.x, y: b.y, w: b.w, h: 40 };
    }
  } else {
    const pts = edgePoints(edge!, ctx) ?? [];
    const mid = pts.length ? polylineMidpoint(pts).point : { x: 0, y: 0 };
    area = { x: mid.x - 90, y: mid.y - 16, w: 180, h: 28 };
  }

  const multiline = MULTILINE.includes(editing.field);
  const z = viewport.zoom;
  const minH = multiline ? 70 : 30;
  const style: React.CSSProperties = {
    left: area.x * z + viewport.x,
    top: area.y * z + viewport.y + (multiline ? 0 : Math.max(0, (area.h * z - minH) / 2)),
    width: Math.max(140, area.w * z),
    height: multiline ? Math.max(minH, area.h * z) : minH,
  };

  const commit = () => {
    if (done.current) return;
    done.current = true;
    const store = useEditor.getState();
    if (value !== initial) {
      if (node) {
        if (editing.field === 'name') store.updateNode(node.id, { name: value.trim() });
        else store.updateNode(node.id, { [editing.field]: value });
      } else if (edge) {
        store.updateEdge(edge.id, editing.field === 'guard' ? { guard: value.trim().replace(/^\[|\]$/g, '') } : { name: value.trim() });
      }
    }
    store.setEditing(null);
  };

  const cancel = () => {
    done.current = true;
    useEditor.getState().setEditing(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') cancel();
    if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commit();
    }
  };

  return multiline ? (
    <textarea
      ref={ref}
      className="inline-editor"
      style={style}
      value={value}
      placeholder={PLACEHOLDER[editing.field]}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      title="Une ligne par élément — Ctrl+Entrée pour valider, Échap pour annuler"
    />
  ) : (
    <input
      ref={ref}
      className="inline-editor"
      style={style}
      value={value}
      placeholder={PLACEHOLDER[editing.field]}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}
