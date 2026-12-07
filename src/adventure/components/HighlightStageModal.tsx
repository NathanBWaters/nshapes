/**
 * Slow-motion visual highlight playback modal (`HighlightStageModal`).
 *
 * Reconstructs any logged Set move on the unified live-fidelity
 * `BattleReplayStage` driven by `useReplayStageController` (real combat audio,
 * 16-bone fighter & enemy reactions, combat shake, Dopamine Max VFX, and
 * `fxClock` at `0.5×`/`1×` with leak-proof restoration on close/unmount).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS } from '@/utils/colors';
import { AnchorsProvider } from '../fx';
import { useReplayStageController } from '../fx/useReplayStageController';
import { buildPreviewRunState, type MoveSnapshot } from '../engine/replay';
import BattleReplayStage from './BattleReplayStage';
import { INK } from './ui';

export type HighlightSpeed = 0.5 | 1;

interface Props {
  visible: boolean;
  snapshot: MoveSnapshot | null;
  onClose: () => void;
  /** Optional highlight stepping across match highlights inside Detailed Game View */
  stepLabel?: string;
  canPrev?: boolean;
  canNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  testID?: string;
}

const HighlightStageModal: React.FC<Props> = ({
  visible,
  snapshot,
  onClose,
  stepLabel,
  canPrev = false,
  canNext = false,
  onPrev,
  onNext,
  testID = 'highlight-stage-modal',
}) => {
  const insets = useSafeAreaInsets();
  const [speed, setSpeed] = useState<HighlightSpeed>(0.5);
  const [playNonce, setPlayNonce] = useState(0);
  const speedRef = useRef<HighlightSpeed>(speed);
  speedRef.current = speed;

  const lastSnapshotRef = useRef<MoveSnapshot | null>(snapshot);
  if (snapshot) lastSnapshotRef.current = snapshot;
  const activeSnapshot = snapshot ?? lastSnapshotRef.current;

  const weaponIds = useMemo(
    () => (activeSnapshot ? activeSnapshot.weapons.map(w => w.id) : []),
    [activeSnapshot],
  );

  const controller = useReplayStageController({
    active: visible && Boolean(snapshot),
    speed,
    fighter: activeSnapshot?.fighter,
    weaponIds,
    combo: activeSnapshot?.entry.set?.combo ?? 0,
  });
  const { anchors, fx, fighterReaction, enemyReaction, shakeStyle, playEvents, reducedMotion } = controller;

  const playOnce = useCallback(
    (overrideSpeed?: HighlightSpeed) => {
      if (!snapshot) return;
      const activeSpeed = overrideSpeed ?? speedRef.current;
      playEvents(snapshot.events, {
        weapons: snapshot.weapons,
        combo: snapshot.entry.set?.combo ?? 0,
        fighter: snapshot.fighter,
        speed: activeSpeed,
        resetFirst: true,
      });
      setPlayNonce(n => n + 1);
    },
    [snapshot, playEvents],
  );

  // Auto-play ONCE when opened or when stepping to a new snapshot (never looping!)
  useEffect(() => {
    if (!visible || !snapshot) return;
    const t = setTimeout(() => {
      playOnce();
    }, 80);
    return () => {
      clearTimeout(t);
    };
  }, [visible, snapshot, playOnce]);

  const activeIgnition = useMemo(() => {
    if (!snapshot?.ignition) return null;
    return { ...snapshot.ignition, id: snapshot.ignition.id * 1000 + playNonce };
  }, [snapshot?.ignition, playNonce]);

  const previewRun = useMemo(
    () => (activeSnapshot ? buildPreviewRunState(activeSnapshot) : undefined),
    [activeSnapshot],
  );

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(
    visible && Boolean(snapshot),
    { travelY: 28 },
  );

  const selectedSlots = useMemo(() => {
    const lead = activeSnapshot?.events.find(
      ev => (ev.type === 'hit' || ev.type === 'rainbow' || ev.type === 'surge_hit') && ev.slots && ev.slots.length > 0,
    );
    return lead?.slots;
  }, [activeSnapshot]);

  if (!rendered || !activeSnapshot) return null;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID={testID}>
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 12,
            paddingLeft: Math.max(12, insets.left),
            paddingRight: Math.max(12, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]} />
        <AnchorsProvider value={anchors} skipFoeJump>
          <Animated.View style={[st.card, panelStyle]}>
            {/* Header */}
            <View style={st.header}>
              <Icon name="lorc/bright-explosion" size={18} color={COLORS.impactOrange} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.eyebrow}>
                  HIGHLIGHT REPLAY{stepLabel ? ` · ${stepLabel}` : ''} · {reducedMotion ? 'STATIC' : `${speed}×`}
                </Text>
                <Text style={st.title} numberOfLines={1}>
                  {activeSnapshot.entry.damage} dmg vs {activeSnapshot.foeName}
                </Text>
              </View>
              <TouchableOpacity
                testID="highlight-close"
                onPress={onClose}
                style={st.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close highlight replay"
              >
                <Icon name="lorc/cross-mark" size={16} color={INK} />
              </TouchableOpacity>
            </View>

            <Animated.View style={[st.bodyWrap, contentStyle]}>
              <ScrollView style={st.bodyScroll} bounces={false}>
                {/* Shared Unified Live-Fidelity Real-React Battle Replay Stage */}
                <BattleReplayStage
                  anchors={anchors}
                  fx={fx}
                  fighter={activeSnapshot.fighter}
                  loadoutOverride={activeSnapshot.loadout}
                  fighterReaction={fighterReaction}
                  foeName={activeSnapshot.foeName}
                  foeIcon={activeSnapshot.foeIcon}
                  foeTier={activeSnapshot.foeTier ?? 1}
                  enemyReaction={enemyReaction}
                  biomeId={activeSnapshot.biomeId}
                  foeHpBefore={activeSnapshot.foeHpBefore}
                  foeHpAfter={activeSnapshot.foeHpAfter}
                  foeMaxHp={activeSnapshot.foeMaxHp}
                  weapons={activeSnapshot.weapons}
                  weaponEvolutions={activeSnapshot.weaponEvolutions}
                  boardCards={activeSnapshot.boardBefore}
                  connections={activeSnapshot.connections}
                  slotBonus={activeSnapshot.slotBonus}
                  surgeActive={Boolean(activeSnapshot.surge?.active)}
                  selectedSlots={selectedSlots}
                  ignition={activeIgnition}
                  previewRun={previewRun}
                  playNonce={playNonce}
                  shakeStyle={shakeStyle}
                  animateAvatars
                  cardsPaused
                  reducedMotion={reducedMotion}
                  testID="highlight-fx-stage"
                />
              </ScrollView>

              {/* Controls: Prev/Next highlight stepping + 0.5×/1× toggle + Replay */}
              <View style={st.controls}>
                {(onPrev || onNext) && (
                  <View style={st.stepRow}>
                    <TouchableOpacity
                      testID="highlight-prev"
                      onPress={onPrev}
                      disabled={!canPrev}
                      style={[st.stepBtn, !canPrev && st.stepBtnDisabled]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel="Previous highlight"
                    >
                      <Text style={st.stepBtnText}>◀ Prev</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      testID="highlight-next"
                      onPress={onNext}
                      disabled={!canNext}
                      style={[st.stepBtn, !canNext && st.stepBtnDisabled]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel="Next highlight"
                    >
                      <Text style={st.stepBtnText}>Next ▶</Text>
                    </TouchableOpacity>
                  </View>
                )}
                <View style={st.speedRow}>
                  {([0.5, 1] as const).map(s => (
                    <TouchableOpacity
                      key={s}
                      testID={`highlight-speed-${s}`}
                      onPress={() => {
                        setSpeed(s);
                        playOnce(s);
                      }}
                      style={[st.speedPill, speed === s && st.speedPillOn]}
                      activeOpacity={0.85}
                      accessibilityState={{ selected: speed === s }}
                    >
                      <Text style={[st.speedText, speed === s && st.speedTextOn]}>
                        {s === 0.5 ? '0.5×' : '1×'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity
                  testID="highlight-replay"
                  onPress={() => playOnce()}
                  style={st.replayBtn}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Replay highlight"
                >
                  <Icon name="lorc/cycle" size={15} color={INK} />
                  <Text style={st.replayBtnText}>Replay</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          </Animated.View>
        </AnchorsProvider>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  backdropScrim: {
    backgroundColor: 'rgba(18,18,18,0.72)',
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
    borderBottomColor: INK,
  },
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: INK,
    opacity: 0.72,
  },
  title: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    backgroundColor: COLORS.paperBeige,
    borderTopWidth: 2,
    borderTopColor: INK,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 5,
  },
  stepBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  stepBtnDisabled: {
    opacity: 0.35,
  },
  stepBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  speedRow: {
    flexDirection: 'row',
    gap: 6,
  },
  speedPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  speedPillOn: {
    backgroundColor: COLORS.logicTeal,
  },
  speedText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  speedTextOn: {
    color: COLORS.canvasWhite,
  },
  replayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  replayBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
});

export default HighlightStageModal;
