import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { center, nodeBounds, unionRect } from '../model/geometry';
import type { Issue, Rect } from '../model/types';
import { useEditor } from '../store/editorStore';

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
              <span>{i.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
