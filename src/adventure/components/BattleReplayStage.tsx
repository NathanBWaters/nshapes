/**
 * Single Unified Real-React Battle Replay Stage (`BattleReplayStage`).
 *
 * Shared by:
 *   1. `HighlightStageModal` (single-move 0.5× slow-motion inspector in `FightReplay`)
 *   2. `SpectatorReplayModal` (live full-fight spectator player from Leaderboards & Links)
 *   3. `HighlightReelModal` (multi-clip Top 5 + Clincher Highlight Reel & video exporter)
 *
 * Reuses ONLY the actual live-battle React game components (`StageBackdrop`,
 * `FighterBuildAura`, `FighterAvatar`, `EnemyAvatar`, `GearBelt`,
 * `MultiplierIgnition`, `EvolutionGlow`, `SurgeGlow`, `BoardSlotOverlay`,
 * `Card`, `FxStage`) so every visual improvement made to live gameplay
 * automatically shows up in replays and exported highlight videos with zero
 * duplication.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Line, Svg } from 'react-native-svg';
import type { BoardConnection, Card as CardType, CharacterName, Weapon } from '@/types';
import Card from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import type { EnemyAvatarReactionEvent } from '@/components/enemies/EnemyAvatar';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { useAppActive } from '@/hooks/useAppActive';
import { COLORS } from '@/utils/colors';
import { EASE, MS } from '@/utils/motion';
import { getBiome } from '../data/biomes';
import { isCardSticky } from '../engine/cardPredicates';
import type { BiomeId, RunState, SetIgnition } from '../types';
import {
  Anchor,
  FxStage,
  GearBelt,
  MultiplierIgnition,
  type useAnchors,
  type useFightFx,
} from '../fx';
import { buildAllLiveEvolutions } from '../ui/evolutionViewModel';
import { BoardSlotOverlay, EvolutionGlow, SurgeGlow } from './BoardOverlays';
import StageBackdrop from './StageBackdrop';
import { INK } from './ui';

/**
 * Explicit empty wardrobe passed whenever a caller specifies `loadoutOverride={null}`
 * so `FighterAvatar`'s `loadoutOverride ?? savedLoadout` fallback NEVER leaks the
 * viewer's local wardrobe onto another player's replay.
 */
const EMPTY_WARDROBE_LOADOUT: WardrobeLoadout = createEmptyLoadout();

export interface ReplayStageHighlightBadge {
  badge: string;
  damage: number;
  clipLabel?: string;
  isClincher?: boolean;
}

