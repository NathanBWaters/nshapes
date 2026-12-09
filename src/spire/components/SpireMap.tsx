/**
 * Starfall Summit — Branching Act Map.
 *
 * Renders the 7-row branching climb DAG from Bottom (Row 0 Entrance) upward to
 * the Top (Row 6 Act Boss) with crisp SVG connecting lines, color-coded node
 * badges, bobbing reachable choices, and Act Boss preview.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import {
  CorrugatedPedestal,
  CraftIcon,
  PaperRibbon,
  PaperSticker,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
  type CraftIconName,
} from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { IDLE_LOOP } from '@/utils/motion';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay } from '@/adventure/data/foes';
import type { BiomeId } from '@/adventure/types';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import { FoeAbilityCard, HazardNotices, ShadingSurgeNotice } from '@/adventure/components/SharedCards';
import { Bob, Eyebrow, Skulls } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { scaleFoeHpForParty, spireEncounterLoadout } from '../engine/bridge';
import { reachableNodeIds } from '../engine/mapGen';
import type { SpireCoopMapVotes, SpireNode, SpireNodeKind, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';
import { SpireModalShell, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';
import { SpotlightHelpButton, useSpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';

interface Props {
  run: SpireRun;
  onSelectNode: (nodeId: string) => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  coopVotes?: SpireCoopMapVotes;
}

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG = isSvgEl(Svg);
const HAS_PATH = isSvgEl(Path);
const HAS_POLYGON = isSvgEl(Polygon);
const HAS_RECT = isSvgEl(Rect);
const HAS_CIRCLE = isSvgEl(Circle);
const HAS_ELLIPSE = isSvgEl(Ellipse);
const HAS_LINE = isSvgEl(Line);
const HAS_G = isSvgEl(G);
const HAS_GRADIENT = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

const KRAFT_TILE_RIM = '#C49D6A';

/** Builds an 8-vertex corner-notched cardstock plaque polygon matching CorrugatedPedestal. */
function notchedRimPoints(x: number, y: number, w: number, h: number, cut: number): string {
  const c = Math.max(3, Math.min(cut, Math.min(w, h) * 0.28));
  return [
    `${(x + c).toFixed(1)},${y.toFixed(1)}`,
    `${(x + w - c).toFixed(1)},${y.toFixed(1)}`,
    `${(x + w).toFixed(1)},${(y + c).toFixed(1)}`,
    `${(x + w).toFixed(1)},${(y + h - c).toFixed(1)}`,
    `${(x + w - c).toFixed(1)},${(y + h).toFixed(1)}`,
    `${(x + c).toFixed(1)},${(y + h).toFixed(1)}`,
    `${x.toFixed(1)},${(y + h - c).toFixed(1)}`,
    `${x.toFixed(1)},${(y + c).toFixed(1)}`,
  ].join(' ');
}

const NODE_STYLE: Record<
  SpireNodeKind,
  { label: string; craftIcon: CraftIconName; craftSize: number; top: string; rim: string; fg: string }
> = {
  skirmish: {
    label: 'Battle',
    craftIcon: 'swords',
    craftSize: 29,
    top: '#F7EEDB',
    rim: KRAFT_TILE_RIM,
    fg: '#2A1E15',
  },
  elite: {
    label: 'Elite',
    craftIcon: 'skull',
    craftSize: 30,
    top: '#D9564E',
    rim: KRAFT_TILE_RIM,
    fg: '#230A09',
  },
  shop: {
    label: 'Shop',
    craftIcon: 'coin',
    craftSize: 29,
    top: '#F0C042',
    rim: KRAFT_TILE_RIM,
    fg: '#2A1E15',
  },
  campfire: {
    label: 'Campfire',
    craftIcon: 'campfire',
    craftSize: 30,
    top: '#E68542',
    rim: KRAFT_TILE_RIM,
    fg: '#291509',
  },
  event: {
    label: 'Mystery',
    craftIcon: 'question',
    craftSize: 29,
    top: '#6FA8DC',
    rim: KRAFT_TILE_RIM,
    fg: '#122638',
  },
  treasure: {
    label: 'Vault',
    craftIcon: 'vault-chest',
    craftSize: 29,
    top: '#52A6A0',
    rim: KRAFT_TILE_RIM,
    fg: '#0E2825',
  },
  boss: {
    label: 'FINAL BOSS',
    craftIcon: 'skull',
    craftSize: 31,
    top: '#F6CA32',
    rim: KRAFT_TILE_RIM,
    fg: '#2B1F16',
  },
};

interface MapBiomePalette {
  base: string;
  band1: string;
  band2: string;
  band3: string;
  band4: string;
  band5: string;
  hillShadow: string;
  treeLight: string;
  treeMid: string;
  treeDark: string;
  fernLight: string;
  fernDark: string;
  leafFill: string;
  leafStroke: string;
  accentFlower: string;
  flowerAlt: string;
  capColor: string;
  capDark: string;
}

const MAP_BIOME_PALETTES: Record<BiomeId, MapBiomePalette> = {
  woods: {
    base: '#446342',
    band1: '#486B46',
    band2: '#648952',
    band3: '#83A260',
    band4: '#98B272',
    band5: '#729457',
    hillShadow: '#1A2D15',
    treeLight: '#7BA167',
    treeMid: '#51794D',
    treeDark: '#36583A',
    fernLight: '#88AA6C',
    fernDark: '#476B42',
    leafFill: '#B9CE89',
    leafStroke: '#436137',
    accentFlower: '#FAF3E4',
    flowerAlt: '#F5D5CE',
    capColor: '#C85E3E',
    capDark: '#953D24',
  },
  meadow: {
    base: '#4C6E48',
    band1: '#5F8453',
    band2: '#769B5E',
    band3: '#92B271',
    band4: '#A1BD7E',
    band5: '#7CA063',
    hillShadow: '#1C2F16',
    treeLight: '#7DA568',
    treeMid: '#588251',
    treeDark: '#3C623F',
    fernLight: '#8CB06E',
    fernDark: '#4E7447',
    leafFill: '#CCE094',
    leafStroke: '#4A6B3C',
    accentFlower: '#FAF2DA',
    flowerAlt: '#F6D4DC',
    capColor: '#C86043',
    capDark: '#964028',
  },
  canyon: {
    base: '#683C28',
    band1: '#845036',
    band2: '#A26846',
    band3: '#BE8257',
    band4: '#CF9A6A',
    band5: '#AC734C',
    hillShadow: '#2A140B',
    treeLight: '#7F915B',
    treeMid: '#5D6E44',
    treeDark: '#404E31',
    fernLight: '#8D9C61',
    fernDark: '#59673E',
    leafFill: '#E2C186',
    leafStroke: '#6E4528',
    accentFlower: '#FCE48F',
    flowerAlt: '#F5C4AE',
    capColor: '#B8472D',
    capDark: '#872D1A',
  },
  peaks: {
    base: '#364F66',
    band1: '#4C6A84',
    band2: '#6687A2',
    band3: '#85A4BC',
    band4: '#A4BFD2',
    band5: '#7494AE',
    hillShadow: '#14202C',
    treeLight: '#658A9B',
    treeMid: '#436576',
    treeDark: '#2A4454',
    fernLight: '#7A9EAE',
    fernDark: '#466A7A',
    leafFill: '#DFECF5',
    leafStroke: '#415E73',
    accentFlower: '#FBF6EA',
    flowerAlt: '#D8EBF9',
    capColor: '#527B9D',
    capDark: '#365674',
  },
  summit: {
    base: '#221F3C',
    band1: '#312C54',
    band2: '#443D6C',
    band3: '#5B5186',
    band4: '#70649C',
    band5: '#4D4478',
    hillShadow: '#0D0B1B',
    treeLight: '#554D84',
    treeMid: '#3A3363',
    treeDark: '#211C40',
    fernLight: '#7469A8',
    fernDark: '#443C72',
    leafFill: '#E3D0F7',
    leafStroke: '#43386B',
    accentFlower: '#F8DC74',
    flowerAlt: '#E2C6F8',
    capColor: '#A162CE',
    capDark: '#743E9E',
  },
};

const ROW_H = 92;
const TOP_PAD = 42;
const BOSS_ROW_EXTRA = 34;
const SCROLL_HEADER_LEAD = 58;
const SCROLL_PAD_BOTTOM = 62;

