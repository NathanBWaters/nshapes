/**
 * Pure-Math Calligraphic Ink & Botanical Contour Generator (`src/rig/ink.ts`).
 * Converts cubic Beziers, Catmull-Rom splines, spirals, and wave mouths into closed variable-width ink paths.
 */

export type Vec2 = readonly [number, number];
export type CubicSeg = readonly [number, number, number, number, number, number, number, number];
export type WidthProfileFn = (u: number) => number;

export interface RibbonOptions {
  samplesPerSeg?: number;
  closed?: boolean;
  startCap?: number;
  endCap?: number;
  seed?: number;
  wobble?: number;
}

const fmt = (n: number): string => (Number.isFinite(n) ? (+n.toFixed(2)).toString() : '0');

export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

export function taperedWidth(startW: number, midW: number, endW: number, taperFrac = 0.24): WidthProfileFn {
  return (u: number) => {
    if (taperFrac > 0 && u < taperFrac) return startW + (midW - startW) * smoothstep01(u / taperFrac);
    if (taperFrac > 0 && u > 1 - taperFrac) return endW + (midW - endW) * smoothstep01((1 - u) / taperFrac);
    return midW;
  };
}

export function buildRibbonFromSamples(
  pts: readonly Vec2[],
  widthFn: WidthProfileFn,
  opts: Pick<RibbonOptions, 'closed' | 'startCap' | 'endCap' | 'seed' | 'wobble'> = {}
): string {
  const n = pts.length;
  if (n < 2) return '';
  const closed = Boolean(opts.closed);
  const startCap = opts.startCap ?? 0.5, endCap = opts.endCap ?? 0.5, wobble = opts.wobble ?? 0;
  const rand = opts.seed ? seededRng(opts.seed) : null;

  const dists: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < n; i++) {
    totalLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    dists.push(totalLen);
  }
  const invLen = totalLen > 1e-6 ? 1 / totalLen : 1;

  const left: Vec2[] = [], right: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? (closed ? pts[n - 2] : pts[0]) : pts[i - 1];
    const next = i === n - 1 ? (closed ? pts[1] : pts[n - 1]) : pts[i + 1];
    const tx = next[0] - prev[0], ty = next[1] - prev[1];
    const mag = Math.hypot(tx, ty) || 1;
    const nx = -ty / mag, ny = tx / mag;
    const u = dists[i] * invLen;
    const baseHalf = Math.max(0.06, widthFn(u) * 0.5);
    const jitter = rand && wobble > 0 ? (Math.sin(u * Math.PI * 7.3 + rand() * 0.6) * 0.65 + (rand() - 0.5) * 0.35) * wobble : 0;
    const halfL = Math.max(0.05, baseHalf + jitter * 0.5);
    const halfR = Math.max(0.05, baseHalf - jitter * 0.35);
    left.push([pts[i][0] + nx * halfL, pts[i][1] + ny * halfL]);
    right.push([pts[i][0] - nx * halfR, pts[i][1] - ny * halfR]);
  }

  let d = `M ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  for (let i = 1; i < n; i++) d += ` L ${fmt(left[i][0])} ${fmt(left[i][1])}`;

  if (closed) {
    d += ` Z M ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
    for (let i = n - 2; i >= 0; i--) d += ` L ${fmt(right[i][0])} ${fmt(right[i][1])}`;
    return `${d} Z`;
  }

  const p0 = pts[0], p1 = pts[1], sMag = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const startHalf = Math.max(0.06, widthFn(0) * 0.5);
  const pN = pts[n - 1], pNm1 = pts[n - 2], eMag = Math.hypot(pN[0] - pNm1[0], pN[1] - pNm1[1]) || 1;
  const endHalf = Math.max(0.06, widthFn(1) * 0.5);

  if (endCap > 0.05 && endHalf > 0.15) {
    d += ` Q ${fmt(pN[0] + ((pN[0] - pNm1[0]) / eMag) * endHalf * endCap)} ${fmt(pN[1] + ((pN[1] - pNm1[1]) / eMag) * endHalf * endCap)} ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
  } else {
    d += ` L ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
  }
  for (let i = n - 2; i >= 0; i--) d += ` L ${fmt(right[i][0])} ${fmt(right[i][1])}`;
  if (startCap > 0.05 && startHalf > 0.15) {
    d += ` Q ${fmt(p0[0] - ((p1[0] - p0[0]) / sMag) * startHalf * startCap)} ${fmt(p0[1] - ((p1[1] - p0[1]) / sMag) * startHalf * startCap)} ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  }
  return `${d} Z`;
}

export function cubicRibbonPath(segments: readonly CubicSeg[], widthFn: WidthProfileFn, opts: RibbonOptions = {}): string {
  const steps = Math.max(4, opts.samplesPerSeg ?? 14);
  const pts: Vec2[] = [];
  for (let s = 0; s < segments.length; s++) {
    const [x0, y0, cx1, cy1, cx2, cy2, x1, y1] = segments[s];
    for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
      const t = k / steps, mt = 1 - t, mt2 = mt * mt, t2 = t * t;
      pts.push([
        mt2 * mt * x0 + 3 * mt2 * t * cx1 + 3 * mt * t2 * cx2 + t2 * t * x1,
        mt2 * mt * y0 + 3 * mt2 * t * cy1 + 3 * mt * t2 * cy2 + t2 * t * y1,
      ]);
    }
  }
  return buildRibbonFromSamples(pts, widthFn, opts);
}

export function splineRibbonPath(controlPts: readonly Vec2[], widthFn: WidthProfileFn, opts: RibbonOptions = {}): string {
  const n = controlPts.length;
  if (n < 2) return '';
  const steps = Math.max(4, opts.samplesPerSeg ?? 10);
  const pts: Vec2[] = [];
  const at = (idx: number): Vec2 => controlPts[Math.max(0, Math.min(n - 1, idx))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      pts.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return buildRibbonFromSamples(pts, widthFn, opts);
}

export function taperedSpiralPath(cx: number, cy: number, radius: number, dir: 1 | -1, outerWidth = 1.72, turns = 2.18): string {
  const steps = 68;
  const startAngle = dir === 1 ? -Math.PI * 0.55 : -Math.PI * 0.45;
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const rad = radius * (0.14 + 0.86 * Math.pow(u, 0.94));
    const angle = startAngle + dir * u * turns * Math.PI * 2;
    pts.push([cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad]);
  }
  return buildRibbonFromSamples(
    pts,
    (u) => outerWidth * (0.62 + 0.38 * smoothstep01(u / 0.65)) * (u > 0.9 ? 1 - 0.32 * smoothstep01((u - 0.9) / 0.1) : 1),
    { startCap: 0.75, endCap: 0.85 }
  );
}

export function taperedWaveMouthPath(mx: number, my: number, scale = 1, midWidth = 1.56): string {
  const segs: CubicSeg[] = [
    [mx - 8.4 * scale, my - 0.85 * scale, mx - 5.8 * scale, my + 1.55 * scale, mx - 2.6 * scale, my + 0.1 * scale, mx, my - 0.05 * scale],
    [mx, my - 0.05 * scale, mx + 2.6 * scale, my + 0.1 * scale, mx + 5.8 * scale, my + 1.55 * scale, mx + 8.4 * scale, my - 0.85 * scale],
  ];
  return cubicRibbonPath(segs, taperedWidth(0.55, midWidth, 0.55, 0.24), { samplesPerSeg: 18, startCap: 0.85, endCap: 0.85 });
}
