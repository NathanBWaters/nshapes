/**
 * Your backpack: what you carry, and what it did (`LabBuildDrawer.tsx` — Master Plan v3 §4.2, §5.1, §6.1).
 *
 *  My Build: dynamic 3/6/9-slot weapon belt (`weaponSlots[]` supporting duplicates, Branch A/B evolutions,
 *            and fused Unions with pure Green `+` / Red `−` bullets), items, quick Deck summary link,
 *            and your live numbers + synergy loops.
 *  Damage:   the shared damage story, then every Set you made: its cards, its sum, and each thing that added to it.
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
import type { Card as CardType } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive } from './catalog';
import { buildLabFloorDamageStory } from './damageStory';
import { getDeckSummary } from './deckEngine';
import {
  formatLabStatValue,
  getLabWeaponEvoBranch,
  getUnderstudyTargets,
  getVisibleLabAttributes,
  isLabStatOverflow,
  maxLabWeaponsFor,
  summarizeLabBuild,
  understudyStatus,
  type LabFightRuntimeState,
} from './engine';
import { LAB_WORD_MEANINGS, labHeroBullets } from './itemBullets';
import { LabBullets, labSourceCopy } from './LabBullets';
import { LabPeakBossMedallion } from './LabClimbTrail';
import { LabDeckDrawer } from './LabDeckDrawer';
import {
  LabEffectGlyphs,
  LabItemArt,
  LabItemCard,
  LabSentence,
  labItemInfo,
  labUnionItemInfo,
  type LabItemInfo,
  type LabItemKind,
} from './LabItemCard';
import { composeAnyWeaponUnion, normalizeWeaponSlots } from './unions';
import type { ChainStep, LabAttrId, LabAttrMeta, LabBullets as Bullets, LabFightState, LabMatchRecord, LabRunState, LabWeaponSlot } from './types';

export type LabDrawerTab = 'build' | 'breakdown';

export interface LabBuildDrawerProps {
  visible: boolean;
  initialTab: LabDrawerTab;
  run: LabRunState;
  fight: LabFightState | null;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  /** Optional Deck Inspector opener (falls back to an inline `LabDeckDrawer` modal if omitted). */
  onOpenDeck?: () => void;
  onClose: () => void;
}