/** Multi-tier 3D folded origami cut-paper pine tree with vertical ridge shade & ground shadow. */
function renderOrigamiPine(
  key: string,
  x: number,
  y: number,
  scale: number,
  p: MapBiomePalette,
): React.ReactNode {
  if (!HAS_G || !HAS_POLYGON) return null;
  return (
    <G key={key} transform={`translate(${x}, ${y}) scale(${scale})`}>
      {/* Soft oval ground cast shadow */}
      {HAS_ELLIPSE && (
        <Ellipse cx={2} cy={52} rx={20} ry={6} fill={p.hillShadow} fillOpacity={0.28} />
      )}
      {/* Shaded wooden paper trunk */}
      {HAS_RECT && (
        <>
          <Rect x={-4} y={35} width={8} height={17} rx={1.5} fill="#7B5232" />
          <Rect x={0} y={35} width={4} height={17} rx={1} fill="#56371F" />
        </>
      )}
      {/* Tier 1 (lowest wide cone) + drop shadow */}
      <Polygon points="2,10 24,42 -20,42" fill={p.hillShadow} fillOpacity={0.22} />
      <Polygon points="0,7 22,39 -22,39" fill={p.treeDark} />
      <Polygon points="0,7 0,39 -22,39" fill={p.treeMid} />
      {/* Tier 2 (middle cone) + cast shadow onto Tier 1 */}
      <Polygon points="2,-4 20,25 -16,25" fill={p.hillShadow} fillOpacity={0.24} />
      <Polygon points="0,-7 18,22 -18,22" fill={p.treeMid} />
      <Polygon points="0,-7 0,22 -18,22" fill={p.treeLight} />
      {/* Tier 3 (crown apex) + cast shadow onto Tier 2 */}
      <Polygon points="1.5,-17 14,6 -11,6" fill={p.hillShadow} fillOpacity={0.22} />
      <Polygon points="0,-20 13,4 -13,4" fill={p.treeMid} />
      <Polygon points="0,-20 0,4 -13,4" fill={p.treeLight} />
    </G>
  );
}

/** Detailed multi-leaflet cut-paper fern frond with subtle drop shadow. */
function renderPaperFern(
  key: string,
  x: number,
  y: number,
  scale: number,
  angleDeg: number,
  p: MapBiomePalette,
): React.ReactNode {
  if (!HAS_G || !HAS_PATH) return null;
  const frondD = [
    'M 0 32 Q -2 12 0 -22',
    'M 0 24 Q -10 21 -14 15 Q -7 16 0 20',
    'M 0 24 Q 10 21 14 15 Q 7 16 0 20',
    'M 0 15 Q -11 11 -15 4 Q -7 6 0 10',
    'M 0 15 Q 11 11 15 4 Q 7 6 0 10',
    'M 0 6 Q -10 1 -13 -6 Q -6 -3 0 1',
    'M 0 6 Q 10 1 13 -6 Q 6 -3 0 1',
    'M 0 -3 Q -8 -8 -10 -14 Q -4 -11 0 -7',
    'M 0 -3 Q 8 -8 10 -14 Q 4 -11 0 -7',
    'M 0 -11 Q -5 -16 -6 -21 Q -2 -18 0 -14',
    'M 0 -11 Q 5 -16 6 -21 Q 2 -18 0 -14',
  ].join(' ');

  return (
    <G key={key} transform={`translate(${x}, ${y}) rotate(${angleDeg}) scale(${scale})`}>
      <Path
        d={frondD}
        fill={p.hillShadow}
        fillOpacity={0.2}
        stroke={p.hillShadow}
        strokeOpacity={0.18}
        strokeWidth={1.6}
        transform="translate(2.2, 3)"
      />
      <Path d={frondD} fill={p.fernLight} stroke={p.fernDark} strokeWidth={1.3} strokeLinejoin="round" />
      <Path d="M 0 32 Q -1.5 12 0 -21" fill="none" stroke={p.fernDark} strokeWidth={1.4} strokeLinecap="round" />
    </G>
  );
}

/** Red-capped white-spotted cut-paper mushroom with shaded cream stem. */
function renderPaperMushroom(
  key: string,
  x: number,
  y: number,
  scale: number,
  p: MapBiomePalette,
): React.ReactNode {
  if (!HAS_G || !HAS_PATH) return null;
  return (
    <G key={key} transform={`translate(${x}, ${y}) scale(${scale})`}>
      {HAS_ELLIPSE && (
        <Ellipse cx={1} cy={15} rx={11} ry={3.4} fill={p.hillShadow} fillOpacity={0.24} />
      )}
      {/* Shaded plump cream stem */}
      <Path
        d="M -4.2 4 C -4.6 9 -5.4 13.2 -3.4 14.8 H 3.8 C 5.4 13.2 4.6 9 4.2 4 Z"
        fill="#F4EBD8"
        stroke="#8B7356"
        strokeWidth={0.9}
      />
      <Path d="M 0.5 4.5 H 4 C 4.5 9.2 5 13 3.5 14.4 H 0.4 Z" fill="#DAC9AA" />
      {/* Soft cap underside shadow */}
      {HAS_ELLIPSE && (
        <Ellipse cx={0} cy={6.2} rx={10.5} ry={2.4} fill={p.hillShadow} fillOpacity={0.22} />
      )}
      {/* Red/terracotta domed paper cap */}
      <Path
        d="M -12 5.6 C -11.5 -5.8 -5.5 -10.5 0 -10.5 C 5.5 -10.5 11.5 -5.8 12 5.6 C 6 7.4 -6 7.4 -12 5.6 Z"
        fill={p.capColor}
        stroke="#5E2616"
        strokeWidth={0.95}
      />
      {/* Right shaded half of cap */}
      <Path
        d="M 1.4 -10.2 C 6.6 -9.4 11.2 -4.8 11.7 5.4 C 7.6 6.6 3.6 6.8 1.2 6.8 C 3.4 2.2 3.8 -4.4 1.4 -10.2 Z"
        fill={p.capDark}
        fillOpacity={0.62}
      />
      {/* Crisp white-cream paper spots */}
      {HAS_CIRCLE && (
        <>
          <Circle cx={-5.2} cy={-1.8} r={2.2} fill="#FFFDF6" />
          <Circle cx={2.2} cy={-4.6} r={1.8} fill="#FFFDF6" />
          <Circle cx={6.4} cy={1.2} r={1.55} fill="#FFFDF6" />
          <Circle cx={-1.2} cy={2.4} r={1.25} fill="#FFFDF6" />
        </>
      )}
    </G>
  );
}

/** Faceted 3D grey origami rock with distinct sunlit, mid, and dark shaded planes. */
function renderOrigamiRock(
  key: string,
  x: number,
  y: number,
  scale: number,
  flip = false,
): React.ReactNode {
  if (!HAS_G || !HAS_POLYGON) return null;
  const sx = flip ? -scale : scale;
  return (
    <G key={key} transform={`translate(${x}, ${y}) scale(${sx}, ${scale})`}>
      {HAS_ELLIPSE && (
        <Ellipse cx={14} cy={17} rx={14} ry={4} fill="#1A2218" fillOpacity={0.24} />
      )}
      {/* Main rock contour */}
      <Polygon points="1,15 7,4 19,2 28,9 26,17 4,17" fill="#B2ACA1" stroke="#6E685E" strokeWidth={0.85} strokeLinejoin="round" />
      {/* Sunlit upper-left facet */}
      <Polygon points="7,4 19,2 15,10 1,15" fill="#D5D0C6" />
      {/* Deep right shadow facet */}
      <Polygon points="19,2 28,9 26,17 15,10" fill="#8A847A" />
      {/* Lower beveled base shadow */}
      <Polygon points="1,15 15,10 26,17 4,17" fill="#9E988E" />
    </G>
  );
}

/** Cut-paper grass tuft fan casting a crisp directional shadow. */
function renderGrassTuft(
  key: string,
  x: number,
  y: number,
  scale: number,
  p: MapBiomePalette,
): React.ReactNode {
  if (!HAS_G || !HAS_PATH) return null;
  const bladesD =
    'M -12 12 L -16 -2 L -7 9 L -8 -7 L -1 8 L 2 -9 L 5 8 L 12 -4 L 10 10 L 17 2 L 13 12 Z';
  return (
    <G key={key} transform={`translate(${x}, ${y}) scale(${scale})`}>
      <Path d={bladesD} fill={p.hillShadow} fillOpacity={0.2} transform="translate(1.8, 2.2)" />
      <Path d={bladesD} fill={p.treeDark} />
      <Path
        d="M -9 12 L -11 0 L -4 10 L -1 -5 L 2 10 L 9 -1 L 8 12 Z"
        fill={p.fernLight}
        fillOpacity={0.72}
      />
    </G>
  );
}

