/** Four ways to climb for a party, two by two, with one line below. Alone, it is a screen of its own (`LabDifficultyScreen`). */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
}> = ({ value, onPick }) => {
  const textScale = useTextScale();
  return (
    <View style={s.root} testID="lab-difficulty">
      <View style={s.grid} accessibilityRole="tablist">
        {LAB_DIFFICULTIES.map(d => {
          const on = d.id === value;
          return (
            <TactilePressable key={d.id} testID={`lab-difficulty-${d.id}`} onPress={() => onPick?.(d.id)} disabled={!onPick} translateY={BTN_PRESS.smallTranslateY}
              style={[s.option, on && { backgroundColor: d.color, borderColor: INK }, !onPick && !on && s.off]}
              accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${d.name}. ${d.line}`}>
              <CraftIcon name={d.icon} size={19} />
              <Text style={[s.name, { fontSize: scaleText(14, textScale) }, on && s.nameOn]} numberOfLines={1} adjustsFontSizeToFit>{d.name}</Text>
            </TactilePressable>
          );
        })}
      </View>
      <Text testID="lab-difficulty-line" style={[s.line, { fontSize: scaleText(13.5, textScale) }]}>{labDifficulty(value).line}</Text>
    </View>
  );
};

const s = StyleSheet.create({
  root: { gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { flexGrow: 1, flexBasis: '46%', minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  off: { opacity: 0.55 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  nameOn: { color: PAPER.stickerWhite },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
});
