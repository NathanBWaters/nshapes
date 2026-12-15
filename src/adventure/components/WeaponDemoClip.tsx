/**
 * 2.2-second looping mini-board visual preview (and crisp static reduced-motion
 * schematic) embedded inside canonical `WeaponExplainer.tsx`.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { Svg, Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Color, Shape } from '@/types';
import {
  CARD_LIGHT_COLORS, CARD_SHAPE_GEOMETRY, CARD_STROKE_WIDTH, CARD_SVG_HEIGHT, CARD_SVG_WIDTH,
} from '@/utils/cardVisuals';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE } from '@/utils/motion';
import { INK } from './ui';

export type WeaponDemoArchetype =
  | 'blast' | 'laser' | 'fire' | 'ricochet' | 'link' | 'echo' | 'rainbow' | 'magnet'
  | 'tightrope' | 'chest' | 'ice' | 'hazard' | 'rhythm' | 'board' | 'sustain' | 'insight';

export interface WeaponDemoSpec {
  archetype: WeaponDemoArchetype;
  accent: string;
  badge: string;
  caption: string;
  schematicNote: string;
  icon: IconName;
  matchSlots: readonly number[];
  effectSlots: readonly number[];
}

interface MiniCardDef { shape: Shape; color: Color; count: 1 | 2 | 3 }

/** Deterministic 2-trait 3×3 mini-board (every row, column & diagonal is a valid Match). */
const MINI_BOARD: readonly MiniCardDef[] = [
  { shape: 'oval', color: 'red', count: 1 },      { shape: 'diamond', color: 'green', count: 1 },  { shape: 'squiggle', color: 'purple', count: 1 },
  { shape: 'squiggle', color: 'red', count: 1 },  { shape: 'oval', color: 'green', count: 1 },     { shape: 'diamond', color: 'purple', count: 1 },
  { shape: 'diamond', color: 'red', count: 1 },   { shape: 'squiggle', color: 'green', count: 1 }, { shape: 'oval', color: 'purple', count: 1 },
];

const mkSpec = (
  archetype: WeaponDemoArchetype, accent: string, badge: string, icon: IconName,
  matchSlots: readonly number[], effectSlots: readonly number[], caption: string, schematicNote: string
): WeaponDemoSpec => ({ archetype, accent, badge, icon, matchSlots, effectSlots, caption, schematicNote });

