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

export interface AutoRibbonOptions {
  baseWidth?: number;
  sunlitMinFactor?: number;
  shadowMaxFactor?: number;
  wobble?: number;
  seed?: number;
  samplesPerSeg?: number;
}

const fmt = (n: number): string => (Number.isFinite(n) ? (+n.toFixed(2)).toString() : '0');
const SUN_DIR_X = -0.65;
const SUN_DIR_Y = -0.76;
const DEDUPE_EPS = 1e-3;
const SVG_TOKEN_RE = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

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

function buildRibbonCore(
  pts: readonly Vec2[],
  widths: readonly number[],
  opts: Pick<RibbonOptions, 'closed' | 'startCap' | 'endCap' | 'seed' | 'wobble'>
): string {
  const rawN = pts.length;
  if (rawN < 2) return '';
  const closed = Boolean(opts.closed);
  const startCap = opts.startCap ?? 0.5;
  const endCap = opts.endCap ?? 0.5;
  const wobble = opts.wobble ?? 0;

  // For closed contours where pts[last] duplicates pts[0], drop the duplicate end vertex
  // while still counting the closing segment length in arc-length parameterization.
  const hasDupClose = closed && rawN > 2 && Math.hypot(pts[rawN - 1][0] - pts[0][0], pts[rawN - 1][1] - pts[0][1]) < DEDUPE_EPS;
  const n = hasDupClose ? rawN - 1 : rawN;
  if (closed ? n < 3 : n < 2) return '';

  const hasWobble = wobble > 0;
  const rand = hasWobble ? seededRng(opts.seed ?? 1) : null;
  const p1 = rand ? rand() * Math.PI * 2 : 0;
  const p2 = rand ? rand() * Math.PI * 2 : 0;

  const dists: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < n; i++) {
    totalLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    dists.push(totalLen);
  }
  if (closed) {
    totalLen += Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]);
  }
  if (totalLen <= 1e-6) return '';
  const invLen = 1 / totalLen;

  const left: Vec2[] = [];
  const right: Vec2[] = [];
  let lastNx = 0;
  let lastNy = -1;

  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? (closed ? pts[n - 1] : pts[0]) : pts[i - 1];
    const next = i === n - 1 ? (closed ? pts[0] : pts[n - 1]) : pts[i + 1];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    let mag = Math.hypot(tx, ty);
    if (mag < 1e-6) {
      // Hairpin / coincident fallback: try outgoing then incoming edge.
      tx = next[0] - pts[i][0];
      ty = next[1] - pts[i][1];
      mag = Math.hypot(tx, ty);
      if (mag < 1e-6) {
        tx = pts[i][0] - prev[0];
        ty = pts[i][1] - prev[1];
        mag = Math.hypot(tx, ty);
      }
    }
    const nx = mag >= 1e-6 ? -ty / mag : lastNx;
    const ny = mag >= 1e-6 ? tx / mag : lastNy;
    lastNx = nx;
    lastNy = ny;

    const u = dists[i] * invLen;
    const baseHalf = Math.max(0.06, widths[i] * 0.5);
    const disp = hasWobble
      ? (Math.sin(u * Math.PI * 4 + p1) * 0.65 + Math.sin(u * Math.PI * 8 + p2) * 0.35) * wobble
      : 0;
    const cx = pts[i][0] + nx * disp;
    const cy = pts[i][1] + ny * disp;
    left.push([cx + nx * baseHalf, cy + ny * baseHalf]);
    right.push([cx - nx * baseHalf, cy - ny * baseHalf]);
  }

  let d = `M ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  for (let i = 1; i < n; i++) d += ` L ${fmt(left[i][0])} ${fmt(left[i][1])}`;

  if (closed) {
    d += ` Z M ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
    for (let i = n - 2; i >= 0; i--) d += ` L ${fmt(right[i][0])} ${fmt(right[i][1])}`;
    return `${d} Z`;
  }

  const p0 = pts[0], p1Pt = pts[1], sMag = Math.hypot(p1Pt[0] - p0[0], p1Pt[1] - p0[1]) || 1;
  const startHalf = Math.max(0.06, widths[0] * 0.5);
  const startMidX = (left[0][0] + right[0][0]) * 0.5;
  const startMidY = (left[0][1] + right[0][1]) * 0.5;

  const pN = pts[n - 1], pNm1 = pts[n - 2], eMag = Math.hypot(pN[0] - pNm1[0], pN[1] - pNm1[1]) || 1;
  const endHalf = Math.max(0.06, widths[n - 1] * 0.5);
  const endMidX = (left[n - 1][0] + right[n - 1][0]) * 0.5;
  const endMidY = (left[n - 1][1] + right[n - 1][1]) * 0.5;

  if (endCap > 0.05 && endHalf > 0.15) {
    d += ` Q ${fmt(endMidX + ((pN[0] - pNm1[0]) / eMag) * endHalf * endCap)} ${fmt(endMidY + ((pN[1] - pNm1[1]) / eMag) * endHalf * endCap)} ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
  } else {
    d += ` L ${fmt(right[n - 1][0])} ${fmt(right[n - 1][1])}`;
  }
  for (let i = n - 2; i >= 0; i--) d += ` L ${fmt(right[i][0])} ${fmt(right[i][1])}`;
  if (startCap > 0.05 && startHalf > 0.15) {
    d += ` Q ${fmt(startMidX - ((p1Pt[0] - p0[0]) / sMag) * startHalf * startCap)} ${fmt(startMidY - ((p1Pt[1] - p0[1]) / sMag) * startHalf * startCap)} ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  }
  return `${d} Z`;
}

