/**
 * Field Guide & Per-Weapon Evolution Codex (Rules / Fighters / Evolutions / Critters).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { ManilaTabs, PaperRibbon, PaperSticker, PaperSurface, PaperTextureLayer, WashiTape, type ManilaTabItem, type PaperSurfaceTone } from '@/components/papercraft';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { FighterAvatar } from '@/components/fighters';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useColorblind } from '@/utils/cardColors';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCREEN_SHIFT, STAGGER, reducedFadeMs, reducedStaggerDelay, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { sfx } from '@/audio';
import type { AdventureSave, MechanicDef, UnlockableFeature } from '../types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '../data/armory';
import { LEVELS, PRACTICE_LEVELS, isPathHidden } from '../data/levels';
import { FIGHTERS } from '../data/fighters';
import { getPassive } from '../data/passives';
import { MECHANICS } from '../data/mechanics';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon } from '../data/evolutions';
import { CAMPAIGN_FEATURES } from '../data/features';
import { unlockHint, unlockSource } from '../data/rewards';
import { buildAdaptiveEvolutionMechanic, evolutionsMechanicId } from '../lessons';
import { equippedEvolutionOf, isBiomeOpen, isMechanicKnown, swapLensSlotsOf } from '../progress';
import { SWAP_LENSES } from '../swaps/catalog';
import type { SwapLensDef } from '../swaps/types';
import { buildWeaponEvolutionVM, type WeaponEvolutionVM } from '../ui/evolutionViewModel';
import { SYNERGY_ATTR_META } from '../ui/synergyMeta';
import CritterGallery, { collectGalleryFoes } from './CritterGallery';
import { EvoRichText } from './EvoRichText';
import LockedEvolutionCard from './LockedEvolutionCard';
import MechanicIntro from './MechanicIntro';
import { Silhouette } from './rewards';
import { RotatingCaret } from './armoryHudShared';
import { HubPlate } from './storybookChrome';
import { AnimatedDisclosure, INK, PopIn, TONE, TactilePressable } from './ui';

interface Entry { m: MechanicDef; where: string; known: boolean }
interface Props {
  save: AdventureSave;
  onClose: () => void;
  onReplayWalkthrough?: () => void;
  onJumpToBounty?: (bountyId: string) => void;
}
type GuideTab = 'mechanics' | 'fighters' | 'evolutions' | 'critters';
type EvoFilter = 'all' | 'unlocked' | 'discovered' | 'locked';

const TAB_TITLE: Record<GuideTab, string> = {
  mechanics: 'FIELD GUIDE', fighters: 'FIGHTERS', evolutions: 'EVOLUTIONS', critters: 'CRITTER GALLERY',
};
const TAB_ORDER: Record<GuideTab, number> = {
  mechanics: 0, fighters: 1, evolutions: 2, critters: 3,
};

interface WeaponEvoGroup {
  weaponId: string; weaponName: string; ownedWeapon: boolean;
  unlockedCount: number; totalCount: number;
  items: { vm: WeaponEvolutionVM; unlocked: boolean; discovered: boolean; equipped: boolean }[];
}

export interface SwapLensGuideEntry {
  lens: SwapLensDef;
  owned: boolean;
  equippedWeaponName: string | null;
  slotLabel: string;
  unlockHintText: string | null;
}

const LENS_SLOT_LABEL: Record<SwapLensDef['slot'], string> = {
  base_trigger: 'TRIGGER SWAP',
  evo_condition: 'EVOLUTION GOAL SWAP',
  trait: 'TRAIT SWAP',
};

/** Pure selector for Field Guide's 12-Lens Collection (owned details vs. `isPathHidden`-safe locked hints). */
export const buildSwapLensGuideEntries = (save: AdventureSave): SwapLensGuideEntry[] => {
  const ownedSet = new Set(save.unlockedSwapLenses ?? []);
  return SWAP_LENSES.map(lens => {
    const owned = ownedSet.has(lens.id);
    const binding = save.equippedSwapLenses?.[lens.id];
    const equippedWeaponName = binding ? (armoryBaseWeapon(binding.weaponId)?.name ?? binding.weaponId) : null;
    return {
      lens,
      owned,
      equippedWeaponName,
      slotLabel: LENS_SLOT_LABEL[lens.slot],
      unlockHintText: owned ? null : unlockHint({ kind: 'swap_lens', id: lens.id }, save),
    };
  });
};

const featureEntry = (save: AdventureSave, id: UnlockableFeature): Entry => {
  const feature = CAMPAIGN_FEATURES[id];
  const source = unlockSource({ kind: 'feature', id });
  const where = !source || source.via === 'bounty' ? '' : source.via === 'clear' ? `${source.level.id}+` : source.level.id;
  return { m: MECHANICS[feature.mechanic], where, known: save[feature.saveFlag] };
};

const levelReached = (save: AdventureSave, id: string, includePlays = false): boolean =>
  (includePlays && (save.plays[id] ?? 0) > 0) || Boolean(save.clearedLevels?.includes(id)) || (save.stars[id] ?? 0) >= 1;

const NoteCard: React.FC<{
  testID?: string; tapeVariant: React.ComponentProps<typeof WashiTape>['variant']; tapeAngle: number; tapeWidth: number;
  tapeHeight?: number; tapeOpacity: number; tapeLeft?: boolean; tone?: PaperSurfaceTone; borderColor?: string;
  ribbonTone: React.ComponentProps<typeof PaperRibbon>['tone']; ribbonIcon: IconName; ribbonLabel: string; children: React.ReactNode;
}> = ({ testID, tapeVariant, tapeAngle, tapeWidth, tapeHeight = 12, tapeOpacity, tapeLeft, tone = 'cream', borderColor = PAPER.kraftRim, ribbonTone, ribbonIcon, ribbonLabel, children }) => (
  <View style={st.noteHost} testID={testID}>
    <WashiTape variant={tapeVariant} angle={tapeAngle} width={tapeWidth} height={tapeHeight} opacity={tapeOpacity} style={tapeLeft ? st.noteTapeLeft : st.noteTape} />
    <PaperSurface tone={tone} stitched stitchInset={4} elevation="sm" radius={12} borderWidth={1.75} borderColor={borderColor} style={st.cardLedge} contentStyle={st.howCard}>
      <PaperRibbon tone={ribbonTone} size="xs" notches="right" stitched icon={ribbonIcon} label={ribbonLabel} />
      {children}
    </PaperSurface>
  </View>
);

