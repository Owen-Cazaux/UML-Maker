import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { contentBounds } from '../export/bounds';
import { DIAGRAM_TYPES } from '../model/registry';
import { useEditor } from '../store/editorStore';
import { validateDiagram } from '../validation';
import { Canvas } from './Canvas';
import { defaultEdit } from './editTarget';
import { IssuesPanel } from './IssuesPanel';
import { Palette } from './Palette';
import { PropertiesPanel } from './PropertiesPanel';
import { Toolbar, type SaveStatus } from './Toolbar';

const SAVE_DELAY = 700;

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

interface Props {
  id: string;
  onHome: () => void;
}

export function Editor({ id, onHome }: Props) {
  const diagram = useEditor((s) => s.diagram);
  const revision = useEditor((s) => s.revision);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<string>();
  const [toast, setToast] = useState<string | null>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const savedRevision = useRef(0);

  // Chargement
  useEffect(() => {
    let cancelled = false;
    api
      .get(id)
      .then((d) => {
        if (cancelled) return;
        useEditor.getState().load(d);
        savedRevision.current = 0;
        requestAnimationFrame(() => fit());
      })
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
      useEditor.getState().close();
    };
  }, [id]);

  // Enregistrement automatique
  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current);
    const { diagram: d, revision: rev } = useEditor.getState();
    if (!d || rev === savedRevision.current) return;
    setSaveStatus('saving');
    try {
      await api.save(d);
      savedRevision.current = rev;
      setSaveStatus(useEditor.getState().revision === rev ? 'saved' : 'pending');
      setSaveError(undefined);
    } catch (e) {
      setSaveStatus('error');
      setSaveError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!diagram || revision === savedRevision.current) return;
    setSaveStatus('pending');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(saveNow, SAVE_DELAY);
  }, [revision, diagram, saveNow]);

  useEffect(() => {
    const flush = () => {
      const { diagram: d, revision: rev } = useEditor.getState();
      if (d && rev !== savedRevision.current) {
        // keepalive : la requête aboutit même si la page se ferme
        fetch(`/api/diagrams/${d.id}`, { method: 'PUT', body: JSON.stringify(d), headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      void saveNow();
    };
  }, [saveNow]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((t) => (t === message ? null : t)), 3500);
  }, []);

  // Vue
  const viewportSize = useCallback(() => {
    const r = centerRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 800, h: r?.height ?? 600 };
  }, []);

  const fit = useCallback(() => {
    const d = useEditor.getState().diagram;
    if (!d) return;
    const b = contentBounds(d);
    const { w, h } = viewportSize();
    if (!b) {
      useEditor.getState().setViewport({ x: 40, y: 40, zoom: 1 });
      return;
    }
    const zoom = Math.min(1.5, Math.max(0.2, Math.min((w - 80) / b.w, (h - 80) / b.h)));
    useEditor.getState().setViewport({ zoom, x: w / 2 - (b.x + b.w / 2) * zoom, y: h / 2 - (b.y + b.h / 2) * zoom });
  }, [viewportSize]);

  const zoomBy = useCallback(
    (factor: number) => {
      const v = useEditor.getState().viewport;
      const { w, h } = viewportSize();
      const zoom = factor === 0 ? 1 : Math.min(4, Math.max(0.2, v.zoom * factor));
      const k = zoom / v.zoom;
      useEditor.getState().setViewport({ zoom, x: w / 2 - (w / 2 - v.x) * k, y: h / 2 - (h / 2 - v.y) * k });
    },
    [viewportSize],
  );

  const layout = useCallback(() => {
    useEditor.getState().autoLayout();
    requestAnimationFrame(() => fit());
    showToast('Diagramme réorganisé — Ctrl+Z pour annuler.');
  }, [fit, showToast]);

  const doExport = useCallback(
    async (format: 'native' | 'png' | 'pdf' | 'svg') => {
      const d = useEditor.getState().diagram;
      if (!d) return;
      try {
        // Chargé à la demande : le rendu statique et jsPDF sont volumineux
        const { exportNative, exportPdf, exportPng, exportSvg } = await import('../export/exportDiagram');
        if (format === 'native') exportNative(d);
        if (format === 'svg') exportSvg(d);
        if (format === 'png') await exportPng(d);
        if (format === 'pdf') await exportPdf(d);
      } catch (e) {
        showToast(`Échec de l'export : ${(e as Error).message}`);
      }
    },
    [showToast],
  );

  // Raccourcis clavier
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      if (!s.diagram) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (isTyping(e) || s.editing) return;
      const key = e.key.toLowerCase();
      if (mod && e.shiftKey && key === 'l') {
        e.preventDefault();
        layout();
        return;
      }
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        s.undo();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        s.redo();
      } else if (mod && key === 'c') {
        s.copy();
      } else if (mod && key === 'x') {
        s.copy();
        s.deleteSelection();
      } else if (mod && key === 'v') {
        e.preventDefault();
        s.paste();
      } else if (mod && key === 'd') {
        e.preventDefault();
        s.duplicate();
      } else if (mod && key === 'a') {
        e.preventDefault();
        s.selectAll();
      } else if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        zoomBy(1.2);
      } else if (mod && key === '-') {
        e.preventDefault();
        zoomBy(1 / 1.2);
      } else if (mod && key === '0') {
        e.preventDefault();
        fit();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        s.deleteSelection();
      } else if (e.key === 'Escape') {
        s.setTool({ type: 'select' });
        s.setSelection([]);
      } else if (e.key === 'F2' || e.key === 'Enter') {
        const edit = s.selection.length === 1 ? defaultEdit(s.diagram, s.selection[0]) : null;
        if (edit) {
          e.preventDefault();
          s.setEditing(edit);
        }
      } else if (!mod && !e.altKey && e.key.length === 1 && e.key !== ' ' && s.selection.length === 1) {
        // Saisie directe : taper un caractère remplace le texte de l'élément sélectionné
        const edit = defaultEdit(s.diagram, s.selection[0]);
        if (edit) {
          e.preventDefault();
          s.setEditing({ ...edit, seed: e.key });
        }
      } else if (e.key.startsWith('Arrow') && s.selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        s.nudge(dx, dy);
      } else if (!mod && !e.altKey && /^[1-9]$/.test(e.key)) {
        const kinds = DIAGRAM_TYPES[s.diagram.type].nodes;
        const kind = kinds[Number(e.key) - 1];
        if (kind) s.setTool({ type: 'node', kind });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fit, layout, saveNow, zoomBy]);

  // Validation UML en continu
  const deferred = useDeferredValue(diagram);
  const issues = useMemo(() => (deferred ? validateDiagram(deferred) : []), [deferred]);

  if (loadError) {
    return (
      <div className="center-message">
        <p>{loadError}</p>
        <button className="btn" onClick={onHome}>
          Retour à l'accueil
        </button>
      </div>
    );
  }
  if (!diagram || diagram.id !== id) return <div className="center-message">Chargement…</div>;

  return (
    <div className="editor">
      <Toolbar
        onHome={async () => {
          await saveNow();
          onHome();
        }}
        onFit={fit}
        onZoom={zoomBy}
        onExport={doExport}
        onLayout={layout}
        saveStatus={saveStatus}
        saveError={saveError}
      />
      <div className="editor-body">
        <Palette />
        <div className="editor-center" ref={centerRef}>
          <Canvas issues={issues} />
        </div>
        <aside className="sidebar">
          <PropertiesPanel issues={issues} />
          <IssuesPanel issues={issues} viewportSize={viewportSize} />
        </aside>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
