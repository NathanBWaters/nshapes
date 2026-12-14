/**
 * Zero-allocation cut-paper vector shape catalog (48 weapon shapes + torn card shards = 49).
 *
 * Shared single source of truth for:
 * 1. WebGL2 4-channel RGBA paper material atlas baking (`isMaskPass = true`)
 * 2. Canvas2D HiDPI pre-rendered colored sprite-stamp caching
 * 3. Jest / headless vector fallback rendering
 *
 * Every shape is centered at `(0, 0)` and strictly bounded within `[-1.85r, +1.85r]`
 * so baking at `r = 26` inside `128×128` atlas tiles leaves >16px bilinear safety gutter.
 * Drop shadows are NOT baked here — the engine renders world-space overhead warm-sepia
 * lifted shadows in Pass 1 so lamp direction stays consistent as paper flips and tumbles.
 */
import type { ParticleShape } from './types';

export const BASE_PARTICLE_SHAPES: readonly ParticleShape[] = [
  'shard', 'spark', 'ember', 'smoke', 'coin', 'confetti', 'snowflake', 'lightning-seg',
  'heart', 'clover', 'star4', 'prism-tri', 'gear', 'sand', 'thorn', 'tar-blob',
  'chain-link', 'eye-glint', 'note', 'card-suit', 'feather', 'petal', 'bubble', 'rune',
] as const;

export const NEW_WEAPON_PARTICLE_SHAPES: readonly ParticleShape[] = [
  'origami-dart', 'star8', 'crescent', 'ribbon-curl', 'stamp-ticket', 'crown-chip',
  'key-bit', 'flame-tongue', 'bolt-chevron', 'puzzle-tab', 'mask-half', 'tag-pennant',
  'ice-crystal', 'rust-flake', 'seed-pod', 'pebble-chip', 'shield-chip', 'broken-heart',
  'soul-wisp', 'lens-ring', 'hourglass-chip', 'wave-arc', 'web-knot', 'spark-fuse',
] as const;

/** All 48 weapon shapes (24 original + 24 bespoke cutouts). */
export const ALL_WEAPON_PARTICLE_SHAPES: readonly ParticleShape[] = [
  ...BASE_PARTICLE_SHAPES,
  ...NEW_WEAPON_PARTICLE_SHAPES,
] as const;

/** All 49 particle geometries (48 weapon shapes + flying torn card shards). */
export const ALL_ATLAS_PARTICLE_SHAPES: readonly ParticleShape[] = [
  ...ALL_WEAPON_PARTICLE_SHAPES,
  'card-shard',
] as const;

export const PARTICLE_SHAPE_COUNT = ALL_ATLAS_PARTICLE_SHAPES.length; // 49
export const CARD_SHARD_SHAPE_ID = PARTICLE_SHAPE_COUNT - 1; // 48

export const PARTICLE_SHAPE_ID: Readonly<Record<ParticleShape, number>> = (() => {
  const map = {} as Record<ParticleShape, number>;
  for (let i = 0; i < ALL_ATLAS_PARTICLE_SHAPES.length; i++) {
    map[ALL_ATLAS_PARTICLE_SHAPES[i]] = i;
  }
  return map;
})();

export const SHAPE_BY_ID: readonly ParticleShape[] = ALL_ATLAS_PARTICLE_SHAPES;

/** Number of visual variants baked into the sprite atlas for each shapeId. */
export const SHAPE_VARIANT_COUNT: Uint8Array = (() => {
  const arr = new Uint8Array(PARTICLE_SHAPE_COUNT);
  arr.fill(1);
  arr[PARTICLE_SHAPE_ID.confetti] = 2;
  arr[PARTICLE_SHAPE_ID['card-suit']] = 2;
  arr[PARTICLE_SHAPE_ID.rune] = 3;
  arr[PARTICLE_SHAPE_ID['card-shard']] = 5;
  return arr;
})();

/** Atlas tile start offset for each shapeId (total 57 tiles -> fits cleanly in 8×8 = 64 slots). */
export const SHAPE_ATLAS_BASE_TILE: Uint8Array = (() => {
  const arr = new Uint8Array(PARTICLE_SHAPE_COUNT);
  let cursor = 0;
  for (let i = 0; i < PARTICLE_SHAPE_COUNT; i++) {
    arr[i] = cursor;
    cursor += SHAPE_VARIANT_COUNT[i];
  }
  return arr;
})();

export const ATLAS_TOTAL_TILES = (() => {
  let sum = 0;
  for (let i = 0; i < PARTICLE_SHAPE_COUNT; i++) sum += SHAPE_VARIANT_COUNT[i];
  return sum;
})(); // 57

export const ATLAS_GRID_COLS = 8;
export const ATLAS_GRID_ROWS = 8;
export const ATLAS_TILE_PX = 128;
export const ATLAS_TEX_PX = ATLAS_GRID_COLS * ATLAS_TILE_PX; // 1024
/** Canonical shape radius baked inside each 128×128 tile (half-cell 64px = 2.46r -> zero clipping). */
export const ATLAS_BASE_R = 26;
/** Half-quad world multiplier matching `ATLAS_TILE_PX / (2 * ATLAS_BASE_R)`. */
export const ATLAS_QUAD_HALF_MULT = (ATLAS_TILE_PX * 0.5) / ATLAS_BASE_R;

export const getAtlasTileIndex = (shapeId: number, variant: number): number => {
  const safeId = shapeId >= 0 && shapeId < PARTICLE_SHAPE_COUNT ? shapeId : 0;
  const vCount = SHAPE_VARIANT_COUNT[safeId];
  const v = vCount > 1 ? ((variant % vCount) + vCount) % vCount : 0;
  return SHAPE_ATLAS_BASE_TILE[safeId] + v;
};

// ─── Static Normalized Polygon Tables (zero per-call allocations) ───────────

