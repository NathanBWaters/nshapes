/**
 * Single Unified Real-React Battle Replay Stage (`BattleReplayStage`).
 *
 * Shared by:
 *   1. `HighlightStageModal` (single-move 0.5× slow-motion inspector in `FightReplay`)
 *   2. `SpectatorReplayModal` (live full-fight spectator player from Leaderboards & Links)
 *   3. `HighlightReelModal` (multi-clip Top 5 + Clincher Highlight Reel & video exporter)
 *
 * Reuses ONLY the actual React game components (`FighterAvatar`, `EnemyAvatar`,
 * `GearBelt`, `MultiplierIgnition`, `Card`, `FxStage`) with authentic biome
 * colors so every visual improvement made to live gameplay automatically shows
 * up in replays and exported highlight videos with zero duplication.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import type { Card as CardType, CharacterName, Weapon } from '@/types';
import Card from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { COLORS } from '@/utils/colors';
import { EASE, MS } from '@/utils/motion';
import { getBiome } from '../data/biomes';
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
import { INK } from './ui';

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
  foeName: string;
  foeIcon: IconName;
  foeTier?: 1 | 2 | 3 | 4;
  biomeId?: BiomeId;
  foeHpBefore: number;
  foeHpAfter: number;
  foeMaxHp: number;
  weapons: Weapon[];
  weaponEvolutions?: RunState['weaponEvolutions'];
  boardCards: readonly CardType[];
  /** Board slot indices belonging to the highlighted match so they visually glow/select on the real board. */
  selectedSlots?: readonly number[];
  ignition?: SetIgnition | null;
  previewRun?: RunState;
  clockText?: string | null;
  highlightBadge?: ReplayStageHighlightBadge | null;
  animateAvatars?: boolean;
  cardsPaused?: boolean;
  reducedMotion?: boolean;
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
  foeName,
  foeIcon,
  foeTier = 1,
  biomeId,
  foeHpBefore,
  foeHpAfter,
  foeMaxHp,
  weapons,
  weaponEvolutions,
  boardCards,
  selectedSlots,
  ignition,
  previewRun,
  clockText,
  highlightBadge,
  animateAvatars = false,
  cardsPaused = false,
  reducedMotion = false,
  compact = false,
  playNonce = 0,
  onInspectWeapon,
  style,
  testID = 'battle-replay-stage',
}) => {
  const [stageSize, setStageSize] = useState({ w: compact ? 344 : 340, h: compact ? 420 : 360 });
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

  const biome = getBiome(biomeId ?? 'meadow');
  const cards = boardCards.slice(0, 18);
  const rowCount = Math.max(2, Math.min(6, Math.ceil(cards.length / 3)));
  const selectedSlotSet = selectedSlots && selectedSlots.length > 0 ? new Set(selectedSlots) : null;
  const liveEvos = weaponEvolutions ? buildAllLiveEvolutions(weaponEvolutions) : [];
  const avatarSize = compact ? 36 : 38;
  const isKo = foeHpAfter <= 0;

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
      <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />

      {/* Biome-tinted Combat HUD */}
      <View style={[st.hud, compact && st.hudCompact, { backgroundColor: biome.colors.sky }]}>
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
            <FighterAvatar
              character={fighter}
              size={avatarSize}
              mood={isKo ? 'victory' : 'anticipation'}
              framed
              animate={animateAvatars && !reducedMotion}
            />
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
                lightweight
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
            enabled={!reducedMotion}
          />
        )}
      </View>

      {/* Authentic Game Board reusing the exact real Card components */}
      <View
        ref={anchors.ref('board')}
        collapsable={false}
        style={[st.board, compact && st.boardCompact]}
      >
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
      </View>

      {/* Authentic Combat FX Layer (beams, arcs, blasts, stamps, card exit morphs) */}
      <FxStage fx={fx} anchors={anchors} size={stageSize} />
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
  hud: {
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
    color: '#44403C',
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
    color: '#57534E',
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
});

export default BattleReplayStage;