const TABS = [
  { id: 'build', label: 'My Build', icon: 'briefcase' },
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
  return (
    <TactilePressable testID={`lab-build-stat-${attr.id}`} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 3, bottom: 3 }}
      style={[s.stat, { backgroundColor: attr.bg }, hot && s.statHot, on && s.statOn]} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${attr.label} ${value}. What it means`}>
      <Icon name={attr.icon} size={17} color={attr.color} noShadow />
      <Text style={[s.statLabel, { fontSize: scaleText(12.5, textScale) }]}>{attr.label.replace(/ %$/, '')}</Text>
      <Text style={[s.statValue, { fontSize: scaleText(14, textScale) }]}>{value}</Text>
    </TactilePressable>
  );
};

/** Resolves a `LabWeaponSlot` into canonical `LabItemInfo` (handling Unions + Branch A/B evolutions). */
const weaponSlotInfo = (run: LabRunState, slot: LabWeaponSlot): { item: LabItemInfo; evolved: boolean; branch?: 'A' | 'B'; isUnion: boolean } | null => {
  if (slot.unionId || slot.unionPartnerId) {
    const partnerId = slot.unionPartnerId ?? slot.id;
    const union = composeAnyWeaponUnion(slot.id, partnerId);
    if (!union) return null;
    const info = labUnionItemInfo(union);
    return {
      item: slot.unionName ? { ...info, name: slot.unionName } : info,
      evolved: true,
      isUnion: true,
    };
  }
  const branch = slot.evolvedBranch ?? getLabWeaponEvoBranch(run, slot.id) ?? undefined;
  const evolved = Boolean(branch || run.evolvedWeapons.includes(slot.id));
  const item = labItemInfo('weapon', slot.id, evolved, branch ?? 'A');
  if (!item) return null;
  return { item, evolved, branch, isUnion: false };
};

/** What this card brought to its Set besides its shape. */
const cardExtras = (card: CardType, slotPower: number): string | null => {
  const power = slotPower + (card.bonusPoints ?? 0);
  const parts = [
    power > 0 ? `+${power} power` : null,
    (card.bonusMoney ?? 0) > 0 ? `+${card.bonusMoney} coins` : null,
    card.holo ? 'Holo ×1.5' : null,
  ].filter(Boolean);
  return parts.length ? parts.join('\n') : null;
};

/** What a step gave, as short as it goes. */
const stepGain = (step: ChainStep): { text: string; color: string } => {
  const crit = step.isSuperCrit ? ' ×3' : step.isCrit ? ' ×2' : '';
  if (step.damageDelta > 0) return { text: `+${step.damageDelta}${crit}`, color: crit ? '#9A3412' : INK };
  if (step.coinsDelta > 0) return { text: `+${step.coinsDelta}¢`, color: '#7A4B06' };
  if (step.kind === 'heal') return { text: '+1 ♥', color: '#B42318' };
  return { text: '✓', color: '#15703A' };
};

/** The rule behind a step, in the item's own bullets. */
const stepRule = (step: ChainStep, run: LabRunState): Bullets | string => {
  const [kind, id] = [step.sourceRef.slice(0, step.sourceRef.indexOf(':')), step.sourceRef.slice(step.sourceRef.indexOf(':') + 1)];
  if (kind === 'weapon') {
    const branch = getLabWeaponEvoBranch(run, id) ?? 'A';
    return labItemInfo('weapon', id, run.evolvedWeapons.includes(id), branch)?.bullets ?? step.causeText;
  }
  if (kind === 'relic') return labItemInfo('relic', id, false)?.bullets ?? step.causeText;
  if (kind === 'fighter') return labHeroBullets(run.fighter);
  return 'A Set deals 12 plus the extra damage on its cards and spots';
};

const StepRule: React.FC<{ rule: Bullets | string }> = ({ rule }) => (typeof rule === 'string' ? <LabSentence text={rule} size={13.5} /> : <LabBullets bullets={rule} size={13.5} />);

const BuildTab: React.FC<{
  run: LabRunState;
  fight: LabFightState | null;
  didOf: (ref: string) => Did;
  when: string;
  onReorderWeapon?: (from: number, to: number) => void;
  onOpenDeck?: () => void;
}> = ({ run, fight, didOf, when, onReorderWeapon, onOpenDeck }) => {
  const textScale = useTextScale();
  const slots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const maxWeapons = maxLabWeaponsFor(run);
  const [open, setOpen] = useState<string | null>(() => (slots[0] ? `slot:${slots[0].uid}` : null));
  const [more, setMore] = useState(false);
  const [word, setWord] = useState<LabAttrId | null>(null);
  const [full, setFull] = useState<string | null>(null);
  const summary = useMemo(() => summarizeLabBuild(run, fight), [run, fight]);
  const attrs = useMemo(() => getVisibleLabAttributes(run, fight, summary.stats, null), [run, fight, summary.stats]);
  const deckSummary = useMemo(() => (run.deck && run.deck.length > 0 ? getDeckSummary(run.deck) : null), [run.deck]);
  const gift = getLabFighterPassive(run.fighter);
  const copied = new Set(getUnderstudyTargets(run));
  const understudy = understudyStatus(run);
  const canReorder = Boolean(onReorderWeapon) && slots.length >= 2;

  // Dynamic belt cell width: Panda 3-slot (33.3%), Default 6-slot (16.66%), Raccoon 9-slot (5+4 -> 20%)
  const weaponCellStyle = maxWeapons <= 3 ? s.cell3 : maxWeapons > 6 ? s.cell5 : s.cell;

  const seenWeaponIds = new Set<string>();
  const weaponPicture = (slot: LabWeaponSlot, idx: number) => {
    const resolved = weaponSlotInfo(run, slot);
    if (!resolved) return null;
    const { item, evolved, branch, isUnion } = resolved;
    const ref = `slot:${slot.uid}`;
    const on = open === ref;
    const firstOfId = !seenWeaponIds.has(slot.id);
    seenWeaponIds.add(slot.id);
    const tid = firstOfId ? `lab-build-weapon-${slot.id}` : `lab-build-weapon-${slot.id}-${idx}`;
    return (
      <View key={slot.uid} style={weaponCellStyle}>
        <TactilePressable
          testID={tid}
          translateY={BTN_PRESS.smallTranslateY}
          onPress={() => { sfx('click'); setOpen(on ? null : ref); }}
          style={[s.pic, on && s.picOn, copied.has(slot.id) && s.picCopied, isUnion && s.picUnion]}
          accessibilityRole="button"
          accessibilityState={{ expanded: on }}
          accessibilityLabel={`${item.name}${isUnion ? ', fused union' : evolved ? `, evolved branch ${branch ?? 'A'}` : ''}`}
        >
          <LabItemArt item={item} size={46} evolved={evolved} />
          {isUnion ? (
            <View style={[s.count, s.unionBadge]}><Text style={[s.countText, { fontSize: scaleText(11, textScale) }]}>⇄</Text></View>
          ) : branch ? (
            <View style={[s.count, branch === 'B' ? s.branchB : s.branchA]}><Text style={[s.countText, { fontSize: scaleText(11, textScale) }]}>{branch}</Text></View>
          ) : null}
        </TactilePressable>
      </View>
    );
  };

  const relicPicture = (id: string, count: number) => {
    const item = labItemInfo('relic', id, false);
    if (!item) return null;
    const ref = `relic:${id}`;
    const on = open === ref;
    return (
      <View key={ref} style={s.cell}>
        <TactilePressable testID={`lab-build-relic-${id}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setOpen(on ? null : ref); }}
          style={[s.pic, on && s.picOn]} accessibilityRole="button" accessibilityState={{ expanded: on }}
          accessibilityLabel={`${item.name}${count > 1 ? `, ${count} of them` : ''}`}>
          <LabItemArt item={item} size={46} />
          {count > 1 && <View style={s.count}><Text style={[s.countText, { fontSize: scaleText(12, textScale) }]}>×{count}</Text></View>}
        </TactilePressable>
      </View>
    );
  };

  const readingWeapon = () => {
    if (!open?.startsWith('slot:')) return null;
    const uid = open.slice(5);
    const at = slots.findIndex(sl => sl.uid === uid);
    if (at < 0) return null;
    const slot = slots[at];
    const resolved = weaponSlotInfo(run, slot);
    if (!resolved) return null;
    const { item, evolved, branch, isUnion } = resolved;
    const branchLabel = isUnion
      ? 'Fused Union'
      : branch === 'B'
        ? 'Branch B · Payoff'
        : branch === 'A'
          ? 'Branch A · Engine'
          : null;
    return (
      <LabItemCard
        item={item}
        layout="row"
        evolved={evolved}
        testID="lab-build-reading"
        corner={branchLabel ? (
          <View style={[s.branchPill, isUnion && s.branchPillUnion]}>
            <Text style={[s.branchPillText, { fontSize: scaleText(11, textScale) }]}>{branchLabel}</Text>
          </View>
        ) : undefined}
        footer={
          <>
            {item.bullets.trimmed && (full === open ? <LabSentence text={item.fullRule} size={13.5} /> : (
              <TactilePressable testID="lab-build-every-detail" translateY={0} onPress={() => { sfx('click'); setFull(open); }} style={s.detailBtn} hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="button">
                <Text style={[s.moreText, { fontSize: scaleText(13, textScale) }]}>Every detail</Text>
              </TactilePressable>
            ))}
            {slot.id === 'understudy' && understudy && (
              <Text testID="lab-understudy-status" style={[s.copies, understudy.warn && s.copiesWarn, { fontSize: scaleText(12.5, textScale) }]}>{understudy.text}</Text>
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
    return (
      <LabItemCard item={item} layout="row" testID="lab-build-reading"
        footer={
          <>
            {item.bullets.trimmed && (full === open ? <LabSentence text={item.fullRule} size={13.5} /> : (
              <TactilePressable testID="lab-build-every-detail" translateY={0} onPress={() => { sfx('click'); setFull(open); }} style={s.detailBtn} hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="button">
                <Text style={[s.moreText, { fontSize: scaleText(13, textScale) }]}>Every detail</Text>
              </TactilePressable>
            ))}
            <DidLine did={didOf(open)} when={when} />
          </>
        }
      />
    );
  };

  const stats = (when_: 'run' | 'wave') => attrs.filter(a => a.persistence === when_).map(a => (
    <StatChip key={a.id} attr={a} value={a.id === 'board' ? `${summary.stats.boardSize} cards` : formatLabStatValue(a.id, summary.stats, fight, Boolean(fight))} hot={isLabStatOverflow(a.id, summary.stats)}
      on={word === a.id} onPress={() => { sfx('click'); setWord(w => (w === a.id ? null : a.id)); }} />
  ));
  const waveStats = stats('wave');

  const deckHighlights = useMemo(() => {
    if (!deckSummary) return '';
    const bits: string[] = [];
    if (deckSummary.glassCount > 0) bits.push(`${deckSummary.glassCount} Glass`);
    if (deckSummary.goldCount > 0) bits.push(`${deckSummary.goldCount} Gold`);
    if (deckSummary.steelCount > 0) bits.push(`${deckSummary.steelCount} Steel`);
    if (deckSummary.stickyCount > 0) bits.push(`${deckSummary.stickyCount} Sticky`);
    if (deckSummary.retriggerCardCount > 0) bits.push(`${deckSummary.retriggerCardCount} ↻`);
    if (deckSummary.singleWildCount > 0) bits.push(`${deckSummary.singleWildCount} Wild`);
    return bits.length > 0 ? bits.slice(0, 4).join(' · ') : 'Full 4-trait deck · tap to inspect';
  }, [deckSummary]);

  return (
    <>
      <View style={s.hero}>
        <FighterAvatar character={run.fighter} size={76} mood="idle" lightweight paperCutout showStandeeBase />
        <View style={s.heroText}>
          <View style={s.heroTopRow}>
            <Text style={[s.heroName, { fontSize: scaleText(17, textScale) }]}>{gift.title}</Text>
            <LabPeakBossMedallion bossSlug={run.selectedBossSlug} seed={run.seed} compact prefix="Peak:" />
          </View>
          <LabBullets bullets={labHeroBullets(run.fighter)} size={14} />
          <DidLine did={didOf(`fighter:${run.fighter}`)} when={when} />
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

      {deckSummary && (
        <TactilePressable
          testID="lab-build-deck-link"
          onPress={() => { sfx('click'); onOpenDeck?.(); }}
          translateY={BTN_PRESS.smallTranslateY}
          style={s.deckCard}
          accessibilityRole="button"
          accessibilityLabel={`Your Deck: ${deckSummary.totalCards} cards. ${deckHighlights}`}
        >
          <View style={s.deckIconWrap}>
            <Icon name="delapouite/card-joker" size={22} color="#6D28D9" noShadow />
          </View>
          <View style={s.deckCol}>
            <Text style={[s.deckTitle, { fontSize: scaleText(14.5, textScale) }]}>
              Your Deck · {deckSummary.totalCards} cards
            </Text>
            <Text style={[s.deckSub, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
              {deckHighlights}
            </Text>
          </View>
          <Text style={[s.deckArrow, { fontSize: scaleText(14, textScale) }]}>Inspect ›</Text>
        </TactilePressable>
      )}

      <View style={s.section} testID="lab-build-relics">
        <Heading text="Items" note={run.relics.length ? String(run.relics.length) : undefined} />
        {summary.groupedRelics.length ? (
          <View style={s.grid}>{summary.groupedRelics.map(r => relicPicture(r.id, r.count))}</View>
        ) : <Text style={[s.quiet, { fontSize: scaleText(13.5, textScale) }]}>None yet. The Shop sells them.</Text>}
        {readingRelic()}
      </View>

      <View style={s.section} testID="lab-build-stats">
        <Heading text="Your numbers" />
        <Text testID="lab-build-word" style={[s.wordSays, !word && s.wordHint, { fontSize: scaleText(14, textScale) }]}>{word ? LAB_WORD_MEANINGS[word] : 'Tap one to see what it means'}</Text>
        <View style={s.stats}>{stats('run')}</View>
        {waveStats.length > 0 && (
          <>
            <Text style={[s.subhead, { fontSize: scaleText(12.5, textScale) }]}>Only this floor</Text>
            <View style={s.stats}>{waveStats}</View>
          </>
        )}
        {summary.modifiers.length > 0 && (
          <>
            <TactilePressable testID="lab-build-more-numbers" translateY={0} onPress={() => { sfx('click'); setMore(m => !m); }} style={s.moreBtn} accessibilityRole="button" accessibilityState={{ expanded: more }}>
              <Text style={[s.moreText, { fontSize: scaleText(13.5, textScale) }]}>{more ? 'Fewer numbers' : 'More numbers'}</Text>
            </TactilePressable>
            <AnimatedDisclosure visible={more}>
              <View style={s.table}>
                {summary.modifiers.map(mod => (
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

const DamageTab: React.FC<{ run: LabRunState; fight: LabFightState | null; history: LabMatchRecord[]; floor?: number; foe?: string }> = ({ run, fight, history, floor, foe }) => {
  const textScale = useTextScale();
  const [picked, setPicked] = useState(history.length - 1);
  const [openStep, setOpenStep] = useState<string | null>(null);
  const story = useMemo(() => buildLabFloorDamageStory(run, history, floor, foe), [run, history, floor, foe]);
  const set = history[Math.max(0, Math.min(history.length - 1, picked))];
  if (!set) {
    return (
      <View style={s.none}>
        <CraftIcon name="target" size={56} />
        <Text style={[s.quiet, { fontSize: scaleText(15, textScale) }]}>Make a Set to see what it did</Text>
      </View>
    );
  }
  const special = set.isAllSameEverything ? '3 identical cards' : set.isAllUnique ? 'All different' : set.isRainbow ? 'Rainbow' : set.isAllBolts ? 'All Bolts' : null;
  return (
    <>
      {story.totalDamage > 0 && (
        <BattleDamageStory story={story} defaultExpanded title={floor ? `Floor ${floor} damage` : 'This floor'} slotBonus={fight?.slotPower ?? run.slotPower}
          resolveSourceCopy={labSourceCopy(run)} testID="lab-damage-story" muted />
      )}
      <View style={s.section} testID="lab-match-receipt">
        <Heading text="Your Sets" note={`${history.length}`} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.setRow}>
          {history.map((m, i) => {
            const on = m === set;
            return (
              <TactilePressable key={m.matchNum} testID={`lab-breakdown-match-${m.matchNum}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setPicked(i); setOpenStep(null); }}
                style={[s.setChip, on && s.setChipOn]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Set ${m.matchNum}: ${m.totalDamage} damage${m.foeDefeated ? ', the winning Set' : ''}`}>
                {m.foeDefeated && <CraftIcon name="crown" size={17} />}
                <Text style={[s.setChipText, { fontSize: scaleText(15, textScale) }]}>{m.totalDamage}</Text>
              </TactilePressable>
            );
          })}
        </ScrollView>

        <View style={s.receipt}>
          <View style={s.cards}>
            {set.cards.map((card, i) => {
              const extras = cardExtras(card, set.slotPowers[i] ?? 0);
              return (
                <View key={`${set.matchNum}-${i}`} style={s.cardCol} testID={`lab-receipt-card-${i}`}>
                  <View style={s.card}><Card card={{ ...card, bonusPoints: undefined, bonusMoney: undefined }} onClick={() => {}} disabled /></View>
                  {extras && <Text style={[s.cardExtra, { fontSize: scaleText(12, textScale) }]}>{extras}</Text>}
                </View>
              );
            })}
          </View>
          <View style={s.total} testID="lab-receipt-equation">
            {special && <View style={s.special}><Text style={[s.specialText, { fontSize: scaleText(12.5, textScale) }]}>{special}</Text></View>}
            {set.traitMult !== undefined && set.traitMult !== 1 && (
              <View style={[s.special, set.hinted ? s.hintedMultPill : s.traitMultPill]}>
                <Text style={[s.specialText, { fontSize: scaleText(12.5, textScale) }]}>
                  ×{set.traitMult}{set.hinted ? ' Hinted' : ''}
                </Text>
              </View>
            )}
            <Text style={[s.totalText, { fontSize: scaleText(24, textScale) }]}>{set.totalDamage} damage</Text>
            {set.totalCoins > 0 && <View style={s.didPart}><CraftIcon name="coin" size={18} /><Text style={[s.didText, { fontSize: scaleText(15, textScale) }]}>+{set.totalCoins}</Text></View>}
          </View>
          <View style={s.table}>
            {set.steps.map((step, i) => {
              const gain = stepGain(step);
              const on = openStep === step.id;
              const [kind, id] = [step.sourceRef.slice(0, step.sourceRef.indexOf(':')), step.sourceRef.slice(step.sourceRef.indexOf(':') + 1)];
              const branch = kind === 'weapon' ? (getLabWeaponEvoBranch(run, id) ?? 'A') : 'A';
              const item = kind === 'weapon' || kind === 'relic' ? labItemInfo(kind as LabItemKind, id, run.evolvedWeapons.includes(id), branch) : null;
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
                      <Text style={[s.stepCause, { fontSize: scaleText(13, textScale) }]}>{step.causeText}</Text>
                      <StepRule rule={stepRule(step, run)} />
                    </View>
                  </AnimatedDisclosure>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </>
  );
};

export const LabBuildDrawer: React.FC<LabBuildDrawerProps> = ({ visible, initialTab, run, fight, onReorderWeapon, onOpenDeck, onClose }) => {
  const textScale = useTextScale();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<LabDrawerTab>(initialTab);
  const [localDeckOpen, setLocalDeckOpen] = useState(false);
  const modal = useModalMotion(visible);
  const live = fight && fight.matchHistory.length > 0 ? fight : null;
  const history = live?.matchHistory ?? run.lastFloorHistory ?? [];
  const damage = live?.sourceDamage ?? run.lastFloorSourceDamage ?? {};
  const coins = live?.sourceCoins ?? run.lastFloorSourceCoins ?? {};
  const times = live?.sourceTriggers ?? run.lastFloorSourceTriggers ?? {};
  const close = () => { sfx('click'); onClose(); };

  const handleOpenDeck = () => {
    if (onOpenDeck) {
      onOpenDeck();
      return;
    }
    setLocalDeckOpen(true);
  };

  useEffect(() => { if (visible) setTab(initialTab); }, [visible, initialTab]);
  useAndroidBackHandler(() => { onClose(); return true; }, visible);
  if (!modal.rendered) return null;

  return (
    <>
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={onClose} accessibilityLabel="My Build">
      <View style={s.overlay} testID="lab-build-drawer" pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.scrim, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[s.sheet, PAPER_SHADOW.lg, { height: Math.min(height - 24, 860) }, modal.panelStyle]}>
          <View pointerEvents="none" style={s.texture}><PaperTextureLayer tone="cream" opacity={0.45} /></View>
          <View style={s.head}>
            <View style={s.tabs} accessibilityRole="tablist">
              {TABS.map(t => (
                <TactilePressable key={t.id} testID={`lab-drawer-tab-${t.id}`} translateY={0} onPress={() => { sfx('click'); setTab(t.id); }}
                  style={[s.tab, tab === t.id && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }}>
                  <CraftIcon name={t.icon} size={24} />
                  <Text style={[s.tabText, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{t.label}</Text>
                </TactilePressable>
              ))}
            </View>
            <TactilePressable testID="lab-drawer-close" onPress={close} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="lorc/cross-mark" size={18} color={INK} noShadow />
            </TactilePressable>
          </View>
          <ScrollView key={tab} style={s.body} contentContainerStyle={s.content} showsVerticalScrollIndicator={false} testID={tab === 'build' ? 'lab-build-tab-content' : 'lab-breakdown-tab-content'}>
            {tab === 'build'
              ? <BuildTab run={run} fight={fight} when={live ? 'This floor' : 'Last floor'} onReorderWeapon={onReorderWeapon} onOpenDeck={handleOpenDeck}
                  didOf={ref => ({ damage: damage[ref] ?? 0, coins: coins[ref] ?? 0, times: times[ref] ?? 0 })} />
              : <DamageTab run={run} fight={fight} history={history} floor={(live ? live.floor : run.lastFloorNumber) ?? undefined} foe={(live ? live.enemy.name : run.lastFloorEnemyName) ?? undefined} />}
          </ScrollView>
        </Animated.View>
      </View>
    </MotionModal>
    {!onOpenDeck && run.deck && (
      <LabDeckDrawer
        visible={localDeckOpen}
        deck={run.deck}
        drawPile={fight ? (fight as LabFightRuntimeState).deckState?.drawPile : undefined}
        onClose={() => setLocalDeckOpen(false)}
      />
    )}
    </>
  );
};

const LINE = '#DCC9A4';
const SOFT = '#6B5744';
const s = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 },
  scrim: { backgroundColor: 'rgba(30, 20, 12, 0.6)' },
  sheet: { width: '100%', maxWidth: 540, backgroundColor: '#FBF5E6', borderRadius: 24, borderWidth: 2.5, borderBottomWidth: 6, borderColor: PAPER.kraftDark, overflow: 'hidden' },
  texture: { ...StyleSheet.absoluteFillObject },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: '#8A6239', borderBottomWidth: 3, borderBottomColor: '#5B3E20' },
  tabs: { flex: 1, flexDirection: 'row', gap: 6 },
  tab: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 14, backgroundColor: '#E3CFA8' },
  tabOn: { backgroundColor: PAPER.goldLight },
  tabText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  close: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderBottomWidth: 4, borderColor: '#CBB28B' },
  body: { flex: 1, minHeight: 0 },
  content: { padding: 14, paddingBottom: 28, gap: 20 },

  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroText: { flex: 1, minWidth: 0, gap: 6 },
  heroTopRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  heroName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },

  section: { gap: 9 },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  headingText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  headingNote: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: SOFT, fontVariant: ['tabular-nums'] },
  subhead: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: SOFT, marginTop: 2 },
  quiet: { fontFamily: BODY_FONT, fontWeight: '700', color: SOFT },

  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  cell: { width: '16.66%', alignItems: 'center' },
  cell3: { width: '33.33%', alignItems: 'center' },
  cell5: { width: '20%', alignItems: 'center' },
  pic: { padding: 2, borderRadius: 15, borderWidth: 2.5, borderColor: 'transparent' },
  picOn: { borderColor: INK, backgroundColor: PAPER.goldLight },
  picCopied: { borderColor: '#7C3AED' },
  picUnion: { borderColor: '#B45309', backgroundColor: '#FEF3C7' },
  empty: { width: 46, height: 46, margin: 4.5, borderRadius: 12, borderWidth: 1.75, borderStyle: 'dashed', borderColor: '#B59B78' },
  count: { position: 'absolute', right: -3, bottom: -4, paddingHorizontal: 5, borderRadius: 9, backgroundColor: INK },
  unionBadge: { backgroundColor: '#92400E' },
  branchA: { backgroundColor: '#0F766E' },
  branchB: { backgroundColor: '#9A3412' },
  countText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  branchPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#EDE9FE', borderWidth: 1, borderColor: '#7C3AED' },
  branchPillUnion: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  branchPillText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#4C1D95' },

  deckCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 15,
    backgroundColor: '#FFFAEE',
    borderWidth: 1.75,
    borderBottomWidth: 3.5,
    borderColor: '#CBB28B',
  },
  deckIconWrap: { width: 38, height: 38, borderRadius: 11, backgroundColor: '#EDE9FE', alignItems: 'center', justifyContent: 'center' },
  deckCol: { flex: 1, minWidth: 0, gap: 2 },
  deckTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  deckSub: { fontFamily: BODY_FONT, fontWeight: '700', color: SOFT },
  deckArrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#0F6B62' },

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
  detailBtn: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  statHot: { borderWidth: 2, borderColor: '#C2410C' },
  statLabel: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#4A3826' },
  statValue: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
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
  stepSays: { gap: 3, paddingVertical: 9, paddingHorizontal: 11, marginVertical: 6, borderRadius: 12, backgroundColor: '#F6EBD2' },
  stepCause: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
});

export default LabBuildDrawer;