const POLY_SHARD = [-0.9, -0.25, 0, -1.15, 0.95, -0.1, 0.45, 0.95, -0.65, 0.6];
const POLY_SHARD_BEVEL = [0, -0.78, 0.48, -0.08, -0.14, 0.18];
const POLY_EMBER_OUT = [0, -1.18, 0.82, 0.1, 0, 0.94, -0.82, 0.1];
const POLY_EMBER_HALF = [-0.82, 0.1, 0.82, 0.1, 0, 0.94];
const POLY_EMBER_IN = [0, -0.68, 0.48, 0.1, 0, 0.58, -0.48, 0.1];
const POLY_CONF_TRI = [0, -1.15, 1.05, 0.72, -0.95, 0.45];
const POLY_CONF_DIA = [0, -1.05, 1.05, 0, 0, 1.05, -1.05, 0];
const POLY_CONF_HALF = [-1.05, 0, 1.05, 0, 0, 1.05];
const POLY_CONF_IN = [0, -0.56, 0.56, 0, 0, 0.56, -0.56, 0];
const POLY_PRISM_OUT = [0, -1, 0.92, 0.72, -0.92, 0.72];
const POLY_PRISM_IN = [0, -0.45, 0.3, 0.34, -0.3, 0.34];
const POLY_SAND = [0, -0.85, 0.7, 0, 0, 0.85, -0.7, 0];
const POLY_RUNE = [0, -1.12, 0.86, 0, 0, 1.12, -0.86, 0];
const POLY_LIGHTNING = [-1.2, -0.55, -0.2, -0.1, -0.45, 0.25, 0.45, -0.18, 0.2, 0.2, 1.2, 0.6];
const POLY_CARD0 = [-1, -1, 0.88, -1, 1, 0.24, -0.52, 1, -1, 0.78];
const POLY_CARD0_PIP = [-0.56, -0.56, 0.42, -0.56, 0.42, -0.14, -0.56, -0.14];
const POLY_CARD1 = [-1, -1, 0.85, -1, 1, -0.35, 0.56, 0, 0.92, 0.46, 0.28, 0.94, -0.18, 0.58, -0.72, 1, -1, 0.62];
const POLY_CARD1_PIP = [-0.2, -0.56, 0.24, -0.14, -0.2, 0.28, -0.64, -0.14];
const POLY_CARD2 = [-1, -1, 1, -1, 0.92, 1, -0.94, 1];
const POLY_CARD3 = [-1, -1, 1, -1, 0.96, 0.35, 0.44, 0.88, 0, 0.42, -0.48, 0.94, -1, 0.38];
const POLY_CARD3_SOOT = [-0.96, 0.02, 0.96, -0.06, 0.96, 0.35, 0.44, 0.88, 0, 0.42, -0.48, 0.94, -1, 0.38];
const POLY_CARD3_GLOW = [-0.96, 0.02, 0.96, -0.06, 0.96, 0.14, -0.96, 0.18];
const POLY_CARD3_SEAM = [0.92, 0.34, 0.44, 0.86, 0, 0.42, -0.48, 0.9, -0.94, 0.38];
const POLY_CARD4 = [-1, -1, 1, -1, 1, 0.48, 0.22, 0.98, -0.36, 0.62, -1, 0.88];
const POLY_CARD4_PIP = [0, -0.42, 0.42, 0, 0, 0.42, -0.42, 0];

// New bespoke paper cutout polygons (all strictly within [-1.55r, +1.55r])
const POLY_ORIGAMI_BODY = [1.38, 0, -0.96, -0.84, -0.44, 0, -0.96, 0.84];
const POLY_ORIGAMI_WING_BOT = [1.38, 0, -0.44, 0, -0.96, 0.84];
const POLY_ORIGAMI_CREASE = [1.38, 0, -0.44, 0, -0.84, -0.24];
const POLY_CROWN = [-0.98, 0.72, -1.1, -0.48, -0.42, 0.06, 0, -0.92, 0.42, 0.06, 1.1, -0.48, 0.98, 0.72];
const POLY_CROWN_BAND = [-0.94, 0.34, 0.94, 0.34, 0.98, 0.72, -0.98, 0.72];
const POLY_BOLT_CHEVRON = [-0.74, -1.0, 0.44, -1.0, 1.14, 0, 0.44, 1.0, -0.74, 1.0, -0.06, 0];
const POLY_BOLT_MID = [-0.52, -0.78, 0.36, -0.78, 0.92, 0, 0.36, 0.78, -0.52, 0.78, 0.04, 0];
const POLY_BOLT_IN = [-0.18, -0.46, 0.24, -0.46, 0.62, 0, 0.24, 0.46, -0.18, 0.46, 0.14, 0];
const POLY_PENNANT = [-1.08, -0.68, 1.18, -0.68, 0.64, 0, 1.18, 0.68, -1.08, 0.68];
const POLY_PENNANT_STRIPE = [-0.54, -0.22, 0.82, -0.22, 0.64, 0, 0.82, 0.22, -0.54, 0.22];
const POLY_ICE_CRYSTAL = [0, -1.24, 0.76, -0.44, 0.76, 0.44, 0, 1.24, -0.76, 0.44, -0.76, -0.44];
const POLY_ICE_FACET_TOP = [0, -1.24, 0.76, -0.44, 0, 0, -0.76, -0.44];
const POLY_ICE_FACET_BOT = [0, 0, 0.76, 0.44, 0, 1.24, -0.76, 0.44];
const POLY_RUST_FLAKE = [-0.94, -0.48, -0.12, -1.04, 0.9, -0.62, 1.06, 0.18, 0.42, 0.98, -0.58, 0.84, -1.06, 0.22];
const POLY_RUST_PIT = [-0.38, -0.34, 0.38, -0.18, 0.2, 0.48, -0.46, 0.28];
const POLY_PEBBLE = [-0.92, -0.24, -0.44, -0.84, 0.56, -0.76, 0.98, -0.06, 0.64, 0.8, -0.5, 0.84];
const POLY_PEBBLE_TOP = [-0.44, -0.84, 0.56, -0.76, 0.74, -0.16, -0.48, -0.2];
const POLY_PEBBLE_BOT = [-0.92, -0.24, -0.48, -0.2, 0.74, -0.16, 0.64, 0.8, -0.5, 0.84];
const POLY_SHIELD_OUT = [-0.96, -1.0, 0.96, -1.0, 0.96, 0.1, 0, 1.22, -0.96, 0.1];
const POLY_SHIELD = [-0.78, -0.82, 0.78, -0.82, 0.78, 0.04, 0, 0.98, -0.78, 0.04];
const POLY_SHIELD_HALF = [0, -0.82, 0.78, -0.82, 0.78, 0.04, 0, 0.98];
const POLY_HOURGLASS_TOP = [-0.78, -0.98, 0.78, -0.98, 0.1, -0.04, -0.1, -0.04];
const POLY_HOURGLASS_BOT = [-0.1, 0.04, 0.1, 0.04, 0.78, 0.98, -0.78, 0.98];
const POLY_STAMP_TICKET = [-1.08, -0.74, 1.08, -0.74, 1.08, -0.26, 0.82, 0, 1.08, 0.26, 1.08, 0.74, -1.08, 0.74, -1.08, 0.26, -0.82, 0, -1.08, -0.26];
const POLY_PUZZLE_TAB = [-0.76, -0.76, -0.18, -0.76, -0.26, -1.14, 0.26, -1.14, 0.18, -0.76, 0.76, -0.76, 0.76, -0.18, 1.14, -0.26, 1.14, 0.26, 0.76, 0.18, 0.76, 0.76, -0.76, 0.76];
const POLY_KEY_SILHOUETTE = [-0.16, -0.18, 1.18, -0.18, 1.18, 0.48, 0.84, 0.48, 0.84, 0.18, 0.54, 0.18, 0.54, 0.44, 0.22, 0.44, 0.22, 0.18, -0.16, 0.18];

