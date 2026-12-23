/** Motion tokens: durations, curves, springs, staggers, and pure worklet helpers. */
import {
  Easing,
  ReduceMotion,
  withDelay,
  withSequence,
  withTiming,
  type AnimatableValue,
  type AnimationCallback,
  type WithTimingConfig,
} from 'react-native-reanimated';

/**
 * Preserves meaning-carrying fades/holds under OS reduced-motion settings.
 *
 * Reanimated 4 argument-order contract (CRITICAL — easy to invert!):
 * - `withTiming(toValue, { ...cfg, ...STAYS })` — spread into the config object
 * - `withSequence(STAYS.reduceMotion, a, b)` — `reduceMotion` is the **FIRST** argument
 * - `withDelay(delayMs, anim, STAYS.reduceMotion)` — `reduceMotion` is the **LAST** (3rd) argument
 * - `withRepeat(anim, reps, reverse, cb, STAYS.reduceMotion)` — `reduceMotion` is the **LAST** (5th) argument
 *
 * Prefer the typed wrappers `stayTiming`, `stayDelay`, and `staySequence` below so argument
 * order cannot be misplaced. Leave spatial travel and springs unmarked so OS reduced motion skips them.
 */
export const STAYS = { reduceMotion: ReduceMotion.Never } as const;

/** Meaning-preserving `withTiming` that still runs under OS reduced motion (`ReduceMotion.Never`). */
export const stayTiming = <T extends AnimatableValue>(
  toValue: T,
  config?: Omit<WithTimingConfig, 'reduceMotion'>,
  callback?: AnimationCallback,
): T => {
  'worklet';
  const cfg = { ...config, ...STAYS };
  return callback !== undefined ? withTiming(toValue, cfg, callback) : withTiming(toValue, cfg);
};

/** Meaning-preserving `withDelay` with `ReduceMotion.Never` pinned to the required 3rd argument. */
export const stayDelay = <T extends AnimatableValue>(delayMs: number, delayedAnimation: T): T => {
  'worklet';
  return withDelay(delayMs, delayedAnimation, STAYS.reduceMotion);
};

/** Meaning-preserving `withSequence` with `ReduceMotion.Never` pinned to the required 1st argument. */
export const staySequence = <T extends AnimatableValue>(...animations: T[]): T => {
  'worklet';
  return withSequence(STAYS.reduceMotion, ...animations);
};

export const MS = { feedback: 120, quick: 180, move: 280, panel: 360, screen: 220, hero: 700 } as const;

export const exitMs = (enterMs: number): number => Math.round(enterMs * 0.66);

export const travelMs = (baseMs: number, distancePx: number): number => {
  const d = Math.max(0, distancePx);
  const factor = d <= 50 ? 0.8 : d <= 100 ? 0.8 + (0.2 * (d - 50)) / 50 : Math.min(2, 1 + 0.3 * Math.log2(d / 100));
  return Math.round(baseMs * factor);
};

export const CURVE = {
  enter: [0.16, 1, 0.3, 1], enterSoft: [0.22, 1, 0.36, 1], ui: [0.33, 1, 0.68, 1],
  state: [0.4, 0, 0.2, 1], move: [0.76, 0, 0.24, 1], exit: [0.7, 0, 0.84, 0],
  exitSoft: [0.32, 0, 0.67, 0], pop: [0.34, 1.56, 0.64, 1], popSoft: [0.175, 0.885, 0.32, 1.275],
  anticipate: [0.36, 0, 0.66, -0.56], snapBack: [0.68, -0.55, 0.265, 1.55],
  drift: [0.37, 0, 0.63, 1], impact: [0.3, 0, 0.75, 0.3],
} as const;

/** Formats a `CURVE` 4-tuple as a valid CSS `cubic-bezier(x1, y1, x2, y2)` timing function. */
export const cssBezier = (curve: readonly [number, number, number, number]): string =>
  `cubic-bezier(${curve[0]}, ${curve[1]}, ${curve[2]}, ${curve[3]})`;

/**
 * Baseline Widely Available CSS `linear()` physics-based spring curves for web micro-interactions
 * (MWG `physics-based-easing` / `natural-interactions`). Use on position/scale only — never opacity.
 * Precede with a standard `ease-out` declaration as fallback for older browsers.
 */
