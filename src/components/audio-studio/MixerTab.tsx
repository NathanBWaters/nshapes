/**
 * Tab 1: Mixer, Bus Volumes, 4 SFX Priority Tiers, 10 Music Layer Stems,
 * Master Bus EQ/Limiter/Soft-Clipper, Reverb/Echo Space, Ducking, and Offline Mix Check.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  AUTO_BALANCE_PROFILE_IDS,
  AUTO_BALANCE_PROFILES,
  renderOffline,
  runAutoBalance,
  type AutoBalanceProfileId,
  type AutoBalanceProgress,
} from '@/audio';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  SONG_CATALOG,
  deepEqual,
  type AudioConfig,
  type MusicLayerKey,
} from '@/audio/config';
import { NO_ALERTS, type FightMood } from '@/audio/director';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { AudioSlider, STUDIO_COLORS, SectionCard, StudioChip, ToggleRow } from './AudioControls';

const LAYER_LABELS: readonly { key: MusicLayerKey; label: string; desc: string }[] = [
  { key: 'lead', label: 'Lead Melody', desc: 'Primary theme voice (pulse1 / vibes / kalimba / celesta)' },
  { key: 'worldColour', label: 'World Colour Doubling', desc: 'Biome signature instrument doubling lead at mid+ intensity' },
  { key: 'counter', label: 'Counter-Melody (Flute)', desc: 'Harmonic third-below flute counter-line at high intensity' },
  { key: 'bass', label: 'Bass Line', desc: '4-bit wavetable / pizz / strings bass groove' },
  { key: 'subBass', label: 'Sub-Bass Weight', desc: 'Sub-octave sine punch on root notes at mid+ intensity' },
  { key: 'arp', label: 'Chord Arpeggio', desc: 'Pulse2 16th-note chord shimmer (and camp harp roll)' },
  { key: 'pad', label: 'Strings Pad', desc: 'Sustained chord triad bed' },
  { key: 'drums', label: 'Drum Kit', desc: 'Kick, snare, hats, claps, tom fills, crashes & grooves' },
  { key: 'weaponRiffs', label: 'Weapon Riffs (Spotlight)', desc: 'Held Armory weapon riffs taking turns in the band' },
  { key: 'evolutionLayer', label: 'Evolution Active Layer', desc: 'Octave-up weapon riff + variant companion shimmer' },
];

const toDb = (lin: number): string => (lin <= 1e-6 ? '-inf' : (20 * Math.log10(lin)).toFixed(1));
const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** 2nd-order digital biquad filter (RBJ Audio EQ Cookbook) for offline 300-5000 Hz phone-band RMS analysis. */
const biquadFilter = (
  input: Float32Array,
  sr: number,
  type: 'highpass' | 'lowpass',
  freq: number,
  q = 0.707
): Float32Array => {
  const out = new Float32Array(input.length);
  const w0 = (2 * Math.PI * freq) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  const b0 = type === 'highpass' ? (1 + cos) / 2 : (1 - cos) / 2;
  const b1 = type === 'highpass' ? -(1 + cos) : 1 - cos;
  const b2 = b0;
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
};

export interface MixerTabProps {
  cfg: AudioConfig;
}