export function buildRibbonFromSamples(
  pts: readonly Vec2[],
  widthFn: WidthProfileFn,
  opts: Pick<RibbonOptions, 'closed' | 'startCap' | 'endCap' | 'seed' | 'wobble'> = {}
): string {
  const n = pts.length;
  if (n < 2) return '';
  const closed = Boolean(opts.closed);
  const hasDupClose = closed && n > 2 && Math.hypot(pts[n - 1][0] - pts[0][0], pts[n - 1][1] - pts[0][1]) < DEDUPE_EPS;
  const ringLen = hasDupClose ? n - 1 : n;

  const dists: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < ringLen; i++) {
    totalLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    dists.push(totalLen);
  }
  if (closed) {
    totalLen += Math.hypot(pts[0][0] - pts[ringLen - 1][0], pts[0][1] - pts[ringLen - 1][1]);
  }
  const invLen = totalLen > 1e-6 ? 1 / totalLen : 1;
  const widths: number[] = new Array(ringLen);
  for (let i = 0; i < ringLen; i++) {
    widths[i] = widthFn(dists[i] * invLen);
  }
  return buildRibbonCore(hasDupClose ? pts.slice(0, ringLen) : pts, widths, opts);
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

/* -------------------------------------------------------------------------- */
/* Calligraphic SVG Path Auto-Ribbon Compiler & Boiling Contour Pair          */
/* -------------------------------------------------------------------------- */

interface SampledSubpath {
  pts: Vec2[];
  closed: boolean;
}

const isCmdToken = (tok: string): boolean => tok.length === 1 && ((tok >= 'A' && tok <= 'Z') || (tok >= 'a' && tok <= 'z'));

function pushDedup(pts: Vec2[], x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const len = pts.length;
  if (len === 0 || Math.hypot(x - pts[len - 1][0], y - pts[len - 1][1]) >= DEDUPE_EPS) {
    pts.push([x, y]);
  }
}

function sampleLineSeg(pts: Vec2[], x0: number, y0: number, x1: number, y1: number, maxSteps: number): void {
  const segLen = Math.hypot(x1 - x0, y1 - y0);
  if (segLen < DEDUPE_EPS) return;
  const steps = Math.max(1, Math.min(maxSteps, Math.ceil(segLen / 6)));
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    pushDedup(pts, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
  }
}

