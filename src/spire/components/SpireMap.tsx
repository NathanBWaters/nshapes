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
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import {
  CorrugatedPedestal,
  PaperRibbon,
  PaperSticker,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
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

const NODE_STYLE: Record<
  SpireNodeKind,
  { label: string; icon: IconName; top: string; rim: string; fg: string; iconColor: string }
> = {
  skirmish: {
    label: 'Battle',
    icon: 'lorc/crossed-swords',
    top: '#F5ECDA',
    rim: '#CBB592',
    fg: '#2B1F16',
    iconColor: '#4A3A2C',
  },
  elite: {
    label: 'Elite',
    icon: 'lorc/daemon-skull',
    top: '#DF5E58',
    rim: '#A63A35',
    fg: '#210F0D',
    iconColor: '#4A1512',
  },
  shop: {
    label: 'Shop',
    icon: 'lorc/crown-coin',
    top: '#EFC050',
    rim: '#BA8B1E',
    fg: '#2B1F16',
    iconColor: '#7A5109',
  },
  campfire: {
    label: 'Campfire',
    icon: 'lorc/campfire',
    top: '#E58A47',
    rim: '#B55C20',
    fg: '#2B1609',
    iconColor: '#8E2D0B',
  },
  event: {
    label: 'Mystery',
    icon: 'lorc/uncertainty',
    top: '#78B2DB',
    rim: '#4A82AA',
    fg: '#152A3B',
    iconColor: '#1E4668',
  },
  treasure: {
    label: 'Vault',
    icon: 'skoll/open-treasure-chest',
    top: '#58A79E',
    rim: '#2F756D',
    fg: '#102B28',
    iconColor: '#194A44',
  },
  boss: {
    label: 'FINAL BOSS',
    icon: 'lorc/crown',
    top: '#F2C744',
    rim: '#A97D16',
    fg: '#2B1F16',
    iconColor: '#7A4F07',
  },
};

interface MapBiomePalette {
  base: string;
  band1: string;
  band2: string;
  band3: string;
  band4: string;
  treeDark: string;
  treeLight: string;
  leafFill: string;
  leafStroke: string;
  accentFlower: string;
  capColor: string;
}

const MAP_BIOME_PALETTES: Record<BiomeId, MapBiomePalette> = {
  woods: {
    base: '#40634A',
    band1: '#537754',
    band2: '#71935E',
    band3: '#8EA96B',
    band4: '#9CB272',
    treeDark: '#36583E',
    treeLight: '#5C8256',
    leafFill: '#B9CC8C',
    leafStroke: '#506B42',
    accentFlower: '#F7DF8D',
    capColor: '#C4643E',
  },
  meadow: {
    base: '#5C8A5E',
    band1: '#72A065',
    band2: '#8EB871',
    band3: '#A9CA7D',
    band4: '#BAD68A',
    treeDark: '#477249',
    treeLight: '#76A665',
    leafFill: '#D4E49C',
    leafStroke: '#567846',
    accentFlower: '#FFF2B2',
    capColor: '#D96B4B',
  },
  canyon: {
    base: '#7F4D37',
    band1: '#9C6245',
    band2: '#BA7C56',
    band3: '#D2986B',
    band4: '#E0AE7D',
    treeDark: '#5B6B46',
    treeLight: '#7E8F5F',
    leafFill: '#E6C68E',
    leafStroke: '#7A4F30',
    accentFlower: '#F9DF7B',
    capColor: '#B54A32',
  },
  peaks: {
    base: '#4A647B',
    band1: '#617F98',
    band2: '#7D9CB5',
    band3: '#9EB9CE',
    band4: '#BDD3E2',
    treeDark: '#375364',
    treeLight: '#5A7B8C',
    leafFill: '#E5F1F8',
    leafStroke: '#4D6B82',
    accentFlower: '#FBF6EA',
    capColor: '#5B84A6',
  },
  summit: {
    base: '#2D2A4A',
    band1: '#3C3761',
    band2: '#50497A',
    band3: '#685E93',
    band4: '#7E72AA',
    treeDark: '#23203C',
    treeLight: '#433D6B',
    leafFill: '#E7D5F9',
    leafStroke: '#4A3F73',
    accentFlower: '#F9DF7B',
    capColor: '#A96AD6',
  },
};

const ROW_H = 88;
const TOP_PAD = 42;
const BOSS_ROW_EXTRA = 26;

/** Layered cut-paper biome forest/mountain/summit hills + center map crease + edge flora. */
const MapPaperTerrain: React.FC<{ biomeId: BiomeId }> = React.memo(function MapPaperTerrain({ biomeId }) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const p = MAP_BIOME_PALETTES[biomeId] ?? MAP_BIOME_PALETTES.woods;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 380 760" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`mp-crease-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#1A130D" stopOpacity="0" />
            <Stop offset="0.46" stopColor="#1A130D" stopOpacity="0.06" />
            <Stop offset="0.52" stopColor="#FFFDF7" stopOpacity="0.07" />
            <Stop offset="1" stopColor="#1A130D" stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {/* Deep base forest/peak cardstock */}
        <Rect x="0" y="0" width="380" height="760" fill={p.base} />

        {/* Layered undulating cut-paper hills with warm shadow cut edges */}
        <Path
          d="M 0 68 Q 95 22 195 72 Q 290 118 380 62 L 380 760 L 0 760 Z"
          fill="#1B261C"
          fillOpacity="0.18"
          transform="translate(0, -5)"
        />
        <Path
          d="M 0 68 Q 95 22 195 72 Q 290 118 380 62 L 380 760 L 0 760 Z"
          fill={p.band1}
        />

        <Path
          d="M 0 184 Q 112 134 218 192 Q 305 238 380 176 L 380 760 L 0 760 Z"
          fill="#1B261C"
          fillOpacity="0.16"
          transform="translate(0, -5)"
        />
        <Path
          d="M 0 184 Q 112 134 218 192 Q 305 238 380 176 L 380 760 L 0 760 Z"
          fill={p.band2}
        />

        <Path
          d="M 0 338 Q 88 292 178 342 Q 282 396 380 326 L 380 760 L 0 760 Z"
          fill="#1B261C"
          fillOpacity="0.14"
          transform="translate(0, -5)"
        />
        <Path
          d="M 0 338 Q 88 292 178 342 Q 282 396 380 326 L 380 760 L 0 760 Z"
          fill={p.band3}
        />

        <Path
          d="M 0 492 Q 118 448 228 504 Q 315 546 380 486 L 380 760 L 0 760 Z"
          fill="#1B261C"
          fillOpacity="0.14"
          transform="translate(0, -5)"
        />
        <Path
          d="M 0 492 Q 118 448 228 504 Q 315 546 380 486 L 380 760 L 0 760 Z"
          fill={p.band2}
        />

        <Path
          d="M 0 618 Q 100 578 212 630 Q 300 668 380 612 L 380 760 L 0 760 Z"
          fill="#1B261C"
          fillOpacity="0.15"
          transform="translate(0, -5)"
        />
        <Path
          d="M 0 618 Q 100 578 212 630 Q 300 668 380 612 L 380 760 L 0 760 Z"
          fill={p.band4}
        />

        {/* Cut-paper pine trees tucked along left & right edges */}
        {/* Left upper pine */}
        <G transform="translate(18, 224)">
          <Ellipse cx="0" cy="54" rx="16" ry="5" fill="#1E241C" fillOpacity="0.22" />
          <Rect x="-3" y="38" width="6" height="16" rx="1" fill="#704D32" />
          <Polygon points="0,0 18,32 -18,32" fill={p.treeDark} />
          <Polygon points="0,-16 14,14 -14,14" fill={p.treeLight} />
        </G>
        {/* Right upper pine */}
        <G transform="translate(362, 134)">
          <Ellipse cx="0" cy="54" rx="16" ry="5" fill="#1E241C" fillOpacity="0.22" />
          <Rect x="-3" y="38" width="6" height="16" rx="1" fill="#704D32" />
          <Polygon points="0,0 18,32 -18,32" fill={p.treeDark} />
          <Polygon points="0,-16 14,14 -14,14" fill={p.treeLight} />
        </G>
        {/* Right mid pine */}
        <G transform="translate(364, 268)">
          <Ellipse cx="0" cy="48" rx="14" ry="4" fill="#1E241C" fillOpacity="0.2" />
          <Rect x="-2.5" y="34" width="5" height="14" rx="1" fill="#704D32" />
          <Polygon points="0,2 15,28 -15,28" fill={p.treeDark} />
          <Polygon points="0,-12 12,12 -12,12" fill={p.treeLight} />
        </G>
        {/* Bottom-left & bottom-right corner pines */}
        <G transform="translate(22, 686)">
          <Rect x="-3" y="36" width="6" height="16" rx="1" fill="#704D32" />
          <Polygon points="0,0 20,36 -20,36" fill={p.treeDark} />
          <Polygon points="0,-18 15,14 -15,14" fill={p.treeLight} />
        </G>
        <G transform="translate(358, 692)">
          <Rect x="-3" y="36" width="6" height="16" rx="1" fill="#704D32" />
          <Polygon points="0,0 20,36 -20,36" fill={p.treeDark} />
          <Polygon points="0,-18 15,14 -15,14" fill={p.treeLight} />
        </G>

        {/* Paper-cut mushrooms, pebbles & wildflowers tucked near borders */}
        {/* Right mushroom & pebble */}
        <G transform="translate(344, 376)">
          <Ellipse cx="0" cy="14" rx="9" ry="3" fill="#1E241C" fillOpacity="0.2" />
          <Rect x="-3" y="4" width="6" height="10" rx="2" fill="#EFE4CE" />
          <Path d="M -11 6 Q 0 -10 11 6 Z" fill={p.capColor} />
          <Circle cx="-4" cy="1" r="1.8" fill="#FBF6EA" />
          <Circle cx="3" cy="-1" r="1.4" fill="#FBF6EA" />
          <Polygon points="10,14 18,4 28,10 24,18 12,18" fill="#B6AFA4" />
        </G>
        {/* Bottom mushroom pair */}
        <G transform="translate(248, 706)">
          <Rect x="-2.5" y="4" width="5" height="10" rx="2" fill="#EFE4CE" />
          <Path d="M -10 6 Q 0 -8 10 6 Z" fill={p.capColor} />
          <Circle cx="-3" cy="1" r="1.5" fill="#FBF6EA" />
          <Rect x="-14" y="8" width="4" height="7" rx="1.5" fill="#EFE4CE" />
          <Path d="M -19 10 Q -12 1 -5 10 Z" fill={p.capColor} />
        </G>
        {/* Bottom-left pebble */}
        <G transform="translate(124, 704)">
          <Polygon points="0,12 10,2 24,6 20,16 4,16" fill="#B9B2A7" />
          <Polygon points="18,16 26,10 34,14 30,20 20,20" fill="#9E978C" />
        </G>
        {/* Subtle paper wildflowers */}
        <G transform="translate(360, 444)">
          <Line x1="0" y1="6" x2="0" y2="24" stroke={p.treeDark} strokeWidth="2" />
          <Circle cx="0" cy="0" r="6" fill={p.accentFlower} />
          <Circle cx="0" cy="0" r="2.5" fill="#D97B2B" />
        </G>
        <G transform="translate(18, 520)">
          <Line x1="0" y1="6" x2="0" y2="24" stroke={p.treeDark} strokeWidth="2" />
          <Circle cx="0" cy="0" r="5.5" fill={p.accentFlower} />
          <Circle cx="0" cy="0" r="2.2" fill="#D97B2B" />
        </G>

        {/* Ultra-subtle vertical paper-map fold crease down center */}
        <Rect x="183" y="0" width="14" height="760" fill={`url(#mp-crease-${uid})`} />
      </Svg>
      <PaperTextureLayer tone="cream" opacity={0.14} blendMode="multiply" />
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

  // Row 6 (Boss) sits at the top (y = TOP_PAD); Row 0 (Entrance) at the bottom
  const totalH = TOP_PAD + BOSS_ROW_EXTRA + map.rows * ROW_H + 34;
  const centerX = (col: number, isBoss: boolean) => {
    if (isBoss) return canvasW / 2;
    const margin = Math.max(48, canvasW * 0.165);
    const span = Math.max(100, canvasW - margin * 2);
    return margin + (span * col) / Math.max(1, map.cols - 1);
  };
  const centerY = (row: number) => {
    const inv = map.rows - 1 - row;
    return TOP_PAD + (inv === 0 ? 22 : BOSS_ROW_EXTRA + inv * ROW_H);
  };

  // Auto-scroll to the player's next reachable row (instant on first paint / new Act, smooth climb on row advance!)
  const targetRow = useMemo(() => {
    const nextNode = map.nodes.find(n => reachable.has(n.id));
    return nextNode ? nextNode.row : 0;
  }, [map.nodes, reachable]);

  useEffect(() => {
    if (viewH <= 0) return;
    const y = Math.max(0, centerY(targetRow) - viewH * 0.55);
    const actChanged = lastActRef.current !== map.act;
    const shouldAnimate = didInitialScrollRef.current && !actChanged && !reducedMotion;
    didInitialScrollRef.current = true;
    lastActRef.current = map.act;
    scrollRef.current?.scrollTo({ y, animated: shouldAnimate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewH, map.act, targetRow, reducedMotion]);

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

  return (
    <View style={[st.root, { backgroundColor: palette.base }]} testID="spire-map">
      {/* Layered Cut-Paper Biome Hills & Edge Botanicals */}
      <MapPaperTerrain biomeId={map.biome} />

      {/* Top Act Ribbon + Help + String-Hung Boss Tag */}
      <SpireStaggerItem key={`act-banner-${map.act}`} index={0} count={1} distance={10} hero>
        <View style={[st.actBanner, isNarrow && st.actBannerNarrow]}>
          <View style={st.actRibbonHost}>
            <WashiTape
              variant="cream"
              angle={-26}
              width={28}
              height={11}
              opacity={0.88}
              style={st.actRibbonTape}
            />
            <PaperRibbon
              tone="cream"
              notches="both"
              stitched
              size="sm"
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
                {/* Subtle kraft hanging string from top edge */}
                <View pointerEvents="none" style={st.bossString} />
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
                  <View pointerEvents="none" style={st.bossTagStitch} />
                  <PaperSticker borderPx={1.8}>
                    <EnemyAvatar enemy={bossFoe} size={isNarrow ? 22 : 26} mood="enraged" lightweight />
                  </PaperSticker>
                  <Text style={[st.bossPreviewText, isNarrow && st.bossPreviewTextNarrow]} numberOfLines={1}>
                    {bossFoe.name}
                  </Text>
                  <Icon name="lorc/magnifying-glass" size={11} color="#92400E" noShadow />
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
            <Icon
              name={coopVotes.votesDiffer ? 'lorc/hourglass' : 'lorc/two-shadows'}
              size={13}
              color={coopVotes.votesDiffer ? '#92400E' : PAPER.ink}
              noShadow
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
          {/* Crisp Cream Stitched Dashed Trails + Tiny Cut-Paper Leaves at Midpoints */}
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
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;
                const isDiagonal = Math.abs(x2 - x1) > 16;

                return (
                  <G key={`${from.id}-${to.id}`}>
                    {/* Soft sepia stitch shadow */}
                    <Line
                      x1={x1}
                      y1={y1 + 1.5}
                      x2={x2}
                      y2={y2 + 1.5}
                      stroke="#1F291E"
                      strokeOpacity={0.3}
                      strokeWidth={isNextEdge ? 5 : 3.2}
                      strokeDasharray={isNextEdge || isVisitedEdge ? undefined : '7,6'}
                      strokeLinecap="round"
                    />
                    {/* Main stitched thread */}
                    <Line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={
                        isNextEdge
                          ? PAPER.goldLight
                          : isVisitedEdge
                            ? '#FFF9E3'
                            : '#EFE6D2'
                      }
                      strokeOpacity={isNextEdge || isVisitedEdge ? 0.98 : 0.84}
                      strokeWidth={isNextEdge ? 4 : isVisitedEdge ? 3.4 : 2.3}
                      strokeDasharray={isNextEdge || isVisitedEdge ? '9,5' : '7,6'}
                      strokeLinecap="round"
                    />
                    {/* Tiny cut-paper leaf cluster at diagonal trail crossings */}
                    {isDiagonal && (
                      <G transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)})`}>
                        <Ellipse
                          cx="-4"
                          cy="-2"
                          rx="4.2"
                          ry="2.2"
                          transform="rotate(-32 -4 -2)"
                          fill={palette.leafFill}
                          stroke={palette.leafStroke}
                          strokeWidth="0.9"
                        />
                        <Ellipse
                          cx="4"
                          cy="-2"
                          rx="4.2"
                          ry="2.2"
                          transform="rotate(32 4 -2)"
                          fill={palette.leafFill}
                          stroke={palette.leafStroke}
                          strokeWidth="0.9"
                        />
                      </G>
                    )}
                  </G>
                );
              })
            )}
          </Svg>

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
                bobPhase={node.col * IDLE_LOOP.triadPhaseRad + (nodeIdx % 3) * 0.45}
                bobPeriodMs={1160 + (node.col % 3) * 180}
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
  const w = isBoss ? 140 : 90;
  const surfaceH = isBoss ? 54 : 52;
  const depth = 8;
  const totalH = surfaceH + depth + 8;
  const foeDef = node.encounter?.foes[0] ?? null;
  const foeName = node.encounter?.name;
  const liveFoe = (isReachable || isBoss) && !node.visited && foeDef ? foeDisplay(foeDef) : null;
  const anyVote = localVoted || allyVoted;

  const resolvedTop = node.visited ? '#DDD3BE' : anyVote ? '#FFF3C4' : cfg.top;
  const resolvedRim = anyVote
    ? PAPER.teal
    : isReachable
      ? PAPER.gold
      : isCurrent
        ? PAPER.tealLight
        : cfg.rim;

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
          opacity: isReachable || isCurrent || canInspectBoss ? 1 : node.visited ? 0.72 : 0.9,
        },
      ]}
    >
      {/* 3D Beveled Corrugated Cardboard Tile */}
      <CorrugatedPedestal
        variant="tile"
        width={w}
        height={surfaceH}
        depth={depth}
        topColor={resolvedTop}
        accentColor={resolvedRim}
        active={isReachable || anyVote}
        locked={node.visited}
        stitched={false}
      />

      {/* Centered Die-Cut Icon / Enemy Cutout + Label on Top Face */}
      <View
        pointerEvents="none"
        style={[st.nodeFaceOverlay, { height: surfaceH }]}
      >
        <View style={st.nodeTop}>
          {liveFoe ? (
            <PaperSticker borderPx={2.2} showShadow>
              <EnemyAvatar
                enemy={liveFoe}
                size={isBoss ? 32 : 30}
                mood={isBoss ? 'enraged' : 'menacing'}
                lightweight
              />
            </PaperSticker>
          ) : (
            <PaperSticker borderPx={2} showShadow>
              <Icon
                name={cfg.icon}
                size={isBoss ? 22 : 20}
                color={node.visited ? PAPER.inkSoft : cfg.iconColor}
                noShadow
              />
            </PaperSticker>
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

      {/* Folded Sunny-Gold "GO" Bookmark Ribbon on Reachable Nodes */}
      {isReachable && (
        <View pointerEvents="none" style={st.goBookmarkWrap}>
          <View style={st.goBookmarkTop}>
            <Text style={st.goText}>GO</Text>
          </View>
          <Svg width={26} height={8} viewBox="0 0 26 8">
            <Polygon points="0,0 26,0 26,8 13,2 0,8" fill={PAPER.gold} />
            <Path d="M 0 8 L 13 2 L 26 8" fill="none" stroke={PAPER.goldEdge} strokeWidth={1.1} />
          </Svg>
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
        <Bob active={bobActive} amount={4} phase={bobPhase} periodMs={bobPeriodMs}>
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
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 8,
    paddingTop: 7,
    paddingBottom: 4,
    zIndex: 4,
  },
  actBannerNarrow: {
    paddingHorizontal: 5,
    gap: 4,
  },
  actRibbonHost: {
    position: 'relative',
    flexShrink: 1,
    minWidth: 0,
  },
  actRibbonTape: {
    position: 'absolute',
    top: -5,
    left: 6,
    zIndex: 8,
  },
  actRibbon: {
    maxWidth: '100%',
  },
  actTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  actTitleNarrow: {
    fontSize: 11,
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
  },
  bossString: {
    position: 'absolute',
    top: -10,
    right: 18,
    width: 2,
    height: 12,
    backgroundColor: '#C5AA82',
    zIndex: 1,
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
    paddingRight: 8,
    paddingVertical: 4,
    maxWidth: 146,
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
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 28,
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
  },
  nodeFaceOverlay: {
    position: 'absolute',
    top: 1,
    left: 6,
    right: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    zIndex: 5,
  },
  nodeTop: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  nodeLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    textAlign: 'center',
    width: '100%',
    letterSpacing: 0.1,
  },
  doneCheck: { fontSize: 11, fontWeight: '900', color: PAPER.teal },
  goBookmarkWrap: {
    position: 'absolute',
    top: -7,
    right: -4,
    alignItems: 'center',
    zIndex: 10,
    ...PAPER_SHADOW.sm,
  },
  goBookmarkTop: {
    width: 26,
    paddingTop: 3,
    paddingBottom: 1,
    backgroundColor: PAPER.gold,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1.1,
    borderBottomWidth: 0,
    borderColor: PAPER.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.3,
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
