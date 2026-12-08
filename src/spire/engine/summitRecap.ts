/**
 * Starfall Summit — Pure Recap, Sandbox-VR Badass Titles, Personalized Compliments,
 * 1–6 Weapon Arsenal Badges, Greatest Hits Timeline & Group Photo Studio Catalog Engine.
 *
 * Zero React Native / UI / engine-reducer dependencies: reads existing `RunState`,
 * `SpireRun`, `CoopDamageComparison`, `CoopPlayerDamageBreakdown`, and `CoopPlayerInfo`
 * without touching any balance-era watched combat engine files.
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
import type {
  CoopDamageComparison,
  SpireClimbHighlights,
  SpireFloorHighlightRecord,
  SpireRun,
} from '../types';

export type FighterName = CharacterName;

export type EmoteId =
  | 'victory_boogie'
  | 'cool_shades_flex'
  | 'happy_zoomies_spin'
  | 'counter_stance'
  | 'muscle_flex'
  | 'dramatic_oops'
  | 'hero_bow'
  | 'bouncy_vibe';

export type { SpireClimbHighlights, SpireFloorHighlightRecord };

export interface ExtractFloorHighlightMeta {
  floor: number;
  act: number;
  enemyName: string;
  isBoss: boolean;
  isElite: boolean;
  won: boolean;
}

export interface SummitWeaponBadge {
  id: string;
  name: string;
  icon: IconName;
  level: number;
  starforge?: number;
  evolutionId?: string;
  evolutionName?: string;
  evolutionIcon?: IconName;
  evolutionAccent?: string;
}

export interface SummitCrewMemberRecap {
  id: string;
  playerName: string;
  fighter: FighterName;
  color: string;
  isLocal: boolean;
  wardrobe?: WardrobeLoadout;
  title: string;
  titleBadgeIcon: IconName;
  subtitle: string;
  /** Tailored, hype-filled badass compliment celebrating this hero's real stats & playstyle. */
  compliment: string;
  greatestHitLabel: string;
  greatestHitValue: string;
  greatestHitDetail: string;
  keyStats: { label: string; value: string; accent?: string }[];
  /** Equipped 1–6 Armory weapons (ordered with evolved / highest-level signatures first). */
  weapons: SummitWeaponBadge[];
  totalDamage: number;
  damageSharePct: number;
  sets: number;
  suggestedEmoteId: EmoteId;
  suggestedEmotion: RigEmotionId;
}

export interface SummitGreatestHitMoment {
  id: string;
  memberId: string;
  playerName: string;
  fighter: FighterName;
  color: string;
  headline: string;
  metricValue: string;
  detail: string;
  badgeIcon: IconName;
}

export interface SummitRecapBundle {
  won: boolean;
  isCoop: boolean;
  seed: string;
  ascent: number;
  floorsCleared: number;
  totalFloors: number;
  totalCrewDamage: number;
  totalCrewSets: number;
  totalDurationLabel: string;
  headline: string;
  subheadline: string;
  /** Celebratory team (or solo) headline stat summary — zero single-winner bias. */
  crewTagline: string;
  /** Deduped up to 6 signature weapons across the crew for ensemble finale & soundtrack. */
  ensembleWeapons: SummitWeaponBadge[];
  crew: SummitCrewMemberRecap[];
  greatestHitsTimeline: SummitGreatestHitMoment[];
}

export interface BuildSummitRecapInput {
  run: SpireRun;
  localPlayerName?: string;
  localWardrobe?: WardrobeLoadout;
  climbHighlights?: SpireClimbHighlights;
  coopComparison?: CoopDamageComparison | null;
  coopBreakdowns?: Record<string, CoopPlayerDamageBreakdown> | null;
  coopPlayers?: CoopPlayerInfo[] | null;
}

// ---------------------------------------------------------------------------
// Group Photo Studio Curated Catalogs
// ---------------------------------------------------------------------------

export interface GroupPhotoPoseDef {
  id: string;
  label: string;
  emoteId: EmoteId;
  emotion: RigEmotionId;
  description: string;
  icon: IconName;
}

export interface GroupPhotoSquadPresetDef {
  id: string;
  label: string;
  description: string;
  icon: IconName;
  /** Curated pose IDs (from `GROUP_PHOTO_POSES`) assigned across crew slots 0..3. */
  memberPoses: readonly [string, string, string, string];
}

export interface GroupPhotoBackdropDef {
  id: string;
  label: string;
  description: string;
  frameStyle: 'aurora' | 'polaroid' | 'arcade' | 'starburst';
  bgColors: readonly [string, string, string];
  accentColor: string;
  textColor: string;
  subtextColor: string;
  badgeBg: string;
  badgeText: string;
  icon: IconName;
}

export const GROUP_PHOTO_POSES: readonly GroupPhotoPoseDef[] = [
  {
    id: 'victory_hop',
    label: 'Victory Boogie',
    emoteId: 'victory_boogie',
    emotion: 'victory_proud',
    description: 'Triumphant summit celebration bounce.',
    icon: 'delapouite/party-popper',
  },
  {
    id: 'cool_flex',
    label: 'Cool Flex',
    emoteId: 'cool_shades_flex',
    emotion: 'cool_shades',
    description: 'Effortless shades-on summit swagger.',
    icon: 'lorc/spectacle-lenses',
  },
  {
    id: 'power_pose',
    label: 'Muscle Flex',
    emoteId: 'muscle_flex',
    emotion: 'fired_up',
    description: 'Big-hit heavy-hitter flex.',
    icon: 'lorc/fist',
  },
  {
    id: 'zoomies_spin',
    label: 'Zoomies Spin',
    emoteId: 'happy_zoomies_spin',
    emotion: 'ecstatic_joy',
    description: 'Chaotic 360-degree pure joy.',
    icon: 'lorc/spiral-arrow',
  },
  {
    id: 'iron_guard',
    label: 'Counter Stance',
    emoteId: 'counter_stance',
    emotion: 'counter_parry',
    description: 'Locked-in Golden Parry battle stance.',
    icon: 'lorc/checked-shield',
  },
  {
    id: 'hero_bow',
    label: 'Hero Bow',
    emoteId: 'hero_bow',
    emotion: 'confident',
    description: 'Smooth curtain-call bow to the crowd.',
    icon: 'lorc/crown',
  },
  {
    id: 'cozy_vibe',
    label: 'Cozy Vibe',
    emoteId: 'bouncy_vibe',
    emotion: 'heal_bliss',
    description: 'Warm, relaxed summit campfire groove.',
    icon: 'lorc/campfire',
  },
  {
    id: 'silly_oops',
    label: 'Silly Oops',
    emoteId: 'dramatic_oops',
    emotion: 'silly_blep',
    description: 'Playful photobomb blep.',
    icon: 'lorc/drama-masks',
  },
] as const;

export const GROUP_PHOTO_SQUAD_PRESETS: readonly GroupPhotoSquadPresetDef[] = [
  {
    id: 'victory_squad',
    label: 'Victory Squad',
    description: 'Whole crew flexes together celebrating the Summit.',
    icon: 'lorc/trophy',
    memberPoses: ['victory_hop', 'hero_bow', 'power_pose', 'cozy_vibe'],
  },
  {
    id: 'cool_flex',
    label: 'Cool Flex',
    description: 'Unbothered album-cover energy across the roster.',
    icon: 'lorc/spectacle-lenses',
    memberPoses: ['cool_flex', 'power_pose', 'hero_bow', 'cool_flex'],
  },
  {
    id: 'chaotic_spin',
    label: 'Chaotic Spin',
    description: 'Full-send zoomies, photobombs, and zero chill.',
    icon: 'lorc/spiral-arrow',
    memberPoses: ['zoomies_spin', 'silly_oops', 'victory_hop', 'zoomies_spin'],
  },
  {
    id: 'heroic_guard',
    label: 'Heroic Guard',
    description: 'Ready-for-anything boss-slayer formation.',
    icon: 'lorc/checked-shield',
    memberPoses: ['iron_guard', 'power_pose', 'iron_guard', 'hero_bow'],
  },
  {
    id: 'cozy_squad',
    label: 'Cozy Squad',
    description: 'Wholesome post-climb summit campfire hangout.',
    icon: 'lorc/campfire',
    memberPoses: ['cozy_vibe', 'victory_hop', 'cozy_vibe', 'hero_bow'],
  },
] as const;

