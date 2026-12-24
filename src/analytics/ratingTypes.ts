/**
 * Leaf type definitions for player enjoyment ratings & feedback tags.
 */

export type FunRating = 'up' | 'down';

export type FunTag =
  | 'great_build'
  | 'close_call'
  | 'satisfying_combos'
  | 'fair_challenge'
  | 'unfair_rng'
  | 'too_hard'
  | 'too_easy'
  | 'too_slow'
  | 'confusing'
  | 'bug_in_game';

/** How a finished floor ended. `survived` and `practice` only appear in events from the retired modes. */
export type BattleOutcome = 'won' | 'survived' | 'lost' | 'practice' | 'left';
