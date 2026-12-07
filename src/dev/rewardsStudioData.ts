/**
 * Pure deterministic preview builders for the Victory, Rewards & Summit Studio
 * (`/dev/rewards`) and the `/dev/summit` quick dev switcher.
 *
 * Strictly read-only / zero persistence / zero PostHog events.
 * Uses canonical `FIGHTERS`, `LEVELS`, `SKILL_NODES`, `WEAPON_EVOLUTIONS`,
 * `createRun`, `applyLevelResult`, and `createSpireRun` so every preview
 * renders authentic production screens with zero combat grind.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import { FIGHTERS } from '@/adventure/data/fighters';
import { defaultEvolutionForWeapon, WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { getLevel, MAIN_LEVELS, mainIndexOf } from '@/adventure/data/levels';
import { SKILL_NODES } from '@/adventure/data/skillTrees';
import { createRun } from '@/adventure/engine/run';
import {
  applyLevelResult,
  createMaxedSave,
  createSaveBefore,
  type ResultApplication,
  type Unlock,
} from '@/adventure/progress';
import type { AdventureSave, LevelDef, RunState, ScalingPassiveId } from '@/adventure/types';
import {
  COOP_PLAYER_PALETTE,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo,
} from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import { createSpireRun } from '@/spire/engine/runState';
import type {
  CoopDamageComparison,
  SpireClimbHighlights,
  SpireRewardBundle,
  SpireRun,
} from '@/spire/types';

export type AdventurePresetId = 'star3' | 'star2' | 'star1' | 'unlock' | 'defeat';
export type OutfitPresetId = 'royal' | 'wizard' | 'cyber' | 'equipped' | 'bare';
export type SummitFloorKind = 'skirmish' | 'elite' | 'boss';
export type SummitCrewSize = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type SummitWeaponCount = 1 | 2 | 3 | 4 | 5 | 6;

export interface OutfitPresetDef {
  id: OutfitPresetId;
  label: string;
  shortLabel: string;
  /** `undefined` means "use the player's current equipped WardrobeContext loadout". */
  loadout: WardrobeLoadout | undefined;
}

export const ROYAL_CROWN_LOADOUT: WardrobeLoadout = {
  hat: 'royal_crown',
  eyewear: 'starburst_shades',
  neck: 'red_bell_collar',
  outfit: 'explorer_vest',
  cape: 'hero_cape',
  prop: null,
  eyeStyle: 'default',
  swatches: {
    hat: 'sovereign_gold',
    eyewear: 'rockstar_gold',
    neck: 'tabby_crimson',
    outfit: 'panda_saddle',
    cape: 'crimson_hero',
  },
  favoriteEmoteId: 'victory_boogie',
};

export const WIZARD_SCARF_LOADOUT: WardrobeLoadout = {
  hat: 'wizard_hat',
  eyewear: 'scholar_glasses',
  neck: 'striped_fringe_scarf',
  outfit: 'cozy_hoodie',
  cape: null,
  prop: null,
  eyeStyle: 'default',
  swatches: {
    hat: 'astral_indigo',
    eyewear: 'antique_brass',
    neck: 'cranberry_wool',
    outfit: 'sage_fleece',
  },
  favoriteEmoteId: 'hero_bow',
};

export const CYBER_FEDORA_LOADOUT: WardrobeLoadout = {
  hat: 'tiny_green_fedora',
  eyewear: 'cyber_visor',
  neck: 'star_bandana',
  outfit: null,
  cape: 'jet_pack',
  prop: null,
  eyeStyle: 'default',
  swatches: {
    hat: 'agent_moss',
    eyewear: 'retro_cyan',
    neck: 'fox_cocoa',
    cape: 'star_ranger',
  },
  favoriteEmoteId: 'happy_zoomies_spin',
};

export const RANGER_COWBOY_LOADOUT: WardrobeLoadout = {
  hat: 'cowboy_hat',
  eyewear: 'sunbeam_shades',
  neck: 'explorer_neckerchief',
  outfit: 'knight_tunic',
  cape: 'star_backpack',
  prop: null,
  eyeStyle: 'default',
  swatches: {
    hat: 'saddle_tan',
    eyewear: 'sunny_amber',
    neck: 'trail_terracotta',
    outfit: 'cobalt_paladin',
    cape: 'camp_denim',
  },
  favoriteEmoteId: 'muscle_flex',
};

export const PARTY_CONFETTI_LOADOUT: WardrobeLoadout = {
  hat: 'party_cone',
  eyewear: 'heart_glasses',
  neck: 'dapper_bowtie',
  outfit: 'dapper_tuxedo',
  cape: 'fairy_wings',
  prop: null,
  eyeStyle: 'default',
  swatches: {
    hat: 'confetti_rose',
    eyewear: 'berry_love',
    neck: 'crimson_silk',
    outfit: 'midnight_gala',
    cape: 'monarch_honey',
  },
  favoriteEmoteId: 'bouncy_vibe',
};

export const REWARD_STUDIO_OUTFITS: readonly OutfitPresetDef[] = [
  { id: 'royal', label: 'Royal Crown + Cape', shortLabel: 'Royal Crown', loadout: ROYAL_CROWN_LOADOUT },
  { id: 'wizard', label: 'Wizard Hat + Scarf', shortLabel: 'Wizard Hat', loadout: WIZARD_SCARF_LOADOUT },
  { id: 'cyber', label: 'Cyber Visor + Fedora', shortLabel: 'Cyber Visor', loadout: CYBER_FEDORA_LOADOUT },
  { id: 'equipped', label: 'My Equipped Wardrobe', shortLabel: 'My Wardrobe', loadout: undefined },
  { id: 'bare', label: 'Bare Critter', shortLabel: 'Bare', loadout: createEmptyLoadout() },
];

