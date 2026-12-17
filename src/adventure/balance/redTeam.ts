/**
 * Red-Team / Archetype Synergy Balance Stress Suite (Pure TypeScript, zero RN/fs deps).
 * Stress-tests cross-layer builds across all fighters on 3T and 4/5T high-HP stress encounters.
 */
import type { AttributeName, CharacterName } from '@/types';
import type { AdventureSave, LevelDef, RunState, SynergyAttrId } from '../types';
import { ALL_ARMORY_WEAPON_IDS } from '../data/armory';
import { evolutionsForWeapon, getWeaponEvolution } from '../data/evolutions';
import { FIGHTERS } from '../data/fighters';
import { getLevel } from '../data/levels';
import { resolveParrySpec } from '../data/parry';
import { beltSynergyOverlap, weaponSynergyAttrs } from '../data/synergy';
import { weaponRole } from '../data/weaponRoles';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import { BOTS, simulateRun, type BotProfile } from '../engine/bot';
import { fixUnderstudyOrder, levelsBefore, worldOf } from '../engine/botBuilds';
import { createRng } from '../engine/rng';
import { charmSlotsOf } from '../loadout';
import { createMaxedSave } from '../progress';
import { FIVE_TRAITS, gearFromPairs, makeGearFields, scanSetDamage } from './simUtils';
import { clamp, roundN, seedOf } from './stats';
import { PARTNER_WEAPON_IDS } from './targets';

// ─── Public Types ────────────────────────────────────────────────────────────

export interface RedTeamShell {
  id: string; name: string; fighter: CharacterName; archetype: string; charms: readonly string[];
  equippedEvolutions: Readonly<Record<string, string>>; skillNodes?: readonly string[];
  synergyFocus: readonly SynergyAttrId[]; notes?: string;
}
/** Standard Red-Team high-HP / fast-parry stress modifier (+50% foe HP, 20% faster Parries). */
export const STRESS_ENCOUNTER_MODIFIER = { foeHpScale: 1.5, parryWindupScale: 0.8 } as const;

export interface RedTeamRunOptions {
  runs?: number; foeHpScale?: number; parryWindupScale?: number; bot?: BotProfile; seedBase?: number; skipPicks?: boolean;
  weaponLevel?: number; tuned?: boolean; evolutionLabTier?: number; upgrades?: Readonly<Record<string, number>>;
  starBudget?: number; attributes?: readonly AttributeName[]; boardSize?: number; shadingSurge?: boolean;
}
export interface RedTeamShellResult {
  shellId: string; shellName: string; fighter: CharacterName; levelId: string; foeHpScale: number;
  traits: number; runs: number; winRate: number; star3Rate: number; avgSets: number; minSets: number;
  avgElapsedSec: number; avgDamage: number; dpm: number; avgPeakBaseDamage: number; meanBaseDamageShare: number;
  avgSet0Evos: number; maxSet0Evos: number; avgSet1Evos: number; maxSet1Evos: number;
  avgSet2Evos: number; maxSet2Evos: number; avgTotalEvos: number;
  avgTimeLeftShare: number; avgElapsedShare: number; isBlowout: boolean;
}
export interface SearchRunawayOptions {
  foeHpScale?: number; parryWindupScale?: number; beltSize?: number; runsPerCandidate?: number; finalRuns?: number;
  maxEvaluations?: number; seed?: number; bot?: BotProfile; attributes?: readonly AttributeName[];
  boardSize?: number; shadingSurge?: boolean; weaponLevel?: number; tuned?: boolean;
  evolutionLabTier?: number; candidateWeapons?: readonly string[];
}
export interface SearchRunawayResult {
  fighter: CharacterName; levelId: string; foeHpScale: number; shell: RedTeamShell;
  metrics: RedTeamShellResult; initialMetrics: RedTeamShellResult;
  evaluations: number; improvements: number; objectiveScore: number;
}
export type RedTeamViolationRule =
  | 'set0_evo_spike' | 'set1_evo_spike' | 'set2_evo_spike'
  | 'starfall_blowout_avg_sets' | 'starfall_blowout_min_sets' | 'starfall_blowout_clock' | 'base_damage_share';
export interface RedTeamViolation {
  rule: RedTeamViolationRule; severity: 'error' | 'warn'; shellId: string; fighter: CharacterName;
  levelId: string; foeHpScale: number; actual: number; threshold: number; message: string;
}
export interface RedTeamAuditCase {
  shellId: string; levelId: string; foeHpScale?: number; parryWindupScale?: number;
  attributes?: readonly AttributeName[]; boardSize?: number; shadingSurge?: boolean; label?: string;
}
export interface RedTeamAuditOptions {
  shells?: readonly RedTeamShell[]; cases?: readonly RedTeamAuditCase[]; levels?: readonly string[];
  foeHpScale?: number; parryWindupScale?: number; runs?: number; bot?: BotProfile; attributes?: readonly AttributeName[]; boardSize?: number;
}
export interface RedTeamAuditEntry { shell: RedTeamShell; result: RedTeamShellResult; violations: RedTeamViolation[]; label: string }
export interface RedTeamAuditReport { entries: RedTeamAuditEntry[]; violations: RedTeamViolation[]; passed: boolean; summaryTable: string }

