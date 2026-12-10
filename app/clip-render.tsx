/**
 * Dedicated Full-Bleed `1.0×` Unscaled Clip Render Route (`/clip-render`).
 *
 * Mounted directly by the 60 FPS headless Chromium renderer (Cloudflare Container
 * or local Mac renderer). Unlike the in-app modal preview, this route:
 *  - Renders **100% full-bleed at `1.0×` scale** (zero CSS `transform: scale()`),
 *    so every anchor rect, explosion, laser, Rainbow frame, card shatter, and
 *    Canvas2D particle is 0.0px pixel-aligned with the real cards.
 *  - Mounts the **REAL `<AdventureRun replayDriver={...} />`** component verbatim
 *    (not a replica!) for Act 1, automatically adopting the exact responsive
 *    layout for either 9:16 TikTok/Instagram Reels or user-matched dimensions.
 *  - Mounts the real `BattleResultsHeroBand`, `BattleResultsScoreStrip`, and
 *    animated `BattleDamageStory` for Act 2 — with full native WebP sprite-atlas
 *    rendering (zero `<foreignObject>` tainting or broken sprites).
 *  - Captures bit-exact stereo 48 kHz Web Audio via `OfflineAudioContext` so
 *    every weapon hit, explosion, parry, and victory chime locks to frame 0..N.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { band } from '@/audio';
import {
  BattleResultsHeroBand,
  BattleResultsScoreStrip,
  type ResultsScoreTile,
} from '@/adventure/components/BattleResultsChrome';
import type { AdventureRunReplayDriver } from '@/adventure/components/AdventureRun';
import { LazyScreenBoundary } from '@/utils/lazySplit';
import { LazyAdventureRun, LazyBattleDamageStory, LazyGearBelt } from '@/utils/lazyRegistry';
import { StarRow, INK } from '@/adventure/components/ui';
import { buildReplayTimeline, parseSocialReplayBundle } from '@/adventure/engine/replay';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { fetchSocialReplay } from '@/social/client';
import {
  buildHighlightReelFromFight,
  resolveClipPickSchedule,
  type ClipPickSchedule,
  type HighlightReelPlan,
} from '@/social/highlightReel';
import {
  formatClearTime,
  resolveFrozenWardrobe,
  type SocialReplayResponse,
} from '@/social/protocol';
import {
  startClipOfflineAudio,
  type ClipOfflineAudioSession,
} from '@/social/clipOfflineAudio';
import type { ClipRenderRequest } from '@/social/clipRenderProtocol';
import { COLORS } from '@/utils/colors';

const EMPTY_WARDROBE: WardrobeLoadout = createEmptyLoadout();
const STORY_SWEEP_MS = 2700; // Mirrors BattleDamageStory.STORY_SWEEP_MS without pulling its chunk into boot __common.js
const SUMMARY_HOLD_AFTER_CRESCENDO_MS = 1450;
const SUMMARY_FALLBACK_HOLD_MS = 2200;
const noop = () => {};

interface ClipRenderStepDescriptor {
  clipIdx: number;
  startMs: number;
  endMs: number;
  preRollMs: number;
  tapTimesMs: readonly number[];
  commitAtMs: number;
  badge: string;
  damage: number;
}

export interface ClipRenderControlApi {
  isReady: () => boolean;
  getError: () => string | null;
  getTimeline: () => {
    totalDurationMs: number;
    act2StartMs: number;
    clips: ClipRenderStepDescriptor[];
    replayId: string | null;
  } | null;
  /** Advance the clip choreography + offline audio clock to exact virtual timestamp `ms`. */
  syncVirtualTimeMs: (ms: number) => void;
  /** Render the scheduled OfflineAudioContext into a base64 stereo 48 kHz WAV string. */
  renderAudioWavBase64: () => Promise<string | null>;
}

declare global {
  interface Window {
    __NSHAPES_CLIP_JOB__?: ClipRenderRequest;
    __NSHAPES_CLIP_CONTROLLED__?: boolean;
    __nshapesClipControl?: ClipRenderControlApi;
  }
}

