/**
 * Where you are on the mountain: one marker per floor, the elites as diamonds, the boss at the top as a crown.
 *  - `dots`  a small row for a top bar (the fight).
 *  - `ridge` the same climb drawn as a path up a mountain, for the screens between fights.
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CraftIcon } from '@/components/papercraft';
import { FighterAvatar } from '@/components/fighters';
import type { CharacterName } from '@/types';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_ENEMIES, enemyForLabFloor } from './catalog';

const PEAK = LAB_ENEMIES.length;

/** The six floors of the climb, or in Endless the six around where you are. */
const floorsAround = (floor: number): number[] => {
  const start = floor <= PEAK ? 1 : Math.max(PEAK + 1, floor - 2);
  return Array.from({ length: PEAK }, (_, i) => start + i);
};

const label = (floor: number): string => (floor <= PEAK ? `Floor ${floor} of ${PEAK}` : `Endless, floor ${floor}`);

const Marker: React.FC<{ floor: number; now: number; size: number; textScale: number; light: boolean }> = ({ floor, now, size, textScale, light }) => {
  const foe = enemyForLabFloor(floor);
  const isNow = floor === now;
  const done = floor < now;
  const box = isNow ? Math.max(18, Math.round(size * 1.75)) : size;
  const boss = foe.isBoss;
  return (
    <View style={[s.marker, { width: box, height: box }]}>
      <View style={[
        s.markerFace, { borderRadius: foe.isElite ? 3 : box / 2 }, foe.isElite && s.diamond,
        light ? s.aheadLight : s.ahead, done && s.done, isNow && s.now,
      ]} />
      {isNow ? (
        <Text style={[s.nowText, { fontSize: scaleText(Math.max(11, Math.round(box * 0.56)), textScale), lineHeight: box }]}>{floor}</Text>
      ) : boss && !done ? (
        <View style={s.crown}><CraftIcon name="crown" size={size + 7} /></View>
      ) : null}
    </View>
  );
};

export const LabClimbDots: React.FC<{
  floor: number;
  size?: number;
  light?: boolean;
  style?: StyleProp<ViewStyle>;
}> = memo(function LabClimbDots({ floor, size = 11, light = false, style }) {
  const textScale = useTextScale();
  const floors = floorsAround(floor);
  return (
    <View style={[s.dots, style]} accessible accessibilityLabel={label(floor)} testID="lab-climb-trail">
      {floors.map((f, i) => (
        <React.Fragment key={f}>
          {i > 0 && <View style={[s.link, light ? s.linkLight : null, f <= floor && s.linkDone]} />}
          <Marker floor={f} now={floor} size={size} textScale={textScale} light={light} />
        </React.Fragment>
      ))}
    </View>
  );
});

/** Marker positions along the ridge (percent of the box), from the valley to the peak. */
const RIDGE: readonly (readonly [number, number])[] = [[9, 82], [25, 66], [41, 72], [58, 48], [74, 52], [88, 20]];

export const LabClimbRidge: React.FC<{
  floor: number;
  fighter?: CharacterName;
  height?: number;
  style?: StyleProp<ViewStyle>;
}> = memo(function LabClimbRidge({ floor, fighter, height = 96, style }) {
  const textScale = useTextScale();
  const floors = floorsAround(floor);
  const at = floors.indexOf(floor);
  const line = RIDGE.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
  const walked = RIDGE.slice(0, at + 1).map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
  return (
    <View style={[s.ridge, { height }, style]} accessible accessibilityLabel={label(floor)} testID="lab-climb-ridge">
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Path d="M 0 100 L 0 74 L 14 58 L 25 66 L 44 34 L 56 46 L 78 8 L 100 40 L 100 100 Z" fill="#8FA7B8" fillOpacity={0.42} />
        <Path d="M 72 18.5 L 78 8 L 87 21 L 82 25 L 78 20 L 75 24 Z" fill="#FFFDF7" fillOpacity={0.9} />
        <Path d="M 0 100 L 0 90 L 9 84 L 25 68 L 41 75 L 58 50 L 74 55 L 88 24 L 100 46 L 100 100 Z" fill="#5E7C6B" />
        <Path d={line} fill="none" stroke="#FFFDF7" strokeOpacity={0.6} strokeWidth={2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        {at > 0 && <Path d={walked} fill="none" stroke={PAPER.gold} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </Svg>
      {floors.map((f, i) => (
        <View key={f} style={[s.spot, { left: `${RIDGE[i][0]}%`, top: `${RIDGE[i][1]}%` }]}>
          <Marker floor={f} now={floor} size={14} textScale={textScale} light />
        </View>
      ))}
      {fighter && at >= 0 && (
        <View pointerEvents="none" style={[s.climber, { left: `${RIDGE[at][0]}%`, top: `${RIDGE[at][1]}%` }]}>
          <FighterAvatar character={fighter} size={40} mood="idle" animate={false} lightweight paperCutout showStandeeBase={false} />
        </View>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  link: { width: 5, height: 3, backgroundColor: 'rgba(54, 36, 18, 0.35)' },
  linkLight: { backgroundColor: 'rgba(255, 253, 247, 0.6)' },
  linkDone: { backgroundColor: PAPER.gold },
  marker: { alignItems: 'center', justifyContent: 'center' },
  markerFace: { ...StyleSheet.absoluteFillObject, borderWidth: 1.5 },
  diamond: { transform: [{ rotate: '45deg' }, { scale: 0.84 }] },
  ahead: { backgroundColor: '#E8DAC0', borderColor: '#8C7355' },
  aheadLight: { backgroundColor: '#F6EBD2', borderColor: '#5B4632' },
  done: { backgroundColor: PAPER.gold, borderColor: '#8A5A0B' },
  now: { backgroundColor: '#FFFDF7', borderColor: PAPER.ink, borderWidth: 2 },
  nowText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  crown: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  ridge: { position: 'relative', width: '100%', overflow: 'visible' },
  spot: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  climber: { position: 'absolute', width: 40, height: 40, marginLeft: -20, marginTop: -50 },
});
