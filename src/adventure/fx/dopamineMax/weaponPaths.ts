/**
 * Zero-allocation weapon burst launch patterns (24), flight path opcodes (16),
 * and 3D paper-flip mode opcodes (6) for the SoA Dopamine Max VFX engine.
 */
import {
  FLIGHT_PATH_KINDS,
  PAPER_FLIP_MODES,
  PARTICLE_BURST_PATTERNS,
  type FlightPathKind,
  type PaperFlipMode,
  type ParticleBurstPattern,
} from './types';
import { PARTICLE_SHAPE_COUNT, PARTICLE_SHAPE_ID } from './weaponShapes';

// ─── Numeric Opcode Lookup Tables (zero string branching in hot loops) ──────

export const BURST_PATTERN_ID: Readonly<Record<ParticleBurstPattern, number>> = (() => {
  const m = {} as Record<ParticleBurstPattern, number>;
  for (let i = 0; i < PARTICLE_BURST_PATTERNS.length; i++) m[PARTICLE_BURST_PATTERNS[i]] = i;
  return m;
})();

export const FLIGHT_PATH_ID: Readonly<Record<FlightPathKind, number>> = (() => {
  const m = {} as Record<FlightPathKind, number>;
  for (let i = 0; i < FLIGHT_PATH_KINDS.length; i++) m[FLIGHT_PATH_KINDS[i]] = i;
  return m;
})();

export const PAPER_FLIP_ID: Readonly<Record<PaperFlipMode, number>> = (() => {
  const m = {} as Record<PaperFlipMode, number>;
  for (let i = 0; i < PAPER_FLIP_MODES.length; i++) m[PAPER_FLIP_MODES[i]] = i;
  return m;
})();

// Numeric constants for direct switch dispatch in SoA step & render loops
export const PATH_BALLISTIC_TUMBLE = 0;
export const PATH_PAPER_GLIDE = 1;
export const PATH_LEAF_FLUTTER = 2;
export const PATH_CORKSCREW_HELIX = 3;
export const PATH_BOOMERANG_ARC = 4;
export const PATH_WHIP_SNAP = 5;
export const PATH_VORTEX_ORBIT = 6;
export const PATH_IMPLODE_SNAP = 7;
export const PATH_ZIGZAG_JOLT = 8;
export const PATH_BUOYANT_DRIFT = 9;
export const PATH_RUBBER_HOP = 10;
export const PATH_STALL_DROP = 11;
export const PATH_PENDULUM_SWAY = 12;
export const PATH_PULSE_ACCORDION = 13;
export const PATH_PRISM_REFRACT = 14;
export const PATH_FIREWORK_SPLIT = 15;

export const FLIP_TUMBLE_Y = 0;
export const FLIP_COIN_X = 1;
export const FLIP_FLUTTER_ROCK = 2;
export const FLIP_BANK_ALIGN = 3;
export const FLIP_SPIN_FLAT = 4;
export const FLIP_BREATHE_POP = 5;

/** Smart per-shape 3D paper-flip defaults so every cutout moves like physical cardstock. */
export const DEFAULT_FLIP_MODE_BY_SHAPE: Uint8Array = (() => {
  const arr = new Uint8Array(PARTICLE_SHAPE_COUNT);
  arr.fill(FLIP_TUMBLE_Y);
  const set = (names: readonly (keyof typeof PARTICLE_SHAPE_ID)[], mode: number) => {
    for (let i = 0; i < names.length; i++) arr[PARTICLE_SHAPE_ID[names[i]]] = mode;
  };
  set(['coin', 'crown-chip', 'shield-chip', 'lens-ring', 'stamp-ticket'], FLIP_COIN_X);
  set(['feather', 'petal', 'clover', 'ribbon-curl', 'tag-pennant', 'seed-pod', 'mask-half'], FLIP_FLUTTER_ROCK);
  set(['ember', 'tar-blob', 'origami-dart', 'bolt-chevron', 'flame-tongue', 'crescent', 'wave-arc', 'spark-fuse'], FLIP_BANK_ALIGN);
  set(['gear', 'snowflake', 'star4', 'star8', 'web-knot', 'eye-glint', 'spark'], FLIP_SPIN_FLAT);
  set(['smoke', 'bubble', 'soul-wisp'], FLIP_BREATHE_POP);
  return arr;
})();

