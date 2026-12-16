/**
 * Tab 1: Mixer, Bus Volumes, 4 SFX Priority Tiers, 10 Music Layer Stems,
 * Master Bus EQ/Limiter/Soft-Clipper, Reverb/Echo Space, Ducking, and Offline Mix Check.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { renderOffline } from '@/audio';
import { chip } from '@/audio/chip';
import type { AutoBalanceProfileId, AutoBalanceProgress } from '@/audio/autoBalance';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import {
  AudioConfigStore, FACTORY_AUDIO_CONFIG, SONG_CATALOG, deepEqual,
  type AudioConfig, type MusicLayerKey,
} from '@/audio/config';
import { NO_ALERTS, type FightMood } from '@/audio/director';
import {
  AudioSlider, FieldSliders, GainToggleBlock, SectionCard, StudioActionBtn, StudioChip,
  ToggleRow, fmtMult, pct, studioSt, toDb, type NumericKey, type SliderField,
} from './AudioControls';

const AUTO_BALANCE_PROFILE_META: Readonly<Record<AutoBalanceProfileId, { label: string; description: string }>> = {
  cardFocus: { label: 'Card-Focus (Default)', description: 'Calm, spacious puzzle bed with crisp tactile card clicks & punchy hits.' },
  arcade: { label: 'Arcade Punch', description: 'Higher-energy soundtrack with bold battle hits and lively weapon stings.' },
  chill: { label: 'Chill Study', description: 'Soft, low-fatigue background groove for long relaxed sessions.' },
  sfxPriority: { label: 'SFX Priority', description: 'Lower music bed so every parry, hazard alert & weapon proc stands out.' },
};
const AUTO_BALANCE_PROFILE_ORDER: readonly AutoBalanceProfileId[] = ['cardFocus', 'arcade', 'chill', 'sfxPriority'];

const TIME_DOMAIN_LIMITER_KEYS = new Set<string>(['limiterAttack', 'limiterRelease']);
const ALL_LIMITER_KEYS = new Set<string>(['limiterThreshold', 'limiterKnee', 'limiterRatio', 'limiterAttack', 'limiterRelease']);

const LAYER_LABELS: readonly [MusicLayerKey, string, string][] = [
  ['lead', 'Lead Melody', 'Primary theme voice (pulse1 / vibes / kalimba / celesta)'],
  ['worldColour', 'World Colour Doubling', 'Biome signature instrument doubling lead at mid+ intensity'],
  ['counter', 'Counter-Melody (Flute)', 'Harmonic third-below flute counter-line at high intensity'],
  ['bass', 'Bass Line', '4-bit wavetable / pizz / strings bass groove'],
  ['subBass', 'Sub-Bass Weight', 'Sub-octave sine punch on root notes at mid+ intensity'],
  ['arp', 'Chord Arpeggio', 'Pulse2 16th-note chord shimmer (and camp harp roll)'],
  ['pad', 'Strings Pad', 'Sustained chord triad bed'],
  ['drums', 'Drum Kit', 'Kick, snare, hats, claps, tom fills, crashes & grooves'],
  ['weaponRiffs', 'Weapon Riffs (Spotlight)', 'Held Armory weapon riffs taking turns in the band'],
  ['evolutionLayer', 'Evolution Active Layer', 'Octave-up weapon riff + variant companion shimmer'],
];

const VOLUME_FIELDS: readonly SliderField<NumericKey<AudioConfig['volumes']>>[] = [
  { key: 'master', testID: 'studio-vol-master', label: 'Master Volume', min: 0, max: 1, step: 0.01, format: pct },
  { key: 'music', testID: 'studio-vol-music', label: 'Music Volume', min: 0, max: 1, step: 0.01, format: pct },
  { key: 'sfx', testID: 'studio-vol-sfx', label: 'Sound Effects Volume', min: 0, max: 1, step: 0.01, format: pct },
  { key: 'ambience', testID: 'studio-vol-ambience', label: 'Biome Ambience Volume', min: 0, max: 1, step: 0.01, format: pct },
];
const MUSIC_BALANCE_FIELDS: readonly SliderField<NumericKey<AudioConfig['musicBalance']>>[] = [
  { key: 'pocketHz', testID: 'studio-mb-pocket-hz', label: 'Music Midrange Pocket Frequency', min: 800, max: 8000, step: 100, unit: ' Hz' },
  { key: 'pocketQ', label: 'Music Midrange Pocket Q', min: 0.3, max: 4, step: 0.1 },
  { key: 'pocketGainDb', testID: 'studio-mb-pocket-db', label: 'Music Midrange Pocket Gain', min: -12, max: 6, step: 0.5, unit: ' dB' },
  { key: 'chipLeadLpfHz', testID: 'studio-mb-lead-lpf', label: 'Chip Lead Warmth Low-Pass (18 kHz = Off)', min: 1200, max: 18000, step: 200, unit: ' Hz' },
  { key: 'chipLeadTame', testID: 'studio-mb-lead-tame', label: 'Chip Lead High-Octave & Narrow-Duty Tame', min: 0, max: 1, step: 0.05, format: pct },
  { key: 'leadStackDuck', testID: 'studio-mb-stack-duck', label: 'Dynamic Lead Auto-Duck Under Stacked Layers', min: 0, max: 1, step: 0.05, format: pct },
];
const BUS_GAIN_FIELDS: readonly SliderField<NumericKey<AudioConfig['buses']>>[] = [
  { key: 'musicBusGain', label: 'Music Bus Base Gain', min: 0, max: 1.2, step: 0.01 },
  { key: 'sfxBusGain', label: 'SFX Bus Base Gain', min: 0, max: 1.2, step: 0.01 },
  { key: 'ambienceBusGain', label: 'Ambience Bus Base Gain', min: 0, max: 0.6, step: 0.01 },
];
const BUS_LIMIT_FIELDS: readonly SliderField<NumericKey<AudioConfig['buses']>>[] = [
  { key: 'maxVoices', label: 'Max Simultaneous Voices', min: 8, max: 128, step: 2 },
  { key: 'foldFreqHz', label: 'Pitch Fold Ceiling (Hz)', min: 800, max: 6000, step: 50, unit: ' Hz' },
  { key: 'maxOscFreqHz', label: 'Emergency Osc Ceiling (Hz)', min: 1500, max: 10000, step: 100, unit: ' Hz' },
];
const MASTER_FIELDS: readonly SliderField<NumericKey<AudioConfig['master']>>[] = [
  { key: 'gain', label: 'Master Trim Gain', min: 0, max: 1.5, step: 0.01 },
  { key: 'hpfHz', label: 'High-Pass Filter (Hz)', min: 20, max: 400, step: 5, unit: ' Hz' },
  { key: 'hpfQ', label: 'High-Pass Q', min: 0.3, max: 4, step: 0.05 },
  { key: 'presenceHz', label: 'Presence EQ Center (Hz)', min: 1000, max: 8000, step: 100, unit: ' Hz' },
  { key: 'presenceGainDb', label: 'Presence EQ Gain (dB)', min: -12, max: 9, step: 0.5, unit: ' dB' },
  { key: 'presenceQ', label: 'Presence EQ Q', min: 0.3, max: 4, step: 0.1 },
  { key: 'lpfHz', label: 'Low-Pass Filter (Hz)', min: 3000, max: 20000, step: 250, unit: ' Hz' },
  { key: 'limiterThreshold', label: 'Limiter Threshold (dB)', min: -24, max: 0, step: 0.5, unit: ' dB' },
  { key: 'limiterKnee', label: 'Limiter Knee (dB)', min: 0, max: 24, step: 1, unit: ' dB' },
  { key: 'limiterRatio', label: 'Limiter Ratio', min: 1, max: 20, step: 1, format: (v) => `${Math.round(v)}:1` },
  { key: 'limiterAttack', label: 'Limiter Attack (s)', min: 0.0005, max: 0.05, step: 0.0005, unit: ' s' },
  { key: 'limiterRelease', label: 'Limiter Release (s)', min: 0.01, max: 0.5, step: 0.01, unit: ' s' },
  { key: 'softClipDrive', label: 'Soft-Clipper Drive', min: 0.4, max: 3, step: 0.05 },
];
const SPACE_FIELDS: readonly SliderField<NumericKey<AudioConfig['space']>>[] = [
  { key: 'hallSeconds', label: 'Hall Reverb Length (s)', min: 0.2, max: 4, step: 0.05, unit: ' s' },
  { key: 'hallOutGain', label: 'Hall Reverb Wet Return', min: 0, max: 1.4, step: 0.02 },
  { key: 'sfxRoomSeconds', label: 'SFX Room Length (s)', min: 0.08, max: 1.5, step: 0.02, unit: ' s' },
  { key: 'sfxRoomOutGain', label: 'SFX Room Wet Return', min: 0, max: 1.4, step: 0.02 },
  { key: 'sfxRoomSendScale', label: 'SFX Room Send Scale', min: 0, max: 0.8, step: 0.01 },
  { key: 'sfxHallSendScale', label: 'SFX Hall Send Scale', min: 0, max: 1, step: 0.02 },
  { key: 'musicEchoFeedback', label: 'Music Echo Feedback', min: 0, max: 0.8, step: 0.02 },
  { key: 'musicEchoFilterHz', label: 'Music Echo LP Tone (Hz)', min: 600, max: 10000, step: 100, unit: ' Hz' },
  { key: 'musicEchoSteps', label: 'Music Echo Delay (16th Steps)', min: 1, max: 8, step: 0.5 },
];
const DUCKING_FIELDS: readonly SliderField<NumericKey<AudioConfig['ducking']>>[] = [
  { key: 'musicDuckScale', label: 'Music Duck Depth Scale', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'musicDuckReleaseScale', label: 'Music Duck Release Scale', min: 0.25, max: 2.5, step: 0.05, format: fmtMult },
  { key: 'sfxDuckScale', label: 'SFX B/C Duck Depth Scale', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'sfxDuckReleaseScale', label: 'SFX B/C Duck Release Scale', min: 0.25, max: 2.5, step: 0.05, format: fmtMult },
  { key: 'ambienceDuckScale', label: 'Ambience Duck Depth Scale', min: 0, max: 2, step: 0.05, format: pct },
];

/** 2nd-order digital biquad filter (RBJ Audio EQ Cookbook) for 300–5000 Hz phone-band RMS analysis. */
const biquadFilter = (input: Float32Array, sr: number, type: 'highpass' | 'lowpass', freq: number, q = 0.707): Float32Array => {
  const out = new Float32Array(input.length);
  const w0 = (2 * Math.PI * freq) / sr;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const b0 = (type === 'highpass' ? 1 + cos : 1 - cos) / 2;
  const b1 = type === 'highpass' ? -(1 + cos) : 1 - cos;
  const a0 = 1 + alpha;
  const [nb0, nb1, nb2, na1, na2] = [b0 / a0, b1 / a0, b0 / a0, (-2 * cos) / a0, (1 - alpha) / a0];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
  }
  return out;
};

