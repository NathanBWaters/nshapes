/**
 * The photo at the end of a climb. Everyone stands on the summit in their own clothes with their title under them.
 * Tap a hero to change their pose, pick a background, press the camera. Then share it or save it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { chip } from '@/audio/chip';
import { audioFlags } from '@/audio/settings';
import { sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { NB3_ENV_ASSETS, NB3_HUB_ASSETS, StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { ModeBackButton } from '@/components/ModeChrome';
import { TactilePressable } from '@/components/ui';
import { useAppActive } from '@/hooks/useAppActive';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import type { RigEmotionId } from '@/rig/types';
import { getIsAppActive } from '@/utils/appLifecycle';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ScreenFlashStorage } from '@/utils/fxSettingsStorage';
import { EASE, IMPACT_FX, MS, PHASE, SCALE, SPRING, reducedFadeMs, staySequence, stayTiming } from '@/utils/motion';
import { savePhoto, sharePhoto, takeNativePhoto, takePhoto } from '@/utils/photo';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { CrewStory } from './crewStory';

/** None of them turns the hero around: the shutter can fall at any moment. */
const POSES: readonly { emote: string; emotion: RigEmotionId }[] = [
  { emote: 'victory_boogie', emotion: 'victory_proud' },
  { emote: 'muscle_flex', emotion: 'fired_up' },
  { emote: 'cool_shades_flex', emotion: 'cool_shades' },
  { emote: 'bouncy_vibe', emotion: 'ecstatic_joy' },
  { emote: 'hero_bow', emotion: 'confident' },
  { emote: 'counter_stance', emotion: 'counter_parry' },
  { emote: 'dramatic_oops', emotion: 'silly_blep' },
];

const SCENES = [
  { id: 'summit', name: 'The summit', art: NB3_ENV_ASSETS.stageSummit, frame: '#F2C14E', veil: 'rgba(28, 20, 60, 0.12)' },
  { id: 'peaks', name: 'Crystal peaks', art: NB3_ENV_ASSETS.stagePeaks, frame: '#8FD3E8', veil: 'rgba(20, 30, 60, 0.12)' },
  { id: 'camp', name: 'Snow camp', art: NB3_HUB_ASSETS.wardrobeStageArctic, frame: '#FFFDF7', veil: 'rgba(20, 40, 70, 0.1)' },
  { id: 'market', name: 'The Shop', art: NB3_HUB_ASSETS.campAwningBackdrop, frame: '#C24E1A', veil: 'rgba(40, 24, 10, 0.16)' },
] as const;

const PNG_W = 1080, PNG_H = 1350;

function shutterSound(): void {
  if (!audioFlags.sfx || !getIsAppActive() || !chip.ensure()) return;
  const t = chip.now + 0.008;
  chip.noise({ at: t, dur: 0.028, vol: 0.4, short: true, filter: 3200, type: 'highpass', bus: 'sfx', tier: 'A', space: 'dry' });
  chip.tone({ voice: 'pulse1', freq: 1180, slideTo: 420, at: t, dur: 0.022, vol: 0.22, duty: 0.25, bus: 'sfx', tier: 'A', space: 'dry' });
  chip.noise({ at: t + 0.044, dur: 0.036, vol: 0.32, short: false, filter: 1900, sweepTo: 880, bus: 'sfx', tier: 'A', space: 'dry' });
  chip.tone({ voice: 'pulse1', freq: 1318.5, at: t + 0.15, dur: 0.16, vol: 0.18, duty: 0.25, bus: 'sfx', tier: 'B', space: 'sfxRoom' });
}

const CameraGlyph: React.FC<{ size: number }> = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 48 48">
    <Path d="M6 16 a4 4 0 0 1 4-4 h6 l3-5 h10 l3 5 h6 a4 4 0 0 1 4 4 v20 a4 4 0 0 1-4 4 H10 a4 4 0 0 1-4-4 Z" fill="#FFFDF7" stroke="#2A1D14" strokeWidth={2.6} strokeLinejoin="round" />
    <Circle cx={24} cy={26} r={9} fill="#8FD3E8" stroke="#2A1D14" strokeWidth={2.6} />
    <Circle cx={21} cy={23} r={2.6} fill="#FFFDF7" />
    <Rect x={34} y={17} width={5} height={4} rx={1.5} fill="#F2C14E" />
  </Svg>
);

