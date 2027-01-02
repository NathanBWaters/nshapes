/**
 * Tab 4: every weapon voice.
 * Audition Sting / 1-Bar Riff / Live Band Spotlight / Solo / Mute, edit switches & patterns.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { band, unlockAudio } from '@/audio';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, deepEqual, type AudioConfig } from '@/audio/config';
import type { FightMood } from '@/audio/director';
import { INSTRUMENT_NAMES, type DrumId, type InstrumentId } from '@/audio/instruments';
import { BODY_FONT } from '@/utils/fonts';
import {
  DRUM_OPTS, FieldSliders, INST_OPTS, STUDIO_COLORS, SectionCard, SegmentedPicker, StepGrid16, StudioChip, ToggleRow, pct,
  studioSt, type NumericKey, type SliderField,
} from './AudioControls';

const RIFF_TOKENS = ['.', '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const BEAT_TOKENS = ['.', 'x', 'o'] as const;

type WeaponCfg = AudioConfig['weapons'][string];
const WEAPON_BOOLS: readonly ['enabled' | 'riffEnabled' | 'stingEnabled' | 'drumEnabled', string, string?][] = [
  ['enabled', 'Master Enabled'],
  ['riffEnabled', 'Background Band Riff', 'Plays 1-bar riff during band spotlight turns'],
  ['stingEnabled', 'Fire Sting SFX', 'Plays quick run when weapon triggers on a Match'],
  ['drumEnabled', 'Percussion Beat Layer', 'Plays optional Drum 1 / Drum 2 beat'],
];
const WEAPON_SLIDERS: readonly SliderField<NumericKey<WeaponCfg>>[] = [
  { key: 'gain', label: 'Weapon Volume Trim', min: 0, max: 2, step: 0.05, format: pct },
  { key: 'octave', label: 'Octave', min: 1, max: 7, step: 1 },
  { key: 'pan', label: 'Stereo Pan (-1 L … +1 R)', min: -1, max: 1, step: 0.05 },
];
export interface WeaponsTabProps {
  cfg: AudioConfig; mood: FightMood; running: boolean; onPatchMood: (patch: Partial<FightMood>) => void;
}

export const WeaponsTab: React.FC<WeaponsTabProps> = ({ cfg, mood, running, onPatchMood }) => {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>('blast-powder');
  const [soloId, setSoloId] = useState<string | null>(() => band.soloWeapon);

  const allWeaponIds = useMemo(() => Object.keys(cfg.weapons), [cfg.weapons]);
  const filteredIds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allWeaponIds.filter((id) => {
      if (!q) return true;
      const w = cfg.weapons[id];
      return id.toLowerCase().includes(q) || INSTRUMENT_NAMES[w.inst].toLowerCase().includes(q) || w.why.toLowerCase().includes(q);
    });
  }, [allWeaponIds, search, cfg.weapons]);

  const toggleInBand = (id: string) =>
    onPatchMood({ weapons: mood.weapons.includes(id) ? mood.weapons.filter((w) => w !== id) : [...mood.weapons, id] });
  const toggleSolo = (id: string) => {
    const next = soloId === id ? null : id;
    band.setSoloWeapon(next);
    setSoloId(next);
    if (next && !mood.weapons.includes(next)) onPatchMood({ weapons: [...mood.weapons, next] });
  };
  const setAllEnabled = (enabled: boolean) =>
    AudioConfigStore.update((d) => { for (const id of Object.keys(d.weapons)) d.weapons[id].enabled = enabled; });

  return (
    <View style={studioSt.col}>
      <SectionCard title={`Weapons (${filteredIds.length} / ${allWeaponIds.length})`} subtitle="Audition stings/riffs, spotlight in live band, solo, toggle Riff/Sting/Drum switches, or edit patterns" icon="lorc/crossed-swords" modified={!deepEqual(cfg.weapons, FACTORY_AUDIO_CONFIG.weapons)} onReset={() => AudioConfigStore.resetSection('weapons')}>
        <TextInput testID="studio-weapons-search" value={search} onChangeText={setSearch} placeholder="Search weapon, instrument, or description…" placeholderTextColor={STUDIO_COLORS.muted} style={studioSt.searchInput} />
        <View style={studioSt.wrap}>
          <StudioChip label={`All (${allWeaponIds.length})`} small active={!search} onPress={() => setSearch('')} />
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
});
