/**
 * Dynamic Enemy Dimensions Engine (1D → 2D → 3D → 4D → 5D, convex ×2 / ×2.5 / ×5 / ×6 per added trait).
 *
 * Pure, deterministic combat math & mid-fight dimension escalation:
 *  - Convex trait-count multiplier (×1, ×2, ×5, ×25, ×150) calibrated to PostHog human search times
 *    so every added trait yields a clear net DPS reward (~+35%–67% manual DPS per step), with ZERO double-dipping.
 *  - Hinted matches step down 1 trait tier (`matchDimensionTier`) so Hints stay helpful for hazards/stalls
 *    without letting "stall for 4D + spam Hints" eclipse real manual 4D skill.
 *  - Locked visual traits (`TraitLocks`) for inactive board features (e.g. Blue Bolts 1D).
 *  - Fixed-board-size in-place escalation preserving all card flags/power/links/traps
 *    while guaranteeing >= 1 selectable Set.
 *  - Conditional fast-track `DimensionGate` evaluation + slow time/move fallbacks.
 *  - Generalized Trait Surge target selection (`pickSurgeTrait`).
 *  - Parry counter possibility gating (`isParryCounterPossible`) & legacy `adaptParryRequirement`.
 *
 * Strictly acyclic leaf engine module: imports ONLY types from `./fight`.
 */
import type { AttributeName, Card, Color, Shape } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import type {
  ChallengeModifierSpec,
  DimensionGateKind,
  DimensionProfile,
  DimensionState,
  DimensionStep,
  DimensionTrait,
  FightLogLine,
  FoeDef,
  LevelDef,
  ParryRequirement,
  RunEvent,
  RunState,
  TraitLocks,
} from '../types';
import { SURGE_RULES } from '../data/rules';
import { buildDeck } from './dealer';
import { allSets, canMatchLockedCurse, hasAnySet, isCardSelectable } from './sets';
import type { Draft } from './fight';

/** Human-readable trait names for HUD chips, callouts, and replay text. */
export const TRAIT_DISPLAY_NAME: Readonly<Record<AttributeName, string>> = {
  shape: 'Shape',
  color: 'Color',
  number: 'Number',
  shading: 'Shading',
  background: 'Background',
};

/** Default Trait Surge unlock order when `DimensionProfile.surge.trait` is omitted or already active. */
export const SURGE_TRAIT_PRIORITY: readonly DimensionTrait[] = ['shading', 'number', 'shape', 'color'];

/** Priority order when a `+1 Extra Trait` Challenge Modifier unlocks a higher trait tier (4D Shading -> 5D Background). */
export const EXTRA_TRAIT_PRIORITY: readonly AttributeName[] = ['shading', 'number', 'shape', 'color', 'background'];

/**
 * Enemy Health scale automatically paired with `extraTraits: 1` so adding a trait
 * (up to ×5/×6 per match while slowing real human scanning ~3×–4×) still makes the fight
 * genuinely harder overall while feeling rewarding per landed match.
 */
export const EXTRA_TRAIT_HP_SCALE = 3.0;

/**
 * Apply Toggleable Challenge dimension modifiers (`extraTraits`, `instantMaxTraits`, `shadingSurge`)
 * onto a `DimensionProfile` deterministically (shared by `createRun` and `LevelPreview`).
 */
export const applyDimensionChallengeModifier = (
  profile: DimensionProfile,
  mod?: Pick<ChallengeModifierSpec, 'extraTraits' | 'instantMaxTraits' | 'shadingSurge'> | null
): DimensionProfile => {
  if (!mod || (!mod.extraTraits && !mod.instantMaxTraits && !mod.shadingSurge)) return profile;
  const start: AttributeName[] = [...profile.start];
  let steps: DimensionStep[] = profile.steps.map(s => ({ ...s }));
  let surge = profile.surge ? { ...profile.surge } : undefined;

  if (mod.instantMaxTraits && steps.length > 0) {
    for (const s of steps) {
      if (!start.includes(s.addTrait)) start.push(s.addTrait);
    }
    steps = [];
  }

  if (mod.extraTraits && mod.extraTraits > 0) {
    for (let k = 0; k < mod.extraTraits; k++) {
      const used = new Set<AttributeName>([...start, ...steps.map(s => s.addTrait)]);
      const nextNewTrait = EXTRA_TRAIT_PRIORITY.find(t => !used.has(t));
      if (steps.length > 0) {
        // Shift every trait up one rung while keeping the original escalation timings intact!
        const traitQueue: AttributeName[] = [...steps.map(s => s.addTrait), ...(nextNewTrait ? [nextNewTrait] : [])];
        const promoted = traitQueue.shift();
        if (promoted && !start.includes(promoted)) start.push(promoted);
        steps = steps
          .map((step, idx) => (traitQueue[idx] ? { ...step, addTrait: traitQueue[idx] } : null))
          .filter((s): s is DimensionStep => s !== null);
      } else if (nextNewTrait) {
        start.push(nextNewTrait);
      }
    }
  }

  if (surge && surge.trait && start.includes(surge.trait)) {
    const startSet = new Set<AttributeName>(start);
    const stepTrait = steps.find(s => !startSet.has(s.addTrait))?.addTrait;
    const altTrait = stepTrait ?? SURGE_TRAIT_PRIORITY.find(t => !startSet.has(t));
    surge = altTrait ? { ...surge, trait: altTrait } : undefined;
  }

  return {
    ...profile,
    start,
    steps,
    ...(surge ? { surge } : {}),
  };
};

