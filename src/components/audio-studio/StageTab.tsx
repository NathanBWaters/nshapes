/**
 * Tab 2: Live Fight & Status Simulator (audition-only live mood toggles & stress scenarios),
 * Permanent Gameplay Status & Alert Controls (`config.statuses`), and Adaptive Director Curves (`config.director`).
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { band, unlockAudio, type DuelStatus } from '@/audio';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import {
  AudioConfigStore, FACTORY_AUDIO_CONFIG, SONG_CATALOG, deepEqual,
  type AudioConfig, type BoardAlertKey,
} from '@/audio/config';
import { NO_ALERTS, type FightAlerts, type FightMood, type Mix } from '@/audio/director';
import type { BattlePhase } from '@/audio/types';
import { MONO_FONT } from '@/utils/fonts';
import {
  AudioSlider, ChipGroup, FieldSliders, GainToggleBlock, STUDIO_COLORS, STUDIO_WORLDS,
  SectionCard, StudioChip, ToggleRow, fmtMult, pct, studioSt, type NumericKey, type SliderField,
} from './AudioControls';

const ALERT_META: readonly [BoardAlertKey, string, string][] = [
  ['bombSoon', 'Bomb Soon', 'Ticking countdown card (1st priority)'],
  ['fuseHot', 'Fuse Hot', '8th-note shaker cadence (2nd priority)'],
  ['potatoSoon', 'Hot Potato', 'Off-beat cowbell alert (3rd priority)'],
  ['thornSoon', 'Thorn Bite', 'Rimshot warning (4th priority)'],
  ['glassLow', 'Glass Sword Low', 'High glass shimmer (5th priority)'],
  ['cursed', 'Cursed Card', 'Dissonant choir drone (6th priority)'],
];
const PHASE_LABELS: Record<BattlePhase, string> = {
  overworld: 'OVERWORLD · Beats 2&4', intro: 'INTRO · Beats 1&3', battle: 'BATTLE · 4-on-Floor',
};
const SIM_PASSIVE_POOL = ['hotStreak', 'overdrive', 'synergy', 'patience', 'grudge'] as const;
const DEFAULT_SIM_WEAPONS = ['blast-powder', 'prismatic-ray'] as const;

type StatusGainKey = 'heartbeat' | 'clockTick' | 'clockRace' | 'finisherRoll' | 'frozen';
const STATUS_GAIN_ROWS: readonly [StatusGainKey, string, string, string][] = [
  ['heartbeat', 'Last-Heart Heartbeat', 'Low thud pulse when at 1 heart', 'Heartbeat Gain'],
  ['clockTick', 'Clock Warning Tick-Tock', 'Quarter-note woodblock countdown in final seconds', 'Clock Tick Gain'],
  ['clockRace', 'Clock Racing Ticks', '8th-note urgent woodblock race in final seconds', 'Clock Race Gain'],
  ['finisherRoll', 'Finisher Drum Roll', 'Timpani + snare build when foe HP is low', 'Finisher Roll Gain'],
  ['frozen', 'Deep Freeze Audio Effect', 'Half-speed tempo, muffle & crystalline glass shimmer', 'Freeze Glass Shimmer Gain'],
];
type StatusBoolKey = 'lastHeartMuffle' | 'lastHeartDarkMode' | 'idleFade' | 'lounge' | 'pauseMuffle' | 'evolutionLift';
const STATUS_BOOL_ROWS: readonly [StatusBoolKey, string, string][] = [
  ['lastHeartMuffle', 'Last-Heart Low-Pass Muffle', 'Closes music filter to 3,400 Hz on final heart'],
  ['lastHeartDarkMode', 'Last-Heart Dark Lead Mode', 'Flattens lead melody into minor danger mode at 1 heart'],
  ['idleFade', 'Idle Thinking Soften', 'Gradually thins band when scanning board for a while'],
  ['lounge', 'Wave Lounge Mode', 'Mellow vibes & slower groove on wave breaks'],
  ['pauseMuffle', 'Pause Filter Muffle', 'Muffles & dims music when game is paused'],
  ['evolutionLift', 'Evolution Key Lift & Brightening', 'Modulates key upward and brightens harmonic mode during evolutions'],
];
const DIRECTOR_FIELDS: readonly SliderField<NumericKey<AudioConfig['director']>>[] = [
  { key: 'clockShare', label: 'Clock Warning Share', min: 0.05, max: 0.6, step: 0.05, format: pct },
  { key: 'clockSeconds', label: 'Clock Warning Max Seconds', min: 5, max: 60, step: 1, unit: ' s' },
  { key: 'racingSeconds', label: 'Clock Racing Seconds', min: 2, max: 25, step: 1, unit: ' s' },
  { key: 'finisherHp', label: 'Finisher Foe HP Threshold', min: 0.05, max: 0.5, step: 0.05, format: pct },
  { key: 'comboTempo', label: 'Combo Tempo Step', min: 0, max: 0.08, step: 0.005, format: (v) => `+${(v * 100).toFixed(1)}%` },
  { key: 'comboTempoCap', label: 'Combo Tempo Cap', min: 0, max: 0.35, step: 0.01, format: (v) => `+${Math.round(v * 100)}%` },
  { key: 'maxTempo', label: 'Global Max Tempo Multiplier', min: 1, max: 1.5, step: 0.02, format: fmtMult },
  { key: 'idleStartMs', label: 'Idle Start (ms)', min: 2000, max: 30000, step: 1000, unit: ' ms' },
  { key: 'idleThinMs', label: 'Idle Lead Thin Start (ms)', min: 4000, max: 45000, step: 1000, unit: ' ms' },
  { key: 'idleQuietMs', label: 'Idle Quiet End (ms)', min: 10000, max: 60000, step: 1000, unit: ' ms' },
  { key: 'idleLeadFloor', label: 'Idle Lead Gain Floor', min: 0, max: 1, step: 0.05, format: pct },
  { key: 'idleFilterFloorHz', label: 'Idle Filter Floor (Hz)', min: 1500, max: 18000, step: 250, unit: ' Hz' },
  { key: 'evolutionFadeMs', label: 'Evolution Flicker Warning (ms)', min: 1000, max: 15000, step: 500, unit: ' ms' },
  { key: 'idlePatiencePerTrait', label: 'Idle Patience Per Extra Card Trait', min: 0, max: 1.5, step: 0.05 },
];

export interface StageTabProps {
  cfg: AudioConfig; mood: FightMood; running: boolean; liveMix?: Mix;
  duelStatus?: DuelStatus; spotlight?: readonly string[];
  onPatchMood: (patch: Partial<FightMood>) => void;
  onStartWithMood: (next: FightMood) => void;
  onStop: () => void;
}

export const StageTab: React.FC<StageTabProps> = ({
  cfg, mood, liveMix, duelStatus: duelStatusProp, spotlight: spotlightProp,
  onPatchMood, onStartWithMood, onStop,
}) => {
  const mix = liveMix ?? band.currentMix;
  const killCamTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { killCamTimersRef.current.forEach(clearTimeout); killCamTimersRef.current = []; }, []);

  const activeSongMeta = SONG_CATALOG[cfg.soundtrack.activeSong] ?? SONG_CATALOG['cloudline-drift'];
  const effectivePhase: BattlePhase =
    mood.battlePhase ?? mix.battlePhase ??
    (['title', 'story', 'camp', 'map'].includes(mood.arrangement) ? 'overworld' : mood.status === 'intermission' ? 'intro' : 'battle');
  const duelStatus = duelStatusProp ?? band.duelStatus ?? 'none';
  const activeSpotlight = spotlightProp ?? band.spotlight;
  const simPassives = mood.passives ?? [];
  const simBoons = mood.boonCount ?? 0;
  const levelVals = Object.values(mood.weaponLevels ?? {});
  const currentWeaponLv = levelVals.length === 0 ? 1 : Math.max(1, Math.min(4, Math.max(...levelVals)));

  const applyWeaponLevel = (lv: number) => {
    const weapons = mood.weapons.length > 0 ? mood.weapons : [...DEFAULT_SIM_WEAPONS];
    onPatchMood({ weapons, weaponLevels: Object.fromEntries(weapons.map((id) => [id, lv])) });
    if (typeof unlockAudio === 'function') unlockAudio();
    if (typeof band.fire === 'function') band.fire(weapons[0], 0, 0, lv);
  };

  const applyScenario = (patch: Partial<FightMood>) =>
    onStartWithMood({
      ...mood, paused: false, status: 'playing', frozen: false, idleMs: 0, hotStreak: false,
      evolutions: [], evolutionEndsMs: Infinity, weaponLevels: {}, passives: [], boonCount: 0,
      alerts: NO_ALERTS, ...patch,
    });

  const toggleAlertSim = (key: keyof FightAlerts) =>
    onPatchMood({
      alerts: {
        ...mood.alerts,
        [key]: typeof mood.alerts[key] === 'number' ? (mood.alerts[key] ? 0 : 1) : !mood.alerts[key],
      },
    });

  const evoDuelA = WEAPON_EVOLUTIONS[0]?.id;
  const evoDuelB = WEAPON_EVOLUTIONS[3]?.id ?? WEAPON_EVOLUTIONS[1]?.id;
  const scenarios: readonly { testID?: string; label: string; accent?: 'teal' | 'yellow' | 'red'; patch: Partial<FightMood> }[] = [
    { testID: 'scenario-overworld-calm', label: 'Overworld Calm (Beats 2 & 4)', accent: 'teal', patch: { battlePhase: 'overworld', arrangement: 'map', boss: false, hearts: 4, combo: 0, foeHp: 1, weapons: [] } },
    { testID: 'scenario-battle-intro', label: 'Battle Intro (Beats 1 & 3)', accent: 'teal', patch: { battlePhase: 'intro', arrangement: 'meadow', boss: false, hearts: 4, combo: 0, foeHp: 1, weapons: ['blast-powder', 'prismatic-ray'], weaponLevels: { 'blast-powder': 1, 'prismatic-ray': 1 } } },
    { testID: 'scenario-duel-solos', label: '2-Evo Dueling Solos!', accent: 'yellow', patch: { battlePhase: 'battle', arrangement: 'boss', boss: true, hearts: 3, foeHp: 0.3, combo: 8, hotStreak: true, weapons: ['blast-powder', 'prismatic-ray', 'amplifier-coil', 'rainbow-charm'], weaponLevels: { 'blast-powder': 4, 'prismatic-ray': 4, 'amplifier-coil': 3, 'rainbow-charm': 3 }, passives: ['hotStreak', 'overdrive', 'synergy'], boonCount: 3, evolutions: [evoDuelA, evoDuelB].filter((id): id is string => Boolean(id)), evolutionEndsMs: 30000 } },
    { label: 'Calm Map', accent: 'teal', patch: { battlePhase: 'overworld', arrangement: 'map', boss: false, hearts: 4, combo: 0, foeHp: 1, weapons: [] } },
    { label: 'Mid-Fight 4× Combo', accent: 'yellow', patch: { arrangement: 'meadow', boss: false, hearts: 4, combo: 4, foeHp: 0.55, weapons: ['blast-powder', 'mending-charm', 'snowball'] } },
    { label: '1-Heart Boss Crisis', accent: 'red', patch: { arrangement: 'boss', boss: true, hearts: 1, timeLeft: 6, foeHp: 0.14, combo: 6, hotStreak: true, weapons: ['war-drum', 'blast-powder', 'prismatic-ray'], alerts: { ...NO_ALERTS, bombSoon: true, cursed: 1 } } },
    { label: '6-Weapon Evo Chaos', accent: 'yellow', patch: { arrangement: 'summit', boss: false, hearts: 3, foeHp: 0.25, combo: 9, hotStreak: true, weapons: ['blast-powder', 'war-drum', 'rainbow-charm', 'snowball', 'greedy-chest', 'chrono-shard'], evolutions: [WEAPON_EVOLUTIONS[0].id], evolutionEndsMs: 25000, alerts: { ...NO_ALERTS, fuseHot: 2, potatoSoon: true } } },
    { label: 'Deep Freeze', patch: { arrangement: 'peaks', frozen: true, hearts: 3, foeHp: 0.5 } },
    { label: 'Wave / Lounge', patch: { arrangement: 'woods', status: 'intermission' } },
    { label: 'Idle 28s Scan', patch: { arrangement: 'canyon', idleMs: 28000, combo: 0 } },
  ];

  const triggerKillCam = () => {
    killCamTimersRef.current.forEach(clearTimeout);
    unlockAudio();
    band.playKillCamRiser();
    killCamTimersRef.current = [
      setTimeout(() => band.slowMoDefeat({ boss: true }), 260),
      setTimeout(() => band.playKillCamShatter(), 308),
    ];
  };

  return (
    <View style={studioSt.col}>
      <View style={st.readoutBox}>
        <Text testID="studio-mix" style={st.readout}>
          {`Song: ${activeSongMeta.title} · Phase: ${PHASE_LABELS[effectivePhase]} · Duel: ${duelStatus} · Pitch Shift: ${cfg.soundtrack.dynamicPitchShift ? 'ON' : 'OFF'}\n`}
          {`${mix.mode} (lead: ${mix.leadMode}) · lift +${mix.lift} · tempo ×${mix.tempo.toFixed(2)} · intensity ${mix.intensity.toFixed(2)} · drums ${mix.drums}`}
          {`${mix.lead ? ` · tune (${mix.leadGain.toFixed(2)})` : ''}${mix.arp ? ' · arp' : ''}${mix.pad ? ' · pad' : ''}${mix.counter ? ' · counter' : ''}${mix.heartbeat ? ' · HEARTBEAT' : ''}`}
          {`${mix.clock ? ` · clock ${mix.clock}` : ''}${mix.finisher ? ' · FINISHER ROLL' : ''}${mix.lounge ? ' · lounge' : ''}${mix.frozen ? ' · FROZEN' : ''}`}
          {`\nFilter: ${mix.filterHz} Hz · Level: ${Math.round(mix.level * 100)}% · Spotlight: ${activeSpotlight.join(', ') || 'none'}`}
        </Text>
      </View>

      <SectionCard title="Stress Scenario Simulator (Audition Only)" subtitle="Launch realistic fight states immediately to test balance & transitions — does not alter real gameplay" icon="delapouite/metronome">
        <View style={studioSt.wrap}>
          {scenarios.map((s) => <StudioChip key={s.label} testID={s.testID} label={s.label} accent={s.accent} onPress={() => applyScenario(s.patch)} />)}
          <StudioChip label="Kill-Cam 3-Beat Arc" accent="red" onPress={triggerKillCam} />
        </View>
      </SectionCard>

      <SectionCard title="Live Fight Status Controls (Audition Simulator)" subtitle="Toggle groove phase, weapon levels, passives, hearts, foe HP, clock, streak, alerts & cut-ins live" icon="lorc/crossed-swords">
        <ChipGroup heading="BATTLE GROOVE PHASE">
          {([['overworld', 'Overworld (2 & 4)', 'teal'], ['intro', 'Battle Intro (1 & 3)', 'teal'], ['battle', 'Active Battle (4-on-Floor)', 'yellow']] as const).map(([phase, label, accent]) => (
            <StudioChip key={phase} testID={`stage-phase-${phase}`} label={label} small accent={accent} active={effectivePhase === phase} onPress={() => onPatchMood({ battlePhase: phase })} />
          ))}
        </ChipGroup>

        <ChipGroup heading="WEAPON PERFORMANCE LEVEL">
          {([1, 2, 3, 4] as const).map((lv) => (
            <StudioChip key={lv} testID={`stage-weapon-lv-${lv}`} label={lv === 4 ? 'Lv 4 Overdrive' : `Lv ${lv}`} small accent={lv === 4 ? 'yellow' : 'ink'} active={currentWeaponLv === lv} onPress={() => applyWeaponLevel(lv)} />
          ))}
        </ChipGroup>

        <ChipGroup heading="PASSIVES & BOONS SIM">
          <StudioChip testID="stage-sim-hot-streak" label="Hot Streak" small accent="yellow" active={mood.hotStreak} onPress={() => onPatchMood({ hotStreak: !mood.hotStreak })} />
          <StudioChip testID="stage-sim-passives" label={`Passives +1 (${simPassives.length})`} small accent="teal" active={simPassives.length > 0} onPress={() => onPatchMood({ passives: SIM_PASSIVE_POOL.slice(0, simPassives.length >= SIM_PASSIVE_POOL.length ? 0 : simPassives.length + 1) })} />
          <StudioChip testID="stage-sim-boons" label={`Boons +1 (${simBoons})`} small accent="teal" active={simBoons > 0} onPress={() => onPatchMood({ boonCount: simBoons >= 5 ? 0 : simBoons + 1 })} />
          {simPassives.length > 0 || simBoons > 0 ? <StudioChip testID="stage-sim-clear-passives" label="Clear" small onPress={() => onPatchMood({ passives: [], boonCount: 0 })} /> : null}
        </ChipGroup>

        <ChipGroup heading="HEARTS">
          {[4, 3, 2, 1].map((h) => <StudioChip key={h} label={`${h}/4`} small active={mood.hearts === h} onPress={() => onPatchMood({ hearts: h })} />)}
          <StudioChip label="Hurt!" small accent="red" onPress={() => { unlockAudio(); band.cue('hurt'); }} />
          <StudioChip label="Heal" small accent="teal" onPress={() => { unlockAudio(); band.cue('heal'); }} />
        </ChipGroup>

        <ChipGroup heading="FOE HP & FINALES">
          {[1, 0.6, 0.3, 0.15].map((hp) => <StudioChip key={hp} label={`${Math.round(hp * 100)}%`} small active={mood.foeHp === hp} onPress={() => onPatchMood({ foeHp: hp })} />)}
          <StudioChip label="Foe KO" small onPress={() => { unlockAudio(); band.cue('foeDefeated'); }} />
          <StudioChip label="Win Finale" small accent="yellow" onPress={() => { unlockAudio(); band.finale(true); onStop(); }} />
          <StudioChip label="Lose Finale" small accent="red" onPress={() => { unlockAudio(); band.finale(false); onStop(); }} />
        </ChipGroup>

        <ChipGroup heading="CLOCK & STREAK">
          {[120, 18, 6].map((sec) => <StudioChip key={sec} label={`${sec}s`} small active={mood.timeLeft === sec} onPress={() => onPatchMood({ timeLeft: sec })} />)}
          {[0, 1, 3, 5, 8, 12].map((c) => (
            <StudioChip key={c} label={`${c}×`} small active={mood.combo === c} onPress={() => { onPatchMood({ combo: c }); if (c > 0) { unlockAudio(); band.payout({ combo: c, tier: 0 }); } }} />
          ))}
        </ChipGroup>

        <ChipGroup heading="FIGHT STATES">
          <StudioChip label="Paused" small active={mood.paused} onPress={() => onPatchMood({ paused: !mood.paused })} />
          <StudioChip label="Wave / Lounge" small active={mood.status === 'intermission'} onPress={() => onPatchMood({ status: mood.status === 'intermission' ? 'playing' : 'intermission' })} />
          <StudioChip label="Frozen" small active={mood.frozen} onPress={() => onPatchMood({ frozen: !mood.frozen })} />
          <StudioChip label="Idle 25s" small active={mood.idleMs > 0} onPress={() => onPatchMood({ idleMs: mood.idleMs > 0 ? 0 : 25000 })} />
          <StudioChip label="Hot Streak" small active={mood.hotStreak} onPress={() => onPatchMood({ hotStreak: !mood.hotStreak })} />
          <StudioChip label="Wave 2" small active={mood.wave === 1} onPress={() => onPatchMood({ wave: mood.wave === 1 ? 0 : 1 })} />
          <StudioChip label="Boss" small active={mood.boss} onPress={() => onPatchMood({ boss: !mood.boss })} />
        </ChipGroup>

        <ChipGroup heading={`BOARD ALERT SIMULATOR (TOP-${cfg.statuses.alertCap} CAP)`}>
          {ALERT_META.map(([key, label]) => <StudioChip key={key} testID={`studio-sim-alert-${key}`} label={label} small accent="red" active={Boolean(mood.alerts[key])} onPress={() => toggleAlertSim(key)} />)}
        </ChipGroup>

        <ChipGroup heading="CUT-INS & CARD TAPS">
          {[1, 2, 3].map((n) => <StudioChip key={n} label={`Card ${n}`} small onPress={() => { unlockAudio(); band.select(n); }} />)}
          <StudioChip label="Deselect" small onPress={() => { unlockAudio(); band.deselect(); }} />
          <StudioChip label="Cut-In Evolve" small accent="yellow" onPress={() => { unlockAudio(); band.playCutInEvolve(WEAPON_EVOLUTIONS[0].id); }} />
          <StudioChip label="ReelStop 3×" small onPress={() => { unlockAudio(); band.playWeaponPickReelStop(); }} />
          <StudioChip label="Kill-Cam Riser" small onPress={() => { unlockAudio(); band.playKillCamRiser(); }} />
          <StudioChip label="Kill-Cam Shatter" small onPress={() => { unlockAudio(); band.playKillCamShatter(); }} />
        </ChipGroup>
      </SectionCard>

      <SectionCard title="Permanent Status & Alert Audio Rules" subtitle="Enable, disable, or trim every adaptive fight status & board hazard sound in real gameplay" icon="lorc/laser-warning" modified={!deepEqual(cfg.statuses, FACTORY_AUDIO_CONFIG.statuses)} onReset={() => AudioConfigStore.resetSection('statuses')}>
        {STATUS_GAIN_ROWS.map(([key, label, desc, gainLabel]) => {
          const item = cfg.statuses[key];
          const def = FACTORY_AUDIO_CONFIG.statuses[key];
          return (
            <GainToggleBlock
              key={key} testID={`studio-status-${key}`} label={label} subtitle={desc} sliderLabel={gainLabel}
              enabled={item.enabled} gain={item.gain} defaultGain={def.gain} modified={!deepEqual(item, def)} bordered={false}
              onToggle={(on) => AudioConfigStore.update((d) => { d.statuses[key].enabled = on; })}
              onGain={(v) => AudioConfigStore.update((d) => { d.statuses[key].gain = v; })}
            />
          );
        })}
        {STATUS_BOOL_ROWS.map(([key, label, desc]) => (
          <ToggleRow key={key} label={label} subtitle={desc} value={cfg.statuses[key]} modified={cfg.statuses[key] !== FACTORY_AUDIO_CONFIG.statuses[key]} onChange={(on) => AudioConfigStore.update((d) => { d.statuses[key] = on; })} />
        ))}
        <AudioSlider label="Max Concurrent Board Alerts" value={cfg.statuses.alertCap} min={0} max={6} step={1} defaultValue={FACTORY_AUDIO_CONFIG.statuses.alertCap} onChange={(v) => AudioConfigStore.update((d) => { d.statuses.alertCap = v; })} />
        {ALERT_META.map(([key, label, desc]) => {
          const item = cfg.statuses.alerts[key];
          const def = FACTORY_AUDIO_CONFIG.statuses.alerts[key];
          return (
            <GainToggleBlock
              key={key} testID={`studio-alert-enable-${key}`} label={label} subtitle={desc} sliderLabel={`${label} Volume`}
              enabled={item.enabled} gain={item.gain} defaultGain={def.gain} modified={!deepEqual(item, def)}
              onToggle={(on) => AudioConfigStore.update((d) => { d.statuses.alerts[key].enabled = on; })}
              onGain={(v) => AudioConfigStore.update((d) => { d.statuses.alerts[key].gain = v; })}
            />
          );
        })}
      </SectionCard>

      <SectionCard title="Adaptive Director Thresholds & Tempo Curves" subtitle="Tune exactly when warnings trigger, how fast streaks accelerate, and how idle softens" icon="delapouite/speedometer" collapsible defaultExpanded={false} modified={!deepEqual(cfg.director, FACTORY_AUDIO_CONFIG.director)} onReset={() => AudioConfigStore.resetSection('director')}>
        <FieldSliders data={cfg.director} defaults={FACTORY_AUDIO_CONFIG.director} fields={DIRECTOR_FIELDS} onField={(k, v) => AudioConfigStore.update((d) => { d.director[k] = v; })} />
        <ChipGroup heading="DARK MODAL LEAD ARRANGEMENTS">
          {STUDIO_WORLDS.map((w) => {
            const on = cfg.director.darkLeadArrangements.includes(w);
            return (
              <StudioChip key={w} label={w} small active={on} onPress={() => AudioConfigStore.update((d) => { d.director.darkLeadArrangements = on ? d.director.darkLeadArrangements.filter((x) => x !== w) : [...d.director.darkLeadArrangements, w]; })} />
            );
          })}
        </ChipGroup>
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  readoutBox: { backgroundColor: STUDIO_COLORS.white, borderRadius: 10, borderWidth: 2, borderColor: STUDIO_COLORS.ink, padding: 10 },
  readout: { fontFamily: MONO_FONT, fontSize: 11.5, lineHeight: 17, color: STUDIO_COLORS.ink },
});