export const CSS_SPRING = {
  /** Crisp ~1% overshoot spring (~220 ms) for hover lifts, buttons, and chips */
  snappy: 'linear(0, 0.34 14%, 0.78 32%, 0.99 54%, 1.01 72%, 1)',
  /** Friendly ~8% overshoot spring (~300 ms) for popovers, tooltips, and badges */
  pop: 'linear(0, 0.45 15%, 1.08 35%, 0.97 55%, 1.01 75%, 1)',
} as const;

const bz = (c: readonly [number, number, number, number]) => Easing.bezier(c[0], c[1], c[2], c[3]);

export const EASE = {
  enter: bz(CURVE.enter), enterSoft: bz(CURVE.enterSoft), ui: bz(CURVE.ui), state: bz(CURVE.state),
  move: bz(CURVE.move), exit: bz(CURVE.exit), exitSoft: bz(CURVE.exitSoft), pop: bz(CURVE.pop),
  popSoft: bz(CURVE.popSoft), anticipate: bz(CURVE.anticipate), snapBack: bz(CURVE.snapBack),
  drift: bz(CURVE.drift), impact: bz(CURVE.impact), linear: Easing.linear,
} as const;

export interface SpringSpec { stiffness: number; damping: number; mass: number; }

export const SPRING = {
  snappy: { stiffness: 320, damping: 30, mass: 1 }, settle: { stiffness: 170, damping: 26, mass: 1 },
  heavy: { stiffness: 90, damping: 20, mass: 1 }, boss: { stiffness: 110, damping: 23, mass: 1.4 },
  lively: { stiffness: 260, damping: 19.5, mass: 1 }, playful: { stiffness: 220, damping: 14, mass: 1 },
  loose: { stiffness: 190, damping: 8.3, mass: 1 },
} as const satisfies Record<string, SpringSpec>;

export const dampingRatio = (s: SpringSpec): number => s.damping / (2 * Math.sqrt(s.stiffness * s.mass));

export const STAGGER = { card: 40, item: 60, word: 90, cap: 500 } as const;

export const staggerDelay = (index: number, count: number, gap: number = STAGGER.item): number => {
  const span = Math.max(0, count - 1) * gap;
  return Math.round(index * gap * (span > STAGGER.cap ? STAGGER.cap / span : 1));
};

/**
 * Accessible stagger delay: collapses cascades to `0 ms` when OS reduced motion is active
 * (eliminates sequential waiting/cascading per WCAG / Disney `accessible-motion`).
 */
export const reducedStaggerDelay = (
  index: number,
  count: number,
  gap: number = STAGGER.item,
  reduced = false,
): number => (reduced ? 0 : staggerDelay(index, count, gap));

export const cascadeDelay = (index: number, firstGap: number = STAGGER.item, shrink = 0.84): number => {
  let t = 0, gap = firstGap;
  for (let i = 0; i < index; i++) { t += gap; gap *= shrink; }
  return Math.round(Math.min(t, STAGGER.cap));
};

/** Rapid domino-pop stagger for multi-card blasts (gathers pace like cascadeDelay, bounded inside FX_BUDGET). */
export const BLAST_POP = {
  firstGapMs: 36,
  shrink: 0.88,
  minGapMs: 20,
  maxSpreadMs: 160,
  flipMaxSpreadMs: 28,
  stampMs: 250,
  burstLeadMs: 80,
  signatureTtlMs: 190,
  finaleSignatureTtlMs: 240,
} as const;

export const blastPopDelayMs = (
  index: number,
  count: number,
  maxSpreadMs: number = BLAST_POP.maxSpreadMs,
): number => {
  if (index <= 0 || count <= 1 || maxSpreadMs <= 0) return 0;
  const clampedIdx = Math.min(index, count - 1);
  let raw = 0;
  let rawTotal = 0;
  let gap: number = BLAST_POP.firstGapMs;
  for (let i = 0; i < count - 1; i++) {
    const step = Math.max(BLAST_POP.minGapMs, gap);
    rawTotal += step;
    if (i < clampedIdx) raw += step;
    gap *= BLAST_POP.shrink;
  }
  if (rawTotal <= 0) return 0;
  const scale = rawTotal > maxSpreadMs ? maxSpreadMs / rawTotal : 1;
  return Math.round(raw * scale);
};

