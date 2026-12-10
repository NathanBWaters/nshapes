/**
 * Layered Cut-Paper Biome Scenery for AdventureMap.
 *
 * Renders rich matte, tactile cut-paper diorama terrain across all 5 campaign biomes:
 *   - 7 asymmetric sweeping rolling hills with multi-pass directional cast shadows,
 *     overhead sunlight gradients, and fine saddle-stitched dashed contour seams
 *   - Lush 2-tier scalloped bushes crowned with white & pink cut-paper daisies
 *   - Multi-tree cut-paper woodland clusters with center-folded sunlit/shaded facets
 *   - Woodgrain-textured crooked wooden trail signposts
 *   - Faceted 3D origami rocks/pebbles & plump multi-blade cut-paper grass tufts
 *
 * 100% static SVG layers (zero frame loops, zero runtime battery cost) with full
 * partial-mock guards for Jest test environments.
 */
import React, { memo, useEffect, useId } from 'react';
import { Image, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import { PAPER } from '@/utils/colors';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE } from '@/utils/motion';
import { NB3_ASSETS, NB3_METRICS } from '@/components/papercraft/nb3Assets';
import { PaperTextureLayer } from '@/utils/paperTextures';
import type { BiomeDef, BiomeId } from '../types';

export interface BiomeSceneryProps {
  biome: BiomeDef;
  width: number;
  height: number;
  /** False when AdventureMap is covered or inactive so gentle foliage sway pauses immediately. */
  isLive?: boolean;
}

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(G);
const HAS_GRADIENT = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
const HAS_CIRCLE = isSvgEl(Circle);
const HAS_ELLIPSE = isSvgEl(Ellipse);
const HAS_POLYGON = isSvgEl(Polygon);
const HAS_RECT = isSvgEl(Rect);
const HAS_LINE = isSvgEl(Line);

interface BiomeCraftPalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  hills: readonly [string, string, string, string, string, string, string];
  rim: string;
  stitch: string;
  shadow: string;
  tuftDark: string;
  tuftLight: string;
  rockLit: string;
  rockMid: string;
  rockShade: string;
}

const BIOME_PALETTES: Record<BiomeId, BiomeCraftPalette> = {
  meadow: {
    skyTop: '#E5ECC0',
    skyMid: '#CDE08F',
    skyBot: '#B4CE76',
    hills: ['#CEE18D', '#B8D477', '#A4C565', '#C2DA82', '#92B758', '#ABC96C', '#83AA4E'],
    rim: '#F4FBD8',
    stitch: '#EFF8D2',
    shadow: '#223310',
    tuftDark: '#436D32',
    tuftLight: '#75A557',
    rockLit: '#E0EEB8',
    rockMid: '#A2BD7B',
    rockShade: '#69864C',
  },
  woods: {
    skyTop: '#B5D1BC',
    skyMid: '#92B89D',
    skyBot: '#7AA386',
    hills: ['#98BD9F', '#7FA78A', '#6A9477', '#86AF92', '#5A8568', '#4A7559', '#3B644A'],
    rim: '#DCF0E1',
    stitch: '#D4EAD9',
    shadow: '#1B2A20',
    tuftDark: '#365D45',
    tuftLight: '#558466',
    rockLit: '#C1D4C6',
    rockMid: '#849E8C',
    rockShade: '#587161',
  },
  canyon: {
    skyTop: '#F1D4B4',
    skyMid: '#E3B88E',
    skyBot: '#D5A073',
    hills: ['#E7BD93', '#D89F6F', '#C98A5B', '#DDAB7D', '#BC7B4D', '#AA6A3F', '#945933'],
    rim: '#FAECD8',
    stitch: '#F7E7D2',
    shadow: '#42200E',
    tuftDark: '#874D28',
    tuftLight: '#B06F42',
    rockLit: '#F3D2B0',
    rockMid: '#CA8E5E',
    rockShade: '#965B34',
  },
  peaks: {
    skyTop: '#D3E5F5',
    skyMid: '#B5D0E9',
    skyBot: '#9CC0DF',
    hills: ['#C1D9EE', '#A5C4E0', '#8FB2D3', '#AECAE4', '#7DA2C6', '#6990B7', '#567DA5'],
    rim: '#EEF7FF',
    stitch: '#E6F2FC',
    shadow: '#182A3F',
    tuftDark: '#517494',
    tuftLight: '#7A9EC0',
    rockLit: '#E8F3FD',
    rockMid: '#A6C0D8',
    rockShade: '#6E8BA7',
  },
  summit: {
    skyTop: '#D2C8EB',
    skyMid: '#B6A8DC',
    skyBot: '#A191CF',
    hills: ['#C1B5E2', '#A899CF', '#9483C0', '#B2A3D7', '#8371B2', '#6F5DA0', '#5D4C8D'],
    rim: '#EFEAFB',
    stitch: '#E8E1FA',
    shadow: '#21163F',
    tuftDark: '#564785',
    tuftLight: '#7A69AD',
    rockLit: '#E4DDF6',
    rockMid: '#A698CE',
    rockShade: '#70609E',
  },
};

/** Deterministic alternating left/right hillside prop rhythm [xFraction, scale, propVariantIndex].
 * Strictly hugs outer hillside margins (`<= 0.12` or `>= 0.87`) so NO prop ever collides with road nodes,
 * chests, or WIN KEY tags! Scaled proportionally across the biome band height. */
const PROP_PATTERN: readonly [number, number, number][] = [
  [0.07, 1.38, 0], // Foreground corner scalloped bush (wraps to bottom-left above dock!)
  [0.89, 1.36, 3], // Multi-tree woodland grove (right)
  [0.08, 1.40, 0], // Scalloped bush (left)
  [0.91, 1.32, 0], // Scalloped bush (right)
  [0.09, 1.30, 4], // Pink & white wildflowers (left)
  [0.89, 1.34, 4], // Pink & white wildflowers (right)
  [0.06, 1.14, 3], // Soft upper-left woodland trees below Tabby portrait (zero signpost collision!)
  [0.88, 1.34, 3], // Upper-right woodland tree grove (matches Ref 11!)
  [0.07, 1.34, 0], // Scalloped 3-tier bush left of Stage 5 (matches Ref 11!)
  [0.89, 1.28, 4], // Wildflower meadow cluster right of Stage 4 (matches Ref 11!)
  [0.08, 1.32, 1], // Crooked woodgrain trail signpost mid-left Stage 3–4 flank (matches Ref 11!)
  [0.92, 1.32, 0], // Scalloped 3-tier bush right of Stage 3 (matches Ref 11!)
  [0.10, 1.54, 2], // Large lower-left hero daisy bush Stage 2–3 flank (matches Ref 11!)
  [0.89, 1.36, 4], // Coral/white wildflower cluster lower-right Stage 1–2 flank (matches Ref 11!)
  [0.08, 1.40, 0], // Lower-left scalloped bush beside Stage 1 (matches Ref 11!)
];