function sampleQuadSeg(pts: Vec2[], x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, steps: number): void {
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const mt = 1 - t;
    pushDedup(pts, mt * mt * x0 + 2 * mt * t * cx + t * t * x1, mt * mt * y0 + 2 * mt * t * cy + t * t * y1);
  }
}

function sampleCubicSeg(
  pts: Vec2[],
  x0: number, y0: number, cx1: number, cy1: number, cx2: number, cy2: number, x1: number, y1: number,
  steps: number
): void {
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    pushDedup(
      pts,
      mt2 * mt * x0 + 3 * mt2 * t * cx1 + 3 * mt * t2 * cx2 + t2 * t * x1,
      mt2 * mt * y0 + 3 * mt2 * t * cy1 + 3 * mt * t2 * cy2 + t2 * t * y1
    );
  }
}

function sampleSvgSingleSubpath(d: string, samplesPerSeg: number): SampledSubpath | null {
  if (!d) return null;
  const tokens = d.match(SVG_TOKEN_RE);
  if (!tokens || tokens.length === 0) return null;
  if (tokens[0] !== 'M' && tokens[0] !== 'm') return null;

  const steps = Math.max(2, Math.round(samplesPerSeg));
  const pts: Vec2[] = [];
  let idx = 0;
  let curX = 0, curY = 0;
  let startX = 0, startY = 0;
  let lastCubicCx2 = 0, lastCubicCy2 = 0;
  let lastQuadCx = 0, lastQuadCy = 0;
  let prevCmd = '';
  let seenMove = false;
  let closed = false;

  const readNum = (): number | null => {
    if (idx >= tokens.length || isCmdToken(tokens[idx])) return null;
    const v = Number(tokens[idx++]);
    return Number.isFinite(v) ? v : null;
  };
  const hasMoreNums = (): boolean => idx < tokens.length && !isCmdToken(tokens[idx]);

  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (!isCmdToken(tok)) return null;
    idx++;

    // Reject multi-subpath contours (a second M/m or anything trailing after Z/z).
    if (closed) return null;
    if (tok === 'A' || tok === 'a') return null;

    switch (tok) {
      case 'M':
      case 'm': {
        if (seenMove) return null;
        seenMove = true;
        const x = readNum(), y = readNum();
        if (x === null || y === null) return null;
        curX = tok === 'm' ? curX + x : x;
        curY = tok === 'm' ? curY + y : y;
        startX = curX;
        startY = curY;
        pushDedup(pts, curX, curY);
        prevCmd = tok;
        while (hasMoreNums()) {
          const lx = readNum(), ly = readNum();
          if (lx === null || ly === null) return null;
          const nx = tok === 'm' ? curX + lx : lx;
          const ny = tok === 'm' ? curY + ly : ly;
          sampleLineSeg(pts, curX, curY, nx, ny, steps);
          curX = nx;
          curY = ny;
          prevCmd = tok === 'm' ? 'l' : 'L';
        }
        break;
      }
      case 'L':
      case 'l': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const x = readNum(), y = readNum();
          if (x === null || y === null) return null;
          const nx = tok === 'l' ? curX + x : x;
          const ny = tok === 'l' ? curY + y : y;
          sampleLineSeg(pts, curX, curY, nx, ny, steps);
          curX = nx;
          curY = ny;
          prevCmd = tok;
        }
        break;
      }
      case 'H':
      case 'h': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const x = readNum();
          if (x === null) return null;
          const nx = tok === 'h' ? curX + x : x;
          sampleLineSeg(pts, curX, curY, nx, curY, steps);
          curX = nx;
          prevCmd = tok;
        }
        break;
      }
      case 'V':
      case 'v': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const y = readNum();
          if (y === null) return null;
          const ny = tok === 'v' ? curY + y : y;
          sampleLineSeg(pts, curX, curY, curX, ny, steps);
          curY = ny;
          prevCmd = tok;
        }
        break;
      }
      case 'C':
      case 'c': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const x1 = readNum(), y1 = readNum(), x2 = readNum(), y2 = readNum(), x = readNum(), y = readNum();
          if (x1 === null || y1 === null || x2 === null || y2 === null || x === null || y === null) return null;
          const rel = tok === 'c';
          const cx1 = rel ? curX + x1 : x1, cy1 = rel ? curY + y1 : y1;
          const cx2 = rel ? curX + x2 : x2, cy2 = rel ? curY + y2 : y2;
          const nx = rel ? curX + x : x, ny = rel ? curY + y : y;
          sampleCubicSeg(pts, curX, curY, cx1, cy1, cx2, cy2, nx, ny, steps);
          lastCubicCx2 = cx2;
          lastCubicCy2 = cy2;
          curX = nx;
          curY = ny;
          prevCmd = tok;
        }
        break;
      }
      case 'S':
      case 's': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const x2 = readNum(), y2 = readNum(), x = readNum(), y = readNum();
          if (x2 === null || y2 === null || x === null || y === null) return null;
          const rel = tok === 's';
          const hasPrevCubic = prevCmd === 'C' || prevCmd === 'c' || prevCmd === 'S' || prevCmd === 's';
          const cx1 = hasPrevCubic ? 2 * curX - lastCubicCx2 : curX;
          const cy1 = hasPrevCubic ? 2 * curY - lastCubicCy2 : curY;
          const cx2 = rel ? curX + x2 : x2, cy2 = rel ? curY + y2 : y2;
          const nx = rel ? curX + x : x, ny = rel ? curY + y : y;
          sampleCubicSeg(pts, curX, curY, cx1, cy1, cx2, cy2, nx, ny, steps);
          lastCubicCx2 = cx2;
          lastCubicCy2 = cy2;
          curX = nx;
          curY = ny;
          prevCmd = tok;
        }
        break;
      }
      case 'Q':
      case 'q': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const cx0 = readNum(), cy0 = readNum(), x = readNum(), y = readNum();
          if (cx0 === null || cy0 === null || x === null || y === null) return null;
          const rel = tok === 'q';
          const cx = rel ? curX + cx0 : cx0, cy = rel ? curY + cy0 : cy0;
          const nx = rel ? curX + x : x, ny = rel ? curY + y : y;
          sampleQuadSeg(pts, curX, curY, cx, cy, nx, ny, steps);
          lastQuadCx = cx;
          lastQuadCy = cy;
          curX = nx;
          curY = ny;
          prevCmd = tok;
        }
        break;
      }
      case 'T':
      case 't': {
        if (!hasMoreNums()) return null;
        while (hasMoreNums()) {
          const x = readNum(), y = readNum();
          if (x === null || y === null) return null;
          const rel = tok === 't';
          const hasPrevQuad = prevCmd === 'Q' || prevCmd === 'q' || prevCmd === 'T' || prevCmd === 't';
          const cx = hasPrevQuad ? 2 * curX - lastQuadCx : curX;
          const cy = hasPrevQuad ? 2 * curY - lastQuadCy : curY;
          const nx = rel ? curX + x : x, ny = rel ? curY + y : y;
          sampleQuadSeg(pts, curX, curY, cx, cy, nx, ny, steps);
          lastQuadCx = cx;
          lastQuadCy = cy;
          curX = nx;
          curY = ny;
          prevCmd = tok;
        }
        break;
      }
      case 'Z':
      case 'z': {
        closed = true;
        sampleLineSeg(pts, curX, curY, startX, startY, steps);
        curX = startX;
        curY = startY;
        prevCmd = tok;
        break;
      }
      default:
        return null;
    }
  }

  // Dedupe closing vertex cleanly for closed contours.
  if (closed) {
    while (pts.length > 1 && Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) < DEDUPE_EPS) {
      pts.pop();
    }
    if (pts.length < 3) return null;
  } else if (pts.length < 2) {
    return null;
  }

  return { pts, closed };
}

