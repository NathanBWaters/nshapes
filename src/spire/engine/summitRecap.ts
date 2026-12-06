/**
 * Starfall Summit — Pure Recap, Sandbox-VR MVP Titles, Greatest Hits Timeline
 * & Group Photo Studio Catalog Engine.
 *
 * Zero React Native / UI / engine-reducer dependencies: reads existing `RunState`,
 * `SpireRun`, `CoopDamageComparison`, `CoopPlayerDamageBreakdown`, and `CoopPlayerInfo`
 * without touching any balance-era watched combat engine files.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import type { RunState } from '@/adventure/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import type {
  CoopPlayerDamageBreakdown,
  CoopPlayerHighlightStats,
  CoopPlayerInfo,
} from '@/coop/protocol';
import type { RigEmotionId, WardrobeLoadout } from '@/rig/types';
import { formatBigNumber } from '@/utils/bigNumber';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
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

export interface SummitCrewMemberRecap {
  id: string;
  playerName: string;
  fighter: FighterName;
  color: string;
  isLocal: boolean;
  isMvp: boolean;
  wardrobe?: WardrobeLoadout;
  title: string;
  titleBadgeIcon: IconName;
  subtitle: string;
  greatestHitLabel: string;
  greatestHitValue: string;
  greatestHitDetail: string;
  keyStats: { label: string; value: string; accent?: string }[];
  totalDamage: number;
  damageSharePct: number;
  sets: number;
  suggestedEmoteId: EmoteId;
  suggestedEmotion: RigEmotionId;
  mvpScore: number;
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
  mvpId: string;
  mvpReason: string;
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
    description: 'Effortless shades-on MVP swagger.',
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
    description: 'MVP flexes while the whole crew celebrates the Summit.',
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

const CREW_PALETTE = ['#F5B800', '#16AA98', '#EC4899', '#8B5CF6'] as const;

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
// Badass Sandbox-VR Title System (Guaranteed Unique Across 2–4P Crew)
// ---------------------------------------------------------------------------

interface MemberSignals {
  id: string;
  playerName: string;
  fighter: FighterName;
  color: string;
  isLocal: boolean;
  wardrobe?: WardrobeLoadout;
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
        ? `Carried ${m.damageSharePct}% of total crew damage`
        : `Unleashed ${formatBigNumber(m.totalDamage)} total summit damage`,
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
    greatestHit: m => ({
      label: 'PEAK STRIKE',
      value: formatBigNumber(Math.max(m.biggestHit, m.totalDamage)),
      detail: m.topWeaponName ? `Armed with ${m.topWeaponName}` : 'Clutch team contributor',
    }),
  },
];

/**
 * Exact maximum-weight unique assignment of distinct `TitleArchetype`s to a 1–4P crew.
 * Guarantees ZERO duplicate titles across any crew size up to `TITLE_ARCHETYPES.length`.
 */
