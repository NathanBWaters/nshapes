/**
 * Tab 6: Deep Synth Designer — All 29 Melodic Instrument Patches (with playable 1-octave keyboard),
 * All 24 Drum Synth Voices + 3 Trailer One-Shots (with 4-beat loop preview),
 * and All 4 Biome Ambience Profiles + 10-Biome Map.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { unlockAudio, type AmbienceBiome, type AmbienceKind } from '@/audio';
import { chip, noteToFreq, type Duty, type Patch, type Space } from '@/audio/chip';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  deepEqual,
  type AudioConfig,
} from '@/audio/config';
import {
  DRUM_IDS,
  INSTRUMENT_IDS,
  INSTRUMENT_NAMES,
  downlifter,
  drum,
  note,
  riser,
  subDrop,
  type DrumId,
  type InstrumentId,
} from '@/audio/instruments';
import { useAppActive } from '@/hooks/useAppActive';
import { MONO_FONT } from '@/utils/fonts';
import { registerInterval } from '@/utils/perfWatchdog';
import {
  AudioSlider,
  STUDIO_COLORS,
  SectionCard,
  SegmentedPicker,
  StudioChip,
  ToggleRow,
} from './AudioControls';

const KEYBOARD_NOTES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'E5', 'G5'] as const;
const OSC_OPTS = [
  { value: 'sine', label: 'sine' },
  { value: 'triangle', label: 'triangle' },
  { value: 'sawtooth', label: 'sawtooth' },
  { value: 'square', label: 'square' },
  { value: 'pulse', label: 'pulse' },
  { value: 'wave', label: 'wave (4-bit)' },
];
const DUTY_OPTS = [
  { value: '0.125', label: '12.5%' },
  { value: '0.25', label: '25%' },
  { value: '0.5', label: '50%' },
  { value: '0.75', label: '75%' },
];
const SPACE_OPTS = [
  { value: 'dry', label: 'dry' },
  { value: 'room', label: 'room' },
  { value: 'sfxRoom', label: 'sfxRoom' },
  { value: 'hall', label: 'hall' },
  { value: 'echo', label: 'echo' },
];
const DRUM_SPACE_OPTS = [{ value: 'default', label: 'default' }, ...SPACE_OPTS];
const NOISE_TYPE_OPTS = [
  { value: 'bandpass', label: 'bandpass' },
  { value: 'highpass', label: 'highpass' },
  { value: 'lowpass', label: 'lowpass' },
];
const AMB_FILTER_OPTS = [
  { value: 'bandpass', label: 'bandpass' },
  { value: 'lowpass', label: 'lowpass' },
  { value: 'highpass', label: 'highpass' },
];
const AMB_KINDS: readonly AmbienceKind[] = ['meadowAir', 'woodlandBreeze', 'campfire', 'mountainWind'];
const AMB_BIOMES: readonly AmbienceBiome[] = ['meadow', 'woods', 'camp', 'canyon', 'peaks', 'summit', 'boss', 'title', 'story', 'map'];
const pct = (v: number): string => `${Math.round(v * 100)}%`;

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
    const id = setInterval(() => {
      if (chip.ensure()) drum(selectedDrum, chip.now + 0.01, 1, 'sfx', 0, false, 'A');
    }, 320);
    return () => {
      clearInterval(id);
      stopTrack();
    };
  }, [drumLooping, selectedDrum, appActive]);

  const playKey = (n: string) => {
    unlockAudio();
    if (!chip.ensure()) return;
    note(selectedInst, noteToFreq(n), chip.now + 0.01, 0.45, { vol: 0.9, bus: 'sfx', tier: 'A' });
  };

  const playChord = () => {
    unlockAudio();
    if (!chip.ensure()) return;
    const t = chip.now + 0.01;
    ['C4', 'E4', 'G4', 'C5'].forEach((n, i) => {
      note(selectedInst, noteToFreq(n), t + i * 0.055, 0.7, { vol: 0.75, bus: 'sfx', tier: 'A' });
    });
  };

  const hitDrum = () => {
    unlockAudio();
    if (!chip.ensure()) return;
    drum(selectedDrum, chip.now + 0.01, 1, 'sfx', 0, false, 'A');
  };

  const patchInst = (fn: (p: Patch) => void) =>
    AudioConfigStore.update((d) => {
      fn(d.instruments[selectedInst]);
    });

  const patchDrum = (fn: (dc: typeof drumCfg) => void) =>
    AudioConfigStore.update((d) => {
      fn(d.drums.voices[selectedDrum]);
    });

  return (
    <View style={st.col}>
      {/* 29 Melodic Instrument Synth Patches */}
      <SectionCard
        title={`Synth Instrument Patches (${INSTRUMENT_IDS.length})`}
        subtitle="Play the mini keyboard while sculpting oscillator, ADSR, FM, low-pass filter & harmonic partials"
        icon="lorc/resonance"
        modified={!deepEqual(cfg.instruments, FACTORY_AUDIO_CONFIG.instruments)}
        onReset={() => AudioConfigStore.resetSection('instruments')}
      >
        <View style={st.wrap}>
          {INSTRUMENT_IDS.map((id) => {
            const mod = !deepEqual(cfg.instruments[id], FACTORY_AUDIO_CONFIG.instruments[id]);
            return (
              <StudioChip
                key={id}
                label={`${INSTRUMENT_NAMES[id]}${mod ? '*' : ''}`}
                small
                active={selectedInst === id}
                accent={selectedInst === id ? 'yellow' : 'ink'}
                onPress={() => setSelectedInst(id)}
              />
            );
          })}
        </View>

        {/* Playable Mini Keyboard Strip */}
        <View style={st.keyboardBox}>
          <View style={st.kbHeader}>
            <Text style={st.kbTitle}>{`${INSTRUMENT_NAMES[selectedInst]} (${selectedInst})`}</Text>
            <View style={st.kbBtns}>
              <StudioChip label="Play Chord" small accent="teal" onPress={playChord} />
              {!deepEqual(instPatch, instDef) ? (
                <StudioChip
                  label="Reset Patch"
                  small
                  accent="red"
                  onPress={() => AudioConfigStore.update((d) => { d.instruments[selectedInst] = { ...instDef }; })}
                />
              ) : null}
            </View>
          </View>
          <View style={st.keysRow}>
            {KEYBOARD_NOTES.map((n) => (
              <TouchableOpacity
                key={n}
                testID={`studio-key-${n}`}
                onPress={() => playKey(n)}
                style={st.pianoKey}
                accessibilityRole="button"
                accessibilityLabel={`Play ${n} on ${selectedInst}`}
              >
                <Text style={st.pianoKeyText}>{n}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={st.subPanel}>
          <SegmentedPicker
            label="Oscillator Waveform"
            options={OSC_OPTS}
            value={instPatch.osc}
            onChange={(v) => patchInst((p) => { p.osc = v as Patch['osc']; })}
          />
          {instPatch.osc === 'pulse' ? (
            <SegmentedPicker
              label="Pulse Duty Cycle"
              options={DUTY_OPTS}
              value={String(instPatch.duty ?? 0.5)}
              onChange={(v) => patchInst((p) => { p.duty = Number(v) as Duty; })}
            />
          ) : null}
          <SegmentedPicker
            label="Default Space"
            options={SPACE_OPTS}
            value={instPatch.space ?? 'dry'}
            onChange={(v) => patchInst((p) => { p.space = v as Space; })}
          />
          <AudioSlider
            label="Patch Volume"
            value={instPatch.vol}
            min={0.01}
            max={1}
            step={0.01}
            defaultValue={instDef.vol}
            onChange={(v) => patchInst((p) => { p.vol = v; })}
          />
          <AudioSlider
            label="Unison Detune (cents)"
            value={instPatch.detune ?? 0}
            min={0}
            max={50}
            step={1}
            unit=" ct"
            defaultValue={instDef.detune ?? 0}
            onChange={(v) => patchInst((p) => { p.detune = v > 0 ? v : undefined; })}
          />
          <AudioSlider
            label="Vibrato Depth"
            value={instPatch.vibrato ?? 0}
            min={0}
            max={0.04}
            step={0.001}
            defaultValue={instDef.vibrato ?? 0}
            onChange={(v) => patchInst((p) => { p.vibrato = v > 0 ? v : undefined; })}
          />

          <Text style={st.subHeading}>ADSR ENVELOPE</Text>
          <AudioSlider
            compact
            label="Attack (s)"
            value={instPatch.a}
            min={0.0005}
            max={0.6}
            step={0.002}
            unit=" s"
            defaultValue={instDef.a}
            onChange={(v) => patchInst((p) => { p.a = v; })}
          />
          <AudioSlider
            compact
            label="Decay (s)"
            value={instPatch.d}
            min={0.01}
            max={3}
            step={0.02}
            unit=" s"
            defaultValue={instDef.d}
            onChange={(v) => patchInst((p) => { p.d = v; })}
          />
          <AudioSlider
            compact
            label="Sustain (0 = plucked)"
            value={instPatch.s}
            min={0}
            max={1}
            step={0.05}
            defaultValue={instDef.s}
            onChange={(v) => patchInst((p) => { p.s = v; })}
          />
          <AudioSlider
            compact
            label="Release (s)"
            value={instPatch.r}
            min={0.01}
            max={2}
            step={0.01}
            unit=" s"
            defaultValue={instDef.r}
            onChange={(v) => patchInst((p) => { p.r = v; })}
          />

          <ToggleRow
            label="FM Modulation"
            value={Boolean(instPatch.fm)}
            onChange={(on) =>
              patchInst((p) => {
                p.fm = on ? { ratio: 3, index: 1.2, decay: 0.15 } : undefined;
              })
            }
          />
          {instPatch.fm ? (
            <>
              <AudioSlider
                compact
                label="FM Modulator Ratio"
                value={instPatch.fm.ratio}
                min={0.5}
                max={12}
                step={0.1}
                defaultValue={instDef.fm?.ratio}
                onChange={(v) => patchInst((p) => { if (p.fm) p.fm.ratio = v; })}
              />
              <AudioSlider
                compact
                label="FM Modulation Index"
                value={instPatch.fm.index}
                min={0.05}
                max={8}
                step={0.05}
                defaultValue={instDef.fm?.index}
                onChange={(v) => patchInst((p) => { if (p.fm) p.fm.index = v; })}
              />
              <AudioSlider
                compact
                label="FM Decay (s)"
                value={instPatch.fm.decay}
                min={0.01}
                max={1.5}
                step={0.01}
                unit=" s"
                defaultValue={instDef.fm?.decay}
                onChange={(v) => patchInst((p) => { if (p.fm) p.fm.decay = v; })}
              />
            </>
          ) : null}

          <ToggleRow
            label="Low-Pass Filter"
            value={Boolean(instPatch.lp)}
            onChange={(on) =>
              patchInst((p) => {
                p.lp = on ? { hz: 2400, q: 0.7 } : undefined;
              })
            }
          />
          {instPatch.lp ? (
            <>
              <ToggleRow
                label="Key-Track Cutoff (hz × note freq)"
                value={Boolean(instPatch.lp.track)}
                onChange={(on) =>
                  patchInst((p) => {
                    if (!p.lp) return;
                    p.lp.track = on || undefined;
                    p.lp.hz = on ? 3 : 2400;
                  })
                }
              />
              <AudioSlider
                compact
                label={instPatch.lp.track ? 'LP Cutoff Multiplier (× freq)' : 'LP Cutoff (Hz)'}
                value={instPatch.lp.hz}
                min={instPatch.lp.track ? 0.5 : 150}
                max={instPatch.lp.track ? 12 : 16000}
                step={instPatch.lp.track ? 0.1 : 50}
                unit={instPatch.lp.track ? '×' : ' Hz'}
                defaultValue={
                  instDef.lp && Boolean(instDef.lp.track) === Boolean(instPatch.lp.track)
                    ? instDef.lp.hz
                    : instPatch.lp.track
                      ? 3
                      : 2400
                }
                onChange={(v) => patchInst((p) => { if (p.lp) p.lp.hz = v; })}
              />
              <AudioSlider
                compact
                label="LP Resonance (Q)"
                value={instPatch.lp.q ?? 0.7}
                min={0.3}
                max={8}
                step={0.1}
                defaultValue={instDef.lp?.q ?? 0.7}
                onChange={(v) => patchInst((p) => { if (p.lp) p.lp.q = v; })}
              />
              <AudioSlider
                compact
                label="LP Envelope Depth"
                value={instPatch.lp.env ?? 0}
                min={0}
                max={8}
                step={0.2}
                defaultValue={instDef.lp?.env ?? 0}
                onChange={(v) => patchInst((p) => { if (p.lp) p.lp.env = v > 0 ? v : undefined; })}
              />
              {instPatch.lp.env ? (
                <AudioSlider
                  compact
                  label="LP Envelope Decay (s)"
                  value={instPatch.lp.decay ?? 0.15}
                  min={0.01}
                  max={1.5}
                  step={0.01}
                  unit=" s"
                  defaultValue={instDef.lp?.decay ?? 0.15}
                  onChange={(v) => patchInst((p) => { if (p.lp) p.lp.decay = v; })}
                />
              ) : null}
            </>
          ) : null}

          <View style={st.kbHeader}>
            <Text style={st.subHeading}>HARMONIC PARTIALS ({instPatch.partials?.length ?? 0})</Text>
            <StudioChip
              label="+ Add Partial"
              small
              onPress={() =>
                patchInst((p) => {
                  const list = p.partials ? [...p.partials] : [];
                  if (list.length < 6) list.push([list.length + 2, 0.25]);
                  p.partials = list;
                })
              }
            />
          </View>
          {(instPatch.partials ?? []).map(([ratio, gain], idx) => (
            <View key={idx} style={st.partialRow}>
              <View style={{ flex: 1 }}>
                <AudioSlider
                  compact
                  label={`Partial #${idx + 1} Ratio`}
                  value={ratio}
                  min={1}
                  max={12}
                  step={0.5}
                  onChange={(v) =>
                    patchInst((p) => {
                      if (p.partials?.[idx]) p.partials[idx][0] = v;
                    })
                  }
                />
                <AudioSlider
                  compact
                  label={`Partial #${idx + 1} Gain`}
                  value={gain}
                  min={0.02}
                  max={1}
                  step={0.02}
                  onChange={(v) =>
                    patchInst((p) => {
                      if (p.partials?.[idx]) p.partials[idx][1] = v;
                    })
                  }
                />
              </View>
              <StudioChip
                label="Del"
                small
                accent="red"
                onPress={() =>
                  patchInst((p) => {
                    if (!p.partials) return;
                    const next = p.partials.filter((_, i) => i !== idx);
                    p.partials = next.length > 0 ? next : undefined;
                  })
                }
              />
            </View>
          ))}
        </View>
      </SectionCard>

      {/* 24 Drum Voices + 3 Trailer One-Shots */}
      <SectionCard
        title={`Drum Kit & Trailer One-Shots (${DRUM_IDS.length} + 3)`}
        subtitle="Sculpt pitch sweeps, noise filters, FM clang & space on every drum voice"
        icon="delapouite/drum"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.drums, FACTORY_AUDIO_CONFIG.drums)}
        onReset={() => AudioConfigStore.resetSection('drums')}
      >
        <View style={st.wrap}>
          {DRUM_IDS.map((id) => {
            const mod = !deepEqual(cfg.drums.voices[id], FACTORY_AUDIO_CONFIG.drums.voices[id]);
            return (
              <StudioChip
                key={id}
                label={`${id}${mod ? '*' : ''}`}
                small
                active={selectedDrum === id}
                accent={selectedDrum === id ? 'yellow' : 'ink'}
                onPress={() => setSelectedDrum(id)}
              />
            );
          })}
        </View>

        <View style={st.subPanel}>
          <View style={st.kbHeader}>
            <Text style={st.kbTitle}>{selectedDrum}</Text>
            <View style={st.kbBtns}>
              <StudioChip label="HIT PAD" small accent="yellow" onPress={hitDrum} />
              <StudioChip
                label={drumLooping ? 'Stop Loop' : '4-Beat Loop'}
                small
                accent="teal"
                active={drumLooping}
                onPress={() => {
                  unlockAudio();
                  setDrumLooping((v) => !v);
                }}
              />
            </View>
          </View>
          <ToggleRow
            label="Drum Voice Enabled"
            value={drumCfg.enabled}
            modified={drumCfg.enabled !== drumDef.enabled}
            onChange={(on) => patchDrum((dc) => { dc.enabled = on; })}
          />
          <AudioSlider
            compact
            label="Drum Gain"
            value={drumCfg.gain}
            min={0}
            max={2}
            step={0.05}
            format={pct}
            defaultValue={drumDef.gain}
            onChange={(v) => patchDrum((dc) => { dc.gain = v; })}
          />
          <AudioSlider
            compact
            label="Tone Start Pitch (Hz · 0=off)"
            value={drumCfg.pitchStart}
            min={0}
            max={5000}
            step={10}
            unit=" Hz"
            defaultValue={drumDef.pitchStart}
            onChange={(v) => patchDrum((dc) => { dc.pitchStart = v; })}
          />
          <AudioSlider
            compact
            label="Tone End Pitch / Slide (Hz)"
            value={drumCfg.pitchEnd}
            min={0}
            max={3000}
            step={5}
            unit=" Hz"
            defaultValue={drumDef.pitchEnd}
            onChange={(v) => patchDrum((dc) => { dc.pitchEnd = v; })}
          />
          <AudioSlider
            compact
            label="Tone Decay (s)"
            value={drumCfg.toneDecay}
            min={0.01}
            max={1.5}
            step={0.01}
            unit=" s"
            defaultValue={drumDef.toneDecay}
            onChange={(v) => patchDrum((dc) => { dc.toneDecay = v; })}
          />
          <AudioSlider
            compact
            label="Tone Level"
            value={drumCfg.toneVol}
            min={0}
            max={1.5}
            step={0.02}
            defaultValue={drumDef.toneVol}
            onChange={(v) => patchDrum((dc) => { dc.toneVol = v; })}
          />
          <AudioSlider
            compact
            label="Noise Level (0=off)"
            value={drumCfg.noiseVol}
            min={0}
            max={1.5}
            step={0.02}
            defaultValue={drumDef.noiseVol}
            onChange={(v) => patchDrum((dc) => { dc.noiseVol = v; })}
          />
          <AudioSlider
            compact
            label="Noise Duration (s)"
            value={drumCfg.noiseDur}
            min={0.01}
            max={2}
            step={0.01}
            unit=" s"
            defaultValue={drumDef.noiseDur}
            onChange={(v) => patchDrum((dc) => { dc.noiseDur = v; })}
          />
          <AudioSlider
            compact
            label="Noise Filter (Hz)"
            value={drumCfg.noiseFilter}
            min={100}
            max={12000}
            step={100}
            unit=" Hz"
            defaultValue={drumDef.noiseFilter}
            onChange={(v) => patchDrum((dc) => { dc.noiseFilter = v; })}
          />
          <AudioSlider
            compact
            label="Noise Sweep To (Hz · 0=static)"
            value={drumCfg.noiseSweepTo}
            min={0}
            max={12000}
            step={100}
            unit=" Hz"
            defaultValue={drumDef.noiseSweepTo}
            onChange={(v) => patchDrum((dc) => { dc.noiseSweepTo = v; })}
          />
          <SegmentedPicker
            label="Noise Filter Type"
            options={NOISE_TYPE_OPTS}
            value={drumCfg.noiseType}
            onChange={(v) => patchDrum((dc) => { dc.noiseType = v as typeof dc.noiseType; })}
          />
          <ToggleRow
            label="Metallic Short LFSR Noise"
            value={drumCfg.noiseShort}
            onChange={(on) => patchDrum((dc) => { dc.noiseShort = on; })}
          />
          <AudioSlider
            compact
            label="FM Ratio (0=off)"
            value={drumCfg.fmRatio}
            min={0}
            max={10}
            step={0.1}
            defaultValue={drumDef.fmRatio}
            onChange={(v) => patchDrum((dc) => { dc.fmRatio = v; })}
          />
          <AudioSlider
            compact
            label="FM Index"
            value={drumCfg.fmIndex}
            min={0}
            max={8}
            step={0.1}
            defaultValue={drumDef.fmIndex}
            onChange={(v) => patchDrum((dc) => { dc.fmIndex = v; })}
          />
          <SegmentedPicker
            label="Space Override"
            options={DRUM_SPACE_OPTS}
            value={drumCfg.space}
            onChange={(v) => patchDrum((dc) => { dc.space = v as Space | 'default'; })}
          />
        </View>

        <Text style={st.subHeading}>TRAILER ONE-SHOTS</Text>
        {(['riser', 'downlifter', 'subDrop'] as const).map((key) => {
          const item = cfg.drums.oneShots[key];
          const def = FACTORY_AUDIO_CONFIG.drums.oneShots[key];
          return (
            <View key={key} style={st.subPanel}>
              <View style={st.kbHeader}>
                <Text style={st.kbTitle}>{key}</Text>
                <StudioChip
                  label="Test"
                  small
                  accent="yellow"
                  onPress={() => {
                    unlockAudio();
                    if (!chip.ensure()) return;
                    if (key === 'riser') riser(chip.now + 0.01, 0.5, 1, 'sfx', 'A');
                    else if (key === 'downlifter') downlifter(chip.now + 0.01, 0.6, 1, 'sfx', 'A');
                    else subDrop(chip.now + 0.01, 1, 'sfx', 'A');
                  }}
                />
              </View>
              <ToggleRow
                label={`${key} Enabled`}
                value={item.enabled}
                onChange={(on) => AudioConfigStore.update((d) => { d.drums.oneShots[key].enabled = on; })}
              />
              <AudioSlider
                compact
                label="Gain"
                value={item.gain}
                min={0}
                max={2}
                step={0.05}
                format={pct}
                defaultValue={def.gain}
                onChange={(v) => AudioConfigStore.update((d) => { d.drums.oneShots[key].gain = v; })}
              />
            </View>
          );
        })}
      </SectionCard>

      {/* Biome Ambience Profiles & Biome Map */}
      <SectionCard
        title="Biome Ambience Beds (4 Profiles + 10-Biome Map)"
        subtitle="Low-priority organic noise & campfire crackle beds (live Web Audio filter/LFO updates)"
        icon="lorc/campfire"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.ambience, FACTORY_AUDIO_CONFIG.ambience)}
        onReset={() => AudioConfigStore.resetSection('ambience')}
      >
        <ToggleRow
          testID="studio-ambience-enabled"
          label="Biome Ambience System Enabled"
          value={cfg.ambience.enabled}
          modified={cfg.ambience.enabled !== FACTORY_AUDIO_CONFIG.ambience.enabled}
          onChange={(on) => AudioConfigStore.update((d) => { d.ambience.enabled = on; })}
        />

        <Text style={st.subHeading}>AUDITION LIVE AMBIENCE BED</Text>
        <View style={st.wrap}>
          <StudioChip label="Off" small active={activeAmbience === null} onPress={() => onToggleAmbience(null)} />
          {AMB_BIOMES.map((b) => (
            <StudioChip
              key={b}
              label={b}
              small
              accent="teal"
              active={activeAmbience === b}
              onPress={() => onToggleAmbience(b)}
            />
          ))}
        </View>

        <Text style={st.subHeading}>EDIT AMBIENCE PROFILE</Text>
        <View style={st.wrap}>
          {AMB_KINDS.map((k) => (
            <StudioChip
              key={k}
              label={cfg.ambience.profiles[k].label}
              small
              active={selectedAmb === k}
              accent={selectedAmb === k ? 'yellow' : 'ink'}
              onPress={() => {
                setSelectedAmb(k);
                const matchBiome = AMB_BIOMES.find((b) => cfg.ambience.biomeMap[b] === k);
                if (matchBiome && activeAmbience !== matchBiome) {
                  onToggleAmbience(matchBiome);
                }
              }}
            />
          ))}
        </View>

        <View style={st.subPanel}>
          <ToggleRow
            label={`${ambProf.label} Enabled`}
            value={ambProf.enabled}
            onChange={(on) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].enabled = on; })}
          />
          <SegmentedPicker
            label="Filter Type"
            options={AMB_FILTER_OPTS}
            value={ambProf.filterType}
            onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].filterType = v as BiquadFilterType; })}
          />
          <AudioSlider
            compact
            label="Filter Frequency (Hz)"
            value={ambProf.filterHz}
            min={100}
            max={4000}
            step={20}
            unit=" Hz"
            defaultValue={ambDef.filterHz}
            onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].filterHz = v; })}
          />
          <AudioSlider
            compact
            label="Filter Q"
            value={ambProf.filterQ}
            min={0.3}
            max={6}
            step={0.1}
            defaultValue={ambDef.filterQ}
            onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].filterQ = v; })}
          />
          <AudioSlider
            compact
            label="Wind LFO Rate (Hz)"
            value={ambProf.lfoHz}
            min={0.02}
            max={2}
            step={0.02}
            unit=" Hz"
            defaultValue={ambDef.lfoHz}
            onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].lfoHz = v; })}
          />
          <AudioSlider
            compact
            label="Wind LFO Depth"
            value={ambProf.lfoDepth}
            min={0}
            max={0.9}
            step={0.02}
            format={pct}
            defaultValue={ambDef.lfoDepth}
            onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].lfoDepth = v; })}
          />
          <AudioSlider
            compact
            label="Profile Gain"
            value={ambProf.gain}
            min={0}
            max={2}
            step={0.02}
            format={pct}
            defaultValue={ambDef.gain}
            onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].gain = v; })}
          />
          <ToggleRow
            label="Ember Crackle Layer"
            value={ambProf.crackle}
            onChange={(on) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].crackle = on; })}
          />
          {ambProf.crackle ? (
            <>
              <AudioSlider
                compact
                label="Crackle Gain"
                value={ambProf.crackleGain}
                min={0}
                max={2}
                step={0.05}
                format={pct}
                defaultValue={ambDef.crackleGain}
                onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].crackleGain = v; })}
              />
              <AudioSlider
                compact
                label="Crackle Bandpass (Hz)"
                value={ambProf.crackleHz}
                min={800}
                max={8000}
                step={100}
                unit=" Hz"
                defaultValue={ambDef.crackleHz}
                onChange={(v) => AudioConfigStore.update((d) => { d.ambience.profiles[selectedAmb].crackleHz = v; })}
              />
            </>
          ) : null}
        </View>

        <Text style={st.subHeading}>BIOME → AMBIENCE MAPPING</Text>
        {AMB_BIOMES.map((biome) => (
          <View key={biome} style={st.mapRow}>
            <Text style={st.mapBiome}>{biome}</Text>
            <View style={st.wrap}>
              {AMB_KINDS.map((k) => (
                <StudioChip
                  key={k}
                  label={k}
                  small
                  active={cfg.ambience.biomeMap[biome] === k}
                  onPress={() => AudioConfigStore.update((d) => { d.ambience.biomeMap[biome] = k; })}
                />
              ))}
            </View>
          </View>
        ))}
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  col: { gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  keyboardBox: {
    backgroundColor: STUDIO_COLORS.paper,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    padding: 8,
    gap: 8,
  },
  kbHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  kbTitle: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: STUDIO_COLORS.ink },
  kbBtns: { flexDirection: 'row', gap: 5 },
  keysRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  pianoKey: {
    flex: 1,
    minWidth: 38,
    height: 44,
    borderRadius: 6,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 5,
  },
  pianoKeyText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  subPanel: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.borderSoft,
    padding: 10,
    gap: 6,
  },
  subHeading: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: STUDIO_COLORS.muted,
    marginTop: 4,
  },
  partialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: STUDIO_COLORS.paper,
    borderRadius: 8,
    padding: 6,
  },
  mapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: STUDIO_COLORS.borderSoft,
  },
  mapBiome: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '800', color: STUDIO_COLORS.ink, minWidth: 68 },
});