const ARCHETYPE_DEFAULTS: Record<WeaponDemoArchetype, WeaponDemoSpec> = {
  blast: mkSpec('blast', '#EA580C', 'BLAST', 'lorc/bright-explosion', [3, 4, 5], [1, 7], 'Your Match detonates neighboring cards around the blast.', 'Center Match → adjacent cards shatter for bonus damage'),
  laser: mkSpec('laser', '#0284C7', 'LASER', 'lorc/laser-blast', [0, 4, 8], [3, 4, 5], 'Sweeps an entire row or column cleanly off the board.', 'Beam sweeps across row → vaporizes all 3 slots'),
  fire: mkSpec('fire', '#DC2626', 'IGNITE', 'lorc/campfire', [0, 1, 2], [4, 5], 'Sets cards ablaze so they burn out and spread to neighbors.', 'Flame ignites slot → burns & jumps to adjacent card'),
  ricochet: mkSpec('ricochet', '#9333EA', 'BOUNCE', 'lorc/lightning-branches', [0, 3, 6], [1, 5, 7], 'Chain bolts ricochet randomly across extra cards on the board.', 'Zap chain bounces across 3 extra board slots'),
  link: mkSpec('link', '#0F766E', 'LINKED', 'lorc/linked-rings', [0, 4, 8], [2, 6], 'Wires paired slots together—clearing one snaps its partner too.', 'Linked ring pairs break together on any clear'),
  echo: mkSpec('echo', '#2563EB', 'ECHO', 'lorc/echo-ripples', [0, 1, 2], [6, 7, 8], 'Automatically echoes a free follow-up Match right after yours.', 'First Match triggers an automatic golden Echo Match'),
  rainbow: mkSpec('rainbow', '#D97706', 'RAINBOW', 'lorc/rainbow-star', [0, 1, 2], [0, 1, 2], 'Rainbow Match (Orange, Blue, Pink) spikes big bonus damage.', 'Orange + Blue + Pink = Rainbow Match payout'),
  magnet: mkSpec('magnet', '#DC2626', 'TARGET', 'lorc/magnet', [1, 4, 7], [4], 'Hunt the marked card in your Match for a guaranteed payout.', 'Include the marked target slot in your Match to cash in'),
  tightrope: mkSpec('tightrope', '#B45309', 'ADJACENT', 'delapouite/tightrope', [3, 4, 5], [1, 7], 'Keep each Match touching your previous spots to stay on the rope.', 'Highlighted halo rings spots touching your last Match'),
  chest: mkSpec('chest', '#B45309', '+3→+6→+9', 'delapouite/mimic-chest', [2, 4, 6], [4], 'Leave the chest card alone to fatten it, then match to burst it open.', 'Pass it by to stack +3 → +6 → +9, then match to cash out'),
  ice: mkSpec('ice', '#0284C7', 'THAW', 'lorc/ice-cube', [0, 4, 8], [4], 'Counts down while locked, then unlocks into a massive reward card.', 'Locked slot counts down 3 → 2 → 1, then unlocks huge bonus'),
  hazard: mkSpec('hazard', '#BE123C', 'GAMBLE', 'delapouite/time-dynamite', [1, 4, 7], [4], 'Adds a live board risk—clear it on time for a big payoff.', 'Timed risk marker on card → clear in window for high bonus'),
  rhythm: mkSpec('rhythm', '#1D4ED8', '1·2·3 SLAM', 'delapouite/drum', [0, 1, 2], [3, 4, 5], 'Keep up your Match cadence to unleash an empowered rhythm slam.', 'Fast consecutive Matches charge the beat meter into a slam'),
  board: mkSpec('board', '#15803D', 'BOARD+', 'lorc/field', [0, 4, 8], [2, 5, 8], 'Reshapes, expands, or simplifies the board so Matches jump out.', 'Adds wild / empowered / simplified slots for easier Matches'),
  sustain: mkSpec('sustain', '#0F766E', 'SHIELD ♥', 'lorc/shining-heart', [3, 4, 5], [4], 'Protects hearts and Overshields, turning steady survival into retaliation.', 'Restores ♥ / Overshields and blocks hits while striking back'),
  insight: mkSpec('insight', '#7C3AED', 'INSIGHT', 'lorc/third-eye', [0, 4, 8], [1, 4, 7], 'Boosts hints, coins, clock tempo, or partner triggers.', 'Feeds hints, coins, clock, or copies your left weapon'),
};

/** Explicit mapping for all 60 Armory weapons so none fall through unmapped. */
export const WEAPON_DEMO_ARCHETYPE: Record<string, WeaponDemoArchetype> = {
  'blast-powder': 'blast', 'rainbow-charm': 'rainbow', 'flint-spark': 'fire', 'prismatic-ray': 'laser',
  'chaos-shard': 'ricochet', 'war-drum': 'rhythm', 'rally-horn': 'rhythm', pinata: 'magnet', 'amplifier-coil': 'insight',
  magnet: 'magnet', 'bounty-poster': 'magnet', 'mirror-shard': 'magnet', 'odd-one-out': 'rainbow',
  'collectors-album': 'magnet', snowball: 'rhythm', 'glass-sword': 'rhythm', 'devils-bargain': 'sustain',
  tightrope: 'tightrope', understudy: 'insight',
  'cursed-idol': 'ice', 'chain-gang': 'hazard', 'thorn-bush': 'hazard', rust: 'chest', 'tar-pit': 'hazard',
  decoy: 'hazard', 'long-fuse': 'hazard', 'ice-block': 'ice', 'greedy-chest': 'chest',
  'hot-potato': 'hazard', 'twin-seed': 'hazard', 'fog-lantern': 'ice',
  'field-stone': 'board', 'growth-seed': 'board', 'clarity-lens': 'board', 'wild-card': 'board',
  'mending-charm': 'sustain', 'life-vessel': 'sustain', 'life-link': 'blast', 'soul-harvest': 'sustain', 'revenge-linker': 'link',
  'seeker-lens': 'insight', 'crystal-orb': 'insight', 'fortunes-favor': 'insight', 'fortunes-blessing': 'insight',
  'chrono-shard': 'insight', 'time-drop': 'insight', 'temporal-rift': 'echo', 'catalyst-prism': 'insight', 'encore-mask': 'insight',
  'echo-stone': 'echo', 'chain-reaction': 'echo', 'cascade-core': 'fire',
  connector: 'link', 'web-weaver': 'link', 'neural-network': 'link', 'echo-chamber': 'link',
  'card-lasso': 'blast', 'bowling-ball': 'laser', 'board-pendulum': 'rhythm', 'long-shot': 'tightrope',
  'bingo-card': 'magnet', 'falling-tiles': 'board', 'trash-compactor': 'hazard', 'giant-card': 'board',
  'paint-roller': 'board', 'neat-freak': 'board', 'polar-opposites': 'rainbow', 'keystone-crown': 'insight',
  'golden-goose': 'chest',
};

