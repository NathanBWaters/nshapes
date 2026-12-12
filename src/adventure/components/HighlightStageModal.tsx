/**
 * Slow-motion visual highlight playback modal (`HighlightStageModal`).
 *
 * Reconstructs any logged Set move on the unified live-fidelity
 * `BattleReplayStage` driven by `useReplayStageController` (real combat audio,
 * 16-bone fighter & enemy reactions, combat shake, Dopamine Max VFX, and
 * `fxClock` at `0.5×`/`1×` with leak-proof restoration on close/unmount).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  PaperTextureLayer,
  ScallopedHeader,
  StitchedButton,
} from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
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
        turnDamage: snapshot.ignition?.turnDamage,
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
          <Animated.View style={[st.cardShell, panelStyle]}>
            <CorrugatedFrame
              radius={RADIUS.sheet}
              framePadding={7}
              corrugatedDepth={Platform.OS === 'web' ? 6 : 0}
              innerTone="cream"
              showStackedPages={false}
              style={st.cardFrame}
              innerStyle={st.cardInner}
            >
              {/* Scalloped Papercraft Theater Header */}
              <ScallopedHeader
                tone="gold"
                icon="lorc/bright-explosion"
                eyebrow={`HIGHLIGHT REPLAY${stepLabel ? ` · ${stepLabel}` : ''} · ${reducedMotion ? 'STATIC' : `${speed}×`}`}
                title={`${activeSnapshot.entry.damage} dmg vs ${activeSnapshot.foeName}`}
                onClose={onClose}
                closeTestID="highlight-close"
              />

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
                  <PaperTextureLayer tone="cream" opacity={0.42} />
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
                  <StitchedButton
                    testID="highlight-replay"
                    variant="gold"
                    size="sm"
                    icon="lorc/cycle"
                    label="Replay"
                    accessibilityLabel="Replay highlight"
                    onPress={() => playOnce()}
                  />
                </View>
              </Animated.View>
            </CorrugatedFrame>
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
    paddingHorizontal: 10,
  },
  backdropScrim: {
    backgroundColor: 'rgba(30, 22, 16, 0.72)',
  },
  cardShell: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '92%',
    flexShrink: 1,
  },
  cardFrame: {
    width: '100%',
    maxHeight: '100%',
    flexShrink: 1,
  },
  cardInner: {
    maxHeight: '100%',
    flexShrink: 1,
  },
  bodyWrap: {
    flexShrink: 1,
    minHeight: 0,
  },
  bodyScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  controls: {
    position: 'relative',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderTopColor: PAPER.kraftDark,
    overflow: 'hidden',
  },
  stepRow: {
    flexDirection: 'row',
    gap: 5,
    zIndex: 2,
  },
  stepBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6.5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  stepBtnDisabled: {
    opacity: 0.38,
  },
  stepBtnText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  speedRow: {
    flexDirection: 'row',
    gap: 6,
    zIndex: 2,
  },
  speedPill: {
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  speedPillOn: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
    borderBottomColor: '#113A34',
  },
  speedText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  speedTextOn: {
    color: COLORS.canvasWhite,
  },
});

export default HighlightStageModal;
