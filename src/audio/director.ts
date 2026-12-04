/**
 * The director: reads the state of a fight and decides how the band plays.
 *
 * Pure. A FightMood goes in (hearts, clock, foe, streak, evolutions, what is
 * on the board) and a Mix comes out (mode, leadMode, tempo, key, which layers
 * play, how muffled the music is). The band (src/audio/band.ts) only follows
 * the Mix, so "what does the music tell the player" is all in this one file.
 *
 * What you can hear, and what it means:
 *   the tune turning minor      you are losing hearts
 *   a heartbeat, music muffled  one heart left
 *   tick-tock, then faster      the clock is running out
 *   more of the band playing    the foe is falling; you are on a streak
 *   the band softening gently   you have not made a Set in a while (never dead)
 *   a drum roll under it all    the foe is nearly down: finish it
 *   everything a key higher     an evolution is live (each weapon evolution has its own theme)
 *   the music slowing, mellow   level-up pick or the shop: take your time
 */
import { getActiveAudioConfig } from './config';
import { shade, type ModeName } from './theory';
import type { BattlePhase, SongId } from './types';

export interface FightAlerts {
  /** Cursed cards on the board */
  cursed: number;
  /** The Hot Potato is about to jump */
  potatoSoon: boolean;
  /** Fuses in their last seconds */
  fuseHot: number;
  /** A thorn card is about to bite */
  thornSoon: boolean;
  /** The Glass Sword's window is nearly shut */
  glassLow: boolean;
  /** A foe's bomb or countdown card is close to going off */
  bombSoon: boolean;
}

export const NO_ALERTS: FightAlerts = { cursed: 0, potatoSoon: false, fuseHot: 0, thornSoon: false, glassLow: false, bombSoon: false };

/**
 * Cap concurrent board alert layers to the top `max` most lethal threats.
 * Strict lethality priority:
 *   1. bombSoon -> 2. fuseHot -> 3. potatoSoon -> 4. thornSoon -> 5. glassLow -> 6. cursed
 */
export const capAlerts = (alerts: FightAlerts, max = 2): FightAlerts => {
  const limit = Math.max(0, Math.floor(max));
  if (limit === 0) return NO_ALERTS;
  const out: FightAlerts = { ...NO_ALERTS };
  let kept = 0;

  if (alerts.bombSoon && kept < limit) {
    out.bombSoon = true;
    kept += 1;
  }
  if (alerts.fuseHot > 0 && kept < limit) {
    out.fuseHot = alerts.fuseHot;
    kept += 1;
  }
  if (alerts.potatoSoon && kept < limit) {
    out.potatoSoon = true;
    kept += 1;
  }
  if (alerts.thornSoon && kept < limit) {
    out.thornSoon = true;
    kept += 1;
  }
  if (alerts.glassLow && kept < limit) {
    out.glassLow = true;
    kept += 1;
  }
  if (alerts.cursed > 0 && kept < limit) {
    out.cursed = alerts.cursed;
    kept += 1;
  }
  return out;
};

export interface FightMood {
  /** The world's arrangement (title, story, camp, map, meadow, woods, canyon, peaks, summit, boss) */
  arrangement: string;
  boss: boolean;
  status: 'playing' | 'intermission' | 'won' | 'lost';
  paused: boolean;
  /** null = this level has no hearts */
  hearts: number | null;
  maxHearts: number | null;
  /** Seconds left and the level's starting clock; null = untimed */
  timeLeft: number | null;
  timeTotal: number | null;
  /** Foe HP left, 0..1 */
  foeHp: number;
  wave: number;
  waves: number;
  combo: number;
  hotStreak: boolean;
  /** Active weapon evolution ids, oldest first */
  evolutions: string[];
  /** ms until the next evolution ends (Infinity when none) */
  evolutionEndsMs: number;
  /** ms since the player's last Set */
  idleMs: number;
  /** Deep Freeze: the clock and the foe stand still */
  frozen: boolean;
  /** Held weapon ids, in slot order */
  weapons: string[];
  alerts: FightAlerts;
  /** Optional 3-stage synthwave groove phase ('overworld' | 'intro' | 'battle'). */
  battlePhase?: BattlePhase;
  /** Optional weapon levels by weapon id (1..5), driving synthwave riff escalation. */
  weaponLevels?: Record<string, number>;
  /** Optional active fighter passive/buff tags for musical storytelling layers. */
  passives?: string[];
  /** Optional active boon/synergy count for celestial chord shimmer layers. */
  boonCount?: number;
}

