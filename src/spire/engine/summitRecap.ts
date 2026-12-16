/**
 * Starfall Summit — Pure Recap, Sandbox-VR Badass Titles, Personalized Compliments,
 * 1–6 Weapon Arsenal Badges, Greatest Hits Timeline & Group Photo Studio Catalog Engine.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import type { RunState } from '@/adventure/types';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution, normalizeLegacyEvolutionId } from '@/adventure/data/evolutions';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import {
  COOP_MAX_PLAYERS,
  COOP_PLAYER_PALETTE,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerHighlightStats,
  type CoopPlayerInfo,
} from '@/coop/protocol';
import type { RigEmotionId, WardrobeLoadout } from '@/rig/types';
import { formatBigNumber } from '@/utils/bigNumber';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { FINAL_SUMMIT_ACT, STARTER_KITS } from '../data/encounters';
import type { CoopDamageComparison, SpireClimbHighlights, SpireFloorHighlightRecord, SpireRun } from '../types';

export type FighterName = CharacterName;
export type EmoteId =
  | 'victory_boogie' | 'cool_shades_flex' | 'happy_zoomies_spin' | 'counter_stance'
  | 'muscle_flex' | 'dramatic_oops' | 'hero_bow' | 'bouncy_vibe';
export type { SpireClimbHighlights, SpireFloorHighlightRecord };

export interface ExtractFloorHighlightMeta {
  floor: number; act: number; enemyName: string; isBoss: boolean; isElite: boolean; won: boolean;
}
export interface SummitWeaponBadge {
  id: string; name: string; icon: IconName; level: number; starforge?: number;
  evolutionId?: string; evolutionName?: string; evolutionIcon?: IconName; evolutionAccent?: string;
}
export interface SummitCrewMemberRecap {
  id: string; playerName: string; fighter: FighterName; color: string; isLocal: boolean;
  wardrobe?: WardrobeLoadout; title: string; titleBadgeIcon: IconName; subtitle: string;
  compliment: string; greatestHitLabel: string; greatestHitValue: string; greatestHitDetail: string;
  keyStats: { label: string; value: string; accent?: string }[]; weapons: SummitWeaponBadge[];
  totalDamage: number; damageSharePct: number; sets: number;
  suggestedEmoteId: EmoteId; suggestedEmotion: RigEmotionId;
}
export interface SummitGreatestHitMoment {
  id: string; memberId: string; playerName: string; fighter: FighterName; color: string;
  headline: string; metricValue: string; detail: string; badgeIcon: IconName;
}
export interface SummitRecapBundle {
  won: boolean; isCoop: boolean; seed: string; ascent: number; floorsCleared: number;
  totalFloors: number; totalCrewDamage: number; totalCrewSets: number; totalDurationLabel: string;
  headline: string; subheadline: string; crewTagline: string;
  ensembleWeapons: SummitWeaponBadge[]; crew: SummitCrewMemberRecap[];
  greatestHitsTimeline: SummitGreatestHitMoment[];
}
export interface BuildSummitRecapInput {
  run: SpireRun; localPlayerName?: string; localWardrobe?: WardrobeLoadout;
  climbHighlights?: SpireClimbHighlights; coopComparison?: CoopDamageComparison | null;
  coopBreakdowns?: Record<string, CoopPlayerDamageBreakdown> | null; coopPlayers?: CoopPlayerInfo[] | null;
}
export interface GroupPhotoPoseDef {
  id: string; label: string; emoteId: EmoteId; emotion: RigEmotionId; description: string; icon: IconName;
}
export interface GroupPhotoSquadPresetDef {
  id: string; label: string; description: string; icon: IconName;
  memberPoses: readonly [string, string, string, string];
}
export interface GroupPhotoBackdropDef {
  id: string; label: string; description: string;
  frameStyle: 'aurora' | 'polaroid' | 'arcade' | 'starburst';
  bgColors: readonly [string, string, string]; accentColor: string; textColor: string;
  subtextColor: string; badgeBg: string; badgeText: string; icon: IconName;
}

const POSE_ROWS: readonly [string, string, EmoteId, RigEmotionId, string, IconName][] = [
  ['victory_hop', 'Victory Boogie', 'victory_boogie', 'victory_proud', 'Triumphant summit celebration bounce.', 'delapouite/party-popper'],
  ['cool_flex', 'Cool Flex', 'cool_shades_flex', 'cool_shades', 'Effortless shades-on summit swagger.', 'lorc/spectacle-lenses'],
  ['power_pose', 'Muscle Flex', 'muscle_flex', 'fired_up', 'Big-hit heavy-hitter flex.', 'lorc/fist'],
  ['zoomies_spin', 'Zoomies Spin', 'happy_zoomies_spin', 'ecstatic_joy', 'Chaotic 360-degree pure joy.', 'lorc/spiral-arrow'],
  ['iron_guard', 'Counter Stance', 'counter_stance', 'counter_parry', 'Locked-in Golden Parry battle stance.', 'lorc/checked-shield'],
  ['hero_bow', 'Hero Bow', 'hero_bow', 'confident', 'Smooth curtain-call bow to the crowd.', 'lorc/crown'],
  ['cozy_vibe', 'Cozy Vibe', 'bouncy_vibe', 'heal_bliss', 'Warm, relaxed summit campfire groove.', 'lorc/campfire'],
  ['silly_oops', 'Silly Oops', 'dramatic_oops', 'silly_blep', 'Playful photobomb blep.', 'lorc/drama-masks'],
];
export const GROUP_PHOTO_POSES: readonly GroupPhotoPoseDef[] = POSE_ROWS.map(
  ([id, label, emoteId, emotion, description, icon]) => ({ id, label, emoteId, emotion, description, icon }),
);

const SQUAD_PRESET_ROWS: readonly [string, string, string, IconName, readonly [string, string, string, string]][] = [
  ['victory_squad', 'Victory Squad', 'Whole crew flexes together celebrating the Summit.', 'lorc/trophy', ['victory_hop', 'hero_bow', 'power_pose', 'cozy_vibe']],
  ['cool_flex', 'Cool Flex', 'Unbothered album-cover energy across the roster.', 'lorc/spectacle-lenses', ['cool_flex', 'power_pose', 'hero_bow', 'cool_flex']],
  ['chaotic_spin', 'Chaotic Spin', 'Full-send zoomies, photobombs, and zero chill.', 'lorc/spiral-arrow', ['zoomies_spin', 'silly_oops', 'victory_hop', 'zoomies_spin']],
  ['heroic_guard', 'Heroic Guard', 'Ready-for-anything boss-slayer formation.', 'lorc/checked-shield', ['iron_guard', 'power_pose', 'iron_guard', 'hero_bow']],
  ['cozy_squad', 'Cozy Squad', 'Wholesome post-climb summit campfire hangout.', 'lorc/campfire', ['cozy_vibe', 'victory_hop', 'cozy_vibe', 'hero_bow']],
];
export const GROUP_PHOTO_SQUAD_PRESETS: readonly GroupPhotoSquadPresetDef[] = SQUAD_PRESET_ROWS.map(
  ([id, label, description, icon, memberPoses]) => ({ id, label, description, icon, memberPoses }),
);

const BACKDROP_ROWS: readonly [
  string, string, string, GroupPhotoBackdropDef['frameStyle'],
  readonly [string, string, string], string, string, string, string, string, IconName,
][] = [
  ['starfall_aurora', 'Starfall Aurora', 'Luminous midnight ridge lit by falling stars and gold aurora ribbons.', 'aurora', ['#0F172A', '#1E1B4B', '#134E4A'], '#F5B800', '#FEF9E7', '#CBD5E1', '#F5B800', '#1A1715', 'delapouite/falling-star'],
  ['polaroid_keepsake', 'Polaroid Keepsake', 'Warm tactile cardstock instant print with handwritten climb stamp.', 'polaroid', ['#FAF4E8', '#F2E7D3', '#E7D8BE'], '#D97706', '#1C1917', '#57534E', '#1C1917', '#FFE033', 'delapouite/sparkles'],
  ['arcade_cover', 'Arcade Cover', 'High-contrast tournament poster with bold comic ink framing.', 'arcade', ['#18122B', '#391D52', '#7C1D42'], '#FF4D6D', '#FFFDF7', '#FBCFE8', '#FF4D6D', '#FFFDF7', 'lorc/sword-clash'],
  ['midnight_starburst', 'Midnight Starburst', 'Deep obsidian spotlight with radiant golden summit rays.', 'starburst', ['#09090B', '#1C1917', '#292524'], '#FFE033', '#FFFBEB', '#D6D3D1', '#FFE033', '#18181B', 'lorc/mountaintop'],
];
export const GROUP_PHOTO_BACKDROPS: readonly GroupPhotoBackdropDef[] = BACKDROP_ROWS.map(
  ([id, label, description, frameStyle, bgColors, accentColor, textColor, subtextColor, badgeBg, badgeText, icon]) => ({
    id, label, description, frameStyle, bgColors, accentColor, textColor, subtextColor, badgeBg, badgeText, icon,
  }),
);

const CREW_PALETTE = COOP_PLAYER_PALETTE;
const nonNegRound = (...vals: (number | undefined)[]): number =>
  Math.max(0, Math.round(Math.max(0, ...vals.map(v => v ?? 0))));
const finiteOrUndef = (v: number | undefined): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const finiteOrZero = (v: number | undefined): number => finiteOrUndef(v) ?? 0;
const readStatNum = (stats: Record<string, unknown> | undefined, key: string): number => {
  const val = stats?.[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
};

export function createEmptyClimbHighlights(): SpireClimbHighlights {
  return {
    floors: [], biggestHit: 0, biggestHitFloor: 0, biggestHitEnemy: '', biggestHitSource: '',
    maxCombo: 0, maxCleanStreak: 0, totalParries: 0, totalPerfectParries: 0, totalHeals: 0,
    totalShields: 0, totalRainbows: 0, totalOverkill: 0, totalMistakes: 0, clutchWins: 0,
    totalEvolutionsForged: 0,
  };
}

function resolveBiggestHitSourceFromFight(fightRun: RunState): string {
  try {
    const { sources } = buildDamageStory(fightRun);
    if (sources.length > 0) {
      const byPeak = [...sources].sort((a, b) => (b.biggestHit - a.biggestHit) || (b.totalDamage - a.totalDamage));
      if (byPeak[0]?.name && byPeak[0].biggestHit > 0) return byPeak[0].name;
      const byTotal = [...sources].sort((a, b) => b.totalDamage - a.totalDamage);
      if (byTotal[0]?.name) return byTotal[0].name;
    }
  } catch { /* minimal synthetic RunState fallback */ }

  let bestDmg = 0;
  let bestLabel = '';
  for (const entry of fightRun.log ?? []) {
    if (entry.damage > bestDmg) {
      bestDmg = entry.damage;
      const line = entry.lines?.find(l => (l.source || l.text) && (l.amount ?? 0) > 0);
      bestLabel = entry.label || line?.source || line?.text || bestLabel;
    }
  }
  return bestLabel || fightRun.weapons?.[0]?.name || 'Power Set';
}

