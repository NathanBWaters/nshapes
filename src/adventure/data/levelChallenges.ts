/**
 * Canonical Main Objective & Optional Challenge (1–5★) definitions across the
 * 61-stage Adventure campaign (toggles debut at 1-8).
 */
import type { ChallengeModifierSpec, LevelChallengeDef, LevelDef, ParryRequirement } from '../types';
import { formatColorName, formatShapeName } from '@/utils/cardVisuals';

/** Level where Toggleable Difficulty Challenges first debut. */
export const TOGGLE_CHALLENGES_DEBUT_LEVEL = '1-8';

type ChallengeOpts = Partial<Pick<LevelChallengeDef, 'stars' | 'mode' | 'synergyHint' | 'modifier' | 'coins'>>;
type ChallengeRow = readonly [
  slug: string,
  title: string,
  description: string,
  condition: LevelChallengeDef['condition'],
  opts?: ChallengeOpts,
];

const buildLevelChallenges = (
  table: Record<string, readonly ChallengeRow[]>
): Readonly<Record<string, readonly LevelChallengeDef[]>> => {
  const out: Record<string, readonly LevelChallengeDef[]> = {};
  for (const [lvl, list] of Object.entries(table)) {
    out[lvl] = list.map(([slug, title, description, condition, opts]) => ({
      id: slug.startsWith('!') ? slug.slice(1) : `${lvl}:${slug}`,
      title,
      description,
      stars: opts?.stars ?? 1,
      mode: opts?.mode ?? 'always_on',
      ...(opts?.synergyHint !== undefined ? { synergyHint: opts.synergyHint } : {}),
      condition,
      ...(opts?.modifier !== undefined ? { modifier: opts.modifier } : {}),
      ...(opts?.coins !== undefined ? { coins: opts.coins } : {}),
    }));
  }
  return out;
};