export interface Mix {
  arrangement: string;
  /** Harmonic mode used by chords, bass, arpeggio, counter-melody and cues */
  mode: ModeName;
  /**
   * Mode used by the THEME signature lead hook:
   * stays canonical 'ionian' across bright/neutral worlds so the hook stays
   * hummable, applying modal lead-flattening strictly in deliberate dark states
   * (woods Dorian, boss Aeolian, story abduction, or lastHeart danger).
   */
  leadMode: ModeName;
  /** Semitones above the world's home key */
  lift: number;
  /** Tempo as a multiple of the arrangement's own */
  tempo: number;
  /** 0..1: how much of the band is playing */
  intensity: number;
  /** 0 none · 1 light · 2 full · 3 driving (extra hats and claps) */
  drums: 0 | 1 | 2 | 3;
  lead: boolean;
  /** Smooth 0..1 gain for the lead melody (floored at 0.35 during idle scanning so music never dies) */
  leadGain: number;
  arp: boolean;
  pad: boolean;
  /** The tune harmonised a third below */
  counter: boolean;
  /** Low-pass on the music, Hz */
  filterHz: number;
  /** Music level, 0..1 */
  level: number;
  heartbeat: boolean;
  /** 0 none · 1 tick-tock · 2 racing */
  clock: 0 | 1 | 2;
  /** Drum roll: the foe is nearly down */
  finisher: boolean;
  /** Mellow half-speed feel between waves and on level-up picks */
  lounge: boolean;
  frozen: boolean;
  /** How many weapon riffs take a turn each bar */
  spotlights: number;
  evolutions: string[];
  /** The newest evolution is about to end: its layer flickers */
  evolutionFading: boolean;
  weapons: string[];
  alerts: FightAlerts;
  /** Active 3-stage groove phase for synthwave songs. */
  battlePhase: BattlePhase;
  /** Weapon levels by id (1..5). */
  weaponLevels: Record<string, number>;
  /** Active passive/buff identifiers. */
  passives: string[];
  /** Active boon/synergy tier count. */
  boonCount: number;
  /** Live Set combo count. */
  combo: number;
  /** Live hot-streak state. */
  hotStreak: boolean;
  /** Currently active soundtrack ID. */
  activeSong: SongId;
}

/**
 * Each world's home key (semitones above C) and mode. Every world shares the
 * map's key, so walking from the map into a fight never transposes the tune:
 * the home note stays put and only the colour (the mode) changes. Key changes
 * are kept for things that happen IN a fight (a new wave, an evolution).
 */