function extractFastestSetMsFromFight(fightRun: RunState): number | undefined {
  let fastest: number | undefined;
  for (const entry of fightRun.log ?? []) {
    if (entry.kind !== 'set') continue;
    const ms = entry.set?.sinceLastMs;
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0 && (fastest === undefined || ms < fastest)) {
      fastest = Math.round(ms);
    }
  }
  return fastest;
}

export function extractFloorHighlight(fightRun: RunState, meta: ExtractFloorHighlightMeta): SpireFloorHighlightRecord {
  const fm = fightRun.fightMetrics;
  const fastestSetMs = extractFastestSetMsFromFight(fightRun);
  return {
    ...meta,
    damage: nonNegRound(fightRun.totalDamage),
    biggestHit: nonNegRound(fightRun.biggestHit, fm?.maxSingleHit),
    biggestHitSource: resolveBiggestHitSourceFromFight(fightRun),
    ...(fastestSetMs !== undefined ? { fastestSetMs } : {}),
    maxCombo: nonNegRound(fightRun.maxCombo, fm?.maxCombo),
    maxCleanStreak: nonNegRound(fightRun.maxCleanStreak, fm?.maxCleanStreak),
    parries: nonNegRound(fightRun.parriesLanded, fm?.parries),
    perfectParries: nonNegRound(fightRun.perfectParriesLanded, fm?.perfectParries),
    heals: nonNegRound(fm?.heals),
    shields: nonNegRound((fightRun.shields ?? 0) + (fightRun.waveShields ?? 0), fm?.synergyPeak?.shields, fm?.synergy?.shields),
    rainbows: nonNegRound(fm?.rainbows),
    evolutionsForged: nonNegRound(fightRun.forgedEvolutions?.length, fightRun.evolutionsTriggered, fm?.evolutionsTriggered),
    overkillDamage: nonNegRound(fightRun.overkillDamage, fm?.maxOverkill),
    sets: nonNegRound(fightRun.matches, fm?.sets),
    mistakes: nonNegRound(fightRun.mistakes, fm?.mistakes),
    elapsedMs: nonNegRound(fightRun.realElapsedMs, fightRun.elapsedMs),
    lowHpClutch: Boolean(meta.won && typeof fightRun.hearts === 'number' && fightRun.hearts > 0 && fightRun.hearts <= 1),
  };
}

export function mergeClimbHighlights(
  prev: SpireClimbHighlights | undefined,
  rec: SpireFloorHighlightRecord,
): SpireClimbHighlights {
  const base = prev ?? createEmptyClimbHighlights();
  const beatBiggest = rec.biggestHit > base.biggestHit;
  const beatFastest = rec.fastestSetMs !== undefined && rec.fastestSetMs > 0 &&
    (base.fastestSetMs === undefined || rec.fastestSetMs < base.fastestSetMs);
  return {
    floors: [...base.floors, rec],
    biggestHit: beatBiggest ? rec.biggestHit : base.biggestHit,
    biggestHitFloor: beatBiggest ? rec.floor : base.biggestHitFloor,
    biggestHitEnemy: beatBiggest ? rec.enemyName : base.biggestHitEnemy,
    biggestHitSource: beatBiggest ? rec.biggestHitSource : base.biggestHitSource || rec.biggestHitSource,
    fastestSetMs: beatFastest ? rec.fastestSetMs : base.fastestSetMs,
    fastestSetFloor: beatFastest ? rec.floor : base.fastestSetFloor,
    maxCombo: Math.max(base.maxCombo, rec.maxCombo),
    maxCleanStreak: Math.max(base.maxCleanStreak, rec.maxCleanStreak),
    totalParries: base.totalParries + rec.parries,
    totalPerfectParries: base.totalPerfectParries + rec.perfectParries,
    totalHeals: base.totalHeals + rec.heals,
    totalShields: base.totalShields + rec.shields,
    totalRainbows: base.totalRainbows + rec.rainbows,
    totalOverkill: base.totalOverkill + rec.overkillDamage,
    totalMistakes: base.totalMistakes + rec.mistakes,
    clutchWins: base.clutchWins + (rec.lowHpClutch ? 1 : 0),
    totalEvolutionsForged: base.totalEvolutionsForged + rec.evolutionsForged,
  };
}