const WEAPON_CUSTOM_BADGE: Partial<Record<string, string>> = {
  'greedy-chest': '+3 → +6 → +9', 'ice-block': '3 MATCHES → THAW', 'fog-lantern': '8s → POWER',
  'cursed-idol': '8s → ×1.35', 'long-fuse': 'LAST 8s!', 'odd-one-out': '1 DIFF!',
  'rally-horn': 'EVERY 4th!', pinata: 'MATCH 2× → POP!', 'war-drum': '3 FAST!',
  understudy: '← COPIES LEFT', 'amplifier-coil': '×2 NEXT PROC', 'catalyst-prism': 'HOLO + EVO',
  'encore-mask': 'EVO FINALE', 'field-stone': 'HOLO + FIELD', 'wild-card': 'WILD JOKER',
  'card-lasso': 'BOX BONUS', 'bowling-ball': '3 IN LINE = 5×', 'board-pendulum': 'TOP ↔ BOTTOM',
  'long-shot': 'NO TOUCHING', 'bingo-card': 'DAUB A LINE!', 'falling-tiles': 'TETRIS DROP',
  'trash-compactor': '6 CARDS → SLAM', 'giant-card': '2×2 → ×3 HIT', 'paint-roller': 'SAME COLOR SPLASH',
  'neat-freak': 'SORT + CLUSTER', 'polar-opposites': 'NO SHARED TRAIT', 'keystone-crown': 'TOP HUB CARD',
  'golden-goose': 'PROTECT EGG',
};

const WEAPON_CUSTOM_COPY: Partial<Record<string, { caption: string; schematicNote: string; icon?: IconName }>> = {
  pinata: {
    caption: 'Marks a Piñata card on the board — match it twice to crack it open for big bonus damage.',
    schematicNote: 'Spot the Piñata card and match it twice to burst it open',
    icon: 'delapouite/pinata',
  },
  'catalyst-prism': {
    caption: 'Forges Holo cards (+4 & ×1.2), charges active Evolutions on Rainbows, and boosts future matches.',
    schematicNote: 'Creates Holo cards & charges weapon evolutions on Rainbows',
    icon: 'delapouite/sparkles',
  },
  'encore-mask': {
    caption: 'Fires a blast whenever an Evolution powers up or finishes, replays its opening effect, and primes ×1.3 Curtain Call.',
    schematicNote: 'Evolution power-up/finale blast, replay & ×1.3 Curtain Call',
    icon: 'lorc/crystal-shine',
  },
  'field-stone': {
    caption: 'Expands the board and stamps Holo cards that scale with Field Size.',
    schematicNote: 'Bigger board + Holo cards feeding Field & Holo synergies',
    icon: 'lorc/field',
  },
};

export const getWeaponDemoSpec = (weaponId: string): WeaponDemoSpec => {
  const base = ARCHETYPE_DEFAULTS[WEAPON_DEMO_ARCHETYPE[weaponId] ?? 'blast'];
  const badge = WEAPON_CUSTOM_BADGE[weaponId];
  const copy = WEAPON_CUSTOM_COPY[weaponId];
  return { ...base, ...(badge ? { badge } : {}), ...(copy ?? {}) };
};

