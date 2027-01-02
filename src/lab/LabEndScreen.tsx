/**
 * The end of a climb. Won: your hero at the summit. Lost: your hero in the snow, and how close the foe was.
 * The prizes come one at a time; then one gold button for what most people want next. The numbers are behind a button.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { CraftIcon, StitchedButton, type CraftIconName } from '@/components/papercraft';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { INK } from '@/components/ui';
import {
  areRewardedAdsAvailable,
  isCrazyGamesBuild,
  subscribeAdsAvailability,
} from '@/platform/crazygames';
import { sfx } from '@/audio';
import { SpotlightTarget } from '@/spotlight';
import { copyToClipboard } from '@/utils/clipboard';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLastLabFightId } from './analytics';
import { getLabEnemySquad } from './catalog';
import { LabClimbRidge } from './LabClimbTrail';
import { LabEnemySquadStage } from './LabEnemySquadStage';
import { LabPlace } from './LabPlace';
import { LabCrewStory } from './LabCrewStory';
import { LabGroupPhoto } from './LabGroupPhoto';
import { LabSouvenirs } from './LabSouvenirs';
import { useItemExplain } from './LabItemExplain';
import { LabNextLook, LabWinPrize, winPrizes } from './LabWinRewards';
import { crewStories, type CrewClimber } from './crewStory';
import { labDifficulty, labEnemyFor } from './difficulty';
import { loadSummitProgress, subscribeSummitProgressChange } from './progress';
import type { LabEnemyDef, LabRunState } from './types';

export interface LabEndScreenProps {
  run: LabRunState;
  /** What the foe had left when you fell. */
  foeHpLeft: number;
  /** Exact enemy from the active fight when available (keeps seeded foe & boss exact on Defeat/Victory). */
  fightEnemy?: LabEnemyDef | null;
  /** How many leading squad members were already knocked out before defeat on multi-foe Endless waves. */
  defeatedSquadCount?: number;
  /** Optional explicit PostHog fight ID for the Copy Game ID pill (defaults to latest staged fight or runId). */
  fightId?: string | null;
  /** With friends: who decides what comes next. */
  coop: { on: boolean; host: boolean; leader?: string };
  /** Everyone who climbed, you first. */
  crew: readonly CrewClimber[];
  /** The "was it fun" question. */
  ask?: React.ReactNode;
  /** The damage story and the party's damage: behind a button, for those who want numbers. */
  children: React.ReactNode;
  topInset: number;
  bottomInset: number;
  onRetry: () => void;
  /** Opt-in CrazyGames rewarded video retry when solo retries are exhausted (hidden when ads disabled/blocked). */
  onRewardedRetry?: () => void;
  /** Optional inline feedback when a rewarded ad request returns unfilled/cooldown (also hides button for this defeat). */
  rewardedAdNotice?: string | null;
  /** True while a CrazyGames video ad is loading or playing (blocks duplicate clicks). */
  adBusy?: boolean;
  onEndless: () => void;
  onRematch: () => void;
  onNewClimb: () => void;
  onExit: () => void;
  onBuild: () => void;
}

const VideoPlayBadge: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x={2} y={4} width={20} height={16} rx={4} fill="#2A1D14" />
    <Path d="M10 8.5 L16.5 12 L10 15.5 Z" fill="#FFFDF7" />
  </Svg>
);

