/**
 * Generalized Trait Surge (expanding Shading Surge) & Self-Triggered Shading / Quench.
 *
 * During a Surge window, an extra inactive trait (`DimensionProfile.surge.trait`,
 * defaulting to `'shading'` if inactive else next inactive trait in
 * `['shading', 'number', 'shape', 'color']`) temporarily switches ON across live
 * board cards (guaranteeing >= 1 Set) for `surgeMs`, delivering the pure +1 trait
 * step jump (×2 / ×2.5 / ×5 / ×6) via `dimensionMultiplier` with zero double-dipping, then reverts
 * cleanly to its locked value on `endSurge`.
 */
import type { AttributeName, Card } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import { getEffectiveSurgeRules } from './devOverrides';
import type { DimensionSurgeSpec, SurgeState } from '../types';
import {
  activeLocksOf,
  defaultLockedValue,
  dimensionStepMultiplier,
  effectiveDimensions,
  isPermanentlyUnlockedTrait,
  mutateBoardForTrait,
  pickSurgeTrait,
  SURGE_TRAIT_PRIORITY,
  TRAIT_DISPLAY_NAME,
} from './dimensions';
import { bumpSynergy, emit, pruneSimplifiedAttributes, reflashVeiledShells, type Draft } from './fight';

const SOLID = ATTRIBUTE_VALUES.shading[0];

export const initialSurge = (spec?: DimensionSurgeSpec): SurgeState => {
  const rules = getEffectiveSurgeRules();
  return {
    active: false,
    msLeft: spec?.calmMs ?? rules.calmMs,
    count: 0,
    sets: 0,
    surgeTrait: null,
    ...(spec?.calmMs !== undefined ? { calmMs: spec.calmMs } : {}),
    ...(spec?.surgeMs !== undefined ? { surgeMs: spec.surgeMs } : {}),
  };
};

/** Extra Set multiplier on top of the pure +1 trait step jump (`SURGE_RULES.multiplier = 1`). */
export const surgeMultiplier = (d: Draft): number => (d.surge?.active ? getEffectiveSurgeRules().multiplier : 1);

/** Extra flat base damage during a surge (`SURGE_RULES.flatBonus = 0`). */
export const surgeFlatBonus = (d: Draft): number => (d.surge?.active ? getEffectiveSurgeRules().flatBonus : 0);

/** Give every live (non-replacing) board card a shading, keeping at least one Set on the board. */
export const shadeBoard = (d: Draft) => {
  mutateBoardForTrait(d, 'shading', { ensureVariation: true });
};

const cardAttrValue = (c: Card, attr: AttributeName): string | number =>
  attr === 'background' ? c.background ?? 'white' : c[attr];

const withCardAttr = (c: Card, attr: AttributeName, value: string | number): Card =>
  ({ ...c, [attr]: value }) as Card;

const hasRemainingPermanentSurgeTrait = (d: Draft): boolean => {
  const preferred = d.dimension?.profile.surge?.trait;
  if (preferred && !isPermanentlyUnlockedTrait(d, preferred)) return true;
  return SURGE_TRAIT_PRIORITY.some(t => !isPermanentlyUnlockedTrait(d, t));
};

const retireExhaustedSurge = (d: Draft): void => {
  d.surge = null;
  if (d.dimension && d.dimension.surgeTrait !== null) {
    d.dimension = { ...d.dimension, surgeTrait: null };
  }
};

