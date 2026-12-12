/**
 * Starfall Summit — Branching Act Map.
 *
 * Renders the 7-row branching climb DAG from Bottom (Row 0 Entrance) upward to
 * the Top (Row 6 Act Boss) with crisp SVG connecting lines, color-coded node
 * badges, bobbing reachable choices, and Act Boss preview.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Circle,
  G,
  Line,
  Path,
  Polygon,
  Svg,
} from 'react-native-svg';
import { EnemyAvatar } from '@/components/enemies';
import { prefetchEnemyAtlases, prefetchEnemyThumbSheet } from '@/components/enemies/enemySpriteRegistry';
import { FighterAvatar } from '@/components/fighters';
import { prefetchBiomeBackdrop } from '@/adventure/components/StageBackdrop';
import { scheduleIdlePrefetch } from '@/utils/imagePreload';
import {
  CorrugatedPedestal,
  CraftIcon,
  PaperSticker,
  PaperTextureLayer,
  StitchedButton,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import {
  NB3_SUMMIT_ASSETS,
  NB3_SUMMIT_SLICES,
  SUMMIT_ROOM_ICON_ASSETS,
  type SummitRoomIconKey,
  type SummitTileTone,
} from '@/components/papercraft/nb3SummitAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, IDLE_LOOP, MS, OVERLAP, SCALE, SPRING, STAGGER, staggerDelay } from '@/utils/motion';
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
const HAS_CIRCLE = isSvgEl(Circle);
const HAS_LINE = isSvgEl(Line);
const HAS_G = isSvgEl(G);

const NODE_STYLE: Record<
  SpireNodeKind,
  { label: string; nb3Icon: SummitRoomIconKey; iconSize: number; tileTone: SummitTileTone; fg: string }
> = {
  skirmish: {
    label: 'Battle',
    nb3Icon: 'swords',
    iconSize: 33,
    tileTone: 'battle',
    fg: '#2A1E15',
  },
  elite: {
    label: 'Elite',
    nb3Icon: 'skull',
    iconSize: 34,
    tileTone: 'elite',
    fg: '#230A09',
  },
  shop: {
    label: 'Shop',
    nb3Icon: 'coin',
    iconSize: 32,
    tileTone: 'shop',
    fg: '#2A1E15',
  },
  campfire: {
    label: 'Campfire',
    nb3Icon: 'campfire',
    iconSize: 34,
    tileTone: 'campfire',
    fg: '#291509',
  },
  event: {
    label: 'Mystery',
    nb3Icon: 'question',
    iconSize: 32,
    tileTone: 'event',
    fg: '#122638',
  },
  treasure: {
    label: 'Vault',
    nb3Icon: 'vault',
    iconSize: 33,
    tileTone: 'treasure',
    fg: '#0E2825',
  },
  boss: {
    label: 'FINAL BOSS',
    nb3Icon: 'skull',
    iconSize: 35,
    tileTone: 'shop',
    fg: '#2B1F16',
  },
};

interface MapBiomePalette {
  base: string;
  hillShadow: string;
  fernLight: string;
  leafFill: string;
  leafStroke: string;
  tintColor?: string;
  tintOpacity?: number;
}

const MAP_BIOME_PALETTES: Record<BiomeId, MapBiomePalette> = {
  woods: {
    base: '#446342',
    hillShadow: '#1A2D15',
    fernLight: '#88AA6C',
    leafFill: '#B9CE89',
    leafStroke: '#436137',
  },
  meadow: {
    base: '#4C6E48',
    hillShadow: '#1C2F16',
    fernLight: '#8CB06E',
    leafFill: '#CCE094',
    leafStroke: '#4A6B3C',
  },
  canyon: {
    base: '#683C28',
    hillShadow: '#2A140B',
    fernLight: '#8D9C61',
    leafFill: '#E2C186',
    leafStroke: '#6E4528',
    tintColor: '#9D4C25',
    tintOpacity: 0.42,
  },
  peaks: {
    base: '#364F66',
    hillShadow: '#14202C',
    fernLight: '#7A9EAE',
    leafFill: '#DFECF5',
    leafStroke: '#415E73',
    tintColor: '#2D5278',
    tintOpacity: 0.44,
  },
  summit: {
    base: '#221F3C',
    hillShadow: '#0D0B1B',
    fernLight: '#7469A8',
    leafFill: '#E3D0F7',
    leafStroke: '#43386B',
    tintColor: '#261D52',
    tintOpacity: 0.56,
  },
};

const ROW_H = 92;
const TOP_PAD = 42;
const BOSS_ROW_EXTRA = 34;
const SCROLL_HEADER_LEAD = 58;
const SCROLL_PAD_BOTTOM = 62;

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

/** Genuine Nano Banana 3 layered cut-paper Whispering Woods terrain + registered left/right diorama props. */
const MapPaperTerrain: React.FC<{ biomeId: BiomeId }> = React.memo(function MapPaperTerrain({ biomeId }) {
  const p = MAP_BIOME_PALETTES[biomeId] ?? MAP_BIOME_PALETTES.woods;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={NB3_SUMMIT_ASSETS.mapBg}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={st.mapBgImg}
      />
      {p.tintColor && (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: p.tintColor, opacity: p.tintOpacity ?? 0.42 },
          ]}
        />
      )}
      <Image
        source={NB3_SUMMIT_ASSETS.mapFgLeft}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={st.mapFgImg}
      />
      <Image
        source={NB3_SUMMIT_ASSETS.mapFgRight}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={st.mapFgImg}
      />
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
    const margin = canvasW < 330 ? Math.max(46, canvasW * 0.16) : Math.max(54, canvasW * 0.175);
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

  // Proactively pre-warm Pose0 thumbs, biome stage backdrop, Act boss & reachable enemy atlases
  const bossFoeName = bossFoe?.name;
  useEffect(() => {
    void prefetchEnemyThumbSheet();
    return scheduleIdlePrefetch(() => {
      void prefetchBiomeBackdrop(map.biome);
      const names: string[] = [];
      if (bossFoeName) names.push(bossFoeName);
      for (const n of map.nodes) {
        if (!reachable.has(n.id)) continue;
        const f = n.encounter?.foes[0];
        if (f) names.push(foeDisplay(f).name);
      }
      void prefetchEnemyAtlases(names);
    });
  }, [map.biome, map.nodes, reachable, bossFoeName]);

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
          <View style={[st.actRibbonHost, isNarrow && st.actRibbonHostNarrow]}>
            <NineSlicePlate
              source={NB3_SUMMIT_ASSETS.actRibbon}
              slice={NB3_SUMMIT_SLICES.actRibbon.slice}
              edgeWidth={NB3_SUMMIT_SLICES.actRibbon.edgeWidth}
              style={st.actRibbonPlate}
            />
            <Text style={[st.actTitle, isNarrow && st.actTitleNarrow]} numberOfLines={1}>
              {run.endless ? `Endless Act ${map.act} · ${biome.name}` : `Act ${map.act} · ${biome.name}`}
            </Text>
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
                      <EnemyAvatar enemy={bossFoe} size={isNarrow ? 28 : 34} mood="enraged" animate={false} lightweight />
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
          <View style={st.promptStack}>
            <View style={st.promptPill}>
              <Text style={st.prompt}>
                {run.currentNodeId ? 'Choose your next room upward ↑' : 'Pick any entrance battle to begin ↑'}
              </Text>
            </View>
            {map.bossPrepHint && bossFoe && (
              <SpireTactilePressable
                testID="spire-map-boss-forecast"
                small
                onPress={() => {
                  sfx('click');
                  setBossModalOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Peak Boss ${bossFoe.name}: ${map.bossArchetype ?? ''}. Tap to inspect build strategy.`}
                style={st.bossForecastPill}
              >
                <Text style={st.bossForecastTitle} numberOfLines={1}>
                  PEAK OVERLORD · {bossFoe.name.toUpperCase()}
                  {map.bossArchetype ? ` (${map.bossArchetype})` : ''}
                </Text>
                <Text style={st.bossForecastHint} numberOfLines={2}>
                  {map.bossPrepHint}
                </Text>
              </SpireTactilePressable>
            )}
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
                compact={canvasW < 330}
                bobActive={isReachable && !bossModalOpen && !spotlightActive}
                bobPhase={node.col * IDLE_LOOP.triadPhaseRad + (nodeIdx % 3) * 0.45}
                bobPeriodMs={Math.round(IDLE_LOOP.primePeriodsMs[node.col % 2] * 0.46)}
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
                    <EnemyAvatar enemy={bossFoe} size={62} mood="enraged" animate={false} lightweight />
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
            {(bossEncounter.prepHint || map.bossPrepHint) && (
              <View testID="spire-map-boss-prep-card" style={st.bossPrepCard}>
                <Text style={st.bossPrepEyebrow}>
                  PREP STRATEGY · {(bossEncounter.bossArchetype ?? map.bossArchetype ?? 'FINALE OVERLORD').toUpperCase()}
                </Text>
                <Text style={st.bossPrepText}>{bossEncounter.prepHint ?? map.bossPrepHint}</Text>
              </View>
            )}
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

/**
 * Folded sunlit-yellow "GO" bookmark pennant hanging off playable tiles:
 * - Pops in with `OVERLAP.secondaryMs` lag via `SPRING.playful`
 * - Gentle out-of-phase vertical bob & bookmark flutter (`transform` only)
 *   strictly gated on `active && useAppActive() && !useReducedMotion()` with `cancelAnimation` cleanup.
 */
const GoPennantBadge: React.FC<{
  active: boolean;
  colIndex: number;
}> = ({ active, colIndex }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = active && appActive && !reducedMotion;

  const entryScale = useSharedValue(reducedMotion ? 1 : 0.72);
  const bobPhase = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(entryScale);
    if (reducedMotion) {
      entryScale.value = 1;
      return;
    }
    entryScale.value = 0.72;
    entryScale.value = withDelay(
      OVERLAP.secondaryMs + staggerDelay(colIndex, 3, STAGGER.card),
      withSpring(1, SPRING.playful)
    );
    return () => cancelAnimation(entryScale);
  }, [reducedMotion, colIndex, entryScale]);

  useEffect(() => {
    if (!running) {
      cancelAnimation(bobPhase);
      bobPhase.value = 0;
      return;
    }
    const halfMs = Math.round(IDLE_LOOP.primePeriodsMs[0] * 0.28); // ~812ms half-cycle, out of phase with tile Bob
    const offsetMs = OVERLAP.tertiaryMs + staggerDelay(colIndex, 3, STAGGER.item);
    bobPhase.value = -1;
    bobPhase.value = withDelay(
      offsetMs,
      withRepeat(
        withSequence(
          withTiming(1, { duration: halfMs, easing: EASE.drift }),
          withTiming(-1, { duration: halfMs, easing: EASE.drift })
        ),
        -1
      )
    );
    return () => {
      cancelAnimation(bobPhase);
    };
  }, [running, colIndex, bobPhase]);

  const pennantStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '0deg' }],
      };
    }
    const p = bobPhase.value;
    return {
      transform: [
        { translateY: -1.8 - p * 1.8 },
        { scale: entryScale.value },
        { rotate: `${p * 2.4}deg` },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[st.goBookmarkWrap, pennantStyle]}>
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
    </Animated.View>
  );
};

const MapNodeButton: React.FC<{
  node: SpireNode;
  compact?: boolean;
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
  compact = false,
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
  const reducedMotion = useReducedMotion();
  const cfg = NODE_STYLE[node.kind];
  const isBoss = node.kind === 'boss';
  const foeDef = node.encounter?.foes[0] ?? null;
  const foeName = node.encounter?.name;
  const liveFoe = (isReachable || isBoss) && !node.visited && foeDef ? foeDisplay(foeDef) : null;
  const anyVote = localVoted || allyVoted;
  const w = isBoss ? (compact ? 142 : 154) : liveFoe ? (compact ? 84 : 100) : (compact ? 78 : 88);
  const surfaceH = isBoss ? (compact ? 70 : 74) : liveFoe ? (compact ? 66 : 74) : (compact ? 50 : 54);
  const depth = 4.5;
  const totalH = surfaceH + depth + 7;

  // Tactile papercraft spring lift when a corner-notched tile becomes playable or receives web hover
  const liftY = useSharedValue(0);
  const liftScale = useSharedValue(1);
  const hoverLift = useSharedValue(0);
  const prevReachableRef = useRef(false);

  useEffect(() => {
    const newlyPlayable = isReachable && !prevReachableRef.current;
    prevReachableRef.current = isReachable;
    if (!newlyPlayable || reducedMotion) {
      if (!isReachable) {
        cancelAnimation(liftY);
        cancelAnimation(liftScale);
        cancelAnimation(hoverLift);
        liftY.value = 0;
        liftScale.value = 1;
        hoverLift.value = 0;
      }
      return;
    }
    const delay = staggerDelay(node.col, 3, STAGGER.item);
    liftY.value = withDelay(
      delay,
      withSequence(
        withTiming(-5.5, { duration: MS.feedback, easing: EASE.popSoft }),
        withSpring(0, SPRING.lively)
      )
    );
    liftScale.value = withDelay(
      delay,
      withSequence(
        withTiming(SCALE.pop * 0.98, { duration: MS.feedback, easing: EASE.popSoft }),
        withSpring(1, SPRING.lively)
      )
    );
  }, [isReachable, node.col, reducedMotion, liftY, liftScale, hoverLift]);

  useEffect(() => {
    return () => {
      cancelAnimation(liftY);
      cancelAnimation(liftScale);
      cancelAnimation(hoverLift);
    };
  }, [liftY, liftScale, hoverLift]);

  const handlePointerEnter = useCallback(() => {
    if ((!isReachable && !canInspectBoss) || reducedMotion) return;
    cancelAnimation(hoverLift);
    hoverLift.value = withSpring(1, SPRING.snappy);
  }, [isReachable, canInspectBoss, reducedMotion, hoverLift]);

  const handlePointerLeave = useCallback(() => {
    if (reducedMotion) return;
    cancelAnimation(hoverLift);
    hoverLift.value = withSpring(0, SPRING.snappy);
  }, [reducedMotion, hoverLift]);

  const tileLiftStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { transform: [{ translateY: 0 }, { scale: 1 }] };
    }
    return {
      transform: [
        { translateY: liftY.value - hoverLift.value * 3.5 },
        { scale: liftScale.value * (1 + hoverLift.value * 0.035) },
      ],
    };
  });

  const webHoverProps =
    Platform.OS === 'web'
      ? ({
          onMouseEnter: handlePointerEnter,
          onMouseLeave: handlePointerLeave,
        } as Record<string, unknown>)
      : undefined;

  const isCharcoalReachable = isReachable && !anyVote && !isBoss;
  const resolvedTileTone: SummitTileTone = node.visited
    ? 'locked'
    : anyVote
      ? 'shop'
      : isCharcoalReachable
        ? 'active'
        : cfg.tileTone;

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
          opacity: isReachable || isCurrent || canInspectBoss ? 1 : node.visited ? 0.72 : 1,
        },
      ]}
    >
      {/* Genuine Nano Banana 3 Corner-Notched 3D Corrugated Cardboard Room Plaque */}
      <CorrugatedPedestal
        variant="tile"
        tileTone={resolvedTileTone}
        width={w}
        height={surfaceH}
        depth={depth}
        active={anyVote || (isReachable && isBoss)}
        locked={node.visited}
      />

      {/* Snugly Integrated NB3 Die-Cut Sticker Icon OR Bold 52px Live Enemy Standee + Label */}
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
                  size={isBoss ? (compact ? 48 : 54) : (compact ? 43 : 52)}
                  mood={isBoss ? 'enraged' : 'menacing'}
                  showStandeeBase={false}
                  animate={false}
                  lightweight
                />
              </PaperSticker>
            </View>
          ) : (
            <View
              style={[
                { width: cfg.iconSize, height: cfg.iconSize },
                node.visited && st.visitedIconDim,
              ]}
            >
              <Image
                source={SUMMIT_ROOM_ICON_ASSETS[cfg.nb3Icon]}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={st.roomIconImg}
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

      {/* Folded Sunlit-Yellow "GO" Bookmark Ribbon Hanging Off Top-Right Corner with Gentle Follow-Through Bob */}
      {isReachable && <GoPennantBadge active={bobActive} colIndex={node.col} />}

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
      {...(webHoverProps ?? {})}
    >
      <Animated.View style={tileLiftStyle}>
        {isReachable ? (
          <Bob active={bobActive} amount={4} phase={bobPhase} periodMs={bobPeriodMs}>
            {inner}
          </Bob>
        ) : (
          inner
        )}
      </Animated.View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, position: 'relative', overflow: 'hidden' },
  mapBgImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  mapFgImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    zIndex: 1,
  },
  roomIconImg: {
    width: '100%',
    height: '100%',
  },
  actBanner: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    paddingHorizontal: 8,
    paddingTop: 10,
    paddingBottom: 2,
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
    minHeight: 36,
    paddingLeft: 26,
    paddingRight: 22,
    paddingVertical: 7,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actRibbonHostNarrow: {
    paddingLeft: 20,
    paddingRight: 16,
    minHeight: 32,
  },
  actRibbonPlate: {
    zIndex: 0,
  },
  actTitle: {
    position: 'relative',
    zIndex: 2,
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
  nodeFaceOverlayOverlap: {
    position: 'absolute',
    top: -8,
    left: 5,
    right: 5,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 7,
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
  promptStack: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
    paddingHorizontal: 10,
  },
  bossForecastPill: {
    maxWidth: 340,
    backgroundColor: 'rgba(251, 246, 234, 0.94)',
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#C5A25C',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 6,
    gap: 2,
    ...PAPER_SHADOW.sm,
  },
  bossForecastTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.crimsonDark,
    textAlign: 'center',
  },
  bossForecastHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    lineHeight: 14.5,
    fontWeight: '700',
    color: PAPER.ink,
    textAlign: 'center',
  },
  bossPrepCard: {
    backgroundColor: '#FFF7E2',
    borderWidth: 1.5,
    borderColor: '#D6B15C',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 3,
  },
  bossPrepEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: PAPER.goldDark,
  },
  bossPrepText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '700',
    color: PAPER.ink,
  },
});

export default SpireMap;