/** Deterministic hillside accent rhythm [xFraction, kind, scale] tiled proportionally to height. */
const ACCENT_PATTERN: readonly [number, 'tuft' | 'rock', number][] = [
  [0.24, 'tuft', 1.02],
  [0.74, 'rock', 0.96],
  [0.22, 'rock', 1.12],
  [0.72, 'tuft', 1.05],
  [0.27, 'tuft', 0.96],
  [0.64, 'rock', 0.98],
  [0.21, 'rock', 1.16],
  [0.77, 'tuft', 1.08],
  [0.26, 'rock', 1.05],
  [0.71, 'tuft', 1.0],
  [0.29, 'rock', 0.88],
  [0.68, 'tuft', 0.96],
];

/** Crisp multi-petal cut-paper daisy (white or blush pink) with sunlit yellow center & soft paper shadow. */
function renderPaperFlower(
  cx: number,
  cy: number,
  r: number,
  ink: string,
  petalFill: string = '#FFFFFF',
  petalStroke = '#D7C8AE',
  petalCount = 7
): React.ReactNode {
  if (!HAS_CIRCLE) return null;
  const angles = Array.from({ length: petalCount }, (_, i) => (i * 360) / petalCount);
  return (
    <G>
      <Circle cx={cx + 0.9} cy={cy + 2.4} r={r * 1.48} fill={ink} fillOpacity={0.22} />
      {angles.map(deg => {
        const rad = (deg * Math.PI) / 180;
        const px = cx + Math.cos(rad) * r * 0.95;
        const py = cy + Math.sin(rad) * r * 0.95;
        return HAS_ELLIPSE ? (
          <Ellipse
            key={deg}
            cx={px}
            cy={py}
            rx={r * 0.64}
            ry={r * 0.44}
            fill={petalFill}
            stroke={petalStroke}
            strokeOpacity={0.48}
            strokeWidth={0.5}
            transform={`rotate(${deg} ${px} ${py})`}
          />
        ) : (
          <Circle
            key={deg}
            cx={px}
            cy={py}
            r={r * 0.54}
            fill={petalFill}
            stroke={petalStroke}
            strokeOpacity={0.48}
            strokeWidth={0.5}
          />
        );
      })}
      <Circle cx={cx + 0.4} cy={cy + 0.7} r={r * 0.56} fill={ink} fillOpacity={0.16} />
      <Circle cx={cx} cy={cy} r={r * 0.55} fill={PAPER.gold} stroke="#B68014" strokeOpacity={0.62} strokeWidth={0.55} />
      <Circle cx={cx - r * 0.14} cy={cy - r * 0.14} r={r * 0.21} fill="#FFFAD2" />
    </G>
  );
}

/**
 * Multi-tier matte cut-paper bush with protruding paper leaf blades, sunlit top
 * cut-edge catchlights, and directional inter-layer cast shadows.
 */
function renderLayeredBush(
  ink: string,
  backFill: string,
  frontFill: string,
  leafFill: string,
  midFill?: string
): React.ReactNode {
  const middleShade = midFill ?? frontFill;
  return (
    <G>
      {HAS_ELLIPSE && (
        <>
          <Ellipse cx={29} cy={49.8} rx={26} ry={6} fill={ink} fillOpacity={0.18} />
          <Ellipse cx={29} cy={48.2} rx={22} ry={4.6} fill={ink} fillOpacity={0.28} />
        </>
      )}
      {/* Protruding cut-paper leaf blades tucked behind bush flanks */}
      {HAS_POLYGON && (
        <>
          <Polygon points="5,46 -1,35 10,41 3,28 14,37 12,46" fill={backFill} />
          <Polygon points="52,46 58,34 48,40 55,27 44,36 46,46" fill={backFill} />
        </>
      )}
      {/* Back deep moss scalloped cardstock sheet */}
      <Path
        d="M 3 47 C 2 31, 11 21, 19.5 24 C 23 11, 39 11, 42 24 C 51 22, 56 33, 53 47 Z"
        fill={backFill}
      />
      {/* Sunlit cut-paper top edge catchlight on back sheet */}
      <Path
        d="M 5 34 C 7 25, 13 21.5, 19.5 24 C 23 12, 37.5 11.5, 41.5 23.5"
        fill="none"
        stroke={leafFill}
        strokeOpacity={0.55}
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      {/* Shadow thrown by middle sheet onto back sheet */}
      <Path
        d="M 8 47 C 7 35, 15 27, 23 30 C 26 20, 39 20, 42 30 C 48 29, 52 38, 49 47 Z"
        fill={ink}
        fillOpacity={0.25}
        transform="translate(0, -2.4)"
      />
      {/* Middle warm olive scalloped cardstock sheet */}
      <Path
        d="M 8 47 C 7 35, 15 27, 23 30 C 26 20, 39 20, 42 30 C 48 29, 52 38, 49 47 Z"
        fill={middleShade}
      />
      <Path
        d="M 10 38 C 12 30, 17 28, 23 30 C 26 21, 38 21, 41.5 29.5"
        fill="none"
        stroke={leafFill}
        strokeOpacity={0.62}
        strokeWidth={1.05}
        strokeLinecap="round"
      />
      {/* Shadow thrown by sunlit front sheet onto middle sheet */}
      <Path
        d="M 13 47 C 13 39, 19 34, 25 36 C 28 29, 38 29, 40 36 C 45 36, 47 41, 45 47 Z"
        fill={ink}
        fillOpacity={0.22}
        transform="translate(0, -2)"
      />
      {/* Sunlit front spring-green scalloped cut-paper sheet */}
      <Path
        d="M 13 47 C 13 39, 19 34, 25 36 C 28 29, 38 29, 40 36 C 45 36, 47 41, 45 47 Z"
        fill={frontFill}
      />
      <Path
        d="M 15 41 C 17 36, 21 35, 25 36 C 28 30, 37 30, 39.5 35.5"
        fill="none"
        stroke="#E4F2C8"
        strokeOpacity={0.55}
        strokeWidth={0.95}
        strokeLinecap="round"
      />
      {/* Soft sunlit cut-paper leaf highlights */}
      {HAS_ELLIPSE && (
        <>
          <Ellipse cx={18} cy={35} rx={3.8} ry={1.7} fill={leafFill} fillOpacity={0.88} transform="rotate(-28 18 35)" />
          <Ellipse cx={29} cy={26} rx={3.6} ry={1.6} fill={leafFill} fillOpacity={0.86} transform="rotate(-12 29 26)" />
          <Ellipse cx={39} cy={34} rx={3.3} ry={1.5} fill={leafFill} fillOpacity={0.84} transform="rotate(24 39 34)" />
          <Ellipse cx={43} cy={41} rx={2.7} ry={1.3} fill={leafFill} fillOpacity={0.8} transform="rotate(-18 43 41)" />
        </>
      )}
    </G>
  );
}