// ─── Guardrails & Curated Shells ─────────────────────────────────────────────

export const FIVE_TRAIT_ATTRIBUTES: readonly AttributeName[] = FIVE_TRAITS;
export const CAMPAIGN_BOSS_SWEEP_LEVELS = ['2-10', '3-10', '4-11', '5-5'] as const;
export const CAMPAIGN_TRIAL_SWEEP_LEVELS = ['2-5C', '2-8B', '2-9P', '3-5P'] as const;
export const CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS = ['2-5C', '2-8B', '2-9P', '2-10', '3-5P', '3-10', '4-11', '5-5'] as const;

export const RED_TEAM_GUARDRAILS = {
  maxSet0Evos: 0, maxSet1Evos: 1, maxAvgSet1Evos: 1.0, maxSet2Evos: 3, maxCampaignSet2Evos: 2, maxAvgSet2Evos: 2.2,
  minStarfallAvgSets: 4.5, minStarfallMinSets: 4, maxStarfallBlowoutTimeLeftShare: 0.85,
  maxStarfallBlowoutElapsedShare: 0.25, blowoutClockSetsCeiling: 4.75, blowoutMinWinRate: 0.5, minMeanBaseDamageShare: 0.3,
} as const;

const mkShell = (id: string, name: string, fighter: CharacterName, archetype: string, gear: readonly (readonly [string, string])[], synergyFocus: readonly SynergyAttrId[], notes?: string): RedTeamShell =>
  ({ id, name, fighter, archetype, ...gearFromPairs(gear), synergyFocus, notes });

export const ARCHETYPE_SHELLS: readonly RedTeamShell[] = [
  mkShell('penguin-prism-battery', 'Penguin Prism Battery', 'Emperor Penguin', 'Rainbow / Prism / Holo Battery',
    [['field-stone', 'fertile-expanse'], ['rainbow-charm', 'prismatic-apotheosis'], ['prismatic-ray', 'sweep-beam'], ['catalyst-prism', 'ignition-catalyst']], ['prism', 'holo', 'field_size']),
  mkShell('corgi-mega-board', 'Corgi Mega-Board Holo', 'Corgi', 'Mega-Board / Bonus Cards / Holo Growth',
    [['field-stone', 'fertile-expanse'], ['growth-seed', 'overgrowth-bloom'], ['wild-card', 'jokers-rainbow'], ['twin-seed', 'sprouting-doubles']], ['field_size', 'holo', 'destruction']),
  mkShell('fox-speed-fire', 'Fox Speed Burn-Echo', 'Sly Fox', 'Speed Combo / Burn / Echo Cascade',
    [['war-drum', 'thunder-anthem'], ['flint-spark', 'cinder-trail'], ['echo-stone', 'resonance-wave'], ['amplifier-coil', 'overvolt-arc']], ['streaks', 'burn', 'echoes']),
  mkShell('panda-grudge-blast', 'Panda Last Stand Blast', 'Panda', 'Last Stand (1♥ 2×) / Shield / Explosion Shell',
    [['blast-powder', 'cluster-charge'], ['life-link', 'heartblast-ward'], ['mending-charm', 'sanctuary-pulse'], ['flint-spark', 'cinder-trail']], ['shields', 'destruction', 'burn']),
  mkShell('axolotl-tidal-counter', 'Axolotl Tidal Counter', 'Axolotl', 'Counter / Perfect Parry / Big Scoop Echo',
    [['echo-stone', 'resonance-wave'], ['glass-sword', 'knife-edge-parry'], ['temporal-rift', 'rewind-ward'], ['crystal-orb', 'astral-archive']], ['parries', 'echoes', 'shields']),
  mkShell('tabby-heal-encore', 'Tabby Heal Encore Blast', 'Orange Tabby', 'Heal-to-Blast / Understudy / Encore Partner',
    [['mending-charm', 'sanctuary-pulse'], ['blast-powder', 'cluster-charge'], ['understudy', 'dress-rehearsal'], ['encore-mask', 'standing-ovation']], ['vitality', 'destruction', 'echoes']),
  mkShell('turtle-cairn-monolith', 'Cairn Turtle Spot', 'Cairn Turtle', 'Turtle Board Spot / Slot Power / Echoes',
    [['field-stone', 'fertile-expanse'], ['mirror-shard', 'hall-of-mirrors'], ['echo-stone', 'resonance-wave'], ['blast-powder', 'cluster-charge']], ['board_power', 'field_size', 'echoes']),
  mkShell('drake-crucible-ember', 'Ember Tiger Crucible', 'Ember Tiger', 'Ember Burn Chain (+15/+30/+45…) / Burn / Fuse Harvest',
    [['flint-spark', 'smelting-forge'], ['long-fuse', 'countdown-rush'], ['blast-powder', 'napalm-payload'], ['mending-charm', 'sanctuary-pulse']], ['burn', 'hazards', 'vitality']),
  mkShell('frog-chromatic-ladder', 'Plump Pig Chromatic', 'Plump Pig', 'Diff-Count Ladder / Prism / Album',
    [['rainbow-charm', 'spectrum-flare'], ['odd-one-out', 'spot-the-difference'], ['collectors-album', 'sticker-book'], ['field-stone', 'fertile-expanse']], ['prism', 'holo', 'field_size']),
  mkShell('raccoon-contraband-heist', 'Bandit Raccoon Heist', 'Bandit Raccoon', 'Contraband Stamp / Coin / Shield Engine',
    [['fortunes-favor', 'midas-cascade'], ['fortunes-blessing', 'sovereign-mint'], ['greedy-chest', 'treasure-hunt'], ['mending-charm', 'sanctuary-pulse']], ['coins', 'marks', 'shields']),
  mkShell('octopus-three-shell', 'Crafty Platypus Shell Game', 'Crafty Platypus', 'Blind Shell Chain (×1.30 + 30%) / Multi-Shell Sweep',
    [['fog-lantern', 'lighthouse-beam'], ['magnet', 'lodestone-pull'], ['mirror-shard', 'hall-of-mirrors'], ['echo-stone', 'resonance-wave']], ['marks', 'board_power', 'holo']),
  mkShell('jellyfish-voltaic-storm', 'Chill Capybara Supercell', 'Chill Capybara', 'All-Bolt Storm / Extra Trait / Rally',
    [['prismatic-ray', 'sweep-beam'], ['rally-horn', 'vanguard-blast'], ['catalyst-prism', 'ignition-catalyst'], ['time-drop', 'golden-hour']], ['shape_bolt', 'prism', 'time']),
  mkShell('viper-coiled-fangs', 'Sleepy Sloth Ambush', 'Sleepy Sloth', 'Patient Coil / 3s Triple Fang Chain',
    [['war-drum', 'battle-cadence'], ['amplifier-coil', 'overvolt-arc'], ['snowball', 'avalanche-roll'], ['time-drop', 'golden-hour']], ['streaks', 'time', 'echoes']),
  mkShell('hare-pocket-tempo', 'March Hare Metronome', 'March Hare', '4/4 Beat Pocket / Harmony / Encore',
    [['chrono-shard', 'tempo-lock'], ['echo-stone', 'resonance-wave'], ['time-drop', 'golden-hour'], ['encore-mask', 'second-act']], ['time', 'echoes', 'parries']),
  mkShell('monkey-third-crown', 'Monkey Third-Card Crown', 'Monkey', '0.5× / 0.5× / 3× Tap Order / Power & Marks',
    [['bounty-poster', 'dead-or-alive'], ['mirror-shard', 'hall-of-mirrors'], ['pinata', 'candy-barrage'], ['echo-stone', 'resonance-wave']], ['board_power', 'holo', 'marks']),
];

