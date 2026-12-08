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
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MotionModal } from '@/components/MotionModal';
import {
  PaperRibbon,
  PaperTitle,
  StitchedButton,
  TheaterCurtain,
} from '@/components/papercraft';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { PAPER } from '@/utils/colors';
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
              icon="lorc/flat-star"
              label={eyebrow}
              style={st.eyebrowRibbon}
              textStyle={st.eyebrowText}
            />
            <PaperTitle
              text={resolvedHeadline}
              size={isShortLandscape ? 19 : 25}
              color="#D84A32"
              outlineColor={PAPER.stickerWhite}
              extrudeColor={PAPER.goldDark}
              outlineWidth={isShortLandscape ? 2.5 : 3}
              extrudeDepth={isShortLandscape ? 2 : 3}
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
    padding: 18,
    paddingTop: 22,
    paddingBottom: 12,
    gap: 10,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  scrollCompact: {
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 16,
    gap: 6,
    maxWidth: 640,
  },
  heads: {
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  eyebrowRibbon: {
    alignSelf: 'center',
    marginHorizontal: 18,
  },
  eyebrowText: {
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    fontSize: 11,
  },
  footer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    minHeight: 74,
    paddingHorizontal: 18,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(249, 223, 123, 0.22)',
  },
  footerCompact: { maxWidth: 640, minHeight: 48, paddingTop: 6, paddingHorizontal: 16 },
});

export default WardrobeUnlockModal;
