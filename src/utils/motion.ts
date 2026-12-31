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

export const SCALE = { press: 0.96, pop: 1.08, reward: 1.18, slam: 1.5, windup: 0.9, starStart: 0.88 } as const;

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

/**
 * The Set's total in the middle of the board (`LabBigNumber`). A chain gives a hit every 80 to 275 ms, so a throw is over
 * in three frames and the rattle in seven. `rattlePx` and `rattleDeg` go by heat: a hotter number shakes harder.
 */
export const BIG_NUMBER = {
  enterFrom: 0.6, ticks: 5, tickMs: 24, liftMs: 48, dropMs: 64, slamTo: 1.45, priceTo: 0.84, spinDeg: 9, homeScale: 0.14, koDrift: 1.07,
  rattlePx: [5, 7, 10, 13, 16], rattleDeg: [2, 3, 4, 5.5, 7], rattleLegs: 4, rattleDecay: 0.6, rattleFirstMs: 16, rattleLegMs: 32,
  /** The board under the last slam, by heat. */
  slamShakePx: [3, 4, 5.5, 7, 9],
  holdMs: 620, holdBigMs: 820, holdFastMs: 420,
  /** More items to read back, more time: a touch on the board still sends it all off at once. */
  holdPerSeatMs: 60, holdSeatsMaxMs: 480,
} as const;

/** The paper spikes behind the big number. They are redrawn like stop-motion (`boilMs` a drawing), longer and wilder as the chain runs on. */
export const BIG_BURST = {
  boilMs: 48, boilFrames: 5, boilPerHeat: 2, boilPerBeat: 0.5, slamBoil: 9,
  jab: 0.16, jabPerBeat: 0.018, jabMax: 0.5, slamJab: 0.62, jabMs: 48,
  growPerBeat: 0.022, growMax: 0.26, ringMs: 260, ringTo: 1.75,
} as const;

/** What grew on a floor: each number counts up in turn. */
export const GROWTH = { gapMs: 90, countMs: 420, popTo: 1.22, hop: 6 } as const;

/**
 * A won floor, as a show (`lab/winShow.ts` turns these into a timetable): the coins fly into the purse one by one, the third
 * and the second best item land, a held breath, and the best one is slammed down. Only then does the rest come up.
 */
export const WIN_SCREEN = {
  heroFrom: 0.72, heroHop: 16,
  /** Coins: one for so many, never fewer or more than this, a note each. */
  coinWorth: 12, coinsMin: 5, coinsMax: 12, coinFirstMs: 64, coinGapMs: 48, coinFlyMs: 256, coinLift: 54, coinSpread: 74,
  purseTick: 1.07, purseSlam: 1.3,
  /** The podium. `hushMs` is the riser before the best one: an empty, lit place, and nobody on it yet. */
  podiumAfterMs: 240, placeGapMs: 256, hushMs: 368, riseMs: 208, dropMs: 96, dropPx: -72, squash: 0.78,
  /** It hits large, is held there for a moment, and only then settles to its size. */
  bestFrom: 3, bestHit: 1.5, bestSquash: 0.88, bestHoldMs: 144,
  /** The lights go out over everything but the empty place, and come back with the hit. */
  nightMs: 208, night: 0.84, dawnMs: 160, crownAfterMs: 112, crownFromPx: -46, neighbourHop: 9, shakePx: 5,
  countMs: 384, bestCountMs: 560,
  grewAfterMs: 512, riseInPx: 14, nudge: 1.045,
} as const;

/** The next foe steps in: it drops from above and lands on its feet, and only then its words come up. */
export const FOE_SCREEN = { dropPx: -46, foeFrom: 0.82, wordsAtMs: 130, wordsRisePx: 12 } as const;

/** Shop Buy, Roll & Auto Buy choreography: a steady 500 ms beat where bought cards pop, rolled cards deal in, and Shop Notes snap in at the top. */
export const SHOP_AUTO = {
  beatMs: 500,
  /** The cards are nearly as wide as the screen: more than this and a bought one leaves it. */
  buyPopScale: 1.035,
  stampFrom: 0.84,
  stampPop: 1.12,
  buyLiftPx: -5,
  buyFlashMs: MS.move,
  rollDealMs: MS.quick,
  rollDropPx: 10,
  rollStartScale: 0.95,
  rollStartOpacity: 0.25,
  beltJoinScale: 0.78,
  toolPulseScale: 0.94,
  ledgerOpenMs: MS.quick,
  ledgerOpenShiftPx: 8,
  ledgerOpenScale: 0.98,
  /** The hero's bubble grows from its tail. */
  noteOpenScale: 0.9,
  /** Something new is said: the words are there at once, and the bubble hops. */
  noteSayScale: 0.95,
  ledgerRowMs: MS.quick,
  ledgerRowDropPx: -10,
  ledgerRowScale: 0.96,
} as const;

/** "YOU WIN!" over the slow motion: two words dropped from close to the lens, 8 frames apart, then a slow push in. */
export const YOU_WIN = { from: 2.3, flat: 0.9, dropMs: 80, showMs: 48, gapMs: 128, burstLeadMs: 112, push: 1.06, maxSize: 190, wideStar: 2.1, readMs: 480 } as const;

/** A Treasure Chest found in a fight: out of its card, held up, over to the hero. */
export const CHEST_FLY = { from: 0.3, popTo: 1.3, popMs: 96, holdMs: 208, flyMs: 352, lift: 70, leanDeg: 14, noticeMs: 2200 } as const;

/** The items above the big number and the stats below it. */
export const COMBO = {
  flyMs: 128, from: 0.35, popTo: 1.62, nowScale: 1.3, popMs: 64, riseFrom: 34, gainFrom: 0.5, gainPop: 1.18, clearRise: -16,
} as const;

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

export const ENEMY_REGEN = {
  dipMs: 48, dipHoldMs: 32, swellMs: 220, apexHoldMs: 140,
  dipScaleY: 0.87, dipTyRatio: 0.035, swellLiftMult: -0.82, swellScaleY: 1.13,
} as const;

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

export const SPRITE_TX = {
  snapMs: 0, recoverBlendMs: 64, moodBlendMs: 64, sleepBlendMs: 96,
  swapBlendMs: 112, settleSquashY: 0.965, tempoApproachRate: 8, movingHoldStepMs: 125,
} as const;
