/**
 * Layered Cut-Paper Biome Scenery for AdventureMap.
 *
 * Renders matte, tactile cut-paper rolling hills with subtle dashed stitched hill
 * crests, soft cast drop shadows separating hill planes, paper-cut trees, bushes,
 * daisies/wildflowers, grass tufts, origami faceted rocks, and wooden signposts
 * across all 5 campaign biomes:
 *   1. Sunny Meadow — stitched sage/pistachio hills, daisies, bushes, wooden signpost
 *   2. Whispering Woods — mossy pine hills, layered paper conifers, lantern posts, mossy logs
 *   3. Ember Canyon — layered terracotta mesas, sandstone arches, ember cairns
 *   4. Frozen Peaks — alpine snow-capped paper ridges, frosted pines, ice crystal shards
 *   5. Starfall Summit — twilight lavender paper ridges, star-stones, stone arches & comet
 *
 * Desaturated ~35-45% quieter than foreground road nodes & standees per Sakurai
 * Ep. #030 & #129. 100% static SVG layers (zero frame loops, zero runtime battery cost).
 */
import React, { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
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
import type { BiomeDef, BiomeId } from '../types';

export interface BiomeSceneryProps {
  biome: BiomeDef;
  width: number;
  height: number;
}

interface BiomeCraftPalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  hills: readonly [string, string, string, string, string];
  stitch: string;
  shadow: string;
  tuft: string;
  rockLight: string;
  rockDark: string;
}

const BIOME_PALETTES: Record<BiomeId, BiomeCraftPalette> = {
  meadow: {
    skyTop: '#C9DFB0',
    skyMid: '#BDD7A2',
    skyBot: '#B2CF95',
    hills: ['#BBD49D', '#A4C585', '#B2CE92', '#95B977', '#83AA67'],
    stitch: '#EAF3DE',
    shadow: '#362920',
    tuft: '#6A8F55',
    rockLight: '#C2D4AD',
    rockDark: '#92AC7C',
  },
  woods: {
    skyTop: '#BDD6C2',
    skyMid: '#AECBB5',
    skyBot: '#A0C0A8',
    hills: ['#A7C5AE', '#8FB498', '#9CBE9F', '#7CA487', '#699276'],
    stitch: '#E2F0E4',
    shadow: '#233027',
    tuft: '#4E755B',
    rockLight: '#AFC3B5',
    rockDark: '#7C9584',
  },
  canyon: {
    skyTop: '#F3DAC0',
    skyMid: '#EDCCA9',
    skyBot: '#E6BD94',
    hills: ['#E7BD95', '#D9A477', '#E1B084', '#CC9264', '#BA7F54'],
    stitch: '#FBF0E2',
    shadow: '#4E2914',
    tuft: '#9E6139',
    rockLight: '#E8C4A0',
    rockDark: '#B87A4F',
  },
  peaks: {
    skyTop: '#D6E6F4',
    skyMid: '#C7DCF0',
    skyBot: '#B8D2EA',
    hills: ['#C4DAEE', '#ADC8E1', '#BCD4E9', '#99B8D5', '#85A7C8'],
    stitch: '#F5FAFE',
    shadow: '#1E3148',
    tuft: '#6C8FAE',
    rockLight: '#D8E7F4',
    rockDark: '#8DAAC4',
  },
  summit: {
    skyTop: '#D8D0EE',
    skyMid: '#CBC1E6',
    skyBot: '#BEB1DF',
    hills: ['#C6BCE2', '#B1A4D6', '#BEB2DE', '#9D8EC7', '#8979B6'],
    stitch: '#F2EEFC',
    shadow: '#271D46',
    tuft: '#6E5E9D',
    rockLight: '#D3CBE9',
    rockDark: '#8E7FBC',
  },
};

