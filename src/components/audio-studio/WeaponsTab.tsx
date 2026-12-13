/**
 * Tab 4: All 60 Armory Weapon Voices & 192 Weapon Evolutions (64 × 3 variants A/B/C).
 * Audition Sting / 1-Bar Riff / Live Band Spotlight / Solo / Mute, edit switches & patterns.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { band, unlockAudio } from '@/audio';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, deepEqual, type AudioConfig, type EvolutionOverrideConfig } from '@/audio/config';
import type { FightMood } from '@/audio/director';
import { INSTRUMENT_NAMES, type DrumId, type InstrumentId } from '@/audio/instruments';
import { baseThemeOf, themeOf } from '@/audio/themes';
import type { EvolutionGroove } from '@/audio/voices';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { WEAPON_ROLES, weaponRole, type WeaponRole } from '@/adventure/data/weaponRoles';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  AudioSlider, DRUM_OPTS, FieldSliders, GROOVE_OPTS, INST_OPTS, STUDIO_COLORS,
  SectionCard, SegmentedPicker, StepGrid16, StudioChip, ToggleRow, pct, studioSt,
  type NumericKey, type SliderField,
} from './AudioControls';

const RIFF_TOKENS = ['.', '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const BEAT_TOKENS = ['.', 'x', 'o'] as const;

type WeaponCfg = AudioConfig['weapons'][string];
const WEAPON_BOOLS: readonly ['enabled' | 'riffEnabled' | 'stingEnabled' | 'drumEnabled', string, string?][] = [
  ['enabled', 'Master Enabled'],
  ['riffEnabled', 'Background Band Riff', 'Plays 1-bar riff during band spotlight turns'],
  ['stingEnabled', 'Fire Sting SFX', 'Plays quick run when weapon triggers on a Set'],
  ['drumEnabled', 'Percussion Beat Layer', 'Plays optional Drum 1 / Drum 2 beat'],
];
const WEAPON_SLIDERS: readonly SliderField<NumericKey<WeaponCfg>>[] = [
  { key: 'gain', label: 'Weapon Volume Trim', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'octave', label: 'Octave', min: 1, max: 7, step: 1 },
  { key: 'pan', label: 'Stereo Pan (-1 L … +1 R)', min: -1, max: 1, step: 0.05 },
];
const EVO_GLOBAL_SLIDERS: readonly SliderField<NumericKey<AudioConfig['evolutions']>>[] = [
  { key: 'fanfareGain', label: 'Evolution Fanfare Gain', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'layerGain', label: 'Active Evolution Music Layer Gain', min: 0, max: 2, step: 0.05, format: pct },
];

export interface WeaponsTabProps {
  cfg: AudioConfig; mood: FightMood; running: boolean; onPatchMood: (patch: Partial<FightMood>) => void;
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
      return id.toLowerCase().includes(q) || INSTRUMENT_NAMES[w.inst].toLowerCase().includes(q) || w.why.toLowerCase().includes(q);
    });
  }, [allWeaponIds, roleFilter, search, cfg.weapons]);

  const toggleInBand = (id: string) =>
    onPatchMood({ weapons: mood.weapons.includes(id) ? mood.weapons.filter((w) => w !== id) : [...mood.weapons, id] });
  const toggleSolo = (id: string) => {
    const next = soloId === id ? null : id;
    band.setSoloWeapon(next);
    setSoloId(next);
    if (next && !mood.weapons.includes(next)) onPatchMood({ weapons: [...mood.weapons, next] });
  };
  const toggleEvoInBand = (evoId: string) =>
    onPatchMood({ evolutions: mood.evolutions.includes(evoId) ? mood.evolutions.filter((e) => e !== evoId) : [...mood.evolutions, evoId], evolutionEndsMs: 30000 });
  const patchEvo = (evoId: string, patch: Partial<EvolutionOverrideConfig>) =>
    AudioConfigStore.update((d) => { d.evolutions.overrides[evoId] = { ...(d.evolutions.overrides[evoId] ?? {}), ...patch }; });
  const setAllEnabled = (enabled: boolean) =>
    AudioConfigStore.update((d) => { for (const id of Object.keys(d.weapons)) d.weapons[id].enabled = enabled; });

  return (
    <View style={studioSt.col}>
      <SectionCard title="Evolutions Global Mix (192 Themes)" subtitle="Master switch and gain scaling for all 64 × 3 weapon evolution fanfares & active music layers" icon="delapouite/sparkles" modified={!deepEqual(cfg.evolutions, FACTORY_AUDIO_CONFIG.evolutions)} onReset={() => AudioConfigStore.resetSection('evolutions')}>
        <ToggleRow testID="studio-evos-enabled" label="Weapon Evolutions Audio" value={cfg.evolutions.enabled} modified={cfg.evolutions.enabled !== FACTORY_AUDIO_CONFIG.evolutions.enabled} onChange={(on) => AudioConfigStore.update((d) => { d.evolutions.enabled = on; })} />
        <FieldSliders data={cfg.evolutions} defaults={FACTORY_AUDIO_CONFIG.evolutions} fields={EVO_GLOBAL_SLIDERS} disabled={!cfg.evolutions.enabled} onField={(k, v) => AudioConfigStore.update((d) => { d.evolutions[k] = v; })} />
      </SectionCard>

      <SectionCard title={`Armory Weapons (${filteredIds.length} / ${allWeaponIds.length})`} subtitle="Audition stings/riffs, spotlight in live band, solo, toggle Riff/Sting/Drum switches, or edit patterns" icon="lorc/crossed-swords" modified={!deepEqual(cfg.weapons, FACTORY_AUDIO_CONFIG.weapons)} onReset={() => AudioConfigStore.resetSection('weapons')}>
        <TextInput testID="studio-weapons-search" value={search} onChangeText={setSearch} placeholder="Search weapon, instrument, or description…" placeholderTextColor={STUDIO_COLORS.muted} style={studioSt.searchInput} />
        <View style={studioSt.wrap}>
          <StudioChip label={`All (${allWeaponIds.length})`} small active={roleFilter === 'all'} onPress={() => setRoleFilter('all')} />
          {WEAPON_ROLES.map((r) => <StudioChip key={r.id} label={r.label} small active={roleFilter === r.id} onPress={() => setRoleFilter(r.id)} />)}
        </View>
        <View style={studioSt.wrap}>
          <StudioChip label="Enable All" small accent="teal" onPress={() => setAllEnabled(true)} />
          <StudioChip label="Mute All" small accent="red" onPress={() => setAllEnabled(false)} />
          {soloId ? <StudioChip label={`Clear Solo (${soloId})`} small accent="yellow" onPress={() => { band.setSoloWeapon(null); setSoloId(null); }} /> : null}
          {mood.weapons.length > 0 ? <StudioChip label={`Clear Band (${mood.weapons.length})`} small onPress={() => onPatchMood({ weapons: [] })} /> : null}
        </View>

        <View style={{ gap: 8 }}>
          {filteredIds.map((id) => {
            const w = cfg.weapons[id];
            const def = FACTORY_AUDIO_CONFIG.weapons[id];
            const mod = !deepEqual(w, def);
            const inBand = mood.weapons.includes(id);
            const isOpen = expandedId === id;
            const evos = evolutionsForWeapon(id);
            return (
              <View key={id} style={[studioSt.itemCard, st.weaponCard, !w.enabled && studioSt.mutedCard]}>
                <View style={studioSt.itemTop}>
                  <TouchableOpacity testID={`studio-weapon-${id}`} onPress={() => setExpandedId(isOpen ? null : id)} onLongPress={() => toggleInBand(id)} style={{ flex: 1, minWidth: 150, gap: 2 }}>
                    <View style={studioSt.wrap}>
                      {mod && <View style={studioSt.modDot} />}
                      <Text style={studioSt.itemName} numberOfLines={1}>{id}</Text>
                      <Text style={st.instBadge}>{INSTRUMENT_NAMES[w.inst]}</Text>
                    </View>
                    <Text style={studioSt.itemSub} numberOfLines={1}>{w.why}</Text>
                  </TouchableOpacity>
                  <View style={studioSt.btnCluster}>
                    <StudioChip label="Sting" small accent="yellow" onPress={() => { unlockAudio(); band.fire(id); }} />
                    <StudioChip label="Riff" small onPress={() => { unlockAudio(); band.audition(id); }} />
                    <StudioChip label={inBand ? 'In Band' : '+Band'} small accent="teal" active={inBand} onPress={() => toggleInBand(id)} />
                    <StudioChip label="Solo" small accent="yellow" active={soloId === id} onPress={() => toggleSolo(id)} />
                    <StudioChip label={w.enabled ? 'ON' : 'MUTE'} small accent={w.enabled ? 'teal' : 'red'} active onPress={() => AudioConfigStore.update((d) => { d.weapons[id].enabled = !d.weapons[id].enabled; })} />
                    <StudioChip label={isOpen ? 'Hide' : 'Edit'} small active={isOpen} onPress={() => setExpandedId(isOpen ? null : id)} />
                  </View>
                </View>

                {isOpen ? (
                  <View style={studioSt.editorBody}>
                    {WEAPON_BOOLS.map(([key, label, subtitle]) => (
                      <ToggleRow key={key} label={label} subtitle={subtitle} value={w[key]} modified={w[key] !== def[key]} onChange={(on) => AudioConfigStore.update((d) => { d.weapons[id][key] = on; })} />
                    ))}
                    <FieldSliders data={w} defaults={def} fields={WEAPON_SLIDERS} onField={(k, v) => AudioConfigStore.update((d) => { d.weapons[id][k] = v; })} />
                    <SegmentedPicker label="Instrument Voice" options={INST_OPTS} value={w.inst} onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].inst = v as InstrumentId; })} />
                    <StepGrid16 label="16-Step Riff (scale steps 0–9 · - hold · . rest)" pattern={w.riff} tokens={RIFF_TOKENS} onChange={(p) => AudioConfigStore.update((d) => { d.weapons[id].riff = p; })} />
                    <SegmentedPicker label="Drum 1 (x)" options={DRUM_OPTS} value={w.drum} onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].drum = v as DrumId | ''; })} />
                    <SegmentedPicker label="Drum 2 (o)" options={DRUM_OPTS} value={w.drum2} onChange={(v) => AudioConfigStore.update((d) => { d.weapons[id].drum2 = v as DrumId | ''; })} />
                    <StepGrid16 label="16-Step Percussion Beat (x = Drum 1 · o = Drum 2)" pattern={w.beat} tokens={BEAT_TOKENS} onChange={(p) => AudioConfigStore.update((d) => { d.weapons[id].beat = p; })} />
                    {mod ? <StudioChip label={`Reset "${id}" Voice to Default`} small accent="red" onPress={() => AudioConfigStore.update((d) => { d.weapons[id] = { ...FACTORY_AUDIO_CONFIG.weapons[id] }; })} /> : null}

                    {evos.length > 0 ? (
                      <View style={st.evoBlock}>
                        <Text style={st.evoHeading}>EVOLUTIONS FOR {id.toUpperCase()} (A / B / C)</Text>
                        {evos.map((evo) => {
                          const t = themeOf(evo.id);
                          const base = baseThemeOf(evo.id);
                          const ov = cfg.evolutions.overrides[evo.id];
                          const evoOn = ov?.enabled !== false;
                          const liveEvo = mood.evolutions.includes(evo.id);
                          return (
                            <View key={evo.id} style={studioSt.borderedRow}>
                              <View style={studioSt.itemTop}>
                                <View style={{ flex: 1, minWidth: 140 }}>
                                  <Text style={st.evoName}>{['A', 'B', 'C'][evo.slotIndex]}: {evo.name}</Text>
                                  <Text style={studioSt.itemSub}>+{t.lift} st · brighten {t.brighten} · {t.groove} · {INSTRUMENT_NAMES[t.insts[0]]} + {INSTRUMENT_NAMES[t.insts[1]]}</Text>
                                </View>
                                <View style={studioSt.btnCluster}>
                                  <StudioChip testID={`studio-evo-${evo.id}`} label="Fanfare" small accent="yellow" onPress={() => { unlockAudio(); band.auditionEvolution(evo.id); }} />
                                  <StudioChip label={liveEvo ? 'Live' : '+Band'} small accent="teal" active={liveEvo} onPress={() => { toggleEvoInBand(evo.id); if (!liveEvo && running) { unlockAudio(); band.playCutInEvolve(evo.id); } }} />
                                  <StudioChip label={evoOn ? 'ON' : 'OFF'} small accent={evoOn ? 'teal' : 'red'} active onPress={() => patchEvo(evo.id, { enabled: !evoOn })} />
                                  {ov ? <StudioChip label="RST" small onPress={() => AudioConfigStore.update((d) => { delete d.evolutions.overrides[evo.id]; })} /> : null}
                                </View>
                              </View>
                              <AudioSlider compact label="Evolution Gain" value={ov?.gain ?? 1} min={0} max={2} step={0.05} format={pct} defaultValue={1} onChange={(v) => patchEvo(evo.id, { gain: v })} />
                              <AudioSlider compact label="Key Lift (semitones)" value={t.lift} min={-6} max={12} step={1} defaultValue={base.lift} onChange={(v) => patchEvo(evo.id, { lift: v })} />
                              <AudioSlider compact label="Mode Brighten Steps" value={t.brighten} min={-2} max={4} step={1} defaultValue={base.brighten} onChange={(v) => patchEvo(evo.id, { brighten: v })} />
                              <SegmentedPicker label="Groove" options={GROOVE_OPTS} value={t.groove} onChange={(v) => patchEvo(evo.id, { groove: v as EvolutionGroove })} />
                              <SegmentedPicker label="Companion Instrument" options={INST_OPTS} value={t.insts[1]} onChange={(v) => patchEvo(evo.id, { companionInst: v as InstrumentId })} />
                              <View style={st.fanfareRow}>
                                <Text style={st.fanfareLbl}>Fanfare Steps (comma-sep):</Text>
                                <TextInput
                                  value={t.fanfare.join(',')}
                                  onChangeText={(txt) => { const nums = txt.split(',').map((s) => Number.parseInt(s.trim(), 10)).filter(Number.isFinite); if (nums.length > 0) patchEvo(evo.id, { fanfare: nums }); }}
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
  weaponCard: { borderRadius: 10, borderBottomWidth: 3, padding: 9, gap: 8 },
  instBadge: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: STUDIO_COLORS.teal, backgroundColor: STUDIO_COLORS.paper, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 4 },
  evoBlock: { marginTop: 6, padding: 8, borderRadius: 8, backgroundColor: STUDIO_COLORS.paper, borderWidth: 1.5, borderColor: STUDIO_COLORS.borderSoft, gap: 8 },
  evoHeading: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: STUDIO_COLORS.ink },
  evoName: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  fanfareRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  fanfareLbl: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: STUDIO_COLORS.muted },
  fanfareInput: { flex: 1, fontFamily: MONO_FONT, fontSize: 11.5, color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.paper, borderWidth: 1, borderColor: STUDIO_COLORS.borderSoft, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 4 },
});