const startSurge = (d: Draft, surge: SurgeState) => {
  const trait = pickSurgeTrait(d);
  if (!trait || d.attributes.includes(trait)) {
    // Never fire a ghost ×1.00 / +0 surge when no inactive surgeable trait exists.
    if (!hasRemainingPermanentSurgeTrait(d)) {
      retireExhaustedSurge(d);
    } else {
      // All surgeable traits are only temporarily active (e.g. Shading override or Storm); hold calm until one reverts.
      d.surge = { ...surge, active: false, msLeft: Math.max(1000, getEffectiveSurgeRules().warnMs), surgeTrait: null };
    }
    return;
  }
  const surgeMs = surge.surgeMs ?? d.dimension?.profile.surge?.surgeMs ?? getEffectiveSurgeRules().surgeMs;
  const effBefore = effectiveDimensions(d);

  d.surge = {
    ...surge,
    active: true,
    msLeft: surgeMs,
    count: surge.count + 1,
    surgeTrait: trait,
  };
  if (d.dimension) {
    d.dimension = { ...d.dimension, surgeTrait: trait };
  }
  d.attributes = [...d.attributes, trait];
  mutateBoardForTrait(d, trait, { ensureVariation: true });
  reflashVeiledShells(d, 1500);
  if (trait === 'shading') {
    d.fightMetrics.shadingTriggered += 1;
    bumpSynergy(d, 'shading', 1);
  }
  const stepMult = dimensionStepMultiplier(effBefore, effectiveDimensions(d));
  emit(d, 'surge_start', stepMult, TRAIT_DISPLAY_NAME[trait]);
};

const endSurge = (d: Draft, surge: SurgeState) => {
  const calmMs = surge.calmMs ?? d.dimension?.profile.surge?.calmMs ?? getEffectiveSurgeRules().calmMs;
  const trait = surge.surgeTrait ?? d.dimension?.surgeTrait ?? null;
  d.surge = { ...surge, active: false, msLeft: calmMs, surgeTrait: null };
  if (d.dimension) {
    d.dimension = { ...d.dimension, surgeTrait: null };
  }
  if (trait) {
    const overrideStillOn =
      trait === 'shading' && d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs;
    const stormKeepsTrait = d.passive.stormAddedAttrs.includes(trait);
    const permanent = isPermanentlyUnlockedTrait(d, trait);
    if (!overrideStillOn && !stormKeepsTrait && !permanent && d.attributes.includes(trait)) {
      const lockedVal = defaultLockedValue(trait, activeLocksOf(d));
      d.attributes = d.attributes.filter(a => a !== trait);
      d.board = d.board.map(c => (cardAttrValue(c, trait) === lockedVal ? c : withCardAttr(c, trait, lockedVal)));
      pruneSimplifiedAttributes(d, [trait]);
      reflashVeiledShells(d, 1500);
    }
  }
  if (!hasRemainingPermanentSurgeTrait(d)) {
    retireExhaustedSurge(d);
  }
  emit(d, 'surge_end', undefined, trait ? TRAIT_DISPLAY_NAME[trait] : undefined);
};

/**
 * Self-triggered Shading (`{ do: 'triggerShading', ms }`): switches Shading ON for `ms`
 * on any board, assigns valid shadings with a guaranteed Set, and emits `shading_on`.
 */
export const triggerShading = (d: Draft, ms: number): boolean => {
  if (ms <= 0) return false;
  const lockedShading = defaultLockedValue('shading', activeLocksOf(d));
  const alreadyShaded =
    d.attributes.includes('shading') &&
    d.board.some(c => !d.replacing.includes(c.id) && c.shading !== lockedShading);
  d.shadingOverrideUntilMs = Math.max(d.shadingOverrideUntilMs ?? 0, d.elapsedMs + ms);
  if (!d.attributes.includes('shading')) {
    d.attributes = [...d.attributes, 'shading'];
  }
  if (!alreadyShaded) {
    shadeBoard(d);
    reflashVeiledShells(d, 1500);
  }
  d.fightMetrics.shadingTriggered += 1;
  bumpSynergy(d, 'shading', 1);
  emit(d, 'shading_on', ms);
  return true;
};

/**
 * Flatten/quench Shading back to Solid (or locked shading) immediately (`{ do: 'quenchShading' }`),
 * emitting `shading_quenched`. On native 4-trait boards with no active Surge/override,
 * requires at least one non-Solid card on board so an already-flattened board cannot be farmed.
 */
