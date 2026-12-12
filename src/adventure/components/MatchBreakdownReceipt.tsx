/**
 * Unified Match Breakdown Receipt — shared between the in-game score inspector
 * modal (`HudInspector.tsx`) and the end-screen / history replay (`FightReplay.tsx`).
 *
 * Combines:
 *   1. The simple, high-level Balatro equation & color-coded value chip rows
 *      from the in-game modal (`Base × Mult (+ Bonus) = Total`), plus optional
 *      clickable 3-card match strip.
 *   2. The rich end-results inline dropdowns on every single item — reusing
 *      canonical `WeaponExplainer` for weapons and `DamageSourceExplainer` for
 *      evolutions, passives, skill nodes, upgrades, and combat mechanics.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Card from '@/components/Card';
import { PaperRibbon, PaperSurface, WashiTape } from '@/components/papercraft';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Card as CardType, Weapon } from '@/types';
import { PAPER, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, STAYS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { sfx } from '@/audio';
import type {
  AdventureSave,
  FightLogCard,
  RunEventType,
  RunState,
  SetIgnition,
  WeaponBuilds,
} from '../types';
import { getArmoryWeapon } from '../data/armory';
import { ownerOfEvent } from '../data/weaponGuide';
import { resolveDamageSourceMeta, type DamageSourceMeta } from '../engine/damageStory';
import { buildBalatroBreakdown, type TallyStep } from '../fx/MultiplierIgnition';
import type { EvolutionLiveStateVM, HintSaveContext } from '../ui/evolutionViewModel';
import { beltSynergyAttrSet } from '../ui/synergyMeta';
import DamageSourceExplainer from './DamageSourceExplainer';
import { explainLogCard, loggedCardPoints } from './fightReplayText';
import { INK, TONE } from './ui';
import WeaponExplainer, { type EvolutionUnlockContext } from './WeaponExplainer';

const CARD_RADIUS = concentricRadius(RADIUS.sheet, 8);
const CHIP_RADIUS = concentricRadius(CARD_RADIUS, 4);
const MUTED = PAPER.inkMuted;

const fmtN = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString() : r.toFixed(1);
};

const toCard = (c: FightLogCard, i: number): CardType => {
  const tags = c.tags ?? [];
  let holo = false;
  let bonusPoints: number | undefined;
  let bonusMoney: number | undefined;
  let marked = false;
  let marks: number | undefined;
  let magnet = false;
  let bounty: number | undefined;
  let chest: number | undefined;
  let doubler = false;
  let hot = false;
  let isWild = false;
  let onFire = false;
  let health: number | undefined;
  let tar: 1 | 2 | undefined;
  let cairnTier: 1 | 2 | 3 | 4 | undefined;
  let isFaceDown = false;
  let hasBomb = false;
  let isDud = false;

  for (const tag of tags) {
    if (tag.startsWith('Holo')) holo = true;
    else if (tag.startsWith('Power +')) {
      const v = Number(tag.slice('Power +'.length));
      if (Number.isFinite(v) && v > 0) bonusPoints = v;
    } else if (/^\+\d+¢$/.test(tag)) {
      const v = Number(tag.slice(1, -1));
      if (Number.isFinite(v) && v > 0) bonusMoney = v;
    } else if (tag === 'Mark' || tag === 'Mark: Wanted') {
      marked = true;
    } else if (tag.startsWith('Mark ×')) {
      marked = true;
      const v = Number(tag.slice('Mark ×'.length));
      if (Number.isFinite(v) && v > 0) marks = Math.min(5, Math.round(v));
    } else if (tag === 'Mark: Magnet') {
      magnet = true;
    } else if (tag.startsWith('Cairn T')) {
      const m = tag.match(/Cairn T(\d+)/);
      const tier = m ? Number(m[1]) : 1;
      if (tier >= 1 && tier <= 4) cairnTier = tier as 1 | 2 | 3 | 4;
    } else if (tag.startsWith('Mark: Piñata')) {
      const m = tag.match(/\+(\d+)/);
      bounty = m ? Number(m[1]) : 1;
    } else if (tag.startsWith('Mark: Chest')) {
      const m = tag.match(/\+(\d+)/);
      chest = m ? Number(m[1]) : 1;
    } else if (tag.startsWith('Mark: Cursed')) {
      doubler = true;
    } else if (tag === 'Mark: Hot Potato') {
      hot = true;
    } else if (tag === 'Wild') {
      isWild = true;
    } else if (tag === 'On fire') {
      onFire = true;
    } else if (tag === 'Tar') {
      tar = 1;
      health = Math.max(health ?? 0, 2);
    } else if (tag === 'Face-down') {
      isFaceDown = true;
    } else if (tag === 'Fused') {
      hasBomb = true;
    } else if (tag === 'Dud') {
      isDud = true;
    } else if (tag.startsWith('Sticky')) {
      const m = tag.match(/Sticky\s+(\d+)/);
      health = Math.max(health ?? 0, m ? Number(m[1]) : 2);
    }
  }

  return {
    id: `match-card-${i}`,
    shape: c.shape,
    color: c.color,
    number: c.number,
    shading: c.shading,
    background: c.background,
    selected: false,
    ...(holo ? { holo } : {}),
    ...(bonusPoints !== undefined ? { bonusPoints } : {}),
    ...(bonusMoney !== undefined ? { bonusMoney } : {}),
    ...(marked ? { marked } : {}),
    ...(marks !== undefined ? { marks } : {}),
    ...(magnet ? { magnet } : {}),
    ...(bounty !== undefined ? { bounty } : {}),
    ...(chest !== undefined ? { chest } : {}),
    ...(doubler ? { doubler } : {}),
    ...(hot ? { hot } : {}),
    ...(isWild ? { isWild } : {}),
    ...(onFire ? { onFire } : {}),
    ...(health !== undefined ? { health } : {}),
    ...(tar !== undefined ? { tar } : {}),
    ...(cairnTier !== undefined ? { cairnTier } : {}),
    ...(isFaceDown ? { isFaceDown } : {}),
    ...(hasBomb ? { hasBomb } : {}),
    ...(isDud ? { isDud } : {}),
  };
};

const FX_EVENT_FOR_REF: Record<string, RunEventType> = {
  'fx:blast': 'blast',
  'fx:laser': 'laser',
  'fx:ricochet': 'ricochet',
  'fx:link': 'link',
};

/** Resolve any breakdown item into canonical metadata (preferring the held belt weapon for collateral FX). */
export const resolveBreakdownSource = (
  opts: { sourceRef?: string; label: string; rawLabel?: string },
  heldWeaponIds: readonly string[]
): DamageSourceMeta => {
  const ref = opts.sourceRef;
  if (ref && FX_EVENT_FOR_REF[ref]) {
    const owner = ownerOfEvent(FX_EVENT_FOR_REF[ref], undefined, heldWeaponIds);
    if (owner) {
      return resolveDamageSourceMeta({ sourceRef: `weapon:${owner}`, held: heldWeaponIds });
    }
  }
  if (ref && (ref.startsWith('set:') || ref.startsWith('bonus:') || ref.startsWith('synergy:') || ref.startsWith('fx:'))) {
    return {
      id: ref,
      name: opts.rawLabel ?? opts.label,
      kind: ref.startsWith('set:') ? 'set' : 'bonus',
      icon: ref.startsWith('set:') ? 'lorc/crossed-swords' : 'lorc/spark-spirit',
    };
  }
  return resolveDamageSourceMeta({
    sourceRef: ref,
    label: opts.rawLabel ?? opts.label,
    held: heldWeaponIds,
  });
};

