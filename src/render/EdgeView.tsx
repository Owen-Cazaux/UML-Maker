import { edgePoints, type RenderContext } from '../model/edgeGeometry';
import { polylineMidpoint } from '../model/geometry';
import { EDGE_KINDS, isMessage } from '../model/registry';
import { FONT_SIZE, measureText } from '../model/text';
import type { Point, UmlEdge } from '../model/types';
import { markerId } from './Markers';
import { SvgText } from './NodeShape';
import { MARKER_COLOR, type MarkerColor } from './theme';

interface LabelProps {
  x: number;
  y: number;
  text: string;
  size?: number;
  anchor?: 'start' | 'middle' | 'end';
}

/** Étiquette avec un fond blanc pour rester lisible sur les traits. */
function Label({ x, y, text, size = 12, anchor = 'middle' }: LabelProps) {
  if (!text) return null;
  const w = measureText(text, size);
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  return (
    <g>
      <rect x={x0 - 2} y={y - size + 1} width={w + 4} height={size + 4} fill="#ffffff" opacity={0.85} />
      <SvgText x={x} y={y} anchor={anchor} size={size}>
        {text}
      </SvgText>
    </g>
  );
}

/** Position d'une étiquette près d'une extrémité (multiplicité / rôle). */
function endLabelPos(a: Point, b: Point, side: 1 | -1): { x: number; y: number; anchor: 'start' | 'end' | 'middle' } {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const px = -uy * side;
  const py = ux * side;
  const x = a.x + ux * 18 + px * 12;
  const y = a.y + uy * 18 + py * 12 + 4;
  const anchor = Math.abs(px) < 0.3 ? 'middle' : px > 0 ? 'start' : 'end';
  return { x, y, anchor };
}

interface Props {
  edge: UmlEdge;
  ctx: RenderContext;
  color?: MarkerColor;
  /** Élargit la zone cliquable (édition). */
  interactive?: boolean;
  /** Trait seul, sans étiquettes (aperçus de la palette). */
  bare?: boolean;
  /** Tracé imposé (aperçus de la palette). */
  points?: Point[];
}

export function EdgeView({ edge, ctx, color = 'default', interactive, bare, points }: Props) {
  const pts = points ?? edgePoints(edge, ctx);
  if (!pts || pts.length < 2) return null;
  const meta = EDGE_KINDS[edge.kind];
  const stroke = MARKER_COLOR[color];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  let start = meta.start;
  let end = meta.end;
  if (edge.kind === 'association') {
    const nav = edge.navigability ?? 'none';
    if (nav === 'target' || nav === 'both') end = 'arrowOpen';
    if (nav === 'source' || nav === 'both') start = 'arrowOpen';
  }

  const mid = polylineMidpoint(pts);
  const message = isMessage(edge.kind);
  const self = message && edge.source === edge.target;

  const texts: string[] = [];
  if (meta.keyword) texts.push(`«${meta.keyword}»`);
  if (edge.name?.trim()) texts.push(edge.name.trim());
  if (edge.guard?.trim()) texts.push(`[${edge.guard.trim().replace(/^\[|\]$/g, '')}]`);
  const mainText = bare ? '' : texts.join(' ');

  let labelPos: { x: number; y: number; anchor: 'start' | 'middle' | 'end' };
  if (self) {
    labelPos = { x: pts[1].x + 6, y: pts[1].y + 4, anchor: 'start' };
  } else if (message) {
    labelPos = { x: (pts[0].x + pts[pts.length - 1].x) / 2, y: pts[0].y - 6, anchor: 'middle' };
  } else {
    const horizontal = Math.abs(Math.cos(mid.angle)) > 0.6;
    labelPos = horizontal
      ? { x: mid.point.x, y: mid.point.y - 7, anchor: 'middle' }
      : { x: mid.point.x + 8, y: mid.point.y + 4, anchor: 'start' };
  }

  const a = pts[0];
  const a2 = pts[1];
  const b = pts[pts.length - 1];
  const b2 = pts[pts.length - 2];

  return (
    <g>
      {interactive && <path d={d} fill="none" stroke="transparent" strokeWidth={12} style={{ pointerEvents: 'stroke' }} />}
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth={1.4}
        strokeDasharray={meta.dashed ? '7 5' : undefined}
        strokeLinejoin="round"
        markerStart={start !== 'none' ? `url(#${markerId(start, color)})` : undefined}
        markerEnd={end !== 'none' ? `url(#${markerId(end, color)})` : undefined}
        style={{ pointerEvents: interactive ? 'stroke' : 'none' }}
      />
      {mainText && <Label x={labelPos.x} y={labelPos.y} text={mainText} size={message ? FONT_SIZE - 1 : 12} anchor={labelPos.anchor} />}
      {edge.sourceMultiplicity?.trim() && <Label {...endLabelPos(a, a2, 1)} text={edge.sourceMultiplicity.trim()} />}
      {edge.sourceRole?.trim() && <Label {...endLabelPos(a, a2, -1)} text={edge.sourceRole.trim()} />}
      {edge.targetMultiplicity?.trim() && <Label {...endLabelPos(b, b2, -1)} text={edge.targetMultiplicity.trim()} />}
      {edge.targetRole?.trim() && <Label {...endLabelPos(b, b2, 1)} text={edge.targetRole.trim()} />}
    </g>
  );
}