export const blastPopTotalSpreadMs = (
  count: number,
  maxSpreadMs: number = BLAST_POP.maxSpreadMs,
): number => (count <= 1 ? 0 : blastPopDelayMs(count - 1, count, maxSpreadMs));

/** Rising wildfire stagger for multi-card burns (accelerates upward like rising heat, bounded inside FX_BUDGET). */
export const FIRE_WAVE = {
  firstGapMs: 34,
  shrink: 0.9,
  minGapMs: 18,
  maxSpreadMs: 155,
  flipMaxSpreadMs: 28,
  stampMs: 145,
  burstLeadMs: 36,
  signatureTtlMs: 225,
  finaleSignatureTtlMs: 285,
} as const;

export const fireWaveDelayMs = (
  index: number,
  count: number,
  maxSpreadMs: number = FIRE_WAVE.maxSpreadMs,
): number => {
  if (index <= 0 || count <= 1 || maxSpreadMs <= 0) return 0;
  const clampedIdx = Math.min(index, count - 1);
  let raw = 0;
  let rawTotal = 0;
  let gap: number = FIRE_WAVE.firstGapMs;
  for (let i = 0; i < count - 1; i++) {
    const step = Math.max(FIRE_WAVE.minGapMs, gap);
    rawTotal += step;
    if (i < clampedIdx) raw += step;
    gap *= FIRE_WAVE.shrink;
  }
  if (rawTotal <= 0) return 0;
  const scale = rawTotal > maxSpreadMs ? maxSpreadMs / rawTotal : 1;
  return Math.round(raw * scale);
};

export const fireWaveTotalSpreadMs = (
  count: number,
  maxSpreadMs: number = FIRE_WAVE.maxSpreadMs,
): number => (count <= 1 ? 0 : fireWaveDelayMs(count - 1, count, maxSpreadMs));

export const SCALE = { press: 0.96, pop: 1.08, reward: 1.18, slam: 1.5, windup: 0.9, starStart: 0.88 } as const;
export const SQUASH = { squash: { x: 1.2, y: 0.8 }, stretch: { x: 0.85, y: 1.15 } } as const;

export type HitTier = 0 | 1 | 2 | 3;
export type HitKind = 'throw' | 'blast' | 'zap';

export const HIT = {
  snapMs: 16, holdMs: 48, critHoldMs: 64, maxHoldMs: 145, chainHoldMs: 32, chainWindowMs: 420,
  chainGain: 0.15, chainMax: 2, starsMs: 320, vibStepMs: 16, vibDecay: 0.7, painHoldMs: 540,
  tierHoldMs: [48, 64, 96, 136] as const,
  moveMult: {
    hit: 1.0, rainbow: 1.15, surge_hit: 1.2, blast: 1.25, pinata_break: 1.25,
    laser: 0.9, ricochet: 0.85, link_burst: 0.85, parry: 1.15, perfect_parry: 1.35,
  } as const,
  defenderVibRatio: 0.22, attackerRecoilRatio: 0.28,
  defenderVibTierScale: [0.85, 1.0, 1.2, 1.45] as const,
  tierSquash: [0.84, 0.8, 0.75, 0.7] as const, tierRecoilMult: [1.0, 1.18, 1.36, 1.55] as const,
  tierRotateDeg: [12, 16, 20, 24] as const, tierHeadRotateDeg: [13, 17, 21, 25] as const,
  tierEarSplayDeg: [18, 22, 26, 28] as const,
  blastLiftMult: 0.45, blastVibYRatio: 0.16, blastRotateMinDeg: 24, blastRotateMaxDeg: 28, blastEarSplayDeg: 28,
  zapStretchY: 1.12, zapBuzzRatio: 0.5, zapTiltDeg: 4, zapEarSpikeDeg: 24,
  fighterPainSquash: 0.78, fighterPainRecoilMult: 1.15, fighterPainRotateDeg: -15,
  fighterPainHeadRotateDeg: -17, fighterPainEarDeg: 20,
} as const;

export type HitMoveKind = keyof typeof HIT.moveMult;

export const hitstopHoldMs = (tier: HitTier = 0, moveKind?: string, chain = 0): number => {
  if (chain > 0) return HIT.chainHoldMs;
  const base = HIT.tierHoldMs[Math.max(0, Math.min(3, Math.round(tier))) as HitTier];
  const mult = moveKind && Object.prototype.hasOwnProperty.call(HIT.moveMult, moveKind)
    ? HIT.moveMult[moveKind as HitMoveKind] : 1;
  return Math.min(HIT.maxHoldMs, Math.round(base * mult));
};

