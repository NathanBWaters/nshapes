/**
 * What a hero, weapon, evolution, union, craft action, dare, or item does, as pure Green + / Red − bullets (`LabBullets.tsx`).
 *
 * Pure visual polarity standard (Master Plan v3 §1.3):
 *  - At most TWO green `+` bullets (`#1C6B43`) above a dashed kraft divider and at most ONE red `−` bullet (`#B42318`) below.
 *  - Triple-encoded by Sign (`+` / `−`), Position (above / below divider), and Color (100% colorblind-safe).
 *  - ZERO `"Catch:"`, `"Downside:"`, or `"Penalty:"` prefixes anywhere.
 *  - A Set to look for is drawn as three small cards (`LabSetPicture`).
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Rect } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { INK } from '@/components/ui';
import type { Color, Shading, Shape } from '@/types';
import { CARD_SHAPE_GEOMETRY } from '@/utils/cardVisuals';
import { cardColorHex, useColorblind } from '@/utils/cardColors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { DamageSourceSummary } from '@/components/damageStory/story';
import { LAB_ATTR_MAP } from './catalog';
import { describeLabDamageSource } from './damageStory';
import { LAB_SET_WORDS, LAB_WORD_MEANINGS, labBulletsText } from './itemBullets';
import type { LabAttrId, LabBullet, LabBulletIcon, LabBullets as Bullets, LabRunState, LabSetPattern } from './types';

const GOOD = '#1C6B43';
const BAD = '#B42318';

// ─── The Set to look for ─────────────────────────────────────────────────────

type MiniCard = readonly [Shape, Color, 1 | 2 | 3, Shading];
const three = (a: MiniCard, b: MiniCard, c: MiniCard) => [a, b, c] as const;
/** Three cards of one kind, with the other traits mixed so only the shared one stands out. */
const shades = (shading: Shading) => three(['oval', 'red', 1, shading], ['diamond', 'green', 1, shading], ['squiggle', 'purple', 1, shading]);
const counts = (n: 1 | 2 | 3) => three(['oval', 'red', n, 'solid'], ['diamond', 'green', n, 'solid'], ['squiggle', 'purple', n, 'solid']);
const colored = (color: Color) => three(['oval', color, 1, 'solid'], ['diamond', color, 1, 'solid'], ['squiggle', color, 1, 'solid']);
const shaped = (shape: Shape) => three([shape, 'red', 1, 'solid'], [shape, 'green', 1, 'solid'], [shape, 'purple', 1, 'solid']);
const same = (shape: Shape, color: Color, n: 1 | 2 | 3 = 1) => three([shape, color, n, 'solid'], [shape, color, n, 'solid'], [shape, color, n, 'solid']);

const SET_CARDS: Readonly<Record<LabSetPattern, readonly MiniCard[]>> = {
  orange: colored('red'), blue: colored('green'), purple: colored('purple'),
  circles: shaped('oval'), triangles: shaped('diamond'), bolts: shaped('squiggle'),
  ones: counts(1), twos: counts(2), threes: counts(3), sameCount: counts(2),
  countUp: three(['oval', 'green', 1, 'solid'], ['oval', 'green', 2, 'solid'], ['oval', 'green', 3, 'solid']),
  solid: shades('solid'), striped: shades('striped'), outline: shades('open'),
  shadings: three(['oval', 'green', 1, 'solid'], ['oval', 'green', 1, 'striped'], ['oval', 'green', 1, 'open']),
  shapes: colored('green'),
  rainbow: shaped('oval'),
  identical: same('diamond', 'green', 2),
  different: three(['oval', 'red', 1, 'solid'], ['diamond', 'green', 2, 'solid'], ['squiggle', 'purple', 3, 'solid']),
  orangeCircles: same('oval', 'red'), blueBolts: same('squiggle', 'green'), purpleTriangles: same('diamond', 'purple'),
};

const CARD_W = 30;
const CARD_H = 38;
const CARD_STEP = 34;
const STRIPES = [7, 12, 17, 22] as const;

const MiniShape: React.FC<{ shape: Shape; color: string; shading: Shading }> = ({ shape, color, shading }) => {
  const fill = shading === 'solid' ? color : 'none';
  const { cx, cy, r } = CARD_SHAPE_GEOMETRY.circle;
  return (
    <>
      {shading === 'striped' && STRIPES.map(y => {
        const half = shape === 'oval' ? Math.sqrt(Math.max(0, r * r - (y - cy) ** 2)) : shape === 'diamond' ? (y - 2.2) * 0.4 : 5;
        return <Line key={y} x1={cx - half} x2={cx + half} y1={y} y2={y} stroke={color} strokeWidth={2.2} />;
      })}
      {shape === 'oval' ? <Circle cx={cx} cy={cy} r={r} fill={fill} stroke={color} strokeWidth={2.6} />
        : <Polygon points={shape === 'diamond' ? CARD_SHAPE_GEOMETRY.trianglePoints : CARD_SHAPE_GEOMETRY.boltPoints} fill={fill} stroke={color} strokeWidth={2.6} strokeLinejoin="round" />}
    </>
  );
};

