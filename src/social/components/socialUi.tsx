/**
 * Shared Papercraft UI Primitives & Base Styles for Social Modals & Cards.
 */
import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import { FighterAvatar } from '@/components/fighters';
import type { WardrobeLoadout } from '@/rig/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { INK } from '@/components/ui';
import type { FrozenWardrobeSnapshot } from '../protocol';

export const NO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export const safeBackdropPadding = (insets: EdgeInsets, minX = 16, minY = 16): ViewStyle => ({
  paddingTop: Math.max(minY, insets.top + 8),
  paddingBottom: Math.max(minY, insets.bottom + 8),
  paddingLeft: Math.max(minX, insets.left),
  paddingRight: Math.max(minX, insets.right),
});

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