/** Rows from the back to the front: one row up to three, two rows from four. */
const rowsOf = <T,>(crew: readonly T[]): T[][] => (crew.length <= 3 ? [[...crew]] : [crew.slice(0, Math.floor(crew.length / 2)), crew.slice(Math.floor(crew.length / 2))]);

export const LabGroupPhoto: React.FC<{
  visible: boolean; stories: readonly CrewStory[]; won: boolean; subtitle: string; topInset: number; bottomInset: number; onClose: () => void;
}> = ({ visible, stories, won, subtitle, topInset, bottomInset, onClose }) => {
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const appActive = useAppActive();
  const reduced = useReducedMotion();
  const modal = useModalMotion(visible);
  const [poses, setPoses] = useState<Record<string, number>>({});
  const [plays, setPlays] = useState(1);
  const [sceneId, setSceneId] = useState<string>(SCENES[0].id);
  const [photo, setPhoto] = useState<{ blob: Blob | null; url?: string; nativeUri?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const stage = useRef<View | null>(null);
  const alive = useRef(true);
  const flash = useSharedValue(0);
  const kick = useSharedValue(1);
  useEffect(() => { alive.current = true; return () => { alive.current = false; cancelAnimation(flash); cancelAnimation(kick); }; }, [flash, kick]);
  const url = photo?.url;
  useEffect(() => (Platform.OS === 'web' && url ? () => URL.revokeObjectURL(url) : undefined), [url]);
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const kickStyle = useAnimatedStyle(() => ({ transform: [{ scale: kick.value }] }));

  const scene = SCENES.find(x => x.id === sceneId) ?? SCENES[0];
  const team = stories.length > 1;
  const maxStageW = width >= 768 ? 580 : 440;
  const chromeBudget = height < 700 ? 220 : 250;
  const stageW = Math.round(Math.min(width - 28, maxStageW, Math.max(220, (height - topInset - bottomInset - chromeBudget) * 0.8)));
  const stageH = Math.round(stageW * 1.25);
  const rows = useMemo(() => rowsOf(stories), [stories]);
  const most = Math.max(...rows.map(r => r.length), 1);
  const heroSize = Math.round(Math.min(stageW * (rows.length > 1 ? 0.29 : 0.5), (stageW - 20) / most - 4));
  const poseOf = (m: CrewStory, i: number) => POSES[(poses[m.id] ?? i) % POSES.length];

  const snap = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    shutterSound();
    if (ScreenFlashStorage.get()) {
      flash.value = staySequence(
        stayTiming(reduced ? 0.28 : 0.85, { duration: reduced ? reducedFadeMs(MS.feedback) : IMPACT_FX.flashMs, easing: EASE.enter }),
        stayTiming(0, { duration: MS.feedback, easing: EASE.exitSoft }),
      );
    }
    if (!reduced) kick.value = withSequence(withTiming(SCALE.press, { duration: PHASE.uiGatherMs, easing: EASE.ui }), withSpring(1, SPRING.snappy));
    let blob: Blob | null = null;
    let nativeUri: string | null = null;
    try {
      if (Platform.OS === 'web' && stage.current) {
        blob = await takePhoto(stage.current as unknown as HTMLElement, PNG_W, PNG_H, scene.frame);
      } else if (Platform.OS !== 'web' && stage.current) {
        nativeUri = await takeNativePhoto(stage, PNG_W, PNG_H);
      }
    } catch { /* the frame on screen is still the photo */ }
    if (!alive.current) return;
    const previewUrl = blob ? URL.createObjectURL(blob) : (nativeUri ?? undefined);
    setPhoto({ blob, url: previewUrl, nativeUri: nativeUri ?? undefined });
    if (!blob && !nativeUri) setNote('Take a screenshot to keep this one');
    setBusy(false);
  };

  const words = { title: 'TrioEvo: Summit Peak', text: `${won ? `${team ? 'We' : 'I'} reached the top of Summit Peak!` : 'So close on Summit Peak!'}\n${stories.map(m => `${m.name}: ${m.title}`).join('\n')}`, fileName: `trioevo-summit-${new Date().toISOString().slice(0, 10)}.png` };
  const canShare = Boolean(photo && (photo.blob || Platform.OS !== 'web'));
  const share = async () => {
    if (!canShare || !photo || busy) return;
    setBusy(true);
    const said = await sharePhoto(photo.blob, words, photo.nativeUri).catch(() =>
      Platform.OS === 'web' ? 'That did not work. Try Save.' : 'Could not open Share Sheet. Try a screenshot.',
    );
    if (alive.current) { setNote(said); setBusy(false); }
  };
  const save = () => { if (photo?.blob) { sfx('confirm'); setNote(savePhoto(photo.blob, words)); } };
  const close = () => { sfx('back'); setPhoto(null); setNote(null); onClose(); };
  // Android Back closes the photo, never the summit screen behind it.
  useAndroidBackHandler(() => {
    if (!modal.closing) close();
    return true;
  }, visible);

  if (!modal.rendered) return null;
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={close} accessibilityLabel="Group photo">
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, s.scrim, modal.backdropStyle]} />
      <Animated.View testID="lab-group-photo" style={[s.page, { paddingTop: topInset + 8, paddingBottom: bottomInset + 12 }, modal.panelStyle]}>
        <View style={s.top}>
          <ModeBackButton onPress={close} accessibilityLabel="Back to the summit" testID="lab-photo-close" />
          <Text style={[s.hint, { fontSize: scaleText(15, textScale) }]}>{photo ? 'What a photo!' : team ? 'Tap a hero to change their pose' : 'Tap your hero to change the pose'}</Text>
        </View>

        <Animated.View style={[s.frame, kickStyle]}>
          <View ref={stage} collapsable={false} testID="lab-photo-stage" style={[s.stage, { width: stageW, height: stageH, borderColor: scene.frame }]}>
            <Image source={scene.art} style={s.art} resizeMode="cover" />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: scene.veil }]} />
            <Text style={[s.headline, { fontSize: Math.round(stageW * (team ? 0.083 : 0.088)) }]} numberOfLines={1} adjustsFontSizeToFit>{won ? (team ? 'We reached the top!' : 'I reached the top!') : 'So close!'}</Text>
            <Text style={[s.sub, { fontSize: Math.round(stageW * 0.042) }]} numberOfLines={1}>{subtitle}</Text>
            <View style={s.crew}>
              {rows.map((row, r) => (
                <View key={r} style={s.crewRow}>
                  {row.map(m => {
                    const i = stories.indexOf(m), pose = poseOf(m, i);
                    return (
                      <Pressable key={m.id} testID={`lab-photo-hero-${i}`} disabled={!!photo} accessibilityRole="button" accessibilityLabel={`Change the pose of ${m.name}`} style={s.slot}
                        onPress={() => { sfx('click'); setPoses(p => ({ ...p, [m.id]: (p[m.id] ?? i) + 1 })); setPlays(n => n + 1); }}>
                        <FighterAvatar character={m.hero} size={heroSize} loadoutOverride={m.wardrobe} mood={won ? 'victory' : 'idle'} emote={getEmoteById(pose.emote)} emotePlayId={plays} emotion={pose.emotion} animate={appActive && !reduced && !modal.closing} paperCutout />
                        <View style={[s.plate, most > 3 && s.plateTight, { borderBottomColor: m.color }]}>
                          <Text style={[s.plateTitle, { fontSize: Math.round(stageW * (most > 2 && rows.length > 1 ? 0.032 : rows.length > 1 ? 0.037 : team ? 0.041 : 0.058)) }]} numberOfLines={most > 2 ? 2 : 1}>{m.title}</Text>
                          <Text style={[s.plateName, { fontSize: Math.round(stageW * (rows.length > 1 ? 0.032 : team ? 0.036 : 0.042)) }]} numberOfLines={1}>{team ? m.name : m.line}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
            {process.env.EXPO_PUBLIC_DISTRIBUTION !== 'crazygames' && (
              <Text style={[s.site, { fontSize: Math.round(stageW * 0.036) }]}>trioevo.com</Text>
            )}
          </View>
          {/* What you see after the flash is the picture itself. */}
          {url && <Image testID="lab-photo-picture" source={{ uri: url }} style={[s.art, s.picture]} resizeMode="contain" accessibilityLabel="Your photo" />}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.flash, flashStyle]} />
        </Animated.View>

        {photo ? (
          <View style={s.after}>
            {note && <Text testID="lab-photo-note" style={[s.hint, s.noteText, { fontSize: scaleText(14, textScale) }]}>{note}</Text>}
            <View style={s.buttons}>
              <StitchedButton testID="lab-photo-again" variant="cream" size="lg" label="Again" onPress={() => { sfx('back'); setPhoto(null); setNote(null); }} />
              {photo.blob && <StitchedButton testID="lab-photo-save" variant="cream" size="lg" label="Save" onPress={save} />}
              {canShare && <StitchedButton testID="lab-photo-share" variant="gold" size="lg" label={Platform.OS === 'web' ? 'Share' : 'Share / Save'} disabled={busy} onPress={() => { void share(); }} />}
            </View>
          </View>
        ) : (
          <View style={s.after}>
            <View style={s.scenes}>
              {SCENES.map(x => (
                <TactilePressable key={x.id} testID={`lab-photo-scene-${x.id}`} onPress={() => { sfx('click'); setSceneId(x.id); }} style={[s.scene, x.id === sceneId && s.sceneOn]}
                  accessibilityRole="button" accessibilityLabel={`Background: ${x.name}`} accessibilityState={{ selected: x.id === sceneId }}>
                  <Image source={x.art} style={s.art} resizeMode="cover" />
                </TactilePressable>
              ))}
            </View>
            <TactilePressable testID="lab-photo-snap" onPress={() => { void snap(); }} disabled={busy} style={s.shutter} accessibilityRole="button" accessibilityLabel="Take the photo"><CameraGlyph size={44} /></TactilePressable>
          </View>
        )}
      </Animated.View>
    </MotionModal>
  );
};

const s = StyleSheet.create({
  scrim: { backgroundColor: '#1B1630' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14 },
  top: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  hint: { flex: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  frame: { borderRadius: 20 },
  stage: { borderRadius: 18, borderWidth: 7, overflow: 'hidden', alignItems: 'center', backgroundColor: '#3A2F5C' },
  picture: { borderRadius: 20 },
  art: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  headline: { marginTop: '6%', fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textAlign: 'center', paddingHorizontal: 10, textShadowColor: 'rgba(38, 20, 60, 0.95)', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 3 },
  sub: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textShadowColor: 'rgba(38, 20, 60, 0.95)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  crew: { flex: 1, alignSelf: 'stretch', justifyContent: 'flex-end', gap: 4, paddingBottom: 2 },
  crewRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 4, paddingHorizontal: 5 },
  slot: { flexShrink: 1, flexBasis: 'auto', minWidth: 0, alignItems: 'center' },
  plate: { maxWidth: '100%', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10, borderBottomWidth: 4, backgroundColor: '#FFFDF7' },
  plateTight: { paddingHorizontal: 4 },
  plateTitle: { textAlign: 'center', fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#2A1D14' },
  plateName: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#5C4A3A' },
  site: { paddingVertical: 5, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textShadowColor: 'rgba(38, 20, 60, 0.95)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  flash: { borderRadius: 20, backgroundColor: '#FFFFFF' },
  after: { alignItems: 'center', gap: 12, minHeight: 142, justifyContent: 'center' },
  noteText: { flex: 0, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10 },
  scenes: { flexDirection: 'row', gap: 10 },
  scene: { width: 58, height: 46, borderRadius: 12, overflow: 'hidden', opacity: 0.62 },
  sceneOn: { opacity: 1, transform: [{ scale: 1.14 }] },
  shutter: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E0483E', borderWidth: 5, borderColor: '#FFFDF7' },
});
