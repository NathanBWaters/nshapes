import React from 'react';
import {
  Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop, Svg,
} from 'react-native-svg';
import { COLORS } from '@/utils/colors';

export const STROKE = COLORS.slateCharcoal;
export const SILHOUETTE_INK = COLORS.deepOnyx;

export interface OverheadShadeDefsProps { id?: string; highlightOpacity?: number; shadowOpacity?: number }
export function OverheadShadeDefs({ id = 'trioevo-overhead-shade', highlightOpacity = 0.22, shadowOpacity = 0.18 }: OverheadShadeDefsProps) {
  return (
    <Defs>
      <LinearGradient id={id} x1="0.14" y1="0.06" x2="0.86" y2="0.94">
        <Stop offset="0" stopColor="#FFFDF5" stopOpacity={highlightOpacity} />
        <Stop offset="0.46" stopColor="#FFFDF5" stopOpacity={0} />
        <Stop offset="0.62" stopColor="#1E293B" stopOpacity={0} />
        <Stop offset="1" stopColor="#1E293B" stopOpacity={shadowOpacity} />
      </LinearGradient>
    </Defs>
  );
}

export interface TwoToneGradientProps { id: string; lit: string; base: string; shadow: string }
export interface StorybookTone extends TwoToneGradientProps { midOffset?: number }
export interface StorybookGradientProps extends StorybookTone { x1?: string; y1?: string; x2?: string; y2?: string }

export function StorybookGradient({ id, lit, base, shadow, midOffset = 0.52, x1 = '0.15', y1 = '0.05', x2 = '0.85', y2 = '0.95' }: StorybookGradientProps) {
  return (
    <LinearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      <Stop offset="0" stopColor={lit} stopOpacity={1} />
      <Stop offset={String(midOffset)} stopColor={base} stopOpacity={1} />
      <Stop offset="1" stopColor={shadow} stopOpacity={1} />
    </LinearGradient>
  );
}

export const TwoToneGradient = (props: TwoToneGradientProps) => <StorybookGradient {...props} />;
export const StorybookToneDefs = ({ tones }: { tones: readonly StorybookTone[] }) => (
  <Defs>{tones.map((t) => <StorybookGradient key={t.id} {...t} />)}</Defs>
);

export interface SunlitRimStrokeProps { d: string; stroke?: string; strokeWidth?: number; opacity?: number }
export function SunlitRimStroke({ d, stroke = '#FFFDF5', strokeWidth = 2.4, opacity = 0.55 }: SunlitRimStrokeProps) {
  return <Path d={d} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={opacity} />;
}

const SKIP_SILHOUETTE = new Set([
  'Defs', 'LinearGradient', 'RadialGradient', 'Stop', 'ClipPath',
  'OverheadShadeDefs', 'TwoToneGradient', 'StorybookGradient', 'StorybookToneDefs', 'SunlitRimStroke',
]);
const SHADABLE = new Set(['Path', 'Ellipse', 'Circle', 'Polygon', 'Rect']);
const isOpaque = (v: unknown): v is string => typeof v === 'string' && v !== 'none' && v !== 'transparent';
const typeName = (t: unknown) =>
  typeof t === 'string' ? t : typeof t === 'function' ? ((t as { displayName?: string; name?: string }).displayName || t.name || '') : '';

export function toSilhouetteTree(node: React.ReactNode): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;
    const p = child.props as Record<string, unknown>;
    if (SKIP_SILHOUETTE.has(typeName(child.type)) || (typeof p.opacity === 'number' && p.opacity < 0.45)) return null;
    const next: Record<string, unknown> = {};
    if (isOpaque(p.fill)) next.fill = SILHOUETTE_INK;
    if (isOpaque(p.stroke)) next.stroke = SILHOUETTE_INK;
    if (typeof p.opacity === 'number') next.opacity = 1;
    return p.children !== undefined
      ? React.cloneElement(child, next, toSilhouetteTree(p.children as React.ReactNode))
      : React.cloneElement(child, next);
  });
}

export function applyOverheadLightingTree(node: React.ReactNode, gradId: string, isBoss = false): React.ReactNode {
  return React.Children.map(node, (child, idx) => {
    if (!React.isValidElement(child)) return child;
    const p = child.props as Record<string, unknown>;
    const name = typeName(child.type);
    if (name === 'G' || child.type === React.Fragment) {
      return p.children !== undefined
        ? React.cloneElement(child, {}, applyOverheadLightingTree(p.children as React.ReactNode, gradId, isBoss))
        : child;
    }
    const sw = typeof p.strokeWidth === 'number' ? p.strokeWidth : 0;
    const el = child as React.ReactElement<Record<string, unknown>>;
    if (SHADABLE.has(name) && isOpaque(p.fill) && !p.fill.startsWith('url(') && isOpaque(p.stroke) && sw >= 2.6) {
      return (
        <G key={`lit-${idx}`}>
          {isBoss ? React.cloneElement(el, { strokeWidth: Math.max(3.6, sw) }) : el}
          {React.cloneElement(el, { key: `shade-${idx}`, fill: `url(#${gradId})`, stroke: 'none', strokeWidth: 0 })}
        </G>
      );
    }
    return isBoss && sw > 0 && sw < 2.6 ? React.cloneElement(el, { strokeWidth: Math.min(2.2, sw) }) : child;
  });
}

