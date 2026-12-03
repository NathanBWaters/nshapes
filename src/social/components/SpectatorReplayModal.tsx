/**
 * Live Visual Spectator Replay Player (`SpectatorReplayModal`).
 *
 * Reconstructs any recorded Adventure or Starfall Summit fight step-by-step on
 * the real animated board + `FxStage` + `FighterAvatar` + `EnemyAvatar` +
 * `GearBelt` + `MultiplierIgnition` with live Web Audio.
 *
 * Controls:
 *  - Play / Pause & Restart
 *  - Speed selector (`0.5×`, `1×`, `2×`)
 *  - 1-tap "Jump to Biggest Hit"
 *  - Tappable Build Strip (reuses `WeaponExplainer.tsx`)
 *  - "Copy Build" & "Challenge This Run"
 *  - Optional "Save Video" trigger (Phase 2 on-device highlight capture)
 *
 * Battery & Lifecycle compliant:
 *  - Gates timer strictly on `useAppActive()`, registers via `registerInterval`,
 *    and restores `fxClock.slow` on close/unmount.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CharacterName, Weapon } from '@/types';
import Card from '@/components/Card';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { registerInterval } from '@/utils/perfWatchdog';
import { sfx } from '@/audio';
import { getLevel } from '@/adventure/data/levels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import { createRun, runReducer, type RunAction } from '@/adventure/engine/run';
import { type FightRecording, type RecordedAction } from '@/adventure/engine/replay';
import type { LevelDef, RunEvent, RunState } from '@/adventure/types';
import {
  Anchor,
  AnchorsProvider,
  FxStage,
  GearBelt,
  MultiplierIgnition,
  fxClock,
  scriptFor,
  useAnchors,
  useFightFx,
} from '@/adventure/fx';
import { INK } from '@/adventure/components/ui';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { buildAllLiveEvolutions } from '@/adventure/ui/evolutionViewModel';
import { hydrateReplaySaveSnapshot } from '../pace';
import { formatClearTime, type SocialReplayResponse } from '../protocol';

export type SpectatorSpeed = 0.5 | 1 | 2;

/** Inflate squeezed card references against live RunState (mirrors replay.ts). */
function inflateAction(v: unknown, s: Pick<RunState, 'board' | 'deck'>): unknown {
  const cardAt = (place: string) =>
    place[0] === 'b'
      ? s.board[Number(place.slice(1))]
      : place[0] === 'd'
        ? s.deck[Number(place.slice(1))]
        : undefined;

  if (typeof v === 'string') return v.startsWith('@') ? cardAt(v.slice(1))?.id ?? v : v;
  if (Array.isArray(v)) return v.map(x => inflateAction(x, s));
  if (typeof v === 'object' && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o.$c === 'string') return cardAt(o.$c);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) {
      if (k !== '$id') out[k] = inflateAction(x, s);
    }
    if (typeof o.$id === 'string') out.id = cardAt(o.$id)?.id ?? o.$id;
    return out;
  }
  return v;
}

interface TimelineFrame {
  stepIndex: number;
  atMs: number;
  state: RunState;
  newEvents: RunEvent[];
  isSetAction: boolean;
}