function assignUniqueTitles(crew: readonly MemberSignals[]): TitleArchetype[] {
  const n = crew.length;
  if (n === 0) return [];
  const scoreMatrix: number[][] = crew.map(member =>
    TITLE_ARCHETYPES.map(arch => arch.score(member, crew)),
  );

  // For each member, keep top candidate indices sorted by score descending (enough to guarantee disjoint picks)
  const topK = Math.min(TITLE_ARCHETYPES.length, Math.max(n + 2, 6));
  const candidatesPerMember = scoreMatrix.map(row =>
    row
      .map((val, idx) => ({ idx, val }))
      .sort((a, b) => b.val - a.val || a.idx - b.idx)
      .slice(0, topK),
  );

  let bestSum = -Infinity;
  let bestAssignment: number[] = [];
  const used = new Set<number>();
  const current: number[] = new Array(n).fill(0);

  const dfs = (memberIdx: number, acc: number) => {
    if (memberIdx === n) {
      if (acc > bestSum) {
        bestSum = acc;
        bestAssignment = [...current];
      }
      return;
    }
    for (const cand of candidatesPerMember[memberIdx]) {
      if (used.has(cand.idx)) continue;
      used.add(cand.idx);
      current[memberIdx] = cand.idx;
      dfs(memberIdx + 1, acc + cand.val);
      used.delete(cand.idx);
    }
  };

  dfs(0, 0);

  // Guaranteed defensive fallback if crew > topK (impossible for 1-4P, safe for any size)
  if (bestAssignment.length !== n) {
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

  return bestAssignment.map(idx => TITLE_ARCHETYPES[idx]);
}

function computeMvpScore(m: MemberSignals, crew: readonly MemberSignals[]): number {
  const maxDmg = Math.max(1, maxAcross(crew, c => c.totalDamage));
  const maxHit = Math.max(1, maxAcross(crew, c => c.biggestHit));
  const maxSets = Math.max(1, maxAcross(crew, c => c.sets));

  const dmgComponent = (m.totalDamage / maxDmg) * 45 + m.damageSharePct * 0.25;
  const hitComponent = (m.biggestHit / maxHit) * 18;
  const setComponent = (m.sets / maxSets) * 12;
  const parryComponent = Math.min(12, m.parries * 1.5 + m.perfectParries * 2.5);
  const comboComponent = Math.min(8, Math.max(m.maxCombo, m.maxCleanStreak) * 0.6);
  const evoComponent = Math.min(8, m.evolutionsForged * 1.5);
  const clutchComponent = Math.min(10, m.clutchWins * 5 + m.heals * 1);
  const speedComponent =
    m.fastestSetMs !== undefined && m.fastestSetMs > 0
      ? Math.max(0, Math.min(8, (4000 - m.fastestSetMs) / 400))
      : 0;
  const cleanBonus = m.hasMistakeTelemetry && m.mistakes === 0 && m.sets >= 4 ? 5 : 0;

  return Math.round(
    (dmgComponent +
      hitComponent +
      setComponent +
      parryComponent +
      comboComponent +
      evoComponent +
      clutchComponent +
      speedComponent +
      cleanBonus) *
      10,
  ) / 10;
}

function buildKeyStatsForMember(m: MemberSignals, isCoop: boolean): { label: string; value: string; accent?: string }[] {
  const stats: { label: string; value: string; accent?: string }[] = [
    {
      label: isCoop ? 'DAMAGE' : 'TOTAL DMG',
      value: isCoop ? `${formatBigNumber(m.totalDamage)} (${m.damageSharePct}%)` : formatBigNumber(m.totalDamage),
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

function buildMvpReason(mvp: MemberSignals, title: TitleArchetype, isCoop: boolean): string {
  if (isCoop) {
    if (mvp.damageSharePct >= 45 && mvp.biggestHit >= 100) {
      return `Carried ${mvp.damageSharePct}% of crew damage with a ${formatBigNumber(mvp.biggestHit)} peak strike`;
    }
    if (mvp.parries >= 3 && mvp.perfectParries >= 1) {
      return `${formatBigNumber(mvp.totalDamage)} damage & ${mvp.parries} Parries (${mvp.perfectParries} Perfect) led the squad`;
    }
    if (mvp.fastestSetMs !== undefined && mvp.fastestSetMs <= 2200) {
      return `Blistering ${fmtSpeedMs(mvp.fastestSetMs)} fastest Set with ${formatBigNumber(mvp.totalDamage)} total damage`;
    }
    return `${title.subtitle(mvp)} (${formatBigNumber(mvp.totalDamage)} total damage)`;
  }

  if (mvp.biggestHit >= 150) {
    return `${title.subtitle(mvp)} — peak hit ${formatBigNumber(mvp.biggestHit)} via ${mvp.biggestHitSource}`;
  }
  return title.subtitle(mvp);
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

  return moments.slice(0, 4);
}

// ---------------------------------------------------------------------------
// Main Entrypoint: buildSummitRecap
// ---------------------------------------------------------------------------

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

  // Build normalized MemberSignals for Solo or 2–4P Co-Op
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
          comp?.totalDamage ??
            (isLocal ? run.stats.totalDamage : 0) ??
            breakdown?.totalDamage ??
            readStatNum(buildStats, 'totalDamage'),
        ),
      );
      const sets = Math.max(
        0,
        Math.round(
          comp?.sets ??
            (isLocal ? run.stats.totalSets : 0) ??
            readStatNum(buildStats, 'totalSets'),
        ),
      );
      const biggestHit = Math.max(
        0,
        Math.round(
          Math.max(
            hl?.biggestHit ?? 0,
            peakHitSourceObj?.biggestHit ?? 0,
            isLocal ? run.stats.biggestHit : readStatNum(buildStats, 'biggestHit'),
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

      rawMembers.push({
        id: pid,
        playerName,
        fighter,
        color,
        isLocal,
        ...(wardrobe ? { wardrobe } : {}),
        totalDamage,
        damageSharePct: 0,
        sets,
        biggestHit,
        biggestHitSource,
        biggestHitFloor: isLocal ? (highlights?.biggestHitFloor ?? 0) : 0,
        biggestHitEnemy: isLocal ? (highlights?.biggestHitEnemy ?? '') : '',
        fastestSetMs: hl?.fastestSetMs,
        fastestSetFloor: isLocal ? highlights?.fastestSetFloor : undefined,
        maxCombo: hl?.maxCombo ?? info?.combo ?? 0,
        maxCleanStreak: hl?.maxCleanStreak ?? 0,
        parries: Math.max(hl?.parries ?? 0, isLocal ? run.stats.parries : readStatNum(buildStats, 'parries')),
        perfectParries: Math.max(
          hl?.perfectParries ?? 0,
          isLocal ? run.stats.perfectParries : readStatNum(buildStats, 'perfectParries'),
        ),
        heals: hl?.heals ?? 0,
        shields: hl?.shields ?? 0,
        rainbows: hl?.rainbows ?? 0,
        overkillDamage: hl?.overkillDamage ?? 0,
        mistakes: hl?.mistakes ?? 0,
        clutchWins: hl?.clutchWins ?? 0,
        evolutionsForged: Math.max(
          hl?.evolutionsForged ?? 0,
          isLocal ? run.stats.evolutionsForged : readStatNum(buildStats, 'evolutionsForged'),
        ),
        topWeaponName:
          hl?.topWeaponName ||
          topSource?.name ||
          (isLocal ? topWeaponNameFromRun(run) : undefined) ||
          fighter,
        elapsedMs: hl?.elapsedMs ?? breakdown?.durationMs ?? 0,
        peakDpm: isLocal ? run.stats.peakDpm : readStatNum(buildStats, 'peakDpm'),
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

    rawMembers.push({
      id: 'local',
      playerName: localPlayerName?.trim() || fighter,
      fighter,
      color: CREW_PALETTE[0],
      isLocal: true,
      ...(localWardrobe ? { wardrobe: localWardrobe } : {}),
      totalDamage: Math.max(0, Math.round(run.stats.totalDamage)),
      damageSharePct: 100,
      sets: Math.max(0, Math.round(run.stats.totalSets)),
      biggestHit: Math.max(0, Math.round(hl.biggestHit)),
      biggestHitSource,
      biggestHitFloor: highlights?.biggestHitFloor ?? 0,
      biggestHitEnemy: highlights?.biggestHitEnemy ?? '',
      fastestSetMs: hl.fastestSetMs,
      fastestSetFloor: highlights?.fastestSetFloor,
      maxCombo: hl.maxCombo,
      maxCleanStreak: hl.maxCleanStreak,
      parries: hl.parries,
      perfectParries: hl.perfectParries,
      heals: hl.heals,
      shields: hl.shields,
      rainbows: hl.rainbows,
      overkillDamage: hl.overkillDamage,
      mistakes: hl.mistakes,
      clutchWins: hl.clutchWins,
      evolutionsForged: hl.evolutionsForged,
      topWeaponName: hl.topWeaponName || fighter,
      elapsedMs: hl.elapsedMs ?? 0,
      peakDpm: run.stats.peakDpm,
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

  // Assign unique badass Sandbox-VR titles (ZERO duplicates across 2-4P!)
  const assignedTitles = assignUniqueTitles(rawMembers);

  // Score MVP across crew
  const scores = rawMembers.map(m => computeMvpScore(m, rawMembers));
  let mvpIdx = 0;
  for (let i = 1; i < scores.length; i++) {
    if (
      scores[i] > scores[mvpIdx] ||
      (scores[i] === scores[mvpIdx] && rawMembers[i].totalDamage > rawMembers[mvpIdx].totalDamage)
    ) {
      mvpIdx = i;
    }
  }
  const mvpMember = rawMembers[mvpIdx];
  const mvpTitle = assignedTitles[mvpIdx];
  const mvpId = mvpMember.id;
  const mvpReason = buildMvpReason(mvpMember, mvpTitle, isCoop);

  const crewRecaps: SummitCrewMemberRecap[] = rawMembers.map((m, idx) => {
    const arch = assignedTitles[idx];
    const gh = arch.greatestHit(m);
    const isMvp = idx === mvpIdx;
    return {
      id: m.id,
      playerName: m.playerName,
      fighter: m.fighter,
      color: m.color,
      isLocal: m.isLocal,
      isMvp,
      ...(m.wardrobe ? { wardrobe: m.wardrobe } : {}),
      title: arch.title,
      titleBadgeIcon: arch.badgeIcon,
      subtitle: arch.subtitle(m),
      greatestHitLabel: gh.label,
      greatestHitValue: gh.value,
      greatestHitDetail: gh.detail,
      keyStats: buildKeyStatsForMember(m, isCoop),
      totalDamage: m.totalDamage,
      damageSharePct: m.damageSharePct,
      sets: m.sets,
      suggestedEmoteId: isMvp && won ? 'victory_boogie' : arch.emoteId,
      suggestedEmotion: isMvp && won ? 'victory_proud' : arch.emotion,
      mvpScore: scores[idx],
    };
  });

  // Sort crew so MVP leads the spotlight, followed by highest damage
  crewRecaps.sort((a, b) => {
    if (a.isMvp !== b.isMvp) return a.isMvp ? -1 : 1;
    if (b.totalDamage !== a.totalDamage) return b.totalDamage - a.totalDamage;
    return b.mvpScore - a.mvpScore;
  });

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
      : `${mvpMember.fighter} · ${formatBigNumber(totalCrewDamage)} Total Damage · Ascent ${run.ascension}`
    : run.defeatedBy
      ? `Stopped by ${run.defeatedBy} · ${floorsCleared} Floors Cleared`
      : `${floorsCleared} Floors Cleared · ${formatBigNumber(totalCrewDamage)} Damage Dealt`;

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
    mvpId,
    mvpReason,
    crew: crewRecaps,
    greatestHitsTimeline,
  };
}
