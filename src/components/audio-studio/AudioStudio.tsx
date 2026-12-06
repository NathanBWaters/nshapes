/**
 * Unified 7-tab NShapes Audio Studio & Mixer.
 * Mounted both inside Settings (`AudioStudioSheet`) and directly at `/dev/sound`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  ambience,
  band,
  setMusicEnabled,
  setSfxOverride,
  unlockAudio,
  type AmbienceBiome,
  type DuelStatus,
} from '@/audio';
import { chip, type MonitorMode } from '@/audio/chip';
import { AudioConfigStore, useAudioConfig } from '@/audio/config';
import { NO_ALERTS, type FightMood, type Mix } from '@/audio/director';
import type { BattlePhase, SongId } from '@/audio/types';
import { audioFlags } from '@/audio/settings';
import Icon, { type IconName } from '@/components/Icon';
import { useAppActive } from '@/hooks/useAppActive';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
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

const TABS: readonly { id: StudioTabId; label: string; icon: IconName }[] = [
  { id: 'mixer', label: 'Mixer', icon: 'skoll/sound-waves' },
  { id: 'stage', label: 'Statuses', icon: 'delapouite/metronome' },
  { id: 'worlds', label: 'Worlds', icon: 'delapouite/harp' },
  { id: 'weapons', label: 'Weapons', icon: 'lorc/crossed-swords' },
  { id: 'cues', label: 'Cues', icon: 'lorc/bright-explosion' },
  { id: 'synth', label: 'Synth', icon: 'lorc/resonance' },
  { id: 'json', label: 'JSON / Save', icon: 'lorc/scroll-unfurled' },
];

const phaseForArrangement = (arrangement: string): BattlePhase =>
  ['title', 'story', 'map', 'camp'].includes(arrangement) ? 'overworld' : 'battle';

const baseMood = (arrangement: string): FightMood => ({
  arrangement,
  boss: arrangement === 'boss',
  status: 'playing',
  paused: false,
  hearts: 4,
  maxHearts: 4,
  timeLeft: 120,
  timeTotal: 120,
  foeHp: 1,
  wave: 0,
  waves: 2,
  combo: 0,
  hotStreak: false,
  evolutions: [],
  evolutionEndsMs: Infinity,
  idleMs: 0,
  frozen: false,
  weapons: [],
  alerts: NO_ALERTS,
  battlePhase: phaseForArrangement(arrangement),
  weaponLevels: {},
  passives: [],
  boonCount: 0,
});

const readLiveTelemetry = (): {
  diag: ReturnType<typeof chip.getDiagnostics>;
  mix: Mix;
  duelStatus: DuelStatus;
  spotlight: readonly string[];
} => ({
  diag: chip.getDiagnostics(),
  mix: { ...band.currentMix },
  duelStatus: band.duelStatus ?? 'none',
  spotlight: [...band.spotlight],
});

export interface AudioStudioProps {
  /** Standalone `/dev/sound` forces audio on mount and stops band on unmount; modal mode restores caller state cleanly. */
  standalone?: boolean;
  initialTab?: StudioTabId;
  onClose?: () => void;
}

