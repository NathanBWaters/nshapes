/**
 * TrioEvo Bespoke Multi-Tone Cel-Shaded Papercraft Icon Stickers
 *
 * Hand-crafted warm-inked (#362920) SVG illustrations designed for 14px–64px UI
 * clarity across Web, iOS, Android, and Jest (with full partial-mock guards and
 * optional off-white die-cut sticker border via `<PaperSticker>`).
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

const INK = '#362920';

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
] as const;

export type CraftIconName = (typeof CRAFT_ICON_NAMES)[number];

export interface CraftIconProps {
  /** Which hand-crafted multi-tone cel-shaded icon to draw. */
  name: CraftIconName;
  /** Rendered width & height in logical pixels (crisp from 14px–64px). Defaults to `24`. */
  size?: number;
  /** Wrap in a crisp off-white die-cut sticker rim + warm paper shadow. Defaults to `false`. */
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
  const rOut = 13.1;
  const rIn = 9.7;
  const pts: string[] = [];
  for (let i = 0; i < 8; i++) {
    const base = (i * Math.PI) / 4 - Math.PI / 2;
    const angles: readonly (readonly [number, number])[] = [
      [base - 0.24, rIn],
      [base - 0.16, rOut],
      [base + 0.16, rOut],
      [base + 0.24, rIn],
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
    /* 1. Plump 2-tone gold trophy cup + warm wood base */
    case 'trophy':
      return (
        <>
          {/* Looped gold handles */}
          <Path
            d="M 9 8.5 H 5.4 C 4.2 8.5 3.8 11.4 5.2 13.4 C 6.4 15.1 8.5 15.5 10.2 14.8"
            fill="none"
            stroke={INK}
            strokeWidth={3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 9 8.5 H 5.4 C 4.2 8.5 3.8 11.4 5.2 13.4 C 6.4 15.1 8.5 15.5 10.2 14.8"
            fill="none"
            stroke="#F4C744"
            strokeWidth={1.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 23 8.5 H 26.6 C 27.8 8.5 28.2 11.4 26.8 13.4 C 25.6 15.1 23.5 15.5 21.8 14.8"
            fill="none"
            stroke={INK}
            strokeWidth={3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 23 8.5 H 26.6 C 27.8 8.5 28.2 11.4 26.8 13.4 C 25.6 15.1 23.5 15.5 21.8 14.8"
            fill="none"
            stroke="#D69A1B"
            strokeWidth={1.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Stem & collar */}
          <Path
            d="M 13.4 18.8 H 18.6 L 18 22.8 H 14 Z"
            fill="#E5A91F"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <Path
            d="M 11.6 22.2 H 20.4 C 21 22.2 21.4 22.8 21.4 23.8 H 10.6 C 10.6 22.8 11 22.2 11.6 22.2 Z"
            fill="#F4C744"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          {/* Warm wood pedestal base */}
          <Path
            d="M 9.2 24 H 22.8 L 24 28.2 H 8 Z"
            fill="#7D5231"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path d="M 18 24.7 H 22.2 L 23.1 27.5 H 18 Z" fill="#5D3A1F" />
          {/* Little gold plaque on wood base */}
          <Path d="M 13.5 25.4 H 18.5 V 27.1 H 13.5 Z" fill="#FFE066" />
          {/* Plump gold chalice cup */}
          <Path
            d="M 8.6 5.2 H 23.4 V 11.6 C 23.4 16.4 20.1 19.6 16 19.6 C 11.9 19.6 8.6 16.4 8.6 11.6 Z"
            fill="#FFE066"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Mid-gold & deeper right cel-shade */}
          <Path
            d="M 15.8 6 H 22.6 V 11.6 C 22.6 15.8 19.6 18.8 16 18.8 C 17.5 16.4 17.9 11.8 15.8 6 Z"
            fill="#E5A91F"
          />
          <Path
            d="M 19.6 6 H 22.6 V 11.6 C 22.6 15.5 20 18.2 17.2 18.7 C 19.2 16.6 20.4 13.2 19.6 6 Z"
            fill="#B57C10"
          />
          {/* Cup top rim */}
          <Path
            d="M 7.8 4.4 H 24.2 C 24.7 4.4 25 4.8 25 5.4 V 6.6 C 25 7.2 24.7 7.6 24.2 7.6 H 7.8 C 7.3 7.6 7 7.2 7 6.6 V 5.4 C 7 4.8 7.3 4.4 7.8 4.4 Z"
            fill="#FFE882"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Warm white vertical specular highlight */}
          <Path
            d="M 11.2 9.4 C 11 12.2 11.6 14.5 12.9 16"
            fill="none"
            stroke="#FFFDF2"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </>
      );

    /* 2. Open storybook with terracotta-red cover & warm ivory curved pages */
    case 'book':
      return (
        <>
          {/* Outer terracotta-red hardcover */}
          <Path
            d="M 3.4 9.5 C 3.4 8.7 4 8.2 4.8 8.2 H 27.2 C 28 8.2 28.6 8.7 28.6 9.5 V 25.4 C 28.6 26.2 28 26.8 27.2 26.8 H 18.2 C 17 26.8 16.4 27.6 16 27.6 C 15.6 27.6 15 26.8 13.8 26.8 H 4.8 C 4 26.8 3.4 26.2 3.4 25.4 Z"
            fill="#C94B3A"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 16 24.6 H 27.8 V 26 H 17.8 L 16 26.8 Z" fill="#9B3124" />
          {/* Left curved ivory page */}
          <Path
            d="M 5.4 6.6 C 9.2 5.9 13.2 6.8 16 9.1 V 24.2 C 13.1 22.3 9.2 21.8 5.4 22.6 Z"
            fill="#FFFDF5"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {/* Right curved ivory page */}
          <Path
            d="M 26.6 6.6 C 22.8 5.9 18.8 6.8 16 9.1 V 24.2 C 18.9 22.3 22.8 21.8 26.6 22.6 Z"
            fill="#F4EBD7"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {/* Spine crease shadow */}
          <Path d="M 14.3 8.4 L 16 9.3 V 24 L 14.3 23.1 Z" fill="#DFD1B8" />
          <Path d="M 16 9.3 L 17.8 8.4 V 23.1 L 16 24 Z" fill="#D5C4A6" />
          {/* Crisp ink text lines on pages */}
          <Path
            d="M 7.8 10.6 Q 10.6 10.2 13.2 11.1 M 7.8 14.2 Q 10.6 13.8 13.2 14.7 M 7.8 17.8 Q 10.4 17.5 12.6 18.2"
            fill="none"
            stroke="#846D57"
            strokeWidth={1.25}
            strokeLinecap="round"
          />
          <Path
            d="M 18.8 11.1 Q 21.4 10.2 24.2 10.6 M 18.8 14.7 Q 21.4 13.8 24.2 14.2 M 19.2 18.2 Q 21.6 17.5 24.2 17.8"
            fill="none"
            stroke="#846D57"
            strokeWidth={1.25}
            strokeLinecap="round"
          />
        </>
      );

    /* 3. Colorful crimson + sunny-gold + cream 3-point jester cap with golden bells */
    case 'jester':
      return (
        <>
          {/* Left crimson horn */}
          <Path
            d="M 13.4 20.6 C 11.4 15.2 8.2 12.4 5.4 14.6 C 4.5 11 7.6 7.4 12.5 9.6 C 14.4 10.5 15.4 12.8 15.6 15.4 Z"
            fill="#D83F3A"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path
            d="M 6.8 12.6 C 8.4 10.8 11.2 11.4 13.4 14.8"
            fill="none"
            stroke="#F47A74"
            strokeWidth={1.1}
            strokeLinecap="round"
          />
          {/* Right warm cream / gold-striped horn */}
          <Path
            d="M 18.6 20.6 C 20.6 15.2 23.8 12.4 26.6 14.6 C 27.5 11 24.4 7.4 19.5 9.6 C 17.6 10.5 16.6 12.8 16.4 15.4 Z"
            fill="#FBF3DE"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path
            d="M 20.6 10.6 C 22.8 10.1 25.4 11.4 26.1 13.8 C 24 12.6 21.5 13.8 19.6 17.6 Z"
            fill="#E7D8B7"
          />
          {/* Center tall sunny-gold horn */}
          <Path
            d="M 11.2 21.2 C 11.2 13.2 13.6 7.6 16.6 5.2 C 19.2 6.8 21.1 11.8 20.8 21.2 Z"
            fill="#F6C83E"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path
            d="M 16.8 6.4 C 18.8 8.4 20.2 13 20 20.5 H 16.4 C 17.4 15 17.5 10.4 16.8 6.4 Z"
            fill="#D99B19"
          />
          {/* Scalloped gold & crimson base cuff */}
          <Path
            d="M 7.8 21 C 12.4 19.4 19.6 19.4 24.2 21 L 23.4 25.8 C 19.4 24.4 12.6 24.4 8.6 25.8 Z"
            fill="#F5C73D"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path
            d="M 10 22.6 L 13 21.3 L 16 22.8 L 19 21.3 L 22 22.6"
            fill="none"
            stroke="#C93B36"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* 3 Golden jester bells */}
          <Path
            d="M 5.4 13.4 A 2.1 2.1 0 1 0 5.41 13.4 Z"
            fill="#FFE066"
            stroke={INK}
            strokeWidth={1.4}
          />
          <Path
            d="M 26.6 13.4 A 2.1 2.1 0 1 0 26.61 13.4 Z"
            fill="#FFE066"
            stroke={INK}
            strokeWidth={1.4}
          />
          <Path
            d="M 16.8 3.6 A 2.2 2.2 0 1 0 16.81 3.6 Z"
            fill="#FFE066"
            stroke={INK}
            strokeWidth={1.4}
          />
        </>
      );

    /* 4. Warm brushed pewter-silver 8-tooth cogwheel */
    case 'gear':
      return (
        <>
          {/* Symmetrical 8-tooth brushed pewter silhouette */}
          <Path
            d={GEAR_PATH}
            fill="#CFC9BF"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Shaded lower-right metallic bevel crescent */}
          <Path
            d="M 22.8 9.4 A 9.2 9.2 0 0 1 9.4 22.8 C 14.8 24.4 24.4 14.8 22.8 9.4 Z"
            fill="#A7A096"
            fillOpacity={0.65}
          />
          {/* Inner machined ring + specular highlight + hub hole */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={16} r={7.9} fill="#BEB7AC" stroke="#968F85" strokeWidth={1.1} />
              <Circle cx={15.6} cy={15.5} r={7.1} fill="none" stroke="#EFECE6" strokeWidth={1.1} strokeOpacity={0.78} />
              <Circle cx={16} cy={16} r={4.2} fill="#F2ECE0" stroke={INK} strokeWidth={1.65} />
              <Circle cx={16} cy={16} r={2.3} fill="#8C847B" fillOpacity={0.28} />
            </>
          ) : (
            <Path
              d="M 16 11.8 A 4.2 4.2 0 1 0 16.01 11.8 Z"
              fill="#F2ECE0"
              stroke={INK}
              strokeWidth={1.65}
            />
          )}
        </>
      );

    /* 5. Layered terracotta-orange outer flame + sunny-yellow inner flame over crossed warm-brown logs */
    case 'campfire':
      return (
        <>
          {/* Crossed warm-brown logs */}
          <Path
            d="M 5.4 26.4 L 25.2 21.2 C 26.3 20.9 27.3 21.7 27.5 22.8 C 27.7 23.8 27 24.8 26 25.1 L 6.4 29.4 C 5.3 29.6 4.3 28.9 4.2 27.8 C 4.1 27 4.6 26.6 5.4 26.4 Z"
            fill="#7D4C27"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path
            d="M 6.8 21.2 L 26.6 26.4 C 27.6 26.7 28.1 27.7 27.8 28.6 C 27.5 29.5 26.4 29.9 25.4 29.6 L 5.8 25 C 4.7 24.7 4.2 23.6 4.6 22.6 C 4.9 21.6 5.8 21 6.8 21.2 Z"
            fill="#A66B3C"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Pale cut log end */}
          {HAS_CIRCLE && (
            <Circle cx={26.2} cy={27.9} r={1.45} fill="#E4C69C" stroke={INK} strokeWidth={1.1} />
          )}
          {/* Outer terracotta-orange layered flame */}
          <Path
            d="M 16.2 3.2 C 18.8 7.4 24.4 10.8 23.8 17.6 C 23.4 21.8 20.1 24.5 16 24.5 C 11.4 24.5 8.1 21.6 8.1 17.2 C 8.1 13.6 10.2 10.8 11.4 9.5 C 11.6 11.2 12.2 12.1 12.8 12.4 C 12.6 8.8 14.3 5.5 16.2 3.2 Z"
            fill="#E8622A"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Mid amber-orange flame body */}
          <Path
            d="M 16.2 7.2 C 18.2 10.4 21.4 13.2 21 17.8 C 20.7 21.2 18.6 23.2 16 23.2 C 13.1 23.2 10.9 21 11 17.6 C 11.1 14.9 12.7 13.2 13.5 12.4 C 13.7 13.8 14.3 14.4 14.7 14.6 C 14.6 11.8 15.2 9.4 16.2 7.2 Z"
            fill="#F59432"
          />
          {/* Sunny-yellow inner flame core */}
          <Path
            d="M 16.1 12.5 C 17.8 15 19.2 17.1 19 19.8 C 18.8 22 17.5 23.2 16 23.2 C 14.2 23.2 13 21.8 13.1 19.6 C 13.2 17.2 14.8 14.7 16.1 12.5 Z"
            fill="#FFE26A"
          />
          <Path
            d="M 16 17.2 C 17 18.7 17.4 19.9 17.2 21.2 C 17 22.1 16.5 22.6 16 22.6 C 15.3 22.6 14.8 21.9 14.9 20.9 C 15 19.5 15.5 18.4 16 17.2 Z"
            fill="#FFF7C8"
          />
        </>
      );

    /* 6. Glossy 2-tone gold medallion coin with raised inner rim & diagonal highlight */
    case 'coin':
      return (
        <>
          <Path
            d="M 16 3.5 A 12.5 12.5 0 1 0 16.01 3.5 Z"
            fill="#F4C338"
            stroke={INK}
            strokeWidth={1.75}
          />
          {/* Shaded right rim crescent */}
          <Path
            d="M 22.2 5.4 A 11.8 11.8 0 0 1 16 27.8 C 21.8 26.8 26 21.8 26 16 C 26 11.6 24.6 7.8 22.2 5.4 Z"
            fill="#D49518"
          />
          {/* Recessed inner face */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16} cy={16} r={8.6} fill="#FFE066" stroke="#B97D10" strokeWidth={1.4} />
              <Circle cx={16} cy={16} r={7.3} fill="none" stroke="#FFF4B5" strokeWidth={0.9} strokeOpacity={0.75} />
            </>
          ) : (
            <Path d="M 16 7.4 A 8.6 8.6 0 1 0 16.01 7.4 Z" fill="#FFE066" stroke="#B97D10" strokeWidth={1.4} />
          )}
          {/* Diagonal glossy white shine band */}
          <Path d="M 10.6 12.2 L 15.2 7.8 L 18.2 8.2 L 10.8 15.4 Z" fill="#FFFDF0" fillOpacity={0.78} />
          {/* Raised center coin emblem */}
          <Path
            d="M 16 11.4 L 17.5 14.4 L 20.5 16 L 17.5 17.6 L 16 20.6 L 14.5 17.6 L 11.5 16 L 14.5 14.4 Z"
            fill="#F2B828"
            stroke="#A86E0D"
            strokeWidth={1.05}
            strokeLinejoin="round"
          />
        </>
      );

    /* 7. Little stack of 3 glossy golden coins */
    case 'coin-stack':
      return (
        <>
          {/* Bottom coin */}
          <Path
            d="M 5.6 21.2 V 24.4 C 5.6 26.6 10.3 28.4 16 28.4 C 21.7 28.4 26.4 26.6 26.4 24.4 V 21.2 Z"
            fill="#D89818"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {HAS_ELLIPSE && (
            <Ellipse cx={16} cy={21.2} rx={10.4} ry={4} fill="#F5C63D" stroke={INK} strokeWidth={1.55} />
          )}
          {/* Middle coin (slightly offset right) */}
          <Path
            d="M 6.8 15.8 V 19 C 6.8 21.2 11.3 23 16.8 23 C 22.3 23 26.8 21.2 26.8 19 V 15.8 Z"
            fill="#E3A41F"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {HAS_ELLIPSE && (
            <Ellipse cx={16.8} cy={15.8} rx={10} ry={3.9} fill="#F8D04E" stroke={INK} strokeWidth={1.55} />
          )}
          {/* Top coin (slightly offset left for charming hand-stacked feel) */}
          <Path
            d="M 5.4 10.4 V 13.6 C 5.4 15.8 9.9 17.6 15.4 17.6 C 20.9 17.6 25.4 15.8 25.4 13.6 V 10.4 Z"
            fill="#E6A922"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={15.4} cy={10.4} rx={10} ry={4.1} fill="#FFE26B" stroke={INK} strokeWidth={1.6} />
              <Ellipse cx={15.4} cy={10.4} rx={6.8} ry={2.4} fill="none" stroke="#C88B14" strokeWidth={1.1} />
            </>
          ) : (
            <Path d="M 5.4 10.4 C 5.4 8 25.4 8 25.4 10.4 C 25.4 12.8 5.4 12.8 5.4 10.4 Z" fill="#FFE26B" stroke={INK} strokeWidth={1.6} />
          )}
          {/* Top specular shine */}
          <Path d="M 9.6 9.3 Q 12.4 7.9 15.4 8.3" fill="none" stroke="#FFFDF0" strokeWidth={1.4} strokeLinecap="round" />
        </>
      );

    /* 8. Plump faceted 5-point golden star */
    case 'star':
      return (
        <>
          <Path
            d="M 16 3.2 L 19.9 11 L 28.5 12.3 L 22.3 18.4 L 23.7 27 L 16 23 L 8.3 27 L 9.7 18.4 L 3.5 12.3 L 12.1 11 Z"
            fill="#FFE566"
            stroke="#5A3B12"
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Shaded right & lower-right cel facets */}
          <Path d="M 16 3.2 L 19.9 11 L 28.5 12.3 L 22.3 18.4 L 23.7 27 L 16 23 L 16 15.8 Z" fill="#E6A61C" />
          <Path d="M 16 15.8 L 22.3 18.4 L 23.7 27 L 16 23 Z" fill="#CD8B11" />
          {/* Re-stroke clean outline on top of facets */}
          <Path
            d="M 16 3.2 L 19.9 11 L 28.5 12.3 L 22.3 18.4 L 23.7 27 L 16 23 L 8.3 27 L 9.7 18.4 L 3.5 12.3 L 12.1 11 Z"
            fill="none"
            stroke="#5A3B12"
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Crisp warm-white top-left glint */}
          <Path
            d="M 13.2 11.4 L 15.2 6.8"
            fill="none"
            stroke="#FFFDF2"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </>
      );

    /* 9. Recessed kraft/taupe 5-point unlit star */
    case 'star-empty':
      return (
        <>
          <Path
            d="M 16 3.4 L 19.8 11.1 L 28.3 12.3 L 22.1 18.3 L 23.6 26.8 L 16 22.8 L 8.4 26.8 L 9.9 18.3 L 3.7 12.3 L 12.2 11.1 Z"
            fill="#A8947A"
            stroke="#6B5842"
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Recessed inner top shadow */}
          <Path
            d="M 16 5.2 L 19.1 11.6 L 26.2 12.6 L 21.1 17.5 L 22.3 24.4 L 16 21.1 L 16 15.6 Z"
            fill="#927E65"
          />
          <Path
            d="M 16 3.4 L 19.8 11.1 L 28.3 12.3 L 22.1 18.3 L 23.6 26.8 L 16 22.8 L 8.4 26.8 L 9.9 18.3 L 3.7 12.3 L 12.2 11.1 Z"
            fill="none"
            stroke="#6B5842"
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
        </>
      );

    /* 10. Cel-shaded silver crossed swords with golden crossguards & leather brown grips */
    case 'swords':
      return (
        <>
          {/* Back sword (bottom-right to top-left) */}
          <Path
            d="M 5.2 5.2 L 10.4 6.2 L 22.8 18.6 L 18.6 22.8 L 6.2 10.4 Z"
            fill="#E8EDF2"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 5.6 5.6 L 20.6 20.6 L 18.6 22.6 L 6.2 10.2 Z" fill="#AEB9C5" />
          {/* Back sword crossguard & brown leather grip */}
          <Path
            d="M 17.2 24.2 L 24.2 17.2 L 26.1 19.1 L 19.1 26.1 Z"
            fill="#F2C338"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 22.4 22.4 L 26.6 26.6"
            stroke={INK}
            strokeWidth={4.2}
            strokeLinecap="round"
          />
          <Path
            d="M 22.4 22.4 L 26.6 26.6"
            stroke="#8B5832"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          {HAS_CIRCLE && (
            <Circle cx={27.3} cy={27.3} r={1.85} fill="#FFE066" stroke={INK} strokeWidth={1.35} />
          )}

          {/* Front sword (bottom-left to top-right) */}
          <Path
            d="M 26.8 5.2 L 25.8 10.4 L 13.4 22.8 L 9.2 18.6 L 21.6 6.2 Z"
            fill="#F0F4F8"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path d="M 26.4 5.6 L 25.7 10.3 L 13.4 22.6 L 11.4 20.6 Z" fill="#B3BFC9" />
          {/* Front sword ridge highlight */}
          <Path d="M 24.8 7.2 L 13.8 18.2" stroke="#FFFFFF" strokeWidth={1.1} strokeLinecap="round" />
          {/* Front sword golden crossguard */}
          <Path
            d="M 7.8 17.2 L 14.8 24.2 L 12.9 26.1 L 5.9 19.1 Z"
            fill="#FFE066"
            stroke={INK}
            strokeWidth={1.45}
            strokeLinejoin="round"
          />
          <Path
            d="M 9.6 22.4 L 5.4 26.6"
            stroke={INK}
            strokeWidth={4.2}
            strokeLinecap="round"
          />
          <Path
            d="M 9.6 22.4 L 5.4 26.6"
            stroke="#8B5832"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          {HAS_CIRCLE && (
            <Circle cx={4.7} cy={27.3} r={1.85} fill="#FFE066" stroke={INK} strokeWidth={1.35} />
          )}
        </>
      );

    /* 11. Cute anime cel-shaded ivory skull with curved crimson-brown devil horns */
    case 'skull':
      return (
        <>
          {/* Curved crimson-brown devil horns */}
          <Path
            d="M 9.2 14.2 C 4.4 13.2 3.2 8.2 6.8 4.4 C 6.6 7.4 8.2 9.2 11.4 10.2 Z"
            fill="#C84638"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          <Path d="M 5.4 9.5 C 5.8 11.4 7.4 12.6 9.6 13.2" fill="none" stroke="#8E281F" strokeWidth={1.2} strokeLinecap="round" />
          <Path
            d="M 22.8 14.2 C 27.6 13.2 28.8 8.2 25.2 4.4 C 25.4 7.4 23.8 9.2 20.6 10.2 Z"
            fill="#B5382C"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Plump anime ivory skull cranium & jaw */}
          <Path
            d="M 16 7.4 C 10.4 7.4 7 11.2 7 16.4 C 7 19.6 8.5 21.8 10.5 23 V 26.4 C 10.5 27.3 11.3 28 12.2 28 H 19.8 C 20.7 28 21.5 27.3 21.5 26.4 V 23 C 23.5 21.8 25 19.6 25 16.4 C 25 11.2 21.6 7.4 16 7.4 Z"
            fill="#FCF8EE"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Soft lower-right cel shade */}
          <Path
            d="M 22.4 11.2 C 23.8 12.8 24.2 14.8 24.2 16.6 C 24.2 19.4 22.8 21.3 20.8 22.4 V 26.2 C 20.8 26.8 20.3 27.2 19.7 27.2 H 15.8 C 19.2 25.6 22.2 21.4 22.4 11.2 Z"
            fill="#E7DCC7"
          />
          {/* Dark eye sockets */}
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={12.1} cy={17.2} rx={2.5} ry={2.9} fill={INK} />
              <Ellipse cx={19.9} cy={17.2} rx={2.5} ry={2.9} fill={INK} />
            </>
          ) : (
            <>
              <Path d="M 12.1 14.3 A 2.5 2.9 0 1 0 12.11 14.3 Z" fill={INK} />
              <Path d="M 19.9 14.3 A 2.5 2.9 0 1 0 19.91 14.3 Z" fill={INK} />
            </>
          )}
          {/* Cute nose cavity */}
          <Path d="M 16 19.8 L 17.4 22.2 H 14.6 Z" fill={INK} />
          {/* Little jaw tooth lines */}
          <Path
            d="M 13.6 25.2 V 27.7 M 16 25.2 V 27.7 M 18.4 25.2 V 27.7"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinecap="round"
          />
        </>
      );

    /* 12. Warm wooden treasure chest with gold/iron bands & bright golden clasp */
    case 'chest':
      return (
        <>
          {/* Chest lower wooden box */}
          <Path
            d="M 4.4 15.6 H 27.6 V 26.2 C 27.6 27.2 26.8 28 25.8 28 H 6.2 C 5.2 28 4.4 27.2 4.4 26.2 Z"
            fill="#A66531"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 5.2 22.2 H 26.8 V 27.2 H 5.2 Z" fill="#894F22" />
          {/* Curved domed wooden lid */}
          <Path
            d="M 3.6 15.6 V 12.2 C 3.6 8.2 7.2 6.2 16 6.2 C 24.8 6.2 28.4 8.2 28.4 12.2 V 15.6 Z"
            fill="#C78042"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Lid top specular highlight */}
          <Path d="M 7.8 8.8 Q 16 7.4 24.2 8.8" fill="none" stroke="#EAB277" strokeWidth={1.4} strokeLinecap="round" />
          {/* Gold vertical ironbound straps */}
          <Path d="M 7.4 7.4 H 10.6 V 27.6 H 7.4 Z" fill="#E8B838" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 21.4 7.4 H 24.6 V 27.6 H 21.4 Z" fill="#D4A125" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          {/* Horizontal trim band */}
          <Path d="M 3.8 14.2 H 28.2 V 17 H 3.8 Z" fill="#F2C84B" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          {/* Bright golden center lock clasp */}
          <Path
            d="M 13.4 13.6 H 18.6 V 19.6 C 18.6 20.6 17.5 21.4 16 21.4 C 14.5 21.4 13.4 20.6 13.4 19.6 Z"
            fill="#FFE26B"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && <Circle cx={16} cy={17.2} r={1.25} fill={INK} />}
        </>
      );

    /* 13. Cel-shaded teal-and-silver ironbound vault chest */
    case 'vault-chest':
      return (
        <>
          {/* Lower teal vault body */}
          <Path
            d="M 4.4 15.4 H 27.6 V 26.2 C 27.6 27.2 26.8 28 25.8 28 H 6.2 C 5.2 28 4.4 27.2 4.4 26.2 Z"
            fill="#47968E"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 5.2 22 H 26.8 V 27.2 H 5.2 Z" fill="#32746E" />
          {/* Domed teal ironbound lid */}
          <Path
            d="M 3.6 15.4 V 11.8 C 3.6 8 7.2 6.2 16 6.2 C 24.8 6.2 28.4 8 28.4 11.8 V 15.4 Z"
            fill="#63B6AD"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          <Path d="M 7.8 8.8 Q 16 7.5 24.2 8.8" fill="none" stroke="#9EE0D8" strokeWidth={1.4} strokeLinecap="round" />
          {/* Brushed silver iron bands */}
          <Path d="M 7.2 7.3 H 10.6 V 27.6 H 7.2 Z" fill="#DCE4EA" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 21.4 7.3 H 24.8 V 27.6 H 21.4 Z" fill="#BAC6CE" stroke={INK} strokeWidth={1.35} strokeLinejoin="round" />
          <Path d="M 3.8 14 H 28.2 V 16.9 H 3.8 Z" fill="#CFD9E0" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          {/* Silver vault lock plate */}
          <Path
            d="M 13.1 13.4 H 18.9 V 19.8 C 18.9 20.8 17.6 21.6 16 21.6 C 14.4 21.6 13.1 20.8 13.1 19.8 Z"
            fill="#EFF4F7"
            stroke={INK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {HAS_CIRCLE && <Circle cx={16} cy={17.3} r={1.35} fill={INK} />}
        </>
      );

    /* 14. Plump cel-shaded ornate rescue key (supports gold | silver tone) */
    case 'key': {
      const isSilver = tone === 'silver';
      const lit = isSilver ? '#F2F5F8' : '#FFE36B';
      const mid = isSilver ? '#C7D1DA' : '#F2BC2E';
      const shade = isSilver ? '#97A5B2' : '#CC8E14';
      const hole = isSilver ? '#E5ECEF' : '#FBF6EA';
      return (
        <>
          {/* Angled ornate key body (bow top-right, bit bottom-left) */}
          <Path
            d="M 21.8 4.4 C 25.4 4.4 28.2 7.2 28.2 10.8 C 28.2 14.4 25.4 17.2 21.8 17.2 C 20.3 17.2 19 16.7 17.9 15.9 L 11.4 22.4 L 13.5 24.5 L 11.5 26.5 L 9.4 24.4 L 8.1 25.7 L 10.3 27.9 L 8.2 29.8 L 4.3 25.9 L 5.6 24.6 L 4.2 23.2 L 15.6 11.8 C 15.4 11.5 15.4 11.1 15.4 10.8 C 15.4 7.2 18.2 4.4 21.8 4.4 Z"
            fill={lit}
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Lower cel-shaded half along shaft & bow */}
          <Path
            d="M 25.5 7.2 C 27.2 8.7 27.6 11.5 26.4 13.8 C 25 16 22 17 19 15.6 L 10.2 24.4 L 8.2 23 L 18.6 12.6 C 21.2 14 25.4 12.4 25.5 7.2 Z"
            fill={mid}
          />
          <Path d="M 10.8 22.8 L 12.8 24.8 L 11.5 26 L 9.4 24 Z" fill={shade} />
          {/* Re-stroke clean outline */}
          <Path
            d="M 21.8 4.4 C 25.4 4.4 28.2 7.2 28.2 10.8 C 28.2 14.4 25.4 17.2 21.8 17.2 C 20.3 17.2 19 16.7 17.9 15.9 L 11.4 22.4 L 13.5 24.5 L 11.5 26.5 L 9.4 24.4 L 8.1 25.7 L 10.3 27.9 L 8.2 29.8 L 4.3 25.9 L 5.6 24.6 L 4.2 23.2 L 15.6 11.8 C 15.4 11.5 15.4 11.1 15.4 10.8 C 15.4 7.2 18.2 4.4 21.8 4.4 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.65}
            strokeLinejoin="round"
          />
          {/* Key bow inner cutout */}
          {HAS_CIRCLE ? (
            <Circle cx={22} cy={10.6} r={2.5} fill={hole} stroke={INK} strokeWidth={1.45} />
          ) : (
            <Path d="M 22 8.1 A 2.5 2.5 0 1 0 22.01 8.1 Z" fill={hole} stroke={INK} strokeWidth={1.45} />
          )}
          {/* Glossy shine streak */}
          <Path d="M 16.6 14.6 L 8.4 22.8" stroke="#FFFFFF" strokeWidth={1.3} strokeLinecap="round" strokeOpacity={0.85} />
        </>
      );
    }

    /* 15. Adorable cel-shaded brown woodland owl mascot sticker */
    case 'owl':
      return (
        <>
          {/* Little gold clawed feet */}
          <Path
            d="M 11.4 27.6 H 14.2 M 17.8 27.6 H 20.6"
            stroke="#E5A222"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          {/* Plump owl body with ear tufts */}
          <Path
            d="M 8.2 6.8 L 11.8 8.6 C 14.4 7.7 17.6 7.7 20.2 8.6 L 23.8 6.8 L 23.2 11.6 C 25.2 14.1 26 17.4 25.2 21.2 C 24.4 25.2 21 27.5 16 27.5 C 11 27.5 7.6 25.2 6.8 21.2 C 6 17.4 6.8 14.1 8.8 11.6 Z"
            fill="#A67248"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Tucked wing contours */}
          <Path
            d="M 7.2 15.8 C 9.4 17 10.4 20.4 9.6 24.4 C 7.6 23.2 6.6 20.2 7.2 15.8 Z"
            fill="#7D502E"
            stroke={INK}
            strokeWidth={1.2}
          />
          <Path
            d="M 24.8 15.8 C 22.6 17 21.6 20.4 22.4 24.4 C 24.4 23.2 25.4 20.2 24.8 15.8 Z"
            fill="#7D502E"
            stroke={INK}
            strokeWidth={1.2}
          />
          {/* Cream speckled belly */}
          {HAS_ELLIPSE ? (
            <Ellipse cx={16} cy={22.2} rx={5.6} ry={4.6} fill="#F9EFE0" stroke="#C5A888" strokeWidth={0.9} />
          ) : (
            <Path d="M 10.6 22.2 C 10.6 17.8 21.4 17.8 21.4 22.2 C 21.4 26.6 10.6 26.6 10.6 22.2 Z" fill="#F9EFE0" />
          )}
          {/* Belly feather V-speckles */}
          <Path
            d="M 13.2 21.2 L 14 22 L 14.8 21.2 M 17.2 21.2 L 18 22 L 18.8 21.2 M 15.2 23.8 L 16 24.6 L 16.8 23.8"
            fill="none"
            stroke="#9B6F4A"
            strokeWidth={1.15}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Big warm facial discs + amber eyes */}
          {HAS_CIRCLE && (
            <>
              <Circle cx={12.4} cy={14.6} r={3.8} fill="#F8EEDB" stroke={INK} strokeWidth={1.25} />
              <Circle cx={19.6} cy={14.6} r={3.8} fill="#F8EEDB" stroke={INK} strokeWidth={1.25} />
              <Circle cx={12.6} cy={14.7} r={2.3} fill="#F5C33B" stroke={INK} strokeWidth={1.05} />
              <Circle cx={19.4} cy={14.7} r={2.3} fill="#F5C33B" stroke={INK} strokeWidth={1.05} />
              <Circle cx={12.6} cy={14.8} r={1.25} fill={INK} />
              <Circle cx={19.4} cy={14.8} r={1.25} fill={INK} />
              <Circle cx={11.9} cy={14} r={0.65} fill="#FFFFFF" />
              <Circle cx={18.7} cy={14} r={0.65} fill="#FFFFFF" />
            </>
          )}
          {/* Cute golden beak */}
          <Path d="M 14.7 16.8 H 17.3 L 16 19.6 Z" fill="#F4B632" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
        </>
      );

    /* 16. Puffy cel-shaded sky-blue/cream ? paper badge */
    case 'question':
      return (
        <>
          {/* Plump rounded question mark upper hook */}
          <Path
            d="M 9.6 11.4 C 9.6 6.8 12.6 4 16.5 4 C 20.7 4 23.5 6.6 23.5 10.2 C 23.5 13.4 21.4 15.1 19.4 16.4 C 18.4 17 18.2 17.7 18.2 19.2 C 18.2 20.1 17.4 20.8 16.2 20.8 C 14.9 20.8 14 20.1 14 19 C 14 16.1 15 14.6 17.1 13.3 C 18.4 12.5 19.1 11.6 19.1 10.3 C 19.1 8.8 17.9 7.8 16.3 7.8 C 14.7 7.8 13.8 8.9 13.6 10.6 C 13.5 11.8 12.6 12.5 11.4 12.5 C 10.3 12.5 9.6 12 9.6 11.4 Z"
            fill="#78B8E6"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Right cel shade on hook */}
          <Path
            d="M 20.8 6.4 C 22.2 7.5 22.8 9 22.7 10.4 C 22.6 12.8 20.8 14.4 19 15.6 C 17.9 16.3 17.5 17.2 17.4 19.6 H 16.3 C 16.5 17.1 17 15.6 18.5 14.6 C 20.2 13.4 21.1 11.9 21 9.8 C 20.9 8.5 20.5 7.4 20.8 6.4 Z"
            fill="#4B8DC2"
          />
          {/* Top-left crisp light sky catchlight */}
          <Path d="M 11.6 9.8 C 12.1 7.2 14.1 5.8 16.4 5.8" fill="none" stroke="#E4F4FF" strokeWidth={1.45} strokeLinecap="round" />
          {/* Plump dot */}
          {HAS_CIRCLE ? (
            <>
              <Circle cx={16.1} cy={25.5} r={2.8} fill="#78B8E6" stroke={INK} strokeWidth={1.7} />
              <Circle cx={15.3} cy={24.6} r={0.85} fill="#E4F4FF" />
            </>
          ) : (
            <Path d="M 16.1 22.7 A 2.8 2.8 0 1 0 16.11 22.7 Z" fill="#78B8E6" stroke={INK} strokeWidth={1.7} />
          )}
        </>
      );

    /* 17. Crisp navy-charcoal & ivory bullseye target with angled feathered dart arrow */
    case 'target':
      return (
        <>
          {HAS_CIRCLE ? (
            <>
              <Circle cx={14.8} cy={17.2} r={11.4} fill="#2B3E52" stroke={INK} strokeWidth={1.65} />
              <Circle cx={14.8} cy={17.2} r={8.2} fill="#FBF6EA" stroke={INK} strokeWidth={1.35} />
              <Circle cx={14.8} cy={17.2} r={5.1} fill="#2B3E52" stroke={INK} strokeWidth={1.2} />
              <Circle cx={14.8} cy={17.2} r={2.2} fill="#FBF6EA" />
            </>
          ) : (
            <Path d="M 14.8 5.8 A 11.4 11.4 0 1 0 14.81 5.8 Z" fill="#2B3E52" stroke={INK} strokeWidth={1.65} />
          )}
          {/* Feathered dart arrow flying into center */}
          <Path
            d="M 22.2 6.8 L 26.8 4.4 L 25.8 8.6 L 28.8 9.6 L 24.4 12 L 21.8 9.4 Z"
            fill="#D96B2B"
            stroke={INK}
            strokeWidth={1.35}
            strokeLinejoin="round"
          />
          <Path d="M 25.2 6.4 L 26.8 4.8 L 25.8 8.2 Z" fill="#F4C744" />
          <Path
            d="M 24.6 7.4 L 15.4 16.6"
            stroke={INK}
            strokeWidth={2.9}
            strokeLinecap="round"
          />
          <Path
            d="M 24.6 7.4 L 15.4 16.6"
            stroke="#E2E8EE"
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          {HAS_CIRCLE && <Circle cx={14.8} cy={17.2} r={1.35} fill={INK} />}
        </>
      );

    /* 18. Warm sepia-inked beamed eighth-note pair */
    case 'music-note':
      return (
        <>
          {/* Stems + angled top beam */}
          <Path
            d="M 11.6 22.2 V 8.2 L 25.2 5.4 V 19.6"
            fill="none"
            stroke={INK}
            strokeWidth={3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M 11.6 8.2 L 25.2 5.4 L 25.2 9.2 L 11.6 12 Z"
            fill="#5C412F"
            stroke={INK}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {/* Glossy note heads */}
          {HAS_ELLIPSE ? (
            <>
              <Ellipse cx={8.8} cy={23.2} rx={4.2} ry={3.2} fill="#5C412F" stroke={INK} strokeWidth={1.6} transform="rotate(-16 8.8 23.2)" />
              <Ellipse cx={22.4} cy={20.6} rx={4.2} ry={3.2} fill="#5C412F" stroke={INK} strokeWidth={1.6} transform="rotate(-16 22.4 20.6)" />
              <Ellipse cx={7.8} cy={22.2} rx={1.3} ry={0.75} fill="#C6A68A" transform="rotate(-16 7.8 22.2)" />
              <Ellipse cx={21.4} cy={19.6} rx={1.3} ry={0.75} fill="#C6A68A" transform="rotate(-16 21.4 19.6)" />
            </>
          ) : (
            <>
              <Path d="M 8.8 20 A 4 3 0 1 0 8.81 20 Z" fill="#5C412F" stroke={INK} strokeWidth={1.6} />
              <Path d="M 22.4 17.4 A 4 3 0 1 0 22.41 17.4 Z" fill="#5C412F" stroke={INK} strokeWidth={1.6} />
            </>
          )}
        </>
      );

    /* 19. Plump cel-shaded crimson paper heart with white top-left highlight */
    case 'heart':
      return (
        <>
          <Path
            d="M 16 27.6 C 14.8 26.8 4.4 20 4.4 12.2 C 4.4 7.8 7.7 4.8 11.4 4.8 C 13.7 4.8 15.2 6.1 16 7.6 C 16.8 6.1 18.3 4.8 20.6 4.8 C 24.3 4.8 27.6 7.8 27.6 12.2 C 27.6 20 17.2 26.8 16 27.6 Z"
            fill="#E54D46"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Lower-right deeper crimson cel shade */}
          <Path
            d="M 24.6 7.6 C 26.4 9.1 26.8 11.1 26.8 12.6 C 26.8 19.3 18.4 25.2 16 26.7 C 19.4 22.6 23.6 16.4 24.6 7.6 Z"
            fill="#BC2E29"
          />
          {/* Re-stroke outline */}
          <Path
            d="M 16 27.6 C 14.8 26.8 4.4 20 4.4 12.2 C 4.4 7.8 7.7 4.8 11.4 4.8 C 13.7 4.8 15.2 6.1 16 7.6 C 16.8 6.1 18.3 4.8 20.6 4.8 C 24.3 4.8 27.6 7.8 27.6 12.2 C 27.6 20 17.2 26.8 16 27.6 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Crisp white top-left highlight teardrop */}
          <Path
            d="M 8.6 10.8 C 8.6 8.8 10 7.7 11.6 7.7"
            fill="none"
            stroke="#FFF7F4"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      );

    /* 20. Warm parchment & bronze heraldic shield sticker */
    case 'shield':
      return (
        <>
          {/* Outer bronze rim */}
          <Path
            d="M 16 3.6 L 26.6 7.2 V 15.4 C 26.6 22 21.8 26.4 16 28.6 C 10.2 26.4 5.4 22 5.4 15.4 V 7.2 Z"
            fill="#CFA05E"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Right rim bronze shade */}
          <Path
            d="M 16 4.4 L 25.8 7.7 V 15.4 C 25.8 21.4 21.4 25.6 16 27.8 Z"
            fill="#A6763A"
          />
          {/* Warm cream parchment inner plate */}
          <Path
            d="M 16 6.8 L 23.4 9.3 V 15.2 C 23.4 20.1 19.9 23.4 16 25.2 C 12.1 23.4 8.6 20.1 8.6 15.2 V 9.3 Z"
            fill="#F6E9CE"
            stroke="#855B2B"
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
          {/* Subtle heraldic right half parchment tint */}
          <Path
            d="M 16 7.3 L 22.8 9.6 V 15.2 C 22.8 19.8 19.6 22.8 16 24.5 Z"
            fill="#E5D1AC"
          />
          {/* Diagonal warm-white paper sheen */}
          <Path d="M 10.6 11.4 L 15.4 8.4 L 15.4 11.4 L 10.6 14.4 Z" fill="#FFFDF6" fillOpacity={0.75} />
          {/* Re-stroke crisp outer ink */}
          <Path
            d="M 16 3.6 L 26.6 7.2 V 15.4 C 26.6 22 21.8 26.4 16 28.6 C 10.2 26.4 5.4 22 5.4 15.4 V 7.2 Z"
            fill="none"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
        </>
      );

    /* 21. Bold warm tan explorer fedora hat (Style Locker Hats tab) */
    case 'hat':
      return (
        <>
          {/* Wide curved brim */}
          <Path
            d="M 2.8 21.6 C 2.8 18.4 8.6 16.6 16 16.6 C 23.4 16.6 29.2 18.4 29.2 21.6 C 29.2 24.4 23.4 26.2 16 26.2 C 8.6 26.2 2.8 24.4 2.8 21.6 Z"
            fill="#E3A53A"
            stroke={INK}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <Path d="M 16 25.2 C 22.4 25.2 27.6 23.8 28.2 21.8 C 25.6 23.1 21 23.7 16 23.7 Z" fill="#C48422" />
          {/* Pinched fedora crown */}
          <Path
            d="M 8 20.6 L 9.8 10.2 C 10.2 7.6 12.4 6.8 14.1 7.9 C 15.2 8.7 16.8 8.7 17.9 7.9 C 19.6 6.8 21.8 7.6 22.2 10.2 L 24 20.6 C 20.2 22 11.8 22 8 20.6 Z"
            fill="#F6C452"
            stroke={INK}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <Path
            d="M 18.2 8.6 C 19.6 7.9 21.1 8.7 21.4 10.6 L 23 20.2 C 21 20.9 18.8 21.2 17 21.2 C 18.4 17 18.6 12.4 18.2 8.6 Z"
            fill="#D8982A"
          />
          {/* Warm brown ribbon band */}
          <Path
            d="M 8.6 17.4 C 12.6 18.8 19.4 18.8 23.4 17.4 L 23.8 20.4 C 19.8 21.8 12.2 21.8 8.2 20.4 Z"
            fill="#7D502D"
            stroke={INK}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Path d="M 11.1 10.8 L 10.2 15.6" stroke="#FFF4C8" strokeWidth={1.55} strokeLinecap="round" />
        </>
      );

    /* 22. Bold cel-shaded warm charcoal sunglasses (Style Locker Shades tab) */
    case 'shades':
      return (
        <>
          <Path d="M 2.4 13.8 H 29.6" stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
          <Path
            d="M 3.2 11.8 H 14.2 C 14.2 18.6 12.4 22.2 8.6 22.2 C 5 22.2 3.2 18.6 3.2 11.8 Z"
            fill="#665447"
            stroke={INK}
            strokeWidth={2.05}
            strokeLinejoin="round"
          />
          <Path
            d="M 17.8 11.8 H 28.8 C 28.8 18.6 27 22.2 23.4 22.2 C 19.6 22.2 17.8 18.6 17.8 11.8 Z"
            fill="#665447"
            stroke={INK}
            strokeWidth={2.05}
            strokeLinejoin="round"
          />
          <Path d="M 5.4 14 L 9.6 14 L 6.8 19.4 L 5 18.6 Z" fill="#FFF8E8" fillOpacity={0.82} />
          <Path d="M 20 14 L 24.2 14 L 21.4 19.4 L 19.6 18.6 Z" fill="#FFF8E8" fillOpacity={0.82} />
          <Path d="M 13.8 14.2 Q 16 12 18.2 14.2" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        </>
      );

    /* 23. Bold cozy striped scarf (Style Locker Neck tab) */
    case 'scarf':
      return (
        <>
          <Path
            d="M 17 14.4 H 24.8 L 26.2 26.6 H 18 Z"
            fill="#D4844A"
            stroke={INK}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          <Path d="M 17.7 20.2 H 25.4 L 25.7 23.1 H 17.9 Z" fill="#FBF2DF" />
          <Path
            d="M 19 26.8 V 29.2 M 21.8 26.8 V 29.2 M 24.6 26.8 V 29.2"
            stroke={INK}
            strokeWidth={1.75}
            strokeLinecap="round"
          />
          <Path
            d="M 5.8 10.4 C 5.8 7.2 10 5.4 16 5.4 C 22 5.4 26.2 7.2 26.2 10.4 V 15.6 C 26.2 18.4 21.8 19.8 16 19.8 C 10.2 19.8 5.8 18.4 5.8 15.6 Z"
            fill="#E59C62"
            stroke={INK}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <Path d="M 11 6.6 V 18.8 M 14.1 6.1 V 19" stroke="#FBF2DF" strokeWidth={1.85} strokeLinecap="round" />
          <Path d="M 9.6 10 Q 16 12.2 22.4 10" fill="none" stroke="#9B5A2D" strokeWidth={1.65} strokeLinecap="round" />
        </>
      );

    /* 24. Bold origami folded tunic/kimono jacket (Style Locker Outfits tab) */
    case 'tunic':
      return (
        <>
          <Path
            d="M 10.8 4.8 L 3.2 10 L 5.8 16.8 L 9.4 14.8 L 8.8 27.2 H 23.2 L 22.6 14.8 L 26.2 16.8 L 28.8 10 L 21.2 4.8 L 16 10.2 Z"
            fill="#EAD8BC"
            stroke={INK}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <Path d="M 16 10.2 L 21.2 4.8 L 27.9 10 L 25.6 15.8 L 21.9 13.8 L 22.4 26.3 H 16 Z" fill="#D5BC96" />
          <Path d="M 10.8 4.8 L 19 15.8 M 21.2 4.8 L 15.8 11.6" stroke={INK} strokeWidth={1.75} strokeLinecap="round" />
          <Path d="M 9 17.2 H 23 V 21.1 H 9 Z" fill="#8A5C38" stroke={INK} strokeWidth={1.65} strokeLinejoin="round" />
          {HAS_RECT ? (
            <Rect x={14.1} y={16.7} width={3.8} height={4.8} rx={1} fill="#B37D4F" stroke={INK} strokeWidth={1.4} />
          ) : (
            <Path d="M 14.1 16.7 H 17.9 V 21.5 H 14.1 Z" fill="#B37D4F" stroke={INK} strokeWidth={1.4} />
          )}
        </>
      );

    /* 25. Crisp cel-shaded duplicate-pages copy icon (Leaderboards Copy Build) */
    case 'copy':
      return (
        <>
          {/* Back paper sheet */}
          <Path
            d="M 10.8 4.4 H 23.2 L 26.8 8 V 22.2 C 26.8 23.2 26 24 25 24 H 10.8 C 9.8 24 9 23.2 9 22.2 V 6.2 C 9 5.2 9.8 4.4 10.8 4.4 Z"
            fill="#E5D5B8"
            stroke={INK}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          {/* Front cream cardstock sheet */}
          <Path
            d="M 6.8 8.6 H 19.2 L 22.8 12.2 V 26.2 C 22.8 27.2 22 28 21 28 H 6.8 C 5.8 28 5 27.2 5 26.2 V 10.4 C 5 9.4 5.8 8.6 6.8 8.6 Z"
            fill="#FBF5E8"
            stroke={INK}
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
          {/* Subtle right-side sheet shade + folded top-right dog-ear */}
          <Path d="M 18.8 12.2 H 22 V 27.2 H 18.8 Z" fill="#EFE4CE" />
          <Path
            d="M 18.8 8.6 L 22.8 12.6 H 18.8 Z"
            fill="#DFCFAF"
            stroke={INK}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          {/* Crisp ink lines on front copied page */}
          <Path
            d="M 8.6 15.4 H 18.6 M 8.6 19.4 H 18.6 M 8.6 23.4 H 15.2"
            stroke="#6E5742"
            strokeWidth={1.65}
            strokeLinecap="round"
          />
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
    stickerBorderPx ?? Math.max(1.5, Math.min(3.2, Number((safeSize * 0.095).toFixed(2))));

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
