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
  speakerPosition: category === 'combat' ? 'combat-top-left' : 'menu-bottom-right',
  steps: Array.isArray(steps) ? steps : [steps],
});

const combat = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('combat', ['lab'], id, priority, label, summary, steps);
const labMenu = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('lab_menu', ['lab'], id, priority, label, summary, steps);

export const SPOTLIGHT_CATALOG: readonly SpotlightTourSpec[] = [
  // What this place is, then by doing: buy one, what it does for you, roll once (it is free this time), Auto Buy, and the way out.
  // Nothing else is on the screen in a first Shop. With too few coins for any card, buying is left out.
  labMenu('lab_shop_intro', 96, 'The Shop', 'The first Shop: what it is, buy a card, what it does, roll once for free, Auto Buy, then the way to the next fight.', [
    step('welcome', 'lab:shop-coins', 'THE SHOP', 'lorc/crown-coin', 'This is the Shop!',
      'Spend your coins here to get stronger!', { ctaLabel: 'Show me!', cutout: R14 }),
    step('offers', 'lab:shop-offers', 'BUY', 'lorc/crown-coin', 'Tap a card to buy it!',
      'The gold number is the price. The words say what it does.', { cutout: R14, interaction: 'tap-target', restMs: 650, optional: true }),
    step('yours', 'lab:shop-bought', 'YOURS', 'lorc/crown-coin', 'It’s yours for every fight!',
      'It works by itself. You just play!', { mood: 'streak', ctaLabel: 'Nice!', cutout: R14, optional: true }),
    step('roll', 'lab:shop-roll', 'NEW CARDS', 'lorc/recycle', 'Want other cards? Tap Roll!',
      'It swaps them for new ones. This one is free!', { mood: 'curious', cutout: R14, interaction: 'tap-target' }),
    step('auto-buy', 'lab:shop-auto-buy', 'AUTO BUY', 'lorc/crystal-wand', 'Want to skip shopping?',
      'Tap Auto Buy! It picks cards that fit your build and rolls for you.', { mood: 'curious', ctaLabel: 'Nice!', cutout: R14 }),
    step('fight', 'lab:shop-fight', 'YOUR TURN', 'lorc/crossed-swords', 'Buy all you can, then fight!',
      'More cards make you stronger. The next Shop comes after this fight.', { ctaLabel: 'Let’s shop!', cutout: R14 }),
  ]),
  labMenu('lab_shop_auto_buy', 92, 'Auto Buy', 'Introduces Auto Buy beside Roll for players who prefer to jump straight to fighting.',
    step('auto-buy-tip', 'lab:shop-auto-buy', 'AUTO BUY', 'lorc/crystal-wand', 'Want to skip shopping?',
      'Tap Auto Buy to pick cards that fit your build and roll for you. Tap Stop anytime.', { mood: 'curious', ctaLabel: 'Got it!', cutout: R14 })),
  labMenu('lab_shop_lock', 90, 'Keep a card', 'The first later Shop with a card you cannot pay for yet: Lock keeps it.',
    step('lock-mode', 'lab:shop-lock', 'KEEP A CARD', 'lorc/padlock', 'Not enough coins?',
      'Tap Lock, then a card. It waits for you in the next Shop.', { mood: 'curious', cutout: R14 })),
  labMenu('lab_evo_intro', 95, 'Free Evolution', 'Introduces the dedicated Free Evolution window earned after defeating an Elite floor.',
    step('evo-choices', 'lab:evo-choices', 'FREE EVOLUTION', 'lorc/crystal-shine', 'Make a weapon better!',
      'Each weapon can change in two ways. Pick one. It is free and stays all climb.', { mood: 'streak', ctaLabel: 'Pick one!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_pinata_auto', 95, 'The Piñata', 'The first Piñata on the board: match it twice.',
    step('pinata-card', 'lab:card-pinata', 'PIÑATA', 'delapouite/pinata', 'Match the Piñata twice!',
      'Then it breaks. You get damage and coins!', { mood: 'streak', ctaLabel: 'Whack it!' })),
  combat('lab_marked_card', 93, 'Marked card', 'The first marked card on the board.',
    step('marked-card', 'lab:card-marked', 'MARK', 'lorc/archery-target', 'Match this marked card!',
      'It hits much harder than the others.', { mood: 'streak', ctaLabel: 'Got it!' })),
  labMenu('lab_floor_retry', 94, 'Try again', 'After a first lost floor: it can be tried again twice.',
    step('retry-floor', 'lab:retry-floor', 'SECOND CHANCE', 'lorc/return-arrow', 'You can try again!',
      'You keep all your weapons and items, and your hearts are full.', { mood: 'anticipation', ctaLabel: 'Got it!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_hidden_chest', 96, 'Hidden Chest', 'The first card with a Treasure Chest behind it.',
    step('hidden-chest', 'lab:card-hidden-chest', 'TREASURE!', 'skoll/open-treasure-chest', 'A Chest is behind this card!',
      'Match the card to get it. After the fight you open it and pick a free item!', { mood: 'streak', ctaLabel: 'Find it!' })),
];

export const SPOTLIGHT_BY_ID: Readonly<Record<string, SpotlightTourSpec>> = Object.fromEntries(
  SPOTLIGHT_CATALOG.map(t => [t.id, t])
);
