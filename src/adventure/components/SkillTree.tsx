/**
 * One fighter's skill tree, drawn as a map (Clair Obscur style): round nodes
 * on a 7-column grid, linked by lines, grown from the fighter's passive root(s).
 * A node can be bought once anything it links to is owned. Every
 * fighter spends from all the stars earned (stars are not shared out between
 * fighters); refunds are free (a single node when nothing hangs off it, or the
 * whole fighter). Camp's ScrollView scrolls the map.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TouchableOpacity, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { AnimatedInkLine } from '@/components/InkStrokeDraw';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, OVERLAP, SCALE, SPRING, STAYS } from '@/utils/motion';
import { sfx } from '@/audio';
import type { CharacterName } from '@/types';
import type { AdventureSave, PassiveDef, SkillNode, TreePos } from '../types';
import { getPassive } from '../data/passives';
import {
  ACTIVE_TREE_CAP,
  archetypesOf,
  exclusiveConflictFor,
  exclusivePeersOf,
  getSkillNode,
  isGlassCannonNode,
  skillTreeOf,
  skillTreeRoots,
} from '../data/skillTrees';
import {
  availableStars,
  maxStars,
  buyNode,
  canBuyNode,
  fighterStarsSpent,
  isSkillTreeKnown,
  nodeStatus,
  refundBlockers,
  refundFighter,
  refundNode,
  totalStarsEarned,
  type NodeStatus,
} from '../progress';
import { LivingBreath } from './CompanionBubble';
import { Btn, INK, TONE } from './ui';
import { SpotlightHelpButton, SpotlightPortalHost, SpotlightTarget, useSpotlightOptional, useSpotlightTarget } from '@/spotlight';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const STAR = '#E0A800';
const COLS = 7;
/** Map width before the first layout pass (and in tests, where layout never runs) */
const DEFAULT_WIDTH = 340;
const LINE = '#8A7B6B';
const LINE_OWNED = COLORS.actionYellow;

interface Props {
  save: AdventureSave;
  fighter: CharacterName;
  onChange: (save: AdventureSave) => void;
  onBack: () => void;
  /** Parent Camp ScrollView ref so Spotlight targets auto-scroll into view on narrow phones */
  scrollRef?: React.RefObject<ScrollView | null>;
  /** Omit SkillTree's own header when Camp renders a single unified top bar above the ScrollView. */
  hideHeader?: boolean;
}

type TreeNodeStatus = NodeStatus | 'atCapacity' | 'exclusive';

const STATUS_LABEL: Record<TreeNodeStatus, string> = {
  owned: 'owned',
  buyable: 'can buy',
  needsStars: 'not enough stars',
  needsLink: 'locked',
  sealed: 'sealed',
  fighterLocked: 'locked',
  atCapacity: 'skill limit reached',
  exclusive: 'other upgrade picked',
};

/**
 * With a fighter: the stars that fighter can still spend, out of stars earned.
 * Without one (Camp header): stars earned, out of the campaign's total.
 */
export const StarPool: React.FC<{ save: AdventureSave; fighter?: CharacterName; testID?: string }> = ({ save, fighter, testID }) => {
  const value = fighter ? availableStars(save, fighter) : totalStarsEarned(save);
  const of = fighter ? totalStarsEarned(save) : maxStars();
  const label = fighter ? `${value} of ${of} stars left for ${fighter}` : `${value} of ${of} stars earned`;
  return (
    <View testID={testID} style={st.pool} accessibilityLabel={label}>
      <Text style={st.poolGlyph}>★</Text>
      <Text style={st.poolText}>{value}</Text>
      <Text style={st.poolSub}>/ {of}</Text>
    </View>
  );
};

/** Pixel geometry of the map for a given width. */
const geometry = (width: number, rows: number) => {
  const cell = width / COLS;
  const node = Math.min(46, Math.round(cell * 0.72));
  const root = Math.round(node * 1.24);
  const rowH = Math.max(cell, node + 24);
  const center = (p: TreePos) => ({ x: (p.col + 0.5) * cell, y: p.row * rowH + root / 2 + 8 });
  return { cell, node, root, rowH, center, height: (rows - 1) * rowH + root + 36 };
};

