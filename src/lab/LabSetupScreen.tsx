/**
 * Base camp: pick who climbs. The hero stands in the snow, big; the fifteen others wait below; one tap on any of the
 * three things a hero brings (their gift and two weapons) says what it does. One gold button starts the climb.
 */
import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer, StitchedButton, type CraftIconName } from '@/components/papercraft';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { INK, TactilePressable } from '@/components/ui';
import type { CharacterName } from '@/types';
import { sfx } from '@/audio';
import { useWardrobe } from '@/context/WardrobeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { isCrazyGamesOfflineMode } from '@/platform/crazygames';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_ATTR_MAP, LAB_FIGHTER_PASSIVES, getLabFighterPassive } from './catalog';
import { HERO, LAB_STARTING_HINTS } from './heroRules';
import { labHeroBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabDifficultyPicker } from './LabDifficultyPicker';
import { dressedIn, LookPiece } from './LabLookPieces';
import { labLook, type LabLook } from './looks';
import { labDifficulty } from './difficulty';
import { hardestWin, hasLook, type SummitProgress } from './progress';
import { heroWhoBrings } from './signatures';
import type { LabDifficultyId } from './types';
import { LabItemArt, labItemInfo } from './LabItemCard';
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
  difficulty: LabDifficultyId;
  onDifficulty: (id: LabDifficultyId) => void;
  /** A climb is waiting on this device: "Floor 4 as Sly Fox". */
  waiting?: string | null;
  onResume?: () => void;
  onStart: () => void;
  onSurprise: () => void;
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
        {locked ? <View pointerEvents="none" style={s.faceMark}><CraftIcon name="lock" size={17} /></View>
          : badge ? <View pointerEvents="none" style={s.faceMark} testID={`${testID}-won`}><CraftIcon name={badge} size={17} /></View> : null}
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

