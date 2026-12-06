/**
 * Tab 5: Payout & Chain Rules, All 6 Fighter Voices, All 82 Band Cues (with per-cue
 * enable, gain, tier, immediate, space, pitch shift, speed scale, music/SFX ducking),
 * and All 30 Legacy/Menu `sfx()` Sounds.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  band,
  FIGHTER_VOICE_IDS,
  FIGHTER_VOICE_META,
  sfx,
  unlockAudio,
  type CueName,
  type FighterCallKind,
} from '@/audio';
import { CUE_NAMES } from '@/audio/band';
import type { SfxTier, Space } from '@/audio/chip';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  LEGACY_SFX_NAMES,
  deepEqual,
  type AudioConfig,
} from '@/audio/config';
import { DRUM_IDS, INSTRUMENT_IDS, INSTRUMENT_NAMES, type DrumId, type InstrumentId } from '@/audio/instruments';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  AudioSlider,
  STUDIO_COLORS,
  SectionCard,
  SegmentedPicker,
  StudioChip,
  ToggleRow,
} from './AudioControls';

const TIER_OPTS = [
  { value: 'S', label: 'Tier S' },
  { value: 'A', label: 'Tier A' },
  { value: 'B', label: 'Tier B' },
  { value: 'C', label: 'Tier C' },
];
const SPACE_OPTS = [
  { value: 'default', label: 'Default' },
  { value: 'dry', label: 'Dry' },
  { value: 'sfxRoom', label: 'SFX Room' },
  { value: 'hall', label: 'Hall' },
];
const CALL_KINDS: readonly FighterCallKind[] = ['signature', 'cheer', 'hurt'];
const INST_OPTS = INSTRUMENT_IDS.map((id) => ({ value: id, label: INSTRUMENT_NAMES[id] }));
const SEC_OPTS = [
  ...INSTRUMENT_IDS.map((id) => ({ value: id, label: INSTRUMENT_NAMES[id] })),
  ...DRUM_IDS.map((id) => ({ value: id, label: `drum:${id}` })),
];
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export interface CuesTabProps {
  cfg: AudioConfig;
}

export const CuesTab: React.FC<CuesTabProps> = ({ cfg }) => {
  const [fighterKind, setFighterKind] = useState<FighterCallKind>('signature');
  const [expandedFighter, setExpandedFighter] = useState<string | null>(null);
  const [cueSearch, setCueSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<SfxTier | 'all'>('all');
  const [testAmount, setTestAmount] = useState(6);
  const [expandedCue, setExpandedCue] = useState<CueName | null>(null);

  const filteredCues = useMemo(() => {
    const q = cueSearch.trim().toLowerCase();
    return CUE_NAMES.filter((name) => {
      const c = cfg.cues[name];
      if (tierFilter !== 'all' && c.tier !== tierFilter) return false;
      if (q && !name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cueSearch, tierFilter, cfg.cues]);

  return (
    <View style={st.col}>
      {/* Payouts & Chain Rules */}
      <SectionCard
        title="Set Payouts & Cascade Chain Timing"
        subtitle="Tier 0–3 hit loudness curve, damage size breakpoints, jackpot chain length & picture sync"
        icon="lorc/bright-explosion"
        modified={!deepEqual(cfg.payouts, FACTORY_AUDIO_CONFIG.payouts)}
        onReset={() => AudioConfigStore.resetSection('payouts')}
      >
        <ToggleRow
          label="Set Payout Audio Enabled"
          value={cfg.payouts.enabled}
          modified={cfg.payouts.enabled !== FACTORY_AUDIO_CONFIG.payouts.enabled}
          onChange={(on) => AudioConfigStore.update((d) => { d.payouts.enabled = on; })}
        />
        <View style={st.wrap}>
          {(['Tap (T0)', 'Thump (T1)', 'Slam (T2)', 'MEGA (T3)'] as const).map((lbl, idx) => (
            <StudioChip
              key={lbl}
              label={`Test ${lbl}`}
              small
              accent="yellow"
              onPress={() => {
                unlockAudio();
                band.payout({ combo: idx * 2 + 1, tier: idx });
              }}
            />
          ))}
          <StudioChip
            label="Test Rainbow"
            small
            accent="teal"
            onPress={() => {
              unlockAudio();
              band.payout({ combo: 6, tier: 2, rainbow: true });
            }}
          />
        </View>
        {[0, 1, 2, 3].map((idx) => (
          <AudioSlider
            key={idx}
            compact
            label={`Payout Tier ${idx} Gain`}
            value={cfg.payouts.tierGains[idx]}
            min={0}
            max={2}
            step={0.02}
            format={pct}
            defaultValue={FACTORY_AUDIO_CONFIG.payouts.tierGains[idx]}
            onChange={(v) => AudioConfigStore.update((d) => { d.payouts.tierGains[idx] = v; })}
          />
        ))}
        {(['Big Hit (T1) Damage', 'Huge Hit (T2) Damage', 'MEGA Hit (T3) Damage'] as const).map((lbl, idx) => (
          <AudioSlider
            key={lbl}
            compact
            label={lbl}
            value={cfg.payouts.hitSizes[idx]}
            min={1}
            max={200}
            step={1}
            defaultValue={FACTORY_AUDIO_CONFIG.payouts.hitSizes[idx]}
            onChange={(v) => AudioConfigStore.update((d) => { d.payouts.hitSizes[idx] = v; })}
          />
        ))}
        <AudioSlider
          compact
          label="Jackpot Cash-Register Chain Count"
          value={cfg.payouts.jackpotChain}
          min={2}
          max={12}
          step={1}
          defaultValue={FACTORY_AUDIO_CONFIG.payouts.jackpotChain}
          onChange={(v) => AudioConfigStore.update((d) => { d.payouts.jackpotChain = v; })}
        />
        <AudioSlider
          compact
          label="Max Sounds Per Cascade Chain"
          value={cfg.payouts.maxChain}
          min={3}
          max={24}
          step={1}
          defaultValue={FACTORY_AUDIO_CONFIG.payouts.maxChain}
          onChange={(v) => AudioConfigStore.update((d) => { d.payouts.maxChain = v; })}
        />
        <AudioSlider
          compact
          label="Sound After Visual Impact (ms)"
          value={cfg.payouts.soundAfterPictureMs}
          min={0}
          max={64}
          step={2}
          unit=" ms"
          defaultValue={FACTORY_AUDIO_CONFIG.payouts.soundAfterPictureMs}
          onChange={(v) => AudioConfigStore.update((d) => { d.payouts.soundAfterPictureMs = v; })}
        />
      </SectionCard>

      {/* 14 Fighter Voices */}
      <SectionCard
        title="Fighter Voices (14 Characters)"
        subtitle="Audition signature, cheer & hurt calls; adjust per-fighter instrument, pan, volume & cooldown"
        icon="lorc/cat"
        modified={!deepEqual(cfg.fighters, FACTORY_AUDIO_CONFIG.fighters)}
        onReset={() => AudioConfigStore.resetSection('fighters')}
      >
        <ToggleRow
          label="All Fighter Voices Enabled"
          value={cfg.fighters.enabled}
          modified={cfg.fighters.enabled !== FACTORY_AUDIO_CONFIG.fighters.enabled}
          onChange={(on) => AudioConfigStore.update((d) => { d.fighters.enabled = on; })}
        />
        <AudioSlider
          label="Per-Fighter Call Cooldown (ms)"
          value={cfg.fighters.cooldownMs}
          min={0}
          max={6000}
          step={100}
          unit=" ms"
          defaultValue={FACTORY_AUDIO_CONFIG.fighters.cooldownMs}
          onChange={(v) => AudioConfigStore.update((d) => { d.fighters.cooldownMs = v; })}
        />
        <View style={st.wrap}>
          <Text style={st.inlineLbl}>Audition Kind:</Text>
          {CALL_KINDS.map((k) => (
            <StudioChip key={k} label={k} small active={fighterKind === k} onPress={() => setFighterKind(k)} />
          ))}
        </View>

        <View style={st.list}>
          {FIGHTER_VOICE_IDS.map((f) => {
            const fv = cfg.fighters.voices[f];
            const def = FACTORY_AUDIO_CONFIG.fighters.voices[f];
            const mod = !deepEqual(fv, def);
            const open = expandedFighter === f;
            return (
              <View key={f} style={[st.itemCard, !fv.enabled && st.mutedCard]}>
                <View style={st.itemTop}>
                  <View style={{ flex: 1, minWidth: 120 }}>
                    <Text style={st.itemName}>
                      {f}
                      {mod ? ' *' : ''}
                    </Text>
                    <Text style={st.itemSub}>{FIGHTER_VOICE_META[f].summary}</Text>
                  </View>
                  <View style={st.btnCluster}>
                    <StudioChip
                      testID={`studio-fighter-${f}`}
                      label={`Play (${fighterKind})`}
                      small
                      accent="yellow"
                      onPress={() => {
                        unlockAudio();
                        band.fighterCall(f, fighterKind, { bypassCooldown: true });
                      }}
                    />
                    <StudioChip
                      label={fv.enabled ? 'ON' : 'OFF'}
                      small
                      accent={fv.enabled ? 'teal' : 'red'}
                      active
                      onPress={() => AudioConfigStore.update((d) => { d.fighters.voices[f].enabled = !d.fighters.voices[f].enabled; })}
                    />
                    <StudioChip label={open ? 'Hide' : 'Edit'} small active={open} onPress={() => setExpandedFighter(open ? null : f)} />
                  </View>
                </View>

                {open ? (
                  <View style={st.editorBody}>
                    <AudioSlider
                      compact
                      label="Gain"
                      value={fv.gain}
                      min={0}
                      max={2}
                      step={0.05}
                      format={pct}
                      defaultValue={def.gain}
                      onChange={(v) => AudioConfigStore.update((d) => { d.fighters.voices[f].gain = v; })}
                    />
                    <AudioSlider
                      compact
                      label="Stereo Pan"
                      value={fv.pan}
                      min={-1}
                      max={1}
                      step={0.02}
                      defaultValue={def.pan}
                      onChange={(v) => AudioConfigStore.update((d) => { d.fighters.voices[f].pan = v; })}
                    />
                    <SegmentedPicker
                      label="Primary Instrument"
                      options={INST_OPTS}
                      value={fv.primaryInst}
                      onChange={(v) => AudioConfigStore.update((d) => { d.fighters.voices[f].primaryInst = v as InstrumentId; })}
                    />
                    <SegmentedPicker
                      label="Secondary Instrument / Drum"
                      options={SEC_OPTS}
                      value={fv.secondary}
                      onChange={(v) => AudioConfigStore.update((d) => { d.fighters.voices[f].secondary = v as InstrumentId | DrumId; })}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </SectionCard>

      {/* All 82 Band Cues */}
      <SectionCard
        title={`Band Cues (${filteredCues.length} / ${CUE_NAMES.length})`}
        subtitle="Enable/disable, trim volume, change priority tier, immediate vs grid-sync, space, pitch, speed & ducking"
        icon="lorc/sonic-boom"
        modified={!deepEqual(cfg.cues, FACTORY_AUDIO_CONFIG.cues)}
        onReset={() => AudioConfigStore.resetSection('cues')}
      >
        <TextInput
          testID="studio-cues-search"
          value={cueSearch}
          onChangeText={setCueSearch}
          placeholder="Search cue name (parry, hurt, blast, star, coin…)"
          placeholderTextColor={STUDIO_COLORS.muted}
          style={st.searchInput}
        />
        <View style={st.wrap}>
          <StudioChip label="All Tiers" small active={tierFilter === 'all'} onPress={() => setTierFilter('all')} />
          {(['S', 'A', 'B', 'C'] as const).map((t) => (
            <StudioChip key={t} label={`Tier ${t}`} small active={tierFilter === t} onPress={() => setTierFilter(t)} />
          ))}
        </View>
        <AudioSlider
          compact
          label="Audition Test Amount (scales coins, stars, multStep, multSlam)"
          value={testAmount}
          min={0}
          max={12}
          step={1}
          onChange={setTestAmount}
        />

        <View style={st.list}>
          {filteredCues.map((name) => {
            const c = cfg.cues[name];
            const def = FACTORY_AUDIO_CONFIG.cues[name];
            const mod = !deepEqual(c, def);
            const open = expandedCue === name;
            return (
              <View key={name} style={[st.itemCard, !c.enabled && st.mutedCard]}>
                <View style={st.itemTop}>
                  <TouchableOpacity
                    testID={`studio-cue-${name}`}
                    onPress={() => {
                      unlockAudio();
                      band.cue(name, { amount: testAmount });
                    }}
                    style={st.cueTitleTouch}
                  >
                    <Text style={st.itemName}>
                      {name}
                      {mod ? ' *' : ''}
                    </Text>
                    <Text style={st.cueMeta}>
                      Tier {c.tier} · {c.immediate ? 'Imm' : 'Grid'} · {pct(c.gain)}
                      {c.pitchShift !== 0 ? ` · ${c.pitchShift > 0 ? '+' : ''}${c.pitchShift}st` : ''}
                      {c.speedScale !== 1 ? ` · ${c.speedScale.toFixed(2)}×` : ''}
                      {c.space !== 'default' ? ` · ${c.space}` : ''}
                    </Text>
                  </TouchableOpacity>
                  <View style={st.btnCluster}>
                    <StudioChip
                      label="Play"
                      small
                      accent="yellow"
                      onPress={() => {
                        unlockAudio();
                        band.cue(name, { amount: testAmount });
                      }}
                    />
                    <StudioChip
                      label={c.enabled ? 'ON' : 'OFF'}
                      small
                      accent={c.enabled ? 'teal' : 'red'}
                      active
                      onPress={() => AudioConfigStore.update((d) => { d.cues[name].enabled = !d.cues[name].enabled; })}
                    />
                    <StudioChip label={open ? 'Hide' : 'Edit'} small active={open} onPress={() => setExpandedCue(open ? null : name)} />
                  </View>
                </View>

                {open ? (
                  <View style={st.editorBody}>
                    <AudioSlider
                      compact
                      label="Gain Trim"
                      value={c.gain}
                      min={0}
                      max={2}
                      step={0.05}
                      format={pct}
                      defaultValue={def.gain}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].gain = v; })}
                    />
                    <SegmentedPicker
                      label="Priority Tier"
                      options={TIER_OPTS}
                      value={c.tier}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].tier = v as SfxTier; })}
                    />
                    <ToggleRow
                      label="Immediate Playback (4 ms lookahead vs 32nd-note grid)"
                      value={c.immediate}
                      modified={c.immediate !== def.immediate}
                      onChange={(on) => AudioConfigStore.update((d) => { d.cues[name].immediate = on; })}
                    />
                    <SegmentedPicker
                      label="Room / Space Override"
                      options={SPACE_OPTS}
                      value={c.space}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].space = v as Space | 'default'; })}
                    />
                    <AudioSlider
                      compact
                      label="Pitch Shift (semitones)"
                      value={c.pitchShift}
                      min={-12}
                      max={12}
                      step={1}
                      format={(v) => (v > 0 ? `+${v} st` : `${v} st`)}
                      defaultValue={def.pitchShift}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].pitchShift = v; })}
                    />
                    <AudioSlider
                      compact
                      label="Speed / Cadence Scale"
                      value={c.speedScale}
                      min={0.5}
                      max={2}
                      step={0.05}
                      format={(v) => `${v.toFixed(2)}×`}
                      defaultValue={def.speedScale}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].speedScale = v; })}
                    />
                    <AudioSlider
                      compact
                      label="Music Ducking Scale"
                      value={c.duckMusicScale}
                      min={0}
                      max={2}
                      step={0.05}
                      format={pct}
                      defaultValue={def.duckMusicScale}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].duckMusicScale = v; })}
                    />
                    <AudioSlider
                      compact
                      label="SFX B/C Ducking Scale"
                      value={c.duckSfxScale}
                      min={0}
                      max={2}
                      step={0.05}
                      format={pct}
                      defaultValue={def.duckSfxScale}
                      onChange={(v) => AudioConfigStore.update((d) => { d.cues[name].duckSfxScale = v; })}
                    />
                    {mod ? (
                      <StudioChip
                        label={`Reset "${name}" Cue`}
                        small
                        accent="red"
                        onPress={() => AudioConfigStore.update((d) => { d.cues[name] = { ...def }; })}
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </SectionCard>

      {/* Legacy & Menu SFX (30) */}
      <SectionCard
        title={`Menu & Classic Mode SFX (${LEGACY_SFX_NAMES.length})`}
        subtitle="Non-battle UI clicks, card deal, Free Play & Prism match feedback"
        icon="delapouite/sound-on"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.legacySfx, FACTORY_AUDIO_CONFIG.legacySfx)}
        onReset={() => AudioConfigStore.resetSection('legacySfx')}
      >
        <View style={st.list}>
          {LEGACY_SFX_NAMES.map((name) => {
            const item = cfg.legacySfx[name];
            const def = FACTORY_AUDIO_CONFIG.legacySfx[name];
            return (
              <View key={name} style={[st.itemCard, !item.enabled && st.mutedCard]}>
                <View style={st.itemTop}>
                  <Text style={st.itemName}>{name}</Text>
                  <View style={st.btnCluster}>
                    <StudioChip
                      label="Play"
                      small
                      accent="yellow"
                      onPress={() => {
                        unlockAudio();
                        sfx(name);
                      }}
                    />
                    <StudioChip
                      label={item.enabled ? 'ON' : 'OFF'}
                      small
                      accent={item.enabled ? 'teal' : 'red'}
                      active
                      onPress={() => AudioConfigStore.update((d) => { d.legacySfx[name].enabled = !d.legacySfx[name].enabled; })}
                    />
                  </View>
                </View>
                <AudioSlider
                  compact
                  label="Gain"
                  value={item.gain}
                  min={0}
                  max={2}
                  step={0.05}
                  format={pct}
                  disabled={!item.enabled}
                  defaultValue={def.gain}
                  onChange={(v) => AudioConfigStore.update((d) => { d.legacySfx[name].gain = v; })}
                />
              </View>
            );
          })}
        </View>
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  col: { gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  inlineLbl: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.muted },
  searchInput: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    borderRadius: RADIUS.button,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  list: { gap: 6 },
  itemCard: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    padding: 8,
    gap: 6,
  },
  mutedCard: { opacity: 0.6, backgroundColor: STUDIO_COLORS.paper },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  cueTitleTouch: { flex: 1, minWidth: 140 },
  itemName: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: STUDIO_COLORS.ink },
  itemSub: { fontFamily: BODY_FONT, fontSize: 11, color: STUDIO_COLORS.muted },
  cueMeta: { fontFamily: MONO_FONT, fontSize: 10.5, color: STUDIO_COLORS.muted },
  btnCluster: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  editorBody: {
    borderTopWidth: 1,
    borderTopColor: STUDIO_COLORS.borderSoft,
    paddingTop: 6,
    gap: 4,
  },
});