/** Peak trait count (including `extraTraits`, `instantMaxTraits`, and Trait Surge) for safe board sizing. */
export const effectivePeakTraitCount = (
  level: Pick<LevelDef, 'rules' | 'foes'>,
  mod?: Pick<ChallengeModifierSpec, 'extraTraits' | 'instantMaxTraits' | 'shadingSurge'> | null
): number => {
  const hasSurge = Boolean(level.rules.shadingSurge || mod?.shadingSurge);
  const profiles: DimensionProfile[] = [];
  if (level.rules.dimensions) profiles.push(applyDimensionChallengeModifier(level.rules.dimensions, mod));
  for (const f of level.foes) {
    if (f.dimensions) profiles.push(applyDimensionChallengeModifier(f.dimensions, mod));
  }
  if (profiles.length === 0) {
    const base = level.rules.attributes.length + (mod?.extraTraits ?? 0);
    return Math.min(5, hasSurge && base < 4 ? base + 1 : base);
  }
  let peak = 1;
  for (const p of profiles) {
    const perm = new Set<AttributeName>([...p.start, ...p.steps.map(s => s.addTrait)]).size;
    const withSurge = (Boolean(p.surge) || hasSurge) && perm < 4 ? Math.min(4, perm + 1) : perm;
    if (withSurge > peak) peak = withSurge;
  }
  return Math.min(5, peak);
};

/**
 * Apply level-level Toggleable Challenge modifiers (`extraTraits`, `instantMaxTraits`,
 * `shadingSurge`, `timeBombs`, `snares`, `boardSizeDelta`) onto a `LevelDef` copy.
 */
export const applyChallengeModifiersToLevel = (
  rawLevel: LevelDef,
  chMod?: ChallengeModifierSpec | null
): LevelDef => {
  if (!chMod) return rawLevel;
  const needsLevelTransform = Boolean(
    chMod.timeBombs ||
      chMod.snares ||
      chMod.shadingSurge ||
      chMod.extraTraits ||
      chMod.instantMaxTraits ||
      chMod.boardSizeDelta
  );
  if (!needsLevelTransform) return rawLevel;

  const nextDims = rawLevel.rules.dimensions
    ? applyDimensionChallengeModifier(rawLevel.rules.dimensions, chMod)
    : undefined;
  const nextFoes = rawLevel.foes.some(f => Boolean(f.dimensions))
    ? rawLevel.foes.map(f =>
        f.dimensions ? { ...f, dimensions: applyDimensionChallengeModifier(f.dimensions, chMod) } : f
      )
    : rawLevel.foes;

  let nextAttributes = [...rawLevel.rules.attributes];
  if (chMod.extraTraits && !nextDims) {
    for (let k = 0; k < chMod.extraTraits; k++) {
      const nextTrait = EXTRA_TRAIT_PRIORITY.find(t => !nextAttributes.includes(t));
      if (nextTrait) nextAttributes.push(nextTrait);
    }
  } else if (nextDims) {
    const allDimTraits = new Set<AttributeName>([...nextDims.start, ...nextDims.steps.map(s => s.addTrait)]);
    for (const t of allDimTraits) {
      if (!nextAttributes.includes(t)) nextAttributes.push(t);
    }
  }

  const peakTraits = effectivePeakTraitCount(rawLevel, chMod);
  const safeFloor = peakTraits >= 5 ? 18 : peakTraits >= 4 ? 12 : 9;
  const requiredForTraits = peakTraits >= 5 ? 18 : peakTraits >= 4 ? 15 : 9;
  const rawBoard = rawLevel.rules.boardSize ?? (peakTraits >= 4 ? 15 : peakTraits >= 3 ? 12 : 9);
  const baseBoard = chMod.extraTraits ? Math.max(rawBoard, requiredForTraits) : rawBoard;
  const nextBoardSize =
    chMod.boardSizeDelta !== undefined
      ? Math.max(safeFloor, baseBoard + chMod.boardSizeDelta)
      : baseBoard;

  return {
    ...rawLevel,
    foes: nextFoes,
    rules: {
      ...rawLevel.rules,
      attributes: nextAttributes,
      boardSize: nextBoardSize,
      ...(nextDims ? { dimensions: nextDims } : {}),
      ...(chMod.shadingSurge ? { shadingSurge: true } : {}),
      ...(chMod.timeBombs || chMod.snares
        ? {
            hazards: {
              ...rawLevel.rules.hazards,
              ...(chMod.timeBombs
                ? {
                    timeBombs: rawLevel.rules.hazards?.timeBombs
                      ? {
                          every: Math.min(rawLevel.rules.hazards.timeBombs.every, chMod.timeBombs.every),
                          seconds: Math.min(rawLevel.rules.hazards.timeBombs.seconds, chMod.timeBombs.seconds),
                        }
                      : chMod.timeBombs,
                  }
                : {}),
              ...(chMod.snares
                ? {
                    snares: rawLevel.rules.hazards?.snares
                      ? { every: Math.min(rawLevel.rules.hazards.snares.every, chMod.snares.every) }
                      : chMod.snares,
                  }
                : {}),
            },
          }
        : {}),
    },
  };
};

