/**
 * Base camp: pick who climbs. One hero, one line about them, the faces, and one gold button. Everything else about a
 * hero is on their card (`LabHeroCard`), and how hard the climb is comes next, on its own screen.
 */
import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, StitchedButton, type CraftIconName } from '@/components/papercraft';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { INK, TactilePressable } from '@/components/ui';
import type { CharacterName } from '@/types';
import { sfx } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { isCrazyGamesOfflineMode } from '@/platform/crazygames';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_FIGHTER_PASSIVES } from './catalog';
import { labHeroBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabHeroCard } from './LabHeroCard';
import { labDifficulty } from './difficulty';
import { hardestWin, type SummitProgress } from './progress';
import { heroWhoBrings } from './signatures';
import { LabPlace, LabSign } from './LabPlace';

export interface LabSetupScreenProps {
  fighter: CharacterName;
  onPick: (fighter: CharacterName) => void;
  mode: 'solo' | 'coop';
  onMode: (mode: 'solo' | 'coop') => void;
  /** Who has joined, and the hardest climb each has won. In a party everybody is open. */
  progress: SummitProgress;
  /** Straight from the demo: say what this screen is for. */
  welcome?: boolean;
  /** A climb is waiting on this device: "Floor 4 as Sly Fox". */
  waiting?: string | null;
  onResume?: () => void;
  /** The hero is picked. */
  onStart: () => void;
  onExit: () => void;
  topInset: number;
  bottomInset: number;
  /** The party lobby; it draws the hero picker where it wants it. */
  renderCoop: (renderPicker: () => React.ReactNode) => React.ReactNode;
}

const MODES = [{ id: 'solo', label: 'Solo', icon: 'mountain-comet' }, { id: 'coop', label: 'Co-op', icon: 'people' }] as const;

/** One face in the crowd. On its own so that picking a hero redraws two faces, not fifteen. */
const Face: React.FC<{ fighter: CharacterName; testID: string; selected: boolean; wide: boolean; size: number; locked: boolean; badge: CraftIconName | null; onPick: (fighter: CharacterName) => void }> = memo(
  function Face({ fighter, testID, selected, wide, size, locked, badge, onPick }) {
    return (
      <TactilePressable testID={testID} onPress={() => onPick(fighter)} translateY={BTN_PRESS.smallTranslateY}
        style={[s.face, wide && s.faceWide, locked && s.faceLocked, selected && { backgroundColor: PAPER.goldLight, borderColor: INK }]}
        accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={locked ? `${fighter}, not here yet` : fighter}>
        <View style={locked && s.shadow}>
          <FighterAvatar character={fighter} size={size} mood="idle" lightweight paperCutout={!locked} silhouette={locked} animate={!locked} showStandeeBase={false} />
        </View>
        {badge ? <View pointerEvents="none" style={s.faceMark} testID={`${testID}-won`}><CraftIcon name={badge} size={17} /></View> : null}
      </TactilePressable>
    );
  }
);

/** A new hero drops the last bit onto the snow and settles, feet first. */
const HeroLands: React.FC<{ size: number; testID: string; children: React.ReactNode }> = ({ size, testID, children }) => {
  const reduced = useReducedMotion();
  const land = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) { land.value = 1; return; }
    land.value = withSpring(1, SPRING.playful);
    return () => cancelAnimation(land);
  }, [land, reduced]);
  const drop = useAnimatedStyle(() => {
    const wide = 1 + (1 - SCALE.windup) * (land.value - 1);
    return { transformOrigin: 'bottom', transform: [{ translateY: (land.value - 1) * size * 0.14 }, { scaleX: wide }, { scaleY: 2 - wide }] };
  });
  return <Animated.View testID={testID} style={[{ height: size }, drop]}>{children}</Animated.View>;
};

/** Your own heroes first, in the order they joined, so what you can pick is always the start of the top row. */
const inOrder = (own: readonly CharacterName[]) => {
  const at = (f: CharacterName) => { const i = own.indexOf(f); return i < 0 ? own.length : i; };
  return [...LAB_FIGHTER_PASSIVES].sort((a, b) => at(a.fighter) - at(b.fighter));
};