/** Hand-crafted layered cut-paper prop rendered inside a 60×60 local coordinate frame. */
function renderBiomeProp(biomeId: BiomeId, variant: number, ink: string): React.ReactNode {
  switch (biomeId) {
    case 'meadow': {
      if (variant === 0) {
        return renderLayeredBush(ink, '#3A6638', '#6B9B54', '#9BC574', '#508046');
      }
      if (variant === 1) {
        // Woodgrain-textured crooked wooden trail signpost (matches t1_out_02 mid-left!)
        return (
          <G>
            {HAS_ELLIPSE && (
              <Ellipse cx={29} cy={51.5} rx={16} ry={4.4} fill={ink} fillOpacity={0.26} />
            )}
            {/* Wooden upright post with sunlit left / shaded right cut-paper faces */}
            {HAS_RECT && (
              <>
                <Rect x={25.5} y={13} width={7.5} height={37} rx={1.8} fill="#93653C" stroke="#6A4524" strokeOpacity={0.42} strokeWidth={0.85} />
                <Rect x={29.5} y={13.5} width={3.3} height={36} rx={1} fill="#764D2A" />
              </>
            )}
            {/* Sign plank cast shadow onto post */}
            {HAS_POLYGON && (
              <>
                <Polygon
                  points="8,21 41,17 51,23.5 41,31 9,33"
                  fill={ink}
                  fillOpacity={0.25}
                  transform="translate(1.8, 3.4)"
                />
                {/* Crooked weathered arrow-plank */}
                <Polygon
                  points="8,21 41,17 51,23.5 41,31 9,33"
                  fill="#B88756"
                  stroke="#6F4927"
                  strokeOpacity={0.44}
                  strokeWidth={0.9}
                  strokeLinejoin="round"
                />
                {/* Lower shaded wood plank bevel */}
                <Polygon points="9,28.5 41,26.8 50,23.5 41,31 9,33" fill="#986A3E" />
              </>
            )}
            {/* Subtle carved woodgrain highlights & nail pins */}
            {HAS_LINE && (
              <>
                <Line x1={12} y1={23.5} x2={37} y2={20.8} stroke="#E9C9A0" strokeOpacity={0.72} strokeWidth={1.3} strokeLinecap="round" />
                <Line x1={14} y1={27} x2={38} y2={25} stroke="#784F2B" strokeOpacity={0.46} strokeWidth={1.05} strokeLinecap="round" />
                <Line x1={13} y1={30} x2={33} y2={28.5} stroke="#633F20" strokeOpacity={0.42} strokeWidth={0.95} strokeLinecap="round" />
              </>
            )}
            {HAS_CIRCLE && (
              <>
                <Circle cx={28.2} cy={22.8} r={1.15} fill="#5C3B1E" />
                <Circle cx={28.6} cy={27.8} r={1.15} fill="#5C3B1E" />
              </>
            )}
            {/* Plump cut-paper grass tuft hugging base of signpost */}
            {HAS_POLYGON && (
              <>
                <Polygon points="16,51 13,41 21,49 23,39 27,50 32,40 35,49 41,41 40,51" fill="#4B763D" />
                <Polygon points="20,51 24,42 29,51 34,43 37,51" fill="#6F9D58" />
              </>
            )}
          </G>
        );
      }
      if (variant === 2) {
        // Hero scalloped 3D meadow bush crowned with lush layered white & blush-pink paper daisies (matches t1_out_02 lower-left!)
        return (
          <G>
            {renderLayeredBush(ink, '#386435', '#64934E', '#97C170', '#4C7C43')}
            {/* Rising flower stems + broad cut-paper sage leaves */}
            <Path
              d="M 24 45 Q 23 34 25 23 M 37 45 Q 39 38 41 31 M 14 45 Q 12 39 11 33"
              fill="none"
              stroke="#3F6B36"
              strokeWidth={2.1}
              strokeLinecap="round"
            />
            {HAS_ELLIPSE && (
              <>
                <Ellipse cx={20} cy={36} rx={4.6} ry={2.1} fill="#6F9F55" transform="rotate(-32 20 36)" />
                <Ellipse cx={30} cy={35} rx={4.2} ry={1.9} fill="#81AF62" transform="rotate(26 30 35)" />
                <Ellipse cx={43} cy={39} rx={3.8} ry={1.7} fill="#6D9B52" transform="rotate(-22 43 39)" />
              </>
            )}
            {renderPaperFlower(25, 20, 7.2, ink, '#FFFFFF', '#D5C6AB', 8)}
            {renderPaperFlower(41, 29, 5.2, ink, '#FFFFFF', '#D5C6AB', 7)}
            {renderPaperFlower(11, 31, 4.0, ink, '#F6ACA0', '#D07E72', 6)}
            {HAS_CIRCLE && (
              <Circle cx={17.5} cy={36.5} r={2.3} fill="#F6B8AC" />
            )}
          </G>
        );
      }
      if (variant === 3) {
        // Borderless multi-tree cut-paper woodland cluster with folded sunlit/shaded canopies (matches t1_out_02 top-left/right!)
        return (
          <G>
            {HAS_ELLIPSE && (
              <Ellipse cx={30} cy={52.5} rx={23} ry={4.8} fill={ink} fillOpacity={0.24} />
            )}
            {/* Left mid sage tree */}
            {HAS_RECT && (
              <>
                <Rect x={14.8} y={33} width={4.6} height={19} rx={1.4} fill="#8F643E" />
                <Rect x={17.2} y={33} width={2.2} height={19} rx={1} fill="#714D2D" />
              </>
            )}
            <Path
              d="M 17 14 C 9 18, 7 34, 17 36 C 27 34, 25 18, 17 14 Z"
              fill={ink}
              fillOpacity={0.18}
              transform="translate(1.4, 2.2)"
            />
            <Path d="M 17 14 C 9 18, 7 34, 17 36 C 27 34, 25 18, 17 14 Z" fill="#639354" />
            <Path d="M 17 14 C 25 18, 27 34, 17 36 Z" fill="#4B7741" />

            {/* Center tall woodland tree */}
            {HAS_RECT && (
              <>
                <Rect x={28.2} y={28} width={5.4} height={24} rx={1.5} fill="#835935" />
                <Rect x={31} y={28} width={2.6} height={24} rx={1} fill="#664325" />
              </>
            )}
            <Path
              d="M 30.8 6 C 20 12, 18 30, 30.8 33 C 43.6 30, 41.6 12, 30.8 6 Z"
              fill={ink}
              fillOpacity={0.2}
              transform="translate(1.6, 2.5)"
            />
            <Path d="M 30.8 6 C 20 12, 18 30, 30.8 33 C 43.6 30, 41.6 12, 30.8 6 Z" fill="#528349" />
            <Path d="M 30.8 6 C 41.6 12, 43.6 30, 30.8 33 Z" fill="#3E6939" />

            {/* Right warm olive accent sapling */}
            {HAS_RECT && (
              <>
                <Rect x={43.2} y={35} width={4.2} height={17} rx={1.2} fill="#936740" />
                <Rect x={45.4} y={35} width={2} height={17} rx={0.9} fill="#764F2F" />
              </>
            )}
            <Path
              d="M 45.2 20 C 38.5 23, 37.5 36, 45.2 38 C 52.9 36, 51.9 23, 45.2 20 Z"
              fill={ink}
              fillOpacity={0.17}
              transform="translate(1.2, 2)"
            />
            <Path d="M 45.2 20 C 38.5 23, 37.5 36, 45.2 38 C 52.9 36, 51.9 23, 45.2 20 Z" fill="#84AD5C" />
            <Path d="M 45.2 20 C 51.9 23, 52.9 36, 45.2 38 Z" fill="#6A9148" />
          </G>
        );
      }
      // Variant 4: Standalone white & coral-pink meadow wildflower cluster with cut-paper leaves & grass tuft
      return (
        <G>
          {HAS_ELLIPSE && <Ellipse cx={30} cy={50.5} rx={17} ry={4.2} fill={ink} fillOpacity={0.22} />}
          <Path
            d="M 29 48 Q 25 36 20 26 M 30 48 Q 31 35 34 21 M 31 48 Q 37 39 42 32"
            fill="none"
            stroke="#446D38"
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          {HAS_ELLIPSE && (
            <>
              <Ellipse cx={22} cy={40} rx={4.8} ry={2.1} fill="#6C9B52" transform="rotate(-34 22 40)" />
              <Ellipse cx={37} cy={41} rx={4.5} ry={2.0} fill="#7EAA5E" transform="rotate(30 37 41)" />
            </>
          )}
          {HAS_POLYGON && (
            <>
              <Polygon points="18,50 15,41 24,49 28,39 32,49 38,40 43,50" fill="#4D793F" />
              <Polygon points="23,50 28,42 34,50 39,43 41,50" fill="#72A059" />
            </>
          )}
          {renderPaperFlower(34, 20, 5.2, ink, '#F4A698', '#CF7B6E', 6)}
          {renderPaperFlower(20, 26, 4.5, ink, PAPER.stickerWhite, '#D7C8AE', 7)}
          {renderPaperFlower(42, 32, 3.8, ink, '#F7BCB0', '#D48376', 6)}
        </G>
      );
    }

    case 'woods': {
      if (variant === 0 || variant === 3) {
        // Folded 3-tier origami conifer cluster (split light/shaded paper facets)
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={52} rx={19} ry={4.5} fill={ink} fillOpacity={0.22} />}
            {HAS_RECT && (
              <>
                <Rect x={25.5} y={40} width={9} height={12} rx={1.6} fill="#765034" stroke="#492F1C" strokeWidth={1.15} />
                <Rect x={30} y={40.5} width={4.2} height={11} rx={1} fill="#573822" />
              </>
            )}
            {HAS_POLYGON && (
              <>
                <Polygon points="30,22 10,43 50,43" fill={ink} fillOpacity={0.22} transform="translate(1.5, 3)" />
                <Polygon points="30,21 10,42 30,42" fill="#528662" />
                <Polygon points="30,21 50,42 30,42" fill="#3B6648" />

                <Polygon points="30,12 14,32 46,32" fill={ink} fillOpacity={0.21} transform="translate(1.2, 2.6)" />
                <Polygon points="30,11 14,31 30,31" fill="#669A75" />
                <Polygon points="30,11 46,31 30,31" fill="#4B7959" />

                <Polygon points="30,3 19,21 30,21" fill="#7BB08A" />
                <Polygon points="30,3 41,21 30,21" fill="#5C8E6B" />
              </>
            )}
          </G>
        );
      }
      if (variant === 1) {
        // Woodland lantern post with warm golden glow
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={27} cy={52} rx={13} ry={3.8} fill={ink} fillOpacity={0.22} />}
            <Path d="M 21 52 L 21 14 L 38 14" stroke="#664933" strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            {HAS_CIRCLE && <Circle cx={38} cy={25} r={11.5} fill={PAPER.goldLight} fillOpacity={0.38} />}
            {HAS_RECT && <Rect x={33} y={19} width={10} height={12} rx={2.2} fill={PAPER.gold} stroke="#6E4E14" strokeWidth={1.4} />}
            {HAS_POLYGON && <Polygon points="30,20 38,14 46,20" fill="#425161" stroke="#28323D" strokeWidth={1.2} />}
          </G>
        );
      }
      if (variant === 4) {
        return renderLayeredBush(ink, '#325B41', '#5D906D', '#8DC09C', '#477657');
      }
      // Mossy kraft log + red-cap paper toadstools
      return (
        <G>
          {HAS_ELLIPSE && <Ellipse cx={30} cy={49} rx={22} ry={4.8} fill={ink} fillOpacity={0.2} />}
          {HAS_RECT && <Rect x={8} y={36} width={40} height={13} rx={6.5} fill="#845E40" stroke="#533824" strokeWidth={1.3} />}
          {HAS_ELLIPSE && <Ellipse cx={45.5} cy={42.5} rx={4.2} ry={6.4} fill="#D4B790" stroke="#63452C" strokeWidth={1.2} />}
          <Path d="M 13 37 Q 23 30 35 37" fill="#679A71" />
          {HAS_RECT && <Rect x={22} y={31} width={4} height={6} fill={PAPER.cream} />}
          <Path d="M 17 31.5 C 17 23.5, 30 23.5, 30 31.5 Z" fill="#C94C38" stroke="#7A2A1E" strokeWidth={1.15} />
          {HAS_CIRCLE && (
            <>
              <Circle cx={21.5} cy={27.5} r={1.4} fill={PAPER.stickerWhite} />
              <Circle cx={25.8} cy={29} r={1.1} fill={PAPER.stickerWhite} />
            </>
          )}
        </G>
      );
    }

    case 'canyon': {
      if (variant === 0 || variant === 3) {
        // Faceted stepped cut-paper sandstone mesa
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={50} rx={23} ry={4.8} fill={ink} fillOpacity={0.2} />}
            {HAS_POLYGON && (
              <>
                <Polygon points="6,49 14,18 44,18 53,49" fill="#C97948" stroke="#7E4322" strokeWidth={1.3} strokeLinejoin="round" />
                <Polygon points="32,18 44,18 53,49 34,49" fill="#AA5E32" />
                <Polygon points="14,18 44,18 46,24.5 12,24.5" fill="#F0C79C" />
              </>
            )}
            {HAS_LINE && (
              <>
                <Line x1={12} y1={34} x2={47} y2={34} stroke="#8F4C26" strokeWidth={2} strokeOpacity={0.65} />
                <Line x1={10} y1={41} x2={49} y2={41} stroke="#E4AF80" strokeWidth={1.4} strokeOpacity={0.55} />
              </>
            )}
          </G>
        );
      }
      if (variant === 1) {
        // Carved sandstone arch
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={50} rx={22} ry={4.4} fill={ink} fillOpacity={0.2} />}
            <Path
              d="M 8 49 L 11 23 C 14 12, 46 12, 49 23 L 52 49 L 40 49 L 38 32 C 37 25, 23 25, 22 32 L 20 49 Z"
              fill="#C37040"
              stroke="#7A3E1D"
              strokeWidth={1.35}
              strokeLinejoin="round"
            />
            <Path d="M 16 19 Q 30 13 43 19" stroke="#F7D8B4" strokeWidth={2.2} strokeLinecap="round" fill="none" />
          </G>
        );
      }
      if (variant === 4) {
        // Cut-paper desert agave rosette
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={49} rx={16} ry={3.8} fill={ink} fillOpacity={0.18} />}
            {HAS_POLYGON && (
              <>
                <Polygon points="30,48 12,33 24,42 18,22 29,39 30,17 34,39 44,23 37,42 49,33 32,48" fill="#6F8C58" stroke="#475D37" strokeWidth={1} strokeLinejoin="round" />
                <Polygon points="30,48 24,33 30,42 36,33 31,48" fill="#8EA974" />
              </>
            )}
          </G>
        );
      }
      // Canyon cairn with glowing paper ember
      return (
        <G>
          {HAS_ELLIPSE && <Ellipse cx={30} cy={49} rx={18} ry={4.5} fill={ink} fillOpacity={0.2} />}
          {HAS_POLYGON && (
            <>
              <Polygon points="12,48 20,25 36,21 48,48" fill="#B5663A" stroke="#71391C" strokeWidth={1.3} strokeLinejoin="round" />
              <Polygon points="20,25 36,21 29,47" fill="#D58758" fillOpacity={0.62} />
            </>
          )}
          <Path d="M 28 45 L 32 36 L 29 30" stroke={PAPER.goldLight} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        </G>
      );
    }

    case 'peaks': {
      if (variant === 0 || variant === 3) {
        // Twin origami snow-capped alpine peaks
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={50} rx={23} ry={4.5} fill={ink} fillOpacity={0.18} />}
            {HAS_POLYGON && (
              <>
                <Polygon points="5,49 23,11 41,49" fill="#86ADC9" stroke="#486985" strokeWidth={1.25} strokeLinejoin="round" />
                <Polygon points="23,11 23,49 41,49" fill="#6A92B2" />
                <Polygon points="23,11 16,25 23,22 30,25" fill={PAPER.stickerWhite} />
                <Polygon points="27,49 40,20 54,49" fill="#78A0BE" stroke="#466782" strokeWidth={1.2} strokeLinejoin="round" />
                <Polygon points="40,20 40,49 54,49" fill="#5D84A5" />
                <Polygon points="40,20 35,29 40,27 45,29" fill={PAPER.stickerWhite} />
              </>
            )}
          </G>
        );
      }
      if (variant === 1) {
        // Frosted cut-paper evergreen
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={51} rx={15} ry={4} fill={ink} fillOpacity={0.18} />}
            {HAS_RECT && <Rect x={26} y={41} width={8} height={10} rx={1.6} fill="#72889A" />}
            {HAS_POLYGON && (
              <>
                <Polygon points="30,20 11,42 30,42" fill="#6C95B0" />
                <Polygon points="30,20 49,42 30,42" fill="#547B96" />
                <Polygon points="30,20 11,42 49,42" fill="none" stroke="#3E6078" strokeWidth={1.2} strokeLinejoin="round" />
                <Polygon points="30,7 16,28 30,28" fill="#84ACC7" />
                <Polygon points="30,7 44,28 30,28" fill="#6790AC" />
                <Polygon points="30,7 16,28 44,28" fill="none" stroke="#456A84" strokeWidth={1.2} strokeLinejoin="round" />
              </>
            )}
            <Path d="M 23 17 L 30 8 L 37 17 Q 30 15 23 17 Z" fill={PAPER.stickerWhite} />
          </G>
        );
      }
      // Faceted alpine paper ice crystal cluster
      return (
        <G>
          {HAS_ELLIPSE && <Ellipse cx={30} cy={50} rx={17} ry={4} fill={ink} fillOpacity={0.18} />}
          {HAS_POLYGON && (
            <>
              <Polygon points="22,49 18,24 28,9 37,24 33,49" fill="#9BC8EA" stroke="#4B779A" strokeWidth={1.25} strokeLinejoin="round" />
              <Polygon points="28,9 20,24 28,47" fill="#EFF8FF" fillOpacity={0.76} />
              <Polygon points="35,49 38,29 46,20 49,31 44,49" fill="#79ADD6" stroke="#476F90" strokeWidth={1.15} strokeLinejoin="round" />
              <Polygon points="15,49 12,33 19,25 22,36 20,49" fill="#84B8E0" stroke="#476F90" strokeWidth={1.1} strokeLinejoin="round" />
            </>
          )}
        </G>
      );
    }

    case 'summit':
    default: {
      if (variant === 0 || variant === 3) {
        // Floating star-stone origami monolith with golden paper rune
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={51} rx={14} ry={3.8} fill={ink} fillOpacity={0.22} />}
            {HAS_POLYGON && (
              <>
                <Polygon points="30,7 43,21 38,42 30,47 22,42 17,21" fill="#8574B8" stroke="#4B3C7A" strokeWidth={1.3} strokeLinejoin="round" />
                <Polygon points="30,7 17,21 30,29" fill="#B9ADE2" fillOpacity={0.68} />
                <Polygon points="30,18 33.5,24.5 30,31 26.5,24.5" fill={PAPER.goldLight} />
              </>
            )}
          </G>
        );
      }
      if (variant === 1) {
        // Cut-paper stone observatory arch
        return (
          <G>
            {HAS_ELLIPSE && <Ellipse cx={30} cy={50} rx={20} ry={4.2} fill={ink} fillOpacity={0.2} />}
            <Path
              d="M 11 49 L 11 26 A 19 19 0 0 1 49 26 L 49 49 L 39 49 L 39 27 A 9 9 0 0 0 21 27 L 21 49 Z"
              fill="#9081C2"
              stroke="#4D407C"
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
            {HAS_POLYGON && (
              <Polygon points="30,20 32.2,25.5 37.8,27.5 32.2,29.5 30,35 27.8,29.5 22.2,27.5 27.8,25.5" fill={PAPER.goldLight} />
            )}
          </G>
        );
      }
      // Cut-paper gold star & sparkle burst
      return (
        <G>
          {HAS_CIRCLE && <Circle cx={30} cy={29} r={15} fill="#E7DFFA" fillOpacity={0.44} />}
          {HAS_POLYGON && (
            <Polygon
              points="30,11 33.8,22 45,25.8 33.8,29.6 30,40.5 26.2,29.6 15,25.8 26.2,22"
              fill={PAPER.gold}
              stroke={PAPER.goldEdge}
              strokeWidth={1.1}
              strokeLinejoin="round"
            />
          )}
          {HAS_CIRCLE && <Circle cx={44} cy={15} r={2.6} fill={PAPER.stickerWhite} />}
        </G>
      );
    }
  }
}

