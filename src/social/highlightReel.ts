/**
 * Highlight Reel Curation Engine (`highlightReel.ts`).
 *
 * Selects the **Top 5 coolest / highest-impact matches** (in chronological order
 * so you watch the build ramp up and enemy HP melt) PLUS the **Final Clincher**
 * match (knockout blow / closing Set), paired with the run's real `DamageStory`
 * (for the animated cumulative damage graph & weapon breakdown) and real fight
 * metadata — driving the 100% shared-React `HighlightReelModal` player & recorder.
 */
import type { CharacterName, Weapon } from '@/types';
import type { IconName } from '@/components/Icon';
import type { WardrobeLoadout } from '@/rig/types';
import type { WeaponBuilds } from '@/adventure/data/weaponStats';
import {
  buildDamageStory,
  type DamageStory,
} from '@/adventure/engine/damageStory';
import {
  buildReplayTimeline,
  extractFrozenWardrobe,
  parseSocialReplayBundle,
  replayMoveSnapshots,
  synthesizeHighlightSnapshot,
  type FightRecording,
  type MoveSnapshot,
} from '@/adventure/engine/replay';
import { extractReplaySaveSnapshot } from './pace';
import { fightReplayOf } from '@/adventure/history';
import type { AdventureSave, FightLogEntry, LevelDef, RunState } from '@/adventure/types';
import { formatBattleTitle } from '@/adventure/battleLabels';
import { safeDisplayNameForViewer } from './moderation';
import type {
  SocialBuildSnapshot,
  SocialReplayBundle,
  SocialReplayResponse,
  SocialRunStats,
} from './protocol';

export type HighlightRole = 'top_cool' | 'peak_hit' | 'clincher';
export type HighlightMarkerKind = 'peak' | 'evo' | 'clincher' | 'combo';

export interface HighlightMarker {
  moveIndex: number;
  badge: string;
  kind: HighlightMarkerKind;
  damage: number;
  atMs?: number;
}

export interface SelectedHighlight {
  /** 0-based index into `run.log` */
  moveIndex: number;
  role: HighlightRole;
  /** Short comic-ink badge (e.g. "PEAK HIT", "EVOLUTION", "CLUTCH PARRY", "KNOCKOUT BLOW") */
  badge: string;
  /** Coolness score used for deterministic ranking */
  coolness: number;
  damage: number;
  /** Playback speed multiplier (`0.65` slower for dramatic clincher, `0.9` crisp for chain hits) */
  speed: number;
  /** Beat hold duration in ms for this clip */
  holdMs: number;
}

export interface HighlightReelClip extends SelectedHighlight {
  clipNumber: number;
  totalClips: number;
  snapshot: MoveSnapshot;
}

/** Authentic pre-roll before Card 1 is tapped so viewers take in the live board & timer. */
export const CLIP_PRE_ROLL_MS = 500;
/** Exact 3-card pop hold matching `CARD_MOTION.confirmMs` so the completed Set shines together before launch. */
export const CLIP_CONFIRM_HOLD_MS = 80;
/** Cap any single inter-card gap so long mid-pick pauses never stall a highlight clip. */
export const CLIP_MAX_INTER_PICK_MS = 1400;
/** Cap total Card 1 → Card 3 span so a 6-clip highlight reel stays snappy and watchable. */
export const CLIP_MAX_PICK_SPAN_MS = 2200;

export interface ClipPickSchedule {
  /** Pre-roll hold before Card 1 is tapped (`500 ms`). */
  preRollMs: number;
  /** Exact timestamps (ms from clip start) when Card 1, Card 2, and Card 3 are tapped. */
  tapTimesMs: readonly number[];
  /** Exact timestamp (ms from clip start) when the completed 3-card Set commits (`tapTimesMs[last] + 80 ms`). */
  commitAtMs: number;
  /** Total clip duration (ms): pre-roll + authentic card selection + full post-match cascade & refill. */
  totalHoldMs: number;
  /** True when `tapTimesMs` came from real recorded player tap timestamps (`snapshot.pickOffsetsMs`). */
  isRecordedTiming: boolean;
}

