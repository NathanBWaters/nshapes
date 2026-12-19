/**
 * Shared Papercraft UI Primitives & Base Styles for Social Modals & Cards.
 */
import React, { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { CharacterName, Weapon } from '@/types';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import type { WardrobeLoadout } from '@/rig/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { INK, TactilePressable } from '@/adventure/components/ui';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import type { WeaponBuild } from '@/adventure/data/weaponStats';
import type { FrozenWardrobeSnapshot } from '../protocol';

export const NO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
export const SOCIAL_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

export const safeBackdropPadding = (insets: EdgeInsets, minX = 16, minY = 16): ViewStyle => ({
  paddingTop: Math.max(minY, insets.top + 8),
  paddingBottom: Math.max(minY, insets.bottom + 8),
  paddingLeft: Math.max(minX, insets.left),
  paddingRight: Math.max(minX, insets.right),
});

export type HubPlateKind = keyof typeof NB3_HUB_SLICES;

export const HubPlate: React.FC<{ kind: HubPlateKind; style?: StyleProp<ViewStyle> }> = ({ kind, style }) => (
  <NineSlicePlate source={NB3_HUB_ASSETS[kind]} slice={NB3_HUB_SLICES[kind].slice} edgeWidth={NB3_HUB_SLICES[kind].edgeWidth} style={style} />
);

export const PaperPillBg: React.FC<{ opacity?: number; stitchStyle?: StyleProp<ViewStyle>; clipPill?: boolean }> = ({
  opacity = 0.32, stitchStyle, clipPill = true,
}) => (
  <>
    {clipPill ? (
      <View pointerEvents="none" style={socialStyles.pillTexClip}>
        <PaperTextureLayer tone="cream" opacity={opacity} blendMode="multiply" />
      </View>
    ) : (
      <PaperTextureLayer tone="cream" opacity={opacity} blendMode="multiply" />
    )}
    <View pointerEvents="none" style={[socialStyles.stitchPill, stitchStyle]} />
  </>
);

export const FaceAvatar: React.FC<{
  character: CharacterName | string;
  size: number;
  lightweight?: boolean;
  framed?: boolean;
  loadoutOverride?: WardrobeLoadout | FrozenWardrobeSnapshot | null;
}> = ({ character, size, lightweight, framed, loadoutOverride }) => (
  <FighterAvatar
    character={character as CharacterName}
    size={size}
    animate={false}
    lightweight={lightweight}
    framed={framed}
    closeup="face"
    showStandeeBase={false}
    loadoutOverride={loadoutOverride as WardrobeLoadout | undefined}
  />
);

export const SocialSubModal: React.FC<{
  visible?: boolean;
  insets: EdgeInsets;
  onClose: () => void;
  testID?: string;
  cardStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ visible = true, insets, onClose, testID, cardStyle, children }) => {
  const lastChildrenRef = useRef<React.ReactNode>(children);
  if (visible && children !== null && children !== undefined && children !== false) {
    lastChildrenRef.current = children;
  }
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, { travelY: 22 });
  if (!rendered) return null;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID={testID}>
      <View style={[socialStyles.subOverlay, safeBackdropPadding(insets)]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, socialStyles.subScrim, backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Dismiss dialog" />
        <Animated.View style={[socialStyles.subCard, cardStyle, panelStyle]}>
          <Animated.View style={[socialStyles.subContent, contentStyle]}>
            {visible ? children : lastChildrenRef.current}
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

export const WeaponExplainerModal: React.FC<{
  visible?: boolean;
  weapon: Weapon | null;
  build?: WeaponBuild;
  equippedEvolutionId?: string | null;
  unlockedEvolutionIds?: readonly string[];
  evolutionUnlockContext: 'adventure' | 'summit';
  insets: EdgeInsets;
  closeTestID?: string;
  onClose: () => void;
}> = ({
  visible, weapon, build, equippedEvolutionId = null, unlockedEvolutionIds,
  evolutionUnlockContext, insets, closeTestID, onClose,
}) => {
  const isOpen = visible ?? Boolean(weapon);
  const lastPropsRef = useRef<{
    weapon: Weapon; build?: WeaponBuild; equippedEvolutionId: string | null;
    unlockedEvolutionIds?: readonly string[]; evolutionUnlockContext: 'adventure' | 'summit';
  } | null>(null);
  if (weapon) {
    lastPropsRef.current = { weapon, build, equippedEvolutionId, unlockedEvolutionIds, evolutionUnlockContext };
  }
  const active = weapon
    ? { weapon, build, equippedEvolutionId, unlockedEvolutionIds, evolutionUnlockContext }
    : lastPropsRef.current;

  return (
    <SocialSubModal visible={isOpen && Boolean(active)} insets={insets} onClose={onClose}>
      {active ? (
        <>
          <ScrollView style={socialStyles.shrinkScroll} bounces={false}>
            <WeaponExplainer
              weapon={active.weapon} build={active.build} evolutionMode="preview"
              equippedEvolutionId={active.equippedEvolutionId}
              unlockedEvolutionIds={active.unlockedEvolutionIds}
              evolutionUnlockContext={active.evolutionUnlockContext} defaultOpen
            />
          </ScrollView>
          <TactilePressable testID={closeTestID} style={socialStyles.goldCloseBtn} onPress={onClose}
            hitSlop={SOCIAL_HIT_SLOP} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="button" accessibilityLabel="Close weapon details">
            <Text style={socialStyles.goldCloseBtnText}>Close</Text>
          </TactilePressable>
        </>
      ) : null}
    </SocialSubModal>
  );
};

export const socialStyles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  scrim: { backgroundColor: 'rgba(24, 18, 14, 0.75)' },
  flex1: { flex: 1 },
  flex1Min0: { flex: 1, minWidth: 0 },
  fullWidth: { width: '100%' },
  fullImg: { width: '100%', height: '100%' },
  lightText: { color: COLORS.canvasWhite },
  shrinkScroll: { flexShrink: 1, minHeight: 0 },
  subOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  subScrim: { backgroundColor: 'rgba(24, 18, 14, 0.72)' },
  subCard: {
    width: '100%', maxWidth: 420, maxHeight: '88%', backgroundColor: PAPER.cream, borderRadius: 16,
    borderWidth: 3, borderBottomWidth: 5, borderColor: PAPER.kraftRim, padding: 14, overflow: 'hidden', ...PAPER_SHADOW.lg,
  },
  subContent: { flexShrink: 1, minHeight: 0, gap: 10 },
  goldCloseBtn: {
    alignSelf: 'center', minHeight: 40, paddingHorizontal: 24, paddingVertical: 8, borderRadius: 10,
    borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.goldEdge, backgroundColor: PAPER.gold, justifyContent: 'center', alignItems: 'center',
  },
  goldCloseBtnText: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink },
  youPill: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, backgroundColor: COLORS.tealSurface, borderWidth: 1.25, borderColor: INK, flexShrink: 0 },
  youPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  pillTexClip: { ...StyleSheet.absoluteFillObject, borderRadius: 999, overflow: 'hidden' },
  stitchPill: { position: 'absolute', top: 2.5, right: 2.5, bottom: 2.5, left: 2.5, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchDark },
});