/** 5-petal cream/blush cut-paper wildflower with leafy stem & golden center. */
function renderWildflower(
  key: string,
  x: number,
  y: number,
  scale: number,
  p: MapBiomePalette,
  alt = false,
): React.ReactNode {
  if (!HAS_G || !HAS_CIRCLE || !HAS_PATH) return null;
  const petal = alt ? p.flowerAlt : p.accentFlower;
  return (
    <G key={key} transform={`translate(${x}, ${y}) scale(${scale})`}>
      {/* Curved stem + basal paper leaves */}
      <Path d="M 0 5 Q -1 16 1 26" fill="none" stroke={p.treeDark} strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M 0 18 Q -9 14 -11 20 Q -5 23 0 21 Z" fill={p.fernLight} stroke={p.treeDark} strokeWidth={0.75} />
      <Path d="M 0.5 16 Q 9 12 11 18 Q 5 21 0.5 19 Z" fill={p.fernDark} stroke={p.treeDark} strokeWidth={0.75} />
      {/* Soft flower head shadow */}
      <Circle cx={1.5} cy={1.8} r={7.2} fill={p.hillShadow} fillOpacity={0.2} />
      {/* 5 rounded cut-paper petals */}
      <Circle cx={0} cy={-5.2} r={3.6} fill={petal} stroke="#C7B296" strokeWidth={0.65} />
      <Circle cx={5} cy={-1.6} r={3.6} fill={petal} stroke="#C7B296" strokeWidth={0.65} />
      <Circle cx={3.1} cy={4.2} r={3.6} fill={petal} stroke="#C7B296" strokeWidth={0.65} />
      <Circle cx={-3.1} cy={4.2} r={3.6} fill={petal} stroke="#C7B296" strokeWidth={0.65} />
      <Circle cx={-5} cy={-1.6} r={3.6} fill={petal} stroke="#C7B296" strokeWidth={0.65} />
      {/* Golden-amber stamen button */}
      <Circle cx={0} cy={0} r={2.9} fill="#F2BA3B" stroke="#9A5B14" strokeWidth={0.85} />
      <Circle cx={-0.7} cy={-0.8} r={0.9} fill="#FFF6C8" />
    </G>
  );
}

/** Dainty cut-paper sage leaf cluster accent tucked cleanly at diagonal dashed path crossings. */
function renderCrossingLeafSprig(
  key: string,
  x: number,
  y: number,
  p: MapBiomePalette,
): React.ReactNode {
  if (!HAS_G || !HAS_PATH) return null;
  return (
    <G key={key} transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}>
      {/* Tiny soft cast shadow */}
      <Path
        d="M 0 -2 Q -6 -8 -9 -6 Q -7 -1 0 0 M 0 -2 Q 6 -8 9 -6 Q 7 -1 0 0 M 0 2 Q -6 8 -9 6 Q -7 1 0 0 M 0 2 Q 6 8 9 6 Q 7 1 0 0"
        fill={p.hillShadow}
        fillOpacity={0.22}
        transform="translate(0.8, 1.4)"
      />
      {/* 4 delicate paired cut-paper sage leaves */}
      <Path
        d="M -1 -1 Q -6.5 -7.5 -9.5 -5.5 Q -7 -0.8 -1 0 Z M 1 -1 Q 6.5 -7.5 9.5 -5.5 Q 7 -0.8 1 0 Z"
        fill={p.leafFill}
        stroke={p.leafStroke}
        strokeWidth={0.75}
        strokeLinejoin="round"
      />
      <Path
        d="M -1 1 Q -6.5 7.5 -9.5 5.5 Q -7 0.8 -1 0 Z M 1 1 Q 6.5 7.5 9.5 5.5 Q 7 0.8 1 0 Z"
        fill={p.fernLight}
        stroke={p.leafStroke}
        strokeWidth={0.75}
        strokeLinejoin="round"
      />
    </G>
  );
}

