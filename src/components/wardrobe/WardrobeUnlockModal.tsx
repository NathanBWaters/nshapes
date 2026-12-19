/**
 * Standalone Live-Equip Wardrobe Unlock Modal — used by Starfall Summit and
 * Free Play whenever a milestone unlocks one or more wardrobe assets.
 */
import React, { useContext, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { CraftIcon, PaperRibbon, PaperTitle, StitchedButton, TheaterCurtain } from '@/components/papercraft';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { MODAL_MOTION } from '@/utils/motion';
import type { CharacterName } from '@/types';
import type { RigCharacterId, WardrobeAssetKey } from '@/rig';
import { WardrobeUnlockView } from './WardrobeUnlockView';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const IS_TEST_ENV = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface WardrobeUnlockModalProps {
  visible: boolean;
  assetKeys: readonly WardrobeAssetKey[];
  character: CharacterName | RigCharacterId | string;
  eyebrow?: string;
  headline?: string;
  onClose: () => void;
  /** Internal test hook: override `useModalMotion` instant-close in Jest. */
  instantMotion?: boolean;
}

type ModalMotionStyles = ReturnType<typeof useModalMotion>;

interface WardrobeUnlockModalInnerProps extends Omit<WardrobeUnlockModalProps, 'instantMotion'> {
  active: boolean;
  closing: boolean;
  motionBackdropStyle: ModalMotionStyles['backdropStyle'];
  motionPanelStyle: ModalMotionStyles['panelStyle'];
  motionContentStyle: ModalMotionStyles['contentStyle'];
}

/**
 * Lightweight closed shell with `useModalMotion`: keeps inner hooks unmounted when fully
 * closed while preserving mounted content across the exit choreography (zero 0ms pop-out).
 */
export const WardrobeUnlockModal: React.FC<WardrobeUnlockModalProps> = (props) => {
  const active = props.visible && props.assetKeys.length > 0;
  const lastAssetKeysRef = useRef<readonly WardrobeAssetKey[]>(props.assetKeys);
  if (props.assetKeys.length > 0) lastAssetKeysRef.current = props.assetKeys;
  const motion = useModalMotion(active, {
    travelY: 22,
    ...(props.instantMotion !== undefined ? { instant: props.instantMotion } : {}),
  });
  if (!motion.rendered) return null;
  const effectiveKeys = props.assetKeys.length > 0 ? props.assetKeys : lastAssetKeysRef.current;
  if (effectiveKeys.length === 0) return null;
  return (
    <WardrobeUnlockModalInner
      visible={props.visible}
      assetKeys={effectiveKeys}
      character={props.character}
      eyebrow={props.eyebrow}
      headline={props.headline}
      onClose={props.onClose}
      active={active}
      closing={motion.closing}
      motionBackdropStyle={motion.backdropStyle}
      motionPanelStyle={motion.panelStyle}
      motionContentStyle={motion.contentStyle}
    />
  );
};

const WardrobeUnlockModalInner: React.FC<WardrobeUnlockModalInnerProps> = ({
  assetKeys, character, eyebrow = 'WARDROBE UNLOCKED', headline, onClose,
  active, closing, motionBackdropStyle, motionPanelStyle, motionContentStyle,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winW > winH && winH < 520;
  const reduced = useReducedMotion();

  // Sync unlock fanfare with the modal content arrival (`MODAL_MOTION.contentLagMs`).
  useEffect(() => {
    if (!active) return;
    if (IS_TEST_ENV || reduced) {
      sfx('unlock');
      return;
    }
    const timer = setTimeout(() => { sfx('unlock'); }, MODAL_MOTION.contentLagMs);
    return () => clearTimeout(timer);
  }, [active, reduced]);

  useKeyboardNav({ enabled: active && !closing, priority: KEY_PRIORITY.OVERLAY, onConfirm: onClose, onCancel: onClose });

  const resolvedHeadline =
    headline ?? (assetKeys.length === 1 ? 'New Look Unlocked!' : `${assetKeys.length} New Looks Unlocked!`);

  return (
    <MotionModal visible interactive={!closing} transparent onRequestClose={onClose}>
      <Animated.View style={[st.overlay, motionBackdropStyle]}>
        <TheaterCurtain
          testID="wardrobe-unlock-modal"
          showPedestal={false}
          showSpotlight
          showStars
          curtainIntensity={isShortLandscape ? 'compact' : 'full'}
          style={[st.overlay, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
        >
          <Animated.View style={[st.overlay, motionPanelStyle]}>
            <ScrollView
              style={st.scrollView}
              contentContainerStyle={[st.scroll, isShortLandscape && st.scrollCompact]}
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              <View style={st.heads}>
                <PaperRibbon tone="cream" foldedTails stitched size="sm" style={st.eyebrowRibbon}>
                  <View style={st.eyebrowRow}>
                    <CraftIcon name="star" size={13} />
                    <Text style={st.eyebrowText} numberOfLines={1}>{eyebrow}</Text>
                    <CraftIcon name="star" size={13} />
                  </View>
                </PaperRibbon>
                <PaperTitle
                  text={resolvedHeadline}
                  size={isShortLandscape ? 21 : winW >= 380 ? 30.5 : 27.5}
                  color="#FFF0C2"
                  outlineColor="#B54F22"
                  extrudeColor="#5C260C"
                  outlineWidth={isShortLandscape ? 2.4 : 3.6}
                  extrudeDepth={isShortLandscape ? 2.2 : 3.6}
                  textStyle={st.heroTitleText}
                  wrap
                />
              </View>
              <Animated.View style={[st.contentWrap, motionContentStyle]}>
                <WardrobeUnlockView assetKeys={assetKeys} character={character} compact={isShortLandscape} reduced={reduced} />
              </Animated.View>
            </ScrollView>

            <View style={[st.footer, isShortLandscape && st.footerCompact, { paddingBottom: Math.max(insets.bottom, isShortLandscape ? 10 : 18) }]}>
              <View style={st.footerCtaWrap}>
                <View pointerEvents="none" style={[st.footerSparkle, st.footerSparkleLeft]}>
                  <CraftIcon name="sparkles" size={16} />
                </View>
                <StitchedButton
                  testID="wardrobe-unlock-continue"
                  variant="gold"
                  size={isShortLandscape ? 'md' : 'lg'}
                  fullWidth
                  label="CONTINUE"
                  accessibilityLabel="Continue"
                  onPress={() => { sfx('confirm'); onClose(); }}
                />
                <View pointerEvents="none" style={[st.footerSparkle, st.footerSparkleRight]}>
                  <CraftIcon name="sparkles" size={16} />
                </View>
              </View>
            </View>
          </Animated.View>
        </TheaterCurtain>
      </Animated.View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1 },
  contentWrap: { width: '100%', alignSelf: 'stretch' },
  scrollView: { flex: 1, minHeight: 0 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 12, paddingTop: 58, paddingBottom: 10, gap: 6, maxWidth: 460, width: '100%', alignSelf: 'center' },
  scrollCompact: { paddingTop: 8, paddingBottom: 8, paddingHorizontal: 14, gap: 6, maxWidth: 640 },
  heads: { alignItems: 'center', gap: 5, paddingHorizontal: 6, maxWidth: '100%' },
  heroTitleText: { letterSpacing: 0.2 },
  eyebrowRibbon: { alignSelf: 'center', marginHorizontal: 18 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  eyebrowText: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: PAPER.ink, fontWeight: '900', letterSpacing: 1.3, textTransform: 'uppercase', fontSize: 11 },
  footer: { alignSelf: 'center', width: '100%', maxWidth: 460, minHeight: 74, paddingHorizontal: 22, paddingTop: 6 },
  footerCompact: { maxWidth: 640, minHeight: 48, paddingTop: 6, paddingHorizontal: 16 },
  footerCtaWrap: { position: 'relative', alignSelf: 'stretch', justifyContent: 'center' },
  footerSparkle: { position: 'absolute', zIndex: 4, opacity: 0.9 },
  footerSparkleLeft: { left: -14, bottom: 2 },
  footerSparkleRight: { right: -14, top: -4 },
});

export default WardrobeUnlockModal;