const MiniCardGlyph: React.FC<{ def: MiniCardDef }> = ({ def }) => {
  const fill = CARD_LIGHT_COLORS[def.color];
  const shapeSize = def.count === 3 ? 8 : def.count === 2 ? 9 : 11;
  const polyPoints = def.shape === 'diamond' ? CARD_SHAPE_GEOMETRY.trianglePoints : CARD_SHAPE_GEOMETRY.boltPoints;
  return (
    <View style={st.glyphRow}>
      {Array.from({ length: def.count }).map((_, i) => (
        <Svg key={i} width={shapeSize} height={Math.round(shapeSize * 1.25)} viewBox={`0 0 ${CARD_SVG_WIDTH} ${CARD_SVG_HEIGHT}`}>
          {def.shape === 'oval' ? (
            <Circle cx={CARD_SHAPE_GEOMETRY.circle.cx} cy={CARD_SHAPE_GEOMETRY.circle.cy} r={CARD_SHAPE_GEOMETRY.circle.r} fill={fill} stroke={fill} strokeWidth={CARD_STROKE_WIDTH} />
          ) : (
            <Polygon points={polyPoints} fill={fill} stroke={fill} strokeWidth={CARD_STROKE_WIDTH} strokeLinejoin="round" />
          )}
        </Svg>
      ))}
    </View>
  );
};

interface Props { weaponId: string; compact?: boolean; testID?: string }
const LOOP_MS = 2200;

