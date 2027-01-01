/** The fifteen faces to pick a hero from, and the way a picked hero lands: for a climb alone and for a team. */
import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, type CraftIconName } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import { PAPER } from '@/utils/colors';
import { BTN_PRESS, SCALE, SPRING } from '@/utils/motion';
import { LAB_FIGHTER_PASSIVES } from './catalog';
import { labDifficulty } from './difficulty';
import { hardestWin, type SummitProgress } from './progress';

/** One face in the crowd. On its own so that picking a hero redraws two faces, not fifteen. */
const Face: React.FC<{ fighter: CharacterName; testID: string; selected: boolean; wide: boolean; flat: boolean; size: number; locked: boolean; badge: CraftIconName | null; onPick: (fighter: CharacterName) => void }> = memo(
  function Face({ fighter, testID, selected, wide, flat, size, locked, badge, onPick }) {
    return (
      <TactilePressable testID={testID} onPress={() => onPick(fighter)} translateY={BTN_PRESS.smallTranslateY}
        style={[s.face, wide && s.faceWide, flat && s.faceFlat, locked && s.faceLocked, selected && { backgroundColor: PAPER.goldLight, borderColor: INK }]}
        accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={locked ? `${fighter}, not here yet` : fighter}>
        <View style={locked && s.shadow}>
          <FighterAvatar character={fighter} size={size} mood="idle" lightweight paperCutout={!locked} silhouette={locked} animate={!locked} showStandeeBase={false} />
        </View>
        {badge ? <View pointerEvents="none" style={s.faceMark} testID={`${testID}-won`}><CraftIcon name={badge} size={17} /></View> : null}
      </TactilePressable>
    );
  }
);

/** Somebody new drops the last bit onto the snow and settles, feet first. */
export const HeroLands: React.FC<{ size: number; testID?: string; children: React.ReactNode }> = ({ size, testID, children }) => {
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

export const LabHeroFaces: React.FC<{
  selected: CharacterName; progress: SummitProgress; onPick: (fighter: CharacterName) => void; size: number; wide?: boolean;
  /** A phone on its side: two rows instead of three. */
  flat?: boolean;
  /** With friends nobody is missing. */
  allOpen?: boolean;
}> = ({ selected, progress, onPick, size, wide = false, flat = false, allOpen = false }) => {
  const faces = useMemo(() => inOrder(progress.heroes), [progress.heroes]);
  return (
    <View style={s.picker} testID="lab-fighter-grid">
      {faces.map(fp => {
        const won = hardestWin(progress, fp.fighter);
        return (
          <Face key={fp.fighter} fighter={fp.fighter} testID={`lab-fighter-${fp.id}`} selected={fp.fighter === selected} wide={wide} flat={flat} size={size}
            locked={!allOpen && !progress.heroes.includes(fp.fighter)} badge={won ? labDifficulty(won).icon : null} onPick={onPick} />
        );
      })}
    </View>
  );
};

const s = StyleSheet.create({
  faceFlat: { width: '11.4%', height: 44, aspectRatio: undefined, minHeight: 44 },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  face: { width: '18.4%', flexGrow: 0, aspectRatio: 1.16, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  faceWide: { aspectRatio: 1.35 },
  faceLocked: { backgroundColor: 'transparent', borderColor: 'rgba(184, 160, 122, 0.4)', borderBottomWidth: 1.75 },
  /** Somebody you have not met: a shadow, and quieter than the ones you can pick. */
  shadow: { opacity: 0.32 },
  faceMark: { position: 'absolute', right: 1, bottom: 0 },
});