/** Atmospheric paper-cut celestial emblem perched cleanly in the upper right of each biome band. */
function renderSkyEmblem(biomeId: BiomeId, ink: string): React.ReactNode {
  switch (biomeId) {
    case 'meadow':
    case 'canyon': {
      const sunFill = biomeId === 'canyon' ? '#F3B474' : PAPER.gold;
      const haloFill = biomeId === 'canyon' ? '#F9D8B5' : '#FDF0B8';
      return (
        <G>
          {HAS_CIRCLE && (
            <>
              <Circle cx={36} cy={30} r={22} fill={haloFill} fillOpacity={0.5} />
              <Circle cx={36} cy={30} r={14} fill={sunFill} stroke={ink} strokeOpacity={0.28} strokeWidth={1.4} />
            </>
          )}
          <Path d="M 29 24 A 9 9 0 0 1 39 20" stroke={PAPER.stickerWhite} strokeWidth={2.2} strokeLinecap="round" fill="none" strokeOpacity={0.85} />
        </G>
      );
    }
    case 'summit':
      return (
        <G>
          <Path d="M 10 38 Q 25 32 39 22" stroke={PAPER.goldLight} strokeWidth={3.2} strokeLinecap="round" fill="none" strokeOpacity={0.72} />
          {HAS_POLYGON && (
            <Polygon
              points="42,11 45,19 53,22 45,25 42,33 39,25 31,22 39,19"
              fill={PAPER.gold}
              stroke={PAPER.goldEdge}
              strokeWidth={1.1}
            />
          )}
        </G>
      );
    case 'woods':
    case 'peaks':
    default:
      return (
        <G opacity={0.9}>
          <Path
            d="M 14 36 C 8 36, 8 27, 15 26 C 17 19, 28 18, 32 24 C 39 23, 44 29, 41 36 Z"
            fill={ink}
            fillOpacity={0.14}
            transform="translate(1.5, 2.5)"
          />
          <Path
            d="M 14 36 C 8 36, 8 27, 15 26 C 17 19, 28 18, 32 24 C 39 23, 44 29, 41 36 Z"
            fill={PAPER.stickerWhite}
            stroke={ink}
            strokeOpacity={0.22}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
        </G>
      );
  }
}

