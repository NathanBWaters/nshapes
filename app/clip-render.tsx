/** Full-bleed 1.0x unscaled headless clip render route (/clip-render). */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { band } from '@/audio';
import { BattleResultsHeroBand, BattleResultsScoreStrip, type ResultsScoreTile } from '@/adventure/components/BattleResultsChrome';
import type { AdventureRunReplayDriver } from '@/adventure/components/AdventureRun';
import { LazyScreenBoundary } from '@/utils/lazySplit';
import { LazyAdventureRun, LazyBattleDamageStory, LazyGearBelt } from '@/utils/lazyRegistry';
import { INK, StarRow } from '@/adventure/components/ui';
import { buildReplayTimeline, parseSocialReplayBundle } from '@/adventure/engine/replay';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { fetchSocialReplay } from '@/social/client';
import { buildHighlightReelFromFight, resolveClipPickSchedule, type ClipPickSchedule, type HighlightReelPlan } from '@/social/highlightReel';
import {
  formatClearTime, resolveFrozenWardrobe, summitDailyLeaderboardScope, summitStandardLeaderboardScope,
  type SocialReplayResponse,
} from '@/social/protocol';
import { startClipOfflineAudio, type ClipOfflineAudioSession } from '@/social/clipOfflineAudio';
import type { ClipRenderRequest } from '@/social/clipRenderProtocol';
import { COLORS } from '@/utils/colors';
import { EASE, MS, STAGGER, stayTiming } from '@/utils/motion';

const EMPTY_WARDROBE: WardrobeLoadout = createEmptyLoadout();
const STORY_SWEEP_MS = 2700;
const SUMMARY_HOLD_AFTER_CRESCENDO_MS = 1450;
const SUMMARY_FALLBACK_HOLD_MS = 2200;
const noop = () => {};

interface ClipRenderStepDescriptor {
  clipIdx: number; startMs: number; endMs: number; preRollMs: number;
  tapTimesMs: readonly number[]; commitAtMs: number; badge: string; damage: number;
}

export interface ClipRenderControlApi {
  isReady: () => boolean;
  getError: () => string | null;
  getTimeline: () => { totalDurationMs: number; act2StartMs: number; clips: ClipRenderStepDescriptor[]; replayId: string | null } | null;
  syncVirtualTimeMs: (ms: number) => void;
  renderAudioWavBase64: () => Promise<string | null>;
}

declare global {
  interface Window {
    __TRIOEVO_CLIP_JOB__?: ClipRenderRequest;
    __TRIOEVO_CLIP_CONTROLLED__?: boolean;
    __trioevoClipControl?: ClipRenderControlApi;
  }
}

const isWebWin = () => Platform.OS === 'web' && typeof window !== 'undefined';

function buildReplayResponseFromJob(job: ClipRenderRequest): SocialReplayResponse {
  const fighter = job.build?.fighter ?? 'Orange Tabby';
  const mode = job.mode ?? 'adventure';
  const scope = mode === 'summit'
    ? (job.build?.dailyDate ? summitDailyLeaderboardScope(job.build.dailyDate) : summitStandardLeaderboardScope())
    : `adventure:${job.build?.levelId ?? '1-1'}`;
  return {
    replayId: job.replayId ?? 'CLIP', scope, mode,
    playerId: 'clip-render', displayName: job.displayName ?? 'Player', fighter, friendCode: '', seed: 0,
    stats: job.stats ?? { dpm: 0, clearMs: 0, biggestHit: 0, totalDamage: 0, matches: 0, mistakes: 0, stars: job.stars ?? 3, victory: job.won ?? true },
    build: job.build ?? { fighter, weapons: [] }, paceTrace: [], createdAt: Date.now(),
    appearance: job.wardrobe ? { v: 1, fighter, wardrobe: job.wardrobe } : undefined, replayBundle: job.replayBundle,
  };
}

