/**
 * Starfall Summit — Summit Rating, Tier Framing & Spoiler-Free Share Card helpers.
 */
import {
  buildSummitShareUrl,
  computeSummitRating,
  formatSummitShareCard,
  getSummitDailyMutator,
  SUMMIT_FLOORS_PER_ACT,
  type SummitRatingBreakdown,
} from '@/adventure/dailySeed';
import type { SpireRun } from '../types';

export type { SummitRatingBreakdown };

const effectiveClearedFloors = (run: SpireRun, victory: boolean): number => {
  const actTotal = Math.max(1, run.act) * SUMMIT_FLOORS_PER_ACT;
  return victory ? Math.max(run.stats.floorsCleared, actTotal) : run.stats.floorsCleared;
};

/** Compute Summit Rating + tier framing for a completed or active climb. */
export const computeSpireRating = (run: SpireRun, victory: boolean): SummitRatingBreakdown =>
  computeSummitRating({
    floorsCleared: effectiveClearedFloors(run, victory),
    victory,
    peakDpm: run.stats.peakDpm,
    parries: run.stats.parries,
    perfectParries: run.stats.perfectParries,
    evolutionsForged: run.stats.evolutionsForged,
    ascension: run.ascension,
    act: run.act,
    endless: run.endless,
  });

/** Build a shareable `?mode=summit&seed=...` (or `&daily=...`) link for a climb. */
export const buildSummitUrlForRun = (run: SpireRun, baseUrl?: string): string =>
  buildSummitShareUrl({
    seed: run.seed,
    dailyDate: run.isDaily ? run.dailyDate : undefined,
    fighter: run.fighter,
    ascension: run.ascension,
    baseUrl,
  });

/** Format a compact, spoiler-free emoji progress & Summit Rating share card. */
export const formatSpireShareCard = (
  run: SpireRun,
  victory: boolean,
  baseUrl?: string
): string => {
  const rating = computeSpireRating(run, victory);
  const dailyMutatorName = run.dailyMutatorId
    ? getSummitDailyMutator(run.dailyMutatorId).name
    : undefined;
  return formatSummitShareCard({
    seed: run.seed,
    fighter: run.fighter,
    ascension: run.ascension,
    act: run.act,
    floor: victory ? Math.max(run.floor, Math.max(1, run.act) * SUMMIT_FLOORS_PER_ACT) : run.floor,
    floorsCleared: effectiveClearedFloors(run, victory),
    victory,
    endless: run.endless,
    peakDpm: run.stats.peakDpm,
    biggestHit: run.stats.biggestHit,
    parries: run.stats.parries,
    perfectParries: run.stats.perfectParries,
    evolutionsForged: run.stats.evolutionsForged,
    isDaily: run.isDaily,
    dailyDate: run.dailyDate,
    dailyMutatorName,
    rating,
    baseUrl,
  });
};
