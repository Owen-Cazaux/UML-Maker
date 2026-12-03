import { Copy, FileText, FolderOpen, Moon, Search, Sun, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { EXAMPLES } from '../model/examples';
import { createDiagram, newId } from '../model/factory';
import { FILE_EXTENSION, parseDiagramFile } from '../model/fileFormat';
import { DIAGRAM_TYPES } from '../model/registry';
import type { DiagramSummary, DiagramType } from '../model/types';
import { DiagramIcon } from './DiagramIcon';
import { usePrefs } from '../store/prefs';
import { GroupPdfDialog } from './GroupPdfDialog';
import { Thumbnail } from './Thumbnail';

const TYPES = Object.keys(DIAGRAM_TYPES) as DiagramType[];

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

type SortKey = 'recent' | 'name' | 'type';

/** Recherche insensible à la casse et aux accents. */
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function Home({ onOpen }: { onOpen: (id: string) => void }) {
  const [list, setList] = useState<DiagramSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dataDir, setDataDir] = useState<string>('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [groupOpen, setGroupOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<DiagramType | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('recent');
  const { dark, setDark } = usePrefs();
  const searchRef = useRef<HTMLInputElement>(null);

  // Liste affichée : recherche, filtre par type et tri
  const visible = useMemo(() => {
    const q = normalize(query.trim());
    const items = (list ?? []).filter((d) => (typeFilter === 'all' || d.type === typeFilter) && (!q || normalize(`${d.name} ${DIAGRAM_TYPES[d.type].label}`).includes(q)));
    const byName = (a: DiagramSummary, b: DiagramSummary) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base', numeric: true });
    if (sort === 'name') items.sort(byName);
    else if (sort === 'type') items.sort((a, b) => DIAGRAM_TYPES[a.type].label.localeCompare(DIAGRAM_TYPES[b.type].label, 'fr') || byName(a, b));
    else items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return items;
  }, [list, query, typeFilter, sort]);

  // Ctrl+F ou / : aller à la recherche
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') || (e.key === '/' && !typing)) {
        if (!searchRef.current) return;
        e.preventDefault();
        searchRef.current.focus();
        searchRef.current.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const refresh = useCallback(() => {
    api
      .list()
      .then((l) => {
        setList(l);
        setSelected((sel) => sel.filter((id) => l.some((d) => d.id === id)));
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    refresh();
    api.info().then((i) => setDataDir(i.dataDir)).catch(() => {});
  }, [refresh]);

  const create = async (type: DiagramType, example = false) => {
    try {
      const d = example ? EXAMPLES[type]() : createDiagram(type);
      await api.save(d);
      onOpen(d.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const importFiles = async (files: FileList | File[]) => {
    let lastId: string | null = null;
    for (const file of Array.from(files)) {
      try {
        const d = parseDiagramFile(await file.text());
        // Un fichier importé ne remplace jamais un diagramme existant
        if (list?.some((x) => x.id === d.id)) d.id = newId();
        await api.save(d);
        lastId = d.id;
      } catch (e) {
        setError(`${file.name} : ${(e as Error).message}`);
        return;
      }
    }
    if (lastId) onOpen(lastId);
  };

  const duplicate = async (s: DiagramSummary) => {
    try {
      const d = await api.get(s.id);
      const now = new Date().toISOString();
      await api.save({ ...d, id: newId(), name: `${d.name} (copie)`, createdAt: now, updatedAt: now });
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (s: DiagramSummary) => {
    if (!window.confirm(`Supprimer définitivement « ${s.name} » ?\nCette action est irréversible (pensez à l'exporter avant si besoin).`)) return;
    try {
      await api.remove(s.id);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div
      className={`home ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) void importFiles(e.dataTransfer.files);
      }}
    >
      <header className="home-header">
        <div className="logo">
          <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden>
            <rect x="3" y="4" width="26" height="24" rx="2" fill="#fff" stroke="#2563eb" strokeWidth="2.5" />
            <line x1="3" y1="12" x2="29" y2="12" stroke="#2563eb" strokeWidth="2" />
            <line x1="3" y1="20" x2="29" y2="20" stroke="#2563eb" strokeWidth="2" />
          </svg>
          <div>
            <h1>UML Maker</h1>
            <p>Diagrammes UML conformes, rapidement et en local.</p>
          </div>
        </div>
        <div className="home-actions">
          <button className="icon-btn" onClick={() => setDark(!dark)} title={dark ? 'Mode clair' : 'Mode sombre'}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            <FolderOpen size={16} /> Ouvrir un fichier {FILE_EXTENSION}
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={`${FILE_EXTENSION},.json`}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void importFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </header>

      {error && (
        <div className="alert" role="alert">
          {error}
          <button className="link" onClick={() => setError(null)}>
            Fermer
          </button>
        </div>
      )}

      <section>
        <h2>Nouveau diagramme</h2>
        <div className="type-grid">
          {TYPES.map((t) => (
            <button key={t} className="type-card" onClick={() => create(t)}>
              <DiagramIcon type={t} />
              <strong>{DIAGRAM_TYPES[t].label}</strong>
              <span>{DIAGRAM_TYPES[t].description}</span>
            </button>
          ))}
        </div>
        <div className="examples">
          <span>Ou partir d'un exemple :</span>
          {TYPES.map((t) => (
            <button key={t} className="link" onClick={() => create(t, true)}>
              {DIAGRAM_TYPES[t].label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Mes diagrammes</h2>
          {!!list?.length && (
            <div className="section-actions">
              <label className="check">
                <input
                  type="checkbox"
                  checked={visible.length > 0 && visible.every((d) => selected.includes(d.id))}
                  ref={(el) => {
                    if (el) el.indeterminate = visible.some((d) => selected.includes(d.id)) && !visible.every((d) => selected.includes(d.id));
                  }}
                  onChange={(e) => {
                    const ids = visible.map((d) => d.id);
                    setSelected((sel) => (e.target.checked ? [...new Set([...sel, ...ids])] : sel.filter((id) => !ids.includes(id))));
                  }}
                />
                Tout sélectionner
              </label>
              <button className="btn" onClick={() => setGroupOpen(true)} title="Regrouper plusieurs diagrammes dans un seul PDF">
                <FileText size={16} /> {selected.length ? `Exporter la sélection en PDF (${selected.length})` : 'PDF groupé…'}
              </button>
            </div>
          )}
        </div>
        {list === null && !error && <p className="muted">Chargement…</p>}
        {list?.length === 0 && <p className="muted">Aucun diagramme pour l'instant. Créez-en un ci-dessus ou glissez un fichier {FILE_EXTENSION} ici.</p>}
        {!!list?.length && (
          <div className="list-tools">
            <label className="search">
              <Search size={15} />
              <input ref={searchRef} type="search" value={query} placeholder="Rechercher un diagramme…  (Ctrl+F)" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQuery('')} aria-label="Rechercher un diagramme" />
              {query && (
                <button className="icon-btn" onClick={() => setQuery('')} title="Effacer">
                  <X size={14} />
                </button>
              )}
            </label>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as DiagramType | 'all')} aria-label="Filtrer par type">
              <option value="all">Tous les types</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {DIAGRAM_TYPES[t].label} ({list.filter((d) => d.type === t).length})
                </option>
              ))}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Trier">
              <option value="recent">Modifiés récemment</option>
              <option value="name">Nom (A → Z)</option>
              <option value="type">Type</option>
            </select>
          </div>
        )}
        {!!list?.length && visible.length === 0 && (
          <p className="muted">
            Aucun diagramme ne correspond.{' '}
            <button
              className="link"
              onClick={() => {
                setQuery('');
                setTypeFilter('all');
              }}
            >
              Effacer les filtres
            </button>
          </p>
        )}
        {!!visible.length && (
          <ul className="diagram-list">
            {visible.map((d) => (
              <li key={d.id} className={selected.includes(d.id) ? 'selected' : undefined}>
                <input
                  type="checkbox"
                  className="row-check"
                  title="Sélectionner pour le PDF groupé"
                  checked={selected.includes(d.id)}
                  onChange={(e) => setSelected((sel) => (e.target.checked ? [...sel, d.id] : sel.filter((x) => x !== d.id)))}
                />
                <button className="diagram-open" onClick={() => onOpen(d.id)}>
                  <Thumbnail summary={d} />
                  <span className="diagram-name">{d.name}</span>
                  <span className="diagram-type">{DIAGRAM_TYPES[d.type].label}</span>
                  <span className="diagram-date">{dateFormat.format(new Date(d.updatedAt))}</span>
                </button>
                <button className="icon-btn" title="Dupliquer" onClick={() => duplicate(d)}>
                  <Copy size={16} />
                </button>
                <button className="icon-btn danger" title="Supprimer" onClick={() => remove(d)}>
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {dataDir && <p className="muted small">Dossier d'enregistrement : {dataDir}</p>}
      </section>

      {groupOpen && (
        <GroupPdfDialog
          // Ordre de la liste, pas l'ordre de clic
          // Dans l'ordre affiché, puis les éléments sélectionnés masqués par la recherche
          initial={[...visible, ...(list ?? []).filter((d) => !visible.includes(d))].filter((d) => selected.includes(d.id))}
          onClose={() => setGroupOpen(false)}
        />
      )}
    </div>
  );
}
