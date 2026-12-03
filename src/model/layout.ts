import { nodeBounds } from './geometry';
import { NODE_KINDS, isMessage } from './registry';
import { SELF_MESSAGE_H, headerHeight, isLifeline } from './sequence';
import { measureText } from './text';
import type { Diagram, NodeKind, Point, UmlEdge, UmlNode } from './types';

/*
 * Mise en page automatique.
 * - Diagrammes de graphes (classes, cas d'utilisation, activité, déploiement) : disposition
 *   en couches (rangs calculés sur les liens « hiérarchiques », ordre par barycentres),
 *   appliquée récursivement à l'intérieur des conteneurs.
 * - Activité avec partitions : couloirs côte à côte, rangs communs.
 * - Séquence : lignes de vie régulièrement espacées, messages réordonnés verticalement.
 */

interface Item {
  id: string;
  w: number;
  h: number;
  /** Centre actuel : sert d'ordre initial (on respecte la disposition de l'utilisateur). */
  cx: number;
  cy: number;
}

interface LayerEdge {
  from: string;
  to: string;
  /** Le lien impose un rang (from avant to). */
  rank: boolean;
}

interface Strategy {
  dir: 'TB' | 'LR';
  gapMain: number;
  gapCross: number;
  maxPerLayer?: number;
  edge(e: UmlEdge, source: UmlNode, target: UmlNode): LayerEdge | null;
  /** Stratégie à l'intérieur des conteneurs. */
  inner?: Strategy;
}

const PAD = 20;
const HEADER: Partial<Record<NodeKind, number>> = {
  systemBoundary: 40,
  package: 34,
  partition: 40,
  node: 56,
  device: 56,
  executionEnvironment: 56,
};
/** Profondeur des boîtes 3D (nœuds de déploiement). */
const BOX3D: NodeKind[] = ['node', 'device', 'executionEnvironment'];

const round10 = (v: number) => Math.round(v / 10) * 10;

// ---------------------------------------------------------------------------------------
// Disposition en couches
// ---------------------------------------------------------------------------------------

