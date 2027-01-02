/**
 * Your Build, in three pages. It is the one button beside Fight, so everything you may want to look up is in here:
 *
 *  Build:   the hero, the weapons (3, 6 or 9 places), the items, your numbers, and what feeds what.
 *  Deck:    how many cards of each kind (`LabDeckTab.tsx`), then every card, the most changed first (`LabDeckCards.tsx`).
 *  Damage:  the shared damage story, then every Match you made: its cards, its sum, and each thing that added to it.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import Card from '@/components/Card';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import BattleDamageStory from '@/components/damageStory/BattleDamageStory';
import { AnimatedDisclosure, INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import type { AttributeName, Card as CardType } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getBigBrainHudPips } from './bigBrainEngine';
import { getLabFighterPassive, LAB_CRIMSON_DARE_MAP, LAB_RARITIES, LAB_RELIC_MAP } from './catalog';
import { buildLabFloorDamageStory } from './damageStory';
import * as engineMod from './engine';
import {
  formatLabStatValue,
  getLabWeaponEvoBranch,
  getLabWeaponLevel,
  getUnderstudyTargets,
  getVisibleLabAttributes,
  hasNonBlastStickyPayoff,
  isLabStatOverflow,
  isRelicBlockedByPureOptics,
  maxLabWeaponsFor,
  normalizeWeaponSlots,
  PURE_OPTICS_BLOCKED_WEAPONS,
  relicCount,
  summarizeLabBuild,
  understudyStatus,
  type LabFightRuntimeState,
  type LabRunRuntimeState,
} from './engine';
import { labHeroBullets } from './itemBullets';
import { gainWords } from './growth';
import { LabBullets, labSourceCopy, labWordInfo } from './LabBullets';
import { dealtBy } from './credit';
import { TRAIT_NAME } from './setCheck';
import { tellChain, whoIs } from './story';
import { atLv, getPureOpticsPartialPauseLabel, WEAPON_UPGRADES } from './weaponUpgrades';
import type { ChangedDeckCard } from './deckChanges';
import { LabDeckReading } from './LabDeckCards';
import { LabDeckTab } from './LabDeckTab';
import {
  LabEffectGlyphs,
  LabItemArt,
  LabItemCard,
  LabSentence,
  labItemInfo,
  labWeaponSlotInfo,
  type LabItemKind,
} from './LabItemCard';
import { cardTabs, LabCardTab } from './LabCardTab';
import { explainHero, explainRelic, explainSlot, useItemExplain, type ExplainedItem } from './LabItemExplain';
import type { ChainStep, LabAttrId, LabAttrMeta, LabBullets as Bullets, LabFightState, LabMatchRecord, LabRunState, LabWeaponSlot } from './types';

const understudyCopiedSlotIndicesSafe = (run: LabRunState, slots: readonly LabWeaponSlot[]): Set<number> => {
  const fn = (engineMod as { understudyCopiedSlotIndices?: (r: LabRunState) => Set<number> }).understudyCopiedSlotIndices;
  if (typeof fn === 'function') return fn(run);
  const targets = new Set(getUnderstudyTargets(run));
  const out = new Set<number>();
  slots.forEach((sl, idx) => {
    if (targets.has(sl.id)) out.add(idx);
  });
  return out;
};

const understudyStatusSafe = (run: LabRunState, slotIdx: number): ReturnType<typeof understudyStatus> =>
  (understudyStatus as (r: LabRunState, idx?: number) => ReturnType<typeof understudyStatus>)(run, slotIdx);

const tellChainSafe = (steps: readonly ChainStep[], run: LabRunState): ChainStep[] =>
  (tellChain as (s: readonly ChainStep[], r?: LabRunState) => ChainStep[])(steps, run);

const isRelicFullyPausedByPureOpticsSafe = (run: LabRunState, id: string): boolean => {
  const fn = (engineMod as { isRelicFullyPausedByPureOptics?: (r: LabRunState, relicId: string) => boolean })
    .isRelicFullyPausedByPureOptics;
  if (typeof fn === 'function') return fn(run, id);
  if (relicCount(run, 'pure-optics-rig') <= 0) return false;
  if (getPureOpticsPartialPauseLabel(run, 'relic', id) !== null) return false;
  const def = LAB_RELIC_MAP.get(id);
  if (!def) return false;
  return isRelicBlockedByPureOptics(def) || (id === 'tar-detonator' && !hasNonBlastStickyPayoff(run));
};

const buildLabFloorDamageStorySafe = (
  run: LabRunState,
  history: readonly LabMatchRecord[],
  floor?: number | null,
  foe?: string | null,
  sourceDamage?: Record<string, number>
) =>
  (
    buildLabFloorDamageStory as (
      r: LabRunState,
      h: readonly LabMatchRecord[],
      fl?: number | null,
      en?: string | null,
      sd?: Record<string, number>
    ) => ReturnType<typeof buildLabFloorDamageStory>
  )(run, history, floor, foe, sourceDamage);

export type LabDrawerTab = 'build' | 'deck' | 'breakdown';

export interface LabBuildDrawerProps {
  /** In a party's fight the clock does not wait for anybody who reads. */
  clockRuns?: boolean;
  visible: boolean;
  initialTab: LabDrawerTab;
  run: LabRunState;
  fight: LabFightState | null;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  onClose: () => void;
}

const TABS = [
  { id: 'build', label: 'Build', icon: 'briefcase' },
  { id: 'deck', label: 'Deck', icon: 'shapes-trio' },
  { id: 'breakdown', label: 'Damage', icon: 'target' },
] as const;

/** What an item did on the floor being shown. */
interface Did { damage: number; coins: number; times: number }

const Heading: React.FC<{ text: string; note?: string }> = ({ text, note }) => {
  const textScale = useTextScale();
  return (
    <View style={s.heading}>
      <Text style={[s.headingText, { fontSize: scaleText(16, textScale) }]} accessibilityRole="header">{text}</Text>
      {note ? <Text style={[s.headingNote, { fontSize: scaleText(13, textScale) }]}>{note}</Text> : null}
    </View>
  );
};

/** "55 damage · 4 coins": small, and only when there is something to say. */
const DidLine: React.FC<{ did: Did; when: string }> = ({ did, when }) => {
  const textScale = useTextScale();
  const size = { fontSize: scaleText(12.5, textScale) };
  if (did.damage <= 0 && did.coins <= 0 && did.times <= 0) return null;
  const part = (icon: CraftIconName, text: string) => (
    <View key={text} style={s.didPart}><CraftIcon name={icon} size={16} /><Text style={[s.didText, size]}>{text}</Text></View>
  );
  return (
    <View style={s.did}>
      <Text style={[s.didWhen, size]}>{when}</Text>
      {did.damage > 0 && part('fist', `${Math.round(did.damage).toLocaleString('en-US')} damage`)}
      {did.coins > 0 && part('coin', `${did.coins} ${did.coins === 1 ? 'coin' : 'coins'}`)}
      {did.damage <= 0 && did.coins <= 0 && part('sparkles', `helped ${did.times} ${did.times === 1 ? 'time' : 'times'}`)}
    </View>
  );
};