/** Layered Paper Mario cardstock biome hills + directional cast shadows + lush edge diorama flora. */
const MapPaperTerrain: React.FC<{ biomeId: BiomeId }> = React.memo(function MapPaperTerrain({ biomeId }) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const p = MAP_BIOME_PALETTES[biomeId] ?? MAP_BIOME_PALETTES.woods;

  // Overlapping forest-to-olive cardstock hills & protruding edge knolls (zero loud white cartoon strokes)
  // Negative shadowY casts depth upward onto distant hills; positive shadowY casts downward from overhanging ridges!
  const hills: readonly { d: string; fill: string; shadowY: number }[] = [
    // Warm sunlit sage valley base sweeps
    { d: 'M 0 38 Q 108 16 196 46 Q 292 78 380 34 L 380 760 L 0 760 Z', fill: p.band3, shadowY: -5 },
    { d: 'M 0 128 Q 92 88 214 146 Q 312 192 380 122 L 380 760 L 0 760 Z', fill: p.band4, shadowY: -6 },
    // Deep pine canopy ridges overhanging top-left & top-right under Act ribbon
    { d: 'M 0 0 L 142 0 Q 98 58 0 92 Z', fill: p.band1, shadowY: 6 },
    { d: 'M 380 0 L 222 0 Q 272 68 380 112 Z', fill: p.band1, shadowY: 6 },
    // Protruding mid-left & mid-right deep forest cardstock knolls (`t4_out_02.jpg`)
    { d: 'M 0 218 Q 74 198 134 268 Q 96 336 0 348 Z', fill: p.band2, shadowY: 6 },
    { d: 'M 380 236 Q 292 216 228 296 Q 288 364 380 356 Z', fill: p.band1, shadowY: 6 },
    // Lower sweeping layered olive & emerald meadows
    { d: 'M 0 366 Q 112 328 220 384 Q 308 426 380 374 L 380 760 L 0 760 Z', fill: p.band5, shadowY: -5 },
    { d: 'M 0 478 Q 96 446 210 502 Q 304 548 380 486 L 380 760 L 0 760 Z', fill: p.band4, shadowY: -5 },
    { d: 'M 0 584 Q 118 552 232 606 Q 316 644 380 594 L 380 760 L 0 760 Z', fill: p.band3, shadowY: -5 },
    // Foreground dark-forest framing floor mounds at bottom-left & bottom-right
    { d: 'M 0 676 Q 108 656 178 760 L 0 760 Z', fill: p.band1, shadowY: -5 },
    { d: 'M 380 670 Q 282 652 212 760 L 380 760 Z', fill: p.band1, shadowY: -5 },
  ];

  // Subtle matte paper fiber speckles across the cardstock surface
  const speckles: readonly [number, number, number, string][] = [
    [68, 92, 1.3, '#223318'],
    [154, 138, 1.1, '#F6EDDC'],
    [282, 114, 1.4, '#223318'],
    [98, 242, 1.2, '#F6EDDC'],
    [244, 218, 1.3, '#223318'],
    [168, 344, 1.1, '#F6EDDC'],
    [304, 392, 1.3, '#223318'],
    [82, 466, 1.2, '#F6EDDC'],
    [224, 526, 1.4, '#223318'],
    [144, 628, 1.2, '#F6EDDC'],
    [288, 654, 1.3, '#223318'],
    [194, 718, 1.2, '#F6EDDC'],
  ];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {HAS_SVG && (
        <Svg width="100%" height="100%" viewBox="0 0 380 760" preserveAspectRatio="none">
          {HAS_GRADIENT && (
            <Defs>
              <LinearGradient id={`mp-crease-${uid}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#1A130D" stopOpacity="0" />
                <Stop offset="0.46" stopColor="#1A130D" stopOpacity="0.065" />
                <Stop offset="0.52" stopColor="#FFFDF7" stopOpacity="0.06" />
                <Stop offset="1" stopColor="#1A130D" stopOpacity="0" />
              </LinearGradient>
            </Defs>
          )}

          {/* Deep base forest/peak cardstock */}
          {HAS_RECT && <Rect x="0" y="0" width="380" height="760" fill={p.base} />}

          {/* Layered Paper Mario cardstock hills casting rich grounded shadows + subtle paper cut-edge rim */}
          {HAS_PATH &&
            hills.map((h, idx) => (
              <React.Fragment key={`hill-${idx}`}>
                <Path
                  d={h.d}
                  fill={p.hillShadow}
                  fillOpacity={0.25}
                  transform={`translate(0, ${h.shadowY})`}
                />
                <Path
                  d={h.d}
                  fill={p.hillShadow}
                  fillOpacity={0.4}
                  transform={`translate(0, ${h.shadowY > 0 ? 3.2 : -3.2})`}
                />
                <Path
                  d={h.d}
                  fill={h.fill}
                  stroke={p.hillShadow}
                  strokeOpacity={0.3}
                  strokeWidth={1.15}
                />
              </React.Fragment>
            ))}

          {/* Delicate dashed craft stitching tracing sweeping forest hill crests */}
          {HAS_PATH && (
            <G fill="none" stroke="#FAF3DF" strokeOpacity={0.22} strokeWidth={1.1} strokeDasharray="5 4">
              <Path d="M 8 134 Q 94 94 214 152 Q 312 198 374 128" />
              <Path d="M 8 372 Q 112 334 220 390 Q 308 432 374 380" />
              <Path d="M 8 590 Q 118 558 232 612 Q 316 650 374 600" />
            </G>
          )}

          {/* Tactile cardstock speckles */}
          {HAS_CIRCLE &&
            speckles.map(([cx, cy, r, fill], idx) => (
              <Circle key={`sp-${idx}`} cx={cx} cy={cy} r={r} fill={fill} fillOpacity={0.14} />
            ))}

          {/* Lush framing 3D origami cut-paper pine groves down BOTH left & right edges + bottom floor */}
          {renderOrigamiPine('pine-tl', 14, 72, 1.06, p)}
          {renderOrigamiPine('pine-tr', 366, 92, 1.18, p)}
          {renderOrigamiPine('pine-ul', 16, 198, 1.18, p)}
          {renderOrigamiPine('pine-mr1', 368, 224, 1.22, p)}
          {renderOrigamiPine('pine-ml', 10, 326, 1.02, p)}
          {renderOrigamiPine('pine-mr2', 370, 352, 1.04, p)}
          {renderOrigamiPine('pine-ll', 12, 566, 1.12, p)}
          {renderOrigamiPine('pine-lr', 370, 560, 1.08, p)}
          {renderOrigamiPine('pine-bl', 16, 694, 1.26, p)}
          {renderOrigamiPine('pine-br', 364, 692, 1.26, p)}

          {/* Detailed cut-paper fern fronds framing forest edges & scenic bottom floor */}
          {renderPaperFern('fern-ul', 26, 142, 0.88, -18, p)}
          {renderPaperFern('fern-ur', 352, 168, 0.84, 22, p)}
          {renderPaperFern('fern-mr', 350, 294, 0.92, 24, p)}
          {renderPaperFern('fern-ml', 24, 398, 0.88, -20, p)}
          {renderPaperFern('fern-lr', 352, 466, 1.08, 16, p)}
          {renderPaperFern('fern-ll', 22, 514, 1.02, -22, p)}
          {renderPaperFern('fern-bl', 48, 722, 1.02, 24, p)}
          {renderPaperFern('fern-br', 330, 722, 1.02, -24, p)}

          {/* Cut-paper grass tuft fans perched along hills & bottom floor */}
          {renderGrassTuft('tuft-1', 26, 118, 0.82, p)}
          {renderGrassTuft('tuft-2', 118, 246, 0.84, p)}
          {renderGrassTuft('tuft-3', 246, 298, 0.92, p)}
          {renderGrassTuft('tuft-4', 24, 384, 0.94, p)}
          {renderGrassTuft('tuft-5', 22, 616, 0.88, p)}
          {renderGrassTuft('tuft-6', 356, 614, 0.84, p)}
          {renderGrassTuft('tuft-7', 108, 738, 0.92, p)}
          {renderGrassTuft('tuft-8', 292, 740, 0.86, p)}

          {/* Red-capped white-spotted paper mushrooms & faceted grey origami rocks */}
          {renderPaperMushroom('mush-mr', 344, 336, 1.05, p)}
          {renderOrigamiRock('rock-mr', 352, 340, 0.94)}
          {renderOrigamiRock('rock-ll', 2, 496, 1.06, true)}
          {renderOrigamiRock('rock-lr', 348, 516, 1.1)}
          {renderOrigamiRock('rock-bl', 96, 714, 0.96)}
          {renderOrigamiRock('rock-bl2', 118, 724, 0.64, true)}
          {renderPaperMushroom('mush-bot-big', 252, 714, 1.0, p)}
          {renderPaperMushroom('mush-bot-sm', 235, 724, 0.72, p)}

          {/* Petalled cream/blush wildflowers */}
          {renderWildflower('flw-mr', 360, 412, 1.02, p, false)}
          {renderWildflower('flw-ll', 16, 466, 0.96, p, true)}
          {renderWildflower('flw-ul', 22, 266, 0.84, p, false)}

          {/* Ultra-subtle vertical paper-map fold crease down center */}
          {HAS_RECT && HAS_GRADIENT && (
            <Rect x="183" y="0" width="14" height="760" fill={`url(#mp-crease-${uid})`} />
          )}
        </Svg>
      )}
      <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" />
    </View>
  );
});

