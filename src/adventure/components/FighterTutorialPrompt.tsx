/**
 * Optional "Want a quick tutorial?" modal shown the first time a player selects
 * a new fighter in Adventure Mode.
 */
import React, { useContext, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { PaperSurface, StitchedButton, WashiTape } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { CharacterName } from '@/types';
import { FIGHTER_RESCUE_BADGES, getFighter } from '../data/fighters';
import { FIGHTER_TUTORIALS } from '../fighterTutorials';
import { FighterPassivesList } from './SharedCards';
import { NO_INSETS } from './storybookChrome';
import { TactilePressable } from './ui';

export interface FighterTutorialPromptProps {
  fighter: CharacterName | null;
  onStartTutorial: (fighter: CharacterName) => void;
  onSkip: (fighter: CharacterName) => void;
}

const FighterTutorialPrompt: React.FC<FighterTutorialPromptProps> = ({ fighter, onStartTutorial, onSkip }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winW > winH && winH <= 440;
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const actionFiredRef = useRef(false);
  const lastFighterRef = useRef<CharacterName | null>(fighter);
  if (fighter) lastFighterRef.current = fighter;

  useEffect(() => { if (fighter) actionFiredRef.current = false; }, [fighter]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(Boolean(fighter), { travelY: 22 });
  const activeFighter = fighter ?? lastFighterRef.current;

  const fire = (sound: 'confirm' | 'click', cb: (f: CharacterName) => void) => {
    if (!activeFighter || closing || actionFiredRef.current) return;
    actionFiredRef.current = true;
    sfx(sound);
    cb(activeFighter);
  };
  const handleStart = () => fire('confirm', onStartTutorial);
  const handleSkip = () => fire('click', onSkip);

  useKeyboardNav({
    enabled: Boolean(fighter) && !closing,
    priority: KEY_PRIORITY.MODAL,
    onConfirm: handleStart,
    onCancel: handleSkip,
  });

  if (!rendered || !activeFighter) return null;

  const def = getFighter(activeFighter);
  const meta = FIGHTER_TUTORIALS[activeFighter];
  const badge = FIGHTER_RESCUE_BADGES[activeFighter];
  const scaled11 = scaleText(11, textScale);
  const titleFontSize = scaleText(isShortLandscape ? 16 : 19, textScale);
  const pitchFontSize = scaleText(isShortLandscape ? 11.5 : 12.5, textScale);

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={handleSkip}>
      <View
        testID="fighter-tutorial-prompt"
        pointerEvents={closing ? 'none' : 'auto'}
        style={[st.overlay, { paddingTop: Math.max(insets.top + 10, 16), paddingBottom: Math.max(insets.bottom + 10, 16) }]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]} />

        <Animated.View style={[st.frame, isShortLandscape && st.frameShortLand, panelStyle]}>
          <WashiTape variant="gold" angle={-10} width={56} height={14} opacity={0.9} style={st.tapeLeft} />
          <WashiTape variant="cream" angle={12} width={52} height={14} opacity={0.86} style={st.tapeRight} />
          <PaperSurface
            tone="cream" stitched stitchInset={5} elevation="lg" radius={18} borderWidth={2} borderColor={PAPER.borderInk}
            style={st.cardSurface} contentStyle={[st.cardBody, isShortLandscape && st.cardBodyShortLand]}
          >
            <Animated.View style={[st.inner, contentStyle]}>
              <ScrollView style={st.scroll} showsVerticalScrollIndicator={false} contentContainerStyle={[st.scrollContent, isShortLandscape && st.scrollContentShortLand]}>
                <View style={[st.headerRow, isShortLandscape && st.headerRowShortLand]}>
                  <View style={[st.portraitFrame, isShortLandscape && st.portraitFrameShortLand]}>
                    <FighterAvatar
                      testID="fighter-tutorial-prompt-avatar"
                      character={activeFighter}
                      size={isShortLandscape ? 50 : 72}
                      mood="victory"
                      animate={appActive && !reduced}
                    />
                  </View>
                  <View style={st.headerCopy}>
                    <View style={st.eyebrowRow}>
                      <View style={st.eyebrowPill}><Text style={[st.eyebrowText, { fontSize: scaled11 }]}>PRACTICE DRILL</Text></View>
                      {badge && <View style={st.rolePill}><Text style={[st.roleText, { fontSize: scaled11 }]}>{badge}</Text></View>}
                    </View>
                    <Text style={[st.title, isShortLandscape && st.titleShortLand, { fontSize: titleFontSize, lineHeight: Math.round(titleFontSize * 1.2) }]}>Try {def.name}&apos;s Mechanics?</Text>
                    <Text style={[st.pitch, isShortLandscape && st.pitchShortLand, { fontSize: pitchFontSize, lineHeight: Math.round(pitchFontSize * 1.35) }]}>{meta.shortPitch}</Text>
                  </View>
                </View>

                <FighterPassivesList fighter={activeFighter} compact itemTestIdPrefix="fighter-tutorial-passive" style={st.passivesList} />

                <View style={[st.actions, isShortLandscape && st.actionsShortLand]}>
                  <StitchedButton
                    testID="fighter-tutorial-prompt-start"
                    variant="gold"
                    size={isShortLandscape ? 'md' : 'lg'}
                    craftIcon="target"
                    label={`Quick Tutorial (~${meta.estimatedSeconds}s)`}
                    fullWidth={!isShortLandscape}
                    style={isShortLandscape ? st.startBtnShortLand : undefined}
                    onPress={handleStart}
                    accessibilityLabel={`Start ${def.name} quick practice tutorial`}
                  />
                  <TactilePressable
                    testID="fighter-tutorial-prompt-skip"
                    pressScale={0.96}
                    translateY={1}
                    hitSlop={0}
                    onPress={handleSkip}
                    accessibilityRole="button"
                    accessibilityLabel="Skip tutorial for now"
                    style={[st.skipBtn, isShortLandscape && st.skipBtnShortLand]}
                  >
                    <Text style={[st.skipText, { fontSize: scaleText(13.5, textScale) }]}>Skip for now</Text>
                  </TactilePressable>
                </View>
                {!isShortLandscape && (
                  <Text style={[st.replayNote, { fontSize: scaled11 }]}>You can replay any fighter&apos;s tutorial anytime in Camp.</Text>
                )}
              </ScrollView>
            </Animated.View>
          </PaperSurface>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  backdrop: { backgroundColor: 'rgba(24, 19, 15, 0.78)' },
  frame: { width: '100%', maxWidth: 420, maxHeight: '94%', flexShrink: 1, position: 'relative' },
  frameShortLand: { maxWidth: 540, maxHeight: '96%' },
  tapeLeft: { position: 'absolute', top: -6, left: 22, zIndex: 10 },
  tapeRight: { position: 'absolute', top: -5, right: 26, zIndex: 10 },
  cardSurface: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  cardBody: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 14, flexShrink: 1 },
  cardBodyShortLand: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 },
  inner: { width: '100%', flexShrink: 1 },
  scroll: { flexShrink: 1 },
  scrollContent: { gap: 12 },
  scrollContentShortLand: { gap: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerRowShortLand: { gap: 10 },
  portraitFrame: { width: 82, height: 82, borderRadius: 16, backgroundColor: '#FFF7DA', borderWidth: 2, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  portraitFrameShortLand: { width: 58, height: 58, borderRadius: 12 },
  headerCopy: { flex: 1, minWidth: 0, gap: 4 },
  eyebrowRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  eyebrowPill: { backgroundColor: PAPER.teal, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  eyebrowText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: PAPER.cream },
  rolePill: { backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1, borderColor: PAPER.borderWarm, paddingHorizontal: 7, paddingVertical: 2 },
  roleText: { fontSize: 11, fontWeight: '800', color: PAPER.ink },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, lineHeight: 22, fontWeight: '900', color: PAPER.ink },
  titleShortLand: { fontSize: 16, lineHeight: 19 },
  pitch: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: PAPER.inkMuted },
  pitchShortLand: { fontSize: 11.5, lineHeight: 15 },
  passivesList: { marginTop: 2 },
  actions: { gap: 8, alignItems: 'center', marginTop: 2 },
  actionsShortLand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 0 },
  startBtnShortLand: { flex: 1 },
  skipBtn: { paddingHorizontal: 16, paddingVertical: 8, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  skipBtnShortLand: { paddingHorizontal: 14, paddingVertical: 6, minHeight: 38, borderRadius: 10, borderWidth: 1.5, borderColor: PAPER.borderWarm, backgroundColor: PAPER.creamDeep },
  skipText: { fontSize: 13.5, fontWeight: '800', color: PAPER.inkMuted },
  replayNote: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: PAPER.inkSoft, textAlign: 'center' },
});

export default FighterTutorialPrompt;
