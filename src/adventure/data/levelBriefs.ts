/**
 * Hand-crafted, bespoke 1-sentence pre-battle briefs for every Adventure Mode stage.
 *
 * Design laws:
 *  - Every level in `LEVELS` (Worlds 1–5 main path, 3 Overlords, 13 side branches/trials)
 *    plus Practice (`1-4D`) has its own individually written, natural-voice brief.
 *  - Each brief spotlights what is NEW or signature on THAT exact level and aligns 1:1
 *    with `MECHANICS[level.introduces]` so tapping "See details" always expands on the
 *    same mechanic the player just read about.
 *  - Zero generic boilerplate ("Defeat X in Ys", "Make sure to hit the counter" spam).
 *  - Counter debuts live exclusively on `1-6` (Timing Counter) and `2-4` (Specific Counter),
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
  /** Exactly 1 crisp, natural-voice plain-English sentence matching `level.introduces`. */
  readonly sentence: string;
  /** Authentic in-game visual rendered on the left of `BriefVisualCard`. */
  readonly visual: BriefVisualKind;
  /** Optional concise numeric/rule chip inside the visual stage (e.g. `20s`, `3 HITS`, `×4`). */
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
 * Counter-Bar debut callouts shown ONLY on the two levels where Countering actually debuts:
 *  - `1-6` (Timing Counter: any match during windup counters; gold zone = Perfect)
 *  - `2-4` (Specific Counter: match the rule on the red bar to shatter the attack)
 */
export const COUNTER_DEBUT_BRIEFS: Readonly<Record<string, CounterDebutBriefDef>> = {
  '1-6': {
    mechanicId: 'set_parry',
    headline: 'Counter Bar',
    sentence: 'When the red bar rises below the board, land any match to counter — hit the glowing gold zone for a Perfect Counter!',
    counterRuleLabel: 'ANY MATCH',
  },
  '2-4': {
    mechanicId: 'counter_parry',
    headline: 'Specific Counters',
    sentence: 'Inspector Shush-Lens demands an All Orange match when the red bar winds up — match the rule shown on the bar to shatter the strike.',
    counterRuleLabel: 'ALL ORANGE',
  },
};

