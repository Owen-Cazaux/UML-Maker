import { nodeBounds } from '../model/geometry';
import { computeLifelines, isLifeline, sortedMessages } from '../model/sequence';
import type { UmlEdge } from '../model/types';
import { edgeLabel, label, type ValidationContext } from './context';

export function validateSequence(ctx: ValidationContext): void {
  const lifelines = computeLifelines(ctx.diagram);
  const messages = sortedMessages(ctx.diagram);

  for (const l of lifelines.values()) {
    if (ctx.links(l.node.id).filter((e) => e.kind !== 'noteLink').length === 0) {
      ctx.warn('sequence.lifeline.idle', `${label(l.node)} n'envoie ni ne reçoit aucun message.`, l.node.id);
    }
  }

  const created = new Map<string, UmlEdge>();
  const destroyed = new Map<string, UmlEdge>();
  const pendingCalls: UmlEdge[] = [];

  for (const m of messages) {
    const s = ctx.nodes.get(m.source);
    const t = ctx.nodes.get(m.target);
    if (!isLifeline(s) || !isLifeline(t)) continue;
    const y = m.y ?? 0;
    const sl = lifelines.get(m.source)!;
    const tl = lifelines.get(m.target)!;

    if ((m.kind === 'syncMessage' || m.kind === 'asyncMessage') && !m.name?.trim()) {
      ctx.warn('sequence.message.name', `${edgeLabel(m)} sans nom.`, m.id);
    }
    if (m.kind !== 'createMessage' && y < tl.top + tl.headerH && tl.createdAt === undefined) {
      ctx.error('sequence.message.header', `${edgeLabel(m)} est placé au-dessus de l'en-tête de ${label(t)}.`, m.id);
    }
    if (y < sl.top + sl.headerH - 1 && !(sl.createdAt !== undefined && y >= sl.createdAt)) {
      ctx.error('sequence.message.header', `${edgeLabel(m)} part de ${label(s)} avant sa création ou au-dessus de son en-tête.`, m.id);
    }

    // Création
    if (m.kind === 'createMessage') {
      if (created.has(m.target)) {
        ctx.error('sequence.create.twice', `${label(t)} est créé plusieurs fois.`, m.id, created.get(m.target)!.id);
      }
      created.set(m.target, m);
    }
    const tc = lifelines.get(m.target)?.createdAt;
    if (m.kind !== 'createMessage' && tc !== undefined && y < tc) {
      ctx.error('sequence.create.before', `${edgeLabel(m)} atteint ${label(t)} avant sa création.`, m.id);
    }
    const sc = lifelines.get(m.source)?.createdAt;
    if (sc !== undefined && y < sc) {
      ctx.error('sequence.create.before', `${label(s)} envoie un message avant d'avoir été créé.`, m.id);
    }

    // Destruction
    for (const id of [m.source, m.target]) {
      const d = destroyed.get(id);
      if (d && d.id !== m.id) {
        ctx.error('sequence.destroy.after', `${edgeLabel(m)} implique ${label(ctx.nodes.get(id))} après sa destruction.`, m.id, d.id);
      }
    }
    if (m.kind === 'destroyMessage') {
      if (destroyed.has(m.target)) ctx.error('sequence.destroy.twice', `${label(t)} est détruit plusieurs fois.`, m.id);
      destroyed.set(m.target, m);
    }

    // Appels / retours
    if (m.kind === 'syncMessage' && m.source !== m.target) pendingCalls.push(m);
    if (m.kind === 'replyMessage') {
      let idx = -1;
      for (let i = pendingCalls.length - 1; i >= 0; i--) {
        if (pendingCalls[i].source === m.target && pendingCalls[i].target === m.source) {
          idx = i;
          break;
        }
      }
      if (idx < 0) {
        const async = messages.some((o) => o.kind === 'asyncMessage' && o.source === m.target && o.target === m.source && (o.y ?? 0) < y);
        ctx.warn(
          'sequence.reply.orphan',
          async
            ? `Retour de ${label(s)} vers ${label(t)} : un message asynchrone n'attend pas de réponse.`
            : `Retour de ${label(s)} vers ${label(t)} sans appel synchrone préalable correspondant.`,
          m.id,
        );
      } else {
        pendingCalls.splice(idx, 1);
      }
    }
  }

  // Fragments combinés
  for (const f of ctx.ofKind('fragment')) {
    const r = nodeBounds(f);
    const operands = (f.dividers?.length ?? 0) + 1;
    const op = f.operator ?? 'alt';
    const inside = messages.filter((m) => {
      const y = m.y ?? 0;
      const a = lifelines.get(m.source);
      const b = lifelines.get(m.target);
      if (!a || !b) return false;
      const xMin = Math.min(a.cx, b.cx);
      const xMax = Math.max(a.cx, b.cx);
      return y > r.y && y < r.y + r.h && xMin >= r.x && xMax <= r.x + r.w;
    });
    if (op !== 'ref' && inside.length === 0) {
      ctx.warn('sequence.fragment.empty', `Le fragment « ${op} » ne contient aucun message.`, f.id);
    }
    if (op === 'alt' && operands < 2) ctx.warn('sequence.fragment.alt', 'Un fragment « alt » doit comporter au moins deux opérandes (sinon utilisez « opt »).', f.id);
    if ((op === 'opt' || op === 'loop' || op === 'break' || op === 'neg') && operands > 1) {
      ctx.error('sequence.fragment.operands', `Un fragment « ${op} » ne comporte qu'un seul opérande.`, f.id);
    }
    if (op === 'par' && operands < 2) ctx.warn('sequence.fragment.par', 'Un fragment « par » doit comporter au moins deux opérandes exécutés en parallèle.', f.id);
    if ((op === 'alt' || op === 'opt' || op === 'loop' || op === 'break')) {
      const guards = (f.guards ?? []).slice(0, operands);
      const missing = op === 'alt' ? guards.filter((g) => !g?.trim()).length + Math.max(0, operands - guards.length) : !guards[0]?.trim() && op !== 'loop' ? 1 : 0;
      if (missing) ctx.warn('sequence.fragment.guard', `Le fragment « ${op} » devrait préciser sa condition de garde.`, f.id);
      if (op === 'alt' && guards.filter((g) => g?.trim().toLowerCase() === 'else').length > 1) {
        ctx.error('sequence.fragment.else', 'Un fragment « alt » ne peut avoir qu\'un seul opérande [else].', f.id);
      }
    }
    if (op === 'ref' && !f.name.trim()) ctx.warn('sequence.fragment.ref', 'Un fragment « ref » doit nommer l\'interaction référencée.', f.id);
    const g0 = f.guards?.[0];
    if (op === 'loop' && g0 && /^\s*\d+/.test(g0) && !/^\s*\d+\s*(,\s*(\d+|\*)\s*)?$/.test(g0) && !/[<>=!]/.test(g0)) {
      ctx.warn('sequence.fragment.loop', 'Garde de boucle : utilisez « min, max » (ex. 1, 5) ou une condition booléenne.', f.id);
    }
  }
}
