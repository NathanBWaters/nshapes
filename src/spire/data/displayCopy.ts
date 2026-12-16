/**
 * Starfall Summit — Display Copy Helpers.
 *
 * Canonical player-facing copy lives directly in `ascensions.ts`, `events.ts`,
 * and `runState.ts`. These thin pass-through helpers preserve caller imports
 * with zero regex shims or override tables.
 */
import { ASCENSION_DESCRIPTIONS, MAX_ASCENSION } from './ascensions';
import type { SpireEventDef } from './events';

/** Return the canonical Ascension tier description for `level` (clamped 0..MAX_ASCENSION). */
export const formatAscensionDescription = (level: number): string => {
  const clamped = Math.max(0, Math.min(MAX_ASCENSION, Math.floor(level)));
  return ASCENSION_DESCRIPTIONS[clamped] ?? ASCENSION_DESCRIPTIONS[0];
};

/** Pass-through returning the canonical Mystery Event definition directly from `events.ts`. */
export const formatSpireEventDisplay = (event: SpireEventDef): SpireEventDef => event;

/** Pass-through returning the canonical Mystery Event outcome text directly from `runState.ts`. */
export const formatSpireEventOutcomeText = (
  _eventId: string,
  rawText?: string,
): string | undefined => rawText;
