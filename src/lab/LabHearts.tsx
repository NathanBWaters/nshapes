/**
 * Your hearts in a fight. Alone they are a row of real hearts beside your hero, the lost ones left as empty places, so how
 * much is left is seen and not read. With friends there is no room for a row: a tag under you, bigger than theirs.
 * A heart you lose swells and drops out of its place.
 */
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, exitMs, stayDelay, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { SCENE_CREAM } from './LabPlace';

/** So many fit as hearts. More than that is one heart and a number. */
const MOST = 14;
const LOW = 2;
const HEART = 'M 16 27.8 C 14.8 27 4.2 20.1 4.2 12.1 C 4.2 7.6 7.6 4.6 11.4 4.6 C 13.7 4.6 15.2 6 16 7.5 C 16.8 6 18.3 4.6 20.6 4.6 C 24.4 4.6 27.8 7.6 27.8 12.1 C 27.8 20.1 17.2 27 16 27.8 Z';
const DROP = { px: 26, turn: 16 } as const;

/** Where a heart was. */
const Place: React.FC<{ size: number }> = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 32 32"><Path d={HEART} fill="#E6D8BC" stroke="#B9A17A" strokeWidth={2} strokeDasharray="3.4 2.6" /></Svg>
);

const Lost: React.FC<{ size: number; reduced: boolean }> = ({ size, reduced }) => {
  const scale = useSharedValue(1), down = useSharedValue(0), shown = useSharedValue(1);
  useEffect(() => {
    const swell = MS.feedback, fall = exitMs(MS.panel);
    shown.value = stayDelay(swell + Math.round(fall * 0.4), stayTiming(0, { duration: Math.round(fall * 0.6), easing: EASE.exitSoft }));
    if (!reduced) {
      scale.value = withTiming(SCALE.slam, { duration: swell, easing: EASE.enter });
      down.value = withDelay(swell, withTiming(1, { duration: fall, easing: EASE.exitSoft }));
    }
    return () => { cancelAnimation(scale); cancelAnimation(down); cancelAnimation(shown); };
  }, [down, reduced, scale, shown]);
  const look = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: down.value * DROP.px }, { rotate: `${down.value * DROP.turn}deg` }, { scale: scale.value }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.lost, look]}><CraftIcon name="heart" size={size} /></Animated.View>;
};

/** A heart won back, or one you still have. */
const Full: React.FC<{ size: number; fresh: boolean; reduced: boolean }> = ({ size, fresh, reduced }) => {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!fresh || reduced) return;
    scale.value = withSequence(withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively));
    return () => cancelAnimation(scale);
  }, [fresh, reduced, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={pop}><CraftIcon name="heart" size={size} /></Animated.View>;
};

/** What changed since the last look: which hearts went, which came. */
const useHeartNews = (hearts: number) => {
  const [seen, setSeen] = useState({ hearts, from: hearts, turn: 0 });
  if (seen.hearts !== hearts) setSeen({ hearts, from: seen.hearts, turn: seen.turn + 1 });
  return { turn: seen.turn, lost: (i: number) => i >= seen.hearts && i < seen.from, won: (i: number) => i >= seen.from && i < seen.hearts };
};

const say = (hearts: number, shields: number): string => `${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left${shields > 0 ? `, ${shields} ${shields === 1 ? 'shield' : 'shields'}` : ''}`;

export const LabHearts: React.FC<{ hearts: number; max: number; shields: number; /** How wide it may be. */ room: number; size: number; reduced: boolean }> = memo(function LabHearts({ hearts, max, shields, room, size, reduced }) {
  const textScale = useTextScale();
  const news = useHeartNews(hearts);
  const places = Math.max(max, hearts);
  const asNumber = places > MOST;
  const shieldW = shields > 0 ? size + 24 : 0;
  // They move together when there are many: every one is still seen.
  const step = Math.min(size + 1, (room - 16 - shieldW - size) / Math.max(1, places - 1));
  return (
    <View style={[s.plate, { height: size + 11 }, hearts <= LOW && s.low]} testID="lab-hearts" accessible accessibilityLabel={say(hearts, shields)}>
      {asNumber ? (
        <><CraftIcon name="heart" size={size + 2} /><Text style={[s.number, { fontSize: scaleText(Math.round(size * 0.86), textScale) }, hearts <= LOW && s.lowText]}>{hearts}</Text></>
      ) : (
        <View style={{ width: step * (places - 1) + size, height: size }}>
          {Array.from({ length: places }, (_, i) => (
            <View key={i} style={[s.heart, { left: i * step, width: size, height: size }]}>
              {i < hearts ? <Full size={size} fresh={news.won(i)} reduced={reduced} /> : <Place size={size} />}
              {news.lost(i) && <Lost key={news.turn} size={size} reduced={reduced} />}
            </View>
          ))}
        </View>
      )}
      {shields > 0 && <View style={s.shields} testID="lab-hud-shields"><CraftIcon name="shield" size={size} /><Text style={[s.number, { fontSize: scaleText(Math.round(size * 0.74), textScale) }]}>{shields}</Text></View>}
    </View>
  );
});

/** You, among your friends. */
export const LabHeartTag: React.FC<{ hearts: number; shields: number; reduced: boolean }> = memo(function LabHeartTag({ hearts, shields, reduced }) {
  const textScale = useTextScale();
  const news = useHeartNews(hearts);
  const px = scaleText(14, textScale);
  return (
    <View style={[s.tag, hearts <= LOW && s.low]} testID="lab-hearts" accessible accessibilityLabel={`You: ${say(hearts, shields)}`}>
      <Text style={[s.number, { fontSize: px }, hearts <= LOW && s.lowText]}>You</Text>
      <View><CraftIcon name="heart" size={17} />{news.lost(hearts) && <Lost key={news.turn} size={17} reduced={reduced} />}</View>
      <Text style={[s.number, { fontSize: px }, hearts <= LOW && s.lowText]}>{hearts}</Text>
      {shields > 0 && <View style={s.shields} testID="lab-hud-shields"><CraftIcon name="shield" size={16} /><Text style={[s.number, { fontSize: px }]}>{shields}</Text></View>}
    </View>
  );
});

const s = StyleSheet.create({
  plate: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 7, borderRadius: 14, backgroundColor: SCENE_CREAM, borderWidth: 1.75, borderColor: '#CBB28B' },
  heart: { position: 'absolute', top: 0 },
  lost: { alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  shields: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  number: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  low: { backgroundColor: '#FFE1DC', borderColor: '#C42B1F' },
  lowText: { color: '#96180E' },
  tag: { height: 25, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, borderRadius: 13, backgroundColor: '#FFFDF7', borderWidth: 1.75, borderColor: '#A9814C' },
});