export interface BreakdownRowItem {
  key: string;
  label: string;
  rawLabel?: string;
  value: string;
  kind: 'base' | 'mult' | 'bonus';
  note?: string;
  sourceRef?: string;
  explain?: string;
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
  /** `'live'` during combat (HudInspector); `'preview'` in post-fight / history replays (FightReplay) */
  mode: 'live' | 'preview';
  /** Resets open dropdowns whenever the inspected match changes */
  scopeKey?: string | number | null;
}

/** Smooth GPU-only enter reveal for inline dropdowns. */
const DropdownReveal: React.FC<{
  revealKey: string | number;
  children: React.ReactNode;
  testID?: string;
}> = ({ revealKey, children, testID }) => {
  const reduced = useReducedMotion();
  const o = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const y = useSharedValue(SCREEN_INSTANT || reduced ? 0 : 5);

  useEffect(() => {
    if (SCREEN_INSTANT) {
      o.value = 1;
      y.value = 0;
      return;
    }
    cancelAnimation(o);
    cancelAnimation(y);
    o.value = 0;
    o.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
    if (reduced) {
      y.value = 0;
    } else {
      y.value = 5;
      y.value = withTiming(0, { duration: MS.feedback, easing: EASE.ui });
    }
    return () => {
      cancelAnimation(o);
      cancelAnimation(y);
    };
  }, [revealKey, reduced, o, y]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: o.value,
    transform: [{ translateY: y.value }],
  }));

  return (
    <Animated.View testID={testID} style={[st.dropdownWrap, animStyle]}>
      {children}
    </Animated.View>
  );
};

