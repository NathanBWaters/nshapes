/**
 * Every Summit screen is a place on the mountain: a painted scene across the top, with the way out, where you are on
 * the climb and what you own along its upper edge, and whoever is there standing in it. The fight is one of these
 * places (`LabFightHud`), and base camp, the Shop, the crystal cave and the summit look and work the same way.
 */
import React, { memo } from 'react';
import { Image, StyleSheet, Text, View, type ImageSourcePropType, type StyleProp, type ViewStyle, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CraftIcon, NB3_ENV_ASSETS, NB3_HUB_ASSETS, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { ModeBackButton } from '@/components/ModeChrome';
import { QuickMuteButton } from '@/components/QuickMuteButton';
import { INK } from '@/components/ui';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabClimbDots } from './LabClimbTrail';

export const SCENE_CREAM = 'rgba(255, 250, 238, 0.96)';

export type LabPlaceId = 'camp' | 'stall' | 'cave' | 'summit' | 'fallen';
const ART: Record<LabPlaceId, { source: ImageSourcePropType; veil?: string }> = {
  camp: { source: NB3_HUB_ASSETS.wardrobeStageArctic },
  stall: { source: NB3_HUB_ASSETS.campAwningBackdrop },
  cave: { source: NB3_ENV_ASSETS.stagePeaks },
  summit: { source: NB3_ENV_ASSETS.stageSummit },
  fallen: { source: NB3_HUB_ASSETS.wardrobeStageArctic, veil: 'rgba(38, 48, 82, 0.5)' },
};

/** A number you own, on a small cream tag that reads on any scene. */
export const LabTag: React.FC<{
  icon: CraftIconName; value?: string | number; label: string; hot?: boolean; size?: 'normal' | 'big' | 'slim'; testID?: string; children?: React.ReactNode;
}> = memo(function LabTag({ icon, value, label, hot = false, size = 'normal', testID, children }) {
  const textScale = useTextScale();
  const big = size === 'big';
  const slim = size === 'slim';
  return (
    <View style={[s.tag, big && s.tagBig, slim && s.tagSlim, hot && s.tagHot]} accessible accessibilityLabel={label} testID={testID}>
      <CraftIcon name={icon} size={big ? 21 : slim ? 15 : 17} />
      {children ?? <Text maxFontSizeMultiplier={1.25} style={[s.tagText, { fontSize: scaleText(big ? 17 : slim ? 13 : 14, textScale) }, hot && s.tagTextHot]}>{value}</Text>}
    </View>
  );
});

/** The row along the top of every place. */
export const LabTopRow: React.FC<{ onBack: () => void; backLabel: string; backTestID: string; floor?: number; slim?: boolean; children?: React.ReactNode }> = ({ onBack, backLabel, backTestID, floor, slim: slimColumn = false, children }) => {
  const slim = useWindowDimensions().width < 410 || slimColumn;
  return (
    <View style={[s.top, slim && s.topSlim]}>
      <ModeBackButton onPress={onBack} accessibilityLabel={backLabel} testID={backTestID} compact={slim} />
      <QuickMuteButton testID="lab-quick-mute" size={slim ? 30 : 32} compact={slim} />
      {floor !== undefined && <View style={[s.trailPlate, slim && s.trailSlim]}><LabClimbDots floor={floor} size={slim ? 5 : 10} /></View>}
      <View style={[s.topRight, slim && s.topRightSlim]}>{children}</View>
    </View>
  );
};

/** A name painted on a sign, for whoever or wherever this is. */
export const LabSign: React.FC<{ text: string; size?: number; lines?: number; testID?: string }> = memo(function LabSign({ text, size = 17, lines = 1, testID }) {
  const textScale = useTextScale();
  return <Text testID={testID} style={[s.sign, { fontSize: scaleText(size, textScale), lineHeight: Math.round(scaleText(size, textScale) * 1.22) }]} numberOfLines={lines}>{text}</Text>;
});

/** The painting of a place behind a whole screen. */
export const LabPlaceArt: React.FC<{ place: LabPlaceId }> = ({ place }) => (
  <View pointerEvents="none" style={s.art}><Image source={ART[place].source} resizeMode="cover" accessibilityIgnoresInvertColors style={s.image} /></View>
);

export const LabPlace: React.FC<{
  place: LabPlaceId; topInset: number; onBack: () => void; backLabel: string; backTestID: string; floor?: number;
  /** Badges at the top right. */
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>; children: React.ReactNode;
}> = ({ place, topInset, onBack, backLabel, backTestID, floor, right, style, children }) => {
  const art = ART[place];
  const darkTop = place === 'summit' || place === 'fallen';
  return (
    <View style={[s.scene, { paddingTop: topInset + 6 }, style]}>
      {darkTop && <StatusBar style="light" />}
      <View pointerEvents="none" style={s.art}>
        <Image source={art.source} resizeMode="cover" accessibilityIgnoresInvertColors style={s.image} />
        {art.veil && <View style={[StyleSheet.absoluteFill, { backgroundColor: art.veil }]} />}
      </View>
      <LabTopRow onBack={onBack} backLabel={backLabel} backTestID={backTestID} floor={floor}>{right}</LabTopRow>
      {children}
      <View pointerEvents="none" style={s.ledge}><PaperTextureLayer tone="kraft" opacity={0.3} /></View>
    </View>
  );
};

const s = StyleSheet.create({
  scene: { position: 'relative', paddingHorizontal: 8, paddingBottom: 9, zIndex: 3 },
  art: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  image: { position: 'absolute', width: '100%', height: '100%' },
  ledge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 9, backgroundColor: '#8A6239', borderTopWidth: 2.5, borderTopColor: '#B98B58', borderBottomWidth: 3, borderBottomColor: '#5B3E20', overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, zIndex: 3 },
  topSlim: { gap: 6 },
  topRight: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 5 },
  topRightSlim: { gap: 3 },
  trailPlate: { height: 30, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 15, backgroundColor: SCENE_CREAM, borderWidth: 1.5, borderColor: '#CBB89A' },
  trailSlim: { height: 26, paddingHorizontal: 5 },
  tag: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 5, paddingRight: 8, borderRadius: 16, backgroundColor: SCENE_CREAM, borderWidth: 1.5, borderColor: '#CBB89A' },
  tagBig: { height: 40, paddingLeft: 7, borderRadius: 13 },
  tagSlim: { height: 23, gap: 3, paddingLeft: 5, paddingRight: 7, borderRadius: 11.5 },
  tagHot: { backgroundColor: '#B91C1C', borderColor: '#7F1D1D' },
  tagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  tagTextHot: { color: '#FFFDF7' },
  sign: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, textAlign: 'center', backgroundColor: SCENE_CREAM, borderRadius: 10, overflow: 'hidden', paddingHorizontal: 11, paddingVertical: 2, maxWidth: '100%' },
});