/** Canonical fallback value for any inactive trait when `TraitLocks` omits it. */
export const DEFAULT_TRAIT_LOCK: Readonly<Record<AttributeName, string | number>> = {
  shape: ATTRIBUTE_VALUES.shape[0],           // 'oval'
  color: ATTRIBUTE_VALUES.color[0],           // 'red'
  number: ATTRIBUTE_VALUES.number[0],         // 1
  shading: ATTRIBUTE_VALUES.shading[0],       // 'solid'
  background: ATTRIBUTE_VALUES.background[0], // 'white'
};

/** Active Clarity Lens simplified attributes currently locked across the board. */
export const activeSimplifiedTraits = (s: Pick<RunState, 'simplified'>): AttributeName[] => {
  if (!s.simplified) return [];
  return s.simplified.also
    ? [s.simplified.attribute, s.simplified.also.attribute]
    : [s.simplified.attribute];
};

/**
 * Effective board dimensions used for the unified trait-count multiplier (1D..5D).
 * Clarity Lens (`s.simplified`) simplifies scanning without penalizing the player's
 * dimension multiplier (fixing the Clarity Lens self-sabotage bug).
 */
export const effectiveDimensions = (s: Pick<RunState, 'attributes' | 'simplified'>): number =>
  Math.max(1, new Set(s.attributes).size);

/**
 * Cumulative convex trait-count multipliers (×2, ×2.5, ×5, ×6 per added trait):
 * 1 Trait = ×1, 2 Traits = ×2, 3 Traits = ×5, 4 Traits = ×25, 5 Traits = ×150.
 */
export const DIMENSION_MULTIPLIERS: readonly number[] = [1, 2, 5, 25, 150] as const;

/**
 * Unified convex trait-count multiplier (ZERO exceptions):
 *  - 1 Trait  = ×1
 *  - 2 Traits = ×2    (1→2: ×2)
 *  - 3 Traits = ×5    (2→3: ×2.5)
 *  - 4 Traits = ×25   (3→4: ×5)
 *  - 5 Traits = ×150  (4→5: ×6)
 */
export const dimensionMultiplierFor = (dim: number): number => {
  const n = Math.max(1, Math.floor(dim));
  if (n <= DIMENSION_MULTIPLIERS.length) return DIMENSION_MULTIPLIERS[n - 1];
  return 150 * 6 ** (n - DIMENSION_MULTIPLIERS.length);
};

/** Exact multiplicative jump between two trait counts (e.g. 1→2 = 2, 2→3 = 2.5, 3→4 = 5, 4→5 = 6). */
export const dimensionStepMultiplier = (fromDim: number, toDim: number): number => {
  const lo = Math.max(1, Math.floor(fromDim));
  const hi = Math.max(1, Math.floor(toDim));
  if (hi === lo) return 1;
  return dimensionMultiplierFor(hi) / dimensionMultiplierFor(lo);
};

/**
 * Effective trait tier credited for a match: unassisted manual matches earn the full
 * active board tier (`1..5`), while Hinted matches step down 1 tier (`Math.max(1, dim - 1)`)
 * so Hints rescue droughts/hazards without letting Hint-spam eclipse manual 4D skill.
 */
export const matchDimensionTier = (
  s: Pick<RunState, 'attributes' | 'simplified'>,
  hinted = false
): number => {
  const base = effectiveDimensions(s);
  return hinted ? Math.max(1, base - 1) : base;
};

/**
 * Effective trait multiplier for a match (full active tier when unassisted, 1 tier lower when hinted).
 */
export const matchDimensionMultiplier = (
  s: Pick<RunState, 'attributes' | 'simplified'>,
  hinted = false
): number => dimensionMultiplierFor(matchDimensionTier(s, hinted));

/**
 * Unified trait-count multiplier for live board state (ZERO exceptions):
 * 1 Trait = ×1, 2 Traits = ×2, 3 Traits = ×5, 4 Traits = ×25, 5 Traits = ×150.
 */
export const dimensionMultiplier = (s: Pick<RunState, 'attributes' | 'simplified'>): number =>
  dimensionMultiplierFor(effectiveDimensions(s));

/** Human-readable count label for active board traits (e.g. "1 Trait", "3 Traits"). */
export const traitCountLabel = (count: number): string => {
  const n = Math.max(1, Math.floor(count));
  return n === 1 ? '1 Trait' : `${n} Traits`;
};

/** Short player-facing label for the active trait-count multiplier (e.g. "3 Traits", "4 Traits Surge", "5 Traits Storm"). */
export const dimensionLabel = (
  s: Pick<RunState, 'attributes' | 'simplified'> & Partial<Pick<RunState, 'surge' | 'passive'>>
): string => {
  const dim = effectiveDimensions(s);
  const base = traitCountLabel(dim);
  if (s.surge?.active) return `${base} Surge`;
  if ((s.passive?.stormTier ?? 0) > 0 && (s.passive?.stormAddedAttrs?.length ?? 0) > 0) {
    return `${base} Storm`;
  }
  return base;
};