/**
 * Nano Banana 3 Layered World 1 Sunny Meadow Diorama (`11-adventure-map`).
 *
 * Stacks the full-width seamless rolling paper hills (`map-meadow-full-bg.webp`, zero
 * horizontal cropping so no signpost or wildflower is ever clipped) with registered
 * left/right foreground foliage overlays (`map-meadow-fg-left/right.webp`) anchored
 * cleanly to Stages 1–5. Gentle GPU-only breeze sway is strictly gated on
 * `isLive && useAppActive() && !useReducedMotion()` with `cancelAnimation` cleanup.
 */
const SunnyMeadowNb3Scenery: React.FC<{
  width: number;
  height: number;
  isLive: boolean;
}> = memo(function SunnyMeadowNb3Scenery({ width, height, isLive }) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = isLive && appActive && !reducedMotion;

  const breezeLeft = useSharedValue(0);
  const breezeRight = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(breezeLeft);
      cancelAnimation(breezeRight);
      breezeLeft.value = 0;
      breezeRight.value = 0;
      return;
    }
    breezeLeft.value = -1;
    breezeRight.value = 1;
    breezeLeft.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3700, easing: EASE.drift }),
        withTiming(-1, { duration: 3700, easing: EASE.drift })
      ),
      -1
    );
    breezeRight.value = withRepeat(
      withSequence(
        withTiming(-1, { duration: 4300, easing: EASE.drift }),
        withTiming(1, { duration: 4300, easing: EASE.drift })
      ),
      -1
    );
    return () => {
      cancelAnimation(breezeLeft);
      cancelAnimation(breezeRight);
    };
  }, [running, breezeLeft, breezeRight]);

  const leftSwayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: breezeLeft.value * 1.4 }],
  }));

  const rightSwayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: breezeRight.value * 1.4 }],
  }));

  const fullBgH = Math.round(width / NB3_METRICS.meadowFullBgAspect);
  const fgH = Math.round(width / NB3_METRICS.meadowFgAspect);
  // Stages 1-1..1-5 start above the Sunny Meadow entrance banner (`BOTTOM_PAD 60 + BANNER 136 = 196px`),
  // so anchoring the 11-adventure-map frame at `bottom = 200px` aligns Stage 1-1..1-5 1:1 with the
  // crooked signpost (Stage 3–4), hero daisy bush (Stage 2–3), lower-left bush (Stage 1), and right wildflowers!
  const heroFrameBottom = height >= fullBgH + 140 ? 200 : 0;
  const topRemaining = Math.max(0, height - (heroFrameBottom + fullBgH));

  const topFeatheredMask =
    Platform.OS === 'web'
      ? ({
          maskImage: 'linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, meadowStyles.root]}
      testID="biome-scenery-meadow"
    >
      {/* Seamless horizontally-mirrored upper meadow continuation for Stages 1-8..1-10 */}
      {topRemaining > 0 && (
        <Image
          source={NB3_ASSETS.mapMeadowFullBg}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={[
            meadowStyles.layerBase,
            {
              width,
              height: fullBgH,
              bottom: heroFrameBottom + fullBgH - 56,
              transform: [{ scaleX: -1 }],
            },
          ]}
        />
      )}

      {/* Seamless mirrored meadow grass cushion beneath the Sunny Meadow entrance banner */}
      {heroFrameBottom > 0 && (
        <Image
          source={NB3_ASSETS.mapMeadowFullBg}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={[
            meadowStyles.layerBase,
            {
              width,
              height: fullBgH,
              bottom: heroFrameBottom - fullBgH + 36,
              transform: [{ scaleY: -1 }, { scaleX: -1 }],
            },
          ]}
        />
      )}

      {/* Primary continuous World 1 Sunny Meadow rolling cut-paper hills (100% full width, zero crop!) */}
      <View
        pointerEvents="none"
        style={[
          meadowStyles.layerBase,
          {
            width,
            height: fullBgH,
            bottom: heroFrameBottom,
          },
          topRemaining > 0 ? topFeatheredMask : undefined,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFullBg}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={meadowStyles.imgFill}
        />
      </View>

      {/* Registered Left Foreground Props: crooked wooden signpost, hero daisy bush, scalloped bushes */}
      <Animated.View
        pointerEvents="none"
        style={[
          meadowStyles.fgLayer,
          { width, height: fgH, bottom: heroFrameBottom },
          leftSwayStyle,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFgLeft}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={meadowStyles.imgFill}
        />
      </Animated.View>

      {/* Registered Right Foreground Props: scalloped bushes, white daisies & coral wildflowers */}
      <Animated.View
        pointerEvents="none"
        style={[
          meadowStyles.fgLayer,
          { width, height: fgH, bottom: heroFrameBottom },
          rightSwayStyle,
        ]}
      >
        <Image
          source={NB3_ASSETS.mapMeadowFgRight}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={meadowStyles.imgFill}
        />
      </Animated.View>
    </View>
  );
});

const meadowStyles = StyleSheet.create({
  root: {
    backgroundColor: '#9CBC68',
    overflow: 'hidden',
  },
  layerBase: {
    position: 'absolute',
    left: 0,
  },
  fgLayer: {
    position: 'absolute',
    left: 0,
    zIndex: 2,
  },
  imgFill: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
});

/**
 * Layered cut-paper stitched-hill biome diorama backdrop for one region of the Adventure Map.
 */
export const BiomeScenery: React.FC<BiomeSceneryProps> = memo(function BiomeScenery({
  biome,
  width,
  height,
  isLive = true,
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeW = Math.max(120, Math.round(width));
  const safeH = Math.max(120, Math.round(height));

  if (biome.id === 'meadow') {
    return <SunnyMeadowNb3Scenery width={safeW} height={safeH} isLive={isLive} />;
  }
  const pal = BIOME_PALETTES[biome.id] ?? BIOME_PALETTES.meadow;
  const skyGradId = `bs-sky-${biome.id}-${uid}`;
  const hillGradId = `bs-hill-${biome.id}-${uid}`;
  const hillDepthId = `bs-depth-${biome.id}-${uid}`;

  // Height-proportional overlapping asymmetric cut-paper hill strata (~1 ridge every 98px so every viewport shows 5-6 lush strata!)
  const hillCount = Math.max(5, Math.min(18, Math.round(safeH / 98)));
  const hillConfigs = Array.from({ length: hillCount }, (_, idx) => {
    const frac = (idx + 0.55) / (hillCount + 0.35);
    const baseY = safeH * frac;
    const sweepRight = idx % 2 === 0;
    const slope = Math.min(44, Math.max(24, safeW * 0.088));
    return {
      yStart: baseY + (sweepRight ? -slope * 0.55 : slope * 0.55),
      yMid: baseY + (sweepRight ? slope * 0.32 : -slope * 0.32),
      yEnd: baseY + (sweepRight ? -slope * 0.45 : slope * 0.45),
      c1Lift: sweepRight ? -38 : 34,
      c2Lift: sweepRight ? 34 : -38,
      fill: pal.hills[idx % pal.hills.length],
    };
  });

  // Height-proportional hillside props & accents so tall 10-battle biomes never look barren
  const propCount = Math.max(8, Math.min(22, Math.round(safeH / 76)));
  const propItems = Array.from({ length: propCount }, (_, idx) => {
    const [xf, sc, variant] = PROP_PATTERN[idx % PROP_PATTERN.length];
    // Pin signpost (`variant === 1`) gently away from top edge; distribute smoothly vertically
    const yf = (idx + 0.5) / (propCount + 0.25);
    return { xf, yf, scale: sc, variant };
  });

  const accentCount = Math.max(10, Math.min(26, Math.round(safeH / 64)));
  const accentItems = Array.from({ length: accentCount }, (_, idx) => {
    const [xf, kind, sc] = ACCENT_PATTERN[idx % ACCENT_PATTERN.length];
    const yf = (idx + 0.42) / (accentCount + 0.2);
    return { xf, yf, kind, sc };
  });

  if (!HAS_SVG) {
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: pal.skyMid }]}
        testID={`biome-scenery-${biome.id}`}
      />
    );
  }

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID={`biome-scenery-${biome.id}`}
    >
      <Svg width={safeW} height={safeH} viewBox={`0 0 ${safeW} ${safeH}`}>
        {HAS_GRADIENT && (
          <Defs>
            <LinearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={pal.skyTop} stopOpacity={1} />
              <Stop offset="0.55" stopColor={pal.skyMid} stopOpacity={1} />
              <Stop offset="1" stopColor={pal.skyBot} stopOpacity={1} />
            </LinearGradient>
            <LinearGradient id={hillGradId} x1="0.1" y1="0" x2="0.85" y2="1">
              <Stop offset="0" stopColor={PAPER.stickerWhite} stopOpacity={0.22} />
              <Stop offset="0.48" stopColor={pal.hills[2]} stopOpacity={0.04} />
              <Stop offset="1" stopColor={pal.shadow} stopOpacity={0.18} />
            </LinearGradient>
            <LinearGradient id={hillDepthId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={PAPER.stickerWhite} stopOpacity={0.18} />
              <Stop offset="0.16" stopColor={PAPER.stickerWhite} stopOpacity={0} />
              <Stop offset="1" stopColor={pal.shadow} stopOpacity={0.14} />
            </LinearGradient>
          </Defs>
        )}

        {/* Matte paper backdrop wash */}
        {HAS_RECT && (
          <Rect
            x={0}
            y={0}
            width={safeW}
            height={safeH}
            fill={HAS_GRADIENT ? `url(#${skyGradId})` : pal.skyMid}
          />
        )}

        {/* 2 soft die-cut paper clouds drifting gently in the upper biome sky */}
        <G opacity={0.9}>
          <Path
            d={`M ${Math.round(safeW * 0.12)} 34 C ${Math.round(safeW * 0.12)} 25, ${Math.round(safeW * 0.17)} 22, ${Math.round(safeW * 0.21)} 26 C ${Math.round(safeW * 0.24)} 17, ${Math.round(safeW * 0.32)} 17, ${Math.round(safeW * 0.35)} 26 C ${Math.round(safeW * 0.39)} 25, ${Math.round(safeW * 0.42)} 30, ${Math.round(safeW * 0.41)} 36 Z`}
            fill={pal.shadow}
            fillOpacity={0.14}
            transform="translate(1.5, 3)"
          />
          <Path
            d={`M ${Math.round(safeW * 0.12)} 34 C ${Math.round(safeW * 0.12)} 25, ${Math.round(safeW * 0.17)} 22, ${Math.round(safeW * 0.21)} 26 C ${Math.round(safeW * 0.24)} 17, ${Math.round(safeW * 0.32)} 17, ${Math.round(safeW * 0.35)} 26 C ${Math.round(safeW * 0.39)} 25, ${Math.round(safeW * 0.42)} 30, ${Math.round(safeW * 0.41)} 36 Z`}
            fill="#FBF6EA"
            stroke="#DFD2BC"
            strokeWidth={1}
          />
          <Path
            d={`M ${Math.round(safeW * 0.56)} 46 C ${Math.round(safeW * 0.56)} 38, ${Math.round(safeW * 0.61)} 35, ${Math.round(safeW * 0.65)} 39 C ${Math.round(safeW * 0.68)} 31, ${Math.round(safeW * 0.76)} 31, ${Math.round(safeW * 0.79)} 39 C ${Math.round(safeW * 0.83)} 38, ${Math.round(safeW * 0.86)} 43, ${Math.round(safeW * 0.85)} 48 Z`}
            fill={pal.shadow}
            fillOpacity={0.13}
            transform="translate(1.5, 3)"
          />
          <Path
            d={`M ${Math.round(safeW * 0.56)} 46 C ${Math.round(safeW * 0.56)} 38, ${Math.round(safeW * 0.61)} 35, ${Math.round(safeW * 0.65)} 39 C ${Math.round(safeW * 0.68)} 31, ${Math.round(safeW * 0.76)} 31, ${Math.round(safeW * 0.79)} 39 C ${Math.round(safeW * 0.83)} 38, ${Math.round(safeW * 0.86)} 43, ${Math.round(safeW * 0.85)} 48 Z`}
            fill="#FBF6EA"
            stroke="#DFD2BC"
            strokeWidth={1}
          />
        </G>

        {/* Overlapping cut-paper rolling hills with rich dark-sage cast shadows, crisp sunlit top cut edges & stitched hillside seams */}
        {hillConfigs.map((h, idx) => {
          const y0 = Math.round(h.yStart);
          const c1x = Math.round(safeW * 0.27);
          const c1y = Math.round(y0 + h.c1Lift);
          const midX = Math.round(safeW * 0.52);
          const midY = Math.round(h.yMid);
          const c2x = Math.round(safeW * 0.77);
          const c2y = Math.round(h.yEnd + h.c2Lift);
          const endY = Math.round(h.yEnd);

          const crestD = `M -10 ${y0} Q ${c1x} ${c1y}, ${midX} ${midY} Q ${c2x} ${c2y}, ${safeW + 10} ${endY}`;
          const fillD = `${crestD} L ${safeW + 10} ${safeH + 10} L -10 ${safeH + 10} Z`;
          const stitchD = `M -6 ${y0 + 7.5} Q ${c1x} ${c1y + 7.5}, ${midX} ${midY + 7.5} Q ${c2x} ${c2y + 7.5}, ${safeW + 6} ${endY + 7.5}`;

          return (
            <G key={idx}>
              {/* Rich multi-pass dark-sage cast shadow thrown along every overlapping hill ridge */}
              <Path d={fillD} fill={pal.shadow} fillOpacity={0.14} transform="translate(0, -10.5)" />
              <Path d={fillD} fill={pal.shadow} fillOpacity={0.24} transform="translate(0, -5.2)" />
              <Path d={fillD} fill={pal.shadow} fillOpacity={0.36} transform="translate(0, -2)" />

              {/* Solid matte cut-paper hill sheet */}
              <Path d={fillD} fill={h.fill} />
              {/* Warm sunlit top-left to shaded lower-right cardstock paper modeling */}
              {HAS_GRADIENT && (
                <>
                  <Path d={fillD} fill={`url(#${hillGradId})`} />
                  <Path d={fillD} fill={`url(#${hillDepthId})`} />
                </>
              )}
              {/* Crisp sunlit pale top cut-paper edge catchlight */}
              <Path
                d={crestD}
                fill="none"
                stroke={pal.rim}
                strokeOpacity={0.84}
                strokeWidth={1.55}
              />
              {/* Delicate dashed saddle-stitched hillside contour seam */}
              <Path
                d={stitchD}
                fill="none"
                stroke={pal.stitch}
                strokeOpacity={0.66}
                strokeWidth={1.3}
                strokeDasharray="5.2 4.6"
                strokeLinecap="round"
              />
            </G>
          );
        })}

        {/* Celestial cut-paper emblem tucked in upper right */}
        <G transform={`translate(${safeW - 68}, 10)`}>
          {renderSkyEmblem(biome.id, pal.shadow)}
        </G>

        {/* Faceted 3D origami rocks/pebbles & plump multi-blade cut-paper grass tufts */}
        {accentItems.map(({ xf, yf, kind, sc }, idx) => {
          const ax = Math.round(xf * safeW);
          const ay = Math.round(yf * safeH);
          if (kind === 'rock') {
            return (
              <G key={`acc-${idx}`} opacity={0.94} transform={`translate(${ax}, ${ay}) scale(${sc})`}>
                {HAS_ELLIPSE && (
                  <Ellipse cx={1.5} cy={5.8} rx={12.5} ry={3.4} fill={pal.shadow} fillOpacity={0.24} />
                )}
                {HAS_POLYGON && (
                  <>
                    {/* Base faceted origami pebble body (borderless matte folded cardstock) */}
                    <Polygon
                      points="-11,5 -5,-5 5,-3.5 12,4.5 3,6.5"
                      fill={pal.rockLit}
                      stroke={pal.shadow}
                      strokeOpacity={0.14}
                      strokeWidth={0.55}
                      strokeLinejoin="round"
                    />
                    {/* Mid angled right facet */}
                    <Polygon points="-5,-5 5,-3.5 12,4.5 3,6.5 -1,1" fill={pal.rockMid} />
                    {/* Deep lower-left shaded origami crease facet */}
                    <Polygon points="-11,5 -1,1 3,6.5" fill={pal.rockShade} />
                  </>
                )}
              </G>
            );
          }
          return (
            <G key={`acc-${idx}`} opacity={0.92} transform={`translate(${ax}, ${ay}) scale(${sc})`}>
              {HAS_ELLIPSE && (
                <Ellipse cx={0.5} cy={4.6} rx={9.5} ry={2.4} fill={pal.shadow} fillOpacity={0.18} />
              )}
              {HAS_POLYGON ? (
                <>
                  <Polygon points="-8,4 -11,-4 -4,4 -5,-8 -0.5,4 3,-9 4.5,4 10,-4 8,4" fill={pal.tuftDark} />
                  <Polygon points="-4,4 -1.5,-6 2,4 6,-4 5.5,4" fill={pal.tuftLight} />
                </>
              ) : (
                <Path
                  d="M -7 4 L -4 -4 L -1 4 M 0 4 L 3 -5 L 6 4 M 5 4 L 8 -2 L 10 4"
                  fill="none"
                  stroke={pal.tuftDark}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </G>
          );
        })}

        {/* Layered 3D cut-paper diorama props hugging left & right hills (strictly clear of road nodes) */}
        {propItems.map(({ xf, yf, scale, variant }, i) => {
          const px = Math.round(xf * safeW - 30 * scale);
          const py = Math.round(yf * safeH - 30 * scale);
          return (
            <G
              key={i}
              opacity={0.96}
              transform={`translate(${px}, ${py}) scale(${scale})`}
            >
              {renderBiomeProp(biome.id, variant, pal.shadow)}
            </G>
          );
        })}
      </Svg>
      {/* Tactile fibrous matte construction-paper texture grain across the cut-paper terrain */}
      <PaperTextureLayer tone="cream" opacity={0.28} blendMode="multiply" />
    </View>
  );
});

export default BiomeScenery;