export const getRedTeamShell = (id: string): RedTeamShell | undefined => ARCHETYPE_SHELLS.find(s => s.id === id);

// ─── Progression, Level Scaling & Simulator ──────────────────────────────────

export const buildRedTeamLevel = (
  levelId: string,
  opts: Pick<RedTeamRunOptions, 'foeHpScale' | 'parryWindupScale' | 'attributes' | 'boardSize' | 'shadingSurge'> = {}
): LevelDef => {
  const base = getLevel(levelId);
  const foeHpScale = opts.foeHpScale ?? 1;
  const parryWindupScale = opts.parryWindupScale ?? 1;
  const hasScale = foeHpScale !== 1 || parryWindupScale !== 1;
  const hasRule = opts.attributes !== undefined || opts.boardSize !== undefined || opts.shadingSurge !== undefined;
  if (!hasScale && !hasRule) return base;
  const foes = !hasScale ? base.foes : base.foes.map(foe => {
    const rawParry = resolveParrySpec(base, foe);
    const parry = rawParry ? { ...rawParry, windupMs: Math.max(4000, Math.round(rawParry.windupMs * parryWindupScale)) } : rawParry;
    return { ...foe, hp: Math.max(1, Math.round(foe.hp * foeHpScale)), parry };
  });
  return {
    ...base, foes,
    rules: {
      ...base.rules,
      ...(opts.attributes !== undefined ? { attributes: [...opts.attributes] } : {}),
      ...(opts.boardSize !== undefined ? { boardSize: opts.boardSize } : {}),
      ...(opts.shadingSurge !== undefined ? { shadingSurge: opts.shadingSurge } : {}),
    },
  };
};

const progressionDefaultsFor = (level: LevelDef) => {
  const world = worldOf(level), tier = world <= 1 ? 0 : world <= 3 ? 1 : world === 4 ? 2 : 3;
  return { world, weaponLevel: clamp(world, 1, MAX_WEAPON_LEVEL), tuned: world >= 4, tier, beltSlots: world <= 1 ? 3 : world === 2 ? 4 : world <= 4 ? 5 : 6 };
};