const Fact: React.FC<{ icon: CraftIconName; value: number; label: string }> = ({ icon, value, label }) => {
  const textScale = useTextScale();
  return (
    <View style={s.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <CraftIcon name={icon} size={26} />
      <Text style={[s.factValue, { fontSize: scaleText(22, textScale) }]} numberOfLines={1} adjustsFontSizeToFit>{value.toLocaleString('en-US')}</Text>
      <Text style={[s.factLabel, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{label}</Text>
    </View>
  );
};

export const LabEndScreen: React.FC<LabEndScreenProps> = ({
  run, foeHpLeft, fightEnemy, defeatedSquadCount = 0, fightId, coop, crew, ask, children, topInset, bottomInset,
  onRetry, onRewardedRetry, rewardedAdNotice = null, adBusy = false, onEndless, onRematch, onNewClimb, onExit, onBuild,
}) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const won = run.phase === 'victory';
  const narrow = width < 380;
  const short = height < 700;
  const foe = useMemo(() => {
    if (fightEnemy) return fightEnemy;
    const slug = run.floor === 6 ? run.selectedBossSlug : run.floorEnemySlugs?.[run.floor];
    return labEnemyFor(run.floor, run.difficulty, { seed: run.seed, slug, traitPlan: run.floorTraitPlan });
  }, [fightEnemy, run.floor, run.difficulty, run.seed, run.selectedBossSlug, run.floorEnemySlugs, run.floorTraitPlan]);
  const retries = run.retriesLeft ?? 0;
  const canRetry = !won && (!coop.on || coop.host) && retries > 0;
  const [rewardedAvail, setRewardedAvail] = useState<boolean>(() => areRewardedAdsAvailable());
  useEffect(() => {
    setRewardedAvail(areRewardedAdsAvailable());
    return subscribeAdsAvailability(setRewardedAvail);
  }, []);
  const showRewardedRetry = Boolean(
    isCrazyGamesBuild() && !won && !coop.on && retries <= 0 && onRewardedRetry && rewardedAvail && !rewardedAdNotice
  );
  /** Dressed in something new: the hero hops. */
  const [hops, setHops] = useState(0);
  const heroSize = height < 620 ? 72 : short ? 104 : 136;
  const [photoOpen, setPhotoOpen] = useState(false);
  const [numbersOpen, setNumbersOpen] = useState(false);
  const { explain, page: explainPage } = useItemExplain({ topInset, bottomInset });
  const [copiedId, setCopiedId] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stories = useMemo(() => crewStories(crew), [crew]);
  const [progressRev, setProgressRev] = useState(0);
  useEffect(() => subscribeSummitProgressChange(() => setProgressRev(n => n + 1)), []);
  const progress = useMemo(() => {
    void progressRev;
    void run.runId;
    void run.phase;
    return loadSummitProgress();
  }, [progressRev, run.runId, run.phase]);
  const rewards = won && progress.rewards?.runId === run.runId ? progress.rewards : null;
  // One prize at a time, and the way on comes after the last of them.
  const prizes = useMemo(() => winPrizes(rewards, run.fighter), [rewards, run.fighter]);
  const [prizeAt, setPrizeAt] = useState(0);
  const prize = prizes[prizeAt];
  const gameId = (fightId && fightId.trim()) || getLastLabFightId() || run.runId;

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const handleCopyGameId = useCallback(() => {
    void copyToClipboard(gameId).then(ok => {
      if (!ok) return;
      setCopiedId(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId(false);
        copyTimerRef.current = null;
      }, 1800);
    });
  }, [gameId]);

  const primary = prize
    ? { id: 'lab-next-prize', label: 'Next', sub: prizes.length > 1 ? `Prize ${prizeAt + 1} of ${prizes.length}` : 'Your prize', go: () => { sfx('confirm'); setPrizeAt(at => at + 1); } }
    : canRetry
    ? { id: 'lab-retry-floor', label: `Retry Floor ${run.floor}`, sub: `${retries} ${retries === 1 ? 'try' : 'tries'} left`, go: onRetry }
    : won && (!coop.on || coop.host) ? { id: 'lab-continue-endless', label: 'Keep climbing', sub: 'Endless floors', go: onEndless }
    : coop.on && coop.host ? { id: 'lab-coop-rematch', label: 'Back to your team', sub: 'Climb again together', go: onRematch }
    : { id: 'lab-play-again', label: 'New climb', sub: 'Pick a hero', go: onNewClimb };
  /** A friend who does not lead waits for the one who does; leaving is never the big button. */
  const waits = coop.on && !coop.host && !prize;

  const plate = (
    <GoldPlayPlate
      testID={primary.id}
      label={primary.label}
      sub={primary.sub}
      onPress={primary.go}
      disabled={adBusy}
      narrow={narrow}
      accessibilityLabel={`${primary.label}. ${primary.sub}`}
    />
  );

  return (
    <View style={s.root} testID={`lab-${run.phase}-screen`}>
      <ScrollView style={s.root} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <LabPlace place={won ? 'summit' : 'fallen'} topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-end-menu" floor={run.floor}>
          <View style={s.stage}>
            <Text style={[s.headline, { fontSize: scaleText(short ? 27 : 33, textScale) }]} accessibilityRole="header">{won ? 'You reached the top!' : `Floor ${run.floor} got you`}</Text>
            <View style={s.cast}>
              <FighterAvatar character={run.fighter} size={heroSize} mood={won ? 'victory' : 'defeat'} reaction={hops > 0 ? { type: 'joy', id: hops } : null} paperCutout showStandeeBase />
              {!won && (
                <LabEnemySquadStage
                  squad={getLabEnemySquad(foe)}
                  activeIndex={defeatedSquadCount}
                  defeatedCount={defeatedSquadCount}
                  size={Math.round(heroSize * 0.94)}
                  mode="end"
                  hp={foeHpLeft}
                  maxHp={foe.hp}
                  testID="lab-end-enemy-squad"
                />
              )}
            </View>
            {!won && foeHpLeft > 0 && (() => {
              const squad = getLabEnemySquad(foe);
              const left = squad.slice(Math.max(0, Math.min(squad.length - 1, defeatedSquadCount)));
              const label = left.length === 1
                ? left[0].name
                : left.length === 2
                  ? `${left[0].name} & ${left[1].name}`
                  : `${left[0].name} + ${left.length - 1} foes`;
              return (
                <Text style={[s.close, { fontSize: scaleText(15, textScale) }]}>
                  {label} had {Math.round(foeHpLeft).toLocaleString('en-US')} health left
                </Text>
              );
            })()}
          </View>
        </LabPlace>

        <View style={[s.body, height < 620 && s.bodyShort]}>
          {prize ? <LabWinPrize key={prizeAt} prize={prize} waits={prizeAt === 0} hero={run.fighter} onExplain={explain} onWorn={() => setHops((n) => n + 1)} /> : <>
          <LabSouvenirs run={run} onWear={() => setHops((n) => n + 1)} />
          {(won || coop.on) && stories.length > 0 && <LabCrewStory stories={stories} won={won} onPhoto={() => setPhotoOpen(true)} />}
          {won && numbersOpen && <LabClimbRidge floor={run.floor} height={92} style={s.ridge} />}
          {numbersOpen && <View style={s.facts}>
            <Fact icon="fist" value={run.stats.totalDamage} label="Damage" />
            <Fact icon="flame" value={run.stats.biggestChainDamage} label="Best Match" />
            <Fact icon="mountain-comet" value={run.stats.floorsCleared} label="Floors" />
          </View>}
          {!won && !coop.on && retries <= 0 && <Text testID="lab-no-retries" style={[s.note, { fontSize: scaleText(13.5, textScale) }]}>No tries left on this climb</Text>}
          {!won && !coop.on && Boolean(rewardedAdNotice) && (
            <Text testID="lab-rewarded-ad-notice" style={[s.note, { fontSize: scaleText(13, textScale) }]}>{rewardedAdNotice}</Text>
          )}
          {ask}
          {numbersOpen && won && <LabNextLook progress={progress} hero={run.fighter} />}
          {numbersOpen && children}
          {numbersOpen && <StitchedButton testID="lab-end-build-btn" variant="cream" size="md" fullWidth label="See my build" onPress={onBuild} />}
          {numbersOpen && <View style={s.gameIdRow}>
            <Pressable
              testID="lab-copy-game-id"
              accessibilityRole="button"
              accessibilityLabel={`Copy Game ID ${gameId}`}
              onPress={handleCopyGameId}
              style={({ pressed }) => [s.gameIdBtn, copiedId && s.gameIdBtnCopied, pressed && s.gameIdBtnPressed]}
            >
              <Icon name={copiedId ? 'lorc/checked-shield' : 'delapouite/scroll-quill'} size={14} color={copiedId ? '#15803D' : '#6B5744'} />
              <Text style={[s.gameIdLabel, copiedId && s.gameIdLabelCopied, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
                {copiedId ? 'Copied Game ID!' : 'Copy Game ID'}
              </Text>
              <Text style={[s.gameIdCode, { fontSize: scaleText(11, textScale) }]} numberOfLines={1} ellipsizeMode="middle">
                {gameId}
              </Text>
            </Pressable>
          </View>}
          </>}
        </View>
      </ScrollView>

      <ModeDock bottomInset={bottomInset} narrow={narrow} centered
        above={!prize ? (
          <View style={s.more}>
            <StitchedButton testID="lab-end-numbers" variant="cream" size="sm" label={numbersOpen ? 'Hide numbers' : 'Numbers'} onPress={() => { sfx('click'); setNumbersOpen(open => !open); }} />
            {!showRewardedRetry && coop.on && coop.host && primary.id !== 'lab-coop-rematch' && <StitchedButton testID="lab-coop-rematch" variant="cream" size="sm" label="Back to your team" disabled={adBusy} onPress={onRematch} />}
            {!showRewardedRetry && (waits || primary.id !== 'lab-play-again') && <StitchedButton testID="lab-play-again" variant="cream" size="sm" label={coop.on ? 'Leave' : 'New climb'} disabled={adBusy} onPress={onNewClimb} />}
          </View>
        ) : undefined}>
        {showRewardedRetry && onRewardedRetry ? (
          <View style={s.equalChoiceRow} testID="lab-rewarded-choice-row">
            <StitchedButton
              testID="lab-rewarded-retry"
              variant="gold"
              size="md"
              fullWidth
              disabled={adBusy}
              onPress={onRewardedRetry}
              accessibilityLabel="Watch Ad: +1 Retry"
              style={s.equalChoiceBtn}
            >
              <View style={s.adBtnContent}>
                <VideoPlayBadge size={18} />
                <Text style={[s.equalChoiceText, { fontSize: scaleText(narrow ? 12.5 : 14, textScale) }]} numberOfLines={1}>
                  Watch Ad: +1 Retry
                </Text>
              </View>
            </StitchedButton>
            <StitchedButton
              testID="lab-play-again"
              variant="gold"
              size="md"
              fullWidth
              disabled={adBusy}
              onPress={onNewClimb}
              accessibilityLabel="New climb"
              style={s.equalChoiceBtn}
            >
              <Text style={[s.equalChoiceText, { fontSize: scaleText(narrow ? 12.5 : 14, textScale) }]} numberOfLines={1}>
                New climb
              </Text>
            </StitchedButton>
          </View>
        ) : (
          <View style={s.plate}>{waits ? <Text testID="lab-coop-waits" style={[s.waits, { fontSize: scaleText(narrow ? 16 : 18, textScale) }]}>{`${coop.leader ?? 'Your friend'} ${won ? 'decides if you climb on' : retries > 0 ? 'can try this floor again' : 'can start a new climb'}.`}</Text> : canRetry ? <SpotlightTarget id="lab:retry-floor">{plate}</SpotlightTarget> : plate}</View>
        )}
      </ModeDock>
      <LabGroupPhoto visible={photoOpen} stories={stories} won={won} topInset={topInset} bottomInset={bottomInset} onClose={() => setPhotoOpen(false)}
        subtitle={`${labDifficulty(run.difficulty).name} climb · Floor ${run.floor}`} />
      {explainPage}
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  scroll: { paddingBottom: 20 },
  stage: { alignItems: 'center', gap: 4, paddingTop: 6, paddingBottom: 12 },
  headline: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textAlign: 'center', textShadowColor: 'rgba(38, 20, 60, 0.9)', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 3 },
  cast: { marginTop: 14, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 12 },
  close: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', backgroundColor: 'rgba(24, 28, 52, 0.72)', borderRadius: 12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 4, textAlign: 'center' },
  body: { padding: 12, gap: 13, maxWidth: 560, width: '100%', alignSelf: 'center' },
  bodyShort: { paddingVertical: 8, gap: 9 },
  ridge: { borderRadius: 16, backgroundColor: '#DCEBF2' },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 4, borderRadius: 16, backgroundColor: '#F6EBD2' },
  factValue: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  factLabel: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  waits: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center', paddingVertical: 14 },
  note: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
  more: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  plate: { flex: 1, minWidth: 0, maxWidth: 420 },
  equalChoiceRow: { flex: 1, minWidth: 0, maxWidth: 460, flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  equalChoiceBtn: { flex: 1, minWidth: 0 },
  adBtnContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 1 },
  equalChoiceText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center', flexShrink: 1 },
  gameIdRow: { alignItems: 'center', marginTop: 2 },
  gameIdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    maxWidth: '100%',
    borderRadius: 12,
    backgroundColor: 'rgba(246, 235, 210, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(107, 87, 68, 0.28)',
  },
  gameIdBtnCopied: {
    backgroundColor: '#DCFCE7',
    borderColor: '#16A34A',
  },
  gameIdBtnPressed: {
    opacity: 0.78,
  },
  gameIdLabel: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    color: '#6B5744',
  },
  gameIdLabelCopied: {
    color: '#15803D',
  },
  gameIdCode: {
    fontFamily: MONO_FONT,
    color: '#6B5744',
    opacity: 0.8,
    maxWidth: 180,
  },
});
