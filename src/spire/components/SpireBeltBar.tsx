/**
 * Starfall Summit — Reusable Belt Strip with Reordering, Inspection & Optional Selling.
 *
 * Strictly reuses `WeaponExplainer.tsx` and `WeaponChip`. Supports both the
 * default NB3 card shell (`variant="card"`) and the calm seam-header dossier
 * layout (`variant="seam"`) used inside `SpireEncounterPreview`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { PaperRibbon, PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { beltSynergyAttrSet } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WeaponChip } from '@/adventure/components/SharedCards';
import { band, sfx } from '@/audio';
import { buildSpireWeaponBuilds, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, spireWeaponSellValue } from '../engine/runState';
import type { SpireRun } from '../types';
import { SpireCrossfadeSwap, SpireInlineDrawer, SpireStatPop, SpireTactilePressable } from './SpireMotion';

interface Props {
  run: SpireRun;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onSell?: (weaponId: string) => void;
  title?: string;
  unlockedEvolutionIds?: readonly string[];
  allEvolutionsUnlockedOverride?: boolean;
  compact?: boolean;
  defaultInspectFirst?: boolean;
  variant?: 'card' | 'seam';
  testIDPrefix?: string;
}

const SpireBeltBar: React.FC<Props> = ({
  run,
  onReorder,
  onSelectEvolution,
  onSell,
  title = 'MY BELT',
  unlockedEvolutionIds,
  allEvolutionsUnlockedOverride,
  compact = false,
  defaultInspectFirst = false,
  variant = 'card',
  testIDPrefix = 'spire-belt',
}) => {
  const [inspectId, setInspectId] = useState<string | null>(() =>
    defaultInspectFirst ? (run.weapons[0] ?? null) : null,
  );
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);
  const isSeam = variant === 'seam';

  useEffect(() => {
    if (!confirmSellId) return;
    const timer = setTimeout(() => setConfirmSellId(null), 5000);
    return () => clearTimeout(timer);
  }, [confirmSellId]);

  useEffect(() => {
    if (confirmSellId && !run.weapons.includes(confirmSellId)) setConfirmSellId(null);
  }, [confirmSellId, run.weapons]);

  useEffect(() => {
    if (isSeam && inspectId && !run.weapons.includes(inspectId)) {
      setInspectId(run.weapons[0] ?? null);
    }
  }, [isSeam, inspectId, run.weapons]);

  const held = spireHeldWeapons(run);
  const inspected = held.find(w => w.id === inspectId) ?? null;
  const lastInspectedRef = useRef(inspected);
  if (inspected) lastInspectedRef.current = inspected;
  const displayInspected = inspected ?? lastInspectedRef.current;

  const builds = buildSpireWeaponBuilds(run);
  const equippedEvos = spireEquippedEvolutions(run);
  const labTier = run.upgrades?.evolution_lab ?? 0;

  if (held.length === 0) return null;

  const understudyIdx = run.weapons.indexOf('understudy');
  const hasUnderstudy = understudyIdx >= 0;
  const showReorder = Boolean(onReorder) && hasUnderstudy && held.length > 1;
  const understudyTarget = understudyIdx > 0 ? held[understudyIdx - 1] : null;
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
  const beltLabel = `${displayTitle} (${held.length}/${MAX_SUMMIT_WEAPONS})`;
  const effectiveUnlockedIds =
    unlockedEvolutionIds !== undefined ? unlockedEvolutionIds : run.unlockedEvolutions;

  const content = (
    <>
      {isSeam ? (
        <View style={st.seamHeaderRow}>
          <View style={st.seamTag}>
            <Text style={st.seamTitle} numberOfLines={1}>{beltLabel}</Text>
            {isFull && (
              <View style={st.fullPill} testID={`${testIDPrefix}-full-badge`}>
                <Text style={st.fullPillText}>FULL</Text>
              </View>
            )}
          </View>
          {showReorder && <Text style={st.seamOrderHint} numberOfLines={1}>Order matters for Understudy</Text>}
        </View>
      ) : (
        <View style={st.headRow}>
          <View style={st.titleRow}>
            <PaperRibbon label={beltLabel} tone="cream" notches="right" stitched size="xs" textStyle={st.secTitle} />
            {isFull && (
              <View style={st.fullPill} testID={`${testIDPrefix}-full-badge`}>
                <Text style={st.fullPillText}>FULL</Text>
              </View>
            )}
          </View>
          {showReorder && <Text style={st.orderHint}>Order matters for Understudy</Text>}
        </View>
      )}

      {hasUnderstudy && (
        <View style={st.understudyBanner} testID={`${testIDPrefix}-understudy-note`}>
          <Text style={st.understudyText}>
            {understudyTarget
              ? `Understudy is copying ${understudyTarget.name} (to its left).`
              : 'Understudy is first in belt — move it right ▶ to copy a weapon!'}
          </Text>
        </View>
      )}

      <View style={isSeam ? st.seamList : st.list}>
        {held.map((w, i) => {
          const lv = run.weaponLevels[w.id] ?? 1;
          const sellPrice = spireWeaponSellValue(w.id, lv);
          const isInspected = inspected?.id === w.id;
          const isCopiedTarget = understudyIdx > 0 && i === understudyIdx - 1;
          const isSwapped = Boolean(run.weaponSwaps?.[w.id]);
          // Key by weapon id (`w.id`) and track slot index (`i`) so reordering keeps SpireStatPop mounted and fires the reorder pop.
          return (
            <SpireStatPop key={w.id} value={i}>
              <View
                style={[
                  isSeam ? st.seamRow : st.row,
                  isInspected && (isSeam ? st.seamRowSelected : st.rowFocused),
                  isCopiedTarget && st.rowCopiedTarget,
                ]}
              >
                {!isSeam && <PaperTextureLayer tone="cream" opacity={isInspected ? 0.34 : 0.44} borderRadius={9} />}
                {showReorder && <Text style={st.slotNum}>{i + 1}</Text>}
                <View style={st.chipWrap}>
                  <WeaponChip
                    testID={`${testIDPrefix}-weapon-${w.id}`}
                    weapon={w}
                    level={lv}
                    active={isSeam ? false : isInspected}
                    style={isSeam ? st.seamChip : undefined}
                    onPress={() => {
                      sfx('click');
                      setInspectId(prev => (prev === w.id ? null : w.id));
                    }}
                  />
                </View>

                {isSwapped && (
                  <View
                    style={st.swapPip}
                    testID={`${testIDPrefix}-swapped-${w.id}`}
                    accessibilityLabel={`${w.name} has a forged Weapon Swap`}
                  >
                    <Icon name="delapouite/card-exchange" size={11} color={COLORS.canvasWhite} noShadow />
                  </View>
                )}

                {isCopiedTarget && (
                  <View style={st.copiedPill} testID={`${testIDPrefix}-copied-target`}>
                    <Text style={st.copiedPillText}>COPIED</Text>
                  </View>
                )}

                {showReorder && onReorder && (
                  <View style={st.moveGroup}>
                    {([-1, 1] as const).map(delta => {
                      const edge = delta < 0 ? i === 0 : i === held.length - 1;
                      const dir = delta < 0 ? 'left' : 'right';
                      return (
                        <SpireTactilePressable
                          key={dir}
                          testID={`${testIDPrefix}-${dir}-${i}`}
                          small
                          disabled={edge}
                          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                          onPress={() => { sfx('click'); onReorder(i, i + delta); }}
                          accessibilityRole="button"
                          accessibilityLabel={`Move ${w.name} ${dir}`}
                          style={[st.moveBtn, edge && st.btnDisabled]}
                        >
                          <Text style={st.moveText}>{delta < 0 ? '◀' : '▶'}</Text>
                        </SpireTactilePressable>
                      );
                    })}
                  </View>
                )}

                {onSell && (
                  <View style={st.sellGroup}>
                    {confirmSellId === w.id ? (
                      <>
                        <SpireTactilePressable
                          testID={`${testIDPrefix}-sell-cancel-${w.id}`}
                          small
                          onPress={() => { sfx('click'); setConfirmSellId(null); }}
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
                          <Text style={st.sellConfirmText}>Confirm +{sellPrice}</Text>
                        </SpireTactilePressable>
                      </>
                    ) : (
                      <SpireTactilePressable
                        testID={`${testIDPrefix}-sell-${w.id}`}
                        small
                        disabled={!canSellAny}
                        onPress={() => { sfx('click'); setConfirmSellId(w.id); }}
                        accessibilityRole="button"
                        accessibilityLabel={`Sell ${w.name} for ${sellPrice} coins`}
                        style={[st.sellBtn, !canSellAny && st.btnDisabled]}
                      >
                        <Text style={st.sellText}>Sell +{sellPrice}</Text>
                      </SpireTactilePressable>
                    )}
                  </View>
                )}
              </View>
            </SpireStatPop>
          );
        })}
      </View>

      <SpireInlineDrawer visible={Boolean(inspected)}>
        {displayInspected && (
          <SpireCrossfadeSwap swapKey={displayInspected.id} fast>
            <WeaponExplainer
              weapon={displayInspected}
              build={builds[displayInspected.id]}
              defaultOpen
              evolutionMode={onSelectEvolution ? 'select' : 'preview'}
              unlockedEvolutionIds={effectiveUnlockedIds}
              allEvolutionsUnlocked={allEvolutionsUnlockedOverride ?? effectiveUnlockedIds === undefined}
              evolutionUnlockContext="summit"
              showEvolutionsWhenClosed
              equippedEvolutionId={equippedEvos[displayInspected.id]}
              activeSwap={run.weaponSwaps?.[displayInspected.id]}
              beltSynergyIds={beltSynergyAttrSet(run.weapons, displayInspected.id)}
              evolutionLabTier={labTier}
              onSelectEvolution={onSelectEvolution}
            />
          </SpireCrossfadeSwap>
        )}
      </SpireInlineDrawer>
    </>
  );

  if (isSeam) {
    return (
      <View testID={testIDPrefix} style={st.seamSectionWrap}>
        {content}
      </View>
    );
  }

  return (
    <View testID={testIDPrefix} style={st.beltShell}>
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.ascCard}
        slice={NB3_SUMMIT_SLICES.ascCard.slice}
        edgeWidth={NB3_SUMMIT_SLICES.ascCard.edgeWidth}
      />
      <View style={[st.card, compact && st.cardCompact]}>{content}</View>
    </View>
  );
};

const st = StyleSheet.create({
  beltShell: { position: 'relative' },
  card: { position: 'relative', zIndex: 2, padding: 14, gap: 8 },
  cardCompact: { padding: 12, gap: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flexShrink: 1, minWidth: 0 },
  secTitle: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9, color: PAPER.ink },
  seamSectionWrap: {
    position: 'relative', backgroundColor: PAPER.cream, borderRadius: 12, borderWidth: 1.25,
    borderColor: '#CDB794', paddingHorizontal: 9, paddingTop: 12, paddingBottom: 9, gap: 7, marginTop: 5, ...PAPER_SHADOW.sm,
  },
  seamHeaderRow: { position: 'absolute', top: -10, left: 8, right: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, zIndex: 6 },
  seamTag: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: PAPER.cream, borderWidth: 1, borderColor: '#D6C2A0', borderRadius: 4, paddingHorizontal: 7, paddingVertical: 1.5, flexShrink: 1, minWidth: 0 },
  seamTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.85, color: PAPER.ink },
  seamOrderHint: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkMuted, backgroundColor: PAPER.cream, paddingHorizontal: 4 },
  seamList: { gap: 5 },
  seamRow: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F4E9D6', borderWidth: 1, borderColor: '#CEBA9B', borderRadius: 9, paddingHorizontal: 4, paddingVertical: 3 },
  seamRowSelected: { backgroundColor: '#F3E7D2', borderColor: '#C1A986' },
  seamChip: { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, paddingVertical: 4, paddingHorizontal: 6, shadowOpacity: 0, elevation: 0 },
  fullPill: { backgroundColor: PAPER.goldLight, borderWidth: 1, borderColor: PAPER.goldEdge, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1.5 },
  fullPillText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.5, color: PAPER.ink },
  orderHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  understudyBanner: { backgroundColor: '#FAF1D6', borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.goldDark, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  understudyText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#7C510C' },
  list: { gap: 6 },
  row: {
    position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F3E8D3',
    borderWidth: 1.2, borderBottomWidth: 2.2, borderColor: '#D4C1A0', borderBottomColor: '#BDA37C',
    borderRadius: 10, paddingHorizontal: 6, paddingVertical: 5, overflow: 'hidden',
  },
  swapPip: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    borderWidth: 1.5,
    borderColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowFocused: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.goldEdge, backgroundColor: '#FFF3C2' },
  rowCopiedTarget: { borderWidth: 1.5, borderColor: PAPER.goldDark, backgroundColor: '#FAF1D6' },
  copiedPill: { backgroundColor: PAPER.goldLight, borderWidth: 1, borderColor: PAPER.goldEdge, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  copiedPillText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4, color: PAPER.ink },
  slotNum: { width: 16, textAlign: 'center', fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  chipWrap: { flex: 1, minWidth: 0 },
  moveGroup: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  moveBtn: {
    width: 28, height: 28, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim, borderBottomColor: PAPER.corrugated, backgroundColor: PAPER.cream,
    alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm,
  },
  moveText: { fontSize: 11, fontWeight: '900', color: PAPER.ink },
  sellBtn: { backgroundColor: PAPER.roseBanner, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.crimson, paddingHorizontal: 8, paddingVertical: 5 },
  sellText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark, fontVariant: ['tabular-nums'] },
  sellGroup: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 6 },
  sellCancelBtn: { backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1.5, borderColor: PAPER.kraftRim, paddingHorizontal: 7, paddingVertical: 5 },
  sellCancelText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  sellConfirmBtn: { backgroundColor: PAPER.crimson, borderRadius: 7, borderWidth: 1.5, borderColor: PAPER.crimsonDark, paddingHorizontal: 8, paddingVertical: 5 },
  sellConfirmText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, fontVariant: ['tabular-nums'] },
  btnDisabled: { opacity: 0.35 },
});

export default SpireBeltBar;
