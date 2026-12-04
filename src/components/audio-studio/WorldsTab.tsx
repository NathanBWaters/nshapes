/**
 * Tab 3: All 10 World Arrangements (BPM, Key, Mode, World Colour, Lead, Bass & Drum 16-step grids),
 * Evolution Grooves & Lounge Drums, and the 4 Core Theme Melodies.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { unlockAudio } from '@/audio';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  SONG_CATALOG,
  deepEqual,
  type AudioConfig,
  type MelodiesConfig,
} from '@/audio/config';
import Icon from '@/components/Icon';
import { RADIUS } from '@/utils/colors';
import type { Duty } from '@/audio/chip';
import { INSTRUMENT_IDS, INSTRUMENT_NAMES, type InstrumentId } from '@/audio/instruments';
import { BRIGHTNESS, type ModeName } from '@/audio/theory';
import type { EvolutionGroove } from '@/audio/voices';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  AudioSlider,
  STUDIO_COLORS,
  SectionCard,
  SegmentedPicker,
  StepGrid16,
  StudioChip,
  ToggleRow,
} from './AudioControls';
import { STUDIO_WORLDS } from './TransportDock';

const DUTY_OPTS = [
  { value: '0.125', label: '12.5%' },
  { value: '0.25', label: '25%' },
  { value: '0.5', label: '50%' },
  { value: '0.75', label: '75%' },
];
const MODE_OPTS = BRIGHTNESS.map((m) => ({ value: m, label: m }));
const INST_OPTS = INSTRUMENT_IDS.map((id) => ({ value: id, label: INSTRUMENT_NAMES[id] }));
const BASS_TOKENS = ['.', '-', 'R', '3', '5', '7', '8'] as const;
const DRUM_TOKENS = ['.', 'k', 's', 'h', 'o', 'c'] as const;
const GROOVE_LIST: readonly EvolutionGroove[] = ['fourFloor', 'gallop', 'breakbeat', 'march'];
const MELODY_META: readonly { key: keyof MelodiesConfig; label: string; desc: string }[] = [
  { key: 'introPickup', label: 'Intro Pickup (1 Bar · 16 Steps)', desc: 'Played once on entering battle' },
  { key: 'theme', label: 'THEME — A Section (8 Bars · 128 Steps)', desc: 'Canonical signature hook across all worlds' },
  { key: 'themeBattleB', label: 'THEME_BATTLE_B — Battle B Section (8 Bars)', desc: 'Syncopated battle B-section & climax turnaround' },
  { key: 'themeB', label: 'THEME_B — Calm B Section (8 Bars)', desc: 'Calm B-section for title, map, camp & story' },
];

export interface WorldsTabProps {
  cfg: AudioConfig;
  selectedWorld: string;
  onSelectWorld: (world: string) => void;
}

export const WorldsTab: React.FC<WorldsTabProps> = ({ cfg, selectedWorld, onSelectWorld }) => {
  const [melodyTab, setMelodyTab] = useState<keyof MelodiesConfig>('theme');
  const worldKey = cfg.arrangements[selectedWorld] ? selectedWorld : 'meadow';
  const arr = cfg.arrangements[worldKey];
  const def = FACTORY_AUDIO_CONFIG.arrangements[worldKey];

  const patchArr = (fn: (a: typeof arr) => void) =>
    AudioConfigStore.update((d) => {
      fn(d.arrangements[worldKey]);
    });

  const activeSongId = cfg.soundtrack.activeSong;
  const activeSongMeta = SONG_CATALOG[activeSongId] ?? SONG_CATALOG['cloudline-drift'];
  const isClassic = activeSongId === 'classic';

  return (
    <View style={st.col}>
      {!isClassic ? (
        <View style={st.classicBanner} testID="worlds-classic-banner">
          <View style={st.classicBannerLeft}>
            <Icon name="lorc/light-bulb" size={18} color={STUDIO_COLORS.ink} noShadow />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.classicBannerTitle}>
                {`Playing "${activeSongMeta.title}" (Synthwave Engine)`}
              </Text>
              <Text style={st.classicBannerSub}>
                These 10 chiptune World Arrangements belong to the frozen Classic NShapes soundtrack.
              </Text>
            </View>
          </View>
          <TouchableOpacity
            testID="worlds-switch-classic"
            accessibilityRole="button"
            onPress={() => {
              if (typeof unlockAudio === 'function') unlockAudio();
              AudioConfigStore.setActiveSong('classic');
            }}
            style={st.classicSwitchBtn}
          >
            <Text style={st.classicSwitchBtnText}>SWITCH TO CLASSIC</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* World Selector */}
      <SectionCard
        title="World Arrangements (10 Biomes & Screens)"
        subtitle="Select any arrangement to audition and customize its tempo, key, mode, lead, bass & drums live"
        icon="delapouite/harp"
        modified={!deepEqual(cfg.arrangements, FACTORY_AUDIO_CONFIG.arrangements)}
        onReset={() => AudioConfigStore.resetSection('arrangements')}
      >
        <View style={st.wrap}>
          {STUDIO_WORLDS.map((w) => {
            const mod = !deepEqual(cfg.arrangements[w], FACTORY_AUDIO_CONFIG.arrangements[w]);
            return (
              <StudioChip
                key={w}
                label={`${w}${mod ? '*' : ''}`}
                active={worldKey === w}
                accent={worldKey === w ? 'yellow' : 'ink'}
                onPress={() => onSelectWorld(w)}
              />
            );
          })}
        </View>

        <View style={st.subPanel}>
          <ToggleRow
            label={`"${worldKey}" Arrangement Enabled`}
            subtitle={`Style: ${arr.style} · ${arr.bpm} BPM · ${arr.mode}`}
            value={arr.enabled}
            modified={arr.enabled !== def.enabled}
            onChange={(on) => patchArr((a) => { a.enabled = on; })}
          />

          <AudioSlider
            testID={`studio-arr-${worldKey}-bpm`}
            label="Tempo (BPM)"
            value={arr.bpm}
            min={50}
            max={220}
            step={1}
            unit=" BPM"
            defaultValue={def.bpm}
            onChange={(v) => patchArr((a) => { a.bpm = v; })}
          />
          <AudioSlider
            label="Home Key Transpose (semitones from C)"
            value={arr.key}
            min={-12}
            max={12}
            step={1}
            format={(v) => (v > 0 ? `+${v} st` : `${v} st`)}
            defaultValue={def.key}
            onChange={(v) => patchArr((a) => { a.key = v; })}
          />
          <SegmentedPicker
            label="Harmonic Mode"
            options={MODE_OPTS}
            value={arr.mode}
            onChange={(m) => patchArr((a) => { a.mode = m as ModeName; })}
          />
          <AudioSlider
            label="Lead Volume"
            value={arr.leadVol}
            min={0}
            max={1.2}
            step={0.02}
            defaultValue={def.leadVol}
            onChange={(v) => patchArr((a) => { a.leadVol = v; })}
          />
          <AudioSlider
            label="Lead Octave Offset (semitones)"
            value={arr.leadOctave}
            min={-12}
            max={12}
            step={12}
            format={(v) => (v > 0 ? `+${v}` : `${v}`)}
            defaultValue={def.leadOctave}
            onChange={(v) => patchArr((a) => { a.leadOctave = v; })}
          />
          <AudioSlider
            label="Lead Vibrato"
            value={arr.leadVibrato}
            min={0}
            max={0.03}
            step={0.001}
            defaultValue={def.leadVibrato}
            onChange={(v) => patchArr((a) => { a.leadVibrato = v; })}
          />
          <SegmentedPicker
            label="Lead Pulse Duty"
            options={DUTY_OPTS}
            value={String(arr.leadDuty)}
            onChange={(v) => patchArr((a) => { a.leadDuty = Number(v) as Duty; })}
          />
          <SegmentedPicker
            label="World Colour Doubling Instrument"
            options={INST_OPTS}
            value={arr.worldColour}
            onChange={(v) => patchArr((a) => { a.worldColour = v as InstrumentId; })}
          />
          <ToggleRow
            label="Base Arpeggio Active"
            value={arr.arp}
            modified={arr.arp !== def.arp}
            onChange={(on) => patchArr((a) => { a.arp = on; })}
          />
          <SegmentedPicker
            label="Arpeggio Pulse Duty"
            options={DUTY_OPTS}
            value={String(arr.arpDuty)}
            onChange={(v) => patchArr((a) => { a.arpDuty = Number(v) as Duty; })}
          />
          <ToggleRow
            label="16-Bar A/B Form"
            value={arr.useB}
            modified={arr.useB !== def.useB}
            onChange={(on) => patchArr((a) => { a.useB = on; })}
          />
          <SegmentedPicker
            label="B-Section Melody"
            options={[
              { value: 'battle', label: 'Battle B' },
              { value: 'calm', label: 'Calm B' },
            ]}
            value={arr.sectionB}
            onChange={(v) => patchArr((a) => { a.sectionB = v as 'calm' | 'battle'; })}
          />
          <AudioSlider
            label="Bass Octave"
            value={arr.bassOctave}
            min={1}
            max={4}
            step={1}
            defaultValue={def.bassOctave}
            onChange={(v) => patchArr((a) => { a.bassOctave = v; })}
          />

          <StepGrid16
            label="16-Step Bass Pattern (R root · 3 · 5 · 7 · 8 oct · - hold)"
            pattern={arr.bass}
            tokens={BASS_TOKENS}
            onChange={(p) => patchArr((a) => { a.bass = p; })}
          />
          <StepGrid16
            label="16-Step Drum Pattern (k kick · s snare · h hat · o open · c clap)"
            pattern={arr.drums}
            tokens={DRUM_TOKENS}
            onChange={(p) => patchArr((a) => { a.drums = p; })}
          />
        </View>
      </SectionCard>

      {/* Evolution Grooves & Lounge Drums */}
      <SectionCard
        title="Evolution Drum Grooves & Lounge Drums"
        subtitle="16-step percussion patterns swapped in during weapon evolutions or pick/wave lounge"
        icon="delapouite/drum"
        collapsible
        defaultExpanded={false}
        modified={
          !deepEqual(cfg.musicLayers.evolutionGrooves, FACTORY_AUDIO_CONFIG.musicLayers.evolutionGrooves) ||
          cfg.musicLayers.loungeDrums !== FACTORY_AUDIO_CONFIG.musicLayers.loungeDrums
        }
        onReset={() =>
          AudioConfigStore.update((d) => {
            d.musicLayers.evolutionGrooves = { ...FACTORY_AUDIO_CONFIG.musicLayers.evolutionGrooves };
            d.musicLayers.loungeDrums = FACTORY_AUDIO_CONFIG.musicLayers.loungeDrums;
          })
        }
      >
        {GROOVE_LIST.map((g) => (
          <StepGrid16
            key={g}
            label={`Evolution Groove: ${g}`}
            pattern={cfg.musicLayers.evolutionGrooves[g]}
            tokens={DRUM_TOKENS}
            onChange={(p) => AudioConfigStore.update((d) => { d.musicLayers.evolutionGrooves[g] = p; })}
          />
        ))}
        <StepGrid16
          label="Pick / Wave Lounge Drums"
          pattern={cfg.musicLayers.loungeDrums}
          tokens={DRUM_TOKENS}
          onChange={(p) => AudioConfigStore.update((d) => { d.musicLayers.loungeDrums = p; })}
        />
      </SectionCard>

      {/* Core Theme Melodies */}
      <SectionCard
        title="Core Theme Melodies (4 Scores)"
        subtitle="Edit live 16th-note tokens (e.g. C5, G5, - hold, . rest, | bar divider)"
        icon="lorc/scroll-unfurled"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.melodies, FACTORY_AUDIO_CONFIG.melodies)}
        onReset={() => AudioConfigStore.resetSection('melodies')}
      >
        <View style={st.wrap}>
          {MELODY_META.map((m) => (
            <StudioChip
              key={m.key}
              label={m.key}
              small
              active={melodyTab === m.key}
              onPress={() => setMelodyTab(m.key)}
            />
          ))}
        </View>
        {MELODY_META.filter((m) => m.key === melodyTab).map((m) => (
          <View key={m.key} style={st.melodyWrap}>
            <Text style={st.melodyTitle}>{m.label}</Text>
            <Text style={st.melodyDesc}>{m.desc}</Text>
            <TextInput
              testID={`studio-melody-${m.key}`}
              value={cfg.melodies[m.key]}
              onChangeText={(txt) => AudioConfigStore.update((d) => { d.melodies[m.key] = txt; })}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              style={st.melodyInput}
            />
          </View>
        ))}
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  col: { gap: 12 },
  classicBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: STUDIO_COLORS.ink,
    padding: 12,
    gap: 10,
  },
  classicBannerLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  classicBannerTitle: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  classicBannerSub: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 16,
    color: STUDIO_COLORS.ink,
    marginTop: 2,
  },
  classicSwitchBtn: {
    alignSelf: 'flex-start',
    backgroundColor: STUDIO_COLORS.yellow,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  classicSwitchBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  subPanel: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.borderSoft,
    padding: 10,
    gap: 6,
    marginTop: 4,
  },
  melodyWrap: { gap: 6, marginTop: 4 },
  melodyTitle: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: STUDIO_COLORS.ink },
  melodyDesc: { fontFamily: BODY_FONT, fontSize: 11, color: STUDIO_COLORS.muted },
  melodyInput: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    lineHeight: 18,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    borderRadius: 8,
    padding: 10,
    minHeight: 110,
    textAlignVertical: 'top',
  },
});