/** Margin prop anchor slots [xFraction, yFraction, scale, propVariantIndex]. */
const PROP_SLOTS: readonly [number, number, number, number][] = [
  [0.08, 0.14, 0.96, 3],
  [0.90, 0.17, 1.02, 0],
  [0.08, 0.28, 1.04, 0],
  [0.89, 0.35, 0.94, 2],
  [0.08, 0.44, 1.06, 1],
  [0.91, 0.51, 1.04, 0],
  [0.10, 0.62, 1.12, 2],
  [0.89, 0.68, 0.96, 3],
  [0.09, 0.78, 0.98, 0],
  [0.89, 0.85, 1.04, 2],
  [0.12, 0.92, 0.96, 0],
];

/** Small paper-cut grass tufts & origami rocks scattered gently on hill planes. */
const ACCENT_SLOTS: readonly [number, number, 'tuft' | 'rock', number][] = [
  [0.24, 0.21, 'tuft', 0.9],
  [0.74, 0.24, 'rock', 0.85],
  [0.26, 0.37, 'rock', 1.0],
  [0.72, 0.44, 'tuft', 0.95],
  [0.29, 0.52, 'tuft', 0.9],
  [0.64, 0.59, 'rock', 0.85],
  [0.25, 0.71, 'rock', 1.05],
  [0.76, 0.76, 'tuft', 0.95],
  [0.30, 0.84, 'rock', 0.9],
  [0.70, 0.91, 'tuft', 0.9],
];

/** Helper for a crisp white cut-paper daisy with warm golden center. */
function renderPaperDaisy(cx: number, cy: number, r: number, ink: string): React.ReactNode {
  return (
    <G>
      <Circle cx={cx + 0.8} cy={cy + 1.8} r={r * 1.45} fill={ink} fillOpacity={0.14} />
      {[0, 60, 120, 180, 240, 300].map(deg => {
        const rad = (deg * Math.PI) / 180;
        return (
          <Circle
            key={deg}
            cx={cx + Math.cos(rad) * r * 0.9}
            cy={cy + Math.sin(rad) * r * 0.9}
            r={r * 0.56}
            fill={PAPER.stickerWhite}
            stroke="#DDD0B8"
            strokeWidth={0.55}
          />
        );
      })}
      <Circle cx={cx} cy={cy} r={r * 0.52} fill={PAPER.gold} stroke={PAPER.goldDark} strokeWidth={0.55} />
    </G>
  );
}

