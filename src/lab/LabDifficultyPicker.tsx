/** Three ways to climb, side by side, and one line that says what the chosen one changes. */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { INK, TactilePressable } from '@/components/ui';
import { CraftIcon } from '@/components/papercraft';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_DIFFICULTIES, labDifficulty } from './difficulty';
import type { LabDifficultyId } from './types';

export const LabDifficultyPicker: React.FC<{
  value: LabDifficultyId;
  /** Left out for a guest in a party: the host picks, and everyone sees it. */
  onPick?: (id: LabDifficultyId) => void;
  /** Off where the line is already on the button below. */
  showLine?: boolean;
  /** Width the screen around it takes away, such as the padding of the party card. */
  inset?: number;
}> = ({ value, onPick, showLine = true, inset = 0 }) => {
  const textScale = useTextScale();
  // Three names beside three icons do not fit a small phone: there the icon sits on top.
  const stacked = useWindowDimensions().width - inset < 360 * textScale;
  return (
    <View style={s.root} testID="lab-difficulty">
      <View style={s.row} accessibilityRole="tablist">
        {LAB_DIFFICULTIES.map(d => {
          const on = d.id === value;
          return (
            <TactilePressable key={d.id} testID={`lab-difficulty-${d.id}`} onPress={() => onPick?.(d.id)} disabled={!onPick} translateY={BTN_PRESS.smallTranslateY}
              style={[s.option, stacked && s.stacked, on && { backgroundColor: d.color, borderColor: INK }, !onPick && !on && s.off]}
              accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${d.name}. ${d.line}`}>
              <CraftIcon name={d.icon} size={20} />
              <Text style={[s.name, { fontSize: scaleText(13.5, textScale) }, on && s.nameOn]} numberOfLines={1} adjustsFontSizeToFit>{d.name}</Text>
            </TactilePressable>
          );
        })}
      </View>
      {showLine && <Text testID="lab-difficulty-line" style={[s.line, { fontSize: scaleText(13.5, textScale) }]}>{labDifficulty(value).line}</Text>}
    </View>
  );
};

const s = StyleSheet.create({
  root: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  option: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 5, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  stacked: { flexDirection: 'column', gap: 0, paddingHorizontal: 2, paddingVertical: 3 },
  off: { opacity: 0.55 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  nameOn: { color: PAPER.stickerWhite },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
});
