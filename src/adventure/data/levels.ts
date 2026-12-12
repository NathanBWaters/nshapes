/**
 * The campaign. Edit this table to rebalance or reorder the adventure.
 *
 * Design rules (keep these true when editing):
 *  - Every level `introduces` exactly one mechanic, in a sensible order.
 *  - Teach it, then reward USING it: the ★★★ challenge of an introduction
 *    level asks you to use the new thing, and its ★★ reward makes that easier.
 *  - Every level is a small puzzle: rules + foe + hazard + challenge point at
 *    a tactic the player's current tools can solve.
 *  - Every star pays coins; some stars also unlock a weapon, fighter,
 *    evolution recipe or campaign system. Weapon rewards alternate offense and
 *    support, clearest and most useful first.
 *  - ★ = survive (moves used up / clock runs out with hearts left)
 *  - ★★ = knock out every foe
 *  - ★★★ = knock out every foe AND meet the challenge
 *  - Side branches (`branchOf`) are SECRET: they are not on the map until they
 *    open (★★ on their parent, or `opensAt`), and they never block the main
 *    path. A branch may hang off another branch (World 3–4 routes).
 *    Fighter trials hang off the level whose ★★ recruits that fighter.
 *  - Practice levels (`rules.sandbox`) are secret paths too, but earn nothing:
 *    they live in PRACTICE_LEVELS, outside the campaign's LEVELS.
 *  - Non-boss & standard levels enforce a ≤2 simultaneous external
 *    pressure budget (Shading Surge, Specific Counter-Parry, Board Hazards,
 *    Active Foe Board-Disruption Tick), reserving 3 exclusively for `5-5`.
 *  - Campaign HPs are calibrated for elevated base damage,
 *    the 15-node Synergy Graph, per-weapon timed evolutions, and
 *    `LONG_ROUNDS = { foeHp: 1.25, timer: 1.25 }` (75–110s W2–5 fights;
 *    160s `4-11`, 180s `5-5`).
 */
import type { AttributeName, CharacterName } from '@/types';
import { FINALE_BOSS_PROFILES, FINALE_BOSS_SLUGS, resolveCanonicalEnemyName } from '@/utils/alienRoster';
import type { AdventureSave, FinaleBossSlug, LevelChallengeDef, LevelDef, MainObjectiveDef, RewardDef } from '../types';
import { FINALE_BOSS_DIMENSIONS, HYDRA_HEAD_DIMENSIONS, LEVEL_DIMENSIONS, canReach4D } from './dimensions';
import { LEVEL_CHALLENGES } from './levelChallenges';
import { FINALE_BOSS_PARRIES, resolveParrySpec } from './parry';

const A2: AttributeName[] = ['shape', 'color'];
const A3: AttributeName[] = ['shape', 'color', 'number'];
// Worlds 3-5 play on A3 too: shading only switches on during a Shading Surge (rules.shadingSurge)

/** Merge weapon arrays preserving order and removing duplicates. */
const mergeUnique = (a?: readonly string[], b?: readonly string[]): string[] | undefined => {
  const out: string[] = [];
  for (const id of [...(a ?? []), ...(b ?? [])]) {
    if (!out.includes(id)) out.push(id);
  }
  return out.length > 0 ? out : undefined;
};

/** Authoring shape: coins & structured Objective/Challenges are normalized by `build`. */
type RewardInput = Partial<RewardDef>;
type LevelInput = Omit<LevelDef, 'rewards' | 'challenges' | 'clearReward' | 'challengeBonusReward' | 'mainObjective'> & {
  mainObjective?: MainObjectiveDef;
  challenges?: readonly LevelChallengeDef[];
  rewards: { star1: RewardInput; star2: RewardInput; star3: RewardInput };
};

const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);

/**
 * Unified Objective + Optional Challenge reward normalizer:
 *  - `clearReward`: ONE clean stage-clear payout merging primary unlocks (`star1` + `star2`)
 *    plus world-scaled clear coins (`200 * coinMultiplier`).
 *  - `challengeBonusReward`: optional mastery bonus unlock (`star3` weapon copy / cosmetic)
 *    granted on completing your first Optional Challenge on the stage.
 *  - Each Optional Challenge pays `stars * 70 * coinMultiplier` coins on first completion.
 *  - Practice/sandbox levels stay at 0¢.
 */
const normalizeLevel = (l: LevelInput): LevelDef => {
  const isSandbox = Boolean(l.rules.sandbox);
  const m = Math.max(1, l.coinMultiplier);

  const normalizedRewards: LevelDef['rewards'] = isSandbox
    ? {
        star1: { ...l.rewards.star1, coins: 0 },
        star2: { ...l.rewards.star2, coins: 0 },
        star3: { ...l.rewards.star3, coins: 0 },
      }
    : {
        star1: { ...l.rewards.star1, coins: round10(100 * m) },
        star2: { ...l.rewards.star2, coins: round10(150 * m) },
        star3: { ...l.rewards.star3, coins: round10(350 * m) },
      };

  const clearWeapons = mergeUnique(l.rewards.star1.weapons, l.rewards.star2.weapons);
  const clearReward: RewardDef = {
    coins: isSandbox ? 0 : round10(250 * m),
    ...(clearWeapons ? { weapons: clearWeapons } : {}),
    ...(l.rewards.star1.character || l.rewards.star2.character
      ? { character: l.rewards.star1.character ?? l.rewards.star2.character }
      : {}),
    ...(l.rewards.star1.evolution || l.rewards.star2.evolution
      ? { evolution: l.rewards.star1.evolution ?? l.rewards.star2.evolution }
      : {}),
    ...(l.rewards.star1.unlockFeature || l.rewards.star2.unlockFeature
      ? { unlockFeature: l.rewards.star1.unlockFeature ?? l.rewards.star2.unlockFeature }
      : {}),
  };

  const bonusWeapons = l.rewards.star3.weapons?.length ? [...l.rewards.star3.weapons] : undefined;
  const hasBonusUnlock = Boolean(
    bonusWeapons || l.rewards.star3.character || l.rewards.star3.evolution || l.rewards.star3.unlockFeature
  );
  const challengeBonusReward: RewardDef | undefined = hasBonusUnlock
    ? {
        coins: 0,
        ...(bonusWeapons ? { weapons: bonusWeapons } : {}),
        ...(l.rewards.star3.character ? { character: l.rewards.star3.character } : {}),
        ...(l.rewards.star3.evolution ? { evolution: l.rewards.star3.evolution } : {}),
        ...(l.rewards.star3.unlockFeature ? { unlockFeature: l.rewards.star3.unlockFeature } : {}),
      }
    : undefined;

  const rawChallenges = isSandbox ? [] : (l.challenges ?? LEVEL_CHALLENGES[l.id] ?? []);
  const challenges: LevelChallengeDef[] = rawChallenges.map(ch => ({
    ...ch,
    coins: isSandbox ? 0 : (ch.coins ?? round10(ch.stars * 70 * m)),
  }));

  const primaryAlwaysOn = challenges.find(ch => ch.mode === 'always_on' && ch.condition);
  const mainObjective: MainObjectiveDef =
    l.mainObjective ?? (l.id === '1-1' ? { kind: 'guided_intro' } : { kind: 'defeat' });

  return {
    ...l,
    mainObjective,
    challenges,
    clearReward,
    ...(challengeBonusReward ? { challengeBonusReward } : {}),
    challenge: primaryAlwaysOn?.condition ?? l.challenge,
    rewards: normalizedRewards,
  };
};

