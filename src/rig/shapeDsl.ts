import { MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from './mannequin';
import type {
  CosmeticColorSet, CosmeticColorSwatch, CosmeticItemDef, PawGestureId, RigFillRef, RigGradientStop, RigRadialGradient,
  RigShapeSpec, RigToneGradient,
} from './types';

/* -------------------------------------------------------------------------- */
/* Canonical Storybook Ink, Stroke Weights & TrioEvo Palette Constants        */
/* -------------------------------------------------------------------------- */

export const INK = MOCHI_INK;
export const HIGHLIGHT = MOCHI_HIGHLIGHT;
export const SW = MOCHI_STROKE.limb;
export const SW_OUTER = MOCHI_STROKE.outer;
export const SW_INNER = MOCHI_STROKE.inner;
export const TRIOEVO_ORANGE = '#DF5A00';
export const TRIOEVO_BLUE = '#007ED9';
export const TRIOEVO_PINK = '#940E65';
export const r2 = (v: number): number => Math.round(v * 100) / 100;
/** Soft matte cream dry-brush touch replacing glossy plastic specular rim highlights. */
export const MATTE_CREAM_HIGHLIGHT = '#FAF3E3';

export const tone = (
  lit: string, base: string, shadow: string, extra?: Partial<Omit<RigToneGradient, 'lit' | 'base' | 'shadow'>>
): RigToneGradient => (extra ? { lit, base, shadow, ...extra } : { lit, base, shadow });

export function radGrad(
  cx: number | string, cy: number | string, r: number | string, stops: readonly RigGradientStop[],
  fx?: number | string, fy?: number | string
): RigRadialGradient {
  return { cx, cy, r, stops, ...(fx !== undefined ? { fx } : {}), ...(fy !== undefined ? { fy } : {}) };
}

/* -------------------------------------------------------------------------- */
/* Declarative RigShapeSpec Builders                                          */
/* -------------------------------------------------------------------------- */

export type ShapeOpts = Omit<Extract<RigShapeSpec, { kind: 'path' }>, 'kind' | 'd'>;
export type GroupOpts = Omit<Extract<RigShapeSpec, { kind: 'group' }>, 'kind' | 'children'>;
export type RimOpts = Omit<Extract<RigShapeSpec, { kind: 'rim' }>, 'kind' | 'd'>;

export const path = (d: string, opts?: ShapeOpts): RigShapeSpec => (opts ? { kind: 'path', d, ...opts } : { kind: 'path', d });
export const strokePath = (d: string, stroke: RigFillRef, strokeWidth: number, opts?: Omit<ShapeOpts, 'fill' | 'stroke' | 'strokeWidth'>): RigShapeSpec =>
  opts ? { kind: 'path', d, fill: 'none', stroke, strokeWidth, ...opts } : { kind: 'path', d, fill: 'none', stroke, strokeWidth };
export const circle = (cx: number, cy: number, r: number, opts?: ShapeOpts): RigShapeSpec =>
  opts ? { kind: 'circle', cx, cy, r, ...opts } : { kind: 'circle', cx, cy, r };
export const ellipse = (cx: number, cy: number, rx: number, ry: number, opts?: ShapeOpts): RigShapeSpec =>
  opts ? { kind: 'ellipse', cx, cy, rx, ry, ...opts } : { kind: 'ellipse', cx, cy, rx, ry };
export const poly = (points: string, opts?: ShapeOpts): RigShapeSpec =>
  opts ? { kind: 'polygon', points, ...opts } : { kind: 'polygon', points };
export function line(
  x1: number, y1: number, x2: number, y2: number, stroke?: RigFillRef, strokeWidth?: number, opts?: Omit<ShapeOpts, 'stroke' | 'strokeWidth'>
): RigShapeSpec {
  const out: Extract<RigShapeSpec, { kind: 'line' }> = { kind: 'line', x1, y1, x2, y2 };
  if (stroke !== undefined) out.stroke = stroke;
  if (strokeWidth !== undefined) out.strokeWidth = strokeWidth;
  return opts ? { ...out, ...opts } : out;
}
export const rim = (d: string, opts?: RimOpts): RigShapeSpec => ({
  kind: 'rim',
  d,
  stroke: opts?.stroke ?? MATTE_CREAM_HIGHLIGHT,
  strokeWidth: r2((opts?.strokeWidth ?? 1.8) * 0.85),
  opacity: r2(Math.min(0.42, (opts?.opacity ?? 0.5) * 0.68)),
});
export function group(children: readonly RigShapeSpec[], transformOrOpts?: string | GroupOpts): RigShapeSpec {
  if (!transformOrOpts) return { kind: 'group', children };
  return typeof transformOrOpts === 'string'
    ? { kind: 'group', transform: transformOrOpts, children }
    : { kind: 'group', ...transformOrOpts, children };
}

/* -------------------------------------------------------------------------- */
/* Cosmetic Catalog, Swatches & Socket Wrappers                               */
/* -------------------------------------------------------------------------- */

export const colorSet = (primary: string, secondary: string, accent: string, stroke: string | null = INK): CosmeticColorSet =>
  stroke === null ? { primary, secondary, accent } : { primary, secondary, accent, stroke };

export const swatch = (id: string, name: string, primary: string, secondary: string, accent: string, stroke: string | null = INK): CosmeticColorSwatch => ({
  id, name, colors: colorSet(primary, secondary, accent, stroke),
});

export type CosmeticSpecInput = Omit<CosmeticItemDef, 'free' | 'defaultColors'> & { defaultColors?: CosmeticColorSet };

export function defineCosmetic(spec: CosmeticSpecInput): CosmeticItemDef {
  const defaultColors = spec.defaultColors ?? spec.swatches?.[0]?.colors;
  if (!defaultColors) throw new Error(`Cosmetic ${spec.id} requires defaultColors or at least one swatch`);
  return { ...spec, defaultColors, free: true };
}

export function indexById<T extends { id: string }>(items: readonly T[]): Readonly<Record<string, T>> {
  const out: Record<string, T> = {};
  for (const item of items) out[item.id] = item;
  return out;
}

/* -------------------------------------------------------------------------- */
/* Shared Mashimaro Character Plush Factories & Symmetry Helpers              */
/* -------------------------------------------------------------------------- */

export function mirrorPathX(d: string, axisX = 50): string {
  const twoAxis = axisX * 2;
  return d
    .replace(/([MLCQZ])\s*([^MLCQZ]*)/g, (_, cmd: string, args: string) => {
      if (cmd === 'Z') return 'Z';
      const nums = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
      const out: number[] = [];
      for (let i = 0; i < nums.length; i += 2) {
        out.push(+(twoAxis - nums[i]).toFixed(2));
        if (i + 1 < nums.length) out.push(nums[i + 1]);
      }
      return `${cmd} ${out.join(' ')} `;
    })
    .trim();
}

export function mirrorShapesX(shapes: readonly RigShapeSpec[], axisX = 50): readonly RigShapeSpec[] {
  const twoAxis = axisX * 2;
  const mx = (v: number) => +(twoAxis - v).toFixed(2);
  const mirrorTf = (tf?: string) =>
    tf?.replace(/rotate\(([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\)/g, (_, a: string, cx: string, cy: string) =>
      `rotate(${+(-Number(a)).toFixed(2)} ${mx(Number(cx))} ${cy})`
    );
  return shapes.map((s): RigShapeSpec => {
    const tf = 'transform' in s ? mirrorTf(s.transform) : undefined;
    const tfPatch = tf !== undefined ? { transform: tf } : {};
    switch (s.kind) {
      case 'path': return { ...s, d: mirrorPathX(s.d, axisX), ...tfPatch };
      case 'rim': return { ...s, d: mirrorPathX(s.d, axisX) };
      case 'circle': case 'ellipse': case 'star': case 'sparkle': return { ...s, cx: mx(s.cx), ...tfPatch };
      case 'line': return { ...s, x1: mx(s.x1), x2: mx(s.x2), ...tfPatch };
      case 'rect': return { ...s, x: +(twoAxis - s.x - s.width).toFixed(2), ...tfPatch };
      case 'polygon': {
        const points = s.points.trim().split(/\s+/).map((pair) => {
          const [px, py] = pair.split(',').map(Number);
          return `${mx(px)},${py}`;
        }).join(' ');
        return { ...s, points, ...tfPatch };
      }
      case 'group': return { ...s, children: mirrorShapesX(s.children, axisX), ...tfPatch };
    }
  });
}

const GESTURE_KEYS: readonly PawGestureId[] = ['wave', 'fist', 'clap', 'cheek', 'point', 'guard'];

export function buildArmParts(
  buildUpper: (side: -1 | 1) => readonly RigShapeSpec[],
  buildFore: (side: -1 | 1, gesture: PawGestureId) => readonly RigShapeSpec[]
) {
  const pawGesturesBack: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {};
  const pawGesturesFront: Partial<Record<PawGestureId, readonly RigShapeSpec[]>> = {};
  for (const g of GESTURE_KEYS) {
    pawGesturesBack[g] = buildFore(-1, g);
    pawGesturesFront[g] = buildFore(1, g);
  }
  return {
    armBack: buildUpper(-1), armFront: buildUpper(1),
    forearmBack: buildFore(-1, 'rest'), forearmFront: buildFore(1, 'rest'),
    pawGesturesBack, pawGesturesFront,
  };
}

export interface OutwardArmConfig {
  sDx: number; sy: number; eDx: number; ey: number;
  fill?: RigFillRef; gradient?: RigToneGradient;
  shoulderR?: number; elbowR?: number; arcR?: number; innerSw?: number; outerSw?: number;
  topDy?: number; botDy?: number; eTopDy?: number; eBotDy?: number;
  outerD?: (x: (d: number) => number, xe: (d: number) => number) => string;
  innerD?: (x: (d: number) => number, xe: (d: number) => number) => string;
  extra?: (x: (d: number) => number, xe: (d: number) => number) => readonly RigShapeSpec[];
}

export function buildOutwardUpperArm(side: -1 | 1, cfg: OutwardArmConfig): readonly RigShapeSpec[] {
  const sx = 50 + side * cfg.sDx, ex = 50 + side * cfg.eDx;
  const x = (dx: number) => +(sx + side * dx).toFixed(2);
  const xe = (dx: number) => +(ex + side * dx).toFixed(2);
  const y = (dy: number) => +(cfg.sy + dy).toFixed(2);
  const ye = (dy: number) => +(cfg.ey + dy).toFixed(2);
  const sr = cfg.shoulderR ?? 4.5, er = cfg.elbowR ?? 4.0, ar = cfg.arcR ?? er;
  const paint: ShapeOpts = cfg.gradient ? { gradient: cfg.gradient, stroke: 'none' } : { fill: cfg.fill ?? 'primary', stroke: 'none' };
  const body = path(
    `M ${x(-2.4)} ${y(cfg.topDy ?? -3.4)} L ${xe(1.8)} ${ye(cfg.eTopDy ?? -3.8)} A ${ar.toFixed(1)} ${ar.toFixed(1)} 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} ${ye(cfg.eBotDy ?? 3.8)} L ${x(-3.0)} ${y(cfg.botDy ?? 3.8)} Z`,
    paint
  );
  const outD = cfg.outerD ? cfg.outerD(x, xe) : `M ${x(1.6)} ${y(-3.8)} C ${x(5.0)} ${y(-2.2)}, ${xe(-0.4)} ${ye(-5.2)}, ${xe(2.0)} ${ye(-3.2)}`;
  const inD = cfg.innerD ? cfg.innerD(x, xe) : `M ${x(-1.8)} ${y(4.6)} C ${x(1.2)} ${y(6.4)}, ${xe(-3.4)} ${ye(2.8)}, ${xe(-1.8)} ${ye(3.8)}`;
  return [
    circle(sx, cfg.sy, sr, paint),
    body,
    circle(ex, cfg.ey, er, paint),
    ...(cfg.extra ? cfg.extra(x, xe) : []),
    strokePath(outD, 'stroke', cfg.outerSw ?? SW, { lineCap: 'round' }),
    strokePath(inD, 'stroke', cfg.innerSw ?? 2.1, { lineCap: 'round' }),
  ];
}

export function inkedPaw(d: string, paint: ShapeOpts, strokeWidth: number, extra?: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const out: RigShapeSpec[] = [
    path(`${d} Z`, { ...paint, stroke: 'none' }),
    strokePath(d, 'stroke', strokeWidth, { lineCap: 'round', lineJoin: 'round' }),
  ];
  if (extra) out.push(...extra);
  return out;
}
