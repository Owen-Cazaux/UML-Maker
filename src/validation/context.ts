import { EDGE_KINDS, NODE_KINDS } from '../model/registry';
import type { Diagram, EdgeKind, Issue, Severity, UmlEdge, UmlNode } from '../model/types';

/** Index pratique pour écrire les règles de validation. */
export class ValidationContext {
  readonly issues: Issue[] = [];
  readonly nodes: Map<string, UmlNode>;
  readonly incoming = new Map<string, UmlEdge[]>();
  readonly outgoing = new Map<string, UmlEdge[]>();

  constructor(readonly diagram: Diagram) {
    this.nodes = new Map(diagram.nodes.map((n) => [n.id, n]));
    for (const n of diagram.nodes) {
      this.incoming.set(n.id, []);
      this.outgoing.set(n.id, []);
    }
    for (const e of diagram.edges) {
      this.outgoing.get(e.source)?.push(e);
      this.incoming.get(e.target)?.push(e);
    }
  }

  report(severity: Severity, rule: string, message: string, ...elementIds: string[]): void {
    this.issues.push({ severity, rule, message, elementIds });
  }

  error(rule: string, message: string, ...ids: string[]): void {
    this.report('error', rule, message, ...ids);
  }

  warn(rule: string, message: string, ...ids: string[]): void {
    this.report('warning', rule, message, ...ids);
  }

  /** Liens entrants (hors liens de note), filtrés par type si précisé. */
  in(id: string, kinds?: EdgeKind[]): UmlEdge[] {
    return (this.incoming.get(id) ?? []).filter((e) => e.kind !== 'noteLink' && (!kinds || kinds.includes(e.kind)));
  }

  out(id: string, kinds?: EdgeKind[]): UmlEdge[] {
    return (this.outgoing.get(id) ?? []).filter((e) => e.kind !== 'noteLink' && (!kinds || kinds.includes(e.kind)));
  }

  /** Tous les liens touchant l'élément. */
  links(id: string, kinds?: EdgeKind[]): UmlEdge[] {
    return [...this.in(id, kinds), ...this.out(id, kinds)];
  }

  ofKind(...kinds: UmlNode['kind'][]): UmlNode[] {
    return this.diagram.nodes.filter((n) => kinds.includes(n.kind));
  }

  parent(node: UmlNode): UmlNode | undefined {
    return node.parentId ? this.nodes.get(node.parentId) : undefined;
  }

  ancestors(node: UmlNode): UmlNode[] {
    const result: UmlNode[] = [];
    const seen = new Set<string>();
    let p = this.parent(node);
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      result.push(p);
      p = this.parent(p);
    }
    return result;
  }
}

/** Libellé lisible d'un élément pour les messages. */
export function label(node: UmlNode | undefined): string {
  if (!node) return 'élément inconnu';
  const kind = NODE_KINDS[node.kind].label;
  const name = node.name?.trim();
  return name ? `${kind} « ${name} »` : kind;
}

export function edgeLabel(edge: UmlEdge): string {
  const kind = EDGE_KINDS[edge.kind].label;
  const name = edge.name?.trim();
  return name ? `${kind} « ${name} »` : kind;
}

/** Détecte les cycles dans le graphe formé par les liens d'un type donné. */
export function findCycles(ctx: ValidationContext, kinds: EdgeKind[]): string[][] {
  const adj = new Map<string, string[]>();
  for (const e of ctx.diagram.edges) {
    if (!kinds.includes(e.kind) || e.source === e.target) continue;
    const list = adj.get(e.source) ?? [];
    list.push(e.target);
    adj.set(e.source, list);
  }
  const state = new Map<string, 0 | 1 | 2>();
  const cycles: string[][] = [];
  const stack: string[] = [];
  const visit = (id: string) => {
    state.set(id, 1);
    stack.push(id);
    for (const next of adj.get(id) ?? []) {
      const s = state.get(next) ?? 0;
      if (s === 0) visit(next);
      else if (s === 1) cycles.push(stack.slice(stack.indexOf(next)));
    }
    stack.pop();
    state.set(id, 2);
  };
  for (const id of adj.keys()) if ((state.get(id) ?? 0) === 0) visit(id);
  return cycles;
}
