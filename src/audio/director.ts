/**
 * The director: pure mapping from FightMood -> Mix (mode, tempo, key, layers, alerts).
 */
import { getActiveAudioConfig } from './config';
import { shade, type ModeName } from './theory';
import type { AmbienceBiome, BattlePhase, SongId } from './types';

export interface FightAlerts {
  cursed: number; potatoSoon: boolean; fuseHot: number;
  thornSoon: boolean; glassLow: boolean; bombSoon: boolean;
}

export const NO_ALERTS: FightAlerts = { cursed: 0, potatoSoon: false, fuseHot: 0, thornSoon: false, glassLow: false, bombSoon: false };

const ALERT_PRIORITY: readonly (keyof FightAlerts)[] = ['bombSoon', 'fuseHot', 'potatoSoon', 'thornSoon', 'glassLow', 'cursed'];

/** Cap concurrent board alert layers to the top `max` most lethal threats. */
export const capAlerts = (alerts: FightAlerts, max = 2): FightAlerts => {
  const limit = Math.max(0, Math.floor(max));
  if (limit === 0) return NO_ALERTS;
  const out: FightAlerts = { ...NO_ALERTS };
  let kept = 0;
  for (const key of ALERT_PRIORITY) {
    if (kept >= limit) break;
    const val = alerts[key];
    if (typeof val === 'number' ? val > 0 : val) {
      (out as unknown as Record<string, number | boolean>)[key] = val;
      kept += 1;
    }
  }
  return out;
};

export interface FightMood {
  arrangement: string; boss: boolean; status: 'playing' | 'intermission' | 'won' | 'lost'; paused: boolean;
  hearts: number | null; maxHearts: number | null; timeLeft: number | null; timeTotal: number | null;
  movesLeft?: number | null;
  foeHp: number; wave: number; waves: number; combo: number; hotStreak: boolean;
  evolutions: string[]; evolutionEndsMs: number; idleMs: number; frozen: boolean;
  weapons: string[]; alerts: FightAlerts;
  battlePhase?: BattlePhase; weaponLevels?: Record<string, number>; passives?: string[]; boonCount?: number;
}

export interface Mix {
  arrangement: string; mode: ModeName; leadMode: ModeName; lift: number; tempo: number; intensity: number;
  drums: 0 | 1 | 2 | 3; lead: boolean; leadGain: number; arp: boolean; pad: boolean; counter: boolean;
  filterHz: number; level: number; heartbeat: boolean; clock: 0 | 1 | 2; finisher: boolean; lounge: boolean;
  frozen: boolean; spotlights: number; evolutions: string[]; evolutionFading: boolean;
  weapons: string[]; alerts: FightAlerts; battlePhase: BattlePhase; weaponLevels: Record<string, number>;
  passives: string[]; boonCount: number; combo: number; hotStreak: boolean; activeSong: SongId;
}

export const WORLD_TONE: Record<AmbienceBiome, { key: number; mode: ModeName }> = {
  title: { key: 0, mode: 'ionian' },
  story: { key: 0, mode: 'aeolian' },
  camp: { key: 0, mode: 'ionian' },
  map: { key: 0, mode: 'ionian' },
  meadow: { key: 0, mode: 'ionian' },
  woods: { key: 0, mode: 'dorian' },
  canyon: { key: 0, mode: 'mixolydian' },
  peaks: { key: 0, mode: 'lydian' },
  summit: { key: 0, mode: 'mixolydian' },
  boss: { key: 0, mode: 'aeolian' },
};

export const worldTone = (arrangement: string) =>
  WORLD_TONE[arrangement as AmbienceBiome] ?? WORLD_TONE.map;

export const resolveLeadMode = (arrangement: string, harmonicMode: ModeName, lastHeart: boolean): ModeName => {
  const cfg = getActiveAudioConfig();
  return (lastHeart && cfg.statuses.lastHeartDarkMode) || cfg.director.darkLeadArrangements.includes(arrangement)
    ? harmonicMode
    : 'ionian';
};

