/**
 * Slow-motion visual highlight playback modal (`HighlightStageModal`).
 * Reconstructs any logged Set move on `BattleReplayStage` at 0.5×/1× via `useReplayStageController`.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperTextureLayer, ScallopedHeader, StitchedButton } from '@/components/papercraft';
import { SCREEN_INSTANT, useModalMotion } from '@/components/ScreenTransition';
import { COLORS, PAPER, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, MODAL_MOTION, MS, OVERLAP, reducedFadeMs } from '@/utils/motion';
import { AnchorsProvider } from '../fx';
import { useReplayStageController } from '../fx/useReplayStageController';
import { buildPreviewRunState, type MoveSnapshot } from '../engine/replay';
import BattleReplayStage from './BattleReplayStage';
import { bs } from './battleShared';
import { INK, TactilePressable } from './ui';

export type HighlightSpeed = 0.5 | 1;

interface Props {
  visible: boolean;
  snapshot: MoveSnapshot | null;
  onClose: () => void;
  stepLabel?: string;
  canPrev?: boolean;
  canNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  testID?: string;
}

const HighlightStageModal: React.FC<Props> = ({
  visible, snapshot, onClose, stepLabel, canPrev = false, canNext = false, onPrev, onNext, testID = 'highlight-stage-modal',
}) => {
  const insets = useSafeAreaInsets();
  const [speed, setSpeed] = useState<HighlightSpeed>(0.5);
  const [playNonce, setPlayNonce] = useState(0);
  const speedRef = useRef<HighlightSpeed>(speed);
  speedRef.current = speed;

  const lastSnapshotRef = useRef<MoveSnapshot | null>(snapshot);
  if (snapshot) lastSnapshotRef.current = snapshot;
  const activeSnapshot = snapshot ?? lastSnapshotRef.current;

  const weaponIds = useMemo(() => (activeSnapshot ? activeSnapshot.weapons.map(w => w.id) : []), [activeSnapshot]);
  const { anchors, fx, fighterReaction, enemyReaction, shakeStyle, playEvents, reducedMotion } = useReplayStageController({
    active: visible && Boolean(snapshot),
    speed,
    fighter: activeSnapshot?.fighter,
    weaponIds,
    combo: activeSnapshot?.entry.set?.combo ?? 0,
  });

  const playOnce = useCallback((overrideSpeed?: HighlightSpeed) => {
    if (!snapshot) return;
    playEvents(snapshot.events, {
      weapons: snapshot.weapons,
      combo: snapshot.entry.set?.combo ?? 0,
      fighter: snapshot.fighter,
      speed: overrideSpeed ?? speedRef.current,
      resetFirst: true,
      turnDamage: snapshot.ignition?.turnDamage,
    });
    setPlayNonce(n => n + 1);
  }, [snapshot, playEvents]);

  useEffect(() => {
    if (!visible || !snapshot) return;
    const settleDelayMs = SCREEN_INSTANT
      ? OVERLAP.primaryMs
      : reducedMotion
        ? reducedFadeMs(MS.feedback)
        : MODAL_MOTION.enterMs + OVERLAP.uiContentMs;
    const t = setTimeout(() => playOnce(), settleDelayMs);
    return () => clearTimeout(t);
  }, [visible, snapshot, reducedMotion, playOnce]);

  const activeIgnition = useMemo(
    () => (snapshot?.ignition ? { ...snapshot.ignition, id: snapshot.ignition.id * 1000 + playNonce } : null),
    [snapshot?.ignition, playNonce],
  );
  const previewRun = useMemo(() => (activeSnapshot ? buildPreviewRunState(activeSnapshot) : undefined), [activeSnapshot]);
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible && Boolean(snapshot), { travelY: 28 });
  const selectedSlots = useMemo(
    () => activeSnapshot?.events.find(ev => (ev.type === 'hit' || ev.type === 'rainbow' || ev.type === 'surge_hit') && ev.slots?.length)?.slots,
    [activeSnapshot],
  );

  if (!rendered || !activeSnapshot) return null;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID={testID}>
      <View
        style={[st.backdrop, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, paddingLeft: Math.max(12, insets.left), paddingRight: Math.max(12, insets.right) }]}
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
              <Animated.View style={[st.bodyWrap, contentStyle]}>
                <ScallopedHeader
                  tone="gold"
                  icon="lorc/bright-explosion"
                  eyebrow={`HIGHLIGHT REPLAY${stepLabel ? ` · ${stepLabel}` : ''} · ${reducedMotion ? 'STATIC' : `${speed}×`}`}
                  title={`${activeSnapshot.entry.damage.toLocaleString()} damage vs ${activeSnapshot.foeName}`}
                  onClose={onClose}
                  closeTestID="highlight-close"
                />
                <ScrollView style={st.bodyWrap} bounces={false}>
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

                <View style={st.controls}>
                  <PaperTextureLayer tone="cream" opacity={0.42} />
                  {(onPrev || onNext) && (
                    <View style={st.stepRow}>
                      {[
                        { testID: 'highlight-prev', label: '◀ Prev', a11y: 'Previous highlight', disabled: !canPrev, onPress: onPrev },
                        { testID: 'highlight-next', label: 'Next ▶', a11y: 'Next highlight', disabled: !canNext, onPress: onNext },
                      ].map(b => (
                        <TactilePressable
                          key={b.testID}
                          testID={b.testID}
                          onPress={b.onPress}
                          disabled={b.disabled}
                          translateY={BTN_PRESS.smallTranslateY}
                          style={[bs.creamBtn, st.stepBtn, b.disabled && st.stepBtnDisabled]}
                          accessibilityRole="button"
                          accessibilityLabel={b.a11y}
                        >
                          <Text style={st.stepBtnText}>{b.label}</Text>
                        </TactilePressable>
                      ))}
                    </View>
                  )}
                  <View style={st.speedRow}>
                    {([0.5, 1] as const).map(s => (
                      <TactilePressable
                        key={s}
                        testID={`highlight-speed-${s}`}
                        onPress={() => { setSpeed(s); playOnce(s); }}
                        translateY={BTN_PRESS.smallTranslateY}
                        style={[bs.creamBtn, st.speedPill, speed === s && st.speedPillOn]}
                        accessibilityState={{ selected: speed === s }}
                      >
                        <Text style={[st.speedText, speed === s && st.speedTextOn]}>{s === 0.5 ? '0.5×' : '1×'}</Text>
                      </TactilePressable>
                    ))}
                  </View>
                  <StitchedButton testID="highlight-replay" variant="gold" size="sm" icon="lorc/cycle" label="Replay" accessibilityLabel="Replay highlight" onPress={() => playOnce()} />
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
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  backdropScrim: { backgroundColor: 'rgba(30, 22, 16, 0.72)' },
  cardShell: { width: '100%', maxWidth: 460, maxHeight: '92%', flexShrink: 1 },
  cardFrame: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  cardInner: { maxHeight: '100%', flexShrink: 1 },
  bodyWrap: { flexShrink: 1, minHeight: 0 },
  controls: { position: 'relative', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10, backgroundColor: PAPER.creamDeep, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: PAPER.kraftDark, overflow: 'hidden' },
  stepRow: { flexDirection: 'row', gap: 5, zIndex: 2 },
  stepBtn: { paddingHorizontal: 9, paddingVertical: 6.5 },
  stepBtnDisabled: { opacity: 0.38 },
  stepBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  speedRow: { flexDirection: 'row', gap: 6, zIndex: 2 },
  speedPill: { paddingHorizontal: 10, paddingVertical: 6.5 },
  speedPillOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark, borderBottomColor: '#113A34' },
  speedText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  speedTextOn: { color: COLORS.canvasWhite },
});

export default HighlightStageModal;
