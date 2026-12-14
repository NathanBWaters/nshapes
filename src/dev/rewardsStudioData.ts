/**
 * Pure deterministic preview builders for `/dev/rewards` and `/dev/summit` quick switcher.
 * Strictly read-only / zero persistence / zero PostHog events.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import { FIGHTERS } from '@/adventure/data/fighters';
import { defaultEvolutionForWeapon, WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { getLevel, MAIN_LEVELS, mainIndexOf } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { applyLevelResult, createMaxedSave, createSaveBefore, type ResultApplication, type Unlock } from '@/adventure/progress';
import type { AdventureSave, LevelDef, RunState } from '@/adventure/types';
import { COOP_PLAYER_PALETTE, type CoopPlayerDamageBreakdown, type CoopPlayerInfo } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import { createSpireRun } from '@/spire/engine/runState';
import type { CoopDamageComparison, SpireClimbHighlights, SpireRewardBundle, SpireRun } from '@/spire/types';

export type AdventurePresetId = 'star3' | 'star2' | 'star1' | 'unlock' | 'defeat';
export type OutfitPresetId = 'royal' | 'wizard' | 'cyber' | 'equipped' | 'bare';
export type SummitFloorKind = 'skirmish' | 'elite' | 'boss';
export type SummitCrewSize = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type SummitWeaponCount = 1 | 2 | 3 | 4 | 5 | 6;
export interface OutfitPresetDef { id: OutfitPresetId; label: string; shortLabel: string; loadout: WardrobeLoadout | undefined }
export interface AdventureRewardPreview { level: LevelDef; nextLevel: LevelDef | null; save: AdventureSave; run: RunState; stars: number; result: ResultApplication; unlocks: Unlock[] }
export interface SummitFloorRewardPreview { run: SpireRun; reward: SpireRewardBundle }
export interface SummitEndPreview {
  run: SpireRun; victory: boolean; weaponCount: SummitWeaponCount; climbHighlights: SpireClimbHighlights;
  coopComparison: CoopDamageComparison | null; coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> | undefined;
  coopPlayers: CoopPlayerInfo[] | null; localPlayerId: string; localPlayerName: string; localWardrobe: WardrobeLoadout | undefined;
}

const mkLoadout = (
  hat: string | null, eyewear: string | null, neck: string | null, outfit: string | null, cape: string | null,
  swatches: WardrobeLoadout['swatches'], favoriteEmoteId: string,
): WardrobeLoadout => ({ hat, eyewear, neck, outfit, cape, prop: null, eyeStyle: 'default', swatches, favoriteEmoteId });

export const ROYAL_CROWN_LOADOUT = mkLoadout('royal_crown', 'starburst_shades', 'red_bell_collar', 'explorer_vest', 'hero_cape', { hat: 'sovereign_gold', eyewear: 'rockstar_gold', neck: 'tabby_crimson', outfit: 'panda_saddle', cape: 'crimson_hero' }, 'victory_boogie');
export const WIZARD_SCARF_LOADOUT = mkLoadout('wizard_hat', 'scholar_glasses', 'striped_fringe_scarf', 'cozy_hoodie', null, { hat: 'astral_indigo', eyewear: 'antique_brass', neck: 'cranberry_wool', outfit: 'sage_fleece' }, 'hero_bow');
export const CYBER_FEDORA_LOADOUT = mkLoadout('tiny_green_fedora', 'cyber_visor', 'star_bandana', null, 'jet_pack', { hat: 'agent_moss', eyewear: 'retro_cyan', neck: 'fox_cocoa', cape: 'star_ranger' }, 'happy_zoomies_spin');
export const RANGER_COWBOY_LOADOUT = mkLoadout('cowboy_hat', 'sunbeam_shades', 'explorer_neckerchief', 'knight_tunic', 'star_backpack', { hat: 'saddle_tan', eyewear: 'sunny_amber', neck: 'trail_terracotta', outfit: 'cobalt_paladin', cape: 'camp_denim' }, 'muscle_flex');
export const PARTY_CONFETTI_LOADOUT = mkLoadout('party_cone', 'heart_glasses', 'dapper_bowtie', 'dapper_tuxedo', 'fairy_wings', { hat: 'confetti_rose', eyewear: 'berry_love', neck: 'crimson_silk', outfit: 'midnight_gala', cape: 'monarch_honey' }, 'bouncy_vibe');

export const REWARD_STUDIO_OUTFITS: readonly OutfitPresetDef[] = [
  { id: 'royal', label: 'Royal Crown + Cape', shortLabel: 'Royal Crown', loadout: ROYAL_CROWN_LOADOUT },
  { id: 'wizard', label: 'Wizard Hat + Scarf', shortLabel: 'Wizard Hat', loadout: WIZARD_SCARF_LOADOUT },
  { id: 'cyber', label: 'Cyber Visor + Fedora', shortLabel: 'Cyber Visor', loadout: CYBER_FEDORA_LOADOUT },
  { id: 'equipped', label: 'My Equipped Wardrobe', shortLabel: 'My Wardrobe', loadout: undefined },
  { id: 'bare', label: 'Bare Critter', shortLabel: 'Bare', loadout: createEmptyLoadout() },
];
export const resolveOutfitPreset = (id: OutfitPresetId) => REWARD_STUDIO_OUTFITS.find(o => o.id === id)?.loadout;

export const ADVENTURE_PRESET_META: readonly { id: AdventurePresetId; label: string; shortLabel: string }[] = [
  { id: 'star3', label: '3★ Flawless', shortLabel: '3★' },
  { id: 'star2', label: '2★ Victory', shortLabel: '2★' },
  { id: 'star1', label: '1★ Clear', shortLabel: '1★' },
  { id: 'unlock', label: 'First Clear + Unlock', shortLabel: 'Unlock' },
  { id: 'defeat', label: 'Defeat', shortLabel: 'Defeat' },
];
export const SUMMIT_FLOOR_META: readonly { id: SummitFloorKind; label: string }[] = [
  { id: 'skirmish', label: 'Skirmish' }, { id: 'elite', label: 'Elite' }, { id: 'boss', label: 'Act Boss' },
];
export const CREW_SIZE_META: readonly { size: SummitCrewSize; label: string; shortLabel: string }[] = [
  { size: 1, label: 'Solo (1P)', shortLabel: '1P' }, { size: 2, label: 'Duo (2P)', shortLabel: '2P' },
  { size: 3, label: 'Trio (3P)', shortLabel: '3P' }, { size: 4, label: 'Squad (4P)', shortLabel: '4P' },
  { size: 5, label: '5P Party', shortLabel: '5P' }, { size: 6, label: '6P Party', shortLabel: '6P' },
  { size: 7, label: '7P Party', shortLabel: '7P' }, { size: 8, label: 'Full Party (8P)', shortLabel: '8P' },
];
export const WEAPON_COUNT_META: readonly { count: SummitWeaponCount; label: string }[] =
  ([1, 2, 3, 4, 5, 6] as const).map(count => ({ count, label: String(count) }));

const ADV_STARS: Record<AdventurePresetId, number> = { star3: 3, unlock: 3, star2: 2, star1: 1, defeat: 0 };

export function buildAdventureRewardPreview(opts: { preset: AdventurePresetId; fighter: CharacterName; seed?: number }): AdventureRewardPreview {
  const { preset, fighter, seed = 42 } = opts;
  const levelId = preset === 'unlock' ? '2-1' : preset === 'star3' ? '2-4' : '1-5';
  const level = getLevel(levelId);
  const idx = mainIndexOf(level);
  const nextLevel = idx >= 0 && idx + 1 < MAIN_LEVELS.length ? MAIN_LEVELS[idx + 1] : null;
  const baseSave = preset === 'unlock' ? createSaveBefore(levelId) : createMaxedSave();
  const startSave: AdventureSave = {
    ...baseSave,
    selectedFighter: fighter,
    unlockedFighters: baseSave.unlockedFighters.includes(fighter) ? baseSave.unlockedFighters : [...baseSave.unlockedFighters, fighter],
    coinsUnlocked: true,
    charms: ['blast-powder', 'prismatic-ray', 'war-drum'],
    equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
  };

  const stars = ADV_STARS[preset];
  const won = stars > 0;
  const knockedOut = stars >= 2;
  const baseRun = createRun(level, startSave, { seed });
  const hearts = won ? (stars >= 3 ? (baseRun.maxHearts ?? 4) : Math.max(1, (baseRun.maxHearts ?? 4) - 1)) : 0;
  const foeHp = knockedOut ? 0 : Math.max(1, Math.round(baseRun.foeMaxHp * (won ? 0.14 : 0.32)));
  const elapsedMs = [72_000, 88_000, 64_000, 46_000][stars];
  const coinsEarned = [8, 18, 32, 48][stars];
  const mkLog = (t: number, damage: number, setDamage: number, coins: number, hp: number, lines: RunState['log'][number]['lines']) => ({
    t, wave: 0, kind: 'set' as const, damage, setDamage, coins, hearts: hearts || (t === elapsedMs ? 0 : 1),
    heartsDelta: 0, foeHp: hp, foeMaxHp: baseRun.foeMaxHp, lines,
  });

  const run: RunState = {
    ...baseRun,
    status: won ? 'won' : 'lost', endReason: knockedOut ? 'defeated' : won ? 'survived' : 'hearts',
    challengeMet: stars >= 3, foeHp, hearts: baseRun.hearts === null ? null : hearts,
    timeLeft: baseRun.timeLeft === null ? null : won ? (stars >= 3 ? 34 : 16) : 0,
    elapsedMs, totalDamage: won ? Math.max(baseRun.foeMaxHp, 420) : Math.round(baseRun.foeMaxHp * 0.68),
    biggestHit: stars >= 3 ? 124 : stars === 2 ? 86 : 54, matches: stars >= 3 ? 18 : 14,
    manualMatches: stars >= 3 ? 17 : 13, mistakes: stars >= 3 ? 0 : stars === 2 ? 1 : 3,
    cleanStreak: stars >= 3 ? 18 : 6, maxCleanStreak: stars >= 3 ? 18 : 8, coinsEarnedThisFight: coinsEarned,
    log: [
      mkLog(9_000, 64, 24, 8, Math.max(foeHp, Math.round(baseRun.foeMaxHp * 0.78)), [{ type: 'blast', amount: 26, source: 'w0:blast-powder#0' }, { type: 'laser', amount: 14, source: 'w1:prismatic-ray#0' }]),
      mkLog(24_000, 98, 28, 14, Math.max(foeHp, Math.round(baseRun.foeMaxHp * 0.42)), [{ type: 'blast', amount: 44, source: 'w0:blast-powder#0' }, { type: 'empowered', amount: 26, source: 'w2:war-drum#0' }]),
      mkLog(elapsedMs, stars >= 3 ? 124 : 74, 32, coinsEarned - 22, foeHp, [{ type: 'blast', amount: stars >= 3 ? 62 : 30, source: 'w0:blast-powder#0' }, { type: 'laser', amount: stars >= 3 ? 30 : 12, source: 'w1:prismatic-ray#0' }]),
    ],
  };

  const applied = applyLevelResult(startSave, level, stars, coinsEarned, run);
  const unlockFighter: CharacterName = fighter === 'Sly Fox' ? 'Axolotl' : 'Sly Fox';
  const unlocks: Unlock[] = preset === 'unlock'
    ? [
        { kind: 'fighter', name: unlockFighter, star: 3 },
        { kind: 'weapon', id: 'prismatic-ray', star: 2, firstWeapon: false },
        { kind: 'evolution', id: 'blast-powder:cluster-charge', weaponId: 'blast-powder', star: 3, firstEvolution: false },
        ...applied.unlocks.filter(u =>
          !(u.kind === 'fighter' && u.name === unlockFighter) &&
          !(u.kind === 'weapon' && u.id === 'prismatic-ray') &&
          !(u.kind === 'evolution' && u.id === 'blast-powder:cluster-charge')),
      ]
    : applied.unlocks;
  const result: ResultApplication = preset === 'unlock'
    ? { ...applied, unlocks, starCoins: Math.max(applied.starCoins, 90), coinsBanked: Math.max(applied.coinsBanked, 48) }
    : applied;
  return { level, nextLevel, save: startSave, run, stars, result, unlocks };
}

function evolutionOptionsForWeapons(weaponIds: readonly string[]): string[] {
  const out = new Set<string>();
  for (const wid of weaponIds) {
    const def = defaultEvolutionForWeapon(wid);
    if (def) out.add(def.id);
    if (out.size >= 3) break;
  }
  for (const evo of WEAPON_EVOLUTIONS) {
    if (out.size >= 3) break;
    out.add(evo.id);
  }
  return [...out].slice(0, 3);
}

const FLOOR_CFG = {
  skirmish: { weapons: ['blast-powder', 'snowball'], lv: 1, act: 1, floor: 3, foe: 'Wild Boar', coins: 48, interest: 6, parryCoins: 10, slot: 3, dpm: 1240, hit: 185, parries: 2, perf: 1, timeLeft: 38, bank: 95, skirmishes: 3, elites: 0, bosses: 0, dmg: 1_840, sets: 19, evos: 0 },
  elite: { weapons: ['blast-powder', 'prismatic-ray', 'snowball'], lv: 2, act: 2, floor: 10, foe: 'Iron Beetle', coins: 92, interest: 12, parryCoins: 20, slot: 6, dpm: 1860, hit: 410, parries: 3, perf: 1, timeLeft: 24, bank: 160, skirmishes: 6, elites: 2, bosses: 1, dmg: 6_280, sets: 48, evos: 1 },
  boss: { weapons: ['blast-powder', 'prismatic-ray', 'war-drum', 'mending-charm'], lv: 3, act: 2, floor: 14, foe: 'Frost Hydra', coins: 145, interest: 22, parryCoins: 30, slot: 12, dpm: 2940, hit: 920, parries: 5, perf: 3, timeLeft: 29, bank: 245, skirmishes: 8, elites: 3, bosses: 2, dmg: 11_420, sets: 78, evos: 2 },
} as const;

export function buildSummitFloorRewardPreview(opts: { kind: SummitFloorKind; fighter: CharacterName; seed?: number }): SummitFloorRewardPreview {
  const { kind, fighter, seed = 4242 } = opts;
  const c = FLOOR_CFG[kind];
  const isBoss = kind === 'boss';
  const hasEvo = kind !== 'skirmish';
  const baseRun = createSpireRun(fighter, 0, seed);
  const reward: SpireRewardBundle = {
    nodeKind: kind, foeName: c.foe, coinsEarned: c.coins, interestCoins: c.interest, parryBonusCoins: c.parryCoins,
    slotPowerGained: c.slot, resonanceRateGained: isBoss ? 1.25 : undefined, dpm: c.dpm, biggestHit: c.hit,
    parries: c.parries, perfectParries: c.perf, timeLeftSec: c.timeLeft, timerTotalSec: 90,
    weaponOptions: ['war-drum', 'chaos-shard', 'fortunes-favor'].map(weaponId => ({ weaponId, level: c.lv })),
    weaponClaimed: false, weaponRerolled: false, weaponRerolls: 0, freeWeaponReroll: kind === 'elite',
    evolutionOptions: hasEvo ? evolutionOptionsForWeapons(c.weapons) : undefined, evolutionClaimed: !hasEvo, evolutionRerolls: 0,
    challengeResults: [
      { id: 'dev-ch-1', challenge: { kind: 'noMistakes' }, text: 'Finish with 0 missed matches', inspiredBy: 'Clean Precision', rewardKind: 'bonus_coins', rewardLabel: '+25 Coins Bonus', rewardAmount: 25, completed: true, detail: '0 mistakes!' },
      { id: 'dev-ch-2', challenge: { kind: 'streak', n: 10 }, text: 'Land a 10-Set clean streak before time runs out', inspiredBy: 'Tempo Mastery', rewardKind: 'upgrade_weapon', rewardLabel: 'Upgraded Draft', completed: hasEvo, detail: hasEvo ? '14 / 10 Streak' : '8 / 10 Streak' },
    ],
    isActBoss: isBoss,
  };
  const run: SpireRun = {
    ...baseRun, phase: 'reward', act: c.act, floor: c.floor, hearts: Math.max(2, baseRun.maxHearts - (isBoss ? 1 : 0)),
    coins: c.bank, weapons: [...c.weapons], weaponLevels: Object.fromEntries(c.weapons.map(w => [w, c.lv])),
    equippedEvolutions: isBoss ? { 'blast-powder': 'blast-powder:cluster-charge' } : {},
    awakenedEvoIds: isBoss ? ['blast-powder:cluster-charge'] : [], reward,
    stats: {
      ...baseRun.stats, floorsCleared: c.floor, skirmishesWon: c.skirmishes, elitesWon: c.elites, bossesWon: c.bosses,
      totalDamage: c.dmg, biggestHit: c.hit, peakDpm: c.dpm, totalSets: c.sets,
      parries: c.parries + 4, perfectParries: c.perf + 2, evolutionsForged: c.evos, lastFightTimeLeftSec: c.timeLeft,
    },
  };
  return { run, reward };
}

type ArchetypeTuple = readonly [
  readonly [string, string, string, string, string, string],
  number, number, number, number, string, string, IconName, string,
  number, number, number, number, number, number, number, number, number, number, number, number,
];

const CREW_NAMES = ['Maya', 'Leo', 'Koda', 'Nora', 'Toby', 'Zoe', 'Pip', 'Sora'] as const;
const CREW_OUTFITS = [ROYAL_CROWN_LOADOUT, CYBER_FEDORA_LOADOUT, WIZARD_SCARF_LOADOUT, RANGER_COWBOY_LOADOUT, PARTY_CONFETTI_LOADOUT] as const;

const ARCHETYPE_ROWS: readonly ArchetypeTuple[] = [
  [['blast-powder', 'prismatic-ray', 'rainbow-charm', 'amplifier-coil', 'mending-charm', 'mirror-shard'], 18_450, 7_650, 103, 1_480, 'Cluster Charge', 'blast-powder', 'lorc/fireball', 'Cluster Charge detonated the Ancient Dragon', 1_420, 14, 16, 12, 6, 5, 9, 15, 1_920, 1, 0, 5],
  [['snowball', 'war-drum', 'chrono-shard', 'chain-reaction', 'echo-chamber', 'magnet'], 13_420, 5_680, 94, 860, 'Prismatic Ray', 'snowball', 'lorc/lightning-helix', 'Lightning-fast speed chains shattered every boss attack', 1_040, 18, 17, 6, 2, 1, 3, 12, 540, 0, 0, 3],
  [['mending-charm', 'rally-horn', 'cascade-core', 'clarity-lens', 'thorn-bush', 'bounty-poster'], 9_860, 4_120, 71, 640, 'Aegis Counter', 'mending-charm', 'lorc/checked-shield', 'Golden Parries shut down every dragon breath', 2_050, 9, 11, 21, 13, 9, 18, 6, 290, 1, 2, 2],
  [['chaos-shard', 'glass-sword', 'echo-stone', 'war-drum', 'life-vessel', 'wild-card'], 11_740, 4_950, 82, 990, 'Prism Nova', 'chaos-shard', 'lorc/rainbow-star', 'Rainbow cascade chains lit up the entire board', 1_360, 13, 15, 8, 4, 4, 7, 24, 880, 0, 1, 4],
  [['fortunes-favor', 'glass-sword', 'amplifier-coil', 'blast-powder', 'snowball', 'wild-card'], 14_900, 6_140, 88, 1_960, 'Glass Breaker', 'glass-sword', 'skoll/bullseye', 'Glass Breaker detonated for a massive one-tap spike', 1_510, 11, 12, 5, 2, 2, 4, 9, 2_650, 2, 1, 3],
  [['chrono-shard', 'clarity-lens', 'echo-chamber', 'prismatic-ray', 'rally-horn', 'mirror-shard'], 12_180, 5_110, 118, 790, 'Chrono Surge', 'chrono-shard', 'delapouite/speedometer', 'Non-stop tempo engine hammered 118 Sets across the Summit', 920, 15, 19, 9, 5, 3, 6, 14, 480, 0, 0, 6],
  [['life-vessel', 'mending-charm', 'thorn-bush', 'cascade-core', 'war-drum', 'magnet'], 10_520, 4_390, 79, 710, 'Heartbloom', 'life-vessel', 'lorc/shining-heart', 'Clutch 1-Heart saves kept the entire crew rolling to the peak', 1_740, 10, 13, 14, 7, 16, 12, 8, 350, 1, 4, 3],
  [['chain-reaction', 'echo-stone', 'rainbow-charm', 'bounty-poster', 'chaos-shard', 'blast-powder'], 13_890, 5_820, 96, 1_240, 'Nova Cascade', 'chain-reaction', 'lorc/star-swirl', 'Evolved chain bursts lit up the board from Act 1 to Act 3', 1_260, 21, 14, 7, 3, 4, 5, 17, 1_340, 1, 1, 8],
];

function buildStudioWeaponLoadout(weaponPool: readonly string[], weaponCount: SummitWeaponCount, victory: boolean) {
  const count = Math.max(1, Math.min(6, Math.round(weaponCount)));
  const weapons = weaponPool.slice(0, count);
  const baseLevels = [4, 3, 3, 2, 2, 1];
  const weaponLevels = Object.fromEntries(weapons.map((w, i) => [w, victory ? (baseLevels[i] ?? 1) : Math.max(1, (baseLevels[i] ?? 2) - 1)]));
  const weaponStarforge: Record<string, number> = victory && count >= 4 && weapons[0] ? { [weapons[0]]: 1 } : {};
  const equippedEvolutions: Record<string, string> = {};
  const awakenedEvoIds: string[] = [];
  if (count >= 2) {
    for (const slot of count >= 4 ? [0, 2] : [0]) {
      const wid = weapons[slot];
      const evo = wid ? defaultEvolutionForWeapon(wid) : undefined;
      if (wid && evo) { equippedEvolutions[wid] = evo.id; awakenedEvoIds.push(evo.id); }
    }
  }
  return { weapons, weaponLevels, weaponStarforge, equippedEvolutions, awakenedEvoIds };
}

export function buildSummitEndPreview(opts: {
  victory: boolean; crewSize: SummitCrewSize; fighter: CharacterName;
  weaponCount?: SummitWeaponCount; weaponCountsByMember?: readonly SummitWeaponCount[];
  outfitPreset?: OutfitPresetId; shuffleIdx?: number; seed?: number; ascension?: number;
}): SummitEndPreview {
  const { victory, crewSize, fighter, weaponCount = 6, weaponCountsByMember, outfitPreset = 'royal', shuffleIdx = 0, seed = 4242, ascension = 0 } = opts;
  const otherFighters = FIGHTERS.map(f => f.name).filter(n => n !== fighter);
  const crewFighters: CharacterName[] = [fighter, ...Array.from({ length: crewSize - 1 }, (_, i) => otherFighters[(shuffleIdx * 3 + (i + 1) * 2) % otherFighters.length] ?? 'Sly Fox')];
  const effectiveLocalWardrobe = outfitPreset === 'equipped' ? undefined : resolveOutfitPreset(outfitPreset) ?? CREW_OUTFITS[shuffleIdx % CREW_OUTFITS.length];

  const specs = crewFighters.map((memberFighter, idx) => {
    const [weaponPool, totalDamage, finalDamage, sets, biggestHit, biggestHitSource, weaponId, weaponIcon, headline, fastestSetMs, maxCombo, maxCleanStreak, parries, perfectParries, heals, shields, rainbows, overkillDamage, mistakes, clutchWins, evolutionsForged] = ARCHETYPE_ROWS[(idx + shuffleIdx) % ARCHETYPE_ROWS.length];
    const name = CREW_NAMES[(idx + shuffleIdx * 2) % CREW_NAMES.length];
    const scale = (victory ? 1 : 0.62) * (idx === shuffleIdx % crewSize ? 1.14 : 1);
    return {
      id: `p${idx + 1}-${name.toLowerCase()}`, name, fighter: memberFighter, color: COOP_PLAYER_PALETTE[idx % COOP_PLAYER_PALETTE.length],
      wardrobe: idx === 0 ? effectiveLocalWardrobe ?? ROYAL_CROWN_LOADOUT : CREW_OUTFITS[(idx + shuffleIdx) % CREW_OUTFITS.length],
      weaponPool, totalDamage: Math.round(totalDamage * scale), finalDamage: Math.round(finalDamage * scale),
      sets: Math.max(18, Math.round(sets * (victory ? 1 : 0.65))), biggestHit: Math.round(biggestHit * scale),
      biggestHitSource, weaponId, weaponIcon, headline, fastestSetMs, maxCombo, maxCleanStreak,
      parries, perfectParries, heals, shields, rainbows, overkillDamage, mistakes, clutchWins, evolutionsForged,
    };
  });

  const local = specs[0];
  const localLoadout = buildStudioWeaponLoadout(local.weaponPool, weaponCountsByMember?.[0] ?? weaponCount, victory);
  const baseRun = createSpireRun(fighter, ascension, seed + shuffleIdx * 17);
  const finalFloor = victory ? 21 : 18;
  const finalEnemy = victory ? 'Ancient Dragon' : 'Storm Chimera';
  const r = Math.round;

  const climbHighlights: SpireClimbHighlights = {
    floors: [
      { floor: 7, act: 1, enemyName: 'Obsidian Golem', isBoss: true, isElite: false, won: true, damage: r(local.totalDamage * 0.25), biggestHit: r(local.biggestHit * 0.45), biggestHitSource: 'Blast Powder', fastestSetMs: local.fastestSetMs + 340, maxCombo: Math.max(6, local.maxCombo - 4), maxCleanStreak: Math.max(7, local.maxCleanStreak - 4), parries: Math.max(2, r(local.parries * 0.25)), perfectParries: Math.max(1, r(local.perfectParries * 0.25)), heals: 1, shields: 2, rainbows: Math.max(2, r(local.rainbows * 0.25)), evolutionsForged: 1, overkillDamage: r(local.overkillDamage * 0.2), sets: r(local.sets * 0.3), mistakes: 1, elapsedMs: 112_000, lowHpClutch: false },
      { floor: 14, act: 2, enemyName: 'Frost Hydra', isBoss: true, isElite: false, won: true, damage: r(local.totalDamage * 0.34), biggestHit: r(local.biggestHit * 0.72), biggestHitSource: local.biggestHitSource, fastestSetMs: local.fastestSetMs + 140, maxCombo: Math.max(8, local.maxCombo - 2), maxCleanStreak: Math.max(9, local.maxCleanStreak - 2), parries: Math.max(3, r(local.parries * 0.35)), perfectParries: Math.max(1, r(local.perfectParries * 0.35)), heals: 2, shields: 3, rainbows: Math.max(3, r(local.rainbows * 0.35)), evolutionsForged: 2, overkillDamage: r(local.overkillDamage * 0.35), sets: r(local.sets * 0.34), mistakes: 0, elapsedMs: 128_000, lowHpClutch: false },
      { floor: finalFloor, act: 3, enemyName: finalEnemy, isBoss: victory, isElite: !victory, won: victory, damage: local.finalDamage, biggestHit: local.biggestHit, biggestHitSource: local.biggestHitSource, fastestSetMs: local.fastestSetMs, maxCombo: local.maxCombo, maxCleanStreak: local.maxCleanStreak, parries: Math.max(2, r(local.parries * 0.4)), perfectParries: Math.max(1, r(local.perfectParries * 0.4)), heals: Math.max(1, local.heals - 3), shields: Math.max(2, local.shields - 5), rainbows: Math.max(3, r(local.rainbows * 0.4)), evolutionsForged: Math.max(1, local.evolutionsForged - 3), overkillDamage: victory ? r(local.overkillDamage * 0.45) : 0, sets: r(local.sets * 0.36), mistakes: victory ? 0 : 4, elapsedMs: 145_000, lowHpClutch: !victory },
    ],
    biggestHit: local.biggestHit, biggestHitFloor: finalFloor, biggestHitEnemy: finalEnemy, biggestHitSource: local.biggestHitSource,
    fastestSetMs: local.fastestSetMs, fastestSetFloor: finalFloor, maxCombo: local.maxCombo, maxCleanStreak: local.maxCleanStreak,
    totalParries: local.parries, totalPerfectParries: local.perfectParries, totalHeals: local.heals, totalShields: local.shields,
    totalRainbows: local.rainbows, totalOverkill: victory ? local.overkillDamage : 0,
    totalMistakes: victory ? local.mistakes : local.mistakes + 4, clutchWins: local.clutchWins, totalEvolutionsForged: local.evolutionsForged,
  };

  const run: SpireRun = {
    ...baseRun, phase: victory ? 'victory' : 'defeat', act: 3, floor: finalFloor, endless: false,
    hearts: victory ? Math.max(3, baseRun.maxHearts - 1) : 0, maxHearts: Math.max(5, baseRun.maxHearts),
    coins: victory ? 310 : 120, defeatedBy: victory ? undefined : 'Storm Chimera',
    coopPartySize: crewSize, coopRoomCode: crewSize > 1 ? 'STAR' : undefined, ...localLoadout,
    stats: {
      ...baseRun.stats, floorsCleared: victory ? 21 : 17, skirmishesWon: victory ? 10 : 8, elitesWon: victory ? 4 : 3,
      bossesWon: victory ? 3 : 2, totalDamage: local.totalDamage, biggestHit: local.biggestHit, peakDpm: victory ? 3240 : 2180,
      totalSets: local.sets, parries: local.parries, perfectParries: local.perfectParries, evolutionsForged: local.evolutionsForged,
      coinsSpent: 520, eventsResolved: 3, lastFightTimeLeftSec: victory ? 34 : 0,
    },
    climbHighlights,
  };

  if (crewSize === 1) {
    return { run, victory, weaponCount, climbHighlights, coopComparison: null, coopBreakdowns: undefined, coopPlayers: null, localPlayerId: local.id, localPlayerName: local.name, localWardrobe: effectiveLocalWardrobe };
  }

  const now = Date.now();
  const coopComparison: CoopDamageComparison = {
    mode: 'climb', durationMs: 385_000,
    players: specs.map((sp, i) => ({ playerId: sp.id, name: sp.name, fighter: sp.fighter, isLocal: i === 0, totalDamage: sp.totalDamage, sets: sp.sets, color: sp.color })),
    points: ([[0, 'Start', 0], [112_000, 'Act 1', 0.27], [240_000, 'Act 2', 0.61], [385_000, victory ? 'Summit' : 'Floor 18', 1]] as const)
      .map(([tMs, label, frac]) => ({ tMs, label, byPlayer: Object.fromEntries(specs.map(sp => [sp.id, r(sp.totalDamage * frac)])) })),
  };

  const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {};
  const coopPlayers: CoopPlayerInfo[] = specs.map((sp, idx) => {
    const ml = idx === 0 ? localLoadout : buildStudioWeaponLoadout(sp.weaponPool, weaponCountsByMember?.[idx] ?? weaponCount, victory);
    const primaryDmg = r(sp.finalDamage * 0.64);
    const secondaryDmg = Math.max(100, sp.finalDamage - primaryDmg);
    const highlights = {
      biggestHit: sp.biggestHit, biggestHitSource: sp.biggestHitSource, fastestSetMs: sp.fastestSetMs, maxCombo: sp.maxCombo,
      maxCleanStreak: sp.maxCleanStreak, parries: sp.parries, perfectParries: sp.perfectParries, heals: sp.heals, shields: sp.shields,
      rainbows: sp.rainbows, overkillDamage: victory ? sp.overkillDamage : 0, mistakes: sp.mistakes, clutchWins: sp.clutchWins,
      evolutionsForged: sp.evolutionsForged, topWeaponName: sp.biggestHitSource, elapsedMs: 385_000,
    };
    const secW = ml.weapons[1];
    coopBreakdowns[sp.id] = {
      totalDamage: sp.finalDamage, durationMs: 145_000, xAxisMode: 'time', headline: sp.headline,
      sources: [
        { id: sp.weaponId, name: sp.biggestHitSource, kind: Object.keys(ml.equippedEvolutions).length > 0 ? 'evolution' : 'weapon', weaponId: sp.weaponId, icon: sp.weaponIcon, color: sp.color, totalDamage: primaryDmg, share: 0.64, hits: 16, biggestHit: sp.biggestHit, cumulative: [0, r(primaryDmg * 0.28), r(primaryDmg * 0.65), primaryDmg] },
        { id: secW ?? sp.weaponId, name: secW ? 'Secondary Strike' : sp.biggestHitSource, kind: 'weapon', weaponId: secW ?? sp.weaponId, icon: 'lorc/drum', color: '#FB923C', totalDamage: secondaryDmg, share: 0.36, hits: 20, biggestHit: r(sp.biggestHit * 0.42), cumulative: [0, r(secondaryDmg * 0.3), r(secondaryDmg * 0.68), secondaryDmg] },
      ],
      points: [
        { tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 48_000, label: '48s', totalCumulative: r(sp.finalDamage * 0.28), stepDamage: r(sp.finalDamage * 0.28), peakSourceId: sp.weaponId },
        { tMs: 96_000, label: '1:36', totalCumulative: r(sp.finalDamage * 0.66), stepDamage: r(sp.finalDamage * 0.38), peakSourceId: sp.weaponId },
        { tMs: 145_000, label: '2:25', totalCumulative: sp.finalDamage, stepDamage: r(sp.finalDamage * 0.34), peakSourceId: sp.weaponId, callout: `${sp.biggestHit} Peak!` },
      ],
      crescendoBeats: [], weaponLevels: ml.weaponLevels, equippedEvolutions: ml.equippedEvolutions, wardrobe: sp.wardrobe, highlights,
    };
    return {
      playerId: sp.id, role: idx === 0 ? 'host' : 'guest', name: sp.name, fighter: sp.fighter,
      ready: true, connected: true, lastSeenAt: now, hearts: victory ? 5 : 0, maxHearts: 6,
      combo: sp.maxCombo, caged: false, rescueProgress: 0, rescueNeeded: 0, votedNodeId: null, phaseReady: true,
      build: { fighter: sp.fighter, act: 3, floor: finalFloor, hearts: victory ? 5 : 0, maxHearts: 6, coins: victory ? 280 : 110, ...ml, wardrobe: sp.wardrobe, highlights },
      wardrobe: sp.wardrobe, highlights,
    };
  });

  return { run, victory, weaponCount, climbHighlights, coopComparison, coopBreakdowns, coopPlayers, localPlayerId: local.id, localPlayerName: local.name, localWardrobe: effectiveLocalWardrobe };
}
