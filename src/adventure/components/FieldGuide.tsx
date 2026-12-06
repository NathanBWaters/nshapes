/**
 * Field Guide & Per-Weapon Evolution Codex.
 *   Rules:      every mechanic you've met, in campaign order, plus level hazards.
 *   Fighters:   each fighter's two passives and how skill trees work.
 *   Evolutions: all 180 per-weapon timed evolutions (60 Armory weapons × 3),
 *               searchable & filterable by Unlocked / Triggered / Locked.
 *   Critters:   discovered fighters and defeated foes.
 */
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { useColorblind } from '@/utils/cardColors';
import { COLORS } from '@/utils/colors';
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
import { equippedEvolutionOf, isBiomeOpen, isMechanicKnown } from '../progress';
import { buildWeaponEvolutionVM, type WeaponEvolutionVM } from '../ui/evolutionViewModel';
import CritterGallery, { collectGalleryFoes } from './CritterGallery';
import LockedEvolutionCard from './LockedEvolutionCard';
import MechanicIntro from './MechanicIntro';
import { Silhouette } from './rewards';
import { INK, TONE } from './ui';

interface Entry {
  m: MechanicDef;
  where: string;
  known: boolean;
}

const featureEntry = (save: AdventureSave, id: UnlockableFeature): Entry => {
  const feature = CAMPAIGN_FEATURES[id];
  const source = unlockSource({ kind: 'feature', id });
  const where = !source || source.via === 'bounty' ? '' : source.via === 'clear' ? `${source.level.id}+` : source.level.id;
  return { m: MECHANICS[feature.mechanic], where, known: save[feature.saveFlag] };
};

interface Props {
  save: AdventureSave;
  onClose: () => void;
  /** Launch 1-1 (First Light) with guided hints to review how Sets work */
  onReplayWalkthrough?: () => void;
  /** Optional deep-link from a locked evolution's BountyCard straight to the Camp Bounty Board */
  onJumpToBounty?: (bountyId: string) => void;
}

type GuideTab = 'mechanics' | 'fighters' | 'evolutions' | 'critters';
type EvoFilter = 'all' | 'unlocked' | 'discovered' | 'locked';

const TAB_META: Record<GuideTab, { icon: React.ComponentProps<typeof Icon>['name']; title: string }> = {
  mechanics: { icon: 'lorc/open-book', title: 'FIELD GUIDE' },
  fighters: { icon: 'lorc/tree-branch', title: 'FIGHTERS' },
  evolutions: { icon: 'lorc/crystal-shine', title: 'EVOLUTIONS' },
  critters: { icon: 'lorc/cat', title: 'CRITTER GALLERY' },
};

interface WeaponEvoGroup {
  weaponId: string;
  weaponName: string;
  ownedWeapon: boolean;
  equippedEvoId: string | null;
  unlockedCount: number;
  totalCount: number;
  items: {
    vm: WeaponEvolutionVM;
    unlocked: boolean;
    discovered: boolean;
    equipped: boolean;
  }[];
}