const SMOKE_PUFF_LOBES: readonly (readonly [number, number, number])[] = [
  [-0.42, 0.14, 0.54],
  [0.42, 0.16, 0.5],
  [0, -0.24, 0.64],
  [0, 0.24, 0.44],
];

const DEFAULT_CREAM = '#FFF8E4';
const PAPER_CARD_EDGE = 'rgba(154, 128, 93, 0.42)';

const traceFlatPoly = (
  ctx: CanvasRenderingContext2D,
  c: readonly number[],
  sx: number,
  sy: number,
  close = true,
): void => {
  ctx.beginPath();
  ctx.moveTo(c[0] * sx, c[1] * sy);
  for (let i = 2; i < c.length; i += 2) ctx.lineTo(c[i] * sx, c[i + 1] * sy);
  if (close) ctx.closePath();
};

const traceStar = (
  ctx: CanvasRenderingContext2D,
  spikes: number,
  outerR: number,
  innerR: number,
  rot = 0,
): void => {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = rot + (i * Math.PI) / spikes;
    const rad = i % 2 === 0 ? outerR : innerR;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
};

const fillDisc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
};

const traceStar4Curved = (ctx: CanvasRenderingContext2D, s: number, k: number): void => {
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.quadraticCurveTo(k, -k, s, 0);
  ctx.quadraticCurveTo(k, k, 0, s);
  ctx.quadraticCurveTo(-k, k, -s, 0);
  ctx.quadraticCurveTo(-k, -k, 0, -s);
  ctx.closePath();
};

/**
 * Draw any of the 49 cut-paper shapes centered at `(0, 0)` with crisp ink outlines
 * and layered cardstock detail.
 *
 * When `isMaskPass = true`, callers pass channel colors:
 * - `primary = '#FF0000'` (R -> particle primary fill)
 * - `core = '#00FF00'` (G -> particle core/cream fill)
 * - `secondary = '#0000FF'` (B -> particle secondary/fold/soot fill)
 * - `ink = '#000000'` (1 - R - G - B -> particle crisp dark ink outline)
 */