const SkillTree: React.FC<Props> = ({ save, fighter, onChange, onBack, scrollRef, hideHeader = false }) => {
  const reduced = useReducedMotion();
  const nodes = skillTreeOf(fighter);
  const roots = skillTreeRoots(fighter);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPassiveId, setSelectedPassiveId] = useState<string | null>(null);
  const [lastBuy, setLastBuy] = useState<{ nodeId: string; seq: number } | null>(null);
  const [activeArchetypeId, setActiveArchetypeId] = useState<string | null>(null);
  useEffect(() => {
    setActiveArchetypeId(null);
    setSelectedId(null);
    setSelectedPassiveId(null);
    setLastBuy(null);
  }, [fighter]);
  const archetypes = useMemo(() => archetypesOf(fighter), [fighter]);
  const activeArchetype = useMemo(
    () => archetypes.find(a => a.id === activeArchetypeId) ?? null,
    [archetypes, activeArchetypeId]
  );
  const highlightedNodeIds = useMemo(
    () => (activeArchetype ? new Set(activeArchetype.nodeIds) : null),
    [activeArchetype]
  );
  const selected = nodes.find(n => n.id === selectedId) ?? null;
  const lastSelectedRef = useRef<SkillNode | null>(selected);
  if (selected) lastSelectedRef.current = selected;
  const spentHere = fighterStarsSpent(save, fighter);
  const ownedForFighter = save.skillNodes[fighter] ?? [];
  const capRatio = Math.max(0, Math.min(1, spentHere / Math.max(1, ACTIVE_TREE_CAP)));
  const status = new Map<string, TreeNodeStatus>(
    nodes.map(n => {
      const base = nodeStatus(save, n.id);
      if (base === 'owned' || base === 'fighterLocked' || base === 'sealed' || base === 'needsLink' || base === 'exclusive') {
        return [n.id, base];
      }
      if (exclusiveConflictFor(ownedForFighter, n.id)) {
        return [n.id, 'exclusive'];
      }
      if (spentHere + n.cost > ACTIVE_TREE_CAP) {
        return [n.id, 'atCapacity'];
      }
      return [n.id, base];
    })
  );

  const rows = Math.max(...nodes.map(n => n.pos.row), ...roots.map(r => r.pos.row)) + 1;
  const g = geometry(width, rows);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== width) setWidth(w);
  };

  // Every link once: node–node pairs (a < b) and node–root links
  const rootPos = new Map(roots.map(r => [r.passive, r.pos]));
  const lines: { key: string; aId: string; bId: string; a: TreePos; b: TreePos; lit: boolean; frontier: boolean }[] = [];
  for (const n of nodes) {
    const owned = status.get(n.id) === 'owned';
    for (const other of n.links) {
      if (other < n.id) continue;
      const otherOwned = status.get(other) === 'owned';
      lines.push({
        key: `${n.id}~${other}`,
        aId: n.id,
        bId: other,
        a: n.pos,
        b: getSkillNode(other)!.pos,
        lit: owned && otherOwned,
        frontier: owned !== otherOwned,
      });
    }
    for (const p of n.roots) {
      lines.push({
        key: `${p}~${n.id}`,
        aId: p,
        bId: n.id,
        a: rootPos.get(p)!,
        b: n.pos,
        lit: owned,
        frontier: !owned,
      });
    }
  }

  // Newly lit lines touching the node just bought (draw golden beam from owned parent → bought node)
  const freshBeams = lastBuy && !reduced
    ? lines
        .filter(l => l.lit && (l.aId === lastBuy.nodeId || l.bId === lastBuy.nodeId))
        .map(l => {
          const from = l.aId === lastBuy.nodeId ? g.center(l.b) : g.center(l.a);
          const to = l.aId === lastBuy.nodeId ? g.center(l.a) : g.center(l.b);
          return { key: `${l.key}-${lastBuy.seq}`, from, to };
        })
    : [];

  const detailNode = selected ?? lastSelectedRef.current;
  const selectedPassive = selectedPassiveId ? getPassive(selectedPassiveId as typeof roots[number]['passive']) : null;
  const lastPassiveRef = useRef<PassiveDef | null>(selectedPassive);
  if (selectedPassive) lastPassiveRef.current = selectedPassive;
  const detailPassive = selectedPassive ?? lastPassiveRef.current;
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const dismissTransient = spotlight?.dismissTransient;
  const showSkillHelp = Boolean(spotlight && !spotlight.persisted.disabledAll);
  const firstBuyableNodeId = nodes.find(n => status.get(n.id) === 'buyable')?.id ?? null;
  const canGuideSkillTree = isSkillTreeKnown(save) && availableStars(save, fighter) > 0 && Boolean(firstBuyableNodeId);

  const rootBounds = useMemo(() => {
    if (roots.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const r of roots) {
      const c = g.center(r.pos);
      minX = Math.min(minX, c.x - g.root / 2);
      minY = Math.min(minY, c.y - g.root / 2);
      maxX = Math.max(maxX, c.x + g.root / 2);
      maxY = Math.max(maxY, c.y + g.root / 2);
    }
    return { left: minX, top: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  }, [roots, g]);
  const rootsTargetRef = useSpotlightTarget('skill:roots', { enabled: Boolean(rootBounds), scrollRef });

  useEffect(() => {
    if (!triggerTour || !canGuideSkillTree) return;
    const t = setTimeout(() => {
      triggerTour('adv_skill_tree_walkthrough', { speaker: fighter });
    }, 320);
    return () => clearTimeout(t);
  }, [triggerTour, canGuideSkillTree, fighter]);

  useEffect(() => () => {
    dismissTransient?.('adv_skill_tree_walkthrough');
  }, [dismissTransient]);

  return (
    <View style={st.root} testID={`skill-tree-${fighter}`}>
      {!hideHeader && (
        <View style={st.head}>
          <TouchableOpacity testID="skill-tree-back" onPress={() => { sfx('back'); onBack(); }} style={st.back} accessibilityLabel="Back to fighters">
            <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
          </TouchableOpacity>
          <LivingBreath seedKey={`skill-head-${fighter}`} size={36}>
            <FighterAvatar character={fighter} size={36} mood="anticipation" framed animate={false} />
          </LivingBreath>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.title} numberOfLines={1}>{fighter}</Text>
            <Text style={st.sub} numberOfLines={1}>{spentHere}/{ACTIVE_TREE_CAP}★ spent</Text>
          </View>
          {showSkillHelp && (
            <SpotlightHelpButton tourId="adv_skill_tree_walkthrough" compact testID="skill-tree-help-btn" />
          )}
          <SpotlightTarget id="skill:stars">
            <StarPool save={save} fighter={fighter} testID="skill-tree-stars" />
          </SpotlightTarget>
        </View>
      )}

      {spentHere > 0 && (
        <View style={st.respecStrip}>
          <Text style={st.respecHint} numberOfLines={1}>
            {spentHere}/{ACTIVE_TREE_CAP}★ spent · free refunds
          </Text>
          <TouchableOpacity
            testID="skill-respec-top"
            onPress={() => {
              sfx('coin');
              setSelectedId(null);
              setLastBuy(null);
              onChange(refundFighter(save, fighter));
            }}
            style={st.respecTopBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Free Respec: refund all ${spentHere} stars on ${fighter}`}
          >
            <Icon name="lorc/recycle" size={12} color={INK} noShadow />
            <Text style={st.respecTopText}>Respec +{spentHere}★</Text>
          </TouchableOpacity>
        </View>
      )}

      {spentHere >= Math.ceil(ACTIVE_TREE_CAP * 0.5) && (
        <View style={st.capacityBox} testID="skill-tree-capacity">
          <View style={st.capacityHead}>
            <Text style={st.capacityLabel}>SKILL LIMIT</Text>
            <Text style={st.capacityValue}>{spentHere} / {ACTIVE_TREE_CAP}★</Text>
          </View>
          <CapacityBar ratio={capRatio} atCap={spentHere >= ACTIVE_TREE_CAP} reduced={reduced} />
        </View>
      )}

      {archetypes.length > 0 && (
        <View style={st.archWrap} testID="skill-archetypes">
          <View style={st.archRow}>
            {archetypes.map(a => {
              const on = a.id === activeArchetypeId;
              const ownedInArch = a.nodeIds.filter(id => status.get(id) === 'owned').length;
              return (
                <TouchableOpacity
                  key={a.id}
                  testID={`skill-archetype-${a.id}`}
                  onPress={() => {
                    sfx('click');
                    setActiveArchetypeId(on ? null : a.id);
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    st.archPill,
                    { borderColor: on ? a.color : 'rgba(233, 223, 210, 0.28)' },
                    on && { backgroundColor: a.color },
                  ]}
                >
                  <View style={[st.archDot, { backgroundColor: on ? COLORS.canvasWhite : a.color }]} />
                  <Text style={[st.archPillText, on && st.archPillTextOn]} numberOfLines={1}>{a.label}</Text>
                  {ownedInArch > 0 && (
                    <Text style={[st.archPillCount, on && st.archPillTextOn]}>
                      {ownedInArch}/{a.nodeIds.length}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
            {activeArchetype && (
              <TouchableOpacity
                testID="skill-archetype-clear"
                onPress={() => { sfx('click'); setActiveArchetypeId(null); }}
                style={st.archClearBtn}
              >
                <Text style={st.archClearText}>All</Text>
              </TouchableOpacity>
            )}
          </View>
          {activeArchetype && (
            <View
              testID="skill-archetype-summary"
              style={st.archSummary}
            >
              <View style={[st.archSummaryDot, { backgroundColor: activeArchetype.color }]} />
              <Text style={st.archSummaryText}>
                <Text style={st.archSummaryTitle}>{activeArchetype.label}: </Text>
                {activeArchetype.summary}
              </Text>
            </View>
          )}
        </View>
      )}

      <View style={[st.map, { height: g.height }]} onLayout={onLayout} testID="skill-map">
        <Svg width={width} height={g.height} style={StyleSheet.absoluteFill}>
          {lines.map(l => {
            const a = g.center(l.a), b = g.center(l.b);
            const aIsRoot = rootPos.has(l.aId as typeof roots[number]['passive']);
            const touchesArch = highlightedNodeIds
              ? (aIsRoot ? highlightedNodeIds.has(l.bId) : highlightedNodeIds.has(l.aId) && highlightedNodeIds.has(l.bId))
              : false;
            const dimmed = Boolean(highlightedNodeIds && !touchesArch);
            const stroke = activeArchetype && touchesArch
              ? activeArchetype.color
              : l.lit
                ? LINE_OWNED
                : l.frontier
                  ? '#E9DFD2'
                  : LINE;
            return (
              <Line
                key={l.key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={touchesArch ? 4.5 : l.lit ? 5 : l.frontier ? 2.5 : 2}
                strokeOpacity={dimmed ? 0.25 : 1}
                strokeDasharray={l.frontier && !touchesArch ? '5,4' : undefined}
                strokeLinecap="round"
              />
            );
          })}
        </Svg>

        {/* Animated golden draw-on beams highlighting newly purchased skill links */}
        {freshBeams.map(beam => (
          <AnimatedLinkBeam key={beam.key} from={beam.from} to={beam.to} reduced={reduced} />
        ))}

        {rootBounds && (
          <View
            ref={rootsTargetRef}
            collapsable={false}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: rootBounds.left,
              top: rootBounds.top,
              width: rootBounds.width,
              height: rootBounds.height,
            }}
          />
        )}

        {roots.map(({ passive, pos }) => {
          const p = getPassive(passive);
          const c = g.center(pos);
          const labelW = Math.max(g.root + 40, 96);
          return (
            <View
              key={passive}
              style={[st.rootWrap, { left: c.x - labelW / 2, top: c.y - g.root / 2, width: labelW }]}
            >
              <TouchableOpacity
                testID={`skill-root-${passive}`}
                onPress={() => {
                  sfx('click');
                  setSelectedId(null);
                  setSelectedPassiveId(passive);
                }}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, passive, free. Tap to read`}
                style={[st.rootNode, { width: g.root, height: g.root, borderRadius: g.root / 2 }]}
              >
                <Icon name={p.icon} size={Math.round(g.root * 0.5)} color={INK} />
              </TouchableOpacity>
              <View style={st.rootLabelPill} pointerEvents="none">
                <Text testID={`skill-passive-${passive}`} style={st.rootLabel} numberOfLines={1}>
                  {p.name}
                </Text>
              </View>
            </View>
          );
        })}

        {nodes.map(n => {
          const isFirstBuyable = n.id === firstBuyableNodeId;
          const archHighlightColor =
            activeArchetype && highlightedNodeIds?.has(n.id) ? activeArchetype.color : undefined;
          const archDimmed = Boolean(highlightedNodeIds && !highlightedNodeIds.has(n.id));
          return (
            <MapNode
              key={n.id}
              node={n}
              status={status.get(n.id)!}
              selected={n.id === selectedId}
              highlightColor={archHighlightColor}
              dimmed={archDimmed}
              celebrateSeq={lastBuy?.nodeId === n.id ? lastBuy.seq : 0}
              reduced={reduced}
              size={g.node}
              center={g.center(n.pos)}
              spotlightTargetId={isFirstBuyable ? 'skill:first-buyable' : undefined}
              scrollRef={scrollRef}
              onPress={() => {
                sfx('click');
                if (isFirstBuyable) spotlight?.notifyTargetActivated('skill:first-buyable');
                setSelectedId(n.id === selectedId ? null : n.id);
              }}
            />
          );
        })}
      </View>

      <View style={st.legend}>
        <Legend color={COLORS.logicTeal} label="Owned" />
        <Legend color={COLORS.actionYellow} label="Can buy" />
        <Legend color="#7A6B5D" label="Locked" />
        <Legend color="#DC2626" label="1♥ Glass" />
        <Legend color={INK} label="◆ Big Upgrade" diamond />
      </View>

      {spentHere > 0 && (
        <Btn
          testID="skill-refund-fighter"
          small
          variant="secondary"
          icon="lorc/recycle"
          label={`Refund all ${spentHere}★`}
          onPress={() => { sfx('coin'); setSelectedId(null); setLastBuy(null); onChange(refundFighter(save, fighter)); }}
          style={{ alignSelf: 'center' }}
        />
      )}

      {detailNode && (
        <NodeDetail
          visible={Boolean(selected)}
          save={save}
          node={detailNode}
          status={status.get(detailNode.id) ?? 'needsLink'}
          nodeArchetypes={archetypes.filter(a => a.nodeIds.includes(detailNode.id))}
          onBuy={() => {
            sfx('levelup');
            spotlight?.notifyTargetActivated('skill:buy-btn');
            setLastBuy(prev => ({ nodeId: detailNode.id, seq: (prev?.seq ?? 0) + 1 }));
            onChange(buyNode(save, detailNode.id));
            setSelectedId(null);
          }}
          onSwapExclusive={conflictId => {
            sfx('levelup');
            setLastBuy(prev => ({ nodeId: detailNode.id, seq: (prev?.seq ?? 0) + 1 }));
            onChange(buyNode(refundNode(save, conflictId), detailNode.id));
            setSelectedId(null);
          }}
          onRefund={() => {
            sfx('coin');
            setLastBuy(null);
            onChange(refundNode(save, detailNode.id));
            setSelectedId(null);
          }}
          onClose={() => setSelectedId(null)}
        />
      )}
      {detailPassive && (
        <PassiveDetail
          visible={Boolean(selectedPassive)}
          passive={detailPassive}
          onClose={() => setSelectedPassiveId(null)}
        />
      )}
    </View>
  );
};

