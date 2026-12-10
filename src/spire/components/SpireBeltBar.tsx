/**
 * Starfall Summit — Reusable Belt Strip with Reordering, Inspection & Optional Selling.
 *
 * Strictly reuses `WeaponExplainer.tsx` (single weapon explainer guardrail!)
 * and `WeaponChip`. Lets players position `Understudy` immediately to the right
 * of any held weapon, inspect any charm, or sell spare gear in the Merchant Shop.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PaperRibbon, PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponChip } from '@/adventure/components/SharedCards';
import { PopIn } from '@/adventure/components/ui';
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
  defaultInspectFirst?: boolean;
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
  defaultInspectFirst = false,
  testIDPrefix = 'spire-belt',
}) => {
  const [inspectId, setInspectId] = useState<string | null>(() =>
    defaultInspectFirst ? (run.weapons[0] ?? null) : null
  );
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
    <View testID={testIDPrefix} style={st.beltShell}>
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.ascCard}
        slice={NB3_SUMMIT_SLICES.ascCard.slice}
        edgeWidth={NB3_SUMMIT_SLICES.ascCard.edgeWidth}
      />
      <View style={[st.card, compact && st.cardCompact]}>
      <View style={st.headRow}>
        <View style={st.titleRow}>
          <PaperRibbon
            label={`${displayTitle} (${held.length}/${MAX_SUMMIT_WEAPONS})`}
            tone="cream"
            notches="right"
            stitched
            size="xs"
            textStyle={st.secTitle}
          />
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
                <PaperTextureLayer tone="cream" opacity={isInspected ? 0.34 : 0.44} borderRadius={9} />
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
    </View>
  );
};

const st = StyleSheet.create({
  beltShell: {
    position: 'relative',
  },
  card: {
    position: 'relative',
    zIndex: 2,
    padding: 14,
    gap: 8,
  },
  cardCompact: {
    padding: 12,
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
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.ink,
  },
  fullPill: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  fullPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: PAPER.ink,
  },
  orderHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  understudyBanner: {
    backgroundColor: '#FAF1D6',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  understudyText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#7C510C',
  },
  list: {
    gap: 6,
  },
  row: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3E8D3',
    borderWidth: 1.2,
    borderBottomWidth: 2.2,
    borderColor: '#D4C1A0',
    borderBottomColor: '#BDA37C',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 5,
    overflow: 'hidden',
  },
  rowFocused: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
    backgroundColor: '#FFF3C2',
  },
  rowCopiedTarget: {
    borderWidth: 1.5,
    borderColor: PAPER.goldDark,
    backgroundColor: '#FAF1D6',
  },
  copiedPill: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  copiedPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
  },
  slotNum: {
    width: 16,
    textAlign: 'center',
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.inkMuted,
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
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  moveText: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  sellBtn: {
    backgroundColor: PAPER.roseBanner,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.crimson,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sellText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.crimsonDark,
    fontVariant: ['tabular-nums'],
  },
  sellGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 6,
  },
  sellCancelBtn: {
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  sellCancelText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  sellConfirmBtn: {
    backgroundColor: PAPER.crimson,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: PAPER.crimsonDark,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sellConfirmText: {
    fontFamily: DISPLAY_FONT,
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
