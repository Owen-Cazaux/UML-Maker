import type { MarkerKind } from '../model/registry';
import { MARKER_COLOR, type MarkerColor } from './theme';

export function markerId(kind: MarkerKind, color: MarkerColor): string {
  return `m-${kind}-${color}`;
}

/** Définitions SVG des extrémités de liens UML (flèches, triangles, losanges). */
export function Markers() {
  const colors = Object.keys(MARKER_COLOR) as MarkerColor[];
  return (
    <defs>
      {colors.map((c) => {
        const stroke = MARKER_COLOR[c];
        const common = { orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' as const };
        return (
          <g key={c}>
            <marker id={markerId('arrowOpen', c)} viewBox="0 0 14 14" refX={13} refY={7} markerWidth={14} markerHeight={14} {...common}>
              <path d="M1,1 L13,7 L1,13" fill="none" stroke={stroke} strokeWidth={1.4} strokeDasharray="none" strokeLinejoin="miter" />
            </marker>
            <marker id={markerId('arrowFilled', c)} viewBox="0 0 14 12" refX={13} refY={6} markerWidth={14} markerHeight={12} {...common}>
              <path d="M0,0 L13,6 L0,12 z" fill={stroke} stroke={stroke} strokeWidth={1} strokeDasharray="none" />
            </marker>
            <marker id={markerId('triangle', c)} viewBox="0 0 18 18" refX={17} refY={9} markerWidth={18} markerHeight={18} {...common}>
              <path d="M1,1 L17,9 L1,17 z" fill="#ffffff" stroke={stroke} strokeWidth={1.4} strokeDasharray="none" />
            </marker>
            <marker id={markerId('diamondHollow', c)} viewBox="0 0 24 14" refX={23} refY={7} markerWidth={24} markerHeight={14} {...common}>
              <path d="M1,7 L12,1 L23,7 L12,13 z" fill="#ffffff" stroke={stroke} strokeWidth={1.4} strokeDasharray="none" />
            </marker>
            <marker id={markerId('diamondFilled', c)} viewBox="0 0 24 14" refX={23} refY={7} markerWidth={24} markerHeight={14} {...common}>
              <path d="M1,7 L12,1 L23,7 L12,13 z" fill={stroke} stroke={stroke} strokeWidth={1.4} strokeDasharray="none" />
            </marker>
          </g>
        );
      })}
    </defs>
  );
}
