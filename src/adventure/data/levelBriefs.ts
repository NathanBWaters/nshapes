/**
 * Hand-crafted, ultra-short 1-line pre-battle briefs for every Adventure Mode stage.
 *
 * Design laws:
 *  - Every level in `LEVELS` (Worlds 1–5 main path, 3 Overlords, 13 side branches/trials)
 *    plus Practice (`1-4D`) has its own individually written, natural-voice brief.
 *  - Each brief spotlights what is NEW or signature on THAT exact level and aligns 1:1
 *    with `MECHANICS[level.introduces]` and Track B World 1–2 pacing.
 *  - Uses "Purple" (never "Pink") everywhere.
 *  - Counter debuts live exclusively on `1-8` (Timing Counter) and `2-6` (Specific Counter),
 *    plus `3-5P` (Axolotl's Tidal Counter fighter trial).
 */

export type BriefVisualKind =
  | 'trio_unique'
  | 'trio_number'
  | 'trio_rainbow'
  | 'trio_shading'
  | 'hearts'
  | 'weapon_belt'
  | 'big_hits'
  | 'gold_card'
  | 'bomb'
  | 'armor'
  | 'timer'
  | 'evolution'
  | 'snare'
  | 'hints'
  | 'counter'
  | 'power_cards'
  | 'dud'
  | 'flip'
  | 'overshield'
  | 'purity'
  | 'sabotage'
  | 'waves'
  | 'coin_rush'
  | 'double_damage'
  | 'vanish'
  | 'shift'
  | 'inactivity'
  | 'heal_foe'
  | 'shuffle'
  | 'tentacle_lock'
  | 'boss'
  | 'fighter_trial'
  | 'practice'
  | 'moves'
  | 'mechanic';

export interface LevelBriefDef {
  /** Short plain-English title shown next to the NEW badge (when new). */
  readonly headline: string;
  /** Exactly 1 crisp, ultra-short plain-English sentence matching `level.introduces`. */
  readonly sentence: string;
  /** Authentic in-game visual rendered via `BriefVisualCard` (`LiveDemoBoard` or emblem). */
  readonly visual: BriefVisualKind;
  /** Optional concise numeric/rule chip inside the visual stage (e.g. `20s`, `3 HITS`, `×5`). */
  readonly badgeText?: string;
  /** Optional Counter Bar rule label when `visual === 'counter'`. */
  readonly counterRuleLabel?: string;
}

export interface CounterDebutBriefDef {
  readonly mechanicId: 'set_parry' | 'counter_parry';
  readonly headline: string;
  readonly sentence: string;
  readonly counterRuleLabel: string;
}

/**
 * Counter-Bar debut callouts shown ONLY on the two levels where Countering debuts:
 *  - `1-8` (Timing Counter: any match during windup counters; gold zone = Perfect)
 *  - `2-6` (Specific Counter: match the rule on the red bar to shatter the attack)
 */
export const COUNTER_DEBUT_BRIEFS: Readonly<Record<string, CounterDebutBriefDef>> = {
  '1-8': {
    mechanicId: 'set_parry',
    headline: 'Counter Bar',
    sentence: 'Match while the red bar rises to counter — hit the gold zone for a Perfect burst!',
    counterRuleLabel: 'ANY MATCH',
  },
  '2-6': {
    mechanicId: 'counter_parry',
    headline: 'Specific Counters',
    sentence: 'Hoard-Bot demands All Circles when the red bar rises — match the rule to shatter it!',
    counterRuleLabel: 'ALL CIRCLES',
  },
};

