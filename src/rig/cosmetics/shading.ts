import {
  computeCapeFit,
  computeEyewearFit,
  computeHatFit,
  computeNeckFit,
  computeOutfitFit,
  computePropFit,
  EyewearFitMetrics,
  MOCHI_HIGHLIGHT,
  MOCHI_INK,
  MOCHI_STROKE,
} from '../mannequin';
import {
  CharacterSockets,
  Point2D,
  RigRadialGradient,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

export const INK = MOCHI_INK;
export const HIGHLIGHT = MOCHI_HIGHLIGHT;
export const SW = MOCHI_STROKE.limb;
export const SW_INNER = MOCHI_STROKE.inner;
export const SW_FINE = MOCHI_STROKE.delicate;

/** Shared plump front-facing pear torso contour (`x=28..72, y=56.5..86`). */
export const PEAR_TORSO_PATH =
  'M 33.5 57.5 Q 50 60.2 66.5 57.5 C 72.5 64.5, 73.6 77.0, 68.5 84.5 Q 50 88.2 31.5 84.5 C 26.4 77.0, 27.5 64.5, 33.5 57.5 Z';

/** Canonical NShapes storybook-harmonized Tri-Pattern colors. */
export const NSHAPES_ORANGE = '#DF5A00';
export const NSHAPES_BLUE = '#007ED9';
export const NSHAPES_PINK = '#940E65';

export function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixHex(hex: string, target: [number, number, number], ratio: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb[0] + (target[0] - rgb[0]) * ratio);
  const g = Math.round(rgb[1] + (target[1] - rgb[1]) * ratio);
  const b = Math.round(rgb[2] + (target[2] - rgb[2]) * ratio);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Soft warm-vintage cel gradient: sunlit cream lift -> base -> warm espresso shadow. */
export function makeTone(base: string, lift = 0.16, shade = 0.22): RigToneGradient {
  return {
    lit: mixHex(base, [255, 251, 242], lift),
    base,
    shadow: mixHex(base, [35, 26, 22], shade),
  };
}

/** Soft painterly radial highlight/glow gradient for orbs, gems, lenses & domes. */
export function makePlushOrb(base: string, lift = 0.3, shade = 0.22): RigRadialGradient {
  return {
    cx: 0.36,
    cy: 0.32,
    r: 0.68,
    fx: 0.28,
    fy: 0.24,
    stops: [
      { offset: 0, color: mixHex(base, [255, 251, 242], lift) },
      { offset: 0.56, color: base },
      { offset: 1, color: mixHex(base, [35, 26, 22], shade) },
    ],
  };
}

export function darken(hex: string, ratio = 0.26): string {
  return mixHex(hex, [35, 26, 22], ratio);
}

export function lighten(hex: string, ratio = 0.22): string {
  return mixHex(hex, [255, 251, 242], ratio);
}

/** Soft warm espresso cast-shadow sliver so cosmetics sit physically ON the fur. */
export function castShadow(d: string, opacity = 0.2): RigShapeSpec {
  return {
    kind: 'path',
    d,
    fill: MOCHI_INK,
    opacity,
    skipInSilhouette: true,
  };
}

/* -------------------------------------------------------------------------- */
/* Socket Group Helpers                                                       */
/* -------------------------------------------------------------------------- */

export function hatLocalToWorld(sockets: CharacterSockets, lx: number, ly: number): Point2D {
  const fit = computeHatFit(sockets.hat);
  const sx = lx * fit.scaleX;
  const sy = ly * fit.scaleY;
  const rad = (fit.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: r2(fit.x + sx * c - sy * s),
    y: r2(fit.y + sx * s + sy * c),
  };
}

export function hatGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[],
  yOffset = 1.8
): readonly RigShapeSpec[] {
  const fit = computeHatFit(sockets.hat);
  if (Math.abs(yOffset) < 0.01) {
    return [{ kind: 'group', transform: fit.transform, children }];
  }
  return [
    {
      kind: 'group',
      transform: fit.transform,
      children: [{ kind: 'group', transform: `translate(0 ${yOffset})`, children }],
    },
  ];
}

export function eyeGroup(
  fit: EyewearFitMetrics,
  children: readonly RigShapeSpec[],
  yOffset = 1.9
): readonly RigShapeSpec[] {
  const shift = Math.abs(yOffset) > 0.01 ? `translate(0 ${yOffset})` : '';
  const transform = [shift, fit.rotateTransform].filter(Boolean).join(' ') || undefined;
  return [{ kind: 'group', transform, children }];
}

export function lensShadow(
  cx: number,
  cy: number,
  rx: number,
  ry = 1.15,
  opacity = 0.16
): RigShapeSpec {
  return {
    kind: 'ellipse',
    cx: r2(cx),
    cy: r2(cy),
    rx: r2(rx),
    ry: r2(ry),
    fill: INK,
    opacity,
    skipInSilhouette: true,
  };
}