export interface BattleReplayStageProps {
  anchors: ReturnType<typeof useAnchors>;
  fx: ReturnType<typeof useFightFx>;
  stageRef?: React.RefObject<View | null>;
  fighter: CharacterName;
  /**
   * Frozen wardrobe override for `FighterAvatar`:
   * - `WardrobeLoadout`: render that exact frozen cosmetic loadout
   * - `null`: explicitly render a bare fighter (prevents local wardrobe leaking onto social replays)
   * - `undefined`: inherit the player's local wardrobe (own local FightReplay)
   */
  loadoutOverride?: WardrobeLoadout | null;
  /** Live fighter skeletal reaction driven by `useReplayStageController.onLand`. */
  fighterReaction?: FighterAvatarReactionEvent | null;
  foeName: string;
  foeIcon: IconName;
  foeTier?: 1 | 2 | 3 | 4;
  /** Live enemy reaction (hit/crit/taunt/attack) driven by `useReplayStageController.onLand`. */
  enemyReaction?: EnemyAvatarReactionEvent | null;
  biomeId?: BiomeId;
  foeHpBefore: number;
  foeHpAfter: number;
  foeMaxHp: number;
  weapons: Weapon[];
  weaponEvolutions?: RunState['weaponEvolutions'];
  boardCards: readonly CardType[];
  /** Active card link connections (falls back to `previewRun?.connections`). */
  connections?: readonly BoardConnection[];
  /** Permanent Board-Slot Power bonuses (falls back to `previewRun?.slotBonus`). */
  slotBonus?: readonly number[];
  /** Active Shading Surge glow override (falls back to `previewRun?.surge?.active`). */
  surgeActive?: boolean;
  /** Board slot indices belonging to the highlighted match so they visually glow/select on the real board. */
  selectedSlots?: readonly number[];
  ignition?: SetIgnition | null;
  previewRun?: RunState;
  clockText?: string | null;
  highlightBadge?: ReplayStageHighlightBadge | null;
  animateAvatars?: boolean;
  cardsPaused?: boolean;
  reducedMotion?: boolean;
  /** Enable visual effects & Dopamine Max layer (default `true`). */
  effects?: boolean;
  /** Optional viewport-scaled combat shake animated style from `useReplayStageController`. */
  shakeStyle?: StyleProp<ViewStyle>;
  /** Compact density for 9:16 vertical Highlight Reel stage */
  compact?: boolean;
  /** Monotonic replay trigger so tapping Replay re-animates the foe HP bar drain */
  playNonce?: number;
  onInspectWeapon?: (weapon: Weapon) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const noop = () => {};

const BattleReplayStage: React.FC<BattleReplayStageProps> = ({
  anchors,
  fx,
  stageRef,
  fighter,
  loadoutOverride,
  fighterReaction = null,
  foeName,
  foeIcon,
  foeTier = 1,
  enemyReaction = null,
  biomeId,
  foeHpBefore,
  foeHpAfter,
  foeMaxHp,
  weapons,
  weaponEvolutions,
  boardCards,
  connections,
  slotBonus,
  surgeActive,
  selectedSlots,
  ignition,
  previewRun,
  clockText,
  highlightBadge,
  animateAvatars = false,
  cardsPaused = false,
  reducedMotion = false,
  effects = true,
  shakeStyle,
  compact = false,
  playNonce = 0,
  onInspectWeapon,
  style,
  testID = 'battle-replay-stage',
}) => {
  const appActive = useAppActive();
  const [stageSize, setStageSize] = useState({ w: compact ? 344 : 340, h: compact ? 420 : 360 });
  const [boardSize, setBoardSize] = useState({ w: 0, h: 0 });
  const [hpTrackW, setHpTrackW] = useState(180);

  const safeMaxHp = Math.max(1, foeMaxHp);
  const beforeRatio = Math.max(0, Math.min(1, foeHpBefore / safeMaxHp));
  const afterRatio = Math.max(0, Math.min(1, foeHpAfter / safeMaxHp));

  // GPU-only HP fill + delayed ghost drain anchored at the left edge
  const fillRatio = useSharedValue(beforeRatio);
  const ghostRatio = useSharedValue(beforeRatio);

  useEffect(() => {
    cancelAnimation(fillRatio);
    cancelAnimation(ghostRatio);
    if (reducedMotion || Math.abs(beforeRatio - afterRatio) < 0.001) {
      fillRatio.value = afterRatio;
      ghostRatio.value = afterRatio;
      return;
    }
    fillRatio.value = beforeRatio;
    ghostRatio.value = beforeRatio;
    fillRatio.value = withDelay(180, withTiming(afterRatio, { duration: MS.move, easing: EASE.impact }));
    ghostRatio.value = withDelay(420, withTiming(afterRatio, { duration: MS.hero, easing: EASE.ui }));
    return () => {
      cancelAnimation(fillRatio);
      cancelAnimation(ghostRatio);
    };
  }, [beforeRatio, afterRatio, reducedMotion, playNonce, fillRatio, ghostRatio]);

  const fillStyle = useAnimatedStyle(() => {
    const f = Math.max(0, Math.min(1, fillRatio.value));
    const half = hpTrackW / 2;
    return {
      transform: [{ translateX: -half }, { scaleX: f }, { translateX: half }],
    };
  });

  const ghostStyle = useAnimatedStyle(() => {
    const f = Math.max(0, Math.min(1, ghostRatio.value));
    const half = hpTrackW / 2;
    return {
      transform: [{ translateX: -half }, { scaleX: f }, { translateX: half }],
    };
  });

  const resolvedBiomeId: BiomeId = biomeId ?? 'meadow';
  const biome = getBiome(resolvedBiomeId);
  const cards = boardCards.slice(0, 18);
  const rowCount = Math.max(2, Math.min(6, Math.ceil(cards.length / 3)));
  const selectedSlotSet = useMemo(
    () => (selectedSlots && selectedSlots.length > 0 ? new Set(selectedSlots) : null),
    [selectedSlots],
  );
  const liveEvos = useMemo(
    () => (weaponEvolutions ? buildAllLiveEvolutions(weaponEvolutions) : []),
    [weaponEvolutions],
  );
  const activeEvoCount = useMemo(
    () => (weaponEvolutions ? weaponEvolutions.filter(e => e.phase === 'active').length : 0),
    [weaponEvolutions],
  );
  const buildTheme = useMemo(
    () => deriveBuildTheme(weapons.map(w => w.id), activeEvoCount),
    [weapons, activeEvoCount],
  );

  const effectiveConnections = connections ?? previewRun?.connections ?? [];
  const effectiveSlotBonus = slotBonus ?? previewRun?.slotBonus;
  const effectiveSurgeActive = Boolean(surgeActive ?? previewRun?.surge?.active);
  const hasSlotOverlay = useMemo(() => {
    const hasBonus = Boolean(effectiveSlotBonus?.some(b => b > 0));
    if (hasBonus) return true;
    return cards.some(c => !c.isDud && !c.isFaceDown && isCardSticky(c));
  }, [effectiveSlotBonus, cards]);

  // Explicit `null` maps to an empty WardrobeLoadout so viewer's local cosmetics never leak onto replays
  const resolvedLoadoutOverride = loadoutOverride === null ? EMPTY_WARDROBE_LOADOUT : loadoutOverride;

  const avatarSize = compact ? 38 : 42;
  const isKo = foeHpAfter <= 0;
  const isAnimating = animateAvatars && appActive && !reducedMotion;
  const foeLightweight = !animateAvatars && !enemyReaction;

  const content = (
    <>
      <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />

      {/* Live-Fidelity Diorama Combat HUD */}
      <View style={[st.hud, compact && st.hudCompact, { backgroundColor: biome.colors.sky }]}>
        <View pointerEvents="none" style={st.hudBackdropClip}>
          <StageBackdrop
            biomeId={resolvedBiomeId}
            skyColor={biome.colors.sky}
            groundColor={biome.colors.ground}
            inkColor={biome.colors.ink}
            compact={compact}
          />
        </View>

        {highlightBadge && (
          <View style={st.highlightRow} testID="replay-stage-highlight-badge">
            <View style={[st.badgePill, highlightBadge.isClincher && st.badgePillClincher]}>
              <Icon
                name={highlightBadge.isClincher ? 'lorc/crown' : 'lorc/bright-explosion'}
                size={12}
                color={highlightBadge.isClincher ? COLORS.actionYellow : INK}
                noShadow
              />
              <Text
                style={[st.badgePillText, highlightBadge.isClincher && st.badgePillTextClincher]}
                numberOfLines={1}
              >
                {highlightBadge.badge}
              </Text>
            </View>
            {highlightBadge.clipLabel ? (
              <Text style={st.clipLabelText} numberOfLines={1}>
                {highlightBadge.clipLabel}
              </Text>
            ) : null}
            <View style={st.dmgBadge}>
              <Text style={st.dmgBadgeText} numberOfLines={1}>
                {Math.round(highlightBadge.damage)} DMG
              </Text>
            </View>
          </View>
        )}

        <View style={st.hudRow}>
          <Anchor name="fighter">
            <View style={{ position: 'relative', width: avatarSize, height: avatarSize }}>
              <FighterBuildAura
                theme={buildTheme}
                size={avatarSize}
                quiet={!effects || reducedMotion || !animateAvatars}
                testID="replay-stage-fighter-aura"
              />
              <FighterAvatar
                character={fighter}
                size={avatarSize}
                mood={isKo ? 'victory' : 'anticipation'}
                reaction={fighterReaction}
                loadoutOverride={resolvedLoadoutOverride}
                framed
                animate={isAnimating}
                quiet={!effects || reducedMotion}
              />
            </View>
          </Anchor>

          <View style={st.hpCol}>
            <View style={st.hudMetaRow}>
              <Text style={st.foeLabel} numberOfLines={1}>
                {foeName} ·{' '}
                {Math.round(foeHpBefore) !== Math.round(foeHpAfter)
                  ? `${Math.round(foeHpBefore)} → ${Math.max(0, Math.round(foeHpAfter))}`
                  : `${Math.max(0, Math.round(foeHpAfter))} / ${Math.round(safeMaxHp)}`}{' '}
                HP
              </Text>
              {clockText ? (
                <Text style={st.clockText} numberOfLines={1}>
                  {clockText}
                </Text>
              ) : null}
            </View>
            <View
              style={st.hpTrack}
              onLayout={e => {
                const w = e.nativeEvent.layout.width;
                if (w > 0) setHpTrackW(w);
              }}
            >
              <Animated.View style={[st.hpGhost, ghostStyle]} />
              <Animated.View style={[st.hpFill, fillStyle]} />
            </View>
          </View>

          <Anchor name="foe">
            <View style={[st.foeBox, { borderColor: biome.colors.ink }]}>
              <EnemyAvatar
                enemy={{ name: foeName, icon: foeIcon, tier: foeTier }}
                size={avatarSize}
                hp={Math.max(0, foeHpAfter)}
                maxHp={safeMaxHp}
                mood={isKo ? 'cornered' : 'idle'}
                reaction={enemyReaction}
                facing="left"
                hideImpactStars
                animate={isAnimating}
                quiet={!effects || reducedMotion}
                lightweight={foeLightweight}
              />
            </View>
          </Anchor>
        </View>

        {weapons.length > 0 && (
          <GearBelt
            weapons={weapons}
            evolutions={liveEvos}
            width={Math.max(240, stageSize.w - 16)}
            onInspect={onInspectWeapon ?? noop}
          />
        )}

        {ignition && (
          <MultiplierIgnition
            ignition={ignition}
            run={previewRun}
            enabled={effects && !reducedMotion}
          />
        )}
      </View>

      {/* Authentic Game Board reusing the exact real Card, Glow, Slot & Link overlays */}
      <View
        ref={anchors.ref('board')}
        collapsable={false}
        onLayout={e => {
          const { width: w, height: h } = e.nativeEvent.layout;
          if (w > 0 && h > 0) setBoardSize({ w, h });
          anchors.measure();
        }}
        style={[st.board, compact && st.boardCompact]}
      >
        {activeEvoCount > 0 && <EvolutionGlow active={isAnimating} effects={effects} />}
        {effectiveSurgeActive && <SurgeGlow active={isAnimating} effects={effects} />}

        {Array.from({ length: rowCount }, (_, row) => (
          <View key={row} style={[st.boardRow, compact && st.boardRowCompact]}>
            {[0, 1, 2].map(col => {
              const idx = row * 3 + col;
              const rawCard = cards[idx];
              const card =
                rawCard && selectedSlotSet?.has(idx) && !rawCard.selected
                  ? { ...rawCard, selected: true }
                  : rawCard;
              return (
                <View
                  key={idx}
                  ref={anchors.ref(`slot:${idx}`)}
                  collapsable={false}
                  onLayout={anchors.measure}
                  style={[st.slot, compact && st.slotCompact]}
                >
                  {card && <Card card={card} onClick={noop} disabled isPaused={cardsPaused} />}
                </View>
              );
            })}
          </View>
        ))}

        {/* Card-Link SVG overlay matching linked positions */}
        {effectiveConnections.length > 0 && boardSize.w > 0 && boardSize.h > 0 && (
          <Svg
            testID="replay-board-links"
            pointerEvents="none"
            width={boardSize.w}
            height={boardSize.h}
            style={st.linksOverlay}
          >
            {effectiveConnections.map((conn, idx) => {
              const colA = conn.positionA % 3;
              const rowA = Math.floor(conn.positionA / 3);
              const colB = conn.positionB % 3;
              const rowB = Math.floor(conn.positionB / 3);
              if (rowA >= rowCount || rowB >= rowCount) return null;
              const cellW = boardSize.w / 3;
              const cellH = boardSize.h / rowCount;
              const x1 = (colA + 0.5) * cellW;
              const y1 = (rowA + 0.5) * cellH;
              const x2 = (colB + 0.5) * cellW;
              const y2 = (rowB + 0.5) * cellH;
              return (
                <React.Fragment key={`link-${idx}-${conn.positionA}-${conn.positionB}`}>
                  <Line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={INK}
                    strokeWidth={5}
                    strokeLinecap="round"
                    strokeOpacity={0.75}
                  />
                  <Line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#7B68EE"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeDasharray="6 4"
                  />
                  <Circle cx={x1} cy={y1} r={3.5} fill="#7B68EE" stroke={INK} strokeWidth={1.5} />
                  <Circle cx={x2} cy={y2} r={3.5} fill="#7B68EE" stroke={INK} strokeWidth={1.5} />
                </React.Fragment>
              );
            })}
          </Svg>
        )}

        {/* Pixel-aligned Permanent Board-Slot Power & Sticky Card rims */}
        {hasSlotOverlay && (
          <BoardSlotOverlay
            board={cards}
            slotBonus={effectiveSlotBonus}
            rows={rowCount}
            effects={effects}
            reduced={reducedMotion}
          />
        )}
      </View>

      {/* Authentic Combat FX Layer (Dopamine Max particles, beams, arcs, blasts, stamps, card exit morphs) */}
      <FxStage fx={fx} anchors={anchors} size={stageSize} effects={effects} />
    </>
  );

  return (
    <View
      ref={stageRef}
      collapsable={false}
      style={[st.stage, compact && st.stageCompact, style]}
      testID={testID}
      onLayout={e => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w > 0 && h > 0) setStageSize({ w, h });
      }}
    >
      {shakeStyle ? (
        <Animated.View style={[st.shakeLayer, shakeStyle]}>
          {content}
        </Animated.View>
      ) : (
        content
      )}
    </View>
  );
};

