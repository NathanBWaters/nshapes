/**
 * One small job that belongs to one card: a picture and a word, on a paper tab that sticks out from behind it. It stands
 * beside the card and not on it, so nobody buys a card who wanted to read about it.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { CraftIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export const LabCardTab: React.FC<{
  testID: string; icon: 'lock' | 'heart' | 'recycle' | 'why'; word: string; tone: 'plain' | 'on' | 'heart' | 'fuse' | 'why'; disabled?: boolean; onPress: () => void; accessibilityLabel: string; selected?: boolean;
  /** On a narrow or short phone. */
  small?: boolean;
  /** Only the picture: for two tabs that share a row. */
  bare?: boolean;
}> = ({ testID, icon, word, tone, disabled = false, onPress, accessibilityLabel, selected, small = false, bare = false }) => {
  const px = small ? (word.length > 5 ? 10 : 11) : 11.5;
  const textScale = useTextScale();
  return (
    <TactilePressable testID={testID} translateY={BTN_PRESS.smallTranslateY} disabled={disabled} onPress={onPress}
      style={[st.side, small && st.sideSmall, bare && st.sideBare, st[`side_${tone}`], disabled && st.sideOff]} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}>
      {icon === 'why'
        ? <Text style={[st.mark, { fontSize: small ? 18 : 22, lineHeight: small ? 19 : 23 }]}>?</Text>
        : <CraftIcon name={icon} size={small ? 16 : 20} />}
      {!bare && <Text style={[st.sideText, st[`sideText_${tone}`], { fontSize: scaleText(px, textScale), lineHeight: Math.round(scaleText(px, textScale) * 1.2) }]} numberOfLines={1}>{word}</Text>}
    </TactilePressable>
  );
};

/** The column the tabs of one card stand in. */
export const cardTabs = StyleSheet.create({
  column: { zIndex: 1, width: 50, marginLeft: -5, gap: 6, paddingVertical: 8, justifyContent: 'center' },
  slim: { width: 45, paddingVertical: 2, gap: 3 },
  /** Four jobs: the first two share a row, so the column is a little wider. */
  wide: { width: 66 },
  pair: { flexDirection: 'row', flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 34, maxHeight: 58 },
  slot: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 34, maxHeight: 58 },
  card: { flex: 1, minWidth: 0, zIndex: 2 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
});

const st = StyleSheet.create({
  side: { flexGrow: 1, flexBasis: 0, minHeight: 42, maxHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 0, paddingLeft: 5, paddingRight: 2, paddingVertical: 2, borderTopRightRadius: 13, borderBottomRightRadius: 13, borderWidth: 1.5, borderLeftWidth: 0, borderBottomWidth: 3.5 },
  sideSmall: { minHeight: 34, paddingLeft: 5, paddingRight: 0, paddingVertical: 0, borderBottomWidth: 3 },
  sideBare: { maxHeight: 'auto', paddingLeft: 3, paddingRight: 0 },
  side_plain: { backgroundColor: '#EAD7B2', borderColor: '#A98654' },
  side_on: { backgroundColor: '#C8641B', borderColor: '#7F3B0B' },
  side_heart: { backgroundColor: '#F7DDD2', borderColor: '#C07B6B' },
  side_fuse: { backgroundColor: '#DCCDF6', borderColor: '#7E5DBE' },
  side_why: { backgroundColor: '#CFE6EE', borderColor: '#5F98AC' },
  sideOff: { opacity: 0.45 },
  sideText: { fontFamily: DISPLAY_FONT, fontWeight: '900' },
  sideText_plain: { color: INK },
  sideText_on: { color: '#FFFDF7' },
  sideText_heart: { color: '#991B1B' },
  sideText_fuse: { color: '#4C1D95' },
  sideText_why: { color: '#14485A' },
  mark: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#14485A' },
});
