/**
 * Damped-Entropy Pity Bag for Summit Peak (`src/lab/entropy.ts`).
 *
 * Pure, deterministic, zero-RN-import probability regulator ported from Adventure Mode's
 * battle-tested `entropy.ts`. Guarantees exact unbiased expected trigger rates
 * `E[procs] = K * pct / 100` while enforcing a hard worst-case dry-streak ceiling:
 *
 *   maxDryStreak(pct, jitter = 0.25) = ceil(100 / ((1 - jitter) * pct))
 *
 * Ready to thread through `LabFightState.procAccum` for all probabilistic proc channels
 * (`blast`, `laser`, `fire`, `ricochet`, `echo`, `link`, `crit`).
 */

/** Symmetric uniform jitter fraction around each step (`±25%` of `effectivePct`, zero mean). */
export const LAB_ENTROPY_JITTER_FRACTION = 0.25;

/** Highest probabilistic percentage routed through damped entropy (`100%+` procs are deterministic). */
export const LAB_ENTROPY_MAX_PCT = 99;

/** Canonical Summit Peak proc channels managed by the damped-entropy pity bag. */
export const LAB_ENTROPY_CHANNELS = [
  'blast',
  'laser',
  'fire',
  'ricochet',
  'echo',
  'link',
  'crit',
] as const;

export type LabEntropyChannel = (typeof LAB_ENTROPY_CHANNELS)[number];

/** Immutable accumulator map persisted on fight state (`0 <= value < 100`). */
export type LabProcAccumulatorState = Readonly<Partial<Record<LabEntropyChannel | string, number>>>;

export interface LabEntropyRollResult {
  /** True when at least one trigger fired on this roll. */
  triggered: boolean;
  /** Number of triggers fired (`0`, `1`, or `>= 1` when `effectivePct >= 100`). */
  triggers: number;
  /** Updated finite accumulator value strictly in `[0, 100)` (never `-0` or `NaN`). */
  nextAccum: number;
  /** Updated immutable accumulator map (original state is never mutated). */
  nextState: LabProcAccumulatorState;
  /** Normalized `0..1` charge ratio (`nextAccum / 100`) for HUD/UI charge rings. */
  chargeRatio: number;
}

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const isSafeChannelKey = (key: string): boolean => typeof key === 'string' && key.length > 0 && !BLOCKED_KEYS.has(key);