export const LabSetupScreen: React.FC<LabSetupScreenProps> = ({
  fighter, onPick, mode, onMode, progress, welcome = false, waiting, onResume, onStart, onExit, topInset, bottomInset, renderCoop,
}) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const [reading, setReading] = useState(false);
  const coop = mode === 'coop';
  /** A locked face you tapped: a look at who it is and how to bring them. The hero you climb as stays picked. */
  const [peeked, setPeeked] = useState<CharacterName | null>(null);
  const peek = peeked && !coop && !progress.heroes.includes(peeked) ? peeked : null;
  const bringer = peek ? heroWhoBrings(peek) : null;
  /** The hero the button goes back to while you look at a locked one. */
  const backTo = bringer && progress.heroes.includes(bringer) ? bringer : fighter;
  // The tapped face lights up at once; the big hero, who takes longer to draw, lands right behind it.
  const onStage = useDeferredValue(peek ?? fighter);
  const stageLocked = !coop && !progress.heroes.includes(onStage);
  // Steady across renders, so the other faces keep still.
  const latestPick = useRef(onPick);
  useEffect(() => {
    latestPick.current = (next) => {
      const locked = !coop && !progress.heroes.includes(next);
      setPeeked(locked ? next : null);
      if (!locked) onPick(next);
    };
  }, [coop, onPick, progress.heroes]);
  const pick = useCallback((next: CharacterName) => { latestPick.current(next); }, []);
  const faces = useMemo(() => inOrder(progress.heroes), [progress.heroes]);
  const short = height < 700;
  const wide = width >= 760;
  const heroSize = short ? 112 : wide ? 200 : 176;
  const says = labHeroBullets(fighter);

  const picker = () => (
    <View style={s.picker} testID="lab-fighter-grid">
      {faces.map(fp => {
        const won = hardestWin(progress, fp.fighter);
        return (
          <Face key={fp.fighter} fighter={fp.fighter} testID={`lab-fighter-${fp.id}`} selected={fp.fighter === (peek ?? fighter)} wide={wide} size={short ? 42 : 50}
            locked={!coop && !progress.heroes.includes(fp.fighter)} badge={won ? labDifficulty(won).icon : null} onPick={pick} />
        );
      })}
    </View>
  );

  /** What makes this hero different, and the way to the rest of it. */
  const about = () => (
    <View style={s.about} testID="lab-hero-loadout">
      <LabBullets bullets={{ ...says, good: says.good.slice(0, 1), bad: undefined }} size={short ? 15 : 17} style={s.aboutLine} />
      <TactilePressable testID="lab-hero-more" onPress={() => { sfx('click'); setReading(true); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 5, bottom: 5 }}
        style={s.more} accessibilityRole="button" accessibilityLabel={`More about ${fighter}`}>
        <Text style={[s.moreText, { fontSize: scaleText(14, textScale) }]}>More</Text>
      </TactilePressable>
    </View>
  );

  const howToBring = () => (
    <View style={s.about} testID="lab-hero-locked">
      <CraftIcon name="lock" size={26} />
      <Text style={[s.bringText, { fontSize: scaleText(short ? 15 : 17, textScale) }]}>{bringer ? `Win as ${bringer} to bring ${peek} along` : `Win a climb to bring ${peek} along`}</Text>
    </View>
  );

  const offlineMode = isCrazyGamesOfflineMode();
  const visibleModes = offlineMode ? MODES.filter(m => m.id !== 'coop') : MODES;

  return (
    <View style={s.root} testID="lab-setup-screen">
      <LabPlace place="camp" topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-back-menu"
        right={
          visibleModes.length > 1 ? (
            <View style={s.modes} testID="lab-mode-tabs" accessibilityRole="tablist">
              {visibleModes.map(m => (
                <TactilePressable key={m.id} testID={`lab-mode-${m.id}`} onPress={() => onMode(m.id)} translateY={0} hitSlop={{ top: 4, bottom: 4 }}
                  style={[s.mode, mode === m.id && s.modeOn]} accessibilityRole="tab" accessibilityState={{ selected: mode === m.id }}>
                  <CraftIcon name={m.icon} size={18} />
                  <Text style={[s.modeText, { fontSize: scaleText(13.5, textScale) }]}>{m.label}</Text>
                </TactilePressable>
              ))}
            </View>
          ) : undefined
        }>
        <View style={[s.heroStage, coop && s.heroStageCoop]}>
          <LabSign text={coop ? 'Summit Peak' : welcome ? 'You’re ready! Pick your hero.' : 'Pick your hero'} size={short || coop ? 17 : 20} testID={welcome && !coop ? 'lab-setup-welcome' : undefined} />
          {!coop && (
            <>
              <HeroLands key={onStage} size={heroSize} testID={`lab-hero-${onStage}`}>
                <View style={stageLocked && s.shadow}>
                  <FighterAvatar character={onStage} size={heroSize} mood={stageLocked ? 'idle' : 'victory'} silhouette={stageLocked} paperCutout={!stageLocked} showStandeeBase />
                </View>
              </HeroLands>
              <Text style={[s.heroName, { fontSize: scaleText(short ? 22 : 27, textScale) }]} numberOfLines={1}>{onStage}</Text>
            </>
          )}
        </View>
      </LabPlace>

      <ScrollView style={s.root} bounces={coop} contentContainerStyle={[s.content, !coop && s.contentSolo, short && s.contentShort, coop && s.contentCoop, coop && { paddingBottom: bottomInset + 20 }]} showsVerticalScrollIndicator={false}>
        {coop ? renderCoop(() => <View style={s.coopPicker}>{picker()}{about()}</View>) : <>{peek ? howToBring() : about()}{picker()}</>}
      </ScrollView>

      {!coop && (
        <ModeDock bottomInset={bottomInset} narrow={width < 380} centered
          above={waiting && onResume ? (
            <View style={s.waiting} testID="lab-setup-waiting">
              <StitchedButton testID="lab-setup-resume" variant="cream" size="sm" label={`Resume ${waiting}`} onPress={onResume} />
              <Text style={[s.waitingText, { fontSize: scaleText(12.5, textScale) }]}>A new climb replaces it</Text>
            </View>
          ) : undefined}>
          <View style={s.plate}>
            <GoldPlayPlate testID="lab-start-run" label={`Climb as ${peek ? backTo : fighter}`} onPress={peek ? () => pick(backTo) : onStart} narrow={width < 380} leading={<CraftIcon name="mountain-comet" size={width < 380 ? 28 : 38} />} />
          </View>
        </ModeDock>
      )}
      <LabHeroCard fighter={fighter} visible={reading} onClose={() => setReading(false)} />
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  heroStage: { alignItems: 'center', gap: 4, paddingBottom: 10 },
  heroName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textShadowColor: '#28506B', textShadowOffset: { width: 0, height: 2.5 }, textShadowRadius: 1 },
  heroStageCoop: { paddingBottom: 8 },
  modes: { flexDirection: 'row', padding: 3, borderRadius: 17, backgroundColor: 'rgba(54, 36, 18, 0.62)' },
  mode: { height: 38, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 14, opacity: 0.94, backgroundColor: 'rgba(255, 250, 238, 0.72)' },
  modeOn: { backgroundColor: PAPER.goldLight, opacity: 1 },
  modeText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  content: { padding: 12, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  /** The faces sit in the middle of what is left, and nothing has to be scrolled to. */
  contentSolo: { flexGrow: 1, justifyContent: 'space-evenly' },
  contentShort: { padding: 9, gap: 9 },
  contentCoop: { maxWidth: 620 },
  coopPicker: { gap: 12 },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  face: { width: '18.4%', flexGrow: 0, aspectRatio: 1.16, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  faceWide: { aspectRatio: 1.35 },
  faceLocked: { backgroundColor: 'transparent', borderColor: 'rgba(184, 160, 122, 0.4)', borderBottomWidth: 1.75 },
  /** Somebody you have not met: a shadow, and quieter than the ones you can pick. */
  shadow: { opacity: 0.32 },
  faceMark: { position: 'absolute', right: 1, bottom: 0 },
  about: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 6 },
  aboutLine: { flexShrink: 1 },
  more: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  moreText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  bringText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingBottom: 9 },
  waitingText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', flexShrink: 1 },
  plate: { flex: 1, maxWidth: 460 },
});
