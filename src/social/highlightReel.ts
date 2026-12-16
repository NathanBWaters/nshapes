/**
 * Highlight Reel Curation Engine (`highlightReel.ts`).
 */
import type { CharacterName, Weapon } from '@/types';
import type { IconName } from '@/components/Icon';
import type { WardrobeLoadout } from '@/rig/types';
import type { WeaponBuilds } from '@/adventure/data/weaponStats';
import { buildDamageStory, type DamageStory } from '@/adventure/engine/damageStory';
import {
  buildReplayTimeline, extractFrozenWardrobe, parseSocialReplayBundle, replayMoveSnapshots,
  synthesizeHighlightSnapshot, type FightRecording, type MoveSnapshot,
} from '@/adventure/engine/replay';
import { fightReplayOf } from '@/adventure/history';
import type { AdventureSave, FightLogEntry, LevelDef, RunState } from '@/adventure/types';
import { formatBattleTitle } from '@/adventure/battleLabels';
import { safeDisplayNameForViewer } from './moderation';
import { extractReplaySaveSnapshot } from './pace';
import { sanitizeFrozenWardrobe, type SocialBuildSnapshot, type SocialReplayBundle, type SocialReplayResponse, type SocialRunStats } from './protocol';

export type HighlightRole = 'top_cool' | 'peak_hit' | 'clincher';
export type HighlightMarkerKind = 'peak' | 'evo' | 'clincher' | 'combo';

export interface HighlightMarker { moveIndex: number; badge: string; kind: HighlightMarkerKind; damage: number; atMs?: number }

export interface SelectedHighlight {
  moveIndex: number; role: HighlightRole; badge: string;
  coolness: number; damage: number; speed: number; holdMs: number;
}

export interface HighlightReelClip extends SelectedHighlight { clipNumber: number; totalClips: number; snapshot: MoveSnapshot }

export const CLIP_PRE_ROLL_MS = 500;
export const CLIP_CONFIRM_HOLD_MS = 80;
export const CLIP_MAX_INTER_PICK_MS = 1400;
export const CLIP_MAX_PICK_SPAN_MS = 2200;

export interface ClipPickSchedule {
  preRollMs: number; tapTimesMs: readonly number[]; commitAtMs: number; totalHoldMs: number; isRecordedTiming: boolean;
}

const clampMs = (n: number, lo: number, hi: number): number =>
  Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : lo;

export function resolveClipPickSchedule(clip: Pick<HighlightReelClip, 'role' | 'holdMs' | 'snapshot'>, slotCount = 3): ClipPickSchedule {
  const preRollMs = CLIP_PRE_ROLL_MS;
  const count = Number.isFinite(slotCount) ? Math.max(0, Math.min(3, Math.round(slotCount))) : 3;
  const recorded = clip.snapshot.pickOffsetsMs;
  let tapTimesMs: number[] = [];
  let isRecordedTiming = false;

  if (count > 0) {
    const needed = Math.max(2, Math.min(3, count));
    const hasRecorded = Array.isArray(recorded) && recorded.length >= 2 &&
      recorded.slice(0, Math.min(recorded.length, needed)).every(v => typeof v === 'number' && Number.isFinite(v));

    let g1: number;
    let g2: number;
    if (hasRecorded) {
      isRecordedTiming = true;
      g1 = clampMs((recorded[1] ?? 0) - (recorded[0] ?? 0), 55, CLIP_MAX_INTER_PICK_MS);
      g2 = count >= 3 ? clampMs((recorded[2] ?? recorded[1] ?? 0) - (recorded[1] ?? 0), 55, CLIP_MAX_INTER_PICK_MS) : 0;
      if (g1 + g2 > CLIP_MAX_PICK_SPAN_MS) {
        const scale = CLIP_MAX_PICK_SPAN_MS / (g1 + g2);
        g1 = Math.max(55, Math.round(g1 * scale));
        g2 = count >= 3 ? Math.max(55, Math.round(g2 * scale)) : 0;
      }
    } else {
      const gap = typeof clip.snapshot.moveGapMs === 'number' && Number.isFinite(clip.snapshot.moveGapMs) ? clip.snapshot.moveGapMs : 2000;
      [g1, g2] = gap <= 1400 ? [155, 165] : gap <= 2800 ? [210, 230] : [280, 320];
    }
    tapTimesMs = count === 1 ? [preRollMs] : count === 2 ? [preRollMs, preRollMs + g1] : [preRollMs, preRollMs + g1, preRollMs + g1 + g2];
  }

  const lastTapMs = tapTimesMs[tapTimesMs.length - 1] ?? preRollMs;
  const commitAtMs = lastTapMs + (tapTimesMs.length > 0 ? CLIP_CONFIRM_HOLD_MS : 0);
  const safeHoldMs = Number.isFinite(clip.holdMs) ? Math.max(0, Math.round(clip.holdMs)) : 1450;
  const postMatchHoldMs = clip.role === 'clincher' ? Math.max(1750, safeHoldMs) : Math.max(1300, safeHoldMs - 150);
  return { preRollMs, tapTimesMs, commitAtMs, totalHoldMs: commitAtMs + postMatchHoldMs, isRecordedTiming };
}