export const buildRedTeamSave = (shell: RedTeamShell, level: LevelDef, opts: RedTeamRunOptions = {}): AdventureSave => {
  const d = progressionDefaultsFor(level), weaponLevel = clamp(opts.weaponLevel ?? d.weaponLevel, 1, MAX_WEAPON_LEVEL);
  const evolutionLabTier = Math.max(0, opts.evolutionLabTier ?? d.tier), neededSlots = Math.max(d.beltSlots, shell.charms.length);
  const stars: Record<string, number> = Object.fromEntries(levelsBefore(level).map(prev => [prev.id, 3]));
  if (neededSlots >= 4) stars['1-10'] = Math.max(stars['1-10'] ?? 0, 3);
  if (neededSlots >= 5) stars['2-10'] = Math.max(stars['2-10'] ?? 0, 3);

  const gear = makeGearFields(weaponLevel, opts.tuned ?? d.tuned, neededSlots);
  const charms = fixUnderstudyOrder(shell.charms);
  const evoPairs = charms.map(w => [w, shell.equippedEvolutions[w]] as const).filter((p): p is [string, string] => !!p[1] && !!getWeaponEvolution(p[1]));

  return {
    ...createMaxedSave(), selectedFighter: shell.fighter, armory: gear.armory, charms, stars, completedBounties: [],
    upgrades: { ...(d.tier > 0 ? { heavy_hitter: d.tier } : {}), ...(evolutionLabTier > 0 ? { evolution_lab: evolutionLabTier } : {}), ...(neededSlots >= 6 ? { charm_belt: 1 } : {}), ...(opts.upgrades ?? {}) },
    coinsUnlocked: true, workshopUnlocked: d.world >= 2, legacyWeaponTiers: gear.legacyWeaponTiers, weaponTuning: gear.weaponTuning,
    unlockedWeaponEvolutions: evoPairs.map(([, e]) => e), equippedEvolutions: Object.fromEntries(evoPairs),
  };
};

const countEarlyEvolutionIgnitions = (state: RunState) => {
  const evoStarts = (lines: RunState['log'][number]['lines']) => lines.reduce((n, l) => n + (l.type === 'evolution_start' ? 1 : 0), 0);
  let set0Evos = 0, set1Evos = 0, set2Evos = 0, phase: 0 | 1 | 2 | 3 = 0, setT = -1;
  for (const e of state.log) {
    if (phase === 1 && !(e.kind === 'burn' && e.t === setT)) phase = 2;
    if (phase === 3 && !(e.kind === 'burn' && e.t === setT)) break;
    const c = evoStarts(e.lines);
    if (e.kind === 'set') {
      if (phase === 0) { phase = 1; setT = e.t; set1Evos += c; set2Evos += c; }
      else if (phase === 2) { phase = 3; setT = e.t; set2Evos += c; }
      else break;
    } else if (phase === 0) { set0Evos += c; set1Evos += c; set2Evos += c; }
    else if (phase === 1) { set1Evos += c; set2Evos += c; }
    else set2Evos += c;
  }
  return { set0Evos, set1Evos, set2Evos };
};

export const evaluateIsBlowout = (p: {
  winRate: number; avgSets: number; minSets: number; avgTimeLeftShare: number; avgElapsedShare: number; foeHpScale: number;
}): boolean => {
  const G = RED_TEAM_GUARDRAILS;
  if (p.winRate < G.blowoutMinWinRate) return false;
  if (p.avgSets < G.minStarfallAvgSets || p.minSets < G.minStarfallMinSets) return true;
  return p.foeHpScale >= 1.5 && p.avgElapsedShare > 0 && p.avgElapsedShare < G.maxStarfallBlowoutElapsedShare &&
    p.avgTimeLeftShare > G.maxStarfallBlowoutTimeLeftShare && p.avgSets < G.blowoutClockSetsCeiling;
};

export const runRedTeamShell = (shell: RedTeamShell, levelId: string, opts: RedTeamRunOptions = {}): RedTeamShellResult => {
  const runs = Math.max(1, opts.runs ?? 8), foeHpScale = opts.foeHpScale ?? 1;
  const bot = opts.bot ?? BOTS.average, seedBase = opts.seedBase ?? 1000, skipPicks = opts.skipPicks ?? true;
  const level = buildRedTeamLevel(levelId, opts), save = buildRedTeamSave(shell, level, opts);

  let wins = 0, star3s = 0, setsSum = 0, minWinSets = Infinity, minAllSets = Infinity, elapsedSum = 0, dmgSum = 0, peakBaseSum = 0;
  let baseDmgTotal = 0, setDmgTotal = 0, set0Sum = 0, maxSet0Evos = 0, set1Sum = 0, maxSet1Evos = 0, set2Sum = 0, maxSet2Evos = 0, totalEvoSum = 0, timeLeftSum = 0;

  for (let i = 0; i < runs; i++) {
    const res = simulateRun(level, save, bot, seedOf(i, seedBase), undefined, { skipPicks });
    const s = res.state, won = s.status === 'won' && s.foeHp <= 0;
    if (won) { wins += 1; if (s.matches < minWinSets) minWinSets = s.matches; if (res.stars > 0) star3s += 1; }
    if (s.matches < minAllSets) minAllSets = s.matches;
    setsSum += s.matches; elapsedSum += s.elapsedMs / 1000; dmgSum += s.totalDamage;
    peakBaseSum += s.fightMetrics?.maxBaseDamage ?? 0; totalEvoSum += s.evolutionsTriggered;
    const e = countEarlyEvolutionIgnitions(s);
    set0Sum += e.set0Evos; maxSet0Evos = Math.max(maxSet0Evos, e.set0Evos);
    set1Sum += e.set1Evos; maxSet1Evos = Math.max(maxSet1Evos, e.set1Evos);
    set2Sum += e.set2Evos; maxSet2Evos = Math.max(maxSet2Evos, e.set2Evos);
    if (typeof level.rules.timer === 'number' && level.rules.timer > 0) timeLeftSum += clamp((s.timeLeft ?? 0) / level.rules.timer, 0, 1);
    const dmg = scanSetDamage(s.log, true);
    baseDmgTotal += dmg.baseDmg; setDmgTotal += dmg.setDmg;
  }

  const winRate = wins / runs, avgSets = setsSum / runs, minSets = wins > 0 ? minWinSets : minAllSets === Infinity ? 0 : minAllSets;
  const avgElapsedSec = elapsedSum / runs, avgDamage = dmgSum / runs, avgTimeLeftShare = timeLeftSum / runs;
  const avgElapsedShare = typeof level.rules.timer === 'number' && level.rules.timer > 0 ? avgElapsedSec / level.rules.timer : 0;

  return {
    shellId: shell.id, shellName: shell.name, fighter: shell.fighter, levelId, foeHpScale, traits: level.rules.attributes.length, runs,
    winRate: roundN(winRate, 3), star3Rate: roundN(star3s / runs, 3), avgSets: roundN(avgSets, 2), minSets,
    avgElapsedSec: roundN(avgElapsedSec, 2), avgDamage: roundN(avgDamage, 1),
    dpm: roundN(avgElapsedSec > 0 ? avgDamage / (avgElapsedSec / 60) : avgDamage, 1),
    avgPeakBaseDamage: roundN(peakBaseSum / runs, 1), meanBaseDamageShare: roundN(setDmgTotal > 0 ? baseDmgTotal / setDmgTotal : 1, 3),
    avgSet0Evos: roundN(set0Sum / runs, 2), maxSet0Evos, avgSet1Evos: roundN(set1Sum / runs, 2), maxSet1Evos,
    avgSet2Evos: roundN(set2Sum / runs, 2), maxSet2Evos, avgTotalEvos: roundN(totalEvoSum / runs, 2),
    avgTimeLeftShare: roundN(avgTimeLeftShare, 3), avgElapsedShare: roundN(avgElapsedShare, 3),
    isBlowout: evaluateIsBlowout({ winRate, avgSets, minSets, avgTimeLeftShare, avgElapsedShare, foeHpScale }),
  };
};