export function drawPaperShape(
  ctx: CanvasRenderingContext2D,
  shapeId: number,
  r: number,
  primary: string,
  secondary: string,
  core: string,
  ink: string,
  variant: number,
  isMaskPass = false,
): void {
  const inkW = Math.max(1.3, Math.min(3.4, r * 0.14));
  const cream = isMaskPass ? core : DEFAULT_CREAM;
  const foldShade = isMaskPass ? 'rgba(0, 0, 255, 0.26)' : 'rgba(182, 160, 128, 0.24)';
  const cardEdge = isMaskPass ? ink : PAPER_CARD_EDGE;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;

  switch (shapeId) {
    case 0: { // shard
      const sr = r * 0.78;
      traceFlatPoly(ctx, POLY_SHARD, sr, sr);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = cream; ctx.lineWidth = Math.max(1.2, inkW * 0.9); ctx.stroke();
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(0.9, inkW * 0.55); ctx.stroke();
      traceFlatPoly(ctx, POLY_SHARD_BEVEL, sr, sr);
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 1: { // spark
      traceStar(ctx, 4, r * 0.95, r * 0.36, 0);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      traceStar(ctx, 4, r * 0.66, r * 0.24, 0);
      ctx.fillStyle = primary; ctx.fill();
      break;
    }
    case 2: { // ember
      const er = r * 0.85;
      traceFlatPoly(ctx, POLY_EMBER_OUT, er, er);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      traceFlatPoly(ctx, POLY_EMBER_HALF, er, er);
      ctx.fillStyle = foldShade; ctx.fill();
      traceFlatPoly(ctx, POLY_EMBER_IN, er, er);
      ctx.fillStyle = primary; ctx.fill();
      break;
    }
    case 3: { // smoke (layered warm paper puff)
      const backCol = isMaskPass ? secondary : '#D9CCB4';
      const topCol = isMaskPass ? primary : '#FAF4E6';
      const edgeCol = isMaskPass ? ink : 'rgba(120, 96, 68, 0.62)';
      const sr = r * 0.95;
      ctx.fillStyle = backCol;
      ctx.strokeStyle = edgeCol;
      ctx.lineWidth = Math.max(1.1, inkW * 0.65);
      for (let i = 0; i < SMOKE_PUFF_LOBES.length; i++) {
        const l = SMOKE_PUFF_LOBES[i];
        ctx.beginPath(); ctx.arc(l[0] * sr, l[1] * sr, l[2] * sr, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = topCol;
      for (let i = 0; i < 3; i++) {
        const l = SMOKE_PUFF_LOBES[i];
        ctx.beginPath(); ctx.arc(l[0] * sr * 0.72, l[1] * sr * 0.72 - sr * 0.08, l[2] * sr * 0.74, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 4: { // coin (3D flip comes from quad scaleX)
      const rimCol = isMaskPass ? secondary : '#C98A1A';
      const faceCol = isMaskPass ? primary : '#F5C642';
      ctx.beginPath(); ctx.arc(r * 0.11, r * 0.04, r * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = rimCol; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = faceCol; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.strokeStyle = cream; ctx.lineWidth = Math.max(1.1, inkW * 0.7); ctx.stroke();
      break;
    }
    case 5: { // confetti (2 variants)
      const cr = r * 0.82;
      if ((variant & 1) === 0) {
        traceFlatPoly(ctx, POLY_CONF_TRI, cr, cr);
        ctx.fillStyle = primary; ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.7; ctx.stroke();
      } else {
        traceFlatPoly(ctx, POLY_CONF_DIA, cr, cr);
        ctx.fillStyle = cream; ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.7; ctx.stroke();
        traceFlatPoly(ctx, POLY_CONF_HALF, cr, cr);
        ctx.fillStyle = foldShade; ctx.fill();
        traceFlatPoly(ctx, POLY_CONF_IN, cr, cr);
        ctx.fillStyle = primary; ctx.fill();
      }
      break;
    }
    case 6: { // snowflake
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3;
        const ex = Math.cos(ang) * r * 1.1;
        const ey = Math.sin(ang) * r * 1.1;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey);
        ctx.strokeStyle = ink; ctx.lineWidth = inkW * 1.45; ctx.stroke();
        ctx.strokeStyle = primary; ctx.lineWidth = inkW * 0.9; ctx.stroke();
        for (let s = -1; s <= 1; s += 2) {
          const bAng = ang + s * 0.7;
          ctx.beginPath(); ctx.moveTo(ex * 0.58, ey * 0.58);
          ctx.lineTo(ex * 0.58 + Math.cos(bAng) * r * 0.36, ey * 0.58 + Math.sin(bAng) * r * 0.36);
          ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.1, inkW * 0.65); ctx.stroke();
        }
      }
      fillDisc(ctx, 0, 0, r * 0.28, core);
      break;
    }
    case 7: { // lightning-seg
      traceFlatPoly(ctx, POLY_LIGHTNING, r, r, false);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 2.1; ctx.stroke();
      ctx.strokeStyle = primary; ctx.lineWidth = inkW * 1.45; ctx.stroke();
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1, inkW * 0.65); ctx.stroke();
      break;
    }
    case 8: { // heart
      ctx.beginPath();
      ctx.moveTo(0, r * 0.92);
      ctx.bezierCurveTo(-r * 1.35, r * 0.1, -r * 1.15, -r * 1.05, 0, -r * 0.35);
      ctx.bezierCurveTo(r * 1.15, -r * 1.05, r * 1.35, r * 0.1, 0, r * 0.92);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.28, r * 0.22, r * 0.13, -0.55, 0, Math.PI * 2);
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 9: { // clover
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-r * 0.62, -r * 0.48, -r * 0.45, -r * 1.12, 0, -r * 0.85);
        ctx.bezierCurveTo(r * 0.45, -r * 1.12, r * 0.62, -r * 0.48, 0, 0);
        ctx.closePath();
        ctx.fillStyle = primary; ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.7; ctx.stroke();
        ctx.restore();
      }
      fillDisc(ctx, 0, 0, r * 0.24, core);
      break;
    }
    case 10: { // star4
      traceStar4Curved(ctx, r * 1.18, r * 0.18);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      traceStar4Curved(ctx, r * 0.9, r * 0.14);
      ctx.fillStyle = primary; ctx.fill();
      fillDisc(ctx, 0, 0, r * 0.24, core);
      break;
    }
    case 11: { // prism-tri
      const h = r * 1.1;
      traceFlatPoly(ctx, POLY_PRISM_OUT, h, h);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      traceFlatPoly(ctx, POLY_PRISM_IN, h, h);
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 12: { // gear
      traceStar(ctx, 8, r * 1.08, r * 0.74, 0);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      fillDisc(ctx, 0, 0, r * 0.34, core);
      break;
    }
    case 13: { // sand
      traceFlatPoly(ctx, POLY_SAND, r, r);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.7; ctx.stroke();
      fillDisc(ctx, r * 0.74, -r * 0.5, r * 0.24, core);
      fillDisc(ctx, -r * 0.7, r * 0.56, r * 0.2, core);
      break;
    }
    case 14: { // thorn
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, r * 0.85);
      ctx.quadraticCurveTo(-r * 0.45, -r * 0.65, r * 1.1, -r * 0.9);
      ctx.quadraticCurveTo(r * 0.15, -r * 0.05, r * 0.55, r * 0.85);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.32, r * 0.42); ctx.quadraticCurveTo(-r * 0.1, -r * 0.25, r * 0.68, -r * 0.62);
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1, inkW * 0.65); ctx.stroke();
      break;
    }
    case 15: { // tar-blob (velocity stretch applied dynamically on quad scaleX)
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.98, r * 0.74, 0, 0, Math.PI * 2);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      fillDisc(ctx, -r * 1.18, r * 0.12, r * 0.3, primary);
      ctx.beginPath(); ctx.ellipse(r * 0.2, -r * 0.26, r * 0.34, r * 0.14, -0.35, 0, Math.PI * 2);
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 16: { // chain-link
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.08, r * 0.62, 0, 0, Math.PI * 2);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 2.1; ctx.stroke();
      ctx.strokeStyle = primary; ctx.lineWidth = inkW * 1.35; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.48, -r * 0.6); ctx.lineTo(r * 0.45, -r * 0.6);
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.1, inkW * 0.65); ctx.stroke();
      break;
    }
    case 17: { // eye-glint
      ctx.beginPath();
      ctx.moveTo(-r * 1.55, 0); ctx.lineTo(0, -r * 0.24); ctx.lineTo(r * 1.55, 0); ctx.lineTo(0, r * 0.24); ctx.closePath();
      ctx.moveTo(0, -r * 1.15); ctx.lineTo(r * 0.22, 0); ctx.lineTo(0, r * 1.15); ctx.lineTo(-r * 0.22, 0); ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.65; ctx.stroke();
      fillDisc(ctx, 0, 0, r * 0.34, core);
      break;
    }
    case 18: { // note
      ctx.beginPath(); ctx.ellipse(-r * 0.28, r * 0.56, r * 0.52, r * 0.38, -0.35, 0, Math.PI * 2);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.7; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 0.18, r * 0.44); ctx.lineTo(r * 0.18, -r * 1.05);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.85, r * 0.85, -r * 0.18);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 1.45; ctx.stroke();
      ctx.strokeStyle = primary; ctx.lineWidth = inkW * 0.9; ctx.stroke();
      fillDisc(ctx, -r * 0.42, r * 0.46, r * 0.14, core);
      break;
    }
    case 19: { // card-suit (2 variants)
      if ((variant & 1) === 0) {
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.12);
        ctx.quadraticCurveTo(r * 0.45, -r * 0.35, r * 0.9, 0);
        ctx.quadraticCurveTo(r * 0.45, r * 0.35, 0, r * 1.12);
        ctx.quadraticCurveTo(-r * 0.45, r * 0.35, -r * 0.9, 0);
        ctx.quadraticCurveTo(-r * 0.45, -r * 0.35, 0, -r * 1.12);
        ctx.closePath();
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.12);
        ctx.bezierCurveTo(r * 1.12, -r * 0.15, r * 1.08, r * 0.85, r * 0.22, r * 0.55);
        ctx.lineTo(r * 0.38, r * 1.05); ctx.lineTo(-r * 0.38, r * 1.05); ctx.lineTo(-r * 0.22, r * 0.55);
        ctx.bezierCurveTo(-r * 1.08, r * 0.85, -r * 1.12, -r * 0.15, 0, -r * 1.12);
        ctx.closePath();
      }
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      fillDisc(ctx, -r * 0.18, -r * 0.24, r * 0.18, core);
      break;
    }
    case 20: { // feather
      ctx.beginPath();
      ctx.moveTo(-r * 1.15, r * 0.45);
      ctx.quadraticCurveTo(-r * 0.15, -r * 0.88, r * 1.2, -r * 0.35);
      ctx.quadraticCurveTo(r * 0.2, r * 0.65, -r * 1.15, r * 0.45);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 1.28, r * 0.5); ctx.quadraticCurveTo(0, -r * 0.1, r * 1.05, -r * 0.28);
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.2, inkW * 0.75); ctx.stroke();
      break;
    }
    case 21: { // petal
      ctx.beginPath();
      ctx.moveTo(0, r * 0.95);
      ctx.bezierCurveTo(-r * 0.95, r * 0.35, -r * 0.78, -r * 0.82, 0, -r * 1.12);
      ctx.bezierCurveTo(r * 0.78, -r * 0.82, r * 0.95, r * 0.35, 0, r * 0.95);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, r * 0.65); ctx.lineTo(0, -r * 0.65);
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1, inkW * 0.65); ctx.stroke();
      break;
    }
    case 22: { // bubble
      fillDisc(ctx, 0, 0, r, cream);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.75; ctx.stroke();
      ctx.save();
      ctx.globalAlpha = 0.55;
      fillDisc(ctx, 0, 0, r * 0.82, primary);
      ctx.restore();
      ctx.beginPath(); ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.24, r * 0.13, -0.7, 0, Math.PI * 2);
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 23: { // rune (3 variants)
      const rv = ((variant % 3) + 3) % 3;
      traceFlatPoly(ctx, POLY_RUNE, r, r);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      ctx.beginPath();
      if (rv === 0) {
        ctx.moveTo(0, -r * 0.7); ctx.lineTo(0, r * 0.7); ctx.moveTo(-r * 0.4, -r * 0.2); ctx.lineTo(r * 0.4, r * 0.2);
      } else if (rv === 1) {
        ctx.moveTo(-r * 0.38, -r * 0.34); ctx.lineTo(r * 0.38, -r * 0.34); ctx.lineTo(-r * 0.38, r * 0.34); ctx.lineTo(r * 0.38, r * 0.34);
      } else {
        ctx.moveTo(0, -r * 0.68); ctx.lineTo(r * 0.4, 0); ctx.lineTo(0, r * 0.68); ctx.moveTo(-r * 0.34, 0); ctx.lineTo(r * 0.34, 0);
      }
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.2, inkW * 0.85); ctx.stroke();
      break;
    }

    // ─── 24 Bespoke New Paper-Cutout Shapes (die-cut cream edges + fold depth) ──

    case 24: { // origami-dart (folded paper airplane with center crease)
      traceFlatPoly(ctx, POLY_ORIGAMI_BODY, r, r);
      ctx.fillStyle = cream; ctx.fill();
      traceFlatPoly(ctx, POLY_ORIGAMI_WING_BOT, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_ORIGAMI_CREASE, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      traceFlatPoly(ctx, POLY_ORIGAMI_BODY, r, r);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.44, 0); ctx.lineTo(r * 1.38, 0);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.0, inkW * 0.55); ctx.stroke();
      break;
    }
    case 25: { // star8 (8-point sunburst paper badge)
      traceStar(ctx, 8, r * 1.18, r * 0.56, 0);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.78; ctx.stroke();
      traceStar(ctx, 8, r * 0.86, r * 0.38, Math.PI / 8);
      ctx.fillStyle = primary; ctx.fill();
      fillDisc(ctx, 0, 0, r * 0.26, core);
      break;
    }
    case 26: { // crescent (die-cut cream-rimmed moon blade)
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.12, -Math.PI * 0.74, Math.PI * 0.74, false);
      ctx.quadraticCurveTo(r * 0.28, 0, Math.cos(-Math.PI * 0.74) * r * 1.12, Math.sin(-Math.PI * 0.74) * r * 1.12);
      ctx.closePath();
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.04, 0, r * 0.9, -Math.PI * 0.66, Math.PI * 0.66, false);
      ctx.quadraticCurveTo(r * 0.36, 0, r * 0.04 + Math.cos(-Math.PI * 0.66) * r * 0.9, Math.sin(-Math.PI * 0.66) * r * 0.9);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      break;
    }
    case 27: { // ribbon-curl (S-shaped folded paper streamer with cream underside)
      ctx.beginPath();
      ctx.moveTo(-r * 1.28, -r * 0.34);
      ctx.bezierCurveTo(-r * 0.45, -r * 1.16, r * 0.45, r * 0.66, r * 1.28, -r * 0.24);
      ctx.lineTo(r * 1.14, r * 0.34);
      ctx.bezierCurveTo(r * 0.36, r * 1.14, -r * 0.46, -r * 0.56, -r * 1.2, r * 0.24);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      // Cream paper fold-back along the inner belly twist
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, -r * 0.36);
      ctx.bezierCurveTo(-r * 0.05, -r * 0.12, r * 0.18, r * 0.42, r * 0.58, r * 0.36);
      ctx.bezierCurveTo(r * 0.24, r * 0.66, -r * 0.14, r * 0.18, -r * 0.45, -r * 0.36);
      ctx.closePath();
      ctx.fillStyle = cream; ctx.fill();
      break;
    }
    case 28: { // stamp-ticket (perforated cream postage/wanted stub)
      traceFlatPoly(ctx, POLY_STAMP_TICKET, r, r);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      ctx.fillStyle = primary;
      ctx.fillRect(-r * 0.66, -r * 0.46, r * 1.32, r * 0.92);
      ctx.strokeStyle = secondary; ctx.lineWidth = Math.max(1.0, inkW * 0.5);
      ctx.strokeRect(-r * 0.52, -r * 0.32, r * 1.04, r * 0.64);
      fillDisc(ctx, 0, 0, r * 0.22, core);
      break;
    }
    case 29: { // crown-chip (royal paper crown with jeweled spikes)
      traceFlatPoly(ctx, POLY_CROWN, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_CROWN_BAND, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      traceFlatPoly(ctx, POLY_CROWN, r, r);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      fillDisc(ctx, 0, r * 0.14, r * 0.18, core);
      fillDisc(ctx, 0, -r * 0.88, r * 0.15, cream);
      fillDisc(ctx, -r * 1.04, -r * 0.46, r * 0.13, cream);
      fillDisc(ctx, r * 1.04, -r * 0.46, r * 0.13, cream);
      break;
    }
    case 30: { // key-bit (unified die-cut skeleton key with hollow bow)
      // Draw shaft + bow fill first, then crisp outer ink silhouette so zero seam shows
      traceFlatPoly(ctx, POLY_KEY_SILHOUETTE, r, r);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.56, 0, r * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      // Cream bow cutout + metallic gleam
      fillDisc(ctx, -r * 0.56, 0, r * 0.24, cream);
      ctx.beginPath(); ctx.arc(-r * 0.56, 0, r * 0.24, 0, Math.PI * 2);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(0.9, inkW * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -r * 0.04); ctx.lineTo(r * 0.96, -r * 0.04);
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.1, inkW * 0.55); ctx.stroke();
      break;
    }
    case 31: { // flame-tongue (cream die-cut sticker flame with vibrant lick + bright core)
      ctx.beginPath();
      ctx.moveTo(r * 0.08, -r * 1.32);
      ctx.bezierCurveTo(r * 0.94, -r * 0.52, r * 1.06, r * 0.46, 0, r * 1.06);
      ctx.bezierCurveTo(-r * 1.04, r * 0.48, -r * 0.82, -r * 0.44, r * 0.08, -r * 1.32);
      ctx.closePath();
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.06, -r * 1.04);
      ctx.bezierCurveTo(r * 0.72, -r * 0.42, r * 0.82, r * 0.38, 0, r * 0.86);
      ctx.bezierCurveTo(-r * 0.8, r * 0.4, -r * 0.64, -r * 0.34, r * 0.06, -r * 1.04);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.42);
      ctx.bezierCurveTo(r * 0.34, 0.04 * r, r * 0.36, r * 0.52, 0, r * 0.7);
      ctx.bezierCurveTo(-r * 0.36, r * 0.52, -r * 0.34, 0.04 * r, 0, -r * 0.42);
      ctx.closePath();
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 32: { // bolt-chevron (cream die-cut directional speed chevron)
      traceFlatPoly(ctx, POLY_BOLT_CHEVRON, r, r);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      traceFlatPoly(ctx, POLY_BOLT_MID, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_BOLT_IN, r, r);
      ctx.fillStyle = core; ctx.fill();
      break;
    }
    case 33: { // puzzle-tab (interlocking cardstock jigsaw piece with cream tab highlight)
      traceFlatPoly(ctx, POLY_PUZZLE_TAB, r, r);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      ctx.fillStyle = secondary;
      ctx.fillRect(-r * 0.56, r * 0.16, r * 1.12, r * 0.42);
      fillDisc(ctx, -r * 0.24, -r * 0.22, r * 0.22, cream);
      break;
    }
    case 34: { // mask-half (theatrical split comedy/tragedy paper mask)
      ctx.beginPath();
      ctx.moveTo(-r * 0.94, -r * 0.72);
      ctx.quadraticCurveTo(0, -r * 1.1, r * 0.94, -r * 0.72);
      ctx.quadraticCurveTo(r * 1.06, r * 0.55, 0, r * 1.1);
      ctx.quadraticCurveTo(-r * 1.06, r * 0.55, -r * 0.94, -r * 0.72);
      ctx.closePath();
      ctx.fillStyle = cream; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.quadraticCurveTo(r * 0.52, -r * 0.88, r * 0.94, -r * 0.72);
      ctx.quadraticCurveTo(r * 1.06, r * 0.55, 0, r * 1.1);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.94, -r * 0.72);
      ctx.quadraticCurveTo(0, -r * 1.1, r * 0.94, -r * 0.72);
      ctx.quadraticCurveTo(r * 1.06, r * 0.55, 0, r * 1.1);
      ctx.quadraticCurveTo(-r * 1.06, r * 0.55, -r * 0.94, -r * 0.72);
      ctx.closePath();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      fillDisc(ctx, -r * 0.36, -r * 0.16, r * 0.18, ink);
      fillDisc(ctx, r * 0.36, -r * 0.16, r * 0.18, core);
      ctx.beginPath();
      ctx.moveTo(-r * 0.38, r * 0.42);
      ctx.quadraticCurveTo(0, r * 0.68, r * 0.38, r * 0.36);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.1, inkW * 0.65); ctx.stroke();
      break;
    }
    case 35: { // tag-pennant (swallowtail carnival/rally flag with stripe & cream binding)
      traceFlatPoly(ctx, POLY_PENNANT, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_PENNANT_STRIPE, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      ctx.fillStyle = cream;
      ctx.fillRect(-r * 1.04, -r * 0.64, r * 0.42, r * 1.28);
      traceFlatPoly(ctx, POLY_PENNANT, r, r);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      fillDisc(ctx, -r * 0.82, 0, r * 0.15, ink);
      break;
    }
    case 36: { // ice-crystal (3-facet hexagonal frost crystal dagger)
      traceFlatPoly(ctx, POLY_ICE_CRYSTAL, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_ICE_FACET_TOP, r, r);
      ctx.fillStyle = core; ctx.fill();
      traceFlatPoly(ctx, POLY_ICE_FACET_BOT, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      traceFlatPoly(ctx, POLY_ICE_CRYSTAL, r, r);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      break;
    }
    case 37: { // rust-flake (jagged oxidized chip with gleaming gold/cream corner)
      traceFlatPoly(ctx, POLY_RUST_FLAKE, r, r);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      traceFlatPoly(ctx, POLY_RUST_PIT, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      fillDisc(ctx, 0.38 * r, -0.36 * r, r * 0.2, cream);
      break;
    }
    case 38: { // seed-pod (winged maple samara paper helicopter — distinct from petal!)
      // Crisp cream-tinted paper wing sweeping up-right
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, r * 0.1);
      ctx.bezierCurveTo(-r * 0.1, -r * 0.85, r * 0.78, -r * 1.12, r * 1.24, -r * 0.45);
      ctx.bezierCurveTo(r * 1.32, r * 0.12, r * 0.56, r * 0.46, -r * 0.16, r * 0.34);
      ctx.closePath();
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      // Wing vein
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, r * 0.14);
      ctx.quadraticCurveTo(r * 0.46, -r * 0.34, r * 1.04, -r * 0.36);
      ctx.strokeStyle = primary; ctx.lineWidth = Math.max(1.2, inkW * 0.75); ctx.stroke();
      // Rounded primary seed nut at bottom-left
      ctx.beginPath();
      ctx.ellipse(-r * 0.54, r * 0.36, r * 0.46, r * 0.34, -0.42, 0, Math.PI * 2);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      fillDisc(ctx, -r * 0.62, r * 0.28, r * 0.14, core);
      break;
    }
    case 39: { // pebble-chip (3-facet chiseled river-stone paper cutout)
      traceFlatPoly(ctx, POLY_PEBBLE, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_PEBBLE_TOP, r, r);
      ctx.fillStyle = core; ctx.fill();
      traceFlatPoly(ctx, POLY_PEBBLE_BOT, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      traceFlatPoly(ctx, POLY_PEBBLE, r, r);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      break;
    }
    case 40: { // shield-chip (cream-rimmed heraldic paper buckler)
      traceFlatPoly(ctx, POLY_SHIELD_OUT, r, r);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      traceFlatPoly(ctx, POLY_SHIELD, r, r);
      ctx.fillStyle = primary; ctx.fill();
      traceFlatPoly(ctx, POLY_SHIELD_HALF, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      fillDisc(ctx, 0, -r * 0.14, r * 0.24, core);
      break;
    }
    case 41: { // broken-heart (physically split two-half paper heart with jagged tear)
      // Left half shifted (-0.12r, -0.04r)
      ctx.beginPath();
      ctx.moveTo(-r * 0.12, r * 0.9);
      ctx.bezierCurveTo(-r * 1.34, r * 0.1, -r * 1.16, -r * 0.98, -r * 0.12, -r * 0.36);
      ctx.lineTo(-r * 0.26, r * 0.04);
      ctx.lineTo(-r * 0.02, r * 0.36);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      // Right half shifted (+0.14r, +0.06r)
      ctx.beginPath();
      ctx.moveTo(r * 0.14, r * 0.96);
      ctx.lineTo(r * 0.24, r * 0.38);
      ctx.lineTo(0, r * 0.08);
      ctx.lineTo(r * 0.14, -r * 0.3);
      ctx.bezierCurveTo(r * 1.18, -r * 0.92, r * 1.36, r * 0.16, r * 0.14, r * 0.96);
      ctx.closePath();
      ctx.fillStyle = secondary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      // Cream flash highlight along split seam
      fillDisc(ctx, -r * 0.56, -r * 0.28, r * 0.16, core);
      break;
    }
    case 42: { // soul-wisp (cream-rimmed spectral swirling droplet with hollow eye)
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.22);
      ctx.bezierCurveTo(r * 0.98, -r * 0.66, r * 0.88, r * 0.44, r * 0.24, r * 0.72);
      ctx.quadraticCurveTo(r * 0.52, r * 1.16, -r * 0.36, r * 1.2);
      ctx.quadraticCurveTo(-r * 0.18, r * 0.78, -r * 0.5, r * 0.56);
      ctx.bezierCurveTo(-r * 0.98, r * 0.12, -r * 0.84, -r * 0.8, 0, -r * 1.22);
      ctx.closePath();
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.85; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.96);
      ctx.bezierCurveTo(r * 0.74, -r * 0.52, r * 0.68, r * 0.34, r * 0.16, r * 0.58);
      ctx.quadraticCurveTo(r * 0.3, r * 0.92, -r * 0.24, r * 0.94);
      ctx.quadraticCurveTo(-r * 0.16, r * 0.62, -r * 0.38, r * 0.44);
      ctx.bezierCurveTo(-r * 0.74, r * 0.08, -r * 0.64, -r * 0.62, 0, -r * 0.96);
      ctx.closePath();
      ctx.fillStyle = primary; ctx.fill();
      fillDisc(ctx, 0, -r * 0.22, r * 0.28, core);
      fillDisc(ctx, 0, -r * 0.22, r * 0.11, ink);
      break;
    }
    case 43: { // lens-ring (optical cream-rimmed monocle with precision crosshairs)
      ctx.beginPath(); ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 2.5; ctx.stroke();
      ctx.strokeStyle = cream; ctx.lineWidth = inkW * 1.75; ctx.stroke();
      ctx.strokeStyle = primary; ctx.lineWidth = inkW * 1.0; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 1.26, 0); ctx.lineTo(-r * 0.64, 0);
      ctx.moveTo(r * 0.64, 0); ctx.lineTo(r * 1.26, 0);
      ctx.moveTo(0, -r * 1.26); ctx.lineTo(0, -r * 0.64);
      ctx.moveTo(0, r * 0.64); ctx.lineTo(0, r * 1.26);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.4, inkW * 1.05); ctx.stroke();
      ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.0, inkW * 0.6); ctx.stroke();
      fillDisc(ctx, -r * 0.32, -r * 0.32, r * 0.18, core);
      break;
    }
    case 44: { // hourglass-chip (chrono sandglass with cream wooden caps)
      traceFlatPoly(ctx, POLY_HOURGLASS_TOP, r, r);
      ctx.fillStyle = primary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      traceFlatPoly(ctx, POLY_HOURGLASS_BOT, r, r);
      ctx.fillStyle = secondary; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.8; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.94, -r * 1.0); ctx.lineTo(r * 0.94, -r * 1.0);
      ctx.moveTo(-r * 0.94, r * 1.0); ctx.lineTo(r * 0.94, r * 1.0);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2.2, inkW * 1.5); ctx.stroke();
      ctx.strokeStyle = cream; ctx.lineWidth = Math.max(1.4, inkW * 0.9); ctx.stroke();
      fillDisc(ctx, 0, r * 0.42, r * 0.16, core);
      break;
    }
    case 45: { // wave-arc (triple-layered concentric acoustic paper shockwave)
      ctx.beginPath(); ctx.arc(-r * 0.34, 0, r * 1.08, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 2.35; ctx.stroke();
      ctx.strokeStyle = primary; ctx.lineWidth = inkW * 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.34, 0, r * 0.66, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 1.75; ctx.stroke();
      ctx.strokeStyle = cream; ctx.lineWidth = inkW * 1.05; ctx.stroke();
      fillDisc(ctx, -r * 0.34, 0, r * 0.24, secondary);
      break;
    }
    case 46: { // web-knot (spoked spider-silk paper node with dual concentric rings)
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15);
        ctx.strokeStyle = ink; ctx.lineWidth = inkW * 1.3; ctx.stroke();
        ctx.strokeStyle = primary; ctx.lineWidth = inkW * 0.72; ctx.stroke();
      }
      for (const ringScale of [0.84, 0.46]) {
        ctx.beginPath();
        for (let k = 0; k <= 6; k++) {
          const a = (k * Math.PI) / 3;
          const px = Math.cos(a) * r * ringScale;
          const py = Math.sin(a) * r * ringScale;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = ringScale > 0.6 ? core : secondary;
        ctx.lineWidth = Math.max(1.1, inkW * 0.68);
        ctx.stroke();
      }
      fillDisc(ctx, 0, 0, r * 0.24, cream);
      break;
    }
    case 47: { // spark-fuse (braided curving paper wick + cream-backed sizzling spark head)
      ctx.beginPath();
      ctx.moveTo(-r * 1.18, r * 0.8);
      ctx.quadraticCurveTo(-r * 0.24, r * 0.56, r * 0.34, -r * 0.22);
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 2.25; ctx.stroke();
      ctx.strokeStyle = secondary; ctx.lineWidth = inkW * 1.35; ctx.stroke();
      ctx.save();
      ctx.translate(r * 0.44, -r * 0.34);
      traceStar(ctx, 6, r * 0.76, r * 0.32, 0.3);
      ctx.fillStyle = cream; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = inkW * 0.7; ctx.stroke();
      traceStar(ctx, 6, r * 0.54, r * 0.22, 0.3);
      ctx.fillStyle = primary; ctx.fill();
      fillDisc(ctx, 0, 0, r * 0.2, core);
      ctx.restore();
      break;
    }

    // ─── Case 48: Flying Torn Card Shards (5 tactile cardstock variants) ─────

    default: { // card-shard
      const sv = ((variant % 5) + 5) % 5;
      const cardInkW = Math.max(1.1, inkW * 0.75);
      ctx.lineWidth = cardInkW;
      ctx.strokeStyle = cardEdge;

      if (sv === 0) {
        const hw = r * 0.92; const hh = r * 1.18;
        traceFlatPoly(ctx, POLY_CARD0, hw, hh); ctx.fillStyle = cream; ctx.fill(); ctx.stroke();
        traceFlatPoly(ctx, POLY_CARD0_PIP, hw, hh); ctx.fillStyle = primary; ctx.fill();
        ctx.beginPath(); ctx.moveTo(hw * 0.86, hh * 0.18); ctx.lineTo(-hw * 0.44, hh * 0.88);
        ctx.strokeStyle = isMaskPass ? core : '#FFFFFF'; ctx.lineWidth = Math.max(1.2, cardInkW * 0.85); ctx.stroke();
      } else if (sv === 1) {
        const hw = r * 0.86; const hh = r * 0.94;
        traceFlatPoly(ctx, POLY_CARD1, hw, hh); ctx.fillStyle = cream; ctx.fill(); ctx.stroke();
        traceFlatPoly(ctx, POLY_CARD1_PIP, hw, hh); ctx.fillStyle = primary; ctx.fill();
      } else if (sv === 2) {
        const hw = r * 1.36; const hh = r * 0.44;
        traceFlatPoly(ctx, POLY_CARD2, hw, hh); ctx.fillStyle = cream; ctx.fill(); ctx.stroke();
        ctx.fillStyle = primary; ctx.fillRect(-hw * 0.58, -hh * 0.42, hw * 1.16, hh * 0.84);
        ctx.beginPath(); ctx.moveTo(-hw * 0.88, -hh * 0.72); ctx.lineTo(hw * 0.88, -hh * 0.72);
        ctx.strokeStyle = isMaskPass ? core : '#FFFFFF'; ctx.lineWidth = Math.max(1.2, cardInkW * 0.7); ctx.stroke();
      } else if (sv === 3) {
        const hw = r * 0.95; const hh = r * 1.05;
        traceFlatPoly(ctx, POLY_CARD3, hw, hh); ctx.fillStyle = cream; ctx.fill(); ctx.stroke();
        traceFlatPoly(ctx, POLY_CARD3_SOOT, hw, hh); ctx.fillStyle = isMaskPass ? secondary : '#26211E'; ctx.fill();
        traceFlatPoly(ctx, POLY_CARD3_GLOW, hw, hh); ctx.fillStyle = isMaskPass ? 'rgba(0,255,0,0.22)' : 'rgba(255, 253, 245, 0.22)'; ctx.fill();
        fillDisc(ctx, -hw * 0.25, -hh * 0.48, r * 0.24, primary);
        traceFlatPoly(ctx, POLY_CARD3_SEAM, hw, hh, false);
        ctx.strokeStyle = isMaskPass ? primary : '#FF7A1A'; ctx.lineWidth = Math.max(1.8, cardInkW * 1.0); ctx.stroke();
      } else {
        const hw = r * 0.8; const hh = r * 1.0;
        traceFlatPoly(ctx, POLY_CARD4, hw, hh); ctx.fillStyle = cream; ctx.fill(); ctx.stroke();
        traceFlatPoly(ctx, POLY_CARD4_PIP, hw, hh); ctx.fillStyle = primary; ctx.fill();
      }
      break;
    }
  }
}
