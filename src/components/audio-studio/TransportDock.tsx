/** Pinned top Transport, Live Meter, Monitor Mode, A/B Factory Compare, and Quick Reference Dock. */
import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { TactilePressable } from '@/adventure/components/ui';
import { band, unlockAudio } from '@/audio';
import type { ChipDiagnostics, MonitorMode } from '@/audio/chip';
import { AudioConfigStore, SONG_CATALOG, SONG_IDS, type AudioConfigSnapshot } from '@/audio/config';
import type { SongId } from '@/audio/types';
import Icon from '@/components/Icon';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS } from '@/utils/motion';
import { STUDIO_COLORS, STUDIO_WORLDS, StudioChip, studioSt, toDb } from './AudioControls';

export { STUDIO_WORLDS };

const METER_TRACK_W = 84;
const METER_PEAK_W = 3;
const MONITOR_MODES: readonly [MonitorMode, string][] = [
  ['flat', 'Flat Stereo'], ['phone', 'Phone 300–5kHz Mono'], ['lowVol', 'Low Vol -12 dB'],
];
const REF_TRIGGERS: readonly { label: string; accent?: 'yellow' | 'teal' | 'red'; run: () => void }[] = [
  { label: 'Tap', run: () => band.payout({ combo: 1, tier: 0 }) },
  { label: 'Slam', run: () => band.payout({ combo: 4, tier: 2 }) },
  { label: 'MEGA', accent: 'yellow', run: () => band.payout({ combo: 8, tier: 3, rainbow: true }) },
  { label: 'Parry', accent: 'teal', run: () => band.cue('perfectParry') },
  { label: 'Hurt', accent: 'red', run: () => band.cue('hurt') },
];

const meterRatio = (lin: number): number =>
  lin <= 1e-5 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(lin) + 48) / 48));

export interface TransportDockProps {
  running: boolean; arrangement: string; monitorMode: MonitorMode;
  diag: ChipDiagnostics; snap: AudioConfigSnapshot;
  onToggleRun: () => void; onSelectSong?: (songId: SongId) => void;
  onSelectWorld: (world: string) => void; onSelectMonitor: (mode: MonitorMode) => void; onClose?: () => void;
}