/** Handcrafted Optional Challenges for every one of the 61 campaign stages. */
export const LEVEL_CHALLENGES: Readonly<Record<string, readonly LevelChallengeDef[]>> = buildLevelChallenges({
  "1-1": [
    ["first-boom", "First Boom", "Finish Scout Bloop with Blast Powder", { kind: "explosions", n: 1 }],
  ],
  "1-2": [
    ["all-orange", "Orange Clover", "Make 2 All-Orange matches", { kind: "colorSets", color: "red", n: 2 }, { synergyHint: "color_orange" }],
    ["clean-streak", "Snowball Roll", "Make 4 matches in a row without a mistake", { kind: "streak", n: 4 }, { synergyHint: "streaks" }],
  ],
  "1-3": [
    ["all-unique", "Mix It Up", "Make 2 All-Unique matches (all traits different)", { kind: "allDiffSets", n: 2 }, { synergyHint: "prism" }],
    ["untouched", "Safe Landing", "Win without losing a Heart", { kind: "fullHearts" }, { synergyHint: "vitality" }],
  ],
  "1-4": [
    ["all-bolt", "Lightning Bolt", "Make an All-Bolt match", { kind: "shapeSets", shape: "squiggle", n: 1 }, { synergyHint: "shape_bolt" }],
    ["quick-rhythm", "Quick Rhythm", "Chain a 3-match speed combo", { kind: "comboReach", n: 3 }, { synergyHint: "streaks" }],
  ],
  "1-5": [
    ["ascending", "One, Two, Three!", "Make 2 Ascending Matches (1-2-3 shapes)", { kind: "diffNumberSets", n: 2 }, { synergyHint: "number_diff" }],
    ["matching-count", "Matched Numbers", "Make 2 Same-Number matches (all 1s, 2s, or 3s)", { kind: "sameNumberSets", n: 2 }, { synergyHint: "number_same" }],
  ],
  "1-6": [
    ["rainbow", "Rainbow Hunter", "Land 2 Rainbow Matches", { kind: "rainbows", n: 2 }, { synergyHint: "prism" }],
    ["prism-blast", "Prism Blast", "Trigger 2 Blasts or Explosions", { kind: "explosions", n: 2 }, { synergyHint: "destruction" }],
  ],
  "1-7": [
    ["big-hit", "Heavy Hitter", "Deal 300+ damage in a single match", { kind: "bigHit", n: 300 }],
    ["same-row", "Line ’Em Up", "Make 2 single-row or column matches", { kind: "sameRowSets", n: 2 }],
  ],
  "1-8": [
    ["first-parry", "Guard Breaker", "Land a Parry against Bling-Digger", { kind: "parries", n: 1 }, { synergyHint: "parries" }],
    ["spare-moves", "Moves to Spare", "Win with 5+ moves left", { kind: "movesLeft", n: 5 }],
    ["fourth-trait", "Fourth Trait", "Add +1 Extra Trait (unlocks Shading mid-fight!)", undefined, { mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "1-9": [
    ["first-awakening", "First Awakening", "Trigger a Weapon Evolution (try Blast Powder!)", { kind: "evolutions", n: 1 }, { synergyHint: "evolutions" }],
    ["blast-showcase", "Boom Cascade", "Trigger 3 Blasts or Explosions", { kind: "explosions", n: 3 }, { synergyHint: "destruction" }],
    ["ascending-guard", "Ascending Guard", "Enemy attacks demand an Ascending (1-2-3) Parry and wind up 15% faster", undefined, { mode: "toggle", modifier: { forcedCounterParry: { kind: "diff_number" }, parrySpeedBonusPct: 0.15 } }],
  ],
  "1-10": [
    ["shell-cracker", "Armor Cracker", "Crack Commander Clank-Dome’s armored card", { kind: "enemy" }],
    ["plated-deck", "Armored Deck", "2-hit Armored cards drop every 3 matches and Boss attacks 15% faster", undefined, { stars: 2, mode: "toggle", modifier: { armorEvery: 3, parrySpeedBonusPct: 0.15 } }],
  ],
  "1-5F": [
    ["quick-paws", "Quick Paws", "Chain a 4-match speed combo", { kind: "comboReach", n: 4 }, { synergyHint: "streaks" }],
    ["barehanded-fox", "Barehanded Fox", "Fight with ZERO weapons equipped — pure Sly Fox skill!", undefined, { mode: "toggle", modifier: { maxWeapons: 0 } }],
  ],
  "2-1": [
    ["speed-clear", "Beat the Nap", "Win in under 100 seconds", { kind: "speedClear", seconds: 100 }, { synergyHint: "time" }],
    ["quick-hands", "Snap Reflexes", "Make 4 quick matches (under 4.5s each)", { kind: "quickSets", n: 4 }, { synergyHint: "streaks" }],
    ["hyper-clock", "Hyper Clock", "The battle clock ticks 35% faster all fight", undefined, { stars: 2, mode: "toggle", modifier: { clockSpeedMult: 1.35 } }],
  ],
  "2-2": [
    ["first-evo", "Awakening", "Trigger a Weapon Evolution", { kind: "evolutions", n: 1 }, { synergyHint: "evolutions" }],
    ["chain-demo", "Chain Demolition", "Destroy 6+ cards in a single match", { kind: "maxCardsDestroyedInSet", n: 6 }, { stars: 2, synergyHint: "destruction" }],
    ["raw-arsenal", "Raw Arsenal", "Weapon Evolutions are OFF — win with base weapons only", undefined, { stars: 2, mode: "toggle", modifier: { noEvolutions: true } }],
  ],
  "2-3": [
    ["color-sweep", "Full Palette", "Make an All-Orange, All-Blue, and All-Purple match", { kind: "colorSweep" }, { synergyHint: "color_orange" }],
    ["echo-beat", "Echo Specialist", "Trigger 2 Echo Matches (try Echo Stone!)", { kind: "echoes", n: 2 }, { stars: 2, synergyHint: "echoes" }],
    ["optical-overload", "Fourth Trait", "Add +1 Extra Trait all fight (unlocks Shading!)", undefined, { stars: 2, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "2-4": [
    ["bomb-squad", "Bomb Squad", "Defuse 3 Time Bombs before they pop", { kind: "defuseTraps", n: 3 }, { synergyHint: "hazards" }],
    ["shield-wall", "Unscathed", "Win without losing a single heart", { kind: "fullHearts" }, { stars: 2, synergyHint: "shields" }],
    ["short-fuse", "Ascending Fuse", "Time Bombs burn faster (14s) and attacks demand an Ascending (1-2-3) Parry", undefined, { stars: 2, mode: "toggle", modifier: { timeBombs: { every: 5, seconds: 14 }, forcedCounterParry: { kind: "diff_number" } } }],
  ],
  "2-5": [
    ["snare-cutter", "Snare Cutter", "Defuse 4 Snares using their arrow target", { kind: "defuseTraps", n: 4 }, { synergyHint: "hazards" }],
    ["parry-dance", "Counter Step", "Land 2 Parries against Snare-Spinner", { kind: "parries", n: 2 }, { stars: 2, synergyHint: "parries" }],
    ["thick-canopy", "Turbulent Canopy", "The board scrambles every 14s and Snare-Spinner attacks 15% faster", undefined, { stars: 2, mode: "toggle", modifier: { periodicShuffleSec: 14, parrySpeedBonusPct: 0.15 } }],
  ],
  "2-6": [
    ["powered-up", "Power Collector", "Match 5 Power, Gold, or Holo cards", { kind: "bonusCards", n: 5 }, { synergyHint: "board_power" }],
    ["web-snap", "Link Snapping", "Break 4 Linked cards (try Web Spinner or Link Stone!)", { kind: "linksDestroyed", n: 4 }, { stars: 2, synergyHint: "links" }],
    ["tight-table", "Tight Table", "Fight on a cramped 9-card board (capped at 9 — Field Stone can’t widen it)", undefined, { stars: 2, mode: "toggle", modifier: { boardSizeDelta: -3 } }],
  ],
  "2-7": [
    ["blast-clear", "Junk Buster", "Trigger 3 Blasts or Explosions", { kind: "explosions", n: 3 }, { synergyHint: "destruction" }],
    ["holo-shine", "Holo Sparkle", "Match 3 Holo cards (try Wild Card!)", { kind: "holoCards", n: 3 }, { stars: 2, synergyHint: "holo" }],
    ["space-debris", "Junk Storm", "Extra Junk cards drop every 3 matches and Junk-Worm attacks 15% faster", undefined, { stars: 2, mode: "toggle", modifier: { dudsEvery: 3, parrySpeedBonusPct: 0.15 } }],
  ],
  "2-8": [
    ["steady-hands", "Steady Hands", "Make 6 matches in a row without a mistake", { kind: "streak", n: 6 }, { synergyHint: "streaks" }],
    ["spark-burn", "Lantern Flame", "Burn 4 cards in one fight (try Flint Spark!)", { kind: "cardsBurned", n: 4 }, { stars: 2, synergyHint: "burn" }],
    ["blackout-deck", "Blackout Deck", "3 cards start face-down, another flips dark every 2 matches, and Hints are OFF", undefined, { stars: 2, mode: "toggle", modifier: { fogOfWar: { start: 3, every: 2 }, noHints: true } }],
  ],
  "2-9": [
    ["almost-twins", "Almost Twins", "Make 3 matches where only 1 trait differs", { kind: "oneDiffSets", n: 3 }, { synergyHint: "prism" }],
    ["laser-sweep", "Laser Beam", "Trigger 3 Lasers (try Prismatic Ray!)", { kind: "lasers", n: 3 }, { stars: 2, synergyHint: "destruction" }],
    ["solo-weapon", "Solo Weapon", "Fight with only your FIRST Weapon Belt slot active", undefined, { stars: 2, mode: "toggle", modifier: { maxWeapons: 1 } }],
  ],
  "2-10": [
    ["bomb-sweeper", "Bomb Sweeper", "Defuse Dr. Web-Plunger’s opening bomb", { kind: "enemy" }, { stars: 2, synergyHint: "hazards" }],
    ["dual-evo", "Dual Overdrive", "Have 2 Weapon Evolutions active at the same time", { kind: "maxSimultaneousEvos", n: 2 }, { stars: 2, synergyHint: "evolutions" }],
    ["trap-snap", "Trap Snap", "Live Snares join the board, and wrong matches scramble cards & steal 6s", undefined, { stars: 3, mode: "toggle", modifier: { snares: { every: 6 }, mistakePenalty: "shuffle_clock" } }],
  ],
  "2-5C": [
    ["fetch-fest", "Bonus Fetch", "Match 8 Power, Gold, or Holo cards", { kind: "bonusCards", n: 8 }, { stars: 2, synergyHint: "board_power" }],
    ["zoomies-sprint", "Debris Yard", "Clock ticks 25% faster and Junk cards drop every 3 matches — clear them with Corgi’s Zoomies!", undefined, { stars: 2, mode: "toggle", modifier: { clockSpeedMult: 1.25, dudsEvery: 3 } }],
  ],
  "2-8B": [
    ["heavy-slam", "Last Stand Haymaker", "Deal 1,000+ damage in one match", { kind: "bigHit", n: 1000 }, { stars: 2 }],
    ["no-safety-net", "No Safety Net", "Healing & Overshields are OFF and Ram-Grudge attacks 20% faster — earn Last Stand the hard way!", undefined, { stars: 2, mode: "toggle", modifier: { noHealing: true, parrySpeedBonusPct: 0.2 } }],
  ],
  "2-9P": [
    ["rainbow-freeze", "Frost Rainbow", "Land 4 Rainbow Matches", { kind: "rainbows", n: 4 }, { stars: 2, synergyHint: "prism" }],
    ["glacier-prism", "Fourth Trait", "Add +1 Extra Trait all fight (unlocks Shading!)", undefined, { stars: 2, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "3-1": [
    ["surge-rider", "Surge Rider", "Make 2 matches during Trait Surges", { kind: "surgeSets", n: 2 }, { stars: 2, synergyHint: "shading" }],
    ["laser-show", "Laser Deck", "Trigger 4 Lasers (try Prismatic Ray!)", { kind: "lasers", n: 4 }, { stars: 2, synergyHint: "destruction" }],
    ["debris-orbit", "Satellite Debris", "Junk debris drops every 3 matches and Hints are OFF", undefined, { stars: 3, mode: "toggle", modifier: { dudsEvery: 3, noHints: true } }],
  ],
  "3-2": [
    ["perfect-groove", "Counter Groove", "Land 2 Perfect Parries", { kind: "perfectParries", n: 2 }, { stars: 2, synergyHint: "parries" }],
    ["echo-chamber", "Echo Remix", "Trigger 3 Echo Matches (try Echo Stone!)", { kind: "echoes", n: 3 }, { stars: 2, synergyHint: "echoes" }],
    ["duo-belt", "Duo Belt", "Fight with only your first 2 Weapon Belt slots active", undefined, { stars: 3, mode: "toggle", modifier: { maxWeapons: 2 } }],
  ],
  "3-3": [
    ["haymaker", "Deck Haymaker", "Deal 5,000+ damage in a single match", { kind: "bigHit", n: 5000 }, { stars: 2 }],
    ["sticky-mess", "Piñata Smasher", "Break 4 Sticky or Piñata cards (try Piñata!)", { kind: "stickyBroken", n: 4 }, { stars: 2, synergyHint: "sticky" }],
    ["fifth-trait", "Fifth Trait", "Add +1 Extra Trait all fight — unlocks 5th Trait (Card Background Color)!", undefined, { stars: 3, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "3-4": [
    ["speed-shopper", "Express Checkout", "Win with 60+ seconds left", { kind: "timeLeft", n: 60 }, { stars: 2, synergyHint: "time" }],
    ["gold-rush", "Gold Rush", "Match 5 Gold cards (try Fortune’s Favor!)", { kind: "goldCards", n: 5 }, { stars: 2, synergyHint: "coins" }],
    ["flash-sale", "Flash Sale", "The bazaar clock ticks 35% faster across all 3 waves", undefined, { stars: 3, mode: "toggle", modifier: { clockSpeedMult: 1.35 } }],
  ],
  "3-5": [
    ["shape-sweep", "Shape Collector", "Make an All-Circle, All-Triangle, and All-Bolt match", { kind: "shapeSweep" }, { stars: 2, synergyHint: "shape_circle" }],
    ["link-detonator", "Chain Breaker", "Break 6 Linked cards (try Web Spinner + Link Stone!)", { kind: "linksDestroyed", n: 6 }, { stars: 2, synergyHint: "links" }],
    ["cramped-bulkhead", "Cramped Bulkhead", "Fight on a capped 12-card table (Field Stone can’t widen it) and Dam-Bot Chomp attacks 15% faster", undefined, { stars: 3, mode: "toggle", modifier: { boardSizeDelta: -3, parrySpeedBonusPct: 0.15 } }],
  ],
  "3-6": [
    ["high-roller", "High Roller", "Deal 13,000+ damage in one match", { kind: "bigHit", n: 13000 }, { stars: 2 }],
    ["pyro-wheel", "Pyro Wheel", "Burn 8 cards in one fight (try Flint Spark!)", { kind: "cardsBurned", n: 8 }, { stars: 3, synergyHint: "burn" }],
    ["all-in-one-heart", "No Safety Net", "Max 2 Hearts and all Healing & Overshields are OFF!", undefined, { stars: 3, mode: "toggle", modifier: { heartsCap: 2, noHealing: true } }],
  ],
  "3-7": [
    ["wide-board", "Open Field", "Expand the board to 18+ cards (try Field Stone!)", { kind: "boardSizeReach", n: 18 }, { stars: 2, synergyHint: "field_size" }],
    ["blast-tunnel", "Tunnel Blaster", "Trigger 5 Blasts or Explosions (try Blast Powder!)", { kind: "explosions", n: 5 }, { stars: 2, synergyHint: "destruction" }],
    ["seismic-deck", "Seismic Shuffle", "Turns on Trait Surges and scrambles the board every 12 seconds", undefined, { stars: 3, mode: "toggle", modifier: { shadingSurge: true, periodicShuffleSec: 12 } }],
  ],
  "3-8": [
    ["spectrum-shift", "Disco Spectrum", "Land 3 Rainbow Matches (try Rainbow Charm!)", { kind: "rainbows", n: 3 }, { stars: 2, synergyHint: "prism" }],
    ["evo-remix", "Evolution Remix", "Trigger 3 Weapon Evolutions", { kind: "evolutions", n: 3 }, { stars: 3, synergyHint: "evolutions" }],
    ["chroma-overload", "Fifth Trait", "Add +1 Extra Trait all fight — unlocks 5th Trait (Card Background Color)!", undefined, { stars: 3, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "3-9": [
    ["time-bandit", "Time Thief", "Gain 10+ seconds of bonus time (try Time Drop or Temporal Rift!)", { kind: "timeGained", n: 10 }, { stars: 2, synergyHint: "time" }],
    ["power-canvas", "Power Etcher", "Add +18 Permanent Board-Slot Power (Mirror / Flint)", { kind: "slotPowerAdded", n: 18 }, { stars: 3, synergyHint: "board_power" }],
    ["light-pockets", "Light Pockets", "Fight with only your first 2 Weapon slots and Hints turned OFF", undefined, { stars: 3, mode: "toggle", modifier: { maxWeapons: 2, noHints: true } }],
  ],
  "3-10": [
    ["stop-charge", "Guard the Stampede", "Land 3 Parries against DJ Ram-Toaster", { kind: "parries", n: 3 }, { stars: 2, synergyHint: "parries" }],
    ["amped-up", "Amplified Beat", "Double 3 weapon triggers (try Amplifier Coil!)", { kind: "doubledTriggers", n: 3 }, { stars: 3, synergyHint: "echoes" }],
    ["no-brakes", "No Brakes", "Healing & Shields OFF, wrong matches cost 2 Hearts, and Boss attacks 15% faster", undefined, { stars: 4, mode: "toggle", modifier: { noHealing: true, mistakePenalty: "double_heart", parrySpeedBonusPct: 0.15 } }],
  ],
  "3-3E": [
    ["pod-defusal", "Pod Defuser", "Defuse 5 of Detonator Swarm-Pods’ bombs", { kind: "enemy" }, { stars: 2, synergyHint: "hazards" }],
    ["dark-bay", "Blackout Bay", "3 cards start face-down and another flips dark every 2 matches", undefined, { stars: 3, mode: "toggle", modifier: { fogOfWar: { start: 3, every: 2 } } }],
  ],
  "3-3E2": [
    ["circuit-cutter", "Circuit Cutter", "Defuse 4 traps during the fight", { kind: "defuseTraps", n: 4 }, { stars: 2, synergyHint: "hazards" }],
    ["armored-circuit", "Armored Circuit", "2-hit Armored cards drop every 3 matches and Parries demand an Ascending (1-2-3) match", undefined, { stars: 3, mode: "toggle", modifier: { armorEvery: 3, forcedCounterParry: { kind: "diff_number" } } }],
  ],
  "3-5P": [
    ["lagoon-sprint", "Lagoon Sprint", "Win with 50+ seconds left", { kind: "timeLeft", n: 50 }, { stars: 2, synergyHint: "time" }],
    ["tidal-surge", "Riptide Counter", "Hydro-Pinch attacks 25% faster and mistakes cost 2 Hearts — ride Tidal Counter to survive!", undefined, { stars: 3, mode: "toggle", modifier: { parrySpeedBonusPct: 0.25, mistakePenalty: "double_heart" } }],
  ],
  "3-8E": [
    ["ink-streak", "Abyssal Focus", "Make 8 matches in a row without a mistake", { kind: "streak", n: 8 }, { stars: 2, synergyHint: "streaks" }],
    ["unawakened-deep", "Raw Arsenal", "Weapon Evolutions and Hints are OFF in Ink-Nebula’s void", undefined, { stars: 3, mode: "toggle", modifier: { noEvolutions: true, noHints: true } }],
  ],
  "4-1": [
    ["surge-master", "Wave Rider", "Make 3 matches during Trait Surges", { kind: "surgeSets", n: 3 }, { stars: 2, synergyHint: "shading" }],
    ["holo-wave", "Holo Surfer", "Match 5 Holo cards (try Wild Card + Catalyst Prism!)", { kind: "holoCards", n: 5 }, { stars: 3, synergyHint: "holo" }],
    ["five-trait-wave", "Fifth Trait", "Add +1 Extra Trait all fight — unlocks 5th Trait (Card Background Color)!", undefined, { stars: 4, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "4-2": [
    ["speed-chain", "Hyper Chain", "Chain a 5-match speed combo", { kind: "comboReach", n: 5 }, { stars: 2, synergyHint: "streaks" }],
    ["echo-buzz", "Echo Swarm", "Trigger 4 Echo Matches (try Echo Stone + Understudy!)", { kind: "echoes", n: 4 }, { stars: 3, synergyHint: "echoes" }],
    ["overclocked", "Hyper Clock", "Battle clock ticks 35% faster on top of Hyper-Buzz’s haste and Hints are OFF", undefined, { stars: 4, mode: "toggle", modifier: { clockSpeedMult: 1.35, noHints: true } }],
  ],
  "4-3": [
    ["overkill-orbit", "Orbital Overkill", "Finish Orbit-Vulture with 2,500+ Overkill damage", { kind: "maxOverkill", n: 2500 }, { stars: 2, synergyHint: "destruction" }],
    ["laser-barrage", "Orbital Lasers", "Trigger 6 Lasers (try Prismatic Ray + Amplifier!)", { kind: "lasers", n: 6 }, { stars: 3, synergyHint: "destruction" }],
    ["tight-orbit", "Tight Orbit", "Capped 12-card table (Field Stone can’t widen it) with live 16s Time Bombs dropping every 6 matches", undefined, { stars: 3, mode: "toggle", modifier: { boardSizeDelta: -3, timeBombs: { every: 6, seconds: 16 } } }],
  ],
  "4-4": [
    ["mega-hit", "Glass Haymaker", "Deal 16,000+ damage in a single match", { kind: "bigHit", n: 16000 }, { stars: 3 }],
    ["purity-peak", "Pure Precision", "Climb a 3-step Purity chain (1, then 2, then 3 different traits)", { kind: "purityChain", n: 3 }, { stars: 3, synergyHint: "prism" }],
    ["true-glass-cannon", "True Glass Cannon", "Start at 1 Heart max — stack Overshields or play flawlessly!", undefined, { stars: 4, mode: "toggle", modifier: { heartsCap: 1 } }],
  ],
  "4-5": [
    ["clean-verdict", "Flawless Verdict", "Win without a single wrong match", { kind: "noMistakes" }, { stars: 3, synergyHint: "streaks" }],
    ["perfect-gavel", "Counter Counsel", "Land 2 Perfect Parries", { kind: "perfectParries", n: 2 }, { stars: 3, synergyHint: "parries" }],
    ["iron-court", "Double Jeopardy", "Wrong matches cost 2 Hearts, Armored cards drop every 3 matches, and Hints are OFF", undefined, { stars: 4, mode: "toggle", modifier: { mistakePenalty: "double_heart", armorEvery: 3, noHints: true } }],
  ],
  "4-6": [
    ["chrono-master", "Clock Hacker", "Gain 12+ seconds of bonus time", { kind: "timeGained", n: 12 }, { stars: 2, synergyHint: "time" }],
    ["same-row-tock", "Aligned Hands", "Make 3 single-row or column matches", { kind: "sameRowSets", n: 3 }, { stars: 3, synergyHint: "board_power" }],
    ["vortex-clock", "Turbulent Clock", "Board scrambles every 12 seconds while the clock ticks 25% faster", undefined, { stars: 4, mode: "toggle", modifier: { periodicShuffleSec: 12, clockSpeedMult: 1.25 } }],
  ],
  "4-7": [
    ["link-storm", "Link Storm", "Break 8 Linked cards (Web Spinner + Link Stone!)", { kind: "linksDestroyed", n: 8 }, { stars: 3, synergyHint: "links" }],
    ["pinball-honk", "Pinball Chaos", "Trigger 6 Ricochets (try Chaos Shard!)", { kind: "ricochets", n: 6 }, { stars: 3, synergyHint: "destruction" }],
    ["compact-vortex", "Compact Vortex", "Fight with only 3 Weapons while the board shuffles every 13 seconds", undefined, { stars: 4, mode: "toggle", modifier: { maxWeapons: 3, periodicShuffleSec: 13 } }],
  ],
  "4-8": [
    ["thaw-inferno", "Melt the Glacier", "Burn 12 cards in one fight (try Flint Spark!)", { kind: "cardsBurned", n: 12 }, { stars: 3, synergyHint: "burn" }],
    ["slot-forge", "Frost Forge", "Add +28 Permanent Board-Slot Power", { kind: "slotPowerAdded", n: 28 }, { stars: 3, synergyHint: "board_power" }],
    ["raw-glacier", "Raw Glacier", "Weapon Evolutions, Healing, and Overshields are OFF", undefined, { stars: 4, mode: "toggle", modifier: { noEvolutions: true, noHealing: true } }],
  ],
  "4-9": [
    ["dual-evo", "Twin Awakening", "Awaken 2 different Weapon Evolutions in one fight", { kind: "distinctEvolutions", n: 2 }, { stars: 3, synergyHint: "evolutions" }],
    ["rainbow-gaze", "Prismatic Gaze", "Land 4 Rainbow Matches", { kind: "rainbows", n: 4 }, { stars: 3, synergyHint: "prism" }],
    ["blind-gaze", "Total Blackout", "4 cards start face-down, another flips dark every 2 matches, and Hints are OFF", undefined, { stars: 4, mode: "toggle", modifier: { fogOfWar: { start: 4, every: 2 }, noHints: true } }],
  ],
  "4-10": [
    ["sticky-smash", "Sticky Smash", "Break 6 Sticky or Piñata cards (Piñata + Tar Pit!)", { kind: "stickyBroken", n: 6 }, { stars: 3, synergyHint: "sticky" }],
    ["double-surge", "Overcharged Belt", "Double 4 weapon triggers (try Amplifier Coil!)", { kind: "doubledTriggers", n: 4 }, { stars: 3, synergyHint: "echoes" }],
    ["feral-ambush", "Laser Ambush", "Live Snares drop every 5 matches, and wrong matches scramble the board & steal 6s", undefined, { stars: 4, mode: "toggle", modifier: { snares: { every: 5 }, mistakePenalty: "shuffle_clock" } }],
  ],
  "4-11": [
    ["dragon-slayer", "Dragon Slayer", "Deal 40,000+ damage in a single match", { kind: "bigHit", n: 40000 }, { stars: 3 }],
    ["arcane-triad", "Arcane Triad", "Awaken 3 different Weapon Evolutions in one fight", { kind: "distinctEvolutions", n: 3 }, { stars: 3, synergyHint: "evolutions" }],
    ["ancient-tyrant", "5-Trait Overdrive", "Starts at 4 Traits, unlocks 5th Trait (Background Color), and blocks Healing & Shields", undefined, { stars: 5, mode: "toggle", modifier: { extraTraits: 1, noHealing: true } }],
  ],
  "4-2E": [
    ["steady-bear", "Clean Knockout", "Win with 6+ moves to spare", { kind: "movesLeft", n: 6 }, { synergyHint: "streaks", stars: 3 }],
    ["no-crutch-slam", "Pure Instinct", "Fighter passive abilities are OFF and wrong matches cost 2 Hearts", undefined, { stars: 4, mode: "toggle", modifier: { noPassives: true, mistakePenalty: "double_heart" } }],
  ],
  "4-2E2": [
    ["razor-parry", "Razor Parry", "Land 2 Perfect Parries", { kind: "perfectParries", n: 2 }, { stars: 3, synergyHint: "parries" }],
    ["debris-ridge", "All-Unique Debris", "Junk cards drop every 3 matches and every Parry demands an All-Unique match", undefined, { stars: 4, mode: "toggle", modifier: { dudsEvery: 3, forcedCounterParry: { kind: "all_different" } } }],
  ],
  "4-5E": [
    ["armor-breaker", "Monolith Crusher", "Crack Monolith-Brain’s armored cards", { kind: "enemy" }, { stars: 3 }],
    ["stone-colossus", "Compact & Cursed", "Fight with only 3 Weapon slots and all Healing & Overshields OFF", undefined, { stars: 4, mode: "toggle", modifier: { maxWeapons: 3, noHealing: true } }],
  ],
  "4-7E": [
    ["vault-breaker", "Vault Heist", "Match 6 Gold cards", { kind: "goldCards", n: 6 }, { stars: 3, synergyHint: "coins" }],
    ["vault-of-five", "Vault of Five", "Starts at 4 Traits and unlocks 5th Trait (Card Background Color) mid-fight!", undefined, { stars: 4, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "4-7E2": [
    ["oracle-evos", "Encore Mastery", "Trigger 2 Weapon Evolutions", { kind: "evolutions", n: 2 }, { stars: 3, synergyHint: "evolutions" }],
    ["oracles-curse", "Oracle’s Curse", "Hints OFF, board shuffles every 12s, and wrong matches cost 2 Hearts", undefined, { stars: 4, mode: "toggle", modifier: { mistakePenalty: "double_heart", periodicShuffleSec: 12, noHints: true } }],
  ],
  "5-1": [
    ["tidal-awakening", "Dual Awakening", "Have 2 Weapon Evolutions active at the same time", { kind: "maxSimultaneousEvos", n: 2 }, { stars: 3, synergyHint: "evolutions" }],
    ["chain-storm", "Echo Tempest", "Trigger 5 Echo Matches (try Echo Stone + Encore Mask!)", { kind: "echoes", n: 5 }, { stars: 4, synergyHint: "echoes" }],
    ["abyssal-fifth", "Abyssal Fifth", "Starts at 4 Traits and unlocks 5th Trait (Card Background Color) mid-fight!", undefined, { stars: 4, mode: "toggle", modifier: { extraTraits: 1 } }],
  ],
  "5-2": [
    ["void-demolition", "Void Demolition", "Destroy 7+ cards in a single match", { kind: "maxCardsDestroyedInSet", n: 7 }, { stars: 3, synergyHint: "destruction" }],
    ["supernova-hit", "Supernova Strike", "Deal 6,000+ damage in a single match", { kind: "bigHit", n: 6000 }, { stars: 4 }],
    ["void-instinct", "Void Instinct", "Fighter passives OFF, Junk cards drop every 2 matches, and attacks speed up 20%", undefined, { stars: 4, mode: "toggle", modifier: { noPassives: true, dudsEvery: 2, parrySpeedBonusPct: 0.2 } }],
  ],
  "5-3": [
    ["beat-reaper", "Outrun the Reaper", "Win with 50+ seconds left", { kind: "timeLeft", n: 50 }, { stars: 3, synergyHint: "time" }],
    ["prismatic-radiance", "Prismatic Radiance", "Land 5 Rainbow Matches", { kind: "rainbows", n: 5 }, { stars: 4, synergyHint: "prism" }],
    ["eclipse-protocol", "Eclipse Hyper-Clock", "The Reaper’s clock ticks 35% faster and all Healing & Overshields are OFF", undefined, { stars: 5, mode: "toggle", modifier: { clockSpeedMult: 1.35, noHealing: true } }],
  ],
  "5-4": [
    ["perfect-guard", "Royal Counter", "Land 2 Perfect Parries", { kind: "perfectParries", n: 2 }, { stars: 3, synergyHint: "parries" }],
    ["master-architect", "Master Architect", "Add +40 Permanent Board-Slot Power", { kind: "slotPowerAdded", n: 40 }, { stars: 4, synergyHint: "board_power" }],
    ["throne-gauntlet", "Throne Gauntlet", "Capped 12-card table (Field Stone can’t widen it), Hints OFF, and wrong matches cost 2 Hearts", undefined, { stars: 5, mode: "toggle", modifier: { boardSizeDelta: -3, mistakePenalty: "double_heart", noHints: true } }],
  ],
  "5-5": [
    ["mind-over-matter", "Mind Over Matter", "Awaken 3 different Weapon Evolutions in one fight", { kind: "distinctEvolutions", n: 3 }, { stars: 3, synergyHint: "evolutions" }],
    ["galaxy-brain-hit", "Galaxy Brain Hit", "Deal 100,000+ damage in a single match", { kind: "bigHit", n: 100000 }, { stars: 4 }],
    ["singularity-mind", "5-Trait Singularity", "Starts at 4 Traits, unlocks 5th Trait (Background Color), and Boss attacks 15% faster!", undefined, { stars: 5, mode: "toggle", modifier: { extraTraits: 1, parrySpeedBonusPct: 0.15 } }],
  ],
  "5-5B": [
    ["tri-head-overkill", "Hydra Overkill", "Finish a Hydra Head with 30,000+ Overkill damage", { kind: "maxOverkill", n: 30000 }, { stars: 3, synergyHint: "destruction" }],
    ["hydra-tamer", "Hydra Tamer", "Land 3 Perfect Parries across the 3 Heads", { kind: "perfectParries", n: 3 }, { stars: 4, synergyHint: "parries" }],
    ["apex-hydra", "Unawakened Hydra", "Weapon Evolutions & Hints OFF, plus live 15s Time Bombs across all 3 Heads", undefined, { stars: 5, mode: "toggle", modifier: { noEvolutions: true, noHints: true, timeBombs: { every: 7, seconds: 15 } } }],
  ],
  "5-5C": [
    ["master-of-time", "Master of Time", "Gain 20+ seconds of bonus time (Build a Time engine!)", { kind: "timeGained", n: 20 }, { stars: 3, synergyHint: "time" }],
    ["echo-singularity", "Echo Singularity", "Trigger 5 Echo Matches", { kind: "echoes", n: 5 }, { stars: 4, synergyHint: "echoes" }],
    ["zero-hour", "Zero Hour", "Fight with only 3 Weapon slots while Chrono-Architect Zero’s clock ticks 35% faster", undefined, { stars: 5, mode: "toggle", modifier: { maxWeapons: 3, clockSpeedMult: 1.35 } }],
  ],
});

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
    if (m.extraTraits) out.extraTraits = 1;
    if (m.instantMaxTraits) out.instantMaxTraits = true;
    if (m.noEvolutions) out.noEvolutions = true;
    if (m.noPassives) out.noPassives = true;
    if (m.noHealing) out.noHealing = true;
    if (m.boardSizeDelta) {
      out.boardSizeDelta = (out.boardSizeDelta ?? 0) + m.boardSizeDelta;
    }
    if (m.fogOfWar) {
      out.fogOfWar = out.fogOfWar
        ? {
            start: Math.max(out.fogOfWar.start, m.fogOfWar.start),
            every: Math.min(out.fogOfWar.every, m.fogOfWar.every),
          }
        : { ...m.fogOfWar };
    }
    if (m.periodicShuffleSec) {
      out.periodicShuffleSec =
        out.periodicShuffleSec !== undefined
          ? Math.min(out.periodicShuffleSec, m.periodicShuffleSec)
          : m.periodicShuffleSec;
    }
    if (m.dudsEvery) {
      out.dudsEvery = out.dudsEvery !== undefined ? Math.min(out.dudsEvery, m.dudsEvery) : m.dudsEvery;
    }
    if (m.armorEvery) {
      out.armorEvery = out.armorEvery !== undefined ? Math.min(out.armorEvery, m.armorEvery) : m.armorEvery;
    }
    if (m.mistakePenalty) {
      out.mistakePenalty = m.mistakePenalty === 'double_heart' ? 'double_heart' : out.mistakePenalty ?? m.mistakePenalty;
    }
    if (m.clockSpeedMult && m.clockSpeedMult > 1) {
      out.clockSpeedMult = Math.min(1.6, Math.round((out.clockSpeedMult ?? 1) * m.clockSpeedMult * 100) / 100);
    }
    if (m.forcedCounterParry) out.forcedCounterParry = m.forcedCounterParry;
  }
  return out;
};

const shortParryTag = (req: ParryRequirement): string => {
  switch (req.kind) {
    case 'all_different': return 'All-Unique Parry';
    case 'diff_number': return '1-2-3 Parry';
    case 'same_number': return 'Same-Number Parry';
    case 'color': return `All-${formatColorName(req.color)} Parry`;
    case 'shape': return `All-${formatShapeName(req.shape)} Parry`;
    case 'exact_same': return '2-Same Parry';
    case 'exact_diff': return '2-Diff Parry';
    default: return 'Counter-Parry';
  }
};

/** Short comma-separated pill summary of a ChallengeModifierSpec for Objectives & Enemy tabs. */
export const describeModifierEffect = (
  mod: ChallengeModifierSpec | undefined,
  isTimed: boolean,
  detailed = false
): string[] => {
  if (!mod) return [];
  const tags: string[] = [];
  if (mod.extraTraits) tags.push('+1 Extra Trait');
  if (mod.instantMaxTraits) tags.push(detailed ? 'Full Traits Turn 1' : 'Max Traits');
  if (mod.noEvolutions) tags.push('No Evolutions');
  if (mod.noPassives) tags.push('No Passives');
  if (mod.noHealing) tags.push('No Healing');
  if (mod.boardSizeDelta && mod.boardSizeDelta < 0) {
    tags.push(detailed ? `${mod.boardSizeDelta} Board Cards` : 'Tight Board');
  }
  if (mod.fogOfWar) tags.push(detailed ? `Blackout (${mod.fogOfWar.start} face-down)` : 'Blackout Deck');
  if (mod.periodicShuffleSec) {
    tags.push(detailed ? `Shuffles every ${mod.periodicShuffleSec}s` : 'Shuffling Deck');
  }
  if (mod.dudsEvery) tags.push(detailed ? `Junk Card every ${mod.dudsEvery} matches` : 'Space Debris');
  if (mod.armorEvery) tags.push(detailed ? `Armored Card every ${mod.armorEvery} matches` : 'Armored Deck');
  if (mod.mistakePenalty === 'double_heart') tags.push('Mistakes −2♥');
  if (mod.mistakePenalty === 'shuffle_clock') {
    tags.push(isTimed ? 'Mistake Shuffles & −6s' : 'Mistake Shuffles & −1 Move');
  }
  if (mod.clockSpeedMult && mod.clockSpeedMult > 1) {
    tags.push(detailed ? `${Math.round((mod.clockSpeedMult - 1) * 100)}% Faster Clock` : 'Hyper Clock');
  }
  if (mod.forcedCounterParry) tags.push(shortParryTag(mod.forcedCounterParry));
  if (mod.foeHpBonusPct && mod.foeHpBonusPct > 0) {
    tags.push(detailed ? `+${Math.round(mod.foeHpBonusPct * 100)}% Enemy Health` : 'Tougher Foe');
  }
  if (mod.parrySpeedBonusPct && mod.parrySpeedBonusPct > 0) {
    tags.push(detailed ? `${Math.round(mod.parrySpeedBonusPct * 100)}% Faster Attacks` : 'Faster Attacks');
  }
  if (mod.clockPenaltyPct && mod.clockPenaltyPct > 0) {
    tags.push(
      detailed
        ? `−${Math.round(mod.clockPenaltyPct * 100)}% ${isTimed ? 'Clock' : 'Moves'}`
        : isTimed
          ? 'Shorter Clock'
          : 'Fewer Moves'
    );
  }
  if (mod.movesPenalty && mod.movesPenalty > 0) {
    tags.push(`−${mod.movesPenalty} Moves`);
  }
  if (mod.heartsCap !== undefined) {
    tags.push(mod.heartsCap === 1 ? '1 Heart (Sudden Death)' : `Max ${mod.heartsCap} Hearts`);
  } else if (mod.heartsPenalty && mod.heartsPenalty > 0) {
    tags.push(`−${mod.heartsPenalty} ${mod.heartsPenalty === 1 ? 'Heart' : 'Hearts'}`);
  }
  if (mod.maxWeapons !== undefined) {
    tags.push(
      mod.maxWeapons === 0
        ? 'No Weapons'
        : mod.maxWeapons === 1
          ? 'Solo Weapon (1)'
          : `Max ${mod.maxWeapons} Weapons`
    );
  }
  if (mod.noHints) tags.push('No Hints');
  if (mod.shadingSurge) tags.push('Trait Surge ON');
  if (mod.timeBombs) tags.push(detailed ? `Time Bombs (${mod.timeBombs.seconds}s)` : 'Time Bombs');
  if (mod.snares) tags.push('Live Snares');
  return tags;
};
