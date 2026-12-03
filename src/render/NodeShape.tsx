import type { ReactNode } from 'react';
import { classLayout, nodeBounds, NAME_SIZE } from '../model/geometry';
import { parseOperation, parseAttribute } from '../model/classSyntax';
import { ACTIVATION_SHIFT, ACTIVATION_W, type LifelineInfo } from '../model/sequence';
import { FONT_FAMILY, FONT_SIZE, LINE_HEIGHT, measureText, wrapText } from '../model/text';
import type { UmlNode } from '../model/types';
import { COLORS } from './theme';

const SW = 1.4;

/** Couleurs d'un élément : celles choisies par l'utilisateur, sinon le thème. */
interface Palette {
  fill: string;
  cfill: string;
  stroke: string;
  shade: string;
}

/** Assombrit une couleur #rrggbb (faces latérales des boîtes 3D). */
function darken(hex: string, k = 0.12): string {
  const v = parseInt(hex.slice(1), 16);
  const c = (shift: number) => Math.round(((v >> shift) & 255) * (1 - k));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

export function paletteOf(node: UmlNode): Palette {
  return {
    fill: node.fill ?? COLORS.fill,
    cfill: node.fill ?? COLORS.containerFill,
    stroke: node.stroke ?? COLORS.stroke,
    shade: node.fill ? darken(node.fill) : COLORS.shade,
  };
}

interface TextProps {
  x: number;
  y: number;
  children: ReactNode;
  anchor?: 'start' | 'middle' | 'end';
  bold?: boolean;
  italic?: boolean;
  size?: number;
  fill?: string;
}

/** Texte SVG (y = ligne de base). */
export function SvgText({ x, y, children, anchor = 'start', bold, italic, size = FONT_SIZE, fill = COLORS.text }: TextProps) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontFamily={FONT_FAMILY}
      fontSize={size}
      fontWeight={bold ? 'bold' : 'normal'}
      fontStyle={italic ? 'italic' : 'normal'}
      fill={fill}
      style={{ userSelect: 'none' }}
    >
      {children}
    </text>
  );
}

/** Bloc de texte centré verticalement et horizontalement dans un rectangle. */
function CenteredText({ cx, cy, text, maxWidth, bold, italic, size = FONT_SIZE }: { cx: number; cy: number; text: string; maxWidth: number; bold?: boolean; italic?: boolean; size?: number }) {
  const ls = wrapText(text, Math.max(20, maxWidth), size, bold);
  const lh = size + 3;
  const top = cy - (ls.length * lh) / 2 + size * 0.82;
  return (
    <>
      {ls.map((l, i) => (
        <SvgText key={i} x={cx} y={top + i * lh} anchor="middle" bold={bold} italic={italic} size={size}>
          {l}
        </SvgText>
      ))}
    </>
  );
}

function Underline({ x, y, text, size = FONT_SIZE, anchor = 'start' }: { x: number; y: number; text: string; size?: number; anchor?: 'start' | 'middle' }) {
  const w = measureText(text, size);
  const x0 = anchor === 'middle' ? x - w / 2 : x;
  return <line x1={x0} y1={y + 2} x2={x0 + w} y2={y + 2} stroke={COLORS.text} strokeWidth={0.9} />;
}

function StickFigure({ cx, top, height, width, p }: { cx: number; top: number; height: number; width: number; p: Palette }) {
  const r = Math.max(5, height * 0.15);
  const neck = top + r * 2;
  const hip = top + height * 0.62;
  const arms = top + height * 0.38;
  const half = Math.min(width / 2, height * 0.32);
  return (
    <g stroke={p.stroke} strokeWidth={SW} fill="none" strokeLinecap="round">
      <circle cx={cx} cy={top + r} r={r} fill={p.fill} />
      <line x1={cx} y1={neck} x2={cx} y2={hip} />
      <line x1={cx - half} y1={arms} x2={cx + half} y2={arms} />
      <line x1={cx} y1={hip} x2={cx - half * 0.85} y2={top + height} />
      <line x1={cx} y1={hip} x2={cx + half * 0.85} y2={top + height} />
    </g>
  );
}

function stereo(s?: string) {
  return s?.trim() ? `«${s.trim()}»` : '';
}

