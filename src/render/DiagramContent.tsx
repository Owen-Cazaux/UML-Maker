import { useMemo } from 'react';
import type { RenderContext } from '../model/edgeGeometry';
import { renderOrder } from '../model/geometry';
import { NODE_KINDS } from '../model/registry';
import { computeLifelines } from '../model/sequence';
import type { Diagram } from '../model/types';
import { EdgeView } from './EdgeView';
import { NodeShape } from './NodeShape';
import type { MarkerColor } from './theme';

export function buildRenderContext(diagram: Diagram): RenderContext {
  return {
    nodes: new Map(diagram.nodes.map((n) => [n.id, n])),
    lifelines: diagram.type === 'sequence' ? computeLifelines(diagram) : new Map(),
  };
}

interface Props {
  diagram: Diagram;
  ctx?: RenderContext;
  interactive?: boolean;
  edgeColor?: (id: string) => MarkerColor;
}

/**
 * Dessin du diagramme : conteneurs, puis liens, puis éléments.
 * Partagé entre l'éditeur et les exports (PNG, PDF, SVG).
 */
export function DiagramContent({ diagram, ctx, interactive, edgeColor }: Props) {
  const context = useMemo(() => ctx ?? buildRenderContext(diagram), [ctx, diagram]);
  const ordered = renderOrder(diagram);
  const containers = ordered.filter((n) => NODE_KINDS[n.kind].container);
  const leaves = ordered.filter((n) => !NODE_KINDS[n.kind].container);
  const lifelineFirst = diagram.type === 'sequence';
  const leafNodes = (filter: (k: string) => boolean) =>
    leaves
      .filter((n) => filter(n.kind))
      .map((n) => (
        <g key={n.id} data-id={n.id} data-type="node" style={interactive ? { cursor: 'move' } : undefined}>
          <NodeShape node={n} lifeline={context.lifelines.get(n.id)} />
        </g>
      ));
  const edges = diagram.edges.map((e) => (
    <g key={e.id} data-id={e.id} data-type="edge" style={interactive ? { cursor: 'pointer' } : undefined}>
      <EdgeView edge={e} ctx={context} interactive={interactive} color={edgeColor?.(e.id)} />
    </g>
  ));

  return (
    <g>
      {containers.map((n) => (
        <g key={n.id} data-id={n.id} data-type="node" style={interactive ? { cursor: 'move' } : undefined}>
          <NodeShape node={n} />
        </g>
      ))}
      {lifelineFirst ? (
        <>
          {leafNodes((k) => k === 'lifeline' || k === 'actorLifeline')}
          {leafNodes((k) => k === 'fragment')}
          {edges}
          {leafNodes((k) => k === 'note')}
        </>
      ) : (
        <>
          {edges}
          {leafNodes(() => true)}
        </>
      )}
    </g>
  );
}