export interface HighlightReelPlan {
  displayName: string; mode: 'adventure' | 'summit'; replayId?: string | null;
  bannerText: string; title: string; subtitle: string;
  fighter: CharacterName; foeName: string; foeIcon: IconName; foeTier: 1 | 2 | 3 | 4; biomeId?: LevelDef['biome'];
  won: boolean; stars: number; stats: SocialRunStats; build: SocialBuildSnapshot;
  weaponBuilds?: WeaponBuilds; equippedEvolutions?: Record<string, string>;
  unlockedEvolutionIds?: readonly string[]; allEvolutionsUnlocked?: boolean;
  clips: HighlightReelClip[]; markers: HighlightMarker[]; damageStory: DamageStory | null;
  loadout?: WardrobeLoadout | null; replayBundle?: SocialReplayBundle;
}

const CASCADE_TYPES = new Set([
  'blast', 'laser', 'ricochet', 'board_wipe', 'links_snapped',
  'link_burst', 'echo', 'pinata_break', 'hot_streak_hit', 'grudge_release',
]);

export function scoreMatchCoolness(entry: FightLogEntry) {
  const dmg = Number.isFinite(entry.damage) ? Math.max(0, entry.damage) : 0;
  const setDmg = Number.isFinite(entry.setDamage) ? Math.max(0, entry.setDamage) : 0;
  const lines = Array.isArray(entry.lines) ? entry.lines : [];
  const hasEvo = lines.some(l => l.type === 'evolution_start');
  const hasPerfectParry = lines.some(l => l.type === 'perfect_parry');
  const hasParry = hasPerfectParry || lines.some(l => l.type === 'parry');
  const hasSurge = typeof entry.set?.surgeMultiplier === 'number' && Number.isFinite(entry.set.surgeMultiplier) && entry.set.surgeMultiplier > 1;
  const hasRainbow = Boolean(entry.set?.rainbow);
  const cascadeCount = lines.filter(
    l => CASCADE_TYPES.has(l.type) && ((typeof l.amount === 'number' && Number.isFinite(l.amount) && l.amount > 0) || l.type === 'link_burst' || l.type === 'echo'),
  ).length;
  const combo = typeof entry.set?.combo === 'number' && Number.isFinite(entry.set.combo) ? Math.max(0, entry.set.combo) : 0;

  const mult = 1 +
    (hasEvo ? 0.45 : 0) +
    (hasPerfectParry ? 0.48 : hasParry ? 0.35 : 0) +
    (hasSurge ? 0.25 : 0) +
    (hasRainbow ? 0.18 : 0) +
    (cascadeCount >= 2 ? Math.min(0.35, cascadeCount * 0.1) : 0) +
    (combo >= 3 ? Math.min(0.2, (combo - 2) * 0.05) : 0) +
    (dmg > 0 ? Math.min(0.25, (Math.max(0, dmg - setDmg) / dmg) * 0.3) : 0);

  const score = Math.round(dmg * mult + (hasEvo ? 25 : 0) + (hasPerfectParry ? 28 : hasParry ? 18 : 0));
  return { score, hasEvo, hasParry, hasPerfectParry, hasSurge, hasRainbow, cascadeCount };
}

