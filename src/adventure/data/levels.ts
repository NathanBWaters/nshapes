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
 *    open from their parent level (clearing `branchOf` AND completing its
 *    designated Optional Challenge `unlockChallengeId`), and never block the
 *    main path. A branch may hang off another branch (World 3–4 routes).
 *  - Practice levels (`rules.sandbox`) are secret paths too, opening on
 *    clearing their parent (`1-4`), and live in PRACTICE_LEVELS outside LEVELS.
 *  - Non-boss & standard levels enforce a ≤2 simultaneous external
 *    pressure budget (Shading Surge, Specific Counter-Parry, Board Hazards,
 *    Active Foe Board-Disruption Tick), reserving 3 exclusively for `5-5`.
 *  - Campaign HPs are calibrated for elevated base damage,
 *    the 30-node Synergy Graph, per-weapon evolutions, and
 *    `LONG_ROUNDS = { foeHp: 2.5, timer: 2.5, moves: 2.0 }` (World 1 ramps
 *    smoothly from 1.0× at `1-2` up to ~2.0× entering World 2; 165–240s W2–5
 *    fights, 360s `4-11`, 360–415s World 5 Overlord fork `5-5` / `5-5B` / `5-5C`).
 */
import type { AttributeName } from '@/types';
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
type LevelInput = Omit<LevelDef, 'rewards' | 'challenges' | 'clearReward' | 'challengeBonusReward' | 'mainObjective' | 'challenge'> & {
  challenge?: LevelDef['challenge'];
  mainObjective?: MainObjectiveDef;
  challenges?: readonly LevelChallengeDef[];
  rewards: { star1: RewardInput; star2: RewardInput; star3: RewardInput };
};

const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);

/**
 * Unified Objective + Optional Challenge reward normalizer:
 *  - `econBoost`: `1` at `coinMultiplier === 1` (`1-1..1-3`), scaling by `1 + (m - 1) * 0.3`
 *    through Worlds 2–5 so guaranteed 100% campaign + bounty income covers Workshop sinks.
 *  - `clearReward`: ONE clean stage-clear payout merging primary unlocks (`star1` + `star2`)
 *    plus world-scaled clear coins (`round10(250 * m * econBoost)`).
 *  - `challengeBonusReward`: optional mastery bonus unlock (`star3` weapon copy / cosmetic)
 *    granted on completing your first Optional Challenge on the stage.
 *  - Each Optional Challenge pays `round10(stars * 70 * m * econBoost)` coins on first completion.
 *  - Primary `level.challenge` is derived directly from `LEVEL_CHALLENGES[id]` (single source of truth).
 *  - Practice/sandbox levels stay at 0 coins.
 */
