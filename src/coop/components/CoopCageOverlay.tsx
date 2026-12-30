/**
 * Co-Op Knocked Out (survive-to-revive) board overlay with gated float & cheer button.
 */
import React,{ useCallback,useEffect,useRef,useState } from 'react';
import { ScrollView,StyleSheet,Text,View } from 'react-native';
import Animated,{
cancelAnimation,useAnimatedStyle,useSharedValue,withRepeat,withSequence,withSpring,withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CorrugatedFrame,PaperTextureLayer,StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE,MS,SCALE,SPRING } from '@/utils/motion';
import { CENTER,ROW } from '@/components/hudShared';
import { INK } from '@/components/ui';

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

const CoopCageOverlay: React.FC<CoopCageOverlayProps> = ({ visible, allyName, effects = true, onCheer }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const modal = useModalMotion(visible, { travelY: 16 });
  const [cheerCount, setCheerCount] = useState(0);
  const [cheerFlash, setCheerFlash] = useState<string | null>(null);
  const cheerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cageFloatY = useSharedValue(0);
  const cheerPop = useSharedValue(1);
  const shouldFloat = visible && appActive && effects && !reducedMotion;

  useEffect(() => {
    cancelAnimation(cageFloatY);
    if (!shouldFloat) { cageFloatY.value = 0; return; }
    cageFloatY.value = withSequence(
      withRepeat(
        withSequence(
          withTiming(-5, { duration: MS.hero * 2, easing: EASE.drift }),
          withTiming(0, { duration: MS.hero * 2, easing: EASE.drift }),
        ),
        4,
        false,
      ),
      withTiming(0, { duration: MS.move, easing: EASE.drift }),
    );
    return () => cancelAnimation(cageFloatY);
  }, [shouldFloat, cageFloatY]);

  useEffect(() => () => {
    cancelAnimation(cageFloatY);
    cancelAnimation(cheerPop);
    if (cheerTimerRef.current) clearTimeout(cheerTimerRef.current);
  }, [cageFloatY, cheerPop]);

  const handleCheer = useCallback(() => {
    if (modal.closing) return;
    const msg = CHEER_EMOTES[cheerCount % CHEER_EMOTES.length];
    setCheerCount(c => c + 1);
    setCheerFlash(msg);
    onCheer?.(msg);
    if (effects && !reducedMotion) {
      cancelAnimation(cheerPop);
      cheerPop.value = withSequence(withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.snappy));
    }
    if (cheerTimerRef.current) clearTimeout(cheerTimerRef.current);
    cheerTimerRef.current = setTimeout(() => { cheerTimerRef.current = null; setCheerFlash(null); }, 1200);
  }, [modal.closing, cheerCount, onCheer, effects, reducedMotion, cheerPop]);

  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: cageFloatY.value }] }));
  const cheerBtnAnimStyle = useAnimatedStyle(() => ({ transform: [{ scale: cheerPop.value }] }));
  if (!modal.rendered) return null;

  const targetSubject = allyName === 'your allies' ? 'any teammate' : allyName;

  return (
    <Animated.View testID="coop-cage-overlay" pointerEvents={modal.closing ? 'none' : 'auto'} style={[st.backdrop, modal.backdropStyle]} accessibilityViewIsModal accessibilityLabel={`Knocked out at 0 hearts. If ${targetSubject} wins this fight, you return with 1 heart.`}>
      <View pointerEvents="none" style={st.barsLayer}>
        {CAGE_BAR_SLOTS.map(slot => <View key={slot} style={st.cageBar} />)}
      </View>
      <Animated.View style={[st.frameWrap, modal.panelStyle]}>
        <CorrugatedFrame innerTone="cream" stitched showStackedPages={false} framePadding={7} corrugatedDepth={6} style={st.frameInner} innerStyle={st.card}>
          <PaperTextureLayer tone="cream" opacity={0.42} />
          <View style={st.goldTopRim} />
          <ScrollView style={st.cardScroll} contentContainerStyle={st.cardScrollContent} showsVerticalScrollIndicator={false} bounces={false}>
            <Animated.View style={[st.emblem, floatStyle]}>
              <Icon name="delapouite/bird-cage" size={34} color="#78350F" />
            </Animated.View>
            <Text style={st.eyebrow}>KNOCKED OUT · 0 HEARTS</Text>
            <Text style={st.title}>Hang in there!</Text>
            <Text testID="coop-cage-status-text" style={st.subtitle}>If {targetSubject} wins this fight, you&apos;ll return with 1 ♥!</Text>
          </ScrollView>
          {onCheer && (
            <Animated.View style={[st.cheerWrap, cheerBtnAnimStyle]}>
              <StitchedButton
                testID="coop-cage-cheer-btn" variant="gold" size="md" icon="delapouite/party-popper"
                label={cheerFlash ? `Sent "${cheerFlash}"` : `Cheer for ${allyName}!`}
                onPress={handleCheer} accessibilityLabel={`Send cheer emote to ${allyName}`}
              />
            </Animated.View>
          )}
          <View style={st.footerHint}>
            <Icon name="lorc/shining-heart" size={12} color={PAPER.goldDark} noShadow />
            <Text style={st.footerHintText}>Survive the fight with any teammate to revive at 1 ♥</Text>
          </View>
        </CorrugatedFrame>
      </Animated.View>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, ...CENTER, zIndex: 90, backgroundColor: 'rgba(28, 22, 14, 0.78)', borderRadius: 12, padding: 16, overflow: 'hidden' },
  barsLayer: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', justifyContent: 'space-evenly', paddingHorizontal: 8 },
  cageBar: { width: 6, height: '100%', backgroundColor: 'rgba(245, 184, 0, 0.24)', borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(254, 240, 138, 0.32)' },
  frameWrap: { width: '100%', maxWidth: 344, maxHeight: '100%' },
  frameInner: { width: '100%', maxHeight: '100%' },
  card: { width: '100%', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14, alignItems: 'center', gap: 8 },
  cheerWrap: { alignItems: 'center' },
  cardScroll: { width: '100%', flexShrink: 1, minHeight: 0 },
  cardScrollContent: { alignItems: 'center', gap: 8 },
  goldTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 6, backgroundColor: PAPER.gold },
  emblem: { ...CENTER, width: 58, height: 58, borderRadius: 29, backgroundColor: '#FAF0CA', borderWidth: 2, borderColor: PAPER.goldDark, marginTop: 2 },
  eyebrow: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.4, color: '#9A6312' },
  title: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: INK, textAlign: 'center' },
  subtitle: { fontSize: 13.5, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center', lineHeight: 19 },
  footerHint: { ...ROW, gap: 4, marginTop: 2 },
  footerHintText: { fontSize: 11, fontWeight: '700', color: '#78716C', textAlign: 'center' },
});

export default CoopCageOverlay;