export const SHAKE = { decay: 0.7, firstLegMs: 24, legMs: 36, settleMs: 48 } as const;

export const geometricShakeKeyframes = (
  amp: number, legs: number, decay: number = SHAKE.decay, sign: 1 | -1 = 1,
): number[] => {
  const safeAmp = Math.abs(amp), safeLegs = Math.max(0, Math.floor(legs));
  if (safeAmp === 0 || safeLegs === 0) return [0];
  const safeDecay = Math.max(0.05, Math.min(0.99, decay));
  const out: number[] = [];
  for (let i = 0; i < safeLegs; i++) {
    out.push((i % 2 === 0 ? sign : -sign) * (Math.round(safeAmp * Math.pow(safeDecay, i) * 1000) / 1000));
  }
  out.push(0);
  return out;
};

export const geometricShake = geometricShakeKeyframes;

export const viewportShakeScale = (stageW: number): number =>
  !Number.isFinite(stageW) || stageW <= 0 ? 1 : Math.max(0.75, Math.min(1.5, stageW / 375));

export const CHEER = {
  windMs: 60, ecstaticWindMs: 32, releaseMs: 240, riseMs: 150, fallMs: 130, stretchMs: 90,
  apexExtraMs: 60, followLagMs: 32, followMs: 120, landHoldMs: 32, liftMin: 0.75, liftMax: 1.1, streakFull: 5,
} as const;

export const THROW = {
  windMs: 32, lungeMs: 32, holdMs: 96, expressionHoldMs: 520,
  windTxRatio: -0.08, windRotateDeg: -10, windScaleY: 0.86, windLeftEarDeg: 12, windRightEarDeg: -8,
  lungeTxRatio: 0.16, lungeRotateDeg: 15, lungeScaleY: 1.15, lungePawRatio: -0.11,
  lungeHeadRotateDeg: 8, recoilReboundRatio: 0.08,
} as const;

export const ENEMY_ATTACK = {
  windMs: 32, coilHoldMs: 64, strikeMs: 32, apexHoldMs: 48,
  windTxMult: 0.72, windScaleY: 0.8, windRotateDeg: 11, windPawRatio: 0.04,
  strikeTxMult: -1.65, strikeScaleY: 1.2, strikeRotateDeg: -17, strikePawRatio: -0.16, strikeHeadRotateDeg: -12,
} as const;
export const FOE_ATTACK = ENEMY_ATTACK;

export const ENEMY_REGEN = {
  dipMs: 48, dipHoldMs: 32, swellMs: 220, apexHoldMs: 140,
  dipScaleY: 0.87, dipTyRatio: 0.035, swellLiftMult: -0.82, swellScaleY: 1.13,
} as const;
export const FOE_REGEN = ENEMY_REGEN;

export const BLINK = { closeMs: 32, holdMs: 48, openMs: 48, doubleGapMs: 90 } as const;

export const CREATURE_ACTING = {
  compactSizePx: 52, compactRotateBoost: 1.25, compactFeatureScale: 1.24, compactHeadBoostScale: 1.12,
  blinkHeadSquash: 0.045, fighterCombatGazeX: 0.25, enemyCombatGazeX: -0.25,
  fighterCombatLeanX: 0.025, fighterCombatTiltDeg: 4.5, enemyCombatLeanX: -0.025, enemyCombatTiltDeg: -4.5,
} as const;

export const CREATURE_FX = {
  fidgetFastMs: 80, fidgetStepMs: 96, fidgetBreathMs: 220, fidgetDelayMs: 64,
  ambientFadeMs: 220, fighterAmbientFadeMs: 240, enemyBurstMs: 680, spinMs: 540,
  tauntDipMs: 64, tauntStepMs: 96, tauntRiseMs: 140, pokeStepMs: 80, pokeFollowMs: 120,
  entranceDropMs: 112, entranceHoldMs: 144, reliefDipMs: 80, reliefInhaleMs: 230, reliefHoldMs: 280,
  healRiseMs: 320, powerupWindMs: 104, powerupRiseMs: 200, hintHoldMs: 340, petRollMs: 120,
} as const;