type CoolnessMeta = ReturnType<typeof scoreMatchCoolness>;
const HIGHLIGHT_RULES: readonly [(m: CoolnessMeta, isPeak: boolean) => boolean, HighlightRole, string, number, number][] = [
  [(_m, isPeak) => isPeak, 'peak_hit', 'PEAK HIT', 0.72, 1650],
  [m => m.hasEvo, 'top_cool', 'EVOLUTION', 0.82, 1500],
  [m => m.hasPerfectParry, 'top_cool', 'PERFECT PARRY', 0.78, 1520],
  [m => m.hasParry, 'top_cool', 'CLUTCH PARRY', 0.82, 1450],
  [m => m.hasSurge, 'top_cool', 'SHADING SURGE', 0.85, 1450],
  [m => m.cascadeCount >= 2, 'top_cool', 'MEGA CASCADE', 0.85, 1450],
  [m => m.hasRainbow, 'top_cool', 'RAINBOW SET', 0.88, 1380],
];

function styleForHighlight(m: CoolnessMeta, isPeak: boolean): { role: HighlightRole; badge: string; speed: number; holdMs: number } {
  const hit = HIGHLIGHT_RULES.find(([pred]) => pred(m, isPeak));
  return hit ? { role: hit[1], badge: hit[2], speed: hit[3], holdMs: hit[4] } : { role: 'top_cool', badge: 'BIG HIT', speed: 0.9, holdMs: 1350 };
}

export function selectHighlightMoments(log: readonly FightLogEntry[], options: { maxTopMatches?: number } = {}): SelectedHighlight[] {
  const maxTop = typeof options.maxTopMatches === 'number' && Number.isFinite(options.maxTopMatches) ? Math.max(1, Math.floor(options.maxTopMatches)) : 5;
  const candidates = log
    .map((entry, moveIndex) => ({ entry, moveIndex }))
    .filter(({ entry }) => entry.kind === 'set' && Number.isFinite(entry.damage) && entry.damage > 0);
  if (candidates.length === 0) return [];

  const finalWave = log.reduce((mx, e) => (typeof e.wave === 'number' && Number.isFinite(e.wave) && e.wave > mx ? e.wave : mx), 0);
  const clincher = candidates[candidates.length - 1];
  const clincherWave = typeof clincher.entry.wave === 'number' && Number.isFinite(clincher.entry.wave) ? clincher.entry.wave : 0;
  const clincherIsKo = Number.isFinite(clincher.entry.foeHp) && clincher.entry.foeHp <= 0 && clincherWave >= finalWave &&
    !log.slice(clincher.moveIndex + 1).some(e => Number.isFinite(e.foeHp) && e.foeHp > 0);

  const peak = candidates.reduce((best, c) => (c.entry.damage > best.entry.damage ? c : best), candidates[0]);
  const peakMoveIndex = peak.moveIndex;

  const out: SelectedHighlight[] = candidates
    .filter(c => c.moveIndex !== clincher.moveIndex)
    .map(c => ({ ...c, meta: scoreMatchCoolness(c.entry) }))
    .sort((a, b) =>
      a.moveIndex === peakMoveIndex && b.moveIndex !== peakMoveIndex ? -1
        : b.moveIndex === peakMoveIndex && a.moveIndex !== peakMoveIndex ? 1
        : b.meta.score - a.meta.score || b.entry.damage - a.entry.damage || a.moveIndex - b.moveIndex,
    )
    .slice(0, maxTop)
    .sort((a, b) => a.moveIndex - b.moveIndex)
    .map(c => ({ moveIndex: c.moveIndex, ...styleForHighlight(c.meta, c.moveIndex === peakMoveIndex), coolness: c.meta.score, damage: c.entry.damage }));

  out.push({
    moveIndex: clincher.moveIndex, role: 'clincher',
    badge: clincherIsKo ? (clincher.moveIndex === peakMoveIndex ? 'PEAK KO FINISHER' : 'KNOCKOUT BLOW') : 'FINAL CLINCHER',
    coolness: scoreMatchCoolness(clincher.entry).score, damage: clincher.entry.damage, speed: 0.65, holdMs: 1850,
  });
  return out;
}