export function resolveOutfitPreset(id: OutfitPresetId): WardrobeLoadout | undefined {
  return REWARD_STUDIO_OUTFITS.find(o => o.id === id)?.loadout;
}

export const ADVENTURE_PRESET_META: readonly { id: AdventurePresetId; label: string; shortLabel: string }[] = [
  { id: 'star3', label: '3★ Flawless', shortLabel: '3★' },
  { id: 'star2', label: '2★ Victory', shortLabel: '2★' },
  { id: 'star1', label: '1★ Clear', shortLabel: '1★' },
  { id: 'unlock', label: 'First Clear + Unlock', shortLabel: 'Unlock' },
  { id: 'defeat', label: 'Defeat', shortLabel: 'Defeat' },
];

export const SUMMIT_FLOOR_META: readonly { id: SummitFloorKind; label: string }[] = [
  { id: 'skirmish', label: 'Skirmish' },
  { id: 'elite', label: 'Elite' },
  { id: 'boss', label: 'Act Boss' },
];

export const CREW_SIZE_META: readonly { size: SummitCrewSize; label: string; shortLabel: string }[] = [
  { size: 1, label: 'Solo (1P)', shortLabel: '1P' },
  { size: 2, label: 'Duo (2P)', shortLabel: '2P' },
  { size: 3, label: 'Trio (3P)', shortLabel: '3P' },
  { size: 4, label: 'Squad (4P)', shortLabel: '4P' },
  { size: 5, label: '5P Party', shortLabel: '5P' },
  { size: 6, label: '6P Party', shortLabel: '6P' },
  { size: 7, label: '7P Party', shortLabel: '7P' },
  { size: 8, label: 'Full Party (8P)', shortLabel: '8P' },
];

export const WEAPON_COUNT_META: readonly { count: SummitWeaponCount; label: string }[] = [
  { count: 1, label: '1' },
  { count: 2, label: '2' },
  { count: 3, label: '3' },
  { count: 4, label: '4' },
  { count: 5, label: '5' },
  { count: 6, label: '6' },
];

export interface AdventureRewardPreview {
  level: LevelDef;
  nextLevel: LevelDef | null;
  save: AdventureSave;
  run: RunState;
  stars: number;
  result: ResultApplication;
  unlocks: Unlock[];
}

export function buildAdventureRewardPreview(opts: {
  preset: AdventurePresetId;
  fighter: CharacterName;
  seed?: number;
}): AdventureRewardPreview {
  const { preset, fighter, seed = 42 } = opts;
  const levelId = preset === 'unlock' ? '2-1' : preset === 'star3' ? '2-4' : '1-5';
  const level = getLevel(levelId);
  const idx = mainIndexOf(level);
  const nextLevel = idx >= 0 && idx + 1 < MAIN_LEVELS.length ? MAIN_LEVELS[idx + 1] : null;

  const baseSave = preset === 'unlock' ? createSaveBefore(levelId) : createMaxedSave();
  const unlockedFighters = baseSave.unlockedFighters.includes(fighter)
    ? baseSave.unlockedFighters
    : [...baseSave.unlockedFighters, fighter];
  const startSave: AdventureSave = {
    ...baseSave,
    selectedFighter: fighter,
    unlockedFighters,
    coinsUnlocked: true,
    charms: ['blast-powder', 'prismatic-ray', 'war-drum'],
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
    },
  };

  const stars =
    preset === 'star3' || preset === 'unlock'
      ? 3
      : preset === 'star2'
        ? 2
        : preset === 'star1'
          ? 1
          : 0;
  const won = stars > 0;
  const knockedOut = stars >= 2;

  const baseRun = createRun(level, startSave, { seed });
  const maxHearts = baseRun.maxHearts ?? 4;
  const hearts = won ? (stars >= 3 ? maxHearts : Math.max(1, maxHearts - 1)) : 0;
  const totalDamage = won ? Math.max(baseRun.foeMaxHp, 420) : Math.round(baseRun.foeMaxHp * 0.68);
  const foeHp = knockedOut ? 0 : Math.max(1, Math.round(baseRun.foeMaxHp * (won ? 0.14 : 0.32)));
  const elapsedMs = stars >= 3 ? 46_000 : stars === 2 ? 64_000 : stars === 1 ? 88_000 : 72_000;
  const coinsEarned = won ? (stars >= 3 ? 48 : stars === 2 ? 32 : 18) : 8;

  const run: RunState = {
    ...baseRun,
    status: won ? 'won' : 'lost',
    endReason: knockedOut ? 'defeated' : won ? 'survived' : 'hearts',
    challengeMet: stars >= 3,
    foeHp,
    hearts: baseRun.hearts === null ? null : hearts,
    timeLeft: baseRun.timeLeft === null ? null : won ? (stars >= 3 ? 34 : 16) : 0,
    elapsedMs,
    totalDamage,
    biggestHit: stars >= 3 ? 124 : stars === 2 ? 86 : 54,
    matches: stars >= 3 ? 18 : 14,
    manualMatches: stars >= 3 ? 17 : 13,
    mistakes: stars >= 3 ? 0 : stars === 2 ? 1 : 3,
    cleanStreak: stars >= 3 ? 18 : 6,
    maxCleanStreak: stars >= 3 ? 18 : 8,
    coinsEarnedThisFight: coinsEarned,
    log: [
      {
        t: 9_000,
        wave: 0,
        kind: 'set',
        damage: 64,
        setDamage: 24,
        coins: 8,
        hearts: hearts || 1,
        heartsDelta: 0,
        foeHp: Math.max(foeHp, Math.round(baseRun.foeMaxHp * 0.78)),
        foeMaxHp: baseRun.foeMaxHp,
        lines: [
          { type: 'blast', amount: 26, source: 'w0:blast-powder#0' },
          { type: 'laser', amount: 14, source: 'w1:prismatic-ray#0' },
        ],
      },
      {
        t: 24_000,
        wave: 0,
        kind: 'set',
        damage: 98,
        setDamage: 28,
        coins: 14,
        hearts: hearts || 1,
        heartsDelta: 0,
        foeHp: Math.max(foeHp, Math.round(baseRun.foeMaxHp * 0.42)),
        foeMaxHp: baseRun.foeMaxHp,
        lines: [
          { type: 'blast', amount: 44, source: 'w0:blast-powder#0' },
          { type: 'empowered', amount: 26, source: 'w2:war-drum#0' },
        ],
      },
      {
        t: elapsedMs,
        wave: 0,
        kind: 'set',
        damage: stars >= 3 ? 124 : 74,
        setDamage: 32,
        coins: coinsEarned - 22,
        hearts: hearts || 0,
        heartsDelta: 0,
        foeHp,
        foeMaxHp: baseRun.foeMaxHp,
        lines: [
          { type: 'blast', amount: stars >= 3 ? 62 : 30, source: 'w0:blast-powder#0' },
          { type: 'laser', amount: stars >= 3 ? 30 : 12, source: 'w1:prismatic-ray#0' },
        ],
      },
    ],
  };

  const applied = applyLevelResult(startSave, level, stars, coinsEarned, run);

  // Guarantee a rich First Clear / Fighter Unlock showcase queue for the `unlock` preset
  const unlockFighterName: CharacterName =
    fighter === 'Sly Fox' ? 'Axolotl' : 'Sly Fox';
  const showcaseUnlocks: Unlock[] =
    preset === 'unlock'
      ? [
          { kind: 'fighter', name: unlockFighterName, star: 3 },
          { kind: 'weapon', id: 'prismatic-ray', star: 2, firstWeapon: false },
          { kind: 'evolution', id: 'blast-powder:cluster-charge', weaponId: 'blast-powder', star: 3, firstEvolution: false },
          ...applied.unlocks.filter(
            u =>
              !(u.kind === 'fighter' && u.name === unlockFighterName) &&
              !(u.kind === 'weapon' && u.id === 'prismatic-ray') &&
              !(u.kind === 'evolution' && u.id === 'blast-powder:cluster-charge'),
          ),
        ]
      : applied.unlocks;

  const result: ResultApplication =
    preset === 'unlock'
      ? {
          ...applied,
          unlocks: showcaseUnlocks,
          starCoins: Math.max(applied.starCoins, 90),
          coinsBanked: Math.max(applied.coinsBanked, 48),
        }
      : applied;

  return {
    level,
    nextLevel,
    save: startSave,
    run,
    stars,
    result,
    unlocks: showcaseUnlocks,
  };
}

