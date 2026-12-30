/**
 * The picture that shows up when somebody sends a link to trioevo.com, built from the game's own parts: the same heroes,
 * cards, boss, stage and logo a player sees. `npm run store:link-card` photographs it into `public/og-hero.png`.
 *
 * In a chat it is about as wide as a thumb is long, so: one moment, big shapes, five words.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { G, Polygon, Svg } from 'react-native-svg';
import Card from '@/components/Card';
import { FighterAvatar } from '@/components/fighters';
import { NB3_ASSETS, NB3_ENV_ASSETS } from '@/components/papercraft';
import { raggedStar } from '@/lab/bigNumber';
import { dressedIn } from '@/lab/LabLookPieces';
import { labLook } from '@/lab/looks';
import type { RigEmotionId } from '@/rig/types';
import type { Card as CardType, CharacterName } from '@/types';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';

const W = 1200, H = 630;
const BOSS = require('../../assets/enemies/aliens/nebula-tri-hydra/idle.webp');
const PLATE = require('../../assets/papercraft/summit-hub-cta-gold.webp');
const INK = '#2A1810';

/** A real Set: color, shape and count are all different, shading is all the same. Thrown at the boss, so they rise to it. */
const SET: readonly { card: CardType; x: number; y: number; turn: number; trail: string }[] = [
  { card: { id: 'link-1', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false }, x: 440, y: 396, turn: -13, trail: '#DF5A00' },
  { card: { id: 'link-2', shape: 'diamond', color: 'green', number: 2, shading: 'solid', selected: false }, x: 576, y: 326, turn: -3, trail: '#007ED9' },
  { card: { id: 'link-3', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', selected: false }, x: 724, y: 262, turn: 8, trail: '#940E65' },
];
/** The size a card has on a phone, and how much bigger it is here. */
const CARD_W = 104, CARD_H = 138, CARD_UP = 1.46;
/** Where the cards were thrown from: the cat's paw. */
const PAW = { x: 262, y: 500 };

type Dressed = 'standard' | 'challenging' | 'big_brain';
/** Back to front. */
const CREW: readonly { hero: CharacterName; look?: Dressed; emotion: RigEmotionId; x: number; y: number; size: number }[] = [
  { hero: 'Panda', look: 'challenging', emotion: 'victory_proud', x: -22, y: 218, size: 245 },
  { hero: 'Axolotl', emotion: 'ecstatic_joy', x: 208, y: 222, size: 225 },
  { hero: 'Orange Tabby', emotion: 'fired_up', x: 30, y: 292, size: 335 },
];

const Burst: React.FC<{ x: number; y: number; size: number }> = ({ x, y, size }) => {
  const c = size / 2, r = c - 10;
  return (
    <Svg width={size} height={size} style={{ position: 'absolute', left: x - c, top: y - c }}>
      <Polygon points={raggedStar(19, r, r * 0.6, 0.3, 1, c + 4, c + 9)} fill="rgba(42, 24, 16, 0.3)" />
      <Polygon points={raggedStar(19, r, r * 0.6, 0.3, 1, c)} fill="#F5762A" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <Polygon points={raggedStar(19, r * 0.86, r * 0.56, 0.26, 1, c)} fill={PAPER.gold} />
      <Polygon points={raggedStar(19, r * 0.62, r * 0.42, 0.2, 1, c)} fill={PAPER.goldLight} />
    </Svg>
  );
};

/** Three strips of paper, one for each card, from the cat's paw to the last card: thin where they start, wide where they are now. */
const Swoosh: React.FC = () => {
  const [a, b, c, d] = [PAW, { x: 400, y: 560 }, { x: 640, y: 560 }, { x: 738, y: 262 }];
  const at = (t: number, off: number) => {
    const u = 1 - t, w = 0.12 + 0.88 * t;
    const x = u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t ** 3 * d.x;
    const y = u ** 3 * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t ** 3 * d.y;
    const dx = 3 * u * u * (b.x - a.x) + 6 * u * t * (c.x - b.x) + 3 * t * t * (d.x - c.x);
    const dy = 3 * u * u * (b.y - a.y) + 6 * u * t * (c.y - b.y) + 3 * t * t * (d.y - c.y);
    const len = Math.hypot(dx, dy);
    return `${(x - (dy / len) * off * w).toFixed(1)},${(y + (dx / len) * off * w).toFixed(1)}`;
  };
  const strip = (from: number, to: number) => {
    const steps = Array.from({ length: 25 }, (_, i) => i / 24);
    return [...steps.map(t => at(t, from)), ...steps.reverse().map(t => at(t, to))].join(' ');
  };
  return (
    <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
      <G transform="translate(4 9)"><Polygon points={strip(-68, 68)} fill="rgba(42, 24, 16, 0.3)" /></G>
      <Polygon points={strip(-66, 66)} fill={PAPER.stickerWhite} stroke={PAPER.stickerWhite} strokeWidth={6} strokeLinejoin="round" />
      {SET.map(({ card, trail }, i) => <Polygon key={card.id} points={strip(-62 + i * 42, -22 + i * 42)} fill={trail} />)}
    </Svg>
  );
};

export default function LinkCardPage() {
  return (
    <View testID="link-card" style={s.card}>
      <Image source={NB3_ENV_ASSETS.stageMeadow} style={s.stage} resizeMode="cover" />
      <Burst x={900} y={300} size={900} />
      <Image source={BOSS} style={s.boss} resizeMode="contain" />
      <Swoosh />
      {CREW.map(c => (
        <View key={c.hero} style={{ position: 'absolute', left: c.x, top: c.y }}>
          <FighterAvatar character={c.hero} size={c.size} mood="victory" emotion={c.emotion} animate={false} paperCutout showStandeeBase={false}
            loadoutOverride={c.look ? dressedIn(labLook(c.hero, c.look)!, {}) : undefined} />
        </View>
      ))}
      {SET.map(c => (
        <View key={c.card.id} style={[s.flying, { left: c.x - CARD_W / 2, top: c.y - CARD_H / 2, transform: [{ rotate: `${c.turn}deg` }, { scale: CARD_UP }] }]}>
          <Card card={c.card} onClick={() => {}} spaciousSingle />
        </View>
      ))}
      <Image source={NB3_ASSETS.homeTitleLogo} style={s.logo} resizeMode="contain" />
      <View style={s.words}>
        <Image source={PLATE} style={s.plate} resizeMode="stretch" />
        <Text style={s.line}>Find 3 cards. Beat the boss!</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { width: W, height: H, overflow: 'hidden', backgroundColor: PAPER.cream },
  stage: { position: 'absolute', left: -140, top: -20, width: 1480, height: 660 },
  boss: { position: 'absolute', left: 726, top: 34, width: 512, height: 512 },
  flying: { position: 'absolute', width: CARD_W, height: CARD_H, borderRadius: 12, backgroundColor: PAPER.stickerWhite, boxShadow: `0 0 0 3px ${PAPER.stickerWhite}, 0 7px 9px rgba(42, 24, 16, 0.42)` },
  logo: { position: 'absolute', left: -12, top: -22, width: 690, height: 240 },
  words: { position: 'absolute', left: 356, bottom: 8, width: 800, height: 112, alignItems: 'center', justifyContent: 'center', filter: 'drop-shadow(0 6px 5px rgba(42, 24, 16, 0.4))' },
  plate: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 53, color: INK },
});
