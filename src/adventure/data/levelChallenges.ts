/**
 * Canonical Main Objective & Optional Challenge (1–5★) definitions across the
 * entire 61-stage Adventure campaign.
 *
 * Design philosophy:
 *  - Main Objective: What MUST be done to succeed, earn the stage's Clear Reward,
 *    and unlock the road ahead. In World 1 (and across the campaign), this is
 *    cleanly defeating the enemy (or all waves).
 *  - Optional Challenges ("Extra Challenges"): Each awards 1–5★ (plus bonus coins)
 *    independently across runs:
 *      • World 1 (1-1..1-7): Easy 1★ always-on challenges teaching core NShapes
 *        patterns (Color, Clean Streak, All-Unique, Shape, 1-2-3, Rainbow, Parry, Big Hit).
 *      • Level 1-8: Introduces Toggleable Difficulty Challenges (`mode: 'toggle'`),
 *        which players switch ON before fighting to make the battle harder for stars!
 *      • World 2 (1–2★, boss 3★): Mechanic mastery + first build nudges + modifiers.
 *      • World 3 (2–3★, boss 4★): Dedicated build challenges (Burn, Lasers, Links,
 *        Echoes, Gold, Sticky, Slot Power) + tactical modifiers (Compact Belt, HP, Clock).
 *      • World 4 (2–4★, boss 5★): Deep synergy-engine builds + spicy stacked modifiers.
 *      • World 5 (3–5★): Apex build feats + legendary 5★ Overlord modifiers!
 *  - Anti-annoying rule: ZERO "zero mistakes on 3-minute chaos boss", ZERO
 *    "intentionally fail to trigger a Grace", ZERO "1 HP instant-wipe on random hazards".
 */
import type {
  ChallengeModifierSpec,
  LevelChallengeDef,
  LevelDef,
} from '../types';

/** Level where Toggleable Difficulty Challenges first debut. */
export const TOGGLE_CHALLENGES_DEBUT_LEVEL = '1-8';

/**
 * Handcrafted Optional Challenges for every one of the 61 campaign stages.
 * Practice levels (`rules.sandbox`) intentionally have `[]`.
 */
