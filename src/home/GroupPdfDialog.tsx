import { ArrowDown, ArrowUp, FilePlus2, FileText, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { FILE_EXTENSION, parseDiagramFile } from '../model/fileFormat';
import { DIAGRAM_TYPES } from '../model/registry';
import type { Diagram, DiagramSummary, DiagramType } from '../model/types';
import { DiagramIcon } from './DiagramIcon';

/** Élément du groupe : diagramme enregistré ou fichier .umlmaker ajouté depuis le disque. */
interface GroupItem {
  key: string;
  name: string;
  type: DiagramType;
  origin: 'saved' | 'file';
  savedId?: string;
  diagram?: Diagram;
}

interface Props {
  initial: DiagramSummary[];
  onClose: () => void;
}

export function GroupPdfDialog({ initial, onClose }: Props) {
  const [items, setItems] = useState<GroupItem[]>(() =>
    initial.map((s) => ({ key: `saved:${s.id}`, name: s.name, type: s.type, origin: 'saved', savedId: s.id })),
  );
  const [title, setTitle] = useState('Diagrammes UML');
  const [cover, setCover] = useState(true);
  const [headers, setHeaders] = useState(true);
  const [pageFormat, setPageFormat] = useState<'a4' | 'fit'>('a4');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const addFiles = async (files: FileList) => {
    const added: GroupItem[] = [];
    for (const file of Array.from(files)) {
      try {
        const d = parseDiagramFile(await file.text());
        added.push({ key: `file:${file.name}:${Date.now()}:${added.length}`, name: d.name, type: d.type, origin: 'file', diagram: d });
      } catch (e) {
        setError(`${file.name} : ${(e as Error).message}`);
      }
    }
    setItems((list) => [...list, ...added]);
  };

  const move = (index: number, delta: number) => {
    setItems((list) => {
      const next = [...list];
      const j = index + delta;
      if (j < 0 || j >= next.length) return list;
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
  };

  const run = async () => {
    setError(null);
    try {
      setBusy('Chargement des diagrammes…');
      const diagrams: Diagram[] = [];
      for (const item of items) diagrams.push(item.diagram ?? (await api.get(item.savedId!)));
      const { exportPdfBook } = await import('../export/exportDiagram');
      await exportPdfBook(diagrams, {
        title,
        cover,
        headers,
        pageFormat,
        onProgress: (done, total) => setBusy(`Génération du PDF… ${done} / ${total}`),
      });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="group-pdf-title">
        <header className="modal-header">
          <h2 id="group-pdf-title">
            <FileText size={18} /> Exporter un groupe en PDF
          </h2>
          <button className="icon-btn" onClick={onClose} disabled={!!busy} title="Fermer (Échap)">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body">
          <label className="field">
            <span className="field-label">Titre du document</span>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>

          <div className="field">
            <span className="field-label">
              Diagrammes du groupe ({items.length}) — une page par diagramme, dans cet ordre
            </span>
            {items.length === 0 ? (
              <p className="muted small">Cochez des diagrammes dans « Mes diagrammes » ou ajoutez des fichiers {FILE_EXTENSION}.</p>
            ) : (
              <ol className="group-list">
                {items.map((item, i) => (
                  <li key={item.key}>
                    <span className="group-index">{i + 1}</span>
                    <DiagramIcon type={item.type} small />
                    <span className="group-name">{item.name}</span>
                    <span className="group-meta">
                      {DIAGRAM_TYPES[item.type].label}
                      {item.origin === 'file' && ' · fichier'}
                    </span>
                    <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} title="Monter">
                      <ArrowUp size={15} />
                    </button>
                    <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === items.length - 1} title="Descendre">
                      <ArrowDown size={15} />
                    </button>
                    <button className="icon-btn danger" onClick={() => setItems((l) => l.filter((x) => x.key !== item.key))} title="Retirer du groupe">
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <div>
              <button className="btn small" onClick={() => fileInput.current?.click()}>
                <FilePlus2 size={14} /> Ajouter des fichiers {FILE_EXTENSION}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={`${FILE_EXTENSION},.json`}
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) void addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="options-grid">
            <label className="check">
              <input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} />
              Page de garde avec sommaire cliquable
            </label>
            <label className="check">
              <input type="checkbox" checked={headers} onChange={(e) => setHeaders(e.target.checked)} />
              Titre et numéro sur chaque page
            </label>
            <label className="field">
              <span className="field-label">Format des pages</span>
              <select value={pageFormat} onChange={(e) => setPageFormat(e.target.value as 'a4' | 'fit')}>
                <option value="a4">A4 — diagramme ajusté à la page (portrait ou paysage)</option>
                <option value="fit">Taille réelle — chaque page à la taille du diagramme</option>
              </select>
            </label>
          </div>

          {error && <div className="alert">{error}</div>}
        </div>

        <footer className="modal-footer">
          <span className="muted small">{busy}</span>
          <button className="btn" onClick={onClose} disabled={!!busy}>
            Annuler
          </button>
          <button className="btn primary" onClick={run} disabled={!!busy || items.length === 0}>
            <FileText size={16} /> Exporter en PDF
          </button>
        </footer>
      </div>
    </div>
  );
}
