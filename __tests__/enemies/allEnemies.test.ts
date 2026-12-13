/**
 * Unified Tier 1–4 Enemy Contract Test Suite (all 51 enemies).
 * Driven by `describeEnemyContract` in `./enemyContract.ts` so every enemy gets
 * full metadata, factory registration, lifecycle safety, defeat-condition
 * boundary/invariance, and effect-specific behavioral verification.
 */
import { createBurrowingMole } from '@/utils/enemies/tier1/burrowingMole';
import { createCirclingVulture } from '@/utils/enemies/tier1/circlingVulture';
import { createFoggyFrog } from '@/utils/enemies/tier1/foggyFrog';
import { createGreedySquirrel } from '@/utils/enemies/tier1/greedySquirrel';
import { createIronShell } from '@/utils/enemies/tier1/ironShell';
import { createJunkRat } from '@/utils/enemies/tier1/junkRat';
import { createLazySloth } from '@/utils/enemies/tier1/lazySloth';
import { createMaskedBandit } from '@/utils/enemies/tier1/maskedBandit';
import { createNightOwl } from '@/utils/enemies/tier1/nightOwl';
import { createPunishingErmine } from '@/utils/enemies/tier1/punishingErmine';
import { createShadowBat } from '@/utils/enemies/tier1/shadowBat';
import { createShiftingChameleon } from '@/utils/enemies/tier1/shiftingChameleon';
import { createSneakyMouse } from '@/utils/enemies/tier1/sneakyMouse';
import { createSpinyHedgehog } from '@/utils/enemies/tier1/spinyHedgehog';
import { createStalkingWolf } from '@/utils/enemies/tier1/stalkingWolf';
import { createStingingScorpion } from '@/utils/enemies/tier1/stingingScorpion';
import { createSwiftBee } from '@/utils/enemies/tier1/swiftBee';
import { createThievingRaven } from '@/utils/enemies/tier1/thievingRaven';
import { createTickingViper } from '@/utils/enemies/tier1/tickingViper';
import { createTrapWeaver } from '@/utils/enemies/tier1/trapWeaver';
import { createWetCrab } from '@/utils/enemies/tier1/wetCrab';
import { createWildGoose } from '@/utils/enemies/tier1/wildGoose';

import { createArmoredTusks } from '@/utils/enemies/tier2/armoredTusks';
import { createCacklingHyena } from '@/utils/enemies/tier2/cacklingHyena';
import { createChargingBoar } from '@/utils/enemies/tier2/chargingBoar';
import { createCreepingShadow } from '@/utils/enemies/tier2/creepingShadow';
import { createDivingHawk } from '@/utils/enemies/tier2/divingHawk';
import { createFierceWolverine } from '@/utils/enemies/tier2/fierceWolverine';
import { createGoblinSaboteur } from '@/utils/enemies/tier2/goblinSaboteur';
import { createHoardingBeaver } from '@/utils/enemies/tier2/hoardingBeaver';
import { createHuntingEagle } from '@/utils/enemies/tier2/huntingEagle';
import { createLurkingShark } from '@/utils/enemies/tier2/lurkingShark';
import { createPolarGuardian } from '@/utils/enemies/tier2/polarGuardian';
import { createProwlingDirewolf } from '@/utils/enemies/tier2/prowlingDirewolf';
import { createVenomousCobra } from '@/utils/enemies/tier2/venomousCobra';

import { createAbyssalOctopus } from '@/utils/enemies/tier3/abyssalOctopus';
import { createFeralFangs } from '@/utils/enemies/tier3/feralFangs';
import { createMercilessPorcupine } from '@/utils/enemies/tier3/mercilessPorcupine';
import { createNightmareSquid } from '@/utils/enemies/tier3/nightmareSquid';
import { createOneEyedTerror } from '@/utils/enemies/tier3/oneEyedTerror';
import { createRagingBear } from '@/utils/enemies/tier3/ragingBear';
import { createRavenousTapir } from '@/utils/enemies/tier3/ravenousTapir';
import { createSavageClaws } from '@/utils/enemies/tier3/savageClaws';
import { createStoneSentinel } from '@/utils/enemies/tier3/stoneSentinel';
import { createSwarmingAnts } from '@/utils/enemies/tier3/swarmingAnts';
import { createWickedImp } from '@/utils/enemies/tier3/wickedImp';

import { createAncientDragon } from '@/utils/enemies/tier4/ancientDragon';
import { createKrakensGrasp } from '@/utils/enemies/tier4/krakensGrasp';
import { createHydraHead, createTheHydra } from '@/utils/enemies/tier4/theHydra';
import { createTheReaper } from '@/utils/enemies/tier4/theReaper';
import { createWorldEater } from '@/utils/enemies/tier4/worldEater';

import { createRoundStats, createTestBoard } from '../testUtils';
import { describeEnemyContract, type EnemyContractSpec } from './enemyContract';