const FieldGuide: React.FC<Props> = ({ save, onClose, onReplayWalkthrough, onJumpToBounty }) => {
  const insets = useSafeAreaInsets();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<GuideTab>('mechanics');
  const [open, setOpen] = useState<MechanicDef | null>(null);
  const [evoQuery, setEvoQuery] = useState('');
  const [evoFilter, setEvoFilter] = useState<EvoFilter>('all');
  const [expandedEvos, setExpandedEvos] = useState<Partial<Record<string, boolean>>>({});

  const prevTabRef = useRef<GuideTab>(tab);
  const tabO = useSharedValue(1);
  const tabX = useSharedValue(0);
  useEffect(() => {
    if (prevTabRef.current === tab) return;
    const dir = TAB_ORDER[tab] >= TAB_ORDER[prevTabRef.current] ? 1 : -1;
    prevTabRef.current = tab;
    cancelAnimation(tabO);
    cancelAnimation(tabX);
    tabO.value = reduced ? 0.35 : 0.2;
    tabO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
    if (reduced) {
      tabX.value = 0;
    } else {
      tabX.value = dir * SCREEN_SHIFT.compactPx;
      tabX.value = withTiming(0, { duration: MS.feedback, easing: EASE.enterSoft });
    }
    return () => { cancelAnimation(tabO); cancelAnimation(tabX); };
  }, [tab, reduced, tabO, tabX]);
  const tabAnimStyle = useAnimatedStyle(() => ({
    opacity: tabO.value,
    transform: [{ translateX: tabX.value }],
  }));

  const evoId = evolutionsMechanicId();
  const unlockedEvoSet = useMemo(() => new Set(save.unlockedWeaponEvolutions ?? []), [save.unlockedWeaponEvolutions]);
  const discoveredEvoSet = useMemo(() => new Set(save.discoveredEvolutions ?? []), [save.discoveredEvolutions]);
  const ownedWeaponSet = useMemo(() => new Set(save.armory ?? []), [save.armory]);
  const evoKnown = unlockedEvoSet.size > 0 || discoveredEvoSet.size > 0;
  const labTier = save.upgrades?.evolution_lab ?? 0;

  const entries: Entry[] = [];
  const candidates: (Entry | null)[] = [
    ...LEVELS.map(l => ({ m: MECHANICS[l.introduces], where: isPathHidden(l, save) ? 'Secret path' : l.id, known: isMechanicKnown(save, l.introduces) })),
    ...PRACTICE_LEVELS.filter(l => isMechanicKnown(save, l.introduces)).map(l => ({ m: MECHANICS[l.introduces], where: 'Practice', known: true })),
    ...FIGHTERS.map(f => ({ m: MECHANICS[f.signature], where: 'Fighter', known: save.unlockedFighters.includes(f.name) })),
    featureEntry(save, 'coins'), featureEntry(save, 'workshop'),
    evoId ? { m: MECHANICS[evoId], where: 'Evolutions', known: evoKnown } : null,
    MECHANICS.evo_counter ? { m: MECHANICS.evo_counter, where: 'Evolutions', known: evoKnown } : null,
    featureEntry(save, 'bounties'),
    featureEntry(save, 'swaps'),
    MECHANICS.set_parry ? { m: MECHANICS.set_parry, where: '1-8', known: isMechanicKnown(save, 'set_parry') || levelReached(save, '1-8', true) } : null,
    MECHANICS.counter_parry ? { m: MECHANICS.counter_parry, where: '2-6', known: isMechanicKnown(save, 'counter_parry') || levelReached(save, '2-6', true) } : null,
  ];
  for (const e of candidates) {
    if (!e?.m || entries.some(x => x.m.id === e.m.id)) continue;
    entries.push(e.m.id === evoId ? { ...e, m: buildAdaptiveEvolutionMechanic(save), known: e.known || evoKnown } : e);
  }

  const known = entries.filter(e => e.known).length;
  const totalEvoCount = WEAPON_EVOLUTIONS.length;
  const unlockedEvoCount = WEAPON_EVOLUTIONS.filter(d => unlockedEvoSet.has(d.id)).length;
  const lockedEvoCount = Math.max(0, totalEvoCount - unlockedEvoCount);
  const discoveredEvoCount = WEAPON_EVOLUTIONS.filter(d => unlockedEvoSet.has(d.id) && discoveredEvoSet.has(d.id)).length;
  const swapLensEntries = useMemo(() => buildSwapLensGuideEntries(save), [save]);
  const ownedSwapLensCount = useMemo(
    () => swapLensEntries.filter(e => e.owned).length,
    [swapLensEntries]
  );
  const showSwapLensCollection = Boolean(save.swapsUnlocked) || ownedSwapLensCount > 0;
  const maxLensSlots = swapLensSlotsOf(save);
  const galleryFoes = collectGalleryFoes(save);
  const discoveredCritters = save.unlockedFighters.length + galleryFoes.filter(f => f.defeated).length;
  const hazardsSeen = {
    timeBombs: LEVELS.some(l => l.rules.hazards?.timeBombs && (save.plays[l.id] ?? 0) > 0),
    snares: LEVELS.some(l => l.rules.hazards?.snares && (save.plays[l.id] ?? 0) > 0),
  };

  const evoGroups = useMemo<WeaponEvoGroup[]>(() => {
    const q = evoQuery.trim().toLowerCase();
    const out: WeaponEvoGroup[] = [];
    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const w = armoryBaseWeapon(weaponId);
      const allDefs = w ? evolutionsForWeapon(weaponId) : [];
      if (!w || allDefs.length === 0) continue;
      const equippedId = equippedEvolutionOf(save, weaponId);
      const unlockedDefs = allDefs.filter(d => unlockedEvoSet.has(d.id));
      const ownedWeapon = ownedWeaponSet.has(weaponId);
      const items = [...unlockedDefs, ...allDefs.filter(d => !unlockedEvoSet.has(d.id))]
        .map(d => {
          const unlocked = unlockedEvoSet.has(d.id);
          return { vm: buildWeaponEvolutionVM(d, { colorblind, save, labTier }), unlocked, discovered: unlocked && discoveredEvoSet.has(d.id), equipped: unlocked && equippedId === d.id };
        })
        .filter(item => {
          if ((evoFilter === 'unlocked' && !item.unlocked) || (evoFilter === 'locked' && item.unlocked) || (evoFilter === 'discovered' && !item.discovered)) return false;
          if (!q) return true;
          if (item.unlocked) {
            return `${ownedWeapon ? w.name : 'mystery weapon'} ${item.vm.name} ${item.vm.conditionFull} ${item.vm.summary} ${item.vm.effectText} ${item.vm.synergyEdges.map(e => `${e.shortRoleLabel} ${e.label}`).join(' ')}`.toLowerCase().includes(q);
          }
          if (!ownedWeapon) {
            return 'mystery weapon locked'.includes(q);
          }
          const reqW = item.vm.unlockBounty?.requiresWeapon ? armoryBaseWeapon(item.vm.unlockBounty.requiresWeapon)?.name ?? '' : '';
          return `${w.name} locked ${item.vm.unlockBounty?.name ?? ''} ${item.vm.unlockBounty?.description ?? ''} ${reqW} ${item.vm.unlockHintText ?? ''}`.toLowerCase().includes(q);
        });
      if (items.length === 0) continue;
      out.push({ weaponId, weaponName: ownedWeapon ? w.name : 'Mystery Weapon', ownedWeapon, unlockedCount: unlockedDefs.length, totalCount: allDefs.length, items });
    }
    return out.sort((a, b) => (a.ownedWeapon === b.ownedWeapon ? 0 : a.ownedWeapon ? -1 : 1) || b.unlockedCount - a.unlockedCount || a.weaponName.localeCompare(b.weaponName));
  }, [evoQuery, evoFilter, save, unlockedEvoSet, discoveredEvoSet, ownedWeaponSet, colorblind, labTier]);

  const guideTabs = useMemo<ManilaTabItem[]>(() => [
    { key: 'mechanics', label: 'RULES', craftIcon: 'book', testID: 'guide-tab-mechanics' },
    { key: 'fighters', label: 'FIGHTERS', craftIcon: 'paw', testID: 'guide-tab-fighters' },
    ...(evoKnown ? [{ key: 'evolutions', label: 'EVOLUTIONS', craftIcon: 'sparkles' as const, testID: 'guide-tab-evolutions' }] : []),
    { key: 'critters', label: 'CRITTERS', craftIcon: 'owl', testID: 'guide-tab-critters' },
  ], [evoKnown]);

  const countLabel = tab === 'mechanics' ? `${known}/${entries.length}`
    : tab === 'fighters' ? `${save.unlockedFighters.length}/${FIGHTERS.length}`
      : tab === 'critters' ? `${discoveredCritters}/${FIGHTERS.length + galleryFoes.length}`
        : `${unlockedEvoCount}/${totalEvoCount}`;

  const combatTipsText = useMemo(() => {
    const woodsOpen = isBiomeOpen(save, 'woods') || levelReached(save, '1-10');
    const parryKnown = isMechanicKnown(save, 'set_parry') || levelReached(save, '1-8');
    const tips = [
      woodsOpen
        ? '• Belt Synergies & Clashes: weapons sharing Synergy tags (Burn, Blast, Holo, Echoes, Marks, etc.) boost each other’s match damage. Some foes resist a tag (marked on your belt as a Clash) — swap in unresisted weapons for full power.'
        : '• Belt Synergies: weapons sharing Synergy tags (like Blasts or Marks) boost each other’s power when carried together on your belt.',
      ...(save.armory.includes('understudy') ? ['• Understudy order: place Understudy directly to the right of the weapon you want it to copy (it does nothing in Slot 1).'] : []),
      ...(levelReached(save, '2-5') || levelReached(save, '2-6') ? ['• Swap (1 Heart, 2-6+): spend 1 Heart to redraw 3 clogged cards and blast the foe for 18 shockwave damage (needs 2+ Hearts).'] : []),
      ...(save.coinsUnlocked ? ['• Retreat & Coins: retreating after 5+ Matches lets you keep 50% of the coins you earned in that fight.'] : []),
      ...(save.swapsUnlocked
        ? [
            maxLensSlots >= 2
              ? '• Swap Lenses & Blueprints: socket up to 2 singleton Lenses across your belt (100% free to move anytime), plus 1 active Starfall Summit Trophy Blueprint without using a Lens slot.'
              : '• Swap Lenses & Blueprints: socket 1 singleton Lens onto a weapon (100% free to move anytime; beat World 3 Boss 3-10 for a 2nd slot!), plus 1 active Starfall Summit Trophy Blueprint.',
          ]
        : []),
      woodsOpen
        ? '• Friendly Tailwind: after 2+ losses on a level, toggle Friendly Tailwind for +2 Hearts, +35% clock/matches, softer foes, and 25% slower Parries (clears the stage; Optional Challenge Stars stay off).'
        : parryKnown
          ? '• Friendly Tailwind: after 2+ losses on a level, toggle Friendly Tailwind for +2 Hearts, +35% extra matches, softer foes, and slower enemy attacks (clears the stage; Optional Challenge Stars stay off).'
          : '• Friendly Tailwind: after 2+ losses on a level, toggle Friendly Tailwind for +2 Hearts, +35% extra matches, and softer foes (clears the stage; Optional Challenge Stars stay off).',
    ];
    return tips.join('\n');
  }, [save, maxLensSlots]);

  const handleBack = useCallback(() => {
    if (tab === 'evolutions' && evoQuery.length > 0) {
      sfx('back');
      setEvoQuery('');
      return;
    }
    sfx('back');
    onClose();
  }, [tab, evoQuery, onClose]);

  useKeyboardNav({
    enabled: !open,
    priority: KEY_PRIORITY.SCREEN,
    onCancel: handleBack,
  });

  useAndroidBackHandler(() => {
    if (open) {
      sfx('back');
      setOpen(null);
      return true;
    }
    handleBack();
    return true;
  });

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <PaperTextureLayer tone="cream" opacity={0.62} />
      <View style={st.headerChrome}>
        <HubPlate kind="workbenchHeader" edgeWidth={{ top: 16, right: 18, bottom: 16, left: 18 }} />
        <View style={st.top}>
          <TactilePressable testID="field-guide-back" onPress={() => { sfx('back'); onClose(); }} translateY={BTN_PRESS.smallTranslateY} style={st.back} accessibilityRole="button" accessibilityLabel="Back to map">
            <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={st.backImgBox}>
              <Image source={NB3_ASSETS.mapIconBack} resizeMode="contain" accessibilityIgnoresInvertColors style={st.fullImg} />
            </View>
          </TactilePressable>
          <View style={st.titleIconPlate}><Image source={NB3_ASSETS.mapIconGuide} resizeMode="contain" accessibilityIgnoresInvertColors style={st.titleIconImg} /></View>
          <Text style={[st.title, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{TAB_TITLE[tab]}</Text>
          <View style={{ flex: 1 }} />
          <View style={st.countPill}><Text style={[st.count, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{countLabel}</Text></View>
        </View>
        <View style={st.tabsBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabsScrollContent}>
            <ManilaTabs
              tabs={guideTabs} activeKey={tab} variant="cream" compact
              onSelect={key => { if (key !== tab) { sfx('click'); setTab(key as GuideTab); } }}
              style={[st.manilaTabs, { minWidth: evoKnown ? 344 : 260 }]}
            />
          </ScrollView>
        </View>
      </View>

      <Animated.View style={[st.tabBody, tabAnimStyle]}>
      {tab === 'mechanics' && (
        <ScrollView contentContainerStyle={[st.grid, { paddingBottom: insets.bottom + 24 }]}>
          {onReplayWalkthrough && (
            <TactilePressable testID="guide-replay-walkthrough" accessibilityRole="button" accessibilityLabel="Replay How to Play" onPress={() => { sfx('confirm'); onReplayWalkthrough(); }} style={st.walkthroughWrap}>
              <WashiTape variant="cream" angle={-10} width={44} height={12} opacity={0.85} style={st.walkthroughTape} />
              <PaperSurface tone="gold" stitched stitchInset={4} elevation="sm" radius={12} borderWidth={1.75} borderColor={PAPER.goldEdge} style={st.walkthroughSurface} contentStyle={st.walkthroughCard}>
                <View style={st.walkthroughIcon}><PaperSticker borderPx={1.4} showShadow={false}><Icon name="lorc/crossed-swords" size={21} color={INK} /></PaperSticker></View>
                <View style={st.walkthroughTextWrap}>
                  <Text style={[st.walkthroughTitle, { fontSize: scaleText(14.5, textScale) }]}>Replay How to Play</Text>
                  <Text style={[st.walkthroughSub, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.36) }]}>Practice matching shapes and colors with step-by-step hints.</Text>
                </View>
              </PaperSurface>
            </TactilePressable>
          )}
          {entries.map(({ m, where, known: k }, idx) => (
            <PopIn key={m.id} delay={reducedStaggerDelay(idx, entries.length, STAGGER.item, reduced)}>
              <TactilePressable disabled={!k} onPress={() => { sfx('click'); setOpen(m); }} translateY={BTN_PRESS.smallTranslateY} style={st.entryTap} accessibilityRole="button" accessibilityState={{ disabled: !k }}>
                <PaperSurface tone={k ? 'cream' : 'creamMuted'} stitched={k} stitchInset={3} elevation={k ? 'sm' : 'none'} radius={11} borderWidth={1.5} borderColor={k ? PAPER.kraftRim : TONE.spentEdge} style={k ? st.entrySurface : st.entrySurfaceLocked} contentStyle={st.entry}>
                  <View style={[st.icon, !k && st.iconLocked]}>
                    {k ? <PaperSticker borderPx={1.3} showShadow={false}><Icon name={m.icon} size={26} color={INK} /></PaperSticker> : <Icon name="lorc/uncertainty" size={26} color={PAPER.inkSoft} />}
                  </View>
                  <Text style={[st.name, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>{k ? m.title : '???'}</Text>
                  <Text style={[st.where, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{k ? where : 'Locked'}</Text>
                </PaperSurface>
              </TactilePressable>
            </PopIn>
          ))}
          {(hazardsSeen.timeBombs || hazardsSeen.snares) && (
            <NoteCard testID="guide-hazards" tapeVariant="kraft" tapeAngle={10} tapeWidth={44} tapeOpacity={0.8} ribbonTone="terracotta" ribbonIcon="lorc/wolf-trap" ribbonLabel="Hazards">
              {hazardsSeen.timeBombs && <Text style={[st.howBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.44) }]}>Time Bomb: a card with a fuse counts down. Match it before it reaches 0, or lose 1 Heart. Defusing under 8s scores a Hot bonus (+14 damage), and under 5s scores a Clutch bonus (+24 damage)!</Text>}
              {hazardsSeen.snares && <Text style={[st.howBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.44) }]}>Snare: an arrow in the corner points at a neighbor. Matching the snared card costs a heart; matching the card it points at defuses it for +8 bonus damage.</Text>}
            </NoteCard>
          )}
          <NoteCard testID="guide-combat-tips" tapeVariant="mint" tapeAngle={-8} tapeWidth={46} tapeOpacity={0.82} tapeLeft ribbonTone="teal" ribbonIcon="lorc/crossed-swords" ribbonLabel="Combat & Belt Rules">
            <Text style={[st.howBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.44) }]}>{combatTipsText}</Text>
          </NoteCard>
          {showSwapLensCollection && (
            <View style={[st.lensSectionCard, { width: '100%' }]} testID="guide-swap-lenses">
              <View style={st.lensSectionHead}>
                <Icon name="lorc/spectacle-lenses" size={20} color="#0F766E" />
                <Text style={st.lensSectionTitle}>Swap Lens Collection ({ownedSwapLensCount}/{SWAP_LENSES.length})</Text>
                <View style={st.lensSlotBadge}>
                  <Text style={st.lensSlotBadgeText}>{maxLensSlots} Belt {maxLensSlots === 1 ? 'Slot' : 'Slots'}</Text>
                </View>
              </View>
              <Text style={[st.howBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.44) }]}>
                Each Lens is a unique collectible that replaces one rule on a compatible weapon — 100% free to move anytime!
              </Text>
              <View style={st.lensList}>
                {swapLensEntries.map(({ lens, owned, equippedWeaponName, slotLabel, unlockHintText }) => (
                  <View
                    key={lens.id}
                    testID={`guide-lens-${lens.id}`}
                    style={[st.lensRow, !owned && st.lensRowLocked]}
                  >
                    <View
                      style={[
                        st.lensIconBox,
                        owned
                          ? { backgroundColor: '#CCFBF1', borderColor: lens.accent }
                          : { backgroundColor: '#EAE4DA', borderColor: '#B8B0A4' },
                      ]}
                    >
                      <Icon
                        name={owned ? lens.icon : 'lorc/uncertainty'}
                        size={18}
                        color={owned ? lens.accent : '#8A8175'}
                        noShadow
                      />
                    </View>
                    <View style={st.lensBody}>
                      <View style={st.lensTopRow}>
                        <Text style={st.lensName} numberOfLines={1}>
                          {owned ? lens.name : '??? Swap Lens'}
                        </Text>
                        <Text style={[st.lensSlotTag, owned && { color: '#0F766E' }]}>
                          {owned ? (equippedWeaponName ? `ON ${equippedWeaponName.toUpperCase()}` : slotLabel) : 'LOCKED'}
                        </Text>
                      </View>
                      {owned ? (
                        <>
                          <Text style={st.lensSummary}>{lens.summary}</Text>
                          <View style={st.lensDiffLine}>
                            <Text style={st.lensBeforeText}>{lens.exampleBefore}</Text>
                            <Text style={st.lensArrow}>→</Text>
                            <Text style={st.lensAfterText}>{lens.exampleAfter}</Text>
                          </View>
                          <Text style={st.lensCompat}>{lens.compatibleHint}</Text>
                          {lens.synergyTags.length > 0 && (
                            <View style={st.evoSynRow}>
                              {lens.synergyTags.map(tagId => {
                                const meta = SYNERGY_ATTR_META[tagId];
                                if (!meta) return null;
                                return (
                                  <View
                                    key={tagId}
                                    style={[
                                      st.evoSynPill,
                                      { backgroundColor: meta.paleBg, borderColor: meta.color },
                                    ]}
                                  >
                                    <Icon name={meta.icon} size={9} color={meta.color} noShadow />
                                    <Text style={st.evoSynText}>{meta.label}</Text>
                                  </View>
                                );
                              })}
                            </View>
                          )}
                        </>
                      ) : (
                        <Text style={st.lensLockedHint} testID={`guide-lens-hint-${lens.id}`}>
                          {unlockHintText ?? 'Explore Worlds 3–5 to discover this Swap Lens.'}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {tab === 'fighters' && (
        <ScrollView contentContainerStyle={[st.recipesWrap, { paddingBottom: insets.bottom + 24 }]}>
          <NoteCard testID="guide-skill-trees" tapeVariant="cream" tapeAngle={-6} tapeWidth={50} tapeHeight={13} tapeOpacity={0.84} tone="lavender" borderColor="#C3B0DF" ribbonTone="purple" ribbonIcon="lorc/spark-spirit" ribbonLabel="Fighter Abilities">
            <Text style={[st.howBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.44) }]}>Every fighter brings their own always-on signature abilities into battle. Swap fighters anytime before a fight to match your Weapon Belt and the foe ahead.</Text>
          </NoteCard>
          {FIGHTERS.map((f, idx) => {
            const met = save.unlockedFighters.includes(f.name);
            return (
              <PopIn key={f.name} delay={reducedStaggerDelay(idx, FIGHTERS.length, STAGGER.card, reduced)}>
                <View style={st.noteHost} testID={`guide-fighter-${f.name}`}>
                  {met && <WashiTape variant="gold" angle={12} width={40} height={11} opacity={0.82} style={st.noteTape} />}
                  <PaperSurface tone={met ? 'cream' : 'creamMuted'} stitched={met} stitchInset={4} elevation={met ? 'sm' : 'none'} radius={12} borderWidth={1.75} borderColor={met ? PAPER.kraftRim : '#C6B79E'} style={st.cardLedge} contentStyle={st.recipeCard}>
                    <View style={st.recipeHead}>
                      <View style={[st.recipeAvatar, !met && st.recipeAvatarLocked]}>
                        {met ? <FighterAvatar character={f.name} size={46} animate={false} lightweight /> : <Silhouette icon={f.icon} size={22} light />}
                      </View>
                      <View style={[st.flexCol, { gap: 2 }]}>
                        <Text style={[st.recipeName, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{met ? f.name : 'Mystery Friend'}</Text>
                        <Text style={[st.recipeBadge, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.38) }]}>{met ? f.blurb : 'Rescue by playing Adventure Mode'}</Text>
                      </View>
                    </View>
                    {met && (
                      <View style={st.passiveDivider}>
                        {f.passives.map(id => {
                          const p = getPassive(id);
                          return (
                            <View key={id} style={st.reqRow}>
                              <View style={st.reqIconDot}><PassiveArtIcon passiveId={id} fallbackIcon={p.icon} size={20} color={INK} /></View>
                              <Text style={[st.reqText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.42) }]}><Text style={st.reqBold}>{p.name}: </Text>{p.text}</Text>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </PaperSurface>
                </View>
              </PopIn>
            );
          })}
        </ScrollView>
      )}

      {tab === 'evolutions' && (
        <FlatList
          data={evoGroups} keyExtractor={g => g.weaponId} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'} contentContainerStyle={[st.recipesWrap, { paddingBottom: insets.bottom + 24 }]}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              <NoteCard testID="guide-evolutions-how" tapeVariant="lavender" tapeAngle={-8} tapeWidth={48} tapeOpacity={0.85} tone="lavender" borderColor="#C3B0DF" ribbonTone="purple" ribbonIcon="lorc/crystal-shine" ribbonLabel={`Weapon Evolutions (${unlockedEvoCount}/${totalEvoCount})`}>
                <Text style={[st.howBody, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.44) }]}>
                  1. Unlock Weapon Evolutions through Weapon Bounties &amp; milestones ({unlockedEvoCount} unlocked · {discoveredEvoCount} triggered).{'\n'}
                  2. Equip 1 Evolution per weapon in the Armory or Level Preview.{'\n'}
                  3. Hit that weapon’s in-fight trigger to awaken it — Permanent evolutions stay active all fight and power up again when re-triggered, while One-Shot evolutions unleash a single huge finisher!
                </Text>
              </NoteCard>
              <PaperSurface tone="cream" stitched stitchInset={3} elevation="sm" radius={12} borderWidth={1.75} borderColor={PAPER.kraftRim} style={st.cardLedge} contentStyle={st.filterCard}>
                <View style={st.searchRow}>
                  <Icon name="lorc/magnifying-glass" size={14} color={PAPER.inkMuted} noShadow />
                  <TextInput testID="guide-evo-search" value={evoQuery} onChangeText={setEvoQuery} placeholder="Search weapon, evolution, or bounty..." placeholderTextColor={PAPER.inkSoft} style={[st.searchInput, { fontSize: scaleText(13, textScale) }]} accessibilityLabel="Search Evolutions" />
                  {evoQuery.length > 0 && <TactilePressable onPress={() => setEvoQuery('')} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel="Clear search"><Icon name="lorc/cross-mark" size={13} color={INK} /></TactilePressable>}
                </View>
                <View style={st.filterRow}>
                  {([
                    { id: 'all', label: `All (${totalEvoCount})` }, { id: 'unlocked', label: `Unlocked (${unlockedEvoCount})` },
                    { id: 'discovered', label: `Triggered (${discoveredEvoCount})` }, { id: 'locked', label: `Locked (${lockedEvoCount})` },
                  ] as const).map(f => (
                    <TactilePressable key={f.id} testID={`guide-evo-filter-${f.id}`} onPress={() => { sfx('click'); setEvoFilter(f.id); }} translateY={BTN_PRESS.smallTranslateY} style={[st.filterPill, evoFilter === f.id && st.filterPillOn]} accessibilityRole="button" accessibilityState={{ selected: evoFilter === f.id }}>
                      <Text style={[st.filterPillText, evoFilter === f.id && st.filterPillTextOn, { fontSize: scaleText(11, textScale) }]}>{f.label}</Text>
                    </TactilePressable>
                  ))}
                </View>
              </PaperSurface>
            </View>
          }
          ListEmptyComponent={<View style={st.emptyBox}><Text style={[st.howBody, { fontSize: scaleText(12.5, textScale) }]}>No evolutions match this filter yet.</Text></View>}
          renderItem={({ item: group }) => {
            const w = armoryBaseWeapon(group.weaponId);
            const unownedLockedOnly = !group.ownedWeapon && group.items.every(it => !it.unlocked);
            return (
              <PaperSurface testID={`guide-evo-weapon-${group.weaponId}`} tone={group.ownedWeapon ? 'cream' : 'creamMuted'} stitched={group.ownedWeapon} stitchInset={4} elevation={group.ownedWeapon ? 'sm' : 'none'} radius={12} borderWidth={1.75} borderColor={group.unlockedCount > 0 ? PAPER.kraftRim : '#C6B79E'} style={st.cardLedge} contentStyle={st.recipeCard}>
                <View style={st.weaponGroupHead}>
                  {group.ownedWeapon && w ? (
                    <View style={st.weaponAvatarPlate}><WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={34} /></View>
                  ) : (
                    <View style={st.weaponAvatarPlate}><Silhouette icon="lorc/uncertainty" size={20} light /></View>
                  )}
                  <View style={st.flexCol}>
                    <Text style={[st.weaponGroupName, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>{group.ownedWeapon ? group.weaponName : 'Mystery Weapon'}</Text>
                    <Text style={[st.weaponGroupSub, { fontSize: scaleText(11, textScale) }]}>{group.ownedWeapon ? 'In Armory' : 'Unlock by playing'} · {group.unlockedCount}/{group.totalCount} unlocked</Text>
                  </View>
                  <View style={st.pipsRow}>
                    {Array.from({ length: group.totalCount }, (_, idx) => <View key={idx} style={[st.evoPip, idx < group.unlockedCount && st.evoPipOn]} />)}
                  </View>
                </View>
                <View style={{ gap: 7 }}>
                  {unownedLockedOnly ? (
                    <View style={st.mysteryWeaponNote} testID={`guide-evo-mystery-${group.weaponId}`}>
                      <Icon name="lorc/padlock" size={14} color={PAPER.inkSoft} noShadow />
                      <Text style={[st.mysteryWeaponNoteText, { fontSize: scaleText(12, textScale) }]}>Discover this Mystery Weapon in Adventure Mode to reveal its Evolutions.</Text>
                    </View>
                  ) : group.items.map(({ vm, unlocked, discovered, equipped }) => unlocked ? (() => {
                    const detailsOpen = Boolean(expandedEvos[vm.id]);
                    return (
                    <View key={vm.id} testID={`guide-evo-${vm.id}`} style={[st.evoItemRow, equipped && st.evoItemEquipped]}>
                      <View style={st.evoMiniIcon}><Icon name={vm.icon} size={15} color={INK} noShadow /></View>
                      <View style={[st.flexCol, { gap: 3 }]}>
                        <View style={st.evoItemTop}>
                          <Text style={[st.evoItemName, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{vm.name}</Text>
                          <View style={st.evoItemBadges}>
                            {vm.oneShot ? <View style={st.evoOneShotPill}><Text style={[st.evoOneShotText, { fontSize: scaleText(11, textScale) }]}>ONE-SHOT</Text></View>
                              : vm.permanent ? <View style={st.evoPermPill}><Text style={[st.evoPermText, { fontSize: scaleText(11, textScale) }]}>PERMANENT</Text></View> : null}
                            <Text style={[st.evoItemTag, { fontSize: scaleText(11, textScale) }]}>{equipped ? 'EQUIPPED' : discovered ? 'TRIGGERED' : 'UNLOCKED'}</Text>
                          </View>
                        </View>
                        <Text style={[st.evoItemCond, { fontSize: scaleText(11.5, textScale) }]}>Trigger: {vm.conditionFull} · {vm.permanent ? 'Stays all fight' : vm.oneShot ? 'One-Shot finisher' : `${vm.durationSec}s`}</Text>
                        <Text style={[st.evoItemDesc, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.4) }]}>{vm.summary}</Text>
                        <View style={st.evoDetailsFooter}>
                          <TactilePressable
                            testID={`guide-evo-details-toggle-${vm.id}`}
                            onPress={() => { sfx('click'); setExpandedEvos(prev => ({ ...prev, [vm.id]: !prev[vm.id] })); }}
                            translateY={BTN_PRESS.smallTranslateY}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: detailsOpen }}
                            accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} details for ${vm.name}`}
                            style={[st.evoDetailsBtn, st.evoDetailsBtnRow]}
                          >
                            <Text style={[st.evoDetailsBtnText, { fontSize: scaleText(11, textScale) }]}>{detailsOpen ? 'Hide details' : 'Details'}</Text>
                            <RotatingCaret open={detailsOpen} size={11} color={PAPER.inkMuted} />
                          </TactilePressable>
                        </View>
                        <AnimatedDisclosure visible={detailsOpen} travelY={6}>
                          <View style={st.evoDetailsBox} testID={`guide-evo-details-${vm.id}`}>
                            <EvoRichText text={vm.effectText} evoScaling={vm.evoScaling} style={[st.evoItemDesc, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.4) }]} />
                            {vm.synergyEdges.length > 0 && (
                              <View style={st.evoSynRow}>
                                {vm.synergyEdges.map(edge => (
                                  <View key={`${edge.edgeRole}-${edge.id}`} style={[st.evoSynPill, { backgroundColor: edge.paleBg, borderColor: edge.edgeRole === 'anti' ? '#D97706' : edge.color }, edge.edgeRole === 'anti' && st.evoSynPillAnti]}>
                                    <Icon name={edge.icon} size={9} color={edge.color} noShadow />
                                    <Text style={[st.evoSynText, { fontSize: scaleText(11, textScale) }]}>{edge.glyph} {edge.shortRoleLabel} · {edge.label}</Text>
                                  </View>
                                ))}
                              </View>
                            )}
                          </View>
                        </AnimatedDisclosure>
                      </View>
                    </View>
                    );
                  })() : group.ownedWeapon ? (
                    <LockedEvolutionCard key={vm.id} option={vm} saveContext={save} onJumpToBounty={save.bountiesUnlocked ? onJumpToBounty : undefined} testID={`guide-evo-${vm.id}`} />
                  ) : (
                    <View key={vm.id} testID={`guide-evo-${vm.id}`} style={st.mysteryWeaponNote}>
                      <Icon name="lorc/padlock" size={14} color={PAPER.inkSoft} noShadow />
                      <Text style={[st.mysteryWeaponNoteText, { fontSize: scaleText(12, textScale) }]}>Mystery Evolution · Unlock by playing</Text>
                    </View>
                  ))}
                </View>
              </PaperSurface>
            );
          }}
        />
      )}

      {tab === 'critters' && <CritterGallery mode="gallery" save={save} bottomInset={insets.bottom} />}
      </Animated.View>
      <MechanicIntro mechanic={open} onClose={() => setOpen(null)} cta="Close" quiz={false} dismissible />
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER.creamDeep, position: 'relative' },
  tabBody: { flex: 1, minHeight: 0 },
  evoDetailsBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flexCol: { flex: 1, minWidth: 0 },
  fullImg: { width: '100%', height: '100%' },
  backImgBox: { width: 34, height: 34 },
  titleIconImg: { width: 32, height: 32 },
  headerChrome: { position: 'relative', backgroundColor: PAPER.walnut, borderBottomWidth: 1.5, borderBottomColor: '#CBB89A', overflow: 'visible', zIndex: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 },
  back: { position: 'relative', width: 44, height: 44, marginVertical: -4, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  titleIconPlate: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.2, color: PAPER.goldLight, fontSize: 16 },
  countPill: { backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, paddingHorizontal: 9, paddingVertical: 3 },
  count: { fontFamily: MONO_FONT, fontWeight: '900', fontSize: 12, color: INK, fontVariant: ['tabular-nums'] },
  tabsBar: { paddingTop: 2 },
  tabsScrollContent: { flexGrow: 1, minWidth: '100%', justifyContent: 'center' },
  manilaTabs: { maxWidth: 620, width: '100%', alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12, justifyContent: 'center', maxWidth: 620, width: '100%', alignSelf: 'center' },
  walkthroughWrap: { position: 'relative', width: '100%' },
  walkthroughTape: { position: 'absolute', top: -4, right: 16, zIndex: 20 },
  walkthroughSurface: { borderBottomWidth: 3.5, borderBottomColor: '#9B7012' },
  walkthroughCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, minHeight: 58 },
  walkthroughIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center' },
  walkthroughTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  walkthroughTitle: { fontFamily: DISPLAY_FONT, fontSize: 14.5, fontWeight: '900', color: INK, flexShrink: 1 },
  walkthroughSub: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16, fontWeight: '600', color: PAPER.inkMuted, flexShrink: 1 },
  entryTap: { width: 102 },
  entrySurface: { borderBottomWidth: 3, borderBottomColor: PAPER.kraftRim },
  entrySurfaceLocked: { borderBottomWidth: 2, borderBottomColor: TONE.spentEdge },
  entry: { alignItems: 'center', gap: 4, padding: 9, minHeight: 104 },
  icon: { width: 46, height: 46, borderRadius: 23, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: '#D6C4A6', alignItems: 'center', justifyContent: 'center' },
  iconLocked: { backgroundColor: PAPER.creamMuted, borderColor: TONE.spentEdge },
  name: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: INK, textAlign: 'center', flexShrink: 1 },
  where: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkSoft },
  noteHost: { position: 'relative', width: '100%' },
  noteTape: { position: 'absolute', top: -5, right: 14, zIndex: 20 },
  noteTapeLeft: { position: 'absolute', top: -5, left: 16, zIndex: 20 },
  cardLedge: { borderBottomWidth: 3.5, borderBottomColor: PAPER.kraftRim },
  recipesWrap: { padding: 12, gap: 11, maxWidth: 560, width: '100%', alignSelf: 'center' },
  howCard: { padding: 13, gap: 8 },
  howBody: { fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 18, color: INK },
  filterCard: { padding: 10, gap: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.5, borderColor: '#CBB89A', paddingHorizontal: 9, paddingVertical: 5 },
  searchInput: { flex: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: INK, paddingVertical: 2 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  filterPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#CBB89A', backgroundColor: PAPER.creamDeep },
  filterPillOn: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012' },
  filterPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted },
  filterPillTextOn: { fontWeight: '900', color: INK },
  emptyBox: { padding: 20, alignItems: 'center' },
  recipeCard: { padding: 13, gap: 9 },
  recipeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recipeAvatar: { width: 54, height: 54, borderRadius: 12, borderWidth: 1.75, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  recipeAvatarLocked: { backgroundColor: PAPER.creamMuted, borderColor: TONE.spentEdge },
  recipeName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 16, color: INK, flexShrink: 1 },
  recipeBadge: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 15 },
  passiveDivider: { gap: 6, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6', paddingTop: 8 },
  reqRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  reqIconDot: { width: 22, height: 22, borderRadius: 6, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#D6C4A6', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  reqText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, color: INK, lineHeight: 17 },
  reqBold: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  weaponGroupHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  weaponAvatarPlate: { width: 38, height: 38, borderRadius: 9, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: '#D6C4A6', alignItems: 'center', justifyContent: 'center' },
  weaponGroupName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 15, color: INK },
  weaponGroupSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  pipsRow: { flexDirection: 'row', gap: 3 },
  evoPip: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1.25, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep },
  evoPipOn: { backgroundColor: '#7C3AED', borderColor: INK },
  evoItemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CBB89A', padding: 9 },
  evoItemEquipped: { backgroundColor: '#FFF9E4', borderStyle: 'solid', borderWidth: 1.5, borderColor: PAPER.goldEdge },
  evoMiniIcon: { width: 30, height: 30, borderRadius: 8, borderWidth: 1.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.lavenderBanner, alignItems: 'center', justifyContent: 'center' },
  evoItemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  evoItemBadges: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  evoOneShotPill: { backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1, borderColor: PAPER.crimson, paddingHorizontal: 5.5, paddingVertical: 1 },
  evoOneShotText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#991B1B', letterSpacing: 0.2 },
  evoPermPill: { backgroundColor: PAPER.lavenderBanner, borderRadius: 999, borderWidth: 1, borderColor: '#B8A6D6', paddingHorizontal: 5.5, paddingVertical: 1 },
  evoPermText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#5B21B6', letterSpacing: 0.2 },
  evoItemName: { flex: 1, flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK },
  evoItemTag: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: '#6D28D9' },
  evoItemCond: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#4C1D95' },
  evoItemDesc: { fontFamily: BODY_FONT, fontSize: 12, color: INK, lineHeight: 16.5 },
  evoDetailsFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 2 },
  evoDetailsBtn: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: PAPER.cream, borderWidth: 1, borderColor: '#CBB89A' },
  evoDetailsBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.teal },
  evoDetailsBox: { backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#CBB89A', padding: 8, gap: 4, marginTop: 2 },
  evoSynRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  evoSynPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, paddingHorizontal: 5.5, paddingVertical: 1 },
  evoSynPillAnti: { borderStyle: 'dashed' },
  evoSynText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  mysteryWeaponNote: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CBB89A', paddingHorizontal: 10, paddingVertical: 8 },
  mysteryWeaponNoteText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  lensSectionCard: { backgroundColor: '#F0FDFA', borderRadius: 12, borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#0F766E', padding: 12, gap: 8 },
  lensSectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lensSectionTitle: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: INK, flexShrink: 1 },
  lensSlotBadge: { marginLeft: 'auto', backgroundColor: '#CCFBF1', borderRadius: 999, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 8, paddingVertical: 2 },
  lensSlotBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#065F46' },
  lensList: { gap: 7 },
  lensRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: PAPER.cream, borderRadius: 9, borderWidth: 1.5, borderColor: INK, padding: 8 },
  lensRowLocked: { backgroundColor: '#EFEAE2', borderColor: '#B8B0A4', borderStyle: 'dashed' },
  lensIconBox: { width: 32, height: 32, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  lensBody: { flex: 1, minWidth: 0, gap: 3 },
  lensTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  lensName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1 },
  lensSlotTag: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: '#78716C' },
  lensSummary: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: INK, lineHeight: 16 },
  lensDiffLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 1 },
  lensBeforeText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#991B1B', backgroundColor: '#FEE2E2', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, textDecorationLine: 'line-through', flexShrink: 1 },
  lensArrow: { fontSize: 11, fontWeight: '900', color: INK },
  lensAfterText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: '#065F46', backgroundColor: '#CCFBF1', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, flexShrink: 1 },
  lensCompat: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '600', color: INK, opacity: 0.72 },
  lensLockedHint: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: '#92400E', lineHeight: 16 },
});

export default FieldGuide;