export const GROUP_PHOTO_BACKDROPS: readonly GroupPhotoBackdropDef[] = [
  {
    id: 'starfall_aurora',
    label: 'Starfall Aurora',
    description: 'Luminous midnight ridge lit by falling stars and gold aurora ribbons.',
    frameStyle: 'aurora',
    bgColors: ['#0F172A', '#1E1B4B', '#134E4A'],
    accentColor: '#F5B800',
    textColor: '#FEF9E7',
    subtextColor: '#CBD5E1',
    badgeBg: '#F5B800',
    badgeText: '#1A1715',
    icon: 'delapouite/falling-star',
  },
  {
    id: 'polaroid_keepsake',
    label: 'Polaroid Keepsake',
    description: 'Warm tactile cardstock instant print with handwritten climb stamp.',
    frameStyle: 'polaroid',
    bgColors: ['#FAF4E8', '#F2E7D3', '#E7D8BE'],
    accentColor: '#D97706',
    textColor: '#1C1917',
    subtextColor: '#57534E',
    badgeBg: '#1C1917',
    badgeText: '#FFE033',
    icon: 'delapouite/sparkles',
  },
  {
    id: 'arcade_cover',
    label: 'Arcade Cover',
    description: 'High-contrast tournament poster with bold comic ink framing.',
    frameStyle: 'arcade',
    bgColors: ['#18122B', '#391D52', '#7C1D42'],
    accentColor: '#FF4D6D',
    textColor: '#FFFDF7',
    subtextColor: '#FBCFE8',
    badgeBg: '#FF4D6D',
    badgeText: '#FFFDF7',
    icon: 'lorc/sword-clash',
  },
  {
    id: 'midnight_starburst',
    label: 'Midnight Starburst',
    description: 'Deep obsidian spotlight with radiant golden summit rays.',
    frameStyle: 'starburst',
    bgColors: ['#09090B', '#1C1917', '#292524'],
    accentColor: '#FFE033',
    textColor: '#FFFBEB',
    subtextColor: '#D6D3D1',
    badgeBg: '#FFE033',
    badgeText: '#18181B',
    icon: 'lorc/mountaintop',
  },
] as const;

// ---------------------------------------------------------------------------
// Per-Floor & Cross-Floor Climb Highlights Extraction
// ---------------------------------------------------------------------------

const CREW_PALETTE = COOP_PLAYER_PALETTE;

export function createEmptyClimbHighlights(): SpireClimbHighlights {
  return {
    floors: [],
    biggestHit: 0,
    biggestHitFloor: 0,
    biggestHitEnemy: '',
    biggestHitSource: '',
    maxCombo: 0,
    maxCleanStreak: 0,
    totalParries: 0,
    totalPerfectParries: 0,
    totalHeals: 0,
    totalShields: 0,
    totalRainbows: 0,
    totalOverkill: 0,
    totalMistakes: 0,
    clutchWins: 0,
    totalEvolutionsForged: 0,
  };
}

function resolveBiggestHitSourceFromFight(fightRun: RunState): string {
  try {
    const story = buildDamageStory(fightRun);
    if (story.sources.length > 0) {
      const byPeak = [...story.sources].sort((a, b) => {
        if (b.biggestHit !== a.biggestHit) return b.biggestHit - a.biggestHit;
        return b.totalDamage - a.totalDamage;
      });
      if (byPeak[0]?.name && byPeak[0].biggestHit > 0) {
        return byPeak[0].name;
      }
      const byTotal = [...story.sources].sort((a, b) => b.totalDamage - a.totalDamage);
      if (byTotal[0]?.name) {
        return byTotal[0].name;
      }
    }
  } catch {
    // Fallback cleanly to log/weapons if a synthetic test RunState has minimal fields
  }

  let bestLogDamage = 0;
  let bestLogLabel = '';
  for (const entry of fightRun.log ?? []) {
    if (entry.damage > bestLogDamage) {
      bestLogDamage = entry.damage;
      if (entry.label) {
        bestLogLabel = entry.label;
      } else {
        const lineWithSource = entry.lines?.find(l => (l.source || l.text) && (l.amount ?? 0) > 0);
        if (lineWithSource?.source) bestLogLabel = lineWithSource.source;
        else if (lineWithSource?.text) bestLogLabel = lineWithSource.text;
      }
    }
  }
  if (bestLogLabel) return bestLogLabel;
  if (fightRun.weapons?.[0]?.name) return fightRun.weapons[0].name;
  return 'Power Set';
}

function extractFastestSetMsFromFight(fightRun: RunState): number | undefined {
  let fastest: number | undefined;
  for (const entry of fightRun.log ?? []) {
    if (entry.kind !== 'set') continue;
    const ms = entry.set?.sinceLastMs;
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
      if (fastest === undefined || ms < fastest) {
        fastest = Math.round(ms);
      }
    }
  }
  return fastest;
}

export function extractFloorHighlight(
  fightRun: RunState,
  meta: ExtractFloorHighlightMeta,
): SpireFloorHighlightRecord {
  const fm = fightRun.fightMetrics;
  const biggestHit = Math.max(
    0,
    Math.round(Math.max(fightRun.biggestHit ?? 0, fm?.maxSingleHit ?? 0)),
  );
  const biggestHitSource = resolveBiggestHitSourceFromFight(fightRun);
  const fastestSetMs = extractFastestSetMsFromFight(fightRun);
  const maxCombo = Math.max(0, Math.round(Math.max(fightRun.maxCombo ?? 0, fm?.maxCombo ?? 0)));
  const maxCleanStreak = Math.max(
    0,
    Math.round(Math.max(fightRun.maxCleanStreak ?? 0, fm?.maxCleanStreak ?? 0)),
  );
  const parries = Math.max(
    0,
    Math.round(Math.max(fightRun.parriesLanded ?? 0, fm?.parries ?? 0)),
  );
  const perfectParries = Math.max(
    0,
    Math.round(Math.max(fightRun.perfectParriesLanded ?? 0, fm?.perfectParries ?? 0)),
  );
  const heals = Math.max(0, Math.round(fm?.heals ?? 0));
  const shields = Math.max(
    0,
    Math.round(
      Math.max(
        (fightRun.shields ?? 0) + (fightRun.waveShields ?? 0),
        fm?.synergyPeak?.shields ?? 0,
        fm?.synergy?.shields ?? 0,
      ),
    ),
  );
  const rainbows = Math.max(0, Math.round(fm?.rainbows ?? 0));
  const evolutionsForged = Math.max(
    0,
    Math.round(
      Math.max(
        fightRun.forgedEvolutions?.length ?? 0,
        fightRun.evolutionsTriggered ?? 0,
        fm?.evolutionsTriggered ?? 0,
      ),
    ),
  );
  const overkillDamage = Math.max(
    0,
    Math.round(Math.max(fightRun.overkillDamage ?? 0, fm?.maxOverkill ?? 0)),
  );
  const sets = Math.max(0, Math.round(Math.max(fightRun.matches ?? 0, fm?.sets ?? 0)));
  const mistakes = Math.max(0, Math.round(Math.max(fightRun.mistakes ?? 0, fm?.mistakes ?? 0)));
  const elapsedMs = Math.max(
    0,
    Math.round(Math.max(fightRun.realElapsedMs ?? 0, fightRun.elapsedMs ?? 0)),
  );
  const lowHpClutch = Boolean(
    meta.won && typeof fightRun.hearts === 'number' && fightRun.hearts > 0 && fightRun.hearts <= 1,
  );

  return {
    floor: meta.floor,
    act: meta.act,
    enemyName: meta.enemyName,
    isBoss: meta.isBoss,
    isElite: meta.isElite,
    won: meta.won,
    damage: Math.max(0, Math.round(fightRun.totalDamage ?? 0)),
    biggestHit,
    biggestHitSource,
    ...(fastestSetMs !== undefined ? { fastestSetMs } : {}),
    maxCombo,
    maxCleanStreak,
    parries,
    perfectParries,
    heals,
    shields,
    rainbows,
    evolutionsForged,
    overkillDamage,
    sets,
    mistakes,
    elapsedMs,
    lowHpClutch,
  };
}