const clampMs = (n: number, lo: number, hi: number): number =>
  Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : lo;

/**
 * Compute the canonical 1-2-3 card selection schedule + 500 ms pre-roll for any highlight clip.
 * Shared verbatim by BOTH the 60 FPS server/Mac renderer (`/clip-render` → `AdventureRun`)
 * AND the in-app `ReplayTheaterModal` preview so timing matches 1:1 everywhere.
 */
export function resolveClipPickSchedule(
  clip: Pick<HighlightReelClip, 'role' | 'holdMs' | 'snapshot'>,
  slotCount = 3,
): ClipPickSchedule {
  const preRollMs = CLIP_PRE_ROLL_MS;
  const count = Number.isFinite(slotCount) ? Math.max(0, Math.min(3, Math.round(slotCount))) : 3;
  const recorded = clip.snapshot.pickOffsetsMs;

  let tapTimesMs: number[] = [];
  let isRecordedTiming = false;

  if (count > 0) {
    const neededRecorded = Math.max(2, Math.min(3, count));
    const hasFiniteRecorded =
      Array.isArray(recorded) &&
      recorded.length >= 2 &&
      recorded.slice(0, Math.min(recorded.length, neededRecorded)).every(v => typeof v === 'number' && Number.isFinite(v));
    if (hasFiniteRecorded) {
      isRecordedTiming = true;
      let g1 = clampMs((recorded[1] ?? 0) - (recorded[0] ?? 0), 55, CLIP_MAX_INTER_PICK_MS);
      let g2 =
        count >= 3
          ? clampMs((recorded[2] ?? recorded[1] ?? 0) - (recorded[1] ?? 0), 55, CLIP_MAX_INTER_PICK_MS)
          : 0;
      const totalSpan = g1 + g2;
      if (totalSpan > CLIP_MAX_PICK_SPAN_MS && totalSpan > 0) {
        const scale = CLIP_MAX_PICK_SPAN_MS / totalSpan;
        g1 = Math.max(55, Math.round(g1 * scale));
        g2 = count >= 3 ? Math.max(55, Math.round(g2 * scale)) : 0;
      }
      if (count === 1) tapTimesMs = [preRollMs];
      else if (count === 2) tapTimesMs = [preRollMs, preRollMs + g1];
      else tapTimesMs = [preRollMs, preRollMs + g1, preRollMs + g1 + g2];
    } else {
      // Legacy recordings without per-card timestamps: match the player's actual move pace
      const rawGap = clip.snapshot.moveGapMs;
      const gap = typeof rawGap === 'number' && Number.isFinite(rawGap) ? rawGap : 2000;
      const [g1, g2] =
        gap <= 1400 ? [155, 165] : gap <= 2800 ? [210, 230] : [280, 320];
      if (count === 1) tapTimesMs = [preRollMs];
      else if (count === 2) tapTimesMs = [preRollMs, preRollMs + g1];
      else tapTimesMs = [preRollMs, preRollMs + g1, preRollMs + g1 + g2];
    }
  }

  const lastTapMs = tapTimesMs.length > 0 ? tapTimesMs[tapTimesMs.length - 1] : preRollMs;
  const commitAtMs = lastTapMs + (tapTimesMs.length > 0 ? CLIP_CONFIRM_HOLD_MS : 0);
  const safeHoldMs = Number.isFinite(clip.holdMs) ? Math.max(0, Math.round(clip.holdMs)) : 1450;
  const postMatchHoldMs =
    clip.role === 'clincher'
      ? Math.max(1750, safeHoldMs)
      : Math.max(1300, safeHoldMs - 150);

  return {
    preRollMs,
    tapTimesMs,
    commitAtMs,
    totalHoldMs: commitAtMs + postMatchHoldMs,
    isRecordedTiming,
  };
}