/** Where one, two or three shapes sit on a small card, and how big. */
const SPOTS: Readonly<Record<1 | 2 | 3, readonly (readonly [number, number, number])[]>> = {
  1: [[15, 19, 0.86]],
  2: [[15, 11, 0.54], [15, 27, 0.54]],
  3: [[9.5, 10.5, 0.46], [20.5, 19, 0.46], [9.5, 27.5, 0.46]],
};

/** Three small cards: the Set to look for. */
export const LabSetPicture: React.FC<{ set: LabSetPattern; height?: number }> = memo(function LabSetPicture({ set, height = 25 }) {
  const colorblind = useColorblind();
  const w = CARD_STEP * 2 + CARD_W + 2;
  const h = CARD_H + 2;
  return (
    <Svg width={(w / h) * height} height={height} viewBox={`-1 -1 ${w} ${h}`}>
      {SET_CARDS[set].map(([shape, color, count, shading], i) => (
        <G key={i} transform={`translate(${i * CARD_STEP}, 0)`}>
          <Rect x={0} y={0} width={CARD_W} height={CARD_H} rx={5} fill="#FFFDF7" stroke="#B99B6C" strokeWidth={1.6} />
          {SPOTS[count].map(([x, y, size], n) => (
            <G key={n} transform={`translate(${x - 12 * size}, ${y - 15 * size}) scale(${size})`}>
              <MiniShape shape={shape} color={cardColorHex(color, undefined, colorblind)} shading={shading} />
            </G>
          ))}
        </G>
      ))}
    </Svg>
  );
});

// ─── The bullets ─────────────────────────────────────────────────────────────

const PLAIN_ICONS: Readonly<Record<Exclude<LabBulletIcon, LabAttrId>, readonly [IconName, string]>> = {
  hit: ['lorc/fist', '#9A3412'], roll: ['delapouite/rolling-dices', '#4A3826'], shading: ['delapouite/stamper', '#6D28D9'],
  paint: ['delapouite/paint-roller', '#C026D3'], eye: ['lorc/sheikah-eye', '#0284C7'], mistake: ['lorc/cross-mark', '#B42318'],
  hourglass: ['lorc/hourglass', '#8A5A0B'], copy: ['lorc/body-swapping', '#0E7490'], wild: ['delapouite/card-joker', '#7C3AED'],
  circle: ['lorc/bright-explosion', '#C2410C'], chest: ['skoll/open-treasure-chest', '#A16207'], foe: ['lorc/daemon-skull', '#4A3826'],
  lock: ['lorc/padlock', '#8A5A0B'], evolve: ['delapouite/sparkles', '#7C3AED'],
};
const isAttr = (id: LabBulletIcon): id is LabAttrId => id in LAB_ATTR_MAP;
const iconOf = (id: LabBulletIcon): readonly [IconName, string] => (isAttr(id) ? [LAB_ATTR_MAP[id].icon, LAB_ATTR_MAP[id].color] : PLAIN_ICONS[id]);

const NUMBER = /([+−×]?\d+(?:\.\d+)?(?:%|st|nd|rd|th|s(?!\w))?)/g;
const LEADING_POLARITY_SIGN = /^[+\-−]\s*/;