const FieldGuide: React.FC<Props> = ({ save, onClose, onReplayWalkthrough, onJumpToBounty }) => {
  const insets = useSafeAreaInsets();
  const colorblind = useColorblind();
  const [tab, setTab] = useState<GuideTab>('mechanics');
  const [open, setOpen] = useState<MechanicDef | null>(null);
  const [evoQuery, setEvoQuery] = useState('');
  const [evoFilter, setEvoFilter] = useState<EvoFilter>('all');

  const evoId = evolutionsMechanicId();
  const unlockedEvoSet = useMemo(() => new Set(save.unlockedWeaponEvolutions ?? []), [save.unlockedWeaponEvolutions]);
  const discoveredEvoSet = useMemo(() => new Set(save.discoveredEvolutions ?? []), [save.discoveredEvolutions]);
  const ownedWeaponSet = useMemo(() => new Set(save.armory ?? []), [save.armory]);
  const evoKnown = unlockedEvoSet.size > 0 || discoveredEvoSet.size > 0;
  const labTier = save.upgrades?.evolution_lab ?? 0;

  const candidates: (Entry | null)[] = [
    ...LEVELS.map(l => ({
      m: MECHANICS[l.introduces],
      where: isPathHidden(l, save) ? 'Secret path' : l.id,
      known: isMechanicKnown(save, l.introduces),
    })),
    ...PRACTICE_LEVELS.filter(l => isMechanicKnown(save, l.introduces)).map(l => ({
      m: MECHANICS[l.introduces],
      where: 'Practice',
      known: true,
    })),
    ...FIGHTERS.map(f => ({
      m: MECHANICS[f.signature],
      where: 'Fighter',
      known: save.unlockedFighters.includes(f.name),
    })),
    featureEntry(save, 'coins'),
    featureEntry(save, 'workshop'),
    evoId ? { m: MECHANICS[evoId], where: 'Evolutions', known: evoKnown } : null,
    featureEntry(save, 'bounties'),
    MECHANICS.set_parry
      ? {
          m: MECHANICS.set_parry,
          where: '1-6',
          known: isMechanicKnown(save, 'set_parry') || (save.plays['1-6'] ?? 0) > 0 || (save.stars['1-6'] ?? 0) > 0,
        }
      : null,
    MECHANICS.counter_parry
      ? {
          m: MECHANICS.counter_parry,
          where: '2-4',
          known: isMechanicKnown(save, 'counter_parry') || (save.plays['2-4'] ?? 0) > 0 || (save.stars['2-4'] ?? 0) > 0,
        }
      : null,
  ];

  const entries: Entry[] = [];
  for (const e of candidates) {
    if (!e?.m || entries.some(x => x.m.id === e.m.id)) continue;
    entries.push(e.m.id === evoId ? { ...e, m: buildAdaptiveEvolutionMechanic(save), known: e.known || evoKnown } : e);
  }
  const known = entries.filter(e => e.known).length;
  const totalEvoCount = WEAPON_EVOLUTIONS.length;
  const unlockedEvoCount = WEAPON_EVOLUTIONS.filter(d => unlockedEvoSet.has(d.id)).length;
  const lockedEvoCount = Math.max(0, totalEvoCount - unlockedEvoCount);
  const discoveredEvoCount = WEAPON_EVOLUTIONS.filter(
    d => unlockedEvoSet.has(d.id) && discoveredEvoSet.has(d.id)
  ).length;
  const galleryFoes = collectGalleryFoes(save);
  const discoveredCritters = save.unlockedFighters.length + galleryFoes.filter(f => f.defeated).length;
  const totalCritters = FIGHTERS.length + galleryFoes.length;
  const hazardsSeen = {
    timeBombs: LEVELS.some(l => l.rules.hazards?.timeBombs && (save.plays[l.id] ?? 0) > 0),
    snares: LEVELS.some(l => l.rules.hazards?.snares && (save.plays[l.id] ?? 0) > 0),
  };

  const evoGroups = useMemo<WeaponEvoGroup[]>(() => {
    const q = evoQuery.trim().toLowerCase();
    const out: WeaponEvoGroup[] = [];
    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const w = armoryBaseWeapon(weaponId);
      if (!w) continue;
      const allDefs = evolutionsForWeapon(weaponId);
      if (allDefs.length === 0) continue;
      const equippedId = equippedEvolutionOf(save, weaponId);
      const unlockedInWeapon = allDefs.filter(d => unlockedEvoSet.has(d.id)).length;
      const orderedDefs = [
        ...allDefs.filter(d => unlockedEvoSet.has(d.id)),
        ...allDefs.filter(d => !unlockedEvoSet.has(d.id)),
      ];
      const items = orderedDefs
        .map(d => {
          const unlocked = unlockedEvoSet.has(d.id);
          const discovered = unlocked && discoveredEvoSet.has(d.id);
          const vm = buildWeaponEvolutionVM(d, { colorblind, save, labTier });
          return { vm, unlocked, discovered, equipped: unlocked && equippedId === d.id };
        })
        .filter(item => {
          if (evoFilter === 'unlocked' && !item.unlocked) return false;
          if (evoFilter === 'locked' && item.unlocked) return false;
          if (evoFilter === 'discovered' && !item.discovered) return false;
          if (q.length > 0) {
            if (item.unlocked) {
              const synLabels = item.vm.synergyEdges.map(e => `${e.shortRoleLabel} ${e.label}`).join(' ');
              const hay = `${w.name} ${item.vm.name} ${item.vm.conditionFull} ${item.vm.effectText} ${synLabels}`.toLowerCase();
              if (!hay.includes(q)) return false;
            } else {
              // Locked evolutions match ONLY non-spoiler requirement metadata (never name/trigger/effect/synergy)
              const reqWeaponName = item.vm.unlockBounty?.requiresWeapon
                ? armoryBaseWeapon(item.vm.unlockBounty.requiresWeapon)?.name ?? ''
                : '';
              const hay = `${w.name} locked ${item.vm.unlockBounty?.name ?? ''} ${item.vm.unlockBounty?.description ?? ''} ${reqWeaponName} ${item.vm.unlockHintText ?? ''}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
          }
          return true;
        });
      if (items.length === 0) continue;
      out.push({
        weaponId,
        weaponName: w.name,
        ownedWeapon: ownedWeaponSet.has(weaponId),
        equippedEvoId: equippedId,
        unlockedCount: unlockedInWeapon,
        totalCount: allDefs.length,
        items,
      });
    }
    // Owned weapons with unlocked evolutions rise to the top for instant relevance
    return out.sort((a, b) => {
      if (a.ownedWeapon !== b.ownedWeapon) return a.ownedWeapon ? -1 : 1;
      if (a.unlockedCount !== b.unlockedCount) return b.unlockedCount - a.unlockedCount;
      return a.weaponName.localeCompare(b.weaponName);
    });
  }, [evoQuery, evoFilter, save, unlockedEvoSet, discoveredEvoSet, ownedWeaponSet, colorblind, labTier]);

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={st.top}>
        <TouchableOpacity onPress={onClose} style={st.back} accessibilityLabel="Back to map">
          <Icon name="ui/back-arrow" size={20} color={INK} noShadow />
        </TouchableOpacity>
        <Icon name={TAB_META[tab].icon} size={22} color={INK} />
        <Text style={st.title} numberOfLines={1}>{TAB_META[tab].title}</Text>
        <View style={{ flex: 1 }} />
        <Text style={st.count}>
          {tab === 'mechanics'
            ? `${known}/${entries.length}`
            : tab === 'fighters'
              ? `${save.unlockedFighters.length}/${FIGHTERS.length}`
              : tab === 'critters'
                ? `${discoveredCritters}/${totalCritters}`
                : `${unlockedEvoCount}/${totalEvoCount}`}
        </Text>
      </View>

      <View style={st.tabsBar}>
        <View style={st.tabs}>
          <TouchableOpacity
            testID="guide-tab-mechanics"
            disabled={tab === 'mechanics'}
            onPress={() => { sfx('click'); setTab('mechanics'); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'mechanics' }}
            style={[st.tab, tab === 'mechanics' && st.tabOn]}
          >
            <Icon name="lorc/open-book" size={14} color={INK} />
            <Text style={[st.tabText, tab === 'mechanics' && st.tabTextOn]} numberOfLines={1}>RULES</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="guide-tab-fighters"
            disabled={tab === 'fighters'}
            onPress={() => { sfx('click'); setTab('fighters'); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'fighters' }}
            style={[st.tab, tab === 'fighters' && st.tabOn]}
          >
            <Icon name="lorc/tree-branch" size={14} color={INK} />
            <Text style={[st.tabText, tab === 'fighters' && st.tabTextOn]} numberOfLines={1}>FIGHTERS</Text>
          </TouchableOpacity>
          {evoKnown && (
            <TouchableOpacity
              testID="guide-tab-evolutions"
              disabled={tab === 'evolutions'}
              onPress={() => { sfx('click'); setTab('evolutions'); }}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'evolutions' }}
              style={[st.tab, tab === 'evolutions' && st.tabOn]}
            >
              <Icon name="lorc/crystal-shine" size={14} color={INK} />
              <Text style={[st.tabText, tab === 'evolutions' && st.tabTextOn]} numberOfLines={1}>EVOLUTIONS</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            testID="guide-tab-critters"
            disabled={tab === 'critters'}
            onPress={() => { sfx('click'); setTab('critters'); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'critters' }}
            style={[st.tab, tab === 'critters' && st.tabOn]}
          >
            <Icon name="lorc/cat" size={14} color={INK} />
            <Text style={[st.tabText, tab === 'critters' && st.tabTextOn]} numberOfLines={1}>CRITTERS</Text>
          </TouchableOpacity>
        </View>
      </View>

      {tab === 'mechanics' && (
        <ScrollView contentContainerStyle={[st.grid, { paddingBottom: insets.bottom + 24 }]}>
          {onReplayWalkthrough && (
            <TouchableOpacity
              testID="guide-replay-walkthrough"
              accessibilityRole="button"
              accessibilityLabel="Replay How to Play"
              onPress={() => {
                sfx('confirm');
                onReplayWalkthrough();
              }}
              style={st.walkthroughCard}
              activeOpacity={0.85}
            >
              <View style={st.walkthroughIcon}>
                <Icon name="lorc/crossed-swords" size={22} color={INK} />
              </View>
              <View style={st.walkthroughTextWrap}>
                <Text style={st.walkthroughTitle}>Replay How to Play</Text>
                <Text style={st.walkthroughSub}>
                  Practice matching shapes and colors with step-by-step hints.
                </Text>
              </View>
            </TouchableOpacity>
          )}
          {entries.map(({ m, where, known: k }) => (
            <TouchableOpacity
              key={m.id}
              disabled={!k}
              onPress={() => setOpen(m)}
              style={[st.entry, !k && st.entryLocked]}
              activeOpacity={0.85}
            >
              <View style={st.icon}>
                <Icon name={k ? m.icon : 'lorc/uncertainty'} size={28} color={k ? INK : '#A69F95'} />
              </View>
              <Text style={st.name} numberOfLines={2}>{k ? m.title : '???'}</Text>
              <Text style={st.where}>{where}</Text>
            </TouchableOpacity>
          ))}
          {(hazardsSeen.timeBombs || hazardsSeen.snares) && (
            <View style={[st.howCard, { width: '100%' }]} testID="guide-hazards">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="lorc/wolf-trap" size={20} color={TONE.tradeoff} />
                <Text style={st.howTitle}>Hazards</Text>
              </View>
              {hazardsSeen.timeBombs && (
                <Text style={st.howBody}>
                  Time Bomb: a card with a fuse counts down. Match it before it reaches 0, or lose 1 Heart. Defusing under 8s scores a Hot bonus (+14 base), and under 5s scores a Clutch bonus (+24 base)!
                </Text>
              )}
              {hazardsSeen.snares && (
                <Text style={st.howBody}>
                  Snare: an arrow in the corner points at a neighbor. Matching the snared card costs a heart; matching the card it points at defuses it for +8 base damage.
                </Text>
              )}
            </View>
          )}
          <View style={[st.howCard, { width: '100%' }]} testID="guide-combat-tips">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="lorc/crossed-swords" size={20} color={TONE.combo} />
              <Text style={st.howTitle}>Combat &amp; Belt Rules</Text>
            </View>
            {(() => {
              const woodsOpen = isBiomeOpen(save, 'woods') || (save.stars['1-10'] ?? 0) >= 1;
              const parryKnown = isMechanicKnown(save, 'set_parry') || (save.stars['1-6'] ?? 0) >= 1;
              const sacrificeUnlocked = (save.stars['2-5'] ?? 0) >= 1 || (save.stars['2-6'] ?? 0) >= 1;
              const hasUnderstudy = save.armory.includes('understudy');
              const tips: string[] = [
                woodsOpen
                  ? '• Belt Synergies & Clashes: weapons sharing Synergy tags (Burn, Blast, Holo, Echoes, Marks, etc.) boost each other’s base damage. Some foes resist a tag (marked on your belt as a Clash) — swap in unresisted weapons for full power.'
                  : '• Belt Synergies: weapons sharing Synergy tags (like Blasts or Marks) boost each other’s power when carried together on your belt.',
              ];
              if (hasUnderstudy) {
                tips.push('• Understudy order: place Understudy directly to the right of the weapon you want it to copy (it does nothing in Slot 1).');
              }
              if (sacrificeUnlocked) {
                tips.push('• Swap 1♥ (2-6+): spend 1 Heart to redraw 3 clogged cards and blast the foe for 18 shockwave damage (needs 2+ Hearts).');
              }
              if (save.coinsUnlocked) {
                tips.push('• Retreat & Coins: retreating after 5+ Matches lets you keep 50% of the coins you earned in that fight.');
              }
              tips.push(
                woodsOpen
                  ? '• Friendly Tailwind & Starfall Cauldron: after 2+ losses on a level, toggle Friendly Tailwind for +2 ♥, +20% clock/matches, and 25% slower Parries (1★ cap). In World 2+, wager coins in the Starfall Cauldron for tougher foes and up to 2× battle coins.'
                  : parryKnown
                    ? '• Friendly Tailwind: after 2+ losses on a level, toggle Friendly Tailwind for +2 ♥, +20% extra matches, and slower enemy attacks (1★ cap).'
                    : '• Friendly Tailwind: after 2+ losses on a level, toggle Friendly Tailwind for +2 ♥ and +20% extra matches (1★ cap).'
              );
              return <Text style={st.howBody}>{tips.join('\n')}</Text>;
            })()}
          </View>
        </ScrollView>
      )}

      {tab === 'fighters' && (
        <ScrollView contentContainerStyle={[st.recipesWrap, { paddingBottom: insets.bottom + 24 }]}>
          <View style={st.howCard} testID="guide-skill-trees">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="lorc/tree-branch" size={20} color={TONE.combo} />
              <Text style={st.howTitle}>Passives &amp; Skill Trees</Text>
            </View>
            <Text style={st.howBody}>
              Every fighter has built-in main power(s) that are always on. Their skill tree grows out from those main power(s).{'\n'}
              Each fighter gets their own pool of all your earned stars (spending never takes stars from other fighters or re-locks a world), up to a 65% Skill Limit per tree. Some Big Upgrades come in mutually exclusive pairs — choose one per pair.{'\n'}
              A node opens once something it links to is owned, and every star refunds 100% free anytime.
            </Text>
          </View>
          {FIGHTERS.map(f => {
            const met = save.unlockedFighters.includes(f.name);
            return (
              <View key={f.name} style={[st.recipeCard, met && st.recipeCardDiscovered]} testID={`guide-fighter-${f.name}`}>
                <View style={st.recipeHead}>
                  <View style={st.recipeAvatar}>
                    {met ? <Icon name={f.icon} size={30} color={INK} /> : <Silhouette icon={f.icon} size={22} light />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.recipeName}>{met ? f.name : '??? Fighter'}</Text>
                    <Text style={st.recipeBadge}>{met ? f.blurb : unlockHint({ kind: 'fighter', id: f.name }, save) ?? ''}</Text>
                  </View>
                </View>
                {met && f.passives.map(id => {
                  const p = getPassive(id);
                  return (
                    <View key={id} style={st.reqRow}>
                      <Icon name={p.icon} size={16} color={INK} />
                      <Text style={st.reqText}><Text style={{ fontWeight: '900' }}>{p.name}: </Text>{p.text}</Text>
                    </View>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>
      )}

      {tab === 'evolutions' && (
        <FlatList
          data={evoGroups}
          keyExtractor={g => g.weaponId}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          contentContainerStyle={[st.recipesWrap, { paddingBottom: insets.bottom + 24 }]}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              <View style={st.howCard} testID="guide-evolutions-how">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="lorc/crystal-shine" size={20} color={TONE.combo} />
                  <Text style={st.howTitle}>Weapon Evolutions ({unlockedEvoCount}/{totalEvoCount})</Text>
                </View>
                <Text style={st.howBody}>
                  1. Unlock Weapon Evolutions through Weapon Bounties &amp; milestones ({unlockedEvoCount} unlocked · {discoveredEvoCount} triggered).{'\n'}
                  2. Equip 1 Evolution per weapon in the Armory or Level Preview.{'\n'}
                  3. Hit that weapon’s in-fight trigger to awaken it — Permanent evolutions stay active all fight and power up again when re-triggered, while One-Shot evolutions unleash a single huge finisher!
                </Text>
              </View>

              <View style={st.filterCard}>
                <View style={st.searchRow}>
                  <Icon name="lorc/magnifying-glass" size={14} color={INK} />
                  <TextInput
                    testID="guide-evo-search"
                    value={evoQuery}
                    onChangeText={setEvoQuery}
                    placeholder="Search weapon, evolution, or bounty..."
                    placeholderTextColor="rgba(56,56,56,0.5)"
                    style={st.searchInput}
                    accessibilityLabel="Search Evolutions"
                  />
                  {evoQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setEvoQuery('')} accessibilityLabel="Clear search">
                      <Icon name="lorc/cross-mark" size={13} color={INK} />
                    </TouchableOpacity>
                  )}
                </View>
                <View style={st.filterRow}>
                  {(
                    [
                      { id: 'all', label: `All (${totalEvoCount})` },
                      { id: 'unlocked', label: `Unlocked (${unlockedEvoCount})` },
                      { id: 'discovered', label: `Triggered (${discoveredEvoCount})` },
                      { id: 'locked', label: `Locked (${lockedEvoCount})` },
                    ] as const
                  ).map(f => (
                    <TouchableOpacity
                      key={f.id}
                      testID={`guide-evo-filter-${f.id}`}
                      onPress={() => { sfx('click'); setEvoFilter(f.id); }}
                      style={[st.filterPill, evoFilter === f.id && st.filterPillOn]}
                    >
                      <Text style={[st.filterPillText, evoFilter === f.id && st.filterPillTextOn]}>{f.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={st.emptyBox}>
              <Text style={st.howBody}>No evolutions match this filter yet.</Text>
            </View>
          }
          renderItem={({ item: group }) => {
            const w = armoryBaseWeapon(group.weaponId);
            return (
              <View style={[st.recipeCard, group.unlockedCount > 0 && st.recipeCardDiscovered]} testID={`guide-evo-weapon-${group.weaponId}`}>
                <View style={st.weaponGroupHead}>
                  {w && <WeaponAvatar weapon={w} size={32} />}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.weaponGroupName} numberOfLines={1}>{group.weaponName}</Text>
                    <Text style={st.weaponGroupSub}>
                      {group.ownedWeapon ? 'In Armory' : 'Armory weapon'} · {group.unlockedCount}/{group.totalCount} unlocked
                    </Text>
                  </View>
                  <View style={st.pipsRow}>
                    {Array.from({ length: group.totalCount }, (_, idx) => (
                      <View
                        key={idx}
                        style={[st.evoPip, idx < group.unlockedCount && st.evoPipOn]}
                      />
                    ))}
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  {group.items.map(({ vm, unlocked, discovered, equipped }) =>
                    unlocked ? (
                      <View
                        key={vm.id}
                        testID={`guide-evo-${vm.id}`}
                        style={[
                          st.evoItemRow,
                          equipped && st.evoItemEquipped,
                        ]}
                      >
                        <View style={[st.evoMiniIcon, { backgroundColor: '#F3E8FF', borderColor: INK }]}>
                          <Icon
                            name={vm.icon}
                            size={15}
                            color={INK}
                            noShadow
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={st.evoItemTop}>
                            <Text style={st.evoItemName} numberOfLines={1}>{vm.name}</Text>
                            <View style={st.evoItemBadges}>
                              {vm.oneShot ? (
                                <View style={st.evoOneShotPill}>
                                  <Text style={st.evoOneShotText}>ONE-SHOT</Text>
                                </View>
                              ) : vm.permanent ? (
                                <View style={st.evoPermPill}>
                                  <Text style={st.evoPermText}>PERMANENT</Text>
                                </View>
                              ) : null}
                              <Text style={st.evoItemTag}>
                                {equipped
                                  ? 'EQUIPPED'
                                  : discovered
                                    ? 'TRIGGERED'
                                    : 'UNLOCKED'}
                              </Text>
                            </View>
                          </View>
                          <Text style={st.evoItemCond}>
                            Trigger: {vm.conditionFull} · {vm.permanent ? 'Stays all fight' : vm.oneShot ? 'One-Shot finisher' : `${vm.durationSec}s`}
                          </Text>
                          <Text style={st.evoItemDesc}>{vm.effectText}</Text>
                          {vm.synergyEdges.length > 0 && (
                            <View style={st.evoSynRow}>
                              {vm.synergyEdges.map(edge => (
                                <View
                                  key={`${edge.edgeRole}-${edge.id}`}
                                  style={[
                                    st.evoSynPill,
                                    { backgroundColor: edge.paleBg, borderColor: edge.edgeRole === 'anti' ? '#D97706' : edge.color },
                                    edge.edgeRole === 'anti' && st.evoSynPillAnti,
                                  ]}
                                >
                                  <Icon name={edge.icon} size={9} color={edge.color} noShadow />
                                  <Text style={st.evoSynText}>{edge.glyph} {edge.shortRoleLabel} · {edge.label}</Text>
                                </View>
                              ))}
                            </View>
                          )}
                        </View>
                      </View>
                    ) : (
                      <LockedEvolutionCard
                        key={vm.id}
                        option={vm}
                        saveContext={save}
                        onJumpToBounty={save.bountiesUnlocked ? onJumpToBounty : undefined}
                        testID={`guide-evo-${vm.id}`}
                      />
                    )
                  )}
                </View>
              </View>
            );
          }}
        />
      )}

      {tab === 'critters' && (
        <CritterGallery mode="gallery" save={save} bottomInset={insets.bottom} />
      )}

      <MechanicIntro mechanic={open} onClose={() => setOpen(null)} cta="Close" quiz={false} dismissible />
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: COLORS.canvasWhite, borderBottomWidth: 2, borderBottomColor: INK },
  back: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  title: { flexShrink: 1, fontWeight: '900', letterSpacing: 2, color: INK, fontSize: 16 },
  count: { fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  tabsBar: { backgroundColor: '#E5DDD0', borderBottomWidth: 2, borderBottomColor: INK, paddingTop: 8 },
  tabs: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingHorizontal: 8, maxWidth: 620, width: '100%', alignSelf: 'center' },
  tab: { flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 2, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderWidth: 1.5, borderBottomWidth: 0, borderColor: '#B8B0A4', backgroundColor: '#EFE9DE', marginTop: 3 },
  tabOn: { backgroundColor: COLORS.paperBeige, borderColor: INK, borderWidth: 2, borderBottomWidth: 0, marginTop: 0, marginBottom: -2, paddingVertical: 8 },
  tabText: { flexShrink: 1, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.2, color: INK, opacity: 0.72 },
  tabTextOn: { fontWeight: '900', opacity: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12, justifyContent: 'center', maxWidth: 620, alignSelf: 'center' },
  walkthroughCard: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.actionYellow, borderRadius: 10, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 12, minHeight: 56 },
  walkthroughIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  walkthroughTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  walkthroughTitle: { fontSize: 14, fontWeight: '900', color: INK, flexShrink: 1 },
  walkthroughSub: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: INK, opacity: 0.85, flexShrink: 1 },
  entry: { width: 104, alignItems: 'center', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 10, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 8 },
  entryLocked: { borderColor: TONE.spentEdge, backgroundColor: '#EFEAE2' },
  icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 12, fontWeight: '800', color: INK, textAlign: 'center' },
  where: { fontSize: 10, fontWeight: '700', color: INK, opacity: 0.6 },
  recipesWrap: { padding: 12, gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' },
  howCard: { backgroundColor: TONE.comboPale, borderRadius: 10, borderWidth: 2, borderColor: INK, padding: 12, gap: 6 },
  howTitle: { fontWeight: '900', fontSize: 14, color: INK },
  howBody: { fontSize: 12, lineHeight: 18, color: INK },
  filterCard: { backgroundColor: COLORS.canvasWhite, borderRadius: 10, borderWidth: 2, borderColor: INK, padding: 8, gap: 7 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: '#C5BCB0', paddingHorizontal: 8, paddingVertical: 4 },
  searchInput: { flex: 1, fontSize: 13, fontWeight: '600', color: INK, paddingVertical: 3 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  filterPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderColor: '#B8B0A4', backgroundColor: COLORS.paperBeige },
  filterPillOn: { backgroundColor: COLORS.actionYellow, borderColor: INK },
  filterPillText: { fontSize: 11, fontWeight: '800', color: INK },
  filterPillTextOn: { fontWeight: '900', color: INK },
  emptyBox: { padding: 20, alignItems: 'center' },
  recipeCard: { backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: '#B8B0A4', padding: 12, gap: 8 },
  recipeCardDiscovered: { borderColor: INK, backgroundColor: '#FFFDF7' },
  recipeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recipeAvatar: { width: 54, height: 54, borderRadius: 12, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center' },
  recipeName: { fontWeight: '900', fontSize: 16, color: INK },
  recipeBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reqText: { flex: 1, fontSize: 12, color: INK },
  weaponGroupHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weaponGroupName: { flexShrink: 1, fontWeight: '900', fontSize: 15, color: INK },
  weaponGroupSub: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.68 },
  pipsRow: { flexDirection: 'row', gap: 3 },
  evoPip: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1.5, borderColor: '#A8A29E', backgroundColor: COLORS.paperBeige },
  evoPipOn: { backgroundColor: '#7C3AED', borderColor: INK },
  evoItemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: '#C5BCB0', padding: 8 },
  evoItemEquipped: { backgroundColor: '#FFFBEB', borderColor: INK },
  evoItemLocked: { opacity: 0.82, borderStyle: 'dashed' },
  evoMiniIcon: { width: 28, height: 28, borderRadius: 7, borderWidth: 1.5, borderColor: '#A8A29E', backgroundColor: '#EAE4DA', alignItems: 'center', justifyContent: 'center' },
  evoItemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  evoItemBadges: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  evoOneShotPill: { backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1, borderColor: '#DC2626', paddingHorizontal: 5.5, paddingVertical: 1 },
  evoOneShotText: { fontSize: 9.5, fontWeight: '900', color: '#991B1B', letterSpacing: 0.3 },
  evoPermPill: { backgroundColor: '#F3E8FF', borderRadius: 999, borderWidth: 1, borderColor: '#C4B5FD', paddingHorizontal: 5.5, paddingVertical: 1 },
  evoPermText: { fontSize: 9.5, fontWeight: '900', color: '#5B21B6', letterSpacing: 0.3 },
  evoItemName: { flex: 1, flexShrink: 1, fontSize: 13, fontWeight: '900', color: INK },
  evoItemTag: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5, color: '#6D28D9' },
  evoItemCond: { fontSize: 11.5, fontWeight: '800', color: '#4C1D95' },
  evoItemDesc: { fontSize: 12, color: INK, lineHeight: 16 },
  evoSynRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  evoSynPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, paddingHorizontal: 5.5, paddingVertical: 1 },
  evoSynPillAnti: { borderStyle: 'dashed' },
  evoSynText: { fontSize: 9.5, fontWeight: '800', color: INK },
  evoItemHint: { fontSize: 11, fontWeight: '700', color: '#92400E', marginTop: 2 },
});

export default FieldGuide;
