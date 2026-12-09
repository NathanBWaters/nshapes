/**
 * TrioEvo Bespoke Multi-Tone Cel-Shaded Papercraft Icon Stickers (52 Icons)
 *
 * Hand-crafted warm-inked (#362920) SVG illustrations designed for 14px–64px UI
 * clarity across Web, iOS, Android, and Jest (with full partial-mock guards and
 * optional pure-white die-cut sticker border via `<PaperSticker>`).
 */
import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  Circle,
  Ellipse,
  Path,
  Rect,
  Svg,
} from 'react-native-svg';
import { PaperSticker } from './PaperSticker';

const INK = '#4A3525';
const GOLD_INK = '#744E16';
const SILVER_INK = '#556878';

export const CRAFT_ICON_NAMES = [
  'trophy',
  'book',
  'jester',
  'gear',
  'campfire',
  'coin',
  'coin-stack',
  'star',
  'star-empty',
  'swords',
  'skull',
  'chest',
  'vault-chest',
  'key',
  'owl',
  'question',
  'target',
  'music-note',
  'heart',
  'shield',
  'hat',
  'shades',
  'scarf',
  'tunic',
  'copy',
  'lock',
  'paw',
  'fist',
  'flame',
  'lightbulb',
  'butterfly',
  'stopwatch',
  'dice',
  'crown',
  'sparkles',
  'speaker',
  'check-badge',
  'pause',
  'eye',
  'chain-link',
  'recycle',
  'pencil',
  'people',
  'warning-tri',
  'tag',
  'briefcase',
  'mountain-comet',
  'sun',
  'back-arrow',
  'cape',
  'wand',
  'shapes-trio',
] as const;

export type CraftIconName = (typeof CRAFT_ICON_NAMES)[number];

export interface CraftIconProps {
  /** Which hand-crafted multi-tone cel-shaded icon to draw. */
  name: CraftIconName;
  /** Rendered width & height in logical pixels (crisp from 14px–64px). Defaults to `24`. */
  size?: number;
  /** Wrap in a crisp pure-white die-cut sticker rim + warm paper shadow. Defaults to `false`. */
  sticker?: boolean;
  /** Custom sticker rim width when `sticker` is enabled. Auto-scaled from `size` when omitted. */
  stickerBorderPx?: number;
  /** Optional metallic tone (`'gold' | 'silver'`) for `'key'` (and ignored gracefully elsewhere). */
  tone?: 'gold' | 'silver';
  /** Optional container style. */
  style?: StyleProp<ViewStyle>;
  /** Optional testID for unit/E2E assertions. */
  testID?: string;
}

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG = isSvgEl(Svg) && isSvgEl(Path);
const HAS_CIRCLE = isSvgEl(Circle);
const HAS_ELLIPSE = isSvgEl(Ellipse);
const HAS_RECT = isSvgEl(Rect);

/** Precomputed exact symmetrical 8-tooth cogwheel path centered at (16, 16). */
const GEAR_PATH = (() => {
  const cx = 16;
  const cy = 16;
  const rOut = 13.8;
  const rIn = 10.1;
  const pts: string[] = [];
  for (let i = 0; i < 8; i++) {
    const base = (i * Math.PI) / 4 - Math.PI / 2;
    const angles: readonly (readonly [number, number])[] = [
      [base - 0.25, rIn],
      [base - 0.17, rOut],
      [base + 0.17, rOut],
      [base + 0.25, rIn],
    ];
    for (const [ang, r] of angles) {
      const x = (cx + Math.cos(ang) * r).toFixed(2);
      const y = (cy + Math.sin(ang) * r).toFixed(2);
      pts.push(pts.length === 0 ? `M ${x} ${y}` : `L ${x} ${y}`);
    }
  }
  pts.push('Z');
  return pts.join(' ');
})();

