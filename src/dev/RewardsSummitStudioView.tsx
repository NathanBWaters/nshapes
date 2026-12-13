/**
 * Victory, Rewards & Summit Recap Studio (`RewardsSummitStudioView`).
 * Mounted inside both `RewardsStudioHost` (Settings PWA modal) and `/dev/rewards`.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import { FIGHTERS } from '@/adventure/data/fighters';
import LevelResults from '@/adventure/components/LevelResults';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import { SummitHighlightReelModal } from '@/spire/components/SummitHighlightReelModal';
import { SummitGroupPhotoModal } from '@/spire/components/SummitGroupPhotoModal';
import { buildSummitRecap } from '@/spire/engine/summitRecap';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { SPIRE_WEAPON_POOL } from '@/spire/data/encounters';
import type { SpireRewardBundle, SpireRun } from '@/spire/types';
import type { CharacterName } from '@/types';
import {
  ADVENTURE_PRESET_META, CREW_SIZE_META, REWARD_STUDIO_OUTFITS, SUMMIT_FLOOR_META, WEAPON_COUNT_META,
  buildAdventureRewardPreview, buildSummitEndPreview, buildSummitFloorRewardPreview, resolveOutfitPreset,
  type AdventurePresetId, type OutfitPresetId, type SummitCrewSize, type SummitFloorKind, type SummitWeaponCount,
} from '@/dev/rewardsStudioData';
import {
  HorizontalChipRow, STUDIO_THEME as T, StudioChip, StudioPanel, resolveDevFighter, studioStyles, useDevSpotlightMode,
} from '@/dev/studioUi';

export type RewardsStudioInitialQuery = {
  tab?: string; preset?: string; floor?: string; outcome?: string;
  crew?: string; weapons?: string; fighter?: string; outfit?: string; modal?: string; menu?: string;
};

export interface RewardsSummitStudioViewProps {
  onClose: () => void;
  initialQuery?: RewardsStudioInitialQuery;
  onNavigateDev?: (href: '/dev/fx' | '/dev/summit?start=true' | '/dev') => void;
}

type StudioSurface = 'adventure' | 'floor' | 'summit';

const pickIn = <V extends string>(raw: string | undefined, allowed: readonly V[], fallback: V): V =>
  raw && (allowed as readonly string[]).includes(raw) ? (raw as V) : fallback;

const parseIntRange = <N extends number>(raw: string | undefined, min: number, max: number, fallback: N): N => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? (n as N) : fallback;
};

export const RewardsSummitStudioView: React.FC<RewardsSummitStudioViewProps> = ({
  onClose,
  initialQuery,
  onNavigateDev,
}) => {
  const params = initialQuery ?? {};
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const isWideDesktop = winW >= 860;

  useDevSpotlightMode(false);

  const initialModalParam = params.modal;
  const [surface, setSurface] = useState<StudioSurface>(() =>
    pickIn(
      params.tab,
      ['adventure', 'floor', 'summit'] as const,
      initialModalParam === 'reel' || initialModalParam === 'photo' || params.crew ? 'summit' : 'adventure',
    ),
  );
  const [advPreset, setAdvPreset] = useState<AdventurePresetId>(() =>
    pickIn(params.preset, ['star3', 'star2', 'star1', 'unlock', 'defeat'] as const, 'star3'),
  );
  const [fighter, setFighter] = useState<CharacterName>(() => resolveDevFighter(params.fighter) ?? 'Orange Tabby');
  const [outfitPreset, setOutfitPreset] = useState<OutfitPresetId>(() =>
    pickIn(params.outfit, ['royal', 'wizard', 'cyber', 'equipped', 'bare'] as const, 'royal'),
  );
  const [floorKind, setFloorKind] = useState<SummitFloorKind>(() =>
    pickIn(params.floor, ['skirmish', 'elite', 'boss'] as const, 'boss'),
  );
  const [summitVictory, setSummitVictory] = useState(() => params.outcome !== 'defeat');
  const [crewSize, setCrewSize] = useState<SummitCrewSize>(() => parseIntRange(params.crew, 1, 8, 3));
  const [weaponCount, setWeaponCount] = useState<SummitWeaponCount>(() => parseIntRange(params.weapons, 1, 6, 6));
  const [shuffleIdx, setShuffleIdx] = useState(0);
  const [replayKey, setReplayKey] = useState(0);
  const [unlockModalOpen, setUnlockModalOpen] = useState(() => initialModalParam === 'unlock');
  const [reelModalOpen, setReelModalOpen] = useState(() => initialModalParam === 'reel');
  const [photoModalOpen, setPhotoModalOpen] = useState(() => initialModalParam === 'photo');
  const [menuOpen, setMenuOpen] = useState(() =>
    params.menu === 'closed' ? false : params.menu === 'open' ? true : !initialModalParam,
  );

  const savedWardrobe = useCharacterLoadout(fighter);
  const activeOutfitOverride = useMemo(() => resolveOutfitPreset(outfitPreset), [outfitPreset]);
  const advPreview = useMemo(
    () => buildAdventureRewardPreview({ preset: advPreset, fighter, seed: 42 + shuffleIdx }),
    [advPreset, fighter, shuffleIdx],
  );

  const [floorDraft, setFloorDraft] = useState<{ run: SpireRun; reward: SpireRewardBundle }>(() =>
    buildSummitFloorRewardPreview({ kind: floorKind, fighter }),
  );
  useEffect(() => {
    setFloorDraft(buildSummitFloorRewardPreview({ kind: floorKind, fighter, seed: 4242 + shuffleIdx * 13 }));
  }, [floorKind, fighter, shuffleIdx, replayKey]);

  const handleClaimFloorWeapon = useCallback((index: number, replaceWeaponId?: string) => {
    setFloorDraft(prev => {
      const opt = prev.reward.weaponOptions[index];
      if (!opt) return prev;
      const filtered = replaceWeaponId ? prev.run.weapons.filter(w => w !== replaceWeaponId) : [...prev.run.weapons];
      const nextWeapons = filtered.includes(opt.weaponId) ? filtered : [...filtered, opt.weaponId];
      const nextLevels = { ...prev.run.weaponLevels, [opt.weaponId]: Math.max(prev.run.weaponLevels[opt.weaponId] ?? 0, opt.level) };
      const reward: SpireRewardBundle = { ...prev.reward, weaponClaimed: true };
      return { run: { ...prev.run, weapons: nextWeapons, weaponLevels: nextLevels, reward }, reward };
    });
  }, []);

  const handleRerollFloorWeapons = useCallback(() => {
    setFloorDraft(prev => {
      const nextCount = (prev.reward.weaponRerolls ?? 0) + 1;
      const offset = (nextCount * 3) % Math.max(1, SPIRE_WEAPON_POOL.length - 3);
      const level = prev.reward.isActBoss ? 3 : prev.reward.nodeKind === 'elite' ? 2 : 1;
      const weaponOptions = [0, 1, 2].map(i => ({ weaponId: SPIRE_WEAPON_POOL[(offset + i) % SPIRE_WEAPON_POOL.length], level }));
      const reward: SpireRewardBundle = { ...prev.reward, weaponOptions, weaponRerolled: true, weaponRerolls: nextCount, freeWeaponReroll: false };
      return { run: { ...prev.run, reward }, reward };
    });
  }, []);

  const handleSkipFloorWeapon = useCallback(() => {
    setFloorDraft(prev => {
      const reward: SpireRewardBundle = { ...prev.reward, weaponClaimed: true };
      return { run: { ...prev.run, coins: prev.run.coins + 25, reward }, reward };
    });
  }, []);

  const handleClaimFloorEvolution = useCallback((evoId: string) => {
    setFloorDraft(prev => {
      const def = WEAPON_EVOLUTIONS.find(e => e.id === evoId);
      const equippedEvolutions = def ? { ...prev.run.equippedEvolutions, [def.weaponId]: evoId } : prev.run.equippedEvolutions;
      const prevAw = prev.run.awakenedEvoIds ?? [];
      const awakenedEvoIds = prevAw.includes(evoId) ? prevAw : [...prevAw, evoId];
      const reward: SpireRewardBundle = { ...prev.reward, evolutionClaimed: true };
      return { run: { ...prev.run, equippedEvolutions, awakenedEvoIds, reward }, reward };
    });
  }, []);

  const handleSkipFloorEvolution = useCallback(() => {
    setFloorDraft(prev => {
      const reward: SpireRewardBundle = { ...prev.reward, evolutionClaimed: true };
      return { run: { ...prev.run, reward }, reward };
    });
  }, []);

  const summitEnd = useMemo(
    () => buildSummitEndPreview({ victory: summitVictory, crewSize, fighter, weaponCount, outfitPreset, shuffleIdx }),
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

  const handleReplay = useCallback(() => setReplayKey(k => k + 1), []);
  const handleShuffle = useCallback(() => {
    setShuffleIdx(i => i + 1);
    setReplayKey(k => k + 1);
  }, []);

  const launchModal = useCallback(
    (which: 'reel' | 'photo' | 'unlock') => {
      setReelModalOpen(which === 'reel');
      setPhotoModalOpen(which === 'photo');
      setUnlockModalOpen(which === 'unlock');
      if (which === 'unlock') {
        setSurface('adventure');
        setAdvPreset('unlock');
      } else {
        setSurface('summit');
      }
      if (!isWideDesktop) setMenuOpen(false);
    },
    [isWideDesktop],
  );

  const backLabel = onNavigateDev ? 'Back to Dev Hub' : 'Close Victory and Summit Studio';
  const activeBadgeLabel =
    surface === 'adventure'
      ? `ADV · ${ADVENTURE_PRESET_META.find(p => p.id === advPreset)?.shortLabel ?? '3★'}`
      : surface === 'floor'
        ? `FLOOR · ${floorKind.toUpperCase()}`
        : `SUMMIT · ${crewSize}P · ${weaponCount}W ${summitVictory ? 'WIN' : 'LOSS'}`;

  const renderMenuToggle = (label: string, iconSize: number) => (
    <TouchableOpacity
      testID="rewards-menu-toggle"
      onPress={() => setMenuOpen(v => !v)}
      style={[st.menuPill, menuOpen && st.menuPillOpen]}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={menuOpen ? 'Hide rewards studio menu' : 'Open rewards studio menu'}
    >
      <Icon name="lorc/gear-hammer" size={iconSize} color={menuOpen ? T.ink : T.yellow} noShadow />
      <Text style={[st.menuPillText, menuOpen && st.menuPillTextOpen]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );

  const renderReplayPill = () => (
    <TouchableOpacity
      testID="rewards-quick-replay-pill"
      onPress={handleReplay}
      style={st.iconPill}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Replay current reward animation"
    >
      <Icon name="lorc/cycle" size={14} color={T.yellow} noShadow />
    </TouchableOpacity>
  );

  const ctaItems: readonly { testID: string; style: object; icon: IconName; iconColor: string; textStyle: object; label: string; onPress: () => void }[] = [
    { testID: 'rewards-launch-reel', style: st.ctaReel, icon: 'delapouite/sparkles', iconColor: T.ink, textStyle: st.ctaTextDark, label: `Launch Highlight Reel (${crewSize}P)`, onPress: () => launchModal('reel') },
    { testID: 'rewards-launch-photo', style: st.ctaPhoto, icon: 'delapouite/party-popper', iconColor: '#FFFFFF', textStyle: st.ctaTextLight, label: `Launch Crew Photo (${crewSize}P)`, onPress: () => launchModal('photo') },
    { testID: 'rewards-shuffle-crew', style: st.ctaShuffle, icon: 'delapouite/rolling-dices', iconColor: T.yellow, textStyle: st.ctaTextYellow, label: 'Shuffle Crew / Outfits / Stats', onPress: handleShuffle },
  ];

  return (
    <View style={[studioStyles.darkRoot, isWideDesktop && st.rootWide]} testID="dev-rewards-studio">
      {!isWideDesktop && (
        <View style={[st.mobileTopBar, { paddingTop: Math.max(6, insets.top + 4) }]} testID="rewards-floating-controls">
          <TouchableOpacity testID="rewards-top-back-hub" onPress={onClose} style={st.smallIconBtn} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={backLabel}>
            <Icon name="ui/back-arrow" size={13} color="#F8FAFC" noShadow />
          </TouchableOpacity>
          <Text style={st.mobileTopBadge} numberOfLines={1}>{activeBadgeLabel}</Text>
          {renderReplayPill()}
          {renderMenuToggle(menuOpen ? 'HIDE MENU' : 'MENU', 13)}
        </View>
      )}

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
            onClaimEvolution={handleClaimFloorEvolution}
            onSkipEvolution={handleSkipFloorEvolution}
            onContinue={() => {
              if (floorKind === 'boss') { setSurface('summit'); setSummitVictory(true); } else handleReplay();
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

        {isWideDesktop && (
          <View style={[st.floatingBar, { top: Math.max(8, insets.top + 6) }]} pointerEvents="box-none" testID="rewards-floating-controls">
            {!onNavigateDev && (
              <TouchableOpacity testID="rewards-close-pill" onPress={onClose} style={st.iconPill} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Close Victory and Summit Studio">
                <Icon name="lorc/cross-mark" size={13} color="#F8FAFC" noShadow />
              </TouchableOpacity>
            )}
            {renderReplayPill()}
            {renderMenuToggle(menuOpen ? 'HIDE MENU' : activeBadgeLabel, 14)}
          </View>
        )}
      </View>

      {menuOpen && (
        <View
          style={[st.menuShell, isWideDesktop ? st.menuShellDesktop : st.menuShellMobile, !isWideDesktop && { paddingBottom: Math.max(6, insets.bottom) }]}
          testID="rewards-studio-menu"
        >
          <View style={st.menuHeader}>
            <TouchableOpacity testID="rewards-back-hub" onPress={onClose} style={st.smallIconBtnDark} accessibilityRole="button" accessibilityLabel={backLabel}>
              <Icon name="ui/back-arrow" size={14} color="#F8FAFC" noShadow />
            </TouchableOpacity>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.menuTitle} numberOfLines={1}>VICTORY &amp; SUMMIT STUDIO</Text>
              <Text style={st.menuSub} numberOfLines={1}>{activeBadgeLabel} · Zero-grind preview</Text>
            </View>
            <TouchableOpacity testID="rewards-menu-close" onPress={() => setMenuOpen(false)} style={st.smallIconBtnDark} accessibilityRole="button" accessibilityLabel="Collapse menu">
              <Text style={st.closeMenuText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={st.menuBody} showsVerticalScrollIndicator>
            <StudioPanel dark icon="lorc/trophy" iconColor={T.yellow} title="A · ADVENTURE WIN & REWARDS" testID="rewards-studio-section-adventure">
              <View style={studioStyles.chipRowTight}>
                {ADVENTURE_PRESET_META.map(p => (
                  <StudioChip key={p.id} tone="dark" testID={`rewards-adv-${p.id}`} label={p.label} active={surface === 'adventure' && advPreset === p.id} onPress={() => { setSurface('adventure'); setAdvPreset(p.id); handleReplay(); }} />
                ))}
              </View>
              <View style={studioStyles.chipRowTight}>
                <StudioChip tone={surface === 'adventure' && advPreset === 'unlock' ? 'primary' : 'dark'} testID="rewards-open-unlock-reveal" label="Play Unlock Reveal" icon="delapouite/sparkles" onPress={() => launchModal('unlock')} />
                <StudioChip tone="dark" testID="rewards-replay-anim" label="Replay Animation" icon="lorc/cycle" onPress={handleReplay} />
              </View>
              <Text style={studioStyles.darkSubLabel}>FIGHTER ({fighter})</Text>
              <HorizontalChipRow testID="rewards-fighter-picker">
                {FIGHTERS.map(f => (
                  <StudioChip key={f.name} tone="dark" testID={`rewards-fighter-${f.name}`} label={f.shortName} active={fighter === f.name} onPress={() => setFighter(f.name)} />
                ))}
              </HorizontalChipRow>
              <Text style={studioStyles.darkSubLabel}>OUTFIT PRESET</Text>
              <View style={studioStyles.chipRowTight} testID="rewards-outfit-picker">
                {REWARD_STUDIO_OUTFITS.map(o => (
                  <StudioChip key={o.id} tone="dark" testID={`rewards-outfit-${o.id}`} label={o.shortLabel} active={outfitPreset === o.id} onPress={() => setOutfitPreset(o.id)} />
                ))}
              </View>
            </StudioPanel>

            <StudioPanel dark icon="lorc/mountaintop" iconColor={T.sky} title="B · SUMMIT REWARDS & END" testID="rewards-studio-section-summit">
              <Text style={studioStyles.darkSubLabel}>FLOOR REWARD DRAFT (SpireRewardScreen)</Text>
              <View style={studioStyles.chipRowTight}>
                {SUMMIT_FLOOR_META.map(f => (
                  <StudioChip key={f.id} tone="dark" testID={`rewards-floor-${f.id}`} label={f.label} active={surface === 'floor' && floorKind === f.id} onPress={() => { setSurface('floor'); setFloorKind(f.id); handleReplay(); }} />
                ))}
              </View>
              <Text style={studioStyles.darkSubLabel}>SUMMIT END SCREEN (SpireEndScreen)</Text>
              <View style={studioStyles.chipRowTight}>
                <StudioChip tone="dark" testID="rewards-summit-victory" label="Summit Victory" active={surface === 'summit' && summitVictory} onPress={() => { setSurface('summit'); setSummitVictory(true); handleReplay(); }} />
                <StudioChip tone="dark" testID="rewards-summit-defeat" label="Summit Defeat" active={surface === 'summit' && !summitVictory} onPress={() => { setSurface('summit'); setSummitVictory(false); handleReplay(); }} />
              </View>
              <Text style={studioStyles.darkSubLabel}>CREW SIZE (1P – 8P)</Text>
              <View style={studioStyles.chipRowTight} testID="rewards-crew-size-picker">
                {CREW_SIZE_META.map(c => (
                  <StudioChip key={c.size} tone="dark" testID={`rewards-crew-${c.size}`} label={c.label} active={crewSize === c.size} onPress={() => { setCrewSize(c.size); if (surface !== 'summit') setSurface('summit'); }} />
                ))}
              </View>
              <Text style={studioStyles.darkSubLabel}>WEAPONS PER HERO (1 – 6)</Text>
              <View style={studioStyles.chipRowTight} testID="rewards-weapon-count-picker">
                {WEAPON_COUNT_META.map(w => (
                  <StudioChip key={w.count} tone="dark" testID={`rewards-weapons-${w.count}`} label={`${w.label} ${w.count === 1 ? 'Weapon' : 'Weapons'}`} active={weaponCount === w.count} onPress={() => { setWeaponCount(w.count); if (surface !== 'summit') setSurface('summit'); }} />
                ))}
              </View>
            </StudioPanel>

            <StudioPanel dark icon="delapouite/party-popper" iconColor="#F472B6" title="C · HIGHLIGHT REEL & CREW PHOTO" testID="rewards-studio-section-recap">
              <View style={{ gap: 6 }}>
                {ctaItems.map(cta => (
                  <TouchableOpacity key={cta.testID} testID={cta.testID} style={[st.ctaBtn, cta.style]} activeOpacity={0.85} onPress={cta.onPress} accessibilityRole="button">
                    <Icon name={cta.icon} size={16} color={cta.iconColor} noShadow />
                    <Text style={[st.ctaTextDark, cta.textStyle]} numberOfLines={1}>{cta.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={st.crewSummaryBox} testID="rewards-crew-summary">
                <Text style={st.crewSummaryLabel}>
                  ACTIVE CREW PREVIEW · {weaponCount} {weaponCount === 1 ? 'WEAPON' : 'WEAPONS'} EACH
                </Text>
                <Text style={st.crewSummaryText} numberOfLines={2}>
                  {summitRecap.crew.map(m => `${m.playerName} (${m.fighter} · ${m.title})`).join(' · ')}
                </Text>
              </View>
            </StudioPanel>

            {onNavigateDev && (
              <View style={studioStyles.chipRow}>
                <StudioChip tone="dark" testID="rewards-jump-fx" label="Weapon FX →" icon="lorc/bright-explosion" onPress={() => onNavigateDev('/dev/fx')} />
                <StudioChip tone="dark" testID="rewards-jump-summit" label="Live Summit →" icon="lorc/mountaintop" onPress={() => onNavigateDev('/dev/summit?start=true')} />
                <StudioChip tone="dark" testID="rewards-jump-hub" label="All Dev Studios" onPress={() => onNavigateDev('/dev')} />
              </View>
            )}
          </ScrollView>
        </View>
      )}

      {unlockModalOpen && (
        <UnlockReveal
          unlocks={advPreview.unlocks}
          save={advPreview.result.save}
          onUseFighter={setFighter}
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
        onOpenGroupPhoto={() => { setReelModalOpen(false); setPhotoModalOpen(true); }}
      />
      <SummitGroupPhotoModal
        visible={photoModalOpen}
        recap={summitRecap}
        onClose={() => setPhotoModalOpen(false)}
        onBackToReel={() => { setPhotoModalOpen(false); setReelModalOpen(true); }}
      />
    </View>
  );
};

const st = StyleSheet.create({
  rootWide: { flexDirection: 'row' },
  mobileTopBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingBottom: 6, backgroundColor: T.darkBg, borderBottomWidth: 1.5, borderBottomColor: T.yellow, zIndex: 190 },
  smallIconBtn: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: T.darkBorderSoft, backgroundColor: T.darkSurface, alignItems: 'center', justifyContent: 'center' },
  smallIconBtnDark: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: T.darkBorderSoft, backgroundColor: T.darkBg, alignItems: 'center', justifyContent: 'center' },
  mobileTopBadge: { flex: 1, minWidth: 0, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: T.yellow },
  stage: { flex: 1, minWidth: 0, minHeight: 0, position: 'relative' },
  floatingBar: { position: 'absolute', right: 10, zIndex: 180, flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconPill: { width: 32, height: 32, borderRadius: 999, backgroundColor: T.darkSurface, borderWidth: 1.5, borderColor: T.yellow, alignItems: 'center', justifyContent: 'center' },
  menuPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: T.darkSurface, borderRadius: 999, borderWidth: 1.5, borderColor: T.yellow, paddingHorizontal: 11, paddingVertical: 6, maxWidth: 190 },
  menuPillOpen: { backgroundColor: T.yellow, borderColor: T.ink },
  menuPillText: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: T.yellow },
  menuPillTextOpen: { color: T.ink },
  menuShell: { backgroundColor: T.darkBg, borderColor: T.yellow },
  menuShellDesktop: { width: 360, borderLeftWidth: 2 },
  menuShellMobile: { height: '46%', minHeight: 240, maxHeight: 360, borderTopWidth: 2 },
  menuHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.darkSurface, borderBottomWidth: 1, borderBottomColor: T.darkBorder },
  menuTitle: { fontSize: 11.5, fontWeight: '900', letterSpacing: 1.1, color: T.yellow },
  menuSub: { fontSize: 10, fontWeight: '700', color: T.darkMuted },
  closeMenuText: { color: '#F8FAFC', fontWeight: '900', fontSize: 13 },
  menuBody: { padding: 10, gap: 10, paddingBottom: 20 },
  ctaBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 9, borderWidth: 2, borderColor: T.ink, paddingHorizontal: 10, paddingVertical: 9 },
  ctaReel: { backgroundColor: T.yellow },
  ctaPhoto: { backgroundColor: T.pink },
  ctaShuffle: { backgroundColor: T.darkSurface, borderColor: T.yellow },
  ctaTextDark: { flexShrink: 1, fontSize: 12.5, fontWeight: '900', color: T.ink },
  ctaTextLight: { flexShrink: 1, fontSize: 12.5, fontWeight: '900', color: '#FFFFFF' },
  ctaTextYellow: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: T.yellow },
  crewSummaryBox: { backgroundColor: T.darkBg, borderRadius: 7, borderWidth: 1, borderColor: T.darkBorder, paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
  crewSummaryLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1, color: T.darkMuted },
  crewSummaryText: { fontSize: 11, fontWeight: '700', color: '#E2E8F0', lineHeight: 15 },
});