export function Sparkle4({ cx, cy, r, fill = COLORS.actionYellow, strokeWidth = 1.4 }: { cx: number; cy: number; r: number; fill?: string; strokeWidth?: number }) {
  return (
    <Path
      d={`M ${cx} ${cy - r} Q ${cx} ${cy} ${cx + r} ${cy} Q ${cx} ${cy} ${cx} ${cy + r} Q ${cx} ${cy} ${cx - r} ${cy} Q ${cx} ${cy} ${cx} ${cy - r} Z`}
      fill={fill} stroke={STROKE} strokeWidth={strokeWidth} strokeLinejoin="round"
    />
  );
}

export function StarBurst({ cx, cy, outer, inner, tips = 5, fill = COLORS.actionYellow, strokeWidth = 1.6 }: { cx: number; cy: number; outer: number; inner: number; tips?: number; fill?: string; strokeWidth?: number }) {
  const pts = Array.from({ length: tips * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / tips;
    const d = i % 2 === 0 ? outer : inner;
    return `${(cx + Math.cos(a) * d).toFixed(1)},${(cy + Math.sin(a) * d).toFixed(1)}`;
  });
  return <Polygon points={pts.join(' ')} fill={fill} stroke={STROKE} strokeWidth={strokeWidth} strokeLinejoin="round" />;
}

export interface SvgAttrs {
  stroke?: string; outerStroke?: string; strokeWidth?: number;
  strokeLinecap?: 'round' | 'butt' | 'square'; strokeLinejoin?: 'round' | 'miter' | 'bevel';
  strokeDasharray?: string; strokeOpacity?: number; opacity?: number;
  fillOpacity?: number; transform?: string; fill?: string;
}

export type SvgNode =
  | readonly ['p', string, string?, number?, SvgAttrs?]
  | readonly ['op', string, string, number, number, SvgAttrs?]
  | readonly ['pg', string, string?, number?, SvgAttrs?]
  | readonly ['opg', string, string, number, number, SvgAttrs?]
  | readonly ['c', number, number, number, string?, number?, SvgAttrs?]
  | readonly ['oc', number, number, number, string, number, number, SvgAttrs?]
  | readonly ['e', number, number, number, number, string?, number?, SvgAttrs?]
  | readonly ['oe', number, number, number, number, string, number, number, SvgAttrs?]
  | readonly ['r', number, number, number, number, string?, number?, number?, SvgAttrs?]
  | readonly ['l', number, number, number, number, string?, number?, SvgAttrs?]
  | readonly ['ol', number, number, number, number, string, number, number, SvgAttrs?]
  | readonly ['g', SvgAttrs, readonly SvgNode[]]
  | readonly ['sp', number, number, number, string?, number?];

const isSvgEl = (c: unknown) => typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);
export const HAS_SVG_PRIMITIVES = {
  svg: isSvgEl(Svg) && isSvgEl(Path), circle: isSvgEl(Circle), ellipse: isSvgEl(Ellipse),
  rect: isSvgEl(Rect), line: isSvgEl(Line), polygon: isSvgEl(Polygon), g: isSvgEl(G),
};

function sp(fill: string | undefined, sw: number | undefined, ink: string, ex?: SvgAttrs, join?: 'round', cap?: 'round') {
  const rest = ex ? { ...ex } : {};
  delete rest.outerStroke;
  const f = fill !== undefined ? { fill } : {};
  if (!sw && !rest.stroke) return { ...f, ...rest };
  return {
    ...f,
    stroke: rest.stroke ?? ink,
    ...(sw !== undefined ? { strokeWidth: sw } : {}),
    ...(join && !rest.strokeLinejoin ? { strokeLinejoin: join } : {}),
    ...(cap && !rest.strokeLinecap ? { strokeLinecap: cap } : {}),
    ...rest,
  };
}

type AnySvg = React.ComponentType<Record<string, unknown>>;
const E = { P: Path as unknown as AnySvg, PG: Polygon as unknown as AnySvg, C: Circle as unknown as AnySvg, E: Ellipse as unknown as AnySvg, L: Line as unknown as AnySvg };

