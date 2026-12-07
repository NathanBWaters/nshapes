/**
 * Victory, Rewards & Summit Recap Studio (`RewardsSummitStudioView`).
 *
 * Reusable interactive studio mounted both inside the global PWA modal host
 * (`RewardsStudioHost`, opened from Settings -> Victory & Summit Studio) and
 * the `/dev/rewards` deep-link route:
 *  - Preview & replay every Adventure Mode Win/Reward screen (3★/2★/1★/Unlock/Defeat)
 *  - Interactive Starfall Summit Floor Reward draft (Skirmish / Elite / Act Boss)
 *  - Summit End Screen (Victory / Defeat across Solo 1P through Full 8P Co-Op Raid)
 *  - Viral Highlight Reel modal & Commemorative Crew Group Photo Studio
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import { FIGHTERS } from '@/adventure/data/fighters';
import LevelResults from '@/adventure/components/LevelResults';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import type { ScalingPassiveId } from '@/adventure/types';
import { INK } from '@/adventure/components/ui';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import { SummitHighlightReelModal } from '@/spire/components/SummitHighlightReelModal';
import { SummitGroupPhotoModal } from '@/spire/components/SummitGroupPhotoModal';
import { buildSummitRecap } from '@/spire/engine/summitRecap';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { SPIRE_WEAPON_POOL } from '@/spire/data/encounters';
import type { SpireRewardBundle, SpireRun } from '@/spire/types';
import { useSpotlightOptional } from '@/spotlight';
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { normalizeFighterName } from '@/utils/fighterMigration';
import {
  ADVENTURE_PRESET_META,
  CREW_SIZE_META,
  REWARD_STUDIO_OUTFITS,
  SUMMIT_FLOOR_META,
  WEAPON_COUNT_META,
  buildAdventureRewardPreview,
  buildSummitEndPreview,
  buildSummitFloorRewardPreview,
  resolveOutfitPreset,
  type AdventurePresetId,
  type OutfitPresetId,
  type SummitCrewSize,
  type SummitFloorKind,
  type SummitWeaponCount,
} from '@/dev/rewardsStudioData';

export interface RewardsStudioInitialQuery {
  tab?: string;
  preset?: string;
  floor?: string;
  outcome?: string;
  crew?: string;
  weapons?: string;
  fighter?: string;
  outfit?: string;
  modal?: string;
  menu?: string;
}

export interface RewardsSummitStudioViewProps {
  /** Called when the user closes the studio or taps Back / Exit. */
  onClose: () => void;
  /** Optional initial preset query (used by `/dev/rewards?...` deep links or programmatic opens). */
  initialQuery?: RewardsStudioInitialQuery;
  /** Optional dev-route jump handler; only shown when mounted inside `/dev/rewards`. */
  onNavigateDev?: (href: '/dev/fx' | '/dev/summit?start=true' | '/dev') => void;
}

type StudioSurface = 'adventure' | 'floor' | 'summit';

function parseSurface(raw?: string, hasModal?: boolean, hasCrew?: boolean): StudioSurface {
  if (raw === 'floor' || raw === 'summit' || raw === 'adventure') return raw;
  if (hasModal || hasCrew) return 'summit';
  return 'adventure';
}

function parseAdvPreset(raw?: string): AdventurePresetId {
  if (raw === 'star3' || raw === 'star2' || raw === 'star1' || raw === 'unlock' || raw === 'defeat') {
    return raw;
  }
  return 'star3';
}

function parseFloorKind(raw?: string): SummitFloorKind {
  if (raw === 'skirmish' || raw === 'elite' || raw === 'boss') return raw;
  return 'boss';
}

function parseOutfit(raw?: string): OutfitPresetId {
  if (raw === 'royal' || raw === 'wizard' || raw === 'cyber' || raw === 'equipped' || raw === 'bare') {
    return raw;
  }
  return 'royal';
}

function parseCrewSize(raw?: string): SummitCrewSize {
  const n = Number(raw);
  if (n >= 1 && n <= 8 && Number.isInteger(n)) return n as SummitCrewSize;
  return 3;
}

function parseWeaponCount(raw?: string): SummitWeaponCount {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6) return n;
  return 6;
}

function parseFighter(raw?: string): CharacterName {
  if (raw) {
    const norm = normalizeFighterName(raw.trim());
    const found = FIGHTERS.find(f => f.name.toLowerCase() === norm.toLowerCase());
    if (found) return found.name;
  }
  return 'Orange Tabby';
}