const markerKind = (h: SelectedHighlight, entry?: FightLogEntry): HighlightMarkerKind =>
  h.role === 'clincher' ? 'clincher' : h.role === 'peak_hit' ? 'peak'
    : h.badge === 'EVOLUTION' || entry?.lines.some(l => l.type === 'evolution_start') ? 'evo' : 'combo';

const toMarkers = (selected: readonly SelectedHighlight[], log: readonly FightLogEntry[]): HighlightMarker[] =>
  selected.map(h => {
    const entry = log[h.moveIndex];
    return { moveIndex: h.moveIndex, badge: h.badge, kind: markerKind(h, entry), damage: h.damage, ...(entry ? { atMs: entry.t } : {}) };
  });

export const extractHighlightMarkers = (log: readonly FightLogEntry[], options: { maxTopMatches?: number } = {}): HighlightMarker[] =>
  toMarkers(selectHighlightMoments(log, options), log);

export interface BuildFightHighlightReelInput {
  displayName: string; mode: 'adventure' | 'summit'; level?: LevelDef | null; run?: RunState | null;
  startSave?: AdventureSave | null; recording?: FightRecording | null;
  precomputedSnapshots?: Map<number, MoveSnapshot> | null; loadout?: WardrobeLoadout | null;
  replayId?: string | null; stars: number; won: boolean; stats: SocialRunStats; build: SocialBuildSnapshot;
  bannerText?: string; damageStoryOverride?: DamageStory | null;
  unlockedEvolutionIds?: readonly string[]; allEvolutionsUnlocked?: boolean; replayBundleOverride?: SocialReplayBundle;
}