export const cheerIntensity = (streak: number): number =>
  Math.max(0, Math.min(1, (streak - 1) / (CHEER.streakFull - 1)));

export const textHoldMs = (words: number): number => 500 + 300 * Math.max(1, words);

/** Payoff breath, post-payoff stillness, and short display holds (ms, Disney #9 Timing). */
export const HOLD = {
  /** Breath of stillness between a decisive act and its payoff (300–750 ms range) */
  payoffBreathMs: 300,
  /** Brief stillness after a hero payoff before secondary UI enters (100–200 ms range) */
  postPayoffMs: 140,
  /** Minimum readable flash for 1–2 word stamps */
  flashWordMs: 400,
  /** Crisp opacity reveal window for popping stars/medals */
  starFadeMs: 80,
} as const;

/** Subtle web fine-pointer 2.5D card micro-tilt tokens (`usePointerTilt`). */
export const TILT = {
  perspective: 700,
  maxDeg: 3.5,
  liftPx: 2,
  moveSmoothMs: 48,
} as const;

/** Screen & in-screen section transition displacement tokens (px, `useScreenTransition`). */
export const SCREEN_SHIFT = {
  majorPx: 40,
  minorPx: 26,
  subtlePx: 14,
  compactPx: 10,
  enterStartOpacity: 0.35,
  reducedStartOpacity: 0.45,
} as const;

export const ARC = { subtleRatio: 0.14, dramaticRatio: 0.34, uiBowPx: 12, jumpApexT: 0.46, fallToRiseRatio: 0.85 } as const;

export const sampleArcPoint = (
  fromX: number, fromY: number, toX: number, toY: number, t: number, bowPx: number, skew = 0,
): { x: number; y: number } => {
  'worklet';
  const ct = Math.max(0, Math.min(1, t));
  const dx = toX - fromX, dy = toY - fromY, len = Math.hypot(dx, dy) || 1;
  const bow = Math.sin(Math.PI * Math.max(0, Math.min(1, ct + skew * ct * (1 - ct)))) * bowPx;
  return { x: fromX + dx * ct + (-dy / len) * bow, y: fromY + dy * ct + (dx / len) * bow };
};

export const sampleJumpArcY = (t: number, liftPx: number, apexT: number = ARC.jumpApexT): number => {
  'worklet';
  const ct = Math.max(0, Math.min(1, t));
  const apex = Math.max(0.05, Math.min(0.95, apexT));
  const u = ct <= apex ? 1 - ct / apex : (ct - apex) / (1 - apex);
  const y = -liftPx * (1 - u * u);
  return y === 0 ? 0 : y;
};

export const SQUASH_TIER = {
  ui: { squashY: 0.96, stretchY: 1.03, conserve: 0.75, holdMs: 32 },
  heavy: { squashY: 0.82, stretchY: 1.09, conserve: 1.0, holdMs: 48 },
  lively: { squashY: 0.85, stretchY: 1.15, conserve: 1.0, holdMs: 32 },
  playful: { squashY: 0.78, stretchY: 1.22, conserve: 1.0, holdMs: 48 },
  cartoon: { squashY: 0.7, stretchY: 1.32, conserve: 1.0, holdMs: 64 },
} as const;

export const volumeScale = (
  scaleY: number, conserve = 1.0, minY = 0.68, maxY = 1.35,
): { scaleX: number; scaleY: number } => {
  'worklet';
  const y = Math.max(minY, Math.min(maxY, scaleY));
  return { scaleX: conserve === 1 ? 1 / y : Math.pow(1 / y, conserve), scaleY: y };
};

export const PHASE = {
  skipAnticipationUnderMs: 150, anticipationMaxShare: 0.33, followThroughMinShare: 0.58,
  uiGatherMs: 48, uiGatherScale: 0.97, bossWindMs: 48, bossCoilHoldMs: 144, bossApexHoldMs: 80,
  movingHoldScaleDelta: 0.015, movingHoldTremorPx: 1.5,
} as const;

export const OVERLAP = {
  rootMs: 0, primaryMs: 32, secondaryMs: 64, tertiaryMs: 96, uiContentMs: 48, exitContentLeadMs: 48,
  headRad: 0.68, swayRad: 0.52, leftAppendageRad: 1.28, rightAppendageRad: 1.44, tailWhipRad: 0.35, cloakTipRad: 1.72,
} as const;

