/**
 * Starfall Summit Co-Op — Knocked Out (Pure Brotato) Board Overlay.
 *
 * Displayed over the player's card board whenever they drop to 0 hearts in
 * Co-Op mode. Locks board interactions while keeping the battle stage,
 * Boss HP, Parry Intent Bar, and Partner HUD visible above. Shows Pure Brotato
 * KO status (revive at 1 ♥ if any surviving teammate wins the fight) and a
 * tap-to-cheer button that sends an encouraging emote pulse to your partner.
 *
 * Guardrails:
 * - Only registered `IconName` keys from `src/components/Icon.tsx` (`delapouite/bird-cage`, `delapouite/party-popper`, `lorc/sword-clash`, `lorc/shining-heart`).
 * - Infinite gentle cage float strictly gated on `useAppActive() && !reducedMotion && effects`
 *   with GPU-only `transform`/`opacity` and `cancelAnimation(...)` cleanup.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CorrugatedFrame, PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, SPRING } from '@/utils/motion';
import { INK } from './ui';

export interface CoopCageOverlayProps {
  visible: boolean;
  allyName: string;
  rescueProgress?: number;
  rescueNeeded?: number;
  effects?: boolean;
  onCheer?: (emote: string) => void;
}

const CHEER_EMOTES = ['Go! Go! Go!', 'You got this!', 'Finish them!', 'Nice Set!'] as const;
const CAGE_BAR_SLOTS = [0, 1, 2, 3, 4, 5] as const;

const CoopCageOverlay: React.FC<CoopCageOverlayProps> = ({
  visible,
  allyName,
  effects = true,
  onCheer,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const [cheerCount, setCheerCount] = useState(0);
  const [cheerFlash, setCheerFlash] = useState<string | null>(null);
  const cheerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cageFloatY = useSharedValue(0);
  const cheerPop = useSharedValue(1);

  const shouldFloat = visible && appActive && effects && !reducedMotion;

  useEffect(() => {
    cancelAnimation(cageFloatY);
    if (!shouldFloat) {
      cageFloatY.value = 0;
      return;
    }
    cageFloatY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 900, easing: EASE.drift }),
        withTiming(0, { duration: 900, easing: EASE.drift })
      ),
      -1,
      true
    );
    return () => cancelAnimation(cageFloatY);
  }, [shouldFloat, cageFloatY]);

  useEffect(() => () => {
    cancelAnimation(cageFloatY);
    cancelAnimation(cheerPop);
    if (cheerTimerRef.current) clearTimeout(cheerTimerRef.current);
  }, [cageFloatY, cheerPop]);

  const handleCheer = useCallback(() => {
    const nextIdx = cheerCount % CHEER_EMOTES.length;
    const msg = CHEER_EMOTES[nextIdx];
    setCheerCount(c => c + 1);
    setCheerFlash(msg);
    onCheer?.('cheer');
    if (effects && !reducedMotion) {
      cancelAnimation(cheerPop);
      cheerPop.value = withSequence(
        withTiming(1.08, { duration: 80, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      );
    }
    if (cheerTimerRef.current) clearTimeout(cheerTimerRef.current);
    cheerTimerRef.current = setTimeout(() => {
      cheerTimerRef.current = null;
      setCheerFlash(null);
    }, 1200);
  }, [cheerCount, onCheer, effects, reducedMotion, cheerPop]);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: cageFloatY.value }],
  }));

  const cheerBtnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cheerPop.value }],
  }));

  if (!visible) return null;

  const targetSubject = allyName === 'your allies' ? 'any teammate' : allyName;

  return (
    <View
      testID="coop-cage-overlay"
      style={st.backdrop}
      accessibilityViewIsModal
      accessibilityLabel={`Knocked out at 0 hearts. If ${targetSubject} wins this fight, you return with 1 heart.`}
    >
      {/* Storybook golden cage bars framing the locked board */}
      <View pointerEvents="none" style={st.barsLayer}>
        {CAGE_BAR_SLOTS.map(slot => (
          <View key={slot} style={st.cageBar} />
        ))}
      </View>

      <CorrugatedFrame
        innerTone="cream"
        stitched
        showStackedPages={false}
        framePadding={7}
        corrugatedDepth={6}
        style={st.frameWrap}
        innerStyle={st.card}
      >
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <View style={st.goldTopRim} />

        <ScrollView
          style={st.cardScroll}
          contentContainerStyle={st.cardScrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <Animated.View style={[st.emblem, floatStyle]}>
            <Icon name="delapouite/bird-cage" size={34} color="#78350F" />
          </Animated.View>

          <Text style={st.eyebrow}>KNOCKED OUT · 0 HEARTS</Text>
          <Text style={st.title}>Hang in there!</Text>
          <Text testID="coop-cage-status-text" style={st.subtitle}>
            If {targetSubject} wins this fight, you&apos;ll return with 1 ♥!
          </Text>
        </ScrollView>

        <Animated.View style={[st.cheerWrap, cheerBtnAnimStyle]}>
          <StitchedButton
            testID="coop-cage-cheer-btn"
            variant="gold"
            size="md"
            icon="delapouite/party-popper"
            label={cheerFlash ? `Sent "${cheerFlash}"` : `Cheer for ${allyName}!`}
            onPress={handleCheer}
            accessibilityLabel={`Send cheer emote to ${allyName}`}
          />
        </Animated.View>

        <View style={st.footerHint}>
          <Icon name="lorc/shining-heart" size={12} color={PAPER.goldDark} noShadow />
          <Text style={st.footerHintText}>Survive the fight with any teammate to revive at 1 ♥</Text>
        </View>
      </CorrugatedFrame>
    </View>
  );
};

const st = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 90,
    backgroundColor: 'rgba(28, 22, 14, 0.78)',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    overflow: 'hidden',
  },
  barsLayer: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingHorizontal: 8,
  },
  cageBar: {
    width: 6,
    height: '100%',
    backgroundColor: 'rgba(245, 184, 0, 0.24)',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(254, 240, 138, 0.32)',
  },
  frameWrap: {
    width: '100%',
    maxWidth: 344,
    maxHeight: '100%',
  },
  card: {
    width: '100%',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    alignItems: 'center',
    gap: 8,
  },
  cheerWrap: {
    alignItems: 'center',
  },
  cardScroll: {
    width: '100%',
    flexShrink: 1,
    minHeight: 0,
  },
  cardScrollContent: {
    alignItems: 'center',
    gap: 8,
  },
  goldTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 6,
    backgroundColor: PAPER.gold,
  },
  emblem: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FAF0CA',
    borderWidth: 2,
    borderColor: PAPER.goldDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: '#9A6312',
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 20,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  progressBlock: {
    width: '100%',
    gap: 8,
    marginTop: 2,
    marginBottom: 4,
  },
  progressTrack: {
    width: '100%',
    height: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: '#FEF3C7',
    overflow: 'hidden',
  },
  progressFill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F59E0B',
    transformOrigin: 'left center',
  },
  pipsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  pip: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pipFilled: {
    borderColor: '#0F766E',
    backgroundColor: '#CCFBF1',
  },
  cheerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: PAPER.gold,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 44,
  },
  cheerBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: INK,
  },
  footerHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  footerHintText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#78716C',
    textAlign: 'center',
  },
});

export default CoopCageOverlay;