const tidy = (n: number): number => {
  const rounded = Math.round(n * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
};

const clampUnitRand = (rawU: unknown): number => {
  if (typeof rawU !== 'number' || !Number.isFinite(rawU)) return 0;
  return Math.max(0, Math.min(0.999999999999, rawU));
};

const clampJitter = (jitterFraction: number): number =>
  Number.isFinite(jitterFraction)
    ? Math.max(0, Math.min(0.5, jitterFraction))
    : LAB_ENTROPY_JITTER_FRACTION;

const readSafeAccum = (state: LabProcAccumulatorState | null | undefined, kind: string): number => {
  if (!state || typeof state !== 'object' || !isSafeChannelKey(kind) || !hasOwn(state, kind)) return 0;
  const raw = state[kind];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return raw >= 100 ? 99.9999 : tidy(raw);
};

/** True when `effectivePct` lies in the probabilistic pity-bag band (`0 < pct <= 99`). */
export const shouldUseEntropy = (effectivePct: number): boolean =>
  Number.isFinite(effectivePct) && effectivePct > 0 && effectivePct <= LAB_ENTROPY_MAX_PCT;

/** Creates a fresh empty pity-bag accumulator state (`0` initial charge on every channel). */
export const createProcAccumulator = (): LabProcAccumulatorState => ({});

/**
 * Seeds each channel with a deterministic stationary phase in `[0, 100)`.
 * Ensures short fights achieve unbiased `E[procs] = K * pct / 100` from Set #1
 * (zero artificial dead-zone on low-proc weapons) while preserving hard dry-streak ceilings.
 */
export const seedProcAccumulator = (
  rand: () => number,
  channels: readonly string[] = LAB_ENTROPY_CHANNELS
): LabProcAccumulatorState => {
  const seeded: Record<string, number> = {};
  for (const ch of channels) {
    if (!isSafeChannelKey(ch)) continue;
    const u = clampUnitRand(rand());
    const val = Math.min(99.9999, tidy(u * 100));
    seeded[ch] = val === 0 ? 0 : val;
  }
  return seeded;
};

/** Returns the current `0..1` charge progress toward the next guaranteed proc. */
export const getEntropyCharge = (
  state: LabProcAccumulatorState,
  kind: LabEntropyChannel | string
): number => {
  const cur = readSafeAccum(state, kind);
  return Math.min(1, cur / 100);
};

/**
 * Computes the strict mathematical worst-case dry-streak bound (rolls until guaranteed proc)
 * even under adversarial minimum jitter (`u = 0`).
 */
export const maxEntropyDryStreak = (
  effectivePct: number,
  jitterFraction: number = LAB_ENTROPY_JITTER_FRACTION
): number => {
  if (!Number.isFinite(effectivePct) || effectivePct <= 0) return Number.POSITIVE_INFINITY;
  const j = clampJitter(jitterFraction);
  const minStep = effectivePct * (1 - j);
  if (minStep <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(1, Math.ceil(100 / minStep));
};

/**
 * Advances one proc channel by `effectivePct` using damped entropy.
 * Pure, immutable, prototype-safe, and deterministic for a given `rand` (`() => [0, 1)`).
 * Sanitizes `NaN`, `±Infinity`, negative, and out-of-range inputs without ever emitting `NaN` or `-0`.
 */
export const rollEntropyProc = (
  state: LabProcAccumulatorState,
  kind: LabEntropyChannel | string,
  effectivePct: number,
  rand: () => number,
  jitterFraction: number = LAB_ENTROPY_JITTER_FRACTION
): LabEntropyRollResult => {
  const safeState: LabProcAccumulatorState = state && typeof state === 'object' ? state : {};
  const prev = readSafeAccum(safeState, kind);

  if (!isSafeChannelKey(kind) || !Number.isFinite(effectivePct) || effectivePct <= 0) {
    const rawPrev = isSafeChannelKey(kind) && hasOwn(safeState, kind) ? safeState[kind] : undefined;
    const nextState: LabProcAccumulatorState =
      isSafeChannelKey(kind) && rawPrev !== undefined && rawPrev !== prev
        ? { ...safeState, [kind]: prev }
        : safeState;
    return {
      triggered: false,
      triggers: 0,
      nextAccum: prev,
      nextState,
      chargeRatio: Math.min(1, prev / 100),
    };
  }

  const j = clampJitter(jitterFraction);
  const u = clampUnitRand(rand());
  // Symmetric uniform jitter in [-pct * j, +pct * j] has exact zero mean.
  const jitter = (u * 2 - 1) * effectivePct * j;
  const accum = Math.max(0, prev + effectivePct + jitter);

  let triggers = Math.floor(accum / 100);
  if (!Number.isFinite(triggers) || triggers < 0) triggers = 0;

  let nextAccum = tidy(Math.max(0, accum - triggers * 100));
  if (!Number.isFinite(nextAccum) || nextAccum < 0) {
    nextAccum = 0;
  } else if (nextAccum >= 100) {
    triggers += 1;
    nextAccum = 0;
  }

  const nextState: LabProcAccumulatorState = { ...safeState, [kind]: nextAccum };
  return {
    triggered: triggers > 0,
    triggers,
    nextAccum,
    nextState,
    chargeRatio: Math.min(1, nextAccum / 100),
  };
};

/** Alias for `rollEntropyProc` for ergonomic call sites (`advanceEntropy(accum, 'blast', pct, rng)`). */
export const advanceEntropy = rollEntropyProc;

/**
 * Rolls multiple independent proc channels in deterministic order,
 * threading `LabProcAccumulatorState` immutably across every channel.
 */
export const rollEntropyBatch = (
  state: LabProcAccumulatorState,
  chances: readonly (readonly [kind: LabEntropyChannel | string, effectivePct: number])[],
  rand: () => number,
  jitterFraction: number = LAB_ENTROPY_JITTER_FRACTION
): {
  nextState: LabProcAccumulatorState;
  triggers: Record<string, number>;
} => {
  let cur = state;
  const triggers: Record<string, number> = {};
  for (const [kind, pct] of chances) {
    const res = rollEntropyProc(cur, kind, pct, rand, jitterFraction);
    cur = res.nextState;
    if (res.triggers > 0 && isSafeChannelKey(kind)) {
      triggers[kind] = (triggers[kind] ?? 0) + res.triggers;
    }
  }
  return { nextState: cur, triggers };
};