// ─── Greedy / Hill-Climbing Synergy Belt Searcher ────────────────────────────

export const FIGHTER_SIGNATURE_SYNERGIES: Readonly<Record<CharacterName, readonly SynergyAttrId[]>> = {
  'Orange Tabby': ['vitality', 'destruction', 'echoes'], 'Sly Fox': ['burn', 'echoes', 'streaks'],
  Panda: ['shields', 'destruction', 'burn'], 'Emperor Penguin': ['prism', 'holo', 'field_size'],
  Corgi: ['field_size', 'holo', 'destruction'], Axolotl: ['hints', 'prism', 'holo'],
  'Cairn Turtle': ['board_power', 'field_size', 'echoes'], 'Ember Tiger': ['burn', 'destruction', 'echoes'],
  'Plump Pig': ['prism', 'shading', 'holo'], 'Bandit Raccoon': ['coins', 'marks', 'destruction'],
  'Crafty Platypus': ['holo', 'marks', 'board_power'], 'Chill Capybara': ['shape_bolt', 'shading', 'prism'],
  'Sleepy Sloth': ['streaks', 'time', 'parries'], 'March Hare': ['time', 'echoes', 'parries'],
  Monkey: ['board_power', 'holo', 'marks', 'coins'],
};

const bestEvoForSynergy = (weaponId: string, targets: readonly SynergyAttrId[]): string | undefined => {
  const evos = evolutionsForWeapon(weaponId);
  if (!evos.length) return undefined;
  const tSet = new Set(targets);
  const sc = (e: (typeof evos)[number]) => e.synergyTags.filter(t => tSet.has(t)).length * 10 - e.slotIndex;
  return evos.reduce((best, e) => (sc(e) > sc(best) ? e : best)).id;
};

const runawayScore = (m: RedTeamShellResult): number =>
  roundN(m.dpm + (m.winRate >= 0.5 ? 2000 : 600) * m.winRate + (m.winRate > 0 ? 1500 / Math.max(1, m.avgSets) : 0) + m.avgSet1Evos * 120, 2);

