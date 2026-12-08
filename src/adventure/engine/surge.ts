/**
 * Shading Surge (Worlds 3-5) & Self-Triggered Shading / Quench (28-Node Synergy Graph).
 *
 * The board plays on the level's attributes with every card solid. Either on
 * Shading Surge's clock OR when a Shading-enabler evolution fires `triggerShading(ms)`,
 * shading switches ON (assigning valid shadings while guaranteeing >= 1 Set).
 * Anti-Shading evolutions can call `quenchShading()` to flatten cards back to Solid.
 */
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import { SURGE_RULES } from '../data/rules';
import type { SurgeState } from '../types';
import { allSets, canMatchLockedCurse, hasAnySet, isCardSelectable } from './sets';
import { bumpSynergy, emit, pruneSimplifiedAttributes, reflashVeiledShells, type Draft } from './fight';

const SOLID = ATTRIBUTE_VALUES.shading[0];

export const initialSurge = (): SurgeState => ({ active: false, msLeft: SURGE_RULES.calmMs, count: 0, sets: 0 });

/** The multiplier on a Set scored now (Shading Surge only; self-triggered Shading uses its own evolution payoffs). */
export const surgeMultiplier = (d: Draft): number => (d.surge?.active ? SURGE_RULES.multiplier : 1);

/** Elevated flat base damage added on every Set made during an active Shading Surge (+12). */
export const surgeFlatBonus = (d: Draft): number => (d.surge?.active ? (SURGE_RULES.flatBonus ?? 12) : 0);

/** Give every live (non-replacing) board card a shading, keeping at least one Set on the board. */
export const shadeBoard = (d: Draft) => {
  const base = d.board;
  const allowLockedCurse = canMatchLockedCurse(d);
  const liveOf = (board: typeof d.board) => board.filter(c => !d.replacing.includes(c.id));
  for (let attempt = 0; attempt < 20; attempt++) {
    d.board = base.map(c =>
      d.replacing.includes(c.id) ? c : { ...c, shading: d._rng.pick(ATTRIBUTE_VALUES.shading) }
    );
    const live = liveOf(d.board);
    if (
      hasAnySet(live, d.attributes, allowLockedCurse) &&
      (live.length === 0 || live.some(c => c.shading !== SOLID))
    ) {
      return;
    }
  }
  const baseAttrs = d.attributes.filter(a => a !== 'shading');
  const liveBase = liveOf(base);
  const sets = allSets(
    liveBase.filter(c => isCardSelectable(c, allowLockedCurse)),
    baseAttrs.length > 0 ? baseAttrs : d.level.rules.attributes,
    allowLockedCurse
  );
  if (sets.length === 0) return;
  const ids = new Set(d._rng.pick(sets).map(c => c.id));
  const nonSolidShadings = ATTRIBUTE_VALUES.shading.filter(s => s !== SOLID);
  const shading = d._rng.pick(nonSolidShadings.length > 0 ? nonSolidShadings : ATTRIBUTE_VALUES.shading);
  d.board = d.board.map(c => (ids.has(c.id) ? { ...c, shading } : c));
};

const startSurge = (d: Draft, surge: SurgeState) => {
  const wasShadingOn = d.attributes.includes('shading');
  d.surge = { ...surge, active: true, msLeft: SURGE_RULES.surgeMs, count: surge.count + 1 };
  if (!d.attributes.includes('shading')) {
    d.attributes = [...d.attributes, 'shading'];
  }
  if (!wasShadingOn) shadeBoard(d);
  reflashVeiledShells(d, 1500);
  d.fightMetrics.shadingTriggered += 1;
  bumpSynergy(d, 'shading', 1);
  emit(d, 'surge_start', SURGE_RULES.multiplier);
};

const endSurge = (d: Draft, surge: SurgeState) => {
  d.surge = { ...surge, active: false, msLeft: SURGE_RULES.calmMs };
  const overrideStillOn = d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs;
  const stormKeepsShading = d.passive.stormAddedAttrs.includes('shading');
  if (!overrideStillOn && !stormKeepsShading) {
    if (!d.level.rules.attributes.includes('shading')) {
      d.attributes = d.attributes.filter(a => a !== 'shading');
      d.board = d.board.map(c => (c.shading === SOLID ? c : { ...c, shading: SOLID }));
      pruneSimplifiedAttributes(d, ['shading']);
      reflashVeiledShells(d, 1500);
    }
  }
  emit(d, 'surge_end');
};

/**
 * Self-triggered Shading (`{ do: 'triggerShading', ms }`): switches Shading ON for `ms`
 * on any 3+ trait (or any) board, assigns valid shadings with a guaranteed Set, and emits `shadingStarted`.
 */
export const triggerShading = (d: Draft, ms: number): boolean => {
  if (ms <= 0) return false;
  const alreadyShaded =
    d.attributes.includes('shading') &&
    d.board.some(c => !d.replacing.includes(c.id) && c.shading !== SOLID);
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
 * Flatten/quench Shading back to Solid immediately (`{ do: 'quenchShading' }`),
 * emitting `shading_quenched`. On native 4-trait boards with no active Surge/override,
 * requires at least one non-Solid card on board so an already-flattened board cannot be farmed.
 */
export const quenchShading = (d: Draft): boolean => {
  const hasNonSolid = d.board.some(c => c.shading !== SOLID);
  const isActive =
    Boolean(d.surge?.active) ||
    (d.shadingOverrideUntilMs !== undefined && d.elapsedMs < d.shadingOverrideUntilMs) ||
    (d.attributes.includes('shading') && hasNonSolid);
  if (!isActive) return false;

  d.shadingOverrideUntilMs = undefined;
  if (d.surge?.active) {
    d.surge = { ...d.surge, active: false, msLeft: SURGE_RULES.calmMs };
  }
  if (!d.level.rules.attributes.includes('shading') && !d.passive.stormAddedAttrs.includes('shading')) {
    d.attributes = d.attributes.filter(a => a !== 'shading');
  }
  d.board = d.board.map(c => (c.shading === SOLID ? c : { ...c, shading: SOLID }));
  pruneSimplifiedAttributes(d, ['shading']);
  reflashVeiledShells(d, 1500);
  d.fightMetrics.shadingQuenched += 1;
  bumpSynergy(d, 'shading', 1);
  emit(d, 'shading_quenched');
  return true;
};

/** Dev/sandbox helper: explicitly engage or end Shading Surge on demand. */
export const setSurgeActive = (d: Draft, active: boolean) => {
  const cur = d.surge ?? initialSurge();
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
    if (
      !d.surge?.active &&
      !d.level.rules.attributes.includes('shading') &&
      !d.passive.stormAddedAttrs.includes('shading')
    ) {
      d.attributes = d.attributes.filter(a => a !== 'shading');
      d.board = d.board.map(c => (c.shading === SOLID ? c : { ...c, shading: SOLID }));
      pruneSimplifiedAttributes(d, ['shading']);
      reflashVeiledShells(d, 1500);
      emit(d, 'surge_end');
    }
  }
  const surge = d.surge;
  if (!surge) return;
  const msLeft = surge.msLeft - ms;
  if (msLeft > 0) {
    const warnAt = SURGE_RULES.warnMs;
    if (!surge.active && surge.msLeft > warnAt && msLeft <= warnAt) emit(d, 'surge_warn', Math.ceil(msLeft / 1000));
    d.surge = { ...surge, msLeft };
    return;
  }
  if (surge.active) endSurge(d, surge);
  else startSurge(d, surge);
};
