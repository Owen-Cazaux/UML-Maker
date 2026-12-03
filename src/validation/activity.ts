import type { UmlNode } from '../model/types';
import { label, type ValidationContext } from './context';

const FLOWS = ['controlFlow', 'objectFlow'] as const;
const EXECUTABLE = ['action', 'sendSignal', 'acceptEvent', 'objectNode'];

export function validateActivity(ctx: ValidationContext): void {
  const flowNodes = ctx.diagram.nodes.filter((n) => n.kind !== 'note' && n.kind !== 'partition');
  if (flowNodes.length === 0) return;

  const initials = ctx.ofKind('initial');
  const finals = ctx.ofKind('activityFinal', 'flowFinal');
  const inc = (n: UmlNode) => ctx.in(n.id, [...FLOWS]);
  const out = (n: UmlNode) => ctx.out(n.id, [...FLOWS]);

  if (initials.length === 0) {
    ctx.error('activity.initial.missing', 'L\'activité n\'a pas de nœud initial (●).');
  } else if (initials.length > 1) {
    ctx.warn('activity.initial.multiple', `L'activité a ${initials.length} nœuds initiaux : chacun démarre un flot concurrent. Un seul est généralement attendu.`, ...initials.map((n) => n.id));
  }
  if (finals.length === 0) {
    ctx.warn('activity.final.missing', 'L\'activité n\'a aucun nœud final (◉ ou ⊗).');
  }

  for (const n of flowNodes) {
    const i = inc(n);
    const o = out(n);
    switch (n.kind) {
      case 'initial':
        if (i.length) ctx.error('activity.initial.incoming', 'Un nœud initial ne peut pas avoir de flot entrant.', n.id, ...i.map((e) => e.id));
        if (o.length === 0) ctx.error('activity.initial.outgoing', 'Le nœud initial n\'a aucun flot sortant.', n.id);
        else if (o.length > 1) ctx.error('activity.initial.outgoing', 'Un nœud initial n\'a qu\'un seul flot sortant : utilisez une bifurcation (fork) ou une décision.', n.id);
        break;
      case 'activityFinal':
      case 'flowFinal':
        if (o.length) ctx.error('activity.final.outgoing', `Un nœud final ne peut pas avoir de flot sortant.`, n.id, ...o.map((e) => e.id));
        if (i.length === 0) ctx.warn('activity.final.unreached', 'Ce nœud final n\'est jamais atteint (aucun flot entrant).', n.id);
        break;
      case 'decision': {
        if (i.length === 0) ctx.error('activity.decision.incoming', 'Le nœud de décision n\'a pas de flot entrant.', n.id);
        else if (i.length > 1) ctx.warn('activity.decision.incoming', 'Un nœud de décision a un seul flot entrant : ajoutez un nœud de fusion avant pour réunir les flots.', n.id);
        if (o.length < 2) ctx.error('activity.decision.outgoing', 'Un nœud de décision doit avoir au moins deux flots sortants.', n.id);
        const unguarded = o.filter((e) => !e.guard?.trim());
        if (o.length >= 2 && unguarded.length) {
          ctx.warn('activity.decision.guard', 'Chaque flot sortant d\'une décision doit porter une garde [condition] (ou [else]).', n.id, ...unguarded.map((e) => e.id));
        }
        const guards = o.map((e) => e.guard?.trim().toLowerCase()).filter(Boolean) as string[];
        if (new Set(guards).size !== guards.length) ctx.warn('activity.decision.guard.duplicate', 'Deux flots sortants de la décision ont la même garde.', n.id);
        if (guards.filter((g) => g === 'else').length > 1) ctx.error('activity.decision.else', 'Une décision ne peut avoir qu\'une seule garde [else].', n.id);
        break;
      }
      case 'merge':
        if (i.length < 2) ctx.warn('activity.merge.incoming', 'Un nœud de fusion réunit au moins deux flots entrants.', n.id);
        if (o.length !== 1) ctx.error('activity.merge.outgoing', 'Un nœud de fusion a exactement un flot sortant.', n.id);
        break;
      case 'fork':
        if (i.length !== 1) ctx.error('activity.fork.incoming', 'Une bifurcation (fork) a exactement un flot entrant.', n.id);
        if (o.length < 2) ctx.error('activity.fork.outgoing', 'Une bifurcation (fork) doit avoir au moins deux flots sortants.', n.id);
        break;
      case 'join':
        if (i.length < 2) ctx.error('activity.join.incoming', 'Une jonction (join) doit avoir au moins deux flots entrants.', n.id);
        if (o.length !== 1) ctx.error('activity.join.outgoing', 'Une jonction (join) a exactement un flot sortant.', n.id);
        break;
      default:
        if (EXECUTABLE.includes(n.kind)) {
          if (i.length === 0 && n.kind !== 'acceptEvent') ctx.warn('activity.node.unreached', `${label(n)} n'a aucun flot entrant : elle ne sera jamais exécutée.`, n.id);
          if (o.length === 0) ctx.warn('activity.node.deadEnd', `${label(n)} n'a aucun flot sortant : le flot s'arrête sans nœud final.`, n.id);
          if (n.kind !== 'objectNode') {
            const oc = o.filter((e) => e.kind === 'controlFlow');
            const ic = i.filter((e) => e.kind === 'controlFlow');
            if (oc.length > 1) ctx.warn('activity.node.implicitFork', `${label(n)} a plusieurs flots sortants : utilisez une décision (choix) ou une bifurcation (parallélisme) explicite.`, n.id);
            if (ic.length > 1) ctx.warn('activity.node.implicitJoin', `${label(n)} a plusieurs flots entrants : ils seront attendus tous ensemble (jonction implicite). Utilisez un nœud de fusion ou de jonction.`, n.id);
          }
        }
    }
  }

  for (const e of ctx.diagram.edges) {
    const s = ctx.nodes.get(e.source);
    const t = ctx.nodes.get(e.target);
    if (!s || !t) continue;
    if (e.kind === 'controlFlow' && (s.kind === 'objectNode' || t.kind === 'objectNode')) {
      ctx.error('activity.flow.object', 'Un nœud d\'objet se relie avec un flot d\'objet, pas un flot de contrôle.', e.id);
    }
    if (e.kind === 'objectFlow' && s.kind !== 'objectNode' && t.kind !== 'objectNode') {
      ctx.warn('activity.objectFlow.noObject', 'Un flot d\'objet doit passer par un nœud d\'objet.', e.id);
    }
    if (e.guard && /[[\]]/.test(e.guard)) {
      ctx.warn('activity.guard.brackets', 'Saisissez la garde sans crochets : ils sont ajoutés automatiquement.', e.id);
    }
  }

  // Accessibilité depuis le(s) nœud(s) initial(aux)
  if (initials.length) {
    const reached = new Set<string>();
    const stack = initials.map((n) => n.id);
    const starts = ctx.ofKind('acceptEvent').filter((n) => inc(n).length === 0);
    stack.push(...starts.map((n) => n.id));
    while (stack.length) {
      const id = stack.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      for (const e of ctx.out(id, [...FLOWS])) stack.push(e.target);
    }
    for (const n of flowNodes) {
      if (!reached.has(n.id) && inc(n).length > 0) {
        ctx.warn('activity.node.unreachable', `${label(n)} n'est pas accessible depuis le nœud initial.`, n.id);
      }
    }
  }
}
