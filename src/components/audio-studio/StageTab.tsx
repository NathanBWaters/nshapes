/**
 * Tab 2: Live Fight & Status Simulator (audition-only live mood toggles & stress scenarios),
 * Permanent Gameplay Status & Alert Controls (`config.statuses`), and Adaptive Director Curves (`config.director`).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { band, unlockAudio } from '@/audio';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  deepEqual,
  type AudioConfig,
  type BoardAlertKey,
} from '@/audio/config';
import { NO_ALERTS, type FightAlerts, type FightMood } from '@/audio/director';
import { MONO_FONT } from '@/utils/fonts';
import { AudioSlider, STUDIO_COLORS, SectionCard, StudioChip, ToggleRow } from './AudioControls';
import { STUDIO_WORLDS } from './TransportDock';

const ALERT_META: readonly { key: BoardAlertKey; label: string; desc: string }[] = [
  { key: 'bombSoon', label: 'Bomb Soon', desc: 'Ticking countdown card (1st priority)' },
  { key: 'fuseHot', label: 'Fuse Hot', desc: '8th-note shaker cadence (2nd priority)' },
  { key: 'potatoSoon', label: 'Hot Potato', desc: 'Off-beat cowbell alert (3rd priority)' },
  { key: 'thornSoon', label: 'Thorn Bite', desc: 'Rimshot warning (4th priority)' },
  { key: 'glassLow', label: 'Glass Sword Low', desc: 'High glass shimmer (5th priority)' },
  { key: 'cursed', label: 'Cursed Card', desc: 'Dissonant choir drone (6th priority)' },
];

const pct = (v: number): string => `${Math.round(v * 100)}%`;

export interface StageTabProps {
  cfg: AudioConfig;
  mood: FightMood;
  running: boolean;
  onPatchMood: (patch: Partial<FightMood>) => void;
  onStartWithMood: (next: FightMood) => void;
  onStop: () => void;
}

export const StageTab: React.FC<StageTabProps> = ({
  cfg,
  mood,
  onPatchMood,
  onStartWithMood,
  onStop,
}) => {
  const mix = band.currentMix;

  const applyScenario = (patch: Partial<FightMood>, autoStart = true) => {
    const next: FightMood = {
      ...mood,
      paused: false,
      status: 'playing',
      frozen: false,
      idleMs: 0,
      hotStreak: false,
      evolutions: [],
      evolutionEndsMs: Infinity,
      alerts: NO_ALERTS,
      ...patch,
    };
    if (autoStart) onStartWithMood(next);
    else onPatchMood(next);
  };

  const toggleAlertSim = (key: keyof FightAlerts) => {
    onPatchMood({
      alerts: {
        ...mood.alerts,
        [key]: typeof mood.alerts[key] === 'number' ? (mood.alerts[key] ? 0 : 1) : !mood.alerts[key],
      },
    });
  };

  return (
    <View style={st.col}>
      {/* Live Mix Telemetry Readout */}
      <View style={st.readoutBox}>
        <Text testID="studio-mix" style={st.readout}>
          {`${mix.mode} (lead: ${mix.leadMode}) · lift +${mix.lift} · tempo ×${mix.tempo.toFixed(2)} · intensity ${mix.intensity.toFixed(2)} · drums ${mix.drums}`}
          {`${mix.lead ? ` · tune (${mix.leadGain.toFixed(2)})` : ''}${mix.arp ? ' · arp' : ''}${mix.pad ? ' · pad' : ''}${mix.counter ? ' · counter' : ''}${mix.heartbeat ? ' · HEARTBEAT' : ''}`}
          {`${mix.clock ? ` · clock ${mix.clock}` : ''}${mix.finisher ? ' · FINISHER ROLL' : ''}${mix.lounge ? ' · lounge' : ''}${mix.frozen ? ' · FROZEN' : ''}`}
          {`\nFilter: ${mix.filterHz} Hz · Level: ${Math.round(mix.level * 100)}% · Spotlight: ${band.spotlight.join(', ') || 'none'}`}
        </Text>
      </View>

      {/* One-Click Fight Stress Scenarios */}
      <SectionCard
        title="Stress Scenario Simulator (Audition Only)"
        subtitle="Launch realistic fight states immediately to test balance & transitions — does not alter real gameplay"
        icon="delapouite/metronome"
      >
        <View style={st.wrap}>
          <StudioChip
            label="Calm Map"
            accent="teal"
            onPress={() => applyScenario({ arrangement: 'map', boss: false, hearts: 4, combo: 0, foeHp: 1, weapons: [] })}
          />
          <StudioChip
            label="Mid-Fight 4× Combo"
            accent="yellow"
            onPress={() =>
              applyScenario({
                arrangement: 'meadow',
                boss: false,
                hearts: 4,
                combo: 4,
                foeHp: 0.55,
                weapons: ['blast-powder', 'mending-charm', 'snowball'],
              })
            }
          />
          <StudioChip
            label="1-Heart Boss Crisis"
            accent="red"
            onPress={() =>
              applyScenario({
                arrangement: 'boss',
                boss: true,
                hearts: 1,
                timeLeft: 6,
                foeHp: 0.14,
                combo: 6,
                hotStreak: true,
                weapons: ['war-drum', 'blast-powder', 'prismatic-ray'],
                alerts: { ...NO_ALERTS, bombSoon: true, cursed: 1 },
              })
            }
          />
          <StudioChip
            label="6-Weapon Evo Chaos"
            accent="yellow"
            onPress={() =>
              applyScenario({
                arrangement: 'summit',
                boss: false,
                hearts: 3,
                foeHp: 0.25,
                combo: 9,
                hotStreak: true,
                weapons: ['blast-powder', 'war-drum', 'rainbow-charm', 'snowball', 'greedy-chest', 'chrono-shard'],
                evolutions: [WEAPON_EVOLUTIONS[0].id],
                evolutionEndsMs: 25000,
                alerts: { ...NO_ALERTS, fuseHot: 2, potatoSoon: true },
              })
            }
          />
          <StudioChip
            label="Deep Freeze"
            onPress={() => applyScenario({ arrangement: 'peaks', frozen: true, hearts: 3, foeHp: 0.5 })}
          />
          <StudioChip
            label="Wave / Lounge"
            onPress={() => applyScenario({ arrangement: 'woods', status: 'intermission' })}
          />
          <StudioChip
            label="Idle 28s Scan"
            onPress={() => applyScenario({ arrangement: 'canyon', idleMs: 28000, combo: 0 })}
          />
          <StudioChip
            label="Kill-Cam 3-Beat Arc"
            accent="red"
            onPress={() => {
              unlockAudio();
              band.playKillCamRiser();
              setTimeout(() => band.slowMoDefeat({ boss: true }), 260);
              setTimeout(() => band.playKillCamShatter(), 308);
            }}
          />
        </View>
      </SectionCard>

      {/* Interactive Fight State Toggles */}
      <SectionCard
        title="Live Fight Status Controls (Audition Simulator)"
        subtitle="Toggle hearts, foe HP, clock, streak, states, board alerts & cut-ins live"
        icon="lorc/crossed-swords"
      >
        <Text style={st.groupLbl}>HEARTS</Text>
        <View style={st.wrap}>
          {[4, 3, 2, 1].map((h) => (
            <StudioChip key={h} label={`${h}/4`} small active={mood.hearts === h} onPress={() => onPatchMood({ hearts: h })} />
          ))}
          <StudioChip label="Hurt!" small accent="red" onPress={() => { unlockAudio(); band.cue('hurt'); }} />
          <StudioChip label="Heal" small accent="teal" onPress={() => { unlockAudio(); band.cue('heal'); }} />
        </View>

        <Text style={st.groupLbl}>FOE HP &amp; FINALES</Text>
        <View style={st.wrap}>
          {[1, 0.6, 0.3, 0.15].map((hp) => (
            <StudioChip
              key={hp}
              label={`${Math.round(hp * 100)}%`}
              small
              active={mood.foeHp === hp}
              onPress={() => onPatchMood({ foeHp: hp })}
            />
          ))}
          <StudioChip label="Foe KO" small onPress={() => { unlockAudio(); band.cue('foeDefeated'); }} />
          <StudioChip label="Win Finale" small accent="yellow" onPress={() => { unlockAudio(); band.finale(true); onStop(); }} />
          <StudioChip label="Lose Finale" small accent="red" onPress={() => { unlockAudio(); band.finale(false); onStop(); }} />
        </View>

        <Text style={st.groupLbl}>CLOCK &amp; STREAK</Text>
        <View style={st.wrap}>
          {[120, 18, 6].map((sec) => (
            <StudioChip key={sec} label={`${sec}s`} small active={mood.timeLeft === sec} onPress={() => onPatchMood({ timeLeft: sec })} />
          ))}
          {[0, 1, 3, 5, 8, 12].map((c) => (
            <StudioChip
              key={c}
              label={`${c}×`}
              small
              active={mood.combo === c}
              onPress={() => {
                onPatchMood({ combo: c });
                if (c > 0) {
                  unlockAudio();
                  band.payout({ combo: c, tier: 0 });
                }
              }}
            />
          ))}
        </View>

        <Text style={st.groupLbl}>FIGHT STATES</Text>
        <View style={st.wrap}>
          <StudioChip label="Paused" small active={mood.paused} onPress={() => onPatchMood({ paused: !mood.paused })} />
          <StudioChip
            label="Level-Up Pick"
            small
            active={mood.status === 'pick'}
            onPress={() => onPatchMood({ status: mood.status === 'pick' ? 'playing' : 'pick' })}
          />
          <StudioChip
            label="Wave / Lounge"
            small
            active={mood.status === 'intermission'}
            onPress={() => onPatchMood({ status: mood.status === 'intermission' ? 'playing' : 'intermission' })}
          />
          <StudioChip label="Frozen" small active={mood.frozen} onPress={() => onPatchMood({ frozen: !mood.frozen })} />
          <StudioChip
            label="Idle 25s"
            small
            active={mood.idleMs > 0}
            onPress={() => onPatchMood({ idleMs: mood.idleMs > 0 ? 0 : 25000 })}
          />
          <StudioChip label="Hot Streak" small active={mood.hotStreak} onPress={() => onPatchMood({ hotStreak: !mood.hotStreak })} />
          <StudioChip label="Wave 2" small active={mood.wave === 1} onPress={() => onPatchMood({ wave: mood.wave === 1 ? 0 : 1 })} />
          <StudioChip label="Boss" small active={mood.boss} onPress={() => onPatchMood({ boss: !mood.boss })} />
        </View>

        <Text style={st.groupLbl}>BOARD ALERT SIMULATOR (TOP-{cfg.statuses.alertCap} CAP)</Text>
        <View style={st.wrap}>
          {ALERT_META.map(({ key, label }) => (
            <StudioChip
              key={key}
              testID={`studio-sim-alert-${key}`}
              label={label}
              small
              accent="red"
              active={Boolean(mood.alerts[key])}
              onPress={() => toggleAlertSim(key)}
            />
          ))}
        </View>

        <Text style={st.groupLbl}>CUT-INS &amp; CARD TAPS</Text>
        <View style={st.wrap}>
          {[1, 2, 3].map((n) => (
            <StudioChip key={n} label={`Card ${n}`} small onPress={() => { unlockAudio(); band.select(n); }} />
          ))}
          <StudioChip label="Deselect" small onPress={() => { unlockAudio(); band.deselect(); }} />
          <StudioChip label="Cut-In Evolve" small accent="yellow" onPress={() => { unlockAudio(); band.playCutInEvolve(WEAPON_EVOLUTIONS[0].id); }} />
          <StudioChip label="ReelStop 3×" small onPress={() => { unlockAudio(); band.playWeaponPickReelStop(); }} />
          <StudioChip label="Kill-Cam Riser" small onPress={() => { unlockAudio(); band.playKillCamRiser(); }} />
          <StudioChip label="Kill-Cam Shatter" small onPress={() => { unlockAudio(); band.playKillCamShatter(); }} />
        </View>
      </SectionCard>

      {/* Permanent Status & Alert Rules */}
      <SectionCard
        title="Permanent Status & Alert Audio Rules"
        subtitle="Enable, disable, or trim every adaptive fight status & board hazard sound in real gameplay"
        icon="lorc/laser-warning"
        modified={!deepEqual(cfg.statuses, FACTORY_AUDIO_CONFIG.statuses)}
        onReset={() => AudioConfigStore.resetSection('statuses')}
      >
        <ToggleRow
          testID="studio-status-heartbeat"
          label="Last-Heart Heartbeat"
          subtitle="Low thud pulse when at 1 heart"
          value={cfg.statuses.heartbeat.enabled}
          modified={!deepEqual(cfg.statuses.heartbeat, FACTORY_AUDIO_CONFIG.statuses.heartbeat)}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.heartbeat.enabled = on; })}
        />
        <AudioSlider
          compact
          label="Heartbeat Gain"
          value={cfg.statuses.heartbeat.gain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.statuses.heartbeat.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.statuses.heartbeat.gain}
          onChange={(v) => AudioConfigStore.update((d) => { d.statuses.heartbeat.gain = v; })}
        />
        <ToggleRow
          label="Last-Heart Low-Pass Muffle"
          subtitle="Closes music filter to 3,400 Hz on final heart"
          value={cfg.statuses.lastHeartMuffle}
          modified={cfg.statuses.lastHeartMuffle !== FACTORY_AUDIO_CONFIG.statuses.lastHeartMuffle}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.lastHeartMuffle = on; })}
        />
        <ToggleRow
          label="Last-Heart Dark Lead Mode"
          subtitle="Flattens lead melody into minor danger mode at 1 heart"
          value={cfg.statuses.lastHeartDarkMode}
          modified={cfg.statuses.lastHeartDarkMode !== FACTORY_AUDIO_CONFIG.statuses.lastHeartDarkMode}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.lastHeartDarkMode = on; })}
        />

        <ToggleRow
          testID="studio-status-clockTick"
          label="Clock Warning Tick-Tock"
          subtitle="Quarter-note woodblock countdown in final seconds"
          value={cfg.statuses.clockTick.enabled}
          modified={!deepEqual(cfg.statuses.clockTick, FACTORY_AUDIO_CONFIG.statuses.clockTick)}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.clockTick.enabled = on; })}
        />
        <AudioSlider
          compact
          label="Clock Tick Gain"
          value={cfg.statuses.clockTick.gain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.statuses.clockTick.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.statuses.clockTick.gain}
          onChange={(v) => AudioConfigStore.update((d) => { d.statuses.clockTick.gain = v; })}
        />

        <ToggleRow
          testID="studio-status-clockRace"
          label="Clock Racing Ticks"
          subtitle="8th-note urgent woodblock race in final seconds"
          value={cfg.statuses.clockRace.enabled}
          modified={!deepEqual(cfg.statuses.clockRace, FACTORY_AUDIO_CONFIG.statuses.clockRace)}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.clockRace.enabled = on; })}
        />
        <AudioSlider
          compact
          label="Clock Race Gain"
          value={cfg.statuses.clockRace.gain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.statuses.clockRace.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.statuses.clockRace.gain}
          onChange={(v) => AudioConfigStore.update((d) => { d.statuses.clockRace.gain = v; })}
        />

        <ToggleRow
          testID="studio-status-finisherRoll"
          label="Finisher Drum Roll"
          subtitle="Timpani + snare build when foe HP is low"
          value={cfg.statuses.finisherRoll.enabled}
          modified={!deepEqual(cfg.statuses.finisherRoll, FACTORY_AUDIO_CONFIG.statuses.finisherRoll)}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.finisherRoll.enabled = on; })}
        />
        <AudioSlider
          compact
          label="Finisher Roll Gain"
          value={cfg.statuses.finisherRoll.gain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.statuses.finisherRoll.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.statuses.finisherRoll.gain}
          onChange={(v) => AudioConfigStore.update((d) => { d.statuses.finisherRoll.gain = v; })}
        />

        <ToggleRow
          testID="studio-status-frozen"
          label="Deep Freeze Audio Effect"
          subtitle="Half-speed tempo, muffle & crystalline glass shimmer"
          value={cfg.statuses.frozen.enabled}
          modified={!deepEqual(cfg.statuses.frozen, FACTORY_AUDIO_CONFIG.statuses.frozen)}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.frozen.enabled = on; })}
        />
        <AudioSlider
          compact
          label="Freeze Glass Shimmer Gain"
          value={cfg.statuses.frozen.gain}
          min={0}
          max={2}
          step={0.05}
          format={pct}
          disabled={!cfg.statuses.frozen.enabled}
          defaultValue={FACTORY_AUDIO_CONFIG.statuses.frozen.gain}
          onChange={(v) => AudioConfigStore.update((d) => { d.statuses.frozen.gain = v; })}
        />

        <ToggleRow
          label="Idle Thinking Soften"
          subtitle="Gradually thins band when scanning board for a while"
          value={cfg.statuses.idleFade}
          modified={cfg.statuses.idleFade !== FACTORY_AUDIO_CONFIG.statuses.idleFade}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.idleFade = on; })}
        />
        <ToggleRow
          label="Pick / Wave Lounge Mode"
          subtitle="Mellow vibes & slower groove on level-up picks and wave breaks"
          value={cfg.statuses.lounge}
          modified={cfg.statuses.lounge !== FACTORY_AUDIO_CONFIG.statuses.lounge}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.lounge = on; })}
        />
        <ToggleRow
          label="Pause Filter Muffle"
          subtitle="Muffles & dims music when game is paused"
          value={cfg.statuses.pauseMuffle}
          modified={cfg.statuses.pauseMuffle !== FACTORY_AUDIO_CONFIG.statuses.pauseMuffle}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.pauseMuffle = on; })}
        />
        <ToggleRow
          label="Evolution Key Lift & Brightening"
          subtitle="Modulates key upward and brightens harmonic mode during evolutions"
          value={cfg.statuses.evolutionLift}
          modified={cfg.statuses.evolutionLift !== FACTORY_AUDIO_CONFIG.statuses.evolutionLift}
          onChange={(on) => AudioConfigStore.update((d) => { d.statuses.evolutionLift = on; })}
        />

        <AudioSlider
          label="Max Concurrent Board Alerts"
          value={cfg.statuses.alertCap}
          min={0}
          max={6}
          step={1}
          defaultValue={FACTORY_AUDIO_CONFIG.statuses.alertCap}
          onChange={(v) => AudioConfigStore.update((d) => { d.statuses.alertCap = v; })}
        />

        {ALERT_META.map(({ key, label, desc }) => {
          const item = cfg.statuses.alerts[key];
          const def = FACTORY_AUDIO_CONFIG.statuses.alerts[key];
          return (
            <View key={key} style={st.alertRow}>
              <ToggleRow
                testID={`studio-alert-enable-${key}`}
                label={label}
                subtitle={desc}
                value={item.enabled}
                modified={!deepEqual(item, def)}
                onChange={(on) => AudioConfigStore.update((d) => { d.statuses.alerts[key].enabled = on; })}
              />
              <AudioSlider
                compact
                label={`${label} Volume`}
                value={item.gain}
                min={0}
                max={2}
                step={0.05}
                format={pct}
                disabled={!item.enabled}
                defaultValue={def.gain}
                onChange={(v) => AudioConfigStore.update((d) => { d.statuses.alerts[key].gain = v; })}
              />
            </View>
          );
        })}
      </SectionCard>

      {/* Adaptive Director Parameters */}
      <SectionCard
        title="Adaptive Director Thresholds & Tempo Curves"
        subtitle="Tune exactly when warnings trigger, how fast streaks accelerate, and how idle softens"
        icon="delapouite/speedometer"
        collapsible
        defaultExpanded={false}
        modified={!deepEqual(cfg.director, FACTORY_AUDIO_CONFIG.director)}
        onReset={() => AudioConfigStore.resetSection('director')}
      >
        <AudioSlider
          label="Clock Warning Share"
          value={cfg.director.clockShare}
          min={0.05}
          max={0.6}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.director.clockShare}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.clockShare = v; })}
        />
        <AudioSlider
          label="Clock Warning Max Seconds"
          value={cfg.director.clockSeconds}
          min={5}
          max={60}
          step={1}
          unit=" s"
          defaultValue={FACTORY_AUDIO_CONFIG.director.clockSeconds}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.clockSeconds = v; })}
        />
        <AudioSlider
          label="Clock Racing Seconds"
          value={cfg.director.racingSeconds}
          min={2}
          max={25}
          step={1}
          unit=" s"
          defaultValue={FACTORY_AUDIO_CONFIG.director.racingSeconds}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.racingSeconds = v; })}
        />
        <AudioSlider
          label="Finisher Foe HP Threshold"
          value={cfg.director.finisherHp}
          min={0.05}
          max={0.5}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.director.finisherHp}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.finisherHp = v; })}
        />
        <AudioSlider
          label="Combo Tempo Step"
          value={cfg.director.comboTempo}
          min={0}
          max={0.08}
          step={0.005}
          format={(v) => `+${(v * 100).toFixed(1)}%`}
          defaultValue={FACTORY_AUDIO_CONFIG.director.comboTempo}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.comboTempo = v; })}
        />
        <AudioSlider
          label="Combo Tempo Cap"
          value={cfg.director.comboTempoCap}
          min={0}
          max={0.35}
          step={0.01}
          format={(v) => `+${Math.round(v * 100)}%`}
          defaultValue={FACTORY_AUDIO_CONFIG.director.comboTempoCap}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.comboTempoCap = v; })}
        />
        <AudioSlider
          label="Global Max Tempo Multiplier"
          value={cfg.director.maxTempo}
          min={1}
          max={1.5}
          step={0.02}
          format={(v) => `${v.toFixed(2)}×`}
          defaultValue={FACTORY_AUDIO_CONFIG.director.maxTempo}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.maxTempo = v; })}
        />
        <AudioSlider
          label="Idle Start (ms)"
          value={cfg.director.idleStartMs}
          min={2000}
          max={30000}
          step={1000}
          unit=" ms"
          defaultValue={FACTORY_AUDIO_CONFIG.director.idleStartMs}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.idleStartMs = v; })}
        />
        <AudioSlider
          label="Idle Lead Thin Start (ms)"
          value={cfg.director.idleThinMs}
          min={4000}
          max={45000}
          step={1000}
          unit=" ms"
          defaultValue={FACTORY_AUDIO_CONFIG.director.idleThinMs}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.idleThinMs = v; })}
        />
        <AudioSlider
          label="Idle Quiet End (ms)"
          value={cfg.director.idleQuietMs}
          min={10000}
          max={60000}
          step={1000}
          unit=" ms"
          defaultValue={FACTORY_AUDIO_CONFIG.director.idleQuietMs}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.idleQuietMs = v; })}
        />
        <AudioSlider
          label="Idle Lead Gain Floor"
          value={cfg.director.idleLeadFloor}
          min={0}
          max={1}
          step={0.05}
          format={pct}
          defaultValue={FACTORY_AUDIO_CONFIG.director.idleLeadFloor}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.idleLeadFloor = v; })}
        />
        <AudioSlider
          label="Idle Filter Floor (Hz)"
          value={cfg.director.idleFilterFloorHz}
          min={1500}
          max={18000}
          step={250}
          unit=" Hz"
          defaultValue={FACTORY_AUDIO_CONFIG.director.idleFilterFloorHz}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.idleFilterFloorHz = v; })}
        />
        <AudioSlider
          label="Evolution Flicker Warning (ms)"
          value={cfg.director.evolutionFadeMs}
          min={1000}
          max={15000}
          step={500}
          unit=" ms"
          defaultValue={FACTORY_AUDIO_CONFIG.director.evolutionFadeMs}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.evolutionFadeMs = v; })}
        />
        <AudioSlider
          label="Idle Patience Per Extra Card Trait"
          value={cfg.director.idlePatiencePerTrait}
          min={0}
          max={1.5}
          step={0.05}
          defaultValue={FACTORY_AUDIO_CONFIG.director.idlePatiencePerTrait}
          onChange={(v) => AudioConfigStore.update((d) => { d.director.idlePatiencePerTrait = v; })}
        />

        <Text style={st.groupLbl}>DARK MODAL LEAD ARRANGEMENTS</Text>
        <View style={st.wrap}>
          {STUDIO_WORLDS.map((w) => {
            const on = cfg.director.darkLeadArrangements.includes(w);
            return (
              <StudioChip
                key={w}
                label={w}
                small
                active={on}
                onPress={() =>
                  AudioConfigStore.update((d) => {
                    d.director.darkLeadArrangements = on
                      ? d.director.darkLeadArrangements.filter((x) => x !== w)
                      : [...d.director.darkLeadArrangements, w];
                  })
                }
              />
            );
          })}
        </View>
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  col: { gap: 12 },
  readoutBox: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: STUDIO_COLORS.ink,
    padding: 10,
  },
  readout: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    lineHeight: 17,
    color: STUDIO_COLORS.ink,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  groupLbl: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: STUDIO_COLORS.muted,
    marginTop: 6,
  },
  alertRow: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
