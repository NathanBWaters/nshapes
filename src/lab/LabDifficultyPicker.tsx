/** Three ways to climb, side by side, with crisp trap/trait tags and one line below. */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { INK, TactilePressable } from '@/components/ui';
import { CraftIcon } from '@/components/papercraft';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_DIFFICULTIES, labDifficulty } from './difficulty';
import type { LabDifficultyId } from './types';

const DIFFICULTY_TAGS: Readonly<Record<LabDifficultyId, string>> = {
  standard: 'Cozy · no traps',
  challenging: 'Harder · traps',
  big_brain: '+1 trait · traps',
};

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
  const availW = useWindowDimensions().width - inset;
  // Three names beside three icons do not fit a small phone: there the icon sits on top.
  const stacked = availW < 410 * textScale;
  const ultraNarrow = availW < 360 * textScale;
  const nameSize = scaleText(ultraNarrow ? 11.5 : 13, textScale);
  const tagSize = scaleText(10.5, textScale);
  return (
    <View style={s.root} testID="lab-difficulty">
      <View style={s.row} accessibilityRole="tablist">
        {LAB_DIFFICULTIES.map(d => {
          const on = d.id === value;
          const tag = DIFFICULTY_TAGS[d.id];
          return (
            <TactilePressable key={d.id} testID={`lab-difficulty-${d.id}`} onPress={() => onPick?.(d.id)} disabled={!onPick} translateY={BTN_PRESS.smallTranslateY}
              style={[s.option, ultraNarrow && s.optionNarrow, on && { backgroundColor: d.color, borderColor: INK }, !onPick && !on && s.off]}
              accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${d.name}: ${tag}. ${d.line}`}>
              <View style={[s.head, stacked && s.headStacked]}>
                <CraftIcon name={d.icon} size={ultraNarrow ? 16 : 18} />
                <Text style={[s.name, { fontSize: nameSize, lineHeight: Math.round(nameSize * 1.15) }, on && s.nameOn]}>{d.name}</Text>
              </View>
              <Text testID={`lab-difficulty-tag-${d.id}`} style={[s.tag, { fontSize: tagSize, lineHeight: Math.round(tagSize * 1.18) }, on && s.tagOn]}>
                {tag}
              </Text>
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
  option: { flex: 1, minWidth: 0, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 5, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  optionNarrow: { paddingHorizontal: 3 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, maxWidth: '100%' },
  headStacked: { flexDirection: 'column', gap: 2 },
  off: { opacity: 0.55 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1, textAlign: 'center' },
  nameOn: { color: PAPER.stickerWhite },
  tag: { width: '100%', fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center', flexShrink: 1 },
  tagOn: { color: 'rgba(255, 253, 247, 0.92)' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
});
