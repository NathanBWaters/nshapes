/**
 * Pinned top Transport, Live Meter, Monitor Mode, A/B Factory Compare, and Quick Reference Dock.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { band, unlockAudio } from '@/audio';
import type { ChipDiagnostics, MonitorMode } from '@/audio/chip';
import {
  AudioConfigStore,
  SONG_CATALOG,
  SONG_IDS,
  type AudioConfigSnapshot,
} from '@/audio/config';
import type { SongId } from '@/audio/types';
import Icon from '@/components/Icon';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { STUDIO_COLORS, StudioChip } from './AudioControls';

export const STUDIO_WORLDS = [
  'title', 'story', 'map', 'camp', 'meadow', 'woods', 'canyon', 'peaks', 'summit', 'boss',
] as const;

const MONITOR_MODES: readonly [MonitorMode, string][] = [
  ['flat', 'Flat Stereo'],
  ['phone', 'Phone 300–5kHz Mono'],
  ['lowVol', 'Low Vol -12 dB'],
];

const toDb = (lin: number): string => (lin <= 1e-6 ? '-inf' : (20 * Math.log10(lin)).toFixed(1));
const meterPct = (lin: number): number => {
  if (lin <= 1e-5) return 0;
  const db = 20 * Math.log10(lin);
  return Math.max(0, Math.min(100, Math.round(((db + 48) / 48) * 100)));
};

export interface TransportDockProps {
  running: boolean;
  arrangement: string;
  monitorMode: MonitorMode;
  diag: ChipDiagnostics;
  snap: AudioConfigSnapshot;
  onToggleRun: () => void;
  onSelectSong?: (songId: SongId) => void;
  onSelectWorld: (world: string) => void;
  onSelectMonitor: (mode: MonitorMode) => void;
  onClose?: () => void;
}

export const TransportDock: React.FC<TransportDockProps> = ({
  running,
  arrangement,
  monitorMode,
  diag,
  snap,
  onToggleRun,
  onSelectSong,
  onSelectWorld,
  onSelectMonitor,
  onClose,
}) => {
  const rmsPct = meterPct(diag.rms);
  const peakPct = meterPct(diag.peak);
  const voicePct = Math.min(100, Math.round((diag.activeVoices / Math.max(1, diag.maxVoices)) * 100));
  const hotPeak = diag.peak >= 0.92;
  const activeSong = snap.draft.soundtrack.activeSong;
  const { openFxFeedbackDeck } = useItemFeedback();

  const handleSelectSong = (id: SongId) => {
    if (typeof unlockAudio === 'function') unlockAudio();
    if (onSelectSong) {
      onSelectSong(id);
    } else {
      AudioConfigStore.setActiveSong(id);
    }
  };

  return (
    <View style={st.dock} testID="studio-transport-dock">
      {/* Row 1: Title, Transport Play/Stop, A/B Compare, Save, Close */}
      <View style={st.topRow}>
        <View style={st.brandRow}>
          <View style={st.brandIcon}>
            <Icon name="delapouite/sound-on" size={18} color={STUDIO_COLORS.ink} noShadow />
          </View>
          <View style={{ minWidth: 0, flexShrink: 1 }}>
            <Text style={st.title} numberOfLines={1}>
              AUDIO STUDIO &amp; MIXER
            </Text>
            <Text style={st.sub} numberOfLines={1}>
              {snap.comparingFactory
                ? 'A/B: HEARING FACTORY DEFAULTS'
                : snap.modifiedSections.length > 0
                  ? `${snap.modifiedSections.length} section${snap.modifiedSections.length === 1 ? '' : 's'} customized${snap.isDirty ? ' · unsaved' : ' · saved'}`
                  : 'Factory defaults active'}
            </Text>
          </View>
        </View>

        <View style={st.actionRow}>
          <TouchableOpacity
            testID="studio-start"
            onPress={onToggleRun}
            style={[st.playBtn, running ? st.playBtnStop : st.playBtnGo]}
            accessibilityRole="button"
            accessibilityLabel={running ? 'Stop Music' : 'Start Music'}
          >
            <Text style={[st.playBtnText, running && st.playBtnTextStop]}>
              {running ? 'STOP' : 'PLAY'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="studio-ab-compare"
            onPress={() => AudioConfigStore.setComparingFactory(!snap.comparingFactory)}
            style={[st.abBtn, snap.comparingFactory && st.abBtnActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: snap.comparingFactory }}
          >
            <Text style={[st.abText, snap.comparingFactory && st.abTextActive]}>
              {snap.comparingFactory ? 'A/B: FACTORY' : 'A/B: CUSTOM'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="studio-quick-save"
            onPress={() => AudioConfigStore.save()}
            style={[st.saveBtn, snap.isDirty && st.saveBtnDirty]}
            accessibilityRole="button"
            accessibilityLabel="Save Audio Configuration"
          >
            <Text style={[st.saveBtnText, snap.isDirty && st.saveBtnTextDirty]}>
              {snap.isDirty ? 'SAVE*' : 'SAVED'}
            </Text>
          </TouchableOpacity>

          {onClose ? (
            <TouchableOpacity
              testID="studio-close"
              onPress={onClose}
              style={st.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close Audio Studio"
            >
              <Icon name="lorc/cross-mark" size={14} color={STUDIO_COLORS.white} noShadow />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Row 2: Live Meters + Voice Polyphony + Tier LEDs + Reference Triggers */}
      <View style={st.telemetryRow}>
        <View style={st.meterBlock}>
          <View style={st.meterBarWrap}>
            <Text style={st.meterLabel}>LVL</Text>
            <View style={st.meterTrack}>
              <View style={[st.meterRms, { width: `${rmsPct}%` }]} />
              <View style={[st.meterPeak, { left: `${peakPct}%` }, hotPeak && st.meterPeakHot]} />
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
                  <Text style={[st.tierText, t.recent && st.tierTextHot]}>
                    {tier}:{t.count}
                  </Text>
                </View>
              );
            })}
            <View style={st.voiceMiniTrack}>
              <View style={[st.voiceMiniFill, { width: `${voicePct}%` }]} />
            </View>
          </View>
        </View>

        <View style={st.refRow}>
          <StudioChip
            label="Tap"
            small
            onPress={() => {
              unlockAudio();
              band.payout({ combo: 1, tier: 0 });
            }}
          />
          <StudioChip
            label="Slam"
            small
            onPress={() => {
              unlockAudio();
              band.payout({ combo: 4, tier: 2 });
            }}
          />
          <StudioChip
            label="MEGA"
            small
            accent="yellow"
            onPress={() => {
              unlockAudio();
              band.payout({ combo: 8, tier: 3, rainbow: true });
            }}
          />
          <StudioChip
            label="Parry"
            small
            accent="teal"
            onPress={() => {
              unlockAudio();
              band.cue('perfectParry');
            }}
          />
          <StudioChip
            label="Hurt"
            small
            accent="red"
            onPress={() => {
              unlockAudio();
              band.cue('hurt');
            }}
          />
          <StudioChip
            testID="studio-open-sfx-grader"
            label="Grade SFX →"
            small
            accent="yellow"
            active
            onPress={() => openFxFeedbackDeck('weapon_sfx')}
          />
        </View>
      </View>

      {/* Row 3: Soundtrack Horizontal Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={st.quickStrip}
        testID="studio-song-strip"
      >
        <Text style={st.stripLabel}>SOUNDTRACK:</Text>
        {SONG_IDS.map((id) => {
          const meta = SONG_CATALOG[id];
          const active = activeSong === id;
          return (
            <TouchableOpacity
              key={id}
              testID={`studio-song-${id}`}
              onPress={() => handleSelectSong(id)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${meta.title}, ${meta.bpm} BPM`}
              style={[st.songChip, active && st.songChipActive]}
            >
              <View style={[st.songDot, { backgroundColor: meta.accentHex }]} />
              <Text style={[st.songChipTitle, active && st.songChipTitleActive]} numberOfLines={1}>
                {meta.title}
              </Text>
              <Text style={[st.songChipBpm, active && st.songChipBpmActive]} numberOfLines={1}>
                {meta.bpm} BPM
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Row 4: Quick World Switcher + Monitor Mode */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.quickStrip}>
        <Text style={st.stripLabel}>WORLD:</Text>
        {STUDIO_WORLDS.map((w) => (
          <StudioChip
            key={w}
            testID={`studio-world-${w}`}
            label={w}
            small
            active={arrangement === w}
            onPress={() => onSelectWorld(w)}
          />
        ))}
        <View style={st.stripDivider} />
        <Text style={st.stripLabel}>MON:</Text>
        {MONITOR_MODES.map(([mode, label]) => (
          <StudioChip
            key={mode}
            testID={`studio-monitor-${mode}`}
            label={label}
            small
            accent="teal"
            active={monitorMode === mode}
            onPress={() => onSelectMonitor(mode)}
          />
        ))}
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  dock: {
    backgroundColor: STUDIO_COLORS.ivory,
    borderBottomWidth: 2,
    borderBottomColor: STUDIO_COLORS.ink,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 160,
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: STUDIO_COLORS.yellow,
    borderWidth: 2,
    borderColor: STUDIO_COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: STUDIO_COLORS.ink,
  },
  sub: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    color: STUDIO_COLORS.muted,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  playBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
  },
  playBtnGo: { backgroundColor: STUDIO_COLORS.yellow },
  playBtnStop: { backgroundColor: STUDIO_COLORS.red },
  playBtnText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  playBtnTextStop: { color: STUDIO_COLORS.white },
  abBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
  },
  abBtnActive: { backgroundColor: STUDIO_COLORS.orange },
  abText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: STUDIO_COLORS.ink,
  },
  abTextActive: { color: STUDIO_COLORS.white },
  saveBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.paper,
  },
  saveBtnDirty: { backgroundColor: STUDIO_COLORS.teal },
  saveBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  saveBtnTextDirty: { color: STUDIO_COLORS.white },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: STUDIO_COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  telemetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: STUDIO_COLORS.paper,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.borderSoft,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  meterBlock: { flex: 1, minWidth: 220, gap: 4 },
  meterBarWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meterLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: STUDIO_COLORS.muted,
  },
  meterTrack: {
    width: 84,
    height: 10,
    borderRadius: 5,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    overflow: 'hidden',
    position: 'relative',
  },
  meterRms: { height: '100%', backgroundColor: STUDIO_COLORS.tealLight },
  meterPeak: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: STUDIO_COLORS.ink,
  },
  meterPeakHot: { backgroundColor: STUDIO_COLORS.red },
  meterReadout: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 10.5,
    fontWeight: '700',
    color: STUDIO_COLORS.ink,
    flexShrink: 1,
  },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  tierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
  },
  tierPillHot: { backgroundColor: STUDIO_COLORS.ink, borderColor: STUDIO_COLORS.ink },
  tierDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: STUDIO_COLORS.borderSoft },
  tierDotHot: { backgroundColor: STUDIO_COLORS.yellow },
  tierText: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 9.5,
    fontWeight: '800',
    color: STUDIO_COLORS.ink,
  },
  tierTextHot: { color: STUDIO_COLORS.white },
  voiceMiniTrack: {
    width: 44,
    height: 6,
    borderRadius: 3,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
    overflow: 'hidden',
  },
  voiceMiniFill: { height: '100%', backgroundColor: STUDIO_COLORS.orange },
  refRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  quickStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 1,
  },
  stripLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: STUDIO_COLORS.muted,
    marginRight: 2,
  },
  stripDivider: {
    width: 1.5,
    height: 18,
    backgroundColor: STUDIO_COLORS.borderSoft,
    marginHorizontal: 4,
  },
  songChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
  },
  songChipActive: {
    backgroundColor: STUDIO_COLORS.ink,
    borderColor: STUDIO_COLORS.ink,
  },
  songDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(18, 18, 18, 0.35)',
  },
  songChipTitle: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: STUDIO_COLORS.ink,
  },
  songChipTitleActive: {
    color: STUDIO_COLORS.white,
  },
  songChipBpm: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 9.5,
    fontWeight: '700',
    color: STUDIO_COLORS.muted,
  },
  songChipBpmActive: {
    color: STUDIO_COLORS.yellow,
  },
});
