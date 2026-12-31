/** Declarative Spotlight Coach Catalog — single source of truth for every guided walkthrough. */
import type { IconName } from '@/components/Icon';
import type {
  Cutout, SpotlightCategory, SpotlightMode, SpotlightStepSpec, SpotlightTourId, SpotlightTourSpec,
} from './types';

const R12: Cutout = { shape: 'rounded', padding: 6, radius: 12 };
const R14: Cutout = { shape: 'rounded', padding: 6, radius: 14 };

type StepOpts = Partial<Pick<SpotlightStepSpec, 'mood' | 'ctaLabel' | 'cutout' | 'optional' | 'allowFloatingFallback' | 'interaction' | 'restMs'>>;
type StepsArg = SpotlightStepSpec | readonly SpotlightStepSpec[];

const step = (
  stepId: string, targetId: string, badge: string, icon: IconName, title: string, body: string, opts: StepOpts = {}
): SpotlightStepSpec => ({
  stepId, targetId, badge, icon, title, body,
  mood: opts.mood ?? 'victory', interaction: opts.interaction ?? 'pause',
  ctaLabel: opts.ctaLabel ?? 'Got it!', cutout: opts.cutout ?? R12,
  ...(opts.optional !== undefined ? { optional: opts.optional } : null),
  ...(opts.restMs !== undefined ? { restMs: opts.restMs } : null),
  ...(opts.allowFloatingFallback !== undefined ? { allowFloatingFallback: opts.allowFloatingFallback } : null),
});

const makeTour = (
  category: SpotlightCategory, modes: readonly SpotlightMode[],
  id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg
): SpotlightTourSpec => ({
  id, category, modes, label, summary, priority,
  steps: Array.isArray(steps) ? steps : [steps],
});

const combat = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('combat', ['lab'], id, priority, label, summary, steps);
const labMenu = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('lab_menu', ['lab'], id, priority, label, summary, steps);

export const SPOTLIGHT_CATALOG: readonly SpotlightTourSpec[] = [
  // By doing, and only what cannot be guessed: buy one, it works by itself, go on. With too few coins for any card, buying is left out.
  labMenu('lab_shop_intro', 96, 'The Shop', 'The first Shop: buy a card, it works by itself, then the way to the next fight.', [
    step('offers', 'lab:shop-offers', 'THE SHOP', 'lorc/crown-coin', 'Tap a card to buy it!',
      'Spend your coins to get stronger.', { cutout: R14, interaction: 'tap-target', restMs: 650, optional: true }),
    step('yours', 'lab:shop-bought', 'YOURS', 'lorc/crown-coin', 'It works by itself!',
      'You just match cards.', { mood: 'streak', ctaLabel: 'Nice!', cutout: R14, optional: true }),
    step('fight', 'lab:shop-fight', 'YOUR TURN', 'lorc/crossed-swords', 'Buy more, or fight!',
      'You keep your cards for the whole climb.', { ctaLabel: 'Got it!', cutout: R14 }),
  ]),
  labMenu('lab_shop_auto_buy', 92, 'Auto Buy', 'Auto Buy shops for players who would rather fight.',
    step('auto-buy-tip', 'lab:shop-auto-buy', 'AUTO BUY', 'lorc/crystal-wand', 'Auto Buy shops for you!',
      'It picks good cards.', { mood: 'curious', cutout: R14 })),
  labMenu('lab_shop_lock', 90, 'Lock', 'A card you cannot pay for yet, once Lock is there: it keeps the card.',
    step('lock-mode', 'lab:shop-lock', 'LOCK', 'lorc/padlock', 'Not enough coins?',
      'Lock a card. It waits in the next Shop.', { mood: 'curious', cutout: R14 })),
  labMenu('lab_evo_intro', 95, 'Free Evolution', 'The Free Evolution window, earned on an Elite floor.',
    step('evo-choices', 'lab:evo-choices', 'FREE EVOLUTION', 'lorc/crystal-shine', 'Make a weapon better!',
      'Pick one. It is free.', { mood: 'streak', ctaLabel: 'Pick one!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_pinata_auto', 95, 'The Piñata', 'The first Piñata on the board: match it twice.',
    step('pinata-card', 'lab:card-pinata', 'PIÑATA', 'delapouite/pinata', 'Match the Piñata twice!',
      'It breaks for damage and coins.', { mood: 'streak', ctaLabel: 'Whack it!' })),
  combat('lab_marked_card', 93, 'Marked card', 'The first marked card on the board.',
    step('marked-card', 'lab:card-marked', 'MARK', 'lorc/archery-target', 'Match this marked card!',
      'It hits much harder.', { mood: 'streak' })),
  labMenu('lab_floor_retry', 94, 'Try again', 'After a first lost floor: it can be tried again twice.',
    step('retry-floor', 'lab:retry-floor', 'SECOND CHANCE', 'lorc/return-arrow', 'You can try again!',
      'You keep all your cards.', { mood: 'anticipation', cutout: R14, allowFloatingFallback: true })),
  combat('lab_hidden_chest', 96, 'Hidden Chest', 'The first card with a Treasure Chest behind it.',
    step('hidden-chest', 'lab:card-hidden-chest', 'TREASURE!', 'skoll/open-treasure-chest', 'A Chest is behind this card!',
      'Match it to win the Chest.', { mood: 'streak', ctaLabel: 'Find it!' })),
];

export const SPOTLIGHT_BY_ID: Readonly<Record<string, SpotlightTourSpec>> = Object.fromEntries(
  SPOTLIGHT_CATALOG.map(t => [t.id, t])
);