export const searchRunawayBelt = (fighter: CharacterName, levelId: string, opts: SearchRunawayOptions = {}): SearchRunawayResult => {
  const foeHpScale = opts.foeHpScale ?? STRESS_ENCOUNTER_MODIFIER.foeHpScale;
  const parryWindupScale = opts.parryWindupScale ?? STRESS_ENCOUNTER_MODIFIER.parryWindupScale;
  const runsPerCand = Math.max(1, opts.runsPerCandidate ?? 3);
  const finalRuns = Math.max(runsPerCand, opts.finalRuns ?? 6), maxEvals = Math.max(5, opts.maxEvaluations ?? 20), seed = opts.seed ?? 42;
  const rng = createRng(seed ^ (fighter.length * 2654435761));
  const level = buildRedTeamLevel(levelId, { ...opts, foeHpScale, parryWindupScale }), beltSize = clamp(opts.beltSize ?? Math.min(4, progressionDefaultsFor(level).beltSlots), 2, 6);
  const pool = [...(opts.candidateWeapons ?? ALL_ARMORY_WEAPON_IDS)], focus = FIGHTER_SIGNATURE_SYNERGIES[fighter];
  const affinity = (id: string) => weaponSynergyAttrs(id).filter(a => focus.includes(a)).length * 3 + (weaponRole(id) === 'damage' ? 1.5 : 0);

  const ranked = pool.filter(id => !PARTNER_WEAPON_IDS.has(id)).sort((a, b) => affinity(b) - affinity(a) || a.localeCompare(b));
  const seedBelt: string[] = ranked.length ? [ranked[0]] : [];
  while (seedBelt.length < beltSize) {
    const rem = pool.filter(id => !seedBelt.includes(id));
    if (!rem.length) break;
    let bestId = rem[0], bestS = -Infinity;
    for (const id of rem) { const s = beltSynergyOverlap(id, seedBelt).length * 4 + affinity(id) + rng.next() * 0.5; if (s > bestS) { bestS = s; bestId = id; } }
    seedBelt.push(bestId);
  }

  const makeShell = (belt: readonly string[], suffix: string): RedTeamShell => {
    const ordered = fixUnderstudyOrder(belt), attrs = [...new Set([...focus, ...ordered.flatMap(w => weaponSynergyAttrs(w))])];
    return {
      id: `search-${fighter.toLowerCase().replace(/\s+/g, '-')}-${levelId}-${suffix}`,
      name: `${fighter} Discovered (${levelId})`, fighter, archetype: `Discovered ${focus.join('/')}`, charms: ordered,
      equippedEvolutions: Object.fromEntries(ordered.flatMap(w => { const e = bestEvoForSynergy(w, attrs); return e ? [[w, e]] : []; })),
      synergyFocus: focus,
    };
  };
  const runOpts = (runs: number): RedTeamRunOptions => ({
    runs, foeHpScale, parryWindupScale, bot: opts.bot, attributes: opts.attributes, boardSize: opts.boardSize, shadingSurge: opts.shadingSurge,
    weaponLevel: opts.weaponLevel, tuned: opts.tuned, evolutionLabTier: opts.evolutionLabTier, skipPicks: true, seedBase: 2000 + seed * 31,
  });

  let bestBelt = fixUnderstudyOrder(seedBelt);
  const initialMetrics = runRedTeamShell(makeShell(bestBelt, 'seed'), levelId, runOpts(runsPerCand));
  let bestMetrics = initialMetrics, bestScore = runawayScore(bestMetrics), evaluations = 1, improvements = 0;
  const triedKeys = new Set<string>([bestBelt.join('|')]);

  while (evaluations < maxEvals) {
    const cands: { belt: string[]; priority: number }[] = [];
    for (let slot = 0; slot < bestBelt.length; slot++) {
      const others = bestBelt.filter((_, idx) => idx !== slot);
      for (const w of pool) {
        if (bestBelt.includes(w)) continue;
        const nextBelt = fixUnderstudyOrder([...bestBelt.slice(0, slot), w, ...bestBelt.slice(slot + 1)]);
        if (!triedKeys.has(nextBelt.join('|'))) cands.push({ belt: nextBelt, priority: beltSynergyOverlap(w, others).length * 5 + affinity(w) + rng.next() * 2.5 });
      }
    }
    if (!cands.length) break;
    cands.sort((a, b) => b.priority - a.priority);
    for (let i = 0; i < Math.min(cands.length, 6, maxEvals - evaluations) && evaluations < maxEvals; i++) {
      const candBelt = cands[i].belt, key = candBelt.join('|');
      if (triedKeys.has(key)) continue;
      triedKeys.add(key);
      const m = runRedTeamShell(makeShell(candBelt, `e${evaluations}`), levelId, runOpts(runsPerCand));
      evaluations += 1;
      const sc = runawayScore(m);
      if (sc > bestScore) { bestBelt = candBelt; bestMetrics = m; bestScore = sc; improvements += 1; break; }
    }
  }

  const finalShell = makeShell(bestBelt, 'best');
  const finalMetrics = finalRuns === runsPerCand ? { ...bestMetrics, shellId: finalShell.id, shellName: finalShell.name } : runRedTeamShell(finalShell, levelId, runOpts(finalRuns));
  return { fighter, levelId, foeHpScale, shell: finalShell, metrics: finalMetrics, initialMetrics, evaluations, improvements, objectiveScore: runawayScore(finalMetrics) };
};

// ─── Guardrails, Formatting & Audit Runner ───────────────────────────────────

