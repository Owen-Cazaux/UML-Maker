import { isMessage } from './registry';
import type { Diagram, UmlEdge, UmlNode } from './types';

export const ACTIVATION_W = 12;
export const ACTIVATION_SHIFT = 6;
export const SELF_MESSAGE_H = 24;
export const SELF_MESSAGE_W = 40;
export const MIN_ACTIVATION = 30;

export interface Activation {
  start: number;
  end: number;
  level: number;
}

export interface LifelineInfo {
  node: UmlNode;
  cx: number;
  /** Haut de l'en-tête. */
  top: number;
  headerH: number;
  /** Fin de la ligne pointillée. */
  bottom: number;
  createdAt?: number;
  destroyedAt?: number;
  activations: Activation[];
}

export interface MessageGeometry {
  x1: number;
  x2: number;
  y: number;
  self: boolean;
}

export function isLifeline(node: UmlNode | undefined): boolean {
  return !!node && (node.kind === 'lifeline' || node.kind === 'actorLifeline');
}

export function headerHeight(node: UmlNode): number {
  return node.kind === 'actorLifeline' ? 72 : 40;
}

export function sortedMessages(diagram: Diagram): UmlEdge[] {
  return diagram.edges.filter((e) => isMessage(e.kind)).sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
}

/** Calcule la position des lignes de vie, leurs activations, créations et destructions. */
export function computeLifelines(diagram: Diagram): Map<string, LifelineInfo> {
  const info = new Map<string, LifelineInfo>();
  const messages = sortedMessages(diagram);
  const lastMessageY = messages.length ? messages[messages.length - 1].y ?? 0 : 0;

  for (const node of diagram.nodes) {
    if (!isLifeline(node)) continue;
    const headerH = headerHeight(node);
    info.set(node.id, {
      node,
      cx: node.x + node.w / 2,
      top: node.y,
      headerH,
      bottom: Math.max(node.y + node.h, lastMessageY + 50),
      activations: [],
    });
  }

  // Création / destruction
  for (const m of messages) {
    const target = info.get(m.target);
    if (!target || m.y === undefined) continue;
    if (m.kind === 'createMessage' && target.createdAt === undefined) {
      target.createdAt = m.y;
      target.top = m.y - target.headerH / 2;
    }
    if (m.kind === 'destroyMessage' && target.destroyedAt === undefined) {
      target.destroyedAt = m.y;
      target.bottom = m.y;
    }
  }

  // Activations (barres d'exécution)
  const stacks = new Map<string, { start: number; caller: string }[]>();
  const done = new Map<string, Activation[]>();
  const close = (id: string, index: number, end: number) => {
    const stack = stacks.get(id) ?? [];
    const list = done.get(id) ?? [];
    while (stack.length > index) {
      const a = stack.pop()!;
      list.push({ start: a.start, end: Math.max(end, a.start + 10), level: stack.length });
    }
    done.set(id, list);
  };

  /** Auto-appel : activation imbriquée couvrant les messages qui le suivent immédiatement. */
  const selfActivation = (id: string, y: number) => {
    const start = y + SELF_MESSAGE_H;
    let end = start + MIN_ACTIVATION;
    for (const m of messages) {
      const my = m.y ?? 0;
      if (my <= y || m.source !== id) continue;
      if (my > end + 5) break;
      end = Math.max(end, my + (m.source === m.target ? SELF_MESSAGE_H + MIN_ACTIVATION : 0) + 12);
    }
    const list = done.get(id) ?? [];
    const covering = list.filter((a) => start >= a.start && start <= a.end).length;
    list.push({ start, end, level: (stacks.get(id)?.length ?? 0) + covering });
    done.set(id, list);
  };

  for (const m of messages) {
    const y = m.y ?? 0;
    if (!info.has(m.source) || !info.has(m.target)) continue;
    const self = m.source === m.target;
    if (m.kind === 'syncMessage' && self) {
      selfActivation(m.source, y);
    } else if (m.kind === 'syncMessage') {
      const stack = stacks.get(m.target) ?? [];
      stack.push({ start: y, caller: m.source });
      stacks.set(m.target, stack);
    } else if (m.kind === 'replyMessage') {
      const stack = stacks.get(m.source) ?? [];
      let idx = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].caller === m.target) {
          idx = i;
          break;
        }
      }
      if (idx < 0) idx = stack.length - 1;
      if (idx >= 0) close(m.source, idx, y);
    } else if (m.kind === 'destroyMessage') {
      close(m.target, 0, y);
    }
  }

  // Appels restés sans retour : jusqu'au dernier message émis avant le prochain appel reçu
  for (const [id, stack] of stacks) {
    let innerEnd = -Infinity;
    while (stack.length) {
      const level = stack.length - 1;
      const a = stack[level];
      const nextIncoming =
        messages.find((m) => (m.y ?? 0) > a.start && m.target === id && m.source !== id && (m.kind === 'syncMessage' || m.kind === 'asyncMessage'))?.y ?? Infinity;
      let end = a.start + MIN_ACTIVATION;
      for (const m of messages) {
        const y = m.y ?? 0;
        if (y <= a.start || y >= nextIncoming || m.source !== id) continue;
        end = Math.max(end, y + (m.source === m.target ? SELF_MESSAGE_H + MIN_ACTIVATION : 0) + 12);
      }
      end = Math.max(end, innerEnd + 6);
      close(id, level, end);
      innerEnd = end;
    }
  }

  // Une activation englobe celles qu'elle contient
  for (const list of done.values()) {
    for (const a of list) {
      for (const b of list) {
        if (b.level > a.level && b.start >= a.start && b.start <= a.end) a.end = Math.max(a.end, b.end + 4);
      }
    }
  }

  for (const [id, list] of done) {
    const l = info.get(id);
    if (l) l.activations = list.sort((a, b) => a.level - b.level || a.start - b.start);
  }
  return info;
}

