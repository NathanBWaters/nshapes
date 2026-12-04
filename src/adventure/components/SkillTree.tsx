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
import { getFighter } from '../data/fighters';
import { getPassive } from '../data/passives';
import { activeScalingPassiveFor, equipScalingPassive } from '../loadout';
import { ScalingPassivePicker } from './ScalingPassivePicker';
import {
  ACTIVE_TREE_CAP,
  exclusiveConflictFor,
  getSkillNode,
  skillTreeOf,
  skillTreeRoots,
} from '../data/skillTrees';
import {
  availableStars,
  maxStars,
  buyNode,
  fighterStarsSpent,
  nodeStatus,
  refundBlockers,
  refundFighter,
  refundNode,
  totalStarsEarned,
  type NodeStatus,
} from '../progress';
import { companionVoice } from '../coach';
import CompanionBubble, { LivingBreath } from './CompanionBubble';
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
  const root = Math.round(node * 1.3);
  const rowH = Math.max(cell, node + 24);
  const center = (p: TreePos) => ({ x: (p.col + 0.5) * cell, y: p.row * rowH + root / 2 + 6 });
  return { cell, node, root, rowH, center, height: (rows - 1) * rowH + root + 24 };
};

const SkillTree: React.FC<Props> = ({ save, fighter, onChange, onBack, scrollRef }) => {
  const reduced = useReducedMotion();
  const def = getFighter(fighter);
  const nodes = skillTreeOf(fighter);
  const roots = skillTreeRoots(fighter);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastBuy, setLastBuy] = useState<{ nodeId: string; seq: number } | null>(null);
  const selected = nodes.find(n => n.id === selectedId) ?? null;
  const lastSelectedRef = useRef<SkillNode | null>(selected);
  if (selected) lastSelectedRef.current = selected;
  const spentHere = fighterStarsSpent(save, fighter);
  const ownedForFighter = save.skillNodes[fighter] ?? [];
  const capRatio = Math.max(0, Math.min(1, spentHere / Math.max(1, ACTIVE_TREE_CAP)));
  const status = new Map<string, TreeNodeStatus>(
    nodes.map(n => {
      const base = nodeStatus(save, n.id);
      if (base === 'owned' || base === 'fighterLocked' || base === 'sealed' || base === 'needsLink') {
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
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const dismissTransient = spotlight?.dismissTransient;
  const seenSpotlightIds = spotlight?.persisted.seenIds;
  const skillTourPending = Boolean(seenSpotlightIds && !seenSpotlightIds.includes('adv_skill_tree_walkthrough'));
  const firstBuyableNodeId = nodes.find(n => status.get(n.id) === 'buyable')?.id ?? null;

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
    if (!triggerTour) return;
    const t = setTimeout(() => {
      triggerTour('adv_skill_tree_walkthrough', { speaker: fighter });
    }, 320);
    return () => clearTimeout(t);
  }, [triggerTour, fighter]);

  useEffect(() => () => {
    dismissTransient?.();
  }, [dismissTransient]);

  return (
    <View style={st.root} testID={`skill-tree-${fighter}`}>
      <View style={st.head}>
        <TouchableOpacity testID="skill-tree-back" onPress={() => { sfx('back'); onBack(); }} style={st.back} accessibilityLabel="Back to fighters">
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <LivingBreath seedKey={`skill-head-${fighter}`} size={42}>
          <FighterAvatar character={fighter} size={42} mood="anticipation" framed animate={false} />
        </LivingBreath>
        <View style={{ flex: 1 }}>
          <Text style={st.title}>{fighter}</Text>
          <Text style={st.sub}>Skill tree · {spentHere}★ spent here</Text>
        </View>
        <SpotlightHelpButton tourId="adv_skill_tree_walkthrough" compact testID="skill-tree-help-btn" />
        <SpotlightTarget id="skill:stars">
          <StarPool save={save} fighter={fighter} testID="skill-tree-stars" />
        </SpotlightTarget>
      </View>

      <View style={[st.passives, def.passives.length === 1 && st.passivesSingle]}>
        {def.passives.map(id => (
          <PassiveCard key={id} passive={getPassive(id)} single={def.passives.length === 1} />
        ))}
      </View>
      <View style={st.scalingWrap}>
        <ScalingPassivePicker
          fighter={fighter}
          activeId={activeScalingPassiveFor(save, fighter)}
          starsEarned={totalStarsEarned(save)}
          onSelect={id => onChange(equipScalingPassive(save, fighter, id))}
          testID="skill-tree-scaling-picker"
        />
      </View>
      {spentHere >= Math.ceil(ACTIVE_TREE_CAP * 0.5) && (
        <View style={st.capacityBox} testID="skill-tree-capacity">
          <View style={st.capacityHead}>
            <Text style={st.capacityLabel}>SKILL LIMIT</Text>
            <Text style={st.capacityValue}>{spentHere} / {ACTIVE_TREE_CAP}★</Text>
          </View>
          <CapacityBar ratio={capRatio} atCap={spentHere >= ACTIVE_TREE_CAP} reduced={reduced} />
        </View>
      )}
      {spentHere === 0 && availableStars(save, fighter) > 0 && !skillTourPending && (
        <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>
          <CompanionBubble
            testID="skill-tree-welcome"
            character={fighter}
            mood="victory"
            text={`${companionVoice(fighter).cheer} Tap any glowing node next to ${roots.length === 1 ? 'the yellow passive' : 'a yellow passive'} to power me up! Free refunds anytime.`}
          />
        </View>
      )}
      <Text style={st.blurb}>
        {roots.length === 1
          ? `Grow out from your passive (the big yellow node): any node linked to one you own can be bought, up to the ${ACTIVE_TREE_CAP}★ Skill Limit (pick 1 from each paired Big Upgrade). Refunds are 100% free anytime.`
          : `Grow out from either passive (the big yellow nodes): any node linked to one you own can be bought, up to the ${ACTIVE_TREE_CAP}★ Skill Limit (pick 1 from each paired Big Upgrade). Refunds are 100% free anytime.`}
      </Text>

      <View style={[st.map, { height: g.height }]} onLayout={onLayout} testID="skill-map">
        <Svg width={width} height={g.height} style={StyleSheet.absoluteFill}>
          {lines.map(l => {
            const a = g.center(l.a), b = g.center(l.b);
            return (
              <Line
                key={l.key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={l.lit ? LINE_OWNED : l.frontier ? '#E9DFD2' : LINE}
                strokeWidth={l.lit ? 5 : l.frontier ? 2.5 : 2}
                strokeDasharray={l.frontier ? '5,4' : undefined}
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
          return (
            <View
              key={passive}
              testID={`skill-root-${passive}`}
              accessibilityLabel={`${p.name}, passive, free`}
              style={[st.rootNode, { width: g.root, height: g.root, borderRadius: g.root / 2, left: c.x - g.root / 2, top: c.y - g.root / 2 }]}
            >
              <Icon name={p.icon} size={Math.round(g.root * 0.5)} color={INK} />
            </View>
          );
        })}

        {nodes.map(n => {
          const isFirstBuyable = n.id === firstBuyableNodeId;
          return (
            <MapNode
              key={n.id}
              node={n}
              status={status.get(n.id)!}
              selected={n.id === selectedId}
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
          onBuy={() => {
            sfx('levelup');
            spotlight?.notifyTargetActivated('skill:buy-btn');
            setLastBuy(prev => ({ nodeId: detailNode.id, seq: (prev?.seq ?? 0) + 1 }));
            onChange(buyNode(save, detailNode.id));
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

const PassiveCard: React.FC<{ passive: PassiveDef; single?: boolean }> = ({ passive, single }) => (
  <View style={[st.passive, single && st.passiveSingle]} testID={`skill-passive-${passive.id}`}>
    <View style={st.passiveHead}>
      <View style={st.passiveIcon}><Icon name={passive.icon} size={16} color={INK} /></View>
      <Text style={st.passiveName} numberOfLines={1}>{passive.name}</Text>
    </View>
    <Text style={[st.passiveText, single && st.passiveTextSingle]} numberOfLines={single ? 5 : 4}>{passive.text}</Text>
    <Text style={st.passiveTag}>PASSIVE · FREE</Text>
  </View>
);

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
  celebrateSeq: number;
  reduced: boolean;
  size: number;
  center: { x: number; y: number };
  spotlightTargetId?: string;
  scrollRef?: React.RefObject<ScrollView | null>;
  onPress: () => void;
}> = ({ node, status, selected, celebrateSeq, reduced, size, center, spotlightTargetId, scrollRef, onPress }) => {
  const nodeTargetRef = useSpotlightTarget(spotlightTargetId, { scrollRef });
  const owned = status === 'owned';
  const reachable = status === 'buyable' || status === 'needsStars' || status === 'atCapacity';
  const locked = !owned && !reachable;
  /** Capstones (5★+) are diamonds */
  const capstone = node.cost >= 5;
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
      accessibilityLabel={`${node.name}, ${node.cost} stars, ${STATUS_LABEL[status]}`}
      style={[st.nodeWrap, { left: center.x - size / 2 - 8, top: center.y - size / 2, width: size + 16 }]}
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
              selected && st.nodeSelected,
            ]}
          >
            <View style={capstone ? { transform: [{ rotate: '-45deg' }] } : undefined}>
              <Icon
                name={locked ? 'lorc/padlock' : node.icon}
                size={Math.round(size * (locked ? 0.38 : 0.5))}
                color={owned ? COLORS.canvasWhite : locked ? '#A89A8B' : INK}
              />
            </View>
          </View>
        </Animated.View>
      </View>
      <Text style={[st.cost, owned && { color: '#7FE3D3' }, status === 'buyable' && { color: COLORS.actionYellow }]} numberOfLines={1}>
        {owned ? '✓' : status === 'sealed' ? `${node.requires?.starsEarned}★ earned` : `★${node.cost}`}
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
  onBuy: () => void;
  onRefund: () => void;
  onClose: () => void;
}> = ({ visible, save, node, status, onBuy, onRefund, onClose }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, {
    travelY: 36,
    sheet: true,
  });
  if (!rendered) return null;

  const neighbours = [...node.roots.map(p => getPassive(p).name), ...node.links.map(id => getSkillNode(id)!.name)];
  const blockers = status === 'owned' ? refundBlockers(save, node.id) : [];
  const exclusivePartner = node.exclusiveWith ? getSkillNode(node.exclusiveWith) : undefined;
  const spentHere = fighterStarsSpent(save, node.fighter);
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
              <Text style={st.detailText}>{node.text}</Text>
              {exclusivePartner && (
                <Text style={st.detailExclusive}>⇄ Pick 1 of 2 upgrades (cannot combine with {exclusivePartner.name})</Text>
              )}
              <Text style={st.detailLinks}>Links to: {neighbours.join(', ')}</Text>
              {status === 'owned' ? (
                <Text style={st.detailNote}>
                  {blockers.length > 0
                    ? `Owned. Refund ${blockers.map(b => b.name).join(', ')} first: ${blockers.length === 1 ? 'it hangs' : 'they hang'} off this node.`
                    : 'Owned. It is on in every fight with this fighter.'}
                </Text>
              ) : status === 'exclusive' && exclusivePartner ? (
                <Text style={st.detailNote}>Locked by {exclusivePartner.name}. Refund {exclusivePartner.name} first to swap to this upgrade (refunds are free).</Text>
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
  root: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 10 },
  back: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  title: { fontWeight: '900', fontSize: 16, color: INK },
  sub: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: INK, opacity: 0.7, fontVariant: ['tabular-nums'] },
  blurb: { color: TONE.onDusk, fontSize: 12, textAlign: 'center' },
  pool: { flexDirection: 'row', alignItems: 'baseline', gap: 2, backgroundColor: COLORS.deepOnyx, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  poolGlyph: { color: STAR, fontSize: 15, fontWeight: '900' },
  poolText: { fontFamily: MONO_FONT, color: COLORS.canvasWhite, fontWeight: '900', fontSize: 15, fontVariant: ['tabular-nums'] },
  poolSub: { fontFamily: MONO_FONT, color: '#B9B1A5', fontWeight: '700', fontSize: 11, fontVariant: ['tabular-nums'] },
  passives: { flexDirection: 'row', gap: 8 },
  passivesSingle: { justifyContent: 'center' },
  scalingWrap: { width: '100%' },
  passive: { flex: 1, backgroundColor: COLORS.actionYellow, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 8, gap: 3 },
  passiveSingle: { maxWidth: 460, alignSelf: 'center', width: '100%', paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  passiveHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  passiveIcon: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  passiveName: { flex: 1, fontWeight: '900', fontSize: 13, color: INK },
  passiveText: { fontSize: 10, color: INK },
  passiveTextSingle: { fontSize: 11.5, lineHeight: 16 },
  passiveTag: { fontSize: 8, fontWeight: '900', letterSpacing: 1.5, color: INK, opacity: 0.7 },
  map: { width: '100%', backgroundColor: '#3A2F27', borderRadius: 14, borderWidth: 2.5, borderColor: INK, overflow: 'hidden' },
  linkBeamWrap: {
    position: 'absolute',
  },
  burstRing: {
    position: 'absolute',
    borderWidth: 3.5,
    borderColor: COLORS.actionYellow,
  },
  rootNode: { position: 'absolute', backgroundColor: COLORS.actionYellow, borderWidth: 2.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  nodeWrap: { position: 'absolute', alignItems: 'center' },
  node: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige, borderWidth: 2, borderColor: TONE.lockedEdge },
  nodeOwned: { backgroundColor: COLORS.logicTeal, borderColor: COLORS.canvasWhite },
  nodeBuyable: { backgroundColor: COLORS.canvasWhite, borderColor: COLORS.actionYellow, borderWidth: 3.5 },
  nodeNeedsStars: { backgroundColor: COLORS.canvasWhite, borderColor: '#A89A8B' },
  nodeLocked: { backgroundColor: '#5B4E43', borderColor: '#7A6B5D' },
  nodeSelected: { borderColor: COLORS.canvasWhite, borderWidth: 4 },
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