const Bullet: React.FC<{ bullet: LabBullet; bad?: boolean; px: number }> = ({ bullet, bad = false, px }) => {
  const [icon, color] = iconOf(bullet.icon);
  const lineHeight = Math.round(px * 1.28);
  const dot = Math.round(px * 1.56);
  const signSize = Math.max(12, Math.round(px * 0.96));
  const cleanText = bullet.text.replace(LEADING_POLARITY_SIGN, '').replace('all climb', 'all\u00a0climb');
  return (
    <View style={s.bullet}>
      <View style={[s.dot, { width: dot, height: dot, borderRadius: dot / 2, marginTop: Math.min(0, Math.round((lineHeight - dot) / 2)) }, bad ? s.dotBad : s.dotGood]}>
        <Icon name={icon} size={Math.round(dot * 0.68)} color={color} noShadow />
      </View>
      <Text
        style={[
          s.polarity,
          bad ? s.polarityBad : s.polarityGood,
          { fontSize: signSize, lineHeight },
        ]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {bad ? '−' : '+'}
      </Text>
      <Text style={[s.text, bad && s.textBad, { fontSize: px, lineHeight }]}>
        {cleanText.split(NUMBER).map((part, i) => (i % 2 === 1 ? <Text key={i} style={bad ? s.numberBad : s.number}>{part}</Text> : part))}
      </Text>
    </View>
  );
};

/** The whole rule: when it happens, at most two green + lines and one red − line below a dashed divider. */
export const LabBullets: React.FC<{ bullets: Bullets; size?: number; testID?: string; style?: StyleProp<ViewStyle> }> = memo(function LabBullets({ bullets, size = 13, testID, style }) {
  const textScale = useTextScale();
  const px = scaleText(size, textScale);
  const when = bullets.when ?? (bullets.set ? LAB_SET_WORDS[bullets.set] : null);
  return (
    <View style={[s.root, style]} testID={testID} accessible accessibilityLabel={labBulletsText(bullets)}>
      {when && (
        <View style={s.when}>
          {bullets.set && <LabSetPicture set={bullets.set} height={Math.round(px * 1.9)} />}
          <Text style={[s.whenText, { fontSize: px - 0.5, lineHeight: Math.round(px * 1.22) }]}>{when}</Text>
        </View>
      )}
      {bullets.good.map(b => <Bullet key={b.text} bullet={b} px={px} />)}
      {bullets.bad && <View style={s.redDivider}><Bullet bullet={bullets.bad} bad px={px} /></View>}
    </View>
  );
});

/** What the shared damage story says about one of our weapons, items or heroes. */
export const labSourceCopy = (run: LabRunState) => (src: DamageSourceSummary) => {
  const copy = describeLabDamageSource(src.id, run);
  return copy ? { ...copy, body: <LabBullets bullets={copy.bullets} size={14.5} /> } : null;
};

// ─── What the words mean ─────────────────────────────────────────────────────

/** The effect words a player meets in these bullets, each once, in reading order. */
export const labWordsIn = (all: readonly Bullets[]): LabAttrId[] => {
  const seen = new Set<LabAttrId>();
  for (const b of all) for (const text of [b.when ?? '', ...b.good.map(g => g.text), b.bad?.text ?? '']) {
    for (const id of Object.keys(WORDS) as LabAttrId[]) if (WORDS[id]!.test(text)) seen.add(id);
  }
  return [...seen];
};
const WORDS: Partial<Record<LabAttrId, RegExp>> = {
  blast: /\bBlast/, fire: /\bFire/, laser: /\bLaser/, ricochet: /\bBounce/, echo: /\bEcho/, crit: /\bCrit/, holo: /\bHolo/,
  links: /\bLink/, shields: /\bShield/, marks: /\bMark/, luck: /\bLuck/, bolts: /\bBolt Charge/, slot_power: /\bspots?\b|Spot Power|Spot Damage/,
};

/** One line for each word: its picture, the word, what it does. */
export const LabWordList: React.FC<{ words: readonly LabAttrId[]; testID?: string }> = memo(function LabWordList({ words, testID }) {
  const textScale = useTextScale();
  const px = scaleText(14, textScale);
  return (
    <View style={s.words} testID={testID}>
      {words.map(id => {
        const a = LAB_ATTR_MAP[id];
        return (
          <View key={id} style={s.word} accessible accessibilityLabel={`${a.label.replace(/ %$/, '')}: ${LAB_WORD_MEANINGS[id]}`}>
            <View style={[s.dot, s.wordDot, { backgroundColor: a.bg }]}><Icon name={a.icon} size={20} color={a.color} noShadow /></View>
            <Text style={[s.wordText, { fontSize: px, lineHeight: Math.round(px * 1.3) }]}>
              <Text style={s.wordName}>{a.label.replace(/ %$/, '')}  </Text>{LAB_WORD_MEANINGS[id]}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

const s = StyleSheet.create({
  root: { gap: 5, minWidth: 0 },
  when: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 3, marginBottom: 1 },
  whenText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1F' },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, minWidth: 0 },
  dot: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  dotGood: { backgroundColor: '#D6E8CF' },
  dotBad: { backgroundColor: '#F8D3CB' },
  polarity: { fontFamily: DISPLAY_FONT, fontWeight: '900', flexShrink: 0, width: 10, textAlign: 'center' },
  polarityGood: { color: GOOD },
  polarityBad: { color: BAD },
  text: { flex: 1, minWidth: 0, fontFamily: BODY_FONT, fontWeight: '700', color: '#33261A' },
  textBad: { color: '#6E1A14' },
  number: { fontWeight: '900', color: GOOD },
  numberBad: { fontWeight: '900', color: BAD },
  redDivider: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: '#D3BC95', paddingTop: 5, marginTop: 1 },
  words: { gap: 9 },
  word: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  wordDot: { width: 32, height: 32, borderRadius: 16 },
  wordText: { flex: 1, minWidth: 0, fontFamily: BODY_FONT, fontWeight: '600', color: '#33261A' },
  wordName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
});