/** The look this climb wins, hanging beside the hero. A tap tries it on. */
const LookToWin: React.FC<{ look: LabLook; won: boolean; on: boolean; short: boolean; onPress: () => void }> = ({ look, won, on, short, onPress }) => {
  const textScale = useTextScale();
  return (
    <TactilePressable testID="lab-look-to-win" onPress={onPress} style={[s.look, short && s.lookShort, on && s.lookOn]} accessibilityRole="button" accessibilityState={{ selected: on }}
      accessibilityLabel={`${look.name}. ${won ? 'You have this look' : 'Win this climb to get this look'}. Tap to try it on`}>
      <View style={s.lookTop}>
        <CraftIcon name={won ? 'check-badge' : 'lock'} size={15} />
        <Text style={[s.lookLead, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{won ? 'Yours' : 'Win this'}</Text>
      </View>
      <View style={s.lookPieces}>
        {look.pieces.map(piece => <View key={piece} style={[s.lookPiece, short && s.lookPieceShort]}><LookPiece piece={piece} hero={look.hero} size={short ? 30 : 38} /></View>)}
      </View>
      <Text style={[s.lookName, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={2}>{look.name}</Text>
    </TactilePressable>
  );
};

export const LabSetupScreen: React.FC<LabSetupScreenProps> = ({
  fighter, onPick, mode, onMode, progress, welcome = false, difficulty, onDifficulty, waiting, onResume, onStart, onSurprise, onExit, topInset, bottomInset, renderCoop,
}) => {
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const [open, setOpen] = useState<string>('gift');
  const coop = mode === 'coop';
  /** A locked face you tapped: a look at who it is and how to bring them. The hero you climb as stays picked. */
  const [peeked, setPeeked] = useState<CharacterName | null>(null);
  const peek = peeked && !coop && !progress.heroes.includes(peeked) ? peeked : null;
  const bringer = peek ? heroWhoBrings(peek) : null;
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
  /** Trying on what this climb wins. It stays on while you look at the difficulties, and comes off with the next hero. */
  const [trying, setTrying] = useState(false);
  const [hops, setHops] = useState(0);
  const { getLoadout } = useWardrobe();
  const look = stageLocked ? null : labLook(onStage, difficulty);
  const wearing = useMemo(() => (trying && look ? dressedIn(look, getLoadout(look.hero)) : null), [getLoadout, look, trying]);
  const tryOn = () => { sfx(trying ? 'deselect' : 'confirm'); setTrying(!trying); if (!trying) setHops(n => n + 1); };
  const pick = useCallback((next: CharacterName) => { setOpen('gift'); setTrying(false); latestPick.current(next); }, []);
  const hero = getLabFighterPassive(fighter);
  const weapons = hero.starterWeapons.map(id => labItemInfo('weapon', id)).filter((w): w is NonNullable<typeof w> => Boolean(w));
  const short = height < 700;
  const wide = width >= 760;
  const heroSize = short ? 108 : wide ? 190 : 148;
  const shown = weapons.find(w => w.id === open);
  const links = hero.starterLinks ?? 0;
  const startHints = hero.starterHints ?? LAB_STARTING_HINTS;
  const maxHearts = hero.maxHearts ?? HERO.defaultMaxHearts;
  const maxWeapons = hero.maxWeapons ?? HERO.defaultMaxWeapons;
  const extras: { icon: IconName; color: string; text: string; testID?: string }[] = [
    { icon: 'lorc/light-bulb', color: '#A16207', text: `${startHints} Hints`, testID: 'lab-hero-hints-badge' },
    { icon: LAB_ATTR_MAP.coins.icon, color: LAB_ATTR_MAP.coins.color, text: `${hero.starterCoins} coins` },
    ...(maxHearts !== HERO.defaultMaxHearts ? [{ icon: LAB_ATTR_MAP.vitality.icon, color: LAB_ATTR_MAP.vitality.color, text: `${maxHearts} hearts` }] : []),
    ...(maxWeapons !== HERO.defaultMaxWeapons ? [{ icon: LAB_ATTR_MAP.board.icon, color: LAB_ATTR_MAP.board.color, text: `${maxWeapons} Weapon slots` }] : []),
    ...(links > 0 ? [{ icon: LAB_ATTR_MAP.links.icon, color: LAB_ATTR_MAP.links.color, text: links === 1 ? '1 Link' : `${links} Links` }] : []),
    ...(hero.starterLuck ? [{ icon: LAB_ATTR_MAP.luck.icon, color: LAB_ATTR_MAP.luck.color, text: `${hero.starterLuck} Luck` }] : []),
    // The Turtle's own bullets already say what its middle spot does.
    ...(hero.starterSlotPower?.length && hero.fighter !== 'Cairn Turtle' ? [{ icon: LAB_ATTR_MAP.slot_power.icon, color: LAB_ATTR_MAP.slot_power.color, text: `+${hero.starterSlotPower[0].power} middle spot` }] : []),
  ];

  const picker = () => (
    <View style={s.picker} testID="lab-fighter-grid">
      {LAB_FIGHTER_PASSIVES.map(fp => {
        const won = hardestWin(progress, fp.fighter);
        return (
          <Face key={fp.fighter} fighter={fp.fighter} testID={`lab-fighter-${fp.id}`} selected={fp.fighter === (peek ?? fighter)} wide={wide} size={short ? 42 : 50}
            locked={!coop && !progress.heroes.includes(fp.fighter)} badge={won ? labDifficulty(won).icon : null} onPick={pick} />
        );
      })}
    </View>
  );

  const brings = () => (
    <View style={[s.kit, PAPER_SHADOW.sm]} testID="lab-hero-loadout">
      <View pointerEvents="none" style={s.kitTexture}><PaperTextureLayer tone="cream" opacity={0.4} /></View>
      <View style={s.tabs}>
        {[{ id: 'gift', name: hero.title }, ...weapons].map(tab => {
          const on = tab.id === (shown?.id ?? 'gift');
          const weapon = weapons.find(w => w.id === tab.id);
          return (
            <TactilePressable key={tab.id} testID={weapon ? `lab-starter-weapon-${tab.id}` : 'lab-hero-gift'} onPress={() => setOpen(tab.id)} translateY={BTN_PRESS.smallTranslateY}
              style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={tab.name}>
              {weapon ? <LabItemArt item={weapon} size={short ? 38 : 44} /> : (
                <View style={[s.gift, short && s.giftShort, { backgroundColor: hero.accent }]}><Icon name={hero.icon} size={short ? 23 : 27} color="#FFFDF7" noShadow /></View>
              )}
              <Text style={[s.tabText, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={2}>{tab.name}</Text>
            </TactilePressable>
          );
        })}
      </View>
      <View style={s.says}>
        <LabBullets bullets={shown ? shown.bullets : labHeroBullets(fighter)} size={15.5} testID="lab-hero-bullets" style={s.bullets} />
        {!shown && (
          <View style={s.extras} accessible accessibilityLabel={`Starts with ${extras.map(e => e.text).join(' and ')}`}>
            <Text style={[s.extrasLead, { fontSize: scaleText(12.5, textScale) }]}>Starts with</Text>
            {extras.map(e => (
              <View key={e.text} style={s.extra} testID={e.testID}>
                <Icon name={e.icon} size={17} color={e.color} noShadow />
                <Text style={[s.extraText, { fontSize: scaleText(13, textScale) }]}>{e.text}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );

  const howToBring = () => (
    <View style={[s.kit, s.bring, PAPER_SHADOW.sm]} testID="lab-hero-locked">
      <CraftIcon name="lock" size={34} />
      <Text style={[s.bringText, { fontSize: scaleText(17, textScale) }]}>{bringer ? `Win as ${bringer} to bring ${peek} along` : `Win a climb to bring ${peek} along`}</Text>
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
          <Text style={[s.logo, { fontSize: short || coop ? 25 : 32, lineHeight: short || coop ? 29 : 37 }]}>SUMMIT PEAK</Text>
          {welcome && !coop && <LabSign text="You’re ready! Pick who climbs." size={16} testID="lab-setup-welcome" />}
          {!coop && (
            <>
              <HeroLands key={onStage} size={heroSize} testID={`lab-hero-${onStage}`}>
                <View style={stageLocked && s.shadow}>
                  <FighterAvatar character={onStage} size={heroSize} mood={stageLocked ? 'idle' : 'victory'} silhouette={stageLocked} paperCutout={!stageLocked} showStandeeBase loadoutOverride={wearing} reaction={hops > 0 ? { type: 'joy', id: hops } : null} />
                </View>
              </HeroLands>
              <LabSign text={onStage} size={short ? 17 : 20} />
              {look && <LookToWin look={look} won={hasLook(progress, look)} on={trying} short={short} onPress={tryOn} />}
              <TactilePressable testID="lab-surprise-fighter" onPress={onSurprise} style={s.dice} accessibilityRole="button" accessibilityLabel="Climb as a random hero">
                <CraftIcon name="dice" size={26} />
              </TactilePressable>
            </>
          )}
        </View>
      </LabPlace>

      <ScrollView style={s.root} contentContainerStyle={[s.content, short && s.contentShort, coop && s.contentCoop, coop && { paddingBottom: bottomInset + 20 }]} showsVerticalScrollIndicator={false}>
        {coop ? renderCoop(() => <View style={s.coopPicker}>{picker()}{brings()}</View>) : <>{picker()}{peek ? howToBring() : brings()}</>}
      </ScrollView>

      {!coop && (
        <ModeDock bottomInset={bottomInset} narrow={width < 380} centered
          above={
            <View style={s.dockTop}>
              {waiting && onResume ? (
                <View style={s.waiting} testID="lab-setup-waiting">
                  <StitchedButton testID="lab-setup-resume" variant="cream" size="sm" label={`Resume ${waiting}`} onPress={onResume} />
                  <Text style={[s.waitingText, { fontSize: scaleText(12.5, textScale) }]}>A new climb replaces it</Text>
                </View>
              ) : null}
              <LabDifficultyPicker value={difficulty} onPick={onDifficulty} showLine={false} />
            </View>
          }>
          <View style={s.plate}>
            <GoldPlayPlate testID="lab-start-run" label={peek ? `Pick ${bringer ?? fighter}` : `Climb as ${fighter}`} sub={peek ? undefined : labDifficulty(difficulty).line} onPress={peek ? () => pick(bringer ?? fighter) : onStart} narrow={width < 380} leading={<CraftIcon name="mountain-comet" size={width < 380 ? 28 : 38} />} />
          </View>
        </ModeDock>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  heroStage: { alignItems: 'center', gap: 2, paddingBottom: 7 },
  heroStageCoop: { paddingBottom: 8 },
  logo: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', letterSpacing: 1, textShadowColor: '#28506B', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 1 },
  dice: { position: 'absolute', right: 4, bottom: 10, width: 50, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4.5, borderColor: '#8A5A0B' },
  look: { position: 'absolute', left: 4, bottom: 8, width: 104, alignItems: 'center', gap: 3, paddingVertical: 6, paddingHorizontal: 5, borderRadius: 14, backgroundColor: 'rgba(255, 250, 238, 0.92)' },
  lookShort: { width: 84, paddingVertical: 4, gap: 1 },
  lookOn: { backgroundColor: '#BFE8DF' },
  lookTop: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  lookLead: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  lookPieces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  lookPiece: { width: 44, height: 42, alignItems: 'center', justifyContent: 'center' },
  lookPieceShort: { width: 35, height: 33 },
  lookName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  modes: { flexDirection: 'row', padding: 3, borderRadius: 17, backgroundColor: 'rgba(54, 36, 18, 0.62)' },
  mode: { height: 38, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 14, opacity: 0.94, backgroundColor: 'rgba(255, 250, 238, 0.72)' },
  modeOn: { backgroundColor: PAPER.goldLight, opacity: 1 },
  modeText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  content: { padding: 12, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  contentShort: { padding: 9, gap: 9 },
  contentCoop: { maxWidth: 620 },
  coopPicker: { gap: 12 },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  face: { width: '18.4%', flexGrow: 0, aspectRatio: 1.16, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  faceWide: { aspectRatio: 1.35 },
  faceLocked: { backgroundColor: '#E9DCC3' },
  /** Somebody you have not met: a shadow, not a hole. */
  shadow: { opacity: 0.52 },
  faceMark: { position: 'absolute', right: 1, bottom: 0 },
  bring: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20 },
  bringText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  dockTop: { gap: 8, paddingBottom: 9, width: '100%', maxWidth: 460, alignSelf: 'center' },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  waitingText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', flexShrink: 1 },
  kit: { borderRadius: 18, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderColor: '#CBB28B', padding: 8, gap: 8 },
  kitTexture: { ...StyleSheet.absoluteFillObject, borderRadius: 16, overflow: 'hidden' },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4, paddingTop: 7, paddingBottom: 5, paddingHorizontal: 3, borderRadius: 13, borderWidth: 1.75, borderColor: 'transparent' },
  tabOn: { backgroundColor: '#F6E8C8', borderColor: '#B98B58' },
  tabText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  gift: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFDF7' },
  giftShort: { width: 38, height: 38, borderRadius: 19 },
  says: { paddingHorizontal: 6, paddingBottom: 4, minHeight: 96, gap: 10 },
  bullets: { gap: 7 },
  extras: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  extrasLead: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingLeft: 6, paddingRight: 9, borderRadius: 9, backgroundColor: '#F6E8C8' },
  extraText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  plate: { flex: 1, maxWidth: 460 },
});