export const LEVEL_CHALLENGES: Readonly<Record<string, readonly LevelChallengeDef[]>> = {
  // ════════════════════ WORLD 1 · SUNNY MEADOW (Easy 1★ teaching; toggles debut at 1-8!) ════════════════════
  '1-1': [
    {
      id: '1-1:first-boom',
      title: 'First Boom',
      description: 'Finish Scout Bloop with Blast Powder',
      stars: 1,
      mode: 'always_on',
      condition: { kind: 'explosions', n: 1 },
    },
  ],
  '1-2': [
    {
      id: '1-2:all-orange',
      title: 'Orange Clover',
      description: 'Make 2 All-Orange matches',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'color_orange',
      condition: { kind: 'colorSets', color: 'red', n: 2 },
    },
    {
      id: '1-2:clean-streak',
      title: 'Snowball Roll',
      description: 'Make 4 matches in a row without a mistake',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 4 },
    },
  ],
  '1-3': [
    {
      id: '1-3:all-unique',
      title: 'Mix It Up',
      description: 'Make 2 All-Unique matches (all traits different)',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'allDiffSets', n: 2 },
    },
    {
      id: '1-3:untouched',
      title: 'Safe Landing',
      description: 'Win without losing a Heart',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'vitality',
      condition: { kind: 'fullHearts' },
    },
  ],
  '1-4': [
    {
      id: '1-4:all-bolt',
      title: 'Lightning Trio',
      description: 'Make an All-Bolt match',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'shape_bolt',
      condition: { kind: 'shapeSets', shape: 'squiggle', n: 1 },
    },
    {
      id: '1-4:steady-eye',
      title: 'Sharp Eyes',
      description: 'Make 4 matches in a row without a mistake',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 4 },
    },
  ],
  '1-5': [
    {
      id: '1-5:ascending',
      title: 'One, Two, Three!',
      description: 'Make 2 Ascending Matches (1-2-3 shapes)',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'number_diff',
      condition: { kind: 'diffNumberSets', n: 2 },
    },
    {
      id: '1-5:matching-count',
      title: 'Matched Numbers',
      description: 'Make 2 Same-Number matches (all 1s, 2s, or 3s)',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'number_same',
      condition: { kind: 'sameNumberSets', n: 2 },
    },
  ],
  '1-6': [
    {
      id: '1-6:rainbow',
      title: 'Rainbow Hunter',
      description: 'Land 2 Rainbow Matches',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'rainbows', n: 2 },
    },
    {
      id: '1-6:first-parry',
      title: 'Guard Breaker',
      description: 'Land a Parry against Prism-Wing Zyl',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'parries', n: 1 },
    },
  ],
  '1-7': [
    {
      id: '1-7:big-hit',
      title: 'Heavy Hitter',
      description: 'Deal 12+ damage in a single match',
      stars: 1,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 12 },
    },
    {
      id: '1-7:same-shape',
      title: 'Shape Trio',
      description: 'Make 2 Same-Shape matches',
      stars: 1,
      mode: 'always_on',
      condition: { kind: 'sameShapeSets', n: 2 },
    },
  ],
  // ── 1-8 DEBUTS TOGGLEABLE DIFFICULTY CHALLENGES! ──
  '1-8': [
    {
      id: '1-8:clean-streak',
      title: 'Golden Rhythm',
      description: 'Make 4 matches in a row without a mistake',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 4 },
    },
    {
      id: '1-8:sturdy-shell',
      title: 'Sturdy Shell',
      description: 'Bling-Digger has +25% HP',
      stars: 1,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.25 },
    },
  ],
  '1-9': [
    {
      id: '1-9:bomb-squad',
      title: 'Bomb Squad',
      description: 'Defuse 3 Time Bombs before they pop',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'hazards',
      condition: { kind: 'defuseTraps', n: 3 },
    },
    {
      id: '1-9:short-fuse',
      title: 'Short Fuse',
      description: 'Time Bomb fuses burn 4s faster (16s) & +15% Foe HP',
      stars: 1,
      mode: 'toggle',
      modifier: { timeBombs: { every: 7, seconds: 16 }, foeHpBonusPct: 0.15 },
    },
  ],
  '1-10': [
    {
      id: '1-10:shell-cracker',
      title: 'Shell Cracker',
      description: 'Crack Commander Clank-Dome’s armored card',
      stars: 1,
      mode: 'always_on',
      condition: { kind: 'enemy' },
    },
    {
      id: '1-10:reinforced-armor',
      title: 'Reinforced Pasta-Armor',
      description: 'Boss has +30% HP & 15% faster attacks',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3, parrySpeedBonusPct: 0.15 },
    },
  ],
  '1-5F': [
    {
      id: '1-5F:quick-paws',
      title: 'Quick Paws',
      description: 'Chain a 2-match speed combo',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'comboReach', n: 2 },
    },
    {
      id: '1-5F:swift-stalker',
      title: 'Sturdy Pouncer',
      description: 'Pounce-Bloop has +25% HP',
      stars: 1,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.25 },
    },
  ],

  // ════════════════════ WORLD 2 · WHISPERING WOODS (1–2★; Boss 3★; early build nudges + modifiers) ════════════════════
  '2-1': [
    {
      id: '2-1:beat-clock',
      title: 'Time to Spare',
      description: 'Win with 12+ seconds left on the clock',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeLeft', n: 12 },
    },
    {
      id: '2-1:quick-hands',
      title: 'Snap Reflexes',
      description: 'Make 3 quick matches (under 4s each)',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'quickSets', n: 3 },
    },
    {
      id: '2-1:short-clock',
      title: 'Short Clock',
      description: 'Start with 15% less time on the clock',
      stars: 2,
      mode: 'toggle',
      modifier: { clockPenaltyPct: 0.15 },
    },
  ],
  '2-2': [
    {
      id: '2-2:first-evo',
      title: 'Awakening',
      description: 'Trigger a Weapon Evolution',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'evolutions', n: 1 },
    },
    {
      id: '2-2:laser-blast',
      title: 'Fireworks',
      description: 'Trigger 3 Blasts or Explosions',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'explosions', n: 3 },
    },
    {
      id: '2-2:tempered-toad',
      title: 'Tempered Shell',
      description: 'Ember-Gloop has +30% HP',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3 },
    },
  ],
  '2-3': [
    {
      id: '2-3:snare-cutter',
      title: 'Snare Cutter',
      description: 'Defuse 4 Snares using their arrow target',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'hazards',
      condition: { kind: 'defuseTraps', n: 4 },
    },
    {
      id: '2-3:parry-dance',
      title: 'Counter Step',
      description: 'Land 2 Parries against Snare-Spinner',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'parries', n: 2 },
    },
    {
      id: '2-3:thick-canopy',
      title: 'Thick Canopy',
      description: 'Snare-Spinner has +30% HP & 15% faster attacks',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3, parrySpeedBonusPct: 0.15 },
    },
  ],
  '2-4': [
    {
      id: '2-4:orange-counter',
      title: 'Orange Counter',
      description: 'Make 2 all-orange matches (matches the Counter!)',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'colorSets', color: 'red', n: 2 },
    },
    {
      id: '2-4:echo-beat',
      title: 'Echo Specialist',
      description: 'Trigger 2 Echo Sets (try Echo Stone!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'echoes', n: 2 },
    },
    {
      id: '2-4:iron-lens',
      title: 'Iron Lens',
      description: 'Inspector Shush-Lens has +35% HP',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35 },
    },
  ],
  '2-5': [
    {
      id: '2-5:powered-up',
      title: 'Power Collector',
      description: 'Match 4 Power or Gold cards',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'board_power',
      condition: { kind: 'bonusCards', n: 4 },
    },
    {
      id: '2-5:web-snap',
      title: 'Link Snapping',
      description: 'Break 4 Linked cards (try Web Weaver or Connector!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'links',
      condition: { kind: 'linksDestroyed', n: 4 },
    },
    {
      id: '2-5:armored-bot',
      title: 'Heavy Chassis',
      description: 'Hoard-Bot has +30% HP',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3 },
    },
  ],
  '2-6': [
    {
      id: '2-6:blast-clear',
      title: 'Junk Buster',
      description: 'Trigger 3 Blasts or Explosions',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'explosions', n: 3 },
    },
    {
      id: '2-6:holo-shine',
      title: 'Holo Sparkle',
      description: 'Match 3 Holo cards (try Wild Card!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'holo',
      condition: { kind: 'holoCards', n: 3 },
    },
    {
      id: '2-6:scrap-heap',
      title: 'Scrap Fortress',
      description: 'Junk-Worm has +30% HP & 15% faster attacks',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3, parrySpeedBonusPct: 0.15 },
    },
  ],
  '2-7': [
    {
      id: '2-7:night-vision',
      title: 'Night Vision',
      description: 'Reveal 3 face-down cards & defeat Hoot-Beam',
      stars: 1,
      mode: 'always_on',
      condition: { kind: 'enemy' },
    },
    {
      id: '2-7:spark-burn',
      title: 'Lantern Flame',
      description: 'Burn 4 cards in one fight (try Flint Spark!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'burn',
      condition: { kind: 'cardsBurned', n: 4 },
    },
    {
      id: '2-7:dark-horizon',
      title: 'Pitch Dark',
      description: 'Hoot-Beam has +30% HP & No Hints',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3, noHints: true },
    },
  ],
  '2-8': [
    {
      id: '2-8:steady-hands',
      title: 'Steady Hands',
      description: 'Make 5 matches in a row without a mistake',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 5 },
    },
    {
      id: '2-8:untouched-grace',
      title: 'Graceful Win',
      description: 'Win with 2+ Graces still in reserve',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'graces',
      condition: { kind: 'gracesLeft', n: 2 },
    },
    {
      id: '2-8:no-safety-net',
      title: 'No Safety Net',
      description: 'Start with 0 Graces & +25% Foe HP',
      stars: 2,
      mode: 'toggle',
      modifier: { noGraces: true, foeHpBonusPct: 0.25 },
    },
  ],
  '2-9': [
    {
      id: '2-9:prism-step',
      title: 'Purity Climber',
      description: 'Climb a 2-step Purity chain',
      stars: 1,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'purityChain', n: 2 },
    },
    {
      id: '2-9:laser-sweep',
      title: 'Laser Beam',
      description: 'Trigger 3 Lasers (try Prismatic Ray!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'lasers', n: 3 },
    },
    {
      id: '2-9:speed-glint',
      title: 'Glint Sprint',
      description: 'Glint-Bot has +30% HP & 15% less clock time',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.3, clockPenaltyPct: 0.15 },
    },
  ],
  '2-10': [
    {
      id: '2-10:bomb-sweeper',
      title: 'Bomb Sweeper',
      description: 'Defuse Dr. Web-Plunger’s bombs',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'hazards',
      condition: { kind: 'enemy' },
    },
    {
      id: '2-10:evo-burst',
      title: 'Belt Evolution',
      description: 'Trigger 2 Weapon Evolutions',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'evolutions', n: 2 },
    },
    {
      id: '2-10:master-weaver',
      title: 'Master Weaver',
      description: 'Boss has +35% HP & 15% faster Parries',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35, parrySpeedBonusPct: 0.15 },
    },
  ],
  '2-5C': [
    {
      id: '2-5C:fetch-fest',
      title: 'Bonus Fetch',
      description: 'Match 8 Power or Gold cards',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'board_power',
      condition: { kind: 'bonusCards', n: 8 },
    },
    {
      id: '2-5C:tough-tug',
      title: 'Heavy Tug',
      description: 'Napper-Tug has +35% HP',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35 },
    },
  ],
  '2-8B': [
    {
      id: '2-8B:heavy-slam',
      title: 'Grudge Haymaker',
      description: 'Deal 24+ damage in one match',
      stars: 2,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 24 },
    },
    {
      id: '2-8B:hard-shell',
      title: 'Thick Fur',
      description: 'Ram-Grudge has +35% HP',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35 },
    },
  ],
  '2-9P': [
    {
      id: '2-9P:rainbow-freeze',
      title: 'Frost Rainbow',
      description: 'Land 4 Rainbow Matches',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'rainbows', n: 4 },
    },
    {
      id: '2-9P:arctic-rush',
      title: 'Arctic Rush',
      description: 'Chrono-Swoop has +35% HP & 15% less clock time',
      stars: 2,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35, clockPenaltyPct: 0.15 },
    },
  ],

  // ════════════════════ WORLD 3 · EMBER CANYON (2–3★; Boss 4★; Build archetypes & Compact Belt!) ════════════════════
  '3-1': [
    {
      id: '3-1:surge-rider',
      title: 'Surge Rider',
      description: 'Make 2 matches during Shading Surges',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'shading',
      condition: { kind: 'surgeSets', n: 2 },
    },
    {
      id: '3-1:laser-show',
      title: 'Laser Canyon',
      description: 'Trigger 4 Lasers (try Prismatic Ray!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'lasers', n: 4 },
    },
    {
      id: '3-1:heavy-dish',
      title: 'Satellite Armor',
      description: 'Cinder-Dish has +40% HP',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4 },
    },
  ],
  '3-2': [
    {
      id: '3-2:perfect-groove',
      title: 'Counter Groove',
      description: 'Land 2 Perfect Parries',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'perfectParries', n: 2 },
    },
    {
      id: '3-2:echo-chamber',
      title: 'Echo Remix',
      description: 'Trigger 3 Echo Sets (try Echo Stone!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'echoes', n: 3 },
    },
    {
      id: '3-2:compact-belt',
      title: 'Compact Belt',
      description: 'Fight with only your first 3 Weapon Belt slots',
      stars: 3,
      mode: 'toggle',
      modifier: { maxWeapons: 3 },
    },
  ],
  '3-3': [
    {
      id: '3-3:haymaker',
      title: 'Canyon Haymaker',
      description: 'Deal 80+ damage in a single match',
      stars: 2,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 80 },
    },
    {
      id: '3-3:sticky-mess',
      title: 'Piñata Smasher',
      description: 'Break 4 Sticky or Piñata cards (try Piñata!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'sticky',
      condition: { kind: 'stickyBroken', n: 4 },
    },
    {
      id: '3-3:armored-swarm',
      title: 'Armored Colony',
      description: 'All 3 Ant waves have +35% HP',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35 },
    },
  ],
  '3-4': [
    {
      id: '3-4:speed-shopper',
      title: 'Express Checkout',
      description: 'Win with 20+ seconds left',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeLeft', n: 20 },
    },
    {
      id: '3-4:gold-rush',
      title: 'Gold Rush',
      description: 'Match 5 Gold cards (try Fortune’s Favor!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'coins',
      condition: { kind: 'goldCards', n: 5 },
    },
    {
      id: '3-4:flash-sale',
      title: 'Flash Sale',
      description: 'Start with 20% less clock time',
      stars: 3,
      mode: 'toggle',
      modifier: { clockPenaltyPct: 0.2 },
    },
  ],
  '3-5': [
    {
      id: '3-5:surge-crusher',
      title: 'Surge Crusher',
      description: 'Make 2 matches during Shading Surges',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'shading',
      condition: { kind: 'surgeSets', n: 2 },
    },
    {
      id: '3-5:link-detonator',
      title: 'Chain Breaker',
      description: 'Break 6 Linked cards (try Web Weaver + Connector!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'links',
      condition: { kind: 'linksDestroyed', n: 6 },
    },
    {
      id: '3-5:reinforced-dam',
      title: 'Reinforced Dam',
      description: 'Dam-Bot Chomp has +40% HP & 15% faster attacks',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4, parrySpeedBonusPct: 0.15 },
    },
  ],
  '3-6': [
    {
      id: '3-6:high-roller',
      title: 'High Roller',
      description: 'Deal 120+ damage in one match',
      stars: 2,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 120 },
    },
    {
      id: '3-6:pyro-wheel',
      title: 'Pyro Wheel',
      description: 'Burn 8 cards in one fight (try Flint Spark!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'burn',
      condition: { kind: 'cardsBurned', n: 8 },
    },
    {
      id: '3-6:thin-ice',
      title: 'High Stakes',
      description: 'Start with a 2-Heart cap',
      stars: 3,
      mode: 'toggle',
      modifier: { heartsCap: 2 },
    },
  ],
  '3-7': [
    {
      id: '3-7:wide-board',
      title: 'Open Field',
      description: 'Expand the board to 18+ cards (try Field Stone!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'field_size',
      condition: { kind: 'boardSizeReach', n: 18 },
    },
    {
      id: '3-7:blast-tunnel',
      title: 'Tunnel Blaster',
      description: 'Trigger 5 Blasts or Explosions (try Blast Powder!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'explosions', n: 5 },
    },
    {
      id: '3-7:shading-quake',
      title: 'Surge Quake',
      description: 'Enable Shading Surges & +35% Foe HP',
      stars: 3,
      mode: 'toggle',
      modifier: { shadingSurge: true, foeHpBonusPct: 0.35 },
    },
  ],
  '3-8': [
    {
      id: '3-8:spectrum-shift',
      title: 'Disco Spectrum',
      description: 'Land 3 Rainbow Matches (try Rainbow Charm!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'rainbows', n: 3 },
    },
    {
      id: '3-8:evo-remix',
      title: 'Evo Remix',
      description: 'Trigger 3 Weapon Evolutions',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'evolutions', n: 3 },
    },
    {
      id: '3-8:disco-overdrive',
      title: 'Disco Overdrive',
      description: 'Chroma-Disco has +40% HP & No Hints',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4, noHints: true },
    },
  ],
  '3-9': [
    {
      id: '3-9:time-bandit',
      title: 'Time Thief',
      description: 'Gain 10+ seconds of bonus time (try Chrono Shard!)',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeGained', n: 10 },
    },
    {
      id: '3-9:power-canvas',
      title: 'Power Etcher',
      description: 'Add +18 Permanent Board-Slot Power (Mirror / Flint)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'board_power',
      condition: { kind: 'slotPowerAdded', n: 18 },
    },
    {
      id: '3-9:compact-talons',
      title: 'Lean Belt',
      description: 'Fight with only 3 Weapons & +25% Foe HP',
      stars: 3,
      mode: 'toggle',
      modifier: { maxWeapons: 3, foeHpBonusPct: 0.25 },
    },
  ],
  '3-10': [
    {
      id: '3-10:stop-charge',
      title: 'Guard the Stampede',
      description: 'Land 3 Parries against DJ Ram-Toaster',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'parries', n: 3 },
    },
    {
      id: '3-10:amped-up',
      title: 'Amplified Beat',
      description: 'Double 3 weapon triggers (try Amplifier Coil!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'doubledTriggers', n: 3 },
    },
    {
      id: '3-10:turbo-toaster',
      title: 'Turbo Toaster',
      description: 'Boss has +45% HP & 20% faster Parries',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.45, parrySpeedBonusPct: 0.2 },
    },
  ],
  '3-3E': [
    {
      id: '3-3E:pod-defusal',
      title: 'Pod Defuser',
      description: 'Defuse Detonator Swarm-Pods’ countdown pods',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'hazards',
      condition: { kind: 'enemy' },
    },
    {
      id: '3-3E:swarm-armor',
      title: 'Reinforced Hive',
      description: 'Detonator Swarm-Pods have +40% HP',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4 },
    },
  ],
  '3-3E2': [
    {
      id: '3-3E2:circuit-cutter',
      title: 'Circuit Cutter',
      description: 'Defuse 4 traps during the fight',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'hazards',
      condition: { kind: 'defuseTraps', n: 4 },
    },
    {
      id: '3-3E2:overvolt',
      title: 'Overvolt Viper',
      description: 'Fang-Circuit has +40% HP & 15% faster Parries',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4, parrySpeedBonusPct: 0.15 },
    },
  ],
  '3-5P': [
    {
      id: '3-5P:lagoon-sprint',
      title: 'Lagoon Sprint',
      description: 'Win with 18+ seconds left',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeLeft', n: 18 },
    },
    {
      id: '3-5P:tidal-crab',
      title: 'Armored Shell',
      description: 'Hydro-Pinch has +40% HP',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4 },
    },
  ],
  '3-8E': [
    {
      id: '3-8E:ink-streak',
      title: 'Abyssal Focus',
      description: 'Make 6 matches in a row without a mistake',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 6 },
    },
    {
      id: '3-8E:deep-pressure',
      title: 'Deep Pressure',
      description: 'Ink-Nebula has +40% HP & No Hints',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.4, noHints: true },
    },
  ],

  // ════════════════════ WORLD 4 · FROZEN PEAKS (2–4★; Boss 5★; Deep build-craft & spicy modifiers) ════════════════════
  '4-1': [
    {
      id: '4-1:surge-master',
      title: 'Wave Rider',
      description: 'Make 3 matches during Shading Surges',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'shading',
      condition: { kind: 'surgeSets', n: 3 },
    },
    {
      id: '4-1:holo-wave',
      title: 'Holo Surfer',
      description: 'Match 5 Holo cards (try Wild Card + Catalyst Prism!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'holo',
      condition: { kind: 'holoCards', n: 5 },
    },
    {
      id: '4-1:heavy-wave',
      title: 'Tidal Titan',
      description: 'Wave-Surfer Vex has +50% HP',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.5 },
    },
  ],
  '4-2': [
    {
      id: '4-2:speed-chain',
      title: 'Hyper Chain',
      description: 'Chain a 4-match speed combo',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'comboReach', n: 4 },
    },
    {
      id: '4-2:echo-buzz',
      title: 'Echo Swarm',
      description: 'Trigger 4 Echo Sets (try Echo Stone + Understudy!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'echoes', n: 4 },
    },
    {
      id: '4-2:overclocked',
      title: 'Overclocked Hive',
      description: 'Hyper-Buzz has +35% HP & 15% less clock time',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.35, clockPenaltyPct: 0.15 },
    },
  ],
  '4-3': [
    {
      id: '4-3:blast-orbit',
      title: 'Blast Orbit',
      description: 'Trigger 5 Blasts or Explosions',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'explosions', n: 5 },
    },
    {
      id: '4-3:laser-barrage',
      title: 'Orbital Lasers',
      description: 'Trigger 6 Lasers (try Prismatic Ray + Amplifier!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'lasers', n: 6 },
    },
    {
      id: '4-3:armored-orbit',
      title: 'Armored Vulture',
      description: 'Orbit-Vulture has +45% HP',
      stars: 3,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.45 },
    },
  ],
  '4-4': [
    {
      id: '4-4:mega-hit',
      title: 'Glass Haymaker',
      description: 'Deal 300+ damage in a single match',
      stars: 3,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 300 },
    },
    {
      id: '4-4:purity-peak',
      title: 'Pure Precision',
      description: 'Climb a 3-step Purity chain (1-diff → 2-diff → 3-diff)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'purityChain', n: 3 },
    },
    {
      id: '4-4:fragile-glass',
      title: 'Fragile Cannon',
      description: 'Start with a 2-Heart cap & +35% Foe HP',
      stars: 4,
      mode: 'toggle',
      modifier: { heartsCap: 2, foeHpBonusPct: 0.35 },
    },
  ],
  '4-5': [
    {
      id: '4-5:clean-verdict',
      title: 'Clean Verdict',
      description: 'Make 8 matches in a row without a mistake',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 8 },
    },
    {
      id: '4-5:perfect-gavel',
      title: 'Counter Counsel',
      description: 'Land 3 Perfect Parries',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'perfectParries', n: 3 },
    },
    {
      id: '4-5:iron-court',
      title: 'Strict Court',
      description: 'No Graces & +45% Foe HP',
      stars: 4,
      mode: 'toggle',
      modifier: { noGraces: true, foeHpBonusPct: 0.45 },
    },
  ],
  '4-6': [
    {
      id: '4-6:chrono-master',
      title: 'Clock Hacker',
      description: 'Gain 12+ seconds of bonus time',
      stars: 2,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeGained', n: 12 },
    },
    {
      id: '4-6:power-harvest',
      title: 'Power Harvest',
      description: 'Match 6 Power or Gold cards',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'board_power',
      condition: { kind: 'bonusCards', n: 6 },
    },
    {
      id: '4-6:rapid-ticks',
      title: 'Rapid Ticks',
      description: 'Viper-Clock has +45% HP & 20% faster Parries',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.45, parrySpeedBonusPct: 0.2 },
    },
  ],
  '4-7': [
    {
      id: '4-7:link-storm',
      title: 'Link Storm',
      description: 'Break 8 Linked cards (Web Weaver + Connector!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'links',
      condition: { kind: 'linksDestroyed', n: 8 },
    },
    {
      id: '4-7:pinball-honk',
      title: 'Pinball Chaos',
      description: 'Trigger 6 Ricochets (try Chaos Shard!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'ricochets', n: 6 },
    },
    {
      id: '4-7:compact-vortex',
      title: 'Compact Belt',
      description: 'Fight with only 3 Weapons & +30% Foe HP',
      stars: 4,
      mode: 'toggle',
      modifier: { maxWeapons: 3, foeHpBonusPct: 0.3 },
    },
  ],
  '4-8': [
    {
      id: '4-8:thaw-inferno',
      title: 'Melt the Glacier',
      description: 'Burn 12 cards in one fight (try Flint Spark!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'burn',
      condition: { kind: 'cardsBurned', n: 12 },
    },
    {
      id: '4-8:slot-forge',
      title: 'Frost Forge',
      description: 'Add +28 Permanent Board-Slot Power',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'board_power',
      condition: { kind: 'slotPowerAdded', n: 28 },
    },
    {
      id: '4-8:cryo-shell',
      title: 'Cryo-Plating',
      description: 'Cryo-Cortex has +55% HP',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.55 },
    },
  ],
  '4-9': [
    {
      id: '4-9:dual-evo',
      title: 'Twin Awakening',
      description: 'Ignite 2 different Weapon Evolutions in one fight',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'distinctEvolutions', n: 2 },
    },
    {
      id: '4-9:rainbow-gaze',
      title: 'Prismatic Gaze',
      description: 'Land 4 Rainbow Matches',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'rainbows', n: 4 },
    },
    {
      id: '4-9:blind-gaze',
      title: 'Third Eye Lock',
      description: 'Oracle Cyclo-Vox has +45% HP & No Hints',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.45, noHints: true },
    },
  ],
  '4-10': [
    {
      id: '4-10:sticky-smash',
      title: 'Sticky Smash',
      description: 'Break 6 Sticky or Piñata cards (Piñata + Tar Pit!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'sticky',
      condition: { kind: 'stickyBroken', n: 6 },
    },
    {
      id: '4-10:double-surge',
      title: 'Overcharged Belt',
      description: 'Double 4 weapon triggers (try Amplifier Coil!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'doubledTriggers', n: 4 },
    },
    {
      id: '4-10:feral-ambush',
      title: 'Feral Ambush',
      description: 'Fang-Dominion has +50% HP & Live Snares',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.5, snares: { every: 7 } },
    },
  ],
  '4-11': [
    {
      id: '4-11:dragon-slayer',
      title: 'Dragon Slayer',
      description: 'Deal 500+ damage in a single match',
      stars: 3,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 500 },
    },
    {
      id: '4-11:arcane-triad',
      title: 'Arcane Triad',
      description: 'Ignite 3 different Weapon Evolutions in one fight',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'distinctEvolutions', n: 3 },
    },
    {
      id: '4-11:ancient-tyrant',
      title: 'Ancient Tyrant',
      description: 'Boss has +60% HP & 20% faster Parries',
      stars: 5,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.6, parrySpeedBonusPct: 0.2 },
    },
  ],
  '4-2E': [
    {
      id: '4-2E:steady-bear',
      title: 'Unflinching',
      description: 'Make 7 matches in a row without a mistake',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'streaks',
      condition: { kind: 'streak', n: 7 },
    },
    {
      id: '4-2E:heavy-slam',
      title: 'Titan Cortex',
      description: 'Slam-Cortex has +45% HP',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.45 },
    },
  ],
  '4-2E2': [
    {
      id: '4-2E2:razor-parry',
      title: 'Razor Parry',
      description: 'Land 3 Perfect Parries',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'perfectParries', n: 3 },
    },
    {
      id: '4-2E2:hyper-pulse',
      title: 'Overclocked Ridge',
      description: 'Razor-Pulse has +50% HP & 15% faster Parries',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.5, parrySpeedBonusPct: 0.15 },
    },
  ],
  '4-5E': [
    {
      id: '4-5E:armor-breaker',
      title: 'Monolith Crusher',
      description: 'Crack Monolith-Brain’s armored cards',
      stars: 3,
      mode: 'always_on',
      condition: { kind: 'enemy' },
    },
    {
      id: '4-5E:stone-colossus',
      title: 'Colossus Core',
      description: 'Monolith-Brain has +50% HP & Compact Belt (≤3 Weapons)',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.5, maxWeapons: 3 },
    },
  ],
  '4-7E': [
    {
      id: '4-7E:vault-breaker',
      title: 'Vault Heist',
      description: 'Match 6 Gold cards',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'coins',
      condition: { kind: 'goldCards', n: 6 },
    },
    {
      id: '4-7E:fortified-vault',
      title: 'Fortified Vault',
      description: 'Vault-Beav has +50% HP & Shading Surges ON',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.5, shadingSurge: true },
    },
  ],
  '4-7E2': [
    {
      id: '4-7E2:oracle-evos',
      title: 'Encore Mastery',
      description: 'Trigger 4 Weapon Evolutions',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'evolutions', n: 4 },
    },
    {
      id: '4-7E2:abyssal-depth',
      title: 'Abyssal Depth',
      description: 'Octo-Oracle has +55% HP & No Hints',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.55, noHints: true },
    },
  ],

  // ════════════════════ WORLD 5 · STARFALL SUMMIT (3–5★; Apex builds & 5★ Overlord challenges!) ════════════════════
  '5-1': [
    {
      id: '5-1:tidal-awakening',
      title: 'Tidal Awakening',
      description: 'Trigger 4 Weapon Evolutions',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'evolutions', n: 4 },
    },
    {
      id: '5-1:chain-storm',
      title: 'Echo Tempest',
      description: 'Trigger 5 Echo Sets (try Echo Stone + Encore Mask!)',
      stars: 4,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'echoes', n: 5 },
    },
    {
      id: '5-1:krakens-crush',
      title: 'Kraken’s Crush',
      description: 'Admiral Tentacortex has +55% HP & Compact Belt (≤3 Weapons)',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.55, maxWeapons: 3 },
    },
  ],
  '5-2': [
    {
      id: '5-2:scorched-void',
      title: 'Scorched Void',
      description: 'Burn 14 cards in one fight (Build a Burn engine!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'burn',
      condition: { kind: 'cardsBurned', n: 14 },
    },
    {
      id: '5-2:supernova-hit',
      title: 'Supernova Strike',
      description: 'Deal 750+ damage in a single match',
      stars: 4,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 750 },
    },
    {
      id: '5-2:abyssal-appetite',
      title: 'Abyssal Appetite',
      description: 'Void-Maw Omega has +60% HP & 20% faster Parries',
      stars: 4,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.6, parrySpeedBonusPct: 0.2 },
    },
  ],
  '5-3': [
    {
      id: '5-3:beat-reaper',
      title: 'Outrun the Reaper',
      description: 'Win with 15+ seconds left',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeLeft', n: 15 },
    },
    {
      id: '5-3:prismatic-radiance',
      title: 'Prismatic Radiance',
      description: 'Land 5 Rainbow Matches',
      stars: 4,
      mode: 'always_on',
      synergyHint: 'prism',
      condition: { kind: 'rainbows', n: 5 },
    },
    {
      id: '5-3:eclipse-protocol',
      title: 'Eclipse Protocol',
      description: 'Chrono-Reaper Nyx has +55% HP & 15% less clock time',
      stars: 5,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.55, clockPenaltyPct: 0.15 },
    },
  ],
  '5-4': [
    {
      id: '5-4:perfect-guard',
      title: 'Royal Counter',
      description: 'Land 4 Perfect Parries',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'perfectParries', n: 4 },
    },
    {
      id: '5-4:master-architect',
      title: 'Master Architect',
      description: 'Add +40 Permanent Board-Slot Power',
      stars: 4,
      mode: 'always_on',
      synergyHint: 'board_power',
      condition: { kind: 'slotPowerAdded', n: 40 },
    },
    {
      id: '5-4:throne-gauntlet',
      title: 'Throne Gauntlet',
      description: 'Viceroy Quill-Star has +60% HP & No Graces',
      stars: 5,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.6, noGraces: true },
    },
  ],
  '5-5': [
    {
      id: '5-5:mind-over-matter',
      title: 'Mind Over Matter',
      description: 'Ignite 3 different Weapon Evolutions in one fight',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'evolutions',
      condition: { kind: 'distinctEvolutions', n: 3 },
    },
    {
      id: '5-5:galaxy-brain-hit',
      title: 'Galaxy Brain Hit',
      description: 'Deal 1,200+ damage in a single match',
      stars: 4,
      mode: 'always_on',
      condition: { kind: 'bigHit', n: 1200 },
    },
    {
      id: '5-5:singularity-mind',
      title: 'Singularity Mind',
      description: 'All the Brains has +70% HP & 20% faster Parries',
      stars: 5,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.7, parrySpeedBonusPct: 0.2 },
    },
  ],
  '5-5B': [
    {
      id: '5-5B:tri-head-barrage',
      title: 'Tri-Head Barrage',
      description: 'Trigger 8 Blasts or Explosions',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'destruction',
      condition: { kind: 'explosions', n: 8 },
    },
    {
      id: '5-5B:hydra-tamer',
      title: 'Hydra Tamer',
      description: 'Land 4 Perfect Parries across the 3 Heads',
      stars: 4,
      mode: 'always_on',
      synergyHint: 'parries',
      condition: { kind: 'perfectParries', n: 4 },
    },
    {
      id: '5-5B:apex-hydra',
      title: 'Apex Tri-Hydra',
      description: 'All 3 Heads have +70% HP & No Hints',
      stars: 5,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.7, noHints: true },
    },
  ],
  '5-5C': [
    {
      id: '5-5C:master-of-time',
      title: 'Master of Time',
      description: 'Gain 15+ seconds of bonus time (Build a Time engine!)',
      stars: 3,
      mode: 'always_on',
      synergyHint: 'time',
      condition: { kind: 'timeGained', n: 15 },
    },
    {
      id: '5-5C:echo-singularity',
      title: 'Echo Singularity',
      description: 'Trigger 6 Echo Sets',
      stars: 4,
      mode: 'always_on',
      synergyHint: 'echoes',
      condition: { kind: 'echoes', n: 6 },
    },
    {
      id: '5-5C:zero-hour',
      title: 'Zero Hour',
      description: 'Chrono-Architect Zero has +65% HP & Compact Belt (≤3 Weapons)',
      stars: 5,
      mode: 'toggle',
      modifier: { foeHpBonusPct: 0.65, maxWeapons: 3 },
    },
  ],
};

