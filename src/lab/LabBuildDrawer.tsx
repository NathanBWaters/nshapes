/**
 * Your Build, in three pages. It is the one button beside Fight, so everything you may want to look up is in here:
 *
 *  Build:   the hero, the weapons (3, 6 or 9 places), the items, your numbers, and what feeds what.
 *  Deck:    how many cards of each kind (`LabDeckTab.tsx`), then every card, the most changed first (`LabDeckCards.tsx`).
 *  Damage:  the shared damage story, then every Set you made: its cards, its sum, and each thing that added to it.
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
import type { Card as CardType } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getBigBrainHudPips } from './bigBrainEngine';
import { getLabFighterPassive, LAB_RARITIES } from './catalog';
import { buildLabFloorDamageStory } from './damageStory';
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
import { gainWords } from './growth';
import { LabBullets, labSourceCopy } from './LabBullets';
import { dealtBy } from './credit';
import { tellChain, whoIs } from './story';
import type { ChangedDeckCard } from './deckChanges';
import { LabDeckReading } from './LabDeckCards';
import { LabDeckTab } from './LabDeckTab';
import {
  LabEffectGlyphs,
  LabItemArt,
  LabItemCard,
  LabPriceTag,
  LabSentence,
  labItemInfo,
  labUnionItemInfo,
  labWeaponSlotInfo,
  type LabItemKind,
} from './LabItemCard';
import { cardTabs, LabCardTab } from './LabCardTab';
import { explainSlot, useItemExplain, type ExplainedItem } from './LabItemExplain';
import { canFuseWeaponSlots, normalizeWeaponSlots, type LabComposedUnion } from './unions';
import type { ChainStep, LabAttrId, LabAttrMeta, LabBullets as Bullets, LabFightState, LabMatchRecord, LabRunState, LabWeaponSlot } from './types';

export type LabDrawerTab = 'build' | 'deck' | 'breakdown';

export interface LabBuildDrawerProps {
  /** In a party's fight the clock does not wait for anybody who reads. */
  clockRuns?: boolean;
  visible: boolean;
  initialTab: LabDrawerTab;
  run: LabRunState;
  fight: LabFightState | null;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  /** Two weapons into one. Only in the Shop, for who knows it. */
  onFuseWeapons?: (uidA: string, uidB: string) => void;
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
  return (
    <TactilePressable testID={`lab-build-stat-${attr.id}`} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 3, bottom: 3 }}
      style={[s.stat, { backgroundColor: attr.bg }, hot && s.statHot, on && s.statOn]} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${attr.label} ${value}. What it means`}>
      <Icon name={attr.icon} size={17} color={attr.color} noShadow />
      <Text style={[s.statLabel, { fontSize: scaleText(12.5, textScale) }]}>{attr.label.replace(/ %$/, '')}</Text>
      <Text style={[s.statValue, { fontSize: scaleText(14, textScale) }]}>{value}</Text>
    </TactilePressable>
  );
};

/** What this card brought to its Set besides its shape. */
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
    return labItemInfo('weapon', id, run.evolvedWeapons.includes(id), branch)?.bullets ?? step.causeText;
  }
  if (kind === 'relic') return labItemInfo('relic', id, false)?.bullets ?? step.causeText;
  if (kind === 'fighter') return labHeroBullets(run.fighter);
  return whoIs(step.sourceRef)?.does ?? (step.sourceRef === 'board' ? 'A Set deals 12 damage before anything is added' : step.causeText);
};

const StepRule: React.FC<{ rule: Bullets | string }> = ({ rule }) => (typeof rule === 'string' ? <LabSentence text={rule} size={13.5} /> : <LabBullets bullets={rule} size={13.5} />);

/** Every two weapons on the belt that can become one. */
export const fusablePairs = (run: LabRunState): { a: LabWeaponSlot; b: LabWeaponSlot; union: LabComposedUnion; fee: number }[] => {
  const slots = normalizeWeaponSlots(run);
  return slots.flatMap((a, i) => slots.slice(i + 1).flatMap(b => {
    const can = canFuseWeaponSlots(a, b, run);
    return can.ok && can.union ? [{ a, b, union: can.union, fee: can.fee }] : [];
  }));
};

const BuildTab: React.FC<{
  run: LabRunState;
  fight: LabFightState | null;
  didOf: (ref: string) => Did;
  when: string;
  onReorderWeapon?: (from: number, to: number) => void;
  onFuseWeapons?: (uidA: string, uidB: string) => void;
  onExplain: (item: ExplainedItem) => void;
}> = ({ run, fight, didOf, when, onReorderWeapon, onFuseWeapons, onExplain }) => {
  const textScale = useTextScale();
  const slots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const maxWeapons = maxLabWeaponsFor(run);
  const [open, setOpen] = useState<string | null>(() => (slots[0] ? `slot:${slots[0].uid}` : null));
  const [more, setMore] = useState(false);
  const [word, setWord] = useState<LabAttrId | null>(null);
  const summary = useMemo(() => summarizeLabBuild(run, fight), [run, fight]);
  const attrs = useMemo(() => getVisibleLabAttributes(run, fight, summary.stats, null), [run, fight, summary.stats]);
  const gift = getLabFighterPassive(run.fighter);
  const copied = new Set(getUnderstudyTargets(run));
  const understudy = understudyStatus(run);
  const canReorder = Boolean(onReorderWeapon) && slots.length >= 2;
  const pairs = useMemo(() => (onFuseWeapons ? fusablePairs(run) : []), [onFuseWeapons, run]);
  const odds = run.phase === 'shop' ? run.shop?.rarityOdds : undefined;

  // Dynamic belt cell width: Panda 3-slot (33.3%), Default 6-slot (16.66%), Raccoon 9-slot (5+4 -> 20%)
  const weaponCellStyle = maxWeapons <= 3 ? s.cell3 : maxWeapons > 6 ? s.cell5 : s.cell;

  const seenWeaponIds = new Set<string>();
  const weaponPicture = (slot: LabWeaponSlot, idx: number) => {
    const resolved = labWeaponSlotInfo(run, slot);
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

  const withInfo = (about: ExplainedItem | undefined, card: React.ReactNode) => (
    <View style={cardTabs.row}>
      <View style={cardTabs.card}>{card}</View>
      {about && (
        <View style={cardTabs.column}>
          <LabCardTab testID="lab-build-why" icon="why" word="Info" tone="why" onPress={() => onExplain(about)} accessibilityLabel={`How ${about.item.name} works`} />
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
    const { item, evolved, branch, isUnion } = resolved;
    const branchLabel = isUnion
      ? 'Fused Union'
      : branch === 'B'
        ? 'Branch B · Payoff'
        : branch === 'A'
          ? 'Branch A · Engine'
          : null;
    return withInfo(explainSlot(run, slot),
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
    return withInfo({ item },
      <LabItemCard item={item} layout="row" testID="lab-build-reading"
        footer={
          <>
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

  return (
    <>
      <View style={s.hero}>
        <FighterAvatar character={run.fighter} size={76} mood="idle" lightweight paperCutout showStandeeBase />
        <View style={s.heroText}>
          <Text style={[s.heroName, { fontSize: scaleText(17, textScale) }]}>{gift.title}</Text>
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

      {pairs.length > 0 && (
        <View style={s.section} testID="lab-build-fuse">
          <Heading text="Fuse two into one" />
          {pairs.map(({ a, b, union, fee }) => {
            const can = run.coins >= fee;
            const parents = [a, b].map(sl => labItemInfo('weapon', sl.id, false)?.name).filter(Boolean).join(' + ');
            return (
              <View key={`${a.uid}-${b.uid}`} style={s.fuse}>
                <Text style={[s.quiet, { fontSize: scaleText(13.5, textScale) }]}>{parents}</Text>
                <LabItemCard testID={`lab-build-fuse-${a.id}-${b.id}`} layout="row" density="compact" evolved item={labUnionItemInfo(union)} disabled={!can} dimmed={!can}
                  price={<LabPriceTag coins={fee} tone={can ? 'gold' : 'cant'} />} onPress={() => onFuseWeapons?.(a.uid, b.uid)} accessibilityLabel={`Fuse ${parents} into ${union.name} for ${fee} coins`} />
              </View>
            );
          })}
        </View>
      )}

      <View style={s.section} testID="lab-build-relics">
        <Heading text="Items" note={run.relics.length ? String(run.relics.length) : undefined} />
        {summary.groupedRelics.length ? (
          <View style={s.grid}>{summary.groupedRelics.map(r => relicPicture(r.id, r.count))}</View>
        ) : <Text style={[s.quiet, { fontSize: scaleText(13.5, textScale) }]}>None yet. The Shop sells them.</Text>}
        {readingRelic()}
        {/* Items that want one Set after another: which one is next. */}
        {fight && getBigBrainHudPips(run, fight).map(want => {
          const item = labItemInfo('relic', want.relicId, false);
          const says = want.status === 'complete' ? 'Done!' : want.status === 'missed_floor' ? 'Not on this floor any more' : `Next: ${want.nextLabel}`;
          return (
            <View key={want.id} style={s.want} testID={`lab-build-next-${want.id}`} accessible accessibilityLabel={`${want.name}. ${says}. ${want.progress} of ${want.target}`}>
              {item && <LabItemArt item={item} size={28} />}
              <Text style={[s.wantText, { fontSize: scaleText(14, textScale) }]}>{says}</Text>
              {want.target > 1 && <Text style={[s.quiet, { fontSize: scaleText(13.5, textScale) }]}>{want.progress} of {want.target}</Text>}
            </View>
          );
        })}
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
            {tellChain(set.steps).map((step, i) => {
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

export const LabBuildDrawer: React.FC<LabBuildDrawerProps> = ({ visible, initialTab, run, fight, onReorderWeapon, onFuseWeapons, onClose, clockRuns = false }) => {
  const textScale = useTextScale();
  const { width, height } = useWindowDimensions();
  const insets = usePWASafeAreaInsets();
  const [tab, setTab] = useState<LabDrawerTab>(initialTab);
  const [picked, setPicked] = useState<ChangedDeckCard | null>(null);
  const [readingH, setReadingH] = useState(0);
  const modal = useModalMotion(visible);
  const live = fight && fight.matchHistory.length > 0 ? fight : null;
  const history = live?.matchHistory ?? run.lastFloorHistory ?? [];
  const damage = live ? dealtBy(run, live) : run.lastFloorSourceDamage ?? {};
  const coins = live?.sourceCoins ?? run.lastFloorSourceCoins ?? {};
  const times = live?.sourceTriggers ?? run.lastFloorSourceTriggers ?? {};
  const close = () => { sfx('click'); onClose(); };
  const { explain, page: explainPage } = useItemExplain({ topInset: insets.top, bottomInset: insets.bottom, clockRuns });

  const padTop = Math.max(16, insets.top + 14);
  const padBottom = Math.max(16, insets.bottom + 14);
  const padLeft = Math.max(10, insets.left + 8);
  const padRight = Math.max(10, insets.right + 8);
  const sheetHeight = Math.min(Math.max(0, height - padTop - padBottom), 820);

  useEffect(() => { if (visible) { setTab(initialTab); setPicked(null); } }, [visible, initialTab]);
  useAndroidBackHandler(() => { onClose(); return true; }, visible);
  if (!modal.rendered) return null;

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={onClose} accessibilityLabel="Your Build">
      <View
        style={[
          s.overlay,
          { paddingTop: padTop, paddingBottom: padBottom, paddingLeft: padLeft, paddingRight: padRight },
        ]}
        testID="lab-build-drawer"
        pointerEvents={modal.closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.scrim, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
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
              ? <BuildTab run={run} fight={fight} when={live ? 'This floor' : 'Last floor'} onReorderWeapon={onReorderWeapon} onFuseWeapons={onFuseWeapons} onExplain={explain}
                  didOf={ref => ({ damage: damage[ref] ?? 0, coins: coins[ref] ?? 0, times: times[ref] ?? 0 })} />
              : tab === 'deck'
              ? <LabDeckTab deck={run.deck ?? []} drawPile={fight && run.phase === 'fight' ? (fight as LabFightRuntimeState).deckState?.drawPile : undefined}
                  picked={picked} onPick={setPicked} />
              : <DamageTab run={run} fight={fight} history={history} floor={(live ? live.floor : run.lastFloorNumber) ?? undefined} foe={(live ? live.enemy.name : run.lastFloorEnemyName) ?? undefined} />}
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

  fuse: { gap: 4 },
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
