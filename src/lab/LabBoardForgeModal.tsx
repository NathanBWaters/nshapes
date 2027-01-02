/**
 * Live-Grid Board Tile Picker Modal (`LabBoardForgeModal.tsx`).
 *
 * Shown ONLY right after clicking & buying a board-tile Shop item (`Tile Anvil` or `Echo Well`)
 * from the regular three-card Shop. Reuses the ACTUAL `GameBoard` at your exact `6–18` fight size
 * so you see all live tile stats before tapping where to place the item.
 */
import React, { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import type { VisualCard } from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import type { Color, Number as CardNumber, Shading, Shape } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive } from './catalog';
import { deckCardToBoardCard, ECHO_WELL_STAMP_COST, INNER_SANCTUARY_SLOTS, MAX_BOARD_SLOTS, MIN_BOARD_SLOTS, projectCardToActiveTraits } from './deckEngine';
import { labEnemyFor } from './difficulty';
import { LAB_GRID_COLS, LAB_SLOT_FORGE_COST, LAB_SPOT_UPGRADE, relicCount, resolveFloorBaseAttributes } from './engine';
import { ITEM } from './itemNumbers';
import { LabBoard } from './LabBoard';
import { labItemInfo } from './LabItemCard';
import { useItemExplain } from './LabItemExplain';
import type { BoardSlotStamp, LabRunState } from './types';

export type LabBoardForgeStamp = BoardSlotStamp | 'power';

export interface LabBoardForgeModalProps {
  visible: boolean;
  run: LabRunState;
  /** Actual fight board size (6, 9, 12, 15, or 18). */
  fightBoardSize: number;
  /** Stamp being placed onto the tapped board slot. */
  pendingStamp: LabBoardForgeStamp;
  /** Optional exact Shop offer price override (e.g. Coupon Clip / Black Market / 1♥ Blood Shop). */
  priceOverride?: number;
  payWithHeart?: boolean;
  /** Invoked immediately when the player taps a live board slot. */
  onPickSlot: (slotIndex: number) => void;
  onClose: () => void;
}

const FALLBACK_SHAPES: readonly Shape[] = ['oval', 'diamond', 'squiggle'];
const FALLBACK_COLORS: readonly Color[] = ['red', 'green', 'purple'];
const FALLBACK_NUMBERS: readonly CardNumber[] = [1, 2, 3];
const FALLBACK_SHADINGS: readonly Shading[] = ['solid', 'striped', 'open'];

interface StampDisplayMeta {
  title: string;
  rule: string;
  icon: IconName;
  accent: string;
  cost: number;
}

const getForgeStampMeta = (run: LabRunState, stamp: LabBoardForgeStamp): StampDisplayMeta => {
  const couponCount = relicCount(run, 'coupon-clip');
  const heroMult = getLabFighterPassive(run.fighter).shopPriceMult ?? 1;
  const discounted = (base: number) => Math.max(1, Math.round(base * heroMult * Math.pow(0.9, couponCount)));

  if (stamp === 'echo_well') {
    return {
      title: 'Place Echo Well',
      rule: 'Any Match using this tile replays 1 extra time.',
      icon: 'lorc/cycle',
      accent: '#4F46E5',
      cost: discounted(ECHO_WELL_STAMP_COST),
    };
  }
  if (stamp === 'cairn') {
    return {
      title: 'Place Cairn Spot',
      rule: 'Pin your growing Cairn spot to any tile.',
      icon: 'delapouite/keystone-crown',
      accent: '#92400E',
      cost: 0,
    };
  }
  if (stamp === 'none') {
    return {
      title: 'Clear Tile Stamp',
      rule: 'Tap any tile to clear its stamp.',
      icon: 'lorc/stone-block',
      accent: '#5C4A3A',
      cost: 0,
    };
  }
  const duplicated = (run.attrs.nextRelicDuplicate ?? 0) > 0;
  const baseSpotUpgrade = ITEM.tileAnvil.damage || LAB_SPOT_UPGRADE;
  const spotUpgrade = duplicated ? baseSpotUpgrade * 2 : baseSpotUpgrade;
  return {
    title: duplicated ? `Place Tile Anvil (+${spotUpgrade} ×2)` : `Place Tile Anvil (+${spotUpgrade})`,
    rule: `Every Match using this spot deals +${spotUpgrade} more damage all climb.`,
    icon: 'lorc/anvil-impact',
    accent: '#9A3412',
    cost: discounted(LAB_SLOT_FORGE_COST),
  };
};