export const TransportDock: React.FC<TransportDockProps> = ({
  running, arrangement, monitorMode, diag, snap,
  onToggleRun, onSelectSong, onSelectWorld, onSelectMonitor, onClose,
}) => {
  const reducedMotion = useReducedMotion();
  const rmsRatio = meterRatio(diag.rms);
  const peakRatio = meterRatio(diag.peak);
  const voiceRatio = Math.max(0, Math.min(1, diag.activeVoices / Math.max(1, diag.maxVoices)));
  const activeSong = snap.draft.soundtrack.activeSong;
  const { openFxFeedbackDeck } = useItemFeedback();

  const rmsSV = useSharedValue(rmsRatio);
  const peakSV = useSharedValue(peakRatio);
  const voiceSV = useSharedValue(voiceRatio);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(rmsSV); cancelAnimation(peakSV); cancelAnimation(voiceSV);
      rmsSV.value = rmsRatio;
      peakSV.value = peakRatio;
      voiceSV.value = voiceRatio;
    } else {
      rmsSV.value = withTiming(rmsRatio, { duration: MS.feedback, easing: EASE.ui });
      peakSV.value = withTiming(peakRatio, { duration: MS.feedback, easing: EASE.ui });
      voiceSV.value = withTiming(voiceRatio, { duration: MS.feedback, easing: EASE.ui });
    }
  }, [rmsRatio, peakRatio, voiceRatio, reducedMotion, rmsSV, peakSV, voiceSV]);

  useEffect(() => () => {
    cancelAnimation(rmsSV); cancelAnimation(peakSV); cancelAnimation(voiceSV);
  }, [rmsSV, peakSV, voiceSV]);

  const rmsStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, rmsSV.value) }] }));
  const peakStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, Math.min(METER_TRACK_W - METER_PEAK_W - 3, peakSV.value * (METER_TRACK_W - METER_PEAK_W - 3))) }],
  }));
  const voiceStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, voiceSV.value) }] }));

  const handleSelectSong = (id: SongId) => {
    if (typeof unlockAudio === 'function') unlockAudio();
    if (onSelectSong) onSelectSong(id);
    else AudioConfigStore.setActiveSong(id);
  };

  return (
    <View style={st.dock} testID="studio-transport-dock">
      <View style={studioSt.itemTop}>
        <View style={st.brandRow}>
          <View style={st.brandIcon}><Icon name="delapouite/sound-on" size={18} color={STUDIO_COLORS.ink} noShadow /></View>
          <View style={{ minWidth: 0, flexShrink: 1 }}>
            <Text style={st.title} numberOfLines={1}>AUDIO STUDIO &amp; MIXER</Text>
            <Text style={st.sub} numberOfLines={1}>
              {snap.comparingFactory
                ? 'A/B: HEARING FACTORY DEFAULTS'
                : snap.modifiedSections.length > 0
                  ? `${snap.modifiedSections.length} section${snap.modifiedSections.length === 1 ? '' : 's'} customized${snap.isDirty ? ' · unsaved' : ' · saved'}`
                  : 'Factory defaults active'}
            </Text>
          </View>
        </View>
        <View style={studioSt.wrap}>
          <TactilePressable testID="studio-start" onPress={onToggleRun} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="button" accessibilityLabel={running ? 'Stop Music' : 'Start Music'} style={[st.playBtn, running ? st.playBtnStop : st.playBtnGo]}>
            <Text style={[st.playBtnText, running && st.whiteText]}>{running ? 'STOP' : 'PLAY'}</Text>
          </TactilePressable>
          <TactilePressable testID="studio-ab-compare" onPress={() => AudioConfigStore.setComparingFactory(!snap.comparingFactory)}
            pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="button" accessibilityState={{ selected: snap.comparingFactory }} style={[st.ctrlBtn, snap.comparingFactory && st.abBtnActive]}>
            <Text style={[st.ctrlBtnText, snap.comparingFactory && st.whiteText]}>{snap.comparingFactory ? 'A/B: FACTORY' : 'A/B: CUSTOM'}</Text>
          </TactilePressable>
          <TactilePressable testID="studio-quick-save" onPress={() => AudioConfigStore.save()}
            pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="button" accessibilityLabel="Save Audio Configuration" style={[st.ctrlBtn, st.saveBtn, snap.isDirty && st.saveBtnDirty]}>
            <Text style={[st.ctrlBtnText, st.saveBtnText, snap.isDirty && st.whiteText]}>{snap.isDirty ? 'SAVE*' : 'SAVED'}</Text>
          </TactilePressable>
          {onClose ? (
            <TactilePressable testID="studio-close" onPress={onClose} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
              style={st.closeBtn} accessibilityRole="button" accessibilityLabel="Close Audio Studio">
              <Icon name="lorc/cross-mark" size={14} color={STUDIO_COLORS.white} noShadow />
            </TactilePressable>
          ) : null}
        </View>
      </View>

      <View style={st.telemetryRow}>
        <View style={st.meterBlock}>
          <View style={st.meterBarWrap}>
            <Text style={st.stripLabel}>LVL</Text>
            <View style={st.meterTrack}>
              <Animated.View style={[st.meterRms, rmsStyle]} />
              <Animated.View style={[st.meterPeak, diag.peak >= 0.92 && st.meterPeakHot, peakStyle]} />
            </View>
            <Text style={st.meterReadout} testID="studio-diagnostics">
              {`${toDb(diag.rms)} / ${toDb(diag.peak)} dB · V ${diag.activeVoices}/${diag.maxVoices}${diag.stolenVoices > 0 ? ` (st ${diag.stolenVoices})` : ''}`}
            </Text>
          </View>
          <View style={st.tierRow}>
            {(['S', 'A', 'B', 'C'] as const).map((tier) => {
              const t = diag.tiers[tier];
              return (
                <View key={tier} style={[st.tierPill, t.recent && st.tierPillHot]}>
                  <View style={[st.tierDot, t.recent && st.tierDotHot]} />
                  <Text style={[st.tierText, t.recent && st.whiteText]}>{tier}:{t.count}</Text>
                </View>
              );
            })}
            <View style={st.voiceMiniTrack}><Animated.View style={[st.voiceMiniFill, voiceStyle]} /></View>
          </View>
        </View>
        <View style={studioSt.btnCluster}>
          {REF_TRIGGERS.map((r) => (
            <StudioChip key={r.label} label={r.label} small accent={r.accent} onPress={() => { unlockAudio(); r.run(); }} />
          ))}
          <StudioChip testID="studio-open-sfx-grader" label="Grade SFX →" small accent="yellow" active onPress={() => openFxFeedbackDeck('weapon_sfx')} />
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.quickStrip} testID="studio-song-strip">
        <Text style={st.stripLabel}>SOUNDTRACK:</Text>
        {SONG_IDS.map((id) => {
          const meta = SONG_CATALOG[id];
          const active = activeSong === id;
          return (
            <TactilePressable key={id} testID={`studio-song-${id}`} onPress={() => handleSelectSong(id)}
              pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
              accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`${meta.title}, ${meta.bpm} BPM`} style={[st.songChip, active && st.songChipActive]}>
              <View style={[st.songDot, { backgroundColor: meta.accentHex }]} />
              <Text style={[st.songChipTitle, active && st.whiteText]} numberOfLines={1}>{meta.title}</Text>
              <Text style={[st.songChipBpm, active && st.songChipBpmActive]} numberOfLines={1}>{meta.bpm} BPM</Text>
            </TactilePressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.quickStrip}>
        <Text style={st.stripLabel}>WORLD:</Text>
        {STUDIO_WORLDS.map((w) => <StudioChip key={w} testID={`studio-world-${w}`} label={w} small active={arrangement === w} onPress={() => onSelectWorld(w)} />)}
        <View style={st.stripDivider} />
        <Text style={st.stripLabel}>MON:</Text>
        {MONITOR_MODES.map(([mode, label]) => <StudioChip key={mode} testID={`studio-monitor-${mode}`} label={label} small accent="teal" active={monitorMode === mode} onPress={() => onSelectMonitor(mode)} />)}
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  dock: { backgroundColor: STUDIO_COLORS.ivory, borderBottomWidth: 2, borderBottomColor: STUDIO_COLORS.ink, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, gap: 8 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 160 },
  brandIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: STUDIO_COLORS.yellow, borderWidth: 2, borderColor: STUDIO_COLORS.ink, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', letterSpacing: 0.8, color: STUDIO_COLORS.ink },
  sub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '600', color: STUDIO_COLORS.muted },
  playBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 2, borderBottomWidth: 3, borderColor: STUDIO_COLORS.ink },
  playBtnGo: { backgroundColor: STUDIO_COLORS.yellow },
  playBtnStop: { backgroundColor: STUDIO_COLORS.red },
  playBtnText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: STUDIO_COLORS.ink },
  ctrlBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white },
  ctrlBtnText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  abBtnActive: { backgroundColor: STUDIO_COLORS.orange },
  saveBtn: { paddingHorizontal: 10, backgroundColor: STUDIO_COLORS.paper },
  saveBtnDirty: { backgroundColor: STUDIO_COLORS.teal },
  saveBtnText: { fontWeight: '900' },
  whiteText: { color: STUDIO_COLORS.white },
  closeBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: STUDIO_COLORS.ink, alignItems: 'center', justifyContent: 'center' },
  telemetryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, backgroundColor: STUDIO_COLORS.paper, borderRadius: 8, borderWidth: 1.5, borderColor: STUDIO_COLORS.borderSoft, paddingHorizontal: 8, paddingVertical: 6 },
  meterBlock: { flex: 1, minWidth: 220, gap: 4 },
  meterBarWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meterTrack: { width: METER_TRACK_W, height: 10, borderRadius: 5, backgroundColor: STUDIO_COLORS.white, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, overflow: 'hidden', position: 'relative' },
  meterRms: { width: '100%', height: '100%', backgroundColor: STUDIO_COLORS.tealLight, transformOrigin: 'left center' },
  meterPeak: { position: 'absolute', left: 0, top: 0, bottom: 0, width: METER_PEAK_W, backgroundColor: STUDIO_COLORS.ink },
  meterPeakHot: { backgroundColor: STUDIO_COLORS.red },
  meterReadout: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], fontSize: 10.5, fontWeight: '700', color: STUDIO_COLORS.ink, flexShrink: 1 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  tierPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4, backgroundColor: STUDIO_COLORS.white, borderWidth: 1, borderColor: STUDIO_COLORS.borderSoft },
  tierPillHot: { backgroundColor: STUDIO_COLORS.ink, borderColor: STUDIO_COLORS.ink },
  tierDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: STUDIO_COLORS.borderSoft },
  tierDotHot: { backgroundColor: STUDIO_COLORS.yellow },
  tierText: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], fontSize: 9.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  voiceMiniTrack: { width: 44, height: 6, borderRadius: 3, backgroundColor: STUDIO_COLORS.white, borderWidth: 1, borderColor: STUDIO_COLORS.borderSoft, overflow: 'hidden' },
  voiceMiniFill: { width: '100%', height: '100%', backgroundColor: STUDIO_COLORS.orange, transformOrigin: 'left center' },
  quickStrip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 1 },
  stripLabel: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: STUDIO_COLORS.muted, marginRight: 2 },
  stripDivider: { width: 1.5, height: 18, backgroundColor: STUDIO_COLORS.borderSoft, marginHorizontal: 4 },
  songChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 2, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white },
  songChipActive: { backgroundColor: STUDIO_COLORS.ink },
  songDot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: 'rgba(18, 18, 18, 0.35)' },
  songChipTitle: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: STUDIO_COLORS.ink },
  songChipBpm: { flexShrink: 1, fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], fontSize: 9.5, fontWeight: '700', color: STUDIO_COLORS.muted },
  songChipBpmActive: { color: STUDIO_COLORS.yellow },
});