/** Resolve the locked visual value for an inactive attribute. */
export const defaultLockedValue = (attr: AttributeName, locks?: TraitLocks | null): string | number => {
  if (attr === 'background') return DEFAULT_TRAIT_LOCK.background;
  const locked = locks?.[attr];
  return locked !== undefined ? locked : DEFAULT_TRAIT_LOCK[attr];
};

/** Active visual `TraitLocks` for the current wave/level, if any. */
export const activeLocksOf = (
  s: Pick<RunState, 'dimension' | 'level' | 'wave'>
): TraitLocks | undefined =>
  s.dimension?.profile.locks ??
  s.level.foes[s.wave]?.dimensions?.locks ??
  s.level.rules.dimensions?.locks;

/** Resolve the active `DimensionProfile` for a level + wave foe (per-wave `FoeDef.dimensions` overrides level). */
export const resolveWaveDimensionProfile = (level: LevelDef, foe?: FoeDef): DimensionProfile | null =>
  foe?.dimensions ?? level.rules.dimensions ?? null;

/** Opening active attributes for a level + wave foe. */
export const resolveStartingAttributes = (level: LevelDef, foe?: FoeDef): AttributeName[] => {
  const profile = resolveWaveDimensionProfile(level, foe);
  if (profile && profile.start.length > 0) {
    return [...new Set(profile.start)];
  }
  return [...level.rules.attributes];
};

/** Initialize `DimensionState` for a wave (returns `null` on static levels with no `DimensionProfile`). */
export const initDimensionState = (level: LevelDef, foe?: FoeDef): DimensionState | null => {
  const profile = resolveWaveDimensionProfile(level, foe);
  if (!profile) return null;
  const start: AttributeName[] =
    profile.start.length > 0
      ? [...new Set(profile.start)]
      : [...level.rules.attributes];
  return {
    profile,
    unlockedTraits: start,
    nextStepIndex: 0,
    waveElapsedMs: 0,
    waveMatches: 0,
    gateProgress: 0,
    surgeTrait: null,
  };
};

/** True if `attr` is permanently active on this wave (never stripped when Surge or Storm ends). */
export const isPermanentlyUnlockedTrait = (
  s: Pick<RunState, 'level' | 'dimension'>,
  attr: AttributeName
): boolean => {
  if (s.dimension) return s.dimension.unlockedTraits.includes(attr);
  return s.level.rules.attributes.includes(attr);
};

/** Next pending `DimensionStep` on the current wave, or `null` if all steps have escalated. */
export const currentDimensionStep = (s: Pick<RunState, 'dimension'>): DimensionStep | null => {
  const dim = s.dimension;
  if (!dim) return null;
  return dim.profile.steps[dim.nextStepIndex] ?? null;
};

/**
 * Pick which inactive trait a Trait Surge should temporarily unlock:
 *  1. Explicit `profile.surge.trait` if inactive.
 *  2. First inactive trait in `['shading', 'number', 'shape', 'color']`.
 *  3. `null` if all 4 playable traits are already active.
 */
export const pickSurgeTrait = (
  s: Pick<RunState, 'attributes' | 'dimension'>
): AttributeName | null => {
  const preferred = s.dimension?.profile.surge?.trait;
  if (preferred && !s.attributes.includes(preferred)) return preferred;
  return SURGE_TRAIT_PRIORITY.find(t => !s.attributes.includes(t)) ?? null;
};

export interface ParryAvailabilityContext {
  attributes: readonly AttributeName[];
  locks?: TraitLocks | null;
  simplified?: RunState['simplified'] | null;
  banishedColors?: readonly Color[];
  banishedShapes?: readonly Shape[];
  forbid123?: boolean;
}

/**
 * True when the fight's active dimensions, visual locks, Clarity Lens simplifications,
 * and active trait banishments theoretically allow `req` to be fulfilled by a valid Set.
 * When false, the foe must NOT trigger that counter wind-up (and any active wind-up
 * that becomes impossible mid-fight cancels cleanly back to `calm`).
 */
