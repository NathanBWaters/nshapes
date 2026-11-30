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
  useAudioConfig,
  type AmbienceBiome,
} from '@/audio';
import { chip, type MonitorMode } from '@/audio/chip';
import { AudioConfigStore } from '@/audio/config';
import { NO_ALERTS, type FightMood } from '@/audio/director';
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
  const [, setTick] = useState(0);

  const prevAudioRef = useRef<{ music: boolean; arrangement: string | null; auditioned: boolean }>({
    music: audioFlags.music,
    arrangement: band.current,
    auditioned: false,
  });

  useEffect(() => {
    prevAudioRef.current = {
      music: audioFlags.music,
      arrangement: band.current,
      auditioned: false,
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
      }
    };
  }, [standalone]);

  useEffect(() => {
    if (running) band.setMood(mood);
  }, [mood, running]);

  useEffect(() => {
    if (!appActive) return;
    const stopTrack = registerInterval('AudioStudio.poll');
    const id = setInterval(() => setTick((n) => n + 1), 220);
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
    unlockAudio();
    setMood(nextMood);
    const isBattle = !['title', 'story', 'map', 'camp'].includes(nextMood.arrangement);
    if (isBattle) band.enterFight(nextMood);
    else band.play(nextMood.arrangement);
    setRunning(true);
  }, []);

  const toggleRun = useCallback(() => {
    if (running) {
      band.stop();
      setActiveAmbience(null);
      setRunning(false);
    } else {
      startWithMood(mood);
    }
  }, [running, mood, startWithMood]);

  const stopBand = useCallback(() => {
    band.stop();
    setActiveAmbience(null);
    setRunning(false);
  }, []);

  const selectWorld = useCallback(
    (world: string) => {
      setMood((m) => ({ ...m, arrangement: world, boss: world === 'boss' }));
      if (running) {
        unlockAudio();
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
    if (!biome || activeAmbience === biome) {
      ambience.stop();
      setActiveAmbience(null);
    } else {
      ambience.setBiome(biome);
      setActiveAmbience(biome);
    }
  }, [activeAmbience]);

  const diag = chip.getDiagnostics();

  return (
    <View style={st.root} testID="audio-studio-root">
      <TransportDock
        running={running}
        arrangement={mood.arrangement}
        monitorMode={monitorMode}
        diag={diag}
        snap={snap}
        onToggleRun={toggleRun}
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
                  ['volumes', 'buses', 'master', 'space', 'ducking', 'musicLayers'].includes(s)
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
