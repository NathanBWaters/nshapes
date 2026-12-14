/**
 * Canonical Main Objective & Optional Challenge (1–5★) definitions across the
 * 61-stage Adventure campaign (toggles debut at 1-8).
 */
import type { ChallengeModifierSpec, LevelChallengeDef, LevelDef } from '../types';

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
    ["steady-eye", "Sharp Eyes", "Make 4 matches in a row without a mistake", { kind: "streak", n: 4 }, { synergyHint: "streaks" }],
  ],
  "1-5": [
    ["ascending", "One, Two, Three!", "Make 2 Ascending Matches (1-2-3 shapes)", { kind: "diffNumberSets", n: 2 }, { synergyHint: "number_diff" }],
    ["matching-count", "Matched Numbers", "Make 2 Same-Number matches (all 1s, 2s, or 3s)", { kind: "sameNumberSets", n: 2 }, { synergyHint: "number_same" }],
  ],
  "1-6": [
    ["rainbow", "Rainbow Hunter", "Land 2 Rainbow Matches", { kind: "rainbows", n: 2 }, { synergyHint: "prism" }],
    ["first-parry", "Guard Breaker", "Land a Parry against Prism-Wing Zyl", { kind: "parries", n: 1 }, { synergyHint: "parries" }],
  ],
  "1-7": [
    ["big-hit", "Heavy Hitter", "Deal 12+ damage in a single match", { kind: "bigHit", n: 12 }],
    ["same-shape", "Shape Match", "Make 2 Same-Shape matches", { kind: "sameShapeSets", n: 2 }],
  ],
  "1-8": [
    ["clean-streak", "Golden Rhythm", "Make 4 matches in a row without a mistake", { kind: "streak", n: 4 }, { synergyHint: "streaks" }],
    ["sturdy-shell", "Sturdy Shell", "Bling-Digger has 25% more Health", undefined, { mode: "toggle", modifier: { foeHpBonusPct: 0.25 } }],
  ],
  "1-9": [
    ["bomb-squad", "Bomb Squad", "Defuse 3 Time Bombs before they pop", { kind: "defuseTraps", n: 3 }, { synergyHint: "hazards" }],
    ["short-fuse", "Short Fuse", "Time Bomb fuses burn faster (16s) and Buzz-Fuzz has 15% more Health", undefined, { mode: "toggle", modifier: { timeBombs: { every: 7, seconds: 16 }, foeHpBonusPct: 0.15 } }],
  ],
  "1-10": [
    ["shell-cracker", "Shell Cracker", "Crack Commander Clank-Dome’s armored card", { kind: "enemy" }],
    ["reinforced-armor", "Reinforced Pasta-Armor", "Boss has 30% more Health and 15% faster attacks", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3, parrySpeedBonusPct: 0.15 } }],
  ],
  "1-5F": [
    ["quick-paws", "Quick Paws", "Chain a 2-match speed combo", { kind: "comboReach", n: 2 }, { synergyHint: "streaks" }],
    ["swift-stalker", "Sturdy Pouncer", "Pounce-Bloop has 25% more Health", undefined, { mode: "toggle", modifier: { foeHpBonusPct: 0.25 } }],
  ],
  "2-1": [
    ["beat-clock", "Time to Spare", "Win with 12+ seconds left on the clock", { kind: "timeLeft", n: 12 }, { synergyHint: "time" }],
    ["quick-hands", "Snap Reflexes", "Make 3 quick matches (under 4s each)", { kind: "quickSets", n: 3 }, { synergyHint: "streaks" }],
    ["short-clock", "Short Clock", "Start with 15% less time on the clock", undefined, { stars: 2, mode: "toggle", modifier: { clockPenaltyPct: 0.15 } }],
  ],
  "2-2": [
    ["first-evo", "Awakening", "Trigger a Weapon Evolution", { kind: "evolutions", n: 1 }, { synergyHint: "evolutions" }],
    ["laser-blast", "Fireworks", "Trigger 3 Blasts or Explosions", { kind: "explosions", n: 3 }, { stars: 2, synergyHint: "destruction" }],
    ["tempered-toad", "Tempered Shell", "Ember-Gloop has 30% more Health", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3 } }],
  ],
  "2-3": [
    ["snare-cutter", "Snare Cutter", "Defuse 4 Snares using their arrow target", { kind: "defuseTraps", n: 4 }, { synergyHint: "hazards" }],
    ["parry-dance", "Counter Step", "Land 2 Parries against Snare-Spinner", { kind: "parries", n: 2 }, { stars: 2, synergyHint: "parries" }],
    ["thick-canopy", "Thick Canopy", "Snare-Spinner has 30% more Health and 15% faster attacks", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3, parrySpeedBonusPct: 0.15 } }],
  ],
  "2-4": [
    ["orange-counter", "Orange Counter", "Make 2 all-orange matches (matches the Counter!)", { kind: "colorSets", color: "red", n: 2 }, { synergyHint: "parries" }],
    ["echo-beat", "Echo Specialist", "Trigger 2 Echo Matches (try Echo Stone!)", { kind: "echoes", n: 2 }, { stars: 2, synergyHint: "echoes" }],
    ["iron-lens", "Iron Lens", "Inspector Shush-Lens has 35% more Health", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.35 } }],
  ],
  "2-5": [
    ["powered-up", "Power Collector", "Match 4 Power or Gold cards", { kind: "bonusCards", n: 4 }, { synergyHint: "board_power" }],
    ["web-snap", "Link Snapping", "Break 4 Linked cards (try Web Weaver or Connector!)", { kind: "linksDestroyed", n: 4 }, { stars: 2, synergyHint: "links" }],
    ["armored-bot", "Heavy Chassis", "Hoard-Bot has 30% more Health", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3 } }],
  ],
  "2-6": [
    ["blast-clear", "Junk Buster", "Trigger 3 Blasts or Explosions", { kind: "explosions", n: 3 }, { synergyHint: "destruction" }],
    ["holo-shine", "Holo Sparkle", "Match 3 Holo cards (try Wild Card!)", { kind: "holoCards", n: 3 }, { stars: 2, synergyHint: "holo" }],
    ["scrap-heap", "Scrap Fortress", "Junk-Worm has 30% more Health and 15% faster attacks", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3, parrySpeedBonusPct: 0.15 } }],
  ],
  "2-7": [
    ["night-vision", "Night Vision", "Reveal 3 face-down cards and defeat Hoot-Beam", { kind: "enemy" }],
    ["spark-burn", "Lantern Flame", "Burn 4 cards in one fight (try Flint Spark!)", { kind: "cardsBurned", n: 4 }, { stars: 2, synergyHint: "burn" }],
    ["dark-horizon", "Pitch Dark", "Hoot-Beam has 30% more Health and Hints are off", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3, noHints: true } }],
  ],
  "2-8": [
    ["steady-hands", "Steady Hands", "Make 5 matches in a row without a mistake", { kind: "streak", n: 5 }, { synergyHint: "streaks" }],
    ["shield-wall", "Unscathed", "Win without losing a single heart", { kind: "fullHearts" }, { stars: 2, synergyHint: "shields" }],
    ["no-safety-net", "No Safety Net", "Hints are off and the enemy has 25% more Health", undefined, { stars: 2, mode: "toggle", modifier: { noHints: true, foeHpBonusPct: 0.25 } }],
  ],
  "2-9": [
    ["prism-step", "Purity Climber", "Climb a 2-step Purity chain", { kind: "purityChain", n: 2 }, { synergyHint: "prism" }],
    ["laser-sweep", "Laser Beam", "Trigger 3 Lasers (try Prismatic Ray!)", { kind: "lasers", n: 3 }, { stars: 2, synergyHint: "destruction" }],
    ["speed-glint", "Glint Sprint", "Glint-Bot has 30% more Health and 15% less clock time", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.3, clockPenaltyPct: 0.15 } }],
  ],
  "2-10": [
    ["bomb-sweeper", "Bomb Sweeper", "Defuse Dr. Web-Plunger’s bombs", { kind: "enemy" }, { stars: 2, synergyHint: "hazards" }],
    ["evo-burst", "Belt Evolution", "Trigger 2 Weapon Evolutions", { kind: "evolutions", n: 2 }, { stars: 2, synergyHint: "evolutions" }],
    ["master-weaver", "Master Weaver", "Boss has 35% more Health and 15% faster attacks", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.35, parrySpeedBonusPct: 0.15 } }],
  ],
  "2-5C": [
    ["fetch-fest", "Bonus Fetch", "Match 8 Power or Gold cards", { kind: "bonusCards", n: 8 }, { stars: 2, synergyHint: "board_power" }],
    ["tough-tug", "Heavy Tug", "Napper-Tug has 35% more Health", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.35 } }],
  ],
  "2-8B": [
    ["heavy-slam", "Last Stand Haymaker", "Deal 24+ damage in one match", { kind: "bigHit", n: 24 }, { stars: 2 }],
    ["hard-shell", "Thick Fur", "Ram-Grudge has 35% more Health", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.35 } }],
  ],
  "2-9P": [
    ["rainbow-freeze", "Frost Rainbow", "Land 4 Rainbow Matches", { kind: "rainbows", n: 4 }, { stars: 2, synergyHint: "prism" }],
    ["arctic-rush", "Arctic Rush", "Chrono-Swoop has 35% more Health and 15% less clock time", undefined, { stars: 2, mode: "toggle", modifier: { foeHpBonusPct: 0.35, clockPenaltyPct: 0.15 } }],
  ],
  "3-1": [
    ["surge-rider", "Surge Rider", "Make 2 matches during Shading Surges", { kind: "surgeSets", n: 2 }, { stars: 2, synergyHint: "shading" }],
    ["laser-show", "Laser Canyon", "Trigger 4 Lasers (try Prismatic Ray!)", { kind: "lasers", n: 4 }, { stars: 2, synergyHint: "destruction" }],
    ["heavy-dish", "Satellite Armor", "Cinder-Dish has 40% more Health", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4 } }],
  ],
  "3-2": [
    ["perfect-groove", "Counter Groove", "Land 2 Perfect Parries", { kind: "perfectParries", n: 2 }, { stars: 2, synergyHint: "parries" }],
    ["echo-chamber", "Echo Remix", "Trigger 3 Echo Matches (try Echo Stone!)", { kind: "echoes", n: 3 }, { stars: 2, synergyHint: "echoes" }],
    ["compact-belt", "Compact Belt", "Fight with only your first 3 Weapon Belt slots", undefined, { stars: 3, mode: "toggle", modifier: { maxWeapons: 3 } }],
  ],
  "3-3": [
    ["haymaker", "Canyon Haymaker", "Deal 80+ damage in a single match", { kind: "bigHit", n: 80 }, { stars: 2 }],
    ["sticky-mess", "Piñata Smasher", "Break 4 Sticky or Piñata cards (try Piñata!)", { kind: "stickyBroken", n: 4 }, { stars: 2, synergyHint: "sticky" }],
    ["armored-swarm", "Armored Colony", "All 3 Ant waves have 35% more Health", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.35 } }],
  ],
  "3-4": [
    ["speed-shopper", "Express Checkout", "Win with 20+ seconds left", { kind: "timeLeft", n: 20 }, { stars: 2, synergyHint: "time" }],
    ["gold-rush", "Gold Rush", "Match 5 Gold cards (try Fortune’s Favor!)", { kind: "goldCards", n: 5 }, { stars: 2, synergyHint: "coins" }],
    ["flash-sale", "Flash Sale", "Start with 20% less clock time", undefined, { stars: 3, mode: "toggle", modifier: { clockPenaltyPct: 0.2 } }],
  ],
  "3-5": [
    ["surge-crusher", "Surge Crusher", "Make 2 matches during Shading Surges", { kind: "surgeSets", n: 2 }, { stars: 2, synergyHint: "shading" }],
    ["link-detonator", "Chain Breaker", "Break 6 Linked cards (try Web Weaver + Connector!)", { kind: "linksDestroyed", n: 6 }, { stars: 2, synergyHint: "links" }],
    ["reinforced-dam", "Reinforced Dam", "Dam-Bot Chomp has 40% more Health and 15% faster attacks", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4, parrySpeedBonusPct: 0.15 } }],
  ],
  "3-6": [
    ["high-roller", "High Roller", "Deal 120+ damage in one match", { kind: "bigHit", n: 120 }, { stars: 2 }],
    ["pyro-wheel", "Pyro Wheel", "Burn 8 cards in one fight (try Flint Spark!)", { kind: "cardsBurned", n: 8 }, { stars: 3, synergyHint: "burn" }],
    ["thin-ice", "High Stakes", "Start with a 2-Heart cap", undefined, { stars: 3, mode: "toggle", modifier: { heartsCap: 2 } }],
  ],
  "3-7": [
    ["wide-board", "Open Field", "Expand the board to 18+ cards (try Field Stone!)", { kind: "boardSizeReach", n: 18 }, { stars: 2, synergyHint: "field_size" }],
    ["blast-tunnel", "Tunnel Blaster", "Trigger 5 Blasts or Explosions (try Blast Powder!)", { kind: "explosions", n: 5 }, { stars: 2, synergyHint: "destruction" }],
    ["shading-quake", "Surge Quake", "Turn on Shading Surges and give the enemy 35% more Health", undefined, { stars: 3, mode: "toggle", modifier: { shadingSurge: true, foeHpBonusPct: 0.35 } }],
  ],
  "3-8": [
    ["spectrum-shift", "Disco Spectrum", "Land 3 Rainbow Matches (try Rainbow Charm!)", { kind: "rainbows", n: 3 }, { stars: 2, synergyHint: "prism" }],
    ["evo-remix", "Evolution Remix", "Trigger 3 Weapon Evolutions", { kind: "evolutions", n: 3 }, { stars: 3, synergyHint: "evolutions" }],
    ["disco-overdrive", "Disco Overdrive", "Chroma-Disco has 40% more Health and Hints are off", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4, noHints: true } }],
  ],
  "3-9": [
    ["time-bandit", "Time Thief", "Gain 10+ seconds of bonus time (try Chrono Shard!)", { kind: "timeGained", n: 10 }, { stars: 2, synergyHint: "time" }],
    ["power-canvas", "Power Etcher", "Add +18 Permanent Board-Slot Power (Mirror / Flint)", { kind: "slotPowerAdded", n: 18 }, { stars: 3, synergyHint: "board_power" }],
    ["compact-talons", "Lean Belt", "Fight with only 3 Weapons and give the enemy 25% more Health", undefined, { stars: 3, mode: "toggle", modifier: { maxWeapons: 3, foeHpBonusPct: 0.25 } }],
  ],
  "3-10": [
    ["stop-charge", "Guard the Stampede", "Land 3 Parries against DJ Ram-Toaster", { kind: "parries", n: 3 }, { stars: 2, synergyHint: "parries" }],
    ["amped-up", "Amplified Beat", "Double 3 weapon triggers (try Amplifier Coil!)", { kind: "doubledTriggers", n: 3 }, { stars: 3, synergyHint: "echoes" }],
    ["turbo-toaster", "Turbo Toaster", "Boss has 45% more Health and 20% faster attacks", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.45, parrySpeedBonusPct: 0.2 } }],
  ],
  "3-3E": [
    ["pod-defusal", "Pod Defuser", "Defuse Detonator Swarm-Pods’ countdown pods", { kind: "enemy" }, { stars: 2, synergyHint: "hazards" }],
    ["swarm-armor", "Reinforced Hive", "Detonator Swarm-Pods have 40% more Health", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4 } }],
  ],
  "3-3E2": [
    ["circuit-cutter", "Circuit Cutter", "Defuse 4 traps during the fight", { kind: "defuseTraps", n: 4 }, { stars: 2, synergyHint: "hazards" }],
    ["overvolt", "Overvolt Viper", "Fang-Circuit has 40% more Health and 15% faster attacks", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4, parrySpeedBonusPct: 0.15 } }],
  ],
  "3-5P": [
    ["lagoon-sprint", "Lagoon Sprint", "Win with 18+ seconds left", { kind: "timeLeft", n: 18 }, { stars: 2, synergyHint: "time" }],
    ["tidal-crab", "Armored Shell", "Hydro-Pinch has 40% more Health", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4 } }],
  ],
  "3-8E": [
    ["ink-streak", "Abyssal Focus", "Make 6 matches in a row without a mistake", { kind: "streak", n: 6 }, { stars: 2, synergyHint: "streaks" }],
    ["deep-pressure", "Deep Pressure", "Ink-Nebula has 40% more Health and Hints are off", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.4, noHints: true } }],
  ],
  "4-1": [
    ["surge-master", "Wave Rider", "Make 3 matches during Shading Surges", { kind: "surgeSets", n: 3 }, { stars: 2, synergyHint: "shading" }],
    ["holo-wave", "Holo Surfer", "Match 5 Holo cards (try Wild Card + Catalyst Prism!)", { kind: "holoCards", n: 5 }, { stars: 3, synergyHint: "holo" }],
    ["heavy-wave", "Tidal Titan", "Wave-Surfer Vex has 50% more Health", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.5 } }],
  ],
  "4-2": [
    ["speed-chain", "Hyper Chain", "Chain a 4-match speed combo", { kind: "comboReach", n: 4 }, { stars: 2, synergyHint: "streaks" }],
    ["echo-buzz", "Echo Swarm", "Trigger 4 Echo Matches (try Echo Stone + Understudy!)", { kind: "echoes", n: 4 }, { stars: 3, synergyHint: "echoes" }],
    ["overclocked", "Overclocked Hive", "Hyper-Buzz has 35% more Health and 15% less clock time", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.35, clockPenaltyPct: 0.15 } }],
  ],
  "4-3": [
    ["blast-orbit", "Blast Orbit", "Trigger 5 Blasts or Explosions", { kind: "explosions", n: 5 }, { stars: 2, synergyHint: "destruction" }],
    ["laser-barrage", "Orbital Lasers", "Trigger 6 Lasers (try Prismatic Ray + Amplifier!)", { kind: "lasers", n: 6 }, { stars: 3, synergyHint: "destruction" }],
    ["armored-orbit", "Armored Vulture", "Orbit-Vulture has 45% more Health", undefined, { stars: 3, mode: "toggle", modifier: { foeHpBonusPct: 0.45 } }],
  ],
  "4-4": [
    ["mega-hit", "Glass Haymaker", "Deal 300+ damage in a single match", { kind: "bigHit", n: 300 }, { stars: 3 }],
    ["purity-peak", "Pure Precision", "Climb a 3-step Purity chain (1, then 2, then 3 different traits)", { kind: "purityChain", n: 3 }, { stars: 3, synergyHint: "prism" }],
    ["fragile-glass", "Fragile Cannon", "Start with a 2-Heart cap and give the enemy 35% more Health", undefined, { stars: 4, mode: "toggle", modifier: { heartsCap: 2, foeHpBonusPct: 0.35 } }],
  ],
  "4-5": [
    ["clean-verdict", "Clean Verdict", "Make 8 matches in a row without a mistake", { kind: "streak", n: 8 }, { stars: 3, synergyHint: "streaks" }],
    ["perfect-gavel", "Counter Counsel", "Land 3 Perfect Parries", { kind: "perfectParries", n: 3 }, { stars: 3, synergyHint: "parries" }],
    ["iron-court", "Strict Court", "Hints are off and the enemy has 45% more Health", undefined, { stars: 4, mode: "toggle", modifier: { noHints: true, foeHpBonusPct: 0.45 } }],
  ],
  "4-6": [
    ["chrono-master", "Clock Hacker", "Gain 12+ seconds of bonus time", { kind: "timeGained", n: 12 }, { stars: 2, synergyHint: "time" }],
    ["power-harvest", "Power Harvest", "Match 6 Power or Gold cards", { kind: "bonusCards", n: 6 }, { stars: 3, synergyHint: "board_power" }],
    ["rapid-ticks", "Rapid Ticks", "Viper-Clock has 45% more Health and 20% faster attacks", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.45, parrySpeedBonusPct: 0.2 } }],
  ],
  "4-7": [
    ["link-storm", "Link Storm", "Break 8 Linked cards (Web Weaver + Connector!)", { kind: "linksDestroyed", n: 8 }, { stars: 3, synergyHint: "links" }],
    ["pinball-honk", "Pinball Chaos", "Trigger 6 Ricochets (try Chaos Shard!)", { kind: "ricochets", n: 6 }, { stars: 3, synergyHint: "destruction" }],
    ["compact-vortex", "Compact Belt", "Fight with only 3 Weapons and give the enemy 30% more Health", undefined, { stars: 4, mode: "toggle", modifier: { maxWeapons: 3, foeHpBonusPct: 0.3 } }],
  ],
  "4-8": [
    ["thaw-inferno", "Melt the Glacier", "Burn 12 cards in one fight (try Flint Spark!)", { kind: "cardsBurned", n: 12 }, { stars: 3, synergyHint: "burn" }],
    ["slot-forge", "Frost Forge", "Add +28 Permanent Board-Slot Power", { kind: "slotPowerAdded", n: 28 }, { stars: 3, synergyHint: "board_power" }],
    ["cryo-shell", "Cryo-Plating", "Cryo-Cortex has 55% more Health", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.55 } }],
  ],
  "4-9": [
    ["dual-evo", "Twin Awakening", "Awaken 2 different Weapon Evolutions in one fight", { kind: "distinctEvolutions", n: 2 }, { stars: 3, synergyHint: "evolutions" }],
    ["rainbow-gaze", "Prismatic Gaze", "Land 4 Rainbow Matches", { kind: "rainbows", n: 4 }, { stars: 3, synergyHint: "prism" }],
    ["blind-gaze", "Third Eye Lock", "Oracle Cyclo-Vox has 45% more Health and Hints are off", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.45, noHints: true } }],
  ],
  "4-10": [
    ["sticky-smash", "Sticky Smash", "Break 6 Sticky or Piñata cards (Piñata + Tar Pit!)", { kind: "stickyBroken", n: 6 }, { stars: 3, synergyHint: "sticky" }],
    ["double-surge", "Overcharged Belt", "Double 4 weapon triggers (try Amplifier Coil!)", { kind: "doubledTriggers", n: 4 }, { stars: 3, synergyHint: "echoes" }],
    ["feral-ambush", "Feral Ambush", "Fang-Dominion has 50% more Health and Live Snares", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.5, snares: { every: 7 } } }],
  ],
  "4-11": [
    ["dragon-slayer", "Dragon Slayer", "Deal 500+ damage in a single match", { kind: "bigHit", n: 500 }, { stars: 3 }],
    ["arcane-triad", "Arcane Triad", "Awaken 3 different Weapon Evolutions in one fight", { kind: "distinctEvolutions", n: 3 }, { stars: 3, synergyHint: "evolutions" }],
    ["ancient-tyrant", "Ancient Tyrant", "Boss has 60% more Health and 20% faster attacks", undefined, { stars: 5, mode: "toggle", modifier: { foeHpBonusPct: 0.6, parrySpeedBonusPct: 0.2 } }],
  ],
  "4-2E": [
    ["steady-bear", "Unflinching", "Make 7 matches in a row without a mistake", { kind: "streak", n: 7 }, { stars: 3, synergyHint: "streaks" }],
    ["heavy-slam", "Titan Cortex", "Slam-Cortex has 45% more Health", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.45 } }],
  ],
  "4-2E2": [
    ["razor-parry", "Razor Parry", "Land 3 Perfect Parries", { kind: "perfectParries", n: 3 }, { stars: 3, synergyHint: "parries" }],
    ["hyper-pulse", "Overclocked Ridge", "Razor-Pulse has 50% more Health and 15% faster attacks", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.5, parrySpeedBonusPct: 0.15 } }],
  ],
  "4-5E": [
    ["armor-breaker", "Monolith Crusher", "Crack Monolith-Brain’s armored cards", { kind: "enemy" }, { stars: 3 }],
    ["stone-colossus", "Colossus Core", "Monolith-Brain has 50% more Health and only 3 Weapon slots", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.5, maxWeapons: 3 } }],
  ],
  "4-7E": [
    ["vault-breaker", "Vault Heist", "Match 6 Gold cards", { kind: "goldCards", n: 6 }, { stars: 3, synergyHint: "coins" }],
    ["fortified-vault", "Fortified Vault", "Vault-Beav has 50% more Health and Shading Surges ON", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.5, shadingSurge: true } }],
  ],
  "4-7E2": [
    ["oracle-evos", "Encore Mastery", "Trigger 4 Weapon Evolutions", { kind: "evolutions", n: 4 }, { stars: 3, synergyHint: "evolutions" }],
    ["abyssal-depth", "Abyssal Depth", "Octo-Oracle has 55% more Health and Hints are off", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.55, noHints: true } }],
  ],
  "5-1": [
    ["tidal-awakening", "Tidal Awakening", "Trigger 4 Weapon Evolutions", { kind: "evolutions", n: 4 }, { stars: 3, synergyHint: "evolutions" }],
    ["chain-storm", "Echo Tempest", "Trigger 5 Echo Matches (try Echo Stone + Encore Mask!)", { kind: "echoes", n: 5 }, { stars: 4, synergyHint: "echoes" }],
    ["krakens-crush", "Kraken’s Crush", "Admiral Tentacortex has 55% more Health and only 3 Weapon slots", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.55, maxWeapons: 3 } }],
  ],
  "5-2": [
    ["scorched-void", "Scorched Void", "Burn 14 cards in one fight (Build a Burn engine!)", { kind: "cardsBurned", n: 14 }, { stars: 3, synergyHint: "burn" }],
    ["supernova-hit", "Supernova Strike", "Deal 750+ damage in a single match", { kind: "bigHit", n: 750 }, { stars: 4 }],
    ["abyssal-appetite", "Abyssal Appetite", "Void-Maw Omega has 60% more Health and 20% faster attacks", undefined, { stars: 4, mode: "toggle", modifier: { foeHpBonusPct: 0.6, parrySpeedBonusPct: 0.2 } }],
  ],
  "5-3": [
    ["beat-reaper", "Outrun the Reaper", "Win with 15+ seconds left", { kind: "timeLeft", n: 15 }, { stars: 3, synergyHint: "time" }],
    ["prismatic-radiance", "Prismatic Radiance", "Land 5 Rainbow Matches", { kind: "rainbows", n: 5 }, { stars: 4, synergyHint: "prism" }],
    ["eclipse-protocol", "Eclipse Protocol", "Chrono-Reaper Nyx has 55% more Health and 15% less clock time", undefined, { stars: 5, mode: "toggle", modifier: { foeHpBonusPct: 0.55, clockPenaltyPct: 0.15 } }],
  ],
  "5-4": [
    ["perfect-guard", "Royal Counter", "Land 4 Perfect Parries", { kind: "perfectParries", n: 4 }, { stars: 3, synergyHint: "parries" }],
    ["master-architect", "Master Architect", "Add +40 Permanent Board-Slot Power", { kind: "slotPowerAdded", n: 40 }, { stars: 4, synergyHint: "board_power" }],
    ["throne-gauntlet", "Throne Gauntlet", "Viceroy Quill-Star has 60% more Health and Hints are off", undefined, { stars: 5, mode: "toggle", modifier: { foeHpBonusPct: 0.6, noHints: true } }],
  ],
  "5-5": [
    ["mind-over-matter", "Mind Over Matter", "Awaken 3 different Weapon Evolutions in one fight", { kind: "distinctEvolutions", n: 3 }, { stars: 3, synergyHint: "evolutions" }],
    ["galaxy-brain-hit", "Galaxy Brain Hit", "Deal 1,200+ damage in a single match", { kind: "bigHit", n: 1200 }, { stars: 4 }],
    ["singularity-mind", "Singularity Mind", "All the Brains has 70% more Health and 20% faster attacks", undefined, { stars: 5, mode: "toggle", modifier: { foeHpBonusPct: 0.7, parrySpeedBonusPct: 0.2 } }],
  ],
  "5-5B": [
    ["tri-head-barrage", "Tri-Head Barrage", "Trigger 8 Blasts or Explosions", { kind: "explosions", n: 8 }, { stars: 3, synergyHint: "destruction" }],
    ["hydra-tamer", "Hydra Tamer", "Land 4 Perfect Parries across the 3 Heads", { kind: "perfectParries", n: 4 }, { stars: 4, synergyHint: "parries" }],
    ["apex-hydra", "Apex Tri-Hydra", "All 3 Heads have 70% more Health and Hints are off", undefined, { stars: 5, mode: "toggle", modifier: { foeHpBonusPct: 0.7, noHints: true } }],
  ],
  "5-5C": [
    ["master-of-time", "Master of Time", "Gain 15+ seconds of bonus time (Build a Time engine!)", { kind: "timeGained", n: 15 }, { stars: 3, synergyHint: "time" }],
    ["echo-singularity", "Echo Singularity", "Trigger 6 Echo Matches", { kind: "echoes", n: 6 }, { stars: 4, synergyHint: "echoes" }],
    ["zero-hour", "Zero Hour", "Chrono-Architect Zero has 65% more Health and only 3 Weapon slots", undefined, { stars: 5, mode: "toggle", modifier: { foeHpBonusPct: 0.65, maxWeapons: 3 } }],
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
  }
  return out;
};

/** Short comma-separated pill summary of a ChallengeModifierSpec for Objectives & Enemy tabs. */
export const describeModifierEffect = (
  mod: ChallengeModifierSpec | undefined,
  isTimed: boolean,
  detailed = false
): string[] => {
  if (!mod) return [];
  const tags: string[] = [];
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
    tags.push(`Max ${mod.heartsCap} ${mod.heartsCap === 1 ? 'Heart' : 'Hearts'}`);
  } else if (mod.heartsPenalty && mod.heartsPenalty > 0) {
    tags.push(`−${mod.heartsPenalty} ${mod.heartsPenalty === 1 ? 'Heart' : 'Hearts'}`);
  }
  if (mod.maxWeapons !== undefined) {
    tags.push(`Max ${mod.maxWeapons} Weapons`);
  }
  if (mod.noHints) tags.push('No Hints');
  if (mod.shadingSurge) tags.push('Shading Surge ON');
  if (mod.timeBombs) tags.push(detailed ? `Time Bombs (${mod.timeBombs.seconds}s)` : 'Time Bombs');
  if (mod.snares) tags.push('Live Snares');
  return tags;
};
