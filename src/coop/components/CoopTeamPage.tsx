/** Who is on the team: one tap on your friends away, in a fight and in the Shop. The code to come back is here too. */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { CraftIcon, StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK, TactilePressable } from '@/components/ui';
import type { CoopPlayerView } from '@/coop/types';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export interface CoopTeamPageProps {
  open: boolean;
  onClose: () => void;
  me: CoopPlayerView | null;
  friends: readonly CoopPlayerView[];
  code: string | null;
  /** In a fight: what each has done to the foe. */
  damage?: Readonly<Record<string, number>> | null;
  /** Left out for everybody but the one who leads. */
  onRemove?: (friend: CoopPlayerView) => void;
  clockRuns?: boolean;
}

export const CoopTeamPage: React.FC<CoopTeamPageProps> = ({ open, onClose, me, friends, code, damage, onRemove, clockRuns = false }) => {
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const modal = useModalMotion(open);
  if (!modal.rendered) return null;
  const team = me ? [me, ...friends] : friends;
  const tight = team.length > 5 && height < 700;
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={onClose} accessibilityLabel="Your team" testID="coop-team-page">
      <View style={s.over} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!modal.closing) onClose(); }} accessibilityLabel="Close" />
        <Animated.View style={[s.page, PAPER_SHADOW.lg, { width: Math.min(400, width - 20) }, tight && s.pageTight, modal.panelStyle]}>
          <Text style={[s.title, { fontSize: scaleText(tight ? 19 : 22, textScale) }]} accessibilityRole="header">Your team</Text>
          <View style={[s.rows, tight && s.rowsTight]}>
            {team.map(p => {
              const mine = p === me, gone = p.caged || !p.connected;
              return (
                <View key={p.playerId} style={[s.person, tight && s.personTight]} testID={`coop-team-${p.playerId}`}>
                  <View style={gone && s.faded}><FighterAvatar character={p.fighter} size={tight ? 32 : 40} loadoutOverride={p.wardrobe ?? null} mood="idle" animate={false} lightweight paperCutout /></View>
                  <Text style={[s.name, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{mine ? 'You' : p.name}</Text>
                  {damage && !gone ? <View style={s.fact}><CraftIcon name="fist" size={16} /><Text style={[s.factText, { fontSize: scaleText(14, textScale) }]}>{Math.round(damage[p.playerId] ?? 0).toLocaleString('en-US')}</Text></View> : null}
                  {gone ? <Text style={[s.factText, s.goneText, { fontSize: scaleText(13.5, textScale) }]}>{p.caged ? 'Out' : 'No connection'}</Text>
                    : <View style={s.fact}><CraftIcon name="heart" size={16} /><Text style={[s.factText, { fontSize: scaleText(14, textScale) }]}>{p.hearts}</Text></View>}
                  {onRemove && !mine ? (
                    <TactilePressable testID={`coop-remove-${p.playerId}`} onPress={() => { if (!modal.closing) onRemove(p); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} style={s.remove}
                      accessibilityRole="button" accessibilityLabel={`Take ${p.name} off the team`}>
                      <Icon name="lorc/cross-mark" size={13} tintColor="#9A8468" noShadow />
                    </TactilePressable>
                  ) : null}
                </View>
              );
            })}
          </View>
          {code ? (
            <Text style={[s.code, { fontSize: scaleText(14, textScale) }]} testID="coop-team-code">Lost a friend? They come back with the code <Text style={s.codeWord}>{code}</Text></Text>
          ) : null}
          <StitchedButton testID="coop-team-close" variant="gold" size={tight ? 'md' : 'lg'} fullWidth label="Keep playing" onPress={() => { if (!modal.closing) onClose(); }} />
          {clockRuns && <Text style={[s.clock, { fontSize: scaleText(13.5, textScale) }]}>The clock is still running!</Text>}
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 10 },
  dark: { backgroundColor: 'rgba(38, 26, 16, 0.72)' },
  page: { padding: 16, gap: 11, borderRadius: 24, backgroundColor: '#FFF8EA', borderWidth: 2, borderBottomWidth: 5, borderColor: '#C9A877' },
  pageTight: { padding: 12, gap: 7 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  rows: { gap: 5 },
  rowsTight: { gap: 1 },
  person: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9 },
  personTight: { minHeight: 40 },
  faded: { opacity: 0.45 },
  name: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  factText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  goneText: { color: '#8A4B12' },
  remove: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#CBB28B' },
  code: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
  codeWord: { fontWeight: '900', color: INK, letterSpacing: 1.5 },
  clock: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#96250A', textAlign: 'center' },
});