const SpireMap: React.FC<Props> = ({ run, onSelectNode, onReorderWeapon, onSelectEvolution, coopVotes }) => {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<ScrollView>(null);
  const didInitialScrollRef = useRef(false);
  const lastActRef = useRef(run.map.act);
  const [canvasW, setCanvasW] = useState(340);
  const [viewH, setViewH] = useState(0);
  const [bossModalOpen, setBossModalOpen] = useState(false);
  const { map } = run;
  const biome = getBiome(map.biome);
  const reachable = useMemo(() => new Set(reachableNodeIds(map, run.currentNodeId)), [map, run.currentNodeId]);

  // Boss sits at the top (y = TOP_PAD + 22); Row 0 (Entrance) at the bottom with scenic forest floor below
  const totalH = TOP_PAD + BOSS_ROW_EXTRA + Math.max(0, map.rows - 1) * ROW_H + 96;
  const centerX = (col: number, isBoss: boolean) => {
    if (isBoss) return canvasW / 2;
    const margin = Math.max(54, canvasW * 0.175);
    const span = Math.max(100, canvasW - margin * 2);
    return margin + (span * col) / Math.max(1, map.cols - 1);
  };
  const centerY = (row: number) => {
    const inv = map.rows - 1 - row;
    return TOP_PAD + (inv === 0 ? 22 : BOSS_ROW_EXTRA + inv * ROW_H);
  };

  // Auto-scroll to the player's next reachable row, snapping cleanly onto an inter-row gap
  // strictly below the previous row's bottom bevel so NO sliver/tan bracket ever peeks at top!
  const targetRow = useMemo(() => {
    const nextNode = map.nodes.find(n => reachable.has(n.id));
    return nextNode ? nextNode.row : 0;
  }, [map.nodes, reachable]);

  useEffect(() => {
    if (viewH <= 0) return;
    const contentH = SCROLL_HEADER_LEAD + totalH + SCROLL_PAD_BOTTOM;
    const maxScroll = Math.max(0, contentH - viewH);
    const desiredBottom =
      SCROLL_HEADER_LEAD + centerY(targetRow) + (targetRow === 0 ? 104 : Math.round(viewH * 0.35));
    const minScrollForTarget = Math.max(0, desiredBottom - viewH);
    let snappedY = Math.min(minScrollForTarget, maxScroll);
    for (let r = map.rows - 1; r >= 0; r--) {
      const isRowBoss = r === map.rows - 1;
      const rowTileTop = SCROLL_HEADER_LEAD + centerY(r) - (isRowBoss ? 35 : 27);
      const prevRowBottom =
        r + 1 < map.rows
          ? SCROLL_HEADER_LEAD + centerY(r + 1) + (r + 1 === map.rows - 1 ? 46 : 38)
          : 0;
      const cleanGapY = Math.max(0, rowTileTop - 16, prevRowBottom > 0 ? prevRowBottom + 12 : 0);
      if (cleanGapY >= minScrollForTarget && cleanGapY <= maxScroll) {
        snappedY = cleanGapY;
        break;
      }
    }
    const actChanged = lastActRef.current !== map.act;
    const shouldAnimate = didInitialScrollRef.current && !actChanged && !reducedMotion;
    didInitialScrollRef.current = true;
    lastActRef.current = map.act;
    scrollRef.current?.scrollTo({ y: snappedY, animated: shouldAnimate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewH, map.act, map.rows, targetRow, reducedMotion]);

  const nodeById = useMemo(() => new Map(map.nodes.map(n => [n.id, n])), [map.nodes]);
  const bossNode = map.nodes.find(n => n.kind === 'boss');
  const bossEncounter = bossNode?.encounter ?? null;
  const bossFoeDef = bossEncounter?.foes[0] ?? null;
  const bossFoe = bossFoeDef ? foeDisplay(bossFoeDef) : null;
  const bossLoadout = useMemo(
    () => (bossModalOpen && bossEncounter ? spireEncounterLoadout(run, bossEncounter) : null),
    [bossModalOpen, bossEncounter, run]
  );
  const spotlight = useAutoSpotlight({
    tourId: 'spire_map_intro',
    speaker: run.fighter,
    enabled: !coopVotes && !bossModalOpen && run.floor <= 0,
    delayMs: 420,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });
  const spotlightActive = Boolean(spotlight?.isActive);
  const firstReachableNodeId = useMemo(
    () => map.nodes.find(n => reachable.has(n.id))?.id ?? null,
    [map.nodes, reachable]
  );
  const palette = MAP_BIOME_PALETTES[map.biome] ?? MAP_BIOME_PALETTES.woods;

  // Precompute exact geometric X-crossings between adjacent-row diagonal edges for dainty leaf accents
  const trailCrossings = useMemo(() => {
    const segs: { row: number; x1: number; y1: number; x2: number; y2: number; fromCol: number; toCol: number }[] = [];
    for (const from of map.nodes) {
      if (from.kind === 'boss') continue;
      for (const toId of from.next) {
        const to = nodeById.get(toId);
        if (!to || to.kind === 'boss' || to.row !== from.row + 1) continue;
        if (from.col === to.col) continue;
        segs.push({
          row: from.row,
          x1: centerX(from.col, false),
          y1: centerY(from.row),
          x2: centerX(to.col, false),
          y2: centerY(to.row),
          fromCol: from.col,
          toCol: to.col,
        });
      }
    }
    const pts: { key: string; x: number; y: number }[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i];
      for (let j = i + 1; j < segs.length; j++) {
        const b = segs[j];
        if (a.row !== b.row) continue;
        if ((a.fromCol - b.fromCol) * (a.toCol - b.toCol) < 0) {
          const ix = (a.x1 + a.x2 + b.x1 + b.x2) / 4;
          const iy = (a.y1 + a.y2) / 2;
          const k = `${Math.round(ix)}-${Math.round(iy)}`;
          if (!seen.has(k)) {
            seen.add(k);
            pts.push({ key: k, x: ix, y: iy });
          }
        }
      }
    }
    return pts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.nodes, nodeById, canvasW, map.cols, map.rows]);

  return (
    <View style={[st.root, { backgroundColor: palette.base }]} testID="spire-map">
      {/* Layered Cut-Paper Biome Hills & Edge Botanicals */}
      <MapPaperTerrain biomeId={map.biome} />

      {/* Top Sleek Arched Stitched Act Ribbon + Help + Twine-Hung Boss Plaque */}
      <SpireStaggerItem key={`act-banner-${map.act}`} index={0} count={1} distance={10} hero>
        <View style={[st.actBanner, isNarrow && st.actBannerNarrow]}>
          <View style={st.actRibbonHost}>
            <WashiTape
              variant="kraft"
              angle={-34}
              width={40}
              height={12}
              opacity={0.88}
              style={st.actRibbonTape}
            />
            <PaperRibbon
              tone="cream"
              curved="up"
              stitched
              size="xs"
              style={st.actRibbon}
            >
              <Text style={[st.actTitle, isNarrow && st.actTitleNarrow]} numberOfLines={1}>
                {run.endless ? `Endless Act ${map.act} · ${biome.name}` : `Act ${map.act} · ${biome.name}`}
              </Text>
            </PaperRibbon>
          </View>

          <View style={st.actRightGroup}>
            {!coopVotes && (
              <SpotlightHelpButton tourId="spire_map_intro" compact testID="spire-map-help-btn" />
            )}
            {bossFoe && bossEncounter && (
              <View style={st.bossTagHost}>
                {/* Twin braided tan hanging twine cords clearly suspending the Boss plaque from the header seam */}
                {HAS_SVG && HAS_PATH && HAS_CIRCLE && (
                  <>
                    <View pointerEvents="none" style={st.bossStringLeft}>
                      <Svg width={16} height={24} viewBox="0 0 16 24">
                        <Path d="M 8.5 19 Q 7 10 8 0" fill="none" stroke="#1E140B" strokeOpacity={0.34} strokeWidth={3.2} strokeLinecap="round" transform="translate(1, 1)" />
                        <Path d="M 8 19 Q 6.6 10 7.6 0" fill="none" stroke="#5A3E22" strokeWidth={3.1} strokeLinecap="round" />
                        <Path d="M 8 19 Q 6.6 10 7.6 0" fill="none" stroke="#E0C394" strokeWidth={1.7} strokeLinecap="round" />
                        <Circle cx={8} cy={19.2} r={3.5} fill="#C6A678" stroke="#5A3E22" strokeWidth={1.1} />
                        <Circle cx={8} cy={19.2} r={1.7} fill="#362415" />
                      </Svg>
                    </View>
                    <View pointerEvents="none" style={st.bossStringRight}>
                      <Svg width={20} height={24} viewBox="0 0 22 24">
                        <Path
                          d="M 11.2 19 Q 8.6 10 9.4 0 M 12.6 19 Q 15.2 10 14.4 0"
                          fill="none"
                          stroke="#1E140B"
                          strokeOpacity={0.34}
                          strokeWidth={3.1}
                          strokeLinecap="round"
                          transform="translate(1, 1)"
                        />
                        <Path d="M 10.6 18.8 Q 8.4 10 9.2 0" fill="none" stroke="#5A3E22" strokeWidth={3.2} strokeLinecap="round" />
                        <Path d="M 12.2 18.8 Q 14.4 10 13.6 0" fill="none" stroke="#5A3E22" strokeWidth={3.0} strokeLinecap="round" />
                        <Path d="M 10.6 18.8 Q 8.4 10 9.2 0" fill="none" stroke="#E2C79A" strokeWidth={1.8} strokeLinecap="round" />
                        <Path d="M 12.2 18.8 Q 14.4 10 13.6 0" fill="none" stroke="#CBA776" strokeWidth={1.6} strokeLinecap="round" />
                        <Circle cx={11.4} cy={19.2} r={3.8} fill="#C6A678" stroke="#5A3E22" strokeWidth={1.1} />
                        <Circle cx={11.4} cy={19.2} r={1.85} fill="#362415" />
                      </Svg>
                    </View>
                  </>
                )}
                <SpireTactilePressable
                  testID="spire-map-boss-preview"
                  small
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  onPress={() => {
                    sfx('click');
                    setBossModalOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Inspect Act ${map.act} Boss: ${bossFoe.name}`}
                  style={[st.bossPreview, isNarrow && st.bossPreviewNarrow]}
                >
                  <PaperTextureLayer tone="cream" opacity={0.62} borderRadius={10} />
                  <View pointerEvents="none" style={st.bossTagStitch} />
                  <View style={st.bossAvatarOverlap}>
                    <PaperSticker borderPx={2.2} showShadow>
                      <EnemyAvatar enemy={bossFoe} size={isNarrow ? 28 : 34} mood="enraged" lightweight />
                    </PaperSticker>
                  </View>
                  <Text style={[st.bossPreviewText, isNarrow && st.bossPreviewTextNarrow]} numberOfLines={1}>
                    {bossFoe.name}
                  </Text>
                  {!isNarrow && (
                    <View pointerEvents="none" style={st.bossWeaponAccent}>
                      <CraftIcon name="swords" size={16} sticker stickerBorderPx={1.6} />
                    </View>
                  )}
                </SpireTactilePressable>
              </View>
            )}
          </View>
        </View>
      </SpireStaggerItem>

      <ScrollView
        ref={scrollRef}
        onLayout={e => setViewH(Math.floor(e.nativeEvent.layout.height))}
        contentContainerStyle={st.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {coopVotes ? (
          <View
            testID="spire-map-coop-status"
            style={[
              st.coopPromptChip,
              coopVotes.votesDiffer && st.coopPromptMismatch,
              !coopVotes.votesDiffer && (coopVotes.localVoteNodeId || coopVotes.allyVoteNodeId) && st.coopPromptWaiting,
            ]}
          >
            <CraftIcon
              name={coopVotes.votesDiffer ? 'stopwatch' : 'people'}
              size={15}
            />
            <Text style={[st.coopPromptText, coopVotes.votesDiffer && st.coopPromptMismatchText]}>
              {coopVotes.votesDiffer
                ? (coopVotes.totalPlayers ?? 2) > 2
                  ? `Votes differ (${coopVotes.votedCount ?? 0}/${coopVotes.totalPlayers}) — pick the same room!`
                  : 'Waiting for ally to agree…'
                : (coopVotes.totalPlayers ?? 2) > 2
                  ? coopVotes.localVoteNodeId
                    ? `Voted! (${coopVotes.votedCount ?? 1}/${coopVotes.totalPlayers}) Waiting for ${coopVotes.allyName}…`
                    : (coopVotes.votedCount ?? 0) > 0
                      ? `${coopVotes.votedCount}/${coopVotes.totalPlayers} voted — tap the same room to launch!`
                      : `All ${coopVotes.totalPlayers} players vote on the same room ↑`
                  : coopVotes.localVoteNodeId && !coopVotes.allyVoteNodeId
                    ? `Voted! Waiting for ${coopVotes.allyName}…`
                    : !coopVotes.localVoteNodeId && coopVotes.allyVoteNodeId
                      ? `${coopVotes.allyName} voted — tap the same room to launch!`
                      : `Vote on the same room with ${coopVotes.allyName} to climb ↑`}
            </Text>
          </View>
        ) : (
          <View style={st.promptPill}>
            <Text style={st.prompt}>
              {run.currentNodeId ? 'Choose your next room upward ↑' : 'Pick any entrance battle to begin ↑'}
            </Text>
          </View>
        )}

        <View
          style={[st.canvas, { height: totalH }]}
          onLayout={e => {
            const w = Math.floor(e.nativeEvent.layout.width);
            if (w > 100) setCanvasW(w);
          }}
        >
          {/* Crisp Stitched Cream Dashed Trails + Delicate Cut-Paper Leaf Crossings */}
          {HAS_SVG && HAS_LINE && HAS_G && (
            <Svg width={canvasW} height={totalH} style={StyleSheet.absoluteFill} pointerEvents="none">
              {map.nodes.flatMap(from =>
                from.next.map(toId => {
                  const to = nodeById.get(toId);
                  if (!to) return null;
                  const x1 = centerX(from.col, from.kind === 'boss');
                  const y1 = centerY(from.row);
                  const x2 = centerX(to.col, to.kind === 'boss');
                  const y2 = centerY(to.row);
                  const isNextEdge = from.id === run.currentNodeId && reachable.has(to.id);
                  const isVisitedEdge = from.visited && to.visited;

                  return (
                    <G key={`${from.id}-${to.id}`}>
                      {/* Soft muted ground stitch shadow */}
                      <Line
                        x1={x1}
                        y1={y1 + 1.6}
                        x2={x2}
                        y2={y2 + 1.6}
                        stroke="#1E3016"
                        strokeOpacity={0.26}
                        strokeWidth={isNextEdge ? 4.4 : 2.8}
                        strokeDasharray={isNextEdge || isVisitedEdge ? undefined : '6,5'}
                        strokeLinecap="round"
                      />
                      {/* Clean sunlit cream hand-stitched dashed trail */}
                      <Line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={
                          isNextEdge
                            ? PAPER.goldLight
                            : isVisitedEdge
                              ? PAPER.cream
                              : '#F4EBD6'
                        }
                        strokeOpacity={isNextEdge || isVisitedEdge ? 0.98 : 0.94}
                        strokeWidth={isNextEdge ? 3.5 : isVisitedEdge ? 3 : 2.3}
                        strokeDasharray={isNextEdge || isVisitedEdge ? '8,5' : '6,5'}
                        strokeLinecap="round"
                      />
                    </G>
                  );
                })
              )}
              {/* Delicate cut-paper sage leaf sprigs tucked at diagonal path intersections */}
              {trailCrossings.map(pt =>
                renderCrossingLeafSprig(`cross-${pt.key}`, pt.x, pt.y, palette)
              )}
            </Svg>
          )}

          {/* Interactive 3D Beveled Corrugated Room Nodes */}
          {map.nodes.map((node, nodeIdx) => {
            const isReachable = reachable.has(node.id);
            const isSpotlightFirst = node.id === firstReachableNodeId;
            const canInspectBoss = node.kind === 'boss' && !isReachable && Boolean(bossEncounter);
            const localVoted = Boolean(coopVotes && coopVotes.localVoteNodeId === node.id);
            const nodeAllyFighters = coopVotes?.allyVotes
              ? coopVotes.allyVotes
                  .filter(a => a.voteNodeId === node.id)
                  .map(a => a.fighter)
              : coopVotes && coopVotes.allyVoteNodeId === node.id && coopVotes.allyFighter
                ? [coopVotes.allyFighter]
                : [];
            const allyVoted = nodeAllyFighters.length > 0;
            return (
              <MapNodeButton
                key={node.id}
                node={node}
                bobActive={isReachable && !bossModalOpen && !spotlightActive}
                bobPhase={
                  node.row === 0
                    ? 0
                    : node.col * IDLE_LOOP.triadPhaseRad + (nodeIdx % 3) * 0.45
                }
                bobPeriodMs={node.row === 0 ? 1240 : 1160 + (node.col % 3) * 180}
                x={centerX(node.col, node.kind === 'boss')}
                y={centerY(node.row)}
                isCurrent={node.id === run.currentNodeId}
                isReachable={isReachable}
                canInspectBoss={canInspectBoss}
                localVoted={localVoted}
                allyVoted={allyVoted}
                localFighter={coopVotes?.localFighter}
                allyFighter={nodeAllyFighters[0]}
                allyFighters={nodeAllyFighters}
                spotlightTargetId={isSpotlightFirst ? 'spire:first-node' : undefined}
                scrollRef={isSpotlightFirst ? scrollRef : undefined}
                onPress={() => {
                  if (isReachable) {
                    sfx('confirm');
                    if (isSpotlightFirst) spotlight?.notifyTargetActivated('spire:first-node');
                    onSelectNode(node.id);
                  } else if (canInspectBoss) {
                    sfx('click');
                    setBossModalOpen(true);
                  }
                }}
              />
            );
          })}
        </View>

        {onReorderWeapon && run.weapons.includes('understudy') && (
          <View style={st.beltWrap}>
            <SpireBeltBar
              run={run}
              unlockedEvolutionIds={run.unlockedEvolutions}
              onReorder={onReorderWeapon}
              onSelectEvolution={onSelectEvolution}
              title="BELT ORDER"
              compact
              testIDPrefix="spire-map-belt"
            />
          </View>
        )}
      </ScrollView>

      {/* Floor-1 Act Boss Full Preview Modal (plan your build ahead for the Act Boss!) */}
      {bossEncounter && bossFoe && bossFoeDef && (
        <SpireModalShell
          visible={bossModalOpen}
          onClose={() => setBossModalOpen(false)}
          backdropLabel="Close Act Boss preview"
          overlayStyle={st.modalOverlay}
          sheetStyle={st.bossSheet}
          overlayTestID="spire-map-boss-modal"
          header={
            <View style={st.bossSheetHeader}>
              <PaperTextureLayer tone="cream" opacity={0.45} />
              <View style={st.bossHeaderTop}>
                <Eyebrow
                  text={run.endless ? `ENDLESS ACT ${map.act} BOSS · PLAN AHEAD` : 'FINAL SUMMIT BOSS · PLAN AHEAD'}
                  color={PAPER.goldEdge}
                />
                <Skulls n={bossEncounter.difficulty} />
              </View>
              <View style={st.bossHeaderRow}>
                <View style={st.bossPortrait}>
                  <PaperSticker borderPx={2.4}>
                    <EnemyAvatar enemy={bossFoe} size={62} mood="enraged" lightweight />
                  </PaperSticker>
                </View>
                <View style={st.bossTitleCol}>
                  <Text style={st.bossSheetTitle}>{bossFoe.name}</Text>
                  <Text style={st.bossHpLine}>
                    {scaleFoeHpForParty(bossFoeDef.hp, run.coopPartySize).toLocaleString()} HP · {bossLoadout?.timer ?? bossEncounter.timer}s clock
                  </Text>
                  {bossFoeDef.taunt && (
                    <Text style={st.bossTaunt} numberOfLines={2}>“{bossFoeDef.taunt}”</Text>
                  )}
                </View>
              </View>
            </View>
          }
          footer={
            <View style={st.bossSheetFooter}>
              <StitchedButton
                testID="spire-map-boss-close"
                variant="gold"
                size="md"
                fullWidth
                label="Back to Map"
                onPress={() => {
                  sfx('click');
                  setBossModalOpen(false);
                }}
              />
            </View>
          }
        >
          <ScrollView contentContainerStyle={st.bossSheetBody}>
            <FoeAbilityCard foe={bossFoe} showAvatar={false} />
            <ParryPreviewCard spec={bossEncounter.parry} testID="spire-map-boss-parry" />
            {bossEncounter.shadingSurge && <ShadingSurgeNotice />}
            {bossEncounter.hazards && (
              <HazardNotices hazards={bossEncounter.hazards} testID="spire-map-boss-hazards" />
            )}
          </ScrollView>
        </SpireModalShell>
      )}
    </View>
  );
};

const MapNodeButton: React.FC<{
  node: SpireNode;
  x: number;
  y: number;
  isCurrent: boolean;
  isReachable: boolean;
  bobActive: boolean;
  bobPhase: number;
  bobPeriodMs: number;
  canInspectBoss?: boolean;
  localVoted?: boolean;
  allyVoted?: boolean;
  localFighter?: CharacterName;
  allyFighter?: CharacterName;
  allyFighters?: readonly CharacterName[];
  spotlightTargetId?: string;
  scrollRef?: React.RefObject<ScrollView | null>;
  onPress: () => void;
}> = ({
  node,
  x,
  y,
  isCurrent,
  isReachable,
  bobActive,
  bobPhase,
  bobPeriodMs,
  canInspectBoss = false,
  localVoted = false,
  allyVoted = false,
  localFighter,
  allyFighter,
  allyFighters,
  spotlightTargetId,
  scrollRef,
  onPress,
}) => {
  const targetRef = useSpotlightTarget(spotlightTargetId, { scrollRef });
  const cfg = NODE_STYLE[node.kind];
  const isBoss = node.kind === 'boss';
  const foeDef = node.encounter?.foes[0] ?? null;
  const foeName = node.encounter?.name;
  const liveFoe = (isReachable || isBoss) && !node.visited && foeDef ? foeDisplay(foeDef) : null;
  const anyVote = localVoted || allyVoted;
  const w = isBoss ? 154 : liveFoe ? 100 : 88;
  const surfaceH = isBoss ? 74 : liveFoe ? 74 : 54;
  const depth = 4.5;
  const totalH = surfaceH + depth + 7;

  const isCharcoalReachable = isReachable && !anyVote && !isBoss;
  const resolvedTop = node.visited
    ? '#DDD3BE'
    : anyVote
      ? '#FBEBB8'
      : isCharcoalReachable
        ? '#FAF5E8'
        : cfg.top;
  const resolvedRim = anyVote
    ? PAPER.teal
    : isCharcoalReachable
      ? '#2E241C'
      : isReachable
        ? PAPER.gold
        : isCurrent
          ? PAPER.tealLight
          : cfg.rim;
  const tileCut = Math.max(5, Math.min(7.5, Math.round(surfaceH * 0.16)));

  const inner = (
    <SpireTactilePressable
      testID={`spire-node-${node.id}`}
      disabled={!isReachable && !canInspectBoss}
      small
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${cfg.label}${foeName ? `: ${foeName}` : ''}${isReachable ? ', available' : canInspectBoss ? ', tap to inspect' : ''}`}
      style={[
        st.nodeHost,
        {
          width: w,
          height: totalH,
          opacity: isReachable || isCurrent || canInspectBoss ? 1 : node.visited ? 0.72 : 0.99,
        },
      ]}
    >
      {/* Chunkier 2.5px Kraft / Deep-Espresso Outer Cardboard Bevel Backing Frame */}
      {HAS_SVG && HAS_POLYGON && (
        <View pointerEvents="none" style={[st.tileOuterBevel, { width: w + 6, height: totalH + 4 }]}>
          <Svg width={w + 6} height={totalH + 4} viewBox={`0 0 ${w + 6} ${totalH + 4}`}>
            {/* Grounded ambient shadow under thick cardboard plaque */}
            <Polygon
              points={notchedRimPoints(2, 6.5, w + 2, surfaceH + 4, tileCut + 1)}
              fill="#182714"
              fillOpacity={isCharcoalReachable ? 0.34 : 0.24}
            />
            {/* Thick bottom cardboard thickness ledge */}
            <Polygon
              points={notchedRimPoints(1.5, 4.5, w + 3, surfaceH + 4, tileCut + 1)}
              fill={isCharcoalReachable ? '#1F1711' : '#805E38'}
              stroke={isCharcoalReachable ? '#17100B' : '#5E4223'}
              strokeWidth={1.15}
              strokeLinejoin="round"
            />
            {/* Chunky outer kraft / deep-espresso bevel collar */}
            <Polygon
              points={notchedRimPoints(1.5, 0.5, w + 3, surfaceH + 4, tileCut + 1)}
              fill={isCharcoalReachable ? '#2E241C' : '#C9A472'}
              stroke={isCharcoalReachable ? '#1A130D' : '#6A4C2A'}
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      )}

      {/* Thick Kraft-Rimmed Colored Construction-Paper Room Plaque */}
      <CorrugatedPedestal
        variant="tile"
        width={w}
        height={surfaceH}
        depth={depth}
        topColor={resolvedTop}
        accentColor={resolvedRim}
        active={anyVote || (isReachable && isBoss)}
        locked={node.visited}
        stitched
      />

      {/* Snugly Integrated White-Bordered Sticker Icon OR Bold 52px Die-Cut Enemy Standee + Label */}
      <View
        pointerEvents="none"
        style={[
          liveFoe ? st.nodeFaceOverlayLive : st.nodeFaceOverlayOverlap,
          { height: liveFoe ? surfaceH : surfaceH + 2 },
        ]}
      >
        <View style={[st.nodeTop, !liveFoe && st.nodeIconProtrude]}>
          {liveFoe ? (
            <View style={st.liveFoeStage}>
              <View style={st.liveFoeShadow} />
              <PaperSticker borderPx={2.2} showShadow>
                <EnemyAvatar
                  enemy={liveFoe}
                  size={isBoss ? 54 : 52}
                  mood={isBoss ? 'enraged' : 'menacing'}
                  showStandeeBase={false}
                  lightweight
                />
              </PaperSticker>
            </View>
          ) : (
            <View style={node.visited ? st.visitedIconDim : undefined}>
              <CraftIcon
                name={cfg.craftIcon}
                size={cfg.craftSize}
                sticker
                stickerBorderPx={2.2}
              />
            </View>
          )}
          {node.visited && <Text style={st.doneCheck}>✓</Text>}
        </View>
        <Text
          style={[st.nodeLabel, { color: node.visited ? PAPER.inkSoft : cfg.fg }]}
          numberOfLines={1}
        >
          {isBoss ? (foeName ?? cfg.label) : cfg.label}
        </Text>
      </View>

      {/* Folded Sunlit-Yellow "GO" Bookmark Ribbon Hanging Off Top-Right Corner */}
      {isReachable && (
        <View pointerEvents="none" style={st.goBookmarkWrap}>
          <View style={st.goBookmarkFoldCorner} />
          <View style={st.goBookmarkTop}>
            <Text style={st.goText}>GO</Text>
          </View>
          {HAS_SVG && HAS_POLYGON && HAS_PATH && (
            <Svg width={28} height={9} viewBox="0 0 28 9">
              <Polygon points="0,0 28,0 28,9 14,2.5 0,9" fill={PAPER.gold} />
              <Path d="M 0 9 L 14 2.5 L 28 9" fill="none" stroke={PAPER.goldEdge} strokeWidth={1.15} />
            </Svg>
          )}
        </View>
      )}

      {/* Co-Op Dual-Pin Votes */}
      {localVoted && localFighter && (
        <View style={st.votePinLocal} testID={`spire-node-vote-local-${node.id}`}>
          <FighterAvatar character={localFighter} size={18} animate={false} />
        </View>
      )}
      {(allyFighters?.length ?? (allyVoted && allyFighter ? 1 : 0)) > 0 && (() => {
        const allyList = allyFighters && allyFighters.length > 0 ? allyFighters : allyFighter ? [allyFighter] : [];
        const compactStack = allyList.length >= 2;
        const overflowCount = Math.max(0, allyList.length - 3);
        return (
          <View style={st.votePinAllyRow} testID={`spire-node-vote-ally-${node.id}`}>
            {allyList.slice(0, 3).map((af, idx) => (
              <View
                key={`${node.id}-vote-${af}-${idx}`}
                style={[
                  st.votePinAlly,
                  compactStack && st.votePinAllyCompact,
                  compactStack && idx > 0 && { marginLeft: -4 },
                  { zIndex: 4 - idx },
                ]}
              >
                <FighterAvatar character={af} size={compactStack ? 13 : 18} animate={false} />
              </View>
            ))}
            {overflowCount > 0 && (
              <View
                testID={`spire-node-vote-ally-more-${node.id}`}
                style={[st.votePinAlly, st.votePinAllyCompact, st.votePinOverflow, { marginLeft: -4, zIndex: 1 }]}
              >
                <Text style={st.votePinOverflowText}>+{overflowCount}</Text>
              </View>
            )}
          </View>
        );
      })()}
    </SpireTactilePressable>
  );

  return (
    <View
      ref={targetRef}
      collapsable={false}
      style={{ position: 'absolute', left: x - w / 2, top: y - surfaceH / 2 }}
    >
      {isReachable ? (
        <Bob active={bobActive} amount={3} phase={bobPhase} periodMs={bobPeriodMs}>
          {inner}
        </Bob>
      ) : (
        inner
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, position: 'relative', overflow: 'hidden' },
  actBanner: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    paddingHorizontal: 8,
    paddingTop: 11,
    paddingBottom: 3,
    zIndex: 4,
  },
  actBannerNarrow: {
    paddingHorizontal: 4,
    gap: 3,
  },
  actRibbonHost: {
    position: 'relative',
    flexShrink: 1,
    minWidth: 0,
    overflow: 'visible',
  },
  actRibbonTape: {
    position: 'absolute',
    top: 2,
    left: 2,
    zIndex: 8,
  },
  actRibbon: {
    maxWidth: '100%',
  },
  actTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  actTitleNarrow: {
    fontSize: 10.5,
  },
  actRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  bossTagHost: {
    position: 'relative',
    alignItems: 'center',
    overflow: 'visible',
  },
  bossStringLeft: {
    position: 'absolute',
    top: -15,
    left: 16,
    width: 16,
    height: 24,
    zIndex: 8,
  },
  bossStringRight: {
    position: 'absolute',
    top: -15,
    right: 6,
    width: 20,
    height: 24,
    zIndex: 8,
  },
  bossWeaponAccent: {
    marginLeft: -2,
    marginRight: -5,
    zIndex: 3,
  },
  bossAvatarOverlap: {
    marginVertical: -4,
    marginLeft: -2,
    zIndex: 2,
  },
  bossPreview: {
    position: 'relative',
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#C8B08A',
    borderBottomColor: '#9E825D',
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 4,
    maxWidth: 146,
    overflow: 'visible',
    ...PAPER_SHADOW.sm,
  },
  bossPreviewNarrow: {
    maxWidth: 116,
    gap: 3,
    paddingLeft: 4,
    paddingRight: 6,
  },
  bossTagStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(122, 90, 54, 0.35)',
  },
  bossPreviewText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  bossPreviewTextNarrow: {
    fontSize: 10.5,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 28,
    paddingBottom: SCROLL_PAD_BOTTOM,
    alignItems: 'center',
    width: '100%',
  },
  promptPill: {
    backgroundColor: 'rgba(251, 246, 234, 0.88)',
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#BFA784',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    ...PAPER_SHADOW.sm,
  },
  prompt: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  coopPromptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.cream,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    ...PAPER_SHADOW.sm,
  },
  coopPromptWaiting: { backgroundColor: '#D6EFEA', borderColor: PAPER.teal },
  coopPromptMismatch: { backgroundColor: '#FEF3C7', borderColor: PAPER.goldEdge },
  coopPromptText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  coopPromptMismatchText: { color: '#92400E' },
  votePinLocal: {
    position: 'absolute',
    bottom: 2,
    left: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: PAPER.gold,
    borderWidth: 2,
    borderColor: PAPER.ink,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 8,
  },
  votePinAllyRow: {
    position: 'absolute',
    bottom: 2,
    right: -8,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 8,
  },
  votePinAlly: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#CCFBF1',
    borderWidth: 2,
    borderColor: PAPER.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  votePinAllyCompact: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5 },
  votePinOverflow: { backgroundColor: PAPER.teal, borderColor: PAPER.ink },
  votePinOverflowText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  canvas: { width: '100%', maxWidth: 480, position: 'relative', marginTop: 4 },
  nodeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'visible',
  },
  tileOuterBevel: {
    position: 'absolute',
    top: -2,
    left: -3,
    zIndex: 0,
  },
  nodeFaceOverlayOverlap: {
    position: 'absolute',
    top: -3,
    left: 5,
    right: 5,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6.5,
    zIndex: 5,
    overflow: 'visible',
  },
  nodeIconProtrude: {
    marginTop: 0,
  },
  nodeFaceOverlayLive: {
    position: 'absolute',
    top: 0,
    left: 5,
    right: 5,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 3,
    paddingBottom: 7,
    zIndex: 5,
    overflow: 'visible',
  },
  nodeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  liveFoeStage: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveFoeShadow: {
    position: 'absolute',
    bottom: 0,
    width: 30,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(54, 41, 32, 0.22)',
  },
  visitedIconDim: {
    opacity: 0.52,
  },
  nodeLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '900',
    textAlign: 'center',
    width: '100%',
    letterSpacing: 0.1,
  },
  doneCheck: { fontSize: 11, fontWeight: '900', color: PAPER.teal },
  goBookmarkWrap: {
    position: 'absolute',
    top: -7,
    right: -3,
    alignItems: 'center',
    zIndex: 10,
    ...PAPER_SHADOW.sm,
  },
  goBookmarkFoldCorner: {
    position: 'absolute',
    top: 0,
    left: -3,
    width: 5,
    height: 6,
    backgroundColor: PAPER.goldEdge,
    borderTopLeftRadius: 3,
  },
  goBookmarkTop: {
    width: 28,
    paddingTop: 3.5,
    paddingBottom: 1.5,
    backgroundColor: PAPER.gold,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1.15,
    borderBottomWidth: 0,
    borderColor: PAPER.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.35,
  },
  beltWrap: { width: '100%', maxWidth: 460, marginTop: 10 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  bossSheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '88%',
    backgroundColor: PAPER.cream,
    borderRadius: 16,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  bossSheetHeader: {
    position: 'relative',
    backgroundColor: '#F9EBC8',
    borderBottomWidth: 1.5,
    borderBottomColor: '#D6BE91',
    padding: 12,
    gap: 8,
    overflow: 'hidden',
  },
  bossHeaderTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, zIndex: 2 },
  bossHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 2 },
  bossPortrait: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bossTitleCol: { flex: 1, minWidth: 0, gap: 3 },
  bossSheetTitle: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.ink },
  bossHpLine: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: PAPER.crimsonDark,
    fontVariant: ['tabular-nums'],
  },
  bossTaunt: { fontFamily: BODY_FONT, fontSize: 12, fontStyle: 'italic', fontWeight: '700', color: PAPER.inkMuted },
  bossSheetBody: { padding: 12, gap: 10 },
  bossSheetFooter: {
    padding: 12,
    borderTopWidth: 1.5,
    borderTopColor: '#DDD0BA',
    backgroundColor: PAPER.creamDeep,
  },
});

export default SpireMap;