/** GPU-only scaleX capacity fill bar. */
const CapacityBar: React.FC<{ ratio: number; atCap: boolean; reduced: boolean }> = ({ ratio, atCap, reduced }) => {
  const fill = useSharedValue(ratio);
  useEffect(() => {
    if (reduced) {
      fill.value = ratio;
      return;
    }
    fill.value = withTiming(ratio, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(fill);
  }, [ratio, reduced, fill]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: fill.value }],
  }));

  return (
    <View style={st.capacityTrack}>
      <Animated.View
        style={[
          st.capacityFill,
          { backgroundColor: atCap ? COLORS.impactRed : COLORS.logicTeal },
          fillStyle,
        ]}
      />
    </View>
  );
};

const BEAM_PAD = 10;

/** Golden ink connector draw-on beam shooting from parent → just-bought node. */
const AnimatedLinkBeam: React.FC<{
  from: { x: number; y: number };
  to: { x: number; y: number };
  reduced?: boolean;
}> = ({ from, to, reduced = false }) => {
  const minX = Math.min(from.x, to.x) - BEAM_PAD;
  const minY = Math.min(from.y, to.y) - BEAM_PAD;
  const boxW = Math.max(1, Math.abs(to.x - from.x) + BEAM_PAD * 2);
  const boxH = Math.max(1, Math.abs(to.y - from.y) + BEAM_PAD * 2);
  const lx1 = from.x - minX;
  const ly1 = from.y - minY;
  const lx2 = to.x - minX;
  const ly2 = to.y - minY;
  const glowO = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(glowO);
    glowO.value = 0;
    if (reduced) {
      return () => cancelAnimation(glowO);
    }
    glowO.value = withDelay(
      OVERLAP.primaryMs,
      withSequence(
        withTiming(1, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(1, { duration: MS.move, easing: EASE.ui }),
        withTiming(0, { duration: MS.panel, easing: EASE.enterSoft })
      )
    );
    return () => cancelAnimation(glowO);
  }, [reduced, glowO]);

  const style = useAnimatedStyle(() => ({
    opacity: glowO.value,
  }));

  return (
    <Animated.View
      testID="skill-link-beam"
      pointerEvents="none"
      style={[
        st.linkBeamWrap,
        {
          left: minX,
          top: minY,
          width: boxW,
          height: boxH,
        },
        style,
      ]}
    >
      <Svg width={boxW} height={boxH}>
        <AnimatedInkLine
          x1={lx1}
          y1={ly1}
          x2={lx2}
          y2={ly2}
          stroke="#FFF3B0"
          strokeWidth={10}
          durationMs={MS.move}
          delayMs={OVERLAP.primaryMs}
          reduced={reduced}
        />
        <AnimatedInkLine
          x1={lx1}
          y1={ly1}
          x2={lx2}
          y2={ly2}
          stroke={LINE_OWNED}
          strokeWidth={6}
          durationMs={MS.move}
          delayMs={OVERLAP.primaryMs}
          reduced={reduced}
        />
      </Svg>
    </Animated.View>
  );
};