export function mergeClimbHighlights(
  prev: SpireClimbHighlights | undefined,
  floorRec: SpireFloorHighlightRecord,
): SpireClimbHighlights {
  const base = prev ?? createEmptyClimbHighlights();
  const floors = [...base.floors, floorRec];

  const beatBiggest = floorRec.biggestHit > base.biggestHit || (base.biggestHit === 0 && floorRec.biggestHit > 0);
  const beatFastest =
    floorRec.fastestSetMs !== undefined &&
    floorRec.fastestSetMs > 0 &&
    (base.fastestSetMs === undefined || floorRec.fastestSetMs < base.fastestSetMs);

  return {
    floors,
    biggestHit: beatBiggest ? floorRec.biggestHit : base.biggestHit,
    biggestHitFloor: beatBiggest ? floorRec.floor : base.biggestHitFloor,
    biggestHitEnemy: beatBiggest ? floorRec.enemyName : base.biggestHitEnemy,
    biggestHitSource: beatBiggest
      ? floorRec.biggestHitSource
      : base.biggestHitSource || floorRec.biggestHitSource,
    fastestSetMs: beatFastest ? floorRec.fastestSetMs : base.fastestSetMs,
    fastestSetFloor: beatFastest ? floorRec.floor : base.fastestSetFloor,
    maxCombo: Math.max(base.maxCombo, floorRec.maxCombo),
    maxCleanStreak: Math.max(base.maxCleanStreak, floorRec.maxCleanStreak),
    totalParries: base.totalParries + floorRec.parries,
    totalPerfectParries: base.totalPerfectParries + floorRec.perfectParries,
    totalHeals: base.totalHeals + floorRec.heals,
    totalShields: base.totalShields + floorRec.shields,
    totalRainbows: base.totalRainbows + floorRec.rainbows,
    totalOverkill: base.totalOverkill + floorRec.overkillDamage,
    totalMistakes: base.totalMistakes + floorRec.mistakes,
    clutchWins: base.clutchWins + (floorRec.lowHpClutch ? 1 : 0),
    totalEvolutionsForged: base.totalEvolutionsForged + floorRec.evolutionsForged,
  };
}

function topWeaponNameFromRun(run?: SpireRun): string | undefined {
  if (!run) return undefined;
  const sourceEntries = Object.values(run.stats.sourceDamage ?? {});
  if (sourceEntries.length > 0) {
    const sorted = [...sourceEntries].sort((a, b) => b.damage - a.damage);
    if (sorted[0]?.name) return sorted[0].name;
  }
  const firstWeaponId = run.weapons[0];
  if (firstWeaponId) {
    return getArmoryWeapon(firstWeaponId)?.name ?? firstWeaponId;
  }
  return undefined;
}

/** Convert accumulated climb highlights + SpireRun fallback into wire-safe `CoopPlayerHighlightStats`. */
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

// ---------------------------------------------------------------------------
// Badass Sandbox-VR Title System (Guaranteed Unique Across 2–8P Crew)
// ---------------------------------------------------------------------------

interface MemberSignals {
  id: string;
  playerName: string;
  fighter: FighterName;
  color: string;
  isLocal: boolean;
  wardrobe?: WardrobeLoadout;
  weapons: SummitWeaponBadge[];
  totalDamage: number;
  damageSharePct: number;
  sets: number;
  biggestHit: number;
  biggestHitSource: string;
  biggestHitFloor: number;
  biggestHitEnemy: string;
  fastestSetMs?: number;
  fastestSetFloor?: number;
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
  topWeaponName: string;
  elapsedMs: number;
  peakDpm: number;
  hasMistakeTelemetry: boolean;
}

interface TitleArchetype {
  id: string;
  title: string;
  badgeIcon: IconName;
  emoteId: EmoteId;
  emotion: RigEmotionId;
  score: (m: MemberSignals, crew: readonly MemberSignals[]) => number;
  subtitle: (m: MemberSignals) => string;
  compliment: (m: MemberSignals) => string;
  greatestHit: (m: MemberSignals) => { label: string; value: string; detail: string };
}

function fmtSpeedMs(ms: number): string {
  const sec = ms / 1000;
  return `${sec < 10 ? sec.toFixed(2) : sec.toFixed(1)}s`;
}