export const LabBoardForgeModal: React.FC<LabBoardForgeModalProps> = ({
  visible,
  run,
  fightBoardSize,
  pendingStamp,
  priceOverride,
  payWithHeart = false,
  onPickSlot,
  onClose,
}) => {
  const { height } = useWindowDimensions();
  const insets = usePWASafeAreaInsets();
  const textScale = useTextScale();
  const modal = useModalMotion(visible, { sheet: true });
  const { explain, isOpen: explainOpen, forget: forgetExplain, page: explainPage } = useItemExplain({
    topInset: insets.top,
    bottomInset: insets.bottom,
  });
  const stampCraftItem = useMemo(() => {
    if (pendingStamp === 'echo_well') return labItemInfo('craft', 'craft-echo-well');
    if (pendingStamp === 'power') return labItemInfo('craft', 'craft-tile-power');
    return null;
  }, [pendingStamp]);

  const clampedSize = Math.max(
    MIN_BOARD_SLOTS,
    Math.min(MAX_BOARD_SLOTS, Math.round(fightBoardSize))
  );
  const stampMeta = useMemo(() => {
    const base = getForgeStampMeta(run, pendingStamp);
    return priceOverride !== undefined ? { ...base, cost: priceOverride } : base;
  }, [run, pendingStamp, priceOverride]);

  const nextEnemy = useMemo(
    () =>
      labEnemyFor(run.floor, run.difficulty, {
        seed: run.seed,
        slug: run.floorEnemySlugs?.[run.floor] ?? (run.floor === 6 ? run.selectedBossSlug : undefined),
        traitPlan: run.floorTraitPlan,
      }),
    [run.floor, run.difficulty, run.seed, run.floorEnemySlugs, run.selectedBossSlug, run.floorTraitPlan]
  );

  const previewTraits = useMemo(
    () => resolveFloorBaseAttributes(run, nextEnemy.startTraits, run.floor),
    [run, nextEnemy.startTraits]
  );

  const previewCards: VisualCard[] = useMemo(() => {
    const deck = run.deck ?? [];
    return Array.from({ length: clampedSize }, (_, idx) => {
      const src = deck[idx];
      if (src) {
        return deckCardToBoardCard(src, `forge-slot-${idx}`, { activeTraits: previewTraits });
      }
      return projectCardToActiveTraits(
        {
          id: `forge-slot-${idx}`,
          shape: FALLBACK_SHAPES[idx % 3],
          color: FALLBACK_COLORS[Math.floor(idx / 3) % 3],
          number: FALLBACK_NUMBERS[Math.floor(idx / 6) % 3],
          shading: FALLBACK_SHADINGS[idx % 3],
          selected: false,
        },
        previewTraits
      );
    });
  }, [run.deck, clampedSize, previewTraits]);

  const selectableSlots = useMemo(
    () =>
      Array.from({ length: clampedSize }, (_, idx) => idx).filter(
        idx => !(pendingStamp === 'echo_well' && run.boardSlotStamps?.[idx] === 'echo_well')
      ),
    [clampedSize, pendingStamp, run.boardSlotStamps]
  );

  const dormantSlots = useMemo(() => {
    const list: { slotIndex: number; power: number; stamp: BoardSlotStamp }[] = [];
    const maxLen = Math.max(run.slotPower.length, run.boardSlotStamps?.length ?? 0);
    for (let i = clampedSize; i < maxLen; i++) {
      const power = run.slotPower[i] ?? 0;
      const stamp = run.boardSlotStamps?.[i] ?? 'none';
      if (power > 0 || stamp !== 'none') {
        list.push({ slotIndex: i, power, stamp });
      }
    }
    return list;
  }, [run.slotPower, run.boardSlotStamps, clampedSize]);

  const rows = Math.max(2, Math.ceil(clampedSize / LAB_GRID_COLS));
  const padTop = Math.max(16, insets.top + 14);
  const padBottom = Math.max(16, insets.bottom + 14);
  const padLeft = Math.max(10, insets.left + 8);
  const padRight = Math.max(10, insets.right + 8);
  const availHeight = Math.max(240, height - padTop - padBottom);
  const maxSheetHeight = Math.min(availHeight, 780);
  const boardHeight = Math.min(Math.max(240, rows * 96), Math.max(220, availHeight - 230));

  const close = () => { if (explainOpen || modal.closing) return; sfx('click'); onClose(); };
  useEffect(() => {
    if (!visible) forgetExplain();
  }, [visible, forgetExplain]);
  useAndroidBackHandler(() => { onClose(); return true; }, visible && !explainOpen);
  if (!modal.rendered) return null;

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={() => { if (!explainOpen) onClose(); }} accessibilityLabel="Pick a Board Tile">
      <View
        style={[
          s.overlay,
          { paddingTop: padTop, paddingBottom: padBottom, paddingLeft: padLeft, paddingRight: padRight },
        ]}
        testID="lab-board-forge-modal"
        pointerEvents={modal.closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.scrim, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!explainOpen && !modal.closing) onClose(); }} accessibilityLabel="Cancel tile pick" />
        <Animated.View
          testID="lab-board-forge-sheet"
          style={[s.sheet, PAPER_SHADOW.lg, { maxHeight: maxSheetHeight }, modal.panelStyle]}
        >
          <View pointerEvents="none" style={s.texture}><PaperTextureLayer tone="cream" opacity={0.45} /></View>

          <View style={s.head}>
            <View style={s.headLeft}>
              <View style={[s.stampBadge, { backgroundColor: stampMeta.accent }]}>
                <Icon name={stampMeta.icon} size={22} color="#FFFDF7" noShadow />
              </View>
              <View style={s.headText}>
                <Text style={[s.title, { fontSize: scaleText(16.5, textScale) }]} accessibilityRole="header">
                  {stampMeta.title}
                </Text>
                <Text style={[s.rule, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>
                  {stampMeta.rule}
                </Text>
              </View>
            </View>
            <View style={s.headRight}>
              <View style={s.costPill}>
                {payWithHeart ? <CraftIcon name="heart" size={14} /> : <CraftIcon name="coin" size={14} />}
                <Text style={[s.costText, { fontSize: scaleText(13, textScale) }]}>
                  {payWithHeart ? '1' : stampMeta.cost}
                </Text>
              </View>
              {stampCraftItem && (
                <TactilePressable
                  testID="lab-board-forge-why"
                  onPress={() => explain({ item: stampCraftItem })}
                  style={s.whyBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`How ${stampCraftItem.name} works`}
                >
                  <Text style={[s.whyText, { fontSize: scaleText(16, textScale) }]}>?</Text>
                </TactilePressable>
              )}
              <TactilePressable testID="lab-board-forge-close" onPress={close} style={s.close} accessibilityRole="button" accessibilityLabel="Cancel">
                <Icon name="lorc/cross-mark" size={18} color={INK} noShadow />
              </TactilePressable>
            </View>
          </View>

          <ScrollView style={s.body} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
            <View style={s.promptRow}>
              <Text style={[s.promptText, { fontSize: scaleText(13.5, textScale) }]}>
                Tap any tile on your {clampedSize}-card board
              </Text>
              {clampedSize > INNER_SANCTUARY_SLOTS && (
                <Text style={[s.safeNote, { fontSize: scaleText(11.5, textScale) }]}>
                  Top 2 rows never shrink
                </Text>
              )}
            </View>

            <View style={[s.boardFrame, { height: boardHeight }]} testID="lab-board-forge-grid">
              <LabBoard
                run={run}
                fight={{ board: previewCards, activeAttributes: [...previewTraits], slotPower: run.slotPower, boardSlotStamps: run.boardSlotStamps }}
                selectableSlots={selectableSlots}
                onSelectSlot={slotIndex => {
                  if (!visible || modal.closing || explainOpen) return;
                  sfx('confirm');
                  onPickSlot(slotIndex);
                }}
              />
            </View>

            {dormantSlots.length > 0 && (
              <View style={s.dormantBox} testID="lab-board-forge-dormant">
                <Text style={[s.dormantTitle, { fontSize: scaleText(12, textScale) }]}>
                  Dormant outer slots (saved if board grows):
                </Text>
                <Text style={[s.dormantList, { fontSize: scaleText(12, textScale) }]}>
                  {dormantSlots
                    .map(d => {
                      const parts: string[] = [];
                      if (d.power > 0) parts.push(`+${d.power}`);
                      if (d.stamp === 'echo_well') parts.push('Replay');
                      if (d.stamp === 'cairn') parts.push('Cairn');
                      return `Spot ${d.slotIndex + 1} (${parts.join(' · ')})`;
                    })
                    .join('  ·  ')}
                </Text>
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </View>
      {explainPage}
    </MotionModal>
  );
};

const s = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { backgroundColor: 'rgba(30, 20, 12, 0.62)' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: '#FBF5E6',
    borderRadius: 22,
    borderWidth: 2.5,
    borderBottomWidth: 6,
    borderColor: PAPER.kraftDark,
    overflow: 'hidden',
  },
  texture: { ...StyleSheet.absoluteFillObject },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 11,
    backgroundColor: '#8A6239',
    borderBottomWidth: 3,
    borderBottomColor: '#5B3E20',
  },
  headLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  stampBadge: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#FFFDF7' },
  headText: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  rule: { fontFamily: BODY_FONT, fontWeight: '700', color: '#F5E4C8' },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  costPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: PAPER.goldLight,
    borderWidth: 1.5,
    borderColor: PAPER.goldDark,
  },
  costText: { fontFamily: MONO_FONT, fontWeight: '900', color: '#4A3208', fontVariant: ['tabular-nums'] },
  whyBtn: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#CFE6EE', borderWidth: 1.5, borderBottomWidth: 4, borderColor: '#5F98AC' },
  whyText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#14485A' },
  close: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderBottomWidth: 4, borderColor: '#CBB28B' },
  body: { flexGrow: 0 },
  content: { padding: 12, paddingBottom: 16, gap: 10 },
  promptRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, paddingHorizontal: 2 },
  promptText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  safeNote: { fontFamily: BODY_FONT, fontWeight: '800', color: '#1C6B43' },
  boardFrame: { width: '100%', minHeight: 240 },
  dormantBox: {
    backgroundColor: '#EFE6D2',
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B59B78',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 2,
  },
  dormantTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5C4A3A' },
  dormantList: { fontFamily: MONO_FONT, fontWeight: '800', color: INK },
});

export default LabBoardForgeModal;
