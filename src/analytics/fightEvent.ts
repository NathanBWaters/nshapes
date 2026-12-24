/** The one event a finished floor sends (`fight_ended`) and the player's rating of it. Summit builds the event in `src/lab/analytics.ts`. */
import { capture, updateFightFeedbackInAnalytics } from './posthog';
import type { FunRating, FunTag } from './ratingTypes';

export const FIGHT_EVENT = 'fight_ended';
export const FIGHT_RATED_EVENT = 'fight_rated';
export type { FunRating, FunTag };

export const POSITIVE_FUN_TAGS: readonly { id: FunTag; label: string }[] = [
  { id: 'great_build', label: 'Great build' }, { id: 'close_call', label: 'Close call' },
  { id: 'satisfying_combos', label: 'Juicy combos' }, { id: 'fair_challenge', label: 'Fair challenge' },
];
export const NEGATIVE_FUN_TAGS: readonly { id: FunTag; label: string }[] = [
  { id: 'too_hard', label: 'Too punishing' }, { id: 'too_easy', label: 'Too easy' },
  { id: 'unfair_rng', label: 'Bad board RNG' }, { id: 'too_slow', label: 'Too slow' },
  { id: 'confusing', label: 'Confusing' }, { id: 'bug_in_game', label: 'Bug in game' },
];
export const FUN_TAG_LABELS = Object.fromEntries(
  [...POSITIVE_FUN_TAGS, ...NEGATIVE_FUN_TAGS].map(t => [t.id, t.label])
) as Record<FunTag, string>;

export const rateFight = (
  fightId: string, feedback: { funRating: FunRating | null; funTags: FunTag[] },
  extra: { replayOpened?: boolean; source?: 'results' | 'history' | 'free_play' | 'classic' | 'spire' | 'lab' } = {}
): { updatedStaged: boolean } => {
  const updatedStaged = updateFightFeedbackInAnalytics(fightId, feedback, { replayOpened: extra.replayOpened });
  if (!updatedStaged && feedback.funRating !== null) {
    capture(FIGHT_RATED_EVENT, {
      fight_id: fightId, fun_rating: feedback.funRating, fun_score: feedback.funRating === 'up' ? 1 : 0,
      fun_tags: feedback.funTags, source: extra.source ?? 'results',
    });
  }
  return { updatedStaged };
};
