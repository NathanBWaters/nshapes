/**
 * Base camp: pick who climbs. One hero, one line about them, the faces, and one gold button. Everything else about a
 * hero is on their card (`LabHeroCard`), and how hard the climb is comes next, on its own screen.
 */
import React, { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, StitchedButton } from '@/components/papercraft';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { INK, TactilePressable } from '@/components/ui';
import type { CharacterName } from '@/types';
import { sfx } from '@/audio';
import { isCrazyGamesOfflineMode } from '@/platform/crazygames';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { labHeroBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabHeroCard } from './LabHeroCard';
import { HeroLands, LabHeroFaces } from './LabHeroFaces';
import type { SummitProgress } from './progress';
import { heroWhoBrings } from './signatures';
import { LabPlace, LabSign } from './LabPlace';

export interface LabSetupScreenProps {
  fighter: CharacterName;
  onPick: (fighter: CharacterName) => void;
  /** Over to the team screen. */
  onFriends: () => void;
  /** Who has joined, and the hardest climb each has won. */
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
}

export const LabSetupScreen: React.FC<LabSetupScreenProps> = ({
  fighter, onPick, onFriends, progress, welcome = false, waiting, onResume, onStart, onExit, topInset, bottomInset,
}) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const [reading, setReading] = useState(false);
  /** A locked face you tapped: a look at who it is and how to bring them. The hero you climb as stays picked. */
  const [peeked, setPeeked] = useState<CharacterName | null>(null);
  const peek = peeked && !progress.heroes.includes(peeked) ? peeked : null;
  const bringer = peek ? heroWhoBrings(peek) : null;
  /** The hero the button goes back to while you look at a locked one. */
  const backTo = bringer && progress.heroes.includes(bringer) ? bringer : fighter;
  // The tapped face lights up at once; the big hero, who takes longer to draw, lands right behind it.
  const onStage = useDeferredValue(peek ?? fighter);
  const stageLocked = !progress.heroes.includes(onStage);
  // Steady across renders, so the other faces keep still.
  const latestPick = useRef(onPick);
  useEffect(() => {
    latestPick.current = (next) => {
      const locked = !progress.heroes.includes(next);
      setPeeked(locked ? next : null);
      if (!locked) onPick(next);
    };
  }, [onPick, progress.heroes]);
  const pick = useCallback((next: CharacterName) => { latestPick.current(next); }, []);
  const short = height < 700;
  const wide = width >= 760;
  const heroSize = short ? 112 : wide ? 200 : 176;
  const says = labHeroBullets(fighter);

  /** What makes this hero different, and the way to the rest of it. */
  const about = () => {
    const lineCount = says.good.length + (says.bad ? 1 : 0);
    return (
      <View style={s.about} testID="lab-hero-loadout">
        <LabBullets
          bullets={says}
          size={short ? 13 : lineCount > 2 ? 13.5 : lineCount > 1 ? 14.5 : 16.5}
          tight={short || lineCount > 1}
          style={s.aboutLine}
        />
        <TactilePressable testID="lab-hero-more" onPress={() => { sfx('click'); setReading(true); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 5, bottom: 5 }}
          style={s.more} accessibilityRole="button" accessibilityLabel={`More about ${fighter}`}>
          <Text style={[s.moreText, { fontSize: scaleText(14, textScale) }]}>More</Text>
        </TactilePressable>
      </View>
    );
  };

  const howToBring = () => (
    <View style={s.about} testID="lab-hero-locked">
      <CraftIcon name="lock" size={26} />
      <Text style={[s.bringText, { fontSize: scaleText(short ? 15 : 17, textScale) }]}>{bringer ? `Win as ${bringer} to bring ${peek} along` : `Win a climb to bring ${peek} along`}</Text>
    </View>
  );

  return (
    <View style={s.root} testID="lab-setup-screen">
      <LabPlace place="camp" topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-back-menu"
        right={!isCrazyGamesOfflineMode() ? (
          <TactilePressable testID="lab-with-friends" onPress={onFriends} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 4, bottom: 4 }} style={s.friends}
            accessibilityRole="button" accessibilityLabel="Climb with friends">
            <CraftIcon name="people" size={20} />
            <Text style={[s.friendsText, { fontSize: scaleText(14, textScale) }]}>With friends</Text>
          </TactilePressable>
        ) : undefined}>
        <View style={s.heroStage}>
          <LabSign text={welcome ? 'You’re ready! Pick your hero.' : 'Pick your hero'} size={short ? 17 : 20} testID={welcome ? 'lab-setup-welcome' : undefined} />
          <HeroLands key={onStage} size={heroSize} testID={`lab-hero-${onStage}`}>
            <View style={stageLocked && s.shadow}>
              <FighterAvatar character={onStage} size={heroSize} mood={stageLocked ? 'idle' : 'victory'} silhouette={stageLocked} paperCutout={!stageLocked} showStandeeBase />
            </View>
          </HeroLands>
          <Text style={[s.heroName, { fontSize: scaleText(short ? 22 : 27, textScale) }]} numberOfLines={1}>{onStage}</Text>
        </View>
      </LabPlace>

      <View style={[s.root, s.content, short && s.contentShort]}>
        {peek ? howToBring() : about()}
        <LabHeroFaces selected={peek ?? fighter} progress={progress} onPick={pick} size={short ? 42 : 50} wide={wide} />
      </View>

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
      <LabHeroCard fighter={fighter} visible={reading} onClose={() => setReading(false)} />
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  heroStage: { alignItems: 'center', gap: 4, paddingBottom: 10 },
  heroName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textShadowColor: '#28506B', textShadowOffset: { width: 0, height: 2.5 }, textShadowRadius: 1 },
  friends: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  friendsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  /** The faces sit in the middle of what is left, and nothing has to be scrolled to. */
  content: { padding: 12, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center', justifyContent: 'space-evenly' },
  contentShort: { padding: 9, gap: 9 },
  /** Somebody you have not met: a shadow, and quieter than the ones you can pick. */
  shadow: { opacity: 0.32 },
  about: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 6 },
  aboutLine: { flexShrink: 1 },
  more: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  moreText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  bringText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingBottom: 9 },
  waitingText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', flexShrink: 1 },
  plate: { flex: 1, maxWidth: 460 },
});