function hydrateClipJob(job: ClipRenderRequest) {
  try {
    const replayResp = buildReplayResponseFromJob(job);
    const parsedBundle = parseSocialReplayBundle(replayResp);
    if (!parsedBundle) return { ok: false, error: 'Could not parse replay bundle.' } as const;

    const frozenWardrobe: WardrobeLoadout = job.wardrobe
      ? (resolveFrozenWardrobe({ v: 1, fighter: job.build?.fighter ?? parsedBundle.save.selectedFighter, wardrobe: job.wardrobe }) as WardrobeLoadout)
      : (parsedBundle.frozenWardrobe ?? EMPTY_WARDROBE);
    const timeline = buildReplayTimeline(parsedBundle.level, parsedBundle.save, parsedBundle.recording, { loadout: frozenWardrobe });
    const fin = timeline.finalState;
    const plan: HighlightReelPlan = buildHighlightReelFromFight({
      displayName: job.displayName ?? 'Player', mode: job.mode ?? 'adventure', level: parsedBundle.level, run: fin,
      startSave: parsedBundle.save, recording: parsedBundle.recording, precomputedSnapshots: timeline.snapshotsByMoveIndex,
      loadout: frozenWardrobe, replayId: job.replayId ?? undefined, stars: job.stars ?? replayResp.stats.stars,
      won: job.won ?? (fin.status === 'won'),
      stats: job.stats ?? {
        dpm: fin.elapsedMs > 0 ? Math.round((fin.totalDamage * 60_000) / fin.elapsedMs) : fin.totalDamage,
        clearMs: fin.elapsedMs, biggestHit: fin.biggestHit, totalDamage: fin.totalDamage,
        matches: fin.matches, mistakes: fin.mistakes, stars: job.stars ?? 3, victory: fin.status === 'won',
      },
      build: job.build ?? {
        fighter: parsedBundle.save.selectedFighter, weapons: fin.weapons.map(w => ({ id: w.id, level: w.level })),
        levelId: parsedBundle.level.id, levelName: parsedBundle.level.name, stars: job.stars ?? 3,
      },
      allEvolutionsUnlocked: (job.mode ?? 'adventure') === 'summit',
    });

    const clips: ClipRenderStepDescriptor[] = [], schedules: ClipPickSchedule[] = [];
    let cursorMs = 0;
    plan.clips.forEach((clip, clipIdx) => {
      const action = clip.snapshot.action;
      const schedule = resolveClipPickSchedule(clip, action?.type === 'MATCH' ? Math.min(3, action.cards.length) : 3);
      schedules.push(schedule);
      clips.push({ clipIdx, startMs: cursorMs, endMs: cursorMs + schedule.totalHoldMs, preRollMs: schedule.preRollMs, tapTimesMs: schedule.tapTimesMs, commitAtMs: schedule.commitAtMs, badge: clip.badge, damage: clip.damage });
      cursorMs += schedule.totalHoldMs;
    });
    const act2StartMs = cursorMs;
    const totalDurationMs = act2StartMs + (plan.damageStory ? STORY_SWEEP_MS + 220 + SUMMARY_HOLD_AFTER_CRESCENDO_MS : SUMMARY_FALLBACK_HOLD_MS);
    return { ok: true, error: null, parsedBundle, frozenWardrobe, plan, clips, schedules, act2StartMs, totalDurationMs } as const;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to hydrate replay.' } as const;
  }
}