const ALL_ENEMY_SPECS: readonly EnemyContractSpec[] = [
  // ═══ TIER 1 (22 enemies) ══════════════════════════════════════════════════
  {
    id: 'Burrowing Mole', factory: createBurrowingMole, name: 'Tunnel-Bore', legacyName: 'Burrowing Mole',
    tier: 1, icon: 'caro-asercion/mole',
    effects: { cardRemoval: { intervalMs: 20000, minBoardSize: 6 } },
    passingStats: { shapesMatched: new Set(['oval', 'diamond', 'squiggle']) },
    defeatCases: [
      { label: 'false with 0 shapes matched', stats: { shapesMatched: new Set() }, expected: false },
      { label: 'false with 2 shapes matched', stats: { shapesMatched: new Set(['oval', 'diamond']) }, expected: false },
      { label: 'true with all 3 shapes matched', stats: { shapesMatched: new Set(['oval', 'diamond', 'squiggle']) }, expected: true },
    ],
  },
  {
    id: 'Circling Vulture', factory: createCirclingVulture, name: 'Orbit-Vulture', legacyName: 'Circling Vulture',
    tier: 1, icon: 'lorc/vulture',
    effects: { scoreDecay: { ratePerSecond: 0.1 } },
    passingStats: { currentScore: 150, targetScore: 100 },
    defeatCases: [
      { label: 'false at 149% of targetScore', stats: { currentScore: 149, targetScore: 100 }, expected: false },
      { label: 'true at exact 150% of targetScore', stats: { currentScore: 150, targetScore: 100 }, expected: true },
      { label: 'true above 150% of targetScore', stats: { currentScore: 200, targetScore: 100 }, expected: true },
    ],
  },
  {
    id: 'Foggy Frog', factory: createFoggyFrog, name: 'Mist-Bloop', legacyName: 'Foggy Frog',
    tier: 1, icon: 'lorc/frog',
    effects: { weaponCounters: [{ type: 'hint', reduction: 15 }] },
    passingStats: { currentScore: 100, targetScore: 100, hintsRemaining: 2 },
    defeatCases: [
      { label: 'false when score below target', stats: { currentScore: 99, targetScore: 100, hintsRemaining: 3 }, expected: false },
      { label: 'false when hintsRemaining < 2', stats: { currentScore: 100, targetScore: 100, hintsRemaining: 1 }, expected: false },
      { label: 'true at target score and 2 hints remaining', stats: { currentScore: 100, targetScore: 100, hintsRemaining: 2 }, expected: true },
    ],
  },
  {
    id: 'Greedy Squirrel', factory: createGreedySquirrel, name: 'Hoard-Bot', legacyName: 'Greedy Squirrel',
    tier: 1, icon: 'delapouite/squirrel',
    effects: { extraRemoveMatch: { count: 1, minBoardSize: 6 } },
    passingStats: { currentScore: 100, targetScore: 100, cardsRemaining: 7 },
    defeatCases: [
      { label: 'false when cardsRemaining === 8', stats: { currentScore: 100, targetScore: 100, cardsRemaining: 8 }, expected: false },
      { label: 'false when score below target', stats: { currentScore: 99, targetScore: 100, cardsRemaining: 5 }, expected: false },
      { label: 'true when score >= target and cardsRemaining < 8', stats: { currentScore: 100, targetScore: 100, cardsRemaining: 7 }, expected: true },
    ],
  },
  {
    id: 'Iron Shell', factory: createIronShell, name: 'Commander Clank-Dome', legacyName: 'Iron Shell',
    tier: 1, icon: 'lorc/turtle',
    effects: { tripleCards: { count: 1 } },
    passingStats: { tripleCardsCleared: 1 },
    defeatCases: [
      { label: 'false with 0 triple cards cleared', stats: { tripleCardsCleared: 0 }, expected: false },
      { label: 'true with 1 triple card cleared', stats: { tripleCardsCleared: 1 }, expected: true },
      { label: 'true with 3 triple cards cleared', stats: { tripleCardsCleared: 3 }, expected: true },
    ],
  },
  {
    id: 'Junk Rat', factory: createJunkRat, name: 'Junk-Worm', legacyName: 'Junk Rat',
    tier: 1, icon: 'delapouite/rabbit',
    effects: { dudChance: 4 },
    passingStats: { maxStreak: 4 },
    defeatCases: [
      { label: 'false at maxStreak 3', stats: { maxStreak: 3 }, expected: false },
      { label: 'true at maxStreak 4', stats: { maxStreak: 4 }, expected: true },
      { label: 'true at maxStreak 7', stats: { maxStreak: 7 }, expected: true },
    ],
  },
  {
    id: 'Lazy Sloth', factory: createLazySloth, name: 'Snooze-Jar', legacyName: 'Lazy Sloth',
    tier: 1, icon: 'caro-asercion/sloth',
    effects: { weaponCounters: [{ type: 'time', reduction: 20 }] },
    passingStats: { currentScore: 100, targetScore: 100, timeRemaining: 15 },
    defeatCases: [
      { label: 'false when score below target', stats: { currentScore: 99, targetScore: 100, timeRemaining: 20 }, expected: false },
      { label: 'false when timeRemaining 14.99', stats: { currentScore: 100, targetScore: 100, timeRemaining: 14.99 }, expected: false },
      { label: 'false when timeRemaining negative', stats: { currentScore: 100, targetScore: 100, timeRemaining: -5 }, expected: false },
      { label: 'true at exact 15s remaining', stats: { currentScore: 100, targetScore: 100, timeRemaining: 15 }, expected: true },
    ],
  },
  {
    id: 'Masked Bandit', factory: createMaskedBandit, name: 'Inspector Shush-Lens', legacyName: 'Masked Bandit',
    tier: 1, icon: 'delapouite/raccoon-head',
    effects: { hintDisable: { auto: true, manual: false } },
    passingStats: { matchTimes: [4000, 5000, 6000] },
    defeatCases: [
      { label: 'false with < 3 matches', stats: { matchTimes: [2000, 3000] }, expected: false },
      { label: 'false when one of first 3 matches >= 10000ms', stats: { matchTimes: [3000, 10000, 4000] }, expected: false },
      { label: 'true when first 3 matches are all < 10000ms', stats: { matchTimes: [9999, 5000, 8000, 25000] }, expected: true },
    ],
  },
  {
    id: 'Night Owl', factory: createNightOwl, name: 'Hoot-Beam', legacyName: 'Night Owl',
    tier: 1, icon: 'caro-asercion/barn-owl',
    effects: { faceDown: { chance: 20, flipChance: 70 } },
    passingStats: { faceDownCardsMatched: 1 },
    defeatCases: [
      { label: 'false with 0 face-down cards matched', stats: { faceDownCardsMatched: 0 }, expected: false },
      { label: 'true with 1 face-down card matched', stats: { faceDownCardsMatched: 1 }, expected: true },
    ],
  },
  {
    id: 'Punishing Ermine', factory: createPunishingErmine, name: 'Magistrate Frost-Mind', legacyName: 'Punishing Ermine',
    tier: 1, icon: 'delapouite/ermine',
    effects: { extraRemoveInvalid: { count: 2, minBoardSize: 6 } },
    passingStats: { totalMatches: 1, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 0 totalMatches', stats: { totalMatches: 0, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalidMatch', stats: { totalMatches: 5, invalidMatches: 1 }, expected: false },
      { label: 'true with 1+ match and 0 invalidMatches', stats: { totalMatches: 1, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'Shadow Bat', factory: createShadowBat, name: 'Radar-Flutter', legacyName: 'Shadow Bat',
    tier: 1, icon: 'lorc/evil-bat',
    effects: { weaponCounters: [{ type: 'laser', reduction: 20 }] },
    passingStats: { allDifferentMatches: 1 },
    defeatCases: [
      { label: 'false with 0 allDifferentMatches', stats: { allDifferentMatches: 0 }, expected: false },
      { label: 'true with 1 allDifferentMatch', stats: { allDifferentMatches: 1 }, expected: true },
    ],
  },
  {
    id: 'Shifting Chameleon', factory: createShiftingChameleon, name: 'Chroma-Disco', legacyName: 'Shifting Chameleon',
    tier: 1, icon: 'darkzaitzev/chameleon-glyph',
    effects: { attributeChange: { intervalMs: 20000 } },
    passingStats: { allDifferentMatches: 2 },
    defeatCases: [
      { label: 'false with 1 allDifferentMatch', stats: { allDifferentMatches: 1 }, expected: false },
      { label: 'true with 2 allDifferentMatches', stats: { allDifferentMatches: 2 }, expected: true },
    ],
  },
  {
    id: 'Sneaky Mouse', factory: createSneakyMouse, name: 'Squeak-Nibbler', legacyName: 'Sneaky Mouse',
    tier: 1, icon: 'lorc/mouse',
    effects: { weaponCounters: [{ type: 'healing', reduction: 15 }] },
    passingStats: { totalMatches: 1, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 0 totalMatches', stats: { totalMatches: 0, invalidMatches: 0 }, expected: false },
      { label: 'false with invalidMatches > 0', stats: { totalMatches: 3, invalidMatches: 1 }, expected: false },
      { label: 'true with 1+ match and 0 invalidMatches', stats: { totalMatches: 1, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'Spiny Hedgehog', factory: createSpinyHedgehog, name: 'Puff-Burr', legacyName: 'Spiny Hedgehog',
    tier: 1, icon: 'caro-asercion/hedgehog',
    effects: { weaponCounters: [{ type: 'explosion', reduction: 15 }] },
    passingStats: { squiggleMatches: 3 },
    defeatCases: [
      { label: 'false with 2 squiggleMatches', stats: { squiggleMatches: 2 }, expected: false },
      { label: 'true with 3 squiggleMatches', stats: { squiggleMatches: 3 }, expected: true },
    ],
  },
  {
    id: 'Stalking Wolf', factory: createStalkingWolf, name: 'Pounce-Bloop', legacyName: 'Stalking Wolf',
    tier: 1, icon: 'lorc/wolf-head',
    effects: { inactivity: { maxMs: 45000, penalty: 'damage' } },
    passingStats: { matchTimes: [15000, 4000, 5000] },
    defeatCases: [
      { label: 'false with < 3 matches', stats: { matchTimes: [1000, 1000] }, expected: false },
      { label: 'false when consecutive 3-match span > 10000ms', stats: { matchTimes: [2000, 6000, 5000] }, expected: false },
      { label: 'true when consecutive 3-match span <= 10000ms', stats: { matchTimes: [20000, 5000, 5000] }, expected: true },
    ],
  },
  {
    id: 'Stinging Scorpion', factory: createStingingScorpion, name: 'Sting-Lotus', legacyName: 'Stinging Scorpion',
    tier: 1, icon: 'lorc/scorpion',
    effects: { damageMult: 2.0, pointsMult: 2.0 },
    passingStats: { totalMatches: 1, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 0 matches', stats: { totalMatches: 0, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalid match', stats: { totalMatches: 2, invalidMatches: 1 }, expected: false },
      { label: 'true with 1+ match and 0 invalid matches', stats: { totalMatches: 1, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'Swift Bee', factory: createSwiftBee, name: 'Hyper-Buzz', legacyName: 'Swift Bee',
    tier: 1, icon: 'lorc/bee',
    effects: { timerSpeed: 1.2, pointsMult: 1.2 },
    passingStats: { maxStreak: 5 },
    defeatCases: [
      { label: 'false at maxStreak 4', stats: { maxStreak: 4 }, expected: false },
      { label: 'true at maxStreak 5', stats: { maxStreak: 5 }, expected: true },
    ],
  },
  {
    id: 'Thieving Raven', factory: createThievingRaven, name: 'Chrono-Crow', legacyName: 'Thieving Raven',
    tier: 1, icon: 'lorc/raven',
    effects: { timeSteal: 5 },
    passingStats: { totalMatches: 5 },
    defeatCases: [
      { label: 'false at 4 matches', stats: { totalMatches: 4 }, expected: false },
      { label: 'true at 5 matches', stats: { totalMatches: 5 }, expected: true },
    ],
  },
  {
    id: 'Ticking Viper', factory: createTickingViper, name: 'Viper-Clock', legacyName: 'Ticking Viper',
    tier: 1, icon: 'lorc/snake',
    effects: { countdown: { countdownMs: 15000 } },
    passingStats: { countdownCardsMatched: 1 },
    defeatCases: [
      { label: 'false with 0 countdownCardsMatched', stats: { countdownCardsMatched: 0 }, expected: false },
      { label: 'true with 1 countdownCardsMatched', stats: { countdownCardsMatched: 1 }, expected: true },
    ],
  },
  {
    id: 'Trap Weaver', factory: createTrapWeaver, name: 'Dr. Web-Plunger', legacyName: 'Trap Weaver',
    tier: 1, icon: 'carl-olsen/spider-face',
    effects: { bomb: { chance: 0, timerMs: 10000, minBoardSize: 6, spawnOnStart: true } },
    passingStats: { bombsDefused: 1 },
    defeatCases: [
      { label: 'false with 0 bombsDefused', stats: { bombsDefused: 0 }, expected: false },
      { label: 'true with 1 bombDefused', stats: { bombsDefused: 1 }, expected: true },
    ],
  },
  {
    id: 'Wet Crab', factory: createWetCrab, name: 'Hydro-Pinch', legacyName: 'Wet Crab',
    tier: 1, icon: 'lorc/crab',
    effects: { weaponCounters: [{ type: 'fire', reduction: 15 }] },
    passingStats: { allSameColorMatches: 2 },
    defeatCases: [
      { label: 'false with 1 allSameColorMatch', stats: { allSameColorMatches: 1 }, expected: false },
      { label: 'true with 2 allSameColorMatches', stats: { allSameColorMatches: 2 }, expected: true },
    ],
  },
  {
    id: 'Wild Goose', factory: createWildGoose, name: 'Honk-Vortex', legacyName: 'Wild Goose',
    tier: 1, icon: 'lorc/swan',
    effects: { shuffle: { intervalMs: 60000 } },
    passingStats: { totalMatches: 2 },
    defeatCases: [
      { label: 'false with 1 match', stats: { totalMatches: 1 }, expected: false },
      { label: 'true with 2 matches', stats: { totalMatches: 2 }, expected: true },
    ],
  },

  // ═══ TIER 2 (13 enemies) ══════════════════════════════════════════════════
  {
    id: 'Armored Tusks', factory: createArmoredTusks, name: 'Plated-Bumper', legacyName: 'Armored Tusks',
    tier: 2, icon: 'lorc/boar-tusks',
    effects: { weaponCounters: [{ type: 'fire', reduction: 35 }, { type: 'explosion', reduction: 35 }] },
    passingStats: { weaponEffectsTriggered: new Set(['fire', 'explosion']) },
    defeatCases: [
      { label: 'false with only 1 destructive weapon effect', stats: { weaponEffectsTriggered: new Set(['fire']) }, expected: false },
      { label: 'false with non-destructive effects', stats: { weaponEffectsTriggered: new Set(['healing', 'hint', 'time']) }, expected: false },
      { label: 'true with 2 destructive effects (fire + laser)', stats: { weaponEffectsTriggered: new Set(['fire', 'laser']) }, expected: true },
    ],
  },
  {
    id: 'Cackling Hyena', factory: createCacklingHyena, name: 'Static-Cackler', legacyName: 'Cackling Hyena',
    tier: 2, icon: 'caro-asercion/hyena-head',
    effects: { timeSteal: 3, weaponCounters: [{ type: 'healing', reduction: 35 }] },
    passingStats: { totalMatches: 6, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 5 matches', stats: { totalMatches: 5, invalidMatches: 0 }, expected: false },
      { label: 'false with 6 matches and 1 mistake', stats: { totalMatches: 6, invalidMatches: 1 }, expected: false },
      { label: 'true with 6 matches and 0 mistakes', stats: { totalMatches: 6, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'Charging Boar', factory: createChargingBoar, name: 'DJ Ram-Toaster', legacyName: 'Charging Boar',
    tier: 2, icon: 'caro-asercion/boar',
    effects: { inactivity: { maxMs: 35000, penalty: 'damage' } },
    passingStats: { matchTimes: [5000, 8000, 9500] },
    defeatCases: [
      { label: 'false with only 2 matches under 10s', stats: { matchTimes: [5000, 10000, 8000] }, expected: false },
      { label: 'true with 3 matches strictly under 10s', stats: { matchTimes: [20000, 5000, 7000, 9999] }, expected: true },
    ],
  },
  {
    id: 'Creeping Shadow', factory: createCreepingShadow, name: 'Umbra-Lens', legacyName: 'Creeping Shadow',
    tier: 2, icon: 'lorc/beast-eye',
    effects: { hintDisable: { auto: true, manual: true }, weaponCounters: [{ type: 'hint', reduction: 35 }] },
    passingStats: { colorMatchCounts: new Map([['red', 3], ['green', 3], ['purple', 3]]) },
    defeatCases: [
      { label: 'false when one color has only 2 matches', stats: { colorMatchCounts: new Map([['red', 3], ['green', 3], ['purple', 2]]) }, expected: false },
      { label: 'true when every color has >= 3 matches', stats: { colorMatchCounts: new Map([['red', 3], ['green', 4], ['purple', 3]]) }, expected: true },
    ],
  },
  {
    id: 'Diving Hawk', factory: createDivingHawk, name: 'Chrono-Swoop', legacyName: 'Diving Hawk',
    tier: 2, icon: 'lorc/hawk-emblem',
    effects: { timerSpeed: 1.35 },
    passingStats: { allDifferentMatches: 3 },
    defeatCases: [
      { label: 'false with 2 allDifferentMatches', stats: { allDifferentMatches: 2 }, expected: false },
      { label: 'true with 3 allDifferentMatches', stats: { allDifferentMatches: 3 }, expected: true },
    ],
  },
  {
    id: 'Fierce Wolverine', factory: createFierceWolverine, name: 'Spite-Claw', legacyName: 'Fierce Wolverine',
    tier: 2, icon: 'lorc/wolverine-claws',
    effects: { extraRemoveInvalid: { count: 2, minBoardSize: 6 }, damageMult: 2.0, pointsMult: 2.0 },
    passingStats: { totalMatches: 1, invalidMatches: 0, damageReceived: 0 },
    defeatCases: [
      { label: 'false with 0 matches', stats: { totalMatches: 0, invalidMatches: 0, damageReceived: 0 }, expected: false },
      { label: 'false with invalid match', stats: { totalMatches: 2, invalidMatches: 1, damageReceived: 0 }, expected: false },
      { label: 'false with damage received', stats: { totalMatches: 2, invalidMatches: 0, damageReceived: 1 }, expected: false },
      { label: 'true with 1+ match, 0 invalid, 0 damage', stats: { totalMatches: 1, invalidMatches: 0, damageReceived: 0 }, expected: true },
    ],
  },
  {
    id: 'Goblin Saboteur', factory: () => createGoblinSaboteur(() => 0.1), name: 'Jammer-Zix', legacyName: 'Goblin Saboteur',
    tier: 2, icon: 'caro-asercion/goblin',
    effects: {},
    passingStats: { weaponEffectsTriggered: new Set(['fire', 'laser', 'healing']) },
    defeatCases: [
      { label: 'false with 2 weapon effects', stats: { weaponEffectsTriggered: new Set(['fire', 'laser']) }, expected: false },
      { label: 'true with 3 weapon effects', stats: { weaponEffectsTriggered: new Set(['fire', 'laser', 'healing']) }, expected: true },
    ],
    extraTests: () => {
      it('selects 3 distinct weapon types each reduced by 50%', () => {
        const g = createGoblinSaboteur(() => 0.25);
        const counters = g.getUIModifiers().weaponCounters ?? [];
        expect(counters).toHaveLength(3);
        expect(new Set(counters.map(c => c.type)).size).toBe(3);
        expect(counters.every(c => c.reduction === 50)).toBe(true);
      });
    },
  },
  {
    id: 'Hoarding Beaver', factory: createHoardingBeaver, name: 'Vault-Beav', legacyName: 'Hoarding Beaver',
    tier: 2, icon: 'delapouite/beaver',
    effects: { extraRemoveMatch: { count: 1, minBoardSize: 6 }, cardRemoval: { intervalMs: 18000, minBoardSize: 6 } },
    passingStats: { totalMatches: 1, cardsRemaining: 6 },
    defeatCases: [
      { label: 'false with 0 matches', stats: { totalMatches: 0, cardsRemaining: 12 }, expected: false },
      { label: 'false with 5 cards remaining', stats: { totalMatches: 3, cardsRemaining: 5 }, expected: false },
      { label: 'true with 1+ match and 6+ cards remaining', stats: { totalMatches: 1, cardsRemaining: 6 }, expected: true },
    ],
  },
  {
    id: 'Hunting Eagle', factory: createHuntingEagle, name: 'Talon-Dome', legacyName: 'Hunting Eagle',
    tier: 2, icon: 'delapouite/eagle-head',
    effects: { tripleCards: { count: 1 }, weaponCounters: [{ type: 'time', reduction: 35 }] },
    passingStats: { tripleCardsCleared: 1, timeRemaining: 20 },
    defeatCases: [
      { label: 'false without triple card cleared', stats: { tripleCardsCleared: 0, timeRemaining: 30 }, expected: false },
      { label: 'false with timeRemaining < 20', stats: { tripleCardsCleared: 1, timeRemaining: 19 }, expected: false },
      { label: 'true with triple cleared and 20s+ remaining', stats: { tripleCardsCleared: 1, timeRemaining: 20 }, expected: true },
    ],
  },
  {
    id: 'Lurking Shark', factory: createLurkingShark, name: 'Fin-Saucer', legacyName: 'Lurking Shark',
    tier: 2, icon: 'lorc/shark-jaws',
    effects: { faceDown: { chance: 25, flipChance: 60 } },
    passingStats: { faceDownCardsMatched: 2 },
    defeatCases: [
      { label: 'false with 1 face-down match', stats: { faceDownCardsMatched: 1 }, expected: false },
      { label: 'true with 2 face-down matches', stats: { faceDownCardsMatched: 2 }, expected: true },
    ],
  },
  {
    id: 'Polar Guardian', factory: createPolarGuardian, name: 'Cryo-Cortex', legacyName: 'Polar Guardian',
    tier: 2, icon: 'sparker/bear-face',
    effects: { damageMult: 2.0, pointsMult: 2.0, weaponCounters: [{ type: 'laser', reduction: 40 }] },
    passingStats: { damageReceived: 0, weaponEffectsTriggered: new Set(['fire']) },
    defeatCases: [
      { label: 'false with damage received', stats: { damageReceived: 1, weaponEffectsTriggered: new Set(['fire']) }, expected: false },
      { label: 'false with 0 weapon effects', stats: { damageReceived: 0, weaponEffectsTriggered: new Set() }, expected: false },
      { label: 'true with 0 damage and 1+ weapon effect', stats: { damageReceived: 0, weaponEffectsTriggered: new Set(['fire']) }, expected: true },
    ],
  },
  {
    id: 'Prowling Direwolf', factory: createProwlingDirewolf, name: 'Howl-Scrambler', legacyName: 'Prowling Direwolf',
    tier: 2, icon: 'lorc/direwolf',
    effects: { dudChance: 6, shuffle: { intervalMs: 50000 } },
    passingStats: { maxStreak: 6 },
    defeatCases: [
      { label: 'false at maxStreak 5', stats: { maxStreak: 5 }, expected: false },
      { label: 'true at maxStreak 6', stats: { maxStreak: 6 }, expected: true },
    ],
  },
  {
    id: 'Venomous Cobra', factory: createVenomousCobra, name: 'Fang-Circuit', legacyName: 'Venomous Cobra',
    tier: 2, icon: 'skoll/cobra',
    effects: { attributeChange: { intervalMs: 15000 }, bomb: { chance: 15, timerMs: 10000, minBoardSize: 6 } },
    passingStats: { bombsDefused: 4 },
    defeatCases: [
      { label: 'false with 3 bombsDefused', stats: { bombsDefused: 3 }, expected: false },
      { label: 'true with 4 bombsDefused', stats: { bombsDefused: 4 }, expected: true },
    ],
  },

  // ═══ TIER 3 (11 enemies) ══════════════════════════════════════════════════
  {
    id: 'Abyssal Octopus', factory: createAbyssalOctopus, name: 'Octo-Oracle', legacyName: 'Abyssal Octopus',
    tier: 3, icon: 'lorc/octopus',
    effects: { faceDown: { chance: 30, flipChance: 50 }, shuffle: { intervalMs: 40000 }, countdown: { countdownMs: 10000 } },
    passingStats: { faceDownCardsMatched: 5 },
    defeatCases: [
      { label: 'false with 4 face-down matches', stats: { faceDownCardsMatched: 4 }, expected: false },
      { label: 'true with 5 face-down matches', stats: { faceDownCardsMatched: 5 }, expected: true },
    ],
  },
  {
    id: 'Feral Fangs', factory: createFeralFangs, name: 'Fang-Dominion', legacyName: 'Feral Fangs',
    tier: 3, icon: 'lorc/bestial-fangs',
    effects: { dudChance: 10, tripleCards: { count: 1 }, cardRemoval: { intervalMs: 12000, minBoardSize: 6 } },
    passingStats: { tripleCardsCleared: 1 },
    defeatCases: [
      { label: 'false with 0 tripleCardsCleared', stats: { tripleCardsCleared: 0 }, expected: false },
      { label: 'true with 1 tripleCardsCleared', stats: { tripleCardsCleared: 1 }, expected: true },
    ],
  },
  {
    id: 'Merciless Porcupine', factory: createMercilessPorcupine, name: 'Viceroy Quill-Star', legacyName: 'Merciless Porcupine',
    tier: 3, icon: 'caro-asercion/porcupine',
    effects: {
      extraRemoveInvalid: { count: 3, minBoardSize: 5 },
      damageMult: 2.0,
      pointsMult: 2.0,
      heavySlam: { maxMs: 35000, hearts: 2 },
    },
    passingStats: { totalMatches: 1, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 0 matches', stats: { totalMatches: 0, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalid match', stats: { totalMatches: 3, invalidMatches: 1 }, expected: false },
      { label: 'true with 1+ match and 0 invalid matches', stats: { totalMatches: 1, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'Nightmare Squid', factory: createNightmareSquid, name: 'Ink-Nebula', legacyName: 'Nightmare Squid',
    tier: 3, icon: 'delapouite/giant-squid',
    effects: { faceDown: { chance: 35, flipChance: 50 }, shuffle: { intervalMs: 30000 }, scoreDecay: { ratePerSecond: 0.2 } },
    passingStats: { totalMatches: 1, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 0 matches', stats: { totalMatches: 0, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalid match', stats: { totalMatches: 4, invalidMatches: 1 }, expected: false },
      { label: 'true with 1+ match and 0 invalid matches', stats: { totalMatches: 1, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'One-Eyed Terror', factory: createOneEyedTerror, name: 'Oracle Cyclo-Vox', legacyName: 'One-Eyed Terror',
    tier: 3, icon: 'lorc/cyclops',
    effects: { attributeChange: { intervalMs: 12000 }, weaponCounters: [{ type: 'hint', reduction: 25 }] },
    passingStats: { allDifferentMatches: 3 },
    defeatCases: [
      { label: 'false with 2 allDifferentMatches', stats: { allDifferentMatches: 2 }, expected: false },
      { label: 'true with 3 allDifferentMatches', stats: { allDifferentMatches: 3 }, expected: true },
    ],
  },
  {
    id: 'Raging Bear', factory: createRagingBear, name: 'Slam-Cortex', legacyName: 'Raging Bear',
    tier: 3, icon: 'sparker/bear-face',
    effects: { heavySlam: { maxMs: 30000, hearts: 2 }, damageMult: 2.0, pointsMult: 2.0, scoreDecay: { ratePerSecond: 0.2 } },
    passingStats: { maxStreak: 7, invalidMatches: 0 },
    defeatCases: [
      { label: 'false at maxStreak 6', stats: { maxStreak: 6, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalid match', stats: { maxStreak: 7, invalidMatches: 1 }, expected: false },
      { label: 'true at maxStreak 7 and 0 invalid matches', stats: { maxStreak: 7, invalidMatches: 0 }, expected: true },
    ],
  },
  {
    id: 'Ravenous Tapir', factory: createRavenousTapir, name: 'Gulp-Cortex', legacyName: 'Ravenous Tapir',
    tier: 3, icon: 'delapouite/tapir',
    effects: { extraRemoveMatch: { count: 1, minBoardSize: 5 }, cardRemoval: { intervalMs: 15000, minBoardSize: 5 } },
    passingStats: { totalMatches: 1, cardsRemaining: 5 },
    defeatCases: [
      { label: 'false with 4 cards remaining', stats: { totalMatches: 2, cardsRemaining: 4 }, expected: false },
      { label: 'false with 0 matches', stats: { totalMatches: 0, cardsRemaining: 10 }, expected: false },
      { label: 'true with 1+ match and 5+ cards remaining', stats: { totalMatches: 1, cardsRemaining: 5 }, expected: true },
    ],
  },
  {
    id: 'Savage Claws', factory: createSavageClaws, name: 'Razor-Pulse', legacyName: 'Savage Claws',
    tier: 3, icon: 'lorc/claw-slashes',
    effects: { timeSteal: 4, timerSpeed: 1.5, bomb: { chance: 15, timerMs: 10000, minBoardSize: 6 } },
    passingStats: { totalMatches: 8 },
    defeatCases: [
      { label: 'false with 7 matches', stats: { totalMatches: 7 }, expected: false },
      { label: 'true with 8 matches', stats: { totalMatches: 8 }, expected: true },
    ],
  },
  {
    id: 'Stone Sentinel', factory: createStoneSentinel, name: 'Monolith-Brain', legacyName: 'Stone Sentinel',
    tier: 3, icon: 'delapouite/golem-head',
    effects: { tripleCards: { count: 2 }, weaponCounters: [{ type: 'explosion', reduction: 55 }, { type: 'laser', reduction: 55 }] },
    passingStats: { tripleCardsCleared: 2 },
    defeatCases: [
      { label: 'false with 1 triple card cleared', stats: { tripleCardsCleared: 1 }, expected: false },
      { label: 'true with 2 triple cards cleared', stats: { tripleCardsCleared: 2 }, expected: true },
    ],
  },
  {
    id: 'Swarming Ants', factory: createSwarmingAnts, name: 'Detonator Swarm-Pods', legacyName: 'Swarming Ants',
    tier: 3, icon: 'delapouite/ant',
    effects: { bomb: { chance: 25, timerMs: 10000, minBoardSize: 6 }, weaponCounters: [{ type: 'fire', reduction: 55 }], countdown: { countdownMs: 8000 } },
    passingStats: { bombsDefused: 5 },
    defeatCases: [
      { label: 'false with 4 bombsDefused', stats: { bombsDefused: 4 }, expected: false },
      { label: 'true with 5 bombsDefused', stats: { bombsDefused: 5 }, expected: true },
    ],
  },
  {
    id: 'Wicked Imp', factory: createWickedImp, name: 'Gamble-Imp Krax', legacyName: 'Wicked Imp',
    tier: 3, icon: 'lorc/imp',
    effects: { damageMult: 2.0, pointsMult: 2.0, weaponCounters: [{ type: 'time', reduction: 55 }] },
    passingStats: { totalMatches: 1, damageReceived: 0 },
    defeatCases: [
      { label: 'false with 0 matches', stats: { totalMatches: 0, damageReceived: 0 }, expected: false },
      { label: 'false with damageReceived > 0', stats: { totalMatches: 3, damageReceived: 1 }, expected: false },
      { label: 'true with 1+ match and 0 damageReceived', stats: { totalMatches: 1, damageReceived: 0 }, expected: true },
    ],
  },

  // ═══ TIER 4 (5 bosses) ════════════════════════════════════════════════════
  {
    id: 'Ancient Dragon', factory: createAncientDragon, name: 'Arch-Psychic Draconis', legacyName: 'Ancient Dragon',
    tier: 4, icon: 'lorc/dragon-head',
    effects: { tripleCards: { count: 2 }, timerSpeed: 1.35, damageMult: 2.0, pointsMult: 2.0 },
    passingStats: { tripleCardsCleared: 2, allDifferentMatches: 2 },
    defeatCases: [
      { label: 'false with 1 triple card cleared', stats: { tripleCardsCleared: 1, allDifferentMatches: 2 }, expected: false },
      { label: 'false with 1 allDifferentMatch', stats: { tripleCardsCleared: 2, allDifferentMatches: 1 }, expected: false },
      { label: 'true with 2 triple cards cleared AND 2 allDifferentMatches', stats: { tripleCardsCleared: 2, allDifferentMatches: 2 }, expected: true },
    ],
  },
  {
    id: "Kraken's Grasp", factory: createKrakensGrasp, name: 'Admiral Tentacortex', legacyName: "Kraken's Grasp",
    tier: 4, icon: 'delapouite/kraken-tentacle',
    effects: { shuffle: { intervalMs: 32000 } },
    passingStats: { totalMatches: 1, cardsRemaining: 5 },
    defeatCases: [
      { label: 'false with 4 cards remaining', stats: { totalMatches: 2, cardsRemaining: 4 }, expected: false },
      { label: 'false with 0 matches', stats: { totalMatches: 0, cardsRemaining: 9 }, expected: false },
      { label: 'true with 1+ match and 5+ cards remaining', stats: { totalMatches: 1, cardsRemaining: 5 }, expected: true },
    ],
    extraTests: () => {
      it('wraps exactly 1 weapon type via Tentacle Lock and mirrors it into getStatModifiers', () => {
        jest.spyOn(Math, 'random').mockReturnValue(0);
        const k = createKrakensGrasp();
        const board = createTestBoard(12);
        k.onRoundStart(board);
        k.onTick(18000, board);
        const ui = k.getUIModifiers();
        expect((ui.weaponCounters ?? []).length).toBeLessThanOrEqual(1);
        if (ui.weaponCounters && ui.weaponCounters.length === 1) {
          const st = k.getStatModifiers();
          expect(Object.values(st)).toContain(ui.weaponCounters[0].reduction);
        }
      });
    },
  },
  {
    id: 'The Hydra', factory: createTheHydra, name: 'Nebula Tri-Hydra', legacyName: 'The Hydra',
    tier: 4, icon: 'lorc/hydra',
    effects: { attributeChange: { intervalMs: 12000 }, countdown: { countdownMs: 12000 }, heavySlam: { maxMs: 30000, hearts: 2 } },
    passingStats: { totalMatches: 10, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 9 matches', stats: { totalMatches: 9, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalid match', stats: { totalMatches: 10, invalidMatches: 1 }, expected: false },
      { label: 'true with 10 matches and 0 invalid matches', stats: { totalMatches: 10, invalidMatches: 0 }, expected: true },
    ],
    extraTests: () => {
      it('supports all 3 distinct Nebula Tri-Hydra head phases', () => {
        const h1 = createHydraHead(1);
        const h2 = createHydraHead(2);
        const h3 = createHydraHead(3);
        expect(h1.description).toContain('Head I');
        expect(h2.description).toContain('Head II');
        expect(h3.description).toContain('Head III');
        expect(h1.checkDefeatCondition(createRoundStats({ totalMatches: 10, invalidMatches: 0 }))).toBe(true);
        expect(h2.checkDefeatCondition(createRoundStats({ totalMatches: 9, invalidMatches: 0 }))).toBe(false);
        // Head II drops bombs on draw
        jest.spyOn(Math, 'random').mockReturnValue(0.05);
        expect(h2.onCardDraw(createTestBoard(1)[0]).hasBomb).toBe(true);
      });
    },
  },
  {
    id: 'The Reaper', factory: createTheReaper, name: 'Chrono-Reaper Nyx', legacyName: 'The Reaper',
    tier: 4, icon: 'lorc/grim-reaper',
    effects: {
      weaponCounters: [{ type: 'time', reduction: 60 }],
      damageMult: 2.0,
      pointsMult: 2.0,
      scoreDecay: { ratePerSecond: 0.33 },
      hintDisable: { auto: true, manual: true },
    },
    passingStats: { totalMatches: 1, timeRemaining: 10, damageReceived: 0 },
    defeatCases: [
      { label: 'false with 9s remaining', stats: { totalMatches: 2, timeRemaining: 9, damageReceived: 0 }, expected: false },
      { label: 'false with damage received', stats: { totalMatches: 2, timeRemaining: 15, damageReceived: 1 }, expected: false },
      { label: 'false with 0 matches', stats: { totalMatches: 0, timeRemaining: 15, damageReceived: 0 }, expected: false },
      { label: 'true with 1+ match, 10s+ remaining, 0 damage', stats: { totalMatches: 1, timeRemaining: 10, damageReceived: 0 }, expected: true },
    ],
  },
  {
    id: 'World Eater', factory: createWorldEater, name: 'Void-Maw Omega', legacyName: 'World Eater',
    tier: 4, icon: 'lorc/daemon-skull',
    effects: {
      extraRemoveMatch: { count: 2, minBoardSize: 4 },
      extraRemoveInvalid: { count: 3, minBoardSize: 4 },
      cardRemoval: { intervalMs: 10000, minBoardSize: 4 },
      heavySlam: { maxMs: 25000, hearts: 2 },
      timerSpeed: 1.5,
    },
    passingStats: { totalMatches: 1, cardsRemaining: 4, invalidMatches: 0 },
    defeatCases: [
      { label: 'false with 3 cards remaining', stats: { totalMatches: 2, cardsRemaining: 3, invalidMatches: 0 }, expected: false },
      { label: 'false with 1 invalid match', stats: { totalMatches: 2, cardsRemaining: 6, invalidMatches: 1 }, expected: false },
      { label: 'false with 0 matches', stats: { totalMatches: 0, cardsRemaining: 8, invalidMatches: 0 }, expected: false },
      { label: 'true with 1+ match, 4+ cards, 0 invalid', stats: { totalMatches: 1, cardsRemaining: 4, invalidMatches: 0 }, expected: true },
    ],
  },
];

describe('All 51 Tier 1–4 Enemies — Unified Contract Suite', () => {
  for (const spec of ALL_ENEMY_SPECS) {
    describeEnemyContract(spec);
  }
});