function twoStroke(El: AnySvg, geom: Record<string, unknown>, inner: string, ow: number, iw: number, ink: string, k: string, ex?: SvgAttrs, defs: Record<string, unknown> = {}) {
  const { outerStroke, strokeDasharray, ...shared } = ex ?? {};
  const base = { ...defs, ...shared };
  return (
    <React.Fragment key={k}>
      <El {...geom} {...base} stroke={outerStroke ?? ink} strokeWidth={ow} />
      <El {...geom} {...base} stroke={inner} strokeWidth={iw} {...(strokeDasharray ? { strokeDasharray } : {})} />
    </React.Fragment>
  );
}

export function renderSvgNodes(nodes: readonly SvgNode[], ink = STROKE, prefix = ''): React.ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${prefix}${i}`;
    switch (n[0]) {
      case 'p':
        return <Path key={k} d={n[1]} {...sp(n[2], n[3], ink, n[4], 'round', !n[2] || n[2] === 'none' ? 'round' : undefined)} />;
      case 'op':
        return twoStroke(E.P, { d: n[1] }, n[2], n[3], n[4], ink, k, n[5], { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' });
      case 'pg':
        return HAS_SVG_PRIMITIVES.polygon ? <Polygon key={k} points={n[1]} {...sp(n[2], n[3], ink, n[4], 'round')} /> : null;
      case 'opg':
        return HAS_SVG_PRIMITIVES.polygon ? twoStroke(E.PG, { points: n[1] }, n[2], n[3], n[4], ink, k, n[5], { fill: 'none', strokeLinejoin: 'round' }) : null;
      case 'c': {
        const [, cx, cy, r, fill, sw, ex] = n;
        const a = sp(fill, sw, ink, ex);
        return HAS_SVG_PRIMITIVES.circle ? <Circle key={k} cx={cx} cy={cy} r={r} {...a} /> : <Path key={k} d={`M ${cx} ${cy - r} A ${r} ${r} 0 1 0 ${cx + 0.01} ${cy - r} Z`} {...a} />;
      }
      case 'oc':
        return HAS_SVG_PRIMITIVES.circle ? twoStroke(E.C, { cx: n[1], cy: n[2], r: n[3] }, n[4], n[5], n[6], ink, k, n[7], { fill: 'none' }) : null;
      case 'e': {
        const [, cx, cy, rx, ry, fill, sw, ex] = n;
        const a = sp(fill, sw, ink, ex);
        return HAS_SVG_PRIMITIVES.ellipse ? <Ellipse key={k} cx={cx} cy={cy} rx={rx} ry={ry} {...a} /> : <Path key={k} d={`M ${cx} ${cy - ry} A ${rx} ${ry} 0 1 0 ${cx + 0.01} ${cy - ry} Z`} {...a} />;
      }
      case 'oe':
        return HAS_SVG_PRIMITIVES.ellipse ? twoStroke(E.E, { cx: n[1], cy: n[2], rx: n[3], ry: n[4] }, n[5], n[6], n[7], ink, k, n[8], { fill: 'none' }) : null;
      case 'r': {
        const [, x, y, w, h, fill, sw, rx, ex] = n;
        const a = sp(fill, sw, ink, ex);
        return HAS_SVG_PRIMITIVES.rect ? <Rect key={k} x={x} y={y} width={w} height={h} {...(rx !== undefined ? { rx } : {})} {...a} /> : <Path key={k} d={`M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`} {...a} />;
      }
      case 'l': {
        if (!HAS_SVG_PRIMITIVES.line) return null;
        const [, x1, y1, x2, y2, stroke, sw, ex] = n;
        const a = sw !== undefined || stroke !== undefined ? { stroke: stroke ?? ink, ...(sw !== undefined ? { strokeWidth: sw } : {}), strokeLinecap: ex?.strokeLinecap ?? 'round', ...ex } : ex;
        return <Line key={k} x1={x1} y1={y1} x2={x2} y2={y2} {...a} />;
      }
      case 'ol':
        return HAS_SVG_PRIMITIVES.line ? twoStroke(E.L, { x1: n[1], y1: n[2], x2: n[3], y2: n[4] }, n[5], n[6], n[7], ink, k, n[8], { strokeLinecap: 'round' }) : null;
      case 'g':
        return HAS_SVG_PRIMITIVES.g ? <G key={k} {...n[1]}>{renderSvgNodes(n[2], ink, `${k}-`)}</G> : null;
      case 'sp':
        return <Sparkle4 key={k} cx={n[1]} cy={n[2]} r={n[3]} fill={n[4]} strokeWidth={n[5]} />;
    }
  });
}

export const renderSvg100 = (nodes: readonly SvgNode[], ink = STROKE): React.ReactElement => (
  <Svg width="100%" height="100%" viewBox="0 0 100 100">{renderSvgNodes(nodes, ink)}</Svg>
);
