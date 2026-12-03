import { ArrowLeftRight, RotateCcw, Trash2 } from 'lucide-react';
import { DIAGRAM_TYPES, EDGE_KINDS, FRAGMENT_OPERATORS, NODE_KINDS, edgeAllowed, isMessage } from '../model/registry';
import type { FragmentOperator, Issue, Navigability, UmlEdge, UmlNode } from '../model/types';
import { useEditor } from '../store/editorStore';
import { FixButton } from './IssuesPanel';

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />;
}

function TextArea({ value, onChange, placeholder, rows = 4 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return <textarea rows={rows} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />;
}

/** Couleurs prêtes à l'emploi : fond clair et bordure assortie. */
const SWATCHES: { name: string; fill: string; stroke: string }[] = [
  { name: 'Bleu', fill: '#dbeafe', stroke: '#1d4ed8' },
  { name: 'Vert', fill: '#dcfce7', stroke: '#15803d' },
  { name: 'Jaune', fill: '#fef9c3', stroke: '#a16207' },
  { name: 'Orange', fill: '#ffedd5', stroke: '#c2410c' },
  { name: 'Rouge', fill: '#fee2e2', stroke: '#b91c1c' },
  { name: 'Violet', fill: '#ede9fe', stroke: '#6d28d9' },
  { name: 'Rose', fill: '#fce7f3', stroke: '#be185d' },
  { name: 'Gris', fill: '#f1f5f9', stroke: '#475569' },
];

/** Couleur de fond et de bordure des éléments sélectionnés. */
function ColorField({ nodes }: { nodes: UmlNode[] }) {
  const mutate = useEditor((s) => s.mutate);
  const ids = new Set(nodes.map((n) => n.id));
  const first = nodes[0];
  const apply = (patch: { fill?: string; stroke?: string }, coalesceKey?: string) =>
    mutate(
      (d) => {
        for (const n of d.nodes) {
          if (!ids.has(n.id)) continue;
          for (const k of ['fill', 'stroke'] as const) {
            if (!(k in patch)) continue;
            if (patch[k]) n[k] = patch[k];
            else delete n[k];
          }
        }
      },
      { coalesceKey },
    );
  const same = (k: 'fill' | 'stroke') => (nodes.every((n) => n[k] === first[k]) ? first[k] : undefined);
  const fill = same('fill');
  const stroke = same('stroke');
  return (
    <div className="field">
      <span className="field-label">Couleur{nodes.length > 1 ? ` (${nodes.length} éléments)` : ''}</span>
      <div className="swatches">
        <button className={`swatch none ${!fill && !stroke ? 'on' : ''}`} title="Couleurs par défaut" onClick={() => apply({ fill: undefined, stroke: undefined })}>
          <RotateCcw size={12} />
        </button>
        {SWATCHES.map((c) => (
          <button
            key={c.name}
            className={`swatch ${fill === c.fill && stroke === c.stroke ? 'on' : ''}`}
            title={c.name}
            style={{ background: c.fill, borderColor: c.stroke }}
            onClick={() => apply({ fill: c.fill, stroke: c.stroke })}
          />
        ))}
      </div>
      <div className="color-row">
        <label>
          Fond
          <input type="color" value={fill ?? '#ffffff'} onChange={(e) => apply({ fill: e.target.value }, `${first.id}:fill`)} />
        </label>
        <label>
          Bordure
          <input type="color" value={stroke ?? '#1f2937'} onChange={(e) => apply({ stroke: e.target.value }, `${first.id}:stroke`)} />
        </label>
      </div>
    </div>
  );
}

const STEREOTYPED = new Set(['actor', 'useCase', 'action', 'class', 'interface', 'enumeration', 'package', 'node', 'device', 'executionEnvironment', 'artifact', 'component', 'deploymentSpec', 'objectNode']);

function NodeProperties({ node }: { node: UmlNode }) {
  const update = useEditor((s) => s.updateNode);
  const meta = NODE_KINDS[node.kind];
  const set = (patch: Partial<UmlNode>, field: string) => update(node.id, patch, `${node.id}:${field}`);

  return (
    <>
      <div className="panel-kind">{meta.label}</div>
      <p className="panel-desc">{meta.description}</p>

      {!meta.unnamed && (
        <Field label={node.kind === 'lifeline' ? 'Nom de l\'objet' : 'Nom'}>
          <TextInput value={node.name} onChange={(v) => set({ name: v }, 'name')} />
        </Field>
      )}
      {node.kind === 'decision' || node.kind === 'merge' ? (
        <Field label="Étiquette (facultative)">
          <TextInput value={node.name} onChange={(v) => set({ name: v }, 'name')} />
        </Field>
      ) : null}

      {node.kind === 'lifeline' && (
        <Field label="Type (classe)" hint="Affiché « nom : Type ». Laissez le nom vide pour un objet anonyme.">
          <TextInput value={node.typeName ?? ''} placeholder="Commande" onChange={(v) => set({ typeName: v }, 'type')} />
        </Field>
      )}

      {STEREOTYPED.has(node.kind) && (
        <Field label="Stéréotype" hint="Sans les guillemets « », ex. entity, boundary, control">
          <TextInput value={node.stereotype ?? ''} onChange={(v) => set({ stereotype: v }, 'stereotype')} />
        </Field>
      )}

      {node.kind === 'class' && (
        <label className="check">
          <input type="checkbox" checked={!!node.isAbstract} onChange={(e) => update(node.id, { isAbstract: e.target.checked })} />
          Classe abstraite (nom en italique)
        </label>
      )}

      {(node.kind === 'class' || node.kind === 'interface') && (
        <Field label="Attributs" hint="Un par ligne : [+-#~] nom : Type [multiplicité] = défaut {static}">
          <TextArea value={node.attributes ?? ''} placeholder={'- nom : String\n+ age : int = 0'} onChange={(v) => set({ attributes: v }, 'attributes')} />
        </Field>
      )}
      {node.kind === 'enumeration' && (
        <Field label="Littéraux" hint="Un par ligne">
          <TextArea value={node.literals ?? ''} onChange={(v) => set({ literals: v }, 'literals')} />
        </Field>
      )}
      {(node.kind === 'class' || node.kind === 'interface' || node.kind === 'enumeration') && (
        <Field label="Opérations" hint="Un par ligne : [+-#~] nom(param : Type, …) : TypeRetour {abstract}">
          <TextArea value={node.operations ?? ''} placeholder="+ calculer(x : int) : int" onChange={(v) => set({ operations: v }, 'operations')} />
        </Field>
      )}

      {node.kind === 'note' && (
        <Field label="Texte">
          <TextArea value={node.text ?? ''} onChange={(v) => set({ text: v }, 'text')} rows={5} />
        </Field>
      )}

      {(node.kind === 'fork' || node.kind === 'join') && (
        <Field label="Orientation">
          <select
            value={node.orientation ?? 'horizontal'}
            onChange={(e) => {
              const o = e.target.value as 'horizontal' | 'vertical';
              if (o !== (node.orientation ?? 'horizontal')) update(node.id, { orientation: o, w: node.h, h: node.w });
            }}
          >
            <option value="horizontal">Horizontale</option>
            <option value="vertical">Verticale</option>
          </select>
        </Field>
      )}

      {node.kind === 'fragment' && <FragmentProperties node={node} />}

      <ColorField nodes={[node]} />
    </>
  );
}

function FragmentProperties({ node }: { node: UmlNode }) {
  const update = useEditor((s) => s.updateNode);
  const dividers = node.dividers ?? [];
  const count = dividers.length + 1;
  const guards = Array.from({ length: count }, (_, i) => node.guards?.[i] ?? '');
  const even = (n: number) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);

  return (
    <>
      <Field label="Opérateur">
        <select value={node.operator ?? 'alt'} onChange={(e) => update(node.id, { operator: e.target.value as FragmentOperator })}>
          {FRAGMENT_OPERATORS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      {node.operator === 'ref' ? (
        <Field label="Interaction référencée">
          <TextInput value={node.name} onChange={(v) => update(node.id, { name: v }, `${node.id}:name`)} />
        </Field>
      ) : (
        <div className="field">
          <span className="field-label">Opérandes et gardes</span>
          {guards.map((g, i) => (
            <div className="operand-row" key={i}>
              <span className="operand-index">{i + 1}</span>
              <input
                type="text"
                value={g}
                placeholder={i === 0 ? 'condition' : 'else'}
                onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const next = [...guards];
                  next[i] = e.target.value;
                  update(node.id, { guards: next }, `${node.id}:guard${i}`);
                }}
              />
              {count > 1 && (
                <button
                  className="icon-btn"
                  title="Supprimer l'opérande"
                  onClick={() => update(node.id, { guards: guards.filter((_, j) => j !== i), dividers: even(count - 1) })}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
          <button className="btn small" onClick={() => update(node.id, { guards: [...guards, ''], dividers: even(count + 1) })}>
            + Ajouter un opérande
          </button>
          <span className="field-hint">Saisissez les gardes sans crochets. Faites glisser les séparateurs sur le canevas.</span>
        </div>
      )}
    </>
  );
}

function EdgeProperties({ edge }: { edge: UmlEdge }) {
  const diagram = useEditor((s) => s.diagram)!;
  const update = useEditor((s) => s.updateEdge);
  const meta = EDGE_KINDS[edge.kind];
  const s = diagram.nodes.find((n) => n.id === edge.source);
  const t = diagram.nodes.find((n) => n.id === edge.target);
  const set = (patch: Partial<UmlEdge>, field: string) => update(edge.id, patch, `${edge.id}:${field}`);
  const structural = edge.kind === 'association' || edge.kind === 'aggregation' || edge.kind === 'composition';
  const flow = edge.kind === 'controlFlow' || edge.kind === 'objectFlow';
  const kinds = DIAGRAM_TYPES[diagram.type].edges.filter((k) => isMessage(k) === isMessage(edge.kind));

  return (
    <>
      <Field label="Type de lien">
        <select value={edge.kind} onChange={(e) => update(edge.id, { kind: e.target.value as UmlEdge['kind'] })}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {EDGE_KINDS[k].label}
              {s && t && !edgeAllowed(k, s.kind, t.kind, s.id === t.id) ? ' (non conforme ici)' : ''}
            </option>
          ))}
        </select>
      </Field>
      <p className="panel-desc">
        {meta.description}
        <br />
        <b>{s?.name || (s ? NODE_KINDS[s.kind].label : '?')}</b> → <b>{t?.name || (t ? NODE_KINDS[t.kind].label : '?')}</b>
      </p>

      {flow ? (
        <Field label="Garde" hint="Condition sans crochets, ex. « montant > 100 » ou « else »">
          <TextInput value={edge.guard ?? ''} onChange={(v) => set({ guard: v }, 'guard')} />
        </Field>
      ) : (
        edge.kind !== 'noteLink' && (
          <Field
            label={isMessage(edge.kind) ? 'Message' : edge.kind === 'communicationPath' ? 'Protocole / nom' : 'Nom'}
            hint={isMessage(edge.kind) ? 'ex. « payer(montant) » ou, pour un retour, « total »' : undefined}
          >
            <TextInput value={edge.name ?? ''} onChange={(v) => set({ name: v }, 'name')} />
          </Field>
        )
      )}

      {(structural || edge.kind === 'communicationPath') && (
        <div className="two-cols">
          <Field label={`Multiplicité côté ${s?.name || 'source'}`}>
            <TextInput value={edge.sourceMultiplicity ?? ''} placeholder="1" onChange={(v) => set({ sourceMultiplicity: v }, 'sm')} />
          </Field>
          <Field label={`Multiplicité côté ${t?.name || 'cible'}`}>
            <TextInput value={edge.targetMultiplicity ?? ''} placeholder="0..*" onChange={(v) => set({ targetMultiplicity: v }, 'tm')} />
          </Field>
        </div>
      )}
      {structural && diagram.type === 'class' && (
        <div className="two-cols">
          <Field label="Rôle source">
            <TextInput value={edge.sourceRole ?? ''} onChange={(v) => set({ sourceRole: v }, 'sr')} />
          </Field>
          <Field label="Rôle cible">
            <TextInput value={edge.targetRole ?? ''} onChange={(v) => set({ targetRole: v }, 'tr')} />
          </Field>
        </div>
      )}
      {edge.kind === 'association' && diagram.type === 'class' && (
        <Field label="Navigabilité">
          <select value={edge.navigability ?? 'none'} onChange={(e) => update(edge.id, { navigability: e.target.value as Navigability })}>
            <option value="none">Non précisée</option>
            <option value="target">Vers {t?.name || 'la cible'} →</option>
            <option value="source">Vers {s?.name || 'la source'} ←</option>
            <option value="both">Dans les deux sens ↔</option>
          </select>
        </Field>
      )}

      <div className="button-row">
        <button className="btn small" onClick={() => update(edge.id, { source: edge.target, target: edge.source, sourceMultiplicity: edge.targetMultiplicity, targetMultiplicity: edge.sourceMultiplicity, sourceRole: edge.targetRole, targetRole: edge.sourceRole })}>
          <ArrowLeftRight size={14} /> Inverser le sens
        </button>
        {!!edge.waypoints?.length && (
          <button className="btn small" onClick={() => update(edge.id, { waypoints: [] })}>
            Redresser
          </button>
        )}
      </div>
    </>
  );
}

function DiagramProperties() {
  const diagram = useEditor((s) => s.diagram)!;
  const updateDiagram = useEditor((s) => s.updateDiagram);
  const meta = DIAGRAM_TYPES[diagram.type];
  return (
    <>
      <div className="panel-kind">Diagramme de {meta.label.toLowerCase()}</div>
      <p className="panel-desc">{meta.description}</p>
      <Field label="Nom du diagramme">
        <TextInput value={diagram.name} onChange={(v) => updateDiagram({ name: v })} />
      </Field>
      <p className="panel-desc">
        {diagram.nodes.length} élément(s), {diagram.edges.length} lien(s)
      </p>
      <div className="shortcuts">
        <h4>Raccourcis</h4>
        <dl>
          <dt>Double-clic</dt>
          <dd>créer / renommer</dd>
          <dt>1 … 9</dt>
          <dd>outil de la palette</dd>
          <dt>Suppr / ⌫</dt>
          <dd>supprimer la sélection</dd>
          <dt>Taper du texte</dt>
          <dd>renommer l'élément sélectionné</dd>
          <dt>Tab (édition)</dt>
          <dd>compartiment suivant d'une classe</dd>
          <dt>Ctrl+Z / Ctrl+Y</dt>
          <dd>annuler / rétablir</dd>
          <dt>Ctrl+C / V / D</dt>
          <dd>copier / coller / dupliquer</dd>
          <dt>Ctrl+A</dt>
          <dd>tout sélectionner</dd>
          <dt>Flèches</dt>
          <dd>déplacer (Maj : ×10)</dd>
          <dt>F2 / Entrée</dt>
          <dd>modifier le texte</dd>
          <dt>Ctrl+molette</dt>
          <dd>zoom</dd>
          <dt>Espace+glisser</dt>
          <dd>se déplacer</dd>
          <dt>Ctrl+Maj+L</dt>
          <dd>ranger le diagramme</dd>
          <dt>Alt (glisser)</dt>
          <dd>sans magnétisme ni guides</dd>
        </dl>
      </div>
    </>
  );
}

export function PropertiesPanel({ issues }: { issues: Issue[] }) {
  const diagram = useEditor((s) => s.diagram)!;
  const selection = useEditor((s) => s.selection);
  const deleteSelection = useEditor((s) => s.deleteSelection);

  const node = selection.length === 1 ? diagram.nodes.find((n) => n.id === selection[0]) : undefined;
  const edge = selection.length === 1 ? diagram.edges.find((e) => e.id === selection[0]) : undefined;
  const related = selection.length ? issues.filter((i) => i.elementIds.some((id) => selection.includes(id))) : [];

  return (
    <div className="properties">
      <h3>Propriétés</h3>
      {related.length > 0 && (
        <ul className="issue-list compact">
          {related.map((i, k) => (
            <li key={k} className={i.severity}>
              <span>
                {i.message}
                <FixButton issue={i} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {node && <NodeProperties key={node.id} node={node} />}
      {edge && <EdgeProperties key={edge.id} edge={edge} />}
      {selection.length > 1 && <p className="panel-desc">{selection.length} éléments sélectionnés.</p>}
      {selection.length > 1 && diagram.nodes.some((n) => selection.includes(n.id)) && <ColorField nodes={diagram.nodes.filter((n) => selection.includes(n.id))} />}
      {selection.length === 0 && <DiagramProperties />}
      {selection.length > 0 && (
        <button className="btn danger small" onClick={deleteSelection}>
          <Trash2 size={14} /> Supprimer
        </button>
      )}
    </div>
  );
}