function topWeaponNameFromRun(run?: SpireRun): string | undefined {
  if (!run) return undefined;
  const entries = Object.values(run.stats.sourceDamage ?? {});
  if (entries.length > 0) {
    const top = [...entries].sort((a, b) => b.damage - a.damage)[0];
    if (top?.name) return top.name;
  }
  const firstId = run.weapons[0];
  return firstId ? (getArmoryWeapon(firstId)?.name ?? firstId) : undefined;
}

export function toCoopHighlightStats(
  highlights: SpireClimbHighlights | undefined,
  run?: SpireRun,
): CoopPlayerHighlightStats {
  const topWeaponName = topWeaponNameFromRun(run);
  const totalElapsedMs = highlights
    ? highlights.floors.reduce((sum, f) => sum + Math.max(0, f.elapsedMs), 0)
    : 0;
  return {
    biggestHit: Math.max(highlights?.biggestHit ?? 0, Math.round(run?.stats.biggestHit ?? 0)),
    ...(highlights?.biggestHitSource ? { biggestHitSource: highlights.biggestHitSource } : {}),
    ...(highlights?.fastestSetMs !== undefined ? { fastestSetMs: highlights.fastestSetMs } : {}),
    maxCombo: highlights?.maxCombo ?? 0,
    maxCleanStreak: highlights?.maxCleanStreak ?? 0,
    parries: Math.max(highlights?.totalParries ?? 0, run?.stats.parries ?? 0),
    perfectParries: Math.max(highlights?.totalPerfectParries ?? 0, run?.stats.perfectParries ?? 0),
    heals: highlights?.totalHeals ?? 0,
    shields: highlights?.totalShields ?? 0,
    rainbows: highlights?.totalRainbows ?? 0,
    overkillDamage: highlights?.totalOverkill ?? 0,
    mistakes: highlights?.totalMistakes ?? 0,
    clutchWins: highlights?.clutchWins ?? 0,
    evolutionsForged: Math.max(
      highlights?.totalEvolutionsForged ?? 0,
      run?.stats.evolutionsForged ?? 0,
      run?.awakenedEvoIds?.length ?? 0,
    ),
    ...(topWeaponName ? { topWeaponName } : {}),
    ...(totalElapsedMs > 0 ? { elapsedMs: totalElapsedMs } : {}),
  };
}

interface MemberSignals {
  id: string; playerName: string; fighter: FighterName; color: string; isLocal: boolean;
  wardrobe?: WardrobeLoadout; weapons: SummitWeaponBadge[]; totalDamage: number; damageSharePct: number;
  sets: number; biggestHit: number; biggestHitSource: string; biggestHitFloor: number; biggestHitEnemy: string;
  fastestSetMs?: number; fastestSetFloor?: number; maxCombo: number; maxCleanStreak: number;
  parries: number; perfectParries: number; heals: number; shields: number; rainbows: number;
  overkillDamage: number; mistakes: number; clutchWins: number; evolutionsForged: number;
  topWeaponName: string; elapsedMs: number; peakDpm: number; hasMistakeTelemetry: boolean;
}
interface TitleArchetype {
  id: string; title: string; badgeIcon: IconName; emoteId: EmoteId; emotion: RigEmotionId;
  score: (m: MemberSignals, crew: readonly MemberSignals[]) => number;
  subtitle: (m: MemberSignals) => string;
  compliment: (m: MemberSignals) => string;
  greatestHit: (m: MemberSignals) => { label: string; value: string; detail: string };
}