export const isParryCounterPossible = (
  req: ParryRequirement,
  ctx: ParryAvailabilityContext
): boolean => {
  const uniqueActive = [...new Set<AttributeName>(ctx.attributes)];
  const active = new Set<AttributeName>(uniqueActive);
  if (active.size === 0) return false;

  const forced = new Map<AttributeName, string | number>();
  if (ctx.simplified) {
    if (active.has(ctx.simplified.attribute)) {
      forced.set(ctx.simplified.attribute, ctx.simplified.value);
    }
    if (ctx.simplified.also && active.has(ctx.simplified.also.attribute)) {
      forced.set(ctx.simplified.also.attribute, ctx.simplified.also.value);
    }
  }

  const rawBanColors = new Set<Color>(ctx.banishedColors ?? []);
  const banColors = rawBanColors.size < ATTRIBUTE_VALUES.color.length ? rawBanColors : new Set<Color>();
  const rawBanShapes = new Set<Shape>(ctx.banishedShapes ?? []);
  const banShapes = rawBanShapes.size < ATTRIBUTE_VALUES.shape.length ? rawBanShapes : new Set<Shape>();
  const forbid123 = Boolean(ctx.forbid123);

  const canDiffer = (attr: AttributeName): boolean => {
    if (!active.has(attr) || forced.has(attr)) return false;
    if (attr === 'color' && banColors.size > 0) return false;
    if (attr === 'shape' && banShapes.size > 0) return false;
    if (attr === 'number' && forbid123) return false;
    return true;
  };

  let diffCapableCount = 0;
  for (const attr of uniqueActive) {
    if (canDiffer(attr)) diffCapableCount++;
  }

  switch (req.kind) {
    case 'any':
      return true;
    case 'color':
      if (banColors.has(req.color)) return false;
      if (!active.has('color')) return false;
      if (forced.has('color')) return forced.get('color') === req.color;
      return true;
    case 'shape':
      if (banShapes.has(req.shape)) return false;
      if (!active.has('shape')) return false;
      if (forced.has('shape')) return forced.get('shape') === req.shape;
      return true;
    case 'same_number':
      return active.has('number');
    case 'diff_number':
      return canDiffer('number');
    case 'all_different':
      return uniqueActive.length >= 1 && diffCapableCount === uniqueActive.length;
    case 'exact_same':
      return req.count >= 0 && uniqueActive.length > req.count && diffCapableCount >= uniqueActive.length - req.count;
    case 'exact_diff':
      return req.count > 0 && uniqueActive.length >= req.count && diffCapableCount >= req.count;
  }
};

/**
 * Legacy helper: adapt a foe's `ParryRequirement` for `activeAttrs` + `locks`
 * (falling back to `{ kind: 'any' }` when impossible). Combat wind-up gating uses
 * `isParryCounterPossible` so impossible counters simply do not trigger.
 */
export const adaptParryRequirement = (
  req: ParryRequirement,
  activeAttrs: readonly AttributeName[],
  locks?: TraitLocks | null,
  simplified?: RunState['simplified'] | null
): ParryRequirement => {
  if (req.kind === 'any') return req;
  return isParryCounterPossible(req, { attributes: activeAttrs, locks, simplified }) ? req : { kind: 'any' };
};

// ─── Internal Helpers (zero fight.ts runtime dependency) ────────────────────

const stripDeckCard = (c: Card): Card => ({
  id: c.id,
  shape: c.shape,
  color: c.color,
  number: c.number,
  shading: c.shading,
  ...(c.background ? { background: c.background } : {}),
  selected: false,
});

const withAttr = (c: Card, attr: AttributeName, value: string | number): Card =>
  ({ ...c, [attr]: value }) as Card;

const attrOf = (c: Card, attr: AttributeName): string | number =>
  attr === 'background' ? c.background ?? 'white' : c[attr];

const emitDimensionEvent = (d: Draft, amount: number, trait: AttributeName): void => {
  d.eventSeq += 1;
  const ev: RunEvent = { id: d.eventSeq, type: 'dimension_up', amount, text: trait };
  if (d._clock) ev.clock = true;
  if (!d._eventsCloned) {
    d.events = d.events.slice();
    d._eventsCloned = true;
  }
  d.events.push(ev);
  if (d.events.length > 60) d.events.shift();
  const line: FightLogLine = { type: 'dimension_up', amount, text: trait };
  d._lines.push(line);
};

const reflashVeiled = (d: Draft, ms = 1500): void => {
  if (!d.board.some(c => c.veiled)) return;
  const until = d.elapsedMs + ms;
  d.board = d.board.map(c => (c.veiled ? { ...c, veiled: false, veiledFlashUntilMs: until } : c));
};

const pruneSimplified = (d: Draft, removedAttrs: readonly AttributeName[]): void => {
  if (!d.simplified || removedAttrs.length === 0) return;
  const primaryRemoved = removedAttrs.includes(d.simplified.attribute);
  const alsoRemoved = d.simplified.also ? removedAttrs.includes(d.simplified.also.attribute) : false;
  if (!primaryRemoved && !alsoRemoved) return;
  if (primaryRemoved) {
    if (d.simplified.also && !alsoRemoved) {
      d.simplified = {
        attribute: d.simplified.also.attribute,
        value: d.simplified.also.value,
        remainingMs: d.simplified.remainingMs,
      };
    } else {
      d.simplified = null;
    }
  } else if (alsoRemoved) {
    const { also: _dropped, ...rest } = d.simplified;
    d.simplified = rest;
  }
};

// ─── Board & Deck Mutation Primitives ───────────────────────────────────────

/**
 * Mutate every live (non-replacing) card on `d.board` in-place to random valid
 * values of `attr` while:
 *  - keeping board size strictly FIXED,
 *  - preserving ALL card flags/power/links/traps/burns/cairns/embers/veiled,
 *  - guaranteeing >= 1 selectable Set on the live board, and
 *  - ensuring visible variation on `attr` when >= 2 live cards exist.
 */