function computeSunlitRibbonFromSubpath(
  sub: SampledSubpath,
  baseWidth: number,
  sunlitMinFactor: number,
  shadowMaxFactor: number,
  wobble: number,
  seed: number
): string | null {
  const { pts, closed } = sub;
  const n = pts.length;
  if (closed ? n < 3 : n < 2) return null;

  // Determine outward normal sign via signed polygon area (works for both CW/CCW closed paths and curved open arcs).
  let signedArea2 = 0;
  for (let i = 0; i < n; i++) {
    const next = pts[(i + 1) % n];
    signedArea2 += pts[i][0] * next[1] - next[0] * pts[i][1];
  }
  let outSign = 1;
  if (Math.abs(signedArea2) >= 1e-2) {
    outSign = signedArea2 > 0 ? 1 : -1;
  } else {
    // Near-collinear open stroke: point outward away from viewBox center (50, 50).
    const dx = pts[n - 1][0] - pts[0][0];
    const dy = pts[n - 1][1] - pts[0][1];
    const mx = (pts[0][0] + pts[n - 1][0]) * 0.5 - 50;
    const my = (pts[0][1] + pts[n - 1][1]) * 0.5 - 50;
    outSign = dy * mx - dx * my >= 0 ? 1 : -1;
  }

  const widths: number[] = new Array(n);
  let lastNx = 0;
  let lastNy = -1;
  const factorSpan = shadowMaxFactor - sunlitMinFactor;

  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? (closed ? pts[n - 1] : pts[0]) : pts[i - 1];
    const next = i === n - 1 ? (closed ? pts[0] : pts[n - 1]) : pts[i + 1];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    let mag = Math.hypot(tx, ty);
    if (mag < 1e-6) {
      tx = next[0] - pts[i][0];
      ty = next[1] - pts[i][1];
      mag = Math.hypot(tx, ty);
    }
    const outNx = mag >= 1e-6 ? (outSign * ty) / mag : lastNx;
    const outNy = mag >= 1e-6 ? (-outSign * tx) / mag : lastNy;
    lastNx = outNx;
    lastNy = outNy;

    const sunDot = Math.max(-1, Math.min(1, outNx * SUN_DIR_X + outNy * SUN_DIR_Y));
    const shadowT = (1 - sunDot) * 0.5; // 0 = upper-left sunlit edge (thinner), 1 = lower-right shadow edge (thicker)
    widths[i] = Math.max(0.2, baseWidth * (sunlitMinFactor + factorSpan * shadowT));
  }

  const out = buildRibbonCore(pts, widths, { closed, startCap: 0.55, endCap: 0.55, seed, wobble });
  return out || null;
}