export const LEVEL_BRIEFS: Readonly<Record<string, LevelBriefDef>> = {
  // ════════════════════ WORLD 1 · SUNNY MEADOW ════════════════════
  '1-1': {
    headline: 'How to Match',
    sentence: 'Pick 3 cards where Shape and Color are each all the same, or all different — never two alike and one odd.',
    visual: 'trio_unique',
  },
  '1-2': {
    headline: '3 Hearts',
    sentence: 'You have 3 hearts — wrong matches cost 1!',
    visual: 'hearts',
  },
  '1-3': {
    headline: 'All Unique Match',
    sentence: "Three different shapes and three different colors together make an All Unique Match, Gloop-Hop's favorite challenge.",
    visual: 'trio_unique',
  },
  '1-4': {
    headline: 'Weapon Belt',
    sentence: 'Every weapon on your belt fires automatically on each match, so swap favorites anytime while Flip-Blink flips a card face-down every 3 matches.',
    visual: 'weapon_belt',
  },
  '1-5': {
    headline: 'New Trait: Number',
    sentence: 'Cards now carry 1, 2, or 3 shapes on a wider 12-card board: match all the same count, or 1-2-3 in a row.',
    visual: 'trio_number',
  },
  '1-6': {
    headline: 'Rainbow Matches',
    sentence: 'Grab one orange, one blue, and one pink card to score a Rainbow Match against Prism-Wing Zyl.',
    visual: 'trio_rainbow',
  },
  '1-7': {
    headline: 'Big Hits',
    sentence: "Pair your fighter's ability with your equipped weapons to crack Toot-Quill for 300+ damage in a single match.",
    visual: 'big_hits',
    badgeText: '300+',
  },
  '1-8': {
    headline: 'Gold Coin Cards',
    sentence: 'Bling-Digger dusts a random card in gold worth +2 bonus coins, rewarding clean matches that scoop them all up.',
    visual: 'gold_card',
    badgeText: '+2',
  },
  '1-9': {
    headline: 'Time Bombs',
    sentence: "A ticking 20-second Time Bomb lands on the board every few turns — match that card before Buzz-Fuzz's fuse hits zero.",
    visual: 'bomb',
    badgeText: '20s',
  },
  '1-10': {
    headline: 'Armored Card',
    sentence: 'Commander Clank-Dome shields one card with thick armor that takes 3 matches to crack while 22-second bombs tick on the side.',
    visual: 'armor',
    badgeText: '3 HITS',
  },

  // ════════════════════ WORLD 2 · CRASH-SITE WOODS ════════════════════
  '2-1': {
    headline: 'The Clock',
    sentence: 'Starting in Crash-Site Woods, timed battles replace move limits — race the countdown clock and skip time gear since Snooze-Jar cuts it to a third.',
    visual: 'timer',
    badgeText: '80s',
  },
  '2-2': {
    headline: 'Weapon Evolutions',
    sentence: 'Hit the goal on any weapon in your belt to awaken its Evolution mid-fight, and permanent evolutions stay active until Ember-Gloop falls.',
    visual: 'evolution',
    badgeText: 'EVO',
  },
  '2-3': {
    headline: 'Snare Traps',
    sentence: 'Leave any snared card untouched and match the neighbor its arrow points to, defusing it for +8 bonus damage instead of losing a heart.',
    visual: 'snare',
  },
  '2-4': {
    headline: 'Manual Hints',
    sentence: 'Tap the golden Hint bulb with your 3 starting hints to light up a match whenever you want while Inspector Shush-Lens keeps free nudges silenced.',
    visual: 'hints',
    badgeText: '3',
  },
  '2-5': {
    headline: 'Power & Holo Cards',
    sentence: 'Hunt down +5 Power cards and shimmering Holo cards for huge extra damage while Hoard-Bot swipes 1 extra card on every match.',
    visual: 'power_cards',
  },
  '2-6': {
    headline: 'Dud Cards',
    sentence: "Junk-Worm sneaks dead Dud cards into the deck that can't be matched, so work around them or blast them clear with explosions and fire.",
    visual: 'dud',
  },
  '2-7': {
    headline: 'Face-Down Cards',
    sentence: 'A fifth of the board arrives face-down against Hoot-Beam, and every match you score can flip hidden cards right back up.',
    visual: 'flip',
  },
  '2-8': {
    headline: 'Overshields',
    sentence: 'Healing while already at full hearts builds a blue Overshield that blocks the next heart loss from any mistake, trap, or enemy hit.',
    visual: 'overshield',
  },
  '2-9': {
    headline: 'Escalating Purity',
    sentence: 'Step up your match variety in order (1 trait different, then 2, then All Unique) to earn chunkier base hits and bonus coins.',
    visual: 'purity',
  },
  '2-10': {
    headline: 'Opening Bomb',
    sentence: 'Dr. Web-Plunger opens the battle with a live 10-second bomb already ticking on the board — match that card first before it blows.',
    visual: 'bomb',
    badgeText: '10s',
  },

  // ════════════════════ WORLD 3 · S.S. GALAXY NOGGIN ════════════════════
  '3-1': {
    headline: 'Shading & Surges',
    sentence: 'Solid, striped, and open fills join the fight, and whenever a pink Surge switches on an extra trait, every match doubles (×2).',
    visual: 'trio_shading',
    badgeText: '×2',
  },
  '3-2': {
    headline: 'Belt Sabotage',
    sentence: 'Jammer-Zix cuts three random weapon types to a third, so mix different tools across your expanded belt instead of banking on one trick.',
    visual: 'sabotage',
    badgeText: '⅓',
  },
  '3-3': {
    headline: 'Three Waves',
    sentence: 'Three alien waves march out back-to-back aboard the spaceship with a brief clock breather between them until Matriarch Vox steps up.',
    visual: 'waves',
    badgeText: '3 WAVES',
  },
  '3-4': {
    headline: 'Coin Rush',
    sentence: 'Bonus coins rain down across three quick alien bazaar waves aboard the Galaxy Noggin, making this the best spot to fund Camp upgrades.',
    visual: 'coin_rush',
    badgeText: 'COINS',
  },
  '3-5': {
    headline: 'Surge Burst',
    sentence: 'Dam-Bot Chomp brings a massive health bar, so line up your strongest evolutions and Holo cards to cash in during ×2 Trait Surges.',
    visual: 'trio_shading',
    badgeText: '×2',
  },
  '3-6': {
    headline: 'Double or Nothing',
    sentence: 'Everything hits twice as hard both ways against Gamble-Imp Krax while time gear is cut to a third, so play sharp and swing huge.',
    visual: 'double_damage',
    badgeText: '2×',
  },
  '3-7': {
    headline: 'Shrinking Board',
    sentence: 'Every 20 seconds, Tunnel-Bore yanks a card off the board for good, shrinking your matching options if you slow down.',
    visual: 'vanish',
    badgeText: '-1/20s',
  },
  '3-8': {
    headline: 'Shifting Traits',
    sentence: 'Chroma-Disco scrambles one trait on random cards every 20 seconds, so snap up the match you see before it morphs away.',
    visual: 'shift',
    badgeText: '20s',
  },
  '3-9': {
    headline: 'Time Thief',
    sentence: 'Each match costs 5 seconds off your clock against Chrono-Crow, so trade rapid small matches for a few big ones.',
    visual: 'timer',
    badgeText: '-5s',
  },
  '3-10': {
    headline: "Don't Stall",
    sentence: 'Go 35 seconds without a match and DJ Ram-Toaster charges straight into your hearts — keep the matches flowing.',
    visual: 'inactivity',
    badgeText: '35s',
  },

  // ════════════════════ WORLD 4 · PLANET NOGGIN-9 ════════════════════
  '4-1': {
    headline: 'Ride the Wave',
    sentence: 'Stack base damage, Synergy links, and active Evolutions before the pink Surge hits so the ×2 boost doubles everything together.',
    visual: 'trio_shading',
    badgeText: '×2',
  },
  '4-2': {
    headline: 'Overclocked Fight',
    sentence: 'Hyper-Buzz speeds the clock up by 20%, but hands you 20% extra damage on every match to turn the rush into a sprint.',
    visual: 'timer',
    badgeText: '+20%',
  },
  '4-3': {
    headline: 'Regenerating Foe',
    sentence: 'Steady damage wins here because Orbit-Vulture heals 1 health every 10 seconds whenever you let off the gas.',
    visual: 'heal_foe',
    badgeText: '+1/10s',
  },
  '4-4': {
    headline: 'Glass Cannon',
    sentence: 'Every clean match deals double damage against Sting-Lotus, while a single slip burns 2 hearts right off your bar.',
    visual: 'double_damage',
    badgeText: '2×',
  },
  '4-5': {
    headline: 'Harsh Penalty',
    sentence: 'Double-check every tap against Magistrate Frost-Mind, because each wrong match wipes 2 extra cards off the board for good.',
    visual: 'vanish',
    badgeText: '-2 MISS',
  },
  '4-6': {
    headline: '15s Countdown',
    sentence: 'Viper-Clock plants a 15-second countdown trap on one card — work that card into a match before it hits zero or lose a heart.',
    visual: 'bomb',
    badgeText: '15s',
  },
  '4-7': {
    headline: 'Board Shuffle',
    sentence: 'Once a minute, Honk-Vortex scrambles where every card sits on the table: same cards, brand-new spots.',
    visual: 'shuffle',
    badgeText: '60s',
  },
  '4-8': {
    headline: 'Ice Shield',
    sentence: 'Cryo-Cortex doubles damage both ways and cuts laser gear to a third, so bring burn, blast, or Holo gear instead.',
    visual: 'double_damage',
    badgeText: 'LASER ⅓',
  },
  '4-9': {
    headline: 'Gaze Drain',
    sentence: 'Every 16 seconds Oracle Cyclo-Vox pins a 10-second Gaze countdown to a card while shifting traits every 12, though manual hints stay open.',
    visual: 'bomb',
    badgeText: '10s',
  },
  '4-10': {
    headline: 'Triple Threat',
    sentence: 'Duds, a 3-hit armored card, and a card eaten every 12 seconds all collide against Fang-Dominion — crack the armor early.',
    visual: 'armor',
    badgeText: '3 HITS',
  },
  '4-11': {
    headline: 'Dragon Scales',
    sentence: "Two 3-hit Dragon Scale cards, a 35% faster clock, and double damage both ways await at Arch-Psychic Draconis's observatory.",
    visual: 'boss',
    badgeText: '2 SCALES',
  },

  // ════════════════════ WORLD 5 · OVERLORD'S CITADEL ════════════════════
  '5-1': {
    headline: 'Tentacle Lock',
    sentence: 'Every 18 seconds Admiral Tentacortex wraps one weapon type in a tentacle — match its 12-second marked card to snap it free for ×1.5 damage.',
    visual: 'tentacle_lock',
    badgeText: '×1.5',
  },
  '5-2': {
    headline: 'Devouring Maw',
    sentence: 'Void-Maw Omega devours 2 extra cards per match under a 50% faster clock and slams for 2 hearts if you stall 25 seconds.',
    visual: 'vanish',
    badgeText: '-2/MATCH',
  },
  '5-3': {
    headline: 'No Mercy',
    sentence: 'No hints, time gear cut to a third, rapid 3-second healing, and double damage leave zero room for sloppy taps against Chrono-Reaper Nyx.',
    visual: 'double_damage',
    badgeText: 'NO HINTS',
  },
  '5-4': {
    headline: 'Razor Quills',
    sentence: 'One bad tap costs 3 board cards against Viceroy Quill-Star, plus double damage and a 2-heart Heavy Slam if you pause 35 seconds.',
    visual: 'vanish',
    badgeText: '-3 MISS',
  },
  '5-5': {
    headline: 'Synapse Chains',
    sentence: 'All the Brains links 3 Synapse cards every 20 seconds (clear all 3 for ×2.5 Overload) and boosts you whenever you switch match patterns.',
    visual: 'boss',
    badgeText: 'SYNAPSE',
  },
  '5-5B': {
    headline: 'Three Cosmic Heads',
    sentence: 'Three cosmic heads rise in turn for Nebula Tri-Hydra: trait shifts and 14s timers first, then 12s Nebula Bombs, then a 30s Gravity Slam.',
    visual: 'boss',
    badgeText: '3 HEADS',
  },
  '5-5C': {
    headline: 'Hyper & Stasis Eras',
    sentence: 'Time swings back and forth against Chrono-Architect Zero: 15s Hyper-Era (1.6× clock, +50% damage) into 8s frozen Stasis-Era to charge Time-Shatter.',
    visual: 'boss',
    badgeText: 'ERA FLIP',
  },

  // ════════════════════ SIDE BRANCHES — FIGHTER TRIALS & ELITES ════════════════════
  '1-5F': {
    headline: 'Sly Fox: Combo',
    sentence: "Chain matches within 6.5 seconds to build Sly Fox's Combo and trigger Hot Streak every 3 steps while Pounce-Bloop watches for a 45s stall.",
    visual: 'fighter_trial',
    badgeText: '6.5s COMBO',
  },
  '2-5C': {
    headline: 'Corgi: Fetch & Zoomies',
    sentence: 'Every Power, Gold, or Holo card Corgi matches fetches another, and every 5th match triggers Zoomies for a fresh board and Shield.',
    visual: 'fighter_trial',
    badgeText: 'FETCH',
  },
  '2-8B': {
    headline: 'Panda: Last Stand',
    sentence: "Drop down to 1 heart to wake Panda's Last Stand for double damage on every match, using Overshields to stay safe on the edge.",
    visual: 'fighter_trial',
    badgeText: '1♥ = 2×',
  },
  '2-9P': {
    headline: 'Penguin: Deep Freeze',
    sentence: "Fire Rainbow Matches to freeze Chrono-Swoop's 35%-faster clock for 2.5 seconds and line up Emperor Penguin's Patience bonus.",
    visual: 'fighter_trial',
    badgeText: 'FREEZE',
  },
  '3-5P': {
    headline: 'Axolotl: Tidal Counter',
    sentence: "Hydro-Pinch douses fire gear, so ride Axolotl's wider Counter zone to deal splash damage and charge Big Scoop's bonus Echo Match faster.",
    visual: 'counter',
    counterRuleLabel: '+35% GOLD',
  },
  '3-3E': {
    headline: 'Bomb Swarm',
    sentence: 'A quarter of new cards arrive as 10-second bombs alongside an 8-second countdown and fire gear cut to a third against Detonator Swarm-Pods.',
    visual: 'bomb',
    badgeText: '8s',
  },
  '3-3E2': {
    headline: 'Circuit Trap',
    sentence: 'Fang-Circuit scrambles card traits every 15 seconds while mixing 10-second bombs with Snares, so follow arrows and clear fuses first.',
    visual: 'snare',
    badgeText: '15s SHIFT',
  },
  '3-8E': {
    headline: 'Hidden & Shuffled',
    sentence: 'Over a third of fresh cards land face-down while Ink-Nebula shuffles the board every 30 seconds and heals 1 health every 5.',
    visual: 'flip',
    badgeText: '30s',
  },
  '4-2E': {
    headline: '30s Heavy Slam',
    sentence: 'Pause 30 seconds against Slam-Cortex and a Heavy Slam takes 2 hearts, stacked on double damage both ways and steady healing.',
    visual: 'inactivity',
    badgeText: '30s → -2♥',
  },
  '4-2E2': {
    headline: 'Turbo Time Drain',
    sentence: 'With a 50% faster clock, 4 seconds stolen per match, and 10-second bombs, Razor-Pulse rewards a few massive hits over small taps.',
    visual: 'timer',
    badgeText: '1.5× / -4s',
  },
  '4-5E': {
    headline: 'Double Armor',
    sentence: "Two 3-hit armored cards sit behind blast and laser resistance (cut to a third), so crack Monolith-Brain's shields with direct matches.",
    visual: 'armor',
    badgeText: '2×3 HITS',
  },
  '4-7E': {
    headline: 'Card Hoarder',
    sentence: 'Vault-Beav pockets an extra card on every match and swipes another every 18 seconds, squeezing the board smaller the longer you wait.',
    visual: 'vanish',
    badgeText: '-1/18s',
  },
  '4-7E2': {
    headline: 'Oracle Chamber',
    sentence: "Hidden cards (30%), 40-second shuffles, and a 10-second countdown collide inside Octo-Oracle's chamber — clear the timer first.",
    visual: 'flip',
    badgeText: '10s',
  },

  // ════════════════════ PRACTICE ════════════════════
  '1-4D': {
    headline: 'Practice Arena',
    sentence: 'No clock, no move limit, and endless hearts — test any fighter, weapon belt, or evolution at your own pace.',
    visual: 'practice',
  },
};

