import { createEdge, createNode } from '../model/factory';
import { nodeBounds } from '../model/geometry';
import { EDGE_KINDS, NODE_KINDS, edgeAllowed, suggestEdgeKind } from '../model/registry';
import type { Diagram, Issue, UmlEdge, UmlNode } from '../model/types';
import type { InlineEdit } from '../store/editorStore';
import { validateDiagram } from '../validation';
import { defaultEdit } from './editTarget';

/**
 * Correction proposée pour un problème UML :
 * - apply : modification automatique du diagramme ;
 * - edit  : ouvre la saisie du texte manquant (nom, garde…).
 */
export interface Fix {
  label: string;
  apply?: (d: Diagram) => void;
  edit?: InlineEdit;
}

const FLOWS = ['controlFlow', 'objectFlow'];
const ACTION_LIKE = ['action', 'objectNode', 'sendSignal', 'acceptEvent', 'merge', 'join', 'decision', 'fork'];

const findNode = (d: Diagram, id: string | undefined) => d.nodes.find((n) => n.id === id);
const findEdge = (d: Diagram, id: string | undefined) => d.edges.find((e) => e.id === id);

function removeEdges(d: Diagram, ids: string[]) {
  const set = new Set(ids);
  d.edges = d.edges.filter((e) => !set.has(e.id));
}

function reverse(e: UmlEdge) {
  [e.source, e.target] = [e.target, e.source];
  [e.sourceMultiplicity, e.targetMultiplicity] = [e.targetMultiplicity, e.sourceMultiplicity];
  [e.sourceRole, e.targetRole] = [e.targetRole, e.sourceRole];
}

/** Nom de classe en « PascalCase » : « bon de commande » → « BonDeCommande ». */
function pascalCase(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toLocaleUpperCase('fr') + w.slice(1))
    .join('');
}

