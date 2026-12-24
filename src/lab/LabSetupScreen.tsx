/**
 * Base camp: pick who climbs. The hero stands in the snow, big; the fifteen others wait below; one tap on any of the
 * three things a hero brings (their gift and two weapons) says what it does. One gold button starts the climb.
 */
import React, { memo, useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { GoldPlayPlate, ModeDock } from '@/adventure/components/ModeChrome';
import { INK, TactilePressable } from '@/adventure/components/ui';
import type { CharacterName } from '@/types';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_ATTR_MAP, LAB_FIGHTER_PASSIVES, getLabFighterPassive } from './catalog';
import { labHeroBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabItemArt, labItemInfo } from './LabItemCard';
import { LabPlace, LabSign } from './LabPlace';

export interface LabSetupScreenProps {
  fighter: CharacterName;
  onPick: (fighter: CharacterName) => void;
  mode: 'solo' | 'coop';
  onMode: (mode: 'solo' | 'coop') => void;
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
const Face: React.FC<{ fighter: CharacterName; testID: string; selected: boolean; wide: boolean; size: number; onPick: (fighter: CharacterName) => void }> = memo(
  function Face({ fighter, testID, selected, wide, size, onPick }) {
    return (
      <TactilePressable testID={testID} onPress={() => onPick(fighter)} translateY={BTN_PRESS.smallTranslateY}
        style={[s.face, wide && s.faceWide, selected && { backgroundColor: PAPER.goldLight, borderColor: INK }]}
        accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={fighter}>
        <FighterAvatar character={fighter} size={size} mood="idle" lightweight paperCutout showStandeeBase={false} />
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

export const LabSetupScreen: React.FC<LabSetupScreenProps> = ({ fighter, onPick, mode, onMode, onStart, onSurprise, onExit, topInset, bottomInset, renderCoop }) => {
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const [open, setOpen] = useState<string>('gift');
  // The tapped face lights up at once; the big hero, who takes longer to draw, lands right behind it.
  const onStage = useDeferredValue(fighter);
  // Steady across renders, so the other faces keep still.
  const latestPick = useRef(onPick);
  useEffect(() => { latestPick.current = onPick; }, [onPick]);
  const pick = useCallback((next: CharacterName) => { setOpen('gift'); latestPick.current(next); }, []);
  const hero = getLabFighterPassive(fighter);
  const weapons = hero.starterWeapons.map(id => labItemInfo('weapon', id)).filter((w): w is NonNullable<typeof w> => Boolean(w));
  const short = height < 700;
  const wide = width >= 760;
  const heroSize = short ? 108 : wide ? 190 : 148;
  const shown = weapons.find(w => w.id === open);
  const links = hero.starterLinks ?? 0;
  const extras: { icon: IconName; color: string; text: string }[] = [
    { icon: LAB_ATTR_MAP.coins.icon, color: LAB_ATTR_MAP.coins.color, text: `${hero.starterCoins} coins` },
    ...(links > 0 ? [{ icon: LAB_ATTR_MAP.links.icon, color: LAB_ATTR_MAP.links.color, text: links === 1 ? '1 Link' : `${links} Links` }] : []),
    ...(hero.starterLuck ? [{ icon: LAB_ATTR_MAP.luck.icon, color: LAB_ATTR_MAP.luck.color, text: `${hero.starterLuck} Luck` }] : []),
    // The Turtle's own bullets already say what its middle spot does.
    ...(hero.starterSlotPower?.length && hero.fighter !== 'Cairn Turtle' ? [{ icon: LAB_ATTR_MAP.slot_power.icon, color: LAB_ATTR_MAP.slot_power.color, text: `+${hero.starterSlotPower[0].power} middle spot` }] : []),
  ];

  const picker = () => (
    <View style={s.picker} testID="lab-fighter-grid">
      {LAB_FIGHTER_PASSIVES.map(fp => (
        <Face key={fp.fighter} fighter={fp.fighter} testID={`lab-fighter-${fp.id}`} selected={fp.fighter === fighter} wide={wide} size={short ? 42 : 50} onPick={pick} />
      ))}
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
              <View key={e.text} style={s.extra}>
                <Icon name={e.icon} size={17} color={e.color} noShadow />
                <Text style={[s.extraText, { fontSize: scaleText(13, textScale) }]}>{e.text}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );

  const coop = mode === 'coop';
  return (
    <View style={s.root} testID="lab-setup-screen">
      <LabPlace place="camp" topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="lab-back-menu"
        right={
          <View style={s.modes} testID="lab-mode-tabs" accessibilityRole="tablist">
            {MODES.map(m => (
              <TactilePressable key={m.id} testID={`lab-mode-${m.id}`} onPress={() => onMode(m.id)} translateY={0} hitSlop={{ top: 4, bottom: 4 }}
                style={[s.mode, mode === m.id && s.modeOn]} accessibilityRole="tab" accessibilityState={{ selected: mode === m.id }}>
                <CraftIcon name={m.icon} size={18} />
                <Text style={[s.modeText, { fontSize: scaleText(13.5, textScale) }]}>{m.label}</Text>
              </TactilePressable>
            ))}
          </View>
        }>
        <View style={[s.heroStage, coop && s.heroStageCoop]}>
          <Text style={[s.logo, { fontSize: short || coop ? 25 : 32, lineHeight: short || coop ? 29 : 37 }]}>SUMMIT PEAK</Text>
          {!coop && (
            <>
              <HeroLands key={onStage} size={heroSize} testID={`lab-hero-${onStage}`}>
                <FighterAvatar character={onStage} size={heroSize} mood="victory" paperCutout showStandeeBase />
              </HeroLands>
              <LabSign text={onStage} size={short ? 17 : 20} />
              <TactilePressable testID="lab-surprise-fighter" onPress={onSurprise} style={s.dice} accessibilityRole="button" accessibilityLabel="Climb as a random hero">
                <CraftIcon name="dice" size={26} />
              </TactilePressable>
            </>
          )}
        </View>
      </LabPlace>

      <ScrollView style={s.root} contentContainerStyle={[s.content, short && s.contentShort, coop && s.contentCoop, coop && { paddingBottom: bottomInset + 20 }]} showsVerticalScrollIndicator={false}>
        {coop ? renderCoop(() => <View style={s.coopPicker}>{picker()}{brings()}</View>) : <>{picker()}{brings()}</>}
      </ScrollView>

      {!coop && (
        <ModeDock bottomInset={bottomInset} narrow={width < 380} centered>
          <View style={s.plate}>
            <GoldPlayPlate testID="lab-start-run" label={`Climb as ${fighter}`} onPress={onStart} narrow={width < 380} leading={<CraftIcon name="mountain-comet" size={38} />} />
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