function buildSpectatorTimeline(replay: SocialReplayResponse): {
  frames: TimelineFrame[];
  peakFrameIndex: number;
  totalMs: number;
} | null {
  if (!replay.replayBundle?.recordingJson) return null;
  let rec: FightRecording;
  try {
    rec = JSON.parse(replay.replayBundle.recordingJson) as FightRecording;
  } catch {
    return null;
  }
  if (!rec || !Array.isArray(rec.actions)) return null;

  let level: LevelDef | null = null;
  if (replay.replayBundle.levelSnapshotJson) {
    try {
      level = JSON.parse(replay.replayBundle.levelSnapshotJson) as LevelDef;
    } catch {
      level = null;
    }
  }
  if (!level) {
    const levelId = replay.build.levelId ?? replay.scope.replace(/^adventure:/, '');
    try {
      level = getLevel(levelId);
    } catch {
      return null;
    }
  }

  let saveSnapshot: Record<string, unknown> | null = null;
  if (replay.replayBundle.saveSnapshotJson) {
    try {
      saveSnapshot = JSON.parse(replay.replayBundle.saveSnapshotJson) as Record<string, unknown>;
    } catch {
      saveSnapshot = null;
    }
  }
  const save = hydrateReplaySaveSnapshot(saveSnapshot);

  let state = createRun(level, save, {
    seed: rec.seed,
    relief: resolveRunReliefOptions(level, save),
  });
  const frames: TimelineFrame[] = [
    {
      stepIndex: 0,
      atMs: 0,
      state,
      newEvents: [],
      isSetAction: false,
    },
  ];

  // Step through recorded actions, coalescing consecutive TICKs cleanly so playback stays crisp
  let peakDmg = -1;
  let peakFrameIndex = 0;

  for (const entry of rec.actions as RecordedAction[]) {
    if ('type' in entry && entry.type === 'TICK') {
      const prevSeq = state.eventSeq;
      for (let i = 0; i < entry.n; i++) {
        state = runReducer(state, { type: 'TICK', ms: entry.ms });
      }
      const evs = state.events.filter(ev => ev.id > prevSeq);
      if (evs.length > 0 || state.elapsedMs - frames[frames.length - 1].atMs >= 400) {
        frames.push({
          stepIndex: frames.length,
          atMs: state.elapsedMs,
          state,
          newEvents: evs,
          isSetAction: false,
        });
      }
      continue;
    }

    if ('a' in entry) {
      const prevSeq = state.eventSeq;
      const prevLogLen = state.log.length;
      const inflated = inflateAction(entry.a, state) as RunAction;
      state = runReducer(state, inflated);
      const evs = state.events.filter(ev => ev.id > prevSeq);
      const isSetAction = inflated.type === 'MATCH' || state.log.length > prevLogLen;
      const latestLog = state.log.length > prevLogLen ? state.log[state.log.length - 1] : null;
      const frameIdx = frames.length;
      frames.push({
        stepIndex: frameIdx,
        atMs: Math.max(entry.at, state.elapsedMs),
        state,
        newEvents: evs,
        isSetAction,
      });
      if (latestLog && latestLog.damage > peakDmg) {
        peakDmg = latestLog.damage;
        peakFrameIndex = frameIdx;
      }
    }
  }

  const totalMs = Math.max(1000, frames[frames.length - 1]?.atMs ?? state.elapsedMs);
  return { frames, peakFrameIndex, totalMs };
}

interface Props {
  visible: boolean;
  replay: SocialReplayResponse | null;
  onClose: () => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onChallenge?: (replay: SocialReplayResponse) => void;
  onSaveVideo?: (params: {
    replay: SocialReplayResponse;
    stageRef: React.RefObject<View | null>;
    jumpToPeak: () => void;
  }) => void;
  savingVideo?: boolean;
  videoProgress?: number;
  testID?: string;
}