/** Default subtle lateral paper flutter amplitude (px/s) when a profile doesn't specify one. */
export const DEFAULT_FLUTTER_BY_SHAPE: Float32Array = (() => {
  const arr = new Float32Array(PARTICLE_SHAPE_COUNT);
  arr.fill(14);
  const set = (names: readonly (keyof typeof PARTICLE_SHAPE_ID)[], amp: number) => {
    for (let i = 0; i < names.length; i++) arr[PARTICLE_SHAPE_ID[names[i]]] = amp;
  };
  set(['feather', 'petal', 'confetti', 'ribbon-curl', 'card-shard', 'tag-pennant', 'stamp-ticket', 'origami-dart'], 34);
  set(['clover', 'snowflake', 'smoke', 'bubble', 'soul-wisp'], 24);
  set(['lightning-seg', 'bolt-chevron', 'shard', 'pebble-chip', 'chain-link'], 6);
  return arr;
})();

export interface LaunchOut {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  swirlPull: number;
  spawnDelayMs: number;
  pathParam: number;
}

export const createLaunchScratch = (): LaunchOut => ({
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  rotation: 0,
  swirlPull: 0,
  spawnDelayMs: 0,
  pathParam: 0,
});

const TWO_PI = Math.PI * 2;

/**
 * Compute launch position, velocity, initial orientation, wave stagger, and path steering
 * parameter for any of the 24 `ParticleBurstPattern`s directly into `out` (zero allocations).
 */