function fmtDurationLabel(totalMs: number, floorsCleared: number): string {
  if (totalMs >= 1000) {
    const totalSec = Math.round(totalMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  const approxFloors = Math.max(1, floorsCleared);
  return `${approxFloors} Fl`;
}

function maxAcross(crew: readonly MemberSignals[], pick: (m: MemberSignals) => number): number {
  let max = 0;
  for (const m of crew) {
    const v = pick(m);
    if (v > max) max = v;
  }
  return max;
}

function minPositiveAcross(
  crew: readonly MemberSignals[],
  pick: (m: MemberSignals) => number | undefined,
): number | undefined {
  let min: number | undefined;
  for (const m of crew) {
    const v = pick(m);
    if (v !== undefined && v > 0 && (min === undefined || v < min)) {
      min = v;
    }
  }
  return min;
}

const TITLE_ARCHETYPES: readonly TitleArchetype[] = [
  {
    id: 'boss_melter',
    title: 'BOSS MELTER',
    badgeIcon: 'lorc/fireball',
    emoteId: 'muscle_flex',
    emotion: 'fired_up',
    score: (m, crew) => {
      const maxDmg = maxAcross(crew, c => c.totalDamage);
      if (m.totalDamage <= 0 || maxDmg <= 0) return 10;
      const ratio = m.totalDamage / maxDmg;
      const shareBoost = crew.length > 1 ? Math.max(0, m.damageSharePct - 30) * 1.4 : 28;
      return (ratio >= 0.999 ? 88 : ratio * 48) + shareBoost;
    },
    subtitle: m =>
      m.damageSharePct < 100
        ? `Anchored ${m.damageSharePct}% of crew damage output`
        : `Unleashed ${formatBigNumber(m.totalDamage)} total summit damage`,
    compliment: m =>
      m.topWeaponName && m.topWeaponName !== m.fighter
        ? `Melted bosses for ${formatBigNumber(m.totalDamage)} total carnage with ${m.topWeaponName}`
        : `Melted bosses for ${formatBigNumber(m.totalDamage)} total carnage`,
    greatestHit: m => ({
      label: 'TOTAL CARNAGE',
      value: formatBigNumber(m.totalDamage),
      detail: m.topWeaponName
        ? `Powered by ${m.topWeaponName} across ${m.sets} Sets`
        : `Dealt across ${m.sets} Sets`,
    }),
  },
  {
    id: 'one_tap_surgeon',
    title: 'ONE-TAP SURGEON',
    badgeIcon: 'skoll/bullseye',
    emoteId: 'cool_shades_flex',
    emotion: 'cool_shades',
    score: (m, crew) => {
      const maxHit = maxAcross(crew, c => c.biggestHit);
      if (m.biggestHit < 60 || maxHit <= 0) return 8;
      const ratio = m.biggestHit / maxHit;
      const nukeBonus = m.biggestHit >= 1000 ? 18 : m.biggestHit >= 300 ? 10 : 0;
      return (ratio >= 0.999 ? 84 : ratio * 44) + nukeBonus;
    },
    subtitle: m => `Dropped a ${formatBigNumber(m.biggestHit)} single-Set nuke`,
    compliment: m =>
      m.biggestHitEnemy
        ? `Vaporized ${m.biggestHitEnemy} with a ${formatBigNumber(m.biggestHit)} single-Set detonation`
        : `Dropped a jaw-dropping ${formatBigNumber(m.biggestHit)} single-Set nuke`,
    greatestHit: m => ({
      label: 'BIGGEST SINGLE HIT',
      value: formatBigNumber(m.biggestHit),
      detail: m.biggestHitEnemy
        ? `${m.biggestHitSource} vs ${m.biggestHitEnemy}${m.biggestHitFloor ? ` (Fl ${m.biggestHitFloor})` : ''}`
        : `${m.biggestHitSource} peak detonation`,
    }),
  },
  {
    id: 'chain_reaction_menace',
    title: 'CHAIN-REACTION MENACE',
    badgeIcon: 'lorc/lightning-helix',
    emoteId: 'happy_zoomies_spin',
    emotion: 'ecstatic_joy',
    score: (m, crew) => {
      const peak = Math.max(m.maxCombo, m.maxCleanStreak);
      const maxPeak = maxAcross(crew, c => Math.max(c.maxCombo, c.maxCleanStreak));
      if (peak < 4 || maxPeak <= 0) return 6;
      const ratio = peak / maxPeak;
      return (ratio >= 0.999 ? 82 : ratio * 42) + Math.min(20, peak * 1.4);
    },
    subtitle: m =>
      m.maxCombo >= m.maxCleanStreak
        ? `Stacked a ×${m.maxCombo} speed combo chain`
        : `Ripped ${m.maxCleanStreak} clean Sets in a row`,
    compliment: m =>
      m.maxCombo >= m.maxCleanStreak
        ? `Unstoppable chain builder with ${m.maxCombo}× peak combo`
        : `Pure flow state — ${m.maxCleanStreak} clean Sets stacked back-to-back`,
    greatestHit: m => ({
      label: m.maxCombo >= m.maxCleanStreak ? 'PEAK COMBO' : 'CLEAN STREAK',
      value: m.maxCombo >= m.maxCleanStreak ? `${m.maxCombo}×` : `${m.maxCleanStreak}`,
      detail: 'Unbroken momentum chain',
    }),
  },
  {
    id: 'lightning_hands',
    title: 'LIGHTNING HANDS',
    badgeIcon: 'delapouite/speedometer',
    emoteId: 'happy_zoomies_spin',
    emotion: 'fired_up',
    score: (m, crew) => {
      if (m.fastestSetMs === undefined || m.fastestSetMs <= 0) return 4;
      const minMs = minPositiveAcross(crew, c => c.fastestSetMs);
      if (!minMs) return 4;
      const isFastest = m.fastestSetMs <= minMs + 20;
      const speedBonus = m.fastestSetMs <= 1600 ? 24 : m.fastestSetMs <= 2600 ? 14 : 6;
      return (isFastest ? 80 : 38) + speedBonus;
    },
    subtitle: m =>
      m.fastestSetMs
        ? `Snapped a Set in ${fmtSpeedMs(m.fastestSetMs)}`
        : 'Blistering board-reading reflexes',
    compliment: m =>
      m.fastestSetMs
        ? `Blink-and-you-miss-it ${fmtSpeedMs(m.fastestSetMs)} sets all climb`
        : 'Blistering board-reading reflexes from first card to summit',
    greatestHit: m => ({
      label: 'FASTEST SET',
      value: m.fastestSetMs ? fmtSpeedMs(m.fastestSetMs) : '—',
      detail: m.fastestSetFloor ? `Instant read on Floor ${m.fastestSetFloor}` : 'Blink-and-you-missed-it snap',
    }),
  },
  {
    id: 'iron_aegis',
    title: 'IRON AEGIS',
    badgeIcon: 'lorc/checked-shield',
    emoteId: 'counter_stance',
    emotion: 'counter_parry',
    score: (m, crew) => {
      const defScore = m.parries * 3 + m.perfectParries * 4 + m.shields * 2;
      const maxDef = maxAcross(crew, c => c.parries * 3 + c.perfectParries * 4 + c.shields * 2);
      if (defScore < 3 || maxDef <= 0) return 5;
      const ratio = defScore / maxDef;
      return (ratio >= 0.999 ? 82 : ratio * 42) + Math.min(20, defScore);
    },
    subtitle: m =>
      m.perfectParries > 0
        ? `Landed ${m.parries} Parries (${m.perfectParries} Perfect!)`
        : m.parries > 0
          ? `Shut down ${m.parries} enemy attacks with Parries`
          : `Stacked ${m.shields} protective Overshields`,
    compliment: m =>
      m.perfectParries > 0
        ? `Ice-cold reads — ${m.parries} enemy strikes shut down (${m.perfectParries} Golden!)`
        : m.parries > 0
          ? `Ice-cold reads — ${m.parries} enemy strikes shut down`
          : `Unbreakable summit wall with ${m.shields} clutch shields raised`,
    greatestHit: m => ({
      label: m.perfectParries > 0 ? 'GOLDEN PARRIES' : 'PARRIES LANDED',
      value: `${m.perfectParries > 0 ? m.perfectParries : Math.max(m.parries, m.shields)}`,
      detail: m.parries > 0 ? `${m.parries} total counters landed` : 'Unbreakable defensive wall',
    }),
  },
  {
    id: 'flawless_ghost',
    title: 'FLAWLESS GHOST',
    badgeIcon: 'lorc/ghost',
    emoteId: 'cool_shades_flex',
    emotion: 'confident',
    score: (m, crew) => {
      if (!m.hasMistakeTelemetry || m.sets < 4) return 4;
      if (m.mistakes === 0) {
        const zeroCount = crew.filter(c => c.hasMistakeTelemetry && c.mistakes === 0 && c.sets >= 4).length;
        return (zeroCount === 1 ? 86 : 74) + Math.min(14, m.sets * 0.5);
      }
      return Math.max(2, 18 - m.mistakes * 6);
    },
    subtitle: m => `Zero mistakes across ${m.sets} surgical Sets`,
    compliment: m => `Zero-mistake precision across ${m.sets} Sets from start to summit`,
    greatestHit: m => ({
      label: 'PERFECT ACCURACY',
      value: '100%',
      detail: `${m.sets} Sets landed with 0 mistakes`,
    }),
  },
  {
    id: 'clutch_savior',
    title: 'CLUTCH SAVIOR',
    badgeIcon: 'lorc/shining-heart',
    emoteId: 'hero_bow',
    emotion: 'victory_proud',
    score: (m, crew) => {
      const clutchVal = m.clutchWins * 10 + m.heals * 2.5;
      const maxClutch = maxAcross(crew, c => c.clutchWins * 10 + c.heals * 2.5);
      if (clutchVal < 4 || maxClutch <= 0) return 5;
      const ratio = clutchVal / maxClutch;
      return (ratio >= 0.999 ? 84 : ratio * 42) + Math.min(18, clutchVal);
    },
    subtitle: m =>
      m.clutchWins > 0
        ? `Closed ${m.clutchWins} floor${m.clutchWins === 1 ? '' : 's'} at 1 Heart`
        : `Restored ${m.heals} Heart${m.heals === 1 ? '' : 's'} under pressure`,
    compliment: m =>
      m.clutchWins > 0
        ? `Nerves of pure steel — closed ${m.clutchWins} floor${m.clutchWins === 1 ? '' : 's'} at 1 Heart`
        : `Kept the climb rolling with ${m.heals} clutch Heart restores`,
    greatestHit: m => ({
      label: m.clutchWins > 0 ? '1-HEART CLUTCH' : 'HEARTS RESTORED',
      value: `${m.clutchWins > 0 ? m.clutchWins : m.heals}`,
      detail: m.clutchWins > 0 ? 'Refused to go down when it mattered' : 'Kept the climb alive',
    }),
  },
  {
    id: 'evolution_architect',
    title: 'EVOLUTION ARCHITECT',
    badgeIcon: 'lorc/star-swirl',
    emoteId: 'victory_boogie',
    emotion: 'powerup_hype',
    score: (m, crew) => {
      const maxEvo = maxAcross(crew, c => c.evolutionsForged);
      if (m.evolutionsForged < 2 || maxEvo <= 0) return 5;
      const ratio = m.evolutionsForged / maxEvo;
      return (ratio >= 0.999 ? 80 : ratio * 40) + Math.min(18, m.evolutionsForged * 3);
    },
    subtitle: m => `Ignited ${m.evolutionsForged} weapon Evolutions`,
    compliment: m => `Master buildcrafter — ignited ${m.evolutionsForged} weapon Evolutions on the climb`,
    greatestHit: m => ({
      label: 'EVOLUTIONS IGNITED',
      value: `${m.evolutionsForged}`,
      detail: m.topWeaponName ? `Headlined by ${m.topWeaponName}` : 'Engineered unstoppable synergies',
    }),
  },
  {
    id: 'rainbow_virtuoso',
    title: 'RAINBOW VIRTUOSO',
    badgeIcon: 'lorc/rainbow-star',
    emoteId: 'victory_boogie',
    emotion: 'ecstatic_joy',
    score: (m, crew) => {
      const maxRb = maxAcross(crew, c => c.rainbows);
      if (m.rainbows < 2 || maxRb <= 0) return 5;
      const ratio = m.rainbows / maxRb;
      return (ratio >= 0.999 ? 78 : ratio * 40) + Math.min(18, m.rainbows * 2.5);
    },
    subtitle: m => `Crafted ${m.rainbows} all-different Rainbow Sets`,
    compliment: m => `Full-spectrum pattern genius with ${m.rainbows} Rainbow Sets woven seamlessly`,
    greatestHit: m => ({
      label: 'RAINBOW SETS',
      value: `${m.rainbows}`,
      detail: 'Pure full-spectrum pattern vision',
    }),
  },
  {
    id: 'overkill_juggernaut',
    title: 'OVERKILL JUGGERNAUT',
    badgeIcon: 'lorc/bright-explosion',
    emoteId: 'muscle_flex',
    emotion: 'attack_fierce',
    score: (m, crew) => {
      const maxOk = maxAcross(crew, c => c.overkillDamage);
      if (m.overkillDamage < 50 || maxOk <= 0) return 5;
      const ratio = m.overkillDamage / maxOk;
      return (ratio >= 0.999 ? 79 : ratio * 38) + (m.overkillDamage >= 500 ? 14 : 6);
    },
    subtitle: m => `Dealt ${formatBigNumber(m.overkillDamage)} pure overkill damage`,
    compliment: m => `Left bosses in stardust with +${formatBigNumber(m.overkillDamage)} pure overkill blast`,
    greatestHit: m => ({
      label: 'OVERKILL BLAST',
      value: `+${formatBigNumber(m.overkillDamage)}`,
      detail: 'Left nothing standing past zero HP',
    }),
  },
  {
    id: 'relentless_engine',
    title: 'RELENTLESS ENGINE',
    badgeIcon: 'lorc/crossed-swords',
    emoteId: 'bouncy_vibe',
    emotion: 'confident',
    score: (m, crew) => {
      const maxSets = maxAcross(crew, c => c.sets);
      if (m.sets <= 0 || maxSets <= 0) return 22;
      const ratio = m.sets / maxSets;
      return (ratio >= 0.999 ? 74 : ratio * 40) + Math.min(12, m.sets * 0.4);
    },
    subtitle: m => `Powered through ${m.sets} Sets without letting up`,
    compliment: m => `Non-stop tempo engine — hammered ${m.sets} Sets for ${formatBigNumber(m.totalDamage)} damage`,
    greatestHit: m => ({
      label: 'SETS MATCHED',
      value: `${m.sets}`,
      detail: `${formatBigNumber(m.totalDamage)} total damage output`,
    }),
  },
  {
    id: 'summit_spark',
    title: 'STARFALL ACE',
    badgeIcon: 'lorc/comet-spark',
    emoteId: 'hero_bow',
    emotion: 'victory_proud',
    score: () => 20,
    subtitle: m => `Stood tall as ${m.fighter} across the climb`,
    compliment: m => `Showed up huge as ${m.fighter} with ${formatBigNumber(Math.max(m.totalDamage, m.biggestHit))} clutch impact`,
    greatestHit: m => ({
      label: 'PEAK STRIKE',
      value: formatBigNumber(Math.max(m.biggestHit, m.totalDamage)),
      detail: m.topWeaponName ? `Armed with ${m.topWeaponName}` : 'Clutch team contributor',
    }),
  },
];

/**
 * Exact maximum-weight unique assignment of distinct `TitleArchetype`s to a 1–8P crew
 * via Kuhn–Munkres (Hungarian algorithm, O(n² · M) with integer costs).
 * Guarantees ZERO duplicate titles across any crew size up to `TITLE_ARCHETYPES.length`.
 */
function assignUniqueTitles(crew: readonly MemberSignals[]): TitleArchetype[] {
  const n = crew.length;
  const m = TITLE_ARCHETYPES.length;
  if (n === 0) return [];
  const scoreMatrix: number[][] = crew.map(member =>
    TITLE_ARCHETYPES.map(arch => {
      const raw = arch.score(member, crew);
      return Number.isFinite(raw) ? Math.max(-1e9, Math.min(1e9, raw)) : 0;
    }),
  );

  if (n <= m) {
    let maxScore = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        if (scoreMatrix[i][j] > maxScore) maxScore = scoreMatrix[i][j];
      }
    }
    // Exact integer minimization cost matrix; small +j bias deterministically breaks ties toward earlier archetypes
    const cost: number[][] = scoreMatrix.map(row =>
      row.map((val, j) => {
        const diff = maxScore - val;
        const scaled = Number.isFinite(diff) ? Math.round(diff * 10_000) : 10_000_000_000;
        return scaled + j;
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
          if (!used[j]) {
            const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
            if (cur < minv[j]) {
              minv[j] = cur;
              way[j] = j0;
            }
            if (minv[j] < delta) {
              delta = minv[j];
              j1 = j;
            }
          }
        }
        if (j1 === 0 || !Number.isFinite(delta)) break;
        for (let j = 0; j <= m; j++) {
          if (used[j]) {
            u[p[j]] += delta;
            v[j] -= delta;
          } else {
            minv[j] -= delta;
          }
        }
        j0 = j1;
        steps += 1;
      } while (p[j0] !== 0 && steps < maxLoopSteps);
      let backSteps = 0;
      do {
        const j1 = way[j0];
        p[j0] = p[j1];
        j0 = j1;
        backSteps += 1;
      } while (j0 !== 0 && backSteps < maxLoopSteps);
    }

    const assigned = new Array<number>(n).fill(-1);
    const taken = new Set<number>();
    for (let j = 1; j <= m; j++) {
      if (p[j] > 0 && p[j] <= n) {
        assigned[p[j] - 1] = j - 1;
        taken.add(j - 1);
      }
    }
    // Defensive fill if a degenerate matrix ever left a row unassigned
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

  // Guaranteed defensive fallback if crew > TITLE_ARCHETYPES.length
  const taken = new Set<number>();
  return crew.map((_, idx) => {
    const ranked = scoreMatrix[idx]
      .map((val, ti) => ({ ti, val }))
      .sort((a, b) => b.val - a.val || a.ti - b.ti);
    const chosen = ranked.find(r => !taken.has(r.ti)) ?? ranked[0];
    taken.add(chosen.ti);
    return TITLE_ARCHETYPES[chosen.ti];
  });
}

const FALLBACK_WEAPON_ICON: IconName = 'lorc/crossed-swords';

function prettifyWeaponId(id: string): string {
  return id
    .replace(/^weapon:/, '')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

interface ResolveMemberWeaponsInput {
  fighter: FighterName;
  weaponIds?: readonly string[];
  weaponLevels?: Readonly<Record<string, number>>;
  weaponStarforge?: Readonly<Record<string, number>>;
  equippedEvolutions?: Readonly<Record<string, string>>;
  awakenedEvoIds?: readonly string[];
  breakdownSources?: CoopPlayerDamageBreakdown['sources'];
}

function resolveMemberWeapons(input: ResolveMemberWeaponsInput): SummitWeaponBadge[] {
  const {
    fighter,
    weaponIds,
    weaponLevels,
    weaponStarforge,
    equippedEvolutions,
    awakenedEvoIds,
    breakdownSources,
  } = input;

  const uniqueIds: string[] = [];
  const addId = (raw?: string) => {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed || uniqueIds.includes(trimmed) || uniqueIds.length >= 6) return;
    uniqueIds.push(trimmed);
  };

  if (weaponIds && weaponIds.length > 0) {
    for (const id of weaponIds) addId(id);
  }
  if (uniqueIds.length === 0 && weaponLevels) {
    for (const id of Object.keys(weaponLevels)) addId(id);
  }
  if (uniqueIds.length === 0 && breakdownSources) {
    for (const src of breakdownSources) {
      if (src.weaponId) addId(src.weaponId);
    }
  }
  if (uniqueIds.length === 0) {
    addId(STARTER_KITS[fighter]?.starterWeapon ?? 'blast-powder');
  }

  const badges = uniqueIds.map((id, slotIdx) => {
    const base = armoryBaseWeapon(id);
    const srcMatch = breakdownSources?.find(s => s.weaponId === id || s.id === id);
    const name = base?.name ?? srcMatch?.name ?? prettifyWeaponId(id);
    const icon: IconName =
      base?.icon ??
      (srcMatch?.icon && srcMatch.icon.includes('/') ? (srcMatch.icon as IconName) : FALLBACK_WEAPON_ICON);
    const level = Math.max(1, Math.round(weaponLevels?.[id] ?? 1));
    const rawSf = weaponStarforge?.[id];
    const starforge =
      typeof rawSf === 'number' && Number.isFinite(rawSf) && rawSf > 0 ? Math.round(rawSf) : undefined;

    const rawEvoId = equippedEvolutions?.[id];
    let evo = rawEvoId ? getWeaponEvolution(normalizeLegacyEvolutionId(rawEvoId)) : undefined;
    if (!evo && awakenedEvoIds?.length) {
      for (const candidateId of awakenedEvoIds) {
        const candidate = getWeaponEvolution(normalizeLegacyEvolutionId(candidateId));
        if (candidate && candidate.weaponId === id) {
          evo = candidate;
          break;
        }
      }
    }

    const badge: SummitWeaponBadge = {
      id,
      name,
      icon,
      level,
      ...(starforge ? { starforge } : {}),
      ...(evo
        ? {
            evolutionId: evo.id,
            evolutionName: evo.name,
            evolutionIcon: evo.icon,
            evolutionAccent: evo.accent,
          }
        : {}),
    };
    return { badge, slotIdx };
  });

  // Lead with evolved & highest-level signature weapons while preserving slot order on ties
  badges.sort((a, b) => {
    const aEvo = a.badge.evolutionId ? 1 : 0;
    const bEvo = b.badge.evolutionId ? 1 : 0;
    if (bEvo !== aEvo) return bEvo - aEvo;
    const aPower = a.badge.level + (a.badge.starforge ?? 0) * 2;
    const bPower = b.badge.level + (b.badge.starforge ?? 0) * 2;
    if (bPower !== aPower) return bPower - aPower;
    return a.slotIdx - b.slotIdx;
  });

  return badges.map(entry => entry.badge);
}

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
      } else {
        const newScore = (w.evolutionId ? 100 : 0) + w.level + (w.starforge ?? 0) * 2;
        const oldScore = (existing.evolutionId ? 100 : 0) + existing.level + (existing.starforge ?? 0) * 2;
        if (newScore > oldScore) {
          byId.set(w.id, w);
        }
      }
    }
  }

  return order.map(id => byId.get(id)!).filter(Boolean);
}