export interface HighlightReelPlan {
  displayName: string;
  mode: 'adventure' | 'summit';
  replayId?: string | null;
  bannerText: string;
  title: string;
  subtitle: string;
  fighter: CharacterName;
  foeName: string;
  foeIcon: IconName;
  foeTier: 1 | 2 | 3 | 4;
  biomeId?: LevelDef['biome'];
  won: boolean;
  stars: number;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  weaponBuilds?: WeaponBuilds;
  equippedEvolutions?: Record<string, string>;
  unlockedEvolutionIds?: readonly string[];
  allEvolutionsUnlocked?: boolean;
  clips: HighlightReelClip[];
  /** Clickable timeline markers (Peak / Evo / Clincher / Combo) for unified Full-Fight scrubbers. */
  markers: HighlightMarker[];
  damageStory: DamageStory | null;
  /** Optional frozen wardrobe loadout captured with this run (`null` = explicit bare rig; `undefined` = local). */
  loadout?: WardrobeLoadout | null;
  /** Portable deterministic replay bundle for Cloudflare / Mac 60 FPS MP4 clip rendering. */
  replayBundle?: SocialReplayBundle;
}

const HIGHLIGHT_CASCADE_TYPES = new Set([
  'blast',
  'laser',
  'ricochet',
  'board_wipe',
  'links_snapped',
  'link_burst',
  'echo',
  'pinata_break',
  'hot_streak_hit',
  'grudge_release',
]);

/**
 * Score how visually & mechanically exciting a single logged Set match is:
 * high damage leads, boosted by Evolution awakenings, Counter-Parries (including
 * Perfect Parries), Shading Surges, Rainbow Sets, deep triggered weapon cascades
 * (including Link Bursts & Echoes), and combos.
 */
export function scoreMatchCoolness(entry: FightLogEntry): {
  score: number;
  hasEvo: boolean;
  hasParry: boolean;
  hasPerfectParry: boolean;
  hasSurge: boolean;
  hasRainbow: boolean;
  cascadeCount: number;
} {
  const dmg = Number.isFinite(entry.damage) ? Math.max(0, entry.damage) : 0;
  const setDmg = Number.isFinite(entry.setDamage) ? Math.max(0, entry.setDamage) : 0;
  const triggeredDmg = Math.max(0, dmg - setDmg);
  const lines = Array.isArray(entry.lines) ? entry.lines : [];
  const hasEvo = lines.some(l => l.type === 'evolution_start');
  const hasPerfectParry = lines.some(l => l.type === 'perfect_parry');
  const hasParry = hasPerfectParry || lines.some(l => l.type === 'parry');
  const surgeMult = entry.set?.surgeMultiplier;
  const hasSurge = typeof surgeMult === 'number' && Number.isFinite(surgeMult) && surgeMult > 1;
  const hasRainbow = Boolean(entry.set?.rainbow);
  const cascadeCount = lines.filter(
    l =>
      HIGHLIGHT_CASCADE_TYPES.has(l.type) &&
      ((typeof l.amount === 'number' && Number.isFinite(l.amount) && l.amount > 0) ||
        l.type === 'link_burst' ||
        l.type === 'echo'),
  ).length;
  const rawCombo = entry.set?.combo;
  const combo = typeof rawCombo === 'number' && Number.isFinite(rawCombo) ? Math.max(0, rawCombo) : 0;

  let mult = 1;
  if (hasEvo) mult += 0.45;
  if (hasPerfectParry) mult += 0.48;
  else if (hasParry) mult += 0.35;
  if (hasSurge) mult += 0.25;
  if (hasRainbow) mult += 0.18;
  if (cascadeCount >= 2) mult += Math.min(0.35, cascadeCount * 0.1);
  if (combo >= 3) mult += Math.min(0.2, (combo - 2) * 0.05);

  const triggeredRatioBoost = dmg > 0 ? Math.min(0.25, (triggeredDmg / dmg) * 0.3) : 0;
  const score = Math.round(
    dmg * (mult + triggeredRatioBoost) +
      (hasEvo ? 25 : 0) +
      (hasPerfectParry ? 28 : hasParry ? 18 : 0),
  );
  return { score, hasEvo, hasParry, hasPerfectParry, hasSurge, hasRainbow, cascadeCount };
}

