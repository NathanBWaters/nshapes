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
  // What this place is, then by doing: buy one, what it does for you, roll once (it is free this time), and the way out.
  // Nothing else is on the screen in a first Shop. With too few coins for any card, buying is left out.
  labMenu('lab_shop_intro', 96, 'The Shop', 'The first Shop: what it is, buy a card, what it does, roll once for free, then the way to the next fight.', [
    step('welcome', 'lab:shop-coins', 'THE SHOP', 'lorc/crown-coin', 'This is the Shop!',
      'Spend your coins here to get stronger!', { ctaLabel: 'Show me!', cutout: R14 }),
    step('offers', 'lab:shop-offers', 'BUY', 'lorc/crown-coin', 'Tap a card to buy it!',
      'The gold number is the price. The words say what it does.', { cutout: R14, interaction: 'tap-target', restMs: 650, optional: true }),
    step('yours', 'lab:shop-bought', 'YOURS', 'lorc/crown-coin', 'It’s yours for every fight!',
      'It works by itself. You just play!', { mood: 'streak', ctaLabel: 'Nice!', cutout: R14, optional: true }),
    step('roll', 'lab:shop-roll', 'NEW CARDS', 'lorc/recycle', 'Want other cards? Tap Roll!',
      'It swaps them for new ones. This one is free!', { mood: 'curious', cutout: R14, interaction: 'tap-target' }),
    step('fight', 'lab:shop-fight', 'YOUR TURN', 'lorc/crossed-swords', 'Buy more, or go fight!',
      'You keep the coins you don’t spend.', { ctaLabel: 'Let’s shop!', cutout: R14 }),
  ]),
  labMenu('lab_shop_lock', 90, 'Keep a card', 'The first later Shop with a card you cannot pay for yet: Lock keeps it.',
    step('lock-mode', 'lab:shop-lock', 'KEEP A CARD', 'lorc/padlock', 'Not enough coins?',
      'Tap Lock, then a card. It waits for you in the next Shop.', { mood: 'curious', cutout: R14 })),
  labMenu('lab_evo_intro', 95, 'Free Permanent Evolution', 'Introduces the dedicated Free Evolution window earned after defeating an Elite floor.',
    step('evo-choices', 'lab:evo-choices', 'FREE EVOLUTION', 'lorc/crystal-shine', 'Evolve 1 Weapon Free!',
      'Beating an Elite earned a free permanent Evolution! Pick a weapon to supercharge it for the rest of the run.', { mood: 'streak', ctaLabel: 'Pick one!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_pinata_auto', 95, 'Auto-Piñata Card', 'Clarifies that the Piñata weapon drops onto the board automatically every wave — match it twice to crack it.',
    step('pinata-card', 'lab:card-pinata', 'AUTO PIÑATA', 'delapouite/pinata', 'Your Piñata Auto-Dropped!',
      'No need to place it — your Piñata hangs itself on the board automatically! Match it twice to crack it for +35 DMG & +10¢!', { mood: 'streak', ctaLabel: 'Whack it!' })),
  combat('lab_marked_card', 93, 'Marked Target Card', 'Highlights auto-marked target and treasure cards on the Summit Peak board.',
    step('marked-card', 'lab:card-marked', 'BONUS TARGET', 'lorc/archery-target', 'Match This Bonus Card!',
      'Your gear auto-tagged this glowing card — include it in a match for big bonus damage and Coins!', { mood: 'streak', ctaLabel: 'Got it!' })),
  labMenu('lab_floor_retry', 94, 'Floor Retries', 'Introduces the 2 Floor Retries available on defeat so players can jump right back in with their full build.',
    step('retry-floor', 'lab:retry-floor', 'SECOND CHANCE', 'lorc/return-arrow', 'You Have 2 Floor Retries!',
      'Tough wave? Tap Retry Floor to jump right back in with full Hearts and your whole build!', { mood: 'anticipation', ctaLabel: 'Got it!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_hidden_chest', 96, 'Hidden Treasure Chest', 'Highlights the golden glow peeking from behind a board card hiding a Treasure Chest.',
    step('hidden-chest', 'lab:card-hidden-chest', 'TREASURE!', 'skoll/open-treasure-chest', 'Hidden Treasure Chest!',
      'See the golden glow behind this card? Match it to win the chest. Open it after the fight and pick 1 of 3 free items!', { mood: 'streak', ctaLabel: 'Find it!' })),
];

export const SPOTLIGHT_BY_ID: Readonly<Record<string, SpotlightTourSpec>> = Object.fromEntries(
  SPOTLIGHT_CATALOG.map(t => [t.id, t])
);