function computeRanks(items: Item[], edges: LayerEdge[], dir: 'TB' | 'LR'): Map<string, number> {
  const succ = new Map<string, string[]>(items.map((i) => [i.id, []]));
  const hasPred = new Set<string>();
  for (const e of edges) {
    if (!e.rank) continue;
    succ.get(e.from)!.push(e.to);
    hasPred.add(e.to);
  }
  // Parcours en profondeur : les arcs retour (cycles) sont ignorés
  const state = new Map<string, 1 | 2>();
  const dag = new Map<string, string[]>(items.map((i) => [i.id, []]));
  const post: string[] = [];
  const visit = (v: string) => {
    state.set(v, 1);
    for (const w of succ.get(v)!) {
      if (state.get(w) === 1) continue;
      dag.get(v)!.push(w);
      if (!state.has(w)) visit(w);
    }
    state.set(v, 2);
    post.push(v);
  };
  const main = (i: Item) => (dir === 'TB' ? i.cy : i.cx);
  const roots = [...items].sort((a, b) => Number(hasPred.has(a.id)) - Number(hasPred.has(b.id)) || main(a) - main(b));
  for (const r of roots) if (!state.has(r.id)) visit(r.id);

  const rank = new Map<string, number>();
  const topo = post.reverse();
  for (const v of topo) {
    if (!rank.has(v)) rank.set(v, 0);
    for (const w of dag.get(v)!) rank.set(w, Math.max(rank.get(w) ?? 0, rank.get(v)! + 1));
  }
  // Resserrement : un élément sans prédécesseur se place juste avant ses successeurs
  const preds = new Set([...dag.values()].flat());
  for (const v of [...topo].reverse()) {
    const next = dag.get(v)!;
    if (next.length && !preds.has(v)) rank.set(v, Math.min(...next.map((w) => rank.get(w)!)) - 1);
  }

  // Éléments sans lien hiérarchique : même rang qu'un voisin
  const fixed = new Set<string>();
  for (const e of edges) {
    if (e.rank) {
      fixed.add(e.from);
      fixed.add(e.to);
    }
  }
  for (let pass = 0; pass < items.length; pass++) {
    let changed = false;
    for (const e of edges) {
      for (const [a, b] of [
        [e.from, e.to],
        [e.to, e.from],
      ]) {
        if (!fixed.has(a) && fixed.has(b)) {
          rank.set(a, rank.get(b)!);
          fixed.add(a);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return rank;
}

/** Positions (coin haut-gauche, relatives à 0,0) d'éléments disposés en couches. */
function layered(items: Item[], allEdges: LayerEdge[], s: Strategy): Map<string, Point> {
  const ids = new Set(items.map((i) => i.id));
  const edges = allEdges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  const byId = new Map(items.map((i) => [i.id, i]));
  const tb = s.dir === 'TB';
  const mainSize = (i: Item) => (tb ? i.h : i.w);
  const crossSize = (i: Item) => (tb ? i.w : i.h);

  // 1. Rangs
  const rank = computeRanks(items, edges, s.dir);
  let layers: string[][] = [];
  for (const i of items) {
    const r = rank.get(i.id) ?? 0;
    (layers[r] ??= []).push(i.id);
  }
  layers = layers.filter(Boolean);
  for (const l of layers) l.sort((a, b) => (tb ? byId.get(a)!.cx - byId.get(b)!.cx : byId.get(a)!.cy - byId.get(b)!.cy));

  // 2. Ordre dans chaque couche : barycentre des voisins (plusieurs passes)
  const neighbors = new Map<string, string[]>(items.map((i) => [i.id, []]));
  for (const e of edges) {
    neighbors.get(e.from)!.push(e.to);
    neighbors.get(e.to)!.push(e.from);
  }
  const layerOf = new Map<string, number>();
  layers.forEach((l, k) => l.forEach((id) => layerOf.set(id, k)));
  for (let pass = 0; pass < 6; pass++) {
    const pos = new Map<string, number>();
    layers.forEach((l) => l.forEach((id, k) => pos.set(id, (k + 0.5) / l.length)));
    const order = pass % 2 === 0 ? layers : [...layers].reverse();
    for (const l of order) {
      const bary = new Map<string, number>();
      for (const id of l) {
        // Voisins des autres couches, et aussi de la même couche (pour rester côte à côte)
        const ns = neighbors.get(id)!;
        bary.set(id, ns.length ? ns.reduce((acc, n) => acc + pos.get(n)!, 0) / ns.length : pos.get(id)!);
      }
      l.sort((a, b) => bary.get(a)! - bary.get(b)!);
      l.forEach((id, k) => pos.set(id, (k + 0.5) / l.length));
    }
  }

  // 3. Couches trop longues : retour à la ligne
  if (s.maxPerLayer) {
    const wrapped: string[][] = [];
    for (const l of layers) for (let k = 0; k < l.length; k += s.maxPerLayer) wrapped.push(l.slice(k, k + s.maxPerLayer));
    layers = wrapped;
    layers.forEach((l, k) => l.forEach((id) => layerOf.set(id, k)));
  }

  // 4. Coordonnées
  const crossCenter = new Map<string, number>();
  const pack = (l: string[]) => {
    const total = l.reduce((acc, id) => acc + crossSize(byId.get(id)!), 0) + s.gapCross * (l.length - 1);
    let c = -total / 2;
    return l.map((id) => {
      const w = crossSize(byId.get(id)!);
      const v = c + w / 2;
      c += w + s.gapCross;
      return v;
    });
  };
  layers.forEach((l, k) => {
    const packed = pack(l);
    // Chaque élément vise le centre de ses voisins déjà placés (couches précédentes)
    const desired = l.map((id, j) => {
      const ns = neighbors.get(id)!.filter((n) => (layerOf.get(n) ?? 0) < k && crossCenter.has(n));
      return ns.length ? ns.reduce((acc, n) => acc + crossCenter.get(n)!, 0) / ns.length : packed[j];
    });
    const placed = [...desired];
    for (let j = 1; j < l.length; j++) {
      const min = placed[j - 1] + crossSize(byId.get(l[j - 1])!) / 2 + s.gapCross + crossSize(byId.get(l[j])!) / 2;
      placed[j] = Math.max(placed[j], min);
    }
    const shift = placed.length ? desired.reduce((acc, d, j) => acc + d - placed[j], 0) / placed.length : 0;
    l.forEach((id, j) => crossCenter.set(id, placed[j] + shift));
  });

  const result = new Map<string, Point>();
  let main = 0;
  for (const l of layers) {
    const size = Math.max(...l.map((id) => mainSize(byId.get(id)!)));
    for (const id of l) {
      const i = byId.get(id)!;
      const m = main + (size - mainSize(i)) / 2;
      const c = crossCenter.get(id)! - crossSize(i) / 2;
      result.set(id, tb ? { x: c, y: m } : { x: m, y: c });
    }
    main += size + s.gapMain;
  }
  // Origine en 0,0
  const minX = Math.min(...[...result.values()].map((p) => p.x));
  const minY = Math.min(...[...result.values()].map((p) => p.y));
  for (const p of result.values()) {
    p.x -= minX;
    p.y -= minY;
  }
  return result;
}

// ---------------------------------------------------------------------------------------
// Conteneurs
// ---------------------------------------------------------------------------------------

function header(n: UmlNode) {
  return HEADER[n.kind] ?? 30;
}

/** Dispose récursivement les enfants d'un conteneur ; renvoie la taille du contenu. */
function layoutChildren(d: Diagram, parent: UmlNode | null, s: Strategy, rel: Map<string, Point>, valid: Set<string>): { w: number; h: number } {
  const children = d.nodes.filter((n) => (n.parentId && valid.has(n.parentId) ? n.parentId : null) === (parent?.id ?? null));
  if (!children.length) return { w: 0, h: 0 };
  const inner = s.inner ?? s;
  for (const c of children) {
    if (!NODE_KINDS[c.kind].container || !d.nodes.some((n) => n.parentId === c.id)) continue;
    const size = layoutChildren(d, c, inner, rel, valid);
    const nameW = measureText(c.name || ' ', 13, true) + 40;
    const depth = BOX3D.includes(c.kind) ? 12 : 0;
    c.w = round10(Math.max(nameW, size.w + PAD * 2 + depth));
    c.h = round10(size.h + header(c) + PAD * 2);
  }

  const set = new Set(children.map((c) => c.id));
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const lift = (id: string): UmlNode | undefined => {
    let n = byId.get(id);
    const seen = new Set<string>();
    while (n && !set.has(n.id) && !seen.has(n.id)) {
      seen.add(n.id);
      n = n.parentId ? byId.get(n.parentId) : undefined;
    }
    return n && set.has(n.id) ? n : undefined;
  };
  const edges: LayerEdge[] = [];
  for (const e of d.edges) {
    const a = lift(e.source);
    const b = lift(e.target);
    if (!a || !b || a.id === b.id) continue;
    const le = s.edge(e, a, b);
    if (le) edges.push(le);
  }

  const items: Item[] = children.map((c) => {
    const b = nodeBounds(c);
    return { id: c.id, w: b.w, h: b.h, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
  });
  const pos = layered(items, edges, s);
  let w = 0;
  let h = 0;
  for (const i of items) {
    const p = pos.get(i.id)!;
    rel.set(i.id, p);
    w = Math.max(w, p.x + i.w);
    h = Math.max(h, p.y + i.h);
  }
  return { w, h };
}

function place(d: Diagram, parent: UmlNode | null, origin: Point, rel: Map<string, Point>, valid: Set<string>) {
  for (const c of d.nodes) {
    if ((c.parentId && valid.has(c.parentId) ? c.parentId : null) !== (parent?.id ?? null)) continue;
    const p = rel.get(c.id);
    if (!p) continue;
    c.x = round10(origin.x + p.x);
    c.y = round10(origin.y + p.y);
    if (NODE_KINDS[c.kind].container) place(d, c, { x: c.x + PAD, y: c.y + header(c) + PAD }, rel, valid);
  }
}

function layoutGraph(d: Diagram, s: Strategy) {
  const valid = new Set(d.nodes.map((n) => n.id));
  const origin = {
    x: round10(Math.min(...d.nodes.map((n) => n.x))),
    y: round10(Math.min(...d.nodes.map((n) => n.y))),
  };
  const rel = new Map<string, Point>();
  layoutChildren(d, null, s, rel, valid);
  place(d, null, origin, rel, valid);
}

// ---------------------------------------------------------------------------------------
// Stratégies par type de diagramme
// ---------------------------------------------------------------------------------------

const noteEdge = (e: UmlEdge, a: UmlNode, b: UmlNode): LayerEdge | null => (e.kind === 'noteLink' ? { from: a.id, to: b.id, rank: false } : null);

const CLASS: Strategy = {
  dir: 'TB',
  gapMain: 70,
  gapCross: 50,
  maxPerLayer: 4,
  edge(e, a, b) {
    // Parents (super-classes, interfaces) au-dessus de leurs enfants
    if (e.kind === 'generalization' || e.kind === 'realization') return { from: b.id, to: a.id, rank: true };
    // Le tout au-dessus de ses parties, la classe dépendante au-dessus de sa dépendance
    if (e.kind === 'composition' || e.kind === 'aggregation' || e.kind === 'dependency') return { from: a.id, to: b.id, rank: true };
    return noteEdge(e, a, b) ?? { from: a.id, to: b.id, rank: false };
  },
};

const useCaseEdge = (e: UmlEdge, a: UmlNode, b: UmlNode): LayerEdge | null => {
  if (e.kind === 'association') return a.kind === 'actor' || b.kind !== 'actor' ? { from: a.id, to: b.id, rank: true } : { from: b.id, to: a.id, rank: true };
  if (e.kind === 'include') return { from: a.id, to: b.id, rank: true };
  // L'extension se place après le cas qu'elle étend
  if (e.kind === 'extend') return { from: b.id, to: a.id, rank: true };
  // L'acteur spécialisé se place plus à l'extérieur que son parent
  if (e.kind === 'generalization') return { from: a.id, to: b.id, rank: true };
  return noteEdge(e, a, b) ?? { from: a.id, to: b.id, rank: false };
};

const USE_CASE: Strategy = {
  dir: 'LR',
  gapMain: 110,
  gapCross: 30,
  edge: useCaseEdge,
  inner: { dir: 'LR', gapMain: 70, gapCross: 24, maxPerLayer: 6, edge: useCaseEdge },
};

const ACTIVITY: Strategy = {
  dir: 'TB',
  gapMain: 40,
  gapCross: 40,
  edge(e, a, b) {
    if (e.kind === 'controlFlow' || e.kind === 'objectFlow') return { from: a.id, to: b.id, rank: true };
    return noteEdge(e, a, b);
  },
};

const DEPLOYMENT: Strategy = {
  dir: 'LR',
  gapMain: 100,
  gapCross: 50,
  edge(e, a, b) {
    if (e.kind === 'communicationPath' || e.kind === 'dependency' || e.kind === 'manifest') return { from: a.id, to: b.id, rank: true };
    return noteEdge(e, a, b) ?? { from: a.id, to: b.id, rank: false };
  },
  inner: {
    dir: 'TB',
    gapMain: 24,
    gapCross: 24,
    maxPerLayer: 2,
    edge: (e, a, b) => noteEdge(e, a, b) ?? { from: a.id, to: b.id, rank: false },
  },
};

/** Cas d'utilisation : chaque acteur se place face aux cas auxquels il participe. */
function alignActors(d: Diagram) {
  const actors = d.nodes.filter((n) => n.kind === 'actor' && !n.parentId);
  const byColumn = new Map<number, UmlNode[]>();
  for (const a of actors) byColumn.set(a.x, [...(byColumn.get(a.x) ?? []), a]);
  // De la colonne la plus proche du système vers l'extérieur
  for (const [, column] of [...byColumn.entries()].sort((p, q) => q[0] - p[0])) {
    const desired = new Map<string, number>();
    const linked = (a: UmlNode, kind: UmlEdge['kind'], accept: (n: UmlNode) => boolean) =>
      d.edges
        .filter((e) => e.kind === kind && (e.source === a.id || e.target === a.id))
        .map((e) => d.nodes.find((n) => n.id === (e.source === a.id ? e.target : e.source)))
        .filter((n): n is UmlNode => !!n && accept(n))
        .map((n) => n.y + n.h / 2);
    for (const a of column) {
      // Face aux cas auxquels l'acteur participe, sinon face à l'acteur qu'il spécialise
      let ys = linked(a, 'association', (n) => n.kind === 'useCase');
      if (!ys.length) ys = linked(a, 'generalization', (n) => n.kind === 'actor');
      desired.set(a.id, ys.length ? ys.reduce((x, y) => x + y, 0) / ys.length : a.y + a.h / 2);
    }
    column.sort((p, q) => desired.get(p.id)! - desired.get(q.id)!);
    let prevBottom = -Infinity;
    for (const a of column) {
      const y = Math.max(desired.get(a.id)! - a.h / 2, prevBottom + 40);
      a.y = round10(y);
      prevBottom = a.y + a.h;
    }
  }
}

// ---------------------------------------------------------------------------------------
// Activité avec partitions (couloirs)
// ---------------------------------------------------------------------------------------

function layoutLanes(d: Diagram, lanes: UmlNode[]) {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const laneOf = (n: UmlNode): string | null => {
    let p = n.parentId ? byId.get(n.parentId) : undefined;
    const seen = new Set<string>();
    while (p && !seen.has(p.id)) {
      if (p.kind === 'partition' && !p.parentId) return p.id;
      seen.add(p.id);
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
    return null;
  };
  const flowNodes = d.nodes.filter((n) => n.kind !== 'partition');
  const items: Item[] = flowNodes.map((n) => {
    const b = nodeBounds(n);
    return { id: n.id, w: b.w, h: b.h, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
  });
  const ids = new Set(items.map((i) => i.id));
  const edges: LayerEdge[] = [];
  for (const e of d.edges) {
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
    edges.push({ from: e.source, to: e.target, rank: e.kind !== 'noteLink' });
  }
  const rank = computeRanks(items, edges, 'TB');
  const rows = Math.max(0, ...[...rank.values()]) + 1;
  const columns: (string | null)[] = [...(flowNodes.some((n) => !laneOf(n)) ? [null] : []), ...lanes.map((l) => l.id)];
  const itemById = new Map(items.map((i) => [i.id, i]));
  const cells = new Map<string, string[]>();
  for (const n of flowNodes) {
    const key = `${laneOf(n)}|${rank.get(n.id) ?? 0}`;
    cells.set(key, [...(cells.get(key) ?? []), n.id]);
  }
  for (const list of cells.values()) list.sort((a, b) => itemById.get(a)!.cx - itemById.get(b)!.cx);

  const GAP_X = 30;
  const GAP_Y = 40;
  const rowH = Array.from({ length: rows }, (_, r) => {
    let h = 0;
    for (const c of columns) for (const id of cells.get(`${c}|${r}`) ?? []) h = Math.max(h, itemById.get(id)!.h);
    return h;
  });
  const colW = columns.map((c) => {
    let w = c ? Math.max(200, measureText(byId.get(c)!.name || ' ', 13, true) + 40) : 0;
    for (let r = 0; r < rows; r++) {
      const list = cells.get(`${c}|${r}`) ?? [];
      const total = list.reduce((acc, id) => acc + itemById.get(id)!.w, 0) + GAP_X * Math.max(0, list.length - 1) + PAD * 2;
      w = Math.max(w, total);
    }
    return round10(w);
  });

  const top = round10(Math.min(...d.nodes.map((n) => n.y)));
  let x = round10(Math.min(...d.nodes.map((n) => n.x)));
  const contentTop = top + (HEADER.partition ?? 40) + PAD;
  columns.forEach((c, k) => {
    const cx = x + colW[k] / 2;
    let y = contentTop;
    for (let r = 0; r < rows; r++) {
      const list = cells.get(`${c}|${r}`) ?? [];
      const total = list.reduce((acc, id) => acc + itemById.get(id)!.w, 0) + GAP_X * Math.max(0, list.length - 1);
      let left = cx - total / 2;
      for (const id of list) {
        const n = byId.get(id)!;
        const i = itemById.get(id)!;
        n.x = Math.round(left);
        n.y = Math.round(y + (rowH[r] - i.h) / 2);
        left += i.w + GAP_X;
      }
      y += rowH[r] + GAP_Y;
    }
    if (c) {
      const lane = byId.get(c)!;
      lane.x = x;
      lane.y = top;
      lane.w = colW[k];
      lane.h = round10(y - GAP_Y + PAD - top);
    }
    // Les couloirs sont accolés ; les éléments hors couloir restent à gauche
    x += colW[k] + (c ? 0 : 40);
  });
}

// ---------------------------------------------------------------------------------------
// Séquence
// ---------------------------------------------------------------------------------------

/** Interpolation linéaire par morceaux (extrapolation à pente 1). */
function piecewise(olds: number[], news: number[]): (v: number) => number {
  return (v) => {
    if (!olds.length) return v;
    if (v <= olds[0]) return news[0] + (v - olds[0]);
    const last = olds.length - 1;
    if (v >= olds[last]) return news[last] + (v - olds[last]);
    let i = 0;
    while (i < last - 1 && olds[i + 1] < v) i++;
    const span = olds[i + 1] - olds[i];
    return span ? news[i] + ((v - olds[i]) / span) * (news[i + 1] - news[i]) : news[i];
  };
}

function layoutSequence(d: Diagram) {
  const lifelines = d.nodes.filter(isLifeline).sort((a, b) => a.x + a.w / 2 - (b.x + b.w / 2));
  if (!lifelines.length) return;
  const index = new Map(lifelines.map((l, k) => [l.id, k]));
  const messages = d.edges.filter((e) => isMessage(e.kind)).sort((a, b) => (a.y ?? 0) - (b.y ?? 0));

  // Écarts horizontaux : assez de place pour les libellés des messages
  const gaps = lifelines.slice(1).map(() => 60);
  const centerDist = (a: number, b: number) => {
    let s = 0;
    for (let k = a; k < b; k++) s += gaps[k] + (lifelines[k].w + lifelines[k + 1].w) / 2;
    return s;
  };
  const spans = messages
    .map((m) => ({ a: index.get(m.source), b: index.get(m.target), w: measureText(m.name ?? '') + 40 }))
    .filter((x): x is { a: number; b: number; w: number } => x.a !== undefined && x.b !== undefined && x.a !== x.b)
    .map((x) => ({ a: Math.min(x.a, x.b), b: Math.max(x.a, x.b), w: x.w }))
    .sort((p, q) => p.b - p.a - (q.b - q.a));
  for (const sp of spans) {
    const missing = sp.w - centerDist(sp.a, sp.b);
    if (missing > 0) gaps[sp.b - 1] += missing;
  }
  // Messages réflexifs : place pour la boucle et son libellé
  for (const m of messages) {
    const k = index.get(m.source);
    if (m.source === m.target && k !== undefined && k < gaps.length) {
      gaps[k] = Math.max(gaps[k], measureText(m.name ?? '') + 70 - (lifelines[k].w + lifelines[k + 1].w) / 2);
    }
  }

  const oldCx = lifelines.map((l) => l.x + l.w / 2);
  const top = Math.min(...lifelines.map((l) => l.y));
  let x = round10(Math.min(...lifelines.map((l) => l.x)));
  lifelines.forEach((l, k) => {
    l.x = round10(x);
    l.y = top;
    x = l.x + l.w + (gaps[k] ?? 0);
  });
  const mapX = piecewise(oldCx, lifelines.map((l) => l.x + l.w / 2));

  // Messages : espacement régulier, plus de place autour des bords de fragments
  const fragments = d.nodes.filter((n) => n.kind === 'fragment');
  const boundaries = fragments.flatMap((f) => [f.y, f.y + f.h, ...(f.dividers ?? []).map((v) => f.y + f.h * v)]);
  const oldYs = messages.map((m) => m.y ?? 0);
  const newYs: number[] = [];
  let y = top + Math.max(...lifelines.map(headerHeight)) + 40;
  messages.forEach((m, k) => {
    const prev = k > 0 ? oldYs[k - 1] : -Infinity;
    const crossing = boundaries.filter((b) => b > prev && b < oldYs[k]).length;
    y += crossing * 28;
    newYs.push(y);
    m.y = y;
    y += m.source === m.target ? SELF_MESSAGE_H + 34 : 44;
  });
  const mapY = piecewise(oldYs, newYs);

  for (const f of fragments) {
    const absDividers = (f.dividers ?? []).map((v) => mapY(f.y + f.h * v));
    const left = mapX(f.x);
    const right = mapX(f.x + f.w);
    const t = mapY(f.y);
    const b = mapY(f.y + f.h);
    f.x = Math.round(left);
    f.w = Math.max(80, Math.round(right - left));
    f.y = Math.round(t);
    f.h = Math.max(40, Math.round(b - t));
    if (f.dividers) f.dividers = absDividers.map((v) => Math.min(0.95, Math.max(0.05, (v - f.y) / f.h)));
  }
  for (const n of d.nodes) {
    if (n.kind !== 'note') continue;
    n.x = Math.round(mapX(n.x));
    n.y = Math.round(mapY(n.y));
  }
  const bottom = Math.max(newYs.length ? newYs[newYs.length - 1] + 40 : top + 200, ...fragments.map((f) => f.y + f.h + 20));
  for (const l of lifelines) l.h = Math.max(l.h, bottom - l.y);
}

/** Réorganise entièrement le diagramme (modifie les nœuds et liens fournis). */
export function autoLayout(d: Diagram): void {
  if (!d.nodes.length) return;
  for (const e of d.edges) delete e.waypoints;
  switch (d.type) {
    case 'sequence':
      return layoutSequence(d);
    case 'class':
      return layoutGraph(d, CLASS);
    case 'deployment':
      return layoutGraph(d, DEPLOYMENT);
    case 'useCase':
      layoutGraph(d, USE_CASE);
      return alignActors(d);
    case 'activity': {
      const lanes = d.nodes.filter((n) => n.kind === 'partition' && !n.parentId).sort((a, b) => a.x - b.x);
      return lanes.length ? layoutLanes(d, lanes) : layoutGraph(d, ACTIVITY);
    }
  }
}
