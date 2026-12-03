import { useLayoutEffect, useRef, useState } from 'react';
import { edgePoints, type RenderContext } from '../model/edgeGeometry';
import { classLayout, isClassifier, nodeBounds, polylineMidpoint } from '../model/geometry';
import { FONT_FAMILY } from '../model/text';
import type { Rect, UmlEdge, UmlNode } from '../model/types';
import { useEditor, type InlineEdit } from '../store/editorStore';
import { nextClassField } from './editTarget';

const MULTILINE: InlineEdit['field'][] = ['attributes', 'operations', 'literals', 'text'];

const PLACEHOLDER: Partial<Record<InlineEdit['field'], string>> = {
  attributes: '- nom : String\n+ age : int = 0',
  operations: '+ calculer(x : int) : int',
  literals: 'VALEUR_1\nVALEUR_2',
  guard: 'condition',
  edgeName: 'nom',
  fragmentGuard: 'condition',
  lifelineLabel: 'nom : Type',
  sourceMultiplicity: '1',
  targetMultiplicity: '0..*',
};

const HINT: Partial<Record<InlineEdit['field'], string>> = {
  attributes: 'Une ligne par attribut : [+-#~] nom : Type',
  operations: 'Une ligne par opération : [+-#~] nom(p : Type) : Retour',
  literals: 'Une ligne par valeur',
  lifelineLabel: 'nom : Type (nom facultatif)',
  guard: 'Garde, sans crochets',
  fragmentGuard: 'Garde de l\'opérande, sans crochets',
  sourceMultiplicity: 'Multiplicité : 1, 0..1, *, 1..*',
  targetMultiplicity: 'Multiplicité : 1, 0..1, *, 1..*',
};

function readValue(node: UmlNode | undefined, edge: UmlEdge | undefined, e: InlineEdit): string {
  if (node) {
    switch (e.field) {
      case 'name':
        return node.name;
      case 'text':
        return node.text ?? '';
      case 'attributes':
      case 'operations':
      case 'literals':
        return node[e.field] ?? '';
      case 'lifelineLabel':
        return node.typeName?.trim() ? `${node.name.trim()}${node.name.trim() ? ' ' : ''}: ${node.typeName.trim()}` : node.name;
      case 'fragmentGuard':
        return node.guards?.[e.index ?? 0] ?? '';
    }
  }
  if (edge) {
    switch (e.field) {
      case 'guard':
        return edge.guard ?? '';
      case 'sourceMultiplicity':
        return edge.sourceMultiplicity ?? '';
      case 'targetMultiplicity':
        return edge.targetMultiplicity ?? '';
      default:
        return edge.name ?? '';
    }
  }
  return '';
}

function writeValue(node: UmlNode | undefined, edge: UmlEdge | undefined, e: InlineEdit, value: string): void {
  const store = useEditor.getState();
  if (node) {
    switch (e.field) {
      case 'name':
        return store.updateNode(node.id, { name: value.trim() });
      case 'lifelineLabel': {
        const i = value.indexOf(':');
        if (i < 0 || node.kind !== 'lifeline') return store.updateNode(node.id, { name: value.trim(), typeName: '' });
        return store.updateNode(node.id, { name: value.slice(0, i).trim(), typeName: value.slice(i + 1).trim() });
      }
      case 'fragmentGuard': {
        const count = (node.dividers?.length ?? 0) + 1;
        const guards = Array.from({ length: count }, (_, k) => node.guards?.[k] ?? '');
        guards[e.index ?? 0] = value.trim().replace(/^\[|\]$/g, '');
        return store.updateNode(node.id, { guards });
      }
      default:
        return store.updateNode(node.id, { [e.field]: value });
    }
  }
  if (edge) {
    switch (e.field) {
      case 'guard':
        return store.updateEdge(edge.id, { guard: value.trim().replace(/^\[|\]$/g, '') });
      case 'sourceMultiplicity':
      case 'targetMultiplicity':
        return store.updateEdge(edge.id, { [e.field]: value.trim() });
      default:
        return store.updateEdge(edge.id, { name: value.trim() });
    }
  }
}

/** Indices [début, fin] de la n-ième ligne non vide d'un texte. */
function lineRange(text: string, n: number): [number, number] | null {
  let offset = 0;
  let k = 0;
  for (const raw of text.split('\n')) {
    if (raw.trim()) {
      if (k === n) return [offset, offset + raw.length];
      k++;
    }
    offset += raw.length + 1;
  }
  return null;
}