export const LEVEL_BRIEFS: Readonly<Record<string, LevelBriefDef>> = {
  // ════════════════════ WORLD 1 · SUNNY MEADOW ════════════════════
  '1-1': {
    headline: 'How to Match',
    sentence: 'Pick 3 cards where Shape and Color are each all the same or all different.',
    visual: 'trio_unique',
  },
  '1-2': {
    headline: '3 Hearts',
    sentence: 'You have 3 hearts — wrong matches cost 1!',
    visual: 'hearts',
  },
  '1-3': {
    headline: 'All Unique Match',
    sentence: 'Combine 3 different shapes and 3 different colors to score an All Unique Match.',
    visual: 'trio_unique',
  },
  '1-4': {
    headline: 'Hunt Gold Coin Cards!',
    sentence: 'Match shimmering Gold cards for +15 to +25 bonus coins to power up at Workshop!',
    visual: 'gold_card',
    badgeText: '+15–25',
  },
  '1-5': {
    headline: 'New Trait: Number',
    sentence: 'Cards now carry 1, 2, or 3 shapes: match all the same count, or 1-2-3.',
    visual: 'trio_number',
  },
  '1-6': {
    headline: 'Rainbow Matches',
    sentence: 'Grab one orange, one blue, and one purple card to score a Rainbow Match!',
    visual: 'trio_rainbow',
  },
  '1-7': {
    headline: 'Big Hits',
    sentence: 'Pair your fighter and belt weapons to crack Toot-Quill for 300+ in one match.',
    visual: 'big_hits',
    badgeText: '300+',
  },
  '1-8': {
    headline: 'Bling-Digger',
    sentence: 'Bling-Digger keeps dusting fresh Gold cards worth +15 to +25 bonus coins all fight!',
    visual: 'gold_card',
    badgeText: '+15–25',
  },
  '1-9': {
    headline: 'First Awakening',
    sentence: 'Awaken your new Cluster Charge Evolution mid-fight to blast whole columns!',
    visual: 'evolution',
    badgeText: 'EVO',
  },
  '1-10': {
    headline: 'Armored Card',
    sentence: 'Commander Clank-Dome armors one card that takes 3 matches to crack.',
    visual: 'armor',
    badgeText: '3 HITS',
  },

  // ════════════════════ WORLD 2 · CRASH-SITE WOODS ════════════════════
  '2-1': {
    headline: 'The Clock',
    sentence: 'Timed battles replace move limits with a generous 210s clock — keep matching!',
    visual: 'timer',
    badgeText: '210s',
  },
  '2-2': {
    headline: 'Weapon Evolutions',
    sentence: "Hit your belt weapon's goal mid-fight to awaken its permanent Evolution!",
    visual: 'evolution',
    badgeText: 'EVO',
  },
  '2-3': {
    headline: 'Manual Hints',
    sentence: 'Tap the golden Hint bulb with your 3 starting hints whenever you get stuck.',
    visual: 'hints',
    badgeText: '3',
  },
  '2-4': {
    headline: 'Time Bombs',
    sentence: "Match Buzz-Fuzz's 20-second Bomb card before 0s for a 3×3 Uno-Reverse blast!",
    visual: 'bomb',
    badgeText: '20s',
  },
  '2-5': {
    headline: 'Snare Traps',
    sentence: 'Skip red Snare cards and match the green neighbor they point to for a 3×3 blast!',
    visual: 'snare',
  },
  '2-6': {
    headline: 'Power & Holo Cards',
    sentence: 'Hunt +5 Power cards and shimmering Holo cards while Hoard-Bot swipes extras.',
    visual: 'power_cards',
  },
  '2-7': {
    headline: 'Dud Cards',
    sentence: 'Junk-Worm drops unmatchable Dud cards — work around them or blast them clear.',
    visual: 'dud',
  },
  '2-8': {
    headline: 'Face-Down Cards',
    sentence: 'Hoot-Beam flips cards face-down — every match you land can flip them back up.',
    visual: 'flip',
  },
  '2-9': {
    headline: 'Escalating Purity',
    sentence: 'Step up match variety (1 different, then 2, then All Unique) for bigger hits.',
    visual: 'purity',
  },
  '2-10': {
    headline: 'Opening Bomb',
    sentence: 'Dr. Web-Plunger opens with a live 10-second Bomb — defuse it first for a 3×3 blast!',
    visual: 'bomb',
    badgeText: '10s',
  },

  // ════════════════════ WORLD 3 · S.S. GALAXY NOGGIN ════════════════════
  '3-1': {
    headline: 'Shading & Surges',
    sentence: 'Solid, striped, and open fills join — purple Surges flip on a 4th trait for ×5!',
    visual: 'trio_shading',
    badgeText: '×5',
  },
  '3-2': {
    headline: 'Belt Sabotage',
    sentence: 'Jammer-Zix cuts three random weapon types to a third — mix up your belt!',
    visual: 'sabotage',
    badgeText: '⅓',
  },
  '3-3': {
    headline: 'Three Waves',
    sentence: 'Three alien waves march out back-to-back with a brief breather between foes.',
    visual: 'waves',
    badgeText: '3 WAVES',
  },
  '3-4': {
    headline: 'Coin Rush',
    sentence: 'Bonus coins rain down across three quick alien bazaar waves to fund Camp upgrades.',
    visual: 'coin_rush',
    badgeText: 'COINS',
  },
  '3-5': {
    headline: 'Surge Burst',
    sentence: 'Dam-Bot Chomp brings a huge health bar — unleash Evolutions during ×5 Surges!',
    visual: 'trio_shading',
    badgeText: '×5',
  },
  '3-6': {
    headline: 'Double or Nothing',
    sentence: 'Everything hits twice as hard both ways against Gamble-Imp Krax, so swing huge!',
    visual: 'double_damage',
    badgeText: '2×',
  },
  '3-7': {
    headline: 'Shrinking Board',
    sentence: 'Every 20 seconds, Tunnel-Bore yanks a card off the board for good.',
    visual: 'vanish',
    badgeText: '-1/20s',
  },
  '3-8': {
    headline: 'Shifting Traits',
    sentence: 'Chroma-Disco scrambles card traits every 20 seconds — grab matches fast!',
    visual: 'shift',
    badgeText: '20s',
  },
  '3-9': {
    headline: 'Time Thief',
    sentence: 'Each match costs 5 seconds off your clock against Chrono-Crow — make big hits!',
    visual: 'timer',
    badgeText: '-5s',
  },
  '3-10': {
    headline: "Don't Stall",
    sentence: 'Go 35 seconds without a match and DJ Ram-Toaster charges straight into your hearts.',
    visual: 'inactivity',
    badgeText: '35s',
  },

  // ════════════════════ WORLD 4 · PLANET NOGGIN-9 ════════════════════
  '4-1': {
    headline: 'Ride the Wave',
    sentence: 'Stack damage and Evolutions before the purple Surge hits for a ×5 burst!',
    visual: 'trio_shading',
    badgeText: '×5',
  },
  '4-2': {
    headline: 'Overclocked Fight',
    sentence: 'Hyper-Buzz speeds the clock up by 20% while boosting your damage by 20%.',
    visual: 'timer',
    badgeText: '+20%',
  },
  '4-3': {
    headline: 'Regenerating Foe',
    sentence: 'Steady damage wins here because Orbit-Vulture heals 1 health every 10 seconds.',
    visual: 'heal_foe',
    badgeText: '+1/10s',
  },
  '4-4': {
    headline: 'Glass Cannon',
    sentence: 'Every match deals double damage against Sting-Lotus, while mistakes cost 2 hearts.',
    visual: 'double_damage',
    badgeText: '2×',
  },
  '4-5': {
    headline: 'Harsh Penalty',
    sentence: 'Double-check every tap — each wrong match wipes 2 extra cards off the board.',
    visual: 'vanish',
    badgeText: '-2 MISS',
  },
  '4-6': {
    headline: '15s Countdown',
    sentence: 'Viper-Clock plants a 15-second countdown trap — defuse it for a 3×3 blast!',
    visual: 'bomb',
    badgeText: '15s',
  },
  '4-7': {
    headline: 'Board Shuffle',
    sentence: 'Once a minute, Honk-Vortex scrambles every card into brand-new spots.',
    visual: 'shuffle',
    badgeText: '60s',
  },
  '4-8': {
    headline: 'Ice Shield',
    sentence: 'Cryo-Cortex doubles damage both ways and cuts laser gear to a third.',
    visual: 'double_damage',
    badgeText: 'LASER ⅓',
  },
  '4-9': {
    headline: 'Gaze Drain',
    sentence: 'Every 16 seconds Oracle Cyclo-Vox pins a 10-second countdown while shifting traits.',
    visual: 'bomb',
    badgeText: '10s',
  },
  '4-10': {
    headline: 'Triple Threat',
    sentence: 'Duds, a 3-hit armored card, and shrinking slots collide against Fang-Dominion.',
    visual: 'armor',
    badgeText: '3 HITS',
  },
  '4-11': {
    headline: 'Dragon Scales',
    sentence: 'Two 3-hit Dragon Scale cards, a faster clock, and double damage await Draconis.',
    visual: 'boss',
    badgeText: '2 SCALES',
  },

  // ════════════════════ WORLD 5 · OVERLORD'S CITADEL ════════════════════
  '5-1': {
    headline: 'Tentacle Lock',
    sentence: 'Every 18 seconds Admiral Tentacortex locks a weapon — clear its 12-second card for ×1.5!',
    visual: 'tentacle_lock',
    badgeText: '×1.5',
  },
  '5-2': {
    headline: 'Devouring Maw',
    sentence: 'Void-Maw Omega devours 2 extra cards per match under a 50% faster clock.',
    visual: 'vanish',
    badgeText: '-2/MATCH',
  },
  '5-3': {
    headline: 'No Mercy',
    sentence: 'No hints, fast healing, and double damage leave zero room for sloppy taps.',
    visual: 'double_damage',
    badgeText: 'NO HINTS',
  },
  '5-4': {
    headline: 'Razor Quills',
    sentence: 'One wrong tap removes 3 board cards alongside double damage and Heavy Slams.',
    visual: 'vanish',
    badgeText: '-3 MISS',
  },
  '5-5': {
    headline: 'Synapse Chains',
    sentence: 'All the Brains links 3 Synapse cards every 20s — clear all 3 for ×2.5 Overload!',
    visual: 'boss',
    badgeText: 'SYNAPSE',
  },
  '5-5B': {
    headline: 'Three Cosmic Heads',
    sentence: 'Three cosmic heads escalate from trait shifts and 12s Bombs to a Gravity Slam.',
    visual: 'boss',
    badgeText: '3 HEADS',
  },
  '5-5C': {
    headline: 'Hyper & Stasis Eras',
    sentence: 'Time swings between fast Hyper-Era (+50% damage) and frozen Stasis-Era bursts.',
    visual: 'boss',
    badgeText: 'ERA FLIP',
  },

  // ════════════════════ SIDE BRANCHES — FIGHTER TRIALS & ELITES ════════════════════
  '1-5F': {
    headline: 'Sly Fox: Combo',
    sentence: "Chain matches within 6.5 seconds to build Sly Fox's Combo and fire Hot Streak!",
    visual: 'fighter_trial',
    badgeText: '6.5s COMBO',
  },
  '2-5C': {
    headline: 'Corgi: Fetch & Zoomies',
    sentence: 'Matching Power, Gold, or Holo cards fetches more, and every 5th triggers Zoomies.',
    visual: 'fighter_trial',
    badgeText: 'FETCH',
  },
  '2-8B': {
    headline: 'Panda: Last Stand',
    sentence: "Drop to 1 heart to wake Panda's Double Damage — pair with Overshields to stay safe!",
    visual: 'fighter_trial',
    badgeText: '1♥ = 2×',
  },
  '2-9P': {
    headline: 'Penguin: Deep Freeze',
    sentence: "Fire Rainbow Matches to freeze Chrono-Swoop's fast clock for 2.5 seconds!",
    visual: 'fighter_trial',
    badgeText: 'FREEZE',
  },
  '3-5P': {
    headline: 'Axolotl: Tidal Counter',
    sentence: "Ride Axolotl's wider Counter zone for splash hits and faster Big Scoop Echoes!",
    visual: 'counter',
    counterRuleLabel: '+35% GOLD',
  },
  '3-3E': {
    headline: 'Bomb Swarm',
    sentence: 'A quarter of fresh cards land as 10-second Bombs alongside an 8-second countdown.',
    visual: 'bomb',
    badgeText: '8s',
  },
  '3-3E2': {
    headline: 'Circuit Trap',
    sentence: 'Fang-Circuit mixes 15-second trait shifts, 10-second Bombs, and Snares together.',
    visual: 'snare',
    badgeText: '15s SHIFT',
  },
  '3-8E': {
    headline: 'Hidden & Shuffled',
    sentence: 'Over a third of cards land face-down while Ink-Nebula shuffles every 30 seconds.',
    visual: 'flip',
    badgeText: '30s',
  },
  '4-2E': {
    headline: '30s Heavy Slam',
    sentence: 'Pause 30 seconds against Slam-Cortex and a Heavy Slam takes 2 hearts.',
    visual: 'inactivity',
    badgeText: '30s → -2♥',
  },
  '4-2E2': {
    headline: 'Turbo Time Drain',
    sentence: 'With a 50% faster clock and 4s stolen per match, aim for a few massive hits!',
    visual: 'timer',
    badgeText: '1.5× / -4s',
  },
  '4-5E': {
    headline: 'Double Armor',
    sentence: 'Two 3-hit armored cards sit behind blast and laser resistance — crack them directly!',
    visual: 'armor',
    badgeText: '2×3 HITS',
  },
  '4-7E': {
    headline: 'Card Hoarder',
    sentence: 'Vault-Beav pockets an extra card every match and swipes another every 18 seconds.',
    visual: 'vanish',
    badgeText: '-1/18s',
  },
  '4-7E2': {
    headline: 'Oracle Chamber',
    sentence: 'Hidden cards, 40-second shuffles, and a 10-second countdown collide inside the chamber.',
    visual: 'flip',
    badgeText: '10s',
  },

  // ════════════════════ PRACTICE ════════════════════
  '1-4D': {
    headline: 'Practice Arena',
    sentence: 'No clock, no move limit, and endless hearts — test any fighter, belt, or evolution.',
    visual: 'practice',
  },
};