export const WORLD_TONE: Record<string, { key: number; mode: ModeName }> = {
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
export const worldTone = (arrangement: string) => {
  const cfgArr = getActiveAudioConfig().arrangements[arrangement];
  if (cfgArr) return { key: cfgArr.key, mode: cfgArr.mode };
  return WORLD_TONE[arrangement] ?? WORLD_TONE.map;
};

/** Resolve the mode for the THEME lead hook. */
export const resolveLeadMode = (arrangement: string, harmonicMode: ModeName, lastHeart: boolean): ModeName => {
  const cfg = getActiveAudioConfig();
  const darkLead = cfg.director.darkLeadArrangements.includes(arrangement);
  if ((lastHeart && cfg.statuses.lastHeartDarkMode) || darkLead) return harmonicMode;
  return 'ionian';
};

export const DIRECTOR = {
  /** Clock: tick-tock starts here (share of the clock left, and never before this many seconds) */
  clockShare: 0.25,
  clockSeconds: 20,
  /** Clock: racing ticks */
  racingSeconds: 8,
  /** Foe HP share under which the drum roll starts */
  finisherHp: 0.2,
  /** Idle: gentle fade during deep scanning, never going silent or underwater */
  idleStartMs: 10000,
  idleThinMs: 16000,
  idleQuietMs: 34000,
  idleLeadFloor: 0.35,
  idleFilterFloorHz: 9500,
  /** An evolution's layer flickers for its last seconds */
  evolutionFadeMs: 5000,
  /** Tempo: each Set of a streak adds this, up to `comboTempoCap` */
  comboTempo: 0.02,
  comboTempoCap: 0.1,
  /** 1.18 caps 148 BPM boss at ~175 BPM & 136 BPM summit at ~160 BPM */
  maxTempo: 1.18,
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const OVERWORLD_ARRANGEMENTS: ReadonlySet<string> = new Set(['title', 'story', 'camp', 'map']);

/** The calm Mix the map, title, story, and camp screens play. */
export const restingMix = (arrangement: string): Mix => {
  const activeSong = getActiveAudioConfig().soundtrack.activeSong;
  const mode = worldTone(arrangement).mode;
  const isDrumless = arrangement === 'title' || arrangement === 'story';
  const isCamp = arrangement === 'camp';
  return {
    arrangement,
    mode,
    leadMode: resolveLeadMode(arrangement, mode, false),
    lift: 0,
    tempo: 1,
    intensity: isDrumless ? 0.35 : isCamp ? 0.42 : 0.5,
    drums: isDrumless ? 0 : isCamp ? 1 : 2,
    lead: true,
    leadGain: 1,
    arp: false,
    pad: isDrumless || isCamp,
    counter: false,
    filterHz: 18000,
    level: isDrumless ? 0.85 : isCamp ? 0.88 : 1,
    heartbeat: false,
    clock: 0,
    finisher: false,
    lounge: false,
    frozen: false,
    spotlights: 0,
    evolutions: [],
    evolutionFading: false,
    weapons: [],
    alerts: NO_ALERTS,
    battlePhase: 'overworld',
    weaponLevels: {},
    passives: [],
    boonCount: 0,
    combo: 0,
    hotStreak: false,
    activeSong,
  };
};

/** How bright each evolution makes the tune, by evolution id. Set by the band from the evolution's theme. */
export type Brighten = (evoId: string) => { lift: number; brighten: number };

export const direct = (m: FightMood, themeOf: Brighten = () => ({ lift: 2, brighten: 1 })): Mix => {
  const cfg = getActiveAudioConfig();
  const dir = cfg.director;
  const st = cfg.statuses;
  const home = worldTone(m.arrangement);
  const playing = m.status === 'playing' && !m.paused;
  const between = st.lounge && m.status === 'intermission';
  const activeEvos = cfg.evolutions.enabled
    ? m.evolutions.filter(id => cfg.evolutions.overrides[id]?.enabled !== false)
    : [];
  const effectiveFrozen = st.frozen.enabled && m.frozen;

  // Hearts → how dark the tune is
  const hasHearts = m.hearts !== null && m.maxHearts !== null && m.maxHearts > 0;
  const heartShare = hasHearts ? (m.hearts as number) / (m.maxHearts as number) : 1;
  const lastHeart = hasHearts && (m.maxHearts as number) > 1 && (m.hearts as number) <= 1;
  const danger = lastHeart ? 2 : heartShare <= 0.5 ? 1 : 0;

  // Evolutions → brighter and higher (Classic keeps its exact frozen lift formula;
  // synthwave songs stay strictly locked to their home key unless dynamicPitchShift is enabled)
  const activeSong = cfg.soundtrack.activeSong;
  const first = st.evolutionLift && activeEvos.length > 0 ? themeOf(activeEvos[0]) : null;
  const lift =
    activeSong === 'classic'
      ? (first ? first.lift + (activeEvos.length - 1) : 0) + Math.min(2, Math.max(0, m.wave))
      : cfg.soundtrack.dynamicPitchShift
        ? activeEvos.length > 0
          ? Math.min(3, 1 + activeEvos.length)
          : m.hotStreak || m.combo >= 6
            ? 1
            : 0
        : 0;
  const mode = shade(home.mode, danger - (first ? first.brighten : 0));
  const leadMode = resolveLeadMode(m.arrangement, mode, lastHeart);
  const battlePhase: BattlePhase =
    m.battlePhase ??
    (OVERWORLD_ARRANGEMENTS.has(m.arrangement)
      ? 'overworld'
      : m.status === 'intermission'
        ? 'intro'
        : 'battle');

  // Clock
  const timed = m.timeLeft !== null && m.timeTotal !== null && m.timeTotal > 0;
  const t = timed ? (m.timeLeft as number) : Infinity;
  const rawClock: Mix['clock'] = !playing || !timed ? 0
    : t <= dir.racingSeconds ? 2
    : t <= Math.min(dir.clockSeconds, (m.timeTotal as number) * dir.clockShare) ? 1 : 0;
  const clock: Mix['clock'] =
    rawClock === 2 ? (st.clockRace.enabled ? 2 : st.clockTick.enabled ? 1 : 0)
    : rawClock === 1 ? (st.clockTick.enabled ? 1 : 0)
    : 0;

  // Tempo
  let tempo = 1 + Math.min(dir.comboTempoCap, Math.max(0, m.combo - 1) * dir.comboTempo);
  if (clock === 1) tempo += 0.05;
  if (clock === 2) tempo += 0.12;
  if (activeEvos.length > 0) tempo += 0.06;
  if (m.hotStreak) tempo += 0.02;
  tempo = Math.min(dir.maxTempo, tempo);
  if (between) tempo = 0.84;
  if (effectiveFrozen && playing) tempo = 0.6;

  // Intensity: the foe falling, the fight going on, the streak, the evolution.
  // Idle eases gently from idleStartMs -> idleQuietMs, preserving warm lead & filter floor.
  const idleActive = st.idleFade && playing && activeEvos.length === 0;
  const idleFade = idleActive
    ? clamp01((m.idleMs - dir.idleStartMs) / Math.max(1, dir.idleQuietMs - dir.idleStartMs))
    : 0;
  const idleLeadFade = idleActive
    ? clamp01((m.idleMs - dir.idleThinMs) / Math.max(1, dir.idleQuietMs - dir.idleThinMs))
    : 0;
  const idleQuiet = idleActive && m.idleMs >= dir.idleQuietMs;
  const waveShare = m.waves > 1 ? m.wave / (m.waves - 1) : 0;
  let intensity = 0.22 + 0.33 * (1 - clamp01(m.foeHp)) + 0.1 * clamp01(waveShare) + 0.2 * clamp01((m.combo - 1) / 4)
    + (activeEvos.length > 0 ? 0.3 : 0) + (m.boss ? 0.1 : 0) + (m.hotStreak ? 0.05 : 0) - idleFade * 0.34;
  intensity = clamp01(intensity);
  if (between) intensity = 0.3;

  const finisher = st.finisherRoll.enabled && playing && m.foeHp > 0 && m.foeHp <= dir.finisherHp;
  const evolving = activeEvos.length > 0;

  // Warm low-pass floor & lead floor so deep thinking stays focused, never dead
  const idleFilterHz = Math.round(18000 - idleFade * (18000 - dir.idleFilterFloorHz));
  const filterHz =
    m.paused && st.pauseMuffle ? 700
    : between ? 2600
    : effectiveFrozen ? 1800
    : lastHeart && st.lastHeartMuffle ? 3400
    : idleFilterHz;
  const level = m.paused && st.pauseMuffle ? 0.55 : between ? 0.8 : Math.round((1 - idleFade * 0.12) * 100) / 100;
  const leadGain = effectiveFrozen ? 0 : Math.round((1 - idleLeadFade * (1 - dir.idleLeadFloor)) * 100) / 100;

  // Filter disabled alerts before capping to top N urgent threats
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
    arrangement: m.arrangement,
    mode,
    leadMode,
    lift,
    tempo,
    intensity,
    drums: effectiveFrozen || (m.paused && st.pauseMuffle) ? 0 : between ? 1 : evolving || intensity >= 0.8 ? 3 : intensity >= 0.42 ? 2 : 1,
    lead: !effectiveFrozen,
    leadGain,
    arp: !between && (evolving || intensity >= 0.55),
    pad: effectiveFrozen || between || intensity >= 0.35 || lastHeart || idleFade > 0.25,
    counter: !between && intensity >= 0.7,
    filterHz,
    level,
    heartbeat: st.heartbeat.enabled && playing && lastHeart,
    clock,
    finisher,
    lounge: between,
    frozen: effectiveFrozen && playing,
    spotlights: m.weapons.length === 0 ? 0 : between || idleQuiet ? 1 : intensity >= 0.7 ? 3 : 2,
    evolutions: activeEvos,
    evolutionFading: evolving && m.evolutionEndsMs <= dir.evolutionFadeMs,
    weapons: m.weapons,
    alerts: playing ? capAlerts(filteredAlerts, alertCap) : NO_ALERTS,
    battlePhase,
    weaponLevels: m.weaponLevels ?? {},
    passives: m.passives ?? [],
    boonCount: Math.max(0, Math.round(m.boonCount ?? 0)),
    combo: m.combo,
    hotStreak: m.hotStreak,
    activeSong,
  };
};