export const AudioStudio: React.FC<AudioStudioProps> = ({
  standalone = false,
  initialTab = 'mixer',
  onClose,
}) => {
  const appActive = useAppActive();
  const snap = useAudioConfig();
  const [tab, setTab] = useState<StudioTabId>(initialTab);
  const [mood, setMood] = useState<FightMood>(() => baseMood(band.current ?? 'meadow'));
  const [running, setRunning] = useState(false);
  const [monitorMode, setMonitorModeState] = useState<MonitorMode>('flat');
  const [activeAmbience, setActiveAmbience] = useState<AmbienceBiome | null>(null);
  const [telemetry, setTelemetry] = useState(readLiveTelemetry);

  const prevAudioRef = useRef<{
    music: boolean;
    arrangement: string | null;
    auditioned: boolean;
    ambienceAuditioned: boolean;
  }>({
    music: audioFlags.music,
    arrangement: band.current,
    auditioned: false,
    ambienceAuditioned: false,
  });

  useEffect(() => {
    prevAudioRef.current = {
      music: audioFlags.music,
      arrangement: band.current,
      auditioned: false,
      ambienceAuditioned: false,
    };
    if (standalone) {
      setMusicEnabled(true);
      setSfxOverride(true);
    }
    return () => {
      chip.setMonitorMode('flat');
      band.setSoloWeapon(null);
      AudioConfigStore.setComparingFactory(false);
      if (standalone) {
        band.stop();
        setSfxOverride(null);
      } else if (prevAudioRef.current.auditioned) {
        band.leaveFight();
        if (!prevAudioRef.current.music) {
          setMusicEnabled(false);
        } else if (prevAudioRef.current.arrangement) {
          band.play(prevAudioRef.current.arrangement);
        } else {
          band.stop();
        }
        setSfxOverride(null);
      } else if (prevAudioRef.current.ambienceAuditioned) {
        if (prevAudioRef.current.arrangement) {
          ambience.setBiome(prevAudioRef.current.arrangement);
        } else {
          ambience.stop();
        }
      }
    };
  }, [standalone]);

  const activeSong = snap.draft.soundtrack.activeSong;

  useEffect(() => {
    if (running) {
      band.setMood(mood);
      setTelemetry(readLiveTelemetry());
    }
  }, [mood, running, activeSong]);

  useEffect(() => {
    if (!appActive) return;
    const stopTrack = registerInterval('AudioStudio.poll');
    const id = setInterval(() => setTelemetry(readLiveTelemetry()), 220);
    return () => {
      clearInterval(id);
      stopTrack();
    };
  }, [appActive]);

  const patchMood = useCallback((patch: Partial<FightMood>) => {
    setMood((m) => ({ ...m, ...patch }));
  }, []);

  const startWithMood = useCallback((nextMood: FightMood) => {
    prevAudioRef.current.auditioned = true;
    setMusicEnabled(true);
    setSfxOverride(true);
    if (typeof unlockAudio === 'function') unlockAudio();
    setMood(nextMood);
    const isBattle =
      nextMood.battlePhase !== 'overworld' &&
      !['title', 'story', 'map', 'camp'].includes(nextMood.arrangement);
    if (isBattle || nextMood.battlePhase === 'intro' || nextMood.battlePhase === 'battle') {
      band.enterFight(nextMood);
    } else {
      band.play(nextMood.arrangement);
      band.setMood(nextMood);
    }
    setRunning(true);
    setTelemetry(readLiveTelemetry());
  }, []);

  const selectSong = useCallback(
    (songId: SongId) => {
      if (typeof unlockAudio === 'function') unlockAudio();
      if (typeof band.setSong === 'function') {
        band.setSong(songId);
      } else {
        AudioConfigStore.setActiveSong(songId);
      }
      if (running) {
        band.setMood(mood);
      }
      setTelemetry(readLiveTelemetry());
    },
    [running, mood]
  );

  const toggleRun = useCallback(() => {
    if (running) {
      band.stop();
      setActiveAmbience(null);
      setRunning(false);
      setTelemetry(readLiveTelemetry());
    } else {
      startWithMood(mood);
    }
  }, [running, mood, startWithMood]);

  const stopBand = useCallback(() => {
    band.stop();
    setActiveAmbience(null);
    setRunning(false);
    setTelemetry(readLiveTelemetry());
  }, []);

  const selectWorld = useCallback(
    (world: string) => {
      setMood((m) => ({
        ...m,
        arrangement: world,
        boss: world === 'boss',
        battlePhase: phaseForArrangement(world),
      }));
      if (running) {
        if (typeof unlockAudio === 'function') unlockAudio();
        band.play(world);
      }
    },
    [running]
  );

  const selectMonitor = useCallback((mode: MonitorMode) => {
    unlockAudio();
    chip.setMonitorMode(mode);
    setMonitorModeState(mode);
  }, []);

  const toggleAmbience = useCallback((biome: AmbienceBiome | null) => {
    unlockAudio();
    prevAudioRef.current.ambienceAuditioned = true;
    if (!biome || activeAmbience === biome) {
      ambience.stop();
      setActiveAmbience(null);
    } else {
      ambience.setBiome(biome);
      setActiveAmbience(biome);
    }
  }, [activeAmbience]);

  return (
    <View style={st.root} testID="audio-studio-root">
      <TransportDock
        running={running}
        arrangement={mood.arrangement}
        monitorMode={monitorMode}
        diag={telemetry.diag}
        snap={snap}
        onToggleRun={toggleRun}
        onSelectSong={selectSong}
        onSelectWorld={selectWorld}
        onSelectMonitor={selectMonitor}
        onClose={onClose}
      />

      {/* 7-Tab Navigation Bar */}
      <View style={st.tabBarWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabBar}>
          {TABS.map((t) => {
            const active = tab === t.id;
            const hasDirtyDot =
              (t.id === 'json' && snap.isDirty) ||
              (t.id === 'mixer' &&
                snap.modifiedSections.some((s) =>
                  ['soundtrack', 'volumes', 'buses', 'master', 'space', 'ducking', 'musicLayers'].includes(s)
                )) ||
              (t.id === 'stage' && snap.modifiedSections.some((s) => ['statuses', 'director'].includes(s))) ||
              (t.id === 'worlds' && snap.modifiedSections.some((s) => ['arrangements', 'melodies'].includes(s))) ||
              (t.id === 'weapons' && snap.modifiedSections.some((s) => ['weapons', 'evolutions'].includes(s))) ||
              (t.id === 'cues' &&
                snap.modifiedSections.some((s) => ['cues', 'payouts', 'fighters', 'legacySfx'].includes(s))) ||
              (t.id === 'synth' &&
                snap.modifiedSections.some((s) => ['instruments', 'drums', 'ambience'].includes(s)));
            return (
              <TouchableOpacity
                key={t.id}
                testID={`studio-tab-${t.id}`}
                onPress={() => setTab(t.id)}
                style={[st.tabBtn, active && st.tabBtnActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Icon name={t.icon} size={14} color={active ? STUDIO_COLORS.ink : STUDIO_COLORS.muted} noShadow />
                <Text style={[st.tabText, active && st.tabTextActive]}>{t.label}</Text>
                {hasDirtyDot ? <View style={st.tabDot} /> : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Active Tab Content */}
      <ScrollView
        style={st.scroll}
        contentContainerStyle={st.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'mixer' && <MixerTab cfg={snap.draft} />}
        {tab === 'stage' && (
          <StageTab
            cfg={snap.draft}
            mood={mood}
            running={running}
            liveMix={telemetry.mix}
            duelStatus={telemetry.duelStatus}
            spotlight={telemetry.spotlight}
            onPatchMood={patchMood}
            onStartWithMood={startWithMood}
            onStop={stopBand}
          />
        )}
        {tab === 'worlds' && (
          <WorldsTab cfg={snap.draft} selectedWorld={mood.arrangement} onSelectWorld={selectWorld} />
        )}
        {tab === 'weapons' && (
          <WeaponsTab cfg={snap.draft} mood={mood} running={running} onPatchMood={patchMood} />
        )}
        {tab === 'cues' && <CuesTab cfg={snap.draft} />}
        {tab === 'synth' && (
          <SynthTab cfg={snap.draft} activeAmbience={activeAmbience} onToggleAmbience={toggleAmbience} />
        )}
        {tab === 'json' && <JsonSaveTab snap={snap} />}
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: STUDIO_COLORS.paper,
  },
  tabBarWrap: {
    backgroundColor: STUDIO_COLORS.white,
    borderBottomWidth: 2,
    borderBottomColor: STUDIO_COLORS.ink,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.borderSoft,
    backgroundColor: STUDIO_COLORS.paper,
  },
  tabBtnActive: {
    backgroundColor: STUDIO_COLORS.yellow,
    borderColor: STUDIO_COLORS.ink,
  },
  tabText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: STUDIO_COLORS.muted,
  },
  tabTextActive: { color: STUDIO_COLORS.ink },
  tabDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: STUDIO_COLORS.teal,
  },
  scroll: { flex: 1 },
  scrollContent: {
    padding: 12,
    paddingBottom: 60,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
});

export { MONO_FONT };