/**
 * Default visual preset for every mechanic ID so both `BriefVisualCard` and
 * `MechanicIntro` ("See details") share the exact same live 3×3 visual language.
 */
export const MECHANIC_VISUAL_DEFAULTS: Readonly<
  Record<string, { visual: BriefVisualKind; badgeText?: string; counterRuleLabel?: string }>
> = {
  set_rule: { visual: 'trio_unique' },
  hearts: { visual: 'hearts' },
  all_different: { visual: 'trio_unique' },
  charm: { visual: 'gold_card', badgeText: '+15–25' },
  attr_number: { visual: 'trio_number' },
  rainbow: { visual: 'trio_rainbow' },
  big_hits: { visual: 'big_hits', badgeText: '300+' },
  golden_mole: { visual: 'gold_card', badgeText: '+15–25' },
  coins: { visual: 'gold_card', badgeText: '+15–25' },
  time_bombs: { visual: 'bomb', badgeText: '20s' },
  triple_card: { visual: 'armor', badgeText: '3 HITS' },
  timer: { visual: 'timer', badgeText: '210s' },
  evolutions: { visual: 'evolution', badgeText: 'EVO' },
  snares: { visual: 'snare' },
  hints: { visual: 'hints', badgeText: '3' },
  power_cards: { visual: 'power_cards' },
  duds: { visual: 'dud' },
  face_down: { visual: 'flip' },
  overshields: { visual: 'overshield' },
  purity_chain: { visual: 'purity' },
  bombs: { visual: 'bomb', badgeText: '10s' },
  attr_shading: { visual: 'trio_shading', badgeText: '×5' },
  charm_slots: { visual: 'sabotage', badgeText: '⅓' },
  sabotage: { visual: 'sabotage', badgeText: '⅓' },
  waves: { visual: 'waves', badgeText: '3 WAVES' },
  coin_rush: { visual: 'coin_rush', badgeText: 'COINS' },
  dam_breaker: { visual: 'trio_shading', badgeText: '×5' },
  high_stakes: { visual: 'double_damage', badgeText: '2×' },
  card_removal: { visual: 'vanish', badgeText: '-1/20s' },
  attr_shift: { visual: 'shift', badgeText: '20s' },
  time_steal: { visual: 'timer', badgeText: '-5s' },
  inactivity: { visual: 'inactivity', badgeText: '35s' },
  surge_stack: { visual: 'trio_shading', badgeText: '×5' },
  fast_timer: { visual: 'timer', badgeText: '+20%' },
  regen: { visual: 'heal_foe', badgeText: '+1/10s' },
  double_damage: { visual: 'double_damage', badgeText: '2×' },
  invalid_punish: { visual: 'vanish', badgeText: '-2 MISS' },
  countdown: { visual: 'bomb', badgeText: '15s' },
  shuffle: { visual: 'shuffle', badgeText: '60s' },
  polar: { visual: 'double_damage', badgeText: 'LASER ⅓' },
  one_eyed: { visual: 'bomb', badgeText: '10s' },
  feral: { visual: 'armor', badgeText: '3 HITS' },
  dragon: { visual: 'boss', badgeText: '2 SCALES' },
  kraken: { visual: 'tentacle_lock', badgeText: '×1.5' },
  world_eater: { visual: 'vanish', badgeText: '-2/MATCH' },
  no_mercy: { visual: 'double_damage', badgeText: 'NO HINTS' },
  porcupine: { visual: 'vanish', badgeText: '-3 MISS' },
  final_boss: { visual: 'boss', badgeText: 'SYNAPSE' },
  final_boss_hydra: { visual: 'boss', badgeText: '3 HEADS' },
  final_boss_chrono: { visual: 'boss', badgeText: 'ERA FLIP' },
  bomb_swarm: { visual: 'bomb', badgeText: '8s' },
  cobra: { visual: 'snare', badgeText: '15s SHIFT' },
  deep_dark: { visual: 'flip', badgeText: '30s' },
  instant_death: { visual: 'inactivity', badgeText: '30s → -2♥' },
  savage: { visual: 'timer', badgeText: '1.5× / -4s' },
  double_armor: { visual: 'armor', badgeText: '2×3 HITS' },
  elite: { visual: 'vanish', badgeText: '-1/18s' },
  abyss: { visual: 'flip', badgeText: '10s' },
  set_parry: { visual: 'counter', counterRuleLabel: 'ANY MATCH' },
  counter_parry: { visual: 'counter', counterRuleLabel: 'ALL CIRCLES' },
  fighter_fire: { visual: 'fighter_trial', badgeText: '6s COMBO' },
  fighter_growth: { visual: 'fighter_trial', badgeText: 'FETCH' },
  fighter_grudge: { visual: 'fighter_trial', badgeText: '1♥ = 2×' },
  fighter_foresight: { visual: 'fighter_trial', badgeText: 'FREEZE' },
  fighter_oracle: { visual: 'counter', counterRuleLabel: '+35% GOLD' },
  practice: { visual: 'practice' },
  evo_counter: { visual: 'evolution', badgeText: 'EVO +1' },
};

export const getLevelBrief = (levelId: string): LevelBriefDef | undefined => LEVEL_BRIEFS[levelId];

export const getCounterDebutBrief = (levelId: string): CounterDebutBriefDef | undefined =>
  COUNTER_DEBUT_BRIEFS[levelId];