function renderIconArtwork(name: CraftIconName, tone: 'gold' | 'silver' = 'gold'): React.ReactNode {
  switch (name) {
    /* 1. Bold sunlit gold trophy chalice with curved handles, bright gleam & walnut pedestal */
    case 'trophy':
      return (
        <>
          {/* Curved sunlit gold handles */}
          <Path
            d="M 8 7.8 H 4.4 C 2.9 7.8 2.6 11.6 4.4 14.2 C 5.8 16.2 8.4 16.5 10.4 15.5"
            fill="none"
            stroke={GOLD_INK}
            strokeWidth={2.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 8 7.8 H 4.4 C 2.9 7.8 2.6 11.6 4.4 14.2 C 5.8 16.2 8.4 16.5 10.4 15.5"
            fill="none"
            stroke="#FFE566"
            strokeWidth={1.45}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 24 7.8 H 27.6 C 29.1 7.8 29.4 11.6 27.6 14.2 C 26.2 16.2 23.6 16.5 21.6 15.5"
            fill="none"
            stroke={GOLD_INK}
            strokeWidth={2.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 24 7.8 H 27.6 C 29.1 7.8 29.4 11.6 27.6 14.2 C 26.2 16.2 23.6 16.5 21.6 15.5"
            fill="none"
            stroke="#E3A41B"
            strokeWidth={1.45}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Stem & collar */}
          <Path
            d="M 13.1 19.2 H 18.9 L 18.3 23.1 H 13.7 Z"
            fill="#F4BA24"
            stroke={GOLD_INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path
            d="M 10.8 22.5 H 21.2 C 21.9 22.5 22.2 23.1 22.2 24.2 H 9.8 C 9.8 23.1 10.1 22.5 10.8 22.5 Z"
            fill="#FFE666"
            stroke={GOLD_INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          {/* Warm chestnut pedestal base with gleaming gold nameplate */}
          <Path
            d="M 8.2 24.3 H 23.8 L 25.1 29.2 H 6.9 Z"
            fill="#8F5A32"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path d="M 18.4 25 H 23.1 L 24 28.4 H 18.4 Z" fill="#683F20" />
          <Path d="M 12.6 25.6 H 19.4 V 27.6 H 12.6 Z" fill="#FFEC78" />
          {/* Plump sunlit gold chalice bowl */}
          <Path
            d="M 7.4 4.8 H 24.6 V 11.8 C 24.6 17.3 20.9 20.5 16 20.5 C 11.1 20.5 7.4 17.3 7.4 11.8 Z"
            fill="#FFEB70"
            stroke={GOLD_INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          {/* 2-tone warm cel-shading on right half */}
          <Path
            d="M 15.6 5.5 H 23.8 V 11.8 C 23.8 16.5 20.4 19.7 16 19.7 C 17.7 17.1 18.1 11.8 15.6 5.5 Z"
            fill="#F3BA24"
          />
          <Path
            d="M 20.3 5.5 H 23.8 V 11.8 C 23.8 16.1 20.9 18.9 17.7 19.5 C 19.9 17.1 21.2 13.4 20.3 5.5 Z"
            fill="#CF8E14"
          />
          {/* Flared top rim */}
          <Path
            d="M 6.5 3.4 H 25.5 C 26.2 3.4 26.5 3.9 26.5 4.6 V 6.1 C 26.5 6.8 26.2 7.2 25.5 7.2 H 6.5 C 5.8 7.2 5.5 6.8 5.5 6.1 V 4.6 C 5.5 3.9 5.8 3.4 6.5 3.4 Z"
            fill="#FFF094"
            stroke={GOLD_INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          {/* Crisp white vertical specular pill */}
          <Path
            d="M 10.6 9.3 C 10.4 12.6 11.2 15.2 12.6 16.8"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          {HAS_CIRCLE && <Circle cx={10.8} cy={5.2} r={0.85} fill="#FFFFFF" />}
        </>
      );

    /* 2. Thick open storybook with terracotta-crimson covers, arched ivory pages & ribbon bookmark */
    case 'book':
      return (
        <>
          <Path
            d="M 14.2 24.8 H 17.8 V 30.2 L 16 28.7 L 14.2 30.2 Z"
            fill="#F6CA38"
            stroke={INK}
            strokeWidth={1.25}
            strokeLinejoin="round"
          />
          <Path
            d="M 2.3 8.8 C 2.3 7.9 2.9 7.3 3.8 7.3 H 28.2 C 29.1 7.3 29.7 7.9 29.7 8.8 V 25.6 C 29.7 26.5 29 27.2 28.1 27.2 H 18.3 C 17 27.2 16.5 28 16 28 C 15.5 28 15 27.2 13.7 27.2 H 3.9 C 3 27.2 2.3 26.5 2.3 25.6 Z"
            fill="#D85240"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path d="M 16 24.8 H 28.9 V 26.4 H 17.9 L 16 27.2 Z" fill="#A93628" />
          <Path
            d="M 4.4 22.6 C 8.7 21.8 12.9 22.5 16 24.8 C 19.1 22.5 23.3 21.8 27.6 22.6 V 25.2 C 23.3 24.6 19.1 25 16 26.7 C 12.9 25 8.7 24.6 4.4 25.2 Z"
            fill="#EADBC2"
            stroke={INK}
            strokeWidth={1.1}
            strokeLinejoin="round"
          />
          <Path
            d="M 4.4 5.4 C 8.7 4.6 13.1 5.6 16 8.3 V 24.2 C 13 22 8.7 21.4 4.4 22.3 Z"
            fill="#FFFDF7"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path
            d="M 27.6 5.4 C 23.3 4.6 18.9 5.6 16 8.3 V 24.2 C 19 22 23.3 21.4 27.6 22.3 Z"
            fill="#F6ECD8"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path d="M 14.2 7.6 L 16 8.7 V 23.8 L 14.2 22.9 Z" fill="#E6D7BE" />
          <Path d="M 16 8.7 L 17.9 7.6 V 22.9 L 16 23.8 Z" fill="#D8C5A6" />
          <Path
            d="M 7.1 9.9 Q 10.2 9.4 13.1 10.4 M 7.1 13.7 Q 10.2 13.2 13.1 14.2 M 7.1 17.5 Q 10 17.1 12.5 17.9"
            fill="none"
            stroke="#947B62"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
          <Path
            d="M 18.9 10.4 Q 21.8 9.4 24.9 9.9 M 18.9 14.2 Q 21.8 13.2 24.9 13.7 M 19.4 17.9 Q 22 17.1 24.9 17.5"
            fill="none"
            stroke="#947B62"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        </>
      );

    /* 3. Playful 3-prong jester cap (crimson, royal blue, sunny gold) with 3 round golden bells */
    case 'jester':
      return (
        <>
          <Path
            d="M 13.2 20.8 C 11 15 7.5 11.9 4.5 14.4 C 3.4 10.2 7 6.2 12.4 8.9 C 14.4 9.9 15.4 12.4 15.6 15.4 Z"
            fill="#E54A42"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 6.2 12.1 C 8 10.2 10.9 10.9 13.1 14.5"
            fill="none"
            stroke="#FF9A94"
            strokeWidth={1.25}
            strokeLinecap="round"
          />
          <Path
            d="M 18.8 20.8 C 21 15 24.5 11.9 27.5 14.4 C 28.6 10.2 25 6.2 19.6 8.9 C 17.6 9.9 16.6 12.4 16.4 15.4 Z"
            fill="#4D88CA"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 20.8 10 C 23.2 9.4 26 10.8 26.8 13.4 C 24.4 12.2 21.8 13.6 19.8 17.6 Z"
            fill="#32639E"
          />
          <Path
            d="M 21.6 9.7 C 23.3 9.3 24.8 9.9 25.6 11.1"
            fill="none"
            stroke="#9CC9F6"
            strokeWidth={1.15}
            strokeLinecap="round"
          />
          <Path
            d="M 10.8 21.4 C 10.8 12.9 13.4 7 16.5 4.2 C 19.5 6 21.5 11.5 21.2 21.4 Z"
            fill="#FFE566"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 16.8 5.6 C 19 7.8 20.5 12.8 20.3 20.7 H 16.4 C 17.5 14.8 17.6 9.9 16.8 5.6 Z"
            fill="#E3A51C"
          />
          <Path d="M 13.4 11 C 14 8.8 14.9 7.2 16 6.1" fill="none" stroke="#FFFFFF" strokeWidth={1.35} strokeLinecap="round" />
          <Path
            d="M 7 21.2 C 12 19.4 20 19.4 25 21.2 L 24 26.8 C 19.7 25.3 12.3 25.3 8 26.8 Z"
            fill="#FBD344"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 9.4 23.1 L 12.7 21.5 L 16 23.3 L 19.3 21.5 L 22.6 23.1"
            fill="none"
            stroke="#D63E38"
            strokeWidth={1.65}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {HAS_CIRCLE ? (
            <>
              <Circle cx={4.4} cy={15.2} r={2.35} fill="#FFE96E" stroke={INK} strokeWidth={1.35} />
              <Circle cx={3.8} cy={14.5} r={0.7} fill="#FFFFFF" />
              <Circle cx={27.6} cy={15.2} r={2.35} fill="#FFE96E" stroke={INK} strokeWidth={1.35} />
              <Circle cx={27} cy={14.5} r={0.7} fill="#FFFFFF" />
              <Circle cx={16.5} cy={3.9} r={2.45} fill="#FFE96E" stroke={INK} strokeWidth={1.35} />
              <Circle cx={15.8} cy={3.2} r={0.75} fill="#FFFFFF" />
            </>
          ) : (
            <>
              <Path d="M 4.4 12.9 A 2.3 2.3 0 1 0 4.41 12.9 Z" fill="#FFE96E" stroke={INK} strokeWidth={1.35} />
              <Path d="M 27.6 12.9 A 2.3 2.3 0 1 0 27.61 12.9 Z" fill="#FFE96E" stroke={INK} strokeWidth={1.35} />
              <Path d="M 16.5 1.5 A 2.4 2.4 0 1 0 16.51 1.5 Z" fill="#FFE96E" stroke={INK} strokeWidth={1.35} />
            </>
          )}
        </>
      );

    /* 4. Crisp 8-tooth brushed pewter-silver cogwheel with metallic bevel & warm specular highlight */
    case 'gear':
      return (
        <>
          <Path
            d={GEAR_PATH}
            fill="#E5E0D7"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 23.6 9 A 9.8 9.8 0 0 1 9 23.6 C 15.2 25.5 25.5 15.2 23.6 9 Z"
            fill="#AAA297"
            fillOpacity={0.74}
          />
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={16} r={8.2} fill="#CFC8BD" stroke="#918A7F" strokeWidth={1.2} />
              <Path
                d="M 10.4 13.2 A 6.4 6.4 0 0 1 19 10.2"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
              <Circle cx={16} cy={16} r={4.4} fill="#FAF5E8" stroke={INK} strokeWidth={1.45} />
              <Circle cx={16} cy={16} r={2.3} fill="#9A8F7E" fillOpacity={0.22} />
            </>
          ) : (
            <Path
              d="M 16 11.6 A 4.4 4.4 0 1 0 16.01 11.6 Z"
              fill="#FAF5E8"
              stroke={INK}
              strokeWidth={1.45}
            />
          )}
        </>
      );

    /* 5. Crossed toasted logs + vibrant layered tangerine/gold/ivory campfire flames */
    case 'campfire':
      return (
        <>
          {/* Crossed warm toasted logs */}
          <Path
            d="M 5 26.4 L 25.4 21.1 C 26.5 20.8 27.5 21.6 27.7 22.7 C 27.9 23.8 27.2 24.8 26.2 25.1 L 6 29.5 C 4.9 29.7 3.9 29 3.8 27.9 C 3.7 27.1 4.2 26.6 5 26.4 Z"
            fill="#7D4C26"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path
            d="M 6.6 21.1 L 27 26.4 C 28 26.7 28.5 27.7 28.2 28.7 C 27.9 29.6 26.8 30 25.8 29.7 L 5.6 25.1 C 4.5 24.8 4 23.7 4.4 22.6 C 4.7 21.6 5.6 20.9 6.6 21.1 Z"
            fill="#B2703C"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && (
            <Circle cx={26.4} cy={27.9} r={1.55} fill="#EDD0A4" stroke={INK} strokeWidth={1.1} />
          )}
          {/* Outer vivid tangerine-red flame */}
          <Path
            d="M 16.2 2.8 C 19 7.2 24.8 10.6 24.1 17.7 C 23.7 22 20.3 24.7 16 24.7 C 11.2 24.7 7.8 21.7 7.8 17.2 C 7.8 13.4 10 10.4 11.3 9.1 C 11.5 11 12.1 11.9 12.8 12.2 C 12.5 8.5 14.3 5.2 16.2 2.8 Z"
            fill="#EE5B24"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Mid golden-orange flame tongue */}
          <Path
            d="M 16.2 6.8 C 18.4 10.2 21.8 13.1 21.3 17.9 C 21 21.3 18.8 23.4 16 23.4 C 12.9 23.4 10.6 21.1 10.7 17.6 C 10.8 14.8 12.5 13 13.4 12.2 C 13.6 13.7 14.2 14.3 14.7 14.5 C 14.6 11.6 15.2 9.1 16.2 6.8 Z"
            fill="#FA9B29"
          />
          {/* Radiant sunny-yellow inner flame */}
          <Path
            d="M 16.1 12.2 C 17.9 14.8 19.4 17 19.2 19.9 C 19 22.1 17.6 23.4 16 23.4 C 14.1 23.4 12.8 21.9 12.9 19.7 C 13 17.2 14.7 14.5 16.1 12.2 Z"
            fill="#FFE65E"
          />
          {/* Warm ivory-white core */}
          <Path
            d="M 16 17 C 17.1 18.6 17.6 19.9 17.4 21.3 C 17.2 22.3 16.6 22.8 16 22.8 C 15.2 22.8 14.6 22 14.8 20.9 C 14.9 19.4 15.5 18.2 16 17 Z"
            fill="#FFFCE2"
          />
        </>
      );

    /* 6. Sculpted embossed bright-gold medallion coin with gleaming rim & vertical highlight (no diamond!) */
    case 'coin':
      return (
        <>
          {/* Sculpted 3D coin thickness edge peeking bottom-right */}
          <Path
            d="M 17.2 4.2 A 12.2 12.2 0 1 0 17.21 4.2 Z"
            fill="#D49114"
            stroke={GOLD_INK}
            strokeWidth={1.35}
          />
          {/* Main bright sunlit gold coin disc */}
          <Path
            d="M 15.4 3.2 A 12.2 12.2 0 1 0 15.41 3.2 Z"
            fill="#FCD340"
            stroke={GOLD_INK}
            strokeWidth={1.35}
          />
          {/* Warm lower-right metallic bevel */}
          <Path
            d="M 22 5.4 A 11.4 11.4 0 0 1 15.4 27 C 21.2 26 25.4 21.2 25.4 15.4 C 25.4 11.1 24.2 7.6 22 5.4 Z"
            fill="#E3A31A"
          />
          {HAS_CIRCLE ? (
            <>
              <Circle cx={15.4} cy={15.4} r={8.8} fill="#FFE96D" stroke="#C88A12" strokeWidth={1.3} />
              <Circle cx={15.4} cy={15.4} r={7.3} fill="none" stroke="#FFF9CC" strokeWidth={1.1} strokeOpacity={0.88} />
            </>
          ) : (
            <Path d="M 15.4 6.6 A 8.8 8.8 0 1 0 15.41 6.6 Z" fill="#FFE96D" stroke="#C88A12" strokeWidth={1.3} />
          )}
          {/* Embossed vertical coin ridge + glossy diagonal shine */}
          <Path d="M 15.4 10.6 V 20.2" stroke="#D19114" strokeWidth={2.3} strokeLinecap="round" />
          <Path d="M 14.8 10.6 V 20.2" stroke="#FFF8C8" strokeWidth={1.05} strokeLinecap="round" />
          <Path d="M 9.6 11.8 L 14.4 7.3 L 17.4 7.8 L 10 15.2 Z" fill="#FFFFFF" fillOpacity={0.82} />
        </>
      );

    /* 7. Gleaming sunlit stacked bright-gold coin pile (pure bright gold even at 16px!) */
    case 'coin-stack':
      return (
        <>
          {/* Back stack (2 bright gold coins) */}
          <Path
            d="M 9.2 19.2 V 23.2 C 9.2 25.4 13.6 27.1 19 27.1 C 24.4 27.1 28.8 25.4 28.8 23.2 V 19.2 Z"
            fill="#E29F18"
            stroke={GOLD_INK}
            strokeWidth={1.25}
            strokeLinejoin="round"
          />
          <Path
            d="M 9.2 14.4 V 18.6 C 9.2 20.8 13.6 22.5 19 22.5 C 24.4 22.5 28.8 20.8 28.8 18.6 V 14.4 Z"
            fill="#F2B622"
            stroke={GOLD_INK}
            strokeWidth={1.25}
            strokeLinejoin="round"
          />
          <Path
            d="M 9.2 9.2 V 13.6 C 9.2 15.8 13.6 17.5 19 17.5 C 24.4 17.5 28.8 15.8 28.8 13.6 V 9.2 Z"
            fill="#F8C832"
            stroke={GOLD_INK}
            strokeWidth={1.25}
            strokeLinejoin="round"
          />
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={19} cy={9.2} rx={9.8} ry={4.2} fill="#FFEC78" stroke={GOLD_INK} strokeWidth={1.25} />
              <Ellipse cx={19} cy={9.2} rx={6.4} ry={2.4} fill="none" stroke="#D89816" strokeWidth={0.95} />
            </>
          ) : (
            <Path d="M 9.2 9.2 C 9.2 6.8 28.8 6.8 28.8 9.2 C 28.8 11.6 9.2 11.6 9.2 9.2 Z" fill="#FFEC78" stroke={GOLD_INK} strokeWidth={1.25} />
          )}
          {/* Foreground gleaming golden medallion leaning cleanly in front-left (Ref 11!) */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={11.6} cy={20.2} r={8.2} fill="#FBD340" stroke={GOLD_INK} strokeWidth={1.3} />
              <Circle cx={11.6} cy={20.2} r={5.7} fill="#FFEC78" stroke="#D29314" strokeWidth={1} />
            </>
          ) : (
            <Path d="M 11.6 12 A 8.2 8.2 0 1 0 11.61 12 Z" fill="#FBD340" stroke={GOLD_INK} strokeWidth={1.3} />
          )}
          <Path d="M 8 17.8 L 11.6 14.6 L 13.6 15 L 8.2 20 Z" fill="#FFFFFF" fillOpacity={0.86} />
          <Path d="M 13.4 8.2 Q 16.5 6.8 19.8 7.3" fill="none" stroke="#FFFFFF" strokeWidth={1.45} strokeLinecap="round" />
        </>
      );

    /* 8. Sculpted 3D 5-point sunny gold star (clean warm bronze rim, zero harsh dark stroke) */
    case 'star':
      return (
        <>
          <Path
            d="M 16 2.6 L 20.2 10.8 L 29.2 12.1 L 22.6 18.6 L 24.2 27.6 L 16 23.3 L 7.8 27.6 L 9.4 18.6 L 2.8 12.1 L 11.8 10.8 Z"
            fill="#FFEC72"
            stroke="#8A5E18"
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          <Path d="M 16 2.6 L 20.2 10.8 L 29.2 12.1 L 22.6 18.6 L 24.2 27.6 L 16 23.3 L 16 15.8 Z" fill="#F7BE26" />
          <Path d="M 16 15.8 L 22.6 18.6 L 24.2 27.6 L 16 23.3 Z" fill="#DE9614" />
          <Path
            d="M 16 2.6 L 20.2 10.8 L 29.2 12.1 L 22.6 18.6 L 24.2 27.6 L 16 23.3 L 7.8 27.6 L 9.4 18.6 L 2.8 12.1 L 11.8 10.8 Z"
            fill="none"
            stroke="#8A5E18"
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          <Path
            d="M 13 11.3 L 15.3 6.2"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.7}
            strokeLinecap="round"
          />
        </>
      );

    /* 9. Warm recessed ivory-kraft cutout unlit star */
    case 'star-empty':
      return (
        <>
          <Path
            d="M 16 3 L 20.1 10.9 L 28.8 12.2 L 22.4 18.4 L 23.9 27.2 L 16 23 L 8.1 27.2 L 9.6 18.4 L 3.2 12.2 L 11.9 10.9 Z"
            fill="#E3D6BC"
            stroke="#947D61"
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          <Path
            d="M 16 4.8 L 19.3 11.5 L 26.7 12.6 L 21.3 17.8 L 22.5 24.9 L 16 21.5 L 16 15.8 Z"
            fill="#CCB99A"
          />
          <Path
            d="M 16 3 L 20.1 10.9 L 28.8 12.2 L 22.4 18.4 L 23.9 27.2 L 16 23 L 8.1 27.2 L 9.6 18.4 L 3.2 12.2 L 11.9 10.9 Z"
            fill="none"
            stroke="#947D61"
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
        </>
      );

    /* 10. Sleek gleaming crossed steel broadswords with sunlit gold crossguards */
    case 'swords':
      return (
        <>
          {/* Back sword */}
          <Path
            d="M 3.8 3.8 L 10.4 5.2 L 23.6 18.4 L 18.4 23.6 L 5.2 10.4 Z"
            fill="#F0F5FA"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path d="M 4.4 4.4 L 21 21 L 18.4 23.3 L 5.4 10.2 Z" fill="#A9B9C9" />
          <Path
            d="M 16.6 24.6 L 24.6 16.6 L 26.8 18.8 L 18.8 26.8 Z"
            fill="#F9CE3C"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          <Path d="M 22.6 22.6 L 27.2 27.2" stroke={INK} strokeWidth={4} strokeLinecap="round" />
          <Path d="M 22.6 22.6 L 27.2 27.2" stroke="#9B6034" strokeWidth={2.1} strokeLinecap="round" />
          {HAS_CIRCLE && (
            <Circle cx={27.9} cy={27.9} r={1.85} fill="#FFE86B" stroke={INK} strokeWidth={1.25} />
          )}

          {/* Front sword */}
          <Path
            d="M 28.2 3.8 L 26.8 10.4 L 13.6 23.6 L 8.4 18.4 L 21.6 5.2 Z"
            fill="#FAFCFF"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path d="M 27.6 4.4 L 26.6 10.2 L 13.6 23.3 L 11 21 Z" fill="#B2C1D0" />
          <Path d="M 25.5 6.5 L 13.5 18.5" stroke="#FFFFFF" strokeWidth={1.4} strokeLinecap="round" />
          <Path
            d="M 7.4 16.6 L 15.4 24.6 L 13.2 26.8 L 5.2 18.8 Z"
            fill="#FFE666"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          <Path d="M 9.4 22.6 L 4.8 27.2" stroke={INK} strokeWidth={4} strokeLinecap="round" />
          <Path d="M 9.4 22.6 L 4.8 27.2" stroke="#9B6034" strokeWidth={2.1} strokeLinecap="round" />
          {HAS_CIRCLE && (
            <Circle cx={4.1} cy={27.9} r={1.85} fill="#FFE86B" stroke={INK} strokeWidth={1.25} />
          )}
        </>
      );

    /* 11. Bold chibi cel-shaded ivory elite skull with curved crimson horns (Ref 13!) */
    case 'skull':
      return (
        <>
          {/* Curved crimson devil horns */}
          <Path
            d="M 8.8 14.4 C 3.6 13.2 2.4 7.8 6.4 3.8 C 6.2 7.1 8 9.2 11.4 10.2 Z"
            fill="#DF4B3C"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path d="M 5.4 7.4 C 5.7 9.4 7.1 10.8 9.2 11.6" fill="none" stroke="#F8958A" strokeWidth={1.1} strokeLinecap="round" />
          <Path
            d="M 23.2 14.4 C 28.4 13.2 29.6 7.8 25.6 3.8 C 25.8 7.1 24 9.2 20.6 10.2 Z"
            fill="#C73B2E"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Wider chibi ivory cranium & jaw */}
          <Path
            d="M 16 7.2 C 9.8 7.2 6.2 11.1 6.2 16.5 C 6.2 19.9 7.9 22.2 10.2 23.4 V 26.6 C 10.2 27.6 11 28.4 12 28.4 H 20 C 21 28.4 21.8 27.6 21.8 26.6 V 23.4 C 24.1 22.2 25.8 19.9 25.8 16.5 C 25.8 11.1 22.2 7.2 16 7.2 Z"
            fill="#FFFDF8"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Soft cel-shaded lower-right curve */}
          <Path
            d="M 22.8 11.2 C 24.4 12.9 25 14.9 25 16.7 C 25 19.6 23.4 21.6 21 22.8 V 26.4 C 21 27.1 20.5 27.6 19.8 27.6 H 15.6 C 19.5 25.8 22.6 21.5 22.8 11.2 Z"
            fill="#E7DBC4"
          />
          {/* Upper-left skull crown highlight */}
          <Path d="M 10.4 10.2 Q 13 8.8 16.2 9" fill="none" stroke="#FFFFFF" strokeWidth={1.45} strokeLinecap="round" />
          {/* Expressive dark eye sockets */}
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={11.8} cy={17.2} rx={2.7} ry={3.1} fill={INK} />
              <Ellipse cx={20.2} cy={17.2} rx={2.7} ry={3.1} fill={INK} />
            </>
          ) : (
            <>
              <Path d="M 11.8 14.1 A 2.7 3.1 0 1 0 11.81 14.1 Z" fill={INK} />
              <Path d="M 20.2 14.1 A 2.7 3.1 0 1 0 20.21 14.1 Z" fill={INK} />
            </>
          )}
          {/* Crisp triangle nose cavity */}
          <Path d="M 16 19.9 L 17.6 22.5 H 14.4 Z" fill={INK} />
          {/* Clean jaw teeth lines */}
          <Path
            d="M 13.4 25.3 V 28.1 M 16 25.3 V 28.1 M 18.6 25.3 V 28.1"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinecap="round"
          />
        </>
      );

    /* 12. Lush wooden treasure chest with bright sunlit brass straps & golden clasp (Ref 11!) */
    case 'chest':
      return (
        <>
          <Path
            d="M 4 15.4 H 28 V 26.3 C 28 27.4 27.1 28.2 26 28.2 H 6 C 4.9 28.2 4 27.4 4 26.3 Z"
            fill="#B06830"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 4.8 22 H 27.2 V 27.4 H 4.8 Z" fill="#8B4D1E" />
          {/* Curved domed wooden lid */}
          <Path
            d="M 3.2 15.4 V 11.9 C 3.2 7.8 7 5.8 16 5.8 C 25 5.8 28.8 7.8 28.8 11.9 V 15.4 Z"
            fill="#D48844"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 7.6 8.4 Q 16 7 24.4 8.4" fill="none" stroke="#F4C288" strokeWidth={1.55} strokeLinecap="round" />
          {/* Sunlit gold straps */}
          <Path d="M 7.2 7 H 10.6 V 27.8 H 7.2 Z" fill="#FAD044" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 21.4 7 H 24.8 V 27.8 H 21.4 Z" fill="#DDA11E" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 3.4 13.9 H 28.6 V 17 H 3.4 Z" fill="#FFE05C" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          {/* Gleaming gold lock clasp */}
          <Path
            d="M 13.2 13.2 H 18.8 V 19.7 C 18.8 20.8 17.6 21.6 16 21.6 C 14.4 21.6 13.2 20.8 13.2 19.7 Z"
            fill="#FFEA72"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && <Circle cx={16} cy={17.2} r={1.35} fill={INK} />}
        </>
      );

    /* 13. Cel-shaded teal & brushed silver ironbound vault chest (Ref 13!) */
    case 'vault-chest':
      return (
        <>
          <Path
            d="M 4 15.2 H 28 V 26.3 C 28 27.4 27.1 28.2 26 28.2 H 6 C 4.9 28.2 4 27.4 4 26.3 Z"
            fill="#479C94"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 4.8 22 H 27.2 V 27.4 H 4.8 Z" fill="#307570" />
          <Path
            d="M 3.2 15.2 V 11.6 C 3.2 7.7 7 5.8 16 5.8 C 25 5.8 28.8 7.7 28.8 11.6 V 15.2 Z"
            fill="#6AC2B9"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 7.6 8.4 Q 16 7.1 24.4 8.4" fill="none" stroke="#B4ECE6" strokeWidth={1.5} strokeLinecap="round" />
          {/* Brushed silver steel bands */}
          <Path d="M 7 7 H 10.6 V 27.8 H 7 Z" fill="#E6EEF3" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 21.4 7 H 25 V 27.8 H 21.4 Z" fill="#BDCAD4" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 3.4 13.8 H 28.6 V 16.9 H 3.4 Z" fill="#D8E3EA" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          <Path
            d="M 13 13.1 H 19 V 19.9 C 19 21 17.7 21.8 16 21.8 C 14.3 21.8 13 21 13 19.9 Z"
            fill="#F6FAFC"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && <Circle cx={16} cy={17.3} r={1.4} fill={INK} />}
        </>
      );

    /* 14. Lush cel-shaded metallic skeleton key (warm gold | pearl-silver, zero harsh black lines!) */
    case 'key': {
      const isSilver = tone === 'silver';
      const lit = isSilver ? '#F8FBFE' : '#FFEC74';
      const mid = isSilver ? '#CBD7E2' : '#F6BE26';
      const shade = isSilver ? '#98AAB9' : '#D48F12';
      const keyStroke = isSilver ? SILVER_INK : GOLD_INK;
      const hole = isSilver ? '#EBF2F7' : '#FAF5E8';
      return (
        <>
          <Path
            d="M 21.6 3.6 C 25.7 3.6 28.8 6.7 28.8 10.8 C 28.8 14.9 25.7 18 21.6 18 C 19.9 18 18.5 17.4 17.3 16.5 L 11.4 22.4 L 13.8 24.8 L 11.6 27 L 9.2 24.6 L 8 25.8 L 10.4 28.2 L 8.1 30.2 L 3.8 25.9 L 5.1 24.6 L 3.7 23.2 L 15 11.9 C 14.7 11.5 14.6 11.2 14.6 10.8 C 14.6 6.7 17.6 3.6 21.6 3.6 Z"
            fill={lit}
            stroke={keyStroke}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path
            d="M 25.8 6.6 C 27.8 8.3 28.2 11.5 26.9 14.1 C 25.3 16.6 22 17.7 18.6 16.1 L 10 24.7 L 7.8 23.2 L 18.5 12.5 C 21.3 14.1 25.7 12.2 25.8 6.6 Z"
            fill={mid}
          />
          <Path d="M 10.7 22.9 L 13 25.2 L 11.6 26.5 L 9.3 24.2 Z" fill={shade} />
          <Path
            d="M 21.6 3.6 C 25.7 3.6 28.8 6.7 28.8 10.8 C 28.8 14.9 25.7 18 21.6 18 C 19.9 18 18.5 17.4 17.3 16.5 L 11.4 22.4 L 13.8 24.8 L 11.6 27 L 9.2 24.6 L 8 25.8 L 10.4 28.2 L 8.1 30.2 L 3.8 25.9 L 5.1 24.6 L 3.7 23.2 L 15 11.9 C 14.7 11.5 14.6 11.2 14.6 10.8 C 14.6 6.7 17.6 3.6 21.6 3.6 Z"
            fill="none"
            stroke={keyStroke}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE ? (
            <Circle cx={21.8} cy={10.6} r={2.8} fill={hole} stroke={keyStroke} strokeWidth={1.3} />
          ) : (
            <Path d="M 21.8 7.8 A 2.8 2.8 0 1 0 21.81 7.8 Z" fill={hole} stroke={keyStroke} strokeWidth={1.3} />
          )}
          <Path d="M 16.4 14.1 L 7.8 22.7" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" strokeOpacity={0.92} />
          <Path d="M 18.5 6.3 Q 20.6 5.1 23.2 5.6" fill="none" stroke="#FFFFFF" strokeWidth={1.2} strokeLinecap="round" />
        </>
      );
    }

    /* 15. Adorable warm honey-tan & soft cream feathered woodland owl (Ref 02!) */
    case 'owl':
      return (
        <>
          {/* Cute golden-orange little feet */}
          <Path
            d="M 11.2 28.2 L 12.8 26.6 L 14.4 28.2 M 17.6 28.2 L 19.2 26.6 L 20.8 28.2"
            fill="none"
            stroke="#7A5226"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 11.2 28.2 L 12.8 26.6 L 14.4 28.2 M 17.6 28.2 L 19.2 26.6 L 20.8 28.2"
            fill="none"
            stroke="#F6B238"
            strokeWidth={1.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Plump honey-tan owl body & cute tufted ears */}
          <Path
            d="M 7.8 5.2 L 11.8 7.9 C 14.4 7 17.6 7 20.2 7.9 L 24.2 5.2 L 23.6 10.6 C 25.9 13.4 26.9 17.2 25.9 21.4 C 24.9 25.5 21.3 27.6 16 27.6 C 10.7 27.6 7.1 25.5 6.1 21.4 C 5.1 17.2 6.1 13.4 8.4 10.6 Z"
            fill="#D8AA7D"
            stroke="#63442A"
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          {/* Soft honey-gold crown & brow feather tufts */}
          <Path d="M 12.2 8.9 Q 16 7.8 19.8 8.9" fill="none" stroke="#F0CFA9" strokeWidth={1.5} strokeLinecap="round" />
          {/* Tucked feathered woodland wings (warm biscuit-caramel, not dark chocolate!) */}
          <Path
            d="M 6.4 15.2 C 9.3 16.8 10.4 20.4 9.5 24.6 C 7.1 23.3 5.8 20 6.4 15.2 Z"
            fill="#B58357"
            stroke="#63442A"
            strokeWidth={1.15}
            strokeLinejoin="round"
          />
          <Path d="M 7.5 18.4 Q 8.6 19.6 8.3 21.8" fill="none" stroke="#8C5E3A" strokeWidth={0.95} strokeLinecap="round" />
          <Path
            d="M 25.6 15.2 C 22.7 16.8 21.6 20.4 22.5 24.6 C 24.9 23.3 26.2 20 25.6 15.2 Z"
            fill="#B58357"
            stroke="#63442A"
            strokeWidth={1.15}
            strokeLinejoin="round"
          />
          <Path d="M 24.5 18.4 Q 23.4 19.6 23.7 21.8" fill="none" stroke="#8C5E3A" strokeWidth={0.95} strokeLinecap="round" />
          {/* Soft warm cream heart-shaped facial disc (no heavy black spectacle rings!) */}
          <Path
            d="M 16 11.4 C 13.9 9.5 8.8 10.4 8.8 14.6 C 8.8 18.2 12.4 19.4 16 19.2 C 19.6 19.4 23.2 18.2 23.2 14.6 C 23.2 10.4 18.1 9.5 16 11.4 Z"
            fill="#FFF8EA"
            stroke="#C79E74"
            strokeWidth={0.95}
            strokeLinejoin="round"
          />
          {/* Plump warm cream scalloped belly */}
          {HAS_ELLIPSE ? (
            <Ellipse cx={16} cy={22.8} rx={6.2} ry={4.3} fill="#FFFBF2" stroke="#D2AE86" strokeWidth={0.85} />
          ) : (
            <Path d="M 9.8 22.8 C 9.8 18.5 22.2 18.5 22.2 22.8 C 22.2 27.1 9.8 27.1 9.8 22.8 Z" fill="#FFFBF2" />
          )}
          {/* Delicate honey-tan scalloped chest feathers */}
          <Path
            d="M 12.2 21.2 Q 13.4 22.4 14.6 21.2 M 17.4 21.2 Q 18.6 22.4 19.8 21.2 M 14.8 23.9 Q 16 25.1 17.2 23.9"
            fill="none"
            stroke="#BA8B60"
            strokeWidth={1.15}
            strokeLinecap="round"
          />
          {/* Cute expressive warm eyes with soft amber iris & bright catchlights */}
          {HAS_CIRCLE && (
            <>
              <Circle cx={12.4} cy={14.5} r={2.4} fill="#EFA932" stroke="#63442A" strokeWidth={0.95} />
              <Circle cx={19.6} cy={14.5} r={2.4} fill="#EFA932" stroke="#63442A" strokeWidth={0.95} />
              <Circle cx={12.5} cy={14.6} r={1.45} fill="#3F291A" />
              <Circle cx={19.5} cy={14.6} r={1.45} fill="#3F291A" />
              <Circle cx={11.8} cy={13.8} r={0.75} fill="#FFFFFF" />
              <Circle cx={18.8} cy={13.8} r={0.75} fill="#FFFFFF" />
            </>
          )}
          {/* Tiny warm golden-orange diamond beak */}
          <Path d="M 14.7 16.6 L 16 15.8 L 17.3 16.6 L 16 19.2 Z" fill="#F5A628" stroke="#63442A" strokeWidth={1.05} strokeLinejoin="round" />
        </>
      );

    /* 16. Chunky bubbly pale-ice/sky cel-shaded ? cutout (pops crisply on Mystery blue tiles!) */
    case 'question':
      return (
        <>
          <Path
            d="M 9.2 11.4 C 9.2 6.5 12.4 3.6 16.6 3.6 C 21 3.6 24 6.4 24 10.2 C 24 13.6 21.8 15.4 19.6 16.7 C 18.6 17.3 18.4 18 18.4 19.4 C 18.4 20.4 17.5 21.2 16.2 21.2 C 14.8 21.2 13.8 20.4 13.8 19.2 C 13.8 16.2 14.9 14.6 17.1 13.3 C 18.5 12.4 19.2 11.5 19.2 10.2 C 19.2 8.7 18 7.7 16.3 7.7 C 14.6 7.7 13.7 8.8 13.5 10.6 C 13.4 11.9 12.4 12.6 11.2 12.6 C 10 12.6 9.2 12.1 9.2 11.4 Z"
            fill="#E2F2FD"
            stroke={INK}
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
          <Path
            d="M 21 6.1 C 22.6 7.3 23.2 8.9 23.1 10.4 C 23 13 21.1 14.6 19.1 15.9 C 18 16.6 17.6 17.6 17.5 20 H 16.2 C 16.5 17.3 17 15.8 18.6 14.7 C 20.4 13.5 21.3 11.9 21.2 9.7 C 21.1 8.4 20.7 7.2 21 6.1 Z"
            fill="#8AC5ED"
          />
          <Path d="M 11.4 9.7 C 12 7 14 5.5 16.5 5.5" fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16.1} cy={25.8} r={2.9} fill="#E2F2FD" stroke={INK} strokeWidth={1.75} />
              <Circle cx={15.2} cy={24.8} r={0.95} fill="#FFFFFF" />
            </>
          ) : (
            <Path d="M 16.1 22.9 A 2.9 2.9 0 1 0 16.11 22.9 Z" fill="#E2F2FD" stroke={INK} strokeWidth={1.75} />
          )}
        </>
      );

    /* 17. Crisp concentric slate-navy & ivory archery target with feathered dart arrow (Ref 01!) */
    case 'target':
      return (
        <>
          {HAS_CIRCLE ? (
            <>
              <Circle cx={14.6} cy={17.4} r={11.8} fill="#31465B" stroke="#243547" strokeWidth={1.45} />
              <Circle cx={14.6} cy={17.4} r={8.4} fill="#FAF5E8" stroke="#243547" strokeWidth={1.25} />
              <Circle cx={14.6} cy={17.4} r={5.2} fill="#31465B" stroke="#243547" strokeWidth={1.15} />
              <Circle cx={14.6} cy={17.4} r={2.2} fill="#FAF5E8" />
            </>
          ) : (
            <Path d="M 14.6 5.6 A 11.8 11.8 0 1 0 14.61 5.6 Z" fill="#31465B" stroke="#243547" strokeWidth={1.45} />
          )}
          <Path
            d="M 22 6.4 L 27.5 3.6 L 26.2 8.2 L 29.4 9.3 L 24.4 12.1 L 21.6 9.3 Z"
            fill="#475F77"
            stroke="#243547"
            strokeWidth={1.25}
            strokeLinejoin="round"
          />
          <Path d="M 25.1 6 L 27 4.2 L 26 7.9 Z" fill="#829CB5" />
          <Path d="M 24.7 7.3 L 15.2 16.8" stroke="#243547" strokeWidth={2.8} strokeLinecap="round" />
          <Path d="M 24.7 7.3 L 15.2 16.8" stroke="#EAF0F6" strokeWidth={1.25} strokeLinecap="round" />
          {HAS_CIRCLE && <Circle cx={14.6} cy={17.4} r={1.45} fill="#243547" />}
        </>
      );

    /* 18. Warm cocoa-sepia beamed eighth-note pair with glossy highlights */
    case 'music-note':
      return (
        <>
          <Path
            d="M 11.6 22.2 V 8 L 25.4 5.2 V 19.6"
            fill="none"
            stroke={INK}
            strokeWidth={3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 11.6 8 L 25.4 5.2 L 25.4 9.1 L 11.6 11.9 Z"
            fill="#664733"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 13 9.3 L 24 7" stroke="#A67E62" strokeWidth={1} strokeLinecap="round" />
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={8.8} cy={23.2} rx={4.3} ry={3.2} fill="#664733" stroke={INK} strokeWidth={1.6} transform="rotate(-16 8.8 23.2)" />
              <Ellipse cx={22.6} cy={20.6} rx={4.3} ry={3.2} fill="#664733" stroke={INK} strokeWidth={1.6} transform="rotate(-16 22.6 20.6)" />
              <Ellipse cx={7.7} cy={22.2} rx={1.4} ry={0.8} fill="#D9BC9F" transform="rotate(-16 7.7 22.2)" />
              <Ellipse cx={21.5} cy={19.6} rx={1.4} ry={0.8} fill="#D9BC9F" transform="rotate(-16 21.5 19.6)" />
            </>
          ) : (
            <>
              <Path d="M 8.8 20 A 4.1 3.1 0 1 0 8.81 20 Z" fill="#664733" stroke={INK} strokeWidth={1.6} />
              <Path d="M 22.6 17.4 A 4.1 3.1 0 1 0 22.61 17.4 Z" fill="#664733" stroke={INK} strokeWidth={1.6} />
            </>
          )}
        </>
      );

    /* 19. Glossy plump cel-shaded crimson paper heart */
    case 'heart':
      return (
        <>
          <Path
            d="M 16 27.8 C 14.8 27 4.2 20.1 4.2 12.1 C 4.2 7.6 7.6 4.6 11.4 4.6 C 13.7 4.6 15.2 6 16 7.5 C 16.8 6 18.3 4.6 20.6 4.6 C 24.4 4.6 27.8 7.6 27.8 12.1 C 27.8 20.1 17.2 27 16 27.8 Z"
            fill="#ED4A43"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <Path
            d="M 24.8 7.5 C 26.6 9 27 11 27 12.6 C 27 19.4 18.4 25.4 16 26.9 C 19.5 22.7 23.8 16.4 24.8 7.5 Z"
            fill="#C02B25"
          />
          <Path
            d="M 16 27.8 C 14.8 27 4.2 20.1 4.2 12.1 C 4.2 7.6 7.6 4.6 11.4 4.6 C 13.7 4.6 15.2 6 16 7.5 C 16.8 6 18.3 4.6 20.6 4.6 C 24.4 4.6 27.8 7.6 27.8 12.1 C 27.8 20.1 17.2 27 16 27.8 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <Path d="M 8.5 10.8 C 8.5 8.7 10 7.5 11.7 7.5" fill="none" stroke="#FFFFFF" strokeWidth={2.1} strokeLinecap="round" />
        </>
      );

    /* 20. Sunlit golden-bronze & ivory heraldic kite shield */
    case 'shield':
      return (
        <>
          <Path
            d="M 16 3.4 L 26.8 7.1 V 15.5 C 26.8 22.2 21.9 26.6 16 28.8 C 10.1 26.6 5.2 22.2 5.2 15.5 V 7.1 Z"
            fill="#E3B358"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <Path d="M 16 4.2 L 26 7.6 V 15.5 C 26 21.6 21.5 25.8 16 28 Z" fill="#B58034" />
          <Path
            d="M 16 6.7 L 23.5 9.3 V 15.3 C 23.5 20.2 19.9 23.6 16 25.4 C 12.1 23.6 8.5 20.2 8.5 15.3 V 9.3 Z"
            fill="#FBF2DE"
            stroke="#8B5F2A"
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          <Path d="M 16 7.2 L 22.9 9.6 V 15.3 C 22.9 19.9 19.6 23 16 24.7 Z" fill="#E6D2AE" />
          <Path d="M 10.5 11.4 L 15.5 8.3 L 15.5 11.4 L 10.5 14.5 Z" fill="#FFFFFF" fillOpacity={0.82} />
          <Path
            d="M 16 3.4 L 26.8 7.1 V 15.5 C 26.8 22.2 21.9 26.6 16 28.8 C 10.1 26.6 5.2 22.2 5.2 15.5 V 7.1 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
        </>
      );

    /* 21. Warm sunlit honey-gold explorer fedora hat (Wardrobe Hats tab) */
    case 'hat':
      return (
        <>
          <Path
            d="M 2.6 21.6 C 2.6 18.3 8.5 16.5 16 16.5 C 23.5 16.5 29.4 18.3 29.4 21.6 C 29.4 24.5 23.5 26.3 16 26.3 C 8.5 26.3 2.6 24.5 2.6 21.6 Z"
            fill="#EBA938"
            stroke={INK}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          <Path d="M 16 25.3 C 22.5 25.3 27.8 23.9 28.4 21.8 C 25.8 23.1 21.1 23.8 16 23.8 Z" fill="#C9851D" />
          <Path
            d="M 7.8 20.6 L 9.7 10 C 10.1 7.4 12.4 6.6 14.1 7.7 C 15.2 8.5 16.8 8.5 17.9 7.7 C 19.6 6.6 21.9 7.4 22.3 10 L 24.2 20.6 C 20.3 22 11.7 22 7.8 20.6 Z"
            fill="#FFCF54"
            stroke={INK}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          <Path
            d="M 18.2 8.4 C 19.7 7.7 21.2 8.5 21.5 10.5 L 23.2 20.2 C 21.1 20.9 18.9 21.2 17 21.2 C 18.5 16.9 18.7 12.2 18.2 8.4 Z"
            fill="#DE9B24"
          />
          <Path
            d="M 8.5 17.3 C 12.6 18.8 19.4 18.8 23.5 17.3 L 23.9 20.4 C 19.8 21.9 12.2 21.9 8.1 20.4 Z"
            fill="#7D4E2B"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 11.1 10.6 L 10.2 15.5" stroke="#FFF9DD" strokeWidth={1.6} strokeLinecap="round" />
        </>
      );

    /* 22. Glossy cel-shaded sunglasses with bright diagonal lens sheen (Wardrobe Shades tab) */
    case 'shades':
      return (
        <>
          <Path d="M 2.2 13.6 H 29.8" stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
          <Path
            d="M 3 11.6 H 14.3 C 14.3 18.8 12.4 22.4 8.6 22.4 C 4.9 22.4 3 18.8 3 11.6 Z"
            fill="#6E5748"
            stroke={INK}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Path
            d="M 17.7 11.6 H 29 C 29 18.8 27.1 22.4 23.4 22.4 C 19.6 22.4 17.7 18.8 17.7 11.6 Z"
            fill="#6E5748"
            stroke={INK}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Path d="M 5.3 13.8 L 9.8 13.8 L 6.9 19.5 L 4.9 18.6 Z" fill="#FFFFFF" fillOpacity={0.86} />
          <Path d="M 20 13.8 L 24.5 13.8 L 21.6 19.5 L 19.6 18.6 Z" fill="#FFFFFF" fillOpacity={0.86} />
          <Path d="M 13.8 14.1 Q 16 11.8 18.2 14.1" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        </>
      );

    /* 23. Cozy wrapped striped scarf with fringe tassels (Wardrobe Neck tab) */
    case 'scarf':
      return (
        <>
          <Path
            d="M 17 14.4 H 25 L 26.4 26.6 H 17.9 Z"
            fill="#DC8244"
            stroke={INK}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <Path d="M 17.7 20.1 H 25.5 L 25.8 23.1 H 17.9 Z" fill="#FFF6E5" />
          <Path
            d="M 19 26.8 V 29.4 M 21.9 26.8 V 29.4 M 24.8 26.8 V 29.4"
            stroke={INK}
            strokeWidth={1.75}
            strokeLinecap="round"
          />
          <Path
            d="M 5.6 10.3 C 5.6 7 9.9 5.2 16 5.2 C 22.1 5.2 26.4 7 26.4 10.3 V 15.7 C 26.4 18.6 21.9 20 16 20 C 10.1 20 5.6 18.6 5.6 15.7 Z"
            fill="#F0A264"
            stroke={INK}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          <Path d="M 10.9 6.5 V 19 M 14.1 6 V 19.2" stroke="#FFF6E5" strokeWidth={1.9} strokeLinecap="round" />
          <Path d="M 9.6 9.9 Q 16 12.2 22.4 9.9" fill="none" stroke="#A65E2E" strokeWidth={1.65} strokeLinecap="round" />
        </>
      );

    /* 24. Origami folded tunic jacket with leather belt (Wardrobe Outfits tab) */
    case 'tunic':
      return (
        <>
          <Path
            d="M 10.8 4.6 L 3 9.9 L 5.6 16.9 L 9.3 14.8 L 8.7 27.4 H 23.3 L 22.7 14.8 L 26.4 16.9 L 29 9.9 L 21.2 4.6 L 16 10.1 Z"
            fill="#F3E5CA"
            stroke={INK}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          <Path d="M 16 10.1 L 21.2 4.6 L 28 9.9 L 25.7 15.9 L 22 13.8 L 22.5 26.5 H 16 Z" fill="#DBC39B" />
          <Path d="M 10.8 4.6 L 19 15.8 M 21.2 4.6 L 15.8 11.6" stroke={INK} strokeWidth={1.75} strokeLinecap="round" />
          <Path d="M 8.9 17.2 H 23.1 V 21.2 H 8.9 Z" fill="#8C5B35" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
          {HAS_RECT ? (
            <Rect x={14} y={16.7} width={4} height={5} rx={1} fill="#F4C744" stroke={INK} strokeWidth={1.4} />
          ) : (
            <Path d="M 14 16.7 H 18 V 21.7 H 14 Z" fill="#F4C744" stroke={INK} strokeWidth={1.4} />
          )}
        </>
      );

    /* 25. Crisp stacked duplicate-pages copy icon (Leaderboards Copy Build / CODE) */
    case 'copy':
      return (
        <>
          <Path
            d="M 10.8 4.2 H 23.4 L 27 7.8 V 22.2 C 27 23.2 26.2 24 25.2 24 H 10.8 C 9.8 24 9 23.2 9 22.2 V 6 C 9 5 9.8 4.2 10.8 4.2 Z"
            fill="#E7D7B9"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path
            d="M 6.8 8.4 H 19.4 L 23 12 V 26.2 C 23 27.2 22.2 28 21.2 28 H 6.8 C 5.8 28 5 27.2 5 26.2 V 10.2 C 5 9.2 5.8 8.4 6.8 8.4 Z"
            fill="#FFFDF6"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <Path d="M 18.9 12 H 22.2 V 27.2 H 18.9 Z" fill="#F0E4CC" />
          <Path
            d="M 18.9 8.4 L 23 12.5 H 18.9 Z"
            fill="#DFCFAF"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path
            d="M 8.5 15.3 H 18.6 M 8.5 19.3 H 18.6 M 8.5 23.3 H 15.2"
            stroke="#6E5742"
            strokeWidth={1.65}
            strokeLinecap="round"
          />
        </>
      );

    /* 26. Chunky pewter shackle + sunlit brass padlock with keyhole gleam */
    case 'lock':
      return (
        <>
          {/* Brushed pewter arched shackle */}
          <Path
            d="M 10.2 14.2 V 10 C 10.2 6.6 12.8 4.2 16 4.2 C 19.2 4.2 21.8 6.6 21.8 10 V 14.2"
            fill="none"
            stroke={INK}
            strokeWidth={4.6}
            strokeLinecap="round"
          />
          <Path
            d="M 10.2 14.2 V 10 C 10.2 6.6 12.8 4.2 16 4.2 C 19.2 4.2 21.8 6.6 21.8 10 V 14.2"
            fill="none"
            stroke="#DCE3E9"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          {/* Plump warm brass padlock body */}
          {HAS_RECT ? (
            <Rect x={6.4} y={13.2} width={19.2} height={14.6} rx={3.4} fill="#F6C844" stroke={INK} strokeWidth={1.7} />
          ) : (
            <Path
              d="M 9.8 13.2 H 22.2 C 24.1 13.2 25.6 14.7 25.6 16.6 V 24.4 C 25.6 26.3 24.1 27.8 22.2 27.8 H 9.8 C 7.9 27.8 6.4 26.3 6.4 24.4 V 16.6 C 6.4 14.7 7.9 13.2 9.8 13.2 Z"
              fill="#F6C844"
              stroke={INK}
              strokeWidth={1.7}
            />
          )}
          {/* Lower-right cel shadow band */}
          <Path
            d="M 19.4 14 H 22.2 C 23.6 14 24.8 15.2 24.8 16.6 V 24.4 C 24.8 25.8 23.6 27 22.2 27 H 9.6 C 14.5 26.2 19.2 22 19.4 14 Z"
            fill="#D49518"
          />
          {/* Upper-left gleam */}
          <Path d="M 9.2 16.1 H 15.2" stroke="#FFF9D6" strokeWidth={1.6} strokeLinecap="round" />
          {/* Keyhole */}
          {HAS_CIRCLE ? (
            <Circle cx={16} cy={19.4} r={2.2} fill={INK} />
          ) : (
            <Path d="M 16 17.2 A 2.2 2.2 0 1 0 16.01 17.2 Z" fill={INK} />
          )}
          <Path d="M 14.7 20.6 L 17.3 20.6 L 17.8 24.6 H 14.2 Z" fill={INK} />
        </>
      );

    /* 27. Crisp cel-shaded warm-caramel 4-toe cat pawprint (Ref 04 Nine Lives!) */
    case 'paw':
      return (
        <>
          {/* 4 plump toe beans */}
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={7.2} cy={13.4} rx={2.8} ry={3.7} fill="#7B5237" stroke={INK} strokeWidth={1.55} transform="rotate(-18 7.2 13.4)" />
              <Ellipse cx={12.8} cy={8.6} rx={2.9} ry={3.9} fill="#7B5237" stroke={INK} strokeWidth={1.55} transform="rotate(-6 12.8 8.6)" />
              <Ellipse cx={19.2} cy={8.6} rx={2.9} ry={3.9} fill="#7B5237" stroke={INK} strokeWidth={1.55} transform="rotate(6 19.2 8.6)" />
              <Ellipse cx={24.8} cy={13.4} rx={2.8} ry={3.7} fill="#7B5237" stroke={INK} strokeWidth={1.55} transform="rotate(18 24.8 13.4)" />
              {/* Warm specular pads on toes */}
              <Ellipse cx={6.7} cy={12.2} rx={0.9} ry={1.3} fill="#C6946E" transform="rotate(-18 6.7 12.2)" />
              <Ellipse cx={12.2} cy={7.3} rx={0.95} ry={1.4} fill="#C6946E" transform="rotate(-6 12.2 7.3)" />
              <Ellipse cx={18.6} cy={7.3} rx={0.95} ry={1.4} fill="#C6946E" transform="rotate(6 18.6 7.3)" />
              <Ellipse cx={24.2} cy={12.2} rx={0.9} ry={1.3} fill="#C6946E" transform="rotate(18 24.2 12.2)" />
            </>
          ) : (
            <Path
              d="M 12.8 4.8 A 2.8 3.8 0 1 0 12.81 4.8 Z M 19.2 4.8 A 2.8 3.8 0 1 0 19.21 4.8 Z"
              fill="#7B5237"
              stroke={INK}
              strokeWidth={1.55}
            />
          )}
          {/* Main plush central metacarpal pad */}
          <Path
            d="M 16 14.4 C 19.8 14.4 23.6 18.8 23.6 22.8 C 23.6 25.8 21.4 27.6 18.8 27.2 C 17.6 27 16.9 26.4 16 26.4 C 15.1 26.4 14.4 27 13.2 27.2 C 10.6 27.6 8.4 25.8 8.4 22.8 C 8.4 18.8 12.2 14.4 16 14.4 Z"
            fill="#885B3D"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Deeper right cel shade */}
          <Path
            d="M 19.5 16.2 C 21.8 18.2 22.8 20.6 22.8 22.8 C 22.8 25.2 21 26.6 18.8 26.4 C 17.8 26.2 17 25.7 16.2 25.6 C 18.8 23.6 20.2 20.2 19.5 16.2 Z"
            fill="#5C3B25"
          />
          {/* Warm cream pad highlight */}
          <Path d="M 12.1 19.6 C 13 17.8 14.4 16.8 16 16.8" fill="none" stroke="#D5A680" strokeWidth={1.6} strokeLinecap="round" />
        </>
      );

    /* 28. Chunky comic-inked clenched scrappy fist (Ref 04 Scrappy!) */
    case 'fist':
      return (
        <>
          {/* Wrist cuff */}
          <Path
            d="M 10.6 22.6 H 21.4 L 22.2 28.2 H 9.8 Z"
            fill="#C78A5B"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path d="M 17 23.3 H 20.7 L 21.3 27.4 H 17 Z" fill="#9E653D" />
          {/* Clenched palm & 4 folded fingers */}
          <Path
            d="M 7.2 12.2 C 7.2 8.4 9.5 6.4 12.2 6.4 H 21.2 C 24 6.4 25.6 8.4 25.6 11.4 V 18.8 C 25.6 22.4 22.8 24.4 18.8 24.4 H 11.4 C 8.4 24.4 6.4 22.2 6.4 18.8 V 13.8 C 6.4 12.8 6.8 12.2 7.2 12.2 Z"
            fill="#E3A878"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Shaded lower palm */}
          <Path
            d="M 21.6 8.4 H 24.7 V 18.8 C 24.7 21.8 22.3 23.6 18.6 23.6 H 11.6 C 16.8 22.4 21.4 19 21.6 8.4 Z"
            fill="#BE8152"
          />
          {/* Knuckle dividers */}
          <Path
            d="M 11.5 6.8 V 14.2 M 16 6.8 V 14.5 M 20.5 6.8 V 14.2"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinecap="round"
          />
          {/* Folded front thumb locking across knuckles */}
          <Path
            d="M 7.4 14.2 H 17.8 C 19.6 14.2 20.6 15.4 20.6 16.8 C 20.6 18.2 19.6 19.4 17.8 19.4 H 11.4 C 8.8 19.4 7.4 17.8 7.4 15.6 Z"
            fill="#F0BA8C"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Specular knuckle glints */}
          <Path d="M 9.1 9.1 H 10.2 M 13.4 9.1 H 14.6 M 17.8 9.1 H 19" stroke="#FFF4E4" strokeWidth={1.35} strokeLinecap="round" />
        </>
      );

    /* 29. Sculpted warm storybook amber-espresso paper-cut flame (Ref 04 BEGIN SUMMIT CLIMB!) */
    case 'flame':
      return (
        <>
          <Path
            d="M 16.5 2.8 C 20 7.7 25.8 11.7 25 19.3 C 24.5 24.5 20.8 28.5 16 28.5 C 10.6 28.5 6.8 24.5 6.8 19.1 C 6.8 14.6 9.3 11.2 10.8 9.8 C 11 11.9 11.8 13.1 12.6 13.5 C 12.3 9.2 14.2 5.5 16.5 2.8 Z"
            fill="#8C5422"
            stroke="#593515"
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path
            d="M 16.4 7.6 C 18.8 11.3 22.3 14.6 21.7 19.8 C 21.3 23.8 19 26.7 16 26.7 C 12.5 26.7 10.1 23.8 10.3 19.6 C 10.4 16.5 12.2 14.4 13.2 13.5 C 13.4 15.2 14.1 16 14.7 16.2 C 14.5 13 15.2 10.2 16.4 7.6 Z"
            fill="#E39224"
          />
          <Path
            d="M 16.1 14 C 18.1 16.8 19.5 19.2 19.2 22.4 C 19 25 17.7 26.7 16 26.7 C 13.9 26.7 12.6 25 12.8 22.3 C 12.9 19.4 14.6 16.4 16.1 14 Z"
            fill="#FFE366"
          />
          <Path
            d="M 16 19.4 C 17 21 17.4 22.4 17.2 24 C 17 25.1 16.5 25.7 16 25.7 C 15.2 25.7 14.8 24.9 14.9 23.7 C 15 22 15.5 20.7 16 19.4 Z"
            fill="#FFFCE2"
          />
        </>
      );

    /* 30. Glowing sunlit golden lightbulb with pewter screw base (Ref 04 3 Hints!) */
    case 'lightbulb':
      return (
        <>
          {/* Warm glass bulb */}
          <Path
            d="M 16 4.4 C 10.8 4.4 7.2 8.2 7.2 13 C 7.2 16.2 9.1 18.6 11 20.5 C 11.6 21.1 11.9 21.8 12 22.8 H 20 C 20.1 21.8 20.4 21.1 21 20.5 C 22.9 18.6 24.8 16.2 24.8 13 C 24.8 8.2 21.2 4.4 16 4.4 Z"
            fill="#FFE666"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Warm amber right cel-shade */}
          <Path
            d="M 21.2 6.8 C 23.1 8.4 24 10.6 24 13 C 24 15.9 22.2 18.1 20.4 19.9 C 19.9 20.4 19.5 21.2 19.4 22 H 15.8 C 19.2 19.6 21.4 15.4 21.2 6.8 Z"
            fill="#F4B224"
          />
          {/* Re-stroke bulb outline */}
          <Path
            d="M 16 4.4 C 10.8 4.4 7.2 8.2 7.2 13 C 7.2 16.2 9.1 18.6 11 20.5 C 11.6 21.1 11.9 21.8 12 22.8 H 20 C 20.1 21.8 20.4 21.1 21 20.5 C 22.9 18.6 24.8 16.2 24.8 13 C 24.8 8.2 21.2 4.4 16 4.4 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Glowing inner filament */}
          <Path
            d="M 14.1 21.8 V 16.5 L 12.8 14.8 M 17.9 21.8 V 16.5 L 19.2 14.8 M 12.8 14.8 Q 16 13.4 19.2 14.8"
            fill="none"
            stroke="#C97810"
            strokeWidth={1.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crisp white specular shine arc */}
          <Path d="M 10.2 11.4 C 10.4 8.9 12.1 7.2 14.4 6.8" fill="none" stroke="#FFFFFF" strokeWidth={1.7} strokeLinecap="round" />
          {/* Brushed pewter screw cap */}
          <Path
            d="M 11.6 22.8 H 20.4 L 19.8 27 C 19.7 27.8 18.9 28.4 18 28.4 H 14 C 13.1 28.4 12.3 27.8 12.2 27 Z"
            fill="#C7CFD6"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 12.4 25.3 H 19.6" stroke={INK} strokeWidth={1.25} strokeLinecap="round" />
          {/* Tiny warm glow rays */}
          <Path
            d="M 4.4 9.5 L 3 8.8 M 27.6 9.5 L 29 8.8 M 4.8 16.6 L 3.3 17.2 M 27.2 16.6 L 28.7 17.2"
            stroke="#F2B224"
            strokeWidth={1.55}
            strokeLinecap="round"
          />
        </>
      );

    /* 31. Adorable cel-shaded sky-blue papercraft butterfly (Ref 04 2 Graces!) */
    case 'butterfly':
      return (
        <>
          {/* Upper sky-blue wings */}
          <Path
            d="M 15.2 15.2 C 11.2 8.2 4 6.2 3.6 12.4 C 3.4 16.2 7.4 18.8 14.6 17.6 Z"
            fill="#56BCEE"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path
            d="M 16.8 15.2 C 20.8 8.2 28 6.2 28.4 12.4 C 28.6 16.2 24.6 18.8 17.4 17.6 Z"
            fill="#47ACE0"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Lower cerulean wings */}
          <Path
            d="M 14.8 17.6 C 9.2 18.2 5.4 21.8 7.6 25.4 C 9.6 28.2 14.2 25.8 15.4 20.4 Z"
            fill="#3B96CC"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path
            d="M 17.2 17.6 C 22.8 18.2 26.6 21.8 24.4 25.4 C 22.4 28.2 17.8 25.8 16.6 20.4 Z"
            fill="#2E83B8"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Bright white papercraft wing dots */}
          {HAS_CIRCLE && (
            <>
              <Circle cx={8.6} cy={12.4} r={1.8} fill="#EBF8FF" />
              <Circle cx={23.4} cy={12.4} r={1.8} fill="#EBF8FF" />
              <Circle cx={10.2} cy={22.2} r={1.25} fill="#BCE7FC" />
              <Circle cx={21.8} cy={22.2} r={1.25} fill="#BCE7FC" />
            </>
          )}
          {/* Antennae */}
          <Path
            d="M 15.2 11.4 C 14.2 8.4 12.8 6.8 11.4 6.6 M 16.8 11.4 C 17.8 8.4 19.2 6.8 20.6 6.6"
            fill="none"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinecap="round"
          />
          {/* Plump dark-espresso butterfly body */}
          {HAS_ELLIPSE ? (
            <Ellipse cx={16} cy={17.8} rx={2.1} ry={6.4} fill="#5C4130" stroke={INK} strokeWidth={1.45} />
          ) : (
            <Path d="M 16 11.4 A 2.1 6.4 0 1 0 16.01 11.4 Z" fill="#5C4130" stroke={INK} strokeWidth={1.45} />
          )}
        </>
      );

    /* 32. Brass-rimmed cream-face pocket stopwatch with coral hand (Ref 09!) */
    case 'stopwatch':
      return (
        <>
          {/* Top plunger crown + angled side pusher */}
          <Path d="M 13.4 4 H 18.6 V 6.6 H 13.4 Z" fill="#F6C844" stroke={INK} strokeWidth={1.45} strokeLinejoin="round" />
          <Path d="M 16 6.6 V 8.4" stroke={INK} strokeWidth={2.2} />
          <Path d="M 22.8 9.2 L 25.2 6.8" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M 22.8 9.2 L 25.2 6.8" stroke="#F6C844" strokeWidth={1.4} strokeLinecap="round" />
          {/* Brass outer bezel */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={18.2} r={10.8} fill="#F8CD46" stroke={INK} strokeWidth={1.7} />
              <Circle cx={16} cy={18.2} r={8.2} fill="#FFFDF6" stroke={INK} strokeWidth={1.35} />
            </>
          ) : (
            <Path d="M 16 7.4 A 10.8 10.8 0 1 0 16.01 7.4 Z" fill="#F8CD46" stroke={INK} strokeWidth={1.7} />
          )}
          {/* Subtle sky-teal elapsed wedge */}
          <Path d="M 16 18.2 V 11.6 A 6.6 6.6 0 0 1 21.8 15.2 Z" fill="#8CD4D0" fillOpacity={0.7} />
          {/* Cardinal dial ticks */}
          <Path
            d="M 16 11.2 V 12.6 M 16 23.8 V 25.2 M 9 18.2 H 10.4 M 21.6 18.2 H 23"
            stroke="#856E57"
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          {/* Bold coral-red stopwatch hand & center rivet */}
          <Path d="M 16 18.2 L 20.6 14.4" stroke="#DA433B" strokeWidth={2.1} strokeLinecap="round" />
          <Path d="M 16 18.2 L 13.5 16.4" stroke={INK} strokeWidth={1.5} strokeLinecap="round" />
          {HAS_CIRCLE && <Circle cx={16} cy={18.2} r={1.65} fill={INK} />}
        </>
      );

    /* 33. Isometric 3D cel-shaded cream-ivory die with crisp espresso pips (Ref 10 Surprise!) */
    case 'dice':
      return (
        <>
          {/* Top lit ivory face */}
          <Path
            d="M 16 3.8 L 27.2 9.8 L 16 15.8 L 4.8 9.8 Z"
            fill="#FFFDF7"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Left warm cream face */}
          <Path
            d="M 4.8 9.8 L 16 15.8 V 28.2 L 4.8 22.2 Z"
            fill="#EFE3CA"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Right shaded kraft-cream face */}
          <Path
            d="M 27.2 9.8 L 16 15.8 V 28.2 L 27.2 22.2 Z"
            fill="#D8C4A0"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Pips: 1 on top, 2 on left, 3 on right */}
          {HAS_CIRCLE && (
            <>
              <Circle cx={16} cy={9.8} r={1.6} fill={INK} />
              <Circle cx={8.6} cy={16} r={1.3} fill={INK} />
              <Circle cx={12.4} cy={22.2} r={1.3} fill={INK} />
              <Circle cx={19.4} cy={23.2} r={1.25} fill={INK} />
              <Circle cx={21.7} cy={19} r={1.25} fill={INK} />
              <Circle cx={24} cy={14.8} r={1.25} fill={INK} />
            </>
          )}
        </>
      );

    /* 34. Plump sunlit gold 3-point royal crown with ruby & teal jewels (Ref 06!) */
    case 'crown':
      return (
        <>
          <Path
            d="M 4.4 11.4 L 9.8 16.4 L 16 8.2 L 22.2 16.4 L 27.6 11.4 L 25.4 24.4 C 20.6 25.6 11.4 25.6 6.6 24.4 Z"
            fill="#FFE55C"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Right cel-shade */}
          <Path
            d="M 16 9.5 L 22.2 17.4 L 26.8 12.8 L 24.8 23.8 C 21.8 24.5 18.8 24.8 16 24.8 Z"
            fill="#EEA91C"
          />
          {/* Re-stroke outline */}
          <Path
            d="M 4.4 11.4 L 9.8 16.4 L 16 8.2 L 22.2 16.4 L 27.6 11.4 L 25.4 24.4 C 20.6 25.6 11.4 25.6 6.6 24.4 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Crown velvet-crimson headband trim */}
          <Path d="M 6.9 21.4 C 11.8 22.4 20.2 22.4 25.1 21.4 L 24.6 24.2 C 20 25.2 12 25.2 7.4 24.2 Z" fill="#D4443B" stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
          {/* Tip pearls + jewels */}
          {HAS_CIRCLE && (
            <>
              <Circle cx={4.2} cy={10.4} r={2.1} fill="#FFEC78" stroke={INK} strokeWidth={1.4} />
              <Circle cx={16} cy={6.8} r={2.3} fill="#FFEC78" stroke={INK} strokeWidth={1.4} />
              <Circle cx={27.8} cy={10.4} r={2.1} fill="#FFEC78" stroke={INK} strokeWidth={1.4} />
              <Circle cx={16} cy={18.8} r={1.8} fill="#DF443A" stroke={INK} strokeWidth={1.1} />
              <Circle cx={10.6} cy={19.4} r={1.3} fill="#369E92" stroke={INK} strokeWidth={1} />
              <Circle cx={21.4} cy={19.4} r={1.3} fill="#369E92" stroke={INK} strokeWidth={1} />
            </>
          )}
        </>
      );

    /* 35. Trio of crisp 4-point golden-cream cel-shaded sparkles (Ref 04 Daily & 08 badges!) */
    case 'sparkles':
      return (
        <>
          <Path
            d="M 13.4 4 Q 14.8 13.6 23 15 Q 14.8 16.4 13.4 26 Q 12 16.4 3.8 15 Q 12 13.6 13.4 4 Z"
            fill="#FFEB6E"
            stroke={GOLD_INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          <Path d="M 13.4 5.4 Q 14.5 13.8 21.5 15 Q 14.5 16.2 13.4 24.4 Z" fill="#F4B722" />
          <Path
            d="M 13.4 4 Q 14.8 13.6 23 15 Q 14.8 16.4 13.4 26 Q 12 16.4 3.8 15 Q 12 13.6 13.4 4 Z"
            fill="none"
            stroke={GOLD_INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          <Path
            d="M 24.3 4.4 Q 25 8.1 28.6 8.8 Q 25 9.5 24.3 13.2 Q 23.6 9.5 20 8.8 Q 23.6 8.1 24.3 4.4 Z"
            fill="#FFFDF2"
            stroke={GOLD_INK}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <Path
            d="M 23.4 19.2 Q 24 22.3 27.1 22.9 Q 24 23.5 23.4 26.6 Q 22.8 23.5 19.7 22.9 Q 22.8 22.3 23.4 19.2 Z"
            fill="#FCE058"
            stroke={GOLD_INK}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        </>
      );

    /* 36. Warm ivory-and-brass speaker cone with crisp curved sound waves (Ref 13!) */
    case 'speaker':
      return (
        <>
          {/* Speaker cone body */}
          <Path
            d="M 4.6 12.6 H 9.8 L 17.6 6.8 V 25.2 L 9.8 19.4 H 4.6 C 3.8 19.4 3.2 18.8 3.2 18 V 14 C 3.2 13.2 3.8 12.6 4.6 12.6 Z"
            fill="#E8B84E"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 9.8 19.4 L 17.6 25.2 V 16 H 3.8 V 18.6 H 9.8 Z" fill="#C79128" fillOpacity={0.7} />
          <Path d="M 9.8 12.6 V 19.4" stroke={INK} strokeWidth={1.4} />
          <Path d="M 11.4 12.2 L 15.6 9.3" stroke="#FFF9DD" strokeWidth={1.35} strokeLinecap="round" />
          {/* Curved warm-inked sound waves */}
          <Path
            d="M 21 11.8 C 22.8 13.6 22.8 18.4 21 20.2"
            fill="none"
            stroke={INK}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <Path
            d="M 24.4 8.6 C 27.6 12 27.6 20 24.4 23.4"
            fill="none"
            stroke={INK}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      );

    /* 37. Crisp forest-teal circular seal with bold pure-white checkmark */
    case 'check-badge':
      return (
        <>
          {HAS_CIRCLE ? (
            <Circle cx={16} cy={16} r={12.4} fill="#2D8B7E" stroke={INK} strokeWidth={1.7} />
          ) : (
            <Path d="M 16 3.6 A 12.4 12.4 0 1 0 16.01 3.6 Z" fill="#2D8B7E" stroke={INK} strokeWidth={1.7} />
          )}
          {/* Shaded lower-right crescent */}
          <Path
            d="M 23.4 6.6 A 11.6 11.6 0 0 1 16 27.6 C 22.2 26.8 26.6 21.6 26.6 15.8 C 26.6 12.2 25.4 9 23.4 6.6 Z"
            fill="#1D685E"
          />
          {/* Upper-left sunlit teal rim highlight */}
          <Path d="M 8 11.6 A 9.6 9.6 0 0 1 18.6 6.8" fill="none" stroke="#6AC8BA" strokeWidth={1.5} strokeLinecap="round" />
          {/* Bold pure-white checkmark */}
          <Path
            d="M 9.8 16.4 L 14.2 20.8 L 22.6 11.4"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    /* 38. Two chunky rounded warm-espresso pause pill bars with subtle highlight */
    case 'pause':
      return (
        <>
          {HAS_RECT ? (
            <>
              <Rect x={7.2} y={5.6} width={6.4} height={20.8} rx={2.6} fill="#5C4433" stroke={INK} strokeWidth={1.75} />
              <Rect x={18.4} y={5.6} width={6.4} height={20.8} rx={2.6} fill="#5C4433" stroke={INK} strokeWidth={1.75} />
            </>
          ) : (
            <>
              <Path d="M 7.2 8.2 V 23.8 C 7.2 25.2 8.4 26.4 9.8 26.4 H 11 C 12.4 26.4 13.6 25.2 13.6 23.8 V 8.2 C 13.6 6.8 12.4 5.6 11 5.6 H 9.8 C 8.4 5.6 7.2 6.8 7.2 8.2 Z" fill="#5C4433" stroke={INK} strokeWidth={1.75} />
              <Path d="M 18.4 8.2 V 23.8 C 18.4 25.2 19.6 26.4 21 26.4 H 22.2 C 23.6 26.4 24.8 25.2 24.8 23.8 V 8.2 C 24.8 6.8 23.6 5.6 22.2 5.6 H 21 C 19.6 5.6 18.4 6.8 18.4 8.2 Z" fill="#5C4433" stroke={INK} strokeWidth={1.75} />
            </>
          )}
          <Path d="M 9.4 8.8 V 15.2 M 20.6 8.8 V 15.2" stroke="#9C7F66" strokeWidth={1.35} strokeLinecap="round" />
        </>
      );

    /* 39. Crisp cel-shaded stylized eye with teal iris & gleaming catchlight (Ref 06 & 10!) */
    case 'eye':
      return (
        <>
          <Path
            d="M 3 16 C 6.2 10.2 10.8 7.6 16 7.6 C 21.2 7.6 25.8 10.2 29 16 C 25.8 21.8 21.2 24.4 16 24.4 C 10.8 24.4 6.2 21.8 3 16 Z"
            fill="#FFFDF7"
            stroke={INK}
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
          {/* Subtle upper eyelid shadow */}
          <Path d="M 5.4 14.4 C 8.4 10.5 12.2 9 16 9 C 19.8 9 23.6 10.5 26.6 14.4 C 23.2 12 19.6 11.2 16 11.2 C 12.4 11.2 8.8 12 5.4 14.4 Z" fill="#E6DAC4" />
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={16} r={5.4} fill="#2E8E87" stroke={INK} strokeWidth={1.55} />
              <Circle cx={16} cy={16} r={2.6} fill={INK} />
              <Circle cx={14.3} cy={14.1} r={1.35} fill="#FFFFFF" />
            </>
          ) : (
            <Path d="M 16 10.6 A 5.4 5.4 0 1 0 16.01 10.6 Z" fill="#2E8E87" stroke={INK} strokeWidth={1.55} />
          )}
        </>
      );

    /* 40. Interlocking brushed lavender-silver steel chain links (Ref 03 BELT SYNERGY LINKS!) */
    case 'chain-link':
      return (
        <>
          {/* Upper-right link */}
          <Path
            d="M 14.6 11.4 L 18.8 7.2 C 21.1 4.9 24.7 4.9 26.8 7 C 28.9 9.1 28.9 12.7 26.6 15 L 22.4 19.2 C 20.3 21.3 17 21.5 14.8 19.7"
            fill="none"
            stroke={INK}
            strokeWidth={5.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 14.6 11.4 L 18.8 7.2 C 21.1 4.9 24.7 4.9 26.8 7 C 28.9 9.1 28.9 12.7 26.6 15 L 22.4 19.2 C 20.3 21.3 17 21.5 14.8 19.7"
            fill="none"
            stroke="#D6D2EE"
            strokeWidth={2.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Lower-left interlocking link */}
          <Path
            d="M 17.4 20.6 L 13.2 24.8 C 10.9 27.1 7.3 27.1 5.2 25 C 3.1 22.9 3.1 19.3 5.4 17 L 9.6 12.8 C 11.7 10.7 15 10.5 17.2 12.3"
            fill="none"
            stroke={INK}
            strokeWidth={5.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 17.4 20.6 L 13.2 24.8 C 10.9 27.1 7.3 27.1 5.2 25 C 3.1 22.9 3.1 19.3 5.4 17 L 9.6 12.8 C 11.7 10.7 15 10.5 17.2 12.3"
            fill="none"
            stroke="#EEF3F8"
            strokeWidth={2.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crisp white specular shine arcs */}
          <Path d="M 20.2 7.6 L 23.6 7.4 M 7.2 17.8 L 10.2 14.8" stroke="#FFFFFF" strokeWidth={1.25} strokeLinecap="round" />
        </>
      );

    /* 41. Clean curved warm-inked circular refresh/swap arrows (Ref 10 Reset & Battle Swap!) */
    case 'recycle':
      return (
        <>
          {/* Top-right curved arrow */}
          <Path
            d="M 7.6 14.2 A 8.8 8.8 0 0 1 23.2 10.4"
            fill="none"
            stroke={INK}
            strokeWidth={4.4}
            strokeLinecap="round"
          />
          <Path
            d="M 7.6 14.2 A 8.8 8.8 0 0 1 23.2 10.4"
            fill="none"
            stroke="#369A8E"
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          <Path d="M 24.8 6.4 L 25.2 12.4 L 19.2 11.8 Z" fill="#369A8E" stroke={INK} strokeWidth={1.45} strokeLinejoin="round" />
          {/* Bottom-left curved arrow */}
          <Path
            d="M 24.4 17.8 A 8.8 8.8 0 0 1 8.8 21.6"
            fill="none"
            stroke={INK}
            strokeWidth={4.4}
            strokeLinecap="round"
          />
          <Path
            d="M 24.4 17.8 A 8.8 8.8 0 0 1 8.8 21.6"
            fill="none"
            stroke="#E8A92C"
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          <Path d="M 7.2 25.6 L 6.8 19.6 L 12.8 20.2 Z" fill="#E8A92C" stroke={INK} strokeWidth={1.45} strokeLinejoin="round" />
        </>
      );

    /* 42. Cute angled sunny-yellow wooden pencil with pink eraser & ferrule (Ref 06 Edit!) */
    case 'pencil':
      return (
        <>
          {/* Pink rounded eraser cap */}
          <Path
            d="M 20.6 5.4 L 23.4 4.2 C 24.6 3.7 26.2 4.3 27.1 5.2 C 28 6.1 28.4 7.5 27.8 8.6 L 26.6 11.4 Z"
            fill="#F28A94"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Brushed silver ferrule band */}
          <Path d="M 18.2 7.8 L 21.2 4.8 L 27.2 10.8 L 24.2 13.8 Z" fill="#DDE4EA" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
          {/* Sunny yellow wooden barrel */}
          <Path d="M 7.8 18.2 L 18.4 7.6 L 24.4 13.6 L 13.8 24.2 Z" fill="#FFE05C" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
          <Path d="M 10.8 21.2 L 21.4 10.6 L 24 13.2 L 13.4 23.8 Z" fill="#E3A41E" />
          <Path d="M 10.2 17.4 L 18.4 9.2" stroke="#FFFDF0" strokeWidth={1.35} strokeLinecap="round" />
          {/* Sharpened cream wood tip + dark graphite point */}
          <Path d="M 7.8 18.2 L 13.8 24.2 L 4.6 27.4 Z" fill="#F6E2BE" stroke={INK} strokeWidth={1.55} strokeLinejoin="round" />
          <Path d="M 6.4 22.8 L 9.2 25.6 L 4.6 27.4 Z" fill={INK} />
        </>
      );

    /* 43. Unified warm storybook walnut-and-honey trio of companions (Ref 04 Co-Op & Ref 06 Friends!) */
    case 'people':
      return (
        <>
          {/* Left companion */}
          <Path
            d="M 2.6 25.4 C 2.6 20.8 5 18.8 8.2 18.8 C 11.4 18.8 13.6 20.8 13.6 25.4 V 27 H 2.6 Z"
            fill="#9B7758"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE ? (
            <Circle cx={8.1} cy={12.4} r={3.6} fill="#B89372" stroke={INK} strokeWidth={1.35} />
          ) : (
            <Path d="M 8.1 8.8 A 3.6 3.6 0 1 0 8.11 8.8 Z" fill="#B89372" stroke={INK} strokeWidth={1.35} />
          )}
          {/* Right companion */}
          <Path
            d="M 18.4 25.4 C 18.4 20.8 20.6 18.8 23.8 18.8 C 27 18.8 29.4 20.8 29.4 25.4 V 27 H 18.4 Z"
            fill="#9B7758"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE ? (
            <Circle cx={23.9} cy={12.4} r={3.6} fill="#B89372" stroke={INK} strokeWidth={1.35} />
          ) : (
            <Path d="M 23.9 8.8 A 3.6 3.6 0 1 0 23.91 8.8 Z" fill="#B89372" stroke={INK} strokeWidth={1.35} />
          )}
          {/* Center lead figure */}
          <Path
            d="M 9.2 26.8 C 9.2 20.9 12 18.2 16 18.2 C 20 18.2 22.8 20.9 22.8 26.8 V 28.4 H 9.2 Z"
            fill="#7A563B"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path d="M 16 18.9 C 19.3 18.9 22 21.1 22 26.8 V 27.7 H 17.6 C 18.8 24.4 18.4 21.1 16 18.9 Z" fill="#5D3F2A" />
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={10.8} r={4.4} fill="#9A7152" stroke={INK} strokeWidth={1.4} />
              <Circle cx={14.5} cy={9.4} r={1.05} fill="#E7C9A8" />
            </>
          ) : (
            <Path d="M 16 6.4 A 4.4 4.4 0 1 0 16.01 6.4 Z" fill="#9A7152" stroke={INK} strokeWidth={1.4} />
          )}
        </>
      );

    /* 44. Quiet warm kraft-taupe warning triangle with crisp exclamation mark (Ref 06!) */
    case 'warning-tri':
      return (
        <>
          <Path
            d="M 14.3 5.2 C 15.1 3.8 16.9 3.8 17.7 5.2 L 28.1 24.4 C 28.9 25.8 27.9 27.4 26.3 27.4 H 5.7 C 4.1 27.4 3.1 25.8 3.9 24.4 Z"
            fill="#E3D6BE"
            stroke="#75614C"
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 16 6.4 L 26.8 26.3 H 17.5 C 19.2 21.8 18.2 14.6 16 6.4 Z" fill="#CFC0A4" />
          <Path
            d="M 14.3 5.2 C 15.1 3.8 16.9 3.8 17.7 5.2 L 28.1 24.4 C 28.9 25.8 27.9 27.4 26.3 27.4 H 5.7 C 4.1 27.4 3.1 25.8 3.9 24.4 Z"
            fill="none"
            stroke="#75614C"
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 16 11.8 V 19.1" stroke="#634F3C" strokeWidth={2.5} strokeLinecap="round" />
          {HAS_CIRCLE ? (
            <Circle cx={16} cy={23.2} r={1.55} fill="#634F3C" />
          ) : (
            <Path d="M 16 21.6 A 1.55 1.55 0 1 0 16.01 21.6 Z" fill="#634F3C" />
          )}
        </>
      );

    /* 45. Angled warm kraft-gold luggage/price tag with punched eyelet (Ref 06!) */
    case 'tag':
      return (
        <>
          <Path
            d="M 15.2 4.6 H 25.4 C 26.5 4.6 27.4 5.5 27.4 6.6 V 16.8 L 15.2 28.4 C 14.3 29.2 12.9 29.2 12 28.4 L 3.6 20 C 2.8 19.1 2.8 17.7 3.6 16.8 Z"
            fill="#F4C74A"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 26.6 10.8 V 16.4 L 14.8 27.6 C 14.1 28.2 13 28.2 12.3 27.6 L 9.5 24.8 L 24 10.8 Z" fill="#D4981E" />
          <Path
            d="M 15.2 4.6 H 25.4 C 26.5 4.6 27.4 5.5 27.4 6.6 V 16.8 L 15.2 28.4 C 14.3 29.2 12.9 29.2 12 28.4 L 3.6 20 C 2.8 19.1 2.8 17.7 3.6 16.8 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE ? (
            <Circle cx={22.2} cy={9.8} r={2.3} fill="#FAF5E8" stroke={INK} strokeWidth={1.45} />
          ) : (
            <Path d="M 22.2 7.5 A 2.3 2.3 0 1 0 22.21 7.5 Z" fill="#FAF5E8" stroke={INK} strokeWidth={1.45} />
          )}
          <Path d="M 8.8 17.2 L 14.8 11.2 M 11.6 20 L 16.8 14.8" stroke="#8C5D18" strokeWidth={1.4} strokeLinecap="round" />
        </>
      );

    /* 46. Warm leather-brown weapon-belt satchel/briefcase with golden clasp (Refs 02 & 05!) */
    case 'briefcase':
      return (
        <>
          {/* Stitched leather handle */}
          <Path
            d="M 11.4 10.6 V 7.6 C 11.4 6.1 12.6 5.2 14.2 5.2 H 17.8 C 19.4 5.2 20.6 6.1 20.6 7.6 V 10.6"
            fill="none"
            stroke={INK}
            strokeWidth={3.8}
            strokeLinecap="round"
          />
          <Path
            d="M 11.4 10.6 V 7.6 C 11.4 6.1 12.6 5.2 14.2 5.2 H 17.8 C 19.4 5.2 20.6 6.1 20.6 7.6 V 10.6"
            fill="none"
            stroke="#9B5E32"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          {/* Main satchel body */}
          {HAS_RECT ? (
            <Rect x={3.8} y={10.2} width={24.4} height={17.4} rx={3.2} fill="#A86838" stroke={INK} strokeWidth={1.7} />
          ) : (
            <Path d="M 7 10.2 H 25 C 26.8 10.2 28.2 11.6 28.2 13.4 V 24.4 C 28.2 26.2 26.8 27.6 25 27.6 H 7 C 5.2 27.6 3.8 26.2 3.8 24.4 V 13.4 C 3.8 11.6 5.2 10.2 7 10.2 Z" fill="#A86838" stroke={INK} strokeWidth={1.7} />
          )}
          <Path d="M 4.6 21.8 H 27.4 V 26.8 H 4.6 Z" fill="#824C24" />
          {/* Curved top satchel flap */}
          <Path
            d="M 4.2 13.2 C 4.2 11.4 5.6 10.2 7.4 10.2 H 24.6 C 26.4 10.2 27.8 11.4 27.8 13.2 V 16.4 C 23.6 18.6 8.4 18.6 4.2 16.4 Z"
            fill="#C7824B"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 7.2 12.4 H 24.8" stroke="#EAB280" strokeWidth={1.3} strokeLinecap="round" />
          {/* Bright sunny-gold buckle clasp */}
          {HAS_RECT ? (
            <Rect x={13.2} y={15.2} width={5.6} height={5.2} rx={1.3} fill="#FFE25C" stroke={INK} strokeWidth={1.45} />
          ) : (
            <Path d="M 13.2 15.2 H 18.8 V 20.4 H 13.2 Z" fill="#FFE25C" stroke={INK} strokeWidth={1.45} />
          )}
        </>
      );

    /* 47. Circular twilight snow-capped peak badge with bright golden comet (Ref 01 Starfall Summit!) */
    case 'mountain-comet':
      return (
        <>
          {/* Twilight indigo sky disc */}
          {HAS_CIRCLE ? (
            <Circle cx={16} cy={16} r={13} fill="#2B405C" stroke={INK} strokeWidth={1.7} />
          ) : (
            <Path d="M 16 3 A 13 13 0 1 0 16.01 3 Z" fill="#2B405C" stroke={INK} strokeWidth={1.7} />
          )}
          {/* Layered cut-paper twilight peaks */}
          <Path d="M 5.6 23.4 L 13.2 11.8 L 20.6 25.4 C 15.6 28.4 9.4 27.6 5.6 23.4 Z" fill="#9BB6C8" stroke={INK} strokeWidth={1.25} strokeLinejoin="round" />
          <Path d="M 13.2 11.8 L 16.2 16.8 L 13.8 15.6 L 11.8 17 L 10.6 15.8 Z" fill="#FFFDF8" />
          <Path d="M 14.2 27.6 L 21.6 15.4 L 27.6 22.4 C 25.2 26.2 19.8 28.6 14.2 27.6 Z" fill="#6D8CA2" stroke={INK} strokeWidth={1.25} strokeLinejoin="round" />
          <Path d="M 21.6 15.4 L 24 18.8 L 21.8 18 L 19.9 19 Z" fill="#F2F7FA" />
          {/* Radiant golden shooting comet tail + star head */}
          <Path d="M 20.4 11.6 L 27.8 4.4 L 24.4 12.2 Z" fill="#F5B422" />
          <Path d="M 19.6 12.4 L 26.8 5.4" stroke="#FFF4B0" strokeWidth={1.7} strokeLinecap="round" />
          <Path
            d="M 19.4 7.8 L 20.6 10.5 L 23.4 11.2 L 20.8 12.6 L 20.2 15.4 L 18.6 13 L 15.8 12.8 L 18 10.8 Z"
            fill="#FFE65E"
            stroke={INK}
            strokeWidth={1.15}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && (
            <>
              <Circle cx={9.4} cy={9.6} r={0.95} fill="#FFFDF0" />
              <Circle cx={14.4} cy={7.2} r={0.75} fill="#FFE65E" />
            </>
          )}
          {/* Crisp outer medallion ring */}
          {HAS_CIRCLE && <Circle cx={16} cy={16} r={13} fill="none" stroke={INK} strokeWidth={1.7} />}
        </>
      );

    /* 48. Cheerful sunlit golden paper sun with cut-paper rays (Ref 04 Daily tab!) */
    case 'sun':
      return (
        <>
          {/* 8 cut-paper triangular rays */}
          <Path
            d="M 16 2.6 L 18.1 7.2 H 13.9 Z M 16 29.4 L 18.1 24.8 H 13.9 Z M 2.6 16 L 7.2 13.9 V 18.1 Z M 29.4 16 L 24.8 13.9 V 18.1 Z M 6.4 6.4 L 11 8.4 L 8.4 11 Z M 25.6 6.4 L 23.6 11 L 21 8.4 Z M 6.4 25.6 L 8.4 21 L 11 23.6 Z M 25.6 25.6 L 21 23.6 L 23.6 21 Z"
            fill="#F6B824"
            stroke={INK}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          {/* Plump sunny center disc */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={16} r={7.6} fill="#FFE65E" stroke={INK} strokeWidth={1.65} />
              <Path d="M 12.4 13.4 A 4.8 4.8 0 0 1 17.6 11.4" fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
            </>
          ) : (
            <Path d="M 16 8.4 A 7.6 7.6 0 1 0 16.01 8.4 Z" fill="#FFE65E" stroke={INK} strokeWidth={1.65} />
          )}
        </>
      );

    /* 49. Chunky warm-inked hand-cut left back arrow (Refs 04, 11, 13!) */
    case 'back-arrow':
      return (
        <>
          <Path
            d="M 15.6 7.6 L 6.6 16 L 15.6 24.4 L 17.6 22.3 L 13 18 H 25.4 C 26.4 18 27.2 17.2 27.2 16 C 27.2 14.8 26.4 14 25.4 14 H 13 L 17.6 9.7 Z"
            fill="#5C4433"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path d="M 10.6 15.5 H 24.6" stroke="#A6886C" strokeWidth={1.2} strokeLinecap="round" />
        </>
      );

    /* 50. Flowing crimson hero cape with golden clasp (Wardrobe Capes tab!) */
    case 'cape':
      return (
        <>
          <Path
            d="M 10.2 7.2 L 21.8 7.2 L 27.4 25.6 C 23.2 27.8 19.6 25.8 16 27.4 C 12.4 25.8 8.8 27.8 4.6 25.6 Z"
            fill="#DE463E"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Deep folded cape shadow pleats */}
          <Path d="M 18.8 8.4 L 26.2 25.2 C 23.2 26.6 20.6 25.4 18.2 26.2 Z" fill="#A92A25" />
          <Path d="M 12.6 11.4 L 10.6 25.6" stroke="#B6322B" strokeWidth={1.5} strokeLinecap="round" />
          <Path d="M 10.2 7.2 L 21.8 7.2 L 27.4 25.6 C 23.2 27.8 19.6 25.8 16 27.4 C 12.4 25.8 8.8 27.8 4.6 25.6 Z" fill="none" stroke={INK} strokeWidth={1.7} strokeLinejoin="round" />
          {/* Golden collar & round clasp */}
          <Path d="M 9.6 6.4 C 13.6 9.2 18.4 9.2 22.4 6.4 L 21.6 10.4 C 18 12.4 14 12.4 10.4 10.4 Z" fill="#FAD040" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
          {HAS_CIRCLE && <Circle cx={16} cy={9.6} r={2.3} fill="#FFE972" stroke={INK} strokeWidth={1.4} />}
        </>
      );

    /* 51. Walnut magic wand topped with gleaming golden star (Wardrobe Props tab!) */
    case 'wand':
      return (
        <>
          {/* Angled walnut wand shaft */}
          <Path d="M 6.2 26.2 L 19.6 12.8" stroke={INK} strokeWidth={5.2} strokeLinecap="round" />
          <Path d="M 6.2 26.2 L 19.6 12.8" stroke="#9B6336" strokeWidth={2.5} strokeLinecap="round" />
          <Path d="M 8 24.4 L 17.6 14.8" stroke="#D5A070" strokeWidth={1} strokeLinecap="round" />
          {/* Plump gleaming 5-point golden star tip */}
          <Path
            d="M 21.6 3.6 L 23.8 8.3 L 29 9 L 25.2 12.6 L 26.1 17.8 L 21.6 15.3 L 17.1 17.8 L 18 12.6 L 14.2 9 L 19.4 8.3 Z"
            fill="#FFE65E"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 21.6 4.4 L 23.6 8.6 L 28.1 9.2 L 24.7 12.4 L 25.4 16.8 L 21.6 14.6 Z" fill="#F0B11E" />
          <Path
            d="M 21.6 3.6 L 23.8 8.3 L 29 9 L 25.2 12.6 L 26.1 17.8 L 21.6 15.3 L 17.1 17.8 L 18 12.6 L 14.2 9 L 19.4 8.3 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && (
            <>
              <Circle cx={10.2} cy={10.6} r={1.3} fill="#FFE65E" stroke={INK} strokeWidth={1} />
              <Circle cx={25.2} cy={22.2} r={1.15} fill="#FFFDF0" stroke={INK} strokeWidth={1} />
            </>
          )}
        </>
      );

    /* 52. Mini triad of cut-paper Zap Blue Bolt, Flame Orange Triangle & Royal Purple Circle */
    case 'shapes-trio':
      return (
        <>
          {/* Top-center Flame Orange Triangle */}
          <Path
            d="M 16 3.8 L 22.8 14.8 H 9.2 Z"
            fill="#F46B22"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 15.4 6.6 L 12.4 11.8" stroke="#FFC296" strokeWidth={1.15} strokeLinecap="round" />
          {/* Bottom-left Zap Blue Bolt */}
          <Path
            d="M 10.6 15.2 L 4.6 22.6 H 9.2 L 7.6 28.6 L 14.4 20.6 H 9.8 Z"
            fill="#1D8FE8"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {/* Bottom-right Royal Purple Circle */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={22.4} cy={22.2} r={5.8} fill="#963EE4" stroke={INK} strokeWidth={1.55} />
              <Path d="M 19.4 20.4 A 3.4 3.4 0 0 1 22.6 18.8" fill="none" stroke="#E0BCFF" strokeWidth={1.3} strokeLinecap="round" />
            </>
          ) : (
            <Path d="M 22.4 16.4 A 5.8 5.8 0 1 0 22.41 16.4 Z" fill="#963EE4" stroke={INK} strokeWidth={1.55} />
          )}
        </>
      );
  }
}