export const MixerTab: React.FC<MixerTabProps> = ({ cfg }) => {
  const [report, setReport] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [abProfile, setAbProfile] = useState<AutoBalanceProfileId>('cardFocus');
  const [abScope, setAbScope] = useState<'mix' | 'full'>('mix');
  const [abRunning, setAbRunning] = useState(false);
  const [abProgress, setAbProgress] = useState<AutoBalanceProgress | null>(null);
  const [abReport, setAbReport] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleRunAutoBalance = async () => {
    setAbRunning(true);
    setAbReport(null);
    setAbProgress({ stage: 'Starting ITU-R BS.1770 K-weighted LUFS scan…', done: 0, total: 1 });
    try {
      const res = await runAutoBalance({
        profile: abProfile,
        scope: abScope,
        baseConfig: AudioConfigStore.getDraft(),
        onProgress: (p) => {
          if (mountedRef.current) setAbProgress(p);
        },
      });
      if (!mountedRef.current) return;
      if (!res.ok) {
        setAbReport(res.error ?? 'Auto-balance failed.');
        return;
      }
      AudioConfigStore.replace(res.config);
      setAbReport(res.summaryText);
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Auto-balance failed.';
      setAbReport(`Auto-balance error: ${msg}`);
    } finally {
      if (mountedRef.current) {
        setAbRunning(false);
        setAbProgress(null);
      }
    }
  };

  const runHealthCheck = async () => {
    setChecking(true);
    setReport('Rendering 16s stereo fight + mono-sum + 300–5kHz phone-band check…');
    try {
      const firstEvoId = WEAPON_EVOLUTIONS[0].id;
      const fight: FightMood = {
        arrangement: 'summit',
        boss: false,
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
        weapons: ['blast-powder', 'war-drum', 'mending-charm', 'snowball', 'greedy-chest'],
        alerts: NO_ALERTS,
      };
      const buf = await renderOffline({
        sampleRate: 44100,
        channels: 2,
        script: {
          seconds: 16,
          events: [
            { at: 0, mood: fight },
            { at: 2, run: (b) => b.payout({ combo: 1, tier: 0 }) },
            {
              at: 3,
              mood: { ...fight, combo: 4, foeHp: 0.6 },
              run: (b) => {
                b.payout({ combo: 4, tier: 2 });
                b.fire('blast-powder', 2);
                b.cue('blast', { slot: 3 });
                b.cue('evoAlmost', { slot: 4 });
              },
            },
            {
              at: 6,
              mood: { ...fight, combo: 8, foeHp: 0.15, evolutions: [firstEvoId], evolutionEndsMs: 20000 },
              run: (b) => b.playCutInEvolve(firstEvoId),
            },
            {
              at: 9,
              run: (b) => {
                b.payout({ combo: 9, tier: 3, rainbow: true });
                b.cue('coins', { amount: 12, slot: 4 });
                b.cue('register', { slot: 9 });
              },
            },
            { at: 12, mood: { ...fight, hearts: 1, timeLeft: 5, foeHp: 0.1 }, run: (b) => b.cue('hurt') },
            {
              at: 14,
              run: (b) => {
                b.playKillCamRiser();
                b.playKillCamShatter(280);
              },
            },
          ],
        },
      });
      if (!mountedRef.current) return;
      if (!buf) {
        setReport('OfflineAudioContext unavailable on this runtime.');
        return;
      }
      const ch0 = buf.getChannelData(0);
      const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
      const mono = new Float32Array(buf.length);
      let stereoPeak = 0;
      let monoPeak = 0;
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        const l = ch0[i];
        const r = ch1[i];
        const absMax = Math.max(Math.abs(l), Math.abs(r));
        if (absMax > stereoPeak) stereoPeak = absMax;
        sumSq += l * l + r * r;
        const m = 0.5 * (l + r);
        mono[i] = m;
        const am = Math.abs(m);
        if (am > monoPeak) monoPeak = am;
      }
      const rms = Math.sqrt(sumSq / (buf.length * 2));
      const phoneBand = biquadFilter(biquadFilter(mono, buf.sampleRate, 'highpass', 300), buf.sampleRate, 'lowpass', 5000);
      let phoneSum = 0;
      for (let i = 0; i < phoneBand.length; i++) phoneSum += phoneBand[i] * phoneBand[i];
      const phoneRms = Math.sqrt(phoneSum / Math.max(1, phoneBand.length));
      const clipState = stereoPeak < 1 && monoPeak < 1 ? 'NO CLIPPING' : 'CLIPS (>0 dBFS)';
      setReport(
        `Stereo Peak ${stereoPeak.toFixed(3)} (${toDb(stereoPeak)} dB) · Mono Peak ${monoPeak.toFixed(3)} (${toDb(monoPeak)} dB)\n` +
          `Broadband RMS ${rms.toFixed(3)} (${toDb(rms)} dB) · Phone 300–5kHz RMS ${phoneRms.toFixed(3)} (${toDb(phoneRms)} dB) · ${buf.duration.toFixed(1)}s · ${clipState}`
      );
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Mix health check failed.';
      setReport(`Health check error: ${msg}`);
    } finally {
      if (mountedRef.current) {
        setChecking(false);
      }
    }
  };

  const activeSong = cfg.soundtrack.activeSong;
  const activeSongMeta = SONG_CATALOG[activeSong] ?? SONG_CATALOG['cloudline-drift'];
  const activeSongOverride = cfg.soundtrack.songOverrides[activeSong] ?? { gain: 1, bpmScale: 1 };
  const factorySongOverride = FACTORY_AUDIO_CONFIG.soundtrack.songOverrides[activeSong] ?? { gain: 1, bpmScale: 1 };

  return (
    <View style={st.col}>
      {/* Player Volumes */}
      <SectionCard
        title="Output Volumes"
        subtitle="Master, Music, Sound Effects & Biome Ambience (0–100%)"
        icon="delapouite/sound-on"
        modified={!deepEqual(cfg.volumes, FACTORY_AUDIO_CONFIG.volumes)}
        onReset={() => AudioConfigStore.resetSection('volumes')}
      >
        <AudioSlider
          testID="studio-vol-master"
          label="Master Volume"
          value={cfg.volumes.master}
          min={0}
          max={1}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.volumes.master}
          format={pct}
          onChange={(v) => AudioConfigStore.update((d) => { d.volumes.master = v; })}
        />
        <AudioSlider
          testID="studio-vol-music"
          label="Music Volume"
          value={cfg.volumes.music}
          min={0}
          max={1}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.volumes.music}
          format={pct}
          onChange={(v) => AudioConfigStore.update((d) => { d.volumes.music = v; })}
        />
        <AudioSlider
          testID="studio-vol-sfx"
          label="Sound Effects Volume"
          value={cfg.volumes.sfx}
          min={0}
          max={1}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.volumes.sfx}
          format={pct}
          onChange={(v) => AudioConfigStore.update((d) => { d.volumes.sfx = v; })}
        />
        <AudioSlider
          testID="studio-vol-ambience"
          label="Biome Ambience Volume"
          value={cfg.volumes.ambience}
          min={0}
          max={1}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.volumes.ambience}
          format={pct}
          onChange={(v) => AudioConfigStore.update((d) => { d.volumes.ambience = v; })}
        />
      </SectionCard>

      {/* Synthwave Soundtrack Engine */}
      <SectionCard
        testID="mixer-synthwave-section"
        title="Synthwave Soundtrack Engine"
        subtitle={`Active: ${activeSongMeta.title} (${activeSongMeta.bpm} BPM · ${activeSongMeta.keyLabel}) — pitch shifts, snare & per-song trims`}
        icon="lorc/resonance"
        modified={!deepEqual(cfg.soundtrack, FACTORY_AUDIO_CONFIG.soundtrack)}
        onReset={() => AudioConfigStore.resetSection('soundtrack')}
      >
        <ToggleRow
          testID="mixer-toggle-pitch-shift"
          label="Dynamic Pitch Shifts"
          subtitle="Lift song key during intense streaks & evolutions"
          value={cfg.soundtrack.dynamicPitchShift}
          modified={cfg.soundtrack.dynamicPitchShift !== FACTORY_AUDIO_CONFIG.soundtrack.dynamicPitchShift}
          onChange={(on) => AudioConfigStore.setDynamicPitchShift(on)}
        />
        <ToggleRow
          testID="mixer-toggle-overworld-snare"
          label="Overworld Light Snare (Beats 2 & 4)"
          subtitle="Soft brush snare on beats 2 & 4 in calm overworld screens"
          value={cfg.soundtrack.overworldLightSnare}
          modified={cfg.soundtrack.overworldLightSnare !== FACTORY_AUDIO_CONFIG.soundtrack.overworldLightSnare}
          onChange={(on) => AudioConfigStore.setOverworldLightSnare(on)}
        />
        <AudioSlider
          testID="mixer-sidechain-depth"
          label="Sidechain Pump Depth"
          value={cfg.soundtrack.sidechainDepth}
          min={0}
          max={1.5}
          step={0.05}
          defaultValue={FACTORY_AUDIO_CONFIG.soundtrack.sidechainDepth}
          format={pct}
          onChange={(v) => AudioConfigStore.update((d) => { d.soundtrack.sidechainDepth = v; })}
        />
        <AudioSlider
          testID="mixer-song-gain"
          label={`${activeSongMeta.title} Master Trim`}
          value={activeSongOverride.gain}
          min={0.4}
          max={1.5}
          step={0.05}
          defaultValue={factorySongOverride.gain}
          format={pct}
          onChange={(v) =>
            AudioConfigStore.update((d) => {
              d.soundtrack.songOverrides[activeSong].gain = v;
            })
          }
        />
        <AudioSlider
          testID="mixer-song-tempo"
          label={`${activeSongMeta.title} Tempo Trim`}
          value={activeSongOverride.bpmScale}
          min={0.8}
          max={1.2}
          step={0.02}
          defaultValue={factorySongOverride.bpmScale}
          format={(v) => `${v.toFixed(2)}× (${Math.round(activeSongMeta.bpm * v)} BPM)`}
          onChange={(v) =>
            AudioConfigStore.update((d) => {
              d.soundtrack.songOverrides[activeSong].bpmScale = v;
            })
          }
        />
      </SectionCard>

      {/* Algorithmic Perceptual Auto-Balancer (ITU-R BS.1770 K-Weighted LUFS) */}
      <SectionCard
        title="Algorithmic Auto-Balance (K-Weighted LUFS)"
        subtitle="Renders every world lead, music stem, SFX tier (and optionally all 64 weapons) offline, measures perceptual ITU-R BS.1770 loudness + 2–5 kHz harshness, and solves clean mix levels automatically"
        icon="delapouite/sparkles"
      >
        <View style={st.chipRow}>
          {AUTO_BALANCE_PROFILE_IDS.map((id) => {
            const p = AUTO_BALANCE_PROFILES[id];
            return (
              <StudioChip
                key={id}
                testID={`studio-autobalance-profile-${id}`}
                label={p.label}
                small
                active={abProfile === id}
                accent={abProfile === id ? 'yellow' : 'ink'}
                onPress={() => setAbProfile(id)}
              />
            );
          })}
        </View>
        <Text style={st.hintText}>{AUTO_BALANCE_PROFILES[abProfile].description}</Text>

        <View style={st.chipRow}>
          <StudioChip
            testID="studio-autobalance-scope-mix"
            label="Worlds + Stems + Tiers (~1.5s)"
            small
            active={abScope === 'mix'}
            accent={abScope === 'mix' ? 'teal' : 'ink'}
            onPress={() => setAbScope('mix')}
          />
          <StudioChip
            testID="studio-autobalance-scope-full"
            label="Full + All 64 Weapons (~4s)"
            small
            active={abScope === 'full'}
            accent={abScope === 'full' ? 'teal' : 'ink'}
            onPress={() => setAbScope('full')}
          />
        </View>

        <TouchableOpacity
          testID="studio-autobalance-run"
          onPress={handleRunAutoBalance}
          disabled={abRunning}
          style={[st.checkBtn, abRunning && { opacity: 0.65 }]}
          accessibilityRole="button"
        >
          <Text style={st.checkBtnText}>
            {abRunning && abProgress
              ? `CALIBRATING (${abProgress.done}/${abProgress.total}): ${abProgress.stage}`
              : `AUTO-BALANCE MIX — ${AUTO_BALANCE_PROFILES[abProfile].label.toUpperCase()}`}
          </Text>
        </TouchableOpacity>

        {abReport ? (
          <View style={st.col}>
            <Text testID="studio-autobalance-report" style={st.reportBox}>
              {abReport}
            </Text>
            <Text style={st.hintText}>
              Applied live to your draft (your Master/Music/SFX volume sliders were kept intact). Use A/B Compare above to audition vs Factory, then Save or Copy JSON.
            </Text>
          </View>
        ) : null}
      </SectionCard>

      {/* Music Clarity, Midrange SFX Pocket & Dynamic Lead Control */}
      <SectionCard
        title="Music Clarity, SFX Pocket & Lead Control"
        subtitle="Carves a midrange pocket in the music bus for card/combat SFX, softens piercing square leads, and auto-dips lead when multiple layers stack"
        icon="delapouite/speedometer"
        modified={!deepEqual(cfg.musicBalance, FACTORY_AUDIO_CONFIG.musicBalance)}
        onReset={() => AudioConfigStore.resetSection('musicBalance')}
      >
        <AudioSlider
          testID="studio-mb-pocket-hz"
          label="Music Midrange Pocket Frequency"
          value={cfg.musicBalance.pocketHz}
          min={800}
          max={8000}
          step={100}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.musicBalance.pocketHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicBalance.pocketHz = v; })}
        />
        <AudioSlider
          label="Music Midrange Pocket Q"
          value={cfg.musicBalance.pocketQ}
          min={0.3}
          max={4}
          step={0.1}
          defaultValue={FACTORY_AUDIO_CONFIG.musicBalance.pocketQ}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicBalance.pocketQ = v; })}
        />
        <AudioSlider
          testID="studio-mb-pocket-db"
          label="Music Midrange Pocket Gain"
          value={cfg.musicBalance.pocketGainDb}
          min={-12}
          max={6}
          step={0.5}
          unit=" dB"
          defaultValue={FACTORY_AUDIO_CONFIG.musicBalance.pocketGainDb}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicBalance.pocketGainDb = v; })}
        />
        <AudioSlider
          testID="studio-mb-lead-lpf"
          label="Chip Lead Warmth Low-Pass (18 kHz = Off)"
          value={cfg.musicBalance.chipLeadLpfHz}
          min={1200}
          max={18000}
          step={200}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.musicBalance.chipLeadLpfHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicBalance.chipLeadLpfHz = v; })}
        />
        <AudioSlider
          testID="studio-mb-lead-tame"
          label="Chip Lead High-Octave & Narrow-Duty Tame"
          value={cfg.musicBalance.chipLeadTame}
          min={0}
          max={1}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.musicBalance.chipLeadTame}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicBalance.chipLeadTame = v; })}
        />
        <AudioSlider
          testID="studio-mb-stack-duck"
          label="Dynamic Lead Auto-Duck Under Stacked Layers"
          value={cfg.musicBalance.leadStackDuck}
          min={0}
          max={1}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.musicBalance.leadStackDuck}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicBalance.leadStackDuck = v; })}
        />
      </SectionCard>

      {/* Buses, 4 SFX Priority Tiers & Polyphony */}
      <SectionCard
        title="Bus Calibration, SFX Priority Tiers & Polyphony"
        subtitle="Internal bus headroom, 4-tier priority hierarchy (S/A/B/C), voice cap & pitch folding"
        icon="skoll/sound-waves"
        modified={!deepEqual(cfg.buses, FACTORY_AUDIO_CONFIG.buses)}
        onReset={() => AudioConfigStore.resetSection('buses')}
      >
        <AudioSlider
          label="Music Bus Base Gain"
          value={cfg.buses.musicBusGain}
          min={0}
          max={1.2}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.buses.musicBusGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.buses.musicBusGain = v; })}
        />
        <AudioSlider
          label="SFX Bus Base Gain"
          value={cfg.buses.sfxBusGain}
          min={0}
          max={1.2}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.buses.sfxBusGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.buses.sfxBusGain = v; })}
        />
        <AudioSlider
          label="Ambience Bus Base Gain"
          value={cfg.buses.ambienceBusGain}
          min={0}
          max={0.6}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.buses.ambienceBusGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.buses.ambienceBusGain = v; })}
        />
        {(['S', 'A', 'B', 'C'] as const).map((tier) => (
          <AudioSlider
            key={tier}
            label={`SFX Tier ${tier} Gain`}
            value={cfg.buses.sfxTierGains[tier]}
            min={0}
            max={2}
            step={0.01}
            defaultValue={FACTORY_AUDIO_CONFIG.buses.sfxTierGains[tier]}
            format={pct}
            onChange={(v) => AudioConfigStore.update((d) => { d.buses.sfxTierGains[tier] = v; })}
          />
        ))}
        <AudioSlider
          label="Max Simultaneous Voices"
          value={cfg.buses.maxVoices}
          min={8}
          max={128}
          step={2}
          defaultValue={FACTORY_AUDIO_CONFIG.buses.maxVoices}
          onChange={(v) => AudioConfigStore.update((d) => { d.buses.maxVoices = v; })}
        />
        <AudioSlider
          label="Pitch Fold Ceiling (Hz)"
          value={cfg.buses.foldFreqHz}
          min={800}
          max={6000}
          step={50}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.buses.foldFreqHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.buses.foldFreqHz = v; })}
        />
        <AudioSlider
          label="Emergency Osc Ceiling (Hz)"
          value={cfg.buses.maxOscFreqHz}
          min={1500}
          max={10000}
          step={100}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.buses.maxOscFreqHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.buses.maxOscFreqHz = v; })}
        />
      </SectionCard>

      {/* Music Layers (10 Stems) */}
      <SectionCard
        title="Music Layer Stems (10 Channels)"
        subtitle="Mute or trim every adaptive soundtrack layer individually (0–200%)"
        icon="delapouite/harp"
        modified={!deepEqual(cfg.musicLayers, FACTORY_AUDIO_CONFIG.musicLayers)}
        onReset={() => AudioConfigStore.resetSection('musicLayers')}
      >
        {LAYER_LABELS.map(({ key, label, desc }) => {
          const item = cfg.musicLayers.layers[key];
          const def = FACTORY_AUDIO_CONFIG.musicLayers.layers[key];
          return (
            <View key={key} style={st.layerBlock}>
              <ToggleRow
                testID={`studio-layer-${key}`}
                label={label}
                subtitle={desc}
                value={item.enabled}
                modified={!deepEqual(item, def)}
                onChange={(on) => AudioConfigStore.update((d) => { d.musicLayers.layers[key].enabled = on; })}
              />
              <AudioSlider
                compact
                label={`${label} Trim`}
                value={item.gain}
                min={0}
                max={2}
                step={0.02}
                defaultValue={def.gain}
                format={pct}
                disabled={!item.enabled}
                onChange={(v) => AudioConfigStore.update((d) => { d.musicLayers.layers[key].gain = v; })}
              />
            </View>
          );
        })}
        <AudioSlider
          label="Weapon Riff Base Level"
          value={cfg.musicLayers.riffVol}
          min={0}
          max={2.5}
          step={0.05}
          defaultValue={FACTORY_AUDIO_CONFIG.musicLayers.riffVol}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicLayers.riffVol = v; })}
        />
        <AudioSlider
          label="Weapon Fire Heat Boost"
          value={cfg.musicLayers.riffHeat}
          min={0}
          max={2}
          step={0.05}
          defaultValue={FACTORY_AUDIO_CONFIG.musicLayers.riffHeat}
          onChange={(v) => AudioConfigStore.update((d) => { d.musicLayers.riffHeat = v; })}
        />
      </SectionCard>

      {/* Master Bus Mastering EQ & Dynamics */}
      <SectionCard
        title="Master Bus EQ, Limiter & Soft-Clipper"
        subtitle="Phone-speaker-safe mastering chain updated live on the AudioContext"
        icon="lorc/resonance"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.master, FACTORY_AUDIO_CONFIG.master)}
        onReset={() => AudioConfigStore.resetSection('master')}
      >
        <AudioSlider
          label="Master Trim Gain"
          value={cfg.master.gain}
          min={0}
          max={1.5}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.master.gain}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.gain = v; })}
        />
        <AudioSlider
          label="High-Pass Filter (Hz)"
          value={cfg.master.hpfHz}
          min={20}
          max={400}
          step={5}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.master.hpfHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.hpfHz = v; })}
        />
        <AudioSlider
          label="High-Pass Q"
          value={cfg.master.hpfQ}
          min={0.3}
          max={4}
          step={0.05}
          defaultValue={FACTORY_AUDIO_CONFIG.master.hpfQ}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.hpfQ = v; })}
        />
        <AudioSlider
          label="Presence EQ Center (Hz)"
          value={cfg.master.presenceHz}
          min={1000}
          max={8000}
          step={100}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.master.presenceHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.presenceHz = v; })}
        />
        <AudioSlider
          label="Presence EQ Gain (dB)"
          value={cfg.master.presenceGainDb}
          min={-12}
          max={9}
          step={0.5}
          unit=" dB"
          defaultValue={FACTORY_AUDIO_CONFIG.master.presenceGainDb}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.presenceGainDb = v; })}
        />
        <AudioSlider
          label="Presence EQ Q"
          value={cfg.master.presenceQ}
          min={0.3}
          max={4}
          step={0.1}
          defaultValue={FACTORY_AUDIO_CONFIG.master.presenceQ}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.presenceQ = v; })}
        />
        <AudioSlider
          label="Low-Pass Filter (Hz)"
          value={cfg.master.lpfHz}
          min={3000}
          max={20000}
          step={250}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.master.lpfHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.lpfHz = v; })}
        />
        <AudioSlider
          label="Limiter Threshold (dB)"
          value={cfg.master.limiterThreshold}
          min={-24}
          max={0}
          step={0.5}
          unit=" dB"
          defaultValue={FACTORY_AUDIO_CONFIG.master.limiterThreshold}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.limiterThreshold = v; })}
        />
        <AudioSlider
          label="Limiter Knee (dB)"
          value={cfg.master.limiterKnee}
          min={0}
          max={24}
          step={1}
          unit=" dB"
          defaultValue={FACTORY_AUDIO_CONFIG.master.limiterKnee}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.limiterKnee = v; })}
        />
        <AudioSlider
          label="Limiter Ratio"
          value={cfg.master.limiterRatio}
          min={1}
          max={20}
          step={1}
          format={(v) => `${Math.round(v)}:1`}
          defaultValue={FACTORY_AUDIO_CONFIG.master.limiterRatio}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.limiterRatio = v; })}
        />
        <AudioSlider
          label="Limiter Attack (s)"
          value={cfg.master.limiterAttack}
          min={0.0005}
          max={0.05}
          step={0.0005}
          unit=" s"
          defaultValue={FACTORY_AUDIO_CONFIG.master.limiterAttack}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.limiterAttack = v; })}
        />
        <AudioSlider
          label="Limiter Release (s)"
          value={cfg.master.limiterRelease}
          min={0.01}
          max={0.5}
          step={0.01}
          unit=" s"
          defaultValue={FACTORY_AUDIO_CONFIG.master.limiterRelease}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.limiterRelease = v; })}
        />
        <AudioSlider
          label="Soft-Clipper Drive"
          value={cfg.master.softClipDrive}
          min={0.4}
          max={3}
          step={0.05}
          defaultValue={FACTORY_AUDIO_CONFIG.master.softClipDrive}
          onChange={(v) => AudioConfigStore.update((d) => { d.master.softClipDrive = v; })}
        />
      </SectionCard>

      {/* Reverb & Echo Space */}
      <SectionCard
        title="Reverb Rooms & Tempo Echo"
        subtitle="Shared Hall Convolver, Tight SFX Room Convolver & Music Tempo Delay"
        icon="lorc/echo-ripples"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.space, FACTORY_AUDIO_CONFIG.space)}
        onReset={() => AudioConfigStore.resetSection('space')}
      >
        <AudioSlider
          label="Hall Reverb Length (s)"
          value={cfg.space.hallSeconds}
          min={0.2}
          max={4}
          step={0.05}
          unit=" s"
          defaultValue={FACTORY_AUDIO_CONFIG.space.hallSeconds}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.hallSeconds = v; })}
        />
        <AudioSlider
          label="Hall Reverb Wet Return"
          value={cfg.space.hallOutGain}
          min={0}
          max={1.4}
          step={0.02}
          defaultValue={FACTORY_AUDIO_CONFIG.space.hallOutGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.hallOutGain = v; })}
        />
        <AudioSlider
          label="SFX Room Length (s)"
          value={cfg.space.sfxRoomSeconds}
          min={0.08}
          max={1.5}
          step={0.02}
          unit=" s"
          defaultValue={FACTORY_AUDIO_CONFIG.space.sfxRoomSeconds}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.sfxRoomSeconds = v; })}
        />
        <AudioSlider
          label="SFX Room Wet Return"
          value={cfg.space.sfxRoomOutGain}
          min={0}
          max={1.4}
          step={0.02}
          defaultValue={FACTORY_AUDIO_CONFIG.space.sfxRoomOutGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.sfxRoomOutGain = v; })}
        />
        <AudioSlider
          label="SFX Room Send Scale"
          value={cfg.space.sfxRoomSendScale}
          min={0}
          max={0.8}
          step={0.01}
          defaultValue={FACTORY_AUDIO_CONFIG.space.sfxRoomSendScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.sfxRoomSendScale = v; })}
        />
        <AudioSlider
          label="SFX Hall Send Scale"
          value={cfg.space.sfxHallSendScale}
          min={0}
          max={1}
          step={0.02}
          defaultValue={FACTORY_AUDIO_CONFIG.space.sfxHallSendScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.sfxHallSendScale = v; })}
        />
        <AudioSlider
          label="Music Echo Feedback"
          value={cfg.space.musicEchoFeedback}
          min={0}
          max={0.8}
          step={0.02}
          defaultValue={FACTORY_AUDIO_CONFIG.space.musicEchoFeedback}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.musicEchoFeedback = v; })}
        />
        <AudioSlider
          label="Music Echo LP Tone (Hz)"
          value={cfg.space.musicEchoFilterHz}
          min={600}
          max={10000}
          step={100}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.space.musicEchoFilterHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.musicEchoFilterHz = v; })}
        />
        <AudioSlider
          label="Music Echo Delay (16th Steps)"
          value={cfg.space.musicEchoSteps}
          min={1}
          max={8}
          step={0.5}
          defaultValue={FACTORY_AUDIO_CONFIG.space.musicEchoSteps}
          onChange={(v) => AudioConfigStore.update((d) => { d.space.musicEchoSteps = v; })}
        />
        {(['room', 'hall', 'echo'] as const).map((sp) => (
          <View key={sp} style={st.layerBlock}>
            <AudioSlider
              compact
              label={`Music "${sp}" Reverb Send`}
              value={cfg.space.musicSends[sp][0]}
              min={0}
              max={1}
              step={0.02}
              defaultValue={FACTORY_AUDIO_CONFIG.space.musicSends[sp][0]}
              onChange={(v) => AudioConfigStore.update((d) => { d.space.musicSends[sp][0] = v; })}
            />
            <AudioSlider
              compact
              label={`Music "${sp}" Echo Send`}
              value={cfg.space.musicSends[sp][1]}
              min={0}
              max={1}
              step={0.02}
              defaultValue={FACTORY_AUDIO_CONFIG.space.musicSends[sp][1]}
              onChange={(v) => AudioConfigStore.update((d) => { d.space.musicSends[sp][1] = v; })}
            />
          </View>
        ))}
      </SectionCard>

      {/* Ducking Curves */}
      <SectionCard
        title="Sidechain Ducking Curves"
        subtitle="Control how hard Tier S/A impacts pump Music, Tier B/C SFX & Ambience"
        icon="lorc/big-wave"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.ducking, FACTORY_AUDIO_CONFIG.ducking)}
        onReset={() => AudioConfigStore.resetSection('ducking')}
      >
        <AudioSlider
          label="Music Duck Depth Scale"
          value={cfg.ducking.musicDuckScale}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.ducking.musicDuckScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.ducking.musicDuckScale = v; })}
        />
        <AudioSlider
          label="Music Duck Release Scale"
          value={cfg.ducking.musicDuckReleaseScale}
          min={0.25}
          max={2.5}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          defaultValue={FACTORY_AUDIO_CONFIG.ducking.musicDuckReleaseScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.ducking.musicDuckReleaseScale = v; })}
        />
        <AudioSlider
          label="SFX B/C Duck Depth Scale"
          value={cfg.ducking.sfxDuckScale}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.ducking.sfxDuckScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.ducking.sfxDuckScale = v; })}
        />
        <AudioSlider
          label="SFX B/C Duck Release Scale"
          value={cfg.ducking.sfxDuckReleaseScale}
          min={0.25}
          max={2.5}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          defaultValue={FACTORY_AUDIO_CONFIG.ducking.sfxDuckReleaseScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.ducking.sfxDuckReleaseScale = v; })}
        />
        <AudioSlider
          label="Ambience Duck Depth Scale"
          value={cfg.ducking.ambienceDuckScale}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.ducking.ambienceDuckScale}
          onChange={(v) => AudioConfigStore.update((d) => { d.ducking.ambienceDuckScale = v; })}
        />
      </SectionCard>

      {/* Offline Mix Health Check */}
      <SectionCard
        title="Offline Mix Health Check"
        subtitle="Bounce a 16s scripted Summit battle + Kill-Cam offline with your current settings"
        icon="delapouite/chart"
      >
        <TouchableOpacity
          testID="studio-check"
          onPress={runHealthCheck}
          disabled={checking}
          style={[st.checkBtn, checking && { opacity: 0.6 }]}
          accessibilityRole="button"
        >
          <Text style={st.checkBtnText}>
            {checking ? 'RENDERING MIX CHECK…' : 'RUN STEREO / PHONE-BAND LEVEL CHECK'}
          </Text>
        </TouchableOpacity>
        {report ? (
          <Text testID="studio-report" style={st.reportBox}>
            {report}
          </Text>
        ) : (
          <Text style={st.hintText}>
            Measures Stereo Peak, Mono-Sum Peak, Broadband RMS, and 300–5kHz Phone-Band RMS against 0 dBFS clipping.
          </Text>
        )}
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  col: { gap: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  layerBlock: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  checkBtn: {
    backgroundColor: STUDIO_COLORS.yellow,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: STUDIO_COLORS.ink,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  checkBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  reportBox: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    lineHeight: 17,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    borderRadius: 8,
    padding: 10,
  },
  hintText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    color: STUDIO_COLORS.muted,
  },
});
