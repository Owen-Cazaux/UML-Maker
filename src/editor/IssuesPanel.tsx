import { AlertTriangle, CheckCircle2, Wand2, XCircle } from 'lucide-react';
import { center, nodeBounds, unionRect } from '../model/geometry';
import type { Diagram, Issue, Rect } from '../model/types';
import { useEditor } from '../store/editorStore';
import { fixAll, fixFor, type Fix } from './fixes';

/** Applique une correction (modification ou saisie du texte manquant). */
export function runFix(fix: Fix) {
  const store = useEditor.getState();
  if (fix.apply) {
    store.mutate((d) => {
      fix.apply!(d as Diagram);
      store.reparent(
        d.nodes.map((n) => n.id),
        d,
      );
    });
  }
  if (fix.edit) {
    store.setSelection([fix.edit.id]);
    store.setEditing(fix.edit);
  }
}

/** Bouton « Corriger » d'un problème, s'il existe une correction. */
export function FixButton({ issue }: { issue: Issue }) {
  const diagram = useEditor((s) => s.diagram)!;
  const fix = fixFor(issue, diagram);
  if (!fix) return null;
  return (
    <button
      className="fix-btn"
      title={fix.edit ? 'Saisir le texte manquant' : 'Corriger automatiquement (Ctrl+Z pour annuler)'}
      onClick={(e) => {
        e.stopPropagation();
        runFix(fix);
      }}
    >
      <Wand2 size={12} /> {fix.label}
    </button>
  );
}

/** Centre la vue sur des éléments. */
export function focusElements(ids: string[], viewportSize: { w: number; h: number }) {
  const store = useEditor.getState();
  const d = store.diagram;
  if (!d) return;
  const rects: Rect[] = [];
  for (const id of ids) {
    const n = d.nodes.find((x) => x.id === id);
    if (n) rects.push(nodeBounds(n));
    const e = d.edges.find((x) => x.id === id);
    if (e) {
      for (const end of [e.source, e.target]) {
        const m = d.nodes.find((x) => x.id === end);
        if (m) rects.push(e.y !== undefined ? { x: m.x, y: e.y - 20, w: m.w, h: 40 } : nodeBounds(m));
      }
    }
  }
  const r = unionRect(rects);
  if (!r) return;
  const c = center(r);
  const z = store.viewport.zoom;
  store.setViewport({ zoom: z, x: viewportSize.w / 2 - c.x * z, y: viewportSize.h / 2 - c.y * z });
}

export function IssuesPanel({ issues, viewportSize }: { issues: Issue[]; viewportSize: () => { w: number; h: number } }) {
  const setSelection = useEditor((s) => s.setSelection);
  const diagram = useEditor((s) => s.diagram)!;
  const autoFixable = issues.filter((i) => fixFor(i, diagram)?.apply).length;
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.length - errors;

  return (
    <div className="issues">
      <h3>
        Conformité UML
        <span className="counts">
          {errors > 0 && (
            <span className="badge error">
              <XCircle size={12} /> {errors}
            </span>
          )}
          {warnings > 0 && (
            <span className="badge warning">
              <AlertTriangle size={12} /> {warnings}
            </span>
          )}
        </span>
      </h3>
      {autoFixable > 1 && (
        <button
          className="btn small fix-all"
          onClick={() =>
            useEditor.getState().mutate((d) => {
              fixAll(d as Diagram);
              useEditor.getState().reparent(
                d.nodes.map((n) => n.id),
                d,
              );
            })
          }
          title="Applique toutes les corrections automatiques (Ctrl+Z pour annuler)"
        >
          <Wand2 size={14} /> Tout corriger ({autoFixable})
        </button>
      )}
      {issues.length === 0 ? (
        <p className="ok">
          <CheckCircle2 size={16} /> Le diagramme respecte les règles UML vérifiées.
        </p>
      ) : (
        <ul className="issue-list">
          {issues.map((i, k) => (
            <li
              key={k}
              className={`${i.severity} ${i.elementIds.length ? 'clickable' : ''}`}
              title={i.rule}
              onClick={() => {
                if (!i.elementIds.length) return;
                setSelection(i.elementIds);
                focusElements(i.elementIds, viewportSize());
              }}
            >
              {i.severity === 'error' ? <XCircle size={14} /> : <AlertTriangle size={14} />}
              <span>
                {i.message}
                <FixButton issue={i} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