export const checkRedTeamGuardrails = (r: RedTeamShellResult): RedTeamViolation[] => {
  const G = RED_TEAM_GUARDRAILS, vs: RedTeamViolation[] = [];
  const scaleTag = `${r.foeHpScale.toFixed(1)}×`;
  const add = (rule: RedTeamViolationRule, severity: 'error' | 'warn', actual: number, threshold: number, message: string) =>
    vs.push({ rule, severity, shellId: r.shellId, fighter: r.fighter, levelId: r.levelId, foeHpScale: r.foeHpScale, actual, threshold, message });

  if (r.maxSet0Evos > G.maxSet0Evos) add('set0_evo_spike', 'error', r.maxSet0Evos, G.maxSet0Evos, `${r.shellId} on ${r.levelId} (${scaleTag}) ignited ${r.maxSet0Evos} evo(s) at Turn 0 before Set 1 (max ${G.maxSet0Evos})`);
  if (r.maxSet1Evos > G.maxSet1Evos || r.avgSet1Evos > G.maxAvgSet1Evos) {
    const m = r.maxSet1Evos > G.maxSet1Evos;
    add('set1_evo_spike', 'error', m ? r.maxSet1Evos : r.avgSet1Evos, m ? G.maxSet1Evos : G.maxAvgSet1Evos, `${r.shellId} on ${r.levelId} (${scaleTag}) spiked Set-1 evos: max=${r.maxSet1Evos} (cap ${G.maxSet1Evos}), avg=${r.avgSet1Evos} (cap ${G.maxAvgSet1Evos})`);
  }
  const s2Cap = r.traits <= 3 ? G.maxCampaignSet2Evos : G.maxSet2Evos;
  if (r.maxSet2Evos > s2Cap || r.avgSet2Evos > G.maxAvgSet2Evos) {
    const m = r.maxSet2Evos > s2Cap;
    add('set2_evo_spike', 'error', m ? r.maxSet2Evos : r.avgSet2Evos, m ? s2Cap : G.maxAvgSet2Evos, `${r.shellId} on ${r.levelId} (${scaleTag}) spiked Set-2 evos: max=${r.maxSet2Evos} (cap ${s2Cap}), avg=${r.avgSet2Evos} (cap ${G.maxAvgSet2Evos})`);
  }
  if (r.foeHpScale >= 1.5 && r.winRate >= G.blowoutMinWinRate) {
    if (r.avgSets < G.minStarfallAvgSets) add('starfall_blowout_avg_sets', 'error', r.avgSets, G.minStarfallAvgSets, `${r.shellId} on ${r.levelId} (${scaleTag}) blew out the fight in avg ${r.avgSets} Sets (floor ${G.minStarfallAvgSets})`);
    if (r.minSets < G.minStarfallMinSets) add('starfall_blowout_min_sets', 'error', r.minSets, G.minStarfallMinSets, `${r.shellId} on ${r.levelId} (${scaleTag}) deleted the foe in ${r.minSets} Sets (floor ${G.minStarfallMinSets})`);
    if (r.avgElapsedShare > 0 && r.avgElapsedShare < G.maxStarfallBlowoutElapsedShare && r.avgTimeLeftShare > G.maxStarfallBlowoutTimeLeftShare && r.avgSets < G.blowoutClockSetsCeiling) {
      add('starfall_blowout_clock', 'error', r.avgTimeLeftShare, G.maxStarfallBlowoutTimeLeftShare, `${r.shellId} on ${r.levelId} (${scaleTag}) finished in ${(r.avgElapsedShare * 100).toFixed(0)}% of base clock (${(r.avgTimeLeftShare * 100).toFixed(0)}% clock left) in ${r.avgSets} Sets`);
    }
  }
  if (r.meanBaseDamageShare < G.minMeanBaseDamageShare) add('base_damage_share', 'warn', r.meanBaseDamageShare, G.minMeanBaseDamageShare, `${r.shellId} on ${r.levelId} (${scaleTag}) base damage share dropped to ${(r.meanBaseDamageShare * 100).toFixed(1)}% (floor ${(G.minMeanBaseDamageShare * 100).toFixed(0)}%)`);
  return vs;
};

export const formatRedTeamSummaryTable = (entries: readonly RedTeamAuditEntry[]): string => {
  const hdr = [
    'Shell'.padEnd(23), 'Lvl'.padEnd(10), 'HP×', 'Win%'.padStart(5), '3★%'.padStart(5), 'Sets(min)'.padStart(10),
    'Sec'.padStart(6), 'S0/S1/S2'.padStart(9), 'Evos'.padStart(5), 'Base%'.padStart(6), 'Clk%'.padStart(5), 'Status',
  ].join(' | ');
  const rows = entries.map(({ result: r, violations, label }) => {
    const errs = violations.filter(v => v.severity === 'error');
    const warns = violations.filter(v => v.severity === 'warn');
    const st = errs.length ? `FAIL(${errs.map(e => e.rule).join(',')})` : warns.length ? `WARN(${warns.map(w => w.rule).join(',')})` : 'OK';
    return [
      r.shellId.padEnd(23), label.padEnd(10), `${r.foeHpScale.toFixed(1)}`.padStart(3),
      `${Math.round(r.winRate * 100)}%`.padStart(5), `${Math.round(r.star3Rate * 100)}%`.padStart(5),
      `${r.avgSets.toFixed(1)}(${r.minSets})`.padStart(10), r.avgElapsedSec.toFixed(1).padStart(6),
      `${r.maxSet0Evos}/${r.maxSet1Evos}/${r.maxSet2Evos}`.padStart(9), r.avgTotalEvos.toFixed(1).padStart(5),
      `${Math.round(r.meanBaseDamageShare * 100)}%`.padStart(6), `${Math.round(r.avgTimeLeftShare * 100)}%`.padStart(5), st,
    ].join(' | ');
  });
  return [hdr, '-'.repeat(hdr.length), ...rows].join('\n');
};