/** Membre public : la visibilité devient « + ». */
function makePublic(text: string | undefined): string | undefined {
  if (!text) return text;
  return text
    .split('\n')
    .map((l) => {
      if (!l.trim()) return l;
      const m = l.match(/^(\s*)([-#~+])\s*(.*)$/);
      return m ? `${m[1]}+ ${m[3]}` : `+ ${l.trim()}`;
    })
    .join('\n');
}

function outFlows(d: Diagram, id: string) {
  return d.edges.filter((e) => e.source === id && FLOWS.includes(e.kind));
}
function inFlows(d: Diagram, id: string) {
  return d.edges.filter((e) => e.target === id && FLOWS.includes(e.kind));
}

/** Ajoute un nœud sous (ou au-dessus d') un élément, centré horizontalement. */
function addNear(d: Diagram, kind: UmlNode['kind'], ref: UmlNode | undefined, where: 'above' | 'below'): UmlNode {
  const meta = NODE_KINDS[kind];
  const r = ref ? nodeBounds(ref) : { x: 40, y: 40, w: meta.w, h: meta.h };
  const x = r.x + r.w / 2 - meta.w / 2;
  const y = where === 'above' ? r.y - meta.h - 50 : r.y + r.h + 50;
  const node = createNode(kind, x, y);
  if (ref?.parentId) node.parentId = ref.parentId;
  d.nodes.push(node);
  return node;
}

/** Correction disponible pour un problème, ou null. */
export function fixFor(issue: Issue, diagram: Diagram): Fix | null {
  const [firstId, ...rest] = issue.elementIds;
  const node = findNode(diagram, firstId);
  const edge = findEdge(diagram, firstId);
  const s = edge && findNode(diagram, edge.source);
  const t = edge && findNode(diagram, edge.target);

  switch (issue.rule) {
    // ---- Règles communes ----
    case 'common.name.missing': {
      const edit = firstId ? defaultEdit(diagram, firstId) : null;
      return edit ? { label: 'Nommer', edit } : null;
    }
    case 'common.edge.dangling':
    case 'common.edge.self':
    case 'deployment.path.nested':
      return edge ? { label: 'Supprimer le lien', apply: (d) => removeEdges(d, [edge.id]) } : null;
    case 'common.edge.duplicate':
      return edge ? { label: 'Supprimer le doublon', apply: (d) => removeEdges(d, [edge.id]) } : null;
    case 'common.noteLink':
      if (!edge || !t) return null;
      return t.kind === 'note'
        ? { label: 'Inverser le sens', apply: (d) => reverse(findEdge(d, edge.id)!) }
        : { label: 'Supprimer le lien', apply: (d) => removeEdges(d, [edge.id]) };
    case 'common.edge.note':
      if (!edge || !s || !t) return null;
      return {
        label: 'Transformer en lien de note',
        apply: (d) => {
          const e = findEdge(d, edge.id)!;
          if (s.kind !== 'note') reverse(e);
          e.kind = 'noteLink';
          delete e.name;
          delete e.navigability;
        },
      };
    case 'common.edge.kinds': {
      if (!edge || !s || !t) return null;
      const k = suggestEdgeKind(diagram.type, s.kind, t.kind, false);
      if (k !== edge.kind && edgeAllowed(k, s.kind, t.kind, false)) {
        return { label: `Remplacer par : ${EDGE_KINDS[k].label.toLowerCase()}`, apply: (d) => void (findEdge(d, edge.id)!.kind = k) };
      }
      if (edgeAllowed(edge.kind, t.kind, s.kind, false)) return { label: 'Inverser le sens', apply: (d) => reverse(findEdge(d, edge.id)!) };
      return null;
    }

    // ---- Cas d'utilisation ----
    case 'useCase.actor.inside': {
      if (!node) return null;
      const boundary = diagram.nodes.find((b) => b.kind === 'systemBoundary' && b.id === node.parentId) ?? diagram.nodes.find((b) => b.kind === 'systemBoundary' && b.id !== node.id);
      if (!boundary) return null;
      return {
        label: 'Sortir l\'acteur du système',
        apply: (d) => {
          const n = findNode(d, node.id)!;
          n.x = boundary.x - n.w - 60;
          delete n.parentId;
        },
      };
    }
    case 'useCase.useCase.outside': {
      const boundaries = diagram.nodes.filter((b) => b.kind === 'systemBoundary');
      if (!node || boundaries.length !== 1) return null;
      const b = boundaries[0];
      return {
        label: 'Placer dans le système',
        apply: (d) => {
          const n = findNode(d, node.id)!;
          const sys = findNode(d, b.id)!;
          n.x = Math.round(sys.x + (sys.w - n.w) / 2);
          n.y = sys.y + sys.h;
          sys.h += n.h + 30;
          sys.w = Math.max(sys.w, n.w + 40);
          n.parentId = sys.id;
        },
      };
    }

    // ---- Activité ----
    case 'activity.initial.missing':
      return {
        label: 'Ajouter un nœud initial',
        apply: (d) => {
          const starts = d.nodes
            .filter((n) => ACTION_LIKE.includes(n.kind) && inFlows(d, n.id).length === 0)
            .sort((a, b) => a.y - b.y);
          const first = starts[0] ?? [...d.nodes].filter((n) => n.kind !== 'partition' && n.kind !== 'note').sort((a, b) => a.y - b.y)[0];
          const init = addNear(d, 'initial', first, 'above');
          if (first) d.edges.push(createEdge('controlFlow', init.id, first.id));
        },
      };
    case 'activity.final.missing':
      return {
        label: 'Ajouter un nœud final',
        apply: (d) => {
          const ends = d.nodes.filter((n) => ACTION_LIKE.includes(n.kind) && n.kind !== 'decision' && n.kind !== 'fork' && outFlows(d, n.id).length === 0);
          const lowest = [...(ends.length ? ends : d.nodes.filter((n) => n.kind !== 'partition' && n.kind !== 'note'))].sort((a, b) => b.y + b.h - (a.y + a.h))[0];
          const fin = addNear(d, 'activityFinal', lowest, 'below');
          for (const n of ends) d.edges.push(createEdge('controlFlow', n.id, fin.id));
        },
      };
    case 'activity.node.deadEnd':
      if (!node) return null;
      return {
        label: 'Relier à un nœud final',
        apply: (d) => {
          const n = findNode(d, node.id)!;
          const finals = d.nodes.filter((f) => f.kind === 'activityFinal');
          const c = { x: n.x + n.w / 2, y: n.y + n.h / 2 };
          const nearest = finals.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
          const target = nearest ?? addNear(d, 'activityFinal', n, 'below');
          d.edges.push(createEdge('controlFlow', n.id, target.id));
        },
      };
    case 'activity.initial.incoming':
    case 'activity.final.outgoing':
      return rest.length ? { label: rest.length > 1 ? 'Supprimer ces flots' : 'Supprimer le flot', apply: (d) => removeEdges(d, rest) } : null;
    case 'activity.decision.guard': {
      if (!node) return null;
      const out = outFlows(diagram, node.id);
      const hasElse = out.some((e) => e.guard?.trim().toLowerCase() === 'else');
      if (!hasElse && rest.length === 1) return { label: 'Ajouter [else]', apply: (d) => void (findEdge(d, rest[0])!.guard = 'else') };
      return rest.length ? { label: 'Saisir la garde', edit: { id: rest[0], field: 'guard' } } : null;
    }
    case 'activity.guard.brackets':
      return edge ? { label: 'Retirer les crochets', apply: (d) => void (findEdge(d, edge.id)!.guard = (edge.guard ?? '').trim().replace(/^\[|\]$/g, '').trim()) } : null;
    case 'activity.flow.object':
      return edge ? { label: 'Utiliser un flot d\'objet', apply: (d) => void (findEdge(d, edge.id)!.kind = 'objectFlow') } : null;

    // ---- Séquence ----
    case 'sequence.message.name':
      return edge ? { label: 'Nommer le message', edit: { id: edge.id, field: 'edgeName' } } : null;
    case 'sequence.fragment.alt':
      return node ? { label: 'Changer en « opt »', apply: (d) => void (findNode(d, node.id)!.operator = 'opt') } : null;
    case 'sequence.fragment.ref':
      return node ? { label: 'Nommer l\'interaction', edit: { id: node.id, field: 'name' } } : null;
    case 'sequence.fragment.guard':
      return node ? { label: 'Saisir la garde', edit: { id: node.id, field: 'fragmentGuard', index: 0 } } : null;

    // ---- Classes ----
    case 'class.name.spaces':
    case 'class.name.case': {
      if (!node) return null;
      const name = pascalCase(node.name);
      return name && name !== node.name ? { label: `Renommer en « ${name} »`, apply: (d) => void (findNode(d, node.id)!.name = name) } : null;
    }
    case 'class.interface.visibility':
      return node
        ? {
            label: 'Rendre les membres publics',
            apply: (d) => {
              const n = findNode(d, node.id)!;
              n.attributes = makePublic(n.attributes);
              n.operations = makePublic(n.operations);
            },
          }
        : null;
    case 'class.abstract.operation':
      return node ? { label: 'Rendre la classe abstraite', apply: (d) => void (findNode(d, node.id)!.isAbstract = true) } : null;
    case 'class.generalization.interface':
      return edge ? { label: 'Remplacer par une réalisation', apply: (d) => void (findEdge(d, edge.id)!.kind = 'realization') } : null;
    case 'class.composition.multiplicity':
      return edge ? { label: 'Multiplicité 1 côté composite', apply: (d) => void (findEdge(d, edge.id)!.sourceMultiplicity = '1') } : null;
    case 'class.enum.empty':
      return node ? { label: 'Saisir les littéraux', edit: { id: node.id, field: 'literals' } } : null;
  }
  return null;
}

/**
 * Applique toutes les corrections automatiques (sans saisie) jusqu'à stabilité.
 * Renvoie le nombre de corrections appliquées.
 */
export function fixAll(d: Diagram): number {
  const tried = new Set<string>();
  let count = 0;
  for (let round = 0; round < 50; round++) {
    const issues = validateDiagram(d);
    const next = issues
      .map((issue) => ({ issue, key: `${issue.rule}|${issue.elementIds.join(',')}` }))
      .find(({ issue, key }) => !tried.has(key) && fixFor(issue, d)?.apply);
    if (!next) break;
    tried.add(next.key);
    fixFor(next.issue, d)!.apply!(d);
    count++;
  }
  return count;
}