function activeLevel(l: LifelineInfo, y: number): number {
  let level = -1;
  for (const a of l.activations) {
    if (y >= a.start - 0.5 && y <= a.end + 0.5) level = Math.max(level, a.level);
  }
  return level;
}

/** Abscisse du bord gauche/droit de la ligne de vie (activation comprise) à l'ordonnée y. */
function lifelineEdgeX(l: LifelineInfo, y: number, side: 1 | -1): number {
  if (l.createdAt !== undefined && Math.abs(y - l.createdAt) < 1) {
    return l.cx + side * (l.node.w / 2);
  }
  const level = activeLevel(l, y);
  if (level < 0) return l.cx;
  const left = l.cx - ACTIVATION_W / 2 + level * ACTIVATION_SHIFT;
  return side === 1 ? left + ACTIVATION_W : left;
}

export function messageGeometry(edge: UmlEdge, lifelines: Map<string, LifelineInfo>): MessageGeometry | null {
  const s = lifelines.get(edge.source);
  const t = lifelines.get(edge.target);
  if (!s || !t) return null;
  const y = edge.y ?? 0;
  if (edge.source === edge.target) {
    const x1 = lifelineEdgeX(s, y, 1);
    return { x1, x2: lifelineEdgeX(s, y + SELF_MESSAGE_H, 1), y, self: true };
  }
  const dir: 1 | -1 = t.cx >= s.cx ? 1 : -1;
  return { x1: lifelineEdgeX(s, y, dir), x2: lifelineEdgeX(t, y, dir === 1 ? -1 : 1), y, self: false };
}

/** Ligne de vie la plus proche horizontalement d'une abscisse. */
export function lifelineAt(lifelines: Map<string, LifelineInfo>, x: number, y: number, tolerance = 40): LifelineInfo | undefined {
  let best: LifelineInfo | undefined;
  let bestD = Infinity;
  for (const l of lifelines.values()) {
    // Sous la fin de la ligne de vie, elle s'allongera automatiquement
    if (y < l.top - 10) continue;
    const d = Math.abs(l.cx - x);
    const tol = Math.max(tolerance, l.node.w / 2);
    if (d <= tol && d < bestD) {
      best = l;
      bestD = d;
    }
  }
  return best;
}