export default function ClipRenderScreen() {
  const params = useLocalSearchParams<{ replayId?: string; coopServer?: string }>();
  const { width: winW, height: winH } = useWindowDimensions();
  const isWide = winW >= 620 && winW > winH;
  const [job, setJob] = useState<ClipRenderRequest | null>(() => (isWebWin() ? window.__TRIOEVO_CLIP_JOB__ ?? null : null));
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (job) return;
    if (isWebWin() && window.__TRIOEVO_CLIP_JOB__) { setJob(window.__TRIOEVO_CLIP_JOB__); return; }
    const rid = typeof params.replayId === 'string' ? params.replayId.trim() : '';
    if (!rid) return;
    let cancelled = false;
    void fetchSocialReplay(rid, { serverBaseUrl: typeof params.coopServer === 'string' ? params.coopServer : undefined }).then(res => {
      if (cancelled) return;
      if (!res.ok || !res.data.replayBundle) { setLoadError(res.ok ? 'Replay bundle missing.' : res.error); return; }
      const d = res.data;
      setJob({ replayBundle: res.data.replayBundle, replayId: d.replayId, displayName: d.displayName, mode: d.mode, stars: d.stats.stars, won: d.stats.victory, stats: d.stats, build: d.build, wardrobe: d.appearance?.wardrobe ?? null });
    });
    return () => { cancelled = true; };
  }, [job, params.replayId, params.coopServer]);

  const hydrated = useMemo(() => (job?.replayBundle ? hydrateClipJob(job) : null), [job]);
  const [playbackStarted, setPlaybackStarted] = useState<boolean>(() => !(isWebWin() && window.__TRIOEVO_CLIP_CONTROLLED__));
  const [act, setAct] = useState<'highlights' | 'summary'>('highlights');
  const [clipIdx, setClipIdx] = useState(0);
  const act2O = useSharedValue(1);
  const act2Y = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(act2O); cancelAnimation(act2Y);
    if (act !== 'summary') { act2O.value = 1; act2Y.value = 0; return; }
    act2O.value = 0;
    act2Y.value = 12;
    act2O.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
    act2Y.value = withTiming(0, { duration: MS.move, easing: EASE.enterSoft });
    return () => { cancelAnimation(act2O); cancelAnimation(act2Y); };
  }, [act, act2O, act2Y]);

  const act2AnimStyle = useAnimatedStyle(() => ({
    opacity: act2O.value,
    transform: [{ translateY: act2Y.value }],
  }));
  const audioSessionRef = useRef<ClipOfflineAudioSession | null>(null);
  const act2FanfareFiredRef = useRef(false);
  const stateRef = useRef({ playbackStarted, act, clipIdx });
  stateRef.current = { playbackStarted, act, clipIdx };

  useEffect(() => {
    if (!hydrated?.ok || Platform.OS !== 'web') return;
    audioSessionRef.current?.dispose();
    audioSessionRef.current = startClipOfflineAudio(hydrated.totalDurationMs);
    act2FanfareFiredRef.current = false;
    return () => { audioSessionRef.current?.dispose(); audioSessionRef.current = null; };
  }, [hydrated]);

  useEffect(() => {
    if (!isWebWin()) return;
    window.__trioevoClipControl = {
      isReady: () => Boolean(hydrated?.ok),
      getError: () => loadError ?? (hydrated && !hydrated.ok ? hydrated.error : null),
      getTimeline: () => hydrated?.ok ? { totalDurationMs: hydrated.totalDurationMs, act2StartMs: hydrated.act2StartMs, clips: hydrated.clips, replayId: hydrated.plan.replayId ?? null } : null,
      syncVirtualTimeMs: (ms: number) => {
        audioSessionRef.current?.setTimeMs(ms);
        if (!hydrated?.ok) return;
        if (!stateRef.current.playbackStarted) { stateRef.current.playbackStarted = true; setPlaybackStarted(true); }
        if (!hydrated.clips.length || ms >= hydrated.act2StartMs) {
          if (stateRef.current.act !== 'summary') {
            stateRef.current.act = 'summary'; setAct('summary');
            if (!act2FanfareFiredRef.current && hydrated.plan.won && typeof band?.cue === 'function') {
              act2FanfareFiredRef.current = true;
              band.cue('star', { amount: Math.max(1, hydrated.plan.stars) });
            }
          }
          return;
        }
        let targetIdx = 0;
        for (let i = 0; i < hydrated.clips.length; i++) if (ms >= hydrated.clips[i].startMs) targetIdx = i;
        if (stateRef.current.act !== 'highlights') { stateRef.current.act = 'highlights'; setAct('highlights'); }
        if (stateRef.current.clipIdx !== targetIdx) { stateRef.current.clipIdx = targetIdx; setClipIdx(targetIdx); }
      },
      renderAudioWavBase64: async () => (audioSessionRef.current ? await audioSessionRef.current.renderWavBase64() : null),
    };
    return () => { delete window.__trioevoClipControl; };
  }, [hydrated, loadError]);

  const activeClip = hydrated?.ok && hydrated.plan.clips.length ? hydrated.plan.clips[Math.min(clipIdx, hydrated.plan.clips.length - 1)] : null;
  const activeSchedule = hydrated?.ok && hydrated.schedules.length ? hydrated.schedules[Math.min(clipIdx, hydrated.schedules.length - 1)] : null;

  const replayDriver = useMemo<AdventureRunReplayDriver | null>(() => {
    if (!hydrated?.ok || !activeClip?.snapshot.stateBefore) return null;
    const action = activeClip.snapshot.action, boardBefore = activeClip.snapshot.stateBefore.board;
    const actionSlots = action?.type === 'MATCH' ? action.cards.slice(0, 3).map(c => boardBefore.findIndex(bc => bc.id === c.id)).filter(i => i >= 0) : [];
    return {
      initialState: activeClip.snapshot.stateBefore, action,
      selectedSlots: actionSlots.length ? actionSlots : activeClip.snapshot.events.find(e => e.slots && e.slots.length >= 3)?.slots ?? [],
      pickSchedule: activeSchedule, loadoutOverride: hydrated.frozenWardrobe, highlightBadge: null,
      speed: activeClip.speed, cleanStage: true, suppressMusic: true,
    };
  }, [hydrated, activeClip, activeSchedule]);

  const scoreTiles = useMemo<ResultsScoreTile[]>(() => {
    if (!hydrated?.ok) return [];
    const s = hydrated.plan.stats;
    return [
      { key: 'dpm', label: 'DMG / MIN', value: s.dpm.toLocaleString('en-US'), hot: true, testID: 'clip-stat-dpm' },
      { key: 'time', label: 'CLEAR TIME', value: formatClearTime(s.clearMs), testID: 'clip-stat-time' },
      { key: 'peak', label: 'PEAK HIT', value: s.biggestHit.toLocaleString('en-US'), testID: 'clip-stat-peak' },
    ];
  }, [hydrated]);

  if (loadError || (hydrated && !hydrated.ok)) {
    return <View style={st.fallbackRoot} testID="clip-render-error"><Text style={st.fallbackText}>{loadError ?? (!hydrated?.ok ? hydrated?.error : '')}</Text></View>;
  }
  if (!hydrated) {
    return <View style={st.fallbackRoot} testID="clip-render-loading"><Text style={st.fallbackText}>Loading clip…</Text></View>;
  }

  const { plan, parsedBundle, frozenWardrobe } = hydrated;
  const totalSteps = plan.clips.length + 1;
  const activeStep = act === 'highlights' ? Math.min(clipIdx, plan.clips.length - 1) : plan.clips.length;
  const fallbackWeapons = plan.clips[plan.clips.length - 1]?.snapshot.weapons ?? [];
  const compactReel = !isWide && winH < 760;

  return (
    <View style={st.root} testID="clip-render-stage">
      {act === 'highlights' && activeClip && replayDriver ? (
        <View style={st.act1Wrap} testID="clip-render-act1">
          <View style={st.masthead}>
            <View style={st.stepTrack}>
              {Array.from({ length: totalSteps }).map((_, i) => (
                <View key={i} style={[st.stepSeg, i < activeStep && st.stepSegDone, i === activeStep && st.stepSegActive]} />
              ))}
            </View>
            <View style={st.mastheadRow}>
              <Text style={st.mastheadEyebrow} numberOfLines={1}>{plan.bannerText}</Text>
              <View style={st.mastheadBadges} testID="replay-stage-highlight-badge">
                <View style={[st.mastheadHighlightPill, activeClip.role === 'clincher' && st.mastheadHighlightPillClincher]}>
                  <Text style={[st.mastheadHighlightText, activeClip.role === 'clincher' && st.mastheadHighlightTextClincher]} numberOfLines={1}>
                    {activeClip.badge} · {Math.round(activeClip.damage)} DMG
                  </Text>
                </View>
                <View style={st.clipPill}><Text style={st.clipPillText} numberOfLines={1}>{activeClip.clipNumber}/{activeClip.totalClips}</Text></View>
              </View>
            </View>
          </View>
          <View style={st.gameContainer} pointerEvents="none">
            {playbackStarted ? (
              <LazyScreenBoundary>
                <LazyAdventureRun
                  key={`clip-${activeClip.clipNumber}-${activeClip.moveIndex}`} level={parsedBundle.level} save={parsedBundle.save}
                  seed={parsedBundle.recording.seed} onFinish={noop} onQuit={noop} onRestart={noop} onCoachMarkSeen={noop}
                  effects initialIsRetry replayDriver={replayDriver}
                />
              </LazyScreenBoundary>
            ) : null}
          </View>
        </View>
      ) : (
        <Animated.View style={[st.act2Wrap, isWide && st.act2WrapWide, act2AnimStyle]} testID="clip-render-act2">
          <View style={[st.act2HeroCol, isWide && st.act2HeroColWide]}>
            <BattleResultsHeroBand
              won={plan.won} sunburstStars={plan.mode === 'adventure' ? plan.stars : plan.won ? 3 : 0} reduced={false}
              bannerText={plan.bannerText} title={plan.title} titleCompact={compactReel} reelCompact={compactReel} subtitle={plan.subtitle}
              matchup={{
                fighter: plan.fighter, health: 3, maxHealth: 3, won: plan.won, cheer: plan.won, stars: plan.stars,
                loadoutOverride: frozenWardrobe, foe: { name: plan.foeName, icon: plan.foeIcon, tier: plan.foeTier }, foeKnockedOut: plan.won, koTagText: 'K.O.!',
              }}
            >
              {plan.mode === 'adventure' && plan.stars > 0 && (
                <StarRow stars={Math.min(5, plan.stars)} max={Math.min(5, Math.max(1, plan.stars))} size={18} />
              )}
              <BattleResultsScoreStrip tiles={scoreTiles} delayStartMs={STAGGER.item} reduced={false} testID="clip-render-score-strip" />
            </BattleResultsHeroBand>
          </View>
          <View style={[st.act2GraphCol, isWide && st.act2GraphColWide]}>
            {plan.damageStory ? (
              <LazyScreenBoundary>
                <LazyBattleDamageStory
                  story={plan.damageStory} title={plan.damageStory.xAxisMode === 'floors' ? 'CLIMB BREAKDOWN' : 'DAMAGE & BUILD'}
                  weaponBuilds={plan.weaponBuilds} equippedEvolutions={plan.equippedEvolutions} unlockedEvolutionIds={plan.unlockedEvolutionIds}
                  allEvolutionsUnlocked={plan.allEvolutionsUnlocked} startDelayMs={MS.feedback} active reduced={false} defaultExpanded reelMode
                  testID="clip-render-damage-story"
                />
              </LazyScreenBoundary>
            ) : fallbackWeapons.length > 0 ? (
              <View style={st.fallbackBuildBox}>
                <Text style={st.fallbackBuildTitle}>BUILD LOADOUT</Text>
                <LazyScreenBoundary><LazyGearBelt weapons={fallbackWeapons} evolutions={[]} width={Math.min(360, winW - 32)} onInspect={noop} /></LazyScreenBoundary>
              </View>
            ) : null}
          </View>
        </Animated.View>
      )}
      <View style={st.footer}>
        <Text style={st.footerBrand} numberOfLines={1}>TRIOEVO</Text>
        <Text style={st.footerCode} numberOfLines={1}>
          {plan.replayId && plan.replayId !== 'CLIP' ? `REPLAY #${plan.replayId}` : plan.displayName.toUpperCase()}
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, width: '100%', height: '100%', backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  fallbackRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C1917', padding: 24 },
  fallbackText: { color: COLORS.canvasWhite, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  act1Wrap: { flex: 1, minHeight: 0 },
  masthead: { backgroundColor: '#1C1917', paddingHorizontal: 10, paddingVertical: 4, gap: 3, borderBottomWidth: 1.5, borderBottomColor: COLORS.actionYellow },
  stepTrack: { flexDirection: 'row', gap: 4, height: 3 },
  stepSeg: { flex: 1, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)' },
  stepSegDone: { backgroundColor: COLORS.logicTeal },
  stepSegActive: { backgroundColor: COLORS.actionYellow },
  mastheadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  mastheadEyebrow: { flex: 1, flexShrink: 1, fontSize: 10, fontWeight: '900', letterSpacing: 1.0, color: COLORS.actionYellow },
  mastheadBadges: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  mastheadHighlightPill: { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(253,224,71,0.55)', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5 },
  mastheadHighlightPillClincher: { backgroundColor: '#9F1239', borderColor: COLORS.actionYellow },
  mastheadHighlightText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4, color: COLORS.canvasWhite },
  mastheadHighlightTextClincher: { color: COLORS.actionYellow },
  clipPill: { backgroundColor: COLORS.actionYellow, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5, flexShrink: 0 },
  clipPillText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6, color: INK },
  gameContainer: { flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' },
  act2Wrap: { flex: 1, minHeight: 0, backgroundColor: COLORS.paperBeige },
  act2WrapWide: { flexDirection: 'row', alignItems: 'stretch' },
  act2HeroCol: { flexShrink: 0 },
  act2HeroColWide: { flex: 0.92, justifyContent: 'center', backgroundColor: '#1C1917' },
  act2GraphCol: { flex: 1, minHeight: 0, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center' },
  act2GraphColWide: { flex: 1.08, paddingHorizontal: 18, paddingVertical: 14 },
  fallbackBuildBox: { backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 1.5, borderColor: INK, padding: 12, gap: 8 },
  fallbackBuildTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#1C1917', borderTopWidth: 1.5, borderTopColor: COLORS.actionYellow, gap: 8 },
  footerBrand: { flexShrink: 1, fontSize: 10, fontWeight: '900', letterSpacing: 1.5, color: COLORS.actionYellow },
  footerCode: { flexShrink: 1, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7, color: 'rgba(255,253,247,0.88)' },
});
