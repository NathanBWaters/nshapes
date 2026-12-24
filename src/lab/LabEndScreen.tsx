/**
 * The end of a climb. Won: your hero at the summit. Lost: your hero in the snow, and how close the foe was.
 * One line of what happened, three numbers, and one gold button for what most people want next.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, StitchedButton, type CraftIconName } from '@/components/papercraft';
import { DockButton, GoldPlayPlate, ModeDock } from '@/adventure/components/ModeChrome';
import { INK } from '@/adventure/components/ui';
import { SpotlightTarget } from '@/spotlight';
import { useWardrobe } from '@/context/WardrobeContext';
import { resolveRigCharacterId } from '@/rig';
import { describeWardrobeAsset, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabClimbRidge } from './LabClimbTrail';
import { LabPlace } from './LabPlace';
import { LabCrewStory } from './LabCrewStory';
import { LabGroupPhoto } from './LabGroupPhoto';
import { LabSouvenirs } from './LabSouvenirs';
import { LabWinRewards } from './LabWinRewards';
import { crewStories, type CrewClimber } from './crewStory';
import { labDifficulty, labEnemyFor } from './difficulty';
import { loadSummitProgress } from './progress';
import type { LabRunState } from './types';

export interface LabEndScreenProps {
  run: LabRunState;
  /** What the foe had left when you fell. */
  foeHpLeft: number;
  coop: { on: boolean; host: boolean };
  /** Everyone who climbed, you first. */
  crew: readonly CrewClimber[];
  /** The damage story, the party's damage and the "was it fun" question. */
  children: React.ReactNode;
  topInset: number;
  bottomInset: number;
  onRetry: () => void;
  onEndless: () => void;
  onRematch: () => void;
  onNewClimb: () => void;
  onExit: () => void;
  onBuild: () => void;
  onDamage: () => void;
}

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
  run, foeHpLeft, coop, crew, children, topInset, bottomInset, onRetry, onEndless, onRematch, onNewClimb, onExit, onBuild, onDamage,
}) => {
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const won = run.phase === 'victory';
  const narrow = width < 380;
  const short = height < 700;
  const foe = labEnemyFor(run.floor, run.difficulty);
  const retries = run.retriesLeft ?? 0;
  const canRetry = !won && !coop.on && retries > 0;
  /** Dressed in something that followed you home: the hero hops. */
  const [hops, setHops] = useState(0);
  const heroSize = short ? 104 : 136;
  const [trying, setTrying] = useState<WardrobeAssetKey | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const { loadouts } = useWardrobe();
  const stories = useMemo(() => crewStories(crew), [crew]);
  const [rewards] = useState(() => { const r = won ? loadSummitProgress().rewards : null; return r?.runId === run.runId ? r : null; });
  const rig = resolveRigCharacterId(run.fighter);
  const look = trying ? describeWardrobeAsset(trying) : null;
  const wearing = rig && look?.slot ? { ...loadouts[rig], [look.slot]: look.id } : undefined;

  const primary = canRetry
    ? { id: 'lab-retry-floor', label: `Retry Floor ${run.floor}`, sub: `${retries} ${retries === 1 ? 'try' : 'tries'} left`, go: onRetry }
    : won && (!coop.on || coop.host) ? { id: 'lab-continue-endless', label: 'Keep climbing', sub: 'Endless floors', go: onEndless }
    : coop.on && coop.host ? { id: 'lab-coop-rematch', label: 'Party lobby', sub: 'Climb again together', go: onRematch }
    : { id: 'lab-play-again', label: coop.on ? 'Leave the party' : 'New climb', sub: 'Pick a hero', go: onNewClimb };

  const plate = <GoldPlayPlate testID={primary.id} label={primary.label} sub={primary.sub} onPress={primary.go} narrow={narrow} accessibilityLabel={`${primary.label}. ${primary.sub}`} />;

  return (
    <View style={s.root} testID={`lab-${run.phase}-screen`}>
      <ScrollView style={s.root} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <LabPlace place={won ? 'summit' : 'fallen'} topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-end-menu" floor={run.floor}>
          <View style={s.stage}>
            <Text style={[s.headline, { fontSize: scaleText(short ? 27 : 33, textScale) }]} accessibilityRole="header">{won ? 'You reached the top!' : `Floor ${run.floor} got you`}</Text>
            <View style={s.cast}>
              <FighterAvatar character={run.fighter} size={heroSize} mood={won ? 'victory' : 'defeat'} reaction={hops > 0 ? { type: 'joy', id: hops } : null} loadoutOverride={wearing} eyeStyle={look?.eyeStyle?.id} emote={look?.emote} emotePlayId={look?.emote ? 1 : 0} paperCutout showStandeeBase />
              {!won && <EnemyAvatar enemy={foe.enemy} size={Math.round(heroSize * 0.94)} hp={foeHpLeft} maxHp={foe.hp} mood="idle" lightweight paperCutout showStandeeBase />}
            </View>
            {!won && foeHpLeft > 0 && (
              <Text style={[s.close, { fontSize: scaleText(15, textScale) }]}>{foe.name} had {Math.round(foeHpLeft).toLocaleString('en-US')} health left</Text>
            )}
          </View>
        </LabPlace>

        <View style={s.body}>
          {rewards && <LabWinRewards rewards={rewards} hero={run.fighter} onTry={(key) => { setTrying(key); if (key) setHops((n) => n + 1); }} onKept={() => setHops((n) => n + 1)} />}
          <LabSouvenirs run={run} onWear={() => setHops((n) => n + 1)} />
          {(won || coop.on) && stories.length > 0 && <LabCrewStory stories={stories} won={won} onPhoto={() => setPhotoOpen(true)} />}
          {won && <LabClimbRidge floor={run.floor} height={92} style={s.ridge} />}
          <View style={s.facts}>
            <Fact icon="fist" value={run.stats.totalDamage} label="Damage" />
            <Fact icon="flame" value={run.stats.biggestChainDamage} label="Best Set" />
            <Fact icon="mountain-comet" value={run.stats.floorsCleared} label="Floors" />
          </View>
          {!won && !coop.on && retries <= 0 && <Text testID="lab-no-retries" style={[s.note, { fontSize: scaleText(13.5, textScale) }]}>No tries left on this climb</Text>}
          {coop.on && !coop.host && <Text style={[s.note, { fontSize: scaleText(13.5, textScale) }]}>{won ? 'Your host can keep climbing or go back to the lobby' : 'Your host can start a rematch'}</Text>}
          {children}
        </View>
      </ScrollView>

      <ModeDock bottomInset={bottomInset} narrow={narrow} centered
        above={primary.id !== 'lab-play-again' || (coop.on && coop.host && won) ? (
          <View style={s.more}>
            {coop.on && coop.host && won && <StitchedButton testID="lab-coop-rematch" variant="cream" size="sm" label="Party lobby" onPress={onRematch} />}
            {primary.id !== 'lab-play-again' && <StitchedButton testID="lab-play-again" variant="cream" size="sm" label={coop.on ? 'Leave the party' : 'New climb'} onPress={onNewClimb} />}
          </View>
        ) : undefined}>
        <DockButton testID="lab-end-build-btn" craftIcon="briefcase" label="My Build" onPress={onBuild} />
        <View style={s.plate}>{canRetry ? <SpotlightTarget id="lab:retry-floor">{plate}</SpotlightTarget> : plate}</View>
        {run.lastFloorHistory.length > 0 && <DockButton testID="lab-end-breakdown-btn" craftIcon="target" label="Damage" onPress={onDamage} />}
      </ModeDock>
      <LabGroupPhoto visible={photoOpen} stories={stories} won={won} topInset={topInset} bottomInset={bottomInset} onClose={() => setPhotoOpen(false)}
        subtitle={`${labDifficulty(run.difficulty).name} climb · Floor ${run.floor}`} />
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
  ridge: { borderRadius: 16, backgroundColor: '#DCEBF2' },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 4, borderRadius: 16, backgroundColor: '#F6EBD2' },
  factValue: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  factLabel: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  note: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
  more: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  plate: { flex: 1, minWidth: 0, maxWidth: 420 },
});
