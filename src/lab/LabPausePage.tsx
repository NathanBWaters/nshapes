/**
 * A break. Alone the clock stands still, and the page covers the whole screen, so nothing of the board is to be seen.
 * With friends nothing can stop the clock: the same page is the menu, and it says so.
 * One gold button, back to the game. Sound, speed, settings and the rule are here, and so is the way out.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { isAudioEffectivelyMuted, isSdkAudioMuted, subscribeAudioMuteState, toggleQuickMute } from '@/audio';
import { MotionModal } from '@/components/MotionModal';
import { CraftIcon, StitchedButton, type CraftIconName } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK, TactilePressable } from '@/components/ui';
import type { AttributeName, CharacterName } from '@/types';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { FastChainsStorage, useFastChains } from '@/utils/fxSettingsStorage';
import { triggerHaptic } from '@/utils/haptics';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabClimbRidge } from './LabClimbTrail';
import { LabPlaceArt } from './LabPlace';
import { LabRuleTable } from './LabSetCheck';
import { SET_RULE } from './setCheck';

export interface LabPausePageProps {
  open: boolean;
  onClose: () => void;
  onSettings: () => void;
  onLeave: () => void;
  floor: number;
  hero: CharacterName;
  /** The traits that count right now, for the rule. */
  traits: readonly AttributeName[];
  /** With friends the clock is everybody's and runs on. */
  clockRuns: boolean;
  topInset: number;
  bottomInset: number;
}

const useSound = () => {
  const read = () => ({ muted: isAudioEffectivelyMuted?.() ?? false, locked: isSdkAudioMuted?.() ?? false });
  const [sound, setSound] = useState(read);
  useEffect(() => subscribeAudioMuteState?.(() => setSound(read())), []);
  return { ...sound, toggle: () => { toggleQuickMute(); setSound(read()); } };
};

const Tile: React.FC<{ testID: string; icon?: CraftIconName; mark?: string; word: string; now?: string; off?: boolean; disabled?: boolean; onPress: () => void; label: string }> = ({ testID, icon, mark, word, now, off = false, disabled = false, onPress, label }) => {
  const textScale = useTextScale();
  return (
    <TactilePressable testID={testID} onPress={() => { triggerHaptic('light'); onPress(); }} disabled={disabled} translateY={BTN_PRESS.smallTranslateY} style={[s.tile, off && s.tileOff]} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[s.tileArt, off && s.faded]}>{icon ? <CraftIcon name={icon} size={28} /> : <Text style={[s.mark, { fontSize: scaleText(21, textScale) }]}>{mark}</Text>}</View>
      <Text style={[s.tileWord, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{word}{now ? <Text style={s.now}> {now}</Text> : null}</Text>
    </TactilePressable>
  );
};

export const LabPausePage: React.FC<LabPausePageProps> = ({ open, onClose, onSettings, onLeave, floor, hero, traits, clockRuns, topInset, bottomInset }) => {
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const modal = useModalMotion(open);
  const sound = useSound();
  const fast = useFastChains();
  const [rule, setRule] = useState(false);
  if (!open && rule) setRule(false);
  if (!modal.rendered) return null;

  const room = height - topInset - bottomInset;
  const across = width > height && room < 560, short = room < 640, roomy = room >= 740 && width >= 700;
  const pageW = Math.min(across ? 680 : roomy ? 480 : 400, width - 20);
  const title = clockRuns ? 'Menu' : 'Paused';
  const where = <LabClimbRidge floor={floor} fighter={hero} height={across ? 150 : short ? 104 : roomy ? 176 : 138} />;
  const go = <StitchedButton testID="lab-pause-go" variant="gold" size={short ? 'md' : 'lg'} fullWidth label="Keep playing" onPress={() => { if (!modal.closing) onClose(); }} />;
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={rule ? () => setRule(false) : onClose} accessibilityLabel={title} testID="lab-pause-page">
      <View style={[s.over, { paddingTop: topInset + 8, paddingBottom: bottomInset + 8 }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.ground, modal.backdropStyle]}><LabPlaceArt place="camp" /></Animated.View>
        <Animated.View style={[s.page, PAPER_SHADOW.lg, { width: pageW }, short && s.pageShort, roomy && s.pageRoomy, modal.panelStyle]}>
          {rule ? (
            <>
              <Text style={[s.title, { fontSize: scaleText(short ? 19 : 22, textScale) }]} accessibilityRole="header">{SET_RULE}</Text>
              <LabRuleTable testID="lab-rule-card" traits={traits} narrow={width < 380} big={!short && width >= 380} />
              <StitchedButton testID="lab-rule-back" variant="cream" size="md" fullWidth label="Back" onPress={() => setRule(false)} />
            </>
          ) : (
            <>
              <Text style={[s.title, { fontSize: scaleText(short ? 24 : roomy ? 35 : 29, textScale) }]} accessibilityRole="header">{title}</Text>
              <View style={across ? s.across : s.down}>
                <View style={[across && s.half, s.down]}>
                  {where}
                  {across && go}
                  {clockRuns && <Text style={[s.clock, { fontSize: scaleText(13.5, textScale) }]}>The clock is still running!</Text>}
                </View>
                <View style={[across && s.half, s.down]}>
                  {!across && go}
                  <View style={s.tiles}>
                    <Tile testID="lab-quick-mute" icon="speaker" word="Sound" now={sound.muted ? 'off' : 'on'} off={sound.muted} disabled={sound.locked} onPress={sound.toggle} label={sound.locked ? 'The site has turned the sound off' : sound.muted ? 'Sound is off. Turn it on' : 'Sound is on. Turn it off'} />
                    <Tile testID="lab-speed-toggle" mark={fast ? '2×' : '1×'} word="Speed" onPress={() => FastChainsStorage.set(!fast)} label={fast ? 'Matches play at double speed. Tap for normal' : 'Matches play at normal speed. Tap for double'} />
                    <Tile testID="lab-pause-settings" icon="gear" word="Settings" onPress={() => { if (!modal.closing) onSettings(); }} label="Settings" />
                  </View>
                  <StitchedButton testID="lab-rule-btn" variant="cream" size="md" fullWidth label="What is a Match?" onPress={() => { if (!modal.closing) setRule(true); }} />
                  <StitchedButton testID="lab-fight-exit" variant="cream" size="md" fullWidth label={clockRuns ? 'Leave' : 'Main menu'} onPress={() => { if (!modal.closing) onLeave(); }} />
                  {!clockRuns && <Text style={[s.saved, { fontSize: scaleText(13, textScale) }]}>Your climb is saved.</Text>}
                </View>
              </View>
            </>
          )}
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ground: { backgroundColor: '#DCEBF2' },
  page: { padding: 18, gap: 12, borderRadius: 24, backgroundColor: '#FFF8EA', borderWidth: 2, borderBottomWidth: 5, borderColor: '#C9A877' },
  pageShort: { padding: 13, gap: 8 },
  pageRoomy: { padding: 26, gap: 16 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  across: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  half: { flex: 1, minWidth: 0 },
  down: { gap: 10 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, height: 66, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 15, backgroundColor: '#FFFDF7', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  tileOff: { backgroundColor: '#EFE6D6' },
  tileArt: { height: 30, alignItems: 'center', justifyContent: 'center' },
  faded: { opacity: 0.4 },
  mark: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#1D5455' },
  tileWord: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  now: { color: '#7A6650' },
  clock: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#96250A', textAlign: 'center' },
  saved: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
});
