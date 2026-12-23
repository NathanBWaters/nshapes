/**
 * Summit Peak — "My Summit Build" Inventory + Adventure-Style Match Breakdown Receipt & Damage Graph.
 *
 * Two crisp top tabs in a single warm papercraft companion sheet:
 *  1. `MY BUILD` — Hero + innate passive, visual Active Synergy Loops (`Links -> Coins -> Blast`),
 *     live Summit Stats & +/- Modifiers, Weapons Belt (X/6) with packed papercraft art, and
 *     Rarity-grouped Relics with stack counts, rarity filter pills, and live floor DMG/coin/trigger attribution.
 *  2. `BREAKDOWN` — Shared Adventure `<BattleDamageStory>` animated stacked-area SVG damage graph +
 *     ranked weapon/source bars, clickable 3 real `<Card>` components with card-trait inspector,
 *     equation bar, step-by-step expandable causal rows explaining every weapon/relic/passive,
 *     plus a sleek compact Coin Engines Strip when any source generated coins.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Card from '@/components/Card';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { PaperRibbon, PaperTextureLayer, WashiTape, WeaponArtIcon } from '@/components/papercraft';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import { CreamPanel, ExpandCaret, bs } from '@/adventure/components/battleShared';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW, RADIUS, concentricRadius } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import type { AttributeName, Card as CardType } from '@/types';
import {
  getLabFighterPassive,
  LAB_ATTR_MAP,
  LAB_RARITIES,
  LAB_RARITY_MAP,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import { buildLabFloorDamageStory, describeLabDamageSource } from './damageStory';
import {
  formatLabStatValue,
  getUnderstudyTargets,
  getVisibleLabAttributes,
  isLabStatOverflow,
  LAB_MAX_WEAPONS,
  LAB_VOICE_MAP,
  summarizeLabBuild,
} from './engine';
import { LabScopeBadge, LabScopeLegend } from './LabScopeBadge';
import type { ChainStep, LabAttrId, LabEffectScope, LabFightState, LabMatchRecord, LabRarity, LabRunState } from './types';

export type LabDrawerTab = 'build' | 'breakdown';

export interface LabBuildDrawerProps {
  visible: boolean;
  initialTab: LabDrawerTab;
  run: LabRunState;
  fight: LabFightState | null;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  onClose: () => void;
}

const CARD_RADIUS = concentricRadius(RADIUS.sheet, 8);
const CHIP_RADIUS = concentricRadius(CARD_RADIUS, 4);

const COLOR_LABEL: Record<CardType['color'], string> = {
  red: 'Orange',
  green: 'Blue',
  purple: 'Purple',
};

const SHAPE_LABEL: Record<CardType['shape'], string> = {
  oval: 'Circle',
  diamond: 'Triangle',
  squiggle: 'Bolt',
};

const SHADING_LABEL: Record<CardType['shading'], string> = {
  solid: 'Solid',
  striped: 'Striped',
  open: 'Outline',
};

const describeCardTraits = (card: CardType, activeAttrs: readonly AttributeName[]): string => {
  const parts: string[] = [];
  if (activeAttrs.includes('number')) parts.push(`${card.number}`);
  if (activeAttrs.includes('shading')) parts.push(SHADING_LABEL[card.shading]);
  if (activeAttrs.includes('color')) parts.push(COLOR_LABEL[card.color]);
  if (activeAttrs.includes('shape')) parts.push(SHAPE_LABEL[card.shape] + (activeAttrs.includes('number') && card.number > 1 ? 's' : ''));
  return parts.length > 0 ? parts.join(' ') : `${COLOR_LABEL[card.color]} ${SHAPE_LABEL[card.shape]}`;
};

const collectCardTags = (card: CardType, slotPower: number): string[] => {
  const tags: string[] = [];
  if (slotPower > 0) tags.push(`+${slotPower} Slot`);
  if ((card.bonusPoints ?? 0) > 0) tags.push(`+${card.bonusPoints} Power`);
  if ((card.bonusMoney ?? 0) > 0) tags.push(`+${card.bonusMoney}¢`);
  if (card.holo) tags.push('Holo ×1.5');
  if (card.chest) tags.push(`Chest +${card.chest}`);
  if (card.bounty) tags.push(`Piñata +${card.bounty}`);
  if (card.marked || card.magnet) tags.push('Marked');
  return tags;
};

interface StepRuleDetail {
  eyebrow: string;
  title: string;
  rarity?: LabRarity;
  scope?: LabEffectScope;
  bridge?: string;
  tradeoff?: string;
  body: string;
  accent: string;
}

const resolveStepRuleDetail = (step: ChainStep, run: LabRunState): StepRuleDetail => {
  if (step.sourceRef.startsWith('weapon:')) {
    const wid = step.sourceRef.slice(7);
    const w = LAB_WEAPON_MAP.get(wid);
    if (w) {
      const evolved = run.evolvedWeapons.includes(wid);
      return {
        eyebrow: evolved ? 'EVOLVED WEAPON' : w.isBoardShaper ? 'BOARD SHAPER WEAPON' : 'WEAPON',
        title: evolved ? `${w.evoName} (${w.name})` : w.name,
        rarity: w.rarity,
        scope: w.scope,
        tradeoff: w.tradeoffLabel,
        body: evolved ? w.evoSummary : w.summary,
        accent: w.accent,
      };
    }
  }
  if (step.sourceRef.startsWith('relic:')) {
    const rid = step.sourceRef.slice(6);
    const r = LAB_RELIC_MAP.get(rid);
    if (r) {
      const stacks = run.relics.filter(id => id === rid).length;
      return {
        eyebrow: stacks > 1 ? `CONVERTER RELIC · ×${stacks} STACKS` : 'CONVERTER RELIC',
        title: r.name,
        rarity: r.rarity,
        scope: r.scope,
        bridge: r.bridgeLabel,
        tradeoff: r.tradeoffLabel,
        body: r.summary,
        accent: r.accent,
      };
    }
  }
  if (step.sourceRef.startsWith('fighter:')) {
    const fp = getLabFighterPassive(run.fighter);
    return {
      eyebrow: `HERO PASSIVE · ${fp.badge.toUpperCase()}`,
      title: `${run.fighter} · ${fp.title}`,
      scope: fp.scope,
      body: fp.summary,
      accent: fp.accent,
    };
  }
  return {
    eyebrow: 'CORE SET MATCH',
    title: step.sourceName,
    body: 'Every valid 3-card Set scores 12 base damage + Card Power + permanent Board-Slot Power, multiplied by Holo cards, 4-Trait bonuses, and any active lane multipliers.',
    accent: step.accent,
  };
};

const tempWaveBonusForAttr = (id: LabAttrId, stats: ReturnType<typeof summarizeLabBuild>['stats']): number => {
  switch (id) {
    case 'blast': return stats.tempBlastBonusPct;
    case 'fire': return stats.tempFireBonusPct;
    case 'laser': return stats.tempLaserBonusPct;
    case 'ricochet': return stats.tempRicochetBonusPct;
    case 'echo': return stats.tempEchoBonusPct;
    case 'crit': return stats.tempCritBonusPct;
    default: return 0;
  }
};

interface CoinEngineRow {
  sourceRef: string;
  label: string;
  weaponArtId?: string;
  icon: IconName;
  accent: string;
  coins: number;
  triggers: number;
}

const buildCoinEngines = (
  run: LabRunState,
  sourceCoins: Record<string, number>,
  sourceTriggers: Record<string, number>
): CoinEngineRow[] => {
  const rows: CoinEngineRow[] = [];
  for (const [key, coins] of Object.entries(sourceCoins)) {
    if (coins <= 0) continue;
    const triggers = sourceTriggers[key] ?? 0;

    if (key === 'board') {
      rows.push({
        sourceRef: key,
        label: 'Core Matches & Slots',
        icon: 'lorc/crown-coin',
        accent: '#B45309',
        coins,
        triggers,
      });
    } else if (key.startsWith('weapon:')) {
      const wid = key.slice(7);
      const w = LAB_WEAPON_MAP.get(wid);
      const evo = run.evolvedWeapons.includes(wid);
      rows.push({
        sourceRef: key,
        label: w ? (evo ? w.evoName : w.name) : wid,
        weaponArtId: LAB_VOICE_MAP[wid] ?? wid,
        icon: w?.icon ?? 'lorc/crown-coin',
        accent: w?.accent ?? '#0F766E',
        coins,
        triggers,
      });
    } else if (key.startsWith('relic:')) {
      const rid = key.slice(6);
      const r = LAB_RELIC_MAP.get(rid);
      rows.push({
        sourceRef: key,
        label: r?.name ?? rid,
        icon: r?.icon ?? 'lorc/gems',
        accent: r?.accent ?? '#7C3AED',
        coins,
        triggers,
      });
    } else if (key.startsWith('fighter:')) {
      const fp = getLabFighterPassive(run.fighter);
      rows.push({
        sourceRef: key,
        label: `${run.fighter} (${fp.title})`,
        icon: fp.icon,
        accent: fp.accent,
        coins,
        triggers,
      });
    } else {
      rows.push({
        sourceRef: key,
        label: key,
        icon: 'lorc/crown-coin',
        accent: '#A16207',
        coins,
        triggers,
      });
    }
  }
  return rows.sort((a, b) => (b.coins - a.coins) || (b.triggers - a.triggers));
};

const stepChipSpec = (step: ChainStep): { label: string; bg: string } => {
  if (step.damageDelta > 0 && step.coinsDelta > 0) {
    if (step.isSuperCrit) {
      return { label: `×3 CRIT +${step.damageDelta} · +${step.coinsDelta}¢`, bg: '#7C3AED' };
    }
    if (step.isCrit) {
      return { label: `CRIT ×2 +${step.damageDelta} · +${step.coinsDelta}¢`, bg: '#D97706' };
    }
    return { label: `+${step.damageDelta} · +${step.coinsDelta}¢`, bg: '#0F766E' };
  }
  if (step.damageDelta > 0) {
    if (step.isSuperCrit) {
      return { label: `×3 CRIT +${step.damageDelta}`, bg: '#7C3AED' };
    }
    if (step.isCrit) {
      return { label: `CRIT ×2 +${step.damageDelta}`, bg: '#D97706' };
    }
    return { label: `+${step.damageDelta}`, bg: step.kind === 'match' ? PAPER.teal : '#C24E1A' };
  }
  if (step.coinsDelta > 0) {
    return { label: `+${step.coinsDelta}¢`, bg: '#A16207' };
  }
  if (step.kind === 'heal') {
    return { label: '+1 ♥', bg: '#15803D' };
  }
  return { label: step.badge.length <= 13 ? step.badge : 'PROC', bg: '#6D28D9' };
};

export const LabBuildDrawer: React.FC<LabBuildDrawerProps> = ({
  visible,
  initialTab,
  run,
  fight,
  onReorderWeapon,
  onClose,
}) => {
  const [tab, setTab] = useState<LabDrawerTab>(initialTab);
  const [rarityFilter, setRarityFilter] = useState<LabRarity | 'all'>('all');
  const [selectedMatchIdx, setSelectedMatchIdx] = useState(0);
  const [openCardIdx, setOpenCardIdx] = useState<number | null>(null);
  const [openStepId, setOpenStepId] = useState<string | null>(null);

  // Pull live floor match history while fighting, or preserved last floor history in Shop / Recap!
  const matchHistory: LabMatchRecord[] = useMemo(() => {
    if (fight && fight.matchHistory.length > 0) return fight.matchHistory;
    return run.lastFloorHistory ?? [];
  }, [fight, run.lastFloorHistory]);

  const sourceDamage = useMemo(
    () => (fight && fight.matchHistory.length > 0 ? fight.sourceDamage : run.lastFloorSourceDamage ?? {}),
    [fight, run.lastFloorSourceDamage]
  );
  const sourceCoins = useMemo(
    () => (fight && fight.matchHistory.length > 0 ? fight.sourceCoins : run.lastFloorSourceCoins ?? {}),
    [fight, run.lastFloorSourceCoins]
  );
  const sourceTriggers = useMemo(
    () => (fight && fight.matchHistory.length > 0 ? fight.sourceTriggers : run.lastFloorSourceTriggers ?? {}),
    [fight, run.lastFloorSourceTriggers]
  );

  const historyFloorNum = fight && fight.matchHistory.length > 0 ? fight.floor : run.lastFloorNumber;
  const historyEnemyName = fight && fight.matchHistory.length > 0 ? fight.enemy.name : run.lastFloorEnemyName;

  useEffect(() => {
    if (!visible) return;
    setTab(initialTab);
    setRarityFilter('all');
    setSelectedMatchIdx(Math.max(0, matchHistory.length - 1));
    setOpenCardIdx(null);
    setOpenStepId(null);
  }, [visible, initialTab, matchHistory.length]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose]);

  const summary = useMemo(() => summarizeLabBuild(run, fight), [run, fight]);
  const visibleAttrs = useMemo(
    () => getVisibleLabAttributes(run, fight, summary.stats, null),
    [run, fight, summary.stats]
  );
  const fighterPassive = useMemo(() => getLabFighterPassive(run.fighter), [run.fighter]);
  const floorStory = useMemo(
    () => buildLabFloorDamageStory(run, matchHistory, historyFloorNum, historyEnemyName),
    [run, matchHistory, historyFloorNum, historyEnemyName]
  );
  const coinEngines = useMemo(
    () => buildCoinEngines(run, sourceCoins, sourceTriggers),
    [run, sourceCoins, sourceTriggers]
  );

  if (!visible) return null;

  const clampedMatchIdx = Math.max(0, Math.min(matchHistory.length - 1, selectedMatchIdx));
  const currentMatch: LabMatchRecord | null = matchHistory[clampedMatchIdx] ?? null;

  const filteredRelics = rarityFilter === 'all'
    ? summary.groupedRelics
    : summary.groupedRelics.filter(r => r.def.rarity === rarityFilter);

  const fighterRef = `fighter:${run.fighter}`;
  const fighterDmg = sourceDamage[fighterRef] ?? 0;
  const fighterCoins = sourceCoins[fighterRef] ?? 0;
  const fighterTrigs = sourceTriggers[fighterRef] ?? 0;

  const totalCoinEngines = coinEngines.reduce((sum, row) => sum + row.coins, 0);

  return (
    <View style={st.backdrop} testID="lab-build-drawer">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close build and breakdown drawer" />

      <View style={[st.sheet, PAPER_SHADOW.lg]}>
        <PaperTextureLayer tone="cream" opacity={0.45} borderRadius={18} />

        {/* Drawer Top Bar */}
        <View style={st.sheetHeader}>
          <View style={st.sheetTitleRow}>
            <Icon name={tab === 'build' ? 'lorc/gems' : 'lorc/scroll-unfurled'} size={17} color="#B45309" noShadow />
            <Text style={st.sheetTitle} numberOfLines={1}>
              {tab === 'build' ? 'MY SUMMIT BUILD' : 'MATCH BREAKDOWN RECEIPT'}
            </Text>
          </View>
          {fight && (
            <View style={st.pausedBadge} testID="lab-drawer-paused-badge">
              <Text style={st.pausedBadgeText}>PAUSED</Text>
            </View>
          )}
          <TactilePressable
            testID="lab-drawer-close"
            onPress={() => { sfx('click'); onClose(); }}
            style={st.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Close drawer"
          >
            <Icon name="lorc/cross-mark" size={14} color={INK} noShadow />
          </TactilePressable>
        </View>

        {/* Two Top Tabs: MY BUILD | BREAKDOWN */}
        <View style={st.tabRow}>
          <TactilePressable
            testID="lab-drawer-tab-build"
            onPress={() => { sfx('click'); setTab('build'); }}
            style={[st.tabBtn, tab === 'build' && st.tabBtnActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'build' }}
          >
            <Icon name="lorc/gems" size={14} color={tab === 'build' ? '#FFFDF7' : INK} noShadow />
            <Text style={[st.tabText, tab === 'build' && st.tabTextActive]} numberOfLines={1}>
              MY BUILD ({summary.totalItems})
            </Text>
          </TactilePressable>

          <TactilePressable
            testID="lab-drawer-tab-breakdown"
            onPress={() => { sfx('click'); setTab('breakdown'); }}
            style={[st.tabBtn, tab === 'breakdown' && st.tabBtnActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'breakdown' }}
          >
            <Icon name="lorc/scroll-unfurled" size={14} color={tab === 'breakdown' ? '#FFFDF7' : INK} noShadow />
            <Text style={[st.tabText, tab === 'breakdown' && st.tabTextActive]} numberOfLines={1}>
              BREAKDOWN{matchHistory.length > 0 ? ` (${matchHistory.length})` : ''}
            </Text>
          </TactilePressable>
        </View>

        {/* ── TAB 1: MY SUMMIT BUILD INVENTORY ── */}
        {tab === 'build' && (
          <ScrollView
            style={st.bodyScroll}
            contentContainerStyle={st.bodyContent}
            showsVerticalScrollIndicator={false}
            testID="lab-build-tab-content"
          >
            {/* 1. Hero & Innate Passive */}
            <View style={[st.heroCard, { borderColor: `${fighterPassive.accent}88` }]}>
              <View style={st.heroAvatarWrap}>
                <FighterAvatar character={run.fighter} size={48} mood="idle" lightweight paperCutout />
              </View>
              <View style={st.heroInfoCol}>
                <View style={st.heroTitleLine}>
                  <Text style={[st.heroName, { color: fighterPassive.accent }]} numberOfLines={1}>
                    {run.fighter} · {fighterPassive.title}
                  </Text>
                  <LabScopeBadge scope={fighterPassive.scope} compact />
                </View>
                <Text style={st.itemDesc}>{fighterPassive.summary}</Text>
                {(fighterDmg > 0 || fighterCoins > 0 || fighterTrigs > 0) && (
                  <View style={st.contribRow}>
                    {fighterDmg > 0 && <Text style={st.contribDmg}>{fighterDmg} DMG</Text>}
                    {fighterCoins > 0 && <Text style={st.contribCoin}>+{fighterCoins}¢</Text>}
                    {fighterTrigs > 0 && <Text style={st.contribTrig}>{fighterTrigs}× fired</Text>}
                  </View>
                )}
              </View>
            </View>

            {/* 2. How Your Build Connects (Synergy Loops) */}
            <View style={st.section} testID="lab-build-loops">
              <View style={st.sectionHeadRow}>
                <Text style={st.sectionLabel}>HOW YOUR BUILD CONNECTS</Text>
                <Text style={st.sectionMeta}>Floor {run.floor} · {run.coins}¢ · {run.hearts}/{run.maxHearts} ♥</Text>
              </View>
              {summary.activeLoops.length > 0 ? (
                <View style={st.loopsList}>
                  {summary.activeLoops.map(loop => (
                    <View
                      key={loop.id}
                      style={[st.loopCard, loop.isCycle && st.loopCardCycle]}
                    >
                      <View style={st.loopNodesRow}>
                        {loop.isCycle && (
                          <View style={st.cycleBadge}>
                            <Icon name="lorc/cycle" size={10} color="#FFFDF7" noShadow />
                            <Text style={st.cycleBadgeText}>LOOP</Text>
                          </View>
                        )}
                        {loop.nodes.map((attrId, ni) => {
                          const meta = LAB_ATTR_MAP[attrId];
                          return (
                            <React.Fragment key={`${loop.id}-${ni}`}>
                              {ni > 0 && <Text style={st.loopArrow}>→</Text>}
                              <View style={[st.loopNodePill, { backgroundColor: meta.bg, borderColor: `${meta.color}66` }]}>
                                <Icon name={meta.icon} size={11} color={meta.color} noShadow />
                                <Text style={[st.loopNodeText, { color: meta.color }]}>{meta.short}</Text>
                              </View>
                            </React.Fragment>
                          );
                        })}
                      </View>
                      <Text style={st.loopItemsText} numberOfLines={1}>
                        via {loop.items.join(' + ')}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={st.emptyInline}>
                  <Text style={st.emptyInlineText}>
                    Buy Converter Relics in the Shop to wire attributes into self-feeding loops!
                  </Text>
                </View>
              )}
            </View>

            {/* 3. Live Summit Stats (Clearly Split: Carries All Run vs This Wave Only!) */}
            <View style={st.section} testID="lab-build-stats">
              <Text style={st.sectionLabel}>SUMMIT STATS &amp; MODIFIERS</Text>
              <LabScopeLegend />
              {(() => {
                const runAttrs = visibleAttrs.filter(a => a.persistence === 'run');
                const waveAttrs = visibleAttrs.filter(a => a.persistence === 'wave');
                return (
                  <View style={st.statsSplitWrap}>
                    {runAttrs.length > 0 && (
                      <View style={st.statsSubGroup}>
                        <Text style={st.statsSubLabelRun}>CARRIES ALL RUN</Text>
                        <View style={st.statsGrid}>
                          {runAttrs.map(attr => {
                            const val = formatLabStatValue(attr.id, summary.stats, fight, Boolean(fight));
                            const overflow = isLabStatOverflow(attr.id, summary.stats);
                            const waveAdd = fight ? tempWaveBonusForAttr(attr.id, summary.stats) : 0;
                            return (
                              <View
                                key={attr.id}
                                style={[
                                  st.statPill,
                                  { backgroundColor: attr.bg, borderColor: overflow ? '#EA580C' : `${attr.color}66` },
                                  overflow && st.statPillOverflow,
                                ]}
                              >
                                <Icon name={attr.icon} size={12} color={attr.color} noShadow />
                                <Text style={[st.statPillLabel, { color: attr.color }]}>{attr.short}</Text>
                                <Text style={st.statPillVal}>{val}</Text>
                                {waveAdd > 0 && (
                                  <View style={st.waveSubTag}>
                                    <Text style={st.waveSubTagText}>+{waveAdd}%w</Text>
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    )}
                    {waveAttrs.length > 0 && (
                      <View style={st.statsSubGroup}>
                        <Text style={st.statsSubLabelWave}>THIS WAVE ONLY (RESETS NEXT FLOOR)</Text>
                        <View style={st.statsGrid}>
                          {waveAttrs.map(attr => {
                            const val = formatLabStatValue(attr.id, summary.stats, fight, Boolean(fight));
                            return (
                              <View
                                key={attr.id}
                                style={[
                                  st.statPill,
                                  st.statPillWave,
                                  { backgroundColor: attr.bg, borderColor: '#0284C7' },
                                ]}
                              >
                                <Icon name={attr.icon} size={12} color={attr.color} noShadow />
                                <Text style={[st.statPillLabel, { color: attr.color }]}>{attr.short}</Text>
                                <Text style={st.statPillVal}>{val}</Text>
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    )}
                    {summary.stats.slotPowerTotal > 0 && (
                      <Text style={st.slotHardenHint}>
                        Slot Power forged mid-fight hardens 40% permanently after each wave (Shop Blueprint slots stay 100%).
                      </Text>
                    )}
                  </View>
                );
              })()}
              {summary.modifiers.length > 0 && (
                <View style={st.modifiersWrap}>
                  {summary.modifiers.map(mod => (
                    <View
                      key={mod.id}
                      style={[st.modChip, mod.tone === 'tradeoff' ? st.modChipTradeoff : st.modChipGood]}
                    >
                      <Text style={[st.modChipLabel, mod.tone === 'tradeoff' ? st.modTextTradeoff : st.modTextGood]}>
                        {mod.label}: {mod.value}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* 4. Weapons Belt (with ◀/▶ Reordering & Understudy Copy Indicator!) */}
            <View style={st.section} testID="lab-build-weapons">
              <View style={st.sectionHeadRow}>
                <Text style={st.sectionLabel}>WEAPONS BELT ({summary.weapons.length} / {LAB_MAX_WEAPONS})</Text>
                <Text style={st.sectionMeta}>{run.evolvedWeapons.length} evolved</Text>
              </View>
              <View style={st.itemList}>
                {(() => {
                  const underTargets = new Set(getUnderstudyTargets(run));
                  const canReorder = Boolean(onReorderWeapon) && summary.weapons.length >= 2;
                  return summary.weapons.map(({ id, def, evolved }, idx) => {
                    const rm = LAB_RARITY_MAP[def.rarity];
                    const ref = `weapon:${id}`;
                    const dmg = sourceDamage[ref] ?? 0;
                    const coins = sourceCoins[ref] ?? 0;
                    const trigs = sourceTriggers[ref] ?? 0;
                    const isCopied = underTargets.has(id);
                    let underStatus: { text: string; warn: boolean } | null = null;
                    if (id === 'understudy') {
                      const leftId = idx > 0 ? run.weapons[idx - 1] : null;
                      const rightId = evolved && idx + 1 < run.weapons.length ? run.weapons[idx + 1] : null;
                      const leftName = leftId ? (LAB_WEAPON_MAP.get(leftId)?.name ?? leftId) : null;
                      const rightName = rightId ? (LAB_WEAPON_MAP.get(rightId)?.name ?? rightId) : null;
                      if (leftName && rightName) underStatus = { text: `⇄ COPIES ${leftName} + ${rightName}`, warn: false };
                      else if (leftName) underStatus = { text: `← COPIES ${leftName}`, warn: false };
                      else if (rightName) underStatus = { text: `→ COPIES ${rightName}`, warn: false };
                      else underStatus = { text: '⚠ MOVE RIGHT', warn: true };
                    }
                    return (
                      <View
                        key={id}
                        testID={`lab-build-weapon-${id}`}
                        style={[
                          st.itemCard,
                          { borderColor: evolved || isCopied ? '#7C3AED' : rm.border, borderWidth: evolved || isCopied || def.rarity >= 3 ? 2 : 1.5 },
                          evolved && st.itemCardEvolved,
                        ]}
                      >
                        <View style={[st.itemIconBox, { backgroundColor: rm.bg, borderColor: rm.border }]}>
                          <WeaponArtIcon weaponId={LAB_VOICE_MAP[id] ?? id} fallbackIcon={def.icon} size={24} color={def.accent} />
                        </View>
                        <View style={st.itemCol}>
                          <View style={st.itemTopRow}>
                            <Text style={st.itemName} numberOfLines={1}>
                              {evolved ? def.evoName : def.name}
                            </Text>
                            <LabScopeBadge scope={def.scope} compact />
                            <View style={[st.rarityPill, { backgroundColor: rm.bg, borderColor: rm.border }]}>
                              <Text style={[st.rarityPillText, { color: rm.color }]}>{rm.short}</Text>
                            </View>
                            {evolved && (
                              <View style={st.evoPill}>
                                <Icon name="delapouite/sparkles" size={9} color="#FFFDF7" noShadow />
                                <Text style={st.evoPillText}>EVO</Text>
                              </View>
                            )}
                            {isCopied && (
                              <View style={st.copiedPill}>
                                <Text style={st.copiedPillText}>COPIED ×2</Text>
                              </View>
                            )}
                          </View>
                          <Text style={st.itemDesc}>{evolved ? def.evoSummary : def.summary}</Text>
                          <View style={st.itemFooterRow}>
                            {underStatus && (
                              <View
                                testID="lab-understudy-status"
                                style={[st.understudyBadge, underStatus.warn && st.understudyBadgeWarn]}
                              >
                                <Text style={[st.understudyBadgeText, underStatus.warn && st.understudyBadgeTextWarn]}>
                                  {underStatus.text}
                                </Text>
                              </View>
                            )}
                            {def.tradeoffLabel && (
                              <View style={st.tradeoffMini}>
                                <Text style={st.tradeoffMiniText}>{def.tradeoffLabel}</Text>
                              </View>
                            )}
                            {canReorder && (
                              <View style={st.drawerReorderRow}>
                                <TactilePressable
                                  testID={`lab-build-weapon-move-left-${idx}`}
                                  disabled={idx === 0}
                                  onPress={() => onReorderWeapon?.(idx, idx - 1)}
                                  style={[st.drawerReorderBtn, idx === 0 && st.drawerReorderDisabled]}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Move ${def.name} left`}
                                >
                                  <Text style={st.drawerReorderText}>◀</Text>
                                </TactilePressable>
                                <TactilePressable
                                  testID={`lab-build-weapon-move-right-${idx}`}
                                  disabled={idx >= summary.weapons.length - 1}
                                  onPress={() => onReorderWeapon?.(idx, idx + 1)}
                                  style={[st.drawerReorderBtn, idx >= summary.weapons.length - 1 && st.drawerReorderDisabled]}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Move ${def.name} right`}
                                >
                                  <Text style={st.drawerReorderText}>▶</Text>
                                </TactilePressable>
                              </View>
                            )}
                            {(dmg > 0 || coins > 0 || trigs > 0) && (
                              <View style={st.contribRow}>
                                {dmg > 0 && <Text style={st.contribDmg}>{dmg} DMG</Text>}
                                {coins > 0 && <Text style={st.contribCoin}>+{coins}¢</Text>}
                                {trigs > 0 && <Text style={st.contribTrig}>{trigs}×</Text>}
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  });
                })()}
              </View>
            </View>

            {/* 5. Relics & Converters Inventory (Rarity-Sorted + Filterable!) */}
            <View style={st.section} testID="lab-build-relics">
              <View style={st.sectionHeadRow}>
                <Text style={st.sectionLabel}>RELICS &amp; CONVERTERS ({run.relics.length})</Text>
                <Text style={st.sectionMeta}>{summary.groupedRelics.length} unique</Text>
              </View>

              {/* Rarity Filter Bar (great when collecting 10+ items!) */}
              {summary.groupedRelics.length > 0 && (
                <View style={st.filterRow}>
                  <TactilePressable
                    testID="lab-rarity-filter-all"
                    onPress={() => { sfx('click'); setRarityFilter('all'); }}
                    style={[st.filterPill, rarityFilter === 'all' && st.filterPillActive]}
                  >
                    <Text style={[st.filterPillText, rarityFilter === 'all' && st.filterPillTextActive]}>
                      ALL ({run.relics.length})
                    </Text>
                  </TactilePressable>
                  {[...LAB_RARITIES].reverse().map(rm => {
                    const cnt = summary.groupedRelics
                      .filter(r => r.def.rarity === rm.tier)
                      .reduce((s, r) => s + r.count, 0);
                    if (cnt === 0) return null;
                    const active = rarityFilter === rm.tier;
                    return (
                      <TactilePressable
                        key={rm.tier}
                        testID={`lab-rarity-filter-${rm.tier}`}
                        onPress={() => { sfx('click'); setRarityFilter(active ? 'all' : rm.tier); }}
                        style={[
                          st.filterPill,
                          { backgroundColor: active ? rm.color : rm.bg, borderColor: rm.border },
                        ]}
                      >
                        <Text style={[st.filterPillText, { color: active ? '#FFFDF7' : rm.color }]}>
                          {rm.label.slice(0, 3).toUpperCase()} {cnt}
                        </Text>
                      </TactilePressable>
                    );
                  })}
                </View>
              )}

              {filteredRelics.length > 0 ? (
                <View style={st.itemList}>
                  {filteredRelics.map(({ id, def, count }) => {
                    const rm = LAB_RARITY_MAP[def.rarity];
                    const ref = `relic:${id}`;
                    const dmg = sourceDamage[ref] ?? 0;
                    const coins = sourceCoins[ref] ?? 0;
                    const trigs = sourceTriggers[ref] ?? 0;
                    return (
                      <View
                        key={id}
                        testID={`lab-build-relic-${id}`}
                        style={[
                          st.itemCard,
                          { borderColor: rm.border, borderWidth: def.rarity >= 3 ? 2 : 1.5 },
                        ]}
                      >
                        <View style={[st.itemIconBox, { backgroundColor: rm.bg, borderColor: rm.border }]}>
                          <Icon name={def.icon} size={18} color={def.accent} noShadow />
                          {count > 1 && (
                            <View style={st.stackCorner}>
                              <Text style={st.stackCornerText}>×{count}</Text>
                            </View>
                          )}
                        </View>
                        <View style={st.itemCol}>
                          <View style={st.itemTopRow}>
                            <Text style={st.itemName} numberOfLines={1}>{def.name}</Text>
                            <LabScopeBadge scope={def.scope} compact />
                            <View style={[st.rarityPill, { backgroundColor: rm.bg, borderColor: rm.border }]}>
                              <Text style={[st.rarityPillText, { color: rm.color }]}>{rm.label.toUpperCase()}</Text>
                            </View>
                          </View>
                          <Text style={st.itemDesc}>{def.summary}</Text>
                          <View style={st.itemFooterRow}>
                            <View style={[st.bridgePill, { borderColor: `${def.accent}66` }]}>
                              <Text style={[st.bridgePillText, { color: def.accent }]}>{def.bridgeLabel}</Text>
                            </View>
                            {def.tradeoffLabel && (
                              <View style={st.tradeoffMini}>
                                <Text style={st.tradeoffMiniText}>{def.tradeoffLabel}</Text>
                              </View>
                            )}
                            {(dmg > 0 || coins > 0 || trigs > 0) && (
                              <View style={st.contribRow}>
                                {dmg > 0 && <Text style={st.contribDmg}>{dmg} DMG</Text>}
                                {coins > 0 && <Text style={st.contribCoin}>+{coins}¢</Text>}
                                {trigs > 0 && <Text style={st.contribTrig}>{trigs}×</Text>}
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={st.emptyInline}>
                  <Text style={st.emptyInlineText}>
                    No relics collected yet — visit the Shop after clearing Floor 1!
                  </Text>
                </View>
              )}
            </View>
          </ScrollView>
        )}

        {/* ── TAB 2: ADVENTURE-STYLE MATCH BREAKDOWN RECEIPT ── */}
        {tab === 'breakdown' && (
          <ScrollView
            style={st.bodyScroll}
            contentContainerStyle={st.bodyContent}
            showsVerticalScrollIndicator={false}
            testID="lab-breakdown-tab-content"
          >
            {currentMatch ? (
              <>
                {/* 0. Shared Adventure BattleDamageStory — Cumulative Stacked-Area SVG Graph + Per-Weapon Bars */}
                {floorStory.totalDamage > 0 && (
                  <BattleDamageStory
                    story={floorStory}
                    defaultExpanded
                    title="WEAPON DAMAGE GRAPH"
                    slotBonus={fight?.slotPower ?? run.slotPower}
                    resolveSourceCopy={src => describeLabDamageSource(src.id, run)}
                    testID="lab-damage-story"
                    muted
                  />
                )}

                {/* Floor Context + Match Selector Strip */}
                <View style={st.section}>
                  <View style={st.sectionHeadRow}>
                    <Text style={st.sectionLabel}>
                      {historyFloorNum ? `FLOOR ${historyFloorNum}` : 'CURRENT FLOOR'}
                      {historyEnemyName ? ` · ${historyEnemyName.toUpperCase()}` : ''}
                    </Text>
                    <Text style={st.sectionMeta}>{matchHistory.length} match{matchHistory.length === 1 ? '' : 'es'}</Text>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={st.matchPickerRow}
                  >
                    {matchHistory.map((m, idx) => {
                      const active = idx === clampedMatchIdx;
                      return (
                        <TactilePressable
                          key={`m-${m.matchNum}`}
                          testID={`lab-breakdown-match-${m.matchNum}`}
                          onPress={() => {
                            sfx('click');
                            setSelectedMatchIdx(idx);
                            setOpenCardIdx(null);
                            setOpenStepId(null);
                          }}
                          style={[
                            st.matchChip,
                            active && st.matchChipActive,
                            m.foeDefeated && !active && st.matchChipKo,
                          ]}
                        >
                          <Text style={[st.matchChipNum, active && st.matchChipTextActive]}>
                            #{m.matchNum}
                          </Text>
                          <Text style={[st.matchChipDmg, active && st.matchChipTextActive]}>
                            {m.totalDamage} DMG{m.foeDefeated ? ' ★' : ''}
                          </Text>
                        </TactilePressable>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Papercraft Match Breakdown Receipt (styled after Adventure `MatchBreakdownReceipt.tsx`!) */}
                <View style={st.receiptHost} testID="lab-match-receipt">
                  <WashiTape variant="cream" angle={-2} width={48} height={12} style={st.receiptTape} />
                  <CreamPanel borderColor={PAPER.kraftDark} contentStyle={st.receiptInner}>
                    {/* 1. Clickable 3 Real Cards Strip */}
                    <View style={st.cardsWrap}>
                      <View style={st.cardsRow}>
                        {currentMatch.cards.map((card, i) => {
                          const slotPwr = currentMatch.slotPowers[i] ?? 0;
                          const tags = collectCardTags(card, slotPwr);
                          const isOpen = openCardIdx === i;
                          return (
                            <TactilePressable
                              key={`${currentMatch.matchNum}-c-${i}`}
                              testID={`lab-receipt-card-${i}`}
                              pressScale={0.97}
                              translateY={1}
                              accessibilityRole="button"
                              accessibilityState={{ expanded: isOpen }}
                              onPress={() => {
                                sfx('click');
                                setOpenCardIdx(isOpen ? null : i);
                              }}
                              style={[st.cardPick, isOpen && st.cardPickActive]}
                            >
                              <View style={st.cardSlot}>
                                <Card card={card} onClick={() => {}} disabled isPaused />
                              </View>
                              <Text style={[st.cardSubVal, (slotPwr > 0 || (card.bonusPoints ?? 0) > 0) && st.cardSubValHot]} numberOfLines={1}>
                                Slot #{(currentMatch.matchedSlots[i] ?? i) + 1}
                              </Text>
                              {tags.length > 0 && (
                                <View style={st.cardTagsWrap}>
                                  {tags.slice(0, 2).map(tg => (
                                    <View key={tg} style={st.cardTagPill}>
                                      <Text style={st.cardTagText} numberOfLines={1}>{tg}</Text>
                                    </View>
                                  ))}
                                </View>
                              )}
                            </TactilePressable>
                          );
                        })}
                      </View>
                      <Text style={st.cardTapHint}>
                        {openCardIdx !== null ? 'Tap card again to hide details' : 'Tap any card to inspect its traits, slot power & badges'}
                      </Text>

                      <AnimatedDisclosure
                        visible={openCardIdx !== null && Boolean(currentMatch.cards[openCardIdx])}
                        travelY={5}
                        testID={openCardIdx !== null ? `lab-receipt-card-detail-${openCardIdx}` : undefined}
                      >
                        {openCardIdx !== null && currentMatch.cards[openCardIdx] && (() => {
                          const c = currentMatch.cards[openCardIdx];
                          const sIdx = currentMatch.matchedSlots[openCardIdx] ?? openCardIdx;
                          const sPwr = currentMatch.slotPowers[openCardIdx] ?? 0;
                          const tags = collectCardTags(c, sPwr);
                          return (
                            <View style={bs.dashedBox}>
                              <Text style={st.detailTitle}>
                                {describeCardTraits(c, currentMatch.activeAttributes)} · Board Slot #{sIdx + 1}
                              </Text>
                              <Text style={st.detailBody}>
                                Active traits this match: {currentMatch.activeAttributes.map(a => a.toUpperCase()).join(' · ')}
                              </Text>
                              {tags.length > 0 ? (
                                tags.map(t => (
                                  <Text key={t} style={st.detailBullet}>• {t}</Text>
                                ))
                              ) : (
                                <Text style={st.detailBullet}>• Standard card (contributes to the 12 base Set damage)</Text>
                              )}
                            </View>
                          );
                        })()}
                      </AnimatedDisclosure>

                      <View style={st.ledgerDivider} />
                    </View>

                    {/* 2. Receipt Header Ribbon + Equation Summary Bar */}
                    <View style={st.headRow}>
                      <PaperRibbon
                        label={`HOW MATCH #${currentMatch.matchNum} HIT`}
                        tone="cream"
                        size="xs"
                        notches="right"
                        stitched
                        style={st.titleRibbon}
                        textStyle={st.ribbonText}
                      />
                      <Text style={st.tapHint} numberOfLines={1}>tap any step for rule</Text>
                    </View>

                    {(() => {
                      const baseStepDmg = currentMatch.steps[0]?.damageDelta ?? 0;
                      const chainBonusDmg = Math.max(0, currentMatch.totalDamage - baseStepDmg);
                      return (
                        <View style={st.eqBar} testID="lab-receipt-equation">
                          <View style={[st.eqPill, { backgroundColor: PAPER.teal }]}>
                            <Text style={st.eqPillText}>Set {baseStepDmg}</Text>
                          </View>
                          {chainBonusDmg > 0 && (
                            <>
                              <Text style={st.eqOp}>+</Text>
                              <View style={[st.eqPill, { backgroundColor: '#C24E1A' }]}>
                                <Text style={st.eqPillText}>Chains +{chainBonusDmg}</Text>
                              </View>
                            </>
                          )}
                          <Text style={st.eqOp}>=</Text>
                          <Text style={st.eqTotal}>{currentMatch.totalDamage} DMG</Text>
                          {currentMatch.totalCoins > 0 && (
                            <View style={[st.eqPill, { backgroundColor: '#A16207' }]}>
                              <Text style={st.eqPillText}>+{currentMatch.totalCoins}¢</Text>
                            </View>
                          )}
                          {currentMatch.foeDefeated && (
                            <View style={[st.eqPill, { backgroundColor: '#7C3AED' }]}>
                              <Text style={st.eqPillText}>KO!</Text>
                            </View>
                          )}
                        </View>
                      );
                    })()}

                    {/* Match Special Badges + HP Delta */}
                    <View style={st.matchMetaRow}>
                      {currentMatch.isAllSameEverything && (
                        <View style={st.specialTagCyan} testID="lab-receipt-clone-trio">
                          <Text style={st.specialTagText}>CLONE TRIO</Text>
                        </View>
                      )}
                      {currentMatch.isAllUnique && (
                        <View style={st.specialTagPurple}><Text style={st.specialTagText}>ALL-UNIQUE</Text></View>
                      )}
                      {currentMatch.isRainbow && !currentMatch.isAllUnique && (
                        <View style={st.specialTagTeal}><Text style={st.specialTagText}>RAINBOW</Text></View>
                      )}
                      {currentMatch.isAllBolts && (
                        <View style={st.specialTagGold}><Text style={st.specialTagText}>ALL-BOLT</Text></View>
                      )}
                      <Text style={st.hpDeltaText}>
                        Enemy HP: {currentMatch.foeHpBefore} → {currentMatch.foeHpAfter}
                      </Text>
                    </View>

                    {/* 3. Expandable Step-by-Step Causal Rows */}
                    <View style={st.rowsList}>
                      {currentMatch.steps.map((step, sIdx) => {
                        const isOpen = openStepId === step.id;
                        const chip = stepChipSpec(step);
                        const detail = resolveStepRuleDetail(step, run);
                        return (
                          <View key={step.id} style={st.stepRowWrap}>
                            <TactilePressable
                              testID={`lab-receipt-step-${sIdx}`}
                              onPress={() => {
                                sfx('click');
                                setOpenStepId(isOpen ? null : step.id);
                              }}
                              style={[st.scoreRow, isOpen && st.scoreRowOpen]}
                              accessibilityRole="button"
                              accessibilityState={{ expanded: isOpen }}
                            >
                              <View style={[st.scoreChip, { backgroundColor: chip.bg }]}>
                                <Text style={st.scoreChipText} numberOfLines={1}>{chip.label}</Text>
                              </View>
                              <Icon name={step.icon} size={15} color={step.accent} noShadow />
                              <View style={st.rowTextCol}>
                                <Text style={st.scoreLabel} numberOfLines={1}>
                                  {sIdx + 1}. {step.sourceName}
                                </Text>
                                <Text style={st.scoreNote} numberOfLines={2}>{step.causeText}</Text>
                              </View>
                              <ExpandCaret open={isOpen} />
                            </TactilePressable>

                            <AnimatedDisclosure
                              visible={isOpen}
                              travelY={4}
                              style={st.stepDetailWrap}
                              testID={`lab-receipt-step-detail-${sIdx}`}
                            >
                              <View style={bs.dashedBox}>
                                <View style={st.detailHeadRow}>
                                  <Text style={[st.detailEyebrow, { color: detail.accent }]} numberOfLines={1}>
                                    {detail.eyebrow}
                                  </Text>
                                  <View style={st.detailBadgeGroup}>
                                    {detail.scope && <LabScopeBadge scope={detail.scope} compact />}
                                    {detail.rarity && (
                                      <View
                                        style={[
                                          st.rarityPill,
                                          {
                                            backgroundColor: LAB_RARITY_MAP[detail.rarity].bg,
                                            borderColor: LAB_RARITY_MAP[detail.rarity].border,
                                          },
                                        ]}
                                      >
                                        <Text style={[st.rarityPillText, { color: LAB_RARITY_MAP[detail.rarity].color }]}>
                                          {LAB_RARITY_MAP[detail.rarity].label.toUpperCase()}
                                        </Text>
                                      </View>
                                    )}
                                  </View>
                                </View>
                                <Text style={st.detailTitle}>{detail.title}</Text>
                                <Text style={st.detailBody}>{detail.body}</Text>
                                {detail.bridge && (
                                  <Text style={st.detailBullet}>• Bridge: {detail.bridge}</Text>
                                )}
                                {detail.tradeoff && (
                                  <Text style={st.detailTradeoff}>• Trade-off: {detail.tradeoff}</Text>
                                )}
                              </View>
                            </AnimatedDisclosure>
                          </View>
                        );
                      })}
                    </View>
                  </CreamPanel>
                </View>

                {/* 4. Compact Coin Engines Strip (only shown if any source generated coins this floor) */}
                {coinEngines.length > 0 && (
                  <View style={st.section} testID="lab-coin-engines">
                    <View style={st.sectionHeadRow}>
                      <Text style={st.sectionLabel}>COIN ENGINES</Text>
                      <Text style={st.coinStripTotal}>+{totalCoinEngines}¢</Text>
                    </View>
                    <View style={st.coinStripWrap}>
                      {coinEngines.map(row => (
                        <View key={row.sourceRef} style={st.coinEngineChip}>
                          {row.weaponArtId ? (
                            <WeaponArtIcon weaponId={row.weaponArtId} fallbackIcon={row.icon} size={15} color={row.accent} />
                          ) : (
                            <Icon name={row.icon} size={13} color={row.accent} noShadow />
                          )}
                          <Text style={st.coinEngineName} numberOfLines={1}>{row.label}</Text>
                          <Text style={st.coinEngineAmt}>+{row.coins}¢</Text>
                          {row.triggers > 0 && <Text style={st.coinEngineTrig}>{row.triggers}×</Text>}
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </>
            ) : (
              <View style={st.emptyCard}>
                <Icon name="lorc/scroll-unfurled" size={28} color="#B45309" noShadow />
                <Text style={st.emptyTitle}>No Matches Recorded Yet</Text>
                <Text style={st.emptyBody}>
                  Match your first 3-card Set on the board, then tap the chain total or Receipt button to see a complete card-by-card &amp; step-by-step breakdown!
                </Text>
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(30, 20, 12, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 14,
    zIndex: 300,
  },
  sheet: {
    position: 'relative',
    width: '100%',
    maxWidth: 500,
    maxHeight: '92%',
    flexShrink: 1,
    backgroundColor: '#FBF5E6',
    borderRadius: 18,
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: PAPER.kraftDark,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 8,
    borderBottomWidth: 1.2,
    borderBottomColor: '#E2D2B4',
  },
  sheetTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.4,
  },
  pausedBadge: {
    backgroundColor: '#FEF3C7',
    borderRadius: 6,
    borderWidth: 1.2,
    borderColor: '#D97706',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pausedBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: '#92400E',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#FFFDF7',
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#F3E7CC',
    borderBottomWidth: 1.2,
    borderBottomColor: '#DFCFAF',
  },
  tabBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: '#FFFDF7',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
  },
  tabBtnActive: {
    backgroundColor: '#0F766E',
    borderColor: '#134E4A',
  },
  tabText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.3,
  },
  tabTextActive: {
    color: '#FFFDF7',
  },
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    padding: 12,
    paddingBottom: 22,
    gap: 12,
  },
  // ── MY BUILD TAB ──
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFDF7',
    borderRadius: 13,
    borderWidth: 1.8,
    padding: 10,
  },
  heroAvatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: PAPER.cream,
    borderWidth: 1.2,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  heroTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  heroName: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
  },
  smallTag: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  smallTagText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
  },
  section: {
    gap: 6,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  sectionLabel: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.inkMuted,
  },
  sectionMeta: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: '#6B5237',
  },
  loopsList: {
    gap: 6,
  },
  loopCard: {
    backgroundColor: '#FFFDF7',
    borderRadius: 11,
    borderWidth: 1.4,
    borderColor: '#D6C4A6',
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 4,
  },
  loopCardCycle: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
    borderWidth: 1.8,
  },
  loopNodesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  cycleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#D97706',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  cycleBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  loopNodePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 7,
    borderWidth: 1.2,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  loopNodeText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
  },
  loopArrow: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.inkMuted,
  },
  loopItemsText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#5A442C',
  },
  statsSplitWrap: {
    gap: 7,
  },
  statsSubGroup: {
    gap: 4,
  },
  statsSubLabelRun: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#92400E',
  },
  statsSubLabelWave: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: '#075985',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    borderWidth: 1.2,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  statPillWave: {
    borderStyle: 'dashed',
  },
  waveSubTag: {
    backgroundColor: '#E0F2FE',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 0.5,
    borderWidth: 1,
    borderColor: '#0284C7',
  },
  waveSubTagText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#075985',
  },
  slotHardenHint: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
  detailBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  statPillOverflow: {
    borderWidth: 2,
  },
  statPillLabel: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
  },
  statPillVal: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  modifiersWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  modChip: {
    borderRadius: 6,
    borderWidth: 1.2,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  modChipGood: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  modChipTradeoff: {
    backgroundColor: '#FFF1F2',
    borderColor: '#E11D48',
  },
  modChipLabel: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
  },
  modTextGood: {
    color: '#065F46',
  },
  modTextTradeoff: {
    color: '#9F1239',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  filterPill: {
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: PAPER.kraftRim,
    backgroundColor: '#FFFDF7',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  filterPillActive: {
    backgroundColor: INK,
    borderColor: INK,
  },
  filterPillText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: INK,
  },
  filterPillTextActive: {
    color: '#FFFDF7',
  },
  itemList: {
    gap: 7,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: '#FFFDF7',
    borderRadius: 12,
    padding: 9,
  },
  itemCardEvolved: {
    backgroundColor: '#F5F3FF',
  },
  itemIconBox: {
    position: 'relative',
    width: 36,
    height: 36,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stackCorner: {
    position: 'absolute',
    right: -5,
    bottom: -5,
    backgroundColor: INK,
    borderRadius: 999,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
  },
  stackCornerText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  itemCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  itemName: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: INK,
  },
  rarityPill: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  rarityPillText: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '900',
  },
  evoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#7C3AED',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  evoPillText: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  shaperPill: {
    backgroundColor: '#E0F2FE',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#0284C7',
    paddingHorizontal: 4.5,
    paddingVertical: 1,
  },
  shaperPillText: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '900',
    color: '#0369A1',
  },
  itemDesc: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
    color: '#3F3022',
  },
  itemFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  bridgePill: {
    backgroundColor: '#FAF5E8',
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  bridgePillText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
  },
  tradeoffMini: {
    backgroundColor: '#FFE4E6',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#BE123C',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  tradeoffMiniText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#9F1239',
  },
  contribRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  contribDmg: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: '#B45309',
  },
  contribCoin: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: '#A16207',
  },
  contribTrig: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
  },
  emptyInline: {
    backgroundColor: '#FFFDF7',
    borderRadius: 10,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: '#D6C4A6',
    padding: 10,
  },
  emptyInlineText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
    textAlign: 'center',
  },
  // ── BREAKDOWN TAB (Adventure Receipt Style) ──
  matchPickerRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 1,
  },
  matchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFDF7',
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  matchChipActive: {
    backgroundColor: INK,
    borderColor: INK,
  },
  matchChipKo: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  matchChipNum: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.inkMuted,
  },
  matchChipDmg: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  matchChipTextActive: {
    color: '#FFFDF7',
  },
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
  receiptInner: {
    padding: 10,
    gap: 8,
  },
  cardsWrap: {
    gap: 5,
  },
  cardsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardPick: {
    flex: 1,
    maxWidth: 110,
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
  cardSlot: {
    width: 56,
    height: 75,
  },
  cardSubVal: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  cardSubValHot: {
    color: PAPER.teal,
  },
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
  cardTagText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: INK,
  },
  cardTapHint: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    color: PAPER.inkMuted,
    textAlign: 'center',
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
    maxWidth: '68%',
  },
  ribbonText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: INK,
  },
  tapHint: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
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
    fontSize: 10.5,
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
  matchMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  specialTagPurple: {
    backgroundColor: '#EDE9FE',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#7C3AED',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  specialTagTeal: {
    backgroundColor: '#CCFBF1',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#0D9488',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  specialTagGold: {
    backgroundColor: '#FEF3C7',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#CA8A04',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  specialTagText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: INK,
  },
  hpDeltaText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: '#7F1D1D',
    fontVariant: ['tabular-nums'],
  },
  rowsList: {
    gap: 6,
  },
  stepRowWrap: {
    gap: 4,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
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
    minWidth: 50,
    maxWidth: 108,
    borderRadius: CHIP_RADIUS,
    borderWidth: 1.25,
    borderColor: PAPER.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
    flexShrink: 0,
  },
  scoreChipText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10.5,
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
    fontSize: 12.5,
    fontWeight: '800',
    color: INK,
  },
  scoreNote: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
  stepDetailWrap: {
    paddingLeft: 4,
  },
  detailHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  detailEyebrow: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  detailTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  detailBody: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 16.5,
    color: INK,
  },
  detailBullet: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    lineHeight: 15.5,
    color: PAPER.inkMuted,
  },
  detailTradeoff: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    lineHeight: 15.5,
    fontWeight: '800',
    color: '#9F1239',
  },
  coinStripTotal: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: '#A16207',
    fontVariant: ['tabular-nums'],
  },
  coinStripWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  coinEngineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    backgroundColor: '#FFFBEB',
    borderRadius: 9,
    borderWidth: 1.25,
    borderColor: '#EAB308',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
  },
  coinEngineName: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  coinEngineAmt: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: '#A16207',
    fontVariant: ['tabular-nums'],
  },
  coinEngineTrig: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#FFFDF7',
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftRim,
    padding: 20,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  emptyBody: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 17.5,
    color: PAPER.inkMuted,
    textAlign: 'center',
  },
  specialTagCyan: {
    backgroundColor: '#0E7490',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  copiedPill: {
    backgroundColor: '#6D28D9',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  copiedPillText: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  understudyBadge: {
    backgroundColor: '#EDE9FE',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#7C3AED',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  understudyBadgeWarn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  understudyBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: '#5B21B6',
  },
  understudyBadgeTextWarn: {
    color: '#92400E',
  },
  drawerReorderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  drawerReorderBtn: {
    width: 24,
    height: 20,
    borderRadius: 6,
    backgroundColor: '#F1EFE7',
    borderWidth: 1,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerReorderDisabled: {
    opacity: 0.3,
  },
  drawerReorderText: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: INK,
  },
});

export default LabBuildDrawer;
