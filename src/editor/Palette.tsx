import { createEdge, createNode } from '../model/factory';
import { DIAGRAM_TYPES, EDGE_KINDS, NODE_KINDS } from '../model/registry';
import type { EdgeKind, NodeKind } from '../model/types';
import { EdgeView } from '../render/EdgeView';
import { Markers } from '../render/Markers';
import { NodeShape } from '../render/NodeShape';
import { useEditor } from '../store/editorStore';

/** Aperçu miniature d'un élément, dessiné avec le vrai rendu UML. */
function NodePreview({ kind }: { kind: NodeKind }) {
  const n = createNode(kind, 0, 0);
  n.name = '';
  if (kind === 'note') n.text = '';
  if (kind === 'enumeration') n.literals = '';
  if (kind === 'fragment') {
    n.guards = [];
    n.dividers = [];
  }
  let vw = n.w;
  let vh = n.h;
  if (kind === 'lifeline' || kind === 'actorLifeline') {
    vh = 110;
    n.h = 110;
  }
  if (kind === 'class' || kind === 'interface' || kind === 'enumeration') vh = 60;
  const pad = 6;
  vw += pad * 2;
  vh += pad * 2;
  return (
    <svg viewBox={`${-pad} ${-pad} ${vw} ${vh}`} className="palette-preview" aria-hidden>
      <NodeShape node={n} />
    </svg>
  );
}

function EdgePreview({ kind }: { kind: EdgeKind }) {
  const e = { ...createEdge(kind, 'a', 'b'), name: '' };
  return (
    <svg viewBox="-2 0 70 22" className="palette-preview edge" aria-hidden>
      <Markers />
      <EdgeView bare edge={e} ctx={{ nodes: new Map(), lifelines: new Map() }} points={[{ x: 1, y: 11 }, { x: 63, y: 11 }]} />
    </svg>
  );
}

export function Palette() {
  const diagram = useEditor((s) => s.diagram)!;
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const meta = DIAGRAM_TYPES[diagram.type];

  return (
    <aside className="palette">
      <h3>Éléments</h3>
      <div className="palette-grid">
        {meta.nodes.map((kind, i) => {
          const active = tool.type === 'node' && tool.kind === kind;
          return (
            <button
              key={kind}
              className={`palette-item ${active ? 'active' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-uml-node', kind);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => setTool(active ? { type: 'select' } : { type: 'node', kind })}
              title={`${NODE_KINDS[kind].label} — ${NODE_KINDS[kind].description}\nGlisser sur le canevas, ou cliquer puis cliquer sur le canevas${i < 9 ? ` (touche ${i + 1})` : ''}`}
            >
              <NodePreview kind={kind} />
              <span>{NODE_KINDS[kind].label}</span>
            </button>
          );
        })}
      </div>

      <h3>{diagram.type === 'sequence' ? 'Messages' : 'Relations'}</h3>
      <div className="palette-list">
        <button className={`palette-row ${tool.type === 'select' ? 'active' : ''}`} onClick={() => setTool({ type: 'select' })} title="Sélection (Échap). Les liens sont choisis automatiquement selon les éléments reliés.">
          <span className="auto-icon">↖</span>
          <span>Automatique</span>
        </button>
        {meta.edges.map((kind) => {
          const active = tool.type === 'edge' && tool.kind === kind;
          return (
            <button
              key={kind}
              className={`palette-row ${active ? 'active' : ''}`}
              onClick={() => setTool(active ? { type: 'select' } : { type: 'edge', kind })}
              title={`${EDGE_KINDS[kind].label} — ${EDGE_KINDS[kind].description}`}
            >
              <EdgePreview kind={kind} />
              <span>{EDGE_KINDS[kind].label}</span>
            </button>
          );
        })}
      </div>
      <div className="palette-help">
        {diagram.type === 'sequence' ? (
          <p>Glissez le long d'une ligne de vie vers une autre pour créer un message. Relâchez dans le vide pour créer une nouvelle ligne de vie.</p>
        ) : (
          <p>Sélectionnez un élément puis glissez la pastille <b>+</b> vers un autre élément (ou dans le vide pour en créer un).</p>
        )}
        <p>Double-clic sur le fond : nouvel élément. Double-clic sur un texte : le modifier.</p>
      </div>
    </aside>
  );
}
