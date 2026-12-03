import { ArrowLeft, Download, FileImage, FileJson, FileText, Grid3x3, Map as MapIcon, Maximize, Moon, Redo2, Sun, Undo2, Wand2, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DIAGRAM_TYPES } from '../model/registry';
import { useEditor } from '../store/editorStore';
import { usePrefs } from '../store/prefs';

export type SaveStatus = 'saved' | 'saving' | 'pending' | 'error';

interface Props {
  onHome: () => void;
  onFit: () => void;
  onZoom: (factor: number) => void;
  onExport: (format: 'native' | 'png' | 'pdf' | 'svg') => void;
  onLayout: () => void;
  saveStatus: SaveStatus;
  saveError?: string;
}

const STATUS_LABEL: Record<SaveStatus, string> = {
  saved: 'Enregistré',
  saving: 'Enregistrement…',
  pending: 'Modifié',
  error: 'Non enregistré',
};

export function Toolbar({ onHome, onFit, onZoom, onExport, onLayout, saveStatus, saveError }: Props) {
  const diagram = useEditor((s) => s.diagram)!;
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const zoom = useEditor((s) => s.viewport.zoom);
  const snap = useEditor((s) => s.snap);
  const { undo, redo, setSnap, updateDiagram } = useEditor.getState();
  const { dark, minimap, setDark, setMinimap } = usePrefs();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  const pick = (f: 'native' | 'png' | 'pdf' | 'svg') => {
    setMenu(false);
    onExport(f);
  };

  return (
    <header className="toolbar">
      <button className="icon-btn" onClick={onHome} title="Retour à la liste des diagrammes">
        <ArrowLeft size={18} />
      </button>
      <input className="title-input" value={diagram.name} onChange={(e) => updateDiagram({ name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} aria-label="Nom du diagramme" />
      <span className="type-badge">{DIAGRAM_TYPES[diagram.type].label}</span>
      <span className={`save-status ${saveStatus}`} title={saveError}>
        {STATUS_LABEL[saveStatus]}
      </span>

      <div className="toolbar-spacer" />

      <div className="tool-group">
        <button className="icon-btn" onClick={undo} disabled={!canUndo} title="Annuler (Ctrl+Z)">
          <Undo2 size={18} />
        </button>
        <button className="icon-btn" onClick={redo} disabled={!canRedo} title="Rétablir (Ctrl+Y)">
          <Redo2 size={18} />
        </button>
      </div>

      <div className="tool-group">
        <button className="btn small" onClick={onLayout} disabled={!diagram.nodes.length} title="Réorganiser automatiquement le diagramme (Ctrl+Maj+L)">
          <Wand2 size={15} /> Ranger
        </button>
      </div>

      <div className="tool-group">
        <button className="icon-btn" onClick={() => onZoom(1 / 1.2)} title="Zoom arrière">
          <ZoomOut size={18} />
        </button>
        <button className="zoom-label" onClick={() => onZoom(0)} title="Zoom 100 %">
          {Math.round(zoom * 100)} %
        </button>
        <button className="icon-btn" onClick={() => onZoom(1.2)} title="Zoom avant">
          <ZoomIn size={18} />
        </button>
        <button className="icon-btn" onClick={onFit} title="Ajuster à l'écran">
          <Maximize size={18} />
        </button>
        <button className={`icon-btn ${snap ? 'on' : ''}`} onClick={() => setSnap(!snap)} title="Magnétisme de la grille">
          <Grid3x3 size={18} />
        </button>
        <button className={`icon-btn ${minimap ? 'on' : ''}`} onClick={() => setMinimap(!minimap)} title="Mini-carte">
          <MapIcon size={18} />
        </button>
        <button className="icon-btn" onClick={() => setDark(!dark)} title={dark ? 'Mode clair' : 'Mode sombre'}>
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      <div className="menu-anchor" ref={menuRef}>
        <button className="btn primary" onClick={() => setMenu(!menu)}>
          <Download size={16} /> Exporter
        </button>
        {menu && (
          <div className="menu">
            <button onClick={() => pick('native')}>
              <FileJson size={16} />
              <span>
                Fichier UML Maker <small>.umlmaker — rouvrable dans l'application</small>
              </span>
            </button>
            <button onClick={() => pick('png')}>
              <FileImage size={16} />
              <span>
                Image PNG <small>haute résolution</small>
              </span>
            </button>
            <button onClick={() => pick('pdf')}>
              <FileText size={16} />
              <span>
                Document PDF <small>vectoriel</small>
              </span>
            </button>
            <button onClick={() => pick('svg')}>
              <FileImage size={16} />
              <span>
                Image SVG <small>vectorielle</small>
              </span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