function skillNodesForFighter(fighter: CharacterName, count: number): string[] {
  const nodes = SKILL_NODES.filter(n => n.fighter === fighter);
  return nodes.slice(0, count).map(n => n.id);
}

function evolutionOptionsForWeapons(weaponIds: readonly string[]): string[] {
  const out: string[] = [];
  for (const wid of weaponIds) {
    const def = defaultEvolutionForWeapon(wid);
    if (def && !out.includes(def.id)) out.push(def.id);
    if (out.length >= 3) break;
  }
  for (const evo of WEAPON_EVOLUTIONS) {
    if (out.length >= 3) break;
    if (!out.includes(evo.id)) out.push(evo.id);
  }
  return out.slice(0, 3);
}

function scalingPassivesFor(fighter: CharacterName): ScalingPassiveId[] {
  const def = FIGHTERS.find(f => f.name === fighter);
  if (def?.scalingPassives && def.scalingPassives.length > 0) {
    return [...def.scalingPassives].slice(0, 3);
  }
  return ['tabby_scar_ledger', 'tabby_demolition_fervor', 'tabby_cataclysm_purr'];
}

export interface SummitFloorRewardPreview {
  run: SpireRun;
  reward: SpireRewardBundle;
}

export function buildSummitFloorRewardPreview(opts: {
  kind: SummitFloorKind;
  fighter: CharacterName;
  seed?: number;
}): SummitFloorRewardPreview {
  const { kind, fighter, seed = 4242 } = opts;
  const baseRun = createSpireRun(fighter, 0, seed);
  const fighterSkills = skillNodesForFighter(fighter, 4);
  const heldWeapons =
    kind === 'boss'
      ? ['blast-powder', 'prismatic-ray', 'war-drum', 'mending-charm']
      : kind === 'elite'
        ? ['blast-powder', 'prismatic-ray', 'snowball']
        : ['blast-powder', 'snowball'];
  const weaponLevels: Record<string, number> = {};
  for (const wid of heldWeapons) {
    weaponLevels[wid] = kind === 'boss' ? 3 : kind === 'elite' ? 2 : 1;
  }

  const evoOptions = evolutionOptionsForWeapons(heldWeapons);
  const isBoss = kind === 'boss';
  const isElite = kind === 'elite';

  const reward: SpireRewardBundle = {
    nodeKind: kind,
    foeName: isBoss ? 'Frost Hydra' : isElite ? 'Iron Beetle' : 'Wild Boar',
    coinsEarned: isBoss ? 145 : isElite ? 92 : 48,
    interestCoins: isBoss ? 22 : isElite ? 12 : 6,
    parryBonusCoins: isBoss ? 30 : isElite ? 20 : 10,
    slotPowerGained: isBoss ? 12 : isElite ? 6 : 3,
    resonanceRateGained: isBoss ? 1.25 : undefined,
    dpm: isBoss ? 2940 : isElite ? 1860 : 1240,
    biggestHit: isBoss ? 920 : isElite ? 410 : 185,
    parries: isBoss ? 5 : isElite ? 3 : 2,
    perfectParries: isBoss ? 3 : isElite ? 1 : 1,
    timeLeftSec: isBoss ? 29 : isElite ? 24 : 38,
    timerTotalSec: 90,
    weaponOptions: [
      { weaponId: 'war-drum', level: isBoss ? 3 : isElite ? 2 : 1 },
      { weaponId: 'chaos-shard', level: isBoss ? 3 : isElite ? 2 : 1 },
      { weaponId: 'fortunes-favor', level: isBoss ? 3 : isElite ? 2 : 1 },
    ],
    weaponClaimed: false,
    weaponRerolled: false,
    weaponRerolls: 0,
    freeWeaponReroll: isElite,
    skillOptions: isElite || isBoss ? fighterSkills.slice(0, 3) : [],
    skillClaimed: !(isElite || isBoss),
    evolutionOptions: isElite || isBoss ? evoOptions : undefined,
    evolutionClaimed: !(isElite || isBoss),
    evolutionRerolls: 0,
    passiveOptions: isBoss ? scalingPassivesFor(fighter) : undefined,
    passiveClaimed: !isBoss,
    challengeResults: [
      {
        id: 'dev-ch-1',
        challenge: { kind: 'noMistakes' },
        text: 'Finish with 0 missed matches',
        inspiredBy: 'Clean Precision',
        rewardKind: 'bonus_coins',
        rewardLabel: '+25¢ Bonus',
        rewardAmount: 25,
        completed: true,
        detail: '0 mistakes!',
      },
      {
        id: 'dev-ch-2',
        challenge: { kind: 'streak', n: 10 },
        text: 'Land a 10-Set clean streak before time runs out',
        inspiredBy: 'Tempo Mastery',
        rewardKind: 'upgrade_weapon',
        rewardLabel: 'Upgraded Draft',
        completed: kind !== 'skirmish',
        detail: kind === 'skirmish' ? '8 / 10 Streak' : '14 / 10 Streak',
      },
    ],
    isActBoss: isBoss,
  };

  const run: SpireRun = {
    ...baseRun,
    phase: 'reward',
    act: isBoss ? 2 : isElite ? 2 : 1,
    floor: isBoss ? 14 : isElite ? 10 : 3,
    hearts: Math.max(2, baseRun.maxHearts - (isBoss ? 1 : 0)),
    coins: isBoss ? 245 : isElite ? 160 : 95,
    weapons: heldWeapons,
    weaponLevels,
    equippedEvolutions: isBoss
      ? { 'blast-powder': 'blast-powder:cluster-charge' }
      : {},
    awakenedEvoIds: isBoss ? ['blast-powder:cluster-charge'] : [],
    skillNodes: fighterSkills.slice(0, 1),
    reward,
    stats: {
      ...baseRun.stats,
      floorsCleared: isBoss ? 14 : isElite ? 10 : 3,
      skirmishesWon: isBoss ? 8 : isElite ? 6 : 3,
      elitesWon: isBoss ? 3 : isElite ? 2 : 0,
      bossesWon: isBoss ? 2 : isElite ? 1 : 0,
      totalDamage: isBoss ? 11_420 : isElite ? 6_280 : 1_840,
      biggestHit: reward.biggestHit,
      peakDpm: reward.dpm,
      totalSets: isBoss ? 78 : isElite ? 48 : 19,
      parries: reward.parries + 4,
      perfectParries: reward.perfectParries + 2,
      evolutionsForged: isBoss ? 2 : isElite ? 1 : 0,
      lastFightTimeLeftSec: reward.timeLeftSec,
    },
  };

  return { run, reward };
}

