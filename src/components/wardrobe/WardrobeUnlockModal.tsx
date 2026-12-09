/**
 * Standalone Live-Equip Wardrobe Unlock Modal — used by Starfall Summit and
 * Free Play whenever a climb milestone, boss victory, Ascension clear, Daily
 * run, or Set milestone unlocks one or more wardrobe assets.
 *
 * Reuses `WardrobeUnlockView` so all newly earned cosmetics, eye styles, and
 * emotes arrive together in one celebratory screen with immediate live equip.
 */
import React, { useContext, useEffect } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MotionModal } from '@/components/MotionModal';
import {
  CraftIcon,
  PaperRibbon,
  PaperTitle,
  StitchedButton,
  TheaterCurtain,
} from '@/components/papercraft';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import type { CharacterName } from '@/types';
import type { RigCharacterId, WardrobeAssetKey } from '@/rig';
import { WardrobeUnlockView } from './WardrobeUnlockView';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

export interface WardrobeUnlockModalProps {
  visible: boolean;
  assetKeys: readonly WardrobeAssetKey[];
  character: CharacterName | RigCharacterId | string;
  eyebrow?: string;
  headline?: string;
  onClose: () => void;
}

export const WardrobeUnlockModal: React.FC<WardrobeUnlockModalProps> = ({
  visible,
  assetKeys,
  character,
  eyebrow = 'WARDROBE UNLOCKED',
  headline,
  onClose,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winW > winH && winH < 520;
  const reduced = useReducedMotion();
  const active = visible && assetKeys.length > 0;

  useEffect(() => {
    if (active) {
      sfx('unlock');
    }
  }, [active]);

  useKeyboardNav({
    enabled: active,
    priority: KEY_PRIORITY.OVERLAY,
    onConfirm: onClose,
    onCancel: onClose,
  });

  if (!active) return null;

  const resolvedHeadline =
    headline ??
    (assetKeys.length === 1
      ? 'New Look Unlocked!'
      : `${assetKeys.length} New Looks Unlocked!`);

  return (
    <MotionModal visible interactive transparent onRequestClose={onClose}>
      <TheaterCurtain
        testID="wardrobe-unlock-modal"
        showPedestal={false}
        showSpotlight
        showStars
        curtainIntensity={isShortLandscape ? 'compact' : 'full'}
        style={[
          st.overlay,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <ScrollView
          style={st.scrollView}
          contentContainerStyle={[st.scroll, isShortLandscape && st.scrollCompact]}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View style={st.heads}>
            <PaperRibbon
              tone="cream"
              foldedTails
              stitched
              size="sm"
              style={st.eyebrowRibbon}
            >
              <View style={st.eyebrowRow}>
                <CraftIcon name="star" size={13} />
                <Text style={st.eyebrowText} numberOfLines={1}>
                  {eyebrow}
                </Text>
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

          <WardrobeUnlockView
            assetKeys={assetKeys}
            character={character}
            compact={isShortLandscape}
            reduced={reduced}
          />
        </ScrollView>

        <View
          style={[
            st.footer,
            isShortLandscape && st.footerCompact,
            { paddingBottom: Math.max(insets.bottom, isShortLandscape ? 10 : 18) },
          ]}
        >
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
              onPress={() => {
                sfx('confirm');
                onClose();
              }}
            />
            <View pointerEvents="none" style={[st.footerSparkle, st.footerSparkleRight]}>
              <CraftIcon name="sparkles" size={16} />
            </View>
          </View>
        </View>
      </TheaterCurtain>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1 },
  scrollView: { flex: 1, minHeight: 0 },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 12,
    paddingTop: 58,
    paddingBottom: 10,
    gap: 6,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  scrollCompact: {
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 14,
    gap: 6,
    maxWidth: 640,
  },
  heads: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    maxWidth: '100%',
  },
  heroTitleText: {
    letterSpacing: 0.2,
  },
  eyebrowRibbon: {
    alignSelf: 'center',
    marginHorizontal: 18,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  eyebrowText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    fontWeight: '900',
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    fontSize: 11,
  },
  footer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    minHeight: 74,
    paddingHorizontal: 22,
    paddingTop: 6,
  },
  footerCtaWrap: {
    position: 'relative',
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  footerSparkle: {
    position: 'absolute',
    zIndex: 4,
    opacity: 0.9,
  },
  footerSparkleLeft: {
    left: -14,
    bottom: 2,
  },
  footerSparkleRight: {
    right: -14,
    top: -4,
  },
  footerCompact: { maxWidth: 640, minHeight: 48, paddingTop: 6, paddingHorizontal: 16 },
});

export default WardrobeUnlockModal;