const SpectatorReplayModal: React.FC<Props> = ({
  visible,
  replay,
  onClose,
  onCopyBuild,
  onChallenge,
  onSaveVideo,
  savingVideo = false,
  videoProgress = 0,
  testID = 'spectator-replay-modal',
}) => {
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const anchors = useAnchors();
  const stageContainerRef = useRef<View | null>(null);
  const [stageSize, setStageSize] = useState({ w: 340, h: 360 });
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<SpectatorSpeed>(1);
  const [frameIdx, setFrameIdx] = useState(0);
  const [inspectedWeapon, setInspectedWeapon] = useState<Weapon | null>(null);
  const savedSlowRef = useRef<number | null>(null);
  const clockMsRef = useRef(0);

  const fx = useFightFx({ anchors, reduced: reducedMotion });

  const timeline = useMemo(() => (replay ? buildSpectatorTimeline(replay) : null), [replay]);

  // Reset when a new replay opens
  useEffect(() => {
    if (!visible || !timeline) return;
    setFrameIdx(0);
    clockMsRef.current = 0;
    setPlaying(true);
  }, [visible, replay?.replayId, timeline]);

  // Sync fxClock.slow and restore cleanly on close/unmount
  useEffect(() => {
    if (!visible) {
      if (savedSlowRef.current !== null) {
        fxClock.slow = savedSlowRef.current;
        savedSlowRef.current = null;
      }
      return;
    }
    if (savedSlowRef.current === null) {
      savedSlowRef.current = fxClock.slow;
    }
    fxClock.slow = reducedMotion ? 1 : speed === 0.5 ? 2 : speed === 2 ? 0.55 : 1;
    return () => {
      if (savedSlowRef.current !== null) {
        fxClock.slow = savedSlowRef.current;
        savedSlowRef.current = null;
      }
    };
  }, [visible, speed, reducedMotion]);

  const triggerFrameFx = useCallback(
    (frame: TimelineFrame) => {
      if (frame.newEvents.length === 0) return;
      const script = scriptFor(frame.newEvents, {
        weapons: frame.state.weapons,
        reduced: reducedMotion,
      });
      fx.play(script);
    },
    [fx, reducedMotion],
  );

  // Playback ticker strictly gated on `visible && playing && appActive` and registered with perfWatchdog
  useEffect(() => {
    if (!visible || !playing || !appActive || !timeline) return;
    const STEP_MS = 50;
    const id = setInterval(() => {
      clockMsRef.current += STEP_MS * speed;
      setFrameIdx(prev => {
        if (prev >= timeline.frames.length - 1) {
          setPlaying(false);
          return prev;
        }
        let next = prev;
        while (
          next + 1 < timeline.frames.length &&
          timeline.frames[next + 1].atMs <= clockMsRef.current
        ) {
          next += 1;
          // Stop on player set beats so every Set's visual cascade plays visibly
          if (timeline.frames[next].isSetAction) {
            clockMsRef.current = timeline.frames[next].atMs;
            break;
          }
        }
        if (next !== prev) {
          triggerFrameFx(timeline.frames[next]);
        }
        return next;
      });
    }, STEP_MS);
    const unregister = registerInterval('SpectatorReplayModal.playback');
    return () => {
      unregister();
      clearInterval(id);
    };
  }, [visible, playing, appActive, speed, timeline, triggerFrameFx]);

  const handleRestart = useCallback(() => {
    sfx('click');
    clockMsRef.current = 0;
    setFrameIdx(0);
    setPlaying(true);
  }, []);

  const handleJumpToPeak = useCallback(() => {
    if (!timeline) return;
    sfx('confirm');
    const target = timeline.frames[timeline.peakFrameIndex];
    if (!target) return;
    clockMsRef.current = target.atMs;
    setFrameIdx(timeline.peakFrameIndex);
    triggerFrameFx(target);
    setPlaying(true);
  }, [timeline, triggerFrameFx]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(
    visible && Boolean(replay),
    { travelY: 28 },
  );

  if (!rendered || !replay) return null;

  const currentFrame = timeline?.frames[frameIdx] ?? null;
  const runState = currentFrame?.state ?? null;
  const boardCards = runState?.board.slice(0, 12) ?? [];
  const foeMaxHp = Math.max(1, runState?.foeMaxHp ?? 1);
  const foeHp = Math.max(0, runState?.foeHp ?? 0);
  const hpRatio = Math.max(0, Math.min(1, foeHp / foeMaxHp));
  const progressPct = timeline ? Math.min(100, Math.round((currentFrame!.atMs / timeline.totalMs) * 100)) : 0;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID={testID}>
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 10,
            paddingBottom: insets.bottom + 10,
            paddingLeft: Math.max(10, insets.left),
            paddingRight: Math.max(10, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]} />
        <AnchorsProvider value={anchors}>
          <Animated.View style={[st.card, panelStyle]}>
            {/* Header */}
            <View style={st.header}>
              <Icon name="delapouite/eye-target" size={18} color={INK} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.eyebrow} numberOfLines={1}>
                  SPECTATOR REPLAY · #{replay.replayId}
                </Text>
                <Text style={st.title} numberOfLines={1}>
                  {replay.displayName} · {replay.stats.dpm.toLocaleString('en-US')} DPM · {formatClearTime(replay.stats.clearMs)}
                </Text>
              </View>
              <TouchableOpacity
                testID="spectator-close"
                onPress={onClose}
                style={st.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close spectator replay"
              >
                <Icon name="lorc/cross-mark" size={16} color={INK} />
              </TouchableOpacity>
            </View>

            <Animated.View style={[st.bodyWrap, contentStyle]}>
              <ScrollView style={st.bodyScroll} bounces={false}>
              {!timeline || !runState ? (
                <View style={st.emptyStage}>
                  <Icon name="lorc/scroll-unfurled" size={32} color={INK} />
                  <Text style={st.emptyTitle}>No action tape attached to this run</Text>
                  <Text style={st.emptySub}>
                    You can still inspect {replay.displayName}'s build, copy it, or challenge their seed!
                  </Text>
                </View>
              ) : (
                <View
                  ref={stageContainerRef}
                  collapsable={false}
                  style={st.stage}
                  testID="spectator-fx-stage"
                  onLayout={e =>
                    setStageSize({
                      w: e.nativeEvent.layout.width,
                      h: e.nativeEvent.layout.height,
                    })
                  }
                >
                  <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />

                  {/* Compact HUD */}
                  <View style={st.hud}>
                    <View style={st.hudRow}>
                      <Anchor name="fighter">
                        <FighterAvatar
                          character={runState.fighter as CharacterName}
                          size={38}
                          framed
                          animate={!reducedMotion && playing}
                        />
                      </Anchor>
                      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                        <View style={st.hudMetaRow}>
                          <Text style={st.foeLabel} numberOfLines={1}>
                            {runState.foeName} · {Math.round(foeHp)} / {Math.round(foeMaxHp)} HP
                          </Text>
                          <Text style={st.clockText}>{formatClearTime(currentFrame!.atMs)}</Text>
                        </View>
                        <View style={st.hpTrack}>
                          <View style={[st.hpFill, { transform: [{ scaleX: hpRatio }] }]} />
                        </View>
                      </View>
                      <Anchor name="foe">
                        <View style={st.foeBox}>
                          <EnemyAvatar
                            enemy={{ name: runState.foeName, icon: runState.foeIcon, tier: runState.foe.tier }}
                            size={38}
                            lightweight
                          />
                        </View>
                      </Anchor>
                    </View>

                    {runState.weapons.length > 0 && (
                      <GearBelt
                        weapons={runState.weapons}
                        evolutions={buildAllLiveEvolutions(runState.weaponEvolutions)}
                        width={stageSize.w}
                        onInspect={w => setInspectedWeapon(w)}
                      />
                    )}

                    {runState.lastSetIgnition && (
                      <MultiplierIgnition
                        ignition={runState.lastSetIgnition}
                        run={runState}
                        enabled={!reducedMotion}
                      />
                    )}
                  </View>

                  {/* Live Animated Board */}
                  <View ref={anchors.ref('board')} collapsable={false} style={st.board}>
                    {[0, 1, 2, 3].map(row => (
                      <View key={row} style={st.boardRow}>
                        {[0, 1, 2].map(col => {
                          const idx = row * 3 + col;
                          const card = boardCards[idx];
                          return (
                            <View
                              key={idx}
                              ref={anchors.ref(`slot:${idx}`)}
                              collapsable={false}
                              onLayout={anchors.measure}
                              style={st.slot}
                            >
                              {card && <Card card={card} onClick={() => {}} disabled isPaused={!playing} />}
                            </View>
                          );
                        })}
                      </View>
                    ))}
                  </View>

                  <FxStage fx={fx} anchors={anchors} size={stageSize} />
                </View>
              )}
              </ScrollView>

              {/* Timeline Scrubber Bar */}
              {timeline && (
                <View style={st.progressTrack}>
                  <View style={[st.progressFill, { width: `${progressPct}%` }]} />
                </View>
              )}

              {/* Playback Controls */}
              {timeline && (
                <View style={st.controls}>
                  <View style={st.controlGroup}>
                    <TouchableOpacity
                      testID="spectator-play-pause"
                      onPress={() => {
                        sfx('click');
                        if (!playing && frameIdx >= timeline.frames.length - 1) {
                          handleRestart();
                        } else {
                          setPlaying(p => !p);
                        }
                      }}
                      style={st.pillBtn}
                      activeOpacity={0.85}
                    >
                      <Text style={st.pillBtnText}>{playing ? 'Pause' : 'Play'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity testID="spectator-restart" onPress={handleRestart} style={st.pillBtn} activeOpacity={0.85}>
                      <Icon name="lorc/cycle" size={14} color={INK} />
                    </TouchableOpacity>
                    {([0.5, 1, 2] as const).map(s => (
                      <TouchableOpacity
                        key={s}
                        testID={`spectator-speed-${s}`}
                        onPress={() => {
                          sfx('click');
                          setSpeed(s);
                        }}
                        style={[st.pillBtn, speed === s && st.pillBtnActive]}
                        activeOpacity={0.85}
                      >
                        <Text style={[st.pillBtnText, speed === s && st.pillBtnTextActive]}>{s}×</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <TouchableOpacity
                    testID="spectator-jump-peak"
                    onPress={handleJumpToPeak}
                    style={[st.pillBtn, st.peakBtn]}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/bright-explosion" size={13} color={INK} />
                    <Text style={st.pillBtnText}>Best Hit</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Action Footer: Copy Build, Challenge, Save Video */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.footerActions}>
                {onCopyBuild && replay.mode === 'adventure' && (
                  <TouchableOpacity
                    testID="spectator-copy-build"
                    onPress={() => onCopyBuild(replay)}
                    style={st.footerBtn}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/belt-buckles" size={14} color={INK} />
                    <Text style={st.footerBtnText}>Copy Build</Text>
                  </TouchableOpacity>
                )}
                {onChallenge && (
                  <TouchableOpacity
                    testID="spectator-challenge"
                    onPress={() => onChallenge(replay)}
                    style={[st.footerBtn, st.footerBtnGold]}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/crossed-swords" size={14} color={INK} />
                    <Text style={st.footerBtnText}>Challenge {replay.displayName}</Text>
                  </TouchableOpacity>
                )}
                {onSaveVideo && timeline && (
                  <TouchableOpacity
                    testID="spectator-save-video"
                    onPress={() =>
                      onSaveVideo({
                        replay,
                        stageRef: stageContainerRef,
                        jumpToPeak: handleJumpToPeak,
                      })
                    }
                    disabled={savingVideo}
                    style={[st.footerBtn, savingVideo && { opacity: 0.65 }]}
                    activeOpacity={0.85}
                  >
                    <Icon name="delapouite/sparkles" size={14} color={INK} />
                    <Text style={st.footerBtnText}>
                      {savingVideo ? `Saving ${Math.round(videoProgress * 100)}%…` : 'Save Highlight Video'}
                    </Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            </Animated.View>
          </Animated.View>
        </AnchorsProvider>
      </View>

      {/* Reuse single WeaponExplainer for inspecting any weapon in the build */}
      {inspectedWeapon && (
        <MotionModal visible interactive transparent onRequestClose={() => setInspectedWeapon(null)}>
          <View
            style={[
              st.explainerOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.explainerCard}>
              <ScrollView style={st.bodyScroll} bounces={false}>
                <WeaponExplainer
                  weapon={getArmoryWeapon(inspectedWeapon.id) ?? inspectedWeapon}
                  build={runState?.weaponBuilds?.[inspectedWeapon.id]}
                  evolutionMode="preview"
                  equippedEvolutionId={runState?.equippedEvolutions?.[inspectedWeapon.id] ?? null}
                  defaultOpen
                />
              </ScrollView>
              <TouchableOpacity
                style={st.explainerClose}
                onPress={() => setInspectedWeapon(null)}
                activeOpacity={0.85}
              >
                <Text style={st.explainerCloseText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </MotionModal>
      )}
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  backdropScrim: {
    backgroundColor: 'rgba(18,18,18,0.78)',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '92%',
    flexShrink: 1,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: INK,
    overflow: 'hidden',
  },
  bodyWrap: {
    flexShrink: 1,
    minHeight: 0,
  },
  bodyScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderColor: INK,
  },
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: INK,
    opacity: 0.72,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStage: {
    padding: 28,
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.paperBeige,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  emptySub: {
    fontSize: 12.5,
    color: '#57534E',
    textAlign: 'center',
  },
  stage: {
    backgroundColor: '#E8F3E4',
    position: 'relative',
    overflow: 'hidden',
  },
  hud: {
    backgroundColor: COLORS.canvasWhite,
    borderBottomWidth: 1.5,
    borderBottomColor: INK,
    padding: 8,
    gap: 6,
  },
  hudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hudMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  foeLabel: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  clockText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.logicTeal,
  },
  hpTrack: {
    height: 11,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: '#F1E9E0',
    overflow: 'hidden',
  },
  hpFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: COLORS.impactRed,
    transformOrigin: 'left center',
  },
  foeBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    paddingVertical: 8,
    paddingHorizontal: 32,
    gap: 5,
  },
  boardRow: {
    flexDirection: 'row',
    gap: 5,
  },
  slot: {
    flex: 1,
    aspectRatio: 1.05,
  },
  progressTrack: {
    height: 4,
    backgroundColor: '#E2DBD0',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.logicTeal,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: COLORS.paperBeige,
    borderTopWidth: 1.5,
    borderColor: INK,
    gap: 6,
  },
  controlGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  pillBtnActive: {
    backgroundColor: COLORS.logicTeal,
  },
  pillBtnText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  pillBtnTextActive: {
    color: COLORS.canvasWhite,
  },
  peakBtn: {
    backgroundColor: COLORS.actionYellow,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: COLORS.canvasWhite,
    borderTopWidth: 1.5,
    borderColor: INK,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  footerBtnGold: {
    backgroundColor: COLORS.actionYellow,
  },
  footerBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  explainerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18,18,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  explainerCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    flexShrink: 1,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: INK,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
  },
  explainerClose: {
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  explainerCloseText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
});

export default SpectatorReplayModal;