/** One of your numbers. Tap it to read what the word means. */
const StatChip: React.FC<{ attr: LabAttrMeta; value: string; hot: boolean; on: boolean; onPress: () => void }> = ({ attr, value, hot, on, onPress }) => {
  const textScale = useTextScale();
  const label = labWordInfo(attr.id).label;
  return (
    <TactilePressable testID={`lab-build-stat-${attr.id}`} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 3, bottom: 3 }}
      style={[s.stat, { backgroundColor: attr.bg }, hot && s.statHot, on && s.statOn]} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${label} ${value}. What it means`}>
      <Icon name={attr.icon} size={17} color={attr.color} noShadow />
      <Text style={[s.statLabel, { fontSize: scaleText(12.5, textScale) }]}>{label}</Text>
      <Text style={[s.statValue, { fontSize: scaleText(14, textScale) }]}>{value}</Text>
    </TactilePressable>
  );
};

/** What this card brought to its Match besides its shape. */
const cardExtras = (card: CardType, slotPower: number): string | null => {
  const power = slotPower + (card.bonusPoints ?? 0);
  const parts = [
    power > 0 ? `+${power} power` : null,
    (card.bonusMoney ?? 0) > 0 ? `+${card.bonusMoney} coins` : null,
    card.holo ? 'Holo +15%' : null,
  ].filter(Boolean);
  return parts.length ? parts.join('\n') : null;
};

/** What a step gave, as short as it goes. */
const stepGain = (step: ChainStep): { text: string; color: string } => {
  const crit = step.isSuperCrit ? 'SUPER CRIT ' : step.isCrit ? 'CRIT ' : '';
  if (step.kind === 'boost') return { text: step.say ?? step.badge, color: step.bad ? '#B42318' : INK };
  if (step.damageDelta > 0) return { text: `${crit}+${step.damageDelta.toLocaleString('en-US')}`, color: crit ? '#9A3412' : INK };
  if (step.coinsDelta > 0) return { text: `+${step.coinsDelta}¢`, color: '#7A4B06' };
  if (step.gains?.length) return { text: gainWords(step.gains[0]), color: '#15703A' };
  return { text: '✓', color: '#15703A' };
};

/** The rule behind a step, in the item's own bullets. */
const stepRule = (step: ChainStep, run: LabRunState): Bullets | string => {
  const [kind, id] = [step.sourceRef.slice(0, step.sourceRef.indexOf(':')), step.sourceRef.slice(step.sourceRef.indexOf(':') + 1)];
  if (kind === 'weapon') {
    const branch = getLabWeaponEvoBranch(run, id) ?? 'A';
    const lv = getLabWeaponLevel(run, id);
    return labItemInfo('weapon', id, run.evolvedWeapons.includes(id), branch, lv)?.bullets ?? step.causeText;
  }
  if (kind === 'relic') return labItemInfo('relic', id, false)?.bullets ?? step.causeText;
  if (kind === 'fighter') return labHeroBullets(run.fighter);
  return whoIs(step.sourceRef)?.does ?? (step.sourceRef === 'board' ? 'A Match deals 12 damage before anything is added' : step.causeText);
};

const StepRule: React.FC<{ rule: Bullets | string }> = ({ rule }) => (typeof rule === 'string' ? <LabSentence text={rule} size={13.5} /> : <LabBullets bullets={rule} size={13.5} />);

const superCritMultOfSafe = (critPct: number, critMult: number): number => {
  const fn = (engineMod as { superCritMultOf?: (pct: number, mult: number) => number }).superCritMultOf;
  if (typeof fn === 'function') return fn(critPct, critMult);
  return critMult * (1.5 + Math.max(0, critPct - 200) / 200);
};

const formatBuildCritValue = (st: { critPct: number; critMult: number }): string => {
  const fmtX = (m: number) => `×${Math.round(m * 100) / 100}`;
  if (st.critPct > 100) return `${st.critPct}% ${fmtX(superCritMultOfSafe(st.critPct, st.critMult))}!`;
  if (st.critMult > 2.01) return `${st.critPct}% ${fmtX(st.critMult)}`;
  return `${st.critPct}%`;
};

const BuildTab: React.FC<{
  run: LabRunState;
  fight: LabFightState | null;
  didOf: (ref: string) => Did;
  when: string;
  onReorderWeapon?: (from: number, to: number) => void;
  onExplain: (item: ExplainedItem) => void;
}> = ({ run, fight, didOf, when, onReorderWeapon, onExplain }) => {
  const textScale = useTextScale();
  const slots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const maxWeapons = maxLabWeaponsFor(run);
  const [open, setOpen] = useState<string | null>(() => (slots[0] ? `slot:${slots[0].uid}` : null));
  const [more, setMore] = useState(false);
  const [word, setWord] = useState<LabAttrId | null>(null);
  const summary = useMemo(() => summarizeLabBuild(run, fight), [run, fight]);
  const attrs = useMemo(() => getVisibleLabAttributes(run, fight, summary.stats, null), [run, fight, summary.stats]);
  const gift = getLabFighterPassive(run.fighter);
  const copiedSlotIndices = useMemo(() => understudyCopiedSlotIndicesSafe(run, slots), [run, slots]);
  const hasIronBamboo = relicCount(run, 'iron-bamboo') > 0;
  const dareRt = (fight as LabFightRuntimeState | null)?.dareRuntime ?? (run as LabRunRuntimeState).dareRuntime;
  const glassVowActiveThisFloor = Boolean(dareRt?.glassVowActiveThisFloor);
  const activeDares = useMemo(
    () => (run.activeDares ?? []).map(id => LAB_CRIMSON_DARE_MAP.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [run.activeDares]
  );
  const fmtMult = (m: number) => `×${Math.round(m * 100) / 100}`;
  const echoDamageMult = useMemo(() => {
    const engineEcho = (summary.stats as typeof summary.stats & { echoDamageMult?: number }).echoDamageMult;
    if (typeof engineEcho === 'number') return engineEcho;
    const highTideCount = relicCount(run, 'high-tide');
    const hasUnpaidBowlingBall = slots.some(
      sl => sl.id === 'bowling-ball' && !sl.evolvedBranch && !run.evolvedWeapons.includes('bowling-ball')
    );
    const echoPenalty =
      (hasUnpaidBowlingBall ? 0.5 : 1) *
      Math.pow(0.5, relicCount(run, 'mark-dominion') + relicCount(run, 'kinetic-coil'));
    const echoCards =
      highTideCount +
      run.weapons.filter(id => id === 'echo-stone').length +
      run.relics.filter(id =>
        [
          'echo-mint',
          'crit-echo',
          'mirror-echo',
          'chain-reaction',
          'smelters-echo',
          'golden-catalyst',
          'aegis-nova',
          'immortal-bloom',
          'union-mirage-chorus',
          'union-accordion-grid',
          'union-sonic-boom',
        ].includes(id)
      ).length;
    return (1 + highTideCount * 0.2 * Math.max(1, echoCards)) * echoPenalty;
  }, [summary, slots, run]);
  const pureOpticsLocked = Boolean(summary.stats.pureOpticsLocked || relicCount(run, 'pure-optics-rig') > 0);
  const heroPausedByPureOptics = pureOpticsLocked && run.fighter === 'Ember Tiger';
  const isWeaponPaused = (id: string): boolean => pureOpticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(id);
  /** The words of a half-paused item's pill (`null` when nothing of it rests). */
  const weaponPartialPause = (id: string, branch: 'A' | 'B' | null): string | null =>
    pureOpticsLocked && !PURE_OPTICS_BLOCKED_WEAPONS.has(id)
      ? getPureOpticsPartialPauseLabel(run, 'weapon', id, branch)
      : null;
  const smeltersEchoBanked = Math.round(run.attrs.smeltersEchoPct ?? 0);
  const relicPartialPause = (id: string): string | null =>
    pureOpticsLocked ? getPureOpticsPartialPauseLabel(run, 'relic', id) : null;
  const isRelicPaused = (id: string): boolean =>
    pureOpticsLocked && isRelicFullyPausedByPureOpticsSafe(run, id);
  const laneMultPills = useMemo(() => {
    const out: { id: string; label: string; value: string; tone: 'good' | 'tradeoff' }[] = [];
    const check = (id: string, label: string, mult: number) => {
      if (mult > 1.01) out.push({ id, label, value: fmtMult(mult), tone: 'good' });
      else if (mult < 0.99) out.push({ id, label, value: fmtMult(mult), tone: 'tradeoff' });
    };
    if (!pureOpticsLocked) {
      check('blast-mult', 'Blast damage', summary.stats.blastDamageMult);
      check('fire-mult', 'Fire damage', summary.stats.fireDamageMult);
    }
    check('laser-mult', 'Laser damage', summary.stats.laserDamageMult);
    check('bounce-mult', 'Bounce damage', summary.stats.bounceDamageMult);
    check('echo-mult', 'Echo damage', echoDamageMult);
    return out;
  }, [pureOpticsLocked, summary.stats.blastDamageMult, summary.stats.fireDamageMult, summary.stats.laserDamageMult, summary.stats.bounceDamageMult, echoDamageMult]);
  const displayModifiers = useMemo(() => {
    const normalized = summary.modifiers
      .filter(m => !pureOpticsLocked || (m.id !== 'blast-mult' && m.id !== 'blast-dn' && m.id !== 'fire-mult' && m.id !== 'fire-dn'))
      .map(m => (m.id === 'gold-spawn' ? { ...m, label: 'Coin card chance' } : m));
    const existingIds = new Set(normalized.map(m => m.id));
    const extra: typeof summary.modifiers = [];
    const addLane = (goodId: string, badId: string, label: string, mult: number) => {
      if (existingIds.has(goodId) || existingIds.has(badId)) return;
      if (mult > 1.01) extra.push({ id: goodId, label, value: fmtMult(mult), tone: 'good' });
      else if (mult < 0.99) extra.push({ id: badId, label, value: fmtMult(mult), tone: 'tradeoff' });
    };
    if (!pureOpticsLocked) {
      addLane('blast-mult', 'blast-dn', 'Blast damage', summary.stats.blastDamageMult);
      addLane('fire-mult', 'fire-dn', 'Fire damage', summary.stats.fireDamageMult);
    }
    addLane('bounce-mult', 'bounce-dn', 'Bounce damage', summary.stats.bounceDamageMult);
    addLane('echo-mult', 'echo-dn', 'Echo damage', echoDamageMult);
    const hasCoinConverter =
      relicCount(run, 'powder-purse') > 0 ||
      relicCount(run, 'coin-beam') > 0 ||
      relicCount(run, 'gilded-ember') > 0 ||
      relicCount(run, 'golden-catalyst') > 0;
    if (hasCoinConverter && !existingIds.has('coins-earned-climb')) {
      extra.push({
        id: 'coins-earned-climb',
        label: 'Coins earned all climb',
        value: `${Math.floor(summary.stats.totalCoinsEarned)}¢`,
        tone: 'good',
      });
    }
    const bingoCopies = relicCount(run, 'bingo-card');
    if (bingoCopies > 0 && !existingIds.has('bingo-next-dmg')) {
      const bingosDone = fight?.bingoCount ?? run.attrs.bingoCount ?? 0;
      const nextBingoDmg = (30 + 10 * bingosDone) * bingoCopies;
      extra.push({
        id: 'bingo-next-dmg',
        label: 'Next Bingo line damage',
        value: `+${nextBingoDmg}`,
        tone: 'good',
      });
    }
    const avalancheBonus = Math.round(run.attrs.bonusBaseDmg ?? 0);
    if (relicCount(run, 'union-avalanche-peak') > 0 && avalancheBonus > 0 && !existingIds.has('avalanche-peak-dmg')) {
      extra.push({
        id: 'avalanche-peak-dmg',
        label: 'Avalanche Peak',
        value: `+${avalancheBonus}`,
        tone: 'good',
      });
    }
    return [...normalized, ...extra];
  }, [summary, run, fight, echoDamageMult, pureOpticsLocked]);
  const canReorder = Boolean(onReorderWeapon) && slots.length >= 2;
  const odds = run.phase === 'shop' ? run.shop?.rarityOdds : undefined;

  // Dynamic belt cell width: Panda 3-slot (33.3%), Default 6-slot (16.66%), Raccoon 9-slot (5+4 -> 20%)
  const weaponCellStyle = maxWeapons <= 3 ? s.cell3 : maxWeapons > 6 ? s.cell5 : s.cell;

  const seenWeaponIds = new Set<string>();
  const weaponPicture = (slot: LabWeaponSlot, idx: number) => {
    const resolved = labWeaponSlotInfo(run, slot);
    if (!resolved) return null;
    const { item, evolved, branch, level } = resolved;
    const ref = `slot:${slot.uid}`;
    const on = open === ref;
    const firstOfId = !seenWeaponIds.has(slot.id);
    seenWeaponIds.add(slot.id);
    const tid = firstOfId ? `lab-build-weapon-${slot.id}` : `lab-build-weapon-${slot.id}-${idx}`;
    const bambooDoubled = hasIronBamboo && idx < 2;
    const slotUnderstudy = slot.id === 'understudy' ? understudyStatusSafe(run, idx) : null;
    const understudyWarn = Boolean(slotUnderstudy?.warn);
    const pausedByOptics = isWeaponPaused(slot.id);
    const partialOptics = weaponPartialPause(slot.id, branch ?? null);
    return (
      <View key={slot.uid} style={weaponCellStyle}>
        <TactilePressable
          testID={tid}
          translateY={BTN_PRESS.smallTranslateY}
          onPress={() => { sfx('click'); setOpen(on ? null : ref); }}
          style={[s.pic, on && s.picOn, copiedSlotIndices.has(idx) && s.picCopied, pausedByOptics && s.picPaused]}
          accessibilityRole="button"
          accessibilityState={{ expanded: on }}
          accessibilityLabel={`${item.name}, level ${level}${evolved ? `, evolved branch ${branch ?? 'A'}` : ''}${pausedByOptics ? ', paused by Pure Optics Rig' : partialOptics ? `, ${partialOptics.replace(' · ', ' by ')}` : ''}${slotUnderstudy ? `, ${slotUnderstudy.text}` : ''}${bambooDoubled ? ', doubled by Iron Bamboo' : ''}`}
        >
          <LabItemArt item={item} size={46} evolved={evolved} />
          {understudyWarn ? (
            <View testID={`lab-build-understudy-warn-${idx}`} style={s.understudyWarnBadge}>
              <Text style={[s.countText, { fontSize: scaleText(10, textScale) }]}>!</Text>
            </View>
          ) : bambooDoubled ? (
            <View testID={`lab-build-bamboo-${idx}`} style={s.bambooBadge}>
              <Text style={[s.countText, { fontSize: scaleText(10, textScale) }]}>×2</Text>
            </View>
          ) : null}
          {level > 1 && (
            <View style={[s.count, s.lvTag, level >= 5 && s.lvTagMax]}>
              <Text style={[s.countText, { fontSize: scaleText(10.5, textScale) }]}>L{level}</Text>
            </View>
          )}
          {branch && (
            <View
              testID={firstOfId ? `lab-build-weapon-branch-${slot.id}` : `lab-build-weapon-branch-${slot.id}-${idx}`}
              style={[s.branchCorner, branch === 'B' ? s.branchB : s.branchA]}
            >
              <Text style={[s.countText, { fontSize: scaleText(10.5, textScale) }]}>{branch}</Text>
            </View>
          )}
        </TactilePressable>
      </View>
    );
  };

  const relicPicture = (id: string, count: number) => {
    const item = labItemInfo('relic', id, false);
    if (!item) return null;
    const ref = `relic:${id}`;
    const on = open === ref;
    const pausedByOptics = isRelicPaused(id);
    const partialOptics = relicPartialPause(id);
    return (
      <View key={ref} style={s.cell}>
        <TactilePressable testID={`lab-build-relic-${id}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setOpen(on ? null : ref); }}
          style={[s.pic, on && s.picOn, pausedByOptics && s.picPaused]} accessibilityRole="button" accessibilityState={{ expanded: on }}
          accessibilityLabel={`${item.name}${count > 1 ? `, ${count} of them` : ''}${pausedByOptics ? ', paused by Pure Optics Rig' : partialOptics ? `, ${partialOptics.replace(' · ', ' by ')}` : ''}`}>
          <LabItemArt item={item} size={46} />
          {count > 1 && <View style={s.count}><Text style={[s.countText, { fontSize: scaleText(12, textScale) }]}>×{count}</Text></View>}
        </TactilePressable>
      </View>
    );
  };

  const withInfo = (about: ExplainedItem | undefined, card: React.ReactNode, testID = 'lab-build-why') => (
    <View style={cardTabs.row}>
      <View style={cardTabs.card}>{card}</View>
      {about && (
        <View style={cardTabs.column}>
          <LabCardTab testID={testID} icon="why" word="Info" tone="why" onPress={() => onExplain(about)} accessibilityLabel={`How ${about.item.name} works`} />
        </View>
      )}
    </View>
  );

  const readingWeapon = () => {
    if (!open?.startsWith('slot:')) return null;
    const uid = open.slice(5);
    const at = slots.findIndex(sl => sl.uid === uid);
    if (at < 0) return null;
    const slot = slots[at];
    const resolved = labWeaponSlotInfo(run, slot);
    if (!resolved) return null;
    const { item, evolved, branch, level } = resolved;
    const branchLabel = branch === 'B' ? 'Branch B' : branch === 'A' ? 'Branch A' : null;
    const slotUnderstudy = slot.id === 'understudy' ? understudyStatusSafe(run, at) : null;
    const pausedByOptics = isWeaponPaused(slot.id);
    const partialOptics = weaponPartialPause(slot.id, branch ?? null);
    const snowballLiveDmg =
      slot.id === 'snowball' && (run.attrs.snowballDmg ?? 0) > 0
        ? branch === 'B'
          ? Math.round((run.attrs.snowballDmg ?? 0) * atLv(WEAPON_UPGRADES.snowball.evoBHitMult, level))
          : Math.round(run.attrs.snowballDmg ?? 0)
        : 0;
    // Horizon Monolith: every 3 Sticky cards cleared grow Match damage for the whole climb.
    const horizonCleared =
      slot.id === 'field-stone' && branch === 'B'
        ? Math.max(0, (run as LabRunRuntimeState).horizonStickyCleared ?? 0, (fight as LabFightRuntimeState | null)?.horizonStickyCleared ?? 0)
        : null;
    const runHorizonPct = (run as LabRunRuntimeState & { horizonStickyDmgPct?: number }).horizonStickyDmgPct;
    const fightHorizonPct = (fight as (LabFightRuntimeState & { horizonStickyDmgPct?: number }) | null)?.horizonStickyDmgPct;
    const horizonTrackedPct =
      runHorizonPct !== undefined || fightHorizonPct !== undefined
        ? Math.max(0, runHorizonPct ?? 0, fightHorizonPct ?? 0)
        : undefined;
    const horizonPct =
      horizonCleared !== null
        ? horizonTrackedPct !== undefined
          ? Math.round(horizonTrackedPct)
          : Math.floor(horizonCleared / 3) * atLv(WEAPON_UPGRADES['field-stone'].evoBPctPer3, level)
        : 0;
    // Joker's Deal: a Wild Match primes the next non-Wild Match.
    const jokerPrimed = slot.id === 'wild-card' && branch === 'B' && Boolean((fight as LabFightRuntimeState | null)?.wildJokerNextDouble);
    return withInfo(explainSlot(run, slot),
      <LabItemCard
        item={item}
        layout="row"
        evolved={evolved}
        level={level}
        dimmed={pausedByOptics}
        testID="lab-build-reading"
        corner={branchLabel ? (
          <View style={s.branchPill}>
            <Text style={[s.branchPillText, { fontSize: scaleText(11, textScale) }]}>{branchLabel}</Text>
          </View>
        ) : undefined}
        footer={
          <>
            {pausedByOptics && (
              <View testID={`lab-build-weapon-paused-${slot.id}`} style={s.pausedPill}>
                <Text style={[s.pausedPillText, { fontSize: scaleText(11.5, textScale) }]}>Paused · Pure Optics Rig</Text>
              </View>
            )}
            {!pausedByOptics && partialOptics && (
              <View testID={`lab-build-weapon-partial-paused-${slot.id}`} style={s.pausedPill}>
                <Text style={[s.pausedPillText, { fontSize: scaleText(11.5, textScale) }]}>{partialOptics}</Text>
              </View>
            )}
            {horizonCleared !== null && (
              <Text testID="lab-horizon-status" style={[s.copies, { fontSize: scaleText(12.5, textScale) }]}>
                {`${horizonCleared % 3}/3 Sticky cleared (+${horizonPct}% gained all climb)`}
              </Text>
            )}
            {jokerPrimed && (
              <Text testID="lab-joker-primed" style={[s.copies, { fontSize: scaleText(12.5, textScale) }]}>
                {`Ready: ×${atLv(WEAPON_UPGRADES['wild-card'].evoBNextMult, level)} on your next non-Wild Match!`}
              </Text>
            )}
            {slotUnderstudy && (
              <Text testID="lab-understudy-status" style={[s.copies, slotUnderstudy.warn && s.copiesWarn, { fontSize: scaleText(12.5, textScale) }]}>{slotUnderstudy.text}</Text>
            )}
            {snowballLiveDmg > 0 && (
              <Text testID="lab-snowball-status" style={[s.copies, { fontSize: scaleText(12.5, textScale) }]}>
                {`Grown all climb: +${snowballLiveDmg.toLocaleString('en-US')} damage`}
              </Text>
            )}
            <DidLine did={didOf(`weapon:${slot.id}`)} when={when} />
            {canReorder && (
              <View style={s.moves}>
                {([-1, 1] as const).map(step => {
                  const off = at + step < 0 || at + step >= slots.length;
                  const dir = step < 0 ? 'left' : 'right';
                  return (
                    <TactilePressable key={dir} testID={`lab-build-weapon-move-${dir}-${at}`} disabled={off} onPress={() => onReorderWeapon?.(at, at + step)}
                      style={[s.move, off && s.off]} accessibilityRole="button" accessibilityLabel={`Move ${item.name} ${dir}`}>
                      <Text style={[s.moveText, { fontSize: scaleText(13, textScale) }]}>{step < 0 ? '◀ Move left' : 'Move right ▶'}</Text>
                    </TactilePressable>
                  );
                })}
              </View>
            )}
          </>
        }
      />
    );
  };

  const readingRelic = () => {
    if (!open?.startsWith('relic:')) return null;
    const id = open.slice(6);
    if (!run.relics.includes(id)) return null;
    const item = labItemInfo('relic', id, false);
    if (!item) return null;
    const pausedByOptics = isRelicPaused(id);
    const partialOptics = relicPartialPause(id);
    const avalanchePeakDmg =
      id === 'union-avalanche-peak' ? Math.round(run.attrs.bonusBaseDmg ?? 0) : 0;
    const smeltersEcho = id === 'smelters-echo' ? smeltersEchoBanked : 0;
    return withInfo({ item },
      <LabItemCard item={item} layout="row" dimmed={pausedByOptics} testID="lab-build-reading"
        footer={
          <>
            {(pausedByOptics || partialOptics) && (
              <View testID={`lab-build-relic-paused-${id}`} style={s.pausedPill}>
                <Text style={[s.pausedPillText, { fontSize: scaleText(11.5, textScale) }]}>
                  {partialOptics ?? 'Paused · Pure Optics Rig'}
                </Text>
              </View>
            )}
            {avalanchePeakDmg > 0 && (
              <Text testID="lab-avalanche-peak-status" style={[s.copies, { fontSize: scaleText(12.5, textScale) }]}>
                {`Grown all climb: +${avalanchePeakDmg.toLocaleString('en-US')} damage`}
              </Text>
            )}
            {smeltersEcho > 0 && (
              <Text testID="lab-smelters-echo-status" style={[s.copies, { fontSize: scaleText(12.5, textScale) }]}>
                {`Grown all climb: +${smeltersEcho}% Echo`}
              </Text>
            )}
            <DidLine did={didOf(open)} when={when} />
          </>
        }
      />
    );
  };

  const boardStatText = (): string => {
    const base = `${summary.stats.boardSize} cards`;
    if (!fight?.simplifiedTrait) return base;
    const traitLabel = (TRAIT_NAME as Partial<Record<AttributeName, string>>)[fight.simplifiedTrait] ?? fight.simplifiedTrait;
    const left = fight.clarityMatchesLeft ?? 0;
    return left > 0 ? `${base} · ${traitLabel} off (${left})` : `${base} · ${traitLabel} off`;
  };

  const stats = (when_: 'run' | 'wave') => attrs.filter(a => a.persistence === when_).map(a => (
    <StatChip key={a.id} attr={a} value={a.id === 'board' ? boardStatText() : a.id === 'crit' ? formatBuildCritValue(summary.stats) : formatLabStatValue(a.id, summary.stats, fight, Boolean(fight))} hot={isLabStatOverflow(a.id, summary.stats)}
      on={word === a.id} onPress={() => { sfx('click'); setWord(w => (w === a.id ? null : a.id)); }} />
  ));
  const waveStats = stats('wave');

  return (
    <>
      <View style={cardTabs.row}>
        <View style={[cardTabs.card, s.hero]}>
          <FighterAvatar character={run.fighter} size={76} mood="idle" lightweight paperCutout showStandeeBase />
          <View style={s.heroText}>
            <Text style={[s.heroName, { fontSize: scaleText(17, textScale) }]}>{gift.title}</Text>
            {heroPausedByPureOptics && (
              <View testID="lab-build-hero-paused" style={s.pausedPill}>
                <Text style={[s.pausedPillText, { fontSize: scaleText(11.5, textScale) }]}>Paused · Pure Optics Rig</Text>
              </View>
            )}
            <LabBullets bullets={labHeroBullets(run.fighter)} size={14} />
            <DidLine did={didOf(`fighter:${run.fighter}`)} when={when} />
          </View>
        </View>
        <View style={[cardTabs.column, cardTabs.slim]}>
          <LabCardTab testID="lab-build-hero-why" icon="why" word="Info" tone="why" small onPress={() => onExplain(explainHero(run.fighter))} accessibilityLabel={`How ${run.fighter} works`} />
        </View>
      </View>

      <View style={s.section} testID="lab-build-weapons">
        <Heading text="Weapons" note={`${slots.length} of ${maxWeapons}`} />
        <View style={s.grid}>
          {slots.map((slot, idx) => weaponPicture(slot, idx))}
          {Array.from({ length: Math.max(0, maxWeapons - slots.length) }, (_, i) => (
            <View key={`empty-${i}`} style={weaponCellStyle}><View style={s.empty} /></View>
          ))}
        </View>
        {readingWeapon()}
      </View>

      <View style={s.section} testID="lab-build-relics">
        <Heading text="Items" note={run.relics.length ? `${run.relics.length} · tap any` : undefined} />
        {summary.groupedRelics.length ? (
          <View style={s.grid}>{summary.groupedRelics.map(r => relicPicture(r.id, r.count))}</View>
        ) : <Text style={[s.quiet, { fontSize: scaleText(13.5, textScale) }]}>None yet. The Shop sells them.</Text>}
        {readingRelic()}
        {/* Items that want one Match after another: which one is next. */}
        {fight && getBigBrainHudPips(run, fight).map(want => {
          const item = labItemInfo('relic', want.relicId, false);
          const says =
            want.status === 'complete'
              ? 'Done!'
              : want.status === 'missed_floor'
                ? 'Not on this floor any more'
                : want.status === 'paused'
                  ? want.nextLabel
                  : `Next: ${want.nextLabel}`;
          return (
            <View key={want.id} style={s.want} testID={`lab-build-next-${want.id}`} accessible accessibilityLabel={`${want.name}. ${says}. ${want.progress} of ${want.target}`}>
              {item && <LabItemArt item={item} size={28} />}
              <Text style={[s.wantText, { fontSize: scaleText(14, textScale) }]}>{says}</Text>
              {want.target > 1 && <Text style={[s.quiet, { fontSize: scaleText(13.5, textScale) }]}>{want.progress} of {want.target}</Text>}
            </View>
          );
        })}
      </View>

      {activeDares.length > 0 && (
        <View style={s.section} testID="lab-build-dares">
          <Heading text="Active Dares" />
          <View style={s.stats}>
            {activeDares.map(d => {
              const glassVowCleared = d.id === 'glass_vow' && !glassVowActiveThisFloor;
              const chipLabel = glassVowCleared ? 'Glass Vow · +35%¢' : d.name;
              return (
                <TactilePressable
                  key={d.id}
                  testID={`lab-build-dare-${d.id}`}
                  translateY={BTN_PRESS.smallTranslateY}
                  style={[s.dareChip, glassVowCleared && s.dareChipWon]}
                  onPress={() => {
                    sfx('click');
                    const item = labItemInfo('dare', d.id);
                    if (item) onExplain({ item });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={glassVowCleared ? 'Glass Vow won: +35% coins all climb. How it works' : `Active Dare: ${d.name}. How it works`}
                >
                  <Icon name={glassVowCleared ? 'delapouite/two-coins' : d.icon} size={15} color={glassVowCleared ? '#15703A' : '#FFFDF7'} noShadow />
                  <Text style={[s.dareChipText, glassVowCleared && s.dareChipWonText, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{chipLabel}</Text>
                </TactilePressable>
              );
            })}
          </View>
        </View>
      )}

      <View style={s.section} testID="lab-build-stats">
        <Heading text="Your numbers" />
        <Text testID="lab-build-word" style={[s.wordSays, !word && s.wordHint, { fontSize: scaleText(14, textScale) }]}>{word ? labWordInfo(word).meaning : 'Tap one to see what it means'}</Text>
        <View style={s.stats}>{stats('run')}</View>
        {laneMultPills.length > 0 && (
          <View style={s.stats} testID="lab-build-lane-mults">
            {laneMultPills.map(m => (
              <View key={m.id} testID={`lab-build-lane-${m.id}`} style={[s.lanePill, m.tone === 'tradeoff' && s.lanePillBad]}>
                <Text style={[s.statLabel, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{m.label}</Text>
                <Text style={[s.lanePillVal, m.tone === 'tradeoff' && s.cost, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{m.value}</Text>
              </View>
            ))}
          </View>
        )}
        {waveStats.length > 0 && (
          <>
            <Text style={[s.subhead, { fontSize: scaleText(12.5, textScale) }]}>Only this floor</Text>
            <View style={s.stats}>{waveStats}</View>
          </>
        )}
        {displayModifiers.length > 0 && (
          <>
            <TactilePressable testID="lab-build-more-numbers" translateY={0} onPress={() => { sfx('click'); setMore(m => !m); }} style={s.moreBtn} accessibilityRole="button" accessibilityState={{ expanded: more }}>
              <Text style={[s.moreText, { fontSize: scaleText(13.5, textScale) }]}>{more ? 'Fewer numbers' : 'More numbers'}</Text>
            </TactilePressable>
            <AnimatedDisclosure visible={more}>
              <View style={s.table}>
                {displayModifiers.map(mod => (
                  <View key={mod.id} style={s.tableRow}>
                    <Text style={[s.tableLabel, { fontSize: scaleText(13.5, textScale) }]}>{mod.label}</Text>
                    <Text style={[s.tableValue, mod.tone === 'tradeoff' && s.cost, { fontSize: scaleText(14, textScale) }]}>{mod.value}</Text>
                  </View>
                ))}
              </View>
            </AnimatedDisclosure>
          </>
        )}
      </View>

      {odds && (
        <View style={s.section} testID="lab-build-odds" accessible accessibilityLabel={`What the Shop shows. ${LAB_RARITIES.map((r, i) => `${r.label} ${odds[i] ?? 0}%`).join(', ')}`}>
          <Heading text="What the Shop shows" />
          <View style={s.odds}>
            {LAB_RARITIES.map((r, i) => (odds[i] ?? 0) > 0 && (
              <View key={r.tier} style={[s.oddsPart, { backgroundColor: r.color }]}>
                <Text style={[s.oddsText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{r.label}</Text>
                <Text style={[s.oddsText, { fontSize: scaleText(14, textScale) }]}>{odds[i]}%</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {summary.activeLoops.length > 0 && (
        <View style={s.section} testID="lab-build-loops">
          <Heading text="What feeds what" />
          <View style={s.table}>
            {summary.activeLoops.map(loop => (
              <View key={loop.id} style={s.tableRow}>
                <View style={s.loopPath}>
                  {loop.nodes.map((node, i) => (
                    <React.Fragment key={`${node}-${i}`}>
                      {i > 0 && <Text style={s.arrow}>→</Text>}
                      <LabEffectGlyphs to={[node]} size={26} />
                    </React.Fragment>
                  ))}
                  {loop.isCycle && <CraftIcon name="recycle" size={20} />}
                </View>
                <Text style={[s.loopNames, { fontSize: scaleText(13, textScale) }]} numberOfLines={2}>{loop.items.join(', ')}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );
};

const DamageTab: React.FC<{ run: LabRunState; fight: LabFightState | null; history: LabMatchRecord[]; sourceDamage?: Record<string, number>; floor?: number; foe?: string; onExplain: (item: ExplainedItem) => void }> = ({ run, fight, history, sourceDamage, floor, foe, onExplain }) => {
  const textScale = useTextScale();
  const [picked, setPicked] = useState(history.length - 1);
  const [openStep, setOpenStep] = useState<string | null>(null);
  const story = useMemo(
    () => buildLabFloorDamageStorySafe(run, history, floor, foe, sourceDamage),
    [run, history, floor, foe, sourceDamage]
  );
  const slots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const match = history[Math.max(0, Math.min(history.length - 1, picked))];
  if (!match && story.totalDamage <= 0) {
    return (
      <View style={s.none}>
        <CraftIcon name="target" size={56} />
        <Text style={[s.quiet, { fontSize: scaleText(15, textScale) }]}>Make a Match to see what it did</Text>
      </View>
    );
  }
  const special = match
    ? match.isAllSameEverything
      ? '3 identical cards'
      : match.isAllUnique
        ? 'All different'
        : match.isRainbow
          ? 'Rainbow'
          : match.isAllBolts
            ? 'All Bolts'
            : null
    : null;
  const stepExplain = (sourceRef: string): ExplainedItem | undefined => {
    const colon = sourceRef.indexOf(':');
    if (colon < 0) return undefined;
    const kind = sourceRef.slice(0, colon);
    const id = sourceRef.slice(colon + 1);
    if (kind === 'weapon') {
      const slot = slots.find(sl => sl.id === id);
      if (slot) return explainSlot(run, slot);
      const rawBranch = getLabWeaponEvoBranch(run, id);
      const evolved = Boolean(rawBranch || run.evolvedWeapons.includes(id));
      const lv = getLabWeaponLevel(run, id);
      const info = labItemInfo('weapon', id, evolved, rawBranch ?? 'A', lv);
      return info ? { item: info, branch: evolved ? (rawBranch ?? 'A') : undefined, level: lv } : undefined;
    }
    if (kind === 'relic') return explainRelic(id);
    if (kind === 'fighter') return explainHero(run.fighter);
    return undefined;
  };
  return (
    <>
      {story.totalDamage > 0 && (
        <BattleDamageStory story={story} defaultExpanded title={floor ? `Floor ${floor} damage` : 'This floor'} slotBonus={fight?.slotPower ?? run.slotPower}
          resolveSourceCopy={labSourceCopy(run)} testID="lab-damage-story" muted />
      )}
      {match && (
      <View style={s.section} testID="lab-match-receipt">
        <Heading text="Your Matches" note={`${history.length}`} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.setRow}>
          {history.map((m, i) => {
            const on = m === match;
            return (
              <TactilePressable key={m.matchNum} testID={`lab-breakdown-match-${m.matchNum}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setPicked(i); setOpenStep(null); }}
                style={[s.setChip, on && s.setChipOn]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Match ${m.matchNum}: ${m.totalDamage} damage${m.foeDefeated ? ', the winning Match' : ''}`}>
                {m.foeDefeated && <CraftIcon name="crown" size={17} />}
                <Text style={[s.setChipText, { fontSize: scaleText(15, textScale) }]}>{m.totalDamage}</Text>
              </TactilePressable>
            );
          })}
        </ScrollView>

        <View style={s.receipt}>
          <View style={s.cards}>
            {match.cards.map((card, i) => {
              const extras = cardExtras(card, match.slotPowers[i] ?? 0);
              return (
                <View key={`${match.matchNum}-${i}`} style={s.cardCol} testID={`lab-receipt-card-${i}`}>
                  <View style={s.card}><Card card={{ ...card, bonusPoints: undefined, bonusMoney: undefined }} onClick={() => {}} disabled /></View>
                  {extras && <Text style={[s.cardExtra, { fontSize: scaleText(12, textScale) }]}>{extras}</Text>}
                </View>
              );
            })}
          </View>
          <View style={s.total} testID="lab-receipt-equation">
            {special && <View style={s.special}><Text style={[s.specialText, { fontSize: scaleText(12.5, textScale) }]}>{special}</Text></View>}
            {match.traitMult !== undefined && match.traitMult !== 1 && (
              <View style={[s.special, match.hinted ? s.hintedMultPill : s.traitMultPill]}>
                <Text style={[s.specialText, { fontSize: scaleText(12.5, textScale) }]}>
                  ×{match.traitMult}{match.hinted ? ' Hinted' : ''}
                </Text>
              </View>
            )}
            <Text style={[s.totalText, { fontSize: scaleText(24, textScale) }]}>{match.totalDamage} damage</Text>
            {match.totalCoins > 0 && <View style={s.didPart}><CraftIcon name="coin" size={18} /><Text style={[s.didText, { fontSize: scaleText(15, textScale) }]}>+{match.totalCoins}</Text></View>}
          </View>
          <View style={s.table}>
            {tellChainSafe(match.steps, run).map((step, i) => {
              const gain = stepGain(step);
              const on = openStep === step.id;
              const [kind, id] = [step.sourceRef.slice(0, step.sourceRef.indexOf(':')), step.sourceRef.slice(step.sourceRef.indexOf(':') + 1)];
              const branch = kind === 'weapon' ? (getLabWeaponEvoBranch(run, id) ?? 'A') : 'A';
              const lv = kind === 'weapon' ? getLabWeaponLevel(run, id) : 1;
              const item = kind === 'weapon' || kind === 'relic' ? labItemInfo(kind as LabItemKind, id, run.evolvedWeapons.includes(id), branch, lv) : null;
              const about = stepExplain(step.sourceRef);
              return (
                <View key={step.id}>
                  <TactilePressable testID={`lab-receipt-step-${i}`} translateY={0} onPress={() => { sfx('click'); setOpenStep(on ? null : step.id); }} style={s.tableRow}
                    accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${step.sourceName}: ${gain.text}`}>
                    {item ? <LabItemArt item={item} size={34} /> : <View style={s.stepIcon}><Icon name={step.icon} size={21} color={step.accent} noShadow /></View>}
                    <Text style={[s.stepName, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>{step.sourceName}</Text>
                    <Text style={[s.stepGain, { color: gain.color, fontSize: scaleText(16, textScale) }]}>{gain.text}</Text>
                  </TactilePressable>
                  <AnimatedDisclosure visible={on} testID={`lab-receipt-step-detail-${i}`}>
                    <View style={s.stepSays}>
                      <View style={s.stepSaysHead}>
                        <Text style={[s.stepCause, { fontSize: scaleText(13, textScale) }]}>
                          {step.causeText.replace(/\s*→\s*/g, ': ')}
                        </Text>
                        {about && (
                          <TactilePressable
                            testID={`lab-receipt-step-why-${i}`}
                            onPress={() => onExplain(about)}
                            translateY={BTN_PRESS.smallTranslateY}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            style={s.stepInfoPill}
                            accessibilityRole="button"
                            accessibilityLabel={`How ${about.item.name} works`}
                          >
                            <Text style={[s.stepInfoText, { fontSize: scaleText(12, textScale) }]}>? Info</Text>
                          </TactilePressable>
                        )}
                      </View>
                      <StepRule rule={stepRule(step, run)} />
                    </View>
                  </AnimatedDisclosure>
                </View>
              );
            })}
          </View>
        </View>
      </View>
      )}
    </>
  );
};

export const LabBuildDrawer: React.FC<LabBuildDrawerProps> = ({ visible, initialTab, run, fight, onReorderWeapon, onClose, clockRuns = false }) => {
  const textScale = useTextScale();
  const { width, height } = useWindowDimensions();
  const insets = usePWASafeAreaInsets();
  const [tab, setTab] = useState<LabDrawerTab>(initialTab);
  const [picked, setPicked] = useState<ChangedDeckCard | null>(null);
  const [readingH, setReadingH] = useState(0);
  const modal = useModalMotion(visible);
  const liveHasReactiveDamage = Boolean(
    fight && ((fight.damageDealt ?? 0) > 0 || Object.values(fight.sourceDamage ?? {}).some(v => v > 0))
  );
  const live = fight && (fight.matchHistory.length > 0 || liveHasReactiveDamage) ? fight : null;
  const history = live?.matchHistory ?? run.lastFloorHistory ?? [];
  const damage = live ? dealtBy(run, live) : run.lastFloorSourceDamage ?? {};
  const coins = live?.sourceCoins ?? run.lastFloorSourceCoins ?? {};
  const times = live?.sourceTriggers ?? run.lastFloorSourceTriggers ?? {};
  const close = () => { if (explainOpen || modal.closing) return; sfx('click'); onClose(); };
  const { explain, isOpen: explainOpen, forget: forgetExplain, page: explainPage } = useItemExplain({ topInset: insets.top, bottomInset: insets.bottom, clockRuns });

  const padTop = Math.max(16, insets.top + 14);
  const padBottom = Math.max(16, insets.bottom + 14);
  const padLeft = Math.max(10, insets.left + 8);
  const padRight = Math.max(10, insets.right + 8);
  const sheetHeight = Math.min(Math.max(0, height - padTop - padBottom), 820);

  useEffect(() => {
    if (visible) { setTab(initialTab); setPicked(null); }
    else forgetExplain();
  }, [visible, initialTab, forgetExplain]);
  useAndroidBackHandler(() => { onClose(); return true; }, visible && !explainOpen);
  if (!modal.rendered) return null;

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={() => { if (!explainOpen) onClose(); }} accessibilityLabel="Your Build">
      <View
        style={[
          s.overlay,
          { paddingTop: padTop, paddingBottom: padBottom, paddingLeft: padLeft, paddingRight: padRight },
        ]}
        testID="lab-build-drawer"
        pointerEvents={modal.closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.scrim, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!explainOpen && !modal.closing) onClose(); }} accessibilityLabel="Close" />
        <Animated.View
          testID="lab-build-drawer-sheet"
          style={[s.sheet, PAPER_SHADOW.lg, { height: sheetHeight, maxHeight: '100%' }, modal.panelStyle]}
        >
          <View pointerEvents="none" style={s.texture}><PaperTextureLayer tone="cream" opacity={0.45} /></View>
          <View style={s.head}>
            <View style={s.tabs} accessibilityRole="tablist">
              {TABS.map(t => (
                <TactilePressable key={t.id} testID={`lab-drawer-tab-${t.id}`} translateY={0} onPress={() => { sfx('click'); setPicked(null); setTab(t.id); }}
                  style={[s.tab, tab === t.id && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }}>
                  {width >= 375 && <CraftIcon name={t.icon} size={20} />}
                  <Text style={[s.tabText, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>{t.label}</Text>
                </TactilePressable>
              ))}
            </View>
            <TactilePressable testID="lab-drawer-close" onPress={close} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="lorc/cross-mark" size={18} color={INK} noShadow />
            </TactilePressable>
          </View>
          <ScrollView key={tab} style={s.body} contentContainerStyle={[s.content, tab === 'deck' && picked && { paddingBottom: readingH + 24 }]} showsVerticalScrollIndicator={false} testID={`lab-${tab}-tab-content`}>
            {tab === 'build'
              ? <BuildTab run={run} fight={fight} when={live ? 'This floor' : 'Last floor'} onReorderWeapon={onReorderWeapon} onExplain={explain}
                  didOf={ref => ({ damage: damage[ref] ?? 0, coins: coins[ref] ?? 0, times: times[ref] ?? 0 })} />
              : tab === 'deck'
              ? <LabDeckTab deck={run.deck ?? []} drawPile={fight && run.phase === 'fight' ? (fight as LabFightRuntimeState).deckState?.drawPile : undefined}
                  picked={picked} onPick={setPicked} />
              : <DamageTab run={run} fight={fight} history={history} sourceDamage={damage} floor={(live ? live.floor : run.lastFloorNumber) ?? undefined} foe={(live ? live.enemy.name : run.lastFloorEnemyName) ?? undefined} onExplain={explain} />}
          </ScrollView>
          {tab === 'deck' && <LabDeckReading of={picked} maxHeight={Math.round(sheetHeight * 0.48)} onClose={() => setPicked(null)} onHeight={setReadingH} />}
        </Animated.View>
      </View>
      {explainPage}
    </MotionModal>
  );
};

const LINE = '#DCC9A4';
const SOFT = '#6B5744';
const s = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { backgroundColor: 'rgba(30, 20, 12, 0.6)' },
  sheet: { width: '100%', maxWidth: 540, backgroundColor: '#FBF5E6', borderRadius: 24, borderWidth: 2.5, borderBottomWidth: 6, borderColor: PAPER.kraftDark, overflow: 'hidden' },
  texture: { ...StyleSheet.absoluteFillObject },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: '#8A6239', borderBottomWidth: 3, borderBottomColor: '#5B3E20' },
  tabs: { flex: 1, flexDirection: 'row', gap: 6 },
  tab: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 14, backgroundColor: '#E3CFA8' },
  tabOn: { backgroundColor: PAPER.goldLight },
  tabText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  close: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderBottomWidth: 4, borderColor: '#CBB28B' },
  body: { flex: 1, minHeight: 0 },
  content: { padding: 14, paddingBottom: 28, gap: 20 },

  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroText: { flex: 1, minWidth: 0, gap: 6 },
  heroName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },

  section: { gap: 9 },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  headingText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  headingNote: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: SOFT, fontVariant: ['tabular-nums'] },
  subhead: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: SOFT, marginTop: 2 },
  want: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wantText: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  quiet: { fontFamily: BODY_FONT, fontWeight: '700', color: SOFT },

  odds: { flexDirection: 'row', gap: 5 },
  oddsPart: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 4, borderRadius: 10 },
  oddsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  cell: { width: '16.66%', alignItems: 'center' },
  cell3: { width: '33.33%', alignItems: 'center' },
  cell5: { width: '20%', alignItems: 'center' },
  pic: { padding: 2, borderRadius: 15, borderWidth: 2.5, borderColor: 'transparent' },
  picOn: { borderColor: INK, backgroundColor: PAPER.goldLight },
  picCopied: { borderColor: '#7C3AED' },
  picPaused: { opacity: 0.62 },
  pausedPill: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: '#F3ECE0', borderWidth: 1, borderColor: '#C9B390' },
  pausedPillText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  empty: { width: 46, height: 46, margin: 4.5, borderRadius: 12, borderWidth: 1.75, borderStyle: 'dashed', borderColor: '#B59B78' },
  count: { position: 'absolute', right: -3, bottom: -4, paddingHorizontal: 5, borderRadius: 9, backgroundColor: INK },
  bambooBadge: { position: 'absolute', left: -4, top: -4, paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#15803D', borderWidth: 1, borderColor: '#DCFCE7' },
  understudyWarnBadge: { position: 'absolute', left: -4, top: -4, minWidth: 16, alignItems: 'center', paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#B42318', borderWidth: 1, borderColor: '#FECACA' },
  lvTag: { backgroundColor: '#15803D', borderWidth: 1, borderColor: '#FFFDF7' },
  lvTagMax: { backgroundColor: '#B45309' },
  branchCorner: { position: 'absolute', left: -3, bottom: -4, paddingHorizontal: 5, borderRadius: 9, backgroundColor: INK },
  branchA: { backgroundColor: '#0F766E' },
  branchB: { backgroundColor: '#9A3412' },
  countText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  branchPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#EDE9FE', borderWidth: 1, borderColor: '#7C3AED' },
  branchPillText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#4C1D95' },

  did: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 9, rowGap: 2 },
  didWhen: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: SOFT },
  didPart: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  didText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  copies: { alignSelf: 'flex-start', fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5B21B6' },
  copiesWarn: { color: '#B42318' },
  moves: { flexDirection: 'row', gap: 8 },
  move: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#BCA380' },
  moveText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  off: { opacity: 0.4 },

  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 38, paddingHorizontal: 10, borderRadius: 11 },
  statOn: { borderWidth: 2, borderColor: INK },
  wordSays: { fontFamily: BODY_FONT, fontWeight: '700', color: INK },
  wordHint: { color: '#6B5744', fontWeight: '600' },
  statHot: { borderWidth: 2, borderColor: '#C2410C' },
  statLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#4A3826' },
  statValue: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  lanePill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#ECFDF5', borderWidth: 1.25, borderColor: '#86EFAC' },
  lanePillBad: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  lanePillVal: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#15703A', fontVariant: ['tabular-nums'] },
  dareChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#991B1B', borderWidth: 1.25, borderColor: '#450A0A' },
  dareChipWon: { backgroundColor: '#ECFDF5', borderColor: '#16A34A' },
  dareChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  dareChipWonText: { color: '#15703A' },
  moreBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  moreText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#0F6B62', textDecorationLine: 'underline' },

  table: { borderTopWidth: 1.5, borderTopColor: LINE },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderBottomWidth: 1.5, borderBottomColor: LINE },
  tableLabel: { flex: 1, fontFamily: BODY_FONT, fontWeight: '700', color: INK },
  tableValue: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#15703A', fontVariant: ['tabular-nums'] },
  cost: { color: '#B42318' },
  loopPath: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  arrow: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '900', color: SOFT },
  loopNames: { flex: 1, textAlign: 'right', fontFamily: BODY_FONT, fontWeight: '700', color: INK },

  none: { alignItems: 'center', gap: 12, paddingVertical: 70 },
  setRow: { gap: 7, paddingBottom: 4, paddingRight: 12 },
  setChip: { minWidth: 54, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  setChipOn: { backgroundColor: PAPER.goldLight, borderColor: INK },
  setChipText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  receipt: { gap: 10, padding: 12, borderRadius: 18, backgroundColor: '#FFFDF7' },
  cards: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  cardCol: { alignItems: 'center', gap: 5 },
  card: { width: 78, height: 104 },
  cardExtra: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#7A4B06', textAlign: 'center' },
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10 },
  totalText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  special: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 9, backgroundColor: '#6D28D9' },
  traitMultPill: { backgroundColor: '#92400E' },
  hintedMultPill: { backgroundColor: '#5C4A3A' },
  specialText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  stepIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F6EBD2' },
  stepName: { flex: 1, fontFamily: DISPLAY_FONT, fontWeight: '800', color: INK },
  stepGain: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
  stepSays: { gap: 4, paddingVertical: 9, paddingHorizontal: 11, marginVertical: 6, borderRadius: 12, backgroundColor: '#F6EBD2' },
  stepSaysHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepCause: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  stepInfoPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: '#CFE6EE', borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: '#5F98AC' },
  stepInfoText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#14485A' },
});

export default LabBuildDrawer;
