/**
 * Starfall Summit — Reusable Belt Strip with Reordering, Inspection & Optional Selling.
 *
 * Strictly reuses `WeaponExplainer.tsx` (single weapon explainer guardrail!)
 * and `WeaponChip`. Lets players position `Understudy` immediately to the right
 * of any held weapon, inspect any charm, or sell spare gear in the Merchant Shop.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '@/utils/colors';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponChip } from '@/adventure/components/SharedCards';
import { INK, PopIn, TONE } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import { buildSpireWeaponBuilds, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, spireWeaponSellValue } from '../engine/runState';
import type { SpireRun } from '../types';
import { SpireStatPop, SpireTactilePressable } from './SpireMotion';

interface Props {
  run: SpireRun;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onSell?: (weaponId: string) => void;
  title?: string;
  unlockedEvolutionIds?: readonly string[];
  compact?: boolean;
  testIDPrefix?: string;
}

const SpireBeltBar: React.FC<Props> = ({
  run,
  onReorder,
  onSelectEvolution,
  onSell,
  title = 'MY BELT',
  unlockedEvolutionIds,
  compact = false,
  testIDPrefix = 'spire-belt',
}) => {
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmSellId) return;
    const timer = setTimeout(() => setConfirmSellId(null), 5000);
    return () => clearTimeout(timer);
  }, [confirmSellId]);

  useEffect(() => {
    if (confirmSellId && !run.weapons.includes(confirmSellId)) {
      setConfirmSellId(null);
    }
  }, [confirmSellId, run.weapons]);
  const held = spireHeldWeapons(run);
  const builds = buildSpireWeaponBuilds(run);
  const equippedEvos = spireEquippedEvolutions(run);
  const labTier = run.upgrades?.evolution_lab ?? 0;

  if (held.length === 0) return null;

  const understudyIdx = run.weapons.indexOf('understudy');
  const hasUnderstudy = understudyIdx >= 0;
  const showReorder = Boolean(onReorder) && hasUnderstudy && held.length > 1;
  const understudyTarget = understudyIdx > 0 ? held[understudyIdx - 1] : null;
  const inspected = held.find(w => w.id === inspectId) ?? null;
  const canSellAny = Boolean(onSell) && held.length > 1;
  const isFull = held.length >= MAX_SUMMIT_WEAPONS;
  const displayTitle = hasUnderstudy
    ? title
    : title
        .replace(/\s*OR\s*REORDER/gi, '')
        .replace(/REORDER\s*OR\s*/gi, '')
        .replace(/\s*&\s*REORDER/gi, '')
        .replace(/\s*·\s*REORDER/gi, '')
        .trim() || 'MY BELT';

  return (
    <View style={[st.card, compact && st.cardCompact]} testID={testIDPrefix}>
      <View style={st.headRow}>
        <View style={st.titleRow}>
          <Text style={st.secTitle}>
            {`${displayTitle} (${held.length}/${MAX_SUMMIT_WEAPONS})`}
          </Text>
          {isFull && (
            <View style={st.fullPill} testID={`${testIDPrefix}-full-badge`}>
              <Text style={st.fullPillText}>FULL</Text>
            </View>
          )}
        </View>
        {showReorder && (
          <Text style={st.orderHint}>Order matters for Understudy</Text>
        )}
      </View>

      {hasUnderstudy && (
        <View style={st.understudyBanner} testID={`${testIDPrefix}-understudy-note`}>
          <Text style={st.understudyText}>
            {understudyTarget
              ? `Understudy is copying ${understudyTarget.name} (to its left).`
              : 'Understudy is first in belt — move it right ▶ to copy a weapon!'}
          </Text>
        </View>
      )}

      <View style={st.list}>
        {held.map((w, i) => {
          const lv = run.weaponLevels[w.id] ?? 1;
          const sellPrice = spireWeaponSellValue(w.id, lv);
          const isInspected = inspected?.id === w.id;
          const isCopiedTarget = understudyIdx > 0 && i === understudyIdx - 1;
          return (
            <SpireStatPop key={`${w.id}-${i}`} value={`${w.id}-${i}`}>
              <View style={[st.row, isInspected && st.rowFocused, isCopiedTarget && st.rowCopiedTarget]}>
                {showReorder && <Text style={st.slotNum}>{i + 1}</Text>}
                <View style={st.chipWrap}>
                  <WeaponChip
                    testID={`${testIDPrefix}-weapon-${w.id}`}
                    weapon={w}
                    level={lv}
                    active={isInspected}
                    onPress={() => {
                      sfx('click');
                      setInspectId(prev => (prev === w.id ? null : w.id));
                    }}
                  />
                </View>

                {isCopiedTarget && (
                  <View style={st.copiedPill} testID={`${testIDPrefix}-copied-target`}>
                    <Text style={st.copiedPillText}>COPIED</Text>
                  </View>
                )}

                {showReorder && onReorder && (
                  <View style={st.moveGroup}>
                    <SpireTactilePressable
                      testID={`${testIDPrefix}-left-${i}`}
                      small
                      disabled={i === 0}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        onReorder(i, i - 1);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${w.name} left`}
                      style={[st.moveBtn, i === 0 && st.btnDisabled]}
                    >
                      <Text style={st.moveText}>◀</Text>
                    </SpireTactilePressable>
                    <SpireTactilePressable
                      testID={`${testIDPrefix}-right-${i}`}
                      small
                      disabled={i === held.length - 1}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        onReorder(i, i + 1);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${w.name} right`}
                      style={[st.moveBtn, i === held.length - 1 && st.btnDisabled]}
                    >
                      <Text style={st.moveText}>▶</Text>
                    </SpireTactilePressable>
                  </View>
                )}

                {onSell && (
                  <View style={st.sellGroup}>
                    {confirmSellId === w.id ? (
                      <>
                        <SpireTactilePressable
                          testID={`${testIDPrefix}-sell-cancel-${w.id}`}
                          small
                          onPress={() => {
                            sfx('click');
                            setConfirmSellId(null);
                          }}
                          style={st.sellCancelBtn}
                        >
                          <Text style={st.sellCancelText}>Cancel</Text>
                        </SpireTactilePressable>
                        <SpireTactilePressable
                          testID={`${testIDPrefix}-sell-confirm-${w.id}`}
                          small
                          disabled={!canSellAny}
                          onPress={() => {
                            band.cue('register');
                            if (inspectId === w.id) setInspectId(null);
                            setConfirmSellId(null);
                            onSell(w.id);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Confirm sell ${w.name} for ${sellPrice} coins`}
                          style={[st.sellConfirmBtn, !canSellAny && st.btnDisabled]}
                        >
                          <Text style={st.sellConfirmText}>Confirm +{sellPrice}¢</Text>
                        </SpireTactilePressable>
                      </>
                    ) : (
                      <SpireTactilePressable
                        testID={`${testIDPrefix}-sell-${w.id}`}
                        small
                        disabled={!canSellAny}
                        onPress={() => {
                          sfx('click');
                          setConfirmSellId(w.id);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Sell ${w.name} for ${sellPrice} coins`}
                        style={[st.sellBtn, !canSellAny && st.btnDisabled]}
                      >
                        <Text style={st.sellText}>Sell +{sellPrice}¢</Text>
                      </SpireTactilePressable>
                    )}
                  </View>
                )}
              </View>
            </SpireStatPop>
          );
        })}
      </View>

      {inspected && (() => {
        const effectiveUnlockedIds =
          unlockedEvolutionIds !== undefined ? unlockedEvolutionIds : run.unlockedEvolutions;
        return (
          <PopIn key={inspected.id}>
            <WeaponExplainer
              weapon={inspected}
              build={builds[inspected.id]}
              defaultOpen
              evolutionMode={onSelectEvolution ? 'select' : 'preview'}
              unlockedEvolutionIds={effectiveUnlockedIds}
              allEvolutionsUnlocked={effectiveUnlockedIds === undefined}
              evolutionUnlockContext="summit"
              showEvolutionsWhenClosed
              equippedEvolutionId={equippedEvos[inspected.id]}
              beltSynergyIds={beltSynergyAttrSet(run.weapons, inspected.id)}
              evolutionLabTier={labTier}
              onSelectEvolution={onSelectEvolution}
            />
          </PopIn>
        );
      })()}
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  cardCompact: {
    padding: 10,
    gap: 6,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  secTitle: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: TONE.spent,
  },
  fullPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  fullPillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#92400E',
  },
  orderHint: {
    fontSize: 11,
    fontWeight: '700',
    color: TONE.spent,
  },
  understudyBanner: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  understudyText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#92400E',
  },
  list: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  rowFocused: {
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: TONE.selected,
  },
  rowCopiedTarget: {
    borderWidth: 1.5,
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  copiedPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  copiedPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#92400E',
  },
  slotNum: {
    width: 16,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '900',
    color: TONE.spent,
    fontVariant: ['tabular-nums'],
  },
  chipWrap: {
    flex: 1,
    minWidth: 0,
  },
  moveGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  moveBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moveText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  sellBtn: {
    backgroundColor: '#FEE2E2',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#B91C1C',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sellText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#991B1B',
    fontVariant: ['tabular-nums'],
  },
  sellGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 6,
  },
  sellCancelBtn: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  sellCancelText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  sellConfirmBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#7F1D1D',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sellConfirmText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  btnDisabled: {
    opacity: 0.35,
  },
});

export default SpireBeltBar;