const fmtSpeedMs = (ms: number): string => {
  const sec = ms / 1000;
  return `${sec < 10 ? sec.toFixed(2) : sec.toFixed(1)}s`;
};
const fmtDurationLabel = (totalMs: number, floorsCleared: number): string => {
  if (totalMs >= 1000) {
    const s = Math.round(totalMs / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  return `${Math.max(1, floorsCleared)} Fl`;
};
const maxAcross = (crew: readonly MemberSignals[], pick: (m: MemberSignals) => number): number =>
  crew.reduce((max, m) => Math.max(max, pick(m)), 0);
const minPositiveAcross = (
  crew: readonly MemberSignals[],
  pick: (m: MemberSignals) => number | undefined,
): number | undefined => {
  let min: number | undefined;
  for (const m of crew) {
    const v = pick(m);
    if (v !== undefined && v > 0 && (min === undefined || v < min)) min = v;
  }
  return min;
};
const ratioTier = (
  val: number, maxVal: number, minVal: number, fallback: number, topBase: number, scaleBase: number, bonus: number,
): number => {
  if (val < minVal || maxVal <= 0) return fallback;
  const r = val / maxVal;
  return (r >= 0.999 ? topBase : r * scaleBase) + bonus;
};

const TITLE_ARCHETYPES: readonly TitleArchetype[] = [
  {
    id: 'boss_melter', title: 'BOSS MELTER', badgeIcon: 'lorc/fireball', emoteId: 'muscle_flex', emotion: 'fired_up',
    score: (m, crew) => m.totalDamage <= 0 ? 10 : ratioTier(
      m.totalDamage, maxAcross(crew, c => c.totalDamage), 0.0001, 10, 88, 48,
      crew.length > 1 ? Math.max(0, m.damageSharePct - 30) * 1.4 : 28,
    ),
    subtitle: m => m.damageSharePct < 100
      ? `Anchored ${m.damageSharePct}% of crew damage output`
      : `Unleashed ${formatBigNumber(m.totalDamage)} total summit damage`,
    compliment: m => m.topWeaponName && m.topWeaponName !== m.fighter
      ? `Melted bosses for ${formatBigNumber(m.totalDamage)} total carnage with ${m.topWeaponName}`
      : `Melted bosses for ${formatBigNumber(m.totalDamage)} total carnage`,
    greatestHit: m => ({
      label: 'TOTAL CARNAGE', value: formatBigNumber(m.totalDamage),
      detail: m.topWeaponName ? `Powered by ${m.topWeaponName} across ${m.sets} Sets` : `Dealt across ${m.sets} Sets`,
    }),
  },
  {
    id: 'one_tap_surgeon', title: 'ONE-TAP SURGEON', badgeIcon: 'skoll/bullseye', emoteId: 'cool_shades_flex', emotion: 'cool_shades',
    score: (m, crew) => ratioTier(
      m.biggestHit, maxAcross(crew, c => c.biggestHit), 60, 8, 84, 44,
      m.biggestHit >= 1000 ? 18 : m.biggestHit >= 300 ? 10 : 0,
    ),
    subtitle: m => `Dropped a ${formatBigNumber(m.biggestHit)} single-Set nuke`,
    compliment: m => m.biggestHitEnemy
      ? `Vaporized ${m.biggestHitEnemy} with a ${formatBigNumber(m.biggestHit)} single-Set detonation`
      : `Dropped a jaw-dropping ${formatBigNumber(m.biggestHit)} single-Set nuke`,
    greatestHit: m => ({
      label: 'BIGGEST SINGLE HIT', value: formatBigNumber(m.biggestHit),
      detail: m.biggestHitEnemy
        ? `${m.biggestHitSource} vs ${m.biggestHitEnemy}${m.biggestHitFloor ? ` (Fl ${m.biggestHitFloor})` : ''}`
        : `${m.biggestHitSource} peak detonation`,
    }),
  },
  {
    id: 'chain_reaction_menace', title: 'CHAIN-REACTION MENACE', badgeIcon: 'lorc/lightning-helix', emoteId: 'happy_zoomies_spin', emotion: 'ecstatic_joy',
    score: (m, crew) => {
      const peak = Math.max(m.maxCombo, m.maxCleanStreak);
      return ratioTier(peak, maxAcross(crew, c => Math.max(c.maxCombo, c.maxCleanStreak)), 4, 6, 82, 42, Math.min(20, peak * 1.4));
    },
    subtitle: m => m.maxCombo >= m.maxCleanStreak
      ? `Stacked a ×${m.maxCombo} speed combo chain`
      : `Ripped ${m.maxCleanStreak} clean Sets in a row`,
    compliment: m => m.maxCombo >= m.maxCleanStreak
      ? `Unstoppable chain builder with ${m.maxCombo}× peak combo`
      : `Pure flow state — ${m.maxCleanStreak} clean Sets stacked back-to-back`,
    greatestHit: m => ({
      label: m.maxCombo >= m.maxCleanStreak ? 'PEAK COMBO' : 'CLEAN STREAK',
      value: m.maxCombo >= m.maxCleanStreak ? `${m.maxCombo}×` : `${m.maxCleanStreak}`,
      detail: 'Unbroken momentum chain',
    }),
  },
  {
    id: 'lightning_hands', title: 'LIGHTNING HANDS', badgeIcon: 'delapouite/speedometer', emoteId: 'happy_zoomies_spin', emotion: 'fired_up',
    score: (m, crew) => {
      if (m.fastestSetMs === undefined || m.fastestSetMs <= 0) return 4;
      const minMs = minPositiveAcross(crew, c => c.fastestSetMs);
      if (!minMs) return 4;
      return (m.fastestSetMs <= minMs + 20 ? 80 : 38) + (m.fastestSetMs <= 1600 ? 24 : m.fastestSetMs <= 2600 ? 14 : 6);
    },
    subtitle: m => m.fastestSetMs ? `Snapped a Set in ${fmtSpeedMs(m.fastestSetMs)}` : 'Blistering board-reading reflexes',
    compliment: m => m.fastestSetMs
      ? `Blink-and-you-miss-it ${fmtSpeedMs(m.fastestSetMs)} sets all climb`
      : 'Blistering board-reading reflexes from first card to summit',
    greatestHit: m => ({
      label: 'FASTEST SET', value: m.fastestSetMs ? fmtSpeedMs(m.fastestSetMs) : '—',
      detail: m.fastestSetFloor ? `Instant read on Floor ${m.fastestSetFloor}` : 'Blink-and-you-missed-it snap',
    }),
  },
  {
    id: 'iron_aegis', title: 'IRON AEGIS', badgeIcon: 'lorc/checked-shield', emoteId: 'counter_stance', emotion: 'counter_parry',
    score: (m, crew) => {
      const def = (c: MemberSignals) => c.parries * 3 + c.perfectParries * 4 + c.shields * 2;
      return ratioTier(def(m), maxAcross(crew, def), 3, 5, 82, 42, Math.min(20, def(m)));
    },
    subtitle: m => m.perfectParries > 0
      ? `Landed ${m.parries} Parries (${m.perfectParries} Perfect!)`
      : m.parries > 0 ? `Shut down ${m.parries} enemy attacks with Parries` : `Stacked ${m.shields} protective Overshields`,
    compliment: m => m.perfectParries > 0
      ? `Ice-cold reads — ${m.parries} enemy strikes shut down (${m.perfectParries} Golden!)`
      : m.parries > 0 ? `Ice-cold reads — ${m.parries} enemy strikes shut down` : `Unbreakable summit wall with ${m.shields} clutch shields raised`,
    greatestHit: m => ({
      label: m.perfectParries > 0 ? 'GOLDEN PARRIES' : 'PARRIES LANDED',
      value: `${m.perfectParries > 0 ? m.perfectParries : Math.max(m.parries, m.shields)}`,
      detail: m.parries > 0 ? `${m.parries} total counters landed` : 'Unbreakable defensive wall',
    }),
  },
  {
    id: 'flawless_ghost', title: 'FLAWLESS GHOST', badgeIcon: 'lorc/ghost', emoteId: 'cool_shades_flex', emotion: 'confident',
    score: (m, crew) => {
      if (!m.hasMistakeTelemetry || m.sets < 4) return 4;
      if (m.mistakes === 0) {
        const zeros = crew.filter(c => c.hasMistakeTelemetry && c.mistakes === 0 && c.sets >= 4).length;
        return (zeros === 1 ? 86 : 74) + Math.min(14, m.sets * 0.5);
      }
      return Math.max(2, 18 - m.mistakes * 6);
    },
    subtitle: m => `Zero mistakes across ${m.sets} surgical Sets`,
    compliment: m => `Zero-mistake precision across ${m.sets} Sets from start to summit`,
    greatestHit: m => ({ label: 'PERFECT ACCURACY', value: '100%', detail: `${m.sets} Sets landed with 0 mistakes` }),
  },
  {
    id: 'clutch_savior', title: 'CLUTCH SAVIOR', badgeIcon: 'lorc/shining-heart', emoteId: 'hero_bow', emotion: 'victory_proud',
    score: (m, crew) => {
      const clutch = (c: MemberSignals) => c.clutchWins * 10 + c.heals * 2.5;
      return ratioTier(clutch(m), maxAcross(crew, clutch), 4, 5, 84, 42, Math.min(18, clutch(m)));
    },
    subtitle: m => m.clutchWins > 0
      ? `Closed ${m.clutchWins} floor${m.clutchWins === 1 ? '' : 's'} at 1 Heart`
      : `Restored ${m.heals} Heart${m.heals === 1 ? '' : 's'} under pressure`,
    compliment: m => m.clutchWins > 0
      ? `Nerves of pure steel — closed ${m.clutchWins} floor${m.clutchWins === 1 ? '' : 's'} at 1 Heart`
      : `Kept the climb rolling with ${m.heals} clutch Heart restores`,
    greatestHit: m => ({
      label: m.clutchWins > 0 ? '1-HEART CLUTCH' : 'HEARTS RESTORED',
      value: `${m.clutchWins > 0 ? m.clutchWins : m.heals}`,
      detail: m.clutchWins > 0 ? 'Refused to go down when it mattered' : 'Kept the climb alive',
    }),
  },
  {
    id: 'evolution_architect', title: 'EVOLUTION ARCHITECT', badgeIcon: 'lorc/star-swirl', emoteId: 'victory_boogie', emotion: 'powerup_hype',
    score: (m, crew) => ratioTier(m.evolutionsForged, maxAcross(crew, c => c.evolutionsForged), 2, 5, 80, 40, Math.min(18, m.evolutionsForged * 3)),
    subtitle: m => `Ignited ${m.evolutionsForged} weapon Evolutions`,
    compliment: m => `Master buildcrafter — ignited ${m.evolutionsForged} weapon Evolutions on the climb`,
    greatestHit: m => ({
      label: 'EVOLUTIONS IGNITED', value: `${m.evolutionsForged}`,
      detail: m.topWeaponName ? `Headlined by ${m.topWeaponName}` : 'Engineered unstoppable synergies',
    }),
  },
  {
    id: 'rainbow_virtuoso', title: 'RAINBOW VIRTUOSO', badgeIcon: 'lorc/rainbow-star', emoteId: 'victory_boogie', emotion: 'ecstatic_joy',
    score: (m, crew) => ratioTier(m.rainbows, maxAcross(crew, c => c.rainbows), 2, 5, 78, 40, Math.min(18, m.rainbows * 2.5)),
    subtitle: m => `Crafted ${m.rainbows} all-different Rainbow Sets`,
    compliment: m => `Full-spectrum pattern genius with ${m.rainbows} Rainbow Sets woven seamlessly`,
    greatestHit: m => ({ label: 'RAINBOW SETS', value: `${m.rainbows}`, detail: 'Pure full-spectrum pattern vision' }),
  },
  {
    id: 'overkill_juggernaut', title: 'OVERKILL JUGGERNAUT', badgeIcon: 'lorc/bright-explosion', emoteId: 'muscle_flex', emotion: 'attack_fierce',
    score: (m, crew) => ratioTier(m.overkillDamage, maxAcross(crew, c => c.overkillDamage), 50, 5, 79, 38, m.overkillDamage >= 500 ? 14 : 6),
    subtitle: m => `Dealt ${formatBigNumber(m.overkillDamage)} pure overkill damage`,
    compliment: m => `Left bosses in stardust with +${formatBigNumber(m.overkillDamage)} pure overkill blast`,
    greatestHit: m => ({ label: 'OVERKILL BLAST', value: `+${formatBigNumber(m.overkillDamage)}`, detail: 'Left nothing standing past zero HP' }),
  },
  {
    id: 'relentless_engine', title: 'RELENTLESS ENGINE', badgeIcon: 'lorc/crossed-swords', emoteId: 'bouncy_vibe', emotion: 'confident',
    score: (m, crew) => m.sets <= 0 ? 22 : ratioTier(m.sets, maxAcross(crew, c => c.sets), 0.0001, 22, 74, 40, Math.min(12, m.sets * 0.4)),
    subtitle: m => `Powered through ${m.sets} Sets without letting up`,
    compliment: m => `Non-stop tempo engine — hammered ${m.sets} Sets for ${formatBigNumber(m.totalDamage)} damage`,
    greatestHit: m => ({ label: 'SETS MATCHED', value: `${m.sets}`, detail: `${formatBigNumber(m.totalDamage)} total damage output` }),
  },
  {
    id: 'summit_spark', title: 'STARFALL ACE', badgeIcon: 'lorc/comet-spark', emoteId: 'hero_bow', emotion: 'victory_proud',
    score: () => 20,
    subtitle: m => `Stood tall as ${m.fighter} across the climb`,
    compliment: m => `Showed up huge as ${m.fighter} with ${formatBigNumber(Math.max(m.totalDamage, m.biggestHit))} clutch impact`,
    greatestHit: m => ({
      label: 'PEAK STRIKE', value: formatBigNumber(Math.max(m.biggestHit, m.totalDamage)),
      detail: m.topWeaponName ? `Armed with ${m.topWeaponName}` : 'Clutch team contributor',
    }),
  },
];

/** Exact maximum-weight unique assignment of distinct titles via Kuhn–Munkres (Hungarian algorithm). */
function assignUniqueTitles(crew: readonly MemberSignals[]): TitleArchetype[] {
  const n = crew.length;
  const m = TITLE_ARCHETYPES.length;
  if (n === 0) return [];
  const scoreMatrix = crew.map(member =>
    TITLE_ARCHETYPES.map(arch => {
      const raw = arch.score(member, crew);
      return Number.isFinite(raw) ? Math.max(-1e9, Math.min(1e9, raw)) : 0;
    }),
  );

  if (n <= m) {
    let maxScore = 0;
    for (const row of scoreMatrix) for (const v of row) if (v > maxScore) maxScore = v;
    const cost = scoreMatrix.map(row =>
      row.map((val, j) => {
        const diff = maxScore - val;
        return (Number.isFinite(diff) ? Math.round(diff * 10_000) : 10_000_000_000) + j;
      }),
    );
    const u = new Array<number>(n + 1).fill(0);
    const v = new Array<number>(m + 1).fill(0);
    const p = new Array<number>(m + 1).fill(0);
    const way = new Array<number>(m + 1).fill(0);
    const maxLoopSteps = m + 2;

    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Array<number>(m + 1).fill(Infinity);
      const used = new Array<boolean>(m + 1).fill(false);
      let steps = 0;
      do {
        used[j0] = true;
        const i0 = p[j0];
        let delta = Infinity;
        let j1 = 0;
        for (let j = 1; j <= m; j++) {
          if (used[j]) continue;
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        if (j1 === 0 || !Number.isFinite(delta)) break;
        for (let j = 0; j <= m; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
          else minv[j] -= delta;
        }
        j0 = j1;
        steps += 1;
      } while (p[j0] !== 0 && steps < maxLoopSteps);
      for (let back = 0; j0 !== 0 && back < maxLoopSteps; back++) {
        const j1 = way[j0];
        p[j0] = p[j1];
        j0 = j1;
      }
    }

    const assigned = new Array<number>(n).fill(-1);
    const taken = new Set<number>();
    for (let j = 1; j <= m; j++) {
      if (p[j] > 0 && p[j] <= n) { assigned[p[j] - 1] = j - 1; taken.add(j - 1); }
    }
    for (let i = 0; i < n; i++) {
      if (assigned[i] < 0) {
        let pick = 0;
        while (taken.has(pick) && pick < m - 1) pick += 1;
        assigned[i] = pick;
        taken.add(pick);
      }
    }
    return assigned.map(idx => TITLE_ARCHETYPES[idx]);
  }

  const taken = new Set<number>();
  return crew.map((_, idx) => {
    const ranked = scoreMatrix[idx].map((val, ti) => ({ ti, val })).sort((a, b) => b.val - a.val || a.ti - b.ti);
    const chosen = ranked.find(r => !taken.has(r.ti)) ?? ranked[0];
    taken.add(chosen.ti);
    return TITLE_ARCHETYPES[chosen.ti];
  });
}

const FALLBACK_WEAPON_ICON: IconName = 'lorc/crossed-swords';
const prettifyWeaponId = (id: string): string =>
  id.replace(/^weapon:/, '').split(/[-_\s]+/).filter(Boolean)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');

interface ResolveMemberWeaponsInput {
  fighter: FighterName; weaponIds?: readonly string[]; weaponLevels?: Readonly<Record<string, number>>;
  weaponStarforge?: Readonly<Record<string, number>>; equippedEvolutions?: Readonly<Record<string, string>>;
  awakenedEvoIds?: readonly string[]; breakdownSources?: CoopPlayerDamageBreakdown['sources'];
}

function resolveMemberWeapons(input: ResolveMemberWeaponsInput): SummitWeaponBadge[] {
  const { fighter, weaponIds, weaponLevels, weaponStarforge, equippedEvolutions, awakenedEvoIds, breakdownSources } = input;
  const uniqueIds: string[] = [];
  const addId = (raw?: string) => {
    const t = typeof raw === 'string' ? raw.trim() : '';
    if (t && !uniqueIds.includes(t) && uniqueIds.length < 6) uniqueIds.push(t);
  };
  for (const id of weaponIds ?? []) addId(id);
  if (!uniqueIds.length && weaponLevels) for (const id of Object.keys(weaponLevels)) addId(id);
  if (!uniqueIds.length && breakdownSources) for (const s of breakdownSources) addId(s.weaponId);
  if (!uniqueIds.length) addId(STARTER_KITS[fighter]?.starterWeapon ?? 'blast-powder');

  return uniqueIds.map((id, slotIdx) => {
    const base = armoryBaseWeapon(id);
    const srcMatch = breakdownSources?.find(s => s.weaponId === id || s.id === id);
    const rawSf = weaponStarforge?.[id];
    const starforge = typeof rawSf === 'number' && Number.isFinite(rawSf) && rawSf > 0 ? Math.round(rawSf) : undefined;
    const rawEvoId = equippedEvolutions?.[id];
    let evo = rawEvoId ? getWeaponEvolution(normalizeLegacyEvolutionId(rawEvoId)) : undefined;
    if (!evo && awakenedEvoIds?.length) {
      for (const cid of awakenedEvoIds) {
        const c = getWeaponEvolution(normalizeLegacyEvolutionId(cid));
        if (c?.weaponId === id) { evo = c; break; }
      }
    }
    const badge: SummitWeaponBadge = {
      id,
      name: base?.name ?? srcMatch?.name ?? prettifyWeaponId(id),
      icon: base?.icon ?? (srcMatch?.icon?.includes('/') ? (srcMatch.icon as IconName) : FALLBACK_WEAPON_ICON),
      level: Math.max(1, Math.round(weaponLevels?.[id] ?? 1)),
      ...(starforge ? { starforge } : {}),
      ...(evo ? { evolutionId: evo.id, evolutionName: evo.name, evolutionIcon: evo.icon, evolutionAccent: evo.accent } : {}),
    };
    return { badge, slotIdx };
  }).sort((a, b) =>
    ((b.badge.evolutionId ? 1 : 0) - (a.badge.evolutionId ? 1 : 0)) ||
    ((b.badge.level + (b.badge.starforge ?? 0) * 2) - (a.badge.level + (a.badge.starforge ?? 0) * 2)) ||
    (a.slotIdx - b.slotIdx),
  ).map(e => e.badge);
}

const weaponBadgeScore = (w: SummitWeaponBadge): number =>
  (w.evolutionId ? 100 : 0) + w.level + (w.starforge ?? 0) * 2;

function buildEnsembleWeapons(crew: readonly SummitCrewMemberRecap[]): SummitWeaponBadge[] {
  const byId = new Map<string, SummitWeaponBadge>();
  const order: string[] = [];
  for (let slot = 0; slot < 6 && order.length < 6; slot++) {
    for (const member of crew) {
      const w = member.weapons[slot];
      if (!w) continue;
      const existing = byId.get(w.id);
      if (!existing) {
        if (order.length >= 6) break;
        byId.set(w.id, w);
        order.push(w.id);
      } else if (weaponBadgeScore(w) > weaponBadgeScore(existing)) {
        byId.set(w.id, w);
      }
    }
  }
  return order.map(id => byId.get(id)!).filter(Boolean);
}

function buildKeyStatsForMember(m: MemberSignals, isCoop: boolean): { label: string; value: string; accent?: string }[] {
  const stats: { label: string; value: string; accent?: string }[] = [
    { label: isCoop ? 'DAMAGE' : 'TOTAL DMG', value: formatBigNumber(m.totalDamage), accent: '#F5B800' },
  ];
  if (m.biggestHit > 0) stats.push({ label: 'BEST HIT', value: formatBigNumber(m.biggestHit), accent: '#F0483E' });
  if (m.fastestSetMs !== undefined && m.fastestSetMs > 0) {
    stats.push({ label: 'FASTEST SET', value: fmtSpeedMs(m.fastestSetMs), accent: '#38BDF8' });
  } else if (m.maxCombo >= 2 || m.maxCleanStreak >= 3) {
    const useCombo = m.maxCombo >= m.maxCleanStreak;
    stats.push({ label: useCombo ? 'MAX COMBO' : 'CLEAN STREAK', value: useCombo ? `${m.maxCombo}×` : `${m.maxCleanStreak}`, accent: '#C084FC' });
  } else {
    stats.push({ label: 'SETS', value: `${m.sets}`, accent: '#16AA98' });
  }
  if (m.parries > 0) {
    stats.push({ label: 'PARRIES', value: m.perfectParries > 0 ? `${m.parries} (${m.perfectParries}★)` : `${m.parries}`, accent: '#4ADE80' });
  } else if (m.evolutionsForged > 0) {
    stats.push({ label: 'EVOS', value: `${m.evolutionsForged}`, accent: '#FB923C' });
  } else if (stats.length < 4 && m.sets > 0) {
    stats.push({ label: 'SETS', value: `${m.sets}`, accent: '#16AA98' });
  }
  return stats.slice(0, 4);
}

function buildGreatestHitsTimeline(
  members: readonly MemberSignals[],
  recapsById: ReadonlyMap<string, SummitCrewMemberRecap>,
  climbHighlights: SpireClimbHighlights | undefined,
  run: SpireRun,
  isCoop: boolean,
): SummitGreatestHitMoment[] {
  const moments: SummitGreatestHitMoment[] = [];
  const pushFor = (
    m: MemberSignals, id: string, color: string, headline: string, metricValue: string, detail: string, badgeIcon: IconName,
  ) => moments.push({ id, memberId: m.id, playerName: m.playerName, fighter: m.fighter, color, headline, metricValue, detail, badgeIcon });

  if (!isCoop && members.length === 1) {
    const hero = members[0];
    const floors = climbHighlights?.floors ?? [];
    const peakFloor = [...floors].sort((a, b) => b.biggestHit - a.biggestHit)[0];
    if (hero.biggestHit > 0) {
      pushFor(
        hero, `hit-peak-${hero.id}`, hero.color, 'MONSTER DETONATION', formatBigNumber(hero.biggestHit),
        peakFloor ? `${peakFloor.biggestHitSource} crushed ${peakFloor.enemyName} on Floor ${peakFloor.floor}` : `${hero.biggestHitSource} shattered the board`,
        'skoll/bullseye',
      );
    }
    if (hero.fastestSetMs !== undefined && hero.fastestSetMs > 0) {
      pushFor(
        hero, `hit-speed-${hero.id}`, '#38BDF8', 'LIGHTNING HANDS', fmtSpeedMs(hero.fastestSetMs),
        hero.fastestSetFloor ? `Instant Set snap on Floor ${hero.fastestSetFloor}` : 'Blink-fast pattern lock',
        'delapouite/speedometer',
      );
    } else if (Math.max(hero.maxCombo, hero.maxCleanStreak) >= 3) {
      const useCombo = hero.maxCombo >= hero.maxCleanStreak;
      pushFor(
        hero, `hit-chain-${hero.id}`, '#C084FC', useCombo ? 'CHAIN OVERDRIVE' : 'UNBROKEN FLOW',
        useCombo ? `${hero.maxCombo}×` : `${hero.maxCleanStreak} Sets`,
        useCombo ? 'Peak speed combo chain' : 'Consecutive clean Sets without a miss', 'lorc/lightning-helix',
      );
    }
    const clutchFloor = floors.find(f => f.lowHpClutch);
    const bossFloor = [...floors].reverse().find(f => f.isBoss && f.won);
    if (clutchFloor) {
      pushFor(hero, `hit-clutch-${hero.id}`, '#F0483E', '1-HEART CLUTCH', `Fl ${clutchFloor.floor}`,
        `Survived ${clutchFloor.enemyName} on a single Heart`, 'lorc/shining-heart');
    } else if (hero.parries > 0) {
      pushFor(hero, `hit-parry-${hero.id}`, '#4ADE80', hero.perfectParries > 0 ? 'GOLDEN COUNTER' : 'IRON DEFENCE',
        hero.perfectParries > 0 ? `${hero.perfectParries} Perfect` : `${hero.parries} Parries`,
        `${hero.parries} enemy attacks turned into momentum`, 'lorc/checked-shield');
    } else if (bossFloor) {
      pushFor(hero, `hit-boss-${hero.id}`, '#F5B800', 'BOSS FALLEN', formatBigNumber(bossFloor.damage),
        `Took down ${bossFloor.enemyName} on Floor ${bossFloor.floor}`, 'lorc/trophy');
    } else if (hero.evolutionsForged > 0) {
      pushFor(hero, `hit-evo-${hero.id}`, '#FB923C', 'EVOLUTION SURGE', `${hero.evolutionsForged} Forged`,
        `Awakened evolved power across ${run.stats.floorsCleared} floors`, 'lorc/star-swirl');
    }
    if (moments.length < 2) {
      pushFor(hero, `hit-total-${hero.id}`, '#16AA98', 'SUMMIT OUTPUT', formatBigNumber(hero.totalDamage),
        `${hero.sets} Sets powered by ${hero.topWeaponName || hero.fighter}`, 'lorc/crossed-swords');
    }
    return moments.slice(0, 3);
  }

  for (const m of members) {
    const recap = recapsById.get(m.id);
    if (!recap) continue;
    pushFor(m, `coop-hit-${m.id}`, m.color, recap.greatestHitLabel, recap.greatestHitValue,
      `${m.playerName} · ${recap.greatestHitDetail}`, recap.titleBadgeIcon);
  }
  return moments.slice(0, COOP_MAX_PLAYERS);
}

export function buildSummitRecap(input: BuildSummitRecapInput): SummitRecapBundle {
  const {
    run, localPlayerName, localWardrobe, climbHighlights: explicitHighlights,
    coopComparison, coopBreakdowns, coopPlayers,
  } = input;

  const highlights = explicitHighlights ?? run.climbHighlights;
  const won = run.phase === 'victory';
  const rowsPerAct = run.map?.rows ?? 9;
  const expectedActFloors = Math.max(1, run.act || FINAL_SUMMIT_ACT) * rowsPerAct;
  const totalFloors = Math.max(run.stats.floorsCleared, expectedActFloors, rowsPerAct);
  const floorsCleared = won ? Math.max(run.stats.floorsCleared, expectedActFloors) : Math.max(0, run.stats.floorsCleared);
  const seed = run.isDaily && run.dailyDate ? `DAILY ${run.dailyDate}` : `#${run.seed}`;
  const isCoop = Boolean(
    (coopPlayers && coopPlayers.length >= 2) ||
      (coopComparison && coopComparison.players.length >= 2) ||
      (run.coopPartySize && run.coopPartySize >= 2),
  );

  const rawMembers: MemberSignals[] = [];
  if (isCoop) {
    const compById = new Map((coopComparison?.players ?? []).map(p => [p.playerId, p]));
    const playerById = new Map((coopPlayers ?? []).map(p => [p.playerId, p]));
    const orderedIds: string[] = [];
    for (const p of coopComparison?.players ?? []) orderedIds.push(p.playerId);
    for (const p of coopPlayers ?? []) if (!orderedIds.includes(p.playerId)) orderedIds.push(p.playerId);
    if (!orderedIds.length) orderedIds.push('local');
    const localId = coopComparison?.players.find(p => p.isLocal)?.playerId ?? orderedIds[0];

    orderedIds.forEach((pid, idx) => {
      const comp = compById.get(pid);
      const info = playerById.get(pid);
      const breakdown = coopBreakdowns?.[pid];
      const isLocal = comp ? comp.isLocal : pid === localId;
      const fighter = migrateCharacterName(comp?.fighter ?? info?.fighter ?? (isLocal ? run.fighter : 'Orange Tabby'));
      const hl = isLocal ? toCoopHighlightStats(highlights, run) : (breakdown?.highlights ?? info?.highlights ?? info?.build?.highlights);
      const buildStats = info?.build?.stats;
      const topSource = breakdown?.sources?.length ? [...breakdown.sources].sort((a, b) => b.totalDamage - a.totalDamage)[0] : undefined;
      const peakSource = breakdown?.sources?.length ? [...breakdown.sources].sort((a, b) => b.biggestHit - a.biggestHit)[0] : undefined;
      const wardrobe = isLocal
        ? (localWardrobe ?? info?.wardrobe ?? info?.build?.wardrobe ?? breakdown?.wardrobe)
        : (info?.wardrobe ?? info?.build?.wardrobe ?? breakdown?.wardrobe);
      const runLevels = Object.keys(run.weaponLevels ?? {}).length > 0 ? run.weaponLevels : undefined;
      const runEvos = run.equippedEvolutions && Object.keys(run.equippedEvolutions).length > 0 ? run.equippedEvolutions : undefined;
      const statFallback = (key: 'parries' | 'perfectParries' | 'evolutionsForged' | 'biggestHit' | 'peakDpm') =>
        isLocal ? finiteOrZero(run.stats[key]) : readStatNum(buildStats, key);

      rawMembers.push({
        id: pid,
        playerName: (isLocal && localPlayerName?.trim()) || comp?.name || info?.name || fighter,
        fighter,
        color: comp?.color ?? CREW_PALETTE[idx % CREW_PALETTE.length],
        isLocal,
        ...(wardrobe ? { wardrobe } : {}),
        weapons: resolveMemberWeapons({
          fighter,
          weaponIds: isLocal && run.weapons.length > 0 ? run.weapons : info?.build?.weapons,
          weaponLevels: (isLocal ? runLevels : undefined) ?? info?.build?.weaponLevels ?? breakdown?.weaponLevels,
          weaponStarforge: (isLocal ? run.weaponStarforge : undefined) ?? info?.build?.weaponStarforge,
          equippedEvolutions: (isLocal ? runEvos : undefined) ?? info?.build?.equippedEvolutions ?? breakdown?.equippedEvolutions,
          awakenedEvoIds: (isLocal ? run.awakenedEvoIds : undefined) ?? info?.build?.awakenedEvoIds,
          breakdownSources: breakdown?.sources,
        }),
        totalDamage: nonNegRound(finiteOrUndef(comp?.totalDamage) ?? (isLocal ? finiteOrUndef(run.stats.totalDamage) : undefined) ?? finiteOrUndef(breakdown?.totalDamage) ?? readStatNum(buildStats, 'totalDamage')),
        damageSharePct: 0,
        sets: nonNegRound(finiteOrUndef(comp?.sets) ?? (isLocal ? finiteOrUndef(run.stats.totalSets) : undefined) ?? readStatNum(buildStats, 'totalSets')),
        biggestHit: nonNegRound(finiteOrZero(hl?.biggestHit), finiteOrZero(peakSource?.biggestHit), statFallback('biggestHit')),
        biggestHitSource: hl?.biggestHitSource || peakSource?.name || topSource?.name || (isLocal ? topWeaponNameFromRun(run) : undefined) || 'Power Set',
        biggestHitFloor: isLocal ? (highlights?.biggestHitFloor ?? 0) : 0,
        biggestHitEnemy: isLocal ? (highlights?.biggestHitEnemy ?? '') : '',
        fastestSetMs: finiteOrUndef(hl?.fastestSetMs),
        fastestSetFloor: isLocal ? highlights?.fastestSetFloor : undefined,
        maxCombo: finiteOrZero(hl?.maxCombo ?? info?.combo),
        maxCleanStreak: finiteOrZero(hl?.maxCleanStreak),
        parries: Math.max(finiteOrZero(hl?.parries), statFallback('parries')),
        perfectParries: Math.max(finiteOrZero(hl?.perfectParries), statFallback('perfectParries')),
        heals: finiteOrZero(hl?.heals),
        shields: finiteOrZero(hl?.shields),
        rainbows: finiteOrZero(hl?.rainbows),
        overkillDamage: finiteOrZero(hl?.overkillDamage),
        mistakes: finiteOrZero(hl?.mistakes),
        clutchWins: finiteOrZero(hl?.clutchWins),
        evolutionsForged: Math.max(finiteOrZero(hl?.evolutionsForged), statFallback('evolutionsForged')),
        topWeaponName: hl?.topWeaponName || topSource?.name || (isLocal ? topWeaponNameFromRun(run) : undefined) || fighter,
        elapsedMs: finiteOrZero(hl?.elapsedMs ?? breakdown?.durationMs),
        peakDpm: statFallback('peakDpm'),
        hasMistakeTelemetry: Boolean(hl !== undefined),
      });
    });
  } else {
    const fighter = migrateCharacterName(run.fighter);
    const hl = toCoopHighlightStats(highlights, run);
    const peakSourceEntry = [...Object.values(run.stats.sourceDamage ?? {})].sort((a, b) => b.biggestHit - a.biggestHit)[0];
    rawMembers.push({
      id: 'local',
      playerName: localPlayerName?.trim() || fighter,
      fighter,
      color: CREW_PALETTE[0],
      isLocal: true,
      ...(localWardrobe ? { wardrobe: localWardrobe } : {}),
      weapons: resolveMemberWeapons({
        fighter, weaponIds: run.weapons, weaponLevels: run.weaponLevels,
        weaponStarforge: run.weaponStarforge, equippedEvolutions: run.equippedEvolutions, awakenedEvoIds: run.awakenedEvoIds,
      }),
      totalDamage: nonNegRound(finiteOrZero(run.stats.totalDamage)),
      damageSharePct: 100,
      sets: nonNegRound(finiteOrZero(run.stats.totalSets)),
      biggestHit: nonNegRound(finiteOrZero(hl.biggestHit)),
      biggestHitSource: highlights?.biggestHitSource || peakSourceEntry?.name || hl.topWeaponName || 'Power Set',
      biggestHitFloor: highlights?.biggestHitFloor ?? 0,
      biggestHitEnemy: highlights?.biggestHitEnemy ?? '',
      fastestSetMs: finiteOrUndef(hl.fastestSetMs),
      fastestSetFloor: highlights?.fastestSetFloor,
      maxCombo: finiteOrZero(hl.maxCombo),
      maxCleanStreak: finiteOrZero(hl.maxCleanStreak),
      parries: finiteOrZero(hl.parries),
      perfectParries: finiteOrZero(hl.perfectParries),
      heals: finiteOrZero(hl.heals),
      shields: finiteOrZero(hl.shields),
      rainbows: finiteOrZero(hl.rainbows),
      overkillDamage: finiteOrZero(hl.overkillDamage),
      mistakes: finiteOrZero(hl.mistakes),
      clutchWins: finiteOrZero(hl.clutchWins),
      evolutionsForged: finiteOrZero(hl.evolutionsForged),
      topWeaponName: hl.topWeaponName || fighter,
      elapsedMs: finiteOrZero(hl.elapsedMs),
      peakDpm: finiteOrZero(run.stats.peakDpm),
      hasMistakeTelemetry: Boolean(highlights && highlights.floors.length > 0),
    });
  }

  const totalCrewDamage = rawMembers.reduce((s, m) => s + m.totalDamage, 0);
  const totalCrewSets = rawMembers.reduce((s, m) => s + m.sets, 0);
  const equalShare = rawMembers.length > 0 ? Math.round(100 / rawMembers.length) : 100;
  for (const m of rawMembers) {
    m.damageSharePct = totalCrewDamage > 0 ? Math.round((m.totalDamage / totalCrewDamage) * 100) : equalShare;
  }

  const assignedTitles = assignUniqueTitles(rawMembers);
  const crew: SummitCrewMemberRecap[] = rawMembers.map((m, idx) => {
    const arch = assignedTitles[idx];
    const gh = arch.greatestHit(m);
    return {
      id: m.id, playerName: m.playerName, fighter: m.fighter, color: m.color, isLocal: m.isLocal,
      ...(m.wardrobe ? { wardrobe: m.wardrobe } : {}),
      title: arch.title, titleBadgeIcon: arch.badgeIcon, subtitle: arch.subtitle(m), compliment: arch.compliment(m),
      greatestHitLabel: gh.label, greatestHitValue: gh.value, greatestHitDetail: gh.detail,
      keyStats: buildKeyStatsForMember(m, isCoop), weapons: m.weapons,
      totalDamage: m.totalDamage, damageSharePct: m.damageSharePct, sets: m.sets,
      suggestedEmoteId: arch.emoteId, suggestedEmotion: arch.emotion,
    };
  });
  const localIdx = crew.findIndex(m => m.isLocal);
  if (localIdx > 0) crew.unshift(crew.splice(localIdx, 1)[0]);

  const recapsById = new Map(crew.map(c => [c.id, c]));
  const orderedMembers = crew.map(c => rawMembers.find(m => m.id === c.id)!).filter(Boolean);
  const totalElapsedMs = highlights && highlights.floors.length > 0
    ? highlights.floors.reduce((s, f) => s + Math.max(0, f.elapsedMs), 0)
    : Math.max(...rawMembers.map(m => m.elapsedMs), 0);
  const leadFighter = crew[0]?.fighter ?? migrateCharacterName(run.fighter);

  return {
    won, isCoop, seed, ascent: run.ascension, floorsCleared, totalFloors, totalCrewDamage, totalCrewSets,
    totalDurationLabel: fmtDurationLabel(totalElapsedMs, floorsCleared),
    headline: won
      ? (isCoop ? 'SUMMIT CONQUERED!' : 'SUMMIT CHAMPION!')
      : (isCoop ? `CREW FELL ON FLOOR ${run.floor}` : `CLIMB ENDED · FLOOR ${run.floor}`),
    subheadline: won
      ? `${isCoop ? `${crew.length}-Player Crew` : leadFighter} · ${formatBigNumber(totalCrewDamage)} Total Damage · Ascent ${run.ascension}`
      : run.defeatedBy
        ? `Stopped by ${run.defeatedBy} · ${floorsCleared} Floors Cleared`
        : `${floorsCleared} Floors Cleared · ${formatBigNumber(totalCrewDamage)} Damage Dealt`,
    crewTagline: isCoop
      ? `${crew.length} heroes · ${formatBigNumber(totalCrewDamage)} combined damage · ${totalCrewSets} Sets`
      : `${leadFighter} · ${formatBigNumber(totalCrewDamage)} total damage · ${totalCrewSets} Sets`,
    ensembleWeapons: buildEnsembleWeapons(crew),
    crew,
    greatestHitsTimeline: buildGreatestHitsTimeline(orderedMembers, recapsById, highlights, run, isCoop),
  };
}