export function symmetricTempleArms(
  fit: EyewearFitMetrics,
  strokeColor: string,
  width = 2.0,
  outlineInk?: string
): readonly RigShapeSpec[] {
  const y0 = fit.templeY;
  const lx0 = fit.templeStartX;
  const lx1 = r2(Math.max(fit.templeEndX + 5.2, lx0 - 2.4));
  const lBendX = r2(Math.max(lx1, lx0 - 1.2));
  const dLeft = `M ${lx0} ${y0} L ${lBendX} ${r2(y0 - 0.2)} Q ${lx1} ${r2(y0 - 0.2)} ${lx1} ${r2(y0 + 1.6)}`;

  const rx0 = fit.rightTempleStartX;
  const rx1 = r2(Math.min(fit.rightTempleEndX - 5.2, rx0 + 2.4));
  const rBendX = r2(Math.min(rx1, rx0 + 1.2));
  const dRight = `M ${rx0} ${y0} L ${rBendX} ${r2(y0 - 0.2)} Q ${rx1} ${r2(y0 - 0.2)} ${rx1} ${r2(y0 + 1.6)}`;

  if (outlineInk && outlineInk !== strokeColor) {
    return [
      { kind: 'path', d: dLeft, fill: 'none', stroke: outlineInk, strokeWidth: r2(width + 1.4) },
      { kind: 'path', d: dLeft, fill: 'none', stroke: strokeColor, strokeWidth: width },
      { kind: 'path', d: dRight, fill: 'none', stroke: outlineInk, strokeWidth: r2(width + 1.4) },
      { kind: 'path', d: dRight, fill: 'none', stroke: strokeColor, strokeWidth: width },
    ];
  }
  return [
    { kind: 'path', d: dLeft, fill: 'none', stroke: strokeColor, strokeWidth: width },
    { kind: 'path', d: dRight, fill: 'none', stroke: strokeColor, strokeWidth: width },
  ];
}

export function buildLensGlintLayer(
  fit: EyewearFitMetrics,
  glintColor: string,
  includeLeft = true
): readonly RigShapeSpec[] {
  const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
  const hw = lw * 0.28;
  const hh = lh * 0.34;
  const makePair = (cx: number, cy: number): readonly RigShapeSpec[] => [
    {
      kind: 'line',
      x1: r2(cx - hw * 0.65),
      y1: r2(cy + hh * 0.72),
      x2: r2(cx + hw * 0.25),
      y2: r2(cy - hh * 0.72),
      stroke: glintColor,
      strokeWidth: 1.8,
      opacity: 0.76,
      skipInSilhouette: true,
    },
    {
      kind: 'line',
      x1: r2(cx - hw * 0.05),
      y1: r2(cy + hh * 0.62),
      x2: r2(cx + hw * 0.62),
      y2: r2(cy - hh * 0.52),
      stroke: glintColor,
      strokeWidth: 0.95,
      opacity: 0.48,
      skipInSilhouette: true,
    },
  ];
  return eyeGroup(fit, [
    ...(includeLeft ? makePair(lc.x, lc.y) : []),
    ...makePair(rc.x, rc.y),
  ]);
}

export function neckGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[]
): readonly RigShapeSpec[] {
  const fit = computeNeckFit(sockets.neck);
  return [{ kind: 'group', transform: fit.transform, children }];
}

export function torsoGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[]
): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.torsoTransform, children }];
}

export function outfitNeckGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[]
): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.neckTransform, children }];
}

export interface MochiSleeveOptions {
  baseColor: string;
  cuffColor: string;
  accentColor?: string;
  stroke?: string;
  pauldron?: boolean;
  stripe?: boolean;
  flared?: boolean;
}

