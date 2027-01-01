/** Who did how much to the foe: everybody in one row after a floor, and one under the other at the end of a climb. */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { PaperSurface } from '@/components/papercraft';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import type { CoopDamageComparison } from '@/coop/types';
import { formatBigNumber } from '@/utils/bigNumber';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export interface CoopDamageComparisonCardProps {
  comparison: CoopDamageComparison;
  title?: string;
  testID?: string;
  /** Between two floors: everybody in one row. */
  brief?: boolean;
}

const short = (n: number): string => formatBigNumber(Math.max(0, Math.round(n)), { compactFrom: 1000 });
const inFull = (n: number): string => Math.max(0, Math.round(n)).toLocaleString('en-US');

export const CoopDamageComparisonCard: React.FC<CoopDamageComparisonCardProps> = ({ comparison, title = 'Who did how much', testID = 'coop-damage-comparison', brief = false }) => {
  const narrow = useWindowDimensions().width < 360;
  const textScale = useTextScale();
  const players = comparison.players.slice(0, COOP_MAX_PLAYERS);
  if (!players.length) return null;
  const crowd = players.length > 4;
  const most = Math.max(1, ...players.map(p => p.totalDamage));
  return (
    <PaperSurface testID={testID} tone="cream" elevation="sm" radius={14} borderWidth={2} borderColor={PAPER.kraftRim} contentStyle={brief ? s.brief : s.full}>
      {brief ? (
        <View style={s.row}>
          {players.map(p => (
            <View key={p.playerId} style={[s.slot, crowd && s.slotCrowd]} accessible accessibilityLabel={`${p.isLocal ? 'You' : p.name}: ${inFull(p.totalDamage)} damage`}>
              <FighterAvatar character={p.fighter} size={narrow ? 24 : crowd ? 28 : 34} animate={false} />
              <View style={s.words}>
                <Text style={[s.name, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{p.isLocal ? 'You' : p.name}</Text>
                <Text style={[s.damage, { fontSize: scaleText(narrow ? 13 : 14.5, textScale) }]}>{short(p.totalDamage)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <>
          <Text style={[s.title, { fontSize: scaleText(16, textScale) }]}>{title}</Text>
          {[...players].sort((a, b) => b.totalDamage - a.totalDamage).map(p => (
            <View key={p.playerId} style={s.line} testID={`coop-damage-${p.isLocal ? 'you' : p.playerId}`} accessible accessibilityLabel={`${p.isLocal ? 'You' : p.name}: ${inFull(p.totalDamage)} damage`}>
              <FighterAvatar character={p.fighter} size={32} animate={false} />
              <View style={s.lineWords}>
                <View style={s.lineTop}>
                  <Text style={[s.name, s.lineName, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>{p.isLocal ? 'You' : p.name}</Text>
                  <Text style={[s.damage, { fontSize: scaleText(15, textScale) }]}>{inFull(p.totalDamage)}</Text>
                </View>
                <View style={s.track}><View style={[s.bar, { width: `${Math.max(2, (100 * p.totalDamage) / most)}%`, backgroundColor: p.color }]} /></View>
              </View>
            </View>
          ))}
        </>
      )}
    </PaperSurface>
  );
};

const s = StyleSheet.create({
  brief: { paddingHorizontal: 10, paddingVertical: 7 },
  full: { padding: 12, gap: 9 },
  row: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  slot: { flexGrow: 1, flexBasis: 0, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  slotCrowd: { flexGrow: 0, flexBasis: '25%' },
  words: { flexShrink: 1, minWidth: 0 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#4A3626' },
  damage: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  lineWords: { flex: 1, minWidth: 0, gap: 3 },
  lineTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineName: { flex: 1, minWidth: 0 },
  track: { height: 9, borderRadius: 5, overflow: 'hidden', backgroundColor: PAPER.creamMuted },
  bar: { height: 9, borderRadius: 5 },
});

export default CoopDamageComparisonCard;