/**
 * Curate up to `maxTopMatches` (default 5) coolest/highest-impact Set matches
 * in chronological order PLUS the Final Clincher match at the end (up to 6 clips).
 */
export function selectHighlightMoments(
  log: readonly FightLogEntry[],
  options: { maxTopMatches?: number } = {},
): SelectedHighlight[] {
  const maxTopMatches =
    typeof options.maxTopMatches === 'number' && Number.isFinite(options.maxTopMatches)
      ? Math.max(1, Math.floor(options.maxTopMatches))
      : 5;

  const candidates = log
    .map((entry, moveIndex) => ({ entry, moveIndex }))
    .filter(({ entry }) => entry.kind === 'set' && Number.isFinite(entry.damage) && entry.damage > 0);

  if (candidates.length === 0) return [];

  // Identify the fight's final wave so an earlier-wave KO on a multi-wave defeat
  // is never promoted out of chronological order or falsely badged "KNOCKOUT BLOW".
  let finalWave = 0;
  for (const entry of log) {
    const w = typeof entry.wave === 'number' && Number.isFinite(entry.wave) ? entry.wave : 0;
    if (w > finalWave) finalWave = w;
  }

  // The Final Clincher is always the final Set match so the highlight reel stays
  // strictly chronological (`moveIndex` strictly increasing).
  const clincher = candidates[candidates.length - 1];
  const clincherWave =
    typeof clincher.entry.wave === 'number' && Number.isFinite(clincher.entry.wave) ? clincher.entry.wave : 0;
  const hasLaterLivingFoe = log
    .slice(clincher.moveIndex + 1)
    .some(e => Number.isFinite(e.foeHp) && e.foeHp > 0);
  const clincherIsKo =
    Number.isFinite(clincher.entry.foeHp) &&
    clincher.entry.foeHp <= 0 &&
    clincherWave >= finalWave &&
    !hasLaterLivingFoe;

  // Find the overall highest single-Set damage match (for "PEAK HIT" crown)
  let peakMoveIndex = candidates[0].moveIndex;
  let peakDamage = -1;
  for (const c of candidates) {
    if (c.entry.damage > peakDamage) {
      peakDamage = c.entry.damage;
      peakMoveIndex = c.moveIndex;
    }
  }

  // Rank all non-clincher Set matches by coolness + damage, take top N, then sort chronologically
  const nonClincherRanked = candidates
    .filter(c => c.moveIndex !== clincher.moveIndex)
    .map(c => ({
      ...c,
      meta: scoreMatchCoolness(c.entry),
    }))
    .sort((a, b) => {
      // Guarantee the absolute peak-damage hit always makes the reel
      if (a.moveIndex === peakMoveIndex && b.moveIndex !== peakMoveIndex) return -1;
      if (b.moveIndex === peakMoveIndex && a.moveIndex !== peakMoveIndex) return 1;
      return b.meta.score - a.meta.score || b.entry.damage - a.entry.damage || a.moveIndex - b.moveIndex;
    })
    .slice(0, maxTopMatches)
    .sort((a, b) => a.moveIndex - b.moveIndex);

  const labelFor = (
    c: { entry: FightLogEntry; moveIndex: number; meta: ReturnType<typeof scoreMatchCoolness> },
    isPeak: boolean,
  ): { role: HighlightRole; badge: string; speed: number; holdMs: number } => {
    if (isPeak) {
      return { role: 'peak_hit', badge: 'PEAK HIT', speed: 0.72, holdMs: 1650 };
    }
    if (c.meta.hasEvo) {
      return { role: 'top_cool', badge: 'EVOLUTION', speed: 0.82, holdMs: 1500 };
    }
    if (c.meta.hasPerfectParry) {
      return { role: 'top_cool', badge: 'PERFECT PARRY', speed: 0.78, holdMs: 1520 };
    }
    if (c.meta.hasParry) {
      return { role: 'top_cool', badge: 'CLUTCH PARRY', speed: 0.82, holdMs: 1450 };
    }
    if (c.meta.hasSurge) {
      return { role: 'top_cool', badge: 'SHADING SURGE', speed: 0.85, holdMs: 1450 };
    }
    if (c.meta.cascadeCount >= 2) {
      return { role: 'top_cool', badge: 'MEGA CASCADE', speed: 0.85, holdMs: 1450 };
    }
    if (c.meta.hasRainbow) {
      return { role: 'top_cool', badge: 'RAINBOW SET', speed: 0.88, holdMs: 1380 };
    }
    return { role: 'top_cool', badge: 'BIG HIT', speed: 0.9, holdMs: 1350 };
  };

  const out: SelectedHighlight[] = nonClincherRanked.map(c => {
    const isPeak = c.moveIndex === peakMoveIndex;
    const styled = labelFor(c, isPeak);
    return {
      moveIndex: c.moveIndex,
      role: styled.role,
      badge: styled.badge,
      coolness: c.meta.score,
      damage: c.entry.damage,
      speed: styled.speed,
      holdMs: styled.holdMs,
    };
  });

  // Append the Final Clincher as the climactic closing gameplay beat
  const clincherMeta = scoreMatchCoolness(clincher.entry);
  out.push({
    moveIndex: clincher.moveIndex,
    role: 'clincher',
    badge: clincherIsKo
      ? clincher.moveIndex === peakMoveIndex
        ? 'PEAK KO FINISHER'
        : 'KNOCKOUT BLOW'
      : 'FINAL CLINCHER',
    coolness: clincherMeta.score,
    damage: clincher.entry.damage,
    speed: 0.65,
    holdMs: 1850,
  });

  return out;
}

