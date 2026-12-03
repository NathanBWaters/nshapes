/**
 * Pure-Math Calligraphic Ink & Botanical Contour Generator (`src/rig/ink.ts`)
 *
 * Inspired by traditional cel-animation ribbon pens (`anidoodle/core.ts`):
 * Converts smooth cubic Bezier curves, Catmull-Rom splines, spirals, and gentle wave mouths
 * into closed variable-width calligraphic ink silhouette paths (`fill: ink, stroke: none`).
 *
 * Runs strictly at module-load / memoized geometry construction time (ZERO per-frame worklet
 * or render-loop allocations!) so every character gets hand-inked thick-to-thin storybook
 * line weight at full 60fps across Web, iOS, and Android.
 */

export type Vec2 = readonly [number, number];

/** Cubic Bezier segment `[x0, y0, cx1, cy1, cx2, cy2, x1, y1]` */
export type CubicSeg = readonly [number, number, number, number, number, number, number, number];

export type WidthProfileFn = (u: number) => number;

export interface RibbonOptions {
  /** Samples per cubic segment (default 14) */
  samplesPerSeg?: number;
  /** Close loop seamlessly (connects end back to start) */
  closed?: boolean;
  /** Round end-cap bulge factor in units of end half-width (`0` = crisp calligraphic point, `0.9` = soft round nib) */
  startCap?: number;
  endCap?: number;
  /** Deterministic micro-tremor seed for subtle hand-drawn ink warmth (omit or 0 for pure smooth) */
  seed?: number;
  /** Subtle organic normal wobble in SVG units (default 0) */
  wobble?: number;
}

function fmt(n: number): string {
  return Number.isFinite(n) ? (+n.toFixed(2)).toString() : '0';
}

/** Deterministic fast PRNG (mulberry32) for repeatable subtle hand-drawn warmth */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth hermite ease `0..1 -> 0..1` */
export function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * Calligraphic width profile: swells to `peak` in the middle, tapers smoothly to `start` & `end`.
 * Ideal for hand-inked storybook contours, arms, chin tucks, and smile waves!
 */
export function taperedWidth(
  startW: number,
  midW: number,
  endW: number,
  taperFrac = 0.24
): WidthProfileFn {
  return (u: number) => {
    if (u < taperFrac && taperFrac > 0) {
      const k = smoothstep01(u / taperFrac);
      return startW + (midW - startW) * k;
    }
    if (u > 1 - taperFrac && taperFrac > 0) {
      const k = smoothstep01((1 - u) / taperFrac);
      return endW + (midW - endW) * k;
    }
    return midW;
  };
}

/**
 * Converts an array of sampled centerline points `pts` into a closed variable-width calligraphic
 * SVG path string (`M ... L ... Z`), with optional soft round nib caps or sharp calligraphic points.
 */
