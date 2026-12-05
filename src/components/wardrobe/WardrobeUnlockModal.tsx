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
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MotionModal } from '@/components/MotionModal';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import type { CharacterName } from '@/types';
import type { RigCharacterId, WardrobeAssetKey } from '@/rig';
import { DARK, INK } from '@/adventure/components/ui';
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
      <View
        testID="wardrobe-unlock-modal"
        style={[
          st.overlay,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={[StyleSheet.absoluteFill, st.backdrop]} pointerEvents="none" />
        <ScrollView
          style={st.scrollView}
          contentContainerStyle={[st.scroll, isShortLandscape && st.scrollCompact]}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View style={st.heads}>
            <Text style={st.eyebrow}>{eyebrow}</Text>
            <Text style={[st.headline, isShortLandscape && st.headlineCompact]}>
              {resolvedHeadline}
            </Text>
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
          <TouchableOpacity
            testID="wardrobe-unlock-continue"
            onPress={() => {
              sfx('confirm');
              onClose();
            }}
            style={st.cta}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Continue"
          >
            <Text style={st.ctaText}>Awesome!</Text>
          </TouchableOpacity>
        </View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1 },
  backdrop: { backgroundColor: '#0B0B0C' },
  scrollView: { flex: 1, minHeight: 0 },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    padding: 20,
    paddingTop: 28,
    paddingBottom: 12,
    gap: 14,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  scrollCompact: {
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 16,
    gap: 8,
    maxWidth: 640,
  },
  heads: { alignItems: 'center', gap: 6 },
  eyebrow: {
    color: DARK.gold,
    fontWeight: '800',
    letterSpacing: 2.2,
    fontSize: 12,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  headline: {
    color: COLORS.canvasWhite,
    fontWeight: '900',
    fontSize: 26,
    textAlign: 'center',
  },
  headlineCompact: { fontSize: 19 },
  footer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    minHeight: 74,
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  footerCompact: { maxWidth: 640, minHeight: 48, paddingTop: 6, paddingHorizontal: 16 },
  cta: {
    alignSelf: 'stretch',
    backgroundColor: DARK.gold,
    borderRadius: 8,
    paddingVertical: 15,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  ctaText: {
    color: INK,
    fontWeight: '900',
    fontSize: 15,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
});

export default WardrobeUnlockModal;