export interface MatchSourceDropdownProps {
  sourceRef?: string;
  label: string;
  rawLabel?: string;
  /** Value pill displayed as the card badge (e.g. "+4", "×1.2") */
  badge?: string;
  /** Plain-English summary of what this item did on this match */
  resultText?: string;
  /** Scope header on `DamageSourceExplainer` ("THIS MATCH" | "NEXT MATCH" | "THIS MOVE") */
  scopeLabel?: string;
  context: MatchBreakdownContext;
}

/**
 * Shared inline source detail card: renders canonical `WeaponExplainer` for
 * weapons and `DamageSourceExplainer` for all non-weapon mechanics, passives,
 * skills, evolutions, and upgrades.
 */
export const MatchSourceDropdown: React.FC<MatchSourceDropdownProps> = ({
  sourceRef,
  label,
  rawLabel,
  badge,
  resultText,
  scopeLabel = 'THIS MATCH',
  context,
}) => {
  const heldIds = useMemo(() => context.heldWeapons.map(w => w.id), [context.heldWeapons]);
  const meta = useMemo(
    () => resolveBreakdownSource({ sourceRef, label, rawLabel }, heldIds),
    [sourceRef, label, rawLabel, heldIds]
  );

  const weapon = useMemo(() => {
    if (meta.kind !== 'weapon' || !meta.weaponId) return undefined;
    return (
      context.heldWeapons.find(w => w.id === meta.weaponId) ??
      getArmoryWeapon(meta.weaponId, context.weaponBuilds)
    );
  }, [meta, context.heldWeapons, context.weaponBuilds]);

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
        liveEvolution={
          context.mode === 'live'
            ? (context.liveEvolutionsByWeapon?.get(weapon.id) ?? null)
            : undefined
        }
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

  return (
    <DamageSourceExplainer
      key={meta.id}
      sourceId={meta.id}
      name={meta.name}
      kind={meta.kind}
      icon={meta.icon}
      badge={badge}
      scopeLabel={scopeLabel}
      result={resultText ? { text: resultText } : undefined}
      defaultOpen={false}
    />
  );
};

export interface MatchBreakdownRowListProps {
  items: readonly BreakdownRowItem[];
  context: MatchBreakdownContext;
  /** Scope header on `DamageSourceExplainer` ("THIS MATCH" | "NEXT MATCH") */
  scopeLabel?: string;
  /** TestID prefix for rows (`${rowTestIdPrefix}-${idx}`) and dropdowns (`${rowTestIdPrefix}-detail-${idx}`) */
  rowTestIdPrefix?: string;
}

/**
 * Clean Balatro pill-chip list where every item taps open into its canonical
 * end-results `WeaponExplainer` / `DamageSourceExplainer` dropdown.
 */
