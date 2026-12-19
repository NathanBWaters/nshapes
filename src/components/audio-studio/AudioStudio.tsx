/** Unified 7-tab TrioEvo Audio Studio & Mixer (mounted inside Settings and at `/dev/sound`). */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { TactilePressable } from '@/adventure/components/ui';
import {
  ambience, audioSampler, band, setMusicEnabled, setSfxOverride, unlockAudio,
  type AmbienceBiome, type DuelStatus,
} from '@/audio';
import { chip, type MonitorMode } from '@/audio/chip';
import { AudioConfigStore, useAudioConfig } from '@/audio/config';
import { NO_ALERTS, type FightMood, type Mix } from '@/audio/director';
import type { BattlePhase, SongId } from '@/audio/types';
import { audioFlags } from '@/audio/settings';
import Icon, { type IconName } from '@/components/Icon';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, reducedFadeMs, stayTiming } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { STUDIO_COLORS } from './AudioControls';
import { CuesTab } from './CuesTab';
import { JsonSaveTab } from './JsonSaveTab';
import { MixerTab } from './MixerTab';
import { StageTab } from './StageTab';
import { SynthTab } from './SynthTab';
import { TransportDock } from './TransportDock';
import { WeaponsTab } from './WeaponsTab';
import { WorldsTab } from './WorldsTab';

export type StudioTabId = 'mixer' | 'stage' | 'worlds' | 'weapons' | 'cues' | 'synth' | 'json';

const TABS: readonly { id: StudioTabId; label: string; icon: IconName; sections: readonly string[] }[] = [
  { id: 'mixer', label: 'Mixer', icon: 'skoll/sound-waves', sections: ['soundtrack', 'volumes', 'buses', 'master', 'space', 'ducking', 'musicLayers'] },
  { id: 'stage', label: 'Statuses', icon: 'delapouite/metronome', sections: ['statuses', 'director'] },
  { id: 'worlds', label: 'Worlds', icon: 'delapouite/harp', sections: ['arrangements', 'melodies'] },
  { id: 'weapons', label: 'Weapons', icon: 'lorc/crossed-swords', sections: ['weapons', 'evolutions'] },
  { id: 'cues', label: 'Cues', icon: 'lorc/bright-explosion', sections: ['cues', 'payouts', 'fighters', 'legacySfx'] },
  { id: 'synth', label: 'Synth', icon: 'lorc/resonance', sections: ['instruments', 'drums', 'ambience'] },
  { id: 'json', label: 'JSON / Save', icon: 'lorc/scroll-unfurled', sections: [] },
];

const OVERWORLD = new Set(['title', 'story', 'map', 'camp']);
const phaseFor = (arr: string): BattlePhase => (OVERWORLD.has(arr) ? 'overworld' : 'battle');

const baseMood = (arrangement: string): FightMood => ({
  arrangement, boss: arrangement === 'boss', status: 'playing', paused: false,
  hearts: 4, maxHearts: 4, timeLeft: 120, timeTotal: 120, foeHp: 1, wave: 0, waves: 2,
  combo: 0, hotStreak: false, evolutions: [], evolutionEndsMs: Infinity, idleMs: 0,
  frozen: false, weapons: [], alerts: NO_ALERTS, battlePhase: phaseFor(arrangement),
  weaponLevels: {}, passives: [], boonCount: 0,
});

const readLiveTelemetry = (): {
  diag: ReturnType<typeof chip.getDiagnostics>; mix: Mix; duelStatus: DuelStatus; spotlight: readonly string[];
} => ({
  diag: chip.getDiagnostics(), mix: { ...band.currentMix },
  duelStatus: band.duelStatus ?? 'none', spotlight: [...band.spotlight],
});

export interface AudioStudioProps {
  /** Standalone `/dev/sound` forces audio on mount and stops band on unmount; modal mode restores caller state cleanly. */
  standalone?: boolean;
  initialTab?: StudioTabId;
  onClose?: () => void;
}