/** Champ de saisie posé sur le canevas pour modifier un texte directement. */
export function InlineEditor({ editing, ctx }: { editing: InlineEdit; ctx: RenderContext }) {
  const diagram = useEditor((s) => s.diagram)!;
  const viewport = useEditor((s) => s.viewport);
  const node = diagram.nodes.find((n) => n.id === editing.id);
  const edge = diagram.edges.find((e) => e.id === editing.id);

  const [initial] = useState(() => readValue(node, edge, editing));
  const [value, setValue] = useState(() => editing.seed ?? initial);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const done = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const range = editing.line !== undefined ? lineRange(value, editing.line) : null;
    if (editing.seed !== undefined) el.setSelectionRange(value.length, value.length);
    else if (range) el.setSelectionRange(range[0], range[1]);
    else el.select();
  }, []);

  if (!node && !edge) return null;

  const multiline = MULTILINE.includes(editing.field);
  const z = viewport.zoom;
  const fontSize = Math.max(12, 13 * z);
  const lineHeight = Math.max(15, 16 * z);

  // Zone à recouvrir (coordonnées du monde)
  let area: Rect;
  let align: 'left' | 'center' = 'center';
  if (node) {
    const b = nodeBounds(node);
    area = b;
    if (isClassifier(node)) {
      const l = classLayout(node);
      const s = l.sections.find((x) => x.kind === editing.field);
      if (s) {
        area = { x: b.x, y: b.y + s.y, w: l.w, h: s.h };
        align = 'left';
      } else {
        area = { x: b.x, y: b.y, w: l.w, h: l.headerH };
      }
    } else if (node.kind === 'lifeline' || node.kind === 'actorLifeline') {
      const info = ctx.lifelines.get(node.id);
      area = node.kind === 'lifeline' ? { x: node.x, y: info?.top ?? node.y, w: node.w, h: info?.headerH ?? 40 } : { x: node.x - 30, y: (info?.top ?? node.y) + 50, w: node.w + 60, h: 24 };
    } else if (node.kind === 'actor') {
      area = { x: b.x - 40, y: b.y + b.h - 22, w: b.w + 80, h: 24 };
    } else if (node.kind === 'fragment' && editing.field === 'fragmentGuard') {
      const d = [0, ...(node.dividers ?? [])][editing.index ?? 0] ?? 0;
      area = { x: b.x + (editing.index ? 6 : 50), y: b.y + b.h * d + 2, w: Math.min(260, b.w - 60), h: 24 };
      align = 'left';
    } else if (node.kind === 'decision' || node.kind === 'merge') {
      area = { x: b.x + b.w + 4, y: b.y - 8, w: 140, h: 24 };
      align = 'left';
    } else if (node.kind === 'note') {
      align = 'left';
    } else if (['systemBoundary', 'partition', 'package', 'device', 'node', 'executionEnvironment'].includes(node.kind)) {
      area = { x: b.x, y: b.y, w: b.w, h: 40 };
    }
  } else {
    const pts = edgePoints(edge!, ctx) ?? [];
    if (editing.field === 'sourceMultiplicity' || editing.field === 'targetMultiplicity') {
      const end = editing.field === 'sourceMultiplicity' ? pts[0] : pts[pts.length - 1];
      area = { x: (end?.x ?? 0) - 40, y: (end?.y ?? 0) - 26, w: 80, h: 24 };
    } else {
      const mid = pts.length ? polylineMidpoint(pts).point : { x: 0, y: 0 };
      area = { x: mid.x - 100, y: mid.y - 16, w: 200, h: 28 };
    }
  }

  // Hauteur adaptée au contenu (zone de texte multiligne qui s'agrandit)
  const lineCount = Math.max(1, value.split('\n').length + (multiline ? 1 : 0));
  const contentH = multiline ? lineCount * lineHeight + 12 : lineHeight + 14;
  const left = area.x * z + viewport.x;
  const top = area.y * z + viewport.y;
  const width = Math.max(multiline ? 220 : 120, area.w * z);
  const height = multiline ? Math.max(area.h * z, contentH) : contentH;
  const style: React.CSSProperties = {
    left,
    top: multiline ? top : top + Math.max(0, (area.h * z - height) / 2),
    width,
    height,
    fontSize,
    lineHeight: `${lineHeight}px`,
    fontFamily: FONT_FAMILY,
    textAlign: align,
  };

  const commit = () => {
    if (done.current) return;
    done.current = true;
    if (value !== initial) writeValue(node, edge, editing, value);
    useEditor.getState().setEditing(null);
  };

  const cancel = () => {
    done.current = true;
    useEditor.getState().setEditing(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commit();
    } else if (e.key === 'Tab' && node && isClassifier(node)) {
      // Tab : passe au compartiment suivant de la classe
      const next = nextClassField(node, editing.field, e.shiftKey);
      e.preventDefault();
      if (value !== initial) writeValue(node, edge, editing, value);
      done.current = true;
      useEditor.getState().setEditing(next ? { id: node.id, field: next } : null);
    }
  };

  const hint = [
    HINT[editing.field],
    multiline ? 'Ctrl+Entrée ou clic à côté : valider' : 'Entrée : valider',
    node && isClassifier(node) ? 'Tab : compartiment suivant' : null,
    'Échap : annuler',
  ]
    .filter(Boolean)
    .join(' · ');

  const common = {
    ref,
    className: `inline-editor ${multiline ? 'multi' : ''}`,
    style,
    value,
    spellCheck: false,
    placeholder: PLACEHOLDER[editing.field],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValue(e.target.value),
    onBlur: commit,
    onKeyDown,
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  };

  return (
    <>
      {multiline ? <textarea {...common} /> : <input {...common} />}
      <div className="inline-hint" style={{ left, top: (multiline ? top : top + Math.max(0, (area.h * z - height) / 2)) + height + 4 }}>
        {hint}
      </div>
    </>
  );
}