export function svgPathToTaperedRibbon(d: string, opts: AutoRibbonOptions = {}): string | null {
  const sub = sampleSvgSingleSubpath(d, opts.samplesPerSeg ?? 8);
  if (!sub) return null;
  return computeSunlitRibbonFromSubpath(
    sub,
    opts.baseWidth ?? 2.4,
    opts.sunlitMinFactor ?? 0.68,
    opts.shadowMaxFactor ?? 1.24,
    opts.wobble ?? 0.26,
    opts.seed ?? 1
  );
}

export function buildBoilRibbonPair(d: string, opts: AutoRibbonOptions = {}): readonly [string, string] | null {
  const sub = sampleSvgSingleSubpath(d, opts.samplesPerSeg ?? 8);
  if (!sub) return null;
  const baseWidth = opts.baseWidth ?? 2.4;
  const sunlitMinFactor = opts.sunlitMinFactor ?? 0.68;
  const shadowMaxFactor = opts.shadowMaxFactor ?? 1.24;
  const wobble = opts.wobble ?? 0.26;
  const seed = opts.seed ?? 1;
  const ribbonA = computeSunlitRibbonFromSubpath(sub, baseWidth, sunlitMinFactor, shadowMaxFactor, wobble, seed);
  if (!ribbonA) return null;
  const ribbonB = computeSunlitRibbonFromSubpath(sub, baseWidth, sunlitMinFactor, shadowMaxFactor, wobble, seed + 97);
  if (!ribbonB) return null;
  return [ribbonA, ribbonB] as const;
}