function buildKeyStatsForMember(m: MemberSignals, isCoop: boolean): { label: string; value: string; accent?: string }[] {
  const stats: { label: string; value: string; accent?: string }[] = [
    {
      label: isCoop ? 'DAMAGE' : 'TOTAL DMG',
      value: formatBigNumber(m.totalDamage),
      accent: '#F5B800',
    },
  ];

  if (m.biggestHit > 0) {
    stats.push({
      label: 'BEST HIT',
      value: formatBigNumber(m.biggestHit),
      accent: '#F0483E',
    });
  }

  if (m.fastestSetMs !== undefined && m.fastestSetMs > 0) {
    stats.push({
      label: 'FASTEST SET',
      value: fmtSpeedMs(m.fastestSetMs),
      accent: '#38BDF8',
    });
  } else if (m.maxCombo >= 2 || m.maxCleanStreak >= 3) {
    stats.push({
      label: m.maxCombo >= m.maxCleanStreak ? 'MAX COMBO' : 'CLEAN STREAK',
      value: m.maxCombo >= m.maxCleanStreak ? `${m.maxCombo}×` : `${m.maxCleanStreak}`,
      accent: '#C084FC',
    });
  } else {
    stats.push({
      label: 'SETS',
      value: `${m.sets}`,
      accent: '#16AA98',
    });
  }

  if (m.parries > 0) {
    stats.push({
      label: m.perfectParries > 0 ? 'PARRIES' : 'PARRIES',
      value: m.perfectParries > 0 ? `${m.parries} (${m.perfectParries}★)` : `${m.parries}`,
      accent: '#4ADE80',
    });
  } else if (m.evolutionsForged > 0) {
    stats.push({
      label: 'EVOS',
      value: `${m.evolutionsForged}`,
      accent: '#FB923C',
    });
  } else if (stats.length < 4 && m.sets > 0) {
    stats.push({
      label: 'SETS',
      value: `${m.sets}`,
      accent: '#16AA98',
    });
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

  if (!isCoop && members.length === 1) {
    const hero = members[0];
    const floors = climbHighlights?.floors ?? [];

    // 1. Peak Single Hit moment
    const peakFloor = [...floors].sort((a, b) => b.biggestHit - a.biggestHit)[0];
    if (hero.biggestHit > 0) {
      moments.push({
        id: `hit-peak-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: hero.color,
        headline: 'MONSTER DETONATION',
        metricValue: formatBigNumber(hero.biggestHit),
        detail: peakFloor
          ? `${peakFloor.biggestHitSource} crushed ${peakFloor.enemyName} on Floor ${peakFloor.floor}`
          : `${hero.biggestHitSource} shattered the board`,
        badgeIcon: 'skoll/bullseye',
      });
    }

    // 2. Fastest Set OR Longest Combo / Streak
    if (hero.fastestSetMs !== undefined && hero.fastestSetMs > 0) {
      moments.push({
        id: `hit-speed-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#38BDF8',
        headline: 'LIGHTNING HANDS',
        metricValue: fmtSpeedMs(hero.fastestSetMs),
        detail: hero.fastestSetFloor
          ? `Instant Set snap on Floor ${hero.fastestSetFloor}`
          : 'Blink-fast pattern lock',
        badgeIcon: 'delapouite/speedometer',
      });
    } else if (Math.max(hero.maxCombo, hero.maxCleanStreak) >= 3) {
      const useCombo = hero.maxCombo >= hero.maxCleanStreak;
      moments.push({
        id: `hit-chain-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#C084FC',
        headline: useCombo ? 'CHAIN OVERDRIVE' : 'UNBROKEN FLOW',
        metricValue: useCombo ? `${hero.maxCombo}×` : `${hero.maxCleanStreak} Sets`,
        detail: useCombo ? 'Peak speed combo chain' : 'Consecutive clean Sets without a miss',
        badgeIcon: 'lorc/lightning-helix',
      });
    }

    // 3. Clutch / Boss Takedown / Parry / Evolution / Top Weapon Showcase
    const clutchFloor = floors.find(f => f.lowHpClutch);
    const bossFloor = [...floors].reverse().find(f => f.isBoss && f.won);
    if (clutchFloor) {
      moments.push({
        id: `hit-clutch-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#F0483E',
        headline: '1-HEART CLUTCH',
        metricValue: `Fl ${clutchFloor.floor}`,
        detail: `Survived ${clutchFloor.enemyName} on a single Heart`,
        badgeIcon: 'lorc/shining-heart',
      });
    } else if (hero.parries > 0) {
      moments.push({
        id: `hit-parry-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#4ADE80',
        headline: hero.perfectParries > 0 ? 'GOLDEN COUNTER' : 'IRON DEFENCE',
        metricValue: hero.perfectParries > 0 ? `${hero.perfectParries} Perfect` : `${hero.parries} Parries`,
        detail: `${hero.parries} enemy attacks turned into momentum`,
        badgeIcon: 'lorc/checked-shield',
      });
    } else if (bossFloor) {
      moments.push({
        id: `hit-boss-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#F5B800',
        headline: 'BOSS FALLEN',
        metricValue: formatBigNumber(bossFloor.damage),
        detail: `Took down ${bossFloor.enemyName} on Floor ${bossFloor.floor}`,
        badgeIcon: 'lorc/trophy',
      });
    } else if (hero.evolutionsForged > 0) {
      moments.push({
        id: `hit-evo-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#FB923C',
        headline: 'EVOLUTION SURGE',
        metricValue: `${hero.evolutionsForged} Forged`,
        detail: `Awakened evolved power across ${run.stats.floorsCleared} floors`,
        badgeIcon: 'lorc/star-swirl',
      });
    }

    // Guarantee at least 2 moments in Solo even on ultra-short runs
    if (moments.length < 2) {
      moments.push({
        id: `hit-total-${hero.id}`,
        memberId: hero.id,
        playerName: hero.playerName,
        fighter: hero.fighter,
        color: '#16AA98',
        headline: 'SUMMIT OUTPUT',
        metricValue: formatBigNumber(hero.totalDamage),
        detail: `${hero.sets} Sets powered by ${hero.topWeaponName || hero.fighter}`,
        badgeIcon: 'lorc/crossed-swords',
      });
    }

    return moments.slice(0, 3);
  }

  // Co-Op: give EVERY crew member their signature Greatest Hit spotlight moment!
  for (const m of members) {
    const recap = recapsById.get(m.id);
    if (!recap) continue;
    moments.push({
      id: `coop-hit-${m.id}`,
      memberId: m.id,
      playerName: m.playerName,
      fighter: m.fighter,
      color: m.color,
      headline: recap.greatestHitLabel,
      metricValue: recap.greatestHitValue,
      detail: `${m.playerName} · ${recap.greatestHitDetail}`,
      badgeIcon: recap.titleBadgeIcon,
    });
  }

  return moments.slice(0, COOP_MAX_PLAYERS);
}

// ---------------------------------------------------------------------------
// Main Entrypoint: buildSummitRecap
// ---------------------------------------------------------------------------

function finiteOrUndef(v: number | undefined): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function finiteOrZero(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function readStatNum(stats: Record<string, unknown> | undefined, key: string): number {
  const val = stats?.[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

export function buildSummitRecap(input: BuildSummitRecapInput): SummitRecapBundle {
  const {
    run,
    localPlayerName,
    localWardrobe,
    climbHighlights: explicitHighlights,
    coopComparison,
    coopBreakdowns,
    coopPlayers,
  } = input;

  const highlights = explicitHighlights ?? run.climbHighlights;
  const won = run.phase === 'victory';
  const totalFloors = Math.max(run.stats.floorsCleared, run.map?.rows ? run.map.rows * FINAL_SUMMIT_ACT : 7, 7);
  const floorsCleared = Math.max(0, run.stats.floorsCleared);
  const seedStr = run.isDaily && run.dailyDate ? `DAILY ${run.dailyDate}` : `#${run.seed}`;

  const isCoop = Boolean(
    (coopPlayers && coopPlayers.length >= 2) ||
      (coopComparison && coopComparison.players.length >= 2) ||
      (run.coopPartySize && run.coopPartySize >= 2),
  );

  // Build normalized MemberSignals for Solo or 2–8P Co-Op
  const rawMembers: MemberSignals[] = [];

  if (isCoop) {
    const compById = new Map((coopComparison?.players ?? []).map(p => [p.playerId, p]));
    const playerById = new Map((coopPlayers ?? []).map(p => [p.playerId, p]));
    const orderedIds: string[] = [];

    if (coopComparison?.players.length) {
      for (const p of coopComparison.players) orderedIds.push(p.playerId);
    }
    if (coopPlayers?.length) {
      for (const p of coopPlayers) {
        if (!orderedIds.includes(p.playerId)) orderedIds.push(p.playerId);
      }
    }
    if (orderedIds.length === 0) {
      orderedIds.push('local');
    }

    // Identify local player ID
    const localCompId = coopComparison?.players.find(p => p.isLocal)?.playerId;
    const localId = localCompId ?? orderedIds[0];

    orderedIds.forEach((pid, idx) => {
      const comp = compById.get(pid);
      const info = playerById.get(pid);
      const breakdown = coopBreakdowns?.[pid];
      const isLocal = comp ? comp.isLocal : pid === localId;
      const fighter = migrateCharacterName(
        comp?.fighter ?? info?.fighter ?? (isLocal ? run.fighter : 'Orange Tabby'),
      );
      const playerName =
        (isLocal && localPlayerName?.trim()) ||
        comp?.name ||
        info?.name ||
        fighter;
      const color = comp?.color ?? CREW_PALETTE[idx % CREW_PALETTE.length];

      const hl: CoopPlayerHighlightStats | undefined = isLocal
        ? toCoopHighlightStats(highlights, run)
        : (breakdown?.highlights ?? info?.highlights ?? info?.build?.highlights);

      const buildStats = info?.build?.stats;
      const topSource = breakdown?.sources?.length
        ? [...breakdown.sources].sort((a, b) => b.totalDamage - a.totalDamage)[0]
        : undefined;
      const peakHitSourceObj = breakdown?.sources?.length
        ? [...breakdown.sources].sort((a, b) => b.biggestHit - a.biggestHit)[0]
        : undefined;

      const totalDamage = Math.max(
        0,
        Math.round(
          finiteOrUndef(comp?.totalDamage) ??
            (isLocal ? finiteOrUndef(run.stats.totalDamage) : undefined) ??
            finiteOrUndef(breakdown?.totalDamage) ??
            readStatNum(buildStats, 'totalDamage'),
        ),
      );
      const sets = Math.max(
        0,
        Math.round(
          finiteOrUndef(comp?.sets) ??
            (isLocal ? finiteOrUndef(run.stats.totalSets) : undefined) ??
            readStatNum(buildStats, 'totalSets'),
        ),
      );
      const biggestHit = Math.max(
        0,
        Math.round(
          Math.max(
            finiteOrZero(hl?.biggestHit),
            finiteOrZero(peakHitSourceObj?.biggestHit),
            isLocal ? finiteOrZero(run.stats.biggestHit) : readStatNum(buildStats, 'biggestHit'),
          ),
        ),
      );
      const biggestHitSource =
        hl?.biggestHitSource ||
        peakHitSourceObj?.name ||
        topSource?.name ||
        (isLocal ? topWeaponNameFromRun(run) : undefined) ||
        'Power Set';

      const wardrobe: WardrobeLoadout | undefined = isLocal
        ? (localWardrobe ?? info?.wardrobe ?? info?.build?.wardrobe ?? breakdown?.wardrobe)
        : (info?.wardrobe ?? info?.build?.wardrobe ?? breakdown?.wardrobe);

      const weapons = isLocal
        ? resolveMemberWeapons({
            fighter,
            weaponIds: run.weapons.length > 0 ? run.weapons : info?.build?.weapons,
            weaponLevels: Object.keys(run.weaponLevels ?? {}).length > 0 ? run.weaponLevels : (info?.build?.weaponLevels ?? breakdown?.weaponLevels),
            weaponStarforge: run.weaponStarforge ?? info?.build?.weaponStarforge,
            equippedEvolutions:
              run.equippedEvolutions && Object.keys(run.equippedEvolutions).length > 0
                ? run.equippedEvolutions
                : (info?.build?.equippedEvolutions ?? breakdown?.equippedEvolutions),
            awakenedEvoIds: run.awakenedEvoIds ?? info?.build?.awakenedEvoIds,
            breakdownSources: breakdown?.sources,
          })
        : resolveMemberWeapons({
            fighter,
            weaponIds: info?.build?.weapons,
            weaponLevels: info?.build?.weaponLevels ?? breakdown?.weaponLevels,
            weaponStarforge: info?.build?.weaponStarforge,
            equippedEvolutions: info?.build?.equippedEvolutions ?? breakdown?.equippedEvolutions,
            awakenedEvoIds: info?.build?.awakenedEvoIds,
            breakdownSources: breakdown?.sources,
          });

      rawMembers.push({
        id: pid,
        playerName,
        fighter,
        color,
        isLocal,
        ...(wardrobe ? { wardrobe } : {}),
        weapons,
        totalDamage,
        damageSharePct: 0,
        sets,
        biggestHit,
        biggestHitSource,
        biggestHitFloor: isLocal ? (highlights?.biggestHitFloor ?? 0) : 0,
        biggestHitEnemy: isLocal ? (highlights?.biggestHitEnemy ?? '') : '',
        fastestSetMs: finiteOrUndef(hl?.fastestSetMs),
        fastestSetFloor: isLocal ? highlights?.fastestSetFloor : undefined,
        maxCombo: finiteOrZero(hl?.maxCombo ?? info?.combo),
        maxCleanStreak: finiteOrZero(hl?.maxCleanStreak),
        parries: Math.max(finiteOrZero(hl?.parries), isLocal ? finiteOrZero(run.stats.parries) : readStatNum(buildStats, 'parries')),
        perfectParries: Math.max(
          finiteOrZero(hl?.perfectParries),
          isLocal ? finiteOrZero(run.stats.perfectParries) : readStatNum(buildStats, 'perfectParries'),
        ),
        heals: finiteOrZero(hl?.heals),
        shields: finiteOrZero(hl?.shields),
        rainbows: finiteOrZero(hl?.rainbows),
        overkillDamage: finiteOrZero(hl?.overkillDamage),
        mistakes: finiteOrZero(hl?.mistakes),
        clutchWins: finiteOrZero(hl?.clutchWins),
        evolutionsForged: Math.max(
          finiteOrZero(hl?.evolutionsForged),
          isLocal ? finiteOrZero(run.stats.evolutionsForged) : readStatNum(buildStats, 'evolutionsForged'),
        ),
        topWeaponName:
          hl?.topWeaponName ||
          topSource?.name ||
          (isLocal ? topWeaponNameFromRun(run) : undefined) ||
          fighter,
        elapsedMs: finiteOrZero(hl?.elapsedMs ?? breakdown?.durationMs),
        peakDpm: isLocal ? finiteOrZero(run.stats.peakDpm) : readStatNum(buildStats, 'peakDpm'),
        hasMistakeTelemetry: Boolean(hl !== undefined),
      });
    });
  } else {
    const fighter = migrateCharacterName(run.fighter);
    const hl = toCoopHighlightStats(highlights, run);
    const sourceEntries = Object.values(run.stats.sourceDamage ?? {});
    const peakSourceEntry = [...sourceEntries].sort((a, b) => b.biggestHit - a.biggestHit)[0];
    const biggestHitSource =
      highlights?.biggestHitSource ||
      peakSourceEntry?.name ||
      hl.topWeaponName ||
      'Power Set';

    const weapons = resolveMemberWeapons({
      fighter,
      weaponIds: run.weapons,
      weaponLevels: run.weaponLevels,
      weaponStarforge: run.weaponStarforge,
      equippedEvolutions: run.equippedEvolutions,
      awakenedEvoIds: run.awakenedEvoIds,
    });

    rawMembers.push({
      id: 'local',
      playerName: localPlayerName?.trim() || fighter,
      fighter,
      color: CREW_PALETTE[0],
      isLocal: true,
      ...(localWardrobe ? { wardrobe: localWardrobe } : {}),
      weapons,
      totalDamage: Math.max(0, Math.round(finiteOrZero(run.stats.totalDamage))),
      damageSharePct: 100,
      sets: Math.max(0, Math.round(finiteOrZero(run.stats.totalSets))),
      biggestHit: Math.max(0, Math.round(finiteOrZero(hl.biggestHit))),
      biggestHitSource,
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

  // Compute crew totals & normalized damage shares (summing cleanly to ~100%)
  const totalCrewDamage = rawMembers.reduce((sum, m) => sum + m.totalDamage, 0);
  const totalCrewSets = rawMembers.reduce((sum, m) => sum + m.sets, 0);
  const equalShare = rawMembers.length > 0 ? Math.round(100 / rawMembers.length) : 100;
  for (const m of rawMembers) {
    m.damageSharePct =
      totalCrewDamage > 0 ? Math.round((m.totalDamage / totalCrewDamage) * 100) : equalShare;
  }

  // Assign unique badass Sandbox-VR titles & personalized compliments (ZERO duplicates across 2-8P!)
  const assignedTitles = assignUniqueTitles(rawMembers);

  const crewRecaps: SummitCrewMemberRecap[] = rawMembers.map((m, idx) => {
    const arch = assignedTitles[idx];
    const gh = arch.greatestHit(m);
    return {
      id: m.id,
      playerName: m.playerName,
      fighter: m.fighter,
      color: m.color,
      isLocal: m.isLocal,
      ...(m.wardrobe ? { wardrobe: m.wardrobe } : {}),
      title: arch.title,
      titleBadgeIcon: arch.badgeIcon,
      subtitle: arch.subtitle(m),
      compliment: arch.compliment(m),
      greatestHitLabel: gh.label,
      greatestHitValue: gh.value,
      greatestHitDetail: gh.detail,
      keyStats: buildKeyStatsForMember(m, isCoop),
      weapons: m.weapons,
      totalDamage: m.totalDamage,
      damageSharePct: m.damageSharePct,
      sets: m.sets,
      suggestedEmoteId: arch.emoteId,
      suggestedEmotion: arch.emotion,
    };
  });

  // Keep natural party order with local hero first (never ranking one hero as a single "winner")
  const localIdx = crewRecaps.findIndex(m => m.isLocal);
  if (localIdx > 0) {
    const [localMember] = crewRecaps.splice(localIdx, 1);
    crewRecaps.unshift(localMember);
  }

  const ensembleWeapons = buildEnsembleWeapons(crewRecaps);

  const recapsById = new Map(crewRecaps.map(c => [c.id, c]));
  const orderedMembersForTimeline = crewRecaps
    .map(c => rawMembers.find(m => m.id === c.id)!)
    .filter(Boolean);

  const greatestHitsTimeline = buildGreatestHitsTimeline(
    orderedMembersForTimeline,
    recapsById,
    highlights,
    run,
    isCoop,
  );

  const totalElapsedMs =
    highlights && highlights.floors.length > 0
      ? highlights.floors.reduce((sum, f) => sum + Math.max(0, f.elapsedMs), 0)
      : Math.max(...rawMembers.map(m => m.elapsedMs), 0);
  const totalDurationLabel = fmtDurationLabel(totalElapsedMs, floorsCleared);

  const leadFighter = crewRecaps[0]?.fighter ?? migrateCharacterName(run.fighter);

  const headline = won
    ? isCoop
      ? 'SUMMIT CONQUERED!'
      : 'SUMMIT CHAMPION!'
    : isCoop
      ? `CREW FELL ON FLOOR ${run.floor}`
      : `CLIMB ENDED · FLOOR ${run.floor}`;

  const subheadline = won
    ? isCoop
      ? `${crewRecaps.length}-Player Crew · ${formatBigNumber(totalCrewDamage)} Total Damage · Ascent ${run.ascension}`
      : `${leadFighter} · ${formatBigNumber(totalCrewDamage)} Total Damage · Ascent ${run.ascension}`
    : run.defeatedBy
      ? `Stopped by ${run.defeatedBy} · ${floorsCleared} Floors Cleared`
      : `${floorsCleared} Floors Cleared · ${formatBigNumber(totalCrewDamage)} Damage Dealt`;

  const crewTagline = isCoop
    ? `${crewRecaps.length} heroes · ${formatBigNumber(totalCrewDamage)} combined damage · ${totalCrewSets} Sets`
    : `${leadFighter} · ${formatBigNumber(totalCrewDamage)} total damage · ${totalCrewSets} Sets`;

  return {
    won,
    isCoop,
    seed: seedStr,
    ascent: run.ascension,
    floorsCleared,
    totalFloors,
    totalCrewDamage,
    totalCrewSets,
    totalDurationLabel,
    headline,
    subheadline,
    crewTagline,
    ensembleWeapons,
    crew: crewRecaps,
    greatestHitsTimeline,
  };
}