export function buildRibbonFromSamples(
  pts: readonly Vec2[],
  widthFn: WidthProfileFn,
  opts: Pick<RibbonOptions, 'closed' | 'startCap' | 'endCap' | 'seed' | 'wobble'> = {}
): string {
  const n = pts.length;
  if (n < 2) return '';

  const closed = Boolean(opts.closed);
  const startCap = opts.startCap ?? 0.5;
  const endCap = opts.endCap ?? 0.5;
  const wobble = opts.wobble ?? 0;
  const rand = opts.seed ? seededRng(opts.seed) : null;

  // Cumulative arc length so width profile `u ∈ [0, 1]` follows true visual length
  const dists: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < n; i++) {
    totalLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    dists.push(totalLen);
  }
  const invLen = totalLen > 1e-6 ? 1 / totalLen : 1;

  const left: Vec2[] = [];
  const right: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? (closed ? pts[n - 2] : pts[0]) : pts[i - 1];
    const next = i === n - 1 ? (closed ? pts[1] : pts[n - 1]) : pts[i + 1];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const mag = Math.hypot(tx, ty) || 1;
    // Left normal (-ty, tx)
    const nx = -ty / mag;
    const ny = tx / mag;

    const u = dists[i] * invLen;
    const baseHalf = Math.max(0.06, widthFn(u) * 0.5);
    // Gentle low-frequency organic pressure shimmer if wobble > 0
    const jitter =
      rand && wobble > 0
        ? (Math.sin(u * Math.PI * 7.3 + rand() * 0.6) * 0.65 + (rand() - 0.5) * 0.35) * wobble
        : 0;
    const halfL = Math.max(0.05, baseHalf + jitter * 0.5);
    const halfR = Math.max(0.05, baseHalf - jitter * 0.35);

    left.push([pts[i][0] + nx * halfL, pts[i][1] + ny * halfL]);
    right.push([pts[i][0] - nx * halfR, pts[i][1] - ny * halfR]);
  }

  if (closed) {
    // Emit two subpaths (outer & inner) with opposite winding so nonzero fill paints a crisp closed ring
    let d = `M ${fmt(left[0][0])} ${fmt(left[0][1])}`;
    for (let i = 1; i < n; i++) {
      d += ` L ${fmt(left[i][0])} ${fmt(left[i][1])}`;
    }
    d += ' Z';
    d += ` M ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
    for (let i = n - 2; i >= 0; i--) {
      d += ` L ${fmt(right[i][0])} ${fmt(right[i][1])}`;
    }
    d += ' Z';
    return d;
  }

  // Open stroke: trace left edge forward -> end cap -> right edge backward -> start cap -> Z
  const p0 = pts[0];
  const p1 = pts[1];
  const sMag = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const sTx = (p1[0] - p0[0]) / sMag;
  const sTy = (p1[1] - p0[1]) / sMag;
  const startHalf = Math.max(0.06, widthFn(0) * 0.5);

  const pN = pts[n - 1];
  const pNm1 = pts[n - 2];
  const eMag = Math.hypot(pN[0] - pNm1[0], pN[1] - pNm1[1]) || 1;
  const eTx = (pN[0] - pNm1[0]) / eMag;
  const eTy = (pN[1] - pNm1[1]) / eMag;
  const endHalf = Math.max(0.06, widthFn(1) * 0.5);

  let d = `M ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  for (let i = 1; i < n; i++) {
    d += ` L ${fmt(left[i][0])} ${fmt(left[i][1])}`;
  }
  if (endCap > 0.05 && endHalf > 0.15) {
    const tipX = pN[0] + eTx * endHalf * endCap;
    const tipY = pN[1] + eTy * endHalf * endCap;
    d += ` Q ${fmt(tipX)} ${fmt(tipY)} ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
  } else {
    d += ` L ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
  }
  for (let i = n - 2; i >= 0; i--) {
    d += ` L ${fmt(right[i][0])} ${fmt(right[i][1])}`;
  }
  if (startCap > 0.05 && startHalf > 0.15) {
    const tipX = p0[0] - sTx * startHalf * startCap;
    const tipY = p0[1] - sTy * startHalf * startCap;
    d += ` Q ${fmt(tipX)} ${fmt(tipY)} ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  }
  d += ' Z';
  return d;
}

/** Sample a sequence of connected cubic Bezier segments and build a calligraphic tapered ink ribbon */
export function cubicRibbonPath(
  segments: readonly CubicSeg[],
  widthFn: WidthProfileFn,
  opts: RibbonOptions = {}
): string {
  const steps = Math.max(4, opts.samplesPerSeg ?? 14);
  const pts: Vec2[] = [];
  for (let s = 0; s < segments.length; s++) {
    const [x0, y0, cx1, cy1, cx2, cy2, x1, y1] = segments[s];
    const startIdx = s === 0 ? 0 : 1;
    for (let k = startIdx; k <= steps; k++) {
      const t = k / steps;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      const x = mt2 * mt * x0 + 3 * mt2 * t * cx1 + 3 * mt * t2 * cx2 + t2 * t * x1;
      const y = mt2 * mt * y0 + 3 * mt2 * t * cy1 + 3 * mt * t2 * cy2 + t2 * t * y1;
      pts.push([x, y]);
    }
  }
  return buildRibbonFromSamples(pts, widthFn, opts);
}

/** Sample a smooth Catmull-Rom curve through control points and build a tapered calligraphic ribbon */
export function splineRibbonPath(
  controlPts: readonly Vec2[],
  widthFn: WidthProfileFn,
  opts: RibbonOptions = {}
): string {
  const n = controlPts.length;
  if (n < 2) return '';
  const steps = Math.max(4, opts.samplesPerSeg ?? 10);
  const pts: Vec2[] = [];
  const at = (idx: number): Vec2 => controlPts[Math.max(0, Math.min(n - 1, idx))];

  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const startK = i === 0 ? 0 : 1;
    for (let k = startK; k <= steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push([x, y]);
    }
  }
  return buildRibbonFromSamples(pts, widthFn, opts);
}

/**
 * Ref #08 signature plump calligraphic hypnotic spiral eye (`fill: ink, stroke: none`).
 * Thick warm outer sweep tapering delicately into the inner eye curl!
 */
export function taperedSpiralPath(
  cx: number,
  cy: number,
  radius: number,
  dir: 1 | -1,
  outerWidth = 1.72,
  turns = 2.18
): string {
  const steps = 68;
  // Match Ref #08's friendly symmetric outer curl opening gracefully near the upper-inner brow
  const startAngle = dir === 1 ? -Math.PI * 0.55 : -Math.PI * 0.45;
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    // Slight plush radius lift so inner loops breathe cleanly without muddying together
    const rad = radius * (0.14 + 0.86 * Math.pow(u, 0.94));
    const angle = startAngle + dir * u * turns * Math.PI * 2;
    pts.push([cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad]);
  }
  return buildRibbonFromSamples(
    pts,
    (u) => {
      // Gentle nib swell: delicate inner tip -> crisp Ref #08 outer sweep -> soft rounded outer tail
      const core = 0.62 + 0.38 * smoothstep01(u / 0.65);
      const tipFade = u > 0.9 ? 1 - 0.32 * smoothstep01((u - 0.9) / 0.1) : 1;
      return outerWidth * core * tipFade;
    },
    { startCap: 0.75, endCap: 0.85 }
  );
}

/**
 * Ref #08 signature delicate calligraphic salamander `~` smile wave (`fill: ink, stroke: none`).
 * Swells gently across the cozy center crest and tapers gracefully to upturned corners!
 */
export function taperedWaveMouthPath(
  mx: number,
  my: number,
  scale = 1,
  midWidth = 1.56
): string {
  // Wider, softer Ref #08 smiling salamander wave with gently upturned outer corners!
  const segs: CubicSeg[] = [
    [
      mx - 8.4 * scale,
      my - 0.85 * scale,
      mx - 5.8 * scale,
      my + 1.55 * scale,
      mx - 2.6 * scale,
      my + 0.1 * scale,
      mx,
      my - 0.05 * scale,
    ],
    [
      mx,
      my - 0.05 * scale,
      mx + 2.6 * scale,
      my + 0.1 * scale,
      mx + 5.8 * scale,
      my + 1.55 * scale,
      mx + 8.4 * scale,
      my - 0.85 * scale,
    ],
  ];
  return cubicRibbonPath(segs, taperedWidth(0.55, midWidth, 0.55, 0.24), {
    samplesPerSeg: 18,
    startCap: 0.85,
    endCap: 0.85,
  });
}