export const MatchBreakdownRowList: React.FC<MatchBreakdownRowListProps> = ({
  items,
  context,
  scopeLabel = 'THIS MATCH',
  rowTestIdPrefix = 'match-breakdown-row',
}) => {
  const textScale = useTextScale();
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    setOpenKey(null);
  }, [context.scopeKey]);

  return (
    <View style={st.rowsList}>
      {items.map((item, idx) => {
        const isOpen = openKey === item.key;
        const chipStyle =
          item.kind === 'base'
            ? st.scoreChipBase
            : item.kind === 'mult'
              ? st.scoreChipMult
              : st.scoreChipBonus;

        return (
          <View key={item.key} style={st.rowBlock}>
            <TouchableOpacity
              testID={`${rowTestIdPrefix}-${idx}`}
              activeOpacity={0.78}
              onPress={() => {
                sfx('click');
                setOpenKey(cur => (cur === item.key ? null : item.key));
              }}
              style={[st.scoreRow, isOpen && st.scoreRowOpen]}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={`${item.label} ${item.value}${item.note ? `, ${item.note}` : ''}. Tap for details.`}
            >
              <View style={[st.scoreChip, chipStyle]}>
                <Text style={st.scoreChipText} numberOfLines={1}>
                  {item.value}
                </Text>
              </View>
              <View style={st.rowTextCol}>
                <Text
                  style={[st.scoreLabel, { fontSize: scaleText(13, textScale) }]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
                {!!item.note && (
                  <Text
                    style={[st.scoreNote, { fontSize: scaleText(11.5, textScale) }]}
                    numberOfLines={2}
                  >
                    {item.note}
                  </Text>
                )}
              </View>
              <View style={[st.caretPill, isOpen && st.caretPillOpen]}>
                <Text style={[st.caretText, isOpen && st.caretTextOpen]}>
                  {isOpen ? '▲' : '▼'}
                </Text>
              </View>
            </TouchableOpacity>

            {isOpen && (
              <DropdownReveal
                revealKey={`${context.scopeKey ?? 'cur'}-${item.key}`}
                testID={`${rowTestIdPrefix}-detail-${idx}`}
              >
                <MatchSourceDropdown
                  sourceRef={item.sourceRef}
                  label={item.label}
                  rawLabel={item.rawLabel}
                  badge={item.value}
                  resultText={item.explain}
                  scopeLabel={scopeLabel}
                  context={context}
                />
              </DropdownReveal>
            )}
          </View>
        );
      })}
    </View>
  );
};

export interface MatchEquationBarProps {
  base: number;
  mult: number;
  bonus?: number;
  total: number;
  testID?: string;
}

/** High-level Balatro equation summary strip: `[Base] × [Mult] (+ [Bonus]) = Total damage`. */
export const MatchEquationBar: React.FC<MatchEquationBarProps> = ({
  base,
  mult,
  bonus = 0,
  total,
  testID,
}) => (
  <View style={st.eqBar} testID={testID}>
    <View style={[st.eqPill, st.scoreChipBase]}>
      <Text style={st.eqPillText}>{fmtN(base)}</Text>
    </View>
    <Text style={st.eqOp}>×</Text>
    <View style={[st.eqPill, st.scoreChipMult]}>
      <Text style={st.eqPillText}>{fmtN(mult)}×</Text>
    </View>
    {bonus > 0 && (
      <>
        <Text style={st.eqOp}>+</Text>
        <View style={[st.eqPill, st.scoreChipBonus]}>
          <Text style={st.eqPillText}>+{fmtN(bonus)}</Text>
        </View>
      </>
    )}
    <Text style={st.eqOp}>=</Text>
    <Text style={st.eqTotal}>{fmtN(total)} dmg</Text>
  </View>
);

export interface MatchBreakdownReceiptProps {
  /** Section title above the receipt (e.g. "LAST SET RECEIPT" or "HOW THE SET HIT") */
  title: string;
  /** The scored Set ignition data (live `run.lastSetIgnition` or `ignitionFromLogEntry(entry)`) */
  ignition: SetIgnition;
  /** Optional 3 matched cards from this Set (clickable for per-card score breakdown) */
  cards?: readonly FightLogCard[];
  /** Use slightly tighter miniature cards inside narrow modals (HudInspector) */
  compactCards?: boolean;
  /** Hide the 3-card strip when caller renders cards separately */
  hideCards?: boolean;
  /** Shared build/weapon/evolution lookup context for rich dropdowns */
  context: MatchBreakdownContext;
  /** TestID prefix for matched cards (`${cardTestIdPrefix}-${i}`, `${cardTestIdPrefix}-detail-${i}`) */
  cardTestIdPrefix?: string;
  /** TestID prefix for breakdown rows (`${rowTestIdPrefix}-${i}`, `${rowTestIdPrefix}-detail-${i}`) */
  rowTestIdPrefix?: string;
  testID?: string;
}