export const DIRECTOR = {
  clockShare: 0.25, clockSeconds: 20, racingSeconds: 8, finisherHp: 0.2,
  idleStartMs: 10000, idleThinMs: 16000, idleQuietMs: 34000, idleLeadFloor: 0.35, idleFilterFloorHz: 9500,
  evolutionFadeMs: 5000, comboTempo: 0.02, comboTempoCap: 0.1, maxTempo: 1.18,
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const OVERWORLD_ARRANGEMENTS: ReadonlySet<string> = new Set(['title', 'story', 'camp', 'map']);

export const restingMix = (arrangement: string): Mix => {
  const activeSong = getActiveAudioConfig().soundtrack.activeSong;
  const mode = worldTone(arrangement).mode;
  const isDrumless = arrangement === 'title' || arrangement === 'story';
  const isCamp = arrangement === 'camp';
  return {
    arrangement, mode, leadMode: resolveLeadMode(arrangement, mode, false), lift: 0, tempo: 1,
    intensity: isDrumless ? 0.35 : isCamp ? 0.42 : 0.5, drums: isDrumless ? 0 : isCamp ? 1 : 2,
    lead: true, leadGain: 1, arp: false, pad: isDrumless || isCamp, counter: false,
    filterHz: 18000, level: isDrumless ? 0.85 : isCamp ? 0.88 : 1,
    heartbeat: false, clock: 0, finisher: false, lounge: false, frozen: false, spotlights: 0,
    evolutions: [], evolutionFading: false, weapons: [], alerts: NO_ALERTS,
    battlePhase: 'overworld', weaponLevels: {}, passives: [], boonCount: 0, combo: 0, hotStreak: false, activeSong,
  };
};

export type Brighten = (evoId: string) => { lift: number; brighten: number };

export const direct = (m: FightMood, themeOf: Brighten = () => ({ lift: 2, brighten: 1 })): Mix => {
  const cfg = getActiveAudioConfig();
  const dir = cfg.director;
  const st = cfg.statuses;
  const home = worldTone(m.arrangement);
  const playing = m.status === 'playing' && !m.paused;
  const between = st.lounge && m.status === 'intermission';
  const activeEvos = cfg.evolutions.enabled
    ? m.evolutions.filter((id) => cfg.evolutions.overrides[id]?.enabled !== false)
    : [];
  const effectiveFrozen = st.frozen.enabled && m.frozen;

  const hasHearts = m.hearts !== null && m.maxHearts !== null && m.maxHearts > 0;
  const heartShare = hasHearts ? (m.hearts as number) / (m.maxHearts as number) : 1;
  const lastHeart = hasHearts && (m.maxHearts as number) > 1 && (m.hearts as number) <= 1;
  const danger = lastHeart ? 2 : heartShare <= 0.5 ? 1 : 0;

  const activeSong = cfg.soundtrack.activeSong;
  const first = st.evolutionLift && activeEvos.length > 0 ? themeOf(activeEvos[0]) : null;
  const lift = cfg.soundtrack.dynamicPitchShift
    ? activeEvos.length > 0 ? Math.min(3, 1 + activeEvos.length) : m.hotStreak || m.combo >= 6 ? 1 : 0
    : 0;
  const mode = shade(home.mode, danger - (first ? first.brighten : 0));
  const leadMode = resolveLeadMode(m.arrangement, mode, lastHeart);
  const battlePhase: BattlePhase =
    m.battlePhase ?? (OVERWORLD_ARRANGEMENTS.has(m.arrangement) ? 'overworld' : m.status === 'intermission' ? 'intro' : 'battle');

  const timed = m.timeLeft !== null && m.timeTotal !== null && m.timeTotal > 0;
  const t = timed ? (m.timeLeft as number) : Infinity;
  const lastMove = !timed && m.movesLeft === 1;
  const rawClock: Mix['clock'] = !playing ? 0
    : timed
      ? (t <= dir.racingSeconds ? 2 : t <= Math.min(dir.clockSeconds, (m.timeTotal as number) * dir.clockShare) ? 1 : 0)
      : lastMove ? 2 : 0;
  const clock: Mix['clock'] =
    rawClock === 2 ? (st.clockRace.enabled ? 2 : st.clockTick.enabled ? 1 : 0)
    : rawClock === 1 ? (st.clockTick.enabled ? 1 : 0) : 0;

  let tempo = 1 + Math.min(dir.comboTempoCap, Math.max(0, m.combo - 1) * dir.comboTempo);
  if (clock === 1) tempo += 0.05;
  if (clock === 2) tempo += 0.12;
  if (activeEvos.length > 0) tempo += 0.06;
  if (m.hotStreak) tempo += 0.02;
  tempo = Math.min(dir.maxTempo, tempo);
  if (between) tempo = 0.84;
  if (effectiveFrozen && playing) tempo = 0.6;

  const idleActive = st.idleFade && playing && activeEvos.length === 0;
  const idleFade = idleActive ? clamp01((m.idleMs - dir.idleStartMs) / Math.max(1, dir.idleQuietMs - dir.idleStartMs)) : 0;
  const idleLeadFade = idleActive ? clamp01((m.idleMs - dir.idleThinMs) / Math.max(1, dir.idleQuietMs - dir.idleThinMs)) : 0;
  const idleQuiet = idleActive && m.idleMs >= dir.idleQuietMs;
  const waveShare = m.waves > 1 ? m.wave / (m.waves - 1) : 0;
  let intensity = clamp01(
    0.22 + 0.33 * (1 - clamp01(m.foeHp)) + 0.1 * clamp01(waveShare) + 0.2 * clamp01((m.combo - 1) / 4)
    + (activeEvos.length > 0 ? 0.3 : 0) + (m.boss ? 0.1 : 0) + (m.hotStreak ? 0.05 : 0) - idleFade * 0.34
  );
  if (between) intensity = 0.3;

  const evolving = activeEvos.length > 0;
  const idleFilterHz = Math.round(18000 - idleFade * (18000 - dir.idleFilterFloorHz));
  const filterHz = m.paused && st.pauseMuffle ? 700 : between ? 2600 : effectiveFrozen ? 1800 : lastHeart && st.lastHeartMuffle ? 3400 : idleFilterHz;
  const level = m.paused && st.pauseMuffle ? 0.55 : between ? 0.8 : Math.round((1 - idleFade * 0.12) * 100) / 100;
  const leadGain = effectiveFrozen ? 0 : Math.round((1 - idleLeadFade * (1 - dir.idleLeadFloor)) * 100) / 100;

  const filteredAlerts: FightAlerts = {
    bombSoon: st.alerts.bombSoon.enabled && m.alerts.bombSoon,
    fuseHot: st.alerts.fuseHot.enabled ? m.alerts.fuseHot : 0,
    potatoSoon: st.alerts.potatoSoon.enabled && m.alerts.potatoSoon,
    thornSoon: st.alerts.thornSoon.enabled && m.alerts.thornSoon,
    glassLow: st.alerts.glassLow.enabled && m.alerts.glassLow,
    cursed: st.alerts.cursed.enabled ? m.alerts.cursed : 0,
  };
  const alertCap = lastHeart && clock === 2 ? Math.min(1, st.alertCap) : st.alertCap;

  return {
    arrangement: m.arrangement, mode, leadMode, lift, tempo, intensity,
    drums: effectiveFrozen || (m.paused && st.pauseMuffle) ? 0 : between ? 1 : evolving || intensity >= 0.8 ? 3 : intensity >= 0.42 ? 2 : 1,
    lead: !effectiveFrozen, leadGain, arp: !between && (evolving || intensity >= 0.55),
    pad: effectiveFrozen || between || intensity >= 0.35 || lastHeart || idleFade > 0.25,
    counter: !between && intensity >= 0.7, filterHz, level,
    heartbeat: st.heartbeat.enabled && playing && lastHeart, clock,
    finisher: st.finisherRoll.enabled && playing && m.foeHp > 0 && m.foeHp <= dir.finisherHp,
    lounge: between, frozen: effectiveFrozen && playing,
    spotlights: m.weapons.length === 0 ? 0 : between || idleQuiet ? 1 : intensity >= 0.7 ? 3 : 2,
    evolutions: activeEvos, evolutionFading: evolving && m.evolutionEndsMs <= dir.evolutionFadeMs,
    weapons: m.weapons, alerts: playing ? capAlerts(filteredAlerts, alertCap) : NO_ALERTS,
    battlePhase, weaponLevels: m.weaponLevels ?? {}, passives: m.passives ?? [],
    boonCount: Math.max(0, Math.round(m.boonCount ?? 0)), combo: m.combo, hotStreak: m.hotStreak, activeSong,
  };
};