/** Optional Challenges configured for a level (empty for sandbox/practice or synthetic test levels without `challenges`). */
export const levelChallengesOf = (level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>): readonly LevelChallengeDef[] => {
  if (level.rules?.sandbox) return [];
  if (level.challenges !== undefined) return level.challenges;
  return [];
};

/** Total star value available across all Optional Challenges on a level. */
export const levelMaxStars = (level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>): number =>
  levelChallengesOf(level).reduce((sum, ch) => sum + ch.stars, 0);

/** True if this level includes at least one opt-in Toggleable Difficulty Challenge. */
export const levelHasToggleChallenge = (level: Pick<LevelDef, 'id' | 'challenges' | 'rules'>): boolean =>
  levelChallengesOf(level).some(ch => ch.mode === 'toggle');

/** Plain-English Main Objective headline for any campaign or practice level. */
export const describeMainObjective = (
  level: Pick<LevelDef, 'id' | 'foes' | 'rules' | 'mainObjective'>,
  foeName: string
): string => {
  if (level.rules.sandbox) return 'Free Practice — try weapons with zero pressure';
  if (level.mainObjective?.label) return level.mainObjective.label;
  if (level.mainObjective?.kind === 'guided_intro') {
    return `Learn how to Match & defeat ${foeName}`;
  }
  if (level.foes.length > 1) {
    return level.id === '5-5B'
      ? `Defeat all ${level.foes.length} Hydra Heads`
      : `Defeat all ${level.foes.length} waves`;
  }
  return `Defeat ${foeName}`;
};

