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
  Image,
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
import {
  ManilaTabs,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTextureLayer,
  WashiTape,
  type ManilaTabItem,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { EvoRichText } from './EvoRichText';
import { FighterAvatar } from '@/components/fighters';
import { useColorblind } from '@/utils/cardColors';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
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
    MECHANICS.evo_counter ? { m: MECHANICS.evo_counter, where: 'Evolutions', known: evoKnown } : null,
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

  const guideTabs = useMemo<ManilaTabItem[]>(() => {
    const items: ManilaTabItem[] = [
      { key: 'mechanics', label: 'RULES', icon: 'lorc/open-book', testID: 'guide-tab-mechanics' },
      { key: 'fighters', label: 'FIGHTERS', icon: 'lorc/tree-branch', testID: 'guide-tab-fighters' },
    ];
    if (evoKnown) {
      items.push({
        key: 'evolutions',
        label: 'EVOLUTIONS',
        icon: 'lorc/crystal-shine',
        testID: 'guide-tab-evolutions',
      });
    }
    items.push({ key: 'critters', label: 'CRITTERS', icon: 'lorc/cat', testID: 'guide-tab-critters' });
    return items;
  }, [evoKnown]);

  const countLabel =
    tab === 'mechanics'
      ? `${known}/${entries.length}`
      : tab === 'fighters'
        ? `${save.unlockedFighters.length}/${FIGHTERS.length}`
        : tab === 'critters'
          ? `${discoveredCritters}/${totalCritters}`
          : `${unlockedEvoCount}/${totalEvoCount}`;

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <PaperTextureLayer tone="cream" opacity={0.62} />

      {/* Warm walnut-kraft handbook header + physical Manila folder tabs */}
      <View style={st.headerChrome}>
        <NineSlicePlate
          source={NB3_HUB_ASSETS.workbenchHeader}
          slice={NB3_HUB_SLICES.workbenchHeader.slice}
          edgeWidth={{ top: 16, right: 18, bottom: 16, left: 18 }}
        />
        <View style={st.top}>
          <TouchableOpacity onPress={onClose} style={st.back} accessibilityLabel="Back to map">
            <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={{ width: 34, height: 34 }}>
              <Image
                source={NB3_ASSETS.mapIconBack}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={{ width: '100%', height: '100%' }}
              />
            </View>
          </TouchableOpacity>
          <View style={st.titleIconPlate}>
            <Image
              source={NB3_ASSETS.mapIconGuide}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={{ width: 32, height: 32 }}
            />
          </View>
          <Text style={st.title} numberOfLines={1}>{TAB_META[tab].title}</Text>
          <View style={{ flex: 1 }} />
          <View style={st.countPill}>
            <Text style={st.count} numberOfLines={1}>{countLabel}</Text>
          </View>
        </View>

        <View style={st.tabsBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={st.tabsScrollContent}
          >
            <ManilaTabs
              tabs={guideTabs}
              activeKey={tab}
              variant="cream"
              compact
              onSelect={key => {
                if (key === tab) return;
                sfx('click');
                setTab(key as GuideTab);
              }}
              style={[st.manilaTabs, { minWidth: evoKnown ? 388 : 296 }]}
            />
          </ScrollView>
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
              style={st.walkthroughWrap}
              activeOpacity={0.85}
            >
              <WashiTape variant="cream" angle={-10} width={44} height={12} opacity={0.85} style={st.walkthroughTape} />
              <PaperSurface
                tone="gold"
                stitched
                stitchInset={4}
                elevation="sm"
                radius={12}
                borderWidth={1.75}
                borderColor={PAPER.goldEdge}
                style={st.walkthroughSurface}
                contentStyle={st.walkthroughCard}
              >
                <View style={st.walkthroughIcon}>
                  <PaperSticker borderPx={1.4} showShadow={false}>
                    <Icon name="lorc/crossed-swords" size={21} color={INK} />
                  </PaperSticker>
                </View>
                <View style={st.walkthroughTextWrap}>
                  <Text style={st.walkthroughTitle}>Replay How to Play</Text>
                  <Text style={st.walkthroughSub}>
                    Practice matching shapes and colors with step-by-step hints.
                  </Text>
                </View>
              </PaperSurface>
            </TouchableOpacity>
          )}
          {entries.map(({ m, where, known: k }) => (
            <TouchableOpacity
              key={m.id}
              disabled={!k}
              onPress={() => setOpen(m)}
              style={st.entryTap}
              activeOpacity={0.85}
            >
              <PaperSurface
                tone={k ? 'cream' : 'creamMuted'}
                stitched={k}
                stitchInset={3}
                elevation={k ? 'sm' : 'none'}
                radius={11}
                borderWidth={1.5}
                borderColor={k ? PAPER.kraftRim : TONE.spentEdge}
                style={k ? st.entrySurface : st.entrySurfaceLocked}
                contentStyle={st.entry}
              >
                <View style={[st.icon, !k && st.iconLocked]}>
                  {k ? (
                    <PaperSticker borderPx={1.3} showShadow={false}>
                      <Icon name={m.icon} size={26} color={INK} />
                    </PaperSticker>
                  ) : (
                    <Icon name="lorc/uncertainty" size={26} color={PAPER.inkSoft} />
                  )}
                </View>
                <Text style={st.name} numberOfLines={2}>{k ? m.title : '???'}</Text>
                <Text style={st.where} numberOfLines={1}>{where}</Text>
              </PaperSurface>
            </TouchableOpacity>
          ))}
          {(hazardsSeen.timeBombs || hazardsSeen.snares) && (
            <View style={st.noteHost} testID="guide-hazards">
              <WashiTape variant="kraft" angle={10} width={44} height={12} opacity={0.8} style={st.noteTape} />
              <PaperSurface
                tone="cream"
                stitched
                stitchInset={4}
                elevation="sm"
                radius={12}
                borderWidth={1.75}
                borderColor={PAPER.kraftRim}
                style={st.cardLedge}
                contentStyle={st.howCard}
              >
                <PaperRibbon tone="terracotta" size="xs" notches="right" stitched icon="lorc/wolf-trap" label="Hazards" />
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
              </PaperSurface>
            </View>
          )}
          <View style={st.noteHost} testID="guide-combat-tips">
            <WashiTape variant="mint" angle={-8} width={46} height={12} opacity={0.82} style={st.noteTapeLeft} />
            <PaperSurface
              tone="cream"
              stitched
              stitchInset={4}
              elevation="sm"
              radius={12}
              borderWidth={1.75}
              borderColor={PAPER.kraftRim}
              style={st.cardLedge}
              contentStyle={st.howCard}
            >
              <PaperRibbon tone="teal" size="xs" notches="right" stitched icon="lorc/crossed-swords" label="Combat & Belt Rules" />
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
            </PaperSurface>
          </View>
        </ScrollView>
      )}

      {tab === 'fighters' && (
        <ScrollView contentContainerStyle={[st.recipesWrap, { paddingBottom: insets.bottom + 24 }]}>
          <View style={st.noteHost} testID="guide-skill-trees">
            <WashiTape variant="cream" angle={-6} width={50} height={13} opacity={0.84} style={st.noteTape} />
            <PaperSurface
              tone="lavender"
              stitched
              stitchInset={4}
              elevation="sm"
              radius={12}
              borderWidth={1.75}
              borderColor="#C3B0DF"
              style={st.cardLedge}
              contentStyle={st.howCard}
            >
              <PaperRibbon tone="purple" size="xs" notches="right" stitched icon="lorc/tree-branch" label="Passives & Skill Trees" />
              <Text style={st.howBody}>
                Every fighter has built-in main power(s) that are always on. Their skill tree grows out from those main power(s).{'\n'}
                Each fighter gets their own pool of all your earned stars (spending never takes stars from other fighters or re-locks a world), up to a 65% Skill Limit per tree. Some Big Upgrades come in mutually exclusive pairs — choose one per pair.{'\n'}
                A node opens once something it links to is owned, and every star refunds 100% free anytime.
              </Text>
            </PaperSurface>
          </View>
          {FIGHTERS.map(f => {
            const met = save.unlockedFighters.includes(f.name);
            return (
              <View key={f.name} style={st.noteHost} testID={`guide-fighter-${f.name}`}>
                {met && (
                  <WashiTape variant="gold" angle={12} width={40} height={11} opacity={0.82} style={st.noteTape} />
                )}
                <PaperSurface
                  tone={met ? 'cream' : 'creamMuted'}
                  stitched={met}
                  stitchInset={4}
                  elevation={met ? 'sm' : 'none'}
                  radius={12}
                  borderWidth={1.75}
                  borderColor={met ? PAPER.kraftRim : '#C6B79E'}
                  style={st.cardLedge}
                  contentStyle={st.recipeCard}
                >
                  <View style={st.recipeHead}>
                    <View style={[st.recipeAvatar, !met && st.recipeAvatarLocked]}>
                      {met ? (
                        <FighterAvatar character={f.name} size={46} animate={false} lightweight />
                      ) : (
                        <Silhouette icon={f.icon} size={22} light />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={st.recipeName} numberOfLines={1}>{met ? f.name : '??? Fighter'}</Text>
                      <Text style={st.recipeBadge}>{met ? f.blurb : unlockHint({ kind: 'fighter', id: f.name }, save) ?? ''}</Text>
                    </View>
                  </View>
                  {met && (
                    <View style={st.passiveDivider}>
                      {f.passives.map(id => {
                        const p = getPassive(id);
                        return (
                          <View key={id} style={st.reqRow}>
                            <View style={st.reqIconDot}>
                              <PassiveArtIcon passiveId={id} fallbackIcon={p.icon} size={20} color={INK} />
                            </View>
                            <Text style={st.reqText}><Text style={st.reqBold}>{p.name}: </Text>{p.text}</Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </PaperSurface>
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
              <View style={st.noteHost} testID="guide-evolutions-how">
                <WashiTape variant="lavender" angle={-8} width={48} height={12} opacity={0.85} style={st.noteTape} />
                <PaperSurface
                  tone="lavender"
                  stitched
                  stitchInset={4}
                  elevation="sm"
                  radius={12}
                  borderWidth={1.75}
                  borderColor="#C3B0DF"
                  style={st.cardLedge}
                  contentStyle={st.howCard}
                >
                  <PaperRibbon
                    tone="purple"
                    size="xs"
                    notches="right"
                    stitched
                    icon="lorc/crystal-shine"
                    label={`Weapon Evolutions (${unlockedEvoCount}/${totalEvoCount})`}
                  />
                  <Text style={st.howBody}>
                    1. Unlock Weapon Evolutions through Weapon Bounties &amp; milestones ({unlockedEvoCount} unlocked · {discoveredEvoCount} triggered).{'\n'}
                    2. Equip 1 Evolution per weapon in the Armory or Level Preview.{'\n'}
                    3. Hit that weapon’s in-fight trigger to awaken it — Permanent evolutions stay active all fight and power up again when re-triggered, while One-Shot evolutions unleash a single huge finisher!
                  </Text>
                </PaperSurface>
              </View>

              <PaperSurface
                tone="cream"
                stitched
                stitchInset={3}
                elevation="sm"
                radius={12}
                borderWidth={1.75}
                borderColor={PAPER.kraftRim}
                style={st.cardLedge}
                contentStyle={st.filterCard}
              >
                <View style={st.searchRow}>
                  <Icon name="lorc/magnifying-glass" size={14} color={PAPER.inkMuted} noShadow />
                  <TextInput
                    testID="guide-evo-search"
                    value={evoQuery}
                    onChangeText={setEvoQuery}
                    placeholder="Search weapon, evolution, or bounty..."
                    placeholderTextColor={PAPER.inkSoft}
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
              </PaperSurface>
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
              <PaperSurface
                testID={`guide-evo-weapon-${group.weaponId}`}
                tone="cream"
                stitched
                stitchInset={4}
                elevation="sm"
                radius={12}
                borderWidth={1.75}
                borderColor={group.unlockedCount > 0 ? PAPER.kraftRim : '#C6B79E'}
                style={st.cardLedge}
                contentStyle={st.recipeCard}
              >
                <View style={st.weaponGroupHead}>
                  {w && (
                    <View style={st.weaponAvatarPlate}>
                      <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={34} />
                    </View>
                  )}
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

                <View style={{ gap: 7 }}>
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
                        <View style={st.evoMiniIcon}>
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
                          <EvoRichText text={vm.effectText} evoScaling={vm.evoScaling} style={st.evoItemDesc} />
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
              </PaperSurface>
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
  root: { flex: 1, backgroundColor: PAPER.creamDeep, position: 'relative' },
  headerChrome: {
    position: 'relative',
    backgroundColor: PAPER.walnut,
    borderBottomWidth: 1.5,
    borderBottomColor: '#CBB89A',
    overflow: 'visible',
    zIndex: 4,
  },
  headerStitch: {
    position: 'absolute',
    top: 4,
    left: 6,
    right: 6,
    height: 0,
    borderTopWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.18)',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
  },
  back: {
    position: 'relative',
    width: 44,
    height: 44,
    marginVertical: -4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  backStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 15,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  titleIconPlate: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: PAPER.goldLight,
    fontSize: 16,
  },
  countPill: {
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  count: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    fontSize: 12,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  tabsBar: {
    paddingTop: 2,
  },
  tabsScrollContent: {
    flexGrow: 1,
    minWidth: '100%',
    justifyContent: 'center',
  },
  manilaTabs: {
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    padding: 12,
    justifyContent: 'center',
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
  },
  walkthroughWrap: { position: 'relative', width: '100%' },
  walkthroughTape: { position: 'absolute', top: -4, right: 16, zIndex: 20 },
  walkthroughSurface: { borderBottomWidth: 3.5, borderBottomColor: '#9B7012' },
  walkthroughCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, minHeight: 58 },
  walkthroughIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walkthroughTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  walkthroughTitle: { fontFamily: DISPLAY_FONT, fontSize: 14.5, fontWeight: '900', color: INK, flexShrink: 1 },
  walkthroughSub: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16, fontWeight: '600', color: PAPER.inkMuted, flexShrink: 1 },
  entryTap: { width: 102 },
  entrySurface: { borderBottomWidth: 3, borderBottomColor: PAPER.kraftRim },
  entrySurfaceLocked: { borderBottomWidth: 2, borderBottomColor: TONE.spentEdge },
  entry: { alignItems: 'center', gap: 4, padding: 9, minHeight: 104 },
  icon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLocked: { backgroundColor: PAPER.creamMuted, borderColor: TONE.spentEdge },
  name: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: INK, textAlign: 'center', flexShrink: 1 },
  where: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '700', color: PAPER.inkSoft },
  noteHost: { position: 'relative', width: '100%' },
  noteTape: { position: 'absolute', top: -5, right: 14, zIndex: 20 },
  noteTapeLeft: { position: 'absolute', top: -5, left: 16, zIndex: 20 },
  cardLedge: { borderBottomWidth: 3.5, borderBottomColor: PAPER.kraftRim },
  recipesWrap: { padding: 12, gap: 11, maxWidth: 560, width: '100%', alignSelf: 'center' },
  howCard: { padding: 13, gap: 8 },
  howBody: { fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 18, color: INK },
  filterCard: { padding: 10, gap: 8 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#CBB89A',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  searchInput: { flex: 1, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: INK, paddingVertical: 2 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#CBB89A',
    backgroundColor: PAPER.creamDeep,
  },
  filterPillOn: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge, borderBottomColor: '#9B7012' },
  filterPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted },
  filterPillTextOn: { fontWeight: '900', color: INK },
  emptyBox: { padding: 20, alignItems: 'center' },
  recipeCard: { padding: 13, gap: 9 },
  recipeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recipeAvatar: {
    width: 54,
    height: 54,
    borderRadius: 12,
    borderWidth: 1.75,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  recipeAvatarLocked: { backgroundColor: PAPER.creamMuted, borderColor: TONE.spentEdge },
  recipeName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 16, color: INK, flexShrink: 1 },
  recipeBadge: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 15 },
  passiveDivider: {
    gap: 6,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A6',
    paddingTop: 8,
  },
  reqRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  reqIconDot: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  reqText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, color: INK, lineHeight: 17 },
  reqBold: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  weaponGroupHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  weaponAvatarPlate: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.25,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  weaponGroupName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 15, color: INK },
  weaponGroupSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  pipsRow: { flexDirection: 'row', gap: 3 },
  evoPip: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1.25, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep },
  evoPipOn: { backgroundColor: '#7C3AED', borderColor: INK },
  evoItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#CBB89A',
    padding: 9,
  },
  evoItemEquipped: {
    backgroundColor: '#FFF9E4',
    borderStyle: 'solid',
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
  },
  evoMiniIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.lavenderBanner,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evoItemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  evoItemBadges: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  evoOneShotPill: { backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1, borderColor: PAPER.crimson, paddingHorizontal: 5.5, paddingVertical: 1 },
  evoOneShotText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#991B1B', letterSpacing: 0.3 },
  evoPermPill: { backgroundColor: PAPER.lavenderBanner, borderRadius: 999, borderWidth: 1, borderColor: '#B8A6D6', paddingHorizontal: 5.5, paddingVertical: 1 },
  evoPermText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#5B21B6', letterSpacing: 0.3 },
  evoItemName: { flex: 1, flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK },
  evoItemTag: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5, color: '#6D28D9' },
  evoItemCond: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#4C1D95' },
  evoItemDesc: { fontFamily: BODY_FONT, fontSize: 12, color: INK, lineHeight: 16.5 },
  evoSynRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  evoSynPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, paddingHorizontal: 5.5, paddingVertical: 1 },
  evoSynPillAnti: { borderStyle: 'dashed' },
  evoSynText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '800', color: INK },
});

export default FieldGuide;
