import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { contentBounds } from '../export/bounds';
import { edgePoints, type RenderContext } from '../model/edgeGeometry';
import { nodeBounds, renderOrder, unionRect } from '../model/geometry';
import { NODE_KINDS } from '../model/registry';
import type { Diagram, Rect } from '../model/types';
import { useEditor } from '../store/editorStore';

const MAX_W = 200;
const MAX_H = 140;

/** Silhouette simplifiée du diagramme (blocs et liens), sans texte. */
const Silhouette = memo(function Silhouette({ diagram, ctx }: { diagram: Diagram; ctx: RenderContext }) {
  return (
    <>
      {renderOrder(diagram).map((n) => {
        const l = ctx.lifelines.get(n.id);
        if (l) {
          return (
            <g key={n.id}>
              <rect className="mm-node" x={n.x} y={l.top} width={n.w} height={l.headerH} />
              <line className="mm-edge" x1={l.cx} y1={l.top + l.headerH} x2={l.cx} y2={l.bottom} />
            </g>
          );
        }
        const r = nodeBounds(n);
        const container = NODE_KINDS[n.kind].container || n.kind === 'fragment';
        return <rect key={n.id} className={container ? 'mm-container' : 'mm-node'} x={r.x} y={r.y} width={r.w} height={r.h} style={n.fill ? { fill: n.fill } : undefined} />;
      })}
      {diagram.edges.map((e) => {
        const pts = edgePoints(e, ctx);
        return pts ? <polyline key={e.id} className="mm-edge" points={pts.map((p) => `${p.x},${p.y}`).join(' ')} /> : null;
      })}
    </>
  );
});

/** Vue d'ensemble : un clic ou un glisser déplace la vue principale. */
export function Minimap({ diagram, ctx }: { diagram: Diagram; ctx: RenderContext }) {
  const viewport = useEditor((s) => s.viewport);
  const ref = useRef<SVGSVGElement>(null);
  const [canvas, setCanvas] = useState({ w: 800, h: 600 });
  const dragging = useRef(false);

  // Taille de la zone du canevas (parent de la mini-carte)
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const update = () => setCanvas({ w: parent.clientWidth, h: parent.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  const content = useMemo(() => contentBounds(diagram), [diagram]);
  const view: Rect = { x: -viewport.x / viewport.zoom, y: -viewport.y / viewport.zoom, w: canvas.w / viewport.zoom, h: canvas.h / viewport.zoom };
  const world = unionRect(content ? [content, view] : [view])!;
  const pad = Math.max(world.w, world.h) * 0.04;
  const box = { x: world.x - pad, y: world.y - pad, w: world.w + pad * 2, h: world.h + pad * 2 };
  const scale = Math.min(MAX_W / box.w, MAX_H / box.h);
  const width = Math.round(box.w * scale);
  const height = Math.round(box.h * scale);

  const moveTo = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const wx = box.x + ((e.clientX - r.left) / r.width) * box.w;
    const wy = box.y + ((e.clientY - r.top) / r.height) * box.h;
    const z = viewport.zoom;
    useEditor.getState().setViewport({ zoom: z, x: canvas.w / 2 - wx * z, y: canvas.h / 2 - wy * z });
  };

  return (
    <svg
      ref={ref}
      className="minimap"
      width={width}
      height={height}
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        dragging.current = true;
        ref.current?.setPointerCapture(e.pointerId);
        moveTo(e);
      }}
      onPointerMove={(e) => dragging.current && moveTo(e)}
      onPointerUp={() => (dragging.current = false)}
      onWheel={(e) => e.stopPropagation()}
      aria-label="Mini-carte du diagramme"
    >
      <title>Mini-carte : cliquez ou faites glisser pour vous déplacer</title>
      <g style={{ strokeWidth: 1.2 / scale }}>
        <Silhouette diagram={diagram} ctx={ctx} />
      </g>
      <rect className="mm-view" x={view.x} y={view.y} width={view.w} height={view.h} strokeWidth={1.5 / scale} />
    </svg>
  );
}