/**
 * Default visual preset for every mechanic ID so both `BriefVisualCard` and
 * `MechanicIntro` ("See details") share the exact same unmistakable in-game artwork.
 */
export const MECHANIC_VISUAL_DEFAULTS: Readonly<
  Record<string, { visual: BriefVisualKind; badgeText?: string; counterRuleLabel?: string }>
> = {
  set_rule: { visual: 'trio_unique' },
  hearts: { visual: 'hearts' },
  all_different: { visual: 'trio_unique' },
  charm: { visual: 'weapon_belt' },
  attr_number: { visual: 'trio_number' },
  rainbow: { visual: 'trio_rainbow' },
  big_hits: { visual: 'big_hits', badgeText: '300+' },
  golden_mole: { visual: 'gold_card', badgeText: '+2' },
  coins: { visual: 'gold_card', badgeText: '+3' },
  time_bombs: { visual: 'bomb', badgeText: '20s' },
  triple_card: { visual: 'armor', badgeText: '3 HITS' },
  timer: { visual: 'timer', badgeText: 'CLOCK' },
  evolutions: { visual: 'evolution', badgeText: 'EVO' },
  snares: { visual: 'snare' },
  hints: { visual: 'hints', badgeText: '3' },
  power_cards: { visual: 'power_cards' },
  duds: { visual: 'dud' },
  face_down: { visual: 'flip' },
  overshields: { visual: 'overshield' },
  purity_chain: { visual: 'purity' },
  bombs: { visual: 'bomb', badgeText: '10s' },
  attr_shading: { visual: 'trio_shading', badgeText: '×2' },
  charm_slots: { visual: 'sabotage', badgeText: '⅓' },
  sabotage: { visual: 'sabotage', badgeText: '⅓' },
  waves: { visual: 'waves', badgeText: '3 WAVES' },
  coin_rush: { visual: 'coin_rush', badgeText: 'COINS' },
  dam_breaker: { visual: 'trio_shading', badgeText: '×2' },
  high_stakes: { visual: 'double_damage', badgeText: '2×' },
  card_removal: { visual: 'vanish', badgeText: '-1/20s' },
  attr_shift: { visual: 'shift', badgeText: '20s' },
  time_steal: { visual: 'timer', badgeText: '-5s' },
  inactivity: { visual: 'inactivity', badgeText: '35s' },
  surge_stack: { visual: 'trio_shading', badgeText: '×2' },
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
  counter_parry: { visual: 'counter', counterRuleLabel: 'ALL ORANGE' },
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
