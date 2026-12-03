/**
 * Tab 4: all 60 Armory Weapon Voices & 192 Weapon Evolutions (64 × 3 variants A/B/C).
 * Audition Sting / 1-Bar Riff / Add to Live Band Spotlight / Solo / Mute,
 * edit Riff/Sting/Drum switches, instrument, octave, pan, gain, 16-step riff & beat grids,
 * and customize each weapon's 3 evolution fanfares & active music themes.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { band, unlockAudio } from '@/audio';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  deepEqual,
  type AudioConfig,
  type EvolutionOverrideConfig,
} from '@/audio/config';
import type { FightMood } from '@/audio/director';
import { DRUM_IDS, INSTRUMENT_IDS, INSTRUMENT_NAMES, type DrumId, type InstrumentId } from '@/audio/instruments';
import { baseThemeOf, themeOf } from '@/audio/themes';
import type { EvolutionGroove } from '@/audio/voices';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { WEAPON_ROLES, weaponRole, type WeaponRole } from '@/adventure/data/weaponRoles';
import { RADIUS } from '@/utils/colors';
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

const RIFF_TOKENS = ['.', '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const BEAT_TOKENS = ['.', 'x', 'o'] as const;
const INST_OPTS = INSTRUMENT_IDS.map((id) => ({ value: id, label: INSTRUMENT_NAMES[id] }));
const DRUM_OPTS = [{ value: '', label: 'None' }, ...DRUM_IDS.map((id) => ({ value: id, label: id }))];
const GROOVE_OPTS: readonly { value: EvolutionGroove; label: string }[] = [
  { value: 'fourFloor', label: 'fourFloor' },
  { value: 'gallop', label: 'gallop' },
  { value: 'breakbeat', label: 'breakbeat' },
  { value: 'march', label: 'march' },
];
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export interface WeaponsTabProps {
  cfg: AudioConfig;
  mood: FightMood;
  running: boolean;
  onPatchMood: (patch: Partial<FightMood>) => void;
}

export const WeaponsTab: React.FC<WeaponsTabProps> = ({ cfg, mood, running, onPatchMood }) => {
  const [roleFilter, setRoleFilter] = useState<WeaponRole | 'all'>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>('blast-powder');
  const [soloId, setSoloId] = useState<string | null>(() => band.soloWeapon);

  const allWeaponIds = useMemo(() => Object.keys(cfg.weapons), [cfg.weapons]);

  const filteredIds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allWeaponIds.filter((id) => {
      if (roleFilter !== 'all' && weaponRole(id) !== roleFilter) return false;
      if (!q) return true;
      const w = cfg.weapons[id];
      return (
        id.toLowerCase().includes(q) ||
        INSTRUMENT_NAMES[w.inst].toLowerCase().includes(q) ||
        w.why.toLowerCase().includes(q)
      );
    });
  }, [allWeaponIds, roleFilter, search, cfg.weapons]);

  const toggleInBand = (id: string) => {
    const inBand = mood.weapons.includes(id);
    onPatchMood({
      weapons: inBand ? mood.weapons.filter((w) => w !== id) : [...mood.weapons, id],
    });
  };

  const toggleSolo = (id: string) => {
    const next = soloId === id ? null : id;
    band.setSoloWeapon(next);
    setSoloId(next);
    if (next && !mood.weapons.includes(next)) {
      onPatchMood({ weapons: [...mood.weapons, next] });
    }
  };

  const toggleEvoInBand = (evoId: string) => {
    const active = mood.evolutions.includes(evoId);
    onPatchMood({
      evolutions: active ? mood.evolutions.filter((e) => e !== evoId) : [...mood.evolutions, evoId],
      evolutionEndsMs: 30000,
    });
  };

  const patchEvo = (evoId: string, patch: Partial<EvolutionOverrideConfig>) => {
    AudioConfigStore.update((d) => {
      d.evolutions.overrides[evoId] = { ...(d.evolutions.overrides[evoId] ?? {}), ...patch };
    });
  };

  const resetEvo = (evoId: string) => {
    AudioConfigStore.update((d) => {
      delete d.evolutions.overrides[evoId];
    });
  };

  return (
    <View style={st.col}>
      {/* Global Evolution Controls */}
      <SectionCard
        title="Evolutions Global Mix (192 Themes)"
        subtitle="Master switch and gain scaling for all 64 × 3 weapon evolution fanfares & active music layers"
        icon="delapouite/sparkles"
        modified={!deepEqual(cfg.evolutions, FACTORY_AUDIO_CONFIG.evolutions)}
        onReset={() => AudioConfigStore.resetSection('evolutions')}
      >
        <ToggleRow
          testID="studio-evos-enabled"
          label="Weapon Evolutions Audio"
          value={cfg.evolutions.enabled}
          modified={cfg.evolutions.enabled !== FACTORY_AUDIO_CONFIG.evolutions.enabled}
          onChange={(on) => AudioConfigStore.update((d) => { d.evolutions.enabled = on; })}
        />
        <AudioSlider
          label="Evolution Fanfare Gain"
          value={cfg.evolutions.fanfareGain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.evolutions.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.evolutions.fanfareGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.evolutions.fanfareGain = v; })}
        />
        <AudioSlider
          label="Active Evolution Music Layer Gain"
          value={cfg.evolutions.layerGain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.evolutions.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.evolutions.layerGain}
          onChange={(v) => AudioConfigStore.update((d) => { d.evolutions.layerGain = v; })}
        />
      </SectionCard>

      {/* Search, Role Filter & Bulk Tools */}
      <SectionCard
        title={`Armory Weapons (${filteredIds.length} / ${allWeaponIds.length})`}
        subtitle="Audition stings/riffs, spotlight in live band, solo, toggle Riff/Sting/Drum switches, or edit patterns"
        icon="lorc/crossed-swords"
        modified={!deepEqual(cfg.weapons, FACTORY_AUDIO_CONFIG.weapons)}
        onReset={() => AudioConfigStore.resetSection('weapons')}
      >
        <TextInput
          testID="studio-weapons-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Search weapon, instrument, or description…"
          placeholderTextColor={STUDIO_COLORS.muted}
          style={st.searchInput}
        />

        <View style={st.wrap}>
          <StudioChip label={`All (${allWeaponIds.length})`} small active={roleFilter === 'all'} onPress={() => setRoleFilter('all')} />
          {WEAPON_ROLES.map((r) => (
            <StudioChip
              key={r.id}
              label={r.label}
              small
              active={roleFilter === r.id}
              onPress={() => setRoleFilter(r.id)}
            />
          ))}
        </View>

        <View style={st.wrap}>
          <StudioChip
            label="Enable All"
            small
            accent="teal"
            onPress={() =>
              AudioConfigStore.update((d) => {
                for (const id of Object.keys(d.weapons)) d.weapons[id].enabled = true;
              })
            }
          />
          <StudioChip
            label="Mute All"
            small
            accent="red"
            onPress={() =>
              AudioConfigStore.update((d) => {
                for (const id of Object.keys(d.weapons)) d.weapons[id].enabled = false;
              })
            }
          />
          {soloId ? (
            <StudioChip
              label={`Clear Solo (${soloId})`}
              small
              accent="yellow"
              onPress={() => {
                band.setSoloWeapon(null);
                setSoloId(null);
              }}
            />
          ) : null}
          {mood.weapons.length > 0 ? (
            <StudioChip
              label={`Clear Band (${mood.weapons.length})`}
              small
              onPress={() => onPatchMood({ weapons: [] })}
            />
          ) : null}
        </View>

        <View style={st.list}>
          {filteredIds.map((id) => {
            const w = cfg.weapons[id];
            const def = FACTORY_AUDIO_CONFIG.weapons[id];
            const mod = !deepEqual(w, def);
            const inBand = mood.weapons.includes(id);
            const isSolo = soloId === id;
            const isOpen = expandedId === id;
            const evos = evolutionsForWeapon(id);

            return (
              <View key={id} style={[st.weaponCard, !w.enabled && st.weaponMuted]}>
                <View style={st.weaponTop}>
                  <TouchableOpacity
                    testID={`studio-weapon-${id}`}
                    onPress={() => setExpandedId(isOpen ? null : id)}
                    onLongPress={() => toggleInBand(id)}
                    style={st.weaponTitleArea}
                  >
                    <View style={st.titleRow}>
                      {mod && <View style={st.modDot} />}
                      <Text style={st.weaponName} numberOfLines={1}>
                        {id}
                      </Text>
                      <Text style={st.weaponInstBadge}>{INSTRUMENT_NAMES[w.inst]}</Text>
                    </View>
                    <Text style={st.weaponWhy} numberOfLines={1}>
                      {w.why}
                    </Text>
                  </TouchableOpacity>

                  <View style={st.btnCluster}>
                    <StudioChip
                      label="Sting"
                      small
                      accent="yellow"
                      onPress={() => {
                        unlockAudio();
                        band.fire(id);
                      }}
                    />
                    <StudioChip
                      label="Riff"
                      small
                      onPress={() => {
                        unlockAudio();
                        band.audition(id);
                      }}
                    />
                    <StudioChip
                      label={inBand ? 'In Band' : '+Band'}
                      small
                      accent="teal"
                      active={inBand}
                      onPress={() => toggleInBand(id)}
                    />
                    <StudioChip
                      label="Solo"
                      small
                      accent="yellow"
                      active={isSolo}
                      onPress={() => toggleSolo(id)}
                    />
                    <StudioChip
                      label={w.enabled ? 'ON' : 'MUTE'}
                      small
                      accent={w.enabled ? 'teal' : 'red'}
                      active
                      onPress={() => AudioConfigStore.update((d) => { d.weapons[id].enabled = !d.weapons[id].enabled; })}
                    />
                    <StudioChip
                      label={isOpen ? 'Hide' : 'Edit'}
                      small
                      active={isOpen}
                      onPress={() => setExpandedId(isOpen ? null : id)}
                    />
                  </View>
                </View>

                {isOpen ? (
                  <View style={st.editorBody}>
                    <View style={st.switchGrid}>
                      <ToggleRow
                        label="Master Enabled"
                        value={w.enabled}
                        modified={w.enabled !== def.enabled}
                        onChange={(on) => AudioConfigStore.update((d) => { d.weapons[id].enabled = on; })}
                      />
                      <ToggleRow
                        label="Background Band Riff"
                        subtitle="Plays 1-bar riff during band spotlight turns"
                        value={w.riffEnabled}
                        modified={w.riffEnabled !== def.riffEnabled}
                        onChange={(on) => AudioConfigStore.update((d) => { d.weapons[id].riffEnabled = on; })}
                      />
                      <ToggleRow
                        label="Fire Sting SFX"
                        subtitle="Plays quick run when weapon triggers on a Set"
                        value={w.stingEnabled}
                        modified={w.stingEnabled !== def.stingEnabled}
                        onChange={(on) => AudioConfigStore.update((d) => { d.weapons[id].stingEnabled = on; })}
                      />
                      <ToggleRow
                        label="Percussion Beat Layer"
                        subtitle="Plays optional Drum 1 / Drum 2 beat"
                        value={w.drumEnabled}
                        modified={w.drumEnabled !== def.drumEnabled}
                        onChange={(on) => AudioConfigStore.update((d) => { d.weapons[id].drumEnabled = on; })}
                      />
                    </View>

                    <AudioSlider
                      label="Weapon Volume Trim"
                      value={w.gain}
                      min={0}
                      max={2}
                      step={0.05}
                      format={pct}
                      defaultValue={def.gain}
                      onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].gain = v; })}
                    />
                    <AudioSlider
                      label="Octave"
                      value={w.octave}
                      min={1}
                      max={7}
                      step={1}
                      defaultValue={def.octave}
                      onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].octave = v; })}
                    />
                    <AudioSlider
                      label="Stereo Pan (-1 L … +1 R)"
                      value={w.pan}
                      min={-1}
                      max={1}
                      step={0.05}
                      defaultValue={def.pan}
                      onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].pan = v; })}
                    />

                    <SegmentedPicker
                      label="Instrument Voice"
                      options={INST_OPTS}
                      value={w.inst}
                      onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].inst = v as InstrumentId; })}
                    />

                    <StepGrid16
                      label="16-Step Riff (scale steps 0–9 · - hold · . rest)"
                      pattern={w.riff}
                      tokens={RIFF_TOKENS}
                      onChange={(p) => AudioConfigStore.update((d) => { d.weapons[id].riff = p; })}
                    />

                    <SegmentedPicker
                      label="Drum 1 (x)"
                      options={DRUM_OPTS}
                      value={w.drum}
                      onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].drum = v as DrumId | ''; })}
                    />
                    <SegmentedPicker
                      label="Drum 2 (o)"
                      options={DRUM_OPTS}
                      value={w.drum2}
                      onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].drum2 = v as DrumId | ''; })}
                    />

                    <StepGrid16
                      label="16-Step Percussion Beat (x = Drum 1 · o = Drum 2)"
                      pattern={w.beat}
                      tokens={BEAT_TOKENS}
                      onChange={(p) => AudioConfigStore.update((d) => { d.weapons[id].beat = p; })}
                    />

                    {mod ? (
                      <StudioChip
                        label={`Reset "${id}" Voice to Default`}
                        small
                        accent="red"
                        onPress={() =>
                          AudioConfigStore.update((d) => {
                            d.weapons[id] = { ...FACTORY_AUDIO_CONFIG.weapons[id] };
                          })
                        }
                      />
                    ) : null}

                    {/* 3 Per-Weapon Evolutions A / B / C */}
                    {evos.length > 0 ? (
                      <View style={st.evoBlock}>
                        <Text style={st.evoHeading}>EVOLUTIONS FOR {id.toUpperCase()} (A / B / C)</Text>
                        {evos.map((evo) => {
                          const slotLabel = ['A', 'B', 'C'][evo.slotIndex];
                          const t = themeOf(evo.id);
                          const base = baseThemeOf(evo.id);
                          const ov = cfg.evolutions.overrides[evo.id];
                          const evoOn = ov?.enabled !== false;
                          const evoGain = ov?.gain ?? 1;
                          const liveEvo = mood.evolutions.includes(evo.id);
                          return (
                            <View key={evo.id} style={st.evoItem}>
                              <View style={st.weaponTop}>
                                <View style={{ flex: 1, minWidth: 140 }}>
                                  <Text style={st.evoName}>
                                    {slotLabel}: {evo.name}
                                  </Text>
                                  <Text style={st.weaponWhy}>
                                    +{t.lift} st · brighten {t.brighten} · {t.groove} · {INSTRUMENT_NAMES[t.insts[0]]} + {INSTRUMENT_NAMES[t.insts[1]]}
                                  </Text>
                                </View>
                                <View style={st.btnCluster}>
                                  <StudioChip
                                    testID={`studio-evo-${evo.id}`}
                                    label="Fanfare"
                                    small
                                    accent="yellow"
                                    onPress={() => {
                                      unlockAudio();
                                      band.auditionEvolution(evo.id);
                                    }}
                                  />
                                  <StudioChip
                                    label={liveEvo ? 'Live' : '+Band'}
                                    small
                                    accent="teal"
                                    active={liveEvo}
                                    onPress={() => {
                                      toggleEvoInBand(evo.id);
                                      if (!liveEvo && running) {
                                        unlockAudio();
                                        band.playCutInEvolve(evo.id);
                                      }
                                    }}
                                  />
                                  <StudioChip
                                    label={evoOn ? 'ON' : 'OFF'}
                                    small
                                    accent={evoOn ? 'teal' : 'red'}
                                    active
                                    onPress={() => patchEvo(evo.id, { enabled: !evoOn })}
                                  />
                                  {ov ? (
                                    <StudioChip label="RST" small onPress={() => resetEvo(evo.id)} />
                                  ) : null}
                                </View>
                              </View>

                              <AudioSlider
                                compact
                                label="Evolution Gain"
                                value={evoGain}
                                min={0}
                                max={2}
                                step={0.05}
                                format={pct}
                                defaultValue={1}
                                onChange={(v) => patchEvo(evo.id, { gain: v })}
                              />
                              <AudioSlider
                                compact
                                label="Key Lift (semitones)"
                                value={t.lift}
                                min={-6}
                                max={12}
                                step={1}
                                defaultValue={base.lift}
                                onChange={(v) => patchEvo(evo.id, { lift: v })}
                              />
                              <AudioSlider
                                compact
                                label="Mode Brighten Steps"
                                value={t.brighten}
                                min={-2}
                                max={4}
                                step={1}
                                defaultValue={base.brighten}
                                onChange={(v) => patchEvo(evo.id, { brighten: v })}
                              />
                              <SegmentedPicker
                                label="Groove"
                                options={GROOVE_OPTS}
                                value={t.groove}
                                onChange={(v) => patchEvo(evo.id, { groove: v as EvolutionGroove })}
                              />
                              <SegmentedPicker
                                label="Companion Instrument"
                                options={INST_OPTS}
                                value={t.insts[1]}
                                onChange={(v) => patchEvo(evo.id, { companionInst: v as InstrumentId })}
                              />
                              <View style={st.fanfareRow}>
                                <Text style={st.fanfareLbl}>Fanfare Steps (comma-sep):</Text>
                                <TextInput
                                  value={t.fanfare.join(',')}
                                  onChangeText={(txt) => {
                                    const nums = txt
                                      .split(',')
                                      .map((s) => Number.parseInt(s.trim(), 10))
                                      .filter((n) => Number.isFinite(n));
                                    if (nums.length > 0) patchEvo(evo.id, { fanfare: nums });
                                  }}
                                  style={st.fanfareInput}
                                />
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                ) : null}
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
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
  list: { gap: 8 },
  weaponCard: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    padding: 9,
    gap: 8,
  },
  weaponMuted: { opacity: 0.65, backgroundColor: STUDIO_COLORS.paper },
  weaponTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  weaponTitleArea: { flex: 1, minWidth: 150, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  modDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: STUDIO_COLORS.teal },
  weaponName: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: STUDIO_COLORS.ink },
  weaponInstBadge: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: STUDIO_COLORS.teal,
    backgroundColor: STUDIO_COLORS.paper,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  weaponWhy: { fontFamily: BODY_FONT, fontSize: 11, color: STUDIO_COLORS.muted },
  btnCluster: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  editorBody: {
    borderTopWidth: 1,
    borderTopColor: STUDIO_COLORS.borderSoft,
    paddingTop: 8,
    gap: 6,
  },
  switchGrid: { gap: 2 },
  evoBlock: {
    marginTop: 6,
    padding: 8,
    borderRadius: 8,
    backgroundColor: STUDIO_COLORS.paper,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.borderSoft,
    gap: 8,
  },
  evoHeading: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  evoItem: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
    padding: 8,
    gap: 4,
  },
  evoName: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  fanfareRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  fanfareLbl: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: STUDIO_COLORS.muted },
  fanfareInput: {
    flex: 1,
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.paper,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