interface CrewArchetypeSpec {
  idSuffix: string;
  name: string;
  fighter: CharacterName;
  color: string;
  wardrobe: WardrobeLoadout;
  weaponPool: readonly [string, string, string, string, string, string];
  totalDamage: number;
  finalDamage: number;
  sets: number;
  biggestHit: number;
  biggestHitSource: string;
  weaponId: string;
  weaponIcon: IconName;
  headline: string;
  fastestSetMs: number;
  maxCombo: number;
  maxCleanStreak: number;
  parries: number;
  perfectParries: number;
  heals: number;
  shields: number;
  rainbows: number;
  overkillDamage: number;
  mistakes: number;
  clutchWins: number;
  evolutionsForged: number;
}

const CREW_NAMES = ['Maya', 'Leo', 'Koda', 'Nora', 'Toby', 'Zoe', 'Pip', 'Sora'] as const;
const CREW_COLORS = COOP_PLAYER_PALETTE;
const CREW_OUTFIT_POOL: readonly WardrobeLoadout[] = [
  ROYAL_CROWN_LOADOUT,
  CYBER_FEDORA_LOADOUT,
  WIZARD_SCARF_LOADOUT,
  RANGER_COWBOY_LOADOUT,
  PARTY_CONFETTI_LOADOUT,
];

/**
 * Each archetype carries 6 distinct Armory weapons spanning all 6 musical families
 * (heavy / kinetic / shimmer / funk / pad / trick) so 1–6 weapon previews look crisp
 * and sound rich in the weapon-layered soundtrack.
 */