/** Hand-crafted layered cut-paper prop rendered inside a 56×56 local coordinate frame. */
function renderBiomeProp(biomeId: BiomeId, variant: number, ink: string): React.ReactNode {
  switch (biomeId) {
    case 'meadow': {
      if (variant === 0) {
        // Layered cut-paper meadow bush with leaf highlights & ground cast shadow
        return (
          <G>
            <Ellipse cx={28} cy={47} rx={22} ry={5} fill={ink} fillOpacity={0.18} />
            <Path
              d="M 6 45 C 4 33, 12 25, 19 28 C 22 18, 35 17, 39 27 C 47 26, 52 36, 49 45 Z"
              fill="#5A834D"
              stroke="#46693C"
              strokeWidth={1.1}
              strokeLinejoin="round"
            />
            <Path
              d="M 11 45 C 10 37, 17 31, 23 34 C 26 26, 36 26, 39 34 C 44 34, 47 40, 45 45 Z"
              fill="#6F9A5E"
            />
            {/* Cut-paper leaf flecks */}
            <Ellipse cx={20} cy={31} rx={2.8} ry={1.5} fill="#A3C789" transform="rotate(-24 20 31)" />
            <Ellipse cx={33} cy={27} rx={2.6} ry={1.4} fill="#A3C789" transform="rotate(18 33 27)" />
            <Ellipse cx={40} cy={37} rx={2.4} ry={1.3} fill="#A3C789" transform="rotate(-15 40 37)" />
          </G>
        );
      }
      if (variant === 1) {
        // Cut-paper wooden trail signpost with kraft wood grain & grass tuft
        return (
          <G>
            <Ellipse cx={28} cy={48} rx={13} ry={3.8} fill={ink} fillOpacity={0.2} />
            <Rect
              x={24.5}
              y={14}
              width={7}
              height={34}
              rx={1.8}
              fill="#8D633E"
              stroke="#5E3E24"
              strokeWidth={1.2}
            />
            {/* Sign plank cast shadow */}
            <Polygon points="9,18 39,16 48,22.5 39,30 10,31" fill={ink} fillOpacity={0.18} transform="translate(1.5, 2.5)" />
            <Polygon
              points="9,18 39,16 48,22.5 39,30 10,31"
              fill="#B38457"
              stroke="#6B4728"
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
            <Line x1={13} y1={21.5} x2={36} y2={20.5} stroke="#DFBD95" strokeOpacity={0.6} strokeWidth={1.3} strokeLinecap="round" />
            <Line x1={14} y1={26.5} x2={33} y2={26} stroke="#7A5331" strokeOpacity={0.55} strokeWidth={1.1} strokeLinecap="round" />
            {/* Grass tuft hugging base */}
            <Path
              d="M 16 48 L 20 40 L 24 48 M 31 48 L 35 41 L 39 48"
              fill="none"
              stroke="#5A834D"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </G>
        );
      }
      if (variant === 2) {
        // Cut-paper bush + white paper daisies & peach buds (like t1_out_02 left meadow!)
        return (
          <G>
            <Ellipse cx={28} cy={48} rx={21} ry={4.6} fill={ink} fillOpacity={0.16} />
            <Path
              d="M 9 46 C 8 36, 16 30, 22 33 C 25 25, 36 25, 40 33 C 46 33, 49 40, 46 46 Z"
              fill="#628C53"
              stroke="#4B6E3F"
              strokeWidth={1.1}
            />
            <Path d="M 21 44 L 21 25 M 35 44 L 37 31 M 15 44 L 13 33" stroke="#4D7440" strokeWidth={1.8} strokeLinecap="round" />
            {renderPaperDaisy(21, 23, 5.2, ink)}
            {renderPaperDaisy(37, 30, 3.8, ink)}
            <Circle cx={13} cy={31} r={2.8} fill="#EF9F88" stroke={PAPER.stickerWhite} strokeWidth={0.7} />
          </G>
        );
      }
      // Paper-cut meadow trees cluster
      return (
        <G>
          <Ellipse cx={28} cy={49} rx={16} ry={4} fill={ink} fillOpacity={0.17} />
          <Rect x={16} y={32} width={5} height={17} rx={1.5} fill="#8C623D" />
          <Ellipse cx={18.5} cy={27} rx={10} ry={12} fill="#6C995C" stroke="#4E7342" strokeWidth={1.1} />
          <Rect x={33} y={29} width={5.5} height={20} rx={1.5} fill="#7B5333" />
          <Ellipse cx={35.8} cy={22} rx={11.5} ry={14} fill="#5C874E" stroke="#44683A" strokeWidth={1.1} />
          <Ellipse cx={33.5} cy={18} rx={4.5} ry={6.5} fill="#87B374" fillOpacity={0.55} />
        </G>
      );
    }

    case 'woods': {
      if (variant === 0 || variant === 3) {
        // Layered 3-tier cut-paper conifer pine
        return (
          <G>
            <Ellipse cx={28} cy={50} rx={16} ry={4} fill={ink} fillOpacity={0.2} />
            <Rect x={24} y={39} width={8} height={11} rx={1.5} fill="#7B563A" stroke="#533824" strokeWidth={1.2} />
            <Polygon points="28,22 10,42 46,42" fill={ink} fillOpacity={0.14} transform="translate(1.5, 2.5)" />
            <Polygon points="28,21 10,41 46,41" fill="#4E7C5D" stroke="#395E45" strokeWidth={1.2} strokeLinejoin="round" />
            <Polygon points="28,12 14,31 42,31" fill={ink} fillOpacity={0.14} transform="translate(1.2, 2)" />
            <Polygon points="28,11 14,30 42,30" fill="#5F906E" stroke="#446C51" strokeWidth={1.2} strokeLinejoin="round" />
            <Polygon points="28,4 18,21 38,21" fill="#73A582" stroke="#527D5F" strokeWidth={1.2} strokeLinejoin="round" />
            <Line x1={27} y1={7} x2={20} y2={19} stroke="#CDE6D2" strokeOpacity={0.6} strokeWidth={1.5} strokeLinecap="round" />
          </G>
        );
      }
      if (variant === 1) {
        // Paper-cut woodland lantern post
        return (
          <G>
            <Ellipse cx={26} cy={50} rx={12} ry={3.5} fill={ink} fillOpacity={0.2} />
            <Path d="M 21 50 L 21 15 L 36 15" stroke="#6B4F39" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Circle cx={36} cy={25} r={10} fill={PAPER.goldLight} fillOpacity={0.34} />
            <Rect x={31.5} y={19.5} width={9} height={11} rx={2} fill={PAPER.gold} stroke="#6E4E14" strokeWidth={1.4} />
            <Polygon points="29,20 36,15 43,20" fill="#465466" stroke="#2D3744" strokeWidth={1.2} />
          </G>
        );
      }
      // Mossy kraft log + red-cap paper toadstools
      return (
        <G>
          <Ellipse cx={28} cy={47} rx={20} ry={4.5} fill={ink} fillOpacity={0.18} />
          <Rect x={8} y={35} width={37} height={12} rx={6} fill="#896446" stroke="#5C402B" strokeWidth={1.3} />
          <Ellipse cx={43} cy={41} rx={4} ry={6} fill="#CEB08A" stroke="#6B4D33" strokeWidth={1.2} />
          <Path d="M 13 36 Q 22 30 33 36" fill="#6F9F77" />
          <Rect x={21} y={31} width={3.5} height={5} fill={PAPER.cream} />
          <Path d="M 17 31 C 17 24, 28 24, 28 31 Z" fill="#C9523E" stroke="#7E2F23" strokeWidth={1.1} />
          <Circle cx={21} cy={27.5} r={1.2} fill={PAPER.stickerWhite} />
          <Circle cx={24.5} cy={29} r={1} fill={PAPER.stickerWhite} />
        </G>
      );
    }

    case 'canyon': {
      if (variant === 0 || variant === 3) {
        // Stepped cut-paper sandstone mesa
        return (
          <G>
            <Ellipse cx={28} cy={48} rx={21} ry={4.5} fill={ink} fillOpacity={0.18} />
            <Polygon points="7,47 14,19 40,19 49,47" fill="#CB7E4E" stroke="#854B29" strokeWidth={1.3} strokeLinejoin="round" />
            <Polygon points="14,19 40,19 42,25 12,25" fill="#EAC096" />
            <Line x1={12} y1={35} x2={44} y2={35} stroke="#A75F35" strokeWidth={2} strokeOpacity={0.65} />
          </G>
        );
      }
      if (variant === 1) {
        // Cut-paper carved canyon arch
        return (
          <G>
            <Ellipse cx={28} cy={48} rx={20} ry={4.2} fill={ink} fillOpacity={0.18} />
            <Path
              d="M 8 47 L 11 23 C 14 13, 42 13, 45 23 L 48 47 L 37 47 L 35 31 C 34 25, 22 25, 21 31 L 19 47 Z"
              fill="#C47444"
              stroke="#7D4322"
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
            <Path d="M 16 19 Q 28 14 39 19" stroke="#F6D5B0" strokeWidth={2} strokeLinecap="round" fill="none" />
          </G>
        );
      }
      // Canyon cairn with glowing paper ember
      return (
        <G>
          <Ellipse cx={28} cy={47} rx={17} ry={4.5} fill={ink} fillOpacity={0.18} />
          <Polygon points="12,46 19,26 34,22 45,46" fill="#B56A3F" stroke="#733D20" strokeWidth={1.3} strokeLinejoin="round" />
          <Polygon points="19,26 34,22 28,45" fill="#CF8356" fillOpacity={0.55} />
          <Path d="M 26 44 L 30 36 L 27 31" stroke={PAPER.goldLight} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        </G>
      );
    }

    case 'peaks': {
      if (variant === 0 || variant === 3) {
        // Origami snow-capped twin alpine peaks
        return (
          <G>
            <Ellipse cx={28} cy={48} rx={21} ry={4.2} fill={ink} fillOpacity={0.16} />
            <Polygon points="6,47 22,12 39,47" fill="#82A7C4" stroke="#4D6E8A" strokeWidth={1.2} strokeLinejoin="round" />
            <Polygon points="22,12 22,47 39,47" fill="#6F94B3" />
            <Polygon points="22,12 16,24 22,22 28,24" fill={PAPER.stickerWhite} />
            <Polygon points="26,47 38,20 50,47" fill="#789DBD" stroke="#4A6B87" strokeWidth={1.2} strokeLinejoin="round" />
            <Polygon points="38,20 34,28 38,26.5 42,28" fill={PAPER.stickerWhite} />
          </G>
        );
      }
      if (variant === 1) {
        // Frosted cut-paper evergreen
        return (
          <G>
            <Ellipse cx={28} cy={49} rx={14} ry={3.8} fill={ink} fillOpacity={0.16} />
            <Rect x={24.5} y={40} width={7} height={9} rx={1.5} fill="#768B9C" />
            <Polygon points="28,20 11,41 45,41" fill="#698FA9" stroke="#45657D" strokeWidth={1.2} strokeLinejoin="round" />
            <Polygon points="28,8 16,28 40,28" fill="#80A5C0" stroke="#4E718B" strokeWidth={1.2} strokeLinejoin="round" />
            <Path d="M 22 17 L 28 9 L 34 17 Q 28 15 22 17 Z" fill={PAPER.stickerWhite} />
          </G>
        );
      }
      // Faceted alpine paper ice crystals
      return (
        <G>
          <Ellipse cx={28} cy={48} rx={15} ry={3.8} fill={ink} fillOpacity={0.16} />
          <Polygon points="22,47 18,25 27,10 35,25 32,47" fill="#9BC6E8" stroke="#537E9F" strokeWidth={1.2} strokeLinejoin="round" />
          <Polygon points="27,10 20,25 27,45" fill="#EBF6FF" fillOpacity={0.7} />
          <Polygon points="34,47 36,30 43,22 46,32 42,47" fill="#7DAFD6" stroke="#4C7494" strokeWidth={1.1} strokeLinejoin="round" />
        </G>
      );
    }

    case 'summit':
    default: {
      if (variant === 0 || variant === 3) {
        // Floating star-stone origami monolith with golden paper rune
        return (
          <G>
            <Ellipse cx={28} cy={49} rx={13} ry={3.5} fill={ink} fillOpacity={0.18} />
            <Polygon points="28,8 40,21 36,40 28,45 20,40 16,21" fill="#8778B8" stroke="#50427E" strokeWidth={1.3} strokeLinejoin="round" />
            <Polygon points="28,8 16,21 28,28" fill="#B5A9DE" fillOpacity={0.62} />
            <Polygon points="28,18 31,24 28,30 25,24" fill={PAPER.goldLight} />
          </G>
        );
      }
      if (variant === 1) {
        // Cut-paper stone observatory arch
        return (
          <G>
            <Ellipse cx={28} cy={48} rx={19} ry={4} fill={ink} fillOpacity={0.18} />
            <Path
              d="M 11 47 L 11 26 A 17 17 0 0 1 45 26 L 45 47 L 36 47 L 36 27 A 8 8 0 0 0 20 27 L 20 47 Z"
              fill="#9284C1"
              stroke="#534680"
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
            <Polygon points="28,20 30,25 35,27 30,29 28,34 26,29 21,27 26,25" fill={PAPER.goldLight} />
          </G>
        );
      }
      // Cut-paper gold star & sparkle burst
      return (
        <G>
          <Circle cx={28} cy={28} r={14} fill="#E4DCF8" fillOpacity={0.42} />
          <Polygon
            points="28,12 31.5,22 42,25.5 31.5,29 28,39 24.5,29 14,25.5 24.5,22"
            fill={PAPER.gold}
            stroke={PAPER.goldEdge}
            strokeWidth={1}
            strokeLinejoin="round"
          />
          <Circle cx={41} cy={15} r={2.4} fill={PAPER.stickerWhite} />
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
          <Circle cx={36} cy={30} r={22} fill={haloFill} fillOpacity={0.55} />
          <Circle cx={36} cy={30} r={14} fill={sunFill} stroke={ink} strokeOpacity={0.28} strokeWidth={1.4} />
          <Path d="M 29 24 A 9 9 0 0 1 39 20" stroke={PAPER.stickerWhite} strokeWidth={2.2} strokeLinecap="round" fill="none" strokeOpacity={0.85} />
        </G>
      );
    }
    case 'summit':
      return (
        <G>
          <Path d="M 10 38 Q 25 32 39 22" stroke={PAPER.goldLight} strokeWidth={3.2} strokeLinecap="round" fill="none" strokeOpacity={0.68} />
          <Polygon
            points="42,11 45,19 53,22 45,25 42,33 39,25 31,22 39,19"
            fill={PAPER.gold}
            stroke={PAPER.goldEdge}
            strokeWidth={1.1}
          />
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
            fillOpacity={0.12}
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
 * Layered cut-paper stitched-hill biome backdrop for one region of the Adventure Map.
 */
export const BiomeScenery: React.FC<BiomeSceneryProps> = memo(function BiomeScenery({
  biome,
  width,
  height,
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeW = Math.max(120, Math.round(width));
  const safeH = Math.max(120, Math.round(height));
  const pal = BIOME_PALETTES[biome.id] ?? BIOME_PALETTES.meadow;
  const skyGradId = `bs-sky-${biome.id}-${uid}`;
  const hillGradId = `bs-hill-${biome.id}-${uid}`;

  // Build 5 overlapping organic cut-paper rolling hills sweeping down the band
  const hillConfigs: readonly { y: number; leftPeak: number; rightPeak: number; fill: string }[] = [
    { y: safeH * 0.14, leftPeak: -26, rightPeak: 18, fill: pal.hills[0] },
    { y: safeH * 0.31, leftPeak: 24, rightPeak: -30, fill: pal.hills[1] },
    { y: safeH * 0.50, leftPeak: -34, rightPeak: 22, fill: pal.hills[2] },
    { y: safeH * 0.69, leftPeak: 28, rightPeak: -26, fill: pal.hills[3] },
    { y: safeH * 0.86, leftPeak: -22, rightPeak: 24, fill: pal.hills[4] },
  ];

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID={`biome-scenery-${biome.id}`}
    >
      <Svg width={safeW} height={safeH} viewBox={`0 0 ${safeW} ${safeH}`}>
        <Defs>
          <LinearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={pal.skyTop} stopOpacity={1} />
            <Stop offset="0.55" stopColor={pal.skyMid} stopOpacity={1} />
            <Stop offset="1" stopColor={pal.skyBot} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id={hillGradId} x1="0.15" y1="0" x2="0.85" y2="1">
            <Stop offset="0" stopColor={PAPER.stickerWhite} stopOpacity={0.22} />
            <Stop offset="0.55" stopColor={pal.hills[2]} stopOpacity={0.08} />
            <Stop offset="1" stopColor={pal.shadow} stopOpacity={0.14} />
          </LinearGradient>
        </Defs>

        {/* Matte paper backdrop wash */}
        <Rect x={0} y={0} width={safeW} height={safeH} fill={`url(#${skyGradId})`} />

        {/* Overlapping layered cut-paper rolling hills with soft cast drop shadows & stitched crests */}
        {hillConfigs.map((h, idx) => {
          const y0 = Math.round(h.y);
          const c1x = Math.round(safeW * 0.28);
          const c1y = Math.round(y0 + h.leftPeak);
          const midX = Math.round(safeW * 0.52);
          const midY = Math.round(y0 + (idx % 2 === 0 ? 6 : -6));
          const c2x = Math.round(safeW * 0.78);
          const c2y = Math.round(y0 + h.rightPeak);
          const endY = Math.round(y0 + (idx % 2 === 0 ? -12 : 12));

          const crestD = `M -8 ${y0} Q ${c1x} ${c1y}, ${midX} ${midY} Q ${c2x} ${c2y}, ${safeW + 8} ${endY}`;
          const fillD = `${crestD} L ${safeW + 8} ${safeH + 8} L -8 ${safeH + 8} Z`;
          const stitchD = `M -4 ${y0 + 5.5} Q ${c1x} ${c1y + 5.5}, ${midX} ${midY + 5.5} Q ${c2x} ${c2y + 5.5}, ${safeW + 4} ${endY + 5.5}`;

          return (
            <G key={idx}>
              {/* Soft tabletop shadow cast by this cut-paper hill onto the plane beneath */}
              <Path d={fillD} fill={pal.shadow} fillOpacity={0.13} transform="translate(0, -3.5)" />
              {/* Solid matte cut-paper hill sheet */}
              <Path d={fillD} fill={h.fill} />
              {/* Warm overhead sunlight & shadow paper-plane shading */}
              <Path d={fillD} fill={`url(#${hillGradId})`} />
              {/* Subtle top-edge paper catchlight */}
              <Path d={crestD} fill="none" stroke={PAPER.stickerWhite} strokeOpacity={0.34} strokeWidth={1.3} />
              {/* Saddle-stitched dashed thread seam tracing inside the hill ridge */}
              <Path
                d={stitchD}
                fill="none"
                stroke={pal.stitch}
                strokeOpacity={0.68}
                strokeWidth={1.3}
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
            </G>
          );
        })}

        {/* Celestial cut-paper emblem tucked in upper right */}
        <G transform={`translate(${safeW - 68}, 10)`}>
          {renderSkyEmblem(biome.id, pal.shadow)}
        </G>

        {/* Quiet origami rocks & grass tufts giving hills tactile rhythm */}
        {ACCENT_SLOTS.map(([xf, yf, kind, sc], idx) => {
          const ax = Math.round(xf * safeW);
          const ay = Math.round(yf * safeH);
          if (kind === 'rock') {
            return (
              <G key={`acc-${idx}`} opacity={0.78} transform={`translate(${ax}, ${ay}) scale(${sc})`}>
                <Ellipse cx={1} cy={5.5} rx={10} ry={2.8} fill={pal.shadow} fillOpacity={0.16} />
                <Polygon points="-9,5 -3,-4 6,-2 10,5" fill={pal.rockLight} stroke={pal.shadow} strokeOpacity={0.28} strokeWidth={0.8} strokeLinejoin="round" />
                <Polygon points="-3,-4 6,-2 2,5 -9,5" fill={pal.rockDark} fillOpacity={0.45} />
              </G>
            );
          }
          return (
            <G key={`acc-${idx}`} opacity={0.75} transform={`translate(${ax}, ${ay}) scale(${sc})`}>
              <Path
                d="M -7 4 L -4 -4 L -1 4 M 0 4 L 3 -5 L 6 4 M 5 4 L 8 -2 L 10 4"
                fill="none"
                stroke={pal.tuft}
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </G>
          );
        })}

        {/* Layered cut-paper storybook props hugging the left & right margins */}
        {PROP_SLOTS.map(([xf, yf, scale, variant], i) => {
          const px = Math.round(xf * safeW - 28 * scale);
          const py = Math.round(yf * safeH - 28 * scale);
          return (
            <G
              key={i}
              opacity={0.86}
              transform={`translate(${px}, ${py}) scale(${scale})`}
            >
              {renderBiomeProp(biome.id, variant, pal.shadow)}
            </G>
          );
        })}
      </Svg>
    </View>
  );
});

export default BiomeScenery;