export function buildHighlightReelFromFight(input: BuildFightHighlightReelInput): HighlightReelPlan {
  const { displayName, mode, level, run, startSave, recording, precomputedSnapshots, loadout, replayId, stars, won, stats, build } = input;
  const log = run?.log ?? [];
  const selected = selectHighlightMoments(log, { maxTopMatches: 5 });
  const markers = toMarkers(selected, log);

  let exactSnapshots = precomputedSnapshots ?? new Map<number, MoveSnapshot>();
  let finalRun: RunState | null = run ?? null;
  if (!precomputedSnapshots && recording && level && startSave && selected.length > 0) {
    try {
      const batch = replayMoveSnapshots(level, startSave, recording, selected.map(s => s.moveIndex));
      exactSnapshots = batch.snapshots;
      if (!finalRun) finalRun = batch.finalState;
    } catch { exactSnapshots = new Map(); }
  }

  const replayData = finalRun ? fightReplayOf(finalRun) : null;
  const weapons: Weapon[] = finalRun?.weapons ?? [];
  const foeIcon: IconName = finalRun?.foeIcon ?? 'lorc/daemon-skull';
  const foeTier: 1 | 2 | 3 | 4 = finalRun?.foe.tier ?? (level?.isBoss ? 4 : 1);
  const biomeId = level?.biome;

  const clips: HighlightReelClip[] = [];
  for (const item of selected) {
    let snap = exactSnapshots.get(item.moveIndex) ?? null;
    if (!snap && replayData) {
      const synth = synthesizeHighlightSnapshot(replayData, item.moveIndex, weapons, foeIcon);
      if (synth) snap = { ...synth, foeTier, biomeId };
    }
    if (snap) {
      clips.push({ ...item, clipNumber: clips.length + 1, totalClips: 0, snapshot: loadout !== undefined && snap.loadout === undefined ? { ...snap, loadout } : snap });
    }
  }
  clips.forEach(c => { c.totalClips = clips.length; });

  const damageStory = input.damageStoryOverride ?? (finalRun && finalRun.log.length > 0 ? buildDamageStory(finalRun) : null);
  const defaultBanner = mode === 'summit'
    ? build.dailyDate ? `DAILY SUMMIT · ${build.dailyDate}` : `STARFALL SUMMIT${stats.ascension ? ` · A${stats.ascension}` : ''}`
    : `${formatBattleTitle(build.levelId ?? level?.id ?? '1-1').toUpperCase()}${level?.isBoss ? ' · BOSS' : ''}`;
  const foeName = finalRun?.foeName ?? build.foeName ?? 'Foe';
  const fighter = (finalRun?.fighter ?? build.fighter ?? 'Orange Tabby') as CharacterName;

  let replayBundle = input.replayBundleOverride;
  if (!replayBundle && recording && startSave) {
    try {
      const frozenWardrobe = loadout ? sanitizeFrozenWardrobe(loadout) : null;
      replayBundle = {
        recordingJson: JSON.stringify(recording),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(startSave, frozenWardrobe)),
        ...(level ? { levelSnapshotJson: JSON.stringify(level) } : {}),
      };
    } catch { replayBundle = undefined; }
  }

  return {
    displayName, mode, replayId, bannerText: input.bannerText ?? defaultBanner,
    title: won ? (mode === 'summit' ? 'Summit Conquered!' : stars >= 3 ? '3-Star Victory!' : 'Victory!') : 'Highlight Reel',
    subtitle: `${displayName} · ${fighter} vs ${foeName}`,
    fighter, foeName, foeIcon, foeTier, biomeId, won, stars, stats, build,
    weaponBuilds: finalRun?.weaponBuilds, equippedEvolutions: finalRun?.equippedEvolutions,
    unlockedEvolutionIds: input.unlockedEvolutionIds, allEvolutionsUnlocked: input.allEvolutionsUnlocked ?? mode === 'summit',
    clips, markers, damageStory,
    ...(loadout !== undefined ? { loadout } : {}),
    ...(replayBundle ? { replayBundle } : {}),
  };
}

export function buildHighlightReelFromSocialReplay(replay: SocialReplayResponse): HighlightReelPlan {
  const parsed = parseSocialReplayBundle(replay);
  const repAny = replay as unknown as { appearance?: unknown; wardrobe?: unknown };
  const buildAny = replay.build as unknown as { appearance?: unknown; wardrobe?: unknown; loadout?: unknown };
  const frozenWardrobe = parsed?.frozenWardrobe ??
    extractFrozenWardrobe(repAny.appearance, repAny.wardrobe, buildAny?.appearance, buildAny?.wardrobe, buildAny?.loadout);

  let finalRun: RunState | null = null;
  let precomputedSnapshots: Map<number, MoveSnapshot> | null = null;
  if (parsed) {
    try {
      const timeline = buildReplayTimeline(parsed.level, parsed.save, parsed.recording, { loadout: frozenWardrobe });
      finalRun = timeline.finalState;
      precomputedSnapshots = timeline.snapshotsByMoveIndex;
    } catch { /* fallback to summary-only plan */ }
  }

  return buildHighlightReelFromFight({
    displayName: safeDisplayNameForViewer(replay.displayName), mode: replay.mode,
    level: parsed?.level ?? null, run: finalRun, startSave: parsed?.save ?? null, recording: parsed?.recording ?? null,
    precomputedSnapshots, loadout: frozenWardrobe, replayId: replay.replayId,
    stars: replay.stats.stars, won: replay.stats.victory, stats: replay.stats, build: replay.build,
    allEvolutionsUnlocked: replay.mode === 'summit', replayBundleOverride: replay.replayBundle ?? undefined,
  });
}