/**
 * Compose one or more toggled-ON `ChallengeModifierSpec` entries cleanly into a
 * single deterministic combat modifier applied in `createRun`.
 */
export const composeChallengeModifiers = (
  challenges: readonly LevelChallengeDef[],
  activeIds: readonly string[] | undefined
): ChallengeModifierSpec => {
  if (!activeIds || activeIds.length === 0) return {};
  const activeSet = new Set(activeIds);
  const out: ChallengeModifierSpec = {};
  for (const ch of challenges) {
    if (ch.mode !== 'toggle' || !ch.modifier || !activeSet.has(ch.id)) continue;
    const m = ch.modifier;
    if (m.foeHpBonusPct) out.foeHpBonusPct = (out.foeHpBonusPct ?? 0) + m.foeHpBonusPct;
    if (m.parrySpeedBonusPct) {
      // Combine multiplicatively and cap at 40% faster so Parries always stay readable
      const curScale = 1 - (out.parrySpeedBonusPct ?? 0);
      const nextScale = Math.max(0.6, curScale * (1 - m.parrySpeedBonusPct));
      out.parrySpeedBonusPct = Math.round((1 - nextScale) * 1000) / 1000;
    }
    if (m.clockPenaltyPct) {
      out.clockPenaltyPct = Math.min(0.4, (out.clockPenaltyPct ?? 0) + m.clockPenaltyPct);
    }
    if (m.movesPenalty) out.movesPenalty = (out.movesPenalty ?? 0) + m.movesPenalty;
    if (m.heartsCap !== undefined) {
      out.heartsCap = out.heartsCap !== undefined ? Math.min(out.heartsCap, m.heartsCap) : m.heartsCap;
    }
    if (m.heartsPenalty) out.heartsPenalty = (out.heartsPenalty ?? 0) + m.heartsPenalty;
    if (m.maxWeapons !== undefined) {
      out.maxWeapons = out.maxWeapons !== undefined ? Math.min(out.maxWeapons, m.maxWeapons) : m.maxWeapons;
    }
    if (m.noHints) out.noHints = true;
    if (m.noGraces) out.noGraces = true;
    if (m.shadingSurge) out.shadingSurge = true;
    if (m.timeBombs) {
      out.timeBombs = out.timeBombs
        ? {
            every: Math.min(out.timeBombs.every, m.timeBombs.every),
            seconds: Math.min(out.timeBombs.seconds, m.timeBombs.seconds),
          }
        : { ...m.timeBombs };
    }
    if (m.snares) {
      out.snares = out.snares
        ? { every: Math.min(out.snares.every, m.snares.every) }
        : { ...m.snares };
    }
  }
  return out;
};