const WeaponDemoClip: React.FC<Props> = ({ weaponId, compact = false, testID }) => {
  const reducedMotion = useReducedMotion();
  const appActive = useAppActive();
  const spec = useMemo(() => getWeaponDemoSpec(weaponId), [weaponId]);
  const isActive = !reducedMotion && appActive;
  const phase = useSharedValue(0);

  useEffect(() => {
    if (!isActive) { cancelAnimation(phase); phase.value = 0; return; }
    phase.value = 0;
    phase.value = withRepeat(withTiming(1, { duration: LOOP_MS, easing: EASE.linear }), -1);
    return () => cancelAnimation(phase);
  }, [isActive, phase]);

  const matchPulseStyle = useAnimatedStyle(() => {
    const p = phase.value;
    const peak = p < 0.45 ? Math.sin((p / 0.45) * Math.PI) : 0;
    return { opacity: 0.78 + peak * 0.22, transform: [{ scale: 1 + peak * 0.08 }] };
  });

  const effectPopStyle = useAnimatedStyle(() => {
    const p = phase.value;
    const wave = Math.sin((p >= 0.36 && p <= 0.86 ? (p - 0.36) / 0.5 : 0) * Math.PI);
    return { opacity: 0.25 + wave * 0.75, transform: [{ scale: 0.86 + wave * 0.28 }] };
  });

  const sweepStyle = useAnimatedStyle(() => {
    const p = phase.value;
    const inWin = p >= 0.34 && p <= 0.8;
    const local = inWin ? (p - 0.34) / 0.46 : 0;
    return { opacity: (inWin ? 1 : 0) * Math.sin(local * Math.PI), transform: [{ translateX: (local - 0.5) * 44 }, { scaleX: 0.5 + local * 0.6 }] };
  });

  const cellW = compact ? 32 : 38;
  const cellH = compact ? 24 : 28;
  const gridW = cellW * 3 + 12;
  const gridH = cellH * 3 + 12;
  const showSchematic = reducedMotion;

  return (
    <View style={st.wrap} testID={testID ?? `weapon-demo-clip-${weaponId}`} accessibilityLabel={`Visual preview: ${spec.caption}`}>
      <View style={st.headerRow}>
        <View style={[st.badgePill, { backgroundColor: spec.accent }]}>
          <Icon name={spec.icon} size={12} color={COLORS.canvasWhite} noShadow />
          <Text style={st.badgeText}>{spec.badge}</Text>
        </View>
        <Text style={st.modeTag} numberOfLines={1}>{showSchematic ? 'SCHEMATIC' : '2s PREVIEW'}</Text>
      </View>

      <View style={st.stageRow}>
        <View style={[st.boardBox, { width: gridW, height: gridH }]} testID={showSchematic ? `weapon-demo-schematic-${weaponId}` : `weapon-demo-loop-${weaponId}`}>
          {[0, 1, 2].map(r => (
            <View key={r} style={st.boardRow}>
              {[0, 1, 2].map(c => {
                const idx = r * 3 + c;
                const isMatch = spec.matchSlots.includes(idx);
                const isEffect = spec.effectSlots.includes(idx);
                const cardStyle = [
                  st.miniCard, { width: cellW, height: cellH },
                  isMatch && { borderColor: INK, backgroundColor: '#FFFBEB' },
                  isEffect && !isMatch && { borderColor: spec.accent, backgroundColor: '#FFF7ED' },
                ];
                const inner = (
                  <>
                    <MiniCardGlyph def={MINI_BOARD[idx]} />
                    {isEffect && <View style={[st.effectDot, { backgroundColor: spec.accent }]} />}
                  </>
                );
                return showSchematic ? (
                  <View key={idx} style={cardStyle}>{inner}</View>
                ) : (
                  <Animated.View key={idx} style={[cardStyle, isMatch ? matchPulseStyle : isEffect ? effectPopStyle : undefined]}>{inner}</Animated.View>
                );
              })}
            </View>
          ))}

          {showSchematic ? (
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={gridW} height={gridH} viewBox={`0 0 ${gridW} ${gridH}`}>
              {spec.archetype === 'laser' ? (
                <Rect x={2} y={gridH / 2 - 3} width={gridW - 4} height={6} rx={3} fill={spec.accent} opacity={0.55} />
              ) : spec.archetype === 'blast' || spec.archetype === 'tightrope' ? (
                <Circle cx={gridW / 2} cy={gridH / 2} r={Math.min(gridW, gridH) * 0.42} fill="none" stroke={spec.accent} strokeWidth={2.5} strokeDasharray="5 3" />
              ) : spec.archetype === 'link' || spec.archetype === 'ricochet' ? (
                <Line x1={gridW * 0.22} y1={gridH * 0.78} x2={gridW * 0.78} y2={gridH * 0.22} stroke={spec.accent} strokeWidth={2.5} strokeDasharray="4 3" />
              ) : (
                <Path d={`M ${gridW * 0.16} ${gridH * 0.5} L ${gridW * 0.84} ${gridH * 0.5}`} stroke={spec.accent} strokeWidth={2} strokeDasharray="3 3" opacity={0.7} />
              )}
            </Svg>
          ) : spec.archetype === 'laser' ? (
            <Animated.View pointerEvents="none" style={[st.laserOverlay, { backgroundColor: spec.accent }, sweepStyle]} />
          ) : (
            <Animated.View pointerEvents="none" style={[st.haloOverlay, { borderColor: spec.accent }, effectPopStyle]} />
          )}
        </View>

        <View style={st.copyCol}>
          <Text style={st.caption}>{spec.caption}</Text>
          <Text style={st.schematicNote}>{spec.schematicNote}</Text>
        </View>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { backgroundColor: PAPER.cream, borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#D6C4A8', borderBottomColor: '#C2AE8E', padding: 9, gap: 7, ...PAPER_SHADOW.sm },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badgePill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2.5 },
  badgeText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: COLORS.canvasWhite },
  modeTag: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.9, color: PAPER.inkMuted },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boardBox: { padding: 4, borderRadius: 9, borderWidth: 1.5, borderColor: PAPER.kraftDark, backgroundColor: PAPER.creamDeep, justifyContent: 'space-between', overflow: 'hidden' },
  boardRow: { flexDirection: 'row', justifyContent: 'space-between' },
  miniCard: { borderRadius: 4.5, borderWidth: 1.25, borderColor: '#CFC0A8', backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  glyphRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 1.5 },
  effectDot: { position: 'absolute', top: 1.5, right: 1.5, width: 5, height: 5, borderRadius: 2.5 },
  laserOverlay: { position: 'absolute', left: 4, right: 4, top: '46%', height: 5, borderRadius: 3 },
  haloOverlay: { position: 'absolute', top: 8, bottom: 8, left: 8, right: 8, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed' },
  copyCol: { flex: 1, minWidth: 0, gap: 3 },
  caption: { fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 17, fontWeight: '800', color: PAPER.ink },
  schematicNote: { fontFamily: BODY_FONT, fontSize: 11, lineHeight: 15, fontWeight: '600', color: PAPER.inkMuted },
});

export default WeaponDemoClip;