const normalizeLevel = (l: LevelInput): LevelDef => {
  const isSandbox = Boolean(l.rules.sandbox);
  const m = Math.max(1, l.coinMultiplier);
  const econBoost = m <= 1 ? 1 : 1 + (m - 1) * 0.3;

  const normalizedRewards: LevelDef['rewards'] = isSandbox
    ? {
        star1: { ...l.rewards.star1, coins: 0 },
        star2: { ...l.rewards.star2, coins: 0 },
        star3: { ...l.rewards.star3, coins: 0 },
      }
    : {
        star1: { ...l.rewards.star1, coins: round10(100 * m * econBoost) },
        star2: { ...l.rewards.star2, coins: round10(150 * m * econBoost) },
        star3: { ...l.rewards.star3, coins: round10(350 * m * econBoost) },
      };

  const clearWeapons = mergeUnique(l.rewards.star1.weapons, l.rewards.star2.weapons);
  const clearReward: RewardDef = {
    coins: isSandbox ? 0 : round10(250 * m * econBoost),
    ...(clearWeapons ? { weapons: clearWeapons } : {}),
    ...(l.rewards.star1.character || l.rewards.star2.character
      ? { character: l.rewards.star1.character ?? l.rewards.star2.character }
      : {}),
    ...(l.rewards.star1.evolution || l.rewards.star2.evolution
      ? { evolution: l.rewards.star1.evolution ?? l.rewards.star2.evolution }
      : {}),
    ...(l.rewards.star1.swapLens || l.rewards.star2.swapLens
      ? { swapLens: l.rewards.star1.swapLens ?? l.rewards.star2.swapLens }
      : {}),
    ...(l.rewards.star1.unlockFeature || l.rewards.star2.unlockFeature
      ? { unlockFeature: l.rewards.star1.unlockFeature ?? l.rewards.star2.unlockFeature }
      : {}),
  };

  const bonusWeapons = l.rewards.star3.weapons?.length ? [...l.rewards.star3.weapons] : undefined;
  const hasBonusUnlock = Boolean(
    bonusWeapons || l.rewards.star3.character || l.rewards.star3.evolution || l.rewards.star3.swapLens || l.rewards.star3.unlockFeature
  );
  const challengeBonusReward: RewardDef | undefined = hasBonusUnlock
    ? {
        coins: 0,
        ...(bonusWeapons ? { weapons: bonusWeapons } : {}),
        ...(l.rewards.star3.character ? { character: l.rewards.star3.character } : {}),
        ...(l.rewards.star3.evolution ? { evolution: l.rewards.star3.evolution } : {}),
        ...(l.rewards.star3.swapLens ? { swapLens: l.rewards.star3.swapLens } : {}),
        ...(l.rewards.star3.unlockFeature ? { unlockFeature: l.rewards.star3.unlockFeature } : {}),
      }
    : undefined;

  const rawChallenges = isSandbox ? [] : (l.challenges ?? LEVEL_CHALLENGES[l.id] ?? []);
  const challenges: LevelChallengeDef[] = rawChallenges.map(ch => ({
    ...ch,
    coins: isSandbox ? 0 : (ch.coins ?? round10(ch.stars * 70 * m * econBoost)),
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
    challenge: primaryAlwaysOn?.condition ?? l.challenge ?? { kind: 'enemy' },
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
    foes: [{ name: 'Scout Bloop', alienSlug: 'scout-bloop', icon: 'lorc/brain', hp: 250, taunt: 'Bloop… huh? Wanna trade your cards for my sacred Earth spoon?' }],
    starRule: { kind: 'accuracy', threeStarMax: 0, twoStarMax: 2, alwaysThreeStars: true },
    coinMultiplier: 1, difficulty: 1,
    rewards: {
      star1: { weapons: ['blast-powder', 'snowball'] },
      star2: {},
      star3: {},
    },
  },
  {
    id: '1-2', biome: 'meadow', name: 'Orange Clover', introduces: 'hearts',
    // Gentle 2-trait flow with Blast Powder + Snowball both active!
    // 3 goals: Defeat Poko-Spike, Make 2 All Orange matches, Make 4 clean matches in a row. ★★ unlocks Marker (simple 1-hit hunt!).
    rules: { attributes: A2, boardSize: 9, moves: 9, hearts: 3 },
    foes: [{ name: 'Poko-Spike', alienSlug: 'poko-spike', icon: 'lorc/spark-spirit', hp: 255, taunt: 'Careful! My laser-quills only respect All-Orange matches!' }],
    coinMultiplier: 1, difficulty: 1,
    rewards: { star1: {}, star2: { weapons: ['magnet'] }, star3: {} },
    recommended: ['Orange Tabby'],
  },
  {
    id: '1-3', biome: 'meadow', name: 'All Kinds', introduces: 'all_different',
    // Full 3-weapon starter belt (Blast Powder + Snowball + Magnet) on a forgiving 10-move board!
    // Clearing 1-3 opens the Adventure Map, Camp, Coin Drops, and Workshop; ★★ unlocks Life Vessel (4th weapon -> Weapon Belt choice!).
    rules: { attributes: A2, boardSize: 9, moves: 11, hearts: 3 },
    foes: [{ name: 'Gloop-Hop', alienSlug: 'gloop-hop', icon: 'delapouite/sparkles', hp: 365, taunt: 'Bloop-ribbit! Bet your tiny Earth brain can’t mix all three shapes!' }],
    coinMultiplier: 1, difficulty: 1,
    rewards: { star1: { unlockFeature: 'coins' }, star2: { weapons: ['life-vessel'] }, star3: {} },
  },
  {
    id: '1-4', biome: 'meadow', name: 'Boom Practice', introduces: 'charm',
    // Joyful Gold Coin Card & Power Upgrade Showcase right after the forced Camp -> Workshop tour!
    // Guarantees an opening shimmering Gold Coin card (+15/+20/+25) and keeps Flip-Blink's art as a clean sparring foe
    // so players immediately feel their brand-new Workshop upgrades + Hunt Gold Coin Cards loop!
    // Carries Golden Rescue Key #1 directly on its battle node! ★★ unlocks Prismatic Ray.
    rules: { attributes: A2, boardSize: 9, moves: 13, hearts: 3 },
    foes: [{ name: 'Flip-Blink', alienSlug: 'flip-blink', icon: 'lorc/spark-spirit', hp: 495, taunt: 'Whoa—brand-new Workshop gear?! Show me your biggest Blast Powder boom!' }],
    coinMultiplier: 1.1, difficulty: 1,
    rewards: {
      star1: {},
      star2: { weapons: ['prismatic-ray'] },
      star3: {},
    },
  },
  {
    id: '1-5', biome: 'meadow', name: 'Counting 1-2-3', introduces: 'attr_number',
    // First 3-trait (12-card, 27-card deck) board! Teaches Number (1, 2, 3 shapes);
    // ★★ awards Rainbow Charm RIGHT BEFORE 1-6 Rainbow Hunt so players can equip it against Prism-Wing Zyl!
    rules: { attributes: A3, boardSize: 12, moves: 15, hearts: 3 },
    foes: [{ name: 'Tally-Pip', alienSlug: 'tally-pip', icon: 'lorc/cycle', hp: 1040, taunt: 'One! Two! Three! My counting-hoodie holds ALL the shapes!' }],
    coinMultiplier: 1.1, difficulty: 1,
    rewards: { star1: {}, star2: { weapons: ['rainbow-charm'] }, star3: {} },
  },
  {
    id: '1-6', biome: 'meadow', name: 'Rainbow Hunt', introduces: 'rainbow',
    // Pure Rainbow + Weapon Synergy Playground (players enter already owning Rainbow Charm from 1-5!).
    // Carries Golden Rescue Key #2 (beginner-friendly starters only!). ★★ unlocks Field Stone (+3 cards!).
    rules: { attributes: A3, boardSize: 12, moves: 17, hearts: 3 },
    foes: [{ name: 'Prism-Wing Zyl', alienSlug: 'prism-wing-zyl', icon: 'lorc/rainbow-star', hp: 1540, taunt: 'Ooooh, shiny! Match all THREE colors to out-sparkle my prism!' }],
    coinMultiplier: 1.2, difficulty: 2,
    rewards: { star1: {}, star2: { weapons: ['field-stone'] }, star3: { weapons: ['blast-powder'] } },
  },
  {
    id: '1-7', biome: 'meadow', name: 'Star Power', introduces: 'big_hits',
    // Combine your fighter's ability with your Weapon Belt to land a 300+ damage match! ★★ unlocks Bounty Poster (trains all 3 traits!).
    rules: { attributes: A3, boardSize: 12, moves: 17, hearts: 3 },
    foes: [{ name: 'Toot-Quill', alienSlug: 'toot-quill', icon: 'lorc/fist', hp: 1200, taunt: 'Testing… testing! Seen a hundred Earthlings—hit me for 300+!' }],
    coinMultiplier: 1.2, difficulty: 2,
    rewards: {
      star1: {},
      star2: { weapons: ['bounty-poster'] },
      star3: {},
    },
    recommended: ['Orange Tabby', 'Sly Fox'],
  },
  {
    id: '1-8', biome: 'meadow', name: 'Shiny Loot', introduces: 'golden_mole',
    // Gold Coin Cards + Gentle non-lethal Timing Counter debut (`glancing` penalty — big bonus burst, non-lethal if missed!).
    // ★1 awards Blast Powder's starter Evolution (`blast-powder:cluster-charge`) so players awaken it LIVE in 1-9 First Awakening!
    // ★★ unlocks Fortune's Favor (Gold Cards + coins!).
    rules: { attributes: A3, boardSize: 12, moves: 18, hearts: 3 },
    foes: [{ enemy: 'Bling-Digger', alienSlug: 'bling-digger', hp: 1520, taunt: 'Ooh! Shiny Earth coins AND a shiny orange sphere! Hands off!' }],
    coinMultiplier: 1.3, difficulty: 2,
    rewards: {
      star1: { evolution: 'blast-powder:cluster-charge' },
      star2: { weapons: ['fortunes-favor'] },
      star3: {},
    },
  },
  {
    id: '1-9', biome: 'meadow', name: 'First Awakening', introduces: 'evo_counter',
    // Early Evolution Power Fantasy stage (Time Bombs moved out of World 1 into World 2 2-4 Fuse Woods!):
    // Players enter 1-9 with Blast Powder's Cluster Charge Evolution already unlocked from 1-8 and awaken it live before 1-10!
    // Carries Golden Rescue Key #3; ★★ unlocks Clarity Lens.
    rules: { attributes: A3, boardSize: 12, moves: 20, hearts: 3, extraEvolutionDurationMs: 4000 },
    foes: [{ name: 'Feint-Pip', alienSlug: 'feint-pip', icon: 'lorc/crystal-shine', hp: 1550, taunt: 'Whoa—your Blast Powder is glowing! Show me an Evolution burst before Clank-Dome!' }],
    coinMultiplier: 1.4, difficulty: 2,
    rewards: {
      star1: {},
      star2: { weapons: ['clarity-lens'] },
      star3: {},
    },
  },
  {
    id: '1-10', biome: 'meadow', name: 'Colander Clash', introduces: 'triple_card', isBoss: true,
    // Clean heroic World 1 Boss: break the armored multi-hit card + telegraphed Heavy Slam Counter — ZERO simultaneous Time Bombs!
    // Clearing unlocks the 4th Weapon Slot & opens Bounties; ★★ unlocks Piñata (the playful 2-hit Sticky Mark upgrade to Magnet).
    rules: { attributes: A3, boardSize: 15, moves: 23, hearts: 7 },
    foes: [{ enemy: 'Commander Clank-Dome', alienSlug: 'commander-clank-dome', hp: 2700, taunt: 'Still hunting our Golden Pod Keys? Nothing cracks my sacred Pasta-Armor!' }],
    coinMultiplier: 1.6, difficulty: 3,
    rewards: {
      star1: {},
      star2: { weapons: ['pinata'] },
      star3: {},
    },
    recommended: ['Sly Fox'],
  },

  // ════════════════════ 2 · CRASH-SITE WOODS — eased timer on-ramp (2-1..2-3), hints BEFORE traps, 4 slots! ════════════════════
  // NOTE (Track B): We intentionally ease players into timed battles on 2-1, 2-2, and 2-3 with generous ~205-215s runtime clocks
  // and softer foe HP before Time Bombs (2-4) and Snares (2-5) arrive, so new/slower players build confidence on the clock.
  {
    id: '2-1', biome: 'woods', name: 'Ticking Clock', introduces: 'timer',
    // Eased timing on-ramp #1 (~210s runtime clock, softer Snooze-Jar HP) so players ease comfortably into the countdown!
    // Chrono Shard (★) & Time Drop (★★) pair cleanly with the new Clock.
    rules: { attributes: A3, timer: 84, hearts: 3 },
    foes: [{ enemy: 'Snooze-Jar', alienSlug: 'snooze-jar', hp: 2240, taunt: 'Take… your… tiiime… my brain-jar runs on nap-speed…' }],
    coinMultiplier: 1.5, difficulty: 2,
    rewards: { star1: { weapons: ['chrono-shard'] }, star2: { weapons: ['time-drop'] }, star3: {} },
    recommended: ['Sly Fox'],
  },
  {
    id: '2-2', biome: 'woods', name: 'Evolution Rising', introduces: 'evolutions',
    // Eased timing on-ramp #2 (~215s runtime clock, softer Ember-Gloop HP) so players enjoy awakening Evolutions on a clock!
    // Mending Charm (★) brings Overshields; Echo Stone (★★) unleashes 4-slot belt cascades & accelerates evolutions.
    rules: { attributes: A3, timer: 86, hearts: 3, extraEvolutionDurationMs: 4000 },
    foes: [{ name: 'Ember-Gloop', alienSlug: 'ember-gloop', icon: 'lorc/fireball', hp: 2080, taunt: 'Bloop-crackle! Try evolving a weapon while I toast marshmallows!' }],
    coinMultiplier: 1.5, difficulty: 2,
    rewards: {
      star1: { weapons: ['mending-charm'] },
      star2: { weapons: ['echo-stone'] },
      star3: { weapons: ['chaos-shard'] },
    },
  },
  {
    id: '2-3', biome: 'woods', name: 'A Little Help', introduces: 'hints',
    // Eased timing on-ramp #3 (~205s runtime clock, softer Inspector Shush-Lens HP) — MOVED EARLIER BEFORE TRAPS!
    // Teaches Manual Hints (`startingHints: 3`) before Time Bombs (2-4) & Snares (2-5) arrive. Crystal Orb (★★) stocks hints + freezes clock!
    rules: { attributes: A3, timer: 82, hearts: 3, startingHints: 3 },
    foes: [{ enemy: 'Inspector Shush-Lens', alienSlug: 'inspector-shush-lens', hp: 2080, taunt: 'Hey, those Golden Pod Keys are ours—and NO free hint-peeks in my woods!' }],
    coinMultiplier: 1.6, difficulty: 2,
    rewards: {
      star1: { weapons: ['chaos-shard'] },
      star2: { weapons: ['crystal-orb'] },
      star3: { weapons: ['bowling-ball'] },
    },
  },
  {
    id: '2-4', biome: 'woods', name: 'Fuse Woods', introduces: 'time_bombs',
    // Time Bombs move here from 1-9! Players now have 4 slots, Workshop upgrades, Evolutions, Manual Hints (`startingHints: 2`),
    // steady red glow, 9s tick-tock audio, AND the 3×3 Uno-Reverse `+10/card` defusal counter-blast!
    // Awards Mending Charm (★, Overshields absorb blasts!), Life Vessel (★★), and Falling Tiles (★★★).
    rules: { attributes: A3, timer: 76, hearts: 4, startingHints: 2, hazards: { timeBombs: { every: 7, seconds: 20 } } },
    foes: [{ name: 'Buzz-Fuzz', alienSlug: 'buzz-fuzz', icon: 'lorc/time-bomb', hp: 4200, taunt: 'Bzz-tick-bzz! Catch my sparkle-bombs before they go POP—and blast me right back!' }],
    coinMultiplier: 1.6, difficulty: 2,
    rewards: {
      star1: { weapons: ['mending-charm'] },
      star2: { weapons: ['life-vessel'] },
      star3: { weapons: ['falling-tiles'] },
    },
    recommended: ['Panda'],
  },
  {
    id: '2-5', biome: 'woods', name: 'Tangled Thicket', introduces: 'snares',
    // Puzzle: never match the snared card; match the glowing green neighbor its arrow points at for a 3×3 Uno-Reverse blast!
    // Spider level introduces Links cleanly: Web Weaver (★) -> Connector (★★) -> Card Lasso (★★★).
    rules: { attributes: A3, timer: 76, hearts: 4, startingHints: 1, hazards: { snares: { every: 5 } } },
    foes: [{ name: 'Snare-Spinner', alienSlug: 'snare-spinner', icon: 'lorc/cobweb', hp: 4500, taunt: 'Follow the glowing laser-arrow! Or get tangled in my craft web!' }],
    coinMultiplier: 1.6, difficulty: 3,
    rewards: { star1: { weapons: ['web-weaver'] }, star2: { weapons: ['connector'] }, star3: { weapons: ['card-lasso'] } },
  },
  {
    id: '2-6', biome: 'woods', name: 'Power Up', introduces: 'power_cards',
    // Power & Holo Cards debut + clean trap-free Specific Counter debut (`ALL CIRCLES`)!
    // Wild Card (★, Holo Joker + Card Power), Growth Seed (★★, +Card Power), Catalyst Prism (★★★, Holo + Evo).
    rules: { attributes: A3, timer: 72, hearts: 4, startingHints: 1 },
    foes: [{ enemy: 'Hoard-Bot', alienSlug: 'hoard-bot', hp: 3320, taunt: 'Every match you make, I swipe one extra card straight off the board!' }],
    coinMultiplier: 1.7, difficulty: 3,
    rewards: { star1: { weapons: ['wild-card'] }, star2: { weapons: ['growth-seed'] }, star3: { weapons: ['catalyst-prism'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-7', biome: 'woods', name: 'Junk Drawer', introduces: 'duds',
    // Duds clog the board: Flint Spark (★) burns Duds & teaches permanent Board-Slot Power right after 2-6 Card Power!
    // War Drum (★★) brings speed-beat Card Power; Blast Powder (★★★) levels up to clear Duds faster.
    rules: { attributes: A3, timer: 66, hearts: 4, startingHints: 1 },
    foes: [{ enemy: 'Junk-Worm', alienSlug: 'junk-worm', hp: 3060, taunt: 'One Earthling’s kitchen junk is MY unstoppable space deck!' }],
    coinMultiplier: 1.7, difficulty: 3,
    rewards: { star1: { weapons: ['flint-spark'] }, star2: { weapons: ['war-drum'] }, star3: { weapons: ['blast-powder'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-8', biome: 'woods', name: 'Lights Out', introduces: 'face_down',
    // Hoot-Beam teaches Face-Down cards cleanly here in World 2! Mirror Shard (★) builds on Board-Slot Power; Fog Lantern (★★) debuts soft Face-Down gamble!
    rules: { attributes: A3, timer: 72, hearts: 5, startingHints: 1 },
    foes: [{ enemy: 'Hoot-Beam', alienSlug: 'hoot-beam', hp: 3160, taunt: 'Whooo turned off the lights? Spot my hidden Purple cards if you can!' }],
    coinMultiplier: 1.8, difficulty: 3,
    rewards: { star1: { weapons: ['mirror-shard'] }, star2: { weapons: ['fog-lantern'] }, star3: { weapons: ['chrono-shard'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-9', biome: 'woods', name: 'Prism Rush', introduces: 'purity_chain',
    // Escalating Purity (1-diff -> 2-diff) debuts! Odd One Out (★) & Collector's Album (★★) directly train 1-diff pattern mastery!
    rules: { attributes: A3, timer: 72, hearts: 5, startingHints: 1 },
    foes: [{ name: 'Glint-Bot', alienSlug: 'glint-bot', icon: 'lorc/crystal-shine', hp: 3640, taunt: 'Shiny! Shiny! Climb that 1-diff to 2-diff chain if you want my chest!' }],
    coinMultiplier: 1.8, difficulty: 3,
    rewards: { star1: { weapons: ['odd-one-out'] }, star2: { weapons: ['collectors-album'] }, star3: { weapons: ['prismatic-ray'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '2-10', biome: 'woods', name: 'The Web', introduces: 'bombs', isBoss: true,
    // World 2 Boss: Trap Weaver bombs + Counter-Parry (<=2 pressures!). ★1 unlocks 5th Weapon Slot + Amplifier Coil (meta-doubler for 5 slots!).
    rules: { attributes: A3, timer: 92, hearts: 7, startingHints: 1 },
    foes: [{ enemy: 'Dr. Web-Plunger', alienSlug: 'dr-web-plunger', hp: 9600, taunt: 'Step lightly! My arcane Suction-Staff wired a 10-second bomb right onto your opening board!' }],
    coinMultiplier: 2.4, difficulty: 4,
    rewards: { star1: { weapons: ['amplifier-coil'] }, star2: { weapons: ['clarity-lens'] }, star3: { weapons: ['paint-roller'] } },
    recommended: ['Emperor Penguin', 'Panda'],
  },

  // ════════════════════ 3 · S.S. GALAXY NOGGIN — shading, charms, waves (5 slots!) ════════════════════
  {
    id: '3-1', biome: 'canyon', name: 'Fourth Trait', introduces: 'attr_shading',
    // Puzzle: Trait Surge switches on an extra trait for 22s (up to ×5 step jump). Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 8, startingHints: 2 },
    foes: [{ name: 'Cinder-Dish', alienSlug: 'cinder-dish', icon: 'lorc/radar-sweep', hp: 8800, taunt: 'Solid! Striped! Open! Ride my Trait Surge or get flattened!' }],
    coinMultiplier: 2.2, difficulty: 3,
    rewards: { star1: { weapons: ['twin-seed'], swapLens: 'lens:cadence-3rd' }, star2: { weapons: ['catalyst-prism'] }, star3: { weapons: ['mirror-shard'] } },
  },
  {
    id: '3-2', biome: 'canyon', name: 'Sabotage!', introduces: 'charm_slots',
    // Puzzle: Jammer-Zix cuts three weapon kinds to a third. Tightrope (★) builds on Mirror Shard with a -30% off-rope risk!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 88, hearts: 5, startingHints: 2 },
    foes: [{ enemy: 'Jammer-Zix', alienSlug: 'jammer-zix', hp: 13400, taunt: 'Nice weapon belt! Shame if my sick 80s bassline jammed three whole weapon types!' }],
    coinMultiplier: 2.3, difficulty: 3,
    rewards: { star1: { weapons: ['tightrope'] }, star2: { weapons: ['fortunes-favor'] }, star3: { weapons: ['neat-freak'], swapLens: 'lens:evo-quicken' } },
  },
  {
    id: '3-3', biome: 'canyon', name: 'Wave Squad', introduces: 'waves',
    // First multi-wave fight! Rally Horn (★, wave opener haymaker) & Tar Pit (★★, Sticky row each wave) arrive right as Waves debut!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 80, hearts: 5, startingHints: 2 },
    foes: [
      { name: 'Drone-Bip', alienSlug: 'drone-ant-bip', icon: 'lorc/radar-sweep', hp: 2205 },
      { name: 'Trooper-Bop', alienSlug: 'trooper-ant-bop', icon: 'lorc/shield-reflect', hp: 3093 },
      { name: 'Matriarch Vox', alienSlug: 'matriarch-vox-ant', icon: 'lorc/brain', hp: 4302, taunt: 'You brain-melted my squad?! Time for a Royal 4-Trait Beatdown!' },
    ],
    coinMultiplier: 2.4, difficulty: 3,
    rewards: { star1: { weapons: ['rally-horn'] }, star2: { weapons: ['tar-pit'] }, star3: { weapons: ['life-vessel'] } },
  },
  {
    id: '3-4', biome: 'canyon', name: 'Market Day', introduces: 'coin_rush',
    // Breather / recovery node: generous timer, high coin payout! Greedy Chest (★) turns push-your-luck into coins & damage.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 5, startingHints: 2 },
    foes: [
      { name: 'Hustle-Giggle', alienSlug: 'hustle-giggle', icon: 'lorc/crown-coin', hp: 2541 },
      { name: 'Haggler-Zing', alienSlug: 'haggler-zing', icon: 'delapouite/coins-pile', hp: 3244 },
      { name: 'Tycoon Giggle-Dome', alienSlug: 'tycoon-giggle-dome', icon: 'lorc/crown', hp: 4014, taunt: 'EVERYTHING aboard the S.S. Galaxy Noggin has a price—and I’m wearing the tallest crown!' },
    ],
    coinMultiplier: 2.6, difficulty: 3,
    rewards: { star1: { weapons: ['greedy-chest'] }, star2: { weapons: ['fortunes-favor'] }, star3: { weapons: ['keystone-crown'] } },
  },
  {
    id: '3-5', biome: 'canyon', name: 'Dam Breaker', introduces: 'dam_breaker',
    // Puzzle: sturdy spaceship bulkhead; collect all 3 pure-shape matches or snap Links for Challenge Stars. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 5, startingHints: 2 },
    foes: [{ name: 'Dam-Bot Chomp', alienSlug: 'dam-bot-chomp', icon: 'lorc/gear-hammer', hp: 11000, taunt: 'Built this 4-Trait laser-dam all season! Try punching through my Circles!' }],
    coinMultiplier: 2.5, difficulty: 3,
    rewards: {
      star1: { weapons: ['crystal-orb'] },
      star2: { weapons: ['web-weaver'] },
      star3: { weapons: ['bingo-card'], swapLens: 'lens:trait-orange' },
    },
    recommended: ['Axolotl'],
  },
  {
    id: '3-6', biome: 'canyon', name: 'Fortune\'s Wheel', introduces: 'high_stakes',
    // Puzzle: double-or-nothing stakes with Wicked Imp — Devil's Bargain (★) matches the high-stakes theme!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 7, startingHints: 2 },
    foes: [{ enemy: 'Gamble-Imp Krax', alienSlug: 'gamble-imp-krax', hp: 24000, taunt: 'Double or nothing, hero! Every hit’s 2×—bring an All-Unique hand!' }],
    coinMultiplier: 2.6, difficulty: 4,
    rewards: {
      star1: { weapons: ['devils-bargain'] },
      star2: { weapons: ['falling-tiles'] },
      star3: { weapons: ['echo-stone'] },
    },
  },
  {
    id: '3-7', biome: 'canyon', name: 'Drill Shaft', introduces: 'card_removal',
    // Breather showcase: drop Surge so Burrowing Mole + Counter-Parry = 2 clean pressures. Understudy (★) introduces meta belt-copying!
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 5, startingHints: 2 },
    foes: [{ enemy: 'Tunnel-Bore', alienSlug: 'tunnel-bore', hp: 9800, taunt: 'Dig, dig, zap… POOF! Where’d your favorite board card go?!' }],
    coinMultiplier: 2.7, difficulty: 4,
    rewards: { star1: { weapons: ['understudy'] }, star2: { weapons: ['growth-seed'] }, star3: { weapons: ['flint-spark', 'long-shot'] } },
    recommended: ['Corgi'],
  },
  {
    id: '3-8', biome: 'canyon', name: 'Color Me Gone', introduces: 'attr_shift',
    // Drop Surge so Shifting Chameleon + Counter-Parry = 2 clean pressures. Encore Mask (★) powers up multi-evolution belts!
    rules: { attributes: A3, boardSize: 15, timer: 76, hearts: 5, startingHints: 2 },
    foes: [{ enemy: 'Chroma-Disco', alienSlug: 'chroma-disco', hp: 14000, taunt: 'Now it’s Orange—now it’s PURPLE! Stay groovy while I scramble your deck!' }],
    coinMultiplier: 2.7, difficulty: 4,
    rewards: { star1: { weapons: ['encore-mask'] }, star2: { weapons: ['chaos-shard'] }, star3: { weapons: ['card-lasso'] } },
    recommended: ['Axolotl', 'Sly Fox'],
  },
  {
    id: '3-9', biome: 'canyon', name: 'Sticky Talons', introduces: 'time_steal',
    // Puzzle: every Set costs 5s, so make few, big ones. Ice Block (★) locks 1 slot for a huge +42 Holo thaw + 2s freeze!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 5, startingHints: 2 },
    foes: [{ enemy: 'Chrono-Crow', alienSlug: 'chrono-crow', hp: 7100, taunt: 'Caw-tick! Every match you make feeds five sweet seconds to my coat!' }],
    coinMultiplier: 2.8, difficulty: 4,
    rewards: { star1: { weapons: ['ice-block'] }, star2: { weapons: ['chrono-shard'] }, star3: { weapons: ['war-drum'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '3-10', biome: 'canyon', name: 'Stampede', introduces: 'inactivity', isBoss: true,
    // World 3 Boss: Counter-Parry + Charging Boar Inactivity = 2 sharp pressures!
    rules: {
      attributes: A3, boardSize: 15, timer: 96, hearts: 11, startingHints: 2,
    },
    foes: [{ enemy: 'DJ Ram-Toaster', alienSlug: 'dj-ram-toaster', hp: 21200, taunt: 'Stand still for 35 seconds and my Turbo-Toaster turns you into cosmic toast!' }],
    coinMultiplier: 3.5, difficulty: 5,
    rewards: { star1: { weapons: ['pinata'], swapLens: 'lens:parry-trigger' }, star2: { weapons: ['mending-charm'] }, star3: { weapons: ['life-vessel'] } },
    recommended: ['Sly Fox', 'Axolotl'],
  },

  // ════════════════════ 4 · PLANET NOGGIN-9 — surge stacking, stacked builds & peak gambles ════════════════════
  {
    id: '4-1', biome: 'peaks', name: 'Ride the Wave', introduces: 'surge_stack',
    // Puzzle: stack elevated bases, Synergy hooks, and Evolutions with the ×5 Trait Surge. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 6, startingHints: 3 },
    foes: [{ name: 'Wave-Surfer Vex', alienSlug: 'wave-surfer-vex', icon: 'lorc/big-wave', hp: 17400, taunt: 'Catch my ×5 Trait Surge wave! Bet your deck can’t surf this peak!' }],
    coinMultiplier: 3.2, difficulty: 4,
    rewards: { star1: { weapons: ['understudy', 'paint-roller'] }, star2: { weapons: ['mending-charm'] }, star3: { weapons: ['encore-mask'] } },
    recommended: ['Axolotl'],
  },
  {
    id: '4-2', biome: 'peaks', name: 'Buzzing', introduces: 'fast_timer',
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 82, hearts: 6, startingHints: 3 },
    foes: [{ enemy: 'Hyper-Buzz', alienSlug: 'hyper-buzz', hp: 16000, taunt: 'Bzzz-FAST! Clock’s overclocked +20%—keep up with my Mirror echoes!' }],
    coinMultiplier: 3.4, difficulty: 4,
    rewards: { star1: { weapons: ['mirror-shard'] }, star2: { weapons: ['time-drop'] }, star3: { weapons: ['echo-stone'] } },
    recommended: ['Sly Fox', 'Emperor Penguin'],
  },
  {
    id: '4-3', biome: 'peaks', name: 'Circling', introduces: 'regen',
    // Breather / recovery node: generous timer (210s), lighter HP, high coins; Orbital Overkill & Lasers for Challenge Stars.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 6, startingHints: 3 },
    foes: [{ enemy: 'Orbit-Vulture', alienSlug: 'orbit-vulture', hp: 16000, taunt: 'I can orbit forever… patching up my hull every ten ticks!' }],
    coinMultiplier: 3.6, difficulty: 4,
    rewards: { star1: { weapons: ['bounty-poster'] }, star2: { weapons: ['fortunes-favor'] }, star3: { weapons: ['bowling-ball'], swapLens: 'lens:evo-parry-bridge' } },
  },
  {
    id: '4-4', biome: 'peaks', name: 'Glass Cannon', introduces: 'double_damage',
    // Stinging Scorpion (2× pts); Glass Sword (★) debuts right on "Glass Cannon"!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 6, startingHints: 3 },
    foes: [{ enemy: 'Sting-Lotus', alienSlug: 'sting-lotus', hp: 29600, taunt: 'One psychic sting is ×2 damage—can your feeble brain handle All-Unique?' }],
    coinMultiplier: 3.6, difficulty: 5,
    rewards: { star1: { weapons: ['glass-sword', 'odd-one-out'] }, star2: { weapons: ['life-vessel'] }, star3: { weapons: ['clarity-lens'] } },
    recommended: ['Orange Tabby'],
  },
  {
    id: '4-5', biome: 'peaks', name: 'Cold Justice', introduces: 'invalid_punish',
    // Punishing Ermine punishes every mistake; Hot Potato (★) matches the razor-accuracy theme!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 76, hearts: 6, startingHints: 3 },
    foes: [{ enemy: 'Magistrate Frost-Mind', alienSlug: 'magistrate-frost-mind', hp: 17600, taunt: 'Order on Noggin-9! Every invalid match costs TWO cards—no appeals!' }],
    coinMultiplier: 3.7, difficulty: 5,
    rewards: { star1: { weapons: ['hot-potato'] }, star2: { weapons: ['rally-horn', 'neat-freak'] }, star3: { weapons: ['chrono-shard'] } },
    recommended: ['Emperor Penguin', 'Axolotl'],
  },
  {
    id: '4-6', biome: 'peaks', name: 'Tick Tock', introduces: 'countdown',
    // Drop Surge & redundant timeBombs so Ticking Viper's countdown + Counter-Parry = 2 clean pressures!
    rules: { attributes: A3, boardSize: 15, timer: 76, hearts: 18, startingHints: 3 },
    foes: [{ enemy: 'Viper-Clock', alienSlug: 'viper-clock', hp: 21200, taunt: 'Tick… tock… hisss! Clear my 15s countdown Circle before your heart pops!' }],
    coinMultiplier: 3.8, difficulty: 5,
    rewards: { star1: { weapons: ['rust'] }, star2: { weapons: ['field-stone'] }, star3: { weapons: ['crystal-orb'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '4-7', biome: 'peaks', name: 'Vortex Shuffle', introduces: 'shuffle',
    // Breather / recovery node: drop Surge, generous 220s timer, lighter HP!
    rules: { attributes: A3, boardSize: 15, timer: 88, hearts: 6, startingHints: 3 },
    foes: [{ enemy: 'Honk-Vortex', alienSlug: 'honk-vortex', hp: 16000, taunt: 'HONK-ZAP! Loved that match you spotted? Oops—I shuffled the WHOLE board!' }],
    coinMultiplier: 4.0, difficulty: 5,
    rewards: { star1: { weapons: ['tar-pit'] }, star2: { weapons: ['growth-seed', 'keystone-crown'] }, star3: { weapons: ['pinata'] } },
  },
  {
    id: '4-8', biome: 'peaks', name: 'Polar Night', introduces: 'polar',
    // Polar Guardian (2× pts); Long Fuse (★) introduces the high-wire hot-window chicken gamble!
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 80, hearts: 10, startingHints: 3 },
    foes: [{ enemy: 'Cryo-Cortex', alienSlug: 'cryo-cortex', hp: 28000, taunt: 'Absolute zero keeps my 400-IQ dome chill—lasers bounce, hits deal 2×!' }],
    coinMultiplier: 4, difficulty: 5,
    rewards: { star1: { weapons: ['long-fuse'] }, star2: { weapons: ['pinata'] }, star3: { weapons: ['connector'] } },
    recommended: ['Axolotl', 'Panda'],
  },
  {
    id: '4-9', biome: 'peaks', name: 'The Glare', introduces: 'one_eyed',
    // Drop Surge & redundant timeBombs; One-Eyed Terror's Gaze Drain + Counter-Parry = 2 pressures (manual hints open!).
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 12, startingHints: 3 },
    foes: [{ enemy: 'Oracle Cyclo-Vox', alienSlug: 'oracle-cyclo-vox', hp: 22000, taunt: 'Meet my THIRD eye—if you dare! Every 16 seconds I stare down a card!' }],
    coinMultiplier: 4.1, difficulty: 5,
    rewards: { star1: { weapons: ['ice-block'] }, star2: { weapons: ['magnet', 'bingo-card'] }, star3: { weapons: ['chaos-shard'] } },
    recommended: ['Axolotl', 'Emperor Penguin'],
  },
  {
    id: '4-10', biome: 'peaks', name: 'Dominion Pass', introduces: 'feral',
    // Drop Surge & redundant snares so Feral Fangs + Counter-Parry = 2 pressures! Decoy (★) is the capstone Campaign unlock!
    rules: { attributes: A3, boardSize: 18, timer: 84, hearts: 11, startingHints: 3 },
    foes: [{ enemy: 'Fang-Dominion', alienSlug: 'fang-dominion', hp: 29600, taunt: 'Duds, triple-armor, and vanishing cards—pick your frostbite!' }],
    coinMultiplier: 4.2, difficulty: 5,
    rewards: { star1: { weapons: ['decoy'] }, star2: { weapons: ['devils-bargain', 'long-shot'] }, star3: { weapons: ['snowball'] } },
    recommended: ['Corgi'],
  },
  {
    id: '4-11', biome: 'peaks', name: 'Observatory Spire', introduces: 'dragon', isBoss: true,
    // World 4 Boss: Arch-Psychic Draconis (2 Dragon Scales + 1.35× clock + Trait Surge) + All-Unique Counter-Parry!
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 144, hearts: 16, startingHints: 5,
    },
    foes: [{ enemy: 'Arch-Psychic Draconis', alienSlug: 'arch-psychic-draconis', hp: 78000, taunt: 'My hyper-brain calculated a billion hands across Noggin-9! Show me All-Unique!' }],
    coinMultiplier: 6, difficulty: 5,
    rewards: { star1: { weapons: ['magnet', 'card-lasso'], swapLens: 'lens:evo-one-rainbow' }, star2: { weapons: ['bounty-poster', 'bowling-ball'] }, star3: { weapons: ['prismatic-ray'] } },
    recommended: ['Emperor Penguin', 'Axolotl'],
  },

  // ════════════════════ 5 · OVERLORD’S CITADEL — crisp 2-pressure gauntlet + 3-way forked finale ════════════════════
  {
    id: '5-1', biome: 'summit', name: 'Tentacle Dock', introduces: 'kraken',
    // Kraken Tentacle Lock + Counter-Parry = 2 sharp pressures (zero blanket -50% negation!).
    rules: {
      attributes: A3, boardSize: 15, timer: 90, hearts: 16, startingHints: 3,
    },
    foes: [{ enemy: 'Admiral Tentacortex', alienSlug: 'admiral-tentacortex', hp: 30400, taunt: 'My cosmic tentacles lock your favorite weapon! Snap the marked card for ×1.5!' }],
    coinMultiplier: 6, difficulty: 5,
    rewards: { star1: { weapons: ['snowball', 'falling-tiles'] }, star2: { weapons: ['clarity-lens', 'paint-roller'] }, star3: { weapons: ['blast-powder', 'magnet'], swapLens: 'lens:trait-123' } },
    recommended: ['Emperor Penguin', 'Corgi'],
  },
  {
    id: '5-2', biome: 'summit', name: 'The Devourer', introduces: 'world_eater',
    // Breather valley: World Eater (25s Heavy Slam −2♥) + Void Rift Counter-Parry = 2 pressures (no extra Time Bombs).
    rules: {
      attributes: A3, boardSize: 18, timer: 92, hearts: 16, startingHints: 3,
    },
    foes: [{ enemy: 'Void-Maw Omega', alienSlug: 'void-maw-omega', hp: 12000, taunt: 'Chomp-chomp! Every card you play, my pocket black-hole swallows TWO!' }],
    coinMultiplier: 6.5, difficulty: 5,
    rewards: { star1: { weapons: ['wild-card', 'neat-freak'] }, star2: { weapons: ['rally-horn', 'twin-seed'] }, star3: { weapons: ['growth-seed', 'keystone-crown', 'ice-block'] } },
    recommended: ['Corgi'],
  },
  {
    id: '5-3', biome: 'summit', name: 'Last Light', introduces: 'no_mercy',
    // Shading Surge + Counter-Parry = 2 pressures; native Adventure timeLeft challenge!
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 92, hearts: 8,
    },
    foes: [{ enemy: 'Chrono-Reaper Nyx', alienSlug: 'chrono-reaper-nyx', hp: 56800, taunt: 'No hints! Weakened time gear! Everyone runs out of time in the Citadel!' }],
    coinMultiplier: 7, difficulty: 5,
    rewards: { star1: { weapons: ['twin-seed', 'decoy'] }, star2: { weapons: ['field-stone', 'fog-lantern', 'bingo-card'] }, star3: { weapons: ['prismatic-ray', 'long-shot'] } },
    recommended: ['Orange Tabby', 'Emperor Penguin'],
  },
  {
    id: '5-4', biome: 'summit', name: 'Quill Deck', introduces: 'porcupine',
    // Counter-Parry + Merciless Porcupine (Heavy Slam −2♥) = 2 sharp pressures.
    rules: {
      attributes: A3, boardSize: 15, timer: 88, hearts: 16, startingHints: 3,
    },
    foes: [{ enemy: 'Viceroy Quill-Star', alienSlug: 'viceroy-quill-star', hp: 73600, taunt: 'One wrong move is all I need! Only perfection boards the Throne-Deck!' }],
    coinMultiplier: 7.5, difficulty: 5,
    rewards: { star1: { weapons: ['collectors-album', 'long-fuse'] }, star2: { weapons: ['flint-spark', 'card-lasso', 'bowling-ball'] }, star3: { weapons: ['hot-potato', 'bingo-card', 'long-shot', 'rust'] } },
    recommended: ['Emperor Penguin', 'Axolotl'],
  },
  {
    id: '5-5', forkOf: '5-4', biome: 'summit', name: 'Starfall', introduces: 'final_boss', isBoss: true, finaleBossSlug: 'all-the-brains',
    // World 5 Three-Way Forked Finale — Center Crown Peak: Supreme Mastermind **All the Brains** (`all-the-brains`).
    // Unlocks simultaneously with `5-5B` (Nebula Tri-Hydra) and `5-5C` (Chrono-Architect Zero) on clearing `5-4`!
    // 184,000 pre-LONG_ROUNDS HP -> 460,000 scaled; 152s -> 380s scaled clock.
    // Finale bosses are the only stages allowed 3 external pressures (Surge + Counter-Parry + Finale Overlord mechanics).
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 152, hearts: 28, startingHints: 5,
    },
    foes: [
      {
        enemy: 'All the Brains',
        alienSlug: 'all-the-brains',
        name: 'All the Brains',
        hp: 184000,
        dimensions: FINALE_BOSS_DIMENSIONS['all-the-brains'],
        parry: FINALE_BOSS_PARRIES['all-the-brains'],
        taunt: FINALE_BOSS_PROFILES['all-the-brains'].taunt,
      },
    ],
    coinMultiplier: 8, difficulty: 5,
    rewards: { star1: { weapons: ['glass-sword', 'rust'] }, star2: { weapons: ['ice-block', 'decoy'] }, star3: { weapons: ['catalyst-prism'] } },
    recommended: ['Emperor Penguin', 'Orange Tabby', 'Sly Fox'],
  },
  {
    id: '5-5B', forkOf: '5-4', biome: 'summit', name: 'Nebula Vortex', introduces: 'final_boss_hydra', isBoss: true, finaleBossSlug: 'nebula-tri-hydra',
    // World 5 Three-Way Forked Finale — Left Peak: 3-Head Galaxy Vortex **Nebula Tri-Hydra** (`nebula-tri-hydra`).
    // 31,200 + 56,160 + 120,640 = 208,000 pre-LONG_ROUNDS HP -> 520,000 scaled (aligned within 1.13× of 5-5); 166s -> 415s scaled clock.
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 166, hearts: 32, startingHints: 5,
    },
    foes: [
      {
        enemy: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        hydraPhase: 1,
        name: 'Nebula Tri-Hydra',
        hp: 31200,
        dimensions: HYDRA_HEAD_DIMENSIONS[1],
        taunt: 'Head I (Blue Cortex) rises — shifting traits and ticking cosmic countdowns!',
      },
      {
        enemy: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        hydraPhase: 2,
        name: 'Nebula Tri-Hydra',
        hp: 56160,
        dimensions: HYDRA_HEAD_DIMENSIONS[2],
        parry: {
          attackName: 'Hydra Snap',
          icon: 'lorc/hydra',
          counter: { kind: 'diff_number' },
          cooldownMs: 11500,
          windupMs: 14500,
          perfectWindowMs: 2800,
          penalty: 'heart',
        },
        taunt: 'Head II (Purple Cortex) strikes — Nebula Bombs and rapid 1-2-3 parries!',
      },
      {
        enemy: 'Nebula Tri-Hydra',
        alienSlug: 'nebula-tri-hydra',
        hydraPhase: 3,
        name: 'Nebula Tri-Hydra',
        hp: 120640,
        dimensions: HYDRA_HEAD_DIMENSIONS[3],
        parry: FINALE_BOSS_PARRIES['nebula-tri-hydra'],
        taunt: FINALE_BOSS_PROFILES['nebula-tri-hydra'].taunt,
      },
    ],
    coinMultiplier: 8, difficulty: 5,
    rewards: { star1: { weapons: ['web-weaver', 'fog-lantern'] }, star2: { weapons: ['tightrope', 'falling-tiles'] }, star3: { weapons: ['paint-roller'] } },
    recommended: ['Corgi', 'Panda', 'Emperor Penguin'],
  },
  {
    id: '5-5C', forkOf: '5-4', biome: 'summit', name: 'Chrono Spire', introduces: 'final_boss_chrono', isBoss: true, finaleBossSlug: 'chrono-architect-zero',
    // World 5 Three-Way Forked Finale — Right Peak: Temporal Pendulum Titan **Chrono-Architect Zero** (`chrono-architect-zero`).
    // 208,000 pre-LONG_ROUNDS HP -> 520,000 scaled (aligned within 1.13× of 5-5); 144s -> 360s scaled clock.
    rules: {
      attributes: A3, shadingSurge: true, boardSize: 15, timer: 144, hearts: 22, startingHints: 5,
    },
    foes: [
      {
        enemy: 'Chrono-Architect Zero',
        alienSlug: 'chrono-architect-zero',
        name: 'Chrono-Architect Zero',
        hp: 208000,
        dimensions: FINALE_BOSS_DIMENSIONS['chrono-architect-zero'],
        parry: FINALE_BOSS_PARRIES['chrono-architect-zero'],
        taunt: FINALE_BOSS_PROFILES['chrono-architect-zero'].taunt,
      },
    ],
    coinMultiplier: 8, difficulty: 5,
    rewards: { star1: { weapons: ['collectors-album', 'long-fuse'] }, star2: { weapons: ['hot-potato', 'neat-freak'] }, star3: { weapons: ['keystone-crown'] } },
    recommended: ['Sly Fox', 'Axolotl', 'March Hare'],
  },
];

// ════════════════════ SIDE BRANCHES — bonus trials & elites ════════════════════
// Secret until they open from the level they attach to (`branchOf`):
// - Practice (`1-4D`) opens on clearing `1-4` (Main Objective).
// - Every campaign secret area opens on clearing its parent AND completing its
//   designated Optional Challenge (`unlockChallengeId`) on that parent level.
export const BRANCH_STAR_REQUIREMENT = 1;

const BRANCHES: LevelInput[] = [
  // World 1
  {
    id: '1-5F', branchOf: '1-6', unlockChallengeId: '1-6:rainbow', biome: 'meadow', name: 'Fox Den', introduces: 'fighter_fire',
    // Fighter trial: chain Matches inside 6.5 s. Branches off 1-6; balanced for World 1 builds (1,600 HP, below 1-10 Boss 2,700 HP).
    rules: { attributes: A3, boardSize: 12, moves: 17, hearts: 3 },
    foes: [{ enemy: 'Pounce-Bloop', alienSlug: 'pounce-bloop', hp: 1600, taunt: 'Don’t stall, fuzzy! My garden-gnome radar counts down fast!' }],
    coinMultiplier: 1.4, difficulty: 2,
    rewards: { star1: {}, star2: { weapons: ['snowball'] }, star3: { weapons: ['rainbow-charm'] } },
    recommended: ['Sly Fox'],
  },
  // World 2
  {
    id: '2-5C', branchOf: '2-6', unlockChallengeId: '2-6:powered-up', biome: 'woods', name: 'Corgi\'s Yard', introduces: 'fighter_growth',
    // Fighter trial: every bonus card Corgi fetches is another bonus card. Field Stone (★★) widens the yard.
    rules: { attributes: A3, timer: 68, hearts: 4, startingHints: 1 },
    foes: [{ name: 'Napper-Tug', alienSlug: 'napper-tug', icon: 'lorc/linked-rings', hp: 2660, taunt: 'Fetch bonus cards? In this cosmic humidity? Good luck!' }],
    coinMultiplier: 2, difficulty: 3,
    rewards: { star1: { weapons: ['wild-card'] }, star2: { weapons: ['field-stone'] }, star3: { weapons: ['growth-seed'] } },
    recommended: ['Corgi'],
  },
  {
    id: '2-8B', branchOf: '2-8', unlockChallengeId: '2-8:steady-hands', biome: 'woods', name: 'Panda\'s Grove', introduces: 'fighter_grudge',
    // Fighter trial: risk dropping to 1 heart to activate Panda's 2× Last Stand damage for huge hits. Mending Charm (★★) gives an escape hatch.
    rules: { attributes: A3, timer: 68, hearts: 5, startingHints: 1 },
    foes: [{ name: 'Ram-Grudge', alienSlug: 'ram-grudge', icon: 'lorc/fist', hp: 3040, taunt: 'Drop down to 1 heart if you dare, Panda—let’s see that Last Stand!' }],
    coinMultiplier: 2.1, difficulty: 3,
    rewards: { star1: { weapons: ['war-drum'] }, star2: { weapons: ['mending-charm'] }, star3: { weapons: ['bounty-poster'] } },
    recommended: ['Panda'],
  },
  {
    id: '2-9P', branchOf: '2-9', unlockChallengeId: '2-9:almost-twins', biome: 'woods', name: 'Ice Floe', introduces: 'fighter_foresight',
    // Fighter trial: the hawk races the clock; every Rainbow freezes it. Time Drop (★★) buys more hunting time.
    rules: { attributes: A3, timer: 74, hearts: 5, startingHints: 1 },
    foes: [{ enemy: 'Chrono-Swoop', alienSlug: 'chrono-swoop', hp: 4300, taunt: 'Clock’s ticking 35% faster! Freeze it with Rainbows if you can catch me!' }],
    coinMultiplier: 2.2, difficulty: 3,
    rewards: { star1: { weapons: ['rainbow-charm'] }, star2: { weapons: ['time-drop'] }, star3: { weapons: ['bounty-poster'] } },
    recommended: ['Emperor Penguin'],
  },
  // World 3
  {
    id: '3-3E', branchOf: '3-3', unlockChallengeId: '3-3:haymaker', biome: 'canyon', name: 'Detonator Bay', introduces: 'bomb_swarm',
    // Drop Surge so Detonator Swarm-Pods + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 80, hearts: 18, startingHints: 2 },
    foes: [{ enemy: 'Detonator Swarm-Pods', alienSlug: 'detonator-swarm-pods', hp: 32000, taunt: 'Tick! Tick! Tick! Fire fizzles out on us—defuse our bomb pods fast!' }],
    coinMultiplier: 4, difficulty: 5,
    rewards: { star1: { weapons: ['greedy-chest'] }, star2: { weapons: ['rally-horn'], swapLens: 'lens:marked-trigger' }, star3: { weapons: ['tar-pit'] } },
    recommended: ['Emperor Penguin'],
  },
  {
    id: '3-3E2', branchOf: '3-3E', unlockChallengeId: '3-3E:pod-defusal', biome: 'canyon', name: 'Circuit Trap', introduces: 'cobra',
    // Chained elite: snares + Venomous Cobra (any-parry Stalker) = 2 pressures; defuse 4 traps.
    rules: { attributes: A3, boardSize: 15, timer: 92, hearts: 11, startingHints: 2, hazards: { snares: { every: 5 } } },
    foes: [{ enemy: 'Fang-Circuit', alienSlug: 'fang-circuit', hp: 27200, taunt: 'Every card a circuit! Every circuit a ticking fuse—hiss-zap!' }],
    coinMultiplier: 4.4, difficulty: 5,
    rewards: { star1: { weapons: ['twin-seed'] }, star2: { weapons: ['blast-powder'] }, star3: { weapons: ['connector'] } },
    recommended: ['Emperor Penguin', 'Panda'],
  },
  {
    id: '3-5P', branchOf: '3-5', unlockChallengeId: '3-5:shape-sweep', biome: 'canyon', name: 'Axolotl\'s Lagoon', introduces: 'fighter_oracle',
    // Fighter trial: the crab douses fire builds; Axolotl does not need any. Surge + Counter-Parry = 2 pressures.
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 80, hearts: 5, startingHints: 2 },
    foes: [{ enemy: 'Hydro-Pinch', alienSlug: 'hydro-pinch', hp: 9400, taunt: 'Bring fire! I dare ya! My splash-dome douses flames in a snap!' }],
    coinMultiplier: 3, difficulty: 4,
    rewards: { star1: { weapons: ['echo-stone'] }, star2: { weapons: ['crystal-orb'] }, star3: { weapons: ['time-drop'] } },
    recommended: ['Axolotl'],
  },
  {
    id: '3-8E', branchOf: '3-8', unlockChallengeId: '3-8:spectrum-shift', biome: 'canyon', name: 'The Deep', introduces: 'deep_dark',
    // Drop Surge so Nightmare Squid + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 86, hearts: 7, startingHints: 2 },
    foes: [{ enemy: 'Ink-Nebula', alienSlug: 'ink-nebula', hp: 16000, taunt: 'Down in my space-ink cloud, cards flip dark and shuffle on beat!' }],
    coinMultiplier: 4.2, difficulty: 5,
    rewards: { star1: { weapons: ['fog-lantern'] }, star2: { weapons: ['catalyst-prism'] }, star3: { weapons: ['amplifier-coil'], swapLens: 'lens:bolt-trigger' } },
    recommended: ['Corgi', 'Axolotl'],
  },
  // World 4
  {
    id: '4-2E', branchOf: '4-2', unlockChallengeId: '4-2:speed-chain', biome: 'peaks', name: 'Slam Arena', introduces: 'instant_death',
    // Drop Surge; Slam-Cortex Heavy Slam (−2♥) + Counter-Parry = 2 pressures!
    rules: { attributes: A3, boardSize: 15, moves: 14, hearts: 10, startingHints: 3 },
    foes: [{ enemy: 'Slam-Cortex', alienSlug: 'slam-cortex', hp: 58000, taunt: 'NEVER skip brain day! Pause 30 seconds and feel my 2× Gravity Slam!' }],
    coinMultiplier: 5, difficulty: 5,
    rewards: { star1: { weapons: ['devils-bargain'] }, star2: { weapons: ['mirror-shard'] }, star3: { weapons: ['war-drum'], swapLens: 'lens:hurt-trigger' } },
    recommended: ['Sly Fox', 'Orange Tabby'],
  },
  {
    id: '4-2E2', branchOf: '4-2E', unlockChallengeId: '4-2E:steady-bear', biome: 'peaks', name: 'Pulse Ridge', introduces: 'savage',
    // Chained elite: drop Surge; Counter-Parry + Time Bombs = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 120, hearts: 11, startingHints: 3, hazards: { timeBombs: { every: 12, seconds: 16 } } },
    foes: [{ enemy: 'Razor-Pulse', alienSlug: 'razor-pulse', hp: 14600, taunt: 'Faster! FASTER! My 50% turbo-clock & Orange claws shred slow hands!' }],
    coinMultiplier: 5.5, difficulty: 5,
    rewards: { star1: { weapons: ['collectors-album', 'tightrope'] }, star2: { weapons: ['odd-one-out'] }, star3: { weapons: ['greedy-chest'] } },
    recommended: ['Sly Fox'],
  },
  {
    id: '4-5E', branchOf: '4-5', unlockChallengeId: '4-5:clean-verdict', biome: 'peaks', name: 'Sentinel Ruins', introduces: 'double_armor',
    rules: { attributes: A3, shadingSurge: true, boardSize: 15, timer: 84, hearts: 10, startingHints: 3 },
    foes: [{ enemy: 'Monolith-Brain', alienSlug: 'monolith-brain', hp: 19600, taunt: 'Two triple-armored shields! Zero weaknesses! Up-Up-Down-Down-SLAM!' }],
    coinMultiplier: 5, difficulty: 5,
    rewards: { star1: { weapons: ['hot-potato', 'wild-card'] }, star2: { weapons: ['glass-sword'] }, star3: { weapons: ['tar-pit'], swapLens: 'lens:heal-trigger' } },
    recommended: ['Panda', 'Sly Fox'],
  },
  {
    id: '4-7E', branchOf: '4-7', unlockChallengeId: '4-7:link-storm', biome: 'peaks', name: 'Hoarder\'s Vault', introduces: 'elite',
    // Drop Surge so Vault-Beav + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 86, hearts: 6, startingHints: 3 },
    foes: [{ enemy: 'Vault-Beav', alienSlug: 'vault-beav', hp: 48800, taunt: 'Mine! Mine! Also mine! Every 18 seconds another card enters MY vault!' }],
    coinMultiplier: 5.2, difficulty: 5,
    rewards: { star1: { weapons: ['tightrope'] }, star2: { weapons: ['rust'] }, star3: { weapons: ['understudy'], swapLens: 'lens:trait-bolt' } },
    recommended: ['Corgi'],
  },
  {
    id: '4-7E2', branchOf: '4-7E', unlockChallengeId: '4-7E:vault-breaker', biome: 'peaks', name: 'Oracle Chamber', introduces: 'abyss',
    // Chained elite: drop Surge & redundant snares so Abyssal Octopus + Counter-Parry = 2 pressures.
    rules: { attributes: A3, boardSize: 15, timer: 94, hearts: 26, startingHints: 3 },
    foes: [{ enemy: 'Octo-Oracle', alienSlug: 'octo-oracle', hp: 32000, taunt: 'Eight psychic arms! Zero light! Shuffle, countdown, and ENCORE!' }],
    coinMultiplier: 5.8, difficulty: 5,
    rewards: { star1: { weapons: ['long-fuse', 'encore-mask'] }, star2: { weapons: ['flint-spark', 'web-weaver'] }, star3: { weapons: ['amplifier-coil', 'connector'] } },
    recommended: ['Corgi', 'Axolotl'],
  },
];

/**
 * World 1 ramps smoothly in length from `1.0×` at `1-2` (9 moves) up to `~1.9×` at `1-10` (23 moves),
 * reaching `2.0×` battle length at World 2 Level 1 (`2-1`) and holding `2.0×` from World 2 through
 * World 5 (`foeHp: 2.5, timer: 2.5, moves: 2.0` — exact 2× of prior `1.25×` runtime budgets, keeping
 * W2–5 fights rich at 165–240s, `4-2E` at 28 moves, and World 4–5 bosses at 360–415s).
 */
export const LONG_ROUNDS = { fromWorldAfter: 'meadow' as const, foeHp: 2.5, timer: 2.5, moves: 2.0 } as const;

const withRoundLength = (l: LevelInput): LevelInput =>
  l.biome === LONG_ROUNDS.fromWorldAfter
    ? l
    : {
        ...l,
        foes: l.foes.map(f => ({ ...f, hp: Math.round(f.hp * LONG_ROUNDS.foeHp) })),
        rules: {
          ...l.rules,
          ...(l.rules.timer ? { timer: Math.round(l.rules.timer * LONG_ROUNDS.timer) } : {}),
          ...(l.rules.moves ? { moves: Math.round(l.rules.moves * LONG_ROUNDS.moves) } : {}),
        },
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
    rules: { attributes: A2, boardSize: 9, hearts: 3, sandbox: true, startingHints: 3, extraEvolutionDurationMs: 4000 },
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

/** Designated Optional Challenge ID on `level.branchOf` that opens this secret side path (undefined for Practice, which opens on clear). */
export const branchUnlockChallengeId = (level: Pick<LevelDef, 'rules' | 'unlockChallengeId'>): string | undefined =>
  level.rules.sandbox ? undefined : level.unlockChallengeId;

/** Full Optional Challenge definition on `level.branchOf` that opens this secret side path, if any. */
export const branchUnlockChallenge = (
  level: Pick<LevelDef, 'branchOf' | 'rules' | 'unlockChallengeId'>
): LevelChallengeDef | undefined => {
  const chId = branchUnlockChallengeId(level);
  if (!level.branchOf || !chId) return undefined;
  const parent = EVERY_LEVEL.find(x => x.id === level.branchOf);
  return parent?.challenges?.find(c => c.id === chId);
};

/** Challenge objective requirement on its parent to open a side path (0 for practice, which opens on clear; 1 for objective-gated secret branches). */
export const branchStars = (level: LevelDef): number => {
  if (level.rules.sandbox || !branchUnlockChallengeId(level)) return 0;
  return level.opensAt ?? BRANCH_STAR_REQUIREMENT;
};

/** True when a save has cleared `levelId` (via `clearedLevels` or legacy `stars >= 1`). */
const hasClearedParent = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>,
  levelId: string
): boolean => Boolean(save.clearedLevels?.includes(levelId) || (save.stars[levelId] ?? 0) >= 1);

/**
 * A side path the player has not opened yet: it is not on the map, and nothing should name it.
 * Every secret area opens solely from the level it attaches to (`branchOf`):
 *  - Practice (`1-4D`): clear `1-4` (Main Objective).
 *  - Campaign secret areas: clear `branchOf` AND complete its designated Optional Challenge (`unlockChallengeId`).
 */
export const isPathHidden = (
  level: LevelDef,
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'unlockedFighters' | 'clearedLevels' | 'completedChallenges'>>
): boolean => {
  if (!level.branchOf) return false;
  const parent = EVERY_LEVEL.find(x => x.id === level.branchOf);
  if (parent?.branchOf && isPathHidden(parent, save)) return true;
  if (!hasClearedParent(save, level.branchOf)) return true;
  const requiredChallengeId = branchUnlockChallengeId(level);
  if (requiredChallengeId) {
    const done = save.completedChallenges?.[level.branchOf];
    if (!done || !done.includes(requiredChallengeId)) return true;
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