function markerKindOfHighlight(h: SelectedHighlight, entry?: FightLogEntry): HighlightMarkerKind {
  if (h.role === 'clincher') return 'clincher';
  if (h.role === 'peak_hit') return 'peak';
  if (h.badge === 'EVOLUTION' || entry?.lines.some(l => l.type === 'evolution_start')) return 'evo';
  return 'combo';
}

/**
 * Derive clickable timeline scrubber markers (`Peak`, `Evo`, `Clincher`, `Combo`)
 * from a fight log using the exact same curation logic as the Highlight Reel.
 */
export function extractHighlightMarkers(
  log: readonly FightLogEntry[],
  options: { maxTopMatches?: number } = {},
): HighlightMarker[] {
  const selected = selectHighlightMoments(log, options);
  return selected.map(h => {
    const entry = log[h.moveIndex];
    return {
      moveIndex: h.moveIndex,
      badge: h.badge,
      kind: markerKindOfHighlight(h, entry),
      damage: h.damage,
      ...(entry ? { atMs: entry.t } : {}),
    };
  });
}

export interface BuildFightHighlightReelInput {
  displayName: string;
  mode: 'adventure' | 'summit';
  level?: LevelDef | null;
  run?: RunState | null;
  /** Pre-fight AdventureSave snapshot for bit-for-bit deterministic board replay */
  startSave?: AdventureSave | null;
  recording?: FightRecording | null;
  /** Optional precomputed snapshots from single-pass `buildReplayTimeline` (skips replaying twice). */
  precomputedSnapshots?: Map<number, MoveSnapshot> | null;
  /** Optional frozen cosmetic loadout captured with this run (`null` = explicit bare rig). */
  loadout?: WardrobeLoadout | null;
  replayId?: string | null;
  stars: number;
  won: boolean;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  /** Optional custom banner text (e.g. "ASCENSION 3 CLEARED!") */
  bannerText?: string;
  /** Optional custom DamageStory (e.g. full Starfall Summit climb cumulative story) */
  damageStoryOverride?: DamageStory | null;
  unlockedEvolutionIds?: readonly string[];
  allEvolutionsUnlocked?: boolean;
  /** Optional pre-serialized portable replay bundle (forwarded directly for social replays). */
  replayBundleOverride?: SocialReplayBundle;
}