export function computePatternLaunchInto(
  patternId: number,
  cx: number,
  cy: number,
  rw: number,
  rh: number,
  speed: number,
  slashRad: number,
  index: number,
  total: number,
  waveStaggerMs: number,
  pathParamBias: number,
  rng: () => number,
  out: LaunchOut,
): void {
  const safeTotal = total > 1 ? total : 1;
  const frac = total > 1 ? index / (total - 1) : 0;
  const minDim = rw < rh ? rw : rh;
  const diag = Math.hypot(rw, rh);
  const jx = (rng() - 0.5) * rw * 0.42;
  const jy = (rng() - 0.5) * rh * 0.42;

  out.swirlPull = 0;
  out.spawnDelayMs = waveStaggerMs > 0 ? Math.round(frac * waveStaggerMs) : 0;
  out.pathParam = pathParamBias !== 0 ? pathParamBias : (index & 1) === 0 ? 1 : -1;
  out.rotation = rng() * TWO_PI;

  switch (patternId) {
    case 1: { // fountain
      const a = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
      const rr = 28 + 14 * rng();
      out.x = cx + Math.cos(a) * rr;
      out.y = cy + Math.sin(a) * rr * 0.72;
      out.vx = Math.cos(a) * speed * 0.85;
      out.vy = Math.sin(a) * speed * 1.15;
      break;
    }
    case 2: { // slash
      const a = slashRad + ((index & 1) === 0 ? 0 : Math.PI) + (rng() - 0.5) * 0.34;
      const along = (rng() - 0.5) * diag * 0.55;
      out.x = cx + Math.cos(slashRad) * along;
      out.y = cy + Math.sin(slashRad) * along;
      out.vx = Math.cos(a) * speed * 1.2;
      out.vy = Math.sin(a) * speed * 1.2;
      out.rotation = a;
      break;
    }
    case 3: { // swirl
      const a = (index / safeTotal) * TWO_PI + rng() * 0.4;
      const r = minDim * (0.28 + rng() * 0.25);
      const tan = a + Math.PI * 0.52;
      out.x = cx + Math.cos(a) * r;
      out.y = cy + Math.sin(a) * r;
      out.vx = Math.cos(tan) * speed * 0.9;
      out.vy = Math.sin(tan) * speed * 0.9;
      out.swirlPull = 420;
      break;
    }
    case 4: { // rain
      out.x = cx - rw * 0.5 + rng() * rw;
      out.y = cy - rh * 0.75 + rng() * rh * 0.4;
      out.vx = (rng() - 0.5) * speed * 0.35;
      out.vy = Math.abs(speed) * (0.55 + rng() * 0.65);
      break;
    }
    case 5: { // ring
      const a = (index / safeTotal) * TWO_PI + (rng() - 0.5) * 0.12;
      const rs = speed * (0.9 + rng() * 0.2);
      out.x = cx + Math.cos(a) * 6;
      out.y = cy + Math.sin(a) * 6;
      out.vx = Math.cos(a) * rs;
      out.vy = Math.sin(a) * rs;
      out.rotation = a;
      break;
    }
    case 6: { // fan-cone (directed hand-of-cards cone)
      const spread = 1.05;
      const baseDir = slashRad !== 0 ? slashRad : -Math.PI * 0.5;
      const a = baseDir + (frac - 0.5) * spread + (rng() - 0.5) * 0.12;
      const s = speed * (0.85 + 0.35 * (1 - Math.abs(frac - 0.5) * 1.5));
      out.x = cx + Math.cos(a) * 14;
      out.y = cy + Math.sin(a) * 14;
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      out.rotation = a;
      break;
    }
    case 7: { // cross-slash (Crisp X twin blade cuts)
      const blade = (index & 1) === 0 ? slashRad : slashRad + Math.PI * 0.5;
      const dir = (index & 2) === 0 ? blade : blade + Math.PI;
      const along = ((rng() - 0.5) * 0.9) * diag * 0.5;
      out.x = cx + Math.cos(blade) * along;
      out.y = cy + Math.sin(blade) * along;
      out.vx = Math.cos(dir) * speed * 1.25;
      out.vy = Math.sin(dir) * speed * 1.25;
      out.rotation = dir;
      break;
    }
    case 8: { // twin-spiral (double-arm galactic spiral with opposing handedness)
      const arm = (index & 1) * Math.PI;
      const a = arm + frac * TWO_PI * 1.25 + (rng() - 0.5) * 0.14;
      const rad = 12 + frac * minDim * 0.48;
      const tan = a + 0.78;
      out.x = cx + Math.cos(a) * rad;
      out.y = cy + Math.sin(a) * rad;
      out.vx = Math.cos(tan) * speed * (0.78 + frac * 0.52);
      out.vy = Math.sin(tan) * speed * (0.78 + frac * 0.52);
      out.swirlPull = 280;
      out.pathParam = pathParamBias !== 0 ? pathParamBias : (index & 1) === 0 ? 1 : -1;
      break;
    }
    case 9: { // prism-split (6 crisp symmetrical spectral refraction rays)
      const band = index % 6;
      const raySpread = (band - 2.5) * 0.26;
      const a = slashRad + raySpread + (rng() - 0.5) * 0.04;
      const s = speed * (0.94 + (band % 3) * 0.16);
      out.x = cx + Math.cos(a) * 14;
      out.y = cy + Math.sin(a) * 14;
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      out.rotation = a;
      out.pathParam = pathParamBias !== 0 ? pathParamBias * ((band & 1) === 0 ? 1 : -1) : (band - 2.5) * 0.26;
      break;
    }
    case 10: { // card-flick (crisp poker-dealer wrist-snap fan arc)
      const a = -Math.PI * 0.72 + frac * Math.PI * 0.84 + (rng() - 0.5) * 0.07;
      const s = speed * (0.92 + frac * 0.32);
      out.x = cx + Math.cos(a) * 18;
      out.y = cy + Math.sin(a) * 14;
      out.vx = Math.cos(a) * s * 1.12;
      out.vy = Math.sin(a) * s * 0.96;
      out.spawnDelayMs = Math.round(frac * Math.max(24, waveStaggerMs || 56));
      out.rotation = a;
      // Preserve fan angle in pathParam so card-flick + implode-snap erupts along the fan!
      out.pathParam = a;
      break;
    }
    case 11: { // ricochet-stream (3 high-speed wide-spread pinball jet streams)
      const lane = (index % 3) - 1;
      const a = slashRad + lane * 0.72 + (rng() - 0.5) * 0.1;
      const s = speed * (1.18 + rng() * 0.3);
      out.x = cx + Math.cos(a) * 12;
      out.y = cy + Math.sin(a) * 12;
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      out.spawnDelayMs = Math.round(frac * Math.max(18, waveStaggerMs || 42));
      out.rotation = a;
      out.pathParam = lane === 0 ? ((index & 1) === 0 ? 1 : -1) : lane;
      break;
    }
    case 12: { // implode-burst (starts on perimeter ring, snaps inward then explodes)
      const a = (index / safeTotal) * TWO_PI + (rng() - 0.5) * 0.2;
      const startR = minDim * (0.68 + rng() * 0.26);
      out.x = cx + Math.cos(a) * startR;
      out.y = cy + Math.sin(a) * startR;
      // Initially pulled inward; `implode-snap` reverses outward at u=0.24
      out.vx = -Math.cos(a) * speed * 0.65;
      out.vy = -Math.sin(a) * speed * 0.65;
      out.pathParam = a;
      break;
    }
    case 13: { // geyser-mortar (high-velocity vertical column + wide top umbrella)
      const isCrown = index % 3 === 0;
      const a = isCrown
        ? -Math.PI * 0.5 + (rng() - 0.5) * 1.4
        : -Math.PI * 0.5 + (rng() - 0.5) * 0.34;
      const s = isCrown ? speed * 0.85 : speed * 1.38;
      out.x = cx + (rng() - 0.5) * rw * 0.26;
      out.y = cy + rh * 0.18;
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      break;
    }
    case 14: { // orbital-release (tangential slingshot off circular halo)
      const a = (index / safeTotal) * TWO_PI;
      const haloR = minDim * 0.48;
      const tan = a + Math.PI * 0.5;
      out.x = cx + Math.cos(a) * haloR;
      out.y = cy + Math.sin(a) * haloR;
      out.vx = Math.cos(tan) * speed * 1.05 + Math.cos(a) * speed * 0.32;
      out.vy = Math.sin(tan) * speed * 1.05 + Math.sin(a) * speed * 0.32;
      out.rotation = tan;
      break;
    }
    case 15: { // whip-line (staggered lash wave sweeping across slot)
      const along = (frac - 0.5) * diag * 0.9;
      const perp = Math.sin(frac * Math.PI * 2) * 16;
      const cos = Math.cos(slashRad);
      const sin = Math.sin(slashRad);
      out.x = cx + cos * along - sin * perp;
      out.y = cy + sin * along + cos * perp;
      out.vx = (cos * 0.72 - sin * (0.45 * Math.cos(frac * Math.PI))) * speed * 1.12;
      out.vy = (sin * 0.72 + cos * (0.45 * Math.cos(frac * Math.PI))) * speed * 1.12;
      out.spawnDelayMs = Math.round(frac * Math.max(24, waveStaggerMs || 64));
      out.rotation = slashRad;
      break;
    }
    case 16: { // domino-wave (sequential left-to-right tumbling chain)
      const xOff = (frac - 0.5) * rw * 0.95;
      const yOff = Math.sin(frac * Math.PI) * -14;
      const a = -Math.PI * 0.32 + frac * 0.55 + (rng() - 0.5) * 0.18;
      out.x = cx + xOff;
      out.y = cy + yOff;
      out.vx = Math.cos(a) * speed * (0.88 + frac * 0.3);
      out.vy = Math.sin(a) * speed * (0.88 + frac * 0.3);
      out.spawnDelayMs = Math.round(frac * Math.max(28, waveStaggerMs || 78));
      break;
    }
    case 17: { // firework-crown (multi-shell concentric flower)
      const shell = index % 2;
      const a = (index / safeTotal) * TWO_PI + shell * 0.22;
      const s = speed * (shell === 0 ? 1.18 : 0.68);
      out.x = cx + Math.cos(a) * 8;
      out.y = cy + Math.sin(a) * 8;
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s - (shell === 0 ? 30 : 0);
      out.rotation = a;
      break;
    }
    case 18: { // seismic-ripple (horizontal ground shockwave lobes)
      const side = (index & 1) === 0 ? 1 : -1;
      const lift = -0.18 - rng() * 0.52;
      const a = side > 0 ? lift : Math.PI - lift;
      out.x = cx + side * (12 + rng() * rw * 0.34);
      out.y = cy + rh * 0.34 + (rng() - 0.5) * 8;
      out.vx = Math.cos(a) * speed * 1.18;
      out.vy = Math.sin(a) * speed * 0.82;
      break;
    }
    case 19: { // lightning-fork (3-prong jagged electric discharge)
      const prong = index % 3;
      const baseA = slashRad + (prong - 1) * 0.68;
      const a = baseA + (rng() - 0.5) * 0.22;
      const s = speed * (1.05 + (prong === 1 ? 0.25 : 0));
      out.x = cx + Math.cos(baseA) * (10 + rng() * 18);
      out.y = cy + Math.sin(baseA) * (10 + rng() * 18);
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      out.rotation = a;
      out.pathParam = (index & 1) === 0 ? 1 : -1;
      break;
    }
    case 20: { // bloom-petals (5-petal golden-angle phyllotaxis flower unfurl)
      const petalIdx = index % 5;
      const tier = Math.floor(index / 5) % 3;
      const a = (petalIdx / 5) * TWO_PI - Math.PI * 0.5 + tier * 0.16 + (rng() - 0.5) * 0.2;
      const s = speed * (0.74 + tier * 0.22);
      out.x = cx + Math.cos(a) * (16 + tier * 6);
      out.y = cy + Math.sin(a) * (16 + tier * 6);
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      out.rotation = a + Math.PI * 0.5;
      break;
    }
    case 21: { // snowdrift-puff (billowing horizontal cloud gust)
      const dir = pathParamBias !== 0 ? (pathParamBias < 0 ? -1 : 1) : ((index & 1) === 0 ? 1 : -1);
      const a = (dir > 0 ? -0.32 : Math.PI + 0.32) + (rng() - 0.5) * 0.92;
      out.x = cx + (rng() - 0.5) * rw * 0.85;
      out.y = cy + (rng() - 0.5) * rh * 0.7;
      out.vx = Math.cos(a) * speed * 0.9;
      out.vy = Math.sin(a) * speed * 0.68 - 26;
      break;
    }
    case 22: { // clock-spokes (12-hour dial ticks firing radially in sequence)
      const spoke = index % 12;
      const a = (spoke / 12) * TWO_PI - Math.PI * 0.5;
      const isCardinal = spoke % 3 === 0;
      const s = speed * (isCardinal ? 1.24 : 0.84);
      out.x = cx + Math.cos(a) * (minDim * 0.32);
      out.y = cy + Math.sin(a) * (minDim * 0.32);
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      out.spawnDelayMs = Math.round((spoke / 12) * Math.max(24, waveStaggerMs || 60));
      out.rotation = a;
      break;
    }
    case 23: { // cluster-buckshot (3 tight explosive sub-pellets clusters)
      const cluster = index % 3;
      const cAng = slashRad + (cluster / 3) * TWO_PI;
      const a = cAng + (rng() - 0.5) * 0.32;
      const s = speed * (0.95 + rng() * 0.45);
      out.x = cx + Math.cos(cAng) * 16 + jx * 0.14;
      out.y = cy + Math.sin(cAng) * 16 + jy * 0.14;
      out.vx = Math.cos(a) * s;
      out.vy = Math.sin(a) * s;
      break;
    }
    default: { // 0: radial
      const a = (index / safeTotal) * TWO_PI + (rng() - 0.5) * 0.55;
      const rr = 28 + 14 * rng();
      out.x = cx + Math.cos(a) * rr + jx * 0.18;
      out.y = cy + Math.sin(a) * rr + jy * 0.18;
      out.vx = Math.cos(a) * speed;
      out.vy = Math.sin(a) * speed;
      break;
    }
  }
}