const PassiveDetail: React.FC<{
  visible: boolean;
  passive: PassiveDef;
  onClose: () => void;
}> = ({ visible, passive, onClose }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, {
    travelY: 36,
    sheet: true,
  });
  if (!rendered) return null;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose}>
      <View
        style={[
          st.sheetWrap,
          {
            paddingTop: Math.max(12, insets.top + 8),
            paddingBottom: Math.max(12, insets.bottom + 8),
            paddingLeft: Math.max(12, insets.left),
            paddingRight: Math.max(12, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.sheetBackdrop, backdropStyle]} />
        <TouchableOpacity style={StyleSheet.absoluteFill} disabled={closing} onPress={onClose} accessibilityLabel="Close passive details" />
        <Animated.View style={[st.detail, panelStyle]} testID="skill-passive-detail">
          <Animated.View style={[st.detailBodyWrap, contentStyle]}>
            <View style={st.detailHead}>
              <View style={[st.passiveIcon, { backgroundColor: COLORS.actionYellow }]}>
                <Icon name={passive.icon} size={18} color={INK} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.detailName} numberOfLines={1}>{passive.name}</Text>
                <Text style={st.detailMeta}>Innate passive · Always active</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={st.back} accessibilityLabel="Close passive details">
                <Text style={{ fontWeight: '900', color: INK }}>✕</Text>
              </TouchableOpacity>
            </View>
            <Text style={st.detailText}>{passive.text}</Text>
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const Legend: React.FC<{ color: string; label: string; diamond?: boolean }> = ({ color, label, diamond }) => (
  <View style={st.legendItem}>
    {!diamond && <View style={[st.legendDot, { borderColor: color }]} />}
    <Text style={st.legendText}>{label}</Text>
  </View>
);

const MapNode: React.FC<{
  node: SkillNode;
  status: TreeNodeStatus;
  selected: boolean;
  highlightColor?: string;
  dimmed?: boolean;
  celebrateSeq: number;
  reduced: boolean;
  size: number;
  center: { x: number; y: number };
  spotlightTargetId?: string;
  scrollRef?: React.RefObject<ScrollView | null>;
  onPress: () => void;
}> = ({ node, status, selected, highlightColor, dimmed, celebrateSeq, reduced, size, center, spotlightTargetId, scrollRef, onPress }) => {
  const nodeTargetRef = useSpotlightTarget(spotlightTargetId, { scrollRef });
  const owned = status === 'owned';
  const reachable = status === 'buyable' || status === 'needsStars' || status === 'atCapacity';
  const locked = !owned && !reachable;
  const glass = isGlassCannonNode(node);
  /** Capstones (5★+) and late-tree exclusive passives are diamonds */
  const capstone = node.cost >= 5 || Boolean(node.scalingPassiveId) || glass;
  const box = capstone ? Math.round(size * 0.82) : size;

  const pressed = useSharedValue(0);
  const popScale = useSharedValue(1);
  const ringScale = useSharedValue(0.75);
  const ringO = useSharedValue(0);

  useEffect(() => {
    if (celebrateSeq === 0) return;
    if (reduced) {
      ringO.value = withSequence(
        STAYS.reduceMotion,
        withTiming<number>(0.85, { duration: OVERLAP.secondaryMs, easing: EASE.ui, ...STAYS }),
        withTiming<number>(0, { duration: MS.quick, easing: EASE.exitSoft, ...STAYS })
      );
      ringScale.value = 1.25;
      return;
    }
    popScale.value = withDelay(
      OVERLAP.primaryMs,
      withSequence(
        withTiming(SCALE.reward, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      )
    );
    ringScale.value = 0.72;
    ringScale.value = withDelay(
      OVERLAP.primaryMs,
      withTiming(2.1, { duration: MS.panel + MS.feedback, easing: EASE.enterSoft })
    );
    ringO.value = withDelay(
      OVERLAP.primaryMs,
      withSequence(
        withTiming(0.95, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.panel + OVERLAP.secondaryMs, easing: EASE.enterSoft })
      )
    );
  }, [celebrateSeq, reduced, popScale, ringScale, ringO]);

  useEffect(() => () => {
    cancelAnimation(pressed);
    cancelAnimation(popScale);
    cancelAnimation(ringScale);
    cancelAnimation(ringO);
  }, [pressed, popScale, ringScale, ringO]);

  const nodeAnimStyle = useAnimatedStyle(() => {
    const pressScale = reduced ? 1 : 1 - pressed.value * (1 - BTN_PRESS.scale);
    return {
      transform: [{ scale: popScale.value * pressScale }],
    };
  });

  const ringAnimStyle = useAnimatedStyle(() => ({
    opacity: ringO.value,
    transform: [{ scale: ringScale.value }],
  }));

  return (
    <AnimatedPressable
      testID={`skill-node-${node.id}`}
      onPress={onPress}
      onPressIn={() => {
        pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
      }}
      onPressOut={() => {
        pressed.value = withSpring(0, SPRING.snappy);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${node.name}${glass ? ', Danger: 1 Heart Only' : ''}, ${node.cost} stars, ${STATUS_LABEL[status]}`}
      style={[
        st.nodeWrap,
        { left: center.x - size / 2 - 8, top: center.y - size / 2, width: size + 16 },
        dimmed && { opacity: 0.34 },
      ]}
    >
      <View ref={nodeTargetRef} collapsable={false} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          testID={celebrateSeq > 0 ? `skill-node-burst-${node.id}` : undefined}
          pointerEvents="none"
          style={[
            st.burstRing,
            { width: size, height: size, borderRadius: size / 2 },
            ringAnimStyle,
          ]}
        />
        <Animated.View style={nodeAnimStyle}>
          <View
            style={[
              st.node,
              { width: box, height: box, borderRadius: capstone ? 6 : size / 2 },
              capstone && { transform: [{ rotate: '45deg' }] },
              owned && st.nodeOwned,
              status === 'buyable' && st.nodeBuyable,
              status === 'needsStars' && st.nodeNeedsStars,
              locked && st.nodeLocked,
              glass && !owned && status !== 'buyable' && st.nodeGlass,
              glass && status === 'buyable' && st.nodeGlassBuyable,
              glass && owned && st.nodeGlassOwned,
              highlightColor && { borderColor: highlightColor, borderWidth: 3.5 },
              selected && st.nodeSelected,
            ]}
          >
            <View style={capstone ? { transform: [{ rotate: '-45deg' }] } : undefined}>
              <Icon
                name={locked && !glass ? 'lorc/padlock' : node.icon}
                size={Math.round(size * (locked && !glass ? 0.38 : 0.5))}
                color={owned ? COLORS.canvasWhite : glass ? '#FCA5A5' : locked ? '#A89A8B' : INK}
              />
            </View>
          </View>
        </Animated.View>
      </View>
      <Text
        style={[
          st.cost,
          owned && { color: '#7FE3D3' },
          status === 'buyable' && { color: COLORS.actionYellow },
          glass && { color: owned ? '#FECACA' : '#FCA5A5' },
        ]}
        numberOfLines={1}
      >
        {owned
          ? glass
            ? '✓ 1♥'
            : '✓'
          : status === 'sealed'
            ? `${node.requires?.starsEarned}★ earned`
            : glass
              ? `1♥ ★${node.cost}`
              : `★${node.cost}`}
      </Text>
    </AnimatedPressable>
  );
};

const DETAIL_OUTER_RADIUS = RADIUS.sheet;
const DETAIL_PADDING = 12;
const DETAIL_INNER_RADIUS = Math.max(4, DETAIL_OUTER_RADIUS - DETAIL_PADDING);

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const NodeDetail: React.FC<{
  visible: boolean;
  save: AdventureSave;
  node: SkillNode;
  status: TreeNodeStatus;
  nodeArchetypes: ReturnType<typeof archetypesOf>;
  onBuy: () => void;
  onSwapExclusive: (conflictId: string) => void;
  onRefund: () => void;
  onClose: () => void;
}> = ({ visible, save, node, status, nodeArchetypes, onBuy, onSwapExclusive, onRefund, onClose }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, {
    travelY: 36,
    sheet: true,
  });
  if (!rendered) return null;

  const neighbours = [...node.roots.map(p => getPassive(p).name), ...node.links.map(id => getSkillNode(id)!.name)];
  const blockers = status === 'owned' ? refundBlockers(save, node.id) : [];
  const exclusivePeers = exclusivePeersOf(node.id);
  const activeConflict = exclusiveConflictFor(save.skillNodes[node.fighter] ?? [], node.id);
  const spentHere = fighterStarsSpent(save, node.fighter);
  const glass = isGlassCannonNode(node);
  const canQuickSwap = Boolean(
    status === 'exclusive' &&
      activeConflict &&
      refundBlockers(save, activeConflict.id).length === 0 &&
      canBuyNode(refundNode(save, activeConflict.id), node.id)
  );
  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose}>
      <View
        style={[
          st.sheetWrap,
          {
            paddingTop: Math.max(12, insets.top + 8),
            paddingBottom: Math.max(12, insets.bottom + 8),
            paddingLeft: Math.max(12, insets.left),
            paddingRight: Math.max(12, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.sheetBackdrop, backdropStyle]} />
        <TouchableOpacity style={StyleSheet.absoluteFill} disabled={closing} onPress={onClose} accessibilityLabel="Close details" />
        <Animated.View style={[st.detail, panelStyle]} testID="skill-detail">
          <Animated.View style={[st.detailBodyWrap, contentStyle]}>
            <View style={st.detailHead}>
              <View style={st.passiveIcon}><Icon name={node.icon} size={18} color={INK} /></View>
              <View style={{ flex: 1 }}>
                <Text style={st.detailName}>{node.name}</Text>
                <Text style={st.detailMeta}>★{node.cost}{node.requires ? ` · sealed until ${node.requires.starsEarned}★ earned` : ''}</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={st.back} accessibilityLabel="Close details">
                <Text style={{ fontWeight: '900', color: INK }}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={st.detailScroll} contentContainerStyle={st.detailScrollContent} bounces={false}>
              {nodeArchetypes.length > 0 && (
                <View style={st.detailArchRow}>
                  {nodeArchetypes.map(a => (
                    <View key={a.id} style={[st.detailArchPill, { borderColor: a.color }]}>
                      <View style={[st.archDot, { backgroundColor: a.color }]} />
                      <Text style={st.detailArchText}>{a.label}</Text>
                    </View>
                  ))}
                </View>
              )}
              {glass && (
                <View style={st.glassBanner} testID="skill-glass-warning">
                  <Text style={st.glassBannerTitle}>DANGER — 1 HEART ONLY</Text>
                  <Text style={st.glassBannerSub}>
                    Locks your health to 1 Heart all fight (can&apos;t be raised by heals or upgrades) in exchange for huge damage!
                  </Text>
                </View>
              )}
              <Text style={st.detailText}>{node.text}</Text>
              {exclusivePeers.length > 0 && (
                <Text style={st.detailExclusive}>
                  {`⇄ Pick 1 of ${exclusivePeers.length + 1} ${node.scalingPassiveId ? 'passives' : 'upgrades'} (cannot combine with ${exclusivePeers.map(p => p.name).join(' or ')})`}
                </Text>
              )}
              <Text style={st.detailLinks}>Links to: {neighbours.join(', ')}</Text>
              {status === 'owned' ? (
                <Text style={st.detailNote}>
                  {blockers.length > 0
                    ? `Owned. Refund ${blockers.map(b => b.name).join(', ')} first: ${blockers.length === 1 ? 'it hangs' : 'they hang'} off this node.`
                    : 'Owned. It is on in every fight with this fighter.'}
                </Text>
              ) : status === 'exclusive' && activeConflict ? (
                <Text style={st.detailNote}>Locked by {activeConflict.name}. Refund {activeConflict.name} first to swap to this {node.scalingPassiveId ? 'passive' : 'upgrade'} (refunds are free).</Text>
              ) : status === 'atCapacity' ? (
                <Text style={st.detailNote}>Skill limit reached ({spentHere}/{ACTIVE_TREE_CAP}★). Refund {spentHere + node.cost - ACTIVE_TREE_CAP}★ elsewhere to slot {node.name} — refunds are free.</Text>
              ) : status === 'needsLink' ? (
                <Text style={st.detailNote}>Buy a node it links to first.</Text>
              ) : status === 'sealed' ? (
                <Text style={st.detailNote}>Sealed until you have earned {node.requires?.starsEarned}★ in all (you have {totalStarsEarned(save)}★).</Text>
              ) : status === 'needsStars' ? (
                <Text style={st.detailNote}>Needs {node.cost}★, {node.fighter} has {availableStars(save, node.fighter)}★ left. Earn more stars on the map or refund some of {node.fighter}'s nodes.</Text>
              ) : status === 'fighterLocked' ? (
                <Text style={st.detailNote}>Unlock this fighter first.</Text>
              ) : null}
            </ScrollView>
            {status === 'owned' ? (
              <Btn testID="skill-refund-node" variant="secondary" icon="lorc/recycle" label={`Refund +${node.cost}★`} disabled={blockers.length > 0} onPress={onRefund} style={{ borderRadius: DETAIL_INNER_RADIUS }} />
            ) : canQuickSwap && activeConflict ? (
              <Btn
                testID="skill-swap-exclusive"
                icon="lorc/recycle"
                label={`Swap from ${activeConflict.name} (free)`}
                style={{ borderRadius: DETAIL_INNER_RADIUS }}
                onPress={() => onSwapExclusive(activeConflict.id)}
              />
            ) : (
              <SpotlightTarget id="skill:buy-btn" enabled={status === 'buyable'}>
                <Btn
                  testID="skill-buy"
                  label={`Buy for ${node.cost}★`}
                  disabled={status !== 'buyable'}
                  style={{ borderRadius: DETAIL_INNER_RADIUS }}
                  onPress={() => {
                    onBuy();
                  }}
                />
              </SpotlightTarget>
            )}
          </Animated.View>
        </Animated.View>
        <SpotlightPortalHost active={visible && !closing} />
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  root: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.ivoryCard, borderRadius: 10, borderBottomWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 8 },
  back: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  title: { fontWeight: '900', fontSize: 15, color: INK, flexShrink: 1 },
  sub: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: INK, opacity: 0.65, fontVariant: ['tabular-nums'] },
  pool: { flexDirection: 'row', alignItems: 'baseline', gap: 2, backgroundColor: COLORS.deepOnyx, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  poolGlyph: { color: STAR, fontSize: 15, fontWeight: '900' },
  poolText: { fontFamily: MONO_FONT, color: COLORS.canvasWhite, fontWeight: '900', fontSize: 15, fontVariant: ['tabular-nums'] },
  poolSub: { fontFamily: MONO_FONT, color: '#B9B1A5', fontWeight: '700', fontSize: 11, fontVariant: ['tabular-nums'] },
  passiveIcon: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  map: { width: '100%', backgroundColor: '#3A2F27', borderRadius: 14, borderWidth: 2, borderColor: INK, overflow: 'hidden' },
  linkBeamWrap: {
    position: 'absolute',
  },
  burstRing: {
    position: 'absolute',
    borderWidth: 3.5,
    borderColor: COLORS.actionYellow,
  },
  rootWrap: { position: 'absolute', alignItems: 'center', gap: 1.5, zIndex: 2 },
  rootNode: { backgroundColor: COLORS.actionYellow, borderWidth: 2.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  rootLabelPill: { backgroundColor: '#241F1C', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, maxWidth: '100%' },
  rootLabel: { fontSize: 11, lineHeight: 13, fontWeight: '900', color: COLORS.actionYellow, textAlign: 'center', flexShrink: 1 },
  nodeWrap: { position: 'absolute', alignItems: 'center' },
  node: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige, borderWidth: 2, borderColor: TONE.lockedEdge },
  nodeOwned: { backgroundColor: COLORS.logicTeal, borderColor: COLORS.canvasWhite },
  nodeBuyable: { backgroundColor: COLORS.canvasWhite, borderColor: COLORS.actionYellow, borderWidth: 3.5 },
  nodeNeedsStars: { backgroundColor: COLORS.canvasWhite, borderColor: '#A89A8B' },
  nodeLocked: { backgroundColor: '#5B4E43', borderColor: '#7A6B5D' },
  nodeGlass: { backgroundColor: '#451A1A', borderColor: '#F87171', borderWidth: 3 },
  nodeGlassBuyable: { backgroundColor: '#991B1B', borderColor: COLORS.actionYellow, borderWidth: 3.5 },
  nodeGlassOwned: { backgroundColor: '#B91C1C', borderColor: '#FDE047', borderWidth: 3.5 },
  nodeSelected: { borderColor: COLORS.canvasWhite, borderWidth: 4 },
  respecStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 2 },
  respecHint: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: '#D6CBC0', fontVariant: ['tabular-nums'] },
  respecTopBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: INK, paddingHorizontal: 9, paddingVertical: 4 },
  respecTopText: { fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  archWrap: { gap: 6 },
  archClearBtn: { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  archClearText: { fontSize: 11, fontWeight: '800', color: COLORS.canvasWhite },
  archRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  archPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  archDot: { width: 7, height: 7, borderRadius: 3.5 },
  archPillText: { fontSize: 11.5, fontWeight: '800', color: '#F3ECE2', flexShrink: 1 },
  archPillTextOn: { color: COLORS.canvasWhite, fontWeight: '900' },
  archPillCount: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: '#D6CBC0', fontVariant: ['tabular-nums'] },
  archSummary: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  archSummaryDot: { width: 7, height: 7, borderRadius: 3.5, marginTop: 4, flexShrink: 0 },
  archSummaryTitle: { fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite },
  archSummaryText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '600', color: '#E9DFD2', lineHeight: 16 },
  detailArchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  detailArchPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, borderWidth: 1.5, backgroundColor: COLORS.paperBeige, paddingHorizontal: 7, paddingVertical: 2 },
  detailArchText: { fontSize: 10.5, fontWeight: '800', color: INK },
  glassBanner: { backgroundColor: '#FEF2F2', borderRadius: 8, borderWidth: 1.5, borderColor: '#DC2626', paddingHorizontal: 9, paddingVertical: 6, gap: 2 },
  glassBannerTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9, color: '#B91C1C' },
  glassBannerSub: { fontSize: 11.5, fontWeight: '700', color: '#7F1D1D', lineHeight: 16 },
  cost: { marginTop: 1, fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#D9CFC2', fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: COLORS.canvasWhite },
  legendText: { fontSize: 10, fontWeight: '700', color: TONE.onDusk },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', padding: 12 },
  sheetBackdrop: { backgroundColor: 'rgba(18,18,18,0.48)' },
  detail: { width: '100%', maxWidth: 520, maxHeight: '92%', flexShrink: 1, overflow: 'hidden', backgroundColor: COLORS.canvasWhite, borderRadius: DETAIL_OUTER_RADIUS, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: DETAIL_PADDING, gap: 8 },
  detailBodyWrap: { flexShrink: 1, minHeight: 0, gap: 8 },
  detailScroll: { flexShrink: 1, minHeight: 0, borderRadius: DETAIL_INNER_RADIUS },
  detailScrollContent: { gap: 8 },
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailName: { fontWeight: '900', fontSize: 16, color: INK },
  detailMeta: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: INK, opacity: 0.7, fontVariant: ['tabular-nums'] },
  detailText: { fontSize: 14, color: INK, lineHeight: 20 },
  detailLinks: { fontSize: 11, color: INK, opacity: 0.75 },
  detailExclusive: { fontSize: 11.5, fontWeight: '800', color: TONE.violet },
  detailNote: { fontSize: 12, color: TONE.tradeoff, fontWeight: '700' },
  capacityBox: { backgroundColor: COLORS.canvasWhite, borderRadius: 10, borderWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 7, gap: 5 },
  capacityHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  capacityLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.9, color: INK, opacity: 0.78 },
  capacityValue: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  capacityTrack: { height: 7, borderRadius: 4, backgroundColor: '#E5DDD0', overflow: 'hidden', borderWidth: 1, borderColor: INK },
  capacityFill: { width: '100%', height: '100%', borderRadius: 3, transformOrigin: 'left center' },
});

export default SkillTree;