/**
 * Assemble a complete `HighlightReelPlan` from a live or just-finished fight,
 * reconstructing exact `MoveSnapshot` boards in one deterministic pass when
 * `recording` + `level` + `startSave` are available.
 */
export function buildHighlightReelFromFight(input: BuildFightHighlightReelInput): HighlightReelPlan {
  const {
    displayName,
    mode,
    level,
    run,
    startSave,
    recording,
    precomputedSnapshots,
    loadout,
    replayId,
    stars,
    won,
    stats,
    build,
    damageStoryOverride,
    unlockedEvolutionIds,
    allEvolutionsUnlocked,
  } = input;

  const log = run?.log ?? [];
  const selected = selectHighlightMoments(log, { maxTopMatches: 5 });
  const markers: HighlightMarker[] = selected.map(h => {
    const entry = log[h.moveIndex];
    return {
      moveIndex: h.moveIndex,
      badge: h.badge,
      kind: markerKindOfHighlight(h, entry),
      damage: h.damage,
      ...(entry ? { atMs: entry.t } : {}),
    };
  });

  let exactSnapshots = precomputedSnapshots ?? new Map<number, MoveSnapshot>();
  let finalReplayedRun: RunState | null = run ?? null;

  if (!precomputedSnapshots && recording && level && startSave && selected.length > 0) {
    try {
      const batch = replayMoveSnapshots(
        level,
        startSave,
        recording,
        selected.map(s => s.moveIndex),
      );
      exactSnapshots = batch.snapshots;
      if (!finalReplayedRun) finalReplayedRun = batch.finalState;
    } catch {
      exactSnapshots = new Map();
    }
  }

  const replayData = finalReplayedRun ? fightReplayOf(finalReplayedRun) : null;
  const weapons: Weapon[] = finalReplayedRun?.weapons ?? [];
  const foeIcon: IconName = finalReplayedRun?.foeIcon ?? 'lorc/daemon-skull';
  const foeTier: 1 | 2 | 3 | 4 = finalReplayedRun?.foe.tier ?? (level?.isBoss ? 4 : 1);
  const biomeId = level?.biome;

  const clips: HighlightReelClip[] = [];
  for (const item of selected) {
    let snap = exactSnapshots.get(item.moveIndex) ?? null;
    if (!snap && replayData) {
      snap = synthesizeHighlightSnapshot(replayData, item.moveIndex, weapons, foeIcon);
      if (snap) {
        snap = { ...snap, foeTier, biomeId };
      }
    }
    if (snap) {
      const enrichedSnap = loadout !== undefined && snap.loadout === undefined ? { ...snap, loadout } : snap;
      clips.push({
        ...item,
        clipNumber: clips.length + 1,
        totalClips: 0, // backfilled below
        snapshot: enrichedSnap,
      });
    }
  }
  const totalClips = clips.length;
  for (let i = 0; i < totalClips; i++) {
    clips[i].totalClips = totalClips;
  }

  const damageStory =
    damageStoryOverride ??
    (finalReplayedRun && finalReplayedRun.log.length > 0 ? buildDamageStory(finalReplayedRun) : null);

  const defaultBanner =
    mode === 'summit'
      ? build.dailyDate
        ? `DAILY SUMMIT · ${build.dailyDate}`
        : `STARFALL SUMMIT${stats.ascension ? ` · A${stats.ascension}` : ''}`
      : `${formatBattleTitle(build.levelId ?? level?.id ?? '1-1').toUpperCase()}${level?.isBoss ? ' · BOSS' : ''}`;

  const foeName = finalReplayedRun?.foeName ?? build.foeName ?? 'Foe';
  const fighter = (finalReplayedRun?.fighter ?? build.fighter ?? 'Orange Tabby') as CharacterName;

  let replayBundle: SocialReplayBundle | undefined = input.replayBundleOverride;
  if (!replayBundle && recording && startSave) {
    try {
      const saveSnap = extractReplaySaveSnapshot(startSave);
      replayBundle = {
        recordingJson: JSON.stringify(recording),
        saveSnapshotJson: JSON.stringify(saveSnap),
      };
    } catch {
      replayBundle = undefined;
    }
  }

  return {
    displayName,
    mode,
    replayId,
    bannerText: input.bannerText ?? defaultBanner,
    title: won
      ? mode === 'summit'
        ? 'Summit Conquered!'
        : stars >= 3
          ? '3-Star Victory!'
          : 'Victory!'
      : 'Highlight Reel',
    subtitle: `${displayName} · ${fighter} vs ${foeName}`,
    fighter,
    foeName,
    foeIcon,
    foeTier,
    biomeId,
    won,
    stars,
    stats,
    build,
    weaponBuilds: finalReplayedRun?.weaponBuilds,
    equippedEvolutions: finalReplayedRun?.equippedEvolutions,
    unlockedEvolutionIds,
    allEvolutionsUnlocked: allEvolutionsUnlocked ?? mode === 'summit',
    clips,
    markers,
    damageStory,
    ...(loadout !== undefined ? { loadout } : {}),
    ...(replayBundle ? { replayBundle } : {}),
  };
}