interface ChipProps {
  label: string;
  active?: boolean;
  primary?: boolean;
  icon?: IconName;
  onPress: () => void;
  testID?: string;
}

const StudioChip: React.FC<ChipProps> = ({ label, active, primary, icon, onPress, testID }) => (
  <TouchableOpacity
    testID={testID}
    onPress={onPress}
    activeOpacity={0.8}
    style={[st.chip, active && st.chipActive, primary && st.chipPrimary]}
    accessibilityRole="button"
    accessibilityState={{ selected: Boolean(active) }}
  >
    {icon && (
      <Icon
        name={icon}
        size={13}
        color={active || primary ? INK : '#E2E8F0'}
        noShadow
      />
    )}
    <Text style={[st.chipText, (active || primary) && st.chipTextDark]} numberOfLines={1}>
      {label}
    </Text>
  </TouchableOpacity>
);

export const RewardsSummitStudioView: React.FC<RewardsSummitStudioViewProps> = ({
  onClose,
  initialQuery,
  onNavigateDev,
}) => {
  const params = initialQuery ?? {};
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const isWideDesktop = winW >= 860;

  // Disable auto spotlight tours inside the preview studio
  const spotlight = useSpotlightOptional();
  const setSpotlightAuto = spotlight?.setAutoEnabled;
  const dismissSpotlight = spotlight?.dismissTransient;
  useEffect(() => {
    if (!setSpotlightAuto || !dismissSpotlight) return;
    setSpotlightAuto(false);
    return () => {
      dismissSpotlight();
      setSpotlightAuto(true);
    };
  }, [setSpotlightAuto, dismissSpotlight]);

  const initialModalParam = params.modal;
  const [surface, setSurface] = useState<StudioSurface>(() =>
    parseSurface(
      params.tab,
      initialModalParam === 'reel' || initialModalParam === 'photo',
      Boolean(params.crew),
    ),
  );
  const [advPreset, setAdvPreset] = useState<AdventurePresetId>(() => parseAdvPreset(params.preset));
  const [fighter, setFighter] = useState<CharacterName>(() => parseFighter(params.fighter));
  const [outfitPreset, setOutfitPreset] = useState<OutfitPresetId>(() => parseOutfit(params.outfit));
  const [floorKind, setFloorKind] = useState<SummitFloorKind>(() => parseFloorKind(params.floor));
  const [summitVictory, setSummitVictory] = useState<boolean>(() => params.outcome !== 'defeat');
  const [crewSize, setCrewSize] = useState<SummitCrewSize>(() => parseCrewSize(params.crew));
  const [weaponCount, setWeaponCount] = useState<SummitWeaponCount>(() => parseWeaponCount(params.weapons));
  const [shuffleIdx, setShuffleIdx] = useState(0);
  const [replayKey, setReplayKey] = useState(0);

  // Direct modal states
  const [unlockModalOpen, setUnlockModalOpen] = useState(() => initialModalParam === 'unlock');
  const [reelModalOpen, setReelModalOpen] = useState(() => initialModalParam === 'reel');
  const [photoModalOpen, setPhotoModalOpen] = useState(() => initialModalParam === 'photo');

  // Menu open/collapsed state: open by default unless launched directly into a modal
  const [menuOpen, setMenuOpen] = useState<boolean>(() => {
    if (params.menu === 'closed') return false;
    if (params.menu === 'open') return true;
    return !initialModalParam;
  });

  const savedWardrobe = useCharacterLoadout(fighter);
  const activeOutfitOverride = useMemo(() => resolveOutfitPreset(outfitPreset), [outfitPreset]);

  // ─── Section A: Adventure Mode Preview ─────────────────────────────────────
  const advPreview = useMemo(
    () => buildAdventureRewardPreview({ preset: advPreset, fighter, seed: 42 + shuffleIdx }),
    [advPreset, fighter, shuffleIdx],
  );

  // ─── Section B1: Summit Floor Reward Interactive State ─────────────────────
  const [floorDraft, setFloorDraft] = useState<{ run: SpireRun; reward: SpireRewardBundle }>(() =>
    buildSummitFloorRewardPreview({ kind: parseFloorKind(params.floor), fighter: parseFighter(params.fighter) }),
  );

  useEffect(() => {
    setFloorDraft(
      buildSummitFloorRewardPreview({ kind: floorKind, fighter, seed: 4242 + shuffleIdx * 13 }),
    );
  }, [floorKind, fighter, shuffleIdx, replayKey]);

  const handleClaimFloorWeapon = useCallback((index: number, replaceWeaponId?: string) => {
    setFloorDraft(prev => {
      const opt = prev.reward.weaponOptions[index];
      if (!opt) return prev;
      let nextWeapons = [...prev.run.weapons];
      if (replaceWeaponId) {
        nextWeapons = nextWeapons.filter(w => w !== replaceWeaponId);
      }
      if (!nextWeapons.includes(opt.weaponId)) {
        nextWeapons.push(opt.weaponId);
      }
      const nextLevels = {
        ...prev.run.weaponLevels,
        [opt.weaponId]: Math.max(prev.run.weaponLevels[opt.weaponId] ?? 0, opt.level),
      };
      const nextReward: SpireRewardBundle = { ...prev.reward, weaponClaimed: true };
      return {
        run: { ...prev.run, weapons: nextWeapons, weaponLevels: nextLevels, reward: nextReward },
        reward: nextReward,
      };
    });
  }, []);

  const handleRerollFloorWeapons = useCallback(() => {
    setFloorDraft(prev => {
      const nextCount = (prev.reward.weaponRerolls ?? 0) + 1;
      const offset = (nextCount * 3) % Math.max(1, SPIRE_WEAPON_POOL.length - 3);
      const level = prev.reward.isActBoss ? 3 : prev.reward.nodeKind === 'elite' ? 2 : 1;
      const weaponOptions = [0, 1, 2].map(i => ({
        weaponId: SPIRE_WEAPON_POOL[(offset + i) % SPIRE_WEAPON_POOL.length],
        level,
      }));
      const nextReward: SpireRewardBundle = {
        ...prev.reward,
        weaponOptions,
        weaponRerolled: true,
        weaponRerolls: nextCount,
        freeWeaponReroll: false,
      };
      return { run: { ...prev.run, reward: nextReward }, reward: nextReward };
    });
  }, []);

  const handleSkipFloorWeapon = useCallback(() => {
    setFloorDraft(prev => {
      const nextReward: SpireRewardBundle = { ...prev.reward, weaponClaimed: true };
      return { run: { ...prev.run, coins: prev.run.coins + 25, reward: nextReward }, reward: nextReward };
    });
  }, []);

  const handleClaimFloorSkill = useCallback((nodeId: string) => {
    setFloorDraft(prev => {
      const nextNodes = prev.run.skillNodes.includes(nodeId)
        ? prev.run.skillNodes
        : [...prev.run.skillNodes, nodeId];
      const nextReward: SpireRewardBundle = { ...prev.reward, skillClaimed: true };
      return { run: { ...prev.run, skillNodes: nextNodes, reward: nextReward }, reward: nextReward };
    });
  }, []);

  const handleSkipFloorSkill = useCallback(() => {
    setFloorDraft(prev => {
      const nextReward: SpireRewardBundle = { ...prev.reward, skillClaimed: true };
      return { run: { ...prev.run, reward: nextReward }, reward: nextReward };
    });
  }, []);

  const handleClaimFloorEvolution = useCallback((evoId: string) => {
    setFloorDraft(prev => {
      const def = WEAPON_EVOLUTIONS.find(e => e.id === evoId);
      const nextEquipped = def
        ? { ...prev.run.equippedEvolutions, [def.weaponId]: evoId }
        : prev.run.equippedEvolutions;
      const prevAwakened = prev.run.awakenedEvoIds ?? [];
      const nextAwakened = prevAwakened.includes(evoId)
        ? prevAwakened
        : [...prevAwakened, evoId];
      const nextReward: SpireRewardBundle = { ...prev.reward, evolutionClaimed: true };
      return {
        run: {
          ...prev.run,
          equippedEvolutions: nextEquipped,
          awakenedEvoIds: nextAwakened,
          reward: nextReward,
        },
        reward: nextReward,
      };
    });
  }, []);

  const handleSkipFloorEvolution = useCallback(() => {
    setFloorDraft(prev => {
      const nextReward: SpireRewardBundle = { ...prev.reward, evolutionClaimed: true };
      return { run: { ...prev.run, reward: nextReward }, reward: nextReward };
    });
  }, []);

  const handleClaimFloorPassive = useCallback((passiveId: ScalingPassiveId) => {
    setFloorDraft(prev => {
      const nextReward: SpireRewardBundle = { ...prev.reward, passiveClaimed: true };
      return {
        run: { ...prev.run, chosenScalingPassive: passiveId, reward: nextReward },
        reward: nextReward,
      };
    });
  }, []);

  const handleSkipFloorPassive = useCallback(() => {
    setFloorDraft(prev => {
      const nextReward: SpireRewardBundle = { ...prev.reward, passiveClaimed: true };
      return { run: { ...prev.run, reward: nextReward }, reward: nextReward };
    });
  }, []);

  // ─── Section B2 & C: Summit End Screen, Highlight Reel & Group Photo ───────
  const summitEnd = useMemo(
    () =>
      buildSummitEndPreview({
        victory: summitVictory,
        crewSize,
        fighter,
        weaponCount,
        outfitPreset,
        shuffleIdx,
      }),
    [summitVictory, crewSize, fighter, weaponCount, outfitPreset, shuffleIdx],
  );

  const summitRecap = useMemo(
    () =>
      buildSummitRecap({
        run: summitEnd.run,
        localPlayerName: summitEnd.localPlayerName,
        localWardrobe: summitEnd.localWardrobe ?? savedWardrobe,
        climbHighlights: summitEnd.climbHighlights,
        coopComparison: summitEnd.coopComparison,
        coopBreakdowns: summitEnd.coopBreakdowns,
        coopPlayers: summitEnd.coopPlayers,
      }),
    [summitEnd, savedWardrobe],
  );

  // ─── Actions ───────────────────────────────────────────────────────────────
  const handleReplay = useCallback(() => {
    setReplayKey(k => k + 1);
  }, []);

  const handleShuffle = useCallback(() => {
    setShuffleIdx(i => i + 1);
    setReplayKey(k => k + 1);
  }, []);

  const handleLaunchHighlightReel = useCallback(() => {
    setPhotoModalOpen(false);
    setUnlockModalOpen(false);
    setSurface('summit');
    if (!isWideDesktop) setMenuOpen(false);
    setReelModalOpen(true);
  }, [isWideDesktop]);

  const handleLaunchGroupPhoto = useCallback(() => {
    setReelModalOpen(false);
    setUnlockModalOpen(false);
    setSurface('summit');
    if (!isWideDesktop) setMenuOpen(false);
    setPhotoModalOpen(true);
  }, [isWideDesktop]);

  const handleOpenUnlockReveal = useCallback(() => {
    setSurface('adventure');
    setAdvPreset('unlock');
    if (!isWideDesktop) setMenuOpen(false);
    setUnlockModalOpen(true);
  }, [isWideDesktop]);

  const backLabel = onNavigateDev ? 'Back to Dev Hub' : 'Close Victory and Summit Studio';

  const activeBadgeLabel =
    surface === 'adventure'
      ? `ADV · ${ADVENTURE_PRESET_META.find(p => p.id === advPreset)?.shortLabel ?? '3★'}`
      : surface === 'floor'
        ? `FLOOR · ${floorKind.toUpperCase()}`
        : `SUMMIT · ${crewSize}P · ${weaponCount}W ${summitVictory ? 'WIN' : 'LOSS'}`;

  const renderControlMenuContent = () => (
    <ScrollView
      style={st.menuScroll}
      contentContainerStyle={st.menuBody}
      showsVerticalScrollIndicator
    >
      {/* ─── SECTION A: Adventure Mode Win & Rewards ─── */}
      <View style={st.sectionBox} testID="rewards-studio-section-adventure">
        <View style={st.sectionHeaderRow}>
          <Icon name="lorc/trophy" size={14} color={COLORS.actionYellow} noShadow />
          <Text style={st.sectionTitle}>A · ADVENTURE WIN &amp; REWARDS</Text>
        </View>
        <View style={st.chipRow}>
          {ADVENTURE_PRESET_META.map(p => (
            <StudioChip
              key={p.id}
              testID={`rewards-adv-${p.id}`}
              label={p.label}
              active={surface === 'adventure' && advPreset === p.id}
              onPress={() => {
                setSurface('adventure');
                setAdvPreset(p.id);
                setReplayKey(k => k + 1);
              }}
            />
          ))}
        </View>
        <View style={st.chipRow}>
          <StudioChip
            testID="rewards-open-unlock-reveal"
            label="Play Unlock Reveal"
            icon="delapouite/sparkles"
            primary={surface === 'adventure' && advPreset === 'unlock'}
            onPress={handleOpenUnlockReveal}
          />
          <StudioChip
            testID="rewards-replay-anim"
            label="Replay Animation"
            icon="lorc/cycle"
            onPress={handleReplay}
          />
        </View>

        <Text style={st.subLabel}>FIGHTER ({fighter})</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.horizRow}
          testID="rewards-fighter-picker"
        >
          {FIGHTERS.map(f => (
            <StudioChip
              key={f.name}
              testID={`rewards-fighter-${f.name}`}
              label={f.shortName}
              active={fighter === f.name}
              onPress={() => setFighter(f.name)}
            />
          ))}
        </ScrollView>

        <Text style={st.subLabel}>OUTFIT PRESET</Text>
        <View style={st.chipRow} testID="rewards-outfit-picker">
          {REWARD_STUDIO_OUTFITS.map(o => (
            <StudioChip
              key={o.id}
              testID={`rewards-outfit-${o.id}`}
              label={o.shortLabel}
              active={outfitPreset === o.id}
              onPress={() => setOutfitPreset(o.id)}
            />
          ))}
        </View>
      </View>

      {/* ─── SECTION B: Starfall Summit Rewards & End Screens ─── */}
      <View style={st.sectionBox} testID="rewards-studio-section-summit">
        <View style={st.sectionHeaderRow}>
          <Icon name="lorc/mountaintop" size={14} color="#38BDF8" noShadow />
          <Text style={st.sectionTitle}>B · SUMMIT REWARDS &amp; END</Text>
        </View>

        <Text style={st.subLabel}>FLOOR REWARD DRAFT (SpireRewardScreen)</Text>
        <View style={st.chipRow}>
          {SUMMIT_FLOOR_META.map(f => (
            <StudioChip
              key={f.id}
              testID={`rewards-floor-${f.id}`}
              label={f.label}
              active={surface === 'floor' && floorKind === f.id}
              onPress={() => {
                setSurface('floor');
                setFloorKind(f.id);
                setReplayKey(k => k + 1);
              }}
            />
          ))}
        </View>

        <Text style={st.subLabel}>SUMMIT END SCREEN (SpireEndScreen)</Text>
        <View style={st.chipRow}>
          <StudioChip
            testID="rewards-summit-victory"
            label="Summit Victory"
            active={surface === 'summit' && summitVictory}
            onPress={() => {
              setSurface('summit');
              setSummitVictory(true);
              setReplayKey(k => k + 1);
            }}
          />
          <StudioChip
            testID="rewards-summit-defeat"
            label="Summit Defeat"
            active={surface === 'summit' && !summitVictory}
            onPress={() => {
              setSurface('summit');
              setSummitVictory(false);
              setReplayKey(k => k + 1);
            }}
          />
        </View>

        <Text style={st.subLabel}>CREW SIZE (1P – 8P)</Text>
        <View style={st.chipRow} testID="rewards-crew-size-picker">
          {CREW_SIZE_META.map(c => (
            <StudioChip
              key={c.size}
              testID={`rewards-crew-${c.size}`}
              label={c.label}
              active={crewSize === c.size}
              onPress={() => {
                setCrewSize(c.size);
                if (surface !== 'summit') setSurface('summit');
              }}
            />
          ))}
        </View>

        <Text style={st.subLabel}>WEAPONS PER HERO (1 – 6)</Text>
        <View style={st.chipRow} testID="rewards-weapon-count-picker">
          {WEAPON_COUNT_META.map(w => (
            <StudioChip
              key={w.count}
              testID={`rewards-weapons-${w.count}`}
              label={`${w.label} ${w.count === 1 ? 'Weapon' : 'Weapons'}`}
              active={weaponCount === w.count}
              onPress={() => {
                setWeaponCount(w.count);
                if (surface !== 'summit') setSurface('summit');
              }}
            />
          ))}
        </View>
      </View>

      {/* ─── SECTION C: Viral Highlight Reel & Crew Group Photo ─── */}
      <View style={st.sectionBox} testID="rewards-studio-section-recap">
        <View style={st.sectionHeaderRow}>
          <Icon name="delapouite/party-popper" size={14} color="#F472B6" noShadow />
          <Text style={st.sectionTitle}>C · HIGHLIGHT REEL &amp; CREW PHOTO</Text>
        </View>
        <View style={st.ctaStack}>
          <TouchableOpacity
            testID="rewards-launch-reel"
            style={[st.ctaBtn, st.ctaReel]}
            activeOpacity={0.85}
            onPress={handleLaunchHighlightReel}
            accessibilityRole="button"
          >
            <Icon name="delapouite/sparkles" size={16} color={INK} noShadow />
            <Text style={st.ctaTextDark} numberOfLines={1}>
              Launch Highlight Reel ({crewSize}P)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="rewards-launch-photo"
            style={[st.ctaBtn, st.ctaPhoto]}
            activeOpacity={0.85}
            onPress={handleLaunchGroupPhoto}
            accessibilityRole="button"
          >
            <Icon name="delapouite/party-popper" size={16} color="#FFFFFF" noShadow />
            <Text style={st.ctaTextLight} numberOfLines={1}>
              Launch Crew Photo ({crewSize}P)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="rewards-shuffle-crew"
            style={[st.ctaBtn, st.ctaShuffle]}
            activeOpacity={0.85}
            onPress={handleShuffle}
            accessibilityRole="button"
          >
            <Icon name="delapouite/rolling-dices" size={16} color={COLORS.actionYellow} noShadow />
            <Text style={st.ctaTextYellow} numberOfLines={1}>
              Shuffle Crew / Outfits / Stats
            </Text>
          </TouchableOpacity>
        </View>

        <View style={st.crewSummaryBox} testID="rewards-crew-summary">
          <Text style={st.crewSummaryLabel}>
            ACTIVE CREW PREVIEW · {weaponCount} {weaponCount === 1 ? 'WEAPON' : 'WEAPONS'} EACH
          </Text>
          <Text style={st.crewSummaryText} numberOfLines={2}>
            {summitRecap.crew
              .map(m => `${m.playerName} (${m.fighter} · ${m.title})`)
              .join(' · ')}
          </Text>
        </View>
      </View>

      {/* Quick Studio Jump Links (only shown when mounted on /dev/rewards route) */}
      {onNavigateDev && (
        <View style={st.footerLinksRow}>
          <StudioChip
            testID="rewards-jump-fx"
            label="Weapon FX →"
            icon="lorc/bright-explosion"
            onPress={() => onNavigateDev('/dev/fx')}
          />
          <StudioChip
            testID="rewards-jump-summit"
            label="Live Summit →"
            icon="lorc/mountaintop"
            onPress={() => onNavigateDev('/dev/summit?start=true')}
          />
          <StudioChip
            testID="rewards-jump-hub"
            label="All Dev Studios"
            onPress={() => onNavigateDev('/dev')}
          />
        </View>
      )}
    </ScrollView>
  );

  return (
    <View
      style={[st.root, isWideDesktop && st.rootWide]}
      testID="dev-rewards-studio"
    >
      {/* Mobile (<860px): slim non-overlapping top studio bar in normal flex flow so card headers never collide */}
      {!isWideDesktop && (
        <View
          style={[st.mobileTopBar, { paddingTop: Math.max(6, insets.top + 4) }]}
          testID="rewards-floating-controls"
        >
          <TouchableOpacity
            testID="rewards-top-back-hub"
            onPress={onClose}
            style={st.mobileTopIconBtn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={backLabel}
          >
            <Icon name="ui/back-arrow" size={13} color="#F8FAFC" noShadow />
          </TouchableOpacity>
          <Text style={st.mobileTopBadge} numberOfLines={1}>
            {activeBadgeLabel}
          </Text>
          <TouchableOpacity
            testID="rewards-quick-replay-pill"
            onPress={handleReplay}
            style={st.iconPill}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Replay current reward animation"
          >
            <Icon name="lorc/cycle" size={14} color={COLORS.actionYellow} noShadow />
          </TouchableOpacity>
          <TouchableOpacity
            testID="rewards-menu-toggle"
            onPress={() => setMenuOpen(v => !v)}
            style={[st.menuPill, menuOpen && st.menuPillOpen]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={menuOpen ? 'Hide rewards studio menu' : 'Open rewards studio menu'}
          >
            <Icon
              name="lorc/gear-hammer"
              size={13}
              color={menuOpen ? INK : COLORS.actionYellow}
              noShadow
            />
            <Text style={[st.menuPillText, menuOpen && st.menuPillTextOpen]} numberOfLines={1}>
              {menuOpen ? 'HIDE MENU' : 'MENU'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ─── LIVE PRODUCTION PREVIEW STAGE ─── */}
      <View style={st.stage} testID="rewards-studio-stage">
        {surface === 'adventure' && (
          <LevelResults
            key={`adv-${advPreset}-${fighter}-${outfitPreset}-${replayKey}`}
            level={advPreview.level}
            run={advPreview.run}
            stars={advPreview.stars}
            result={advPreview.result}
            startSave={advPreview.save}
            unlocksRevealed={advPreset !== 'unlock'}
            pendingUnlocksCount={advPreset === 'unlock' ? advPreview.unlocks.length : 0}
            onOpenUnlocks={() => setUnlockModalOpen(true)}
            nextLevel={advPreview.nextLevel}
            nextUnlocked
            heroLoadoutOverride={activeOutfitOverride}
            onRetry={handleReplay}
            onNext={handleReplay}
            onMap={onClose}
            onCamp={() => setMenuOpen(true)}
          />
        )}

        {surface === 'floor' && (
          <SpireRewardScreen
            key={`floor-${floorKind}-${fighter}-${outfitPreset}-${replayKey}`}
            run={floorDraft.run}
            reward={floorDraft.reward}
            lastFight={null}
            heroLoadoutOverride={activeOutfitOverride}
            onClaimWeapon={handleClaimFloorWeapon}
            onRerollWeapons={handleRerollFloorWeapons}
            onSkipWeapon={handleSkipFloorWeapon}
            onClaimSkill={handleClaimFloorSkill}
            onSkipSkill={handleSkipFloorSkill}
            onClaimEvolution={handleClaimFloorEvolution}
            onSkipEvolution={handleSkipFloorEvolution}
            onClaimPassive={handleClaimFloorPassive}
            onSkipPassive={handleSkipFloorPassive}
            onContinue={() => {
              if (floorKind === 'boss') {
                setSurface('summit');
                setSummitVictory(true);
              } else {
                handleReplay();
              }
            }}
          />
        )}

        {surface === 'summit' && (
          <SpireEndScreen
            key={`summit-${summitVictory ? 'win' : 'loss'}-${crewSize}-${weaponCount}-${fighter}-${outfitPreset}-${shuffleIdx}-${replayKey}`}
            run={summitEnd.run}
            victory={summitEnd.victory}
            lastFight={null}
            climbHighlights={summitEnd.climbHighlights}
            coopClimbComparison={summitEnd.coopComparison}
            coopBreakdowns={summitEnd.coopBreakdowns}
            coopPlayers={summitEnd.coopPlayers}
            coopLocalPlayerId={summitEnd.localPlayerId}
            localPlayerName={summitEnd.localPlayerName}
            localWardrobe={summitEnd.localWardrobe}
            onNewRun={handleReplay}
            onExitToMenu={onClose}
          />
        )}

        {/* Desktop (>=860px): unobtrusive floating top-right pill bar in wide margin */}
        {isWideDesktop && (
          <View
            style={[st.floatingBar, { top: Math.max(8, insets.top + 6) }]}
            pointerEvents="box-none"
            testID="rewards-floating-controls"
          >
            {!onNavigateDev && (
              <TouchableOpacity
                testID="rewards-close-pill"
                onPress={onClose}
                style={st.iconPill}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Close Victory and Summit Studio"
              >
                <Icon name="lorc/cross-mark" size={13} color="#F8FAFC" noShadow />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              testID="rewards-quick-replay-pill"
              onPress={handleReplay}
              style={st.iconPill}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Replay current reward animation"
            >
              <Icon name="lorc/cycle" size={14} color={COLORS.actionYellow} noShadow />
            </TouchableOpacity>

            <TouchableOpacity
              testID="rewards-menu-toggle"
              onPress={() => setMenuOpen(v => !v)}
              style={[st.menuPill, menuOpen && st.menuPillOpen]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={menuOpen ? 'Hide rewards studio menu' : 'Open rewards studio menu'}
            >
              <Icon
                name="lorc/gear-hammer"
                size={14}
                color={menuOpen ? INK : COLORS.actionYellow}
                noShadow
              />
              <Text style={[st.menuPillText, menuOpen && st.menuPillTextOpen]} numberOfLines={1}>
                {menuOpen ? 'HIDE MENU' : activeBadgeLabel}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* ─── COLLAPSIBLE LITTLE MENU (Docked Right on Desktop, Bottom Tray on Mobile) ─── */}
      {menuOpen && (
        <View
          style={[
            st.menuShell,
            isWideDesktop ? st.menuShellDesktop : st.menuShellMobile,
            !isWideDesktop && { paddingBottom: Math.max(6, insets.bottom) },
          ]}
          testID="rewards-studio-menu"
        >
          <View style={st.menuHeader}>
            <TouchableOpacity
              testID="rewards-back-hub"
              onPress={onClose}
              style={st.hubBackBtn}
              accessibilityRole="button"
              accessibilityLabel={backLabel}
            >
              <Icon name="ui/back-arrow" size={14} color="#F8FAFC" noShadow />
            </TouchableOpacity>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.menuTitle} numberOfLines={1}>
                VICTORY &amp; SUMMIT STUDIO
              </Text>
              <Text style={st.menuSub} numberOfLines={1}>
                {activeBadgeLabel} · Zero-grind preview
              </Text>
            </View>
            <TouchableOpacity
              testID="rewards-menu-close"
              onPress={() => setMenuOpen(false)}
              style={st.closeMenuBtn}
              accessibilityRole="button"
              accessibilityLabel="Collapse menu"
            >
              <Text style={st.closeMenuText}>✕</Text>
            </TouchableOpacity>
          </View>
          {renderControlMenuContent()}
        </View>
      )}

      {/* ─── DIRECT MODAL LAUNCHERS ─── */}
      {unlockModalOpen && (
        <UnlockReveal
          unlocks={advPreview.unlocks}
          save={advPreview.result.save}
          onUseFighter={name => setFighter(name)}
          onEquipCharm={() => {}}
          onSwapCharm={() => {}}
          onEquipEvolution={() => {}}
          onOpenArmory={() => setUnlockModalOpen(false)}
          onOpenFeature={() => setUnlockModalOpen(false)}
          onShowPath={() => setUnlockModalOpen(false)}
          onDone={() => setUnlockModalOpen(false)}
        />
      )}

      <SummitHighlightReelModal
        visible={reelModalOpen}
        recap={summitRecap}
        onClose={() => setReelModalOpen(false)}
        onOpenGroupPhoto={() => {
          setReelModalOpen(false);
          setPhotoModalOpen(true);
        }}
      />

      <SummitGroupPhotoModal
        visible={photoModalOpen}
        recap={summitRecap}
        onClose={() => setPhotoModalOpen(false)}
        onBackToReel={() => {
          setPhotoModalOpen(false);
          setReelModalOpen(true);
        }}
      />
    </View>
  );
};

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  rootWide: {
    flexDirection: 'row',
  },
  mobileTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingBottom: 6,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.actionYellow,
    zIndex: 190,
  },
  mobileTopIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#475569',
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileTopBadge: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: COLORS.actionYellow,
  },
  stage: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    position: 'relative',
  },
  floatingBar: {
    position: 'absolute',
    right: 10,
    zIndex: 180,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconPill: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderColor: COLORS.actionYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E293B',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.actionYellow,
    paddingHorizontal: 11,
    paddingVertical: 6,
    maxWidth: 190,
  },
  menuPillOpen: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  menuPillText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: COLORS.actionYellow,
  },
  menuPillTextOpen: {
    color: INK,
  },
  menuShell: {
    backgroundColor: '#0F172A',
    borderColor: COLORS.actionYellow,
  },
  menuShellDesktop: {
    width: 360,
    borderLeftWidth: 2,
  },
  menuShellMobile: {
    height: '46%',
    minHeight: 240,
    maxHeight: 360,
    borderTopWidth: 2,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  hubBackBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#475569',
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: COLORS.actionYellow,
  },
  menuSub: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
  },
  closeMenuBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#475569',
  },
  closeMenuText: {
    color: '#F8FAFC',
    fontWeight: '900',
    fontSize: 13,
  },
  menuScroll: {
    flex: 1,
  },
  menuBody: {
    padding: 10,
    gap: 10,
    paddingBottom: 20,
  },
  sectionBox: {
    backgroundColor: '#162033',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2B3A55',
    padding: 9,
    gap: 7,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    flex: 1,
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: '#F8FAFC',
  },
  subLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#94A3B8',
    marginTop: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  horizRow: {
    flexDirection: 'row',
    gap: 5,
    paddingVertical: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E293B',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#475569',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  chipActive: {
    backgroundColor: '#38BDF8',
    borderColor: '#0284C7',
  },
  chipPrimary: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  chipText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '800',
    color: '#F1F5F9',
  },
  chipTextDark: {
    color: INK,
  },
  ctaStack: {
    gap: 6,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  ctaReel: {
    backgroundColor: COLORS.actionYellow,
  },
  ctaPhoto: {
    backgroundColor: '#EC4899',
  },
  ctaShuffle: {
    backgroundColor: '#1E293B',
    borderColor: COLORS.actionYellow,
  },
  ctaTextDark: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  ctaTextLight: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  ctaTextYellow: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  crewSummaryBox: {
    backgroundColor: '#0F172A',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 2,
  },
  crewSummaryLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#94A3B8',
  },
  crewSummaryText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E2E8F0',
    lineHeight: 15,
  },
  footerLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
});