export const mutateBoardForTrait = (
  d: Draft,
  attr: AttributeName,
  opts: { ensureVariation?: boolean } = {}
): void => {
  const values = ATTRIBUTE_VALUES[attr] as readonly (string | number)[];
  const base = d.board;
  const allowLockedCurse = canMatchLockedCurse(d);
  const ensureVariation = opts.ensureVariation ?? true;
  const replacingSet = new Set(d.replacing);
  const liveOf = (board: readonly Card[]) => board.filter(c => !replacingSet.has(c.id));
  const locks = activeLocksOf(d);
  const lockedBaseline = defaultLockedValue(attr, locks);

  for (let attempt = 0; attempt < 24; attempt++) {
    const nextBoard = base.map(c =>
      replacingSet.has(c.id) ? c : withAttr(c, attr, d._rng.pick(values))
    );
    const live = liveOf(nextBoard);
    if (live.length < 3) {
      d.board = nextBoard;
      return;
    }
    const varied =
      !ensureVariation ||
      live.length < 2 ||
      new Set(live.map(c => attrOf(c, attr))).size >= 2 ||
      live.some(c => attrOf(c, attr) !== lockedBaseline);
    if (varied && hasAnySet(live, d.attributes, allowLockedCurse)) {
      d.board = nextBoard;
      return;
    }
  }

  // Deterministic fallback: pick a valid Set under previous attributes and force valid values of `attr`
  const prevAttrs = d.attributes.filter(a => a !== attr);
  const liveBase = liveOf(base).filter(c => isCardSelectable(c, allowLockedCurse));
  const fallbackAttrs = prevAttrs.length > 0 ? prevAttrs : d.attributes;
  const sets = allSets(liveBase, fallbackAttrs, allowLockedCurse);

  // Start from one varied random roll so non-Set cards still vary visibly
  let candidate = base.map(c =>
    replacingSet.has(c.id) ? c : withAttr(c, attr, d._rng.pick(values))
  );
  if (sets.length > 0) {
    const chosen = d._rng.pick(sets);
    const shuffledVals = d._rng.shuffle([...values]);
    const assigned = new Map<string, string | number>();
    // Assign 3 distinct values [v0, v1, v2] to guarantee both a valid Set and visible variation!
    chosen.forEach((c, idx) => {
      assigned.set(c.id, shuffledVals[idx % shuffledVals.length]);
    });
    candidate = candidate.map(c => (assigned.has(c.id) ? withAttr(c, attr, assigned.get(c.id)!) : c));
  }
  d.board = candidate;
};

/**
 * Rebuild `d.deck` so future refills vary over all currently active `d.attributes`
 * while preserving `activeLocksOf(d)` on still-inactive traits.
 */
export const enrichDeckForActiveTraits = (d: Draft): void => {
  const locks = activeLocksOf(d);
  const fresh = buildDeck(d.level, d.attributes, locks).map(stripDeckCard);
  d.deck = d._rng.shuffle(fresh);
};

// ─── Escalation Engine ──────────────────────────────────────────────────────

/**
 * Escalate the fight by unlocking `step.addTrait`:
 *  - Board size stays FIXED.
 *  - Live cards mutate in-place for `step.addTrait` (preserving all flags, guaranteeing >= 1 Set).
 *  - Draw deck is enriched to vary over the new active traits while respecting remaining `locks`.
 *  - Emits `'dimension_up'` with `amount = effectiveDimensions(d)` and `text = step.addTrait`.
 */
export const escalateDimension = (d: Draft, step: DimensionStep): boolean => {
  const dim = d.dimension;
  if (!dim) return false;
  const trait = step.addTrait;
  const alreadyInAttrs = d.attributes.includes(trait);
  const nextUnlocked = dim.unlockedTraits.includes(trait)
    ? dim.unlockedTraits
    : [...dim.unlockedTraits, trait];

  if (!alreadyInAttrs) {
    d.attributes = [...d.attributes, trait];
  }

  // If this trait was temporarily unlocked by Surge, promote it to permanent so endSurge won't revert it
  if (d.surge?.surgeTrait === trait) {
    d.surge = { ...d.surge, surgeTrait: null };
  }
  // Once all 4 surgeable traits are permanently unlocked, retire Surge cleanly so no ghost ×1.00 surges loop
  const preferredSurge = dim.profile.surge?.trait;
  const hasUnreachedSurgeTrait =
    (preferredSurge !== undefined && !nextUnlocked.includes(preferredSurge)) ||
    SURGE_TRAIT_PRIORITY.some(t => !nextUnlocked.includes(t));
  if (d.surge && !hasUnreachedSurgeTrait) {
    d.surge = null;
  }

  d.dimension = {
    ...dim,
    unlockedTraits: nextUnlocked,
    nextStepIndex: dim.nextStepIndex + 1,
    gateProgress: 0,
    surgeTrait: d.surge?.active ? (d.surge.surgeTrait ?? null) : null,
    lastEscalatedAtMs: d.elapsedMs,
    lastUnlockedTrait: trait,
  };

  if (!alreadyInAttrs) {
    mutateBoardForTrait(d, trait, { ensureVariation: true });
    reflashVeiled(d, 1500);
  }
  enrichDeckForActiveTraits(d);

  emitDimensionEvent(d, effectiveDimensions(d), trait);
  return true;
};