/**
 * Bespoke multi-tone cel-shaded, warm-inked (`#362920`) papercraft icon sticker.
 */
export const CraftIcon: React.FC<CraftIconProps> = memo(function CraftIcon({
  name,
  size = 24,
  sticker = false,
  stickerBorderPx,
  tone = 'gold',
  style,
  testID,
}) {
  const safeSize = Math.max(12, Math.round(size));
  const resolvedBorder =
    stickerBorderPx ?? Math.max(1.15, Math.min(2.6, Number((safeSize * 0.078).toFixed(2))));

  const svgNode = HAS_SVG ? (
    <Svg width={safeSize} height={safeSize} viewBox="0 0 32 32">
      {renderIconArtwork(name, tone)}
    </Svg>
  ) : (
    <View style={[styles.fallbackBox, { width: safeSize, height: safeSize }]} />
  );

  if (sticker) {
    return (
      <PaperSticker
        testID={testID}
        borderPx={resolvedBorder}
        style={[styles.host, { width: safeSize, height: safeSize }, style]}
      >
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.a11yWrap}
        >
          {svgNode}
        </View>
      </PaperSticker>
    );
  }

  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.host, { width: safeSize, height: safeSize }, style]}
    >
      {svgNode}
    </View>
  );
});

const styles = StyleSheet.create({
  host: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  a11yWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackBox: {
    borderRadius: 6,
    backgroundColor: '#E5D2B2',
  },
});

export default CraftIcon;
