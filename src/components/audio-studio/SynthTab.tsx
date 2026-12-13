/**
 * Tab 6: Deep Synth Designer — 29 Melodic Instrument Patches (playable keyboard),
 * 24 Drum Synth Voices + 3 Trailer One-Shots (4-beat loop), and 4 Biome Ambience Profiles.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { unlockAudio, type AmbienceBiome, type AmbienceKind } from '@/audio';
import { chip, noteToFreq, type Duty, type Patch, type Space } from '@/audio/chip';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, deepEqual, type AudioConfig } from '@/audio/config';
import {
  DRUM_IDS, INSTRUMENT_IDS, INSTRUMENT_NAMES, downlifter, drum, note, riser, subDrop,
  type DrumId, type InstrumentId,
} from '@/audio/instruments';
import { useAppActive } from '@/hooks/useAppActive';
import { MONO_FONT } from '@/utils/fonts';
import { registerInterval } from '@/utils/perfWatchdog';
import {
  AudioSlider, ChipGroup, DUTY_OPTS, FILTER_TYPE_OPTS, FieldSliders, STUDIO_COLORS, STUDIO_WORLDS,
  SectionCard, SegmentedPicker, StudioChip, ToggleRow, pct, studioSt,
  type NumericKey, type SliderField,
} from './AudioControls';

const KEYBOARD_NOTES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'E5', 'G5'] as const;
const OSC_OPTS = [
  { value: 'sine', label: 'sine' }, { value: 'triangle', label: 'triangle' }, { value: 'sawtooth', label: 'sawtooth' },
  { value: 'square', label: 'square' }, { value: 'pulse', label: 'pulse' }, { value: 'wave', label: 'wave (4-bit)' },
] as const;
const SPACE_OPTS = [
  { value: 'dry', label: 'dry' }, { value: 'room', label: 'room' },
  { value: 'sfxRoom', label: 'sfxRoom' }, { value: 'hall', label: 'hall' }, { value: 'echo', label: 'echo' },
] as const;
const DRUM_SPACE_OPTS = [{ value: 'default', label: 'default' }, ...SPACE_OPTS] as const;
const AMB_KINDS: readonly AmbienceKind[] = ['meadowAir', 'woodlandBreeze', 'campfire', 'mountainWind'];
const AMB_BIOMES: readonly AmbienceBiome[] = STUDIO_WORLDS;

const ADSR_FIELDS: readonly SliderField<NumericKey<Patch>>[] = [
  { key: 'a', label: 'Attack (s)', min: 0.0005, max: 0.6, step: 0.002, unit: ' s' },
  { key: 'd', label: 'Decay (s)', min: 0.01, max: 3, step: 0.02, unit: ' s' },
  { key: 's', label: 'Sustain (0 = plucked)', min: 0, max: 1, step: 0.05 },
  { key: 'r', label: 'Release (s)', min: 0.01, max: 2, step: 0.01, unit: ' s' },
];
const FM_FIELDS: readonly SliderField<NumericKey<NonNullable<Patch['fm']>>>[] = [
  { key: 'ratio', label: 'FM Modulator Ratio', min: 0.5, max: 12, step: 0.1 },
  { key: 'index', label: 'FM Modulation Index', min: 0.05, max: 8, step: 0.05 },
  { key: 'decay', label: 'FM Decay (s)', min: 0.01, max: 1.5, step: 0.01, unit: ' s' },
];

type DrumCfg = AudioConfig['drums']['voices'][DrumId];
const DRUM_TONE_FIELDS: readonly SliderField<NumericKey<DrumCfg>>[] = [
  { key: 'gain', label: 'Drum Gain', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'pitchStart', label: 'Tone Start Pitch (Hz · 0=off)', min: 0, max: 5000, step: 10, unit: ' Hz' },
  { key: 'pitchEnd', label: 'Tone End Pitch / Slide (Hz)', min: 0, max: 3000, step: 5, unit: ' Hz' },
  { key: 'toneDecay', label: 'Tone Decay (s)', min: 0.01, max: 1.5, step: 0.01, unit: ' s' },
  { key: 'toneVol', label: 'Tone Level', min: 0, max: 1.5, step: 0.02 },
  { key: 'noiseVol', label: 'Noise Level (0=off)', min: 0, max: 1.5, step: 0.02 },
  { key: 'noiseDur', label: 'Noise Duration (s)', min: 0.01, max: 2, step: 0.01, unit: ' s' },
  { key: 'noiseFilter', label: 'Noise Filter (Hz)', min: 100, max: 12000, step: 100, unit: ' Hz' },
  { key: 'noiseSweepTo', label: 'Noise Sweep To (Hz · 0=static)', min: 0, max: 12000, step: 100, unit: ' Hz' },
];
const DRUM_FM_FIELDS: readonly SliderField<NumericKey<DrumCfg>>[] = [
  { key: 'fmRatio', label: 'FM Ratio (0=off)', min: 0, max: 10, step: 0.1 },
  { key: 'fmIndex', label: 'FM Index', min: 0, max: 8, step: 0.1 },
];

type AmbCfg = AudioConfig['ambience']['profiles'][AmbienceKind];
const AMB_FIELDS: readonly SliderField<NumericKey<AmbCfg>>[] = [
  { key: 'filterHz', label: 'Filter Frequency (Hz)', min: 100, max: 4000, step: 20, unit: ' Hz' },
  { key: 'filterQ', label: 'Filter Q', min: 0.3, max: 6, step: 0.1 },
  { key: 'lfoHz', label: 'Wind LFO Rate (Hz)', min: 0.02, max: 2, step: 0.02, unit: ' Hz' },
  { key: 'lfoDepth', label: 'Wind LFO Depth', min: 0, max: 0.9, step: 0.02, format: pct },
  { key: 'gain', label: 'Profile Gain', min: 0, max: 2, step: 0.02, format: pct },
];
const CRACKLE_FIELDS: readonly SliderField<NumericKey<AmbCfg>>[] = [
  { key: 'crackleGain', label: 'Crackle Gain', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'crackleHz', label: 'Crackle Bandpass (Hz)', min: 800, max: 8000, step: 100, unit: ' Hz' },
];

export interface SynthTabProps {
  cfg: AudioConfig;
  activeAmbience: AmbienceBiome | null;
  onToggleAmbience: (biome: AmbienceBiome | null) => void;
}

export const SynthTab: React.FC<SynthTabProps> = ({ cfg, activeAmbience, onToggleAmbience }) => {
  const appActive = useAppActive();
  const [selectedInst, setSelectedInst] = useState<InstrumentId>('bell');
  const [selectedDrum, setSelectedDrum] = useState<DrumId>('kick');
  const [drumLooping, setDrumLooping] = useState(false);
  const [selectedAmb, setSelectedAmb] = useState<AmbienceKind>('meadowAir');

  const instPatch = cfg.instruments[selectedInst];
  const instDef = FACTORY_AUDIO_CONFIG.instruments[selectedInst];
  const drumCfg = cfg.drums.voices[selectedDrum];
  const drumDef = FACTORY_AUDIO_CONFIG.drums.voices[selectedDrum];
  const ambProf = cfg.ambience.profiles[selectedAmb];
  const ambDef = FACTORY_AUDIO_CONFIG.ambience.profiles[selectedAmb];

  useEffect(() => {
    if (!drumLooping || !appActive) return;
    const stopTrack = registerInterval('AudioStudio.drumLoop');
    const id = setInterval(() => { if (chip.ensure()) drum(selectedDrum, chip.now + 0.01, 1, 'sfx', 0, false, 'A'); }, 320);
    return () => { clearInterval(id); stopTrack(); };
  }, [drumLooping, selectedDrum, appActive]);

  const playKey = (n: string) => { unlockAudio(); if (chip.ensure()) note(selectedInst, noteToFreq(n), chip.now + 0.01, 0.45, { vol: 0.9, bus: 'sfx', tier: 'A' }); };
  const playChord = () => {
    unlockAudio();
    if (!chip.ensure()) return;
    const t = chip.now + 0.01;
    ['C4', 'E4', 'G4', 'C5'].forEach((n, i) => note(selectedInst, noteToFreq(n), t + i * 0.055, 0.7, { vol: 0.75, bus: 'sfx', tier: 'A' }));
  };
  const hitDrum = () => { unlockAudio(); if (chip.ensure()) drum(selectedDrum, chip.now + 0.01, 1, 'sfx', 0, false, 'A'); };

  const patchInst = (fn: (p: Patch) => void) => AudioConfigStore.update((d) => { fn(d.instruments[selectedInst]); });
  const patchDrum = (fn: (dc: DrumCfg) => void) => AudioConfigStore.update((d) => { fn(d.drums.voices[selectedDrum]); });
  const patchAmb = (fn: (ap: AmbCfg) => void) => AudioConfigStore.update((d) => { fn(d.ambience.profiles[selectedAmb]); });

  return (
    <View style={studioSt.col}>
      <SectionCard title={`Synth Instrument Patches (${INSTRUMENT_IDS.length})`} subtitle="Play the mini keyboard while sculpting oscillator, ADSR, FM, low-pass filter & harmonic partials" icon="lorc/resonance" modified={!deepEqual(cfg.instruments, FACTORY_AUDIO_CONFIG.instruments)} onReset={() => AudioConfigStore.resetSection('instruments')}>
        <View style={studioSt.wrap}>
          {INSTRUMENT_IDS.map((id) => (
            <StudioChip key={id} label={`${INSTRUMENT_NAMES[id]}${!deepEqual(cfg.instruments[id], FACTORY_AUDIO_CONFIG.instruments[id]) ? '*' : ''}`} small active={selectedInst === id} accent={selectedInst === id ? 'yellow' : 'ink'} onPress={() => setSelectedInst(id)} />
          ))}
        </View>

        <View style={st.keyboardBox}>
          <View style={studioSt.itemTop}>
            <Text style={studioSt.itemName}>{`${INSTRUMENT_NAMES[selectedInst]} (${selectedInst})`}</Text>
            <View style={studioSt.btnCluster}>
              <StudioChip label="Play Chord" small accent="teal" onPress={playChord} />
              {!deepEqual(instPatch, instDef) ? <StudioChip label="Reset Patch" small accent="red" onPress={() => AudioConfigStore.update((d) => { d.instruments[selectedInst] = { ...instDef }; })} /> : null}
            </View>
          </View>
          <View style={st.keysRow}>
            {KEYBOARD_NOTES.map((n) => (
              <TouchableOpacity key={n} testID={`studio-key-${n}`} onPress={() => playKey(n)} style={st.pianoKey} accessibilityRole="button" accessibilityLabel={`Play ${n} on ${selectedInst}`}>
                <Text style={st.pianoKeyText}>{n}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={studioSt.subPanel}>
          <SegmentedPicker label="Oscillator Waveform" options={OSC_OPTS} value={instPatch.osc} onChange={(v) => patchInst((p) => { p.osc = v as Patch['osc']; })} />
          {instPatch.osc === 'pulse' ? <SegmentedPicker label="Pulse Duty Cycle" options={DUTY_OPTS} value={String(instPatch.duty ?? 0.5)} onChange={(v) => patchInst((p) => { p.duty = Number(v) as Duty; })} /> : null}
          <SegmentedPicker label="Default Space" options={SPACE_OPTS} value={instPatch.space ?? 'dry'} onChange={(v) => patchInst((p) => { p.space = v as Space; })} />
          <AudioSlider label="Patch Volume" value={instPatch.vol} min={0.01} max={1} step={0.01} defaultValue={instDef.vol} onChange={(v) => patchInst((p) => { p.vol = v; })} />
          <AudioSlider label="Unison Detune (cents)" value={instPatch.detune ?? 0} min={0} max={50} step={1} unit=" ct" defaultValue={instDef.detune ?? 0} onChange={(v) => patchInst((p) => { p.detune = v > 0 ? v : undefined; })} />
          <AudioSlider label="Vibrato Depth" value={instPatch.vibrato ?? 0} min={0} max={0.04} step={0.001} defaultValue={instDef.vibrato ?? 0} onChange={(v) => patchInst((p) => { p.vibrato = v > 0 ? v : undefined; })} />

          <Text style={studioSt.subHeading}>ADSR ENVELOPE</Text>
          <FieldSliders compact data={instPatch} defaults={instDef} fields={ADSR_FIELDS} onField={(k, v) => patchInst((p) => { p[k] = v; })} />

          <ToggleRow label="FM Modulation" value={Boolean(instPatch.fm)} onChange={(on) => patchInst((p) => { p.fm = on ? { ratio: 3, index: 1.2, decay: 0.15 } : undefined; })} />
          {instPatch.fm ? <FieldSliders compact data={instPatch.fm} defaults={instDef.fm} fields={FM_FIELDS} onField={(k, v) => patchInst((p) => { if (p.fm) p.fm[k] = v; })} /> : null}

          <ToggleRow label="Low-Pass Filter" value={Boolean(instPatch.lp)} onChange={(on) => patchInst((p) => { p.lp = on ? { hz: 2400, q: 0.7 } : undefined; })} />
          {instPatch.lp ? (
            <>
              <ToggleRow label="Key-Track Cutoff (hz × note freq)" value={Boolean(instPatch.lp.track)} onChange={(on) => patchInst((p) => { if (!p.lp) return; p.lp.track = on || undefined; p.lp.hz = on ? 3 : 2400; })} />
              <AudioSlider
                compact label={instPatch.lp.track ? 'LP Cutoff Multiplier (× freq)' : 'LP Cutoff (Hz)'}
                value={instPatch.lp.hz} min={instPatch.lp.track ? 0.5 : 150} max={instPatch.lp.track ? 12 : 16000}
                step={instPatch.lp.track ? 0.1 : 50} unit={instPatch.lp.track ? '×' : ' Hz'}
                defaultValue={instDef.lp && Boolean(instDef.lp.track) === Boolean(instPatch.lp.track) ? instDef.lp.hz : instPatch.lp.track ? 3 : 2400}
                onChange={(v) => patchInst((p) => { if (p.lp) p.lp.hz = v; })}
              />
              <AudioSlider compact label="LP Resonance (Q)" value={instPatch.lp.q ?? 0.7} min={0.3} max={8} step={0.1} defaultValue={instDef.lp?.q ?? 0.7} onChange={(v) => patchInst((p) => { if (p.lp) p.lp.q = v; })} />
              <AudioSlider compact label="LP Envelope Depth" value={instPatch.lp.env ?? 0} min={0} max={8} step={0.2} defaultValue={instDef.lp?.env ?? 0} onChange={(v) => patchInst((p) => { if (p.lp) p.lp.env = v > 0 ? v : undefined; })} />
              {instPatch.lp.env ? <AudioSlider compact label="LP Envelope Decay (s)" value={instPatch.lp.decay ?? 0.15} min={0.01} max={1.5} step={0.01} unit=" s" defaultValue={instDef.lp?.decay ?? 0.15} onChange={(v) => patchInst((p) => { if (p.lp) p.lp.decay = v; })} /> : null}
            </>
          ) : null}

          <View style={studioSt.itemTop}>
            <Text style={studioSt.subHeading}>HARMONIC PARTIALS ({instPatch.partials?.length ?? 0})</Text>
            <StudioChip label="+ Add Partial" small onPress={() => patchInst((p) => { const list = p.partials ? [...p.partials] : []; if (list.length < 6) list.push([list.length + 2, 0.25]); p.partials = list; })} />
          </View>
          {(instPatch.partials ?? []).map(([ratio, gain], idx) => (
            <View key={idx} style={st.partialRow}>
              <View style={{ flex: 1 }}>
                <AudioSlider compact label={`Partial #${idx + 1} Ratio`} value={ratio} min={1} max={12} step={0.5} onChange={(v) => patchInst((p) => { if (p.partials?.[idx]) p.partials[idx][0] = v; })} />
                <AudioSlider compact label={`Partial #${idx + 1} Gain`} value={gain} min={0.02} max={1} step={0.02} onChange={(v) => patchInst((p) => { if (p.partials?.[idx]) p.partials[idx][1] = v; })} />
              </View>
              <StudioChip label="Del" small accent="red" onPress={() => patchInst((p) => { if (!p.partials) return; const next = p.partials.filter((_, i) => i !== idx); p.partials = next.length > 0 ? next : undefined; })} />
            </View>
          ))}
        </View>
      </SectionCard>

      <SectionCard title={`Drum Kit & Trailer One-Shots (${DRUM_IDS.length} + 3)`} subtitle="Sculpt pitch sweeps, noise filters, FM clang & space on every drum voice" icon="delapouite/drum" collapsible defaultExpanded={false} modified={!deepEqual(cfg.drums, FACTORY_AUDIO_CONFIG.drums)} onReset={() => AudioConfigStore.resetSection('drums')}>
        <View style={studioSt.wrap}>
          {DRUM_IDS.map((id) => (
            <StudioChip key={id} label={`${id}${!deepEqual(cfg.drums.voices[id], FACTORY_AUDIO_CONFIG.drums.voices[id]) ? '*' : ''}`} small active={selectedDrum === id} accent={selectedDrum === id ? 'yellow' : 'ink'} onPress={() => setSelectedDrum(id)} />
          ))}
        </View>

        <View style={studioSt.subPanel}>
          <View style={studioSt.itemTop}>
            <Text style={studioSt.itemName}>{selectedDrum}</Text>
            <View style={studioSt.btnCluster}>
              <StudioChip label="HIT PAD" small accent="yellow" onPress={hitDrum} />
              <StudioChip label={drumLooping ? 'Stop Loop' : '4-Beat Loop'} small accent="teal" active={drumLooping} onPress={() => { unlockAudio(); setDrumLooping((v) => !v); }} />
            </View>
          </View>
          <ToggleRow label="Drum Voice Enabled" value={drumCfg.enabled} modified={drumCfg.enabled !== drumDef.enabled} onChange={(on) => patchDrum((dc) => { dc.enabled = on; })} />
          <FieldSliders compact data={drumCfg} defaults={drumDef} fields={DRUM_TONE_FIELDS} onField={(k, v) => patchDrum((dc) => { dc[k] = v; })} />
          <SegmentedPicker label="Noise Filter Type" options={FILTER_TYPE_OPTS} value={drumCfg.noiseType} onChange={(v) => patchDrum((dc) => { dc.noiseType = v as DrumCfg['noiseType']; })} />
          <ToggleRow label="Metallic Short LFSR Noise" value={drumCfg.noiseShort} onChange={(on) => patchDrum((dc) => { dc.noiseShort = on; })} />
          <FieldSliders compact data={drumCfg} defaults={drumDef} fields={DRUM_FM_FIELDS} onField={(k, v) => patchDrum((dc) => { dc[k] = v; })} />
          <SegmentedPicker label="Space Override" options={DRUM_SPACE_OPTS} value={drumCfg.space} onChange={(v) => patchDrum((dc) => { dc.space = v as Space | 'default'; })} />
        </View>

        <Text style={studioSt.subHeading}>TRAILER ONE-SHOTS</Text>
        {(['riser', 'downlifter', 'subDrop'] as const).map((key) => {
          const item = cfg.drums.oneShots[key];
          return (
            <View key={key} style={studioSt.subPanel}>
              <View style={studioSt.itemTop}>
                <Text style={studioSt.itemName}>{key}</Text>
                <StudioChip label="Test" small accent="yellow" onPress={() => {
                  unlockAudio();
                  if (!chip.ensure()) return;
                  if (key === 'riser') riser(chip.now + 0.01, 0.5, 1, 'sfx', 'A');
                  else if (key === 'downlifter') downlifter(chip.now + 0.01, 0.6, 1, 'sfx', 'A');
                  else subDrop(chip.now + 0.01, 1, 'sfx', 'A');
                }} />
              </View>
              <ToggleRow label={`${key} Enabled`} value={item.enabled} onChange={(on) => AudioConfigStore.update((d) => { d.drums.oneShots[key].enabled = on; })} />
              <AudioSlider compact label="Gain" value={item.gain} min={0} max={2} step={0.05} format={pct} defaultValue={FACTORY_AUDIO_CONFIG.drums.oneShots[key].gain} onChange={(v) => AudioConfigStore.update((d) => { d.drums.oneShots[key].gain = v; })} />
            </View>
          );
        })}
      </SectionCard>

      <SectionCard title="Biome Ambience Beds (4 Profiles + 10-Biome Map)" subtitle="Low-priority organic noise & campfire crackle beds (live Web Audio filter/LFO updates)" icon="lorc/campfire" collapsible defaultExpanded={false} modified={!deepEqual(cfg.ambience, FACTORY_AUDIO_CONFIG.ambience)} onReset={() => AudioConfigStore.resetSection('ambience')}>
        <ToggleRow testID="studio-ambience-enabled" label="Biome Ambience System Enabled" value={cfg.ambience.enabled} modified={cfg.ambience.enabled !== FACTORY_AUDIO_CONFIG.ambience.enabled} onChange={(on) => AudioConfigStore.update((d) => { d.ambience.enabled = on; })} />
        <ChipGroup heading="AUDITION LIVE AMBIENCE BED">
          <StudioChip label="Off" small active={activeAmbience === null} onPress={() => onToggleAmbience(null)} />
          {AMB_BIOMES.map((b) => <StudioChip key={b} label={b} small accent="teal" active={activeAmbience === b} onPress={() => onToggleAmbience(b)} />)}
        </ChipGroup>
        <ChipGroup heading="EDIT AMBIENCE PROFILE">
          {AMB_KINDS.map((k) => (
            <StudioChip
              key={k} label={cfg.ambience.profiles[k].label} small active={selectedAmb === k} accent={selectedAmb === k ? 'yellow' : 'ink'}
              onPress={() => {
                setSelectedAmb(k);
                const match = AMB_BIOMES.find((b) => cfg.ambience.biomeMap[b] === k);
                if (match && activeAmbience !== match) onToggleAmbience(match);
              }}
            />
          ))}
        </ChipGroup>
        <View style={studioSt.subPanel}>
          <ToggleRow label={`${ambProf.label} Enabled`} value={ambProf.enabled} onChange={(on) => patchAmb((ap) => { ap.enabled = on; })} />
          <SegmentedPicker label="Filter Type" options={FILTER_TYPE_OPTS} value={ambProf.filterType} onChange={(v) => patchAmb((ap) => { ap.filterType = v as BiquadFilterType; })} />
          <FieldSliders compact data={ambProf} defaults={ambDef} fields={AMB_FIELDS} onField={(k, v) => patchAmb((ap) => { ap[k] = v; })} />
          <ToggleRow label="Ember Crackle Layer" value={ambProf.crackle} onChange={(on) => patchAmb((ap) => { ap.crackle = on; })} />
          {ambProf.crackle ? <FieldSliders compact data={ambProf} defaults={ambDef} fields={CRACKLE_FIELDS} onField={(k, v) => patchAmb((ap) => { ap[k] = v; })} /> : null}
        </View>
        <Text style={studioSt.subHeading}>BIOME → AMBIENCE MAPPING</Text>
        {AMB_BIOMES.map((biome) => (
          <View key={biome} style={st.mapRow}>
            <Text style={st.mapBiome}>{biome}</Text>
            <View style={studioSt.wrap}>
              {AMB_KINDS.map((k) => <StudioChip key={k} label={k} small active={cfg.ambience.biomeMap[biome] === k} onPress={() => AudioConfigStore.update((d) => { d.ambience.biomeMap[biome] = k; })} />)}
            </View>
          </View>
        ))}
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  keyboardBox: { backgroundColor: STUDIO_COLORS.paper, borderRadius: 10, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, padding: 8, gap: 8 },
  keysRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  pianoKey: { flex: 1, minWidth: 38, height: 44, borderRadius: 6, borderWidth: 1.5, borderBottomWidth: 4, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 5 },
  pianoKeyText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  partialRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: STUDIO_COLORS.paper, borderRadius: 8, padding: 6 },
  mapRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: STUDIO_COLORS.borderSoft },
  mapBiome: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '800', color: STUDIO_COLORS.ink, minWidth: 68 },
});