export const AudioStudio: React.FC<AudioStudioProps> = ({ standalone = false, initialTab = 'mixer', onClose }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const snap = useAudioConfig();
  const [tab, setTab] = useState<StudioTabId>(initialTab);
  const prevTabRef = useRef<StudioTabId>(initialTab);
  const tabO = useSharedValue(1);
  const tabY = useSharedValue(0);

  useEffect(() => {
    const changed = prevTabRef.current !== tab;
    prevTabRef.current = tab;
    if (!changed) return;
    cancelAnimation(tabO); cancelAnimation(tabY);
    if (reducedMotion) {
      tabY.value = 0;
      tabO.value = 0;
      tabO.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
    } else {
      tabO.value = 0;
      tabY.value = 6;
      tabO.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
      tabY.value = withTiming(0, { duration: MS.feedback, easing: EASE.enterSoft });
    }
    return () => { cancelAnimation(tabO); cancelAnimation(tabY); };
  }, [tab, reducedMotion, tabO, tabY]);

  const tabBodyStyle = useAnimatedStyle(() => ({
    opacity: tabO.value,
    transform: [{ translateY: tabY.value }],
  }));
  const [mood, setMood] = useState<FightMood>(() => baseMood(band.current ?? 'meadow'));
  const [running, setRunning] = useState(false);
  const [monitorMode, setMonitorModeState] = useState<MonitorMode>('flat');
  const [activeAmbience, setActiveAmbience] = useState<AmbienceBiome | null>(null);
  const [telemetry, setTelemetry] = useState(readLiveTelemetry);
  const prevAudioRef = useRef({ music: audioFlags.music, arrangement: band.current, auditioned: false, ambienceAuditioned: false });

  useEffect(() => {
    audioSampler.setBypass(tab === 'synth');
    return () => { audioSampler.setBypass(false); };
  }, [tab]);

  useEffect(() => {
    prevAudioRef.current = { music: audioFlags.music, arrangement: band.current, auditioned: false, ambienceAuditioned: false };
    if (standalone) { setMusicEnabled(true); setSfxOverride(true); }
    return () => {
      chip.setMonitorMode('flat');
      band.setSoloWeapon(null);
      AudioConfigStore.setComparingFactory(false);
      const prev = prevAudioRef.current;
      if (standalone) {
        band.stop();
        setSfxOverride(null);
      } else if (prev.auditioned) {
        band.leaveFight();
        if (!prev.music) setMusicEnabled(false);
        else if (prev.arrangement) band.play(prev.arrangement);
        else band.stop();
        setSfxOverride(null);
      } else if (prev.ambienceAuditioned) {
        if (prev.arrangement) ambience.setBiome(prev.arrangement);
        else ambience.stop();
      }
    };
  }, [standalone]);

  const activeSong = snap.draft.soundtrack.activeSong;
  useEffect(() => {
    if (running) { band.setMood(mood); setTelemetry(readLiveTelemetry()); }
  }, [mood, running, activeSong]);

  useEffect(() => {
    if (!appActive) return;
    const stopTrack = registerInterval('AudioStudio.poll');
    const id = setInterval(() => setTelemetry(readLiveTelemetry()), 220);
    return () => { clearInterval(id); stopTrack(); };
  }, [appActive]);

  const patchMood = useCallback((patch: Partial<FightMood>) => setMood((m) => ({ ...m, ...patch })), []);

  const startWithMood = useCallback((nextMood: FightMood) => {
    prevAudioRef.current.auditioned = true;
    setMusicEnabled(true);
    setSfxOverride(true);
    if (typeof unlockAudio === 'function') unlockAudio();
    setMood(nextMood);
    if (nextMood.battlePhase === 'intro' || nextMood.battlePhase === 'battle' || (nextMood.battlePhase !== 'overworld' && !OVERWORLD.has(nextMood.arrangement))) {
      band.enterFight(nextMood);
    } else {
      band.play(nextMood.arrangement);
      band.setMood(nextMood);
    }
    setRunning(true);
    setTelemetry(readLiveTelemetry());
  }, []);

  const selectSong = useCallback((songId: SongId) => {
    if (typeof unlockAudio === 'function') unlockAudio();
    if (typeof band.setSong === 'function') band.setSong(songId);
    else AudioConfigStore.setActiveSong(songId);
    if (running) band.setMood(mood);
    setTelemetry(readLiveTelemetry());
  }, [running, mood]);

  const stopBand = useCallback(() => {
    band.stop();
    setActiveAmbience(null);
    setRunning(false);
    setTelemetry(readLiveTelemetry());
  }, []);

  const toggleRun = useCallback(() => { if (running) stopBand(); else startWithMood(mood); }, [running, mood, startWithMood, stopBand]);

  const selectWorld = useCallback((world: string) => {
    setMood((m) => ({ ...m, arrangement: world, boss: world === 'boss', battlePhase: phaseFor(world) }));
    if (running) { if (typeof unlockAudio === 'function') unlockAudio(); band.play(world); }
  }, [running]);

  const selectMonitor = useCallback((mode: MonitorMode) => {
    unlockAudio();
    chip.setMonitorMode(mode);
    setMonitorModeState(mode);
  }, []);

  const toggleAmbience = useCallback((biome: AmbienceBiome | null) => {
    unlockAudio();
    prevAudioRef.current.ambienceAuditioned = true;
    if (!biome || activeAmbience === biome) { ambience.stop(); setActiveAmbience(null); }
    else { ambience.setBiome(biome); setActiveAmbience(biome); }
  }, [activeAmbience]);

  return (
    <View style={st.root} testID="audio-studio-root">
      <TransportDock
        running={running} arrangement={mood.arrangement} monitorMode={monitorMode}
        diag={telemetry.diag} snap={snap} onToggleRun={toggleRun}
        onSelectSong={selectSong} onSelectWorld={selectWorld} onSelectMonitor={selectMonitor} onClose={onClose}
      />
      <View style={st.tabBarWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabBar}>
          {TABS.map((t) => {
            const active = tab === t.id;
            const hasDirtyDot = t.id === 'json' ? snap.isDirty : snap.modifiedSections.some((s) => t.sections.includes(s));
            return (
              <TactilePressable key={t.id} testID={`studio-tab-${t.id}`} onPress={() => setTab(t.id)}
                pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                style={[st.tabBtn, active && st.tabBtnActive]} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                <Icon name={t.icon} size={14} color={active ? STUDIO_COLORS.ink : STUDIO_COLORS.muted} noShadow />
                <Text style={[st.tabText, active && st.tabTextActive]}>{t.label}</Text>
                {hasDirtyDot ? <View style={st.tabDot} /> : null}
              </TactilePressable>
            );
          })}
        </ScrollView>
      </View>
      <ScrollView style={st.scroll} contentContainerStyle={st.scrollContent} keyboardShouldPersistTaps="handled">
        <Animated.View style={tabBodyStyle}>
          {tab === 'mixer' && <MixerTab cfg={snap.draft} />}
          {tab === 'stage' && (
            <StageTab
              cfg={snap.draft} mood={mood} running={running} liveMix={telemetry.mix}
              duelStatus={telemetry.duelStatus} spotlight={telemetry.spotlight}
              onPatchMood={patchMood} onStartWithMood={startWithMood} onStop={stopBand}
            />
          )}
          {tab === 'worlds' && <WorldsTab cfg={snap.draft} selectedWorld={mood.arrangement} onSelectWorld={selectWorld} />}
          {tab === 'weapons' && <WeaponsTab cfg={snap.draft} mood={mood} running={running} onPatchMood={patchMood} />}
          {tab === 'cues' && <CuesTab cfg={snap.draft} />}
          {tab === 'synth' && <SynthTab cfg={snap.draft} activeAmbience={activeAmbience} onToggleAmbience={toggleAmbience} />}
          {tab === 'json' && <JsonSaveTab snap={snap} />}
        </Animated.View>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: STUDIO_COLORS.paper },
  tabBarWrap: { backgroundColor: STUDIO_COLORS.white, borderBottomWidth: 2, borderBottomColor: STUDIO_COLORS.ink },
  tabBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7 },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: STUDIO_COLORS.borderSoft, backgroundColor: STUDIO_COLORS.paper },
  tabBtnActive: { backgroundColor: STUDIO_COLORS.yellow, borderColor: STUDIO_COLORS.ink },
  tabText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: STUDIO_COLORS.muted },
  tabTextActive: { color: STUDIO_COLORS.ink },
  tabDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: STUDIO_COLORS.teal },
  scroll: { flex: 1 },
  scrollContent: { padding: 12, paddingBottom: 60, maxWidth: 960, width: '100%', alignSelf: 'center' },
});

export { MONO_FONT };