function buildReplayResponseFromJob(job: ClipRenderRequest): SocialReplayResponse {
  return {
    replayId: job.replayId ?? 'CLIP',
    scope: `adventure:${job.build?.levelId ?? '1-1'}`,
    mode: job.mode ?? 'adventure',
    playerId: 'clip-render',
    displayName: job.displayName ?? 'Player',
    fighter: job.build?.fighter ?? 'Orange Tabby',
    friendCode: '',
    seed: 0,
    stats: job.stats ?? {
      dpm: 0,
      clearMs: 0,
      biggestHit: 0,
      totalDamage: 0,
      matches: 0,
      mistakes: 0,
      stars: job.stars ?? 3,
      victory: job.won ?? true,
    },
    build: job.build ?? {
      fighter: 'Orange Tabby',
      weapons: [],
      skillNodes: [],
    },
    paceTrace: [],
    createdAt: Date.now(),
    appearance: job.wardrobe
      ? {
          v: 1,
          fighter: job.build?.fighter ?? 'Orange Tabby',
          wardrobe: job.wardrobe,
        }
      : undefined,
    replayBundle: job.replayBundle,
  };
}

export default function ClipRenderScreen() {
  const params = useLocalSearchParams<{ replayId?: string; coopServer?: string }>();
  const { width: winW, height: winH } = useWindowDimensions();
  const isWide = winW >= 620 && winW > winH;

  const [job, setJob] = useState<ClipRenderRequest | null>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.__NSHAPES_CLIP_JOB__) {
      return window.__NSHAPES_CLIP_JOB__;
    }
    return null;
  });
  const [loadError, setLoadError] = useState<string | null>(null);

  // Allow either pre-injected `window.__NSHAPES_CLIP_JOB__` OR `?replayId=...` fetch
  useEffect(() => {
    if (job) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.__NSHAPES_CLIP_JOB__) {
      setJob(window.__NSHAPES_CLIP_JOB__);
      return;
    }
    const rid = typeof params.replayId === 'string' ? params.replayId.trim() : '';
    if (!rid) return;
    let cancelled = false;
    void fetchSocialReplay(rid, {
      serverBaseUrl: typeof params.coopServer === 'string' ? params.coopServer : undefined,
    }).then(res => {
      if (cancelled) return;
      if (!res.ok || !res.data.replayBundle) {
        setLoadError(res.ok ? 'Replay bundle missing.' : res.error);
        return;
      }
      setJob({
        replayBundle: res.data.replayBundle,
        replayId: res.data.replayId,
        displayName: res.data.displayName,
        mode: res.data.mode,
        stars: res.data.stats.stars,
        won: res.data.stats.victory,
        stats: res.data.stats,
        build: res.data.build,
        wardrobe: res.data.appearance?.wardrobe ?? null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [job, params.replayId, params.coopServer]);

  const hydrated = useMemo(() => {
    if (!job?.replayBundle) return null;
    try {
      const replayResp = buildReplayResponseFromJob(job);
      const parsedBundle = parseSocialReplayBundle(replayResp);
      if (!parsedBundle) return { ok: false, error: 'Could not parse replay bundle.' } as const;

      const frozenWardrobe: WardrobeLoadout = job.wardrobe
        ? (resolveFrozenWardrobe({
            v: 1,
            fighter: job.build?.fighter ?? parsedBundle.save.selectedFighter,
            wardrobe: job.wardrobe,
          }) as WardrobeLoadout)
        : (parsedBundle.frozenWardrobe ?? EMPTY_WARDROBE);

      const timeline = buildReplayTimeline(
        parsedBundle.level,
        parsedBundle.save,
        parsedBundle.recording,
        { loadout: frozenWardrobe },
      );

      const plan: HighlightReelPlan = buildHighlightReelFromFight({
        displayName: job.displayName ?? 'Player',
        mode: job.mode ?? 'adventure',
        level: parsedBundle.level,
        run: timeline.finalState,
        startSave: parsedBundle.save,
        recording: parsedBundle.recording,
        precomputedSnapshots: timeline.snapshotsByMoveIndex,
        loadout: frozenWardrobe,
        replayId: job.replayId ?? undefined,
        stars: job.stars ?? replayResp.stats.stars,
        won: job.won ?? (timeline.finalState.status === 'won'),
        stats: job.stats ?? {
          dpm:
            timeline.finalState.elapsedMs > 0
              ? Math.round((timeline.finalState.totalDamage * 60_000) / timeline.finalState.elapsedMs)
              : timeline.finalState.totalDamage,
          clearMs: timeline.finalState.elapsedMs,
          biggestHit: timeline.finalState.biggestHit,
          totalDamage: timeline.finalState.totalDamage,
          matches: timeline.finalState.matches,
          mistakes: timeline.finalState.mistakes,
          stars: job.stars ?? 3,
          victory: timeline.finalState.status === 'won',
        },
        build: job.build ?? {
          fighter: parsedBundle.save.selectedFighter,
          weapons: timeline.finalState.weapons.map(w => ({ id: w.id, level: w.level })),
          skillNodes: timeline.finalState.skillNodes ?? [],
          levelId: parsedBundle.level.id,
          levelName: parsedBundle.level.name,
          stars: job.stars ?? 3,
        },
        allEvolutionsUnlocked: (job.mode ?? 'adventure') === 'summit',
      });

      const clips: ClipRenderStepDescriptor[] = [];
      const schedules: ClipPickSchedule[] = [];
      let cursorMs = 0;
      plan.clips.forEach((clip, idx) => {
        const action = clip.snapshot.action;
        const slotCount =
          action && (action.type === 'MATCH' || action.type === 'GRACE_SAVE')
            ? Math.min(3, action.cards.length)
            : 3;
        const schedule = resolveClipPickSchedule(clip, slotCount);
        schedules.push(schedule);
        const holdMs = schedule.totalHoldMs;
        clips.push({
          clipIdx: idx,
          startMs: cursorMs,
          endMs: cursorMs + holdMs,
          preRollMs: schedule.preRollMs,
          tapTimesMs: schedule.tapTimesMs,
          commitAtMs: schedule.commitAtMs,
          badge: clip.badge,
          damage: clip.damage,
        });
        cursorMs += holdMs;
      });
      const act2StartMs = cursorMs;
      const summaryMs = plan.damageStory
        ? STORY_SWEEP_MS + 220 + SUMMARY_HOLD_AFTER_CRESCENDO_MS
        : SUMMARY_FALLBACK_HOLD_MS;
      const totalDurationMs = act2StartMs + summaryMs;

      return {
        ok: true,
        error: null,
        parsedBundle,
        frozenWardrobe,
        plan,
        clips,
        schedules,
        act2StartMs,
        totalDurationMs,
      } as const;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to hydrate replay.',
      } as const;
    }
  }, [job]);

  const [playbackStarted, setPlaybackStarted] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.__NSHAPES_CLIP_CONTROLLED__) {
      return false;
    }
    return true;
  });
  const [act, setAct] = useState<'highlights' | 'summary'>('highlights');
  const [clipIdx, setClipIdx] = useState(0);
  const audioSessionRef = useRef<ClipOfflineAudioSession | null>(null);
  const act2FanfareFiredRef = useRef(false);
  const stateRef = useRef({
    playbackStarted,
    act: 'highlights' as 'highlights' | 'summary',
    clipIdx: 0,
  });
  stateRef.current = { playbackStarted, act, clipIdx };

  // Start OfflineAudioContext once the job is hydrated so EVERY SFX/weapon voice/fanfare is captured
  useEffect(() => {
    if (!hydrated || !hydrated.ok) return;
    if (Platform.OS !== 'web') return;
    audioSessionRef.current?.dispose();
    audioSessionRef.current = startClipOfflineAudio(hydrated.totalDurationMs);
    act2FanfareFiredRef.current = false;
    return () => {
      audioSessionRef.current?.dispose();
      audioSessionRef.current = null;
    };
  }, [hydrated]);

  // Expose deterministic control bridge for the headless 60 FPS capture engine
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    window.__nshapesClipControl = {
      isReady: () => Boolean(hydrated?.ok),
      getError: () => loadError ?? (hydrated && !hydrated.ok ? hydrated.error : null),
      getTimeline: () => {
        if (!hydrated?.ok) return null;
        return {
          totalDurationMs: hydrated.totalDurationMs,
          act2StartMs: hydrated.act2StartMs,
          clips: hydrated.clips,
          replayId: hydrated.plan.replayId ?? null,
        };
      },
      syncVirtualTimeMs: (ms: number) => {
        audioSessionRef.current?.setTimeMs(ms);
        if (!hydrated?.ok) return;
        if (!stateRef.current.playbackStarted) {
          stateRef.current.playbackStarted = true;
          setPlaybackStarted(true);
        }
        if (hydrated.clips.length === 0 || ms >= hydrated.act2StartMs) {
          if (stateRef.current.act !== 'summary') {
            stateRef.current.act = 'summary';
            setAct('summary');
            if (!act2FanfareFiredRef.current && hydrated.plan.won && typeof band?.cue === 'function') {
              act2FanfareFiredRef.current = true;
              band.cue('star', { amount: Math.max(1, hydrated.plan.stars) });
            }
          }
          return;
        }
        let targetIdx = 0;
        for (let i = 0; i < hydrated.clips.length; i++) {
          if (ms >= hydrated.clips[i].startMs) targetIdx = i;
        }
        if (stateRef.current.act !== 'highlights') {
          stateRef.current.act = 'highlights';
          setAct('highlights');
        }
        if (stateRef.current.clipIdx !== targetIdx) {
          stateRef.current.clipIdx = targetIdx;
          setClipIdx(targetIdx);
        }
      },
      renderAudioWavBase64: async () => {
        if (!audioSessionRef.current) return null;
        return await audioSessionRef.current.renderWavBase64();
      },
    };
    return () => {
      delete window.__nshapesClipControl;
    };
  }, [hydrated, loadError]);

  const activeClip =
    hydrated?.ok && hydrated.plan.clips.length > 0
      ? hydrated.plan.clips[Math.min(clipIdx, hydrated.plan.clips.length - 1)]
      : null;

  const activeSchedule =
    hydrated?.ok && hydrated.schedules.length > 0
      ? hydrated.schedules[Math.min(clipIdx, hydrated.schedules.length - 1)]
      : null;

  const replayDriver = useMemo<AdventureRunReplayDriver | null>(() => {
    if (!hydrated?.ok || !activeClip?.snapshot.stateBefore) return null;
    const action = activeClip.snapshot.action;
    const boardBefore = activeClip.snapshot.stateBefore.board;
    const actionSlots =
      action && (action.type === 'MATCH' || action.type === 'GRACE_SAVE')
        ? action.cards
            .slice(0, 3)
            .map(c => boardBefore.findIndex(bc => bc.id === c.id))
            .filter(idx => idx >= 0)
        : [];
    const selectedSlots =
      actionSlots.length > 0
        ? actionSlots
        : activeClip.snapshot.events.find(e => e.slots && e.slots.length >= 3)?.slots ?? [];
    return {
      initialState: activeClip.snapshot.stateBefore,
      action,
      selectedSlots,
      pickSchedule: activeSchedule,
      loadoutOverride: hydrated.frozenWardrobe,
      // Keep AdventureRun's top-right HUD 100% 1:1 (real timer, ★★★ goal & move counter stay untouched;
      // the highlight callout badge lives cleanly in our dark top masthead bar).
      highlightBadge: null,
      speed: activeClip.speed,
      cleanStage: true,
      suppressMusic: true,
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
    return (
      <View style={st.fallbackRoot} testID="clip-render-error">
        <Text style={st.fallbackText}>{loadError ?? (!hydrated?.ok ? hydrated?.error : '')}</Text>
      </View>
    );
  }

  if (!hydrated) {
    return (
      <View style={st.fallbackRoot} testID="clip-render-loading">
        <Text style={st.fallbackText}>Loading clip…</Text>
      </View>
    );
  }

  const { plan, parsedBundle, frozenWardrobe } = hydrated;
  const totalSteps = plan.clips.length + 1;
  const activeStep = act === 'highlights' ? Math.min(clipIdx, plan.clips.length - 1) : plan.clips.length;
  const fallbackWeapons = plan.clips[plan.clips.length - 1]?.snapshot.weapons ?? [];

  return (
    <View style={st.root} testID="clip-render-stage">
      {act === 'highlights' && activeClip && replayDriver ? (
        <View style={st.act1Wrap} testID="clip-render-act1">
          {/* Ultra-slim 22px progress & battle masthead */}
          <View style={st.masthead}>
            <View style={st.stepTrack}>
              {Array.from({ length: totalSteps }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    st.stepSeg,
                    i < activeStep && st.stepSegDone,
                    i === activeStep && st.stepSegActive,
                  ]}
                />
              ))}
            </View>
            <View style={st.mastheadRow}>
              <Text style={st.mastheadEyebrow} numberOfLines={1}>
                {plan.bannerText}
              </Text>
              <View style={st.mastheadBadges} testID="replay-stage-highlight-badge">
                <View
                  style={[
                    st.mastheadHighlightPill,
                    activeClip.role === 'clincher' && st.mastheadHighlightPillClincher,
                  ]}
                >
                  <Text
                    style={[
                      st.mastheadHighlightText,
                      activeClip.role === 'clincher' && st.mastheadHighlightTextClincher,
                    ]}
                    numberOfLines={1}
                  >
                    {activeClip.badge} · {Math.round(activeClip.damage)} DMG
                  </Text>
                </View>
                <View style={st.clipPill}>
                  <Text style={st.clipPillText} numberOfLines={1}>
                    {activeClip.clipNumber}/{activeClip.totalClips}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* 100% REAL LIVE AdventureRun — exact same UI, cards, HUD, anchors, FX & audio */}
          <View style={st.gameContainer} pointerEvents="none">
            {playbackStarted ? (
              <LazyScreenBoundary>
                <LazyAdventureRun
                  key={`clip-${activeClip.clipNumber}-${activeClip.moveIndex}`}
                  level={parsedBundle.level}
                  save={parsedBundle.save}
                  seed={parsedBundle.recording.seed}
                  onFinish={noop}
                  onQuit={noop}
                  onRestart={noop}
                  onCoachMarkSeen={noop}
                  effects
                  initialIsRetry
                  replayDriver={replayDriver}
                />
              </LazyScreenBoundary>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={[st.act2Wrap, isWide && st.act2WrapWide]} testID="clip-render-act2">
          <View style={[st.act2HeroCol, isWide && st.act2HeroColWide]}>
            <BattleResultsHeroBand
              won={plan.won}
              sunburstStars={plan.mode === 'adventure' ? plan.stars : plan.won ? 3 : 0}
              reduced={false}
              bannerText={plan.bannerText}
              title={plan.title}
              titleCompact={!isWide && winH < 760}
              reelCompact={!isWide && winH < 760}
              subtitle={plan.subtitle}
              matchup={{
                fighter: plan.fighter,
                health: 3,
                maxHealth: 3,
                won: plan.won,
                cheer: plan.won,
                stars: plan.stars,
                loadoutOverride: frozenWardrobe,
                foe: {
                  name: plan.foeName,
                  icon: plan.foeIcon,
                  tier: plan.foeTier,
                },
                foeKnockedOut: plan.won,
                koTagText: 'K.O.!',
              }}
            >
              {plan.mode === 'adventure' && <StarRow stars={plan.stars} max={3} size={18} />}
              <BattleResultsScoreStrip
                tiles={scoreTiles}
                delayStartMs={80}
                reduced={false}
                testID="clip-render-score-strip"
              />
            </BattleResultsHeroBand>
          </View>

          <View style={[st.act2GraphCol, isWide && st.act2GraphColWide]}>
            {plan.damageStory ? (
              <LazyScreenBoundary>
                <LazyBattleDamageStory
                  story={plan.damageStory}
                  title={
                    plan.damageStory.xAxisMode === 'floors'
                      ? 'CLIMB BREAKDOWN'
                      : 'DAMAGE & BUILD'
                  }
                  weaponBuilds={plan.weaponBuilds}
                  equippedEvolutions={plan.equippedEvolutions}
                  unlockedEvolutionIds={plan.unlockedEvolutionIds}
                  allEvolutionsUnlocked={plan.allEvolutionsUnlocked}
                  startDelayMs={140}
                  active
                  reduced={false}
                  defaultExpanded
                  reelMode
                  testID="clip-render-damage-story"
                />
              </LazyScreenBoundary>
            ) : fallbackWeapons.length > 0 ? (
              <View style={st.fallbackBuildBox}>
                <Text style={st.fallbackBuildTitle}>BUILD LOADOUT</Text>
                <LazyScreenBoundary>
                  <LazyGearBelt
                    weapons={fallbackWeapons}
                    evolutions={[]}
                    width={Math.min(360, winW - 32)}
                    onInspect={noop}
                  />
                </LazyScreenBoundary>
              </View>
            ) : null}
          </View>
        </View>
      )}

      {/* Slim TrioEvo Watermark Footer */}
      <View style={st.footer}>
        <Text style={st.footerBrand} numberOfLines={1}>
          TRIOEVO
        </Text>
        <Text style={st.footerCode} numberOfLines={1}>
          {plan.replayId && plan.replayId !== 'CLIP'
            ? `REPLAY #${plan.replayId}`
            : plan.displayName.toUpperCase()}
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.paperBeige,
    overflow: 'hidden',
  },
  fallbackRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1C1917',
    padding: 24,
  },
  fallbackText: {
    color: COLORS.canvasWhite,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  act1Wrap: {
    flex: 1,
    minHeight: 0,
  },
  masthead: {
    backgroundColor: '#1C1917',
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 4,
    gap: 3,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.actionYellow,
  },
  stepTrack: {
    flexDirection: 'row',
    gap: 4,
    height: 3,
  },
  stepSeg: {
    flex: 1,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  stepSegDone: {
    backgroundColor: COLORS.logicTeal,
  },
  stepSegActive: {
    backgroundColor: COLORS.actionYellow,
  },
  mastheadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mastheadEyebrow: {
    flex: 1,
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.0,
    color: COLORS.actionYellow,
  },
  mastheadBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  mastheadHighlightPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.55)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  mastheadHighlightPillClincher: {
    backgroundColor: '#9F1239',
    borderColor: COLORS.actionYellow,
  },
  mastheadHighlightText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: COLORS.canvasWhite,
  },
  mastheadHighlightTextClincher: {
    color: COLORS.actionYellow,
  },
  clipPill: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  clipPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: INK,
  },
  gameContainer: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    overflow: 'hidden',
  },
  act2Wrap: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.paperBeige,
  },
  act2WrapWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  act2HeroCol: {
    flexShrink: 0,
  },
  act2HeroColWide: {
    flex: 0.92,
    justifyContent: 'center',
    backgroundColor: '#1C1917',
  },
  act2GraphCol: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  act2GraphColWide: {
    flex: 1.08,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  fallbackBuildBox: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  fallbackBuildTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#1C1917',
    borderTopWidth: 1.5,
    borderTopColor: COLORS.actionYellow,
    gap: 8,
  },
  footerBrand: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: COLORS.actionYellow,
  },
  footerCode: {
    flexShrink: 1,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: 'rgba(255,253,247,0.88)',
  },
});