const ARCHETYPE_TEMPLATES: readonly Omit<CrewArchetypeSpec, 'idSuffix' | 'name' | 'fighter' | 'color' | 'wardrobe'>[] = [
  {
    weaponPool: ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'amplifier-coil', 'mending-charm', 'mirror-shard'],
    totalDamage: 18_450,
    finalDamage: 7_650,
    sets: 103,
    biggestHit: 1_480,
    biggestHitSource: 'Cluster Charge',
    weaponId: 'blast-powder',
    weaponIcon: 'lorc/fireball',
    headline: 'Cluster Charge detonated the Ancient Dragon',
    fastestSetMs: 1_420,
    maxCombo: 14,
    maxCleanStreak: 16,
    parries: 12,
    perfectParries: 6,
    heals: 5,
    shields: 9,
    rainbows: 15,
    overkillDamage: 1_920,
    mistakes: 1,
    clutchWins: 0,
    evolutionsForged: 5,
  },
  {
    weaponPool: ['snowball', 'war-drum', 'chrono-shard', 'chain-reaction', 'echo-chamber', 'magnet'],
    totalDamage: 13_420,
    finalDamage: 5_680,
    sets: 94,
    biggestHit: 860,
    biggestHitSource: 'Prismatic Ray',
    weaponId: 'snowball',
    weaponIcon: 'lorc/lightning-helix',
    headline: 'Lightning-fast speed chains kept the boss staggered',
    fastestSetMs: 1_040,
    maxCombo: 18,
    maxCleanStreak: 17,
    parries: 6,
    perfectParries: 2,
    heals: 1,
    shields: 3,
    rainbows: 12,
    overkillDamage: 540,
    mistakes: 0,
    clutchWins: 0,
    evolutionsForged: 3,
  },
  {
    weaponPool: ['mending-charm', 'rally-horn', 'cascade-core', 'clarity-lens', 'thorn-bush', 'bounty-poster'],
    totalDamage: 9_860,
    finalDamage: 4_120,
    sets: 71,
    biggestHit: 640,
    biggestHitSource: 'Aegis Counter',
    weaponId: 'mending-charm',
    weaponIcon: 'lorc/checked-shield',
    headline: 'Golden Parries shut down every dragon breath',
    fastestSetMs: 2_050,
    maxCombo: 9,
    maxCleanStreak: 11,
    parries: 21,
    perfectParries: 13,
    heals: 9,
    shields: 18,
    rainbows: 6,
    overkillDamage: 290,
    mistakes: 1,
    clutchWins: 2,
    evolutionsForged: 2,
  },
  {
    weaponPool: ['chaos-shard', 'glass-sword', 'echo-stone', 'war-drum', 'life-vessel', 'wild-card'],
    totalDamage: 11_740,
    finalDamage: 4_950,
    sets: 82,
    biggestHit: 990,
    biggestHitSource: 'Prism Nova',
    weaponId: 'chaos-shard',
    weaponIcon: 'lorc/rainbow-star',
    headline: 'Rainbow cascade chains lit up the entire board',
    fastestSetMs: 1_360,
    maxCombo: 13,
    maxCleanStreak: 15,
    parries: 8,
    perfectParries: 4,
    heals: 4,
    shields: 7,
    rainbows: 24,
    overkillDamage: 880,
    mistakes: 0,
    clutchWins: 1,
    evolutionsForged: 4,
  },
  {
    weaponPool: ['fortunes-favor', 'glass-sword', 'amplifier-coil', 'blast-powder', 'snowball', 'wild-card'],
    totalDamage: 14_900,
    finalDamage: 6_140,
    sets: 88,
    biggestHit: 1_960,
    biggestHitSource: 'Glass Breaker',
    weaponId: 'glass-sword',
    weaponIcon: 'skoll/bullseye',
    headline: 'Glass Breaker detonated for a massive one-tap spike',
    fastestSetMs: 1_510,
    maxCombo: 11,
    maxCleanStreak: 12,
    parries: 5,
    perfectParries: 2,
    heals: 2,
    shields: 4,
    rainbows: 9,
    overkillDamage: 2_650,
    mistakes: 2,
    clutchWins: 1,
    evolutionsForged: 3,
  },
  {
    weaponPool: ['chrono-shard', 'clarity-lens', 'echo-chamber', 'prismatic-ray', 'rally-horn', 'mirror-shard'],
    totalDamage: 12_180,
    finalDamage: 5_110,
    sets: 118,
    biggestHit: 790,
    biggestHitSource: 'Chrono Surge',
    weaponId: 'chrono-shard',
    weaponIcon: 'delapouite/speedometer',
    headline: 'Non-stop tempo engine hammered 118 Sets across the Summit',
    fastestSetMs: 920,
    maxCombo: 15,
    maxCleanStreak: 19,
    parries: 9,
    perfectParries: 5,
    heals: 3,
    shields: 6,
    rainbows: 14,
    overkillDamage: 480,
    mistakes: 0,
    clutchWins: 0,
    evolutionsForged: 6,
  },
  {
    weaponPool: ['life-vessel', 'mending-charm', 'thorn-bush', 'cascade-core', 'war-drum', 'magnet'],
    totalDamage: 10_520,
    finalDamage: 4_390,
    sets: 79,
    biggestHit: 710,
    biggestHitSource: 'Heartbloom',
    weaponId: 'life-vessel',
    weaponIcon: 'lorc/shining-heart',
    headline: 'Clutch 1-Heart saves kept the entire crew rolling to the peak',
    fastestSetMs: 1_740,
    maxCombo: 10,
    maxCleanStreak: 13,
    parries: 14,
    perfectParries: 7,
    heals: 16,
    shields: 12,
    rainbows: 8,
    overkillDamage: 350,
    mistakes: 1,
    clutchWins: 4,
    evolutionsForged: 3,
  },
  {
    weaponPool: ['chain-reaction', 'echo-stone', 'rainbow-charm', 'bounty-poster', 'chaos-shard', 'blast-powder'],
    totalDamage: 13_890,
    finalDamage: 5_820,
    sets: 96,
    biggestHit: 1_240,
    biggestHitSource: 'Nova Cascade',
    weaponId: 'chain-reaction',
    weaponIcon: 'lorc/star-swirl',
    headline: 'Evolved chain bursts lit up the board from Act 1 to Act 3',
    fastestSetMs: 1_260,
    maxCombo: 21,
    maxCleanStreak: 14,
    parries: 7,
    perfectParries: 3,
    heals: 4,
    shields: 5,
    rainbows: 17,
    overkillDamage: 1_340,
    mistakes: 1,
    clutchWins: 1,
    evolutionsForged: 8,
  },
];