export interface MixerTabProps { cfg: AudioConfig }

export const MixerTab: React.FC<MixerTabProps> = ({ cfg }) => {
  const [report, setReport] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [abProfile, setAbProfile] = useState<AutoBalanceProfileId>('cardFocus');
  const [abScope, setAbScope] = useState<'mix' | 'full'>('mix');
  const [abRunning, setAbRunning] = useState(false);
  const [abProgress, setAbProgress] = useState<AutoBalanceProgress | null>(null);
  const [abReport, setAbReport] = useState<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  const handleRunAutoBalance = async () => {
    setAbRunning(true);
    setAbReport(null);
    setAbProgress({ stage: 'Starting ITU-R BS.1770 K-weighted LUFS scan…', done: 0, total: 1 });
    try {
      const { runAutoBalance } = await import('@/audio/autoBalance');
      const res = await runAutoBalance({
        profile: abProfile, scope: abScope, baseConfig: AudioConfigStore.getDraft(),
        onProgress: (p) => { if (mountedRef.current) setAbProgress(p); },
      });
      if (!mountedRef.current) return;
      if (!res.ok) { setAbReport(res.error ?? 'Auto-balance failed.'); return; }
      AudioConfigStore.replace(res.config);
      setAbReport(res.summaryText);
    } catch (err) {
      if (mountedRef.current) setAbReport(`Auto-balance error: ${err instanceof Error ? err.message : 'Auto-balance failed.'}`);
    } finally {
      if (mountedRef.current) { setAbRunning(false); setAbProgress(null); }
    }
  };

  const runHealthCheck = async () => {
    setChecking(true);
    setReport('Rendering 16s stereo fight + mono-sum + 300–5kHz phone-band check…');
    try {
      const firstEvoId = WEAPON_EVOLUTIONS[0].id;
      const fight: FightMood = {
        arrangement: 'summit', boss: false, status: 'playing', paused: false, hearts: 4, maxHearts: 4,
        timeLeft: 120, timeTotal: 120, foeHp: 1, wave: 0, waves: 2, combo: 0, hotStreak: false,
        evolutions: [], evolutionEndsMs: Infinity, idleMs: 0, frozen: false,
        weapons: ['blast-powder', 'war-drum', 'mending-charm', 'snowball', 'greedy-chest'], alerts: NO_ALERTS,
      };
      const buf = await renderOffline({
        sampleRate: 44100, channels: 2,
        script: {
          seconds: 16,
          events: [
            { at: 0, mood: fight },
            { at: 2, run: (b) => b.payout({ combo: 1, tier: 0 }) },
            { at: 3, mood: { ...fight, combo: 4, foeHp: 0.6 }, run: (b) => { b.payout({ combo: 4, tier: 2 }); b.fire('blast-powder', 2); b.cue('blast', { slot: 3 }); b.cue('evoAlmost', { slot: 4 }); } },
            { at: 6, mood: { ...fight, combo: 8, foeHp: 0.15, evolutions: [firstEvoId], evolutionEndsMs: 20000 }, run: (b) => b.playCutInEvolve(firstEvoId) },
            { at: 9, run: (b) => { b.payout({ combo: 9, tier: 3, rainbow: true }); b.cue('coins', { amount: 12, slot: 4 }); b.cue('register', { slot: 9 }); } },
            { at: 12, mood: { ...fight, hearts: 1, timeLeft: 5, foeHp: 0.1 }, run: (b) => b.cue('hurt') },
            { at: 14, run: (b) => { b.playKillCamRiser(); b.playKillCamShatter(280); } },
          ],
        },
      });
      if (!mountedRef.current) return;
      if (!buf) { setReport('OfflineAudioContext unavailable on this runtime.'); return; }
      const ch0 = buf.getChannelData(0);
      const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
      const mono = new Float32Array(buf.length);
      let stereoPeak = 0, monoPeak = 0, sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        const l = ch0[i], r = ch1[i], m = 0.5 * (l + r);
        stereoPeak = Math.max(stereoPeak, Math.abs(l), Math.abs(r));
        monoPeak = Math.max(monoPeak, Math.abs(m));
        sumSq += l * l + r * r;
        mono[i] = m;
      }
      const rms = Math.sqrt(sumSq / (buf.length * 2));
      const phone = biquadFilter(biquadFilter(mono, buf.sampleRate, 'highpass', 300), buf.sampleRate, 'lowpass', 5000);
      let phoneSum = 0;
      for (let i = 0; i < phone.length; i++) phoneSum += phone[i] * phone[i];
      const phoneRms = Math.sqrt(phoneSum / Math.max(1, phone.length));
      const clip = stereoPeak < 1 && monoPeak < 1 ? 'NO CLIPPING' : 'CLIPS (>0 dBFS)';
      setReport(
        `Stereo Peak ${stereoPeak.toFixed(3)} (${toDb(stereoPeak)} dB) · Mono Peak ${monoPeak.toFixed(3)} (${toDb(monoPeak)} dB)\n` +
        `Broadband RMS ${rms.toFixed(3)} (${toDb(rms)} dB) · Phone 300–5kHz RMS ${phoneRms.toFixed(3)} (${toDb(phoneRms)} dB) · ${buf.duration.toFixed(1)}s · ${clip}`
      );
    } catch (err) {
      if (mountedRef.current) setReport(`Health check error: ${err instanceof Error ? err.message : 'Mix health check failed.'}`);
    } finally {
      if (mountedRef.current) setChecking(false);
    }
  };

  const activeSong = cfg.soundtrack.activeSong;
  const activeSongMeta = SONG_CATALOG[activeSong] ?? SONG_CATALOG.classic;
  const songOv = cfg.soundtrack.songOverrides[activeSong] ?? { gain: 1, bpmScale: 1 };
  const defSongOv = FACTORY_AUDIO_CONFIG.soundtrack.songOverrides[activeSong] ?? { gain: 1, bpmScale: 1 };
  const limiterMode = chip.masterLimiterMode;
  const visibleMasterFields = limiterMode === 'compressor'
    ? MASTER_FIELDS
    : limiterMode === 'shaper'
      ? MASTER_FIELDS.filter((f) => !TIME_DOMAIN_LIMITER_KEYS.has(f.key))
      : MASTER_FIELDS.filter((f) => !ALL_LIMITER_KEYS.has(f.key));

  return (
    <View style={studioSt.col}>
      <SectionCard title="Output Volumes" subtitle="Master, Music, Sound Effects & Biome Ambience (0–100%)" icon="delapouite/sound-on" modified={!deepEqual(cfg.volumes, FACTORY_AUDIO_CONFIG.volumes)} onReset={() => AudioConfigStore.resetSection('volumes')}>
        <FieldSliders data={cfg.volumes} defaults={FACTORY_AUDIO_CONFIG.volumes} fields={VOLUME_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.volumes[k] = v; })} />
      </SectionCard>

      <SectionCard
        testID="mixer-synthwave-section" title="Synthwave Soundtrack Engine"
        subtitle={`Active: ${activeSongMeta.title} (${activeSongMeta.bpm} BPM · ${activeSongMeta.keyLabel}) — pitch shifts, snare & per-song trims`}
        icon="lorc/resonance" modified={!deepEqual(cfg.soundtrack, FACTORY_AUDIO_CONFIG.soundtrack)} onReset={() => AudioConfigStore.resetSection('soundtrack')}
      >
        <ToggleRow testID="mixer-toggle-pitch-shift" label="Dynamic Pitch Shifts" subtitle="Lift song key during intense streaks & evolutions" value={cfg.soundtrack.dynamicPitchShift} modified={cfg.soundtrack.dynamicPitchShift !== FACTORY_AUDIO_CONFIG.soundtrack.dynamicPitchShift} onChange={(on) => AudioConfigStore.setDynamicPitchShift(on)} />
        <ToggleRow testID="mixer-toggle-overworld-snare" label="Overworld Light Snare (Beats 2 & 4)" subtitle="Soft brush snare on beats 2 & 4 in calm overworld screens" value={cfg.soundtrack.overworldLightSnare} modified={cfg.soundtrack.overworldLightSnare !== FACTORY_AUDIO_CONFIG.soundtrack.overworldLightSnare} onChange={(on) => AudioConfigStore.setOverworldLightSnare(on)} />
        <AudioSlider testID="mixer-sidechain-depth" label="Sidechain Pump Depth" value={cfg.soundtrack.sidechainDepth} min={0} max={1.5} step={0.05} defaultValue={FACTORY_AUDIO_CONFIG.soundtrack.sidechainDepth} format={pct} onChange={(v) => AudioConfigStore.update((d) => { d.soundtrack.sidechainDepth = v; })} />
        <AudioSlider testID="mixer-song-gain" label={`${activeSongMeta.title} Master Trim`} value={songOv.gain} min={0.4} max={1.5} step={0.05} defaultValue={defSongOv.gain} format={pct} onChange={(v) => AudioConfigStore.update((d) => { d.soundtrack.songOverrides[activeSong].gain = v; })} />
        <AudioSlider testID="mixer-song-tempo" label={`${activeSongMeta.title} Tempo Trim`} value={songOv.bpmScale} min={0.8} max={1.2} step={0.02} defaultValue={defSongOv.bpmScale} format={(v) => `${v.toFixed(2)}× (${Math.round(activeSongMeta.bpm * v)} BPM)`} onChange={(v) => AudioConfigStore.update((d) => { d.soundtrack.songOverrides[activeSong].bpmScale = v; })} />
      </SectionCard>

      <SectionCard
        title="Algorithmic Auto-Balance (K-Weighted LUFS)"
        subtitle="Renders every world lead, music stem, SFX tier (and optionally all 64 weapons) offline, measures perceptual ITU-R BS.1770 loudness + 2–5 kHz harshness, and solves clean mix levels automatically"
        icon="delapouite/sparkles"
      >
        <View style={studioSt.wrap}>
          {AUTO_BALANCE_PROFILE_ORDER.map((id) => (
            <StudioChip key={id} testID={`studio-autobalance-profile-${id}`} label={AUTO_BALANCE_PROFILE_META[id].label} small active={abProfile === id} accent={abProfile === id ? 'yellow' : 'ink'} onPress={() => setAbProfile(id)} />
          ))}
        </View>
        <Text style={studioSt.hintText}>{AUTO_BALANCE_PROFILE_META[abProfile].description}</Text>
        <View style={studioSt.wrap}>
          <StudioChip testID="studio-autobalance-scope-mix" label="Worlds + Stems + Tiers (~1.5s)" small active={abScope === 'mix'} accent={abScope === 'mix' ? 'teal' : 'ink'} onPress={() => setAbScope('mix')} />
          <StudioChip testID="studio-autobalance-scope-full" label="Full + All 64 Weapons (~4s)" small active={abScope === 'full'} accent={abScope === 'full' ? 'teal' : 'ink'} onPress={() => setAbScope('full')} />
        </View>
        <StudioActionBtn
          testID="studio-autobalance-run" disabled={abRunning} onPress={handleRunAutoBalance}
          label={abRunning && abProgress ? `CALIBRATING (${abProgress.done}/${abProgress.total}): ${abProgress.stage}` : `AUTO-BALANCE MIX — ${AUTO_BALANCE_PROFILE_META[abProfile].label.toUpperCase()}`}
        />
        {abReport ? (
          <View style={studioSt.col}>
            <Text testID="studio-autobalance-report" style={studioSt.monoBox}>{abReport}</Text>
            <Text style={studioSt.hintText}>Applied live to your draft (your Master/Music/SFX volume sliders were kept intact). Use A/B Compare above to audition vs Factory, then Save or Copy JSON.</Text>
          </View>
        ) : null}
      </SectionCard>

      <SectionCard title="Music Clarity, SFX Pocket & Lead Control" subtitle="Carves a midrange pocket in the music bus for card/combat SFX, softens piercing square leads, and auto-dips lead when multiple layers stack" icon="delapouite/speedometer" modified={!deepEqual(cfg.musicBalance, FACTORY_AUDIO_CONFIG.musicBalance)} onReset={() => AudioConfigStore.resetSection('musicBalance')}>
        <FieldSliders data={cfg.musicBalance} defaults={FACTORY_AUDIO_CONFIG.musicBalance} fields={MUSIC_BALANCE_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.musicBalance[k] = v; })} />
      </SectionCard>

      <SectionCard title="Bus Calibration, SFX Priority Tiers & Polyphony" subtitle="Internal bus headroom, 4-tier priority hierarchy (S/A/B/C), voice cap & pitch folding" icon="skoll/sound-waves" modified={!deepEqual(cfg.buses, FACTORY_AUDIO_CONFIG.buses)} onReset={() => AudioConfigStore.resetSection('buses')}>
        <FieldSliders data={cfg.buses} defaults={FACTORY_AUDIO_CONFIG.buses} fields={BUS_GAIN_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.buses[k] = v; })} />
        {(['S', 'A', 'B', 'C'] as const).map((tier) => (
          <AudioSlider key={tier} label={`SFX Tier ${tier} Gain`} value={cfg.buses.sfxTierGains[tier]} min={0} max={2} step={0.01} defaultValue={FACTORY_AUDIO_CONFIG.buses.sfxTierGains[tier]} format={pct} onChange={(v) => AudioConfigStore.update((d) => { d.buses.sfxTierGains[tier] = v; })} />
        ))}
        <FieldSliders data={cfg.buses} defaults={FACTORY_AUDIO_CONFIG.buses} fields={BUS_LIMIT_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.buses[k] = v; })} />
      </SectionCard>

      <SectionCard title="Music Layer Stems (10 Channels)" subtitle="Mute or trim every adaptive soundtrack layer individually (0–200%)" icon="delapouite/harp" modified={!deepEqual(cfg.musicLayers, FACTORY_AUDIO_CONFIG.musicLayers)} onReset={() => AudioConfigStore.resetSection('musicLayers')}>
        {LAYER_LABELS.map(([key, label, desc]) => {
          const item = cfg.musicLayers.layers[key];
          const def = FACTORY_AUDIO_CONFIG.musicLayers.layers[key];
          return (
            <GainToggleBlock
              key={key} testID={`studio-layer-${key}`} label={label} subtitle={desc} sliderLabel={`${label} Trim`}
              enabled={item.enabled} gain={item.gain} defaultGain={def.gain} step={0.02} modified={!deepEqual(item, def)}
              onToggle={(on) => AudioConfigStore.update((d) => { d.musicLayers.layers[key].enabled = on; })}
              onGain={(v) => AudioConfigStore.update((d) => { d.musicLayers.layers[key].gain = v; })}
            />
          );
        })}
        <AudioSlider label="Weapon Riff Base Level" value={cfg.musicLayers.riffVol} min={0} max={2.5} step={0.05} defaultValue={FACTORY_AUDIO_CONFIG.musicLayers.riffVol} onChange={(v) => AudioConfigStore.update((d) => { d.musicLayers.riffVol = v; })} />
        <AudioSlider label="Weapon Fire Heat Boost" value={cfg.musicLayers.riffHeat} min={0} max={2} step={0.05} defaultValue={FACTORY_AUDIO_CONFIG.musicLayers.riffHeat} onChange={(v) => AudioConfigStore.update((d) => { d.musicLayers.riffHeat = v; })} />
      </SectionCard>

      <SectionCard title="Master Bus EQ, Limiter & Soft-Clipper" subtitle="Phone-speaker-safe mastering chain updated live on the AudioContext" icon="lorc/resonance" collapsible defaultExpanded={false} modified={!deepEqual(cfg.master, FACTORY_AUDIO_CONFIG.master)} onReset={() => AudioConfigStore.resetSection('master')}>
        {limiterMode !== 'compressor' ? (
          <Text testID="studio-limiter-fallback-note" style={studioSt.hintText}>
            {limiterMode === 'shaper'
              ? 'Native soft-limiter curve active (4096-pt 2× oversampled threshold/knee/ratio); time-domain attack/release sliders are hidden on this runtime.'
              : 'Hardware DynamicsCompressorNode & WaveShaperNode unavailable on this runtime; safety headroom trim active.'}
          </Text>
        ) : null}
        <FieldSliders data={cfg.master} defaults={FACTORY_AUDIO_CONFIG.master} fields={visibleMasterFields} onField={(k, v) => AudioConfigStore.update((d) => { d.master[k] = v; })} />
      </SectionCard>

      <SectionCard title="Reverb Rooms & Tempo Echo" subtitle="Shared Hall Convolver, Tight SFX Room Convolver & Music Tempo Delay" icon="lorc/echo-ripples" collapsible defaultExpanded={false} modified={!deepEqual(cfg.space, FACTORY_AUDIO_CONFIG.space)} onReset={() => AudioConfigStore.resetSection('space')}>
        <FieldSliders data={cfg.space} defaults={FACTORY_AUDIO_CONFIG.space} fields={SPACE_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.space[k] = v; })} />
        {(['room', 'hall', 'echo'] as const).map((sp) => (
          <View key={sp} style={studioSt.borderedRow}>
            <AudioSlider compact label={`Music "${sp}" Reverb Send`} value={cfg.space.musicSends[sp][0]} min={0} max={1} step={0.02} defaultValue={FACTORY_AUDIO_CONFIG.space.musicSends[sp][0]} onChange={(v) => AudioConfigStore.update((d) => { d.space.musicSends[sp][0] = v; })} />
            <AudioSlider compact label={`Music "${sp}" Echo Send`} value={cfg.space.musicSends[sp][1]} min={0} max={1} step={0.02} defaultValue={FACTORY_AUDIO_CONFIG.space.musicSends[sp][1]} onChange={(v) => AudioConfigStore.update((d) => { d.space.musicSends[sp][1] = v; })} />
          </View>
        ))}
      </SectionCard>

      <SectionCard title="Sidechain Ducking Curves" subtitle="Control how hard Tier S/A impacts pump Music, Tier B/C SFX & Ambience" icon="lorc/big-wave" collapsible defaultExpanded={false} modified={!deepEqual(cfg.ducking, FACTORY_AUDIO_CONFIG.ducking)} onReset={() => AudioConfigStore.resetSection('ducking')}>
        <FieldSliders data={cfg.ducking} defaults={FACTORY_AUDIO_CONFIG.ducking} fields={DUCKING_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.ducking[k] = v; })} />
      </SectionCard>

      <SectionCard title="Offline Mix Health Check" subtitle="Bounce a 16s scripted Summit battle + Kill-Cam offline with your current settings" icon="delapouite/chart">
        <StudioActionBtn testID="studio-check" disabled={checking} onPress={runHealthCheck} label={checking ? 'RENDERING MIX CHECK…' : 'RUN STEREO / PHONE-BAND LEVEL CHECK'} />
        {report ? (
          <Text testID="studio-report" style={studioSt.monoBox}>{report}</Text>
        ) : (
          <Text style={studioSt.hintText}>Measures Stereo Peak, Mono-Sum Peak, Broadband RMS, and 300–5kHz Phone-Band RMS against 0 dBFS clipping.</Text>
        )}
      </SectionCard>
    </View>
  );
};