/**
 * Advance wave dimension clock by `activeMs` (paused while frozen).
 * Escalates when `step.atSec` OR `step.gate.fallbackSec` is reached.
 */
export const tickDimension = (d: Draft, activeMs: number): boolean => {
  if (!d.dimension || d.openingTutorial || d.status !== 'playing' || activeMs <= 0) return false;
  d.dimension = { ...d.dimension, waveElapsedMs: d.dimension.waveElapsedMs + activeMs };

  let escalated = false;
  let guard = 0;
  while (d.dimension && guard++ < d.dimension.profile.steps.length) {
    const step = d.dimension.profile.steps[d.dimension.nextStepIndex];
    if (!step) break;
    const sec = d.dimension.waveElapsedMs / 1000;
    const hitTime = step.atSec !== undefined && sec >= step.atSec;
    const hitFallback = step.gate?.fallbackSec !== undefined && sec >= step.gate.fallbackSec;
    if (!hitTime && !hitFallback) break;
    if (escalateDimension(d, step)) escalated = true;
  }
  return escalated;
};

export interface DimensionMatchContext {
  matched: readonly Card[];
  auto: boolean;
  allUnique: boolean;
  rainbow: boolean;
  sameColor: boolean;
  sameShape: boolean;
  numberMode: 'same' | 'diff' | 'none';
  combo: number;
  parryLanded: boolean;
  trapsDefusedDelta: number;
  linksDestroyedDelta: number;
  ignitedDelta: number;
  bonusCardsMatchedDelta: number;
}

const hasActiveSameTrait = (d: Pick<RunState, 'attributes' | 'simplified'>, ctx: DimensionMatchContext): boolean => {
  const simp = activeSimplifiedTraits(d);
  const active = d.attributes.filter(a => !simp.includes(a));
  const concrete = ctx.matched.filter(c => !c.isWild);
  for (const attr of active) {
    if (attr === 'color' && ctx.sameColor) return true;
    if (attr === 'shape' && ctx.sameShape) return true;
    if (attr === 'number' && ctx.numberMode === 'same') return true;
    if (
      (attr === 'shading' || attr === 'background') &&
      (concrete.length <= 1 || concrete.every(c => attrOf(c, attr) === attrOf(concrete[0], attr)))
    ) {
      return true;
    }
  }
  return false;
};

const gateDeltaForMatch = (
  d: Pick<RunState, 'attributes' | 'simplified'>,
  kind: DimensionGateKind,
  ctx: DimensionMatchContext
): { mode: 'add' | 'max'; value: number } => {
  switch (kind) {
    case 'ignite_cards':
      return { mode: 'add', value: Math.max(0, ctx.ignitedDelta) };
    case 'all_unique_sets':
      return { mode: 'add', value: ctx.allUnique ? 1 : 0 };
    case 'combo_reach':
      return { mode: 'max', value: ctx.combo };
    case 'parry_landed':
      return { mode: 'add', value: ctx.parryLanded ? 1 : 0 };
    case 'defuse_traps':
      return { mode: 'add', value: Math.max(0, ctx.trapsDefusedDelta) };
    case 'destroy_links':
      return { mode: 'add', value: Math.max(0, ctx.linksDestroyedDelta) };
    case 'same_trait_sets':
      return { mode: 'add', value: hasActiveSameTrait(d, ctx) ? 1 : 0 };
    case 'rainbow_sets':
      return { mode: 'add', value: ctx.rainbow ? 1 : 0 };
    case 'bonus_cards':
      return { mode: 'add', value: Math.max(0, ctx.bonusCardsMatchedDelta) };
  }
};

/**
 * Evaluate conditional fast-track gates and move-based escalation triggers after a match.
 * Does nothing when the foe is already KO'd or during the 1-1 opening tutorial.
 */
export const advanceDimensionOnMatch = (d: Draft, ctx: DimensionMatchContext): boolean => {
  if (!d.dimension || d.openingTutorial || d.status !== 'playing' || d.foeHp <= 0) return false;
  const nextMatches = ctx.auto ? d.dimension.waveMatches : d.dimension.waveMatches + 1;
  d.dimension = { ...d.dimension, waveMatches: nextMatches };

  let escalated = false;
  let guard = 0;
  while (d.dimension && guard++ < d.dimension.profile.steps.length) {
    const step = d.dimension.profile.steps[d.dimension.nextStepIndex];
    if (!step) break;

    if (step.gate && guard === 1) {
      const curProgress: number = d.dimension.gateProgress;
      const delta = gateDeltaForMatch(d, step.gate.kind, ctx);
      const nextProgress: number =
        delta.mode === 'max'
          ? Math.max(curProgress, delta.value)
          : curProgress + delta.value;
      if (nextProgress !== curProgress) {
        d.dimension = { ...d.dimension, gateProgress: nextProgress };
      }
    }

    const hitGate = step.gate !== undefined && d.dimension.gateProgress >= step.gate.target;
    const hitMoves = step.atMoves !== undefined && d.dimension.waveMatches >= step.atMoves;
    const hitFallbackMoves =
      step.gate?.fallbackMoves !== undefined && d.dimension.waveMatches >= step.gate.fallbackMoves;
    if (!hitGate && !hitMoves && !hitFallbackMoves) break;
    if (escalateDimension(d, step)) escalated = true;
  }
  return escalated;
};