const stepToRow = (step: TallyStep): BreakdownRowItem => ({
  key: step.key,
  label: step.label,
  rawLabel: step.rawLabel,
  value: step.value,
  kind: step.kind,
  note: step.note,
  sourceRef: step.sourceRef,
  explain: step.explain,
});

const MatchBreakdownReceipt: React.FC<MatchBreakdownReceiptProps> = ({
  title,
  ignition,
  cards,
  compactCards = false,
  hideCards = false,
  context,
  cardTestIdPrefix = 'match-card',
  rowTestIdPrefix = 'match-row',
  testID,
}) => {
  const [openCard, setOpenCard] = useState<number | null>(null);
  const breakdown = useMemo(() => buildBalatroBreakdown(ignition), [ignition]);
  const rows = useMemo(() => breakdown.steps.map(stepToRow), [breakdown]);

  useEffect(() => {
    setOpenCard(null);
  }, [context.scopeKey, ignition.id]);

  const showCards = !hideCards && Boolean(cards && cards.length > 0);

  return (
    <View style={st.receiptHost} testID={testID}>
      <WashiTape variant="cream" angle={-2} width={48} height={12} style={st.receiptTape} />
      <PaperSurface
        tone="cream"
        stitched
        stitchInset={4}
        radius={RADIUS.module}
        elevation="sm"
        borderColor={PAPER.kraftDark}
        contentStyle={st.root}
      >
        {showCards && cards && (
          <View style={st.cardsWrap}>
            <View style={st.cardsRow}>
              {cards.map((c, i) => {
                const cardPts = loggedCardPoints(c);
                const isCardOpen = openCard === i;
                return (
                  <TouchableOpacity
                    key={i}
                    testID={`${cardTestIdPrefix}-${i}`}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isCardOpen }}
                    onPress={() => {
                      sfx('click');
                      setOpenCard(isCardOpen ? null : i);
                    }}
                    style={[st.cardPick, isCardOpen && st.cardPickActive]}
                  >
                    <View style={[st.cardSlot, compactCards && st.cardSlotCompact]}>
                      <Card card={toCard(c, i)} onClick={() => {}} disabled isPaused />
                    </View>
                    <Text style={[st.cardDmg, cardPts > 2 && st.cardDmgHot]} numberOfLines={1}>
                      {cardPts} dmg
                    </Text>
                    {c.tags.length > 0 && (
                      <View style={st.cardTagsWrap}>
                        {c.tags.slice(0, 2).map(tag => (
                          <View key={tag} style={st.cardTagPill}>
                            <Text style={st.cardTag} numberOfLines={1}>
                              {tag}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={st.cardTapHint}>
              {openCard !== null
                ? 'Tap card again to hide details'
                : 'Tap any card to see why it scored that damage'}
            </Text>
            {openCard !== null && cards[openCard] && (() => {
              const info = explainLogCard(cards[openCard]);
              return (
                <DropdownReveal
                  revealKey={`${context.scopeKey ?? ignition.id}-card-${openCard}`}
                  testID={`${cardTestIdPrefix}-detail-${openCard}`}
                >
                  <View style={st.cardExplainBox}>
                    <Text style={st.cardExplainTitle}>
                      {info.title} · {info.points} damage
                    </Text>
                    <Text style={st.cardExplainText}>{info.summary}</Text>
                    {info.notes.map((n, ni) => (
                      <Text key={ni} style={st.cardExplainBullet}>
                        • {n}
                      </Text>
                    ))}
                  </View>
                </DropdownReveal>
              );
            })()}
            <View style={st.ledgerDivider} />
          </View>
        )}

        <View style={st.headRow}>
          <PaperRibbon
            label={title}
            tone="cream"
            size="xs"
            notches="right"
            stitched
            style={st.titleRibbon}
            textStyle={st.sectionTitle}
          />
          <Text style={st.tapHint} numberOfLines={1}>
            tap any item for details
          </Text>
        </View>

        <MatchEquationBar
          base={breakdown.finalBase}
          mult={breakdown.finalMult}
          bonus={breakdown.finalBonus}
          total={breakdown.finalTotal}
          testID={testID ? `${testID}-equation` : undefined}
        />

        <MatchBreakdownRowList
          items={rows}
          context={context}
          scopeLabel="THIS MATCH"
          rowTestIdPrefix={rowTestIdPrefix}
        />
      </PaperSurface>
    </View>
  );
};

const st = StyleSheet.create({
  receiptHost: {
    position: 'relative',
    marginTop: 5,
    alignSelf: 'stretch',
  },
  receiptTape: {
    position: 'absolute',
    top: -6,
    alignSelf: 'center',
    zIndex: 10,
  },
  root: {
    padding: 10,
    gap: 8,
  },
  cardsWrap: { gap: 5 },
  cardsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardPick: {
    flex: 1,
    maxWidth: 108,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
    padding: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  cardPickActive: {
    borderColor: PAPER.kraftRim,
    backgroundColor: TONE.selected,
  },
  cardSlot: { width: 56, height: 75 },
  cardSlotCompact: { width: 50, height: 66 },
  cardDmg: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  cardDmgHot: { color: PAPER.teal },
  cardTagsWrap: {
    alignItems: 'center',
    gap: 2,
    width: '100%',
  },
  cardTagPill: {
    backgroundColor: TONE.coinPale,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: PAPER.goldDark,
    maxWidth: '100%',
  },
  cardTag: {
    fontFamily: BODY_FONT,
    fontSize: 9,
    fontWeight: '800',
    color: INK,
    flexShrink: 1,
  },
  cardTapHint: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    color: MUTED,
    textAlign: 'center',
  },
  cardExplainBox: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftRim,
    padding: 9,
    gap: 4,
  },
  cardExplainTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  cardExplainText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 17,
    color: INK,
  },
  cardExplainBullet: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 16,
    color: PAPER.inkMuted,
  },
  ledgerDivider: {
    borderTopWidth: 1.2,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A6',
    marginTop: 4,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minWidth: 0,
  },
  titleRibbon: {
    flexShrink: 1,
    maxWidth: '64%',
  },
  sectionTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
  },
  tapHint: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: MUTED,
  },
  eqBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.creamDeep,
    borderRadius: CARD_RADIUS,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 9,
    paddingVertical: 6.5,
  },
  eqPill: {
    borderRadius: CHIP_RADIUS,
    borderWidth: 1.25,
    borderColor: PAPER.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  eqPillText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  eqOp: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.inkMuted,
  },
  eqTotal: {
    fontFamily: MONO_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  rowsList: { gap: 6 },
  rowBlock: { gap: 6 },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: CARD_RADIUS,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    paddingHorizontal: 8,
    paddingVertical: 6.5,
    minWidth: 0,
    ...PAPER_SHADOW.sm,
  },
  scoreRowOpen: {
    backgroundColor: TONE.selected,
    borderColor: PAPER.kraftRim,
  },
  scoreChip: {
    minWidth: 46,
    maxWidth: 82,
    borderRadius: CHIP_RADIUS,
    borderWidth: 1.25,
    borderColor: PAPER.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
    flexShrink: 0,
  },
  scoreChipBase: { backgroundColor: PAPER.teal },
  scoreChipMult: { backgroundColor: '#7C3AED' },
  scoreChipBonus: { backgroundColor: '#C24E1A' },
  scoreChipText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  scoreLabel: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: INK,
  },
  scoreNote: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
  caretPill: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: PAPER.creamMuted,
    borderWidth: 1,
    borderColor: '#D4C3A8',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  caretPillOpen: {
    backgroundColor: PAPER.walnut,
    borderColor: PAPER.ink,
  },
  caretText: {
    fontSize: 9,
    fontWeight: '900',
    color: INK,
    opacity: 0.78,
  },
  caretTextOpen: {
    color: PAPER.cream,
    opacity: 1,
  },
  dropdownWrap: {
    paddingLeft: 4,
  },
});

export default MatchBreakdownReceipt;