export function makeMochiSleeve(
  sockets: CharacterSockets,
  side: -1 | 1,
  opts: MochiSleeveOptions
): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  const ink = opts.stroke ?? INK;
  const sScale = Math.min(1.22, Math.max(0.92, fit.scaleX));
  const sx = r2(side < 0 ? fit.leftX + 5.4 * sScale : fit.rightX - 5.4 * sScale);
  const sy = r2(fit.topY + 5.8);
  const flare = opts.flared ? 1.4 : 0;

  const outX = r2(sx + side * (5.6 + flare) * sScale);
  const inX = r2(sx - side * 3.7 * sScale);
  const botOutX = r2(sx + side * (5.0 + flare) * sScale);
  const botInX = r2(sx - side * (2.6 + flare * 0.4) * sScale);
  const topY = r2(sy - 3.6);
  const botY = r2(sy + 6.4);

  const shapes: RigShapeSpec[] = [
    castShadow(
      `M ${botInX} ${r2(botY + 0.6)} Q ${r2(sx + side * 1.2)} ${r2(botY + 3.4)} ${botOutX} ${r2(botY + 1.2)} Q ${r2(sx + side * 1.2)} ${r2(botY + 2.2)} ${botInX} ${r2(botY + 0.6)} Z`,
      0.18
    ),
    {
      kind: 'path',
      d: `M ${inX} ${r2(topY + 1.0)} Q ${r2(sx + side * 1.4)} ${topY} ${outX} ${r2(sy + 0.4)} Q ${r2(outX + side * 0.6)} ${r2(sy + 3.8)} ${botOutX} ${botY} Q ${r2(sx + side * 1.2)} ${r2(botY + 1.4)} ${botInX} ${r2(botY - 0.6)} Z`,
      gradient: makeTone(opts.baseColor),
      stroke: ink,
      strokeWidth: 2.1,
    },
    {
      kind: 'path',
      d: `M ${botInX} ${r2(botY - 1.6)} Q ${r2(sx + side * 1.2)} ${r2(botY + 0.2)} ${botOutX} ${r2(botY - 1.0)} L ${botOutX} ${r2(botY + 1.2)} Q ${r2(sx + side * 1.2)} ${r2(botY + 2.4)} ${botInX} ${r2(botY + 0.6)} Z`,
      gradient: makeTone(opts.cuffColor),
      stroke: ink,
      strokeWidth: SW_INNER,
    },
  ];

  if (opts.stripe && opts.accentColor) {
    shapes.push({
      kind: 'path',
      d: `M ${r2(inX + side * 0.4)} ${r2(sy + 1.6)} Q ${r2(sx + side * 1.2)} ${r2(sy + 2.8)} ${r2(outX - side * 0.2)} ${r2(sy + 2.0)}`,
      fill: 'none',
      stroke: opts.accentColor,
      strokeWidth: 1.9,
      skipInSilhouette: true,
    });
  }

  if (opts.pauldron) {
    shapes.push({
      kind: 'ellipse',
      cx: r2(sx + side * 1.6),
      cy: r2(sy - 1.4),
      rx: r2(5.0 * sScale),
      ry: 3.6,
      gradient: makeTone(opts.cuffColor, 0.24, 0.24),
      stroke: ink,
      strokeWidth: 2.0,
    });
  }

  return shapes;
}

export function capeGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[]
): readonly RigShapeSpec[] {
  const fit = computeCapeFit(sockets.back, sockets.torso);
  return [{ kind: 'group', transform: fit.transform, children }];
}

export function neckClaspGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[]
): readonly RigShapeSpec[] {
  const fit = computeNeckFit(sockets.neck);
  return [{ kind: 'group', transform: fit.transform, children }];
}

export function propGroup(
  sockets: CharacterSockets,
  children: readonly RigShapeSpec[]
): readonly RigShapeSpec[] {
  const fit = computePropFit(sockets.handR);
  return [{ kind: 'group', transform: fit.transform, children }];
}

/* -------------------------------------------------------------------------- */
/* Reusable NShapes Mini-Motifs (Circle, Triangle, Bolt & Mini Card)          */
/* -------------------------------------------------------------------------- */

export function triShapeTriangle(
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ink = INK,
  strokeWidth = 1.1
): RigShapeSpec {
  const top = `${r2(cx)},${r2(cy - r)}`;
  const br = `${r2(cx + r * 0.92)},${r2(cy + r * 0.78)}`;
  const bl = `${r2(cx - r * 0.92)},${r2(cy + r * 0.78)}`;
  return {
    kind: 'polygon',
    points: `${top} ${br} ${bl}`,
    fill,
    stroke: ink,
    strokeWidth,
  };
}

export function triShapeBolt(
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ink = INK,
  strokeWidth = 1.05
): RigShapeSpec {
  const d =
    `M ${r2(cx + r * 0.15)} ${r2(cy - r)} ` +
    `L ${r2(cx - r * 0.65)} ${r2(cy + r * 0.08)} ` +
    `L ${r2(cx + r * 0.02)} ${r2(cy + r * 0.08)} ` +
    `L ${r2(cx - r * 0.25)} ${r2(cy + r)} ` +
    `L ${r2(cx + r * 0.68)} ${r2(cy - r * 0.12)} ` +
    `L ${r2(cx + r * 0.02)} ${r2(cy - r * 0.12)} Z`;
  return {
    kind: 'path',
    d,
    fill,
    stroke: ink,
    strokeWidth,
  };
}

/** Re-export computeEyewearFit for eyewear modules */
export { computeEyewearFit };
