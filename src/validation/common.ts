import { EDGE_KINDS, NODE_KINDS, edgeAllowed, isMessage } from '../model/registry';
import { edgeLabel, findCycles, label, type ValidationContext } from './context';

/** Règles valables pour tous les types de diagrammes. */
export function validateCommon(ctx: ValidationContext): void {
  for (const node of ctx.diagram.nodes) {
    const meta = NODE_KINDS[node.kind];
    // Une ligne de vie anonyme « : Type » est valide
    if (!meta.unnamed && !node.name.trim() && !(node.kind === 'lifeline' && node.typeName?.trim())) {
      ctx.warn('common.name.missing', `${meta.label} sans nom.`, node.id);
    }
  }

  const seen = new Map<string, string>();
  for (const edge of ctx.diagram.edges) {
    const s = ctx.nodes.get(edge.source);
    const t = ctx.nodes.get(edge.target);
    if (!s || !t) {
      ctx.error('common.edge.dangling', `${edgeLabel(edge)} : une extrémité a été supprimée.`, edge.id);
      continue;
    }
    const meta = EDGE_KINDS[edge.kind];
    if (!edgeAllowed(edge.kind, s.kind, t.kind, s.id === t.id)) {
      if (s.id === t.id) {
        ctx.error('common.edge.self', `${meta.label} impossible d'un élément vers lui-même (${label(s)}).`, edge.id, s.id);
      } else if (edge.kind === 'noteLink') {
        ctx.error('common.noteLink', 'Un lien de note doit partir d\'une note.', edge.id);
      } else if (s.kind === 'note' || t.kind === 'note') {
        ctx.error('common.edge.note', `Une note se rattache avec un lien de note (pointillé), pas avec : ${meta.label.toLowerCase()}.`, edge.id);
      } else {
        ctx.error(
          'common.edge.kinds',
          `${meta.label} impossible entre ${label(s)} et ${label(t)} en UML.`,
          edge.id,
          s.id,
          t.id,
        );
      }
    }
    if (!isMessage(edge.kind) && edge.kind !== 'noteLink') {
      const key = `${edge.kind}|${edge.source}|${edge.target}`;
      if (seen.has(key)) {
        ctx.warn('common.edge.duplicate', `${meta.label} en double entre ${label(s)} et ${label(t)}.`, edge.id, seen.get(key)!);
      } else {
        seen.set(key, edge.id);
      }
    }
  }

  for (const cycle of findCycles(ctx, ['generalization'])) {
    const names = cycle.map((id) => ctx.nodes.get(id)?.name || '?').join(' → ');
    ctx.error('common.generalization.cycle', `Héritage circulaire interdit : ${names} → ${ctx.nodes.get(cycle[0])?.name || '?'}.`, ...cycle);
  }
}

/** Signale les noms en double parmi des éléments de même nature. */
export function checkDuplicateNames(ctx: ValidationContext, kinds: string[], what: string, severity: 'error' | 'warning', scoped = false): void {
  const groups = new Map<string, string[]>();
  for (const n of ctx.diagram.nodes) {
    if (!kinds.includes(n.kind) || !n.name.trim()) continue;
    const key = `${scoped ? n.parentId ?? '' : ''}|${n.name.trim().toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), n.id]);
  }
  for (const [key, ids] of groups) {
    if (ids.length > 1) {
      const name = ctx.nodes.get(ids[0])!.name.trim();
      ctx.report(severity, 'common.name.duplicate', `Plusieurs ${what} portent le nom « ${name} »${scoped && key.split('|')[0] ? ' dans le même paquetage' : ''}.`, ...ids);
    }
  }
}