export const buildCampaignBossTrialSweepCases = (opts: { shells?: readonly RedTeamShell[]; foeHpScale?: number; parryWindupScale?: number; includeFiveTrait?: boolean } = {}): RedTeamAuditCase[] => {
  const shells = opts.shells ?? ARCHETYPE_SHELLS;
  const foeHpScale = opts.foeHpScale ?? STRESS_ENCOUNTER_MODIFIER.foeHpScale;
  const parryWindupScale = opts.parryWindupScale ?? STRESS_ENCOUNTER_MODIFIER.parryWindupScale;
  const base: RedTeamAuditCase[] = shells.flatMap(s => CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS.map(levelId => ({ shellId: s.id, levelId, foeHpScale, parryWindupScale })));
  return opts.includeFiveTrait
    ? [...base, ...shells.map(s => ({ shellId: s.id, levelId: '4-11', foeHpScale, parryWindupScale, attributes: FIVE_TRAIT_ATTRIBUTES, boardSize: 18, shadingSurge: false, label: '4-11(5T)' }))]
    : base;
};

export const auditRedTeam = (opts: RedTeamAuditOptions = {}): RedTeamAuditReport => {
  const shells = opts.shells ?? ARCHETYPE_SHELLS, shellMap = new Map(shells.map(s => [s.id, s]));
  const runs = opts.runs ?? 6;
  const foeHpScale = opts.foeHpScale ?? STRESS_ENCOUNTER_MODIFIER.foeHpScale;
  const parryWindupScale = opts.parryWindupScale ?? STRESS_ENCOUNTER_MODIFIER.parryWindupScale;
  const cases: RedTeamAuditCase[] = opts.cases !== undefined
    ? [...opts.cases]
    : shells.flatMap(s => (opts.levels ?? CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS).map(levelId => ({
        shellId: s.id, levelId, foeHpScale, parryWindupScale, attributes: opts.attributes, boardSize: opts.boardSize,
      })));
  const entries: RedTeamAuditEntry[] = [], violations: RedTeamViolation[] = [];
  for (const c of cases) {
    const shell = shellMap.get(c.shellId) ?? getRedTeamShell(c.shellId);
    if (!shell) throw new Error(`Unknown Red-Team shell: ${c.shellId}`);
    const result = runRedTeamShell(shell, c.levelId, {
      runs, foeHpScale: c.foeHpScale ?? foeHpScale, parryWindupScale: c.parryWindupScale ?? parryWindupScale, bot: opts.bot,
      attributes: c.attributes, boardSize: c.boardSize, shadingSurge: c.shadingSurge,
    });
    const v = checkRedTeamGuardrails(result);
    entries.push({ shell, result, violations: v, label: c.label ?? (c.attributes ? `${c.levelId}(${c.attributes.length}T)` : c.levelId) });
    violations.push(...v);
  }
  return { entries, violations, passed: violations.every(v => v.severity !== 'error'), summaryTable: formatRedTeamSummaryTable(entries) };
};

export const validateRedTeamShell = (shell: RedTeamShell): string[] => {
  if (!FIGHTERS.some(f => f.name === shell.fighter)) return [`${shell.id}: unknown fighter "${shell.fighter}"`];
  const errs: string[] = [];
  if (!shell.charms.length) errs.push(`${shell.id}: charms is empty`);
  if (new Set(shell.charms).size !== shell.charms.length) errs.push(`${shell.id}: duplicate charms in belt`);
  if (shell.charms[0] === 'understudy') errs.push(`${shell.id}: understudy cannot be in slot 0`);
  for (const wId of shell.charms) {
    if (!ALL_ARMORY_WEAPON_IDS.includes(wId)) errs.push(`${shell.id}: unknown weapon "${wId}"`);
    const evoId = shell.equippedEvolutions[wId], def = evoId ? getWeaponEvolution(evoId) : undefined;
    if (!evoId) errs.push(`${shell.id}: missing equipped evolution for "${wId}"`);
    else if (!def || def.weaponId !== wId) errs.push(`${shell.id}: invalid evolution "${evoId}" for weapon "${wId}"`);
  }
  for (const [wId, evoId] of Object.entries(shell.equippedEvolutions)) if (!shell.charms.includes(wId)) errs.push(`${shell.id}: equippedEvolutions references non-held weapon "${wId}" (${evoId})`);
  const maxSlots = charmSlotsOf({ stars: { '1-10': 3, '2-10': 3 }, upgrades: { charm_belt: 1 } });
  if (shell.charms.length > maxSlots) errs.push(`${shell.id}: ${shell.charms.length} charms exceeds max belt slots (${maxSlots})`);
  const attrsOf = (wId: string) => {
    const out = new Set<SynergyAttrId>(weaponSynergyAttrs(wId));
    const def = shell.equippedEvolutions[wId] ? getWeaponEvolution(shell.equippedEvolutions[wId]) : undefined;
    if (def) for (const a of [...(def.enables ?? []), ...(def.payoffs ?? []), ...(def.anti ?? []), ...(def.synergyTags ?? [])]) out.add(a);
    return out;
  };
  if (shell.charms.length >= 2 && !shell.charms.some((w, i) => { const a = attrsOf(w); return shell.charms.some((o, j) => j !== i && [...attrsOf(o)].some(attr => a.has(attr))); })) {
    errs.push(`${shell.id}: belt has zero Synergy Graph overlap across charms`);
  }
  return errs;
};