const st = StyleSheet.create({
  stage: {
    position: 'relative',
    padding: 8,
    gap: 8,
    overflow: 'hidden',
    backgroundColor: COLORS.paperBeige,
  },
  stageCompact: {
    padding: 6,
    gap: 6,
  },
  shakeLayer: {
    gap: 8,
    position: 'relative',
  },
  hud: {
    position: 'relative',
    overflow: 'hidden',
    gap: 6,
    padding: 8,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
  },
  hudCompact: {
    gap: 5,
    padding: 6,
    borderRadius: 10,
  },
  hudBackdropClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 1.5,
    borderColor: INK,
    flexShrink: 1,
  },
  badgePillClincher: {
    backgroundColor: INK,
  },
  badgePillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: INK,
    flexShrink: 1,
  },
  badgePillTextClincher: {
    color: COLORS.actionYellow,
  },
  clipLabelText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1C1917',
    backgroundColor: 'rgba(255,253,245,0.78)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
    overflow: 'hidden',
    flex: 1,
    minWidth: 0,
  },
  dmgBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.impactRed,
    borderWidth: 1.5,
    borderColor: INK,
  },
  dmgBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  hudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hpCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  hudMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: 'rgba(255,253,245,0.82)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  foeLabel: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    flex: 1,
    minWidth: 0,
  },
  clockText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#44403C',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  hpTrack: {
    height: 11,
    borderRadius: 6,
    backgroundColor: '#E7E0D5',
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
  },
  hpGhost: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FDE68A',
  },
  hpFill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.impactRed,
  },
  foeBox: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  board: {
    position: 'relative',
    gap: 5,
  },
  boardCompact: {
    gap: 4,
  },
  boardRow: {
    flexDirection: 'row',
    gap: 5,
  },
  boardRowCompact: {
    gap: 4,
  },
  slot: {
    flex: 1,
    aspectRatio: 1.18,
  },
  slotCompact: {
    aspectRatio: 1.32,
  },
  linksOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 15,
  },
});

export default BattleReplayStage;
