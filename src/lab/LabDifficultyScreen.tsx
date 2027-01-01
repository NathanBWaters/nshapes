/** How hard the climb will be, on a screen of its own: four rows, and a tap on one starts the climb. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import type { CharacterName } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_DIFFICULTIES } from './difficulty';
import { LabPlace, LabSign } from './LabPlace';
import type { LabDifficultyId } from './types';

export const LabDifficultyScreen: React.FC<{
  fighter: CharacterName;
  /** The one to press: what was picked last time, or Relaxed for somebody new. */
  suggested: LabDifficultyId;
  /** Nobody has won here yet: say which one is the way in. */
  firstTime: boolean;
  onPick: (id: LabDifficultyId) => void;
  onBack: () => void;
  backLabel?: string;
  topInset: number;
  bottomInset: number;
}> = ({ fighter, suggested, firstTime, onPick, onBack, backLabel = 'Back to the heroes', topInset, bottomInset }) => {
  const height = useWindowDimensions().height - topInset - bottomInset;
  const textScale = useTextScale();
  const short = height < 700;
  return (
    <View style={s.root} testID="lab-difficulty-screen">
      <LabPlace place="camp" topInset={topInset} onBack={onBack} backLabel={backLabel} backTestID="lab-difficulty-back">
        <View style={s.stage}>
          <FighterAvatar character={fighter} size={short ? 84 : 128} mood="idle" paperCutout showStandeeBase />
          <LabSign text="How hard?" size={short ? 19 : 23} />
        </View>
      </LabPlace>
      <ScrollView
        style={s.rowsScroll}
        contentContainerStyle={[s.rows, short && s.rowsShort, { paddingBottom: bottomInset + 12 }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {LAB_DIFFICULTIES.map(d => {
          const on = d.id === suggested;
          return (
            <TactilePressable key={d.id} testID={`lab-difficulty-${d.id}`} onPress={() => onPick(d.id)} translateY={BTN_PRESS.translateY}
              style={[s.row, short && s.rowShort, PAPER_SHADOW.sm, on && s.rowOn]} accessibilityRole="button" accessibilityLabel={`${d.name}. ${d.line}`}>
              <View style={[s.icon, short && s.iconShort, { backgroundColor: d.color }]}><CraftIcon name={d.icon} size={short ? 28 : 36} /></View>
              <View style={s.words}>
                <Text style={[s.name, { fontSize: scaleText(short ? 18 : 21, textScale) }]}>{d.name}</Text>
                <Text style={[s.line, { fontSize: scaleText(short ? 13.5 : 15, textScale) }]}>{d.line}</Text>
              </View>
              {firstTime && d.id === 'relaxed' ? <View style={s.tag}><Text style={[s.tagText, { fontSize: scaleText(12.5, textScale) }]}>Start here</Text></View> : null}
            </TactilePressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  stage: { alignItems: 'center', gap: 3, paddingBottom: 8 },
  rowsScroll: { flex: 1, minHeight: 0 },
  rows: { flexGrow: 1, justifyContent: 'center', gap: 12, padding: 14, maxWidth: 520, width: '100%', alignSelf: 'center' },
  rowsShort: { gap: 8, padding: 10 },
  row: { minHeight: 86, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 5, borderColor: '#CBB28B' },
  rowShort: { minHeight: 68, gap: 10, paddingHorizontal: 10, paddingVertical: 6 },
  rowOn: { backgroundColor: PAPER.goldLight, borderColor: '#8A5A0B' },
  icon: { width: 58, height: 58, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  iconShort: { width: 46, height: 46, borderRadius: 14 },
  words: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  line: { fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A' },
  tag: { position: 'absolute', top: -9, right: 12, paddingHorizontal: 9, paddingVertical: 2.5, borderRadius: 9, backgroundColor: '#15703A' },
  tagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
});