const RAW_LEVELS: LevelInput[] = [
  // ════════════════════ 1 · SUNNY MEADOW — gentle flow, early powers, bite-sized goals (no clock) ════════════════════
  {
    id: '1-1', biome: 'meadow', name: 'First Light', introduces: 'set_rule',
    // Guided 4-phase live opening (~18–20 matches, cannot be lost):
    // Color only -> Shape only -> Color + Shape -> Blast Powder + Damage Breakdown -> KO!
    // Clearing awards Blast Powder (kept from Phase 4) + Snowball (spotlights clean play heading into 1-2 Hearts!).
    rules: { attributes: A2, boardSize: 9, hearts: 0, noGear: true },
    foes: [{ name: 'Scout Bloop', alienSlug: 'scout-bloop', icon: 'delapouite/rabbit', hp: 450, taunt: 'Bloop… huh? Wanna trade your cards for my sacred Earth spoon?' }],
    challenge: { kind: 'noMistakes' }, starRule: { kind: 'accuracy', threeStarMax: 0, twoStarMax: 2, alwaysThreeStars: true },
    coinMultiplier: 1, difficulty: 1,
    rewards: {
      star1: { coins: 20, weapons: ['blast-powder', 'snowball'] },
      star2: { coins: 30 },
      star3: { coins: 50 },
    },
  },
  {
    id: '1-2', biome: 'meadow', name: 'Red Clover', introduces: 'hearts',
    // Gentle 2-trait flow with Blast Powder + Snowball both active!
    // 3 goals: Defeat Prickle, Make 2 All Orange matches, Make 4 clean matches in a row. ★★ unlocks Magnet (simple 1-hit hunt!).
    rules: { attributes: A2, boardSize: 9, moves: 9, hearts: 3 },
    foes: [{ name: 'Poko-Spike', alienSlug: 'poko-spike', icon: 'caro-asercion/hedgehog', hp: 430, taunt: 'Careful! My laser-quills only respect All-Orange matches!' }],
    challenge: { kind: 'colorSets', color: 'red', n: 2 },
    coinMultiplier: 1, difficulty: 1,
    rewards: { star1: { coins: 10 }, star2: { coins: 20, weapons: ['magnet'] }, star3: { coins: 35 } },
    recommended: ['Orange Tabby'],
  },
  {
    id: '1-3', biome: 'meadow', name: 'All Kinds', introduces: 'all_different',
    // Full 3-weapon starter belt (Blast Powder + Snowball + Magnet) on a forgiving 10-move board!
    // Clearing 1-3 opens the Adventure Map, Camp, Coin Drops, and Workshop; ★★ unlocks Life Vessel (4th weapon -> Weapon Belt choice!).
    rules: { attributes: A2, boardSize: 9, moves: 10, hearts: 3 },
    foes: [{ name: 'Gloop-Hop', alienSlug: 'gloop-hop', icon: 'lorc/frog', hp: 475, taunt: 'Bloop-ribbit! Bet your tiny Earth brain can’t mix all three shapes!' }],
    challenge: { kind: 'allDiffSets', n: 2 }, coinMultiplier: 1, difficulty: 1,
    rewards: { star1: { coins: 15, unlockFeature: 'coins' }, star2: { coins: 25, weapons: ['life-vessel'] }, star3: { coins: 40 } },
  },
  {
    id: '1-4', biome: 'meadow', name: 'Boom Practice', introduces: 'charm',
    // Sunny Gecko flips 1 card face-down every 3 matches; making any match flips it back over.
    // Carries Golden Rescue Key #1 directly on its battle node! ★★ unlocks Prismatic Ray (row/col laser before 12-card boards arrive).
    rules: { attributes: A2, boardSize: 9, moves: 11, hearts: 3 },
    foes: [{ enemy: 'Flip-Blink', alienSlug: 'flip-blink', hp: 640, taunt: 'Peekaboo! Watch me flip your cards face-down—wait, where’d I put them?!' }],
    challenge: { kind: 'shapeSets', shape: 'squiggle', n: 1 }, coinMultiplier: 1.1, difficulty: 1,
    rewards: {
      star1: { coins: 15 },
      star2: { weapons: ['prismatic-ray'] },
      star3: { coins: 45 },
    },
  },
  {
    id: '1-5', biome: 'meadow', name: 'Counting Acorns', introduces: 'attr_number',
    // First 3-trait (12-card, 27-card deck) board! Teaches Number (1, 2, 3 shapes); ★★ unlocks Field Stone (+3 cards, zero 2-trait duplicates!).
    rules: { attributes: A3, boardSize: 12, moves: 11, hearts: 3 },
    foes: [{ name: 'Tally-Pip', alienSlug: 'tally-pip', icon: 'delapouite/squirrel', hp: 1700, taunt: 'One! Two! Three! My counting-hoodie holds ALL the shapes!' }],
    challenge: { kind: 'diffNumberSets', n: 2 }, coinMultiplier: 1.1, difficulty: 1,
    rewards: { star1: { coins: 15 }, star2: { coins: 25, weapons: ['field-stone'] }, star3: { coins: 50 } },
  },
  {
    id: '1-6', biome: 'meadow', name: 'Rainbow Hunt', introduces: 'rainbow',
    // Rainbow Match hunt & first Timing Parry! Carries Golden Rescue Key #2 (3rd fighter right after 1-6!). ★★ unlocks Rainbow Charm.
    rules: { attributes: A3, boardSize: 12, moves: 12, hearts: 3 },
    foes: [{ name: 'Prism-Wing Zyl', alienSlug: 'prism-wing-zyl', icon: 'lorc/evil-bat', hp: 3182, taunt: 'Ooooh, shiny! Match all THREE colors to out-sparkle my prism!' }],
    challenge: { kind: 'rainbows', n: 2 }, coinMultiplier: 1.2, difficulty: 2,
    rewards: { star1: { coins: 20 }, star2: { weapons: ['rainbow-charm'] }, star3: { coins: 55, weapons: ['blast-powder'] } },
  },
  {
    id: '1-7', biome: 'meadow', name: 'Star Power', introduces: 'big_hits',
    // Combine your fighter's ability with your Weapon Belt to land a 12+ damage match! ★★ unlocks Bounty Poster (trains all 3 traits!).
    rules: { attributes: A3, boardSize: 12, moves: 10, hearts: 3 },
    foes: [{ name: 'Toot-Quill', alienSlug: 'toot-quill', icon: 'caro-asercion/porcupine', hp: 1696, taunt: 'Testing… testing! Seen a hundred Earthlings—hit me for 12+!' }],
    challenge: { kind: 'bigHit', n: 12 }, coinMultiplier: 1.2, difficulty: 2,
    rewards: {
      star1: { coins: 20 },
      star2: { weapons: ['bounty-poster'] },
      star3: { coins: 55 },
    },
    recommended: ['Orange Tabby', 'Sly Fox'],
  },
  {
    id: '1-8', biome: 'meadow', name: 'Shiny Loot', introduces: 'golden_mole',
    // Golden Mole playful 1-rule flair: gleams over 1 random card as a +2¢ Gold card! ★★ unlocks Fortune's Favor (Gold Cards + coins!).
    rules: { attributes: A3, boardSize: 12, moves: 10, hearts: 3 },
    foes: [{ enemy: 'Bling-Digger', alienSlug: 'bling-digger', hp: 2430, taunt: 'Ooh! Shiny Earth coins AND a shiny orange sphere! Hands off!' }],
    challenge: { kind: 'streak', n: 4 }, coinMultiplier: 1.3, difficulty: 2,
    rewards: {
      star1: { coins: 25 },
      star2: { weapons: ['fortunes-favor'] },
      star3: { coins: 60 },
    },
  },
  {
    id: '1-9', biome: 'meadow', name: 'Fuse Meadow', introduces: 'time_bombs',
    // Gentle 20s fuses and 3 defuses for ★★★; ★★ unlocks Clarity Lens (simplifying 1 trait makes defusing bombs feel heroic!).
    rules: { attributes: A3, boardSize: 12, moves: 10, hearts: 3, hazards: { timeBombs: { every: 7, seconds: 20 } } },
    foes: [{ name: 'Buzz-Fuzz', alienSlug: 'buzz-fuzz', icon: 'lorc/bee', hp: 2635, taunt: 'Bzz-tick-bzz! Catch my sparkle-bombs before they go POP!' }],
    challenge: { kind: 'defuseTraps', n: 3 }, coinMultiplier: 1.4, difficulty: 2,
    rewards: {
      star1: { coins: 25 },
      star2: { weapons: ['clarity-lens'] },
      star3: { coins: 65 },
    },
  },
  {
    id: '1-10', biome: 'meadow', name: 'Shell Shock', introduces: 'triple_card', isBoss: true,
    // World 1 Boss: break the armored multi-hit card while generous fuses tick.
    // ★1 awards Blast Powder's starter evolution (`blast-powder:cluster-charge`), unlocks the 4th Weapon Slot, & opens Bounties!
    // ★★ unlocks Piñata (the playful 2-hit Sticky Mark upgrade to Magnet, right as multi-hit cards debut!).
    rules: { attributes: A3, boardSize: 15, moves: 12, hearts: 5, hazards: { timeBombs: { every: 14, seconds: 22 } } },
    foes: [{ enemy: 'Commander Clank-Dome', alienSlug: 'commander-clank-dome', hp: 3217, taunt: 'Still hunting our Golden Pod Keys? Nothing cracks my sacred Pasta-Armor!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 1.6, difficulty: 3,
    rewards: {
      star1: { coins: 40, evolution: 'blast-powder:cluster-charge' },
      star2: { weapons: ['pinata'] },
      star3: { coins: 100 },
    },
    recommended: ['Sly Fox'],
  },

  // ════════════════════ 2 · WHISPERING WOODS — the clock, first evolution, snares, hints, graces (4 slots!) ════════════════════
  {
    id: '2-1', biome: 'woods', name: 'Ticking Clock', introduces: 'timer',
    // Puzzle: the sloth smothers time weapons, so win FAST instead. Chrono Shard (★) & Time Drop (★★) pair cleanly with the new Clock!
    rules: { attributes: A3, timer: 64, hearts: 3 },
    foes: [{ enemy: 'Snooze-Jar', alienSlug: 'snooze-jar', hp: 3039, taunt: 'Take… your… tiiime… my brain-jar runs on nap-speed…' }],
    challenge: { kind: 'timeLeft', n: 12 }, coinMultiplier: 1.5, difficulty: 2,
    rewards: { star1: { coins: 30, weapons: ['chrono-shard'] }, star2: { weapons: ['time-drop'] }, star3: { coins: 120 } },
    recommended: ['Sly Fox'],
  },
  {
    id: '2-2', biome: 'woods', name: 'Evolution Rising', introduces: 'evolutions',
    // Timed round gives per-weapon evolutions room to shine! Mending Charm (★) brings Overshields as full Parries begin;
    // Echo Stone (★★) unleashes 4-slot belt cascades & accelerates evolutions!
    rules: { attributes: A3, timer: 70, hearts: 3, extraEvolutionDurationMs: 4000 },
    foes: [{ name: 'Ember-Gloop', alienSlug: 'ember-gloop', icon: 'lorc/frog', hp: 4283, taunt: 'Bloop-crackle! Try evolving a weapon while I toast marshmallows!' }],
    challenge: { kind: 'evolutions', n: 1 }, coinMultiplier: 1.5, difficulty: 2,
    rewards: {
      star1: { coins: 30, weapons: ['mending-charm'] },
      star2: { weapons: ['echo-stone'] },
      star3: { coins: 75, weapons: ['chaos-shard'] },
    },
  },
  {
    id: '2-3', biome: 'woods', name: 'Tangled Thicket', introduces: 'snares',
    // Puzzle: never match the snared card; match the card its arrow points at for +8.
    // Spider level introduces Links cleanly: Web Spinner (★, always-on 2 links) -> Link Stone (★★, active link weaver)!
    rules: { attributes: A3, timer: 76, hearts: 3, hazards: { snares: { every: 5 } } },
    foes: [{ name: 'Snare-Spinner', alienSlug: 'snare-spinner', icon: 'carl-olsen/spider-face', hp: 6561, taunt: 'Follow the glowing laser-arrow! Or get tangled in my craft web!' }],
    challenge: { kind: 'defuseTraps', n: 4 }, coinMultiplier: 1.6, difficulty: 3,
    rewards: { star1: { coins: 35, weapons: ['web-weaver'] }, star2: { weapons: ['connector'] }, star3: { coins: 140 } },
  },
  {
    id: '2-4', biome: 'woods', name: 'A Little Help', introduces: 'hints',
    // Puzzle: the bandit kills auto-hints, so the bulb is yours to press. Crystal Orb (★★) gives filled hints + clock freeze!
    rules: { attributes: A3, timer: 64, hearts: 3, startingHints: 3 },
    foes: [{ enemy: 'Inspector Shush-Lens', alienSlug: 'inspector-shush-lens', hp: 3744, taunt: 'Hey, those Golden Pod Keys are ours—and NO free hint-peeks in my woods!' }],
    challenge: { kind: 'useHints', n: 2 }, coinMultiplier: 1.6, difficulty: 2,
    rewards: {
      star1: { coins: 35, weapons: ['chaos-shard'] },
      star2: { weapons: ['crystal-orb'] },
      star3: { coins: 140 },
    },
  },
  {
    id: '2-5', biome: 'woods', name: 'Power Up', introduces: 'power_cards',
    // Power & Holo Cards debut! Wild Card (★, Holo Joker + Card Power), Growth Seed (★★, +Card Power), Catalyst Prism (★★★, Holo + Evo).
    rules: { attributes: A3, timer: 70, hearts: 3, startingHints: 1 },
    foes: [{ enemy: 'Hoard-Bot', alienSlug: 'hoard-bot', hp: 7600, taunt: 'Two refill cards for you—the whole rest of the deck is MINE!' }],
    challenge: { kind: 'bonusCards', n: 4 }, coinMultiplier: 1.7, difficulty: 3,
    rewards: { star1: { coins: 35, weapons: ['wild-card'] }, star2: { weapons: ['growth-seed'] }, star3: { coins: 80, weapons: ['catalyst-prism'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-6', biome: 'woods', name: 'Junk Drawer', introduces: 'duds',
    // Duds clog the board: Flint Spark (★) burns Duds & teaches permanent Board-Slot Power right after 2-5 Card Power!
    // War Drum (★★) brings speed-beat Card Power; Blast Powder (★★★) levels up to clear Duds faster.
    rules: { attributes: A3, timer: 64, hearts: 3, startingHints: 1 },
    foes: [{ enemy: 'Junk-Worm', alienSlug: 'junk-worm', hp: 4900, taunt: 'One Earthling’s kitchen junk is MY unstoppable space deck!' }],
    challenge: { kind: 'explosions', n: 3 }, coinMultiplier: 1.7, difficulty: 3,
    rewards: { star1: { coins: 40, weapons: ['flint-spark'] }, star2: { weapons: ['war-drum'] }, star3: { coins: 90, weapons: ['blast-powder'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-7', biome: 'woods', name: 'Lights Out', introduces: 'face_down',
    // Night Owl teaches Face-Down cards! Mirror Shard (★) builds on Board-Slot Power; Fog Lantern (★★) debuts our first soft Face-Down gamble!
    rules: { attributes: A3, timer: 72, hearts: 3, startingHints: 1 },
    foes: [{ enemy: 'Hoot-Beam', alienSlug: 'hoot-beam', hp: 6010, taunt: 'Whooo turned off the lights? Spot my hidden Pink cards if you can!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 1.7, difficulty: 3,
    rewards: { star1: { coins: 40, weapons: ['mirror-shard'] }, star2: { weapons: ['fog-lantern'] }, star3: { coins: 90, weapons: ['chrono-shard'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-8', biome: 'woods', name: 'Near Miss', introduces: 'graces',
    // Graces debut! Fortune Token (★, clean Grace generator) -> Second Chance (★★, hoard-vs-spend tradeoff)!
    rules: { attributes: A3, timer: 84, hearts: 3, startingHints: 1, startingGraces: 2 },
    foes: [{ name: 'Feint-Pip', alienSlug: 'feint-pip', icon: 'lorc/mouse', hp: 10336, taunt: 'Almost a match! Good thing you packed a lucky Grace… heh-heh!' }],
    challenge: { kind: 'graceSaves', n: 1 }, coinMultiplier: 1.8, difficulty: 3,
    rewards: {
      star1: { coins: 45, weapons: ['fortune-token'] },
      star2: { weapons: ['second-chance'] },
      star3: { coins: 160 },
    },
    recommended: ['Panda'],
  },
  {
    id: '2-9', biome: 'woods', name: 'Prism Rush', introduces: 'purity_chain',
    // Escalating Purity (1-diff -> 2-diff) debuts! Odd One Out (★) & Collector's Album (★★) directly train 1-diff pattern mastery!
    rules: { attributes: A3, timer: 72, hearts: 3, startingHints: 1, startingGraces: 1 },
    foes: [{ name: 'Glint-Bot', alienSlug: 'glint-bot', icon: 'lorc/raven', hp: 6523, taunt: 'Shiny! Shiny! Climb that 1-diff to 2-diff chain if you want my chest!' }],
    challenge: { kind: 'purityChain', n: 2 }, coinMultiplier: 1.8, difficulty: 3,
    rewards: { star1: { coins: 45, weapons: ['odd-one-out'] }, star2: { weapons: ['collectors-album'] }, star3: { coins: 100, weapons: ['prismatic-ray'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '2-10', biome: 'woods', name: 'The Web', introduces: 'bombs', isBoss: true,
    // World 2 Boss: Trap Weaver bombs + Counter-Parry (<=2 pressures!). ★1 unlocks 5th Weapon Slot + Amplifier Coil (meta-doubler for 5 slots!).
    rules: { attributes: A3, timer: 96, hearts: 5, startingHints: 1, startingGraces: 1 },
    foes: [{ enemy: 'Dr. Web-Plunger', alienSlug: 'dr-web-plunger', hp: 14541, taunt: 'Step lightly! My arcane Suction-Staff wired the whole woods with bombs!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 2.4, difficulty: 4,
    rewards: { star1: { coins: 70, weapons: ['amplifier-coil'] }, star2: { weapons: ['clarity-lens'] }, star3: { coins: 160 } },
    recommended: ['Emperor Penguin', 'Panda'],
  },

  // ════════════════════ 3 · EMBER CANYON — shading, charms, waves (5 slots!) ════════════════════
  {
    id: '3-1', biome: 'canyon', name: 'Fourth Trait', introduces: 'attr_shading',
    // Puzzle: shading switches on for 15s and every Set gets +12 base & ×1.8. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ name: 'Cinder-Dish', alienSlug: 'cinder-dish', icon: 'delapouite/mammoth', hp: 21168, taunt: 'Solid! Striped! Open! Ride my 4-Trait Shading Surge or get flattened!' }],
    challenge: { kind: 'surgeSets', n: 1 }, coinMultiplier: 2.2, difficulty: 3,
    rewards: { star1: { coins: 60, weapons: ['twin-seed'] }, star2: { weapons: ['catalyst-prism'] }, star3: { coins: 140, weapons: ['mirror-shard'] } },
  },
  {
    id: '3-2', biome: 'canyon', name: 'Sabotage!', introduces: 'charm_slots',
    // Puzzle: the goblin halves three weapon kinds. Tightrope (★) builds on Mirror Shard with a -30% off-rope risk!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 88, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Jammer-Zix', alienSlug: 'jammer-zix', hp: 20000, taunt: 'Nice weapon belt! Shame if my sick 80s bassline jammed HALF of it!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 2.3, difficulty: 3,
    rewards: { star1: { coins: 65, weapons: ['tightrope'] }, star2: { weapons: ['fortunes-favor'] }, star3: { coins: 230 } },
  },
  {
    id: '3-3', biome: 'canyon', name: 'Marching Ants', introduces: 'waves',
    // First multi-wave fight! Rally Horn (★, wave opener haymaker) & Tar Pit (★★, Sticky row each wave) arrive right as Waves debut!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 80, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [
      { name: 'Drone-Ant Bip', alienSlug: 'drone-ant-bip', icon: 'delapouite/ant', hp: 9800 },
      { name: 'Trooper-Ant Bop', alienSlug: 'trooper-ant-bop', icon: 'delapouite/ant', hp: 13750 },
      { name: 'Matriarch Vox-Ant', alienSlug: 'matriarch-vox-ant', icon: 'delapouite/ant', hp: 19000, taunt: 'You brain-melted my squad?! Time for a Royal 4-Trait Beatdown!' },
    ],
    challenge: { kind: 'bigHit', n: 60 }, coinMultiplier: 2.4, difficulty: 3,
    rewards: { star1: { coins: 70, weapons: ['rally-horn'] }, star2: { weapons: ['tar-pit'] }, star3: { coins: 150, weapons: ['life-vessel'] } },
  },
  {
    id: '3-4', biome: 'canyon', name: 'Market Day', introduces: 'coin_rush',
    // Breather / recovery node: generous timer, high coin payout! Greedy Chest (★) turns push-your-luck into coins & damage.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [
      { name: 'Hustle-Giggle', alienSlug: 'hustle-giggle', icon: 'caro-asercion/hyena-head', hp: 6720 },
      { name: 'Haggler-Zing', alienSlug: 'haggler-zing', icon: 'caro-asercion/hyena-head', hp: 8580 },
      { name: 'Tycoon Giggle-Dome', alienSlug: 'tycoon-giggle-dome', icon: 'caro-asercion/hyena-head', hp: 10620, taunt: 'EVERYTHING in Ember Canyon has a price—and I’m wearing the tallest crown!' },
    ],
    challenge: { kind: 'timeLeft', n: 25 }, coinMultiplier: 2.6, difficulty: 3,
    rewards: { star1: { coins: 80, weapons: ['greedy-chest'] }, star2: { weapons: ['fortunes-favor'] }, star3: { coins: 170 } },
  },
  {
    id: '3-5', biome: 'canyon', name: 'Dam Breaker', introduces: 'dam_breaker',
    // Puzzle: sturdy canyon wall; score 2 Sets during Shading Surges for ★★★. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ name: 'Dam-Bot Chomp', alienSlug: 'dam-bot-chomp', icon: 'delapouite/beaver', hp: 19110, taunt: 'Built this 4-Trait laser-dam all season! Try punching through my Circles!' }],
    challenge: { kind: 'surgeSets', n: 2 }, coinMultiplier: 2.5, difficulty: 3,
    rewards: {
      star1: { coins: 80, weapons: ['crystal-orb'] },
      star2: { weapons: ['web-weaver'] },
      star3: { coins: 180 },
    },
    recommended: ['Axolotl'],
  },
  {
    id: '3-6', biome: 'canyon', name: 'Fortune\'s Wheel', introduces: 'high_stakes',
    // Puzzle: double-or-nothing stakes with Wicked Imp — Devil's Bargain (★) matches the high-stakes theme!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Gamble-Imp Krax', alienSlug: 'gamble-imp-krax', hp: 73500, taunt: 'Double or nothing, hero! Every hit’s 2×—bring an All-Unique hand!' }],
    challenge: { kind: 'bigHit', n: 90 }, coinMultiplier: 2.6, difficulty: 4,
    rewards: {
      star1: { coins: 80, weapons: ['devils-bargain'] },
      star2: { coins: 130 },
      star3: { coins: 180, weapons: ['echo-stone'] },
    },
  },
  {
    id: '3-7', biome: 'canyon', name: 'Mole Hole', introduces: 'card_removal',
    // Breather showcase: drop Surge so Burrowing Mole + Counter-Parry = 2 clean pressures. Understudy (★) introduces meta belt-copying!
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Tunnel-Bore', alienSlug: 'tunnel-bore', hp: 32240, taunt: 'Dig, dig, zap… POOF! Where’d your favorite board card go?!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 2.7, difficulty: 4,
    rewards: { star1: { coins: 80, weapons: ['understudy'] }, star2: { weapons: ['growth-seed'] }, star3: { coins: 180, weapons: ['flint-spark'] } },
    recommended: ['Corgi'],
  },
  {
    id: '3-8', biome: 'canyon', name: 'Color Me Gone', introduces: 'attr_shift',
    // Drop Surge so Shifting Chameleon + Counter-Parry = 2 clean pressures. Encore Mask (★) powers up multi-evolution belts!
    rules: { attributes: A3, boardSize: 15, timer: 76, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Chroma-Disco', alienSlug: 'chroma-disco', hp: 43680, taunt: 'Now it’s Orange—now it’s PINK! Stay groovy while I scramble your deck!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 2.7, difficulty: 4,
    rewards: { star1: { coins: 90, weapons: ['encore-mask'] }, star2: { weapons: ['chaos-shard'] }, star3: { coins: 280 } },
    recommended: ['Axolotl', 'Sly Fox'],
  },
  {
    id: '3-9', biome: 'canyon', name: 'Sticky Talons', introduces: 'time_steal',
    // Puzzle: every Set costs 5s, so make few, big ones. Ice Block (★) locks 1 slot for a huge +42 Holo thaw + 2s freeze!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Chrono-Crow', alienSlug: 'chrono-crow', hp: 15040, taunt: 'Caw-tick! Every match you make feeds five sweet seconds to my coat!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 2.8, difficulty: 4,
    rewards: { star1: { coins: 90, weapons: ['ice-block'] }, star2: { weapons: ['chrono-shard'] }, star3: { coins: 200, weapons: ['war-drum'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '3-10', biome: 'canyon', name: 'Stampede', introduces: 'inactivity', isBoss: true,
    // World 3 Boss: Counter-Parry + Charging Boar Inactivity = 2 sharp pressures!
    rules: {
      attributes: A3, boardSize: 15, timer: 108, hearts: 8, startingHints: 2, startingGraces: 1,
    },
    foes: [{ enemy: 'DJ Ram-Toaster', alienSlug: 'dj-ram-toaster', hp: 126720, taunt: 'Stand still for 35 seconds and my Turbo-Toaster turns you into cosmic toast!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 3.5, difficulty: 5,
    rewards: { star1: { coins: 130, weapons: ['pinata'] }, star2: { weapons: ['mending-charm'] }, star3: { coins: 300, weapons: ['second-chance'] } },
    recommended: ['Sly Fox', 'Axolotl'],
  },

  // ════════════════════ 4 · FROZEN PEAKS — surge stacking, stacked builds & peak gambles ════════════════════
  {
    id: '4-1', biome: 'peaks', name: 'Ride the Wave', introduces: 'surge_stack',
    // Puzzle: stack elevated bases, Synergy hooks, and Evolutions with the surge's +12 & ×1.8. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ name: 'Wave-Surfer Vex', alienSlug: 'wave-surfer-vex', icon: 'delapouite/rabbit', hp: 82400, taunt: 'Catch my 4-Trait Shading wave! Bet your deck can’t surf a 40+ multiplier hit!' }],
    challenge: { kind: 'bigHit', n: 40 }, coinMultiplier: 3.2, difficulty: 4,
    rewards: { star1: { coins: 120, weapons: ['understudy'] }, star2: { weapons: ['fortune-token'] }, star3: { coins: 260, weapons: ['encore-mask'] } },
    recommended: ['Axolotl'],
  },
  {
    id: '4-2', biome: 'peaks', name: 'Buzzing', introduces: 'fast_timer',
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 82, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Hyper-Buzz', alienSlug: 'hyper-buzz', hp: 67310, taunt: 'Bzzz-FAST! Clock’s overclocked +20%—keep up with my Mirror echoes!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 3.4, difficulty: 4,
    rewards: { star1: { coins: 130, weapons: ['mirror-shard'] }, star2: { weapons: ['time-drop'] }, star3: { coins: 280, weapons: ['echo-stone'] } },
    recommended: ['Sly Fox', 'Emperor Penguin'],
  },
  {
    id: '4-3', biome: 'peaks', name: 'Circling', introduces: 'regen',
    // Breather / recovery node: generous timer (105s), lighter HP, high coins; 4 explosions for ★★★.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Orbit-Vulture', alienSlug: 'orbit-vulture', hp: 72800, taunt: 'I can circle forever… sipping points from your score every ten ticks!' }],
    challenge: { kind: 'explosions', n: 4 }, coinMultiplier: 3.6, difficulty: 4,
    rewards: { star1: { coins: 135, weapons: ['bounty-poster'] }, star2: { weapons: ['fortunes-favor'] }, star3: { coins: 390 } },
  },
  {
    id: '4-4', biome: 'peaks', name: 'Glass Cannon', introduces: 'double_damage',
    // Stinging Scorpion (2× pts); Glass Sword (★) debuts right on "Glass Cannon"!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Sting-Lotus', alienSlug: 'sting-lotus', hp: 193200, taunt: 'One psychic sting is ×2 damage—can your feeble brain handle All-Unique?' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 3.6, difficulty: 5,
    rewards: { star1: { coins: 140, weapons: ['glass-sword', 'odd-one-out'] }, star2: { weapons: ['life-vessel'] }, star3: { coins: 300, weapons: ['clarity-lens'] } },
    recommended: ['Orange Tabby'],
  },
  {
    id: '4-5', biome: 'peaks', name: 'Cold Justice', introduces: 'invalid_punish',
    // Punishing Ermine punishes every mistake; Hot Potato (★) matches the razor-accuracy theme!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Magistrate Frost-Mind', alienSlug: 'magistrate-frost-mind', hp: 89100, taunt: 'Order in the Peaks! Every invalid match costs TWO cards—no appeals!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 3.7, difficulty: 5,
    rewards: { star1: { coins: 145, weapons: ['hot-potato'] }, star2: { weapons: ['second-chance'] }, star3: { coins: 310, weapons: ['chrono-shard'] } },
    recommended: ['Emperor Penguin', 'Axolotl'],
  },
  {
    id: '4-6', biome: 'peaks', name: 'Tick Tock', introduces: 'countdown',
    // Drop Surge & redundant timeBombs so Ticking Viper's countdown + Counter-Parry = 2 clean pressures!
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 10, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Viper-Clock', alienSlug: 'viper-clock', hp: 88605, taunt: 'Tick… tock… hisss! Clear my 15s countdown Circle before your heart pops!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 3.8, difficulty: 5,
    rewards: { star1: { coins: 150, weapons: ['rust'] }, star2: { weapons: ['field-stone'] }, star3: { coins: 320, weapons: ['crystal-orb'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '4-7', biome: 'peaks', name: 'Wild Goose Chase', introduces: 'shuffle',
    // Breather / recovery node: drop Surge, generous 110s timer, lighter HP!
    rules: { attributes: A3, boardSize: 15, timer: 88, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Honk-Vortex', alienSlug: 'honk-vortex', hp: 76440, taunt: 'HONK-ZAP! Loved that match you spotted? Oops—I shuffled the WHOLE board!' }],
    challenge: { kind: 'streak', n: 6 }, coinMultiplier: 4.0, difficulty: 5,
    rewards: { star1: { coins: 155, weapons: ['tar-pit'] }, star2: { weapons: ['growth-seed'] }, star3: { coins: 330, weapons: ['pinata'] } },
  },
  {
    id: '4-8', biome: 'peaks', name: 'Polar Night', introduces: 'polar',
    // Polar Guardian (2× pts); Long Fuse (★) introduces the high-wire hot-window chicken gamble!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 80, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Cryo-Cortex', alienSlug: 'cryo-cortex', hp: 147560, taunt: 'Absolute zero keeps my 400-IQ dome chill—lasers bounce, hits deal 2×!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 4, difficulty: 5,
    rewards: { star1: { coins: 160, weapons: ['long-fuse'] }, star2: { weapons: ['pinata'] }, star3: { coins: 340, weapons: ['connector'] } },
    recommended: ['Axolotl', 'Panda'],
  },
  {
    id: '4-9', biome: 'peaks', name: 'The Glare', introduces: 'one_eyed',
    // Drop Surge & redundant timeBombs; One-Eyed Terror's Gaze Drain + Counter-Parry = 2 pressures (manual hints open!).
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 7, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Oracle Cyclo-Vox', alienSlug: 'oracle-cyclo-vox', hp: 52500, taunt: 'Meet my THIRD eye—if you dare! Every 16 seconds I stare down a card!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 4.1, difficulty: 5,
    rewards: { star1: { coins: 165, weapons: ['ice-block'] }, star2: { weapons: ['magnet'] }, star3: { coins: 350, weapons: ['chaos-shard'] } },
    recommended: ['Axolotl', 'Emperor Penguin'],
  },
  {
    id: '4-10', biome: 'peaks', name: 'Fang Gully', introduces: 'feral',
    // Drop Surge & redundant snares so Feral Fangs + Counter-Parry = 2 pressures! Decoy (★) is the capstone Campaign unlock!
    rules: { attributes: A3, boardSize: 18, timer: 84, hearts: 8, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Fang-Dominion', alienSlug: 'fang-dominion', hp: 181040, taunt: 'Duds, triple-armor, and vanishing cards—pick your frostbite!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 4.2, difficulty: 5,
    rewards: { star1: { coins: 170, weapons: ['decoy'] }, star2: { weapons: ['fortune-token'] }, star3: { coins: 360, weapons: ['snowball'] } },
    recommended: ['Corgi'],
  },
  {
    id: '4-11', biome: 'peaks', name: 'Dragon\'s Roost', introduces: 'dragon', isBoss: true,
    // World 4 Boss: Focused Ancient Dragon (2 Dragon Scales + 1.35× clock + Dragonfire Surge) + Rainbow Counter-Parry!
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 18, timer: 150, hearts: 7, startingHints: 5, startingGraces: 2,
    },
    foes: [{ enemy: 'Arch-Psychic Draconis', alienSlug: 'arch-psychic-draconis', hp: 410400, taunt: 'My Cryo-Cortex calculated a billion hands before these peaks froze! Show me All-Unique!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 6, difficulty: 5,
    rewards: { star1: { coins: 300, weapons: ['magnet'] }, star2: { weapons: ['second-chance'] }, star3: { coins: 900, weapons: ['prismatic-ray'] } },
    recommended: ['Emperor Penguin', 'Axolotl'],
  },

  // ════════════════════ 5 · STARFALL SUMMIT — crisp 2-pressure gauntlet + 3-head final boss ════════════════════
  {
    id: '5-1', biome: 'summit', name: 'Drowned Gear', introduces: 'kraken',
    // Kraken Tentacle Lock + Counter-Parry = 2 sharp pressures (zero blanket -50% negation!).
    rules: {
      attributes: A3, boardSize: 15, timer: 84, hearts: 11, startingHints: 3, startingGraces: 2,
    },
    foes: [{ enemy: 'Admiral Tentacortex', alienSlug: 'admiral-tentacortex', hp: 130500, taunt: 'My cosmic tentacles lock your favorite weapon! Snap the marked card for ×1.5!' }],
    challenge: { kind: 'evolutions', n: 3 }, coinMultiplier: 6, difficulty: 5,
    rewards: { star1: { coins: 300, weapons: ['snowball'] }, star2: { weapons: ['clarity-lens'] }, star3: { coins: 900, weapons: ['blast-powder'] } },
    recommended: ['Emperor Penguin', 'Corgi'],
  },
  {
    id: '5-2', biome: 'summit', name: 'The Devourer', introduces: 'world_eater',
    // Breather valley: World Eater (25s Heavy Slam −2♥) + Void Rift Counter-Parry = 2 pressures (no extra Time Bombs).
    rules: {
      attributes: A3, boardSize: 18, timer: 80, hearts: 10, startingHints: 3, startingGraces: 2,
    },
    foes: [{ enemy: 'Void-Maw Omega', alienSlug: 'void-maw-omega', hp: 68425, taunt: 'Chomp-chomp! Every card you play, my pocket black-hole swallows TWO!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 6.5, difficulty: 5,
    rewards: { star1: { coins: 320, weapons: ['wild-card'] }, star2: { weapons: ['life-vessel', 'twin-seed'] }, star3: { coins: 950, weapons: ['growth-seed'] } },
    recommended: ['Corgi'],
  },
  {
    id: '5-3', biome: 'summit', name: 'Last Light', introduces: 'no_mercy',
    // Shading Surge + Counter-Parry = 2 pressures; native Adventure timeLeft challenge!
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 88, hearts: 5, startingGraces: 4,
    },
    foes: [{ enemy: 'Chrono-Reaper Nyx', alienSlug: 'chrono-reaper-nyx', hp: 322000, taunt: 'No hints! Halved Graces! Everyone runs out of time aboard the Noggin!' }],
    challenge: { kind: 'timeLeft', n: 15 }, coinMultiplier: 7, difficulty: 5,
    rewards: { star1: { coins: 340, weapons: ['twin-seed', 'decoy'] }, star2: { weapons: ['mending-charm', 'fog-lantern'] }, star3: { coins: 1000, weapons: ['prismatic-ray'] } },
    recommended: ['Orange Tabby', 'Emperor Penguin'],
  },
  {
    id: '5-4', biome: 'summit', name: 'Needle Ridge', introduces: 'porcupine',
    // Counter-Parry + Merciless Porcupine (Heavy Slam −2♥) = 2 sharp pressures.
    rules: {
      attributes: A3, boardSize: 15, timer: 88, hearts: 11, startingHints: 3, startingGraces: 4,
    },
    foes: [{ enemy: 'Viceroy Quill-Star', alienSlug: 'viceroy-quill-star', hp: 432900, taunt: 'One wrong move is all I need! Only perfection boards the Throne-Deck!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 7.5, difficulty: 5,
    rewards: { star1: { coins: 360, weapons: ['collectors-album', 'long-fuse'] }, star2: { weapons: ['flint-spark'] }, star3: { coins: 1100, weapons: ['hot-potato'] } },
    recommended: ['Emperor Penguin', 'Axolotl'],
  },
  {
    id: '5-5', forkOf: '5-4', biome: 'summit', name: 'Starfall', introduces: 'final_boss', isBoss: true, finaleBossSlug: 'all-the-brains',
    // World 5 Three-Way Forked Finale — Center Crown Peak: Supreme Mastermind **All the Brains** (`all-the-brains`).
    // Unlocks simultaneously with `5-5B` (Nebula Tri-Hydra) and `5-5C` (Chrono-Architect Zero) on clearing `5-4`!
    // 946K pre-LONG_ROUNDS HP -> 1,182,500 scaled; 144s -> 180s scaled clock.
    // Finale bosses are the only stages allowed 3 external pressures (Surge + Counter-Parry + Finale Overlord mechanics).
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 144, hearts: 14, startingHints: 5, startingGraces: 3,
    },
    foes: [
      {
        enemy: 'All the Brains',
        alienSlug: 'all-the-brains',
        name: 'All the Brains',
        hp: 946000,
        dimensions: FINALE_BOSS_DIMENSIONS['all-the-brains'],
        parry: FINALE_BOSS_PARRIES['all-the-brains'],
        taunt: FINALE_BOSS_PROFILES['all-the-brains'].taunt,
      },
    ],
    challenge: { kind: 'bigHit', n: 20 }, coinMultiplier: 8, difficulty: 5,
    rewards: { star1: { coins: 400, weapons: ['glass-sword', 'rust'] }, star2: { weapons: ['ice-block', 'decoy'] }, star3: { coins: 1500, weapons: ['catalyst-prism'] } },
    recommended: ['Emperor Penguin', 'Orange Tabby', 'Sly Fox'],
  },
  {
    id: '5-5B', forkOf: '5-4', biome: 'summit', name: 'Nebula Vortex', introduces: 'final_boss_hydra', isBoss: true, finaleBossSlug: 'nebula-tri-hydra',
    // World 5 Three-Way Forked Finale — Left Peak: 3-Head Galaxy Vortex **Nebula Tri-Hydra** (`nebula-tri-hydra`).
    // 169K + 259K + 518K = 946K pre-LONG_ROUNDS HP -> 1,182,500 scaled; 144s -> 180s scaled clock.
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 144, hearts: 14, startingHints: 5, startingGraces: 3,
    },
    foes: [
      {
        enemy: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        hydraPhase: 1,
        name: 'Nebula Tri-Hydra',
        hp: 169000,
        dimensions: HYDRA_HEAD_DIMENSIONS[1],
        taunt: 'Head I (Blue Cortex) rises — shifting traits and ticking cosmic countdowns!',
      },
      {
        enemy: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        hydraPhase: 2,
        name: 'Nebula Tri-Hydra',
        hp: 259000,
        dimensions: HYDRA_HEAD_DIMENSIONS[2],
        parry: {
          attackName: 'Hydra Snap',
          icon: 'lorc/hydra',
          counter: { kind: 'diff_number' },
          cooldownMs: 9500,
          windupMs: 12000,
          perfectWindowMs: 2800,
          penalty: 'time',
          penaltyAmount: 4,
        },
        taunt: 'Head II (Pink Cortex) strikes — Nebula Bombs and rapid 1-2-3 parries!',
      },
      {
        enemy: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        hydraPhase: 3,
        name: 'Nebula Tri-Hydra',
        hp: 518000,
        dimensions: HYDRA_HEAD_DIMENSIONS[3],
        parry: FINALE_BOSS_PARRIES['nebula-tri-hydra'],
        taunt: FINALE_BOSS_PROFILES['nebula-tri-hydra'].taunt,
      },
    ],
    challenge: { kind: 'bigHit', n: 20 }, coinMultiplier: 8, difficulty: 5,
    rewards: { star1: { coins: 400 }, star2: { coins: 600 }, star3: { coins: 1500 } },
    recommended: ['Corgi', 'Panda', 'Emperor Penguin'],
  },
  {
    id: '5-5C', forkOf: '5-4', biome: 'summit', name: 'Chrono Spire', introduces: 'final_boss_chrono', isBoss: true, finaleBossSlug: 'chrono-architect-zero',
    // World 5 Three-Way Forked Finale — Right Peak: Temporal Pendulum Titan **Chrono-Architect Zero** (`chrono-architect-zero`).
    // 946K pre-LONG_ROUNDS HP -> 1,182,500 scaled; 144s -> 180s scaled clock.
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 144, hearts: 14, startingHints: 5, startingGraces: 3,
    },
    foes: [
      {
        enemy: 'Chrono-Architect Zero',
        alienSlug: 'chrono-architect-zero',
        name: 'Chrono-Architect Zero',
        hp: 946000,
        dimensions: FINALE_BOSS_DIMENSIONS['chrono-architect-zero'],
        parry: FINALE_BOSS_PARRIES['chrono-architect-zero'],
        taunt: FINALE_BOSS_PROFILES['chrono-architect-zero'].taunt,
      },
    ],
    challenge: { kind: 'bigHit', n: 20 }, coinMultiplier: 8, difficulty: 5,
    rewards: { star1: { coins: 400 }, star2: { coins: 600 }, star3: { coins: 1500 } },
    recommended: ['Sly Fox', 'Axolotl', 'March Hare'],
  },
];

// ════════════════════ SIDE BRANCHES — fighter trials & elites ════════════════════
// Secret until they open: Practice & Fighter Trials open on clearing their parent
// (plus owning the trial fighter); Elite side branches open on clearing their
// parent AND completing at least 1 Optional Challenge star on it (`BRANCH_STAR_REQUIREMENT`).
export const BRANCH_STAR_REQUIREMENT = 1;

const BRANCHES: LevelInput[] = [
  // World 1
  {
    id: '1-5F', branchOf: '1-6', biome: 'meadow', name: 'Fox Den', introduces: 'fighter_fire',
    // Fighter trial: chain Matches inside 6 s. Branches off 1-6 so Parry is already introduced before Stalking Wolf!
    rules: { attributes: A3, boardSize: 12, moves: 12, hearts: 3 },
    foes: [{ enemy: 'Pounce-Bloop', alienSlug: 'pounce-bloop', hp: 2940, taunt: 'Don’t stall, fuzzy! My garden-gnome radar counts down fast!' }],
    challenge: { kind: 'comboReach', n: 2 }, coinMultiplier: 1.4, difficulty: 2,
    rewards: { star1: { coins: 30 }, star2: { weapons: ['snowball'] }, star3: { coins: 70, weapons: ['rainbow-charm'] } },
    recommended: ['Sly Fox'],
  },
  // World 2
  {
    id: '2-5C', branchOf: '2-5', biome: 'woods', name: 'Corgi\'s Yard', introduces: 'fighter_growth',
    // Fighter trial: every bonus card Corgi fetches is another bonus card. Field Stone (★★) widens the yard.
    rules: { attributes: A3, timer: 68, hearts: 3, startingHints: 1 },
    foes: [{ name: 'Napper-Tug', alienSlug: 'napper-tug', icon: 'delapouite/tapir', hp: 4872, taunt: 'Fetch bonus cards? In this cosmic humidity? Good luck!' }],
    challenge: { kind: 'bonusCards', n: 8 }, coinMultiplier: 2, difficulty: 3,
    rewards: { star1: { coins: 50, weapons: ['wild-card'] }, star2: { weapons: ['field-stone'] }, star3: { coins: 110, weapons: ['growth-seed'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-8B', branchOf: '2-8', biome: 'woods', name: 'Panda\'s Grove', introduces: 'fighter_grace',
    // Fighter trial: miss on purpose, stack grudges, release one massive Set. Mending Charm (★★) keeps you standing.
    rules: { attributes: A3, timer: 68, hearts: 4, startingHints: 1, startingGraces: 1 },
    foes: [{ name: 'Ram-Grudge', alienSlug: 'ram-grudge', icon: 'caro-asercion/boar', hp: 4640, taunt: 'Go on, Panda! Miss a match on purpose—I dare ya!' }],
    challenge: { kind: 'bigHit', n: 18 }, coinMultiplier: 2.1, difficulty: 3,
    rewards: { star1: { coins: 55, weapons: ['second-chance'] }, star2: { weapons: ['mending-charm'] }, star3: { coins: 120, weapons: ['fortune-token'] } },
    recommended: ['Panda'],
  },
  {
    id: '2-9P', branchOf: '2-9', biome: 'woods', name: 'Ice Floe', introduces: 'fighter_foresight',
    // Fighter trial: the hawk races the clock; every Rainbow freezes it. Time Drop (★★) buys more hunting time.
    rules: { attributes: A3, timer: 74, hearts: 3, startingHints: 1, startingGraces: 1 },
    foes: [{ enemy: 'Chrono-Swoop', alienSlug: 'chrono-swoop', hp: 6050, taunt: 'Clock’s ticking 35% faster! Freeze it with Rainbows if you can catch me!' }],
    challenge: { kind: 'rainbows', n: 4 }, coinMultiplier: 2.2, difficulty: 3,
    rewards: { star1: { coins: 55, weapons: ['rainbow-charm'] }, star2: { weapons: ['time-drop'] }, star3: { coins: 120, weapons: ['bounty-poster'] } },
    recommended: ['Emperor Penguin'],
  },
  // World 3
  {
    id: '3-3E', branchOf: '3-3', biome: 'canyon', name: 'The Ant Hill', introduces: 'bomb_swarm',
    // Drop Surge so Swarming Ants + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 13, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Detonator Swarm-Pods', alienSlug: 'detonator-swarm-pods', hp: 134750, taunt: 'Tick! Tick! Tick! Fire bounces off us—defuse ALL our countdown pods!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 4, difficulty: 5,
    rewards: { star1: { coins: 150, weapons: ['greedy-chest'] }, star2: { weapons: ['rally-horn'] }, star3: { coins: 400, weapons: ['tar-pit'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '3-3E2', branchOf: '3-3E', biome: 'canyon', name: 'Viper Pit', introduces: 'cobra',
    // Chained elite: snares + Venomous Cobra (any-parry Stalker) = 2 pressures; defuse 4 traps.
    rules: { attributes: A3, boardSize: 15, timer: 92, hearts: 8, startingHints: 2, startingGraces: 1, hazards: { snares: { every: 5 } } },
    foes: [{ enemy: 'Fang-Circuit', alienSlug: 'fang-circuit', hp: 145000, taunt: 'Every card a circuit! Every circuit a ticking fuse—hiss-zap!' }],
    challenge: { kind: 'defuseTraps', n: 4 }, coinMultiplier: 4.4, difficulty: 5,
    rewards: { star1: { coins: 170, weapons: ['twin-seed'] }, star2: { weapons: ['blast-powder'] }, star3: { coins: 420, weapons: ['connector'] } },
    recommended: ['Emperor Penguin', 'Panda'],
  },
  {
    id: '3-5P', branchOf: '3-5', biome: 'canyon', name: 'Axolotl\'s Lagoon', introduces: 'fighter_oracle',
    // Fighter trial: the crab douses fire builds; Axolotl does not need any. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 80, hearts: 3, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Hydro-Pinch', alienSlug: 'hydro-pinch', hp: 32118, taunt: 'Bring fire! I dare ya! My splash-dome douses flames in a snap!' }],
    challenge: { kind: 'timeLeft', n: 18 }, coinMultiplier: 3, difficulty: 4,
    rewards: { star1: { coins: 100, weapons: ['echo-stone'] }, star2: { weapons: ['crystal-orb'] }, star3: { coins: 220, weapons: ['time-drop'] } },
    recommended: ['Axolotl'],
  },
  {
    id: '3-8E', branchOf: '3-8', biome: 'canyon', name: 'The Deep', introduces: 'deep_dark',
    // Drop Surge so Nightmare Squid + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 86, hearts: 4, startingHints: 2, startingGraces: 1 },
    foes: [{ enemy: 'Ink-Nebula', alienSlug: 'ink-nebula', hp: 130900, taunt: 'Down in my space-ink cloud, cards flip dark and shuffle on beat!' }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 4.2, difficulty: 5,
    rewards: { star1: { coins: 160, weapons: ['fog-lantern'] }, star2: { weapons: ['catalyst-prism'] }, star3: { coins: 400, weapons: ['amplifier-coil'] } },
    recommended: ['Corgi', 'Axolotl'],
  },
  // World 4
  {
    id: '4-2E', branchOf: '4-2', biome: 'peaks', name: 'Bear Country', introduces: 'instant_death',
    // Drop Surge; Raging Bear Heavy Slam (−2♥) + Counter-Parry = 2 pressures!
    rules: { attributes: A3, boardSize: 15, moves: 14, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Slam-Cortex', alienSlug: 'slam-cortex', hp: 191600, taunt: 'NEVER skip brain day! Pause 30 seconds and feel my 2× Gravity Slam!' }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 5, difficulty: 5,
    rewards: { star1: { coins: 200, weapons: ['devils-bargain'] }, star2: { weapons: ['mirror-shard'] }, star3: { coins: 600, weapons: ['war-drum'] } },
    recommended: ['Sly Fox', 'Orange Tabby'],
  },
  {
    id: '4-2E2', branchOf: '4-2E', biome: 'peaks', name: 'Claw Ridge', introduces: 'savage',
    // Chained elite: drop Surge; Counter-Parry + Time Bombs = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 140, hearts: 8, startingHints: 3, startingGraces: 2, hazards: { timeBombs: { every: 12, seconds: 16 } } },
    foes: [{ enemy: 'Razor-Pulse', alienSlug: 'razor-pulse', hp: 61180, taunt: 'Faster! FASTER! My 50% turbo-clock & Orange claws shred slow hands!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 5.5, difficulty: 5,
    rewards: { star1: { coins: 230, weapons: ['collectors-album', 'tightrope'] }, star2: { coins: 480, weapons: ['odd-one-out'] }, star3: { coins: 700, weapons: ['greedy-chest'] } },
    recommended: ['Sly Fox'],
  },
  {
    id: '4-5E', branchOf: '4-5', biome: 'peaks', name: 'Sentinel Ruins', introduces: 'double_armor',
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Monolith-Brain', alienSlug: 'monolith-brain', hp: 106950, taunt: 'Two triple-armored shields! Zero weaknesses! Up-Up-Down-Down-SLAM!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 5, difficulty: 5,
    rewards: { star1: { coins: 200, weapons: ['hot-potato', 'wild-card'] }, star2: { weapons: ['glass-sword'] }, star3: { coins: 600, weapons: ['tar-pit'] } },
    recommended: ['Panda', 'Sly Fox'],
  },
  {
    id: '4-7E', branchOf: '4-7', biome: 'peaks', name: 'Hoarder\'s Den', introduces: 'elite',
    // Drop Surge so Hoarding Beaver + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 84, hearts: 4, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Vault-Beav', alienSlug: 'vault-beav', hp: 228575, taunt: 'Mine! Mine! Also mine! Every 18 seconds another card enters MY vault!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 5.2, difficulty: 5,
    rewards: { star1: { coins: 210, weapons: ['tightrope'] }, star2: { weapons: ['rust'] }, star3: { coins: 620, weapons: ['understudy'] } },
    recommended: ['Corgi'],
  },
  {
    id: '4-7E2', branchOf: '4-7E', biome: 'peaks', name: 'Ink Grotto', introduces: 'abyss',
    // Chained elite: drop Surge & redundant snares so Abyssal Octopus + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 94, hearts: 15, startingHints: 3, startingGraces: 2 },
    foes: [{ enemy: 'Octo-Oracle', alienSlug: 'octo-oracle', hp: 118560, taunt: 'Eight psychic arms! Zero light! Shuffle, countdown, and ENCORE!' }],
    challenge: { kind: 'enemy' }, coinMultiplier: 5.8, difficulty: 5,
    rewards: { star1: { coins: 240, weapons: ['long-fuse', 'encore-mask'] }, star2: { weapons: ['flint-spark', 'web-weaver'] }, star3: { coins: 720, weapons: ['amplifier-coil', 'connector'] } },
    recommended: ['Corgi', 'Axolotl'],
  },
];

/**
 * From World 2 on, rounds scale gently (`1.25×` foe HP and `1.25×` timer)
 * instead of `2×`, keeping World 2–5 mobile fights crisp at 75–110s (bosses 160–180s).
 */
export const LONG_ROUNDS = { fromWorldAfter: 'meadow' as const, foeHp: 1.25, timer: 1.25 } as const;

const withRoundLength = (l: LevelInput): LevelInput =>
  l.biome === LONG_ROUNDS.fromWorldAfter
    ? l
    : {
        ...l,
        foes: l.foes.map(f => ({ ...f, hp: Math.round(f.hp * LONG_ROUNDS.foeHp) })),
        rules: { ...l.rules, ...(l.rules.timer ? { timer: Math.round(l.rules.timer * LONG_ROUNDS.timer) } : {}) },
      };

// ════════════════════ PRACTICE — nothing to win, nothing to lose ════════════════════
// Secret paths like the branches above, but not part of the campaign: no stars
// and nothing banked, so they stay out of LEVELS (star totals, bots, bounties).
const NOTHING: LevelInput['rewards'] = { star1: { coins: 0 }, star2: { coins: 0 }, star3: { coins: 0 } };

const PRACTICE: LevelInput[] = [
  {
    id: '1-4D', branchOf: '1-4', opensAt: 1, biome: 'meadow', name: 'The Back Field', introduces: 'practice',
    // The surprise behind 1-4: a dummy that cannot be knocked out, with no clock and no move limit.
    // Defaults to 2 features / 9 cards matching 1-4; `resolvePracticeLevel` upgrades to 3 features / 12 cards once 1-5 is cleared.
    rules: { attributes: A2, boardSize: 9, hearts: 3, sandbox: true, startingHints: 3, startingGraces: 2, extraEvolutionDurationMs: 4000 },
    foes: [{ name: 'Cardboard UFO Dummy', alienSlug: 'cardboard-ufo-dummy', icon: 'lorc/target-dummy', hp: 100, taunt: '…*wobbles on a broomstick and squeaks like a rubber toy*…' }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 1, difficulty: 1,
    rewards: NOTHING,
  },
];

const withDimensions = (l: LevelInput): LevelInput => {
  if (l.rules.sandbox) return l;
  const dimensions = l.rules.dimensions ?? LEVEL_DIMENSIONS[l.id];
  if (!dimensions) return l;
  const reaches4D =
    canReach4D(dimensions, Boolean(l.rules.shadingSurge)) ||
    l.foes.some(f => Boolean(f.dimensions && canReach4D(f.dimensions, Boolean(l.rules.shadingSurge))));
  const minBoard = reaches4D ? 15 : l.rules.attributes.length >= 3 ? 12 : 9;
  const boardSize = Math.max(minBoard, l.rules.boardSize ?? minBoard);
  return {
    ...l,
    rules: {
      ...l.rules,
      boardSize,
      dimensions,
    },
  };
};

const build = (levels: LevelInput[]): LevelDef[] =>
  levels.map(withRoundLength).map(withDimensions).map(normalizeLevel);

/** The campaign: every level that earns stars (the main path and its side branches). */
export const LEVELS: LevelDef[] = build([...RAW_LEVELS, ...BRANCHES]);

/** Practice fights: on the map, but outside the campaign. */
export const PRACTICE_LEVELS: LevelDef[] = build(PRACTICE);

const EVERY_LEVEL: LevelDef[] = [...LEVELS, ...PRACTICE_LEVELS];

/** The main path, in order (side branches excluded). */
export const MAIN_LEVELS: LevelDef[] = LEVELS.filter(l => !l.branchOf);

/** Every secret side path: campaign branches and practice levels. */
export const SIDE_PATHS: LevelDef[] = EVERY_LEVEL.filter(l => l.branchOf);

/** Side paths hanging directly off this level (a main level or another branch). */
export const branchesOf = (levelId: string): LevelDef[] => SIDE_PATHS.filter(l => l.branchOf === levelId);

/** Challenge stars on its parent that open an Elite side path (0 for practice & fighter trials, which open on clear). */
export const branchStars = (level: LevelDef): number => {
  if (level.rules.sandbox || FIGHTER_TRIAL_OWNER[level.id]) return 0;
  return level.opensAt ?? BRANCH_STAR_REQUIREMENT;
};

/** Fighter required to unlock each Fighter Trial side branch (prevents teaching an unrescued fighter). */
const FIGHTER_TRIAL_OWNER: Readonly<Record<string, CharacterName>> = {
  '1-5F': 'Sly Fox',
  '2-5C': 'Corgi',
  '2-8B': 'Panda',
  '2-9P': 'Emperor Penguin',
  '3-5P': 'Axolotl',
};

/** Fighter required to open this Fighter Trial side branch, or undefined for non-trial levels. */
export const trialFighterOwner = (level: LevelDef): CharacterName | undefined =>
  FIGHTER_TRIAL_OWNER[level.id];

/** True when a save has cleared `levelId` (via `clearedLevels` or legacy `stars >= 1`). */
const hasClearedParent = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>,
  levelId: string
): boolean => Boolean(save.clearedLevels?.includes(levelId) || (save.stars[levelId] ?? 0) >= 1);

/** A side path the player has not opened yet: it is not on the map, and nothing should name it. */
export const isPathHidden = (
  level: LevelDef,
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'unlockedFighters' | 'clearedLevels'>>
): boolean => {
  if (!level.branchOf) return false;
  if (!hasClearedParent(save, level.branchOf)) return true;
  const needStars = branchStars(level);
  if (needStars > 0 && (save.stars[level.branchOf] ?? 0) < needStars) return true;
  const requiredFighter = FIGHTER_TRIAL_OWNER[level.id];
  if (requiredFighter && save.unlockedFighters && !save.unlockedFighters.includes(requiredFighter)) {
    return true;
  }
  return false;
};

export const getLevel = (id: string): LevelDef => {
  const l = EVERY_LEVEL.find(x => x.id === id);
  if (!l) throw new Error(`Unknown level ${id}`);
  return l;
};

/** Default canonical Story Finale Overlord headlining the Center Crown Peak (`5-5 Starfall`). */
export const DEFAULT_FINALE_BOSS_SLUG: FinaleBossSlug = 'all-the-brains';

/** All three Mothership Throne-Deck Finale Overlords at the forked summit of World 5. */
export const ADVENTURE_FINALE_BOSS_SLUGS: readonly FinaleBossSlug[] = FINALE_BOSS_SLUGS;

/** Canonical forked World 5 Finale Boss level IDs (Center `5-5`, Left `5-5B`, Right `5-5C`). */
export const FINALE_LEVEL_IDS = ['5-5', '5-5B', '5-5C'] as const;
export type FinaleLevelId = (typeof FINALE_LEVEL_IDS)[number];

/** 1:1 mapping from Finale Overlord slug to its dedicated forked Adventure Map node ID. */
export const FINALE_LEVEL_ID_BY_SLUG: Readonly<Record<FinaleBossSlug, FinaleLevelId>> = {
  'all-the-brains': '5-5',
  'nebula-tri-hydra': '5-5B',
  'chrono-architect-zero': '5-5C',
};

/** 1:1 mapping from forked World 5 Finale node ID to its canonical Overlord slug. */
export const FINALE_SLUG_BY_LEVEL_ID: Readonly<Record<FinaleLevelId, FinaleBossSlug>> = {
  '5-5': 'all-the-brains',
  '5-5B': 'nebula-tri-hydra',
  '5-5C': 'chrono-architect-zero',
};

/** True when `id` is one of the 3 forked World 5 Finale Overlord nodes (`5-5`, `5-5B`, `5-5C`). */
export const isFinaleLevelId = (id: string): id is FinaleLevelId =>
  id === '5-5' || id === '5-5B' || id === '5-5C';

/** True when `level` is one of the 3 forked World 5 Finale Overlord stages. */
export const isFinaleLevel = (level: Pick<LevelDef, 'id' | 'finaleBossSlug'>): boolean =>
  isFinaleLevelId(level.id) || Boolean(level.finaleBossSlug);

/** Convenience accessor returning the dedicated forked `LevelDef` (`5-5`, `5-5B`, or `5-5C`) for any Finale Overlord. */
export const getFinaleBossLevel = (bossSlug: FinaleBossSlug = DEFAULT_FINALE_BOSS_SLUG): LevelDef =>
  getLevel(FINALE_LEVEL_ID_BY_SLUG[bossSlug]);

/**
 * Resolve any Finale Overlord slug to its canonical forked Adventure `LevelDef`
 * (`5-5` All the Brains, `5-5B` Nebula Tri-Hydra, `5-5C` Chrono-Architect Zero).
 */
export const resolveAdventureFinaleLevel = (
  baseLevel: LevelDef,
  bossSlug: FinaleBossSlug = DEFAULT_FINALE_BOSS_SLUG
): LevelDef => (isFinaleLevel(baseLevel) ? getFinaleBossLevel(bossSlug) : baseLevel);

/** The main-path level a branch (or a branch of a branch) ultimately hangs off; a main level is its own root. */
export const branchRoot = (level: LevelDef): LevelDef => {
  let at = level;
  for (let guard = 0; at.branchOf && guard < 16; guard++) {
    const parent = EVERY_LEVEL.find(x => x.id === at.branchOf);
    if (!parent) break;
    at = parent;
  }
  return at;
};

/** Position on the main path: a branch sits at its root main level's position. */
/** By id, so a tweaked copy of a level (bots scaling HP, a training dummy) sits where the original does. */
export const mainIndexOf = (level: LevelDef): number => {
  const root = branchRoot(level);
  return MAIN_LEVELS.findIndex(l => l.id === root.id);
};

// ─── Simultaneous External Pressure Budget Audit Helper ──────────────

/** Maximum simultaneous external fight pressures allowed outside the 5-5 finale. */
export const MAX_EXTERNAL_PRESSURES = 2;

/** Foes whose kit actively mutates/disrupts the board or ticks periodic hazards/slams. */
export const ACTIVE_BOARD_DISRUPTION_ENEMIES: ReadonlySet<string> = new Set([
  // Canonical Alien Invasion names
  'Junk-Worm',
  'Hoot-Beam',
  'Dr. Web-Plunger',
  'Pounce-Bloop',
  'Tunnel-Bore',
  'Chroma-Disco',
  'DJ Ram-Toaster',
  'Detonator Swarm-Pods',
  'Fang-Circuit',
  'Ink-Nebula',
  'Viper-Clock',
  'Honk-Vortex',
  'Oracle Cyclo-Vox',
  'Fang-Dominion',
  'Slam-Cortex',
  'Vault-Beav',
  'Octo-Oracle',
  'Admiral Tentacortex',
  'Void-Maw Omega',
  'Viceroy Quill-Star',
  'All the Brains',
  'Nebula Tri-Hydra',
  'Nebula Tri-Hydra#1',
  'Nebula Tri-Hydra#2',
  'Nebula Tri-Hydra#3',
  'Chrono-Architect Zero',
  // Legacy animal aliases retained for backward-compatible tests/saves
  'Junk Rat',
  'Night Owl',
  'Trap Weaver',
  'Stalking Wolf',
  'Burrowing Mole',
  'Shifting Chameleon',
  'Charging Boar',
  'Swarming Ants',
  'Venomous Cobra',
  'Nightmare Squid',
  'Ticking Viper',
  'Wild Goose',
  'One-Eyed Terror',
  'Feral Fangs',
  'Raging Bear',
  'Hoarding Beaver',
  'Abyssal Octopus',
  "Kraken's Grasp",
  'World Eater',
  'Merciless Porcupine',
  'The Hydra',
  'The Hydra#1',
  'The Hydra#2',
  'The Hydra#3',
]);

export type ExternalPressureKind = 'shadingSurge' | 'counterParry' | 'boardHazards' | 'activeFoeTick';

/** List the active external board-pressure subsystems on a level (capped at ≤2 outside `5-5`). */
export const externalPressuresOf = (level: LevelDef): ExternalPressureKind[] => {
  const out: ExternalPressureKind[] = [];
  if (level.rules.shadingSurge) out.push('shadingSurge');
  const lastFoe = level.foes[level.foes.length - 1];
  const parry = resolveParrySpec(level, lastFoe);
  if (parry && parry.counter.kind !== 'any') out.push('counterParry');
  if (level.rules.hazards?.timeBombs || level.rules.hazards?.snares) out.push('boardHazards');
  if (
    level.foes.some(f =>
      Boolean(
        f.enemy &&
          (ACTIVE_BOARD_DISRUPTION_ENEMIES.has(f.enemy) ||
            ACTIVE_BOARD_DISRUPTION_ENEMIES.has(resolveCanonicalEnemyName(f.enemy)))
      )
    )
  ) {
    out.push('activeFoeTick');
  }
  return out;
};
