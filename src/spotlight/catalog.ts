/** Declarative Spotlight Coach Catalog — single source of truth for all 50 guided walkthroughs. */
import type { IconName } from '@/components/Icon';
import type {
  Cutout, SpotlightCategory, SpotlightMode, SpotlightStepSpec, SpotlightTourId, SpotlightTourSpec,
} from './types';

/** Persisted in `save.seenCoachMarks` once the player manually equips or swaps a weapon onto their belt. */
export const PLAYER_SWAPPED_BELT_COACH_KEY = 'belt:player_swapped_weapon' as const;

const R10: Cutout = { shape: 'rounded', padding: 6, radius: 10 };
const R12: Cutout = { shape: 'rounded', padding: 6, radius: 12 };
const R14: Cutout = { shape: 'rounded', padding: 6, radius: 14 };
const PILL: Cutout = { shape: 'pill', padding: 6 };
const PILL7: Cutout = { shape: 'pill', padding: 7 };

type StepOpts = Partial<Pick<SpotlightStepSpec, 'mood' | 'ctaLabel' | 'cutout' | 'optional' | 'allowFloatingFallback' | 'interaction'>>;
type StepsArg = SpotlightStepSpec | readonly SpotlightStepSpec[];

const step = (
  stepId: string, targetId: string, badge: string, icon: IconName, title: string, body: string, opts: StepOpts = {}
): SpotlightStepSpec => ({
  stepId, targetId, badge, icon, title, body,
  mood: opts.mood ?? 'victory', interaction: opts.interaction ?? 'pause',
  ctaLabel: opts.ctaLabel ?? 'Got it!', cutout: opts.cutout ?? R12,
  ...(opts.optional !== undefined ? { optional: opts.optional } : null),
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

const combat = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg, modes: readonly SpotlightMode[] = ['adventure', 'spire']) =>
  makeTour('combat', modes, id, priority, label, summary, steps);
const adv = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('adventure_menu', ['adventure'], id, priority, label, summary, steps);
const spire = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('spire_menu', ['spire'], id, priority, label, summary, steps);
const labMenu = (id: SpotlightTourId, priority: number, label: string, summary: string, steps: StepsArg) =>
  makeTour('lab_menu', ['lab'], id, priority, label, summary, steps);

export const SPOTLIGHT_CATALOG: readonly SpotlightTourSpec[] = [
  // A. COMBAT GUIDES (Board visible -> Fighter stays TOP-LEFT, pauses fight)
  combat('combat_first_battle', 100, 'First Battle Basics', 'Introduces the foe HP bar right after you land your first match.',
    step('foe-bar', 'combat:foe-bar', 'YOUR GOAL', 'lorc/crossed-swords', 'Knock Out the Foe!',
      'Tap any 3 matching cards anywhere on the board (not in a row!) — drop the foe’s health to zero to win!'), ['adventure']),
  combat('combat_hearts_and_goals', 90, 'Hearts & Challenges', 'Explains Hearts (lives) and the Optional Challenge star chip.', [
    step('hearts', 'combat:hearts', 'NEW RULE', 'lorc/heart-inside', 'Watch Your Hearts!',
      'A wrong 3-card pick now costs 1 Heart. If your Hearts hit 0, the fight ends!', { mood: 'anticipation', ctaLabel: 'Next', cutout: PILL }),
    step('goal-chip', 'combat:goal-chip', 'BONUS STARS', 'lorc/flat-star', 'Extra Challenge Stars',
      'Check your optional Star challenges right here! Tap (or hold mid-match) anytime to inspect them.', { cutout: PILL, optional: true }),
  ], ['adventure']),
  combat('combat_weapon_belt', 85, 'Weapon Belt', 'Explains how belt weapons stay forever, trigger automatically, and can be inspected mid-fight.',
    step('belt', 'combat:weapon-belt', 'FIRST WEAPON', 'lorc/gems', 'Your Weapon Belt',
      'Weapons stay on your belt forever — never used up! They fire automatically when you match.', { ctaLabel: 'Try it!' })),
  combat('combat_counter_bar', 98, 'Counter & Parry Bar', 'Freezes battle on the first incoming enemy attack to teach Countering and Perfect Gold-Zone Counters.', [
    step('windup', 'combat:parry-bar', 'COUNTER BAR', 'lorc/shield-reflect', 'Incoming Enemy Attack!',
      'When this bar fills up, the foe strikes! Make the match shown here BEFORE it fills to COUNTER!', { mood: 'anticipation', ctaLabel: 'Perfect Counter?', cutout: PILL7 }),
    step('perfect-zone', 'combat:parry-bar', 'GOLD COUNTER', 'lorc/sword-clash', 'Gold Zone = Huge Explosion!',
      'Match in the gold zone for a PERFECT COUNTER — shattering the bar for massive burst damage!', { mood: 'streak', ctaLabel: 'Ready!', cutout: PILL7 }),
  ]),
  combat('combat_counter_specific', 96, 'Specific Counter-Parry', 'Explains foes that require a specific color, shape, or Rainbow match to counter, plus the +3s Stall rule.',
    step('specific', 'combat:parry-bar', 'COUNTER RULE', 'lorc/sword-clash', 'Make the Requested Match!',
      'Check the label — make THAT kind of match to shatter the attack! None on board? Any match stalls +3s.', { mood: 'anticipation', cutout: PILL7 })),
  combat('combat_pinata_card', 95, 'Sticky Piñata Card', 'Freezes battle on the first Sticky Piñata card to explain matching it twice to crack it open.',
    step('pinata-card', 'combat:card-marked', 'NEW PIÑATA', 'delapouite/pinata', 'Party Time: Crack the Piñata!',
      'Your Piñata weapon tagged this card! Match it once to crack it, then match it again to burst it open for +15 damage!', { mood: 'streak', ctaLabel: 'Let’s whack it!' })),
  combat('combat_marked_cards', 95, 'Marked Cards', 'Freezes battle when a Marked card appears and explains how to include it in a match for bonus damage.',
    step('marked-card', 'combat:card-marked', 'MARKED CARD', 'lorc/archery-target', 'Match This Marked Card!',
      'Include any card with a red mark badge in your next match for big bonus damage!', { mood: 'streak' })),
  combat('combat_gold_card', 82, 'Gold Coin Card', 'Explains Gold bonus cards when one first appears on the board.',
    step('gold-card', 'combat:card-special', 'GOLD CARD', 'lorc/crown-coin', 'Gold Coin Card!',
      'See the Gold coin badge? Include this card in a match to bank bonus Coins!', { ctaLabel: 'Nice!' })),
  combat('combat_power_holo_card', 82, 'Power & Holo Cards', 'Explains +5 Power cards and shimmering Holo bonus cards on the board.',
    step('power-holo-card', 'combat:card-special', 'BONUS CARD', 'delapouite/sparkles', 'Power & Holo Bonus Cards!',
      'Include +5 Power cards or shimmering Holo cards in a match to supercharge your hit damage!', { ctaLabel: 'Nice!' })),
  combat('combat_wild_card', 82, 'Wild Card', 'Explains Wild cards that can match with any 2 other cards on the board.',
    step('wild-card', 'combat:card-special', 'WILD CARD', 'delapouite/card-joker', 'Wild Card!',
      'A WILD card completes a valid match with ANY 2 other cards on the board!', { ctaLabel: 'Awesome!' })),
  combat('combat_hazard_face_down', 92, 'Face-Down Card', 'Explains enemy Face-Down cards when one first flips on the board.',
    step('hazard-face-down', 'combat:card-hazard', 'HIDDEN CARD', 'lorc/moon', 'Face-Down Card!',
      'This card flipped face-down, so you can’t pick it yet. Make any match to flip it back over!', { mood: 'anticipation' })),
  combat('combat_hazard_bomb', 92, 'Ticking Bomb Card', 'Explains Time Bomb and Countdown cards when one first lands on the board.',
    step('hazard-bomb', 'combat:card-hazard', 'BOMB ALERT', 'lorc/time-bomb', 'Ticking Bomb Card!',
      'Include this fused card in a match before its timer hits 0, or it blows up for −1 Heart!', { mood: 'anticipation' })),
  combat('combat_hazard_armor', 92, 'Armored Card', 'Explains multi-hit Armored enemy cards when one first appears on the board.',
    step('hazard-armor', 'combat:card-hazard', 'ARMORED CARD', 'lorc/turtle-shell', 'Armored Card!',
      'This card wears armor plates and takes 3 matches to break (blasts and lasers chip plates too!).', { mood: 'anticipation' })),
  combat('combat_hazard_dud', 92, 'Dud Card', 'Explains unmatchable Dud junk cards when one first lands on the board.',
    step('hazard-dud', 'combat:card-hazard', 'JUNK CARD', 'lorc/cross-mark', 'Unmatchable Dud Card!',
      'Dud cards can’t be matched. Clear them with blasts, fire, lasers, or tap SWAP 1♥ to redraw!', { mood: 'anticipation' })),
  combat('combat_snare_card', 96, 'Snare Traps', 'Warns never to match a Snared arrow card directly, and to match the neighbor its arrow points at instead.',
    step('snare-card', 'combat:card-snare', 'SNARE TRAP!', 'lorc/wolf-trap', 'Don’t Match the Arrow Card!',
      'Don’t match a Snared card (costs 1 Heart)! Match the neighbor its arrow points at to disarm it!', { mood: 'anticipation' })),
  combat('combat_shading_surge', 94, 'Shading Surge', 'Explains the temporary 4th-trait Shading Surge window and its huge damage boost.',
    step('surge-bar', 'combat:surge-bar', 'SHADING SURGE', 'lorc/crystal-bars', '4th Trait Active: Shading!',
      'Fill style (solid, striped, open) is a 4th trait for a few seconds — tougher matches, huge bonus damage!', { mood: 'streak', ctaLabel: 'Bring it on!', cutout: PILL })),
  combat('combat_evolution_charging', 86, 'Charging Weapon Evolutions', 'Highlights the evolution progress meter on a weapon slot mid-fight.',
    step('evo-meter', 'combat:weapon-evolving', 'EVOLVING!', 'lorc/crystal-shine', 'Weapon Charging an Evolution!',
      'See the meter under this weapon? Finish its mini-goal (tap weapon to check!) to EVOLVE it!', { mood: 'curious', ctaLabel: 'Awesome!', cutout: { shape: 'rounded', padding: 7, radius: 12 } })),
  combat('combat_evolution_ignited', 97, 'Evolution Awakened!', 'Explains what happens when a Weapon Evolution ignites on the belt.',
    step('evo-live', 'combat:weapon-evolved', 'EVOLVED!', 'lorc/crystal-shine', 'Weapon Evolution Awakened!',
      'Your weapon evolved! Its supercharged power is live and every match hits way harder — keep matching!', { ctaLabel: 'Let’s go!', cutout: { shape: 'rounded', padding: 8, radius: 12 } })),
  combat('combat_swap_triggered', 94, 'Swap Trigger Fired!', 'Celebrates the first time a Swapped weapon trigger fires deterministically in battle.',
    step('swap-fired', 'combat:weapon-swapped', 'SWAP TRIGGER!', 'lorc/spectacle-lenses', 'Swap Trigger Fired!',
      'Your Swapped weapon just fired right on cue — zero luck! Beat World 3–5 Bosses & ★★★ challenges to collect all 12 Swap Lenses!',
      { ctaLabel: 'Awesome!', cutout: { shape: 'rounded', padding: 8, radius: 12 }, allowFloatingFallback: true })),
  combat('combat_hints', 80, 'Hint Lightbulb', 'Shows where to tap for a Hint that highlights a full 3-card match.',
    step('hint-btn', 'combat:hint-btn', 'NEED A HAND?', 'lorc/light-bulb', 'Stuck? Tap the Hint Lightbulb!',
      'Stuck on the board? Tap this lightbulb in the top right anytime to highlight a full 3-card match!', { mood: 'curious', ctaLabel: 'Good to know!', cutout: PILL })),
  combat('combat_sacrifice_redraw', 84, 'Swap Clogged Cards (SWAP 1♥)', 'Explains the red SWAP 1♥ button introduced on 2-6 to clear clogged boards.',
    step('sacrifice-btn', 'combat:sacrifice-btn', 'NEW BUTTON', 'lorc/recycle', 'Swap Clogged Cards (SWAP 1♥)',
      'Board clogged? With 2+ Hearts, tap SWAP 1♥ twice to spend 1 Heart, deal 3 fresh cards, and blast the foe!', { mood: 'curious', cutout: PILL })),
  combat('combat_score_equation', 75, 'Damage Equation Bar', 'Tells new players what the Damage Bar shows without opening the busy detail modal.',
    step('score-bar', 'combat:score-bar', 'DAMAGE BAR', 'lorc/crossed-swords', 'Your Damage Bar',
      'Your match plus any Bomb or weapon blasts add up right here so you see the total damage!', { cutout: R10 })),
  combat('combat_score_modal', 75, 'Damage Breakdown Modal', 'Introduces tapping the Damage Bar around 1-5 (once the player has more weapons) to inspect every bonus.',
    step('score-modal', 'combat:score-bar', 'DAMAGE DETAILS', 'lorc/crossed-swords', 'Tap for Full Damage Breakdown!',
      'Now that you have more weapons firing together, tap this Damage Bar (or ?) anytime to pause and inspect every bonus!', { cutout: R10 })),
  combat('combat_inactivity_bar', 91, 'Restless Enemy Meter', 'Explains the impatience bar under restless foes’ HP bar that punishes idling too long.',
    step('idle-bar', 'combat:inactivity-bar', 'STAY MOVING!', 'lorc/stopwatch', 'Restless Foe — Keep Matching!',
      'If this meter fills before you match, this restless foe rushes you. Every match resets it!', { mood: 'anticipation', cutout: R10 })),
  combat('combat_passives_hud', 74, 'Fighter Passives in Battle', 'Shows your fighter’s built-in passive ability chips in the HUD.',
    step('passives-strip', 'combat:passives-strip', 'FIGHTER POWERS', 'lorc/star-swirl', 'Your Built-In Fighter Powers',
      'Every fighter has built-in passive powers active all fight! Tap any badge anytime to read it.', { cutout: PILL })),

  // B. ADVENTURE MENU GUIDES (Menu open -> Fighter in BOTTOM-RIGHT)
  adv('adv_map_intro', 90, 'Adventure World Map', 'Explains the upward climb, Stars, unlocking new Worlds, and visiting Camp.', [
    step('stars', 'map:stars', 'WORLD MAP', 'lorc/flat-star', 'Your Stars Unlock Everything!',
      'Climb upward to free caged friends! Earn Stars to open new Worlds and unlock rewards along the trail.', { ctaLabel: 'Next', cutout: PILL }),
    step('camp-btn', 'map:camp-btn', 'CAMP', 'lorc/campfire', 'Power Up at Camp!',
      'Visit Camp anytime to spend Coins at the Workshop and upgrade your Weapons!', { mood: 'curious', cutout: R14, optional: true }),
  ]),
  adv('adv_camp_nudge', 93, 'Time to Visit Camp!', 'Points to the Camp button on the map right after Coins & Workshop unlock.',
    step('camp-btn', 'map:camp-btn', 'COINS & CAMP!', 'lorc/campfire', 'Spend Your Coins at Camp!',
      'You unlocked Coins and the Workshop! Visit Camp anytime to power up your Weapons and spend Coins.', { cutout: R14 })),
  adv('adv_camp_forced_map', 99, 'Visit Camp on the Map', 'Guides players straight to the Camp button on the Adventure Map after Workshop unlocks.',
    step('camp-btn', 'map:camp-btn', 'CAMP UNLOCKED', 'lorc/campfire', 'Tap Camp to Power Up!',
      'Camp lives right here on the Map! Tap Camp to visit the Workshop and power up your hits.', { mood: 'streak', interaction: 'tap-target', cutout: R14 })),
  adv('adv_camp_forced_reforce', 99, 'Spend Unspent Coins at Camp', 'Re-guides players carrying unspent coins to Camp after 3 levels with zero Workshop upgrades.',
    step('camp-btn', 'map:camp-btn', 'COINS WAITING', 'lorc/crown-coin', 'Power Up at Camp!',
      'You’re carrying unspent coins — let’s spend them at Camp so you hit harder!', { mood: 'anticipation', interaction: 'tap-target', cutout: R14 })),
  adv('adv_camp_forced_hub', 99, 'Open Workshop in Camp', 'Guides players from the Camp hub directly into the Workshop tab.',
    step('workshop-tab', 'camp:tab-workshop', 'WORKSHOP', 'lorc/anvil', 'Tap Workshop to Upgrade!',
      'Spend Coins in the Workshop for permanent upgrades — refunds are 100% free anytime!', { mood: 'streak', interaction: 'tap-target', cutout: R14 })),
  adv('adv_camp_forced_workshop', 99, 'Buy Your First Upgrade', 'Guides players to grab Heavy Hitter (+2 damage) and highlights Tough Hide (+1 extra Max Heart) on their first Workshop visit.', [
    step('buy-first', 'workshop:first-buyable', 'POWER UP!', 'lorc/fist', 'Grab Heavy Hitter First!',
      'Adds +2 base damage on every match! Tap to power up — every upgrade is 100% free to refund anytime!', { mood: 'streak', interaction: 'tap-target', cutout: R12 }),
    step('tough-hide', 'workshop:tough-hide', 'EXTRA HEART', 'lorc/shining-heart', 'Try Tough Hide for Safety!',
      'Tough Hide gives +1 extra Max Heart in every fight — great if you want extra safety, and free to refund anytime!',
      { mood: 'curious', interaction: 'pause', ctaLabel: 'Got it!', cutout: R12, optional: true }),
  ]),
  adv('adv_level_preview', 84, 'Pre-Fight Briefing', 'Explains the pre-fight briefing card and how to view an interactive example.',
    step('preview-lesson', 'preview:lesson', 'WHAT’S NEW', 'lorc/open-book', 'Check What’s New First',
      'Tap the briefing card anytime to see an interactive example!', { mood: 'curious', cutout: R14, optional: true })),
  adv('adv_preview_rainbow_swap', 96, 'Swap Your Weapon Belt for Prism-Wing Zyl', 'Encourages swapping Rainbow Charm onto your Weapon Belt before 1-6 Rainbow Hunt if you have not swapped weapons yet.',
    step('rainbow-swap', 'preview:rainbow-swap', 'WEAPON BELT', 'lorc/rainbow-star', 'Try Swapping Your Weapon Belt!',
      'Different foes reward different builds! Prism-Wing Zyl loves Rainbow matches — try swapping Rainbow Charm onto your belt!',
      { mood: 'streak', interaction: 'tap-target', cutout: R12 })),
  adv('adv_camp_hub', 92, 'Welcome to Camp', 'Introduces the Workshop for spending Coins and the Armory for swapping Weapons.', [
    step('workshop-tab', 'camp:tab-workshop', 'WORKSHOP', 'lorc/anvil', 'Spend Your Coins Here!',
      'Spend your Coins in the Workshop for permanent upgrades — refunds are 100% free anytime!', { ctaLabel: 'Next', cutout: R14, optional: true }),
    step('armory-tab', 'camp:tab-armory', 'ARMORY', 'lorc/gems', 'Your Weapon Belt',
      'Swap which Weapons you carry once you’ve collected extras!', { mood: 'curious', cutout: R14, optional: true }),
  ]),
  adv('adv_camp_fighters', 92, 'Rescued Fighters', 'Introduces the Fighters tab once you rescue another playable friend.',
    step('fighters-tab', 'camp:tab-fighters', 'FIGHTERS', 'lorc/cat', 'Swap Fighters Anytime!',
      'Tap Fighters to switch between friends you’ve rescued — each one brings a unique passive power!', { cutout: R14 })),
  adv('adv_bounty_board', 94, 'Bounty Board & Unlocking Evolutions', 'Explains weapon-linked Bounties, 1-tap equip shortcuts, and unlocking Weapon Evolutions.',
    step('bounty-card', 'bounty:first-card', 'BOUNTY BOARD', 'lorc/trophy', 'Unlock Weapons & Evolutions!',
      'Beat weapon challenges here to unlock new Weapons and Evolutions! Tap Equip on any card to slot it.', { ctaLabel: 'Let’s hunt!', cutout: R14, optional: true, allowFloatingFallback: true })),
  adv('adv_armory_and_evolutions', 95, 'Armory & Weapon Belt', 'Walks through the Weapon Belt and matching Synergy tags in the Armory.', [
    step('belt', 'armory:belt', 'ARMORY', 'lorc/gems', 'Your Active Weapon Belt',
      'These slots hold the Weapons you bring into battle! Tap any weapon below to inspect, equip, or swap it.', { ctaLabel: 'Next', cutout: R14 }),
    step('synergy', 'armory:synergy', 'COMBO POWER', 'lorc/star-swirl', 'Match Synergies for Big Combos',
      'Weapons sharing a tag (like Blasts or Marks) power each other up and make your whole belt stronger!', { mood: 'curious', optional: true }),
  ]),
  adv('adv_armory_evolutions', 94, 'Arming Weapon Evolutions', 'Shows where unlocked Weapon Evolutions live in the Armory and how to arm them.',
    step('evolutions', 'armory:evolutions', 'EVOLUTIONS', 'lorc/crystal-shine', 'Arm Your Evolutions!',
      'Unlocked Evolutions live here! Tap one to arm it, then finish its mid-fight mini-goal to awaken it!')),
  adv('adv_swap_lenses_intro', 97, 'How to Socket Swap Lenses', 'Hands-on World 3 walkthrough showing how Swap Lenses replace a rule cleanly and snap onto a belt weapon.', [
    step('armory-tray', 'armory:lens-tray', 'SWAP LENSES', 'lorc/spectacle-lenses', 'Meet Swap Lenses!',
      'Each Lens replaces one rule on a weapon — clean, zero bloat, and 100% free to move anytime!',
      { ctaLabel: 'Try it!', cutout: R14, optional: true }),
    step('preview-tray', 'preview:lens-tray', 'SWAP LENSES', 'lorc/spectacle-lenses', 'Meet Swap Lenses!',
      'Each Lens replaces one rule on a weapon — clean, zero bloat, and 100% free to move anytime!',
      { ctaLabel: 'Try it!', cutout: R14, optional: true }),
    step('pick-cadence', 'lens-card:cadence-3rd', 'TRY IT!', 'delapouite/metronome', 'Tap Cadence Lens!',
      'Tap Cadence Lens to highlight compatible weapons on your belt — it turns random chance into every 3rd match!',
      { mood: 'streak', interaction: 'tap-target', cutout: R12 }),
    step('socket-weapon', 'belt-slot:first-swap-eligible', 'SNAP IT ON!', 'delapouite/card-exchange', 'Snap It Onto Your Weapon!',
      'Tap this highlighted weapon to socket Cadence Lens — zero randomness, fires right on cue!',
      { mood: 'anticipation', interaction: 'tap-target', cutout: { shape: 'rounded', padding: 8, radius: 14 }, optional: true }),
    step('diff-praise', 'weapon-swap-diff', 'CLEAN SWAP!', 'delapouite/sparkles', 'Look at That Clean Swap!',
      'Test it on the Training Dummy or take it straight into 3-2 Sabotage! — guaranteed triggers beat Jammer-Zix’s weapon-jamming trick!',
      { ctaLabel: 'Let’s go!', cutout: R12, optional: true, allowFloatingFallback: true }),
  ]),
  adv('adv_weapon_filters', 93, 'Effects & Evolution Triggers Filters', 'Explains switching between Effects (what weapons do) and Evolution Triggers (what wakes evolutions up) to build matching trigger combos.',
    step('weapon-filters', 'loadout:weapon-filters', 'WEAPON FILTERS', 'lorc/archery-target', 'Two Ways to Filter Weapons',
      'Switch between Effects (what weapons do) and Evolution Triggers (what wakes evolutions up) to stack matching triggers!',
      { mood: 'curious', cutout: R12, allowFloatingFallback: false })),
  adv('adv_workshop_upgrades', 95, 'Workshop & Weapon Tuning', 'Explains spending Coins on permanent Workshop upgrades, free refunds, and Weapon Tuning.', [
    step('coins', 'workshop:coins', 'WORKSHOP', 'lorc/crown-coin', 'Spend Your Coins Worry-Free!',
      'Spend Coins on Heavy Hitter (+2 damage) or Tough Hide (+1 Max Heart) — refunds are 100% free anytime!', { ctaLabel: 'Next', cutout: PILL }),
    step('weapon-tuning', 'workshop:weapon-tuning', 'WEAPON TUNING', 'lorc/gear-hammer', 'Tune Your Favorite Weapons!',
      'Spend Coins here to upgrade stats on your favorite Weapons — bigger hits, better odds, or wider blasts!', { mood: 'curious', cutout: R14, optional: true }),
  ]),

  // C. STARFALL SUMMIT ("ROGUELIKE MODE") GUIDES (Fighter in BOTTOM-RIGHT)
  spire('spire_setup_intro', 95, 'Welcome to Starfall Summit', 'Introduces Starfall Summit’s fresh climbs and fighter starter kits.',
    step('fighters', 'spire:setup-fighters', 'STARFALL SUMMIT', 'delapouite/falling-star', 'Welcome to Starfall Summit!',
      'Every climb starts fresh! Browse Fighters to compare their Hearts, Coins, and starter Weapon — then start whenever you’re ready.', { ctaLabel: 'Browse Fighters', cutout: R14 })),
  spire('spire_map_intro', 94, 'Summit Map & Gear', 'Explains carry-over Hearts, picking glowing rooms, and inspecting Weapons & Evolutions.', [
    step('header-stats', 'spire:header-stats', 'CARRY HEARTS', 'lorc/heart-inside', 'Hearts Carry Between Fights!',
      'Keep an eye on your Hearts & Coins — visit Campfires to heal, and pick any glowing room at the bottom!', { mood: 'curious', ctaLabel: 'Next' }),
    step('build-btn', 'spire:build-btn', 'YOUR GEAR', 'lorc/crystal-shine', 'Inspect Your Weapons & Evolutions',
      'Tap Gear up top anytime to inspect your Weapons, Synergies, and any Evolutions unlocked from Elites!', { cutout: PILL }),
  ]),
  spire('spire_reward_draft', 94, 'Drafting Summit Rewards', 'Explains inspecting and selecting weapons with color-coded Synergy tags and 20-coin Rerolls.',
    step('weapon-draft', 'spire:reward-weapons', 'VICTORY LOOT!', 'lorc/gems', 'Draft New Weapons After Every Fight!',
      'Tap any weapon for details, then Select 1 to add or upgrade it! Match color-coded Synergy tags — or spend 20 coins to Reroll.', { ctaLabel: 'Pick my loot!', cutout: R14, optional: true })),
  spire('spire_shop_intro', 93, 'Summit Shop & Forging', 'Explains buying Weapons, locking offers with the padlock icon, and Forging one weapon per Shop.', [
    step('shop-weapons', 'spire:shop-weapons', 'SUMMIT SHOP', 'lorc/crown-coin', 'Welcome to the Summit Shop!',
      'Spend Coins on Weapons or Upgrades. Can’t afford one yet? Tap the padlock icon to save it for next Shop!', { ctaLabel: 'Next', cutout: R14, optional: true, allowFloatingFallback: true }),
    step('shop-forge', 'spire:shop-forge', 'FORGE & HEAL', 'lorc/anvil', 'Forge a Weapon or Heal!',
      'Once per Shop, Forge any weapon +1 Level — even Starforging ★ past Level 5! Need Hearts? Check the Tonic at the bottom.', { mood: 'streak', ctaLabel: 'Let’s shop!', cutout: R14, optional: true }),
  ]),
  spire('spire_campfire_intro', 93, 'Campfire: Rest or Forge', 'Explains the Campfire choices: Rest to heal or Forge a weapon stronger.',
    step('forge', 'spire:campfire-forge', 'CAMPFIRE', 'lorc/campfire', 'Campfire: Pick One Bonus!',
      'Campfires give you ONE choice: Rest to heal Hearts, or Forge any weapon stronger!', { cutout: R14, optional: true, allowFloatingFallback: true })),
  spire('spire_build_evolutions', 95, 'Summit Weapons & Evolutions', 'Shows how to inspect Weapons, Synergies, and switch Evolutions unlocked from Elite foes.', [
    step('belt', 'spire:build-belt', 'YOUR BELT', 'lorc/gems', 'Your Summit Weapons',
      'Tap any weapon to inspect its stats, Synergies, and Evolutions.', { mood: 'curious', ctaLabel: 'Next', cutout: R14, optional: true }),
    step('evos', 'spire:build-evos', 'EVOLUTIONS', 'lorc/crystal-shine', 'Awakening Evolutions',
      'Defeat Elite foes to unlock Weapon Evolutions (pick 1 of 3) — then tap here anytime to switch between unlocked ones!', { cutout: R14, optional: true }),
  ]),
  spire('spire_encounter_preview', 92, 'Summit Battle Briefing', 'Shows how to check the foe’s Counter-Parry rule before entering a Summit fight.',
    step('preview-parry', 'spire:preview-parry', 'SCOUT THE FOE', 'lorc/shield-reflect', 'Check the Counter-Parry First!',
      'Peek here before battle to see what match shatters this foe’s attack — plus any special tricks!', { mood: 'curious', cutout: R14, optional: true, allowFloatingFallback: false })),
  spire('spire_mystery_event', 92, 'Mystery Encounters', 'Explains Summit Mystery narrative rooms and risk-vs-reward choices.',
    step('event-choices', 'spire:event-choices', 'MYSTERY ROOM', 'lorc/uncertainty', 'Choose Your Own Adventure!',
      'Mystery rooms bring storybook choices — safe steady rewards, or bold gambles for bigger prizes!', { mood: 'curious', cutout: R14, allowFloatingFallback: true })),
  spire('spire_treasure_vault', 92, 'Golden Treasure Vault', 'Explains free Treasure Vault relics (Weapon or double-Coins payout).',
    step('vault-choices', 'spire:treasure-choices', 'TREASURE VAULT', 'lorc/crown-coin', 'Free Vault Loot — Pick One!',
      'Every Golden Vault offers 1 free prize — pick a high-level Weapon or a pile of Coins for the next Shop!', { ctaLabel: 'Claim loot!', cutout: R14, allowFloatingFallback: true })),

  // D. SUMMIT PEAK ("LAB") GUIDES — Crisp, visual-first tutorials for Shop, Lock Mode, Evo, Auto-Piñata & Retries!
  labMenu('lab_shop_intro', 96, 'Summit Peak Shop', 'Shows first-time players where to spend Coins on 3–4 items and how top-bar Lock Mode saves items for next floor.', [
    step('offers', 'lab:shop-offers', 'SUMMIT SHOP', 'lorc/crown-coin', 'Buy Upgrades Here!',
      'Spend your Coins before every wave! Tap any card to buy weapons & upgrades — you can grab 3 or 4 right away!', { ctaLabel: 'Next', cutout: R14, allowFloatingFallback: true }),
    step('lock-mode', 'lab:shop-lock', 'LOCK MODE', 'lorc/padlock', 'Save Items for Next Floor',
      'Short on Coins? Tap Lock up top, then tap any item card to hold it for the next floor!', { mood: 'curious', ctaLabel: 'Let’s shop!', cutout: PILL, optional: true }),
  ]),
  labMenu('lab_evo_intro', 95, 'Free Permanent Evolution', 'Introduces the dedicated Free Evolution window earned after defeating an Elite floor.',
    step('evo-choices', 'lab:evo-choices', 'FREE EVOLUTION', 'lorc/crystal-shine', 'Evolve 1 Weapon Free!',
      'Beating an Elite earned a free permanent Evolution! Pick a weapon to supercharge it for the rest of the run.', { mood: 'streak', ctaLabel: 'Pick one!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_pinata_auto', 95, 'Auto-Piñata Card', 'Clarifies that the Piñata weapon drops onto the board automatically every wave — match it twice to crack it.',
    step('pinata-card', 'lab:card-pinata', 'AUTO PIÑATA', 'delapouite/pinata', 'Your Piñata Auto-Dropped!',
      'No need to place it — your Piñata hangs itself on the board automatically! Match it twice to crack it for +35 DMG & +10¢!', { mood: 'streak', ctaLabel: 'Whack it!' }), ['lab']),
  combat('lab_marked_card', 93, 'Marked Target Card', 'Highlights auto-marked target and treasure cards on the Summit Peak board.',
    step('marked-card', 'lab:card-marked', 'BONUS TARGET', 'lorc/archery-target', 'Match This Bonus Card!',
      'Your gear auto-tagged this glowing card — include it in a match for big bonus damage and Coins!', { mood: 'streak', ctaLabel: 'Got it!' }), ['lab']),
  labMenu('lab_floor_retry', 94, 'Floor Retries', 'Introduces the 2 Floor Retries available on defeat so players can jump right back in with their full build.',
    step('retry-floor', 'lab:retry-floor', 'SECOND CHANCE', 'lorc/return-arrow', 'You Have 2 Floor Retries!',
      'Tough wave? Tap Retry Floor to jump right back in with full Hearts and your whole build!', { mood: 'anticipation', ctaLabel: 'Got it!', cutout: R14, allowFloatingFallback: true })),
  combat('lab_hidden_chest', 96, 'Hidden Treasure Chest', 'Highlights the golden glow peeking from behind a board card hiding a mid-fight Treasure Chest.',
    step('hidden-chest', 'lab:card-hidden-chest', 'TREASURE!', 'skoll/open-treasure-chest', 'Hidden Treasure Chest!',
      'See the golden glow behind this card? Match it to crack open a Treasure Chest and pick 1 of 3 free items mid-fight!', { mood: 'streak', ctaLabel: 'Find it!' }), ['lab']),
];

export const SPOTLIGHT_BY_ID: Readonly<Record<string, SpotlightTourSpec>> = Object.fromEntries(
  SPOTLIGHT_CATALOG.map(t => [t.id, t])
);
export const getSpotlightTour = (id: string): SpotlightTourSpec | undefined => SPOTLIGHT_BY_ID[id];