export const quenchShading = (d: Draft): boolean => {
  const lockedShading = defaultLockedValue('shading', activeLocksOf(d)) as Card['shading'];
  const resetVal = isPermanentlyUnlockedTrait(d, 'shading') ? SOLID : lockedShading;
  const surgeIsShading = Boolean(d.surge?.active && (d.surge.surgeTrait ?? 'shading') === 'shading');
  const hasNonLocked = d.board.some(c => c.shading !== resetVal);
  const isActive =
    surgeIsShading ||
    (d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs) ||
    (d.attributes.includes('shading') && hasNonLocked);
  if (!isActive) return false;

  d.shadingOverrideUntilMs = undefined;
  if (surgeIsShading && d.surge) {
    const calmMs = d.surge.calmMs ?? d.dimension?.profile.surge?.calmMs ?? getEffectiveSurgeRules().calmMs;
    d.surge = { ...d.surge, active: false, msLeft: calmMs, surgeTrait: null };
    if (d.dimension) d.dimension = { ...d.dimension, surgeTrait: null };
  }
  if (!isPermanentlyUnlockedTrait(d, 'shading') && !d.passive.stormAddedAttrs.includes('shading')) {
    d.attributes = d.attributes.filter(a => a !== 'shading');
  }
  d.board = d.board.map(c => (c.shading === resetVal ? c : { ...c, shading: resetVal }));
  pruneSimplifiedAttributes(d, ['shading']);
  reflashVeiledShells(d, 1500);
  d.fightMetrics.shadingQuenched += 1;
  bumpSynergy(d, 'shading', 1);
  emit(d, 'shading_quenched');
  return true;
};

/** Dev/sandbox helper: explicitly engage or end Trait Surge on demand. */
export const setSurgeActive = (d: Draft, active: boolean) => {
  const cur = d.surge ?? initialSurge(d.dimension?.profile.surge);
  if (active) {
    if (!cur.active) startSurge(d, cur);
  } else if (cur.active) {
    endSurge(d, cur);
  }
};

/** Advance the surge clock and self-triggered Shading override timer by `ms` of fight time. */
export const tickSurge = (d: Draft, ms: number) => {
  if (d.shadingOverrideUntilMs !== undefined && d.elapsedMs >= d.shadingOverrideUntilMs) {
    d.shadingOverrideUntilMs = undefined;
    const surgeKeepsShading = Boolean(d.surge?.active && (d.surge.surgeTrait ?? 'shading') === 'shading');
    if (
      !surgeKeepsShading &&
      !isPermanentlyUnlockedTrait(d, 'shading') &&
      !d.passive.stormAddedAttrs.includes('shading')
    ) {
      const lockedShading = defaultLockedValue('shading', activeLocksOf(d)) as Card['shading'];
      d.attributes = d.attributes.filter(a => a !== 'shading');
      d.board = d.board.map(c => (c.shading === lockedShading ? c : { ...c, shading: lockedShading }));
      pruneSimplifiedAttributes(d, ['shading']);
      reflashVeiledShells(d, 1500);
      emit(d, 'surge_end');
    }
  }
  let rem = ms;
  let guard = 0;
  const warnAt = getEffectiveSurgeRules().warnMs;
  while (rem > 0 && d.surge && guard++ < 64) {
    const surge = d.surge;
    if (!surge.active) {
      if (!hasRemainingPermanentSurgeTrait(d)) {
        retireExhaustedSurge(d);
        return;
      }
      if (pickSurgeTrait(d) === null) {
        // Temporarily at 4D+ (e.g. Shading override or Storm): pause calm countdown without ghost surge_warn
        return;
      }
    }
    if (surge.msLeft > rem) {
      const msLeft = surge.msLeft - rem;
      if (!surge.active && surge.msLeft > warnAt && msLeft <= warnAt) emit(d, 'surge_warn', Math.ceil(msLeft / 1000));
      d.surge = { ...surge, msLeft };
      return;
    }
    rem -= surge.msLeft;
    if (surge.active) endSurge(d, surge);
    else startSurge(d, surge);
  }
};