/**
 * Reconstruct a full `HighlightReelPlan` directly from a Leaderboard or Shared
 * `SocialReplayResponse` in a SINGLE deterministic replay pass (`buildReplayTimeline`).
 */
export function buildHighlightReelFromSocialReplay(replay: SocialReplayResponse): HighlightReelPlan {
  const parsed = parseSocialReplayBundle(replay);
  const frozenWardrobe =
    parsed?.frozenWardrobe ??
    extractFrozenWardrobe(
      (replay as unknown as { appearance?: unknown; wardrobe?: unknown }).appearance,
      (replay as unknown as { appearance?: unknown; wardrobe?: unknown }).wardrobe,
      (replay.build as unknown as { appearance?: unknown; wardrobe?: unknown; loadout?: unknown })?.appearance,
      (replay.build as unknown as { appearance?: unknown; wardrobe?: unknown; loadout?: unknown })?.wardrobe,
      (replay.build as unknown as { appearance?: unknown; wardrobe?: unknown; loadout?: unknown })?.loadout,
    );

  let finalRun: RunState | null = null;
  let precomputedSnapshots: Map<number, MoveSnapshot> | null = null;
  if (parsed) {
    try {
      const timeline = buildReplayTimeline(parsed.level, parsed.save, parsed.recording, {
        loadout: frozenWardrobe,
      });
      finalRun = timeline.finalState;
      precomputedSnapshots = timeline.snapshotsByMoveIndex;
    } catch {
      finalRun = null;
      precomputedSnapshots = null;
    }
  }

  return buildHighlightReelFromFight({
    displayName: safeDisplayNameForViewer(replay.displayName),
    mode: replay.mode,
    level: parsed?.level ?? null,
    run: finalRun,
    startSave: parsed?.save ?? null,
    recording: parsed?.recording ?? null,
    precomputedSnapshots,
    // Social replays explicitly pass `null` when no frozen wardrobe was recorded so local wardrobe never leaks
    loadout: frozenWardrobe,
    replayId: replay.replayId,
    stars: replay.stats.stars,
    won: replay.stats.victory,
    stats: replay.stats,
    build: replay.build,
    allEvolutionsUnlocked: replay.mode === 'summit',
    replayBundleOverride: replay.replayBundle ?? undefined,
  });
}