function buildStudioWeaponLoadout(
  weaponPool: readonly string[],
  weaponCount: SummitWeaponCount,
  victory: boolean,
): {
  weapons: string[];
  weaponLevels: Record<string, number>;
  weaponStarforge: Record<string, number>;
  equippedEvolutions: Record<string, string>;
  awakenedEvoIds: string[];
} {
  const count = Math.max(1, Math.min(6, Math.round(weaponCount))) as SummitWeaponCount;
  const weapons = weaponPool.slice(0, count);
  const baseLevels = [4, 3, 3, 2, 2, 1];
  const weaponLevels: Record<string, number> = {};
  weapons.forEach((wid, i) => {
    weaponLevels[wid] = victory ? (baseLevels[i] ?? 1) : Math.max(1, (baseLevels[i] ?? 2) - 1);
  });

  const weaponStarforge: Record<string, number> = {};
  if (victory && count >= 4 && weapons[0]) {
    weaponStarforge[weapons[0]] = 1;
  }

  const equippedEvolutions: Record<string, string> = {};
  const awakenedEvoIds: string[] = [];
  if (count >= 2) {
    const evoSlots = count >= 4 ? [0, 2] : [0];
    for (const slot of evoSlots) {
      const wid = weapons[slot];
      if (!wid) continue;
      const evo = defaultEvolutionForWeapon(wid);
      if (evo) {
        equippedEvolutions[wid] = evo.id;
        awakenedEvoIds.push(evo.id);
      }
    }
  }

  return { weapons, weaponLevels, weaponStarforge, equippedEvolutions, awakenedEvoIds };
}

export interface SummitEndPreview {
  run: SpireRun;
  victory: boolean;
  weaponCount: SummitWeaponCount;
  climbHighlights: SpireClimbHighlights;
  coopComparison: CoopDamageComparison | null;
  coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> | undefined;
  coopPlayers: CoopPlayerInfo[] | null;
  localPlayerId: string;
  localPlayerName: string;
  localWardrobe: WardrobeLoadout | undefined;
}