function ClassShape({ node }: { node: UmlNode }) {
  const p = paletteOf(node);
  const l = classLayout(node);
  const { x, y } = node;
  const nameY = y + l.headerH - 10;
  return (
    <g>
      <rect x={x} y={y} width={l.w} height={l.h} fill={p.fill} stroke={p.stroke} strokeWidth={SW} />
      {l.stereotype && (
        <SvgText x={x + l.w / 2} y={y + 18} anchor="middle" size={12}>
          {stereo(l.stereotype)}
        </SvgText>
      )}
      <SvgText x={x + l.w / 2} y={nameY} anchor="middle" bold italic={node.isAbstract} size={NAME_SIZE}>
        {node.name}
      </SvgText>
      {l.sections.map((s, si) => (
        <g key={si}>
          <line x1={x} y1={y + s.y} x2={x + l.w} y2={y + s.y} stroke={p.stroke} strokeWidth={SW} />
          {s.lines.map((line, i) => {
            const parsed = s.kind === 'operations' ? parseOperation(line) : s.kind === 'attributes' ? parseAttribute(line) : null;
            const ty = y + s.y + 4 + (i + 1) * LINE_HEIGHT - 4;
            // Le soulignement suffit à indiquer un membre statique
            const text = parsed?.isStatic ? line.replace(/\s*\{\s*static\s*\}\s*$/i, '').trim() : line.trim();
            return (
              <g key={i}>
                <SvgText x={x + 8} y={ty} italic={parsed?.isAbstract}>
                  {text}
                </SvgText>
                {parsed?.isStatic && <Underline x={x + 8} y={ty} text={text} />}
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
}

function Box3D({ node }: { node: UmlNode }) {
  const p = paletteOf(node);
  const { x, y, w, h } = node;
  const d = 12;
  const st = stereo(node.stereotype);
  return (
    <g strokeLinejoin="round">
      <polygon points={`${x},${y + d} ${x + d},${y} ${x + w},${y} ${x + w - d},${y + d}`} fill={p.shade} stroke={p.stroke} strokeWidth={SW} />
      <polygon points={`${x + w - d},${y + d} ${x + w},${y} ${x + w},${y + h - d} ${x + w - d},${y + h}`} fill={p.shade} stroke={p.stroke} strokeWidth={SW} />
      <rect x={x} y={y + d} width={w - d} height={h - d} fill={p.cfill} stroke={p.stroke} strokeWidth={SW} />
      {st && (
        <SvgText x={x + (w - d) / 2} y={y + d + 17} anchor="middle" size={12}>
          {st}
        </SvgText>
      )}
      <SvgText x={x + (w - d) / 2} y={y + d + (st ? 33 : 20)} anchor="middle" bold>
        {node.name}
      </SvgText>
    </g>
  );
}

function DocIcon({ x, y, p }: { x: number; y: number; p: Palette }) {
  return (
    <g fill={p.fill} stroke={p.stroke} strokeWidth={1}>
      <path d={`M${x},${y} h8 l5,5 v12 h-13 z`} />
      <path d={`M${x + 8},${y} v5 h5`} fill="none" />
    </g>
  );
}

function ComponentIcon({ x, y, p }: { x: number; y: number; p: Palette }) {
  return (
    <g fill={p.fill} stroke={p.stroke} strokeWidth={1}>
      <rect x={x + 4} y={y} width={14} height={18} />
      <rect x={x} y={y + 3} width={8} height={4} />
      <rect x={x} y={y + 11} width={8} height={4} />
    </g>
  );
}

function LifelineShape({ node, info }: { node: UmlNode; info?: LifelineInfo }) {
  const p = paletteOf(node);
  const cx = node.x + node.w / 2;
  const top = info?.top ?? node.y;
  const headerH = info?.headerH ?? 40;
  const bottom = info?.bottom ?? node.y + node.h;
  const label = node.kind === 'lifeline' && node.typeName?.trim() ? `${node.name.trim()}${node.name.trim() ? ' ' : ''}: ${node.typeName.trim()}` : node.name;
  return (
    <g>
      <rect x={cx - 14} y={top + headerH} width={28} height={Math.max(0, bottom - top - headerH)} fill="transparent" data-part="body" />
      <line x1={cx} y1={top + headerH} x2={cx} y2={bottom} stroke={p.stroke} strokeWidth={1.2} strokeDasharray="6 4" />
      {node.kind === 'lifeline' ? (
        <>
          <rect x={node.x} y={top} width={node.w} height={headerH} fill={p.fill} stroke={p.stroke} strokeWidth={SW} />
          <CenteredText cx={cx} cy={top + headerH / 2} text={label} maxWidth={node.w - 8} />
        </>
      ) : (
        <>
          <StickFigure cx={cx} top={top + 2} height={48} width={36} p={p} />
          <SvgText x={cx} y={top + headerH - 6} anchor="middle">
            {label}
          </SvgText>
        </>
      )}
      {info?.activations.map((a, i) => (
        <rect
          key={i}
          x={cx - ACTIVATION_W / 2 + a.level * ACTIVATION_SHIFT}
          y={a.start}
          width={ACTIVATION_W}
          height={a.end - a.start}
          fill={p.fill}
          stroke={p.stroke}
          strokeWidth={SW}
          data-part="body"
        />
      ))}
      {info?.destroyedAt !== undefined && (
        <g stroke={p.stroke} strokeWidth={2}>
          <line x1={cx - 10} y1={info.destroyedAt - 10} x2={cx + 10} y2={info.destroyedAt + 10} />
          <line x1={cx - 10} y1={info.destroyedAt + 10} x2={cx + 10} y2={info.destroyedAt - 10} />
        </g>
      )}
    </g>
  );
}

function FragmentShape({ node }: { node: UmlNode }) {
  const p = paletteOf(node);
  const { x, y, w, h } = node;
  const op = node.operator ?? 'alt';
  const lw = Math.max(44, measureText(op, 12, true) + 20);
  const dividers = node.dividers ?? [];
  const guards = node.guards ?? [];
  const operandTops = [y, ...dividers.map((d) => y + h * d)];
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="none" stroke={p.stroke} strokeWidth={SW} style={{ pointerEvents: 'visibleStroke' }} />
      <path d={`M${x},${y} h${lw} v12 l-8,8 h${-(lw - 8)} z`} fill={p.fill} stroke={p.stroke} strokeWidth={SW} />
      <SvgText x={x + 7} y={y + 15} bold size={12}>
        {op}
      </SvgText>
      {dividers.map((d, i) => (
        <line key={i} x1={x} y1={y + h * d} x2={x + w} y2={y + h * d} stroke={p.stroke} strokeWidth={1.2} strokeDasharray="7 4" />
      ))}
      {op === 'ref' ? (
        <CenteredText cx={x + w / 2} cy={y + h / 2 + 6} text={node.name} maxWidth={w - 20} />
      ) : (
        operandTops.map((top, i) =>
          guards[i]?.trim() ? (
            <SvgText key={i} x={x + (i === 0 ? lw + 10 : 10)} y={top + (i === 0 ? 15 : 17)} size={12}>
              {`[${guards[i].trim()}]`}
            </SvgText>
          ) : null,
        )
      )}
    </g>
  );
}

interface Props {
  node: UmlNode;
  lifeline?: LifelineInfo;
}

/** Représentation graphique UML d'un élément. */
export function NodeShape({ node, lifeline }: Props) {
  const b = nodeBounds(node);
  const { x, y, w, h } = b;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const p = paletteOf(node);
  const stroke = { stroke: p.stroke, strokeWidth: SW };

  switch (node.kind) {
    case 'actor':
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill="transparent" />
          <StickFigure cx={cx} top={y} height={h - 22} width={w} p={p} />
          <SvgText x={cx} y={y + h - 4} anchor="middle">
            {node.name}
          </SvgText>
        </g>
      );
    case 'useCase':
      return (
        <g>
          <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} fill={p.fill} {...stroke} />
          <CenteredText cx={cx} cy={cy} text={node.name} maxWidth={w * 0.78} />
        </g>
      );
    case 'systemBoundary':
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill={p.cfill} {...stroke} />
          <SvgText x={cx} y={y + 22} anchor="middle" bold>
            {node.name}
          </SvgText>
        </g>
      );
    case 'note': {
      const f = 12;
      const ls = wrapText(node.text ?? '', w - 16);
      return (
        <g>
          <path d={`M${x},${y} H${x + w - f} L${x + w},${y + f} V${y + h} H${x} Z`} fill={node.fill ?? '#fffbea'} {...stroke} />
          <path d={`M${x + w - f},${y} V${y + f} H${x + w}`} fill="none" {...stroke} />
          {ls.map((l, i) => (
            <SvgText key={i} x={x + 8} y={y + 18 + i * LINE_HEIGHT} size={12}>
              {l}
            </SvgText>
          ))}
        </g>
      );
    }
    case 'initial':
      return <circle cx={cx} cy={cy} r={w / 2} fill={p.stroke} />;
    case 'activityFinal':
      return (
        <g>
          <circle cx={cx} cy={cy} r={w / 2 - 1} fill={p.fill} {...stroke} />
          <circle cx={cx} cy={cy} r={w / 2 - 6} fill={p.stroke} />
        </g>
      );
    case 'flowFinal': {
      const r = w / 2 - 1;
      const k = r * 0.7;
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill={p.fill} {...stroke} />
          <line x1={cx - k} y1={cy - k} x2={cx + k} y2={cy + k} {...stroke} />
          <line x1={cx - k} y1={cy + k} x2={cx + k} y2={cy - k} {...stroke} />
        </g>
      );
    }
    case 'action':
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} rx={Math.min(14, h / 2)} fill={p.fill} {...stroke} />
          <CenteredText cx={cx} cy={cy} text={node.name} maxWidth={w - 16} />
        </g>
      );
    case 'decision':
    case 'merge':
      return (
        <g>
          <polygon points={`${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`} fill={p.fill} {...stroke} />
          {node.name && (
            <SvgText x={x + w + 6} y={y + 4} size={12} fill={COLORS.muted}>
              {node.name}
            </SvgText>
          )}
        </g>
      );
    case 'fork':
    case 'join':
      return <rect x={x} y={y} width={w} height={h} rx={1.5} fill={p.stroke} />;
    case 'objectNode':
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill={p.fill} {...stroke} />
          <CenteredText cx={cx} cy={cy} text={node.name} maxWidth={w - 12} />
        </g>
      );
    case 'sendSignal':
      return (
        <g>
          <polygon points={`${x},${y} ${x + w - 16},${y} ${x + w},${cy} ${x + w - 16},${y + h} ${x},${y + h}`} fill={p.fill} {...stroke} />
          <CenteredText cx={cx - 8} cy={cy} text={node.name} maxWidth={w - 28} />
        </g>
      );
    case 'acceptEvent':
      return (
        <g>
          <polygon points={`${x},${y} ${x + w},${y} ${x + w},${y + h} ${x},${y + h} ${x + 16},${cy}`} fill={p.fill} {...stroke} />
          <CenteredText cx={cx + 8} cy={cy} text={node.name} maxWidth={w - 28} />
        </g>
      );
    case 'partition':
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill={p.cfill} {...stroke} />
          <line x1={x} y1={y + 30} x2={x + w} y2={y + 30} {...stroke} />
          <SvgText x={cx} y={y + 20} anchor="middle" bold>
            {node.name}
          </SvgText>
        </g>
      );
    case 'lifeline':
    case 'actorLifeline':
      return <LifelineShape node={node} info={lifeline} />;
    case 'fragment':
      return <FragmentShape node={node} />;
    case 'class':
    case 'interface':
    case 'enumeration':
      return <ClassShape node={node} />;
    case 'package': {
      const tabW = Math.max(70, measureText(node.name, FONT_SIZE, true) + 20);
      return (
        <g>
          <rect x={x} y={y} width={tabW} height={22} fill={p.shade} {...stroke} />
          <rect x={x} y={y + 22} width={w} height={h - 22} fill={p.cfill} {...stroke} />
          <SvgText x={x + 10} y={y + 16} bold>
            {node.name}
          </SvgText>
        </g>
      );
    }
    case 'node':
    case 'device':
    case 'executionEnvironment':
      return <Box3D node={node} />;
    case 'artifact':
    case 'deploymentSpec':
    case 'component': {
      const st = node.kind === 'component' ? stereo(node.stereotype || 'component') : stereo(node.stereotype);
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} fill={p.fill} {...stroke} />
          {node.kind === 'component' ? <ComponentIcon x={x + w - 24} y={y + 6} p={p} /> : <DocIcon x={x + w - 20} y={y + 6} p={p} />}
          <SvgText x={cx} y={cy - (st ? 1 : -5)} anchor="middle" size={12}>
            {st}
          </SvgText>
          <SvgText x={cx} y={cy + (st ? 15 : 5)} anchor="middle" bold>
            {node.name}
          </SvgText>
        </g>
      );
    }
  }
}