/** Short comma-separated pill summary of a ChallengeModifierSpec for Briefing & Enemy tabs. */
export const describeModifierEffect = (
  mod: ChallengeModifierSpec | undefined,
  isTimed: boolean
): string[] => {
  if (!mod) return [];
  const tags: string[] = [];
  if (mod.foeHpBonusPct && mod.foeHpBonusPct > 0) {
    tags.push(`+${Math.round(mod.foeHpBonusPct * 100)}% Enemy HP`);
  }
  if (mod.parrySpeedBonusPct && mod.parrySpeedBonusPct > 0) {
    tags.push(`${Math.round(mod.parrySpeedBonusPct * 100)}% faster Parries`);
  }
  if (mod.clockPenaltyPct && mod.clockPenaltyPct > 0) {
    tags.push(`−${Math.round(mod.clockPenaltyPct * 100)}% ${isTimed ? 'Clock' : 'Matches'}`);
  }
  if (mod.movesPenalty && mod.movesPenalty > 0) {
    tags.push(`−${mod.movesPenalty} Matches`);
  }
  if (mod.heartsCap !== undefined) {
    tags.push(`Max ${mod.heartsCap} ♥`);
  } else if (mod.heartsPenalty && mod.heartsPenalty > 0) {
    tags.push(`−${mod.heartsPenalty} ♥`);
  }
  if (mod.maxWeapons !== undefined) {
    tags.push(`≤${mod.maxWeapons} Weapons`);
  }
  if (mod.noHints) tags.push('No Hints');
  if (mod.noGraces) tags.push('No Graces');
  if (mod.shadingSurge) tags.push('Shading Surge ON');
  if (mod.timeBombs) tags.push(`Time Bombs (${mod.timeBombs.seconds}s)`);
  if (mod.snares) tags.push('Live Snares');
  return tags;
};