/**
 * Reconcile dimension state on `NEXT_WAVE`.
 * If the incoming (or outgoing) foe defines a per-wave `FoeDef.dimensions` override
 * (e.g. Hydra Heads 1/2/3), resets attributes/locks/board/deck cleanly while keeping
 * board size fixed and preserving card flags/power/links. Otherwise preserves level-wide
 * dimension progression seamlessly across waves.
 */
export const resetDimensionForWave = (d: Draft, nextFoe: FoeDef): void => {
  if (d.openingTutorial) return;
  const prevFoe = d.level.foes[d.wave - 1];
  const prevHadOverride = Boolean(prevFoe?.dimensions);
  const nextHasOverride = Boolean(nextFoe.dimensions);
  if (!prevHadOverride && !nextHasOverride) return;

  const prevAttrs = [...d.attributes];
  const nextDim = initDimensionState(d.level, nextFoe);
  const nextAttrs = resolveStartingAttributes(d.level, nextFoe);
  const nextLocks = nextDim?.profile.locks ?? d.level.rules.dimensions?.locks;

  d.dimension = nextDim;
  d.attributes = nextAttrs;

  const removed = prevAttrs.filter(a => !nextAttrs.includes(a));
  const added = nextAttrs.filter(a => !prevAttrs.includes(a));
  if (removed.length > 0) {
    pruneSimplified(d, removed);
    d.board = d.board.map(c => {
      let updated = c;
      for (const a of removed) {
        const lockedVal = defaultLockedValue(a, nextLocks);
        if (attrOf(updated, a) !== lockedVal) {
          updated = withAttr(updated, a, lockedVal);
        }
      }
      return updated;
    });
  }
  for (const a of added) {
    mutateBoardForTrait(d, a, { ensureVariation: true });
  }

  // Ensure >= 1 valid Set remains on the reconciled wave board without breaking active Clarity Lens (`d.simplified`)
  const allowLockedCurse = canMatchLockedCurse(d);
  const live = d.board.filter(c => !d.replacing.includes(c.id));
  if (live.length >= 3 && !hasAnySet(live, d.attributes, allowLockedCurse) && nextAttrs.length > 0) {
    const simplifiedTraits = new Set(activeSimplifiedTraits(d));
    const nonSimplified = nextAttrs.filter(a => !simplifiedTraits.has(a));
    const rescueTrait =
      nonSimplified.length > 0 ? nonSimplified[nonSimplified.length - 1] : nextAttrs[nextAttrs.length - 1];
    if (simplifiedTraits.has(rescueTrait)) {
      pruneSimplified(d, [rescueTrait]);
    }
    mutateBoardForTrait(d, rescueTrait, { ensureVariation: true });
  }

  enrichDeckForActiveTraits(d);
  reflashVeiled(d, 1500);

  // Re-initialize surge if the new wave's profile or level enables surge
  const surgeSpec = nextDim?.profile.surge;
  if (surgeSpec || d.level.rules.shadingSurge) {
    const calmMs = surgeSpec?.calmMs ?? SURGE_RULES.calmMs;
    const surgeMs = surgeSpec?.surgeMs ?? SURGE_RULES.surgeMs;
    d.surge = {
      active: false,
      msLeft: calmMs,
      count: 0,
      sets: 0,
      surgeTrait: null,
      calmMs,
      surgeMs,
    };
  } else {
    d.surge = null;
  }
};

/**
 * Pure helper for `bot.ts`: returns true when matching `set` actively advances
 * the current pending `DimensionGate` on `s.dimension`.
 */
export const setAdvancesDimensionGate = (
  s: RunState,
  set: readonly Card[],
  slots: readonly number[],
  linkedSlots: ReadonlySet<number>,
  trapIds?: { bombs: ReadonlySet<string>; defusers: ReadonlySet<string> }
): boolean => {
  const step = currentDimensionStep(s);
  const gate = step?.gate;
  if (!gate || !s.dimension || s.dimension.gateProgress >= gate.target) return false;

  const simp = activeSimplifiedTraits(s);
  const active = s.attributes.filter(a => !simp.includes(a));
  const concrete = set.filter(c => !c.isWild);

  switch (gate.kind) {
    case 'all_unique_sets':
      return active.length > 0 && active.every(a => new Set(concrete.map(c => attrOf(c, a))).size === concrete.length);
    case 'rainbow_sets':
      return active.includes('color') && new Set(concrete.map(c => c.color)).size === concrete.length;
    case 'same_trait_sets':
      return active.some(a => concrete.length <= 1 || concrete.every(c => attrOf(c, a) === attrOf(concrete[0], a)));
    case 'bonus_cards':
      return set.some(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo));
    case 'destroy_links':
      return slots.some(i => linkedSlots.has(i));
    case 'defuse_traps':
      return trapIds ? set.some(c => trapIds.bombs.has(c.id) || trapIds.defusers.has(c.id)) : false;
    case 'parry_landed':
      if (!s.parry || s.parry.phase !== 'windup') return false;
      return true;
    case 'combo_reach':
    case 'ignite_cards':
      return false;
  }
};
