/**
 * Sunny Gecko - Tier 1 World 1 Flair Enemy (Level 1-4)
 *
 * Playful visual mechanic: every 3 Sets, hops onto 1 random card and flips it
 * face-down. Making any valid Set flips the hidden card right back over!
 */
import type { EffectBehavior, EnemyInstance, EnemyMatchResult, EnemyTickResult, RoundStats } from '@/types/enemy';
import { composeEffects } from '../../enemyEffects';

const HOP_EVERY_SETS = 3;

const nextRandom = (rng?: () => number): number => (rng ? rng() : Math.random());

const SunnyHopEffect: EffectBehavior = {
  onRoundStart: (_board, internalState) => {
    internalState.geckoSets = 0;
    internalState.geckoPendingHop = false;
    internalState.geckoCardId = null;
    internalState.geckoExcludeIds = [];
    return {};
  },

  onValidMatch: (matchedCards, board, internalState): Partial<EnemyMatchResult> => {
    const sets = ((internalState.geckoSets as number) || 0) + 1;
    internalState.geckoSets = sets;
    const cardsToFlip: string[] = [];
    const events: NonNullable<EnemyMatchResult['events']> = [];
    const activeId = internalState.geckoCardId as string | null;
    let flippedActive = false;

    if (activeId) {
      internalState.geckoCardId = null;
      if (board.some(c => c.id === activeId && c.isFaceDown)) {
        cardsToFlip.push(activeId);
        events.push({ type: 'card_flipped', cardId: activeId });
        flippedActive = true;
      }
    }

    if (sets % HOP_EVERY_SETS === 0 && !internalState.geckoCardId && !flippedActive) {
      internalState.geckoPendingHop = true;
      internalState.geckoExcludeIds = matchedCards.map(c => c.id);
    }

    return { cardsToFlip, events };
  },

  onTick: (_deltaMs, board, internalState, _config, rng): Partial<EnemyTickResult> => {
    const activeId = internalState.geckoCardId as string | null;
    if (activeId && !board.some(c => c.id === activeId && c.isFaceDown)) {
      internalState.geckoCardId = null;
    }

    if (internalState.geckoPendingHop && !internalState.geckoCardId) {
      internalState.geckoPendingHop = false;
      const excluded = new Set((internalState.geckoExcludeIds as string[]) || []);
      const candidates = board.filter(c => !c.isDud && !c.isFaceDown && !excluded.has(c.id));
      if (candidates.length > 0) {
        const target = candidates[Math.floor(nextRandom(rng) * candidates.length)];
        internalState.geckoCardId = target.id;
        return {
          cardModifications: [{ cardId: target.id, changes: { isFaceDown: true } }],
          events: [{ type: 'card_became_facedown', cardId: target.id }],
        };
      }
    }

    return {};
  },
};

export function createSunnyGecko(): EnemyInstance {
  return composeEffects(
    {
      name: 'Flip-Blink',
      alienSlug: 'flip-blink',
      legacyName: 'Sunny Gecko',
      icon: 'darkzaitzev/chameleon-glyph',
      tier: 1,
      description: 'Flips a card face-down every 3 matches. Make any match to flip it back over!',
      defeatConditionText: 'Make 1 all-bolt Match',
    },
    [{ behavior: SunnyHopEffect, config: {} }],
    (stats: RoundStats) => stats.totalMatches >= 3
  );
}