export const MASS_CLASS = {
  nimble: { timeMult: 0.82, recoilMult: 1.12, squashTier: 'playful' as const, spring: 'lively' as const },
  standard: { timeMult: 1.0, recoilMult: 1.0, squashTier: 'lively' as const, spring: 'lively' as const },
  heavy: { timeMult: 1.25, recoilMult: 0.8, squashTier: 'heavy' as const, spring: 'settle' as const },
  boss: { timeMult: 1.45, recoilMult: 0.65, squashTier: 'heavy' as const, spring: 'boss' as const },
} as const;
export type MassClass = keyof typeof MASS_CLASS;

export const IDLE_LOOP = {
  creatureBreathMax: 0.04, uiAmbientScaleMax: 0.02, maxAmbientTravelRatio: 0.05, goldenSwayRatio: 0.618,
  primePeriodsMs: [2900, 3700, 5300, 7100, 11300] as const, triadPhaseRad: (Math.PI * 2) / 3,
} as const;

export const nextDeterministicUnit = (seed: number): { value: number; nextSeed: number } => {
  'worklet';
  const nextSeed = (Math.imul(seed | 0, 1664525) + 1013904223) >>> 0;
  return { value: nextSeed / 4294967296, nextSeed };
};

export const seedFromKey = (key: string): number => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h || 1;
};

export const SMEAR = { durationMs: 32, strikeScaleX: 1.24, strikeScaleY: 0.81, strikeSkewDeg: 11, flightScaleX: 1.16, flightScaleY: 0.86 } as const;
export const IMPACT_FX = { flashMs: 32, fireballMs: 144, smokeMs: 260, dissipateMs: 180, maxParticlesPerBeat: 12 } as const;

export const SECONDARY = {
  startAfterMinMs: 96, startAfterMaxMs: 192, travelRatio: 0.6,
  uiAmpMax: 0.25, cardAmpMax: 0.4, combatAmpMax: 0.6, heroAmpMax: 0.7, maxSimultaneousShare: 1 / 3,
} as const;

export const ACCESSIBLE = { fadeMs: 120, maxSafeScaleDelta: 0.05, maxFlashesPerSec: 3 } as const;

/**
 * Halves a fade duration for reduced-motion crossfades, clamped to `[64, ACCESSIBLE.fadeMs]` (`120 ms`).
 * Intended strictly for meaning-carrying fades — NEVER pass text read holds (`textHoldMs`) through
 * this helper or readable copy will be crushed to `120 ms`.
 */
export const reducedFadeMs = (ms: number): number =>
  Math.max(64, Math.min(ACCESSIBLE.fadeMs, Math.round(ms * 0.5)));

/** Back-compat alias for `reducedFadeMs` (clamped at `ACCESSIBLE.fadeMs = 120 ms` for fades only, never read holds). */
export const reducedMs = reducedFadeMs;

export const BTN_PRESS = {
  downMs: 32,
  pressInMs: 60,
  upMs: 64,
  scale: SCALE.press,
  translateY: 2,
  smallTranslateY: 1.5,
  reducedOpacity: 0.86,
} as const;

export const MODAL_MOTION = {
  backdropEnterMs: MS.feedback, backdropExitMs: exitMs(MS.feedback), enterMs: MS.quick, exitMs: exitMs(MS.quick),
  sheetEnterMs: MS.panel, sheetExitMs: exitMs(MS.panel), popInFromScale: 0.94, popOutToScale: 0.96,
  contentLagMs: OVERLAP.uiContentMs, exitContentLeadMs: OVERLAP.exitContentLeadMs,
  contentTravelY: 8, contentExitY: 6, contentExitRatio: 0.72,
} as const;

export const WEAPON_FX = {
  windMs: 64, strikeMs: 120, holdMs: 80, settleMs: 260, burstMs: 440,
  particleStaggerMs: 48, idleGlintScale: 1.02, flourishScale: 1.14, recoilDeg: 14,
} as const;

export const SPRITE_TX = {
  snapMs: 0, recoverBlendMs: 64, moodBlendMs: 64, sleepBlendMs: 96,
  swapBlendMs: 112, settleSquashY: 0.965, tempoApproachRate: 8, movingHoldStepMs: 125,
} as const;