export function buildSummitEndPreview(opts: {
  victory: boolean;
  crewSize: SummitCrewSize;
  fighter: CharacterName;
  weaponCount?: SummitWeaponCount;
  outfitPreset?: OutfitPresetId;
  shuffleIdx?: number;
  seed?: number;
  ascension?: number;
}): SummitEndPreview {
  const {
    victory,
    crewSize,
    fighter,
    weaponCount = 6,
    outfitPreset = 'royal',
    shuffleIdx = 0,
    seed = 4242,
    ascension = 0,
  } = opts;

  const allFighters = FIGHTERS.map(f => f.name);
  const otherFighters = allFighters.filter(name => name !== fighter);

  // Pick distinct crew fighters; slot 0 is always the selected fighter so switching fighter updates immediately
  const crewFighters: CharacterName[] = [fighter];
  for (let i = 1; i < crewSize; i++) {
    const pick = otherFighters[(shuffleIdx * 3 + i * 2) % otherFighters.length] ?? 'Sly Fox';
    crewFighters.push(pick);
  }

  const chosenLocalWardrobe = resolveOutfitPreset(outfitPreset);
  const effectiveLocalWardrobe =
    outfitPreset === 'equipped'
      ? undefined
      : chosenLocalWardrobe ?? CREW_OUTFIT_POOL[shuffleIdx % CREW_OUTFIT_POOL.length];

  const specs: CrewArchetypeSpec[] = crewFighters.map((memberFighter, idx) => {
    const template = ARCHETYPE_TEMPLATES[(idx + shuffleIdx) % ARCHETYPE_TEMPLATES.length];
    const name = CREW_NAMES[(idx + shuffleIdx * 2) % CREW_NAMES.length];
    const color = CREW_COLORS[idx % CREW_COLORS.length];
    const wardrobe =
      idx === 0
        ? effectiveLocalWardrobe ?? ROYAL_CROWN_LOADOUT
        : CREW_OUTFIT_POOL[(idx + shuffleIdx) % CREW_OUTFIT_POOL.length];
    // Rotate slight variance on shuffle so damage shares shift lively across tests
    const varianceScale = idx === shuffleIdx % crewSize ? 1.14 : 1;
    const scale = victory ? varianceScale : 0.62 * varianceScale;
    return {
      ...template,
      idSuffix: `${idx + 1}-${name.toLowerCase()}`,
      name,
      fighter: memberFighter,
      color,
      wardrobe,
      totalDamage: Math.round(template.totalDamage * scale),
      finalDamage: Math.round(template.finalDamage * scale),
      biggestHit: Math.round(template.biggestHit * scale),
      sets: Math.max(18, Math.round(template.sets * (victory ? 1 : 0.65))),
    };
  });

  const localSpec = specs[0];
  const localLoadout = buildStudioWeaponLoadout(localSpec.weaponPool, weaponCount, victory);
  const baseRun = createSpireRun(fighter, ascension, seed + shuffleIdx * 17);

  const climbHighlights: SpireClimbHighlights = {
    floors: [
      {
        floor: 7,
        act: 1,
        enemyName: 'Obsidian Golem',
        isBoss: true,
        isElite: false,
        won: true,
        damage: Math.round(localSpec.totalDamage * 0.25),
        biggestHit: Math.round(localSpec.biggestHit * 0.45),
        biggestHitSource: 'Blast Powder',
        fastestSetMs: localSpec.fastestSetMs + 340,
        maxCombo: Math.max(6, localSpec.maxCombo - 4),
        maxCleanStreak: Math.max(7, localSpec.maxCleanStreak - 4),
        parries: Math.max(2, Math.round(localSpec.parries * 0.25)),
        perfectParries: Math.max(1, Math.round(localSpec.perfectParries * 0.25)),
        heals: 1,
        shields: 2,
        rainbows: Math.max(2, Math.round(localSpec.rainbows * 0.25)),
        evolutionsForged: 1,
        overkillDamage: Math.round(localSpec.overkillDamage * 0.2),
        sets: Math.round(localSpec.sets * 0.3),
        mistakes: 1,
        elapsedMs: 112_000,
        lowHpClutch: false,
      },
      {
        floor: 14,
        act: 2,
        enemyName: 'Frost Hydra',
        isBoss: true,
        isElite: false,
        won: true,
        damage: Math.round(localSpec.totalDamage * 0.34),
        biggestHit: Math.round(localSpec.biggestHit * 0.72),
        biggestHitSource: localSpec.biggestHitSource,
        fastestSetMs: localSpec.fastestSetMs + 140,
        maxCombo: Math.max(8, localSpec.maxCombo - 2),
        maxCleanStreak: Math.max(9, localSpec.maxCleanStreak - 2),
        parries: Math.max(3, Math.round(localSpec.parries * 0.35)),
        perfectParries: Math.max(1, Math.round(localSpec.perfectParries * 0.35)),
        heals: 2,
        shields: 3,
        rainbows: Math.max(3, Math.round(localSpec.rainbows * 0.35)),
        evolutionsForged: 2,
        overkillDamage: Math.round(localSpec.overkillDamage * 0.35),
        sets: Math.round(localSpec.sets * 0.34),
        mistakes: 0,
        elapsedMs: 128_000,
        lowHpClutch: false,
      },
      {
        floor: victory ? 21 : 18,
        act: 3,
        enemyName: victory ? 'Ancient Dragon' : 'Storm Chimera',
        isBoss: victory,
        isElite: !victory,
        won: victory,
        damage: localSpec.finalDamage,
        biggestHit: localSpec.biggestHit,
        biggestHitSource: localSpec.biggestHitSource,
        fastestSetMs: localSpec.fastestSetMs,
        maxCombo: localSpec.maxCombo,
        maxCleanStreak: localSpec.maxCleanStreak,
        parries: Math.max(2, Math.round(localSpec.parries * 0.4)),
        perfectParries: Math.max(1, Math.round(localSpec.perfectParries * 0.4)),
        heals: Math.max(1, localSpec.heals - 3),
        shields: Math.max(2, localSpec.shields - 5),
        rainbows: Math.max(3, Math.round(localSpec.rainbows * 0.4)),
        evolutionsForged: Math.max(1, localSpec.evolutionsForged - 3),
        overkillDamage: victory ? Math.round(localSpec.overkillDamage * 0.45) : 0,
        sets: Math.round(localSpec.sets * 0.36),
        mistakes: victory ? 0 : 4,
        elapsedMs: 145_000,
        lowHpClutch: !victory,
      },
    ],
    biggestHit: localSpec.biggestHit,
    biggestHitFloor: victory ? 21 : 18,
    biggestHitEnemy: victory ? 'Ancient Dragon' : 'Storm Chimera',
    biggestHitSource: localSpec.biggestHitSource,
    fastestSetMs: localSpec.fastestSetMs,
    fastestSetFloor: victory ? 21 : 18,
    maxCombo: localSpec.maxCombo,
    maxCleanStreak: localSpec.maxCleanStreak,
    totalParries: localSpec.parries,
    totalPerfectParries: localSpec.perfectParries,
    totalHeals: localSpec.heals,
    totalShields: localSpec.shields,
    totalRainbows: localSpec.rainbows,
    totalOverkill: victory ? localSpec.overkillDamage : 0,
    totalMistakes: victory ? localSpec.mistakes : localSpec.mistakes + 4,
    clutchWins: localSpec.clutchWins,
    totalEvolutionsForged: localSpec.evolutionsForged,
  };

  const fighterSkillList = skillNodesForFighter(fighter, 3);
  const run: SpireRun = {
    ...baseRun,
    phase: victory ? 'victory' : 'defeat',
    act: 3,
    floor: victory ? 21 : 18,
    endless: false,
    hearts: victory ? Math.max(3, baseRun.maxHearts - 1) : 0,
    maxHearts: Math.max(5, baseRun.maxHearts),
    coins: victory ? 310 : 120,
    defeatedBy: victory ? undefined : 'Storm Chimera',
    coopPartySize: crewSize,
    coopRoomCode: crewSize > 1 ? 'STAR' : undefined,
    weapons: localLoadout.weapons,
    weaponLevels: localLoadout.weaponLevels,
    weaponStarforge: localLoadout.weaponStarforge,
    equippedEvolutions: localLoadout.equippedEvolutions,
    awakenedEvoIds: localLoadout.awakenedEvoIds,
    skillNodes: fighterSkillList,
    stats: {
      ...baseRun.stats,
      floorsCleared: victory ? 21 : 17,
      skirmishesWon: victory ? 10 : 8,
      elitesWon: victory ? 4 : 3,
      bossesWon: victory ? 3 : 2,
      totalDamage: localSpec.totalDamage,
      biggestHit: localSpec.biggestHit,
      peakDpm: victory ? 3240 : 2180,
      totalSets: localSpec.sets,
      parries: localSpec.parries,
      perfectParries: localSpec.perfectParries,
      evolutionsForged: localSpec.evolutionsForged,
      coinsSpent: 520,
      eventsResolved: 3,
      lastFightTimeLeftSec: victory ? 34 : 0,
    },
    climbHighlights,
  };

  const localPlayerId = `p${localSpec.idSuffix}`;

  if (crewSize === 1) {
    return {
      run,
      victory,
      weaponCount,
      climbHighlights,
      coopComparison: null,
      coopBreakdowns: undefined,
      coopPlayers: null,
      localPlayerId,
      localPlayerName: localSpec.name,
      localWardrobe: effectiveLocalWardrobe,
    };
  }

  const now = Date.now();
  const coopComparison: CoopDamageComparison = {
    mode: 'climb',
    durationMs: 385_000,
    players: specs.map((sp, idx) => ({
      playerId: `p${sp.idSuffix}`,
      name: sp.name,
      fighter: sp.fighter,
      isLocal: idx === 0,
      totalDamage: sp.totalDamage,
      sets: sp.sets,
      color: sp.color,
    })),
    points: [
      {
        tMs: 0,
        label: 'Start',
        byPlayer: Object.fromEntries(specs.map(sp => [`p${sp.idSuffix}`, 0])),
      },
      {
        tMs: 112_000,
        label: 'Act 1',
        byPlayer: Object.fromEntries(specs.map(sp => [`p${sp.idSuffix}`, Math.round(sp.totalDamage * 0.27)])),
      },
      {
        tMs: 240_000,
        label: 'Act 2',
        byPlayer: Object.fromEntries(specs.map(sp => [`p${sp.idSuffix}`, Math.round(sp.totalDamage * 0.61)])),
      },
      {
        tMs: 385_000,
        label: victory ? 'Summit' : 'Floor 18',
        byPlayer: Object.fromEntries(specs.map(sp => [`p${sp.idSuffix}`, sp.totalDamage])),
      },
    ],
  };

  const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {};
  const coopPlayers: CoopPlayerInfo[] = [];

  for (let idx = 0; idx < specs.length; idx++) {
    const sp = specs[idx];
    const pid = `p${sp.idSuffix}`;
    const memberLoadout = idx === 0
      ? localLoadout
      : buildStudioWeaponLoadout(sp.weaponPool, weaponCount, victory);
    const primaryDmg = Math.round(sp.finalDamage * 0.64);
    const secondaryDmg = Math.max(100, sp.finalDamage - primaryDmg);
    const highlights = {
      biggestHit: sp.biggestHit,
      biggestHitSource: sp.biggestHitSource,
      fastestSetMs: sp.fastestSetMs,
      maxCombo: sp.maxCombo,
      maxCleanStreak: sp.maxCleanStreak,
      parries: sp.parries,
      perfectParries: sp.perfectParries,
      heals: sp.heals,
      shields: sp.shields,
      rainbows: sp.rainbows,
      overkillDamage: victory ? sp.overkillDamage : 0,
      mistakes: sp.mistakes,
      clutchWins: sp.clutchWins,
      evolutionsForged: sp.evolutionsForged,
      topWeaponName: sp.biggestHitSource,
      elapsedMs: 385_000,
    };

    coopBreakdowns[pid] = {
      totalDamage: sp.finalDamage,
      durationMs: 145_000,
      xAxisMode: 'time',
      headline: sp.headline,
      sources: [
        {
          id: sp.weaponId,
          name: sp.biggestHitSource,
          kind: Object.keys(memberLoadout.equippedEvolutions).length > 0 ? 'evolution' : 'weapon',
          weaponId: sp.weaponId,
          icon: sp.weaponIcon,
          color: sp.color,
          totalDamage: primaryDmg,
          share: 0.64,
          hits: 16,
          biggestHit: sp.biggestHit,
          cumulative: [0, Math.round(primaryDmg * 0.28), Math.round(primaryDmg * 0.65), primaryDmg],
        },
        {
          id: memberLoadout.weapons[1] ?? sp.weaponId,
          name: memberLoadout.weapons[1] ? 'Secondary Strike' : sp.biggestHitSource,
          kind: 'weapon',
          weaponId: memberLoadout.weapons[1] ?? sp.weaponId,
          icon: 'lorc/drum',
          color: '#FB923C',
          totalDamage: secondaryDmg,
          share: 0.36,
          hits: 20,
          biggestHit: Math.round(sp.biggestHit * 0.42),
          cumulative: [0, Math.round(secondaryDmg * 0.3), Math.round(secondaryDmg * 0.68), secondaryDmg],
        },
      ],
      points: [
        { tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 48_000, label: '48s', totalCumulative: Math.round(sp.finalDamage * 0.28), stepDamage: Math.round(sp.finalDamage * 0.28), peakSourceId: sp.weaponId },
        { tMs: 96_000, label: '1:36', totalCumulative: Math.round(sp.finalDamage * 0.66), stepDamage: Math.round(sp.finalDamage * 0.38), peakSourceId: sp.weaponId },
        { tMs: 145_000, label: '2:25', totalCumulative: sp.finalDamage, stepDamage: Math.round(sp.finalDamage * 0.34), peakSourceId: sp.weaponId, callout: `${sp.biggestHit} Peak!` },
      ],
      crescendoBeats: [],
      weaponLevels: memberLoadout.weaponLevels,
      equippedEvolutions: memberLoadout.equippedEvolutions,
      wardrobe: sp.wardrobe,
      highlights,
    };

    coopPlayers.push({
      playerId: pid,
      role: idx === 0 ? 'host' : 'guest',
      name: sp.name,
      fighter: sp.fighter,
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: victory ? 5 : 0,
      maxHearts: 6,
      combo: sp.maxCombo,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      build: {
        fighter: sp.fighter,
        act: 3,
        floor: victory ? 21 : 18,
        hearts: victory ? 5 : 0,
        maxHearts: 6,
        coins: victory ? 280 : 110,
        weapons: memberLoadout.weapons,
        weaponLevels: memberLoadout.weaponLevels,
        weaponStarforge: memberLoadout.weaponStarforge,
        equippedEvolutions: memberLoadout.equippedEvolutions,
        awakenedEvoIds: memberLoadout.awakenedEvoIds,
        skillNodes: skillNodesForFighter(sp.fighter, 3),
        wardrobe: sp.wardrobe,
        highlights,
      },
      wardrobe: sp.wardrobe,
      highlights,
    });
  }

  return {
    run,
    victory,
    weaponCount,
    climbHighlights,
    coopComparison,
    coopBreakdowns,
    coopPlayers,
    localPlayerId,
    localPlayerName: localSpec.name,
    localWardrobe: effectiveLocalWardrobe,
  };
}
