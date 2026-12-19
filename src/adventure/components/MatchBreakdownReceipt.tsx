/**
 * Unified Match Breakdown Receipt — shared between `HudInspector.tsx` and `FightReplay.tsx`.
 * Combines the Balatro equation + value chips + clickable 3-card strip + inline
 * `WeaponExplainer` / `DamageSourceExplainer` dropdowns.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Card from '@/components/Card';
import { PaperRibbon, WashiTape } from '@/components/papercraft';
import type { Card as CardType, Weapon } from '@/types';
import { PAPER, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { sfx } from '@/audio';
import type { AdventureSave, FightLogCard, RunEventType, RunState, SetIgnition, WeaponBuilds } from '../types';
import { getArmoryWeapon } from '../data/armory';
import { ownerOfEvent } from '../data/weaponGuide';
import { resolveDamageSourceMeta, type DamageSourceMeta } from '../engine/damageStory';
import { buildBalatroBreakdown, type TallyStep } from '../fx/MultiplierIgnition';
import type { EvolutionLiveStateVM, HintSaveContext } from '../ui/evolutionViewModel';
import { beltSynergyAttrSet } from '../ui/synergyMeta';
import DamageSourceExplainer from './DamageSourceExplainer';
import { explainLogCard, loggedCardPoints } from './fightReplayText';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from './ui';
import WeaponExplainer, { type EvolutionUnlockContext } from './WeaponExplainer';
import { bs, CreamPanel, ExpandCaret } from './battleShared';

const CARD_RADIUS = concentricRadius(RADIUS.sheet, 8);
const CHIP_RADIUS = concentricRadius(CARD_RADIUS, 4);

const fmtN = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString() : r.toFixed(1);
};

const toCard = (c: FightLogCard, i: number): CardType => {
  const card: CardType = { id: `match-card-${i}`, shape: c.shape, color: c.color, number: c.number, shading: c.shading, background: c.background, selected: false };
  for (const tag of c.tags ?? []) {
    if (tag.startsWith('Holo')) card.holo = true;
    else if (tag.startsWith('Power +')) { const v = Number(tag.slice(7)); if (Number.isFinite(v) && v > 0) card.bonusPoints = v; }
    else if (/^(?:Gold \+(\d+)|\+(\d+)¢)$/.test(tag)) { const m = /^(?:Gold \+(\d+)|\+(\d+)¢)$/.exec(tag); const v = Number(m?.[1] ?? m?.[2]); if (Number.isFinite(v) && v > 0) card.bonusMoney = v; }
    else if (tag === 'Mark' || tag === 'Mark: Wanted') card.marked = true;
    else if (tag.startsWith('Mark ×')) { card.marked = true; const v = Number(tag.slice(6)); if (Number.isFinite(v) && v > 0) card.marks = Math.min(5, Math.round(v)); }
    else if (tag === 'Mark: Magnet') card.magnet = true;
    else if (tag.startsWith('Cairn T')) { const tier = Number(tag.match(/Cairn T(\d+)/)?.[1] ?? 1); if (tier >= 1 && tier <= 4) card.cairnTier = tier as 1 | 2 | 3 | 4; }
    else if (tag.startsWith('Mark: Piñata')) card.bounty = Number(tag.match(/\+(\d+)/)?.[1] ?? 1);
    else if (tag.startsWith('Mark: Chest')) card.chest = Number(tag.match(/\+(\d+)/)?.[1] ?? 1);
    else if (tag.startsWith('Mark: Cursed')) card.doubler = true;
    else if (tag === 'Mark: Hot Potato') card.hot = true;
    else if (tag === 'Wild') card.isWild = true;
    else if (tag === 'On fire') card.onFire = true;
    else if (tag === 'Tar') { card.tar = 1; card.health = Math.max(card.health ?? 0, 2); }
    else if (tag === 'Face-down') card.isFaceDown = true;
    else if (tag === 'Fused') card.hasBomb = true;
    else if (tag === 'Dud') card.isDud = true;
    else if (tag.startsWith('Sticky')) card.health = Math.max(card.health ?? 0, Number(tag.match(/Sticky\s+(\d+)/)?.[1] ?? 2));
  }
  return card;
};

const FX_EVENT_FOR_REF: Record<string, RunEventType> = { 'fx:blast': 'blast', 'fx:laser': 'laser', 'fx:ricochet': 'ricochet', 'fx:link': 'link' };

export const resolveBreakdownSource = (opts: { sourceRef?: string; label: string; rawLabel?: string }, heldWeaponIds: readonly string[]): DamageSourceMeta => {
  const ref = opts.sourceRef;
  if (ref && FX_EVENT_FOR_REF[ref]) {
    const owner = ownerOfEvent(FX_EVENT_FOR_REF[ref], undefined, heldWeaponIds);
    if (owner) return resolveDamageSourceMeta({ sourceRef: `weapon:${owner}`, held: heldWeaponIds });
  }
  if (ref && (ref.startsWith('set:') || ref.startsWith('bonus:') || ref.startsWith('synergy:') || ref.startsWith('fx:'))) {
    return { id: ref, name: opts.rawLabel ?? opts.label, kind: ref.startsWith('set:') ? 'set' : 'bonus', icon: ref.startsWith('set:') ? 'lorc/crossed-swords' : 'lorc/spark-spirit' };
  }
  return resolveDamageSourceMeta({ sourceRef: ref, label: opts.rawLabel ?? opts.label, held: heldWeaponIds });
};

export interface BreakdownRowItem {
  key: string; label: string; rawLabel?: string; value: string; kind: 'base' | 'mult' | 'bonus';
  note?: string; sourceRef?: string; explain?: string;
}

export interface MatchBreakdownContext {
  heldWeapons: readonly Weapon[];
  weaponBuilds?: WeaponBuilds;
  growth?: RunState['growth'];
  liveEvolutionsByWeapon?: ReadonlyMap<string, EvolutionLiveStateVM>;
  equippedEvolutions?: Record<string, string>;
  unlockedEvolutionIds?: readonly string[];
  allEvolutionsUnlocked?: boolean;
  evolutionUnlockContext?: EvolutionUnlockContext;
  evolutionLabTier?: number;
  saveContext?: AdventureSave | HintSaveContext | null;
  mode: 'live' | 'preview';
  scopeKey?: string | number | null;
}

export interface MatchSourceDropdownProps {
  sourceRef?: string; label: string; rawLabel?: string; badge?: string; resultText?: string; scopeLabel?: string; context: MatchBreakdownContext;
}

export const MatchSourceDropdown: React.FC<MatchSourceDropdownProps> = ({ sourceRef, label, rawLabel, badge, resultText, scopeLabel = 'THIS MATCH', context }) => {
  const heldIds = useMemo(() => context.heldWeapons.map(w => w.id), [context.heldWeapons]);
  const meta = useMemo(() => resolveBreakdownSource({ sourceRef, label, rawLabel }, heldIds), [sourceRef, label, rawLabel, heldIds]);
  const weapon = useMemo(
    () => (meta.kind === 'weapon' && meta.weaponId ? (context.heldWeapons.find(w => w.id === meta.weaponId) ?? getArmoryWeapon(meta.weaponId, context.weaponBuilds)) : undefined),
    [meta, context.heldWeapons, context.weaponBuilds],
  );

  if (weapon) {
    return (
      <WeaponExplainer
        key={weapon.id}
        weapon={weapon}
        build={context.weaponBuilds?.[weapon.id]}
        growth={context.growth}
        growthScopeLabel={context.mode === 'preview' ? 'End of fight' : 'Now'}
        badge={badge}
        evolutionMode={context.mode === 'live' ? 'live' : 'preview'}
        liveEvolution={context.mode === 'live' ? (context.liveEvolutionsByWeapon?.get(weapon.id) ?? null) : undefined}
        equippedEvolutionId={context.equippedEvolutions?.[weapon.id] ?? null}
        unlockedEvolutionIds={context.unlockedEvolutionIds}
        allEvolutionsUnlocked={context.allEvolutionsUnlocked}
        evolutionUnlockContext={context.evolutionUnlockContext}
        evolutionLabTier={context.evolutionLabTier}
        saveContext={context.saveContext ?? undefined}
        beltSynergyIds={beltSynergyAttrSet(heldIds, weapon.id)}
        result={resultText ? { text: resultText, label: scopeLabel } : undefined}
        defaultOpen={false}
      />
    );
  }
  return <DamageSourceExplainer key={meta.id} sourceId={meta.id} name={meta.name} kind={meta.kind} icon={meta.icon} badge={badge} scopeLabel={scopeLabel} result={resultText ? { text: resultText } : undefined} defaultOpen={false} />;
};

export interface MatchBreakdownRowListProps {
  items: readonly BreakdownRowItem[]; context: MatchBreakdownContext; scopeLabel?: string; rowTestIdPrefix?: string;
}

export const MatchBreakdownRowList: React.FC<MatchBreakdownRowListProps> = ({ items, context, scopeLabel = 'THIS MATCH', rowTestIdPrefix = 'match-breakdown-row' }) => {
  const textScale = useTextScale();
  const [openKey, setOpenKey] = useState<string | null>(null);
  useEffect(() => { setOpenKey(null); }, [context.scopeKey]);

  return (
    <View style={st.rowsList}>
      {items.map((item, idx) => {
        const isOpen = openKey === item.key;
        const chipStyle = item.kind === 'base' ? st.scoreChipBase : item.kind === 'mult' ? st.scoreChipMult : st.scoreChipBonus;
        return (
          <View key={item.key} style={st.rowsList}>
            <TactilePressable
              testID={`${rowTestIdPrefix}-${idx}`}
              pressScale={0.985}
              translateY={1}
              hitSlop={0}
              onPress={() => { sfx('click'); setOpenKey(cur => (cur === item.key ? null : item.key)); }}
              style={[st.scoreRow, isOpen && st.scoreRowOpen]}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={`${item.label} ${item.value}${item.note ? `, ${item.note}` : ''}. Tap for details.`}
            >
              <View style={[st.scoreChip, chipStyle]}><Text style={[st.scoreChipText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{item.value}</Text></View>
              <View style={st.rowTextCol}>
                <Text style={[st.scoreLabel, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{item.label}</Text>
                {!!item.note && <Text style={[st.scoreNote, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={2}>{item.note}</Text>}
              </View>
              <ExpandCaret open={isOpen} />
            </TactilePressable>
            <AnimatedDisclosure visible={isOpen} travelY={5} style={st.dropdownWrap} testID={`${rowTestIdPrefix}-detail-${idx}`}>
              <MatchSourceDropdown sourceRef={item.sourceRef} label={item.label} rawLabel={item.rawLabel} badge={item.value} resultText={item.explain} scopeLabel={scopeLabel} context={context} />
            </AnimatedDisclosure>
          </View>
        );
      })}
    </View>
  );
};

export interface MatchEquationBarProps { base: number; mult: number; bonus?: number; total: number; testID?: string }

export const MatchEquationBar: React.FC<MatchEquationBarProps> = ({ base, mult, bonus = 0, total, testID }) => {
  const textScale = useTextScale();
  return (
    <View style={st.eqBar} testID={testID}>
      <View style={[st.eqPill, st.scoreChipBase]}><Text style={[st.eqPillText, { fontSize: scaleText(11, textScale) }]}>{fmtN(base)}</Text></View>
      <Text style={[st.eqOp, { fontSize: scaleText(12, textScale) }]}>×</Text>
      <View style={[st.eqPill, st.scoreChipMult]}><Text style={[st.eqPillText, { fontSize: scaleText(11, textScale) }]}>{fmtN(mult)}×</Text></View>
      {bonus > 0 && (
        <>
          <Text style={[st.eqOp, { fontSize: scaleText(12, textScale) }]}>+</Text>
          <View style={[st.eqPill, st.scoreChipBonus]}><Text style={[st.eqPillText, { fontSize: scaleText(11, textScale) }]}>+{fmtN(bonus)}</Text></View>
        </>
      )}
      <Text style={[st.eqOp, { fontSize: scaleText(12, textScale) }]}>=</Text>
      <Text style={[st.eqTotal, { fontSize: scaleText(13.5, textScale) }]}>{fmtN(total)} damage</Text>
    </View>
  );
};

export interface MatchBreakdownReceiptProps {
  title: string; ignition: SetIgnition; cards?: readonly FightLogCard[]; compactCards?: boolean; hideCards?: boolean;
  context: MatchBreakdownContext; cardTestIdPrefix?: string; rowTestIdPrefix?: string; testID?: string;
}

const stepToRow = ({ key, label, rawLabel, value, kind, note, sourceRef, explain }: TallyStep): BreakdownRowItem => ({
  key, label, rawLabel, value, kind, note, sourceRef, explain,
});

const MatchBreakdownReceipt: React.FC<MatchBreakdownReceiptProps> = ({
  title, ignition, cards, compactCards = false, hideCards = false, context,
  cardTestIdPrefix = 'match-card', rowTestIdPrefix = 'match-row', testID,
}) => {
  const textScale = useTextScale();
  const [openCard, setOpenCard] = useState<number | null>(null);
  const breakdown = useMemo(() => buildBalatroBreakdown(ignition), [ignition]);
  const rows = useMemo(() => breakdown.steps.map(stepToRow), [breakdown]);
  useEffect(() => { setOpenCard(null); }, [context.scopeKey, ignition.id]);

  const showCards = !hideCards && Boolean(cards && cards.length > 0);
  const crownWeights = useMemo<[number, number, number] | null>(() => {
    const items = ignition.math.flatItems ?? [];
    const crownItems = items.filter(it => it.sourceRef === 'passive:third_card_crown');
    if (crownItems.length === 0) return null;
    let earlyW = 0.5;
    let thirdW = 3;
    for (const it of crownItems) {
      const m = /×(\d+(?:\.\d+)?)/.exec(it.label);
      const val = m ? Number(m[1]) : NaN;
      if (!Number.isFinite(val)) continue;
      if (/1st\s*&\s*2nd/i.test(it.label)) earlyW = val;
      else if (/third-card/i.test(it.label)) thirdW = val;
    }
    return [earlyW, earlyW, thirdW];
  }, [ignition.math.flatItems]);
  const cardInfo = openCard !== null && cards?.[openCard] ? explainLogCard(cards[openCard]) : null;
  const openCardCrownWeight = openCard !== null && crownWeights && cards?.length === 3 ? crownWeights[openCard] : null;
  const openCardShownPoints = cardInfo
    ? (openCardCrownWeight !== null ? Math.round(cardInfo.points * openCardCrownWeight * 10) / 10 : cardInfo.points)
    : 0;
  const lastCardDetailRef = useRef<{
    index: number;
    info: NonNullable<typeof cardInfo>;
    crownWeight: number | null;
    shownPoints: number;
  } | null>(null);
  if (cardInfo && openCard !== null) {
    lastCardDetailRef.current = {
      index: openCard,
      info: cardInfo,
      crownWeight: openCardCrownWeight,
      shownPoints: openCardShownPoints,
    };
  }
  const activeCardDetail = cardInfo && openCard !== null
    ? { index: openCard, info: cardInfo, crownWeight: openCardCrownWeight, shownPoints: openCardShownPoints }
    : lastCardDetailRef.current;

  return (
    <View style={st.receiptHost} testID={testID}>
      <WashiTape variant="cream" angle={-2} width={48} height={12} style={st.receiptTape} />
      <CreamPanel borderColor={PAPER.kraftDark} contentStyle={st.root}>
        {showCards && cards && (
          <View style={st.cardsWrap}>
            <View style={st.cardsRow}>
              {cards.map((c, i) => {
                const cardPts = loggedCardPoints(c);
                const crownW = crownWeights && cards.length === 3 ? crownWeights[i] : null;
                const shownPts = crownW !== null ? Math.round(cardPts * crownW * 10) / 10 : cardPts;
                const isCardOpen = openCard === i;
                return (
                  <TactilePressable
                    key={i}
                    testID={`${cardTestIdPrefix}-${i}`}
                    pressScale={0.97}
                    translateY={1}
                    hitSlop={0}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isCardOpen }}
                    onPress={() => { sfx('click'); setOpenCard(isCardOpen ? null : i); }}
                    style={[st.cardPick, isCardOpen && st.cardPickActive]}
                  >
                    <View style={[st.cardSlot, compactCards && st.cardSlotCompact]}>
                      <Card card={toCard(c, i)} onClick={() => {}} disabled isPaused />
                    </View>
                    <Text style={[st.cardDmg, shownPts > 2 && st.cardDmgHot, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{fmtN(shownPts)} damage</Text>
                    {crownW !== null && (
                      <View testID={`${cardTestIdPrefix}-weight-${i}`} style={[st.cardWeightPill, i === 2 && st.cardWeightPillCrown]}>
                        <Text style={[st.cardWeightText, i === 2 && st.cardWeightTextCrown, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                          {`${i === 0 ? '1st' : i === 1 ? '2nd' : '3rd'} ×${fmtN(crownW)}`}
                        </Text>
                      </View>
                    )}
                    {c.tags.length > 0 && (
                      <View style={st.cardTagsWrap}>
                        {c.tags.slice(0, 2).map(tag => (
                          <View key={tag} style={st.cardTagPill}><Text style={[st.cardTag, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{tag}</Text></View>
                        ))}
                      </View>
                    )}
                  </TactilePressable>
                );
              })}
            </View>
            <Text style={[st.cardTapHint, { fontSize: scaleText(11, textScale) }]}>{openCard !== null ? 'Tap card again to hide details' : 'Tap any card to see why it scored that damage'}</Text>
            <AnimatedDisclosure
              visible={Boolean(cardInfo)}
              travelY={5}
              style={st.dropdownWrap}
              testID={activeCardDetail ? `${cardTestIdPrefix}-detail-${activeCardDetail.index}` : undefined}
            >
              {activeCardDetail && (
                <View style={bs.dashedBox}>
                  <Text style={[st.cardExplainTitle, { fontSize: scaleText(12, textScale) }]}>{activeCardDetail.info.title} · {fmtN(activeCardDetail.shownPoints)} damage</Text>
                  <Text style={[st.cardExplainText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.42) }]}>{activeCardDetail.info.summary}</Text>
                  {activeCardDetail.crownWeight !== null && (
                    <Text style={[st.cardExplainBullet, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.4) }]}>
                      {`• Third-Card Crown (${activeCardDetail.index === 0 ? '1st' : activeCardDetail.index === 1 ? '2nd' : '3rd'} card tapped): ×${fmtN(activeCardDetail.crownWeight)} (${fmtN(activeCardDetail.info.points)} → ${fmtN(activeCardDetail.shownPoints)} damage)`}
                    </Text>
                  )}
                  {activeCardDetail.info.notes.map((n, ni) => <Text key={ni} style={[st.cardExplainBullet, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.4) }]}>• {n}</Text>)}
                </View>
              )}
            </AnimatedDisclosure>
            <View style={st.ledgerDivider} />
          </View>
        )}

        <View style={st.headRow}>
          <PaperRibbon label={title} tone="cream" size="xs" notches="right" stitched style={st.titleRibbon} textStyle={[st.sectionTitle, { fontSize: scaleText(11, textScale) }]} />
          <Text style={[st.tapHint, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>tap any item for details</Text>
        </View>
        <MatchEquationBar base={breakdown.finalBase} mult={breakdown.finalMult} bonus={breakdown.finalBonus} total={breakdown.finalTotal} testID={testID ? `${testID}-equation` : undefined} />
        <MatchBreakdownRowList items={rows} context={context} scopeLabel="THIS MATCH" rowTestIdPrefix={rowTestIdPrefix} />
      </CreamPanel>
    </View>
  );
};

const st = StyleSheet.create({
  receiptHost: { position: 'relative', marginTop: 5, alignSelf: 'stretch' },
  receiptTape: { position: 'absolute', top: -6, alignSelf: 'center', zIndex: 10 },
  root: { padding: 10, gap: 8 },
  cardsWrap: { gap: 5 },
  cardsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 8 },
  cardPick: { flex: 1, maxWidth: 108, minWidth: 0, alignItems: 'center', gap: 3, padding: 4, borderRadius: 9, borderWidth: 1.5, borderColor: 'transparent' },
  cardPickActive: { borderColor: PAPER.kraftRim, backgroundColor: TONE.selected },
  cardSlot: { width: 56, height: 75 },
  cardSlotCompact: { width: 50, height: 66 },
  cardDmg: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'], flexShrink: 1 },
  cardDmgHot: { color: PAPER.teal },
  cardWeightPill: { backgroundColor: PAPER.creamDeep, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: PAPER.kraftRim },
  cardWeightPillCrown: { backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark },
  cardWeightText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  cardWeightTextCrown: { color: '#7D4E10' },
  cardTagsWrap: { alignItems: 'center', gap: 2, width: '100%' },
  cardTagPill: { backgroundColor: TONE.coinPale, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: PAPER.goldDark, maxWidth: '100%' },
  cardTag: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: INK, flexShrink: 1 },
  cardTapHint: { fontFamily: BODY_FONT, fontSize: 11, color: PAPER.inkMuted, textAlign: 'center' },
  cardExplainTitle: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  cardExplainText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 17, color: INK },
  cardExplainBullet: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 16, color: PAPER.inkMuted },
  ledgerDivider: { borderTopWidth: 1.2, borderStyle: 'dashed', borderTopColor: '#D6C4A6', marginTop: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0 },
  titleRibbon: { flexShrink: 1, maxWidth: '64%' },
  sectionTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK },
  tapHint: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  eqBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, backgroundColor: PAPER.creamDeep, borderRadius: CARD_RADIUS, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.kraftDark, paddingHorizontal: 9, paddingVertical: 6.5 },
  eqPill: { borderRadius: CHIP_RADIUS, borderWidth: 1.25, borderColor: PAPER.ink, paddingHorizontal: 6, paddingVertical: 2, alignItems: 'center' },
  eqPillText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  eqOp: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: PAPER.inkMuted },
  eqTotal: { fontFamily: MONO_FONT, fontSize: 13.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  rowsList: { gap: 6 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: CARD_RADIUS, borderWidth: 1.25, borderColor: '#D6C4A6', paddingHorizontal: 8, paddingVertical: 6.5, minWidth: 0, ...PAPER_SHADOW.sm },
  scoreRowOpen: { backgroundColor: TONE.selected, borderColor: PAPER.kraftRim },
  scoreChip: { minWidth: 46, maxWidth: 82, borderRadius: CHIP_RADIUS, borderWidth: 1.25, borderColor: PAPER.ink, paddingHorizontal: 6, paddingVertical: 2, alignItems: 'center', flexShrink: 0 },
  scoreChipBase: { backgroundColor: PAPER.teal },
  scoreChipMult: { backgroundColor: '#7C3AED' },
  scoreChipBonus: { backgroundColor: '#C24E1A' },
  scoreChipText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  rowTextCol: { flex: 1, minWidth: 0, gap: 1 },
  scoreLabel: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: INK },
  scoreNote: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '600', color: PAPER.inkMuted },
  dropdownWrap: { paddingLeft: 4 },
});

export default MatchBreakdownReceipt;
