/**
 * The bridge between a fight and the band.
 *
 *   moodOf(run)       what the director needs to know about the fight
 *   soundsFor(events) what the fresh events should sound like, as data
 *   playSounds(...)   hands that to the band
 *
 * `soundsFor` is pure, so the mapping is tested without any audio. The events
 * of one move are played as a CHAIN: the Set's own hit first, then each thing
 * it set off one 32nd note later and one step higher, like a slot machine
 * counting out a win. A long chain ends on the cash register.
 */
import type { RunEvent, RunEventType, RunState } from '@/adventure/types';
import { band, type CueName } from './band';
import { getActiveAudioConfig } from './config';
import type { FightAlerts, FightMood } from './director';
import type { BattlePhase } from './types';
import { ownerOfEvent } from '@/adventure/data/weaponGuide';
import { weaponIdOf } from './voices';

/**
 * What each fight event sounds like. A full Record, so a new event type has
 * to be given a row. `null` = silent here (the band hears about it another
 * way: the streak ladder, the mood).
 */
export const EVENT_CUE: Record<RunEventType, CueName | null> = {
  hit: null, // the payout (below)
  rainbow: 'rainbow',
  heal: 'heal',
  hurt: 'hurt',
  grace: 'graceSave',
  coins: 'coins',
  foe_defeated: 'foeDefeated',
  wave: 'wave',
  regen: 'foeRegen',
  dud: 'foeDud',
  face_down: 'foeHide',
  countdown: 'foeFuse',
  bomb: 'foeFuse',
  triple: 'foeMove',
  shuffle: 'foeShuffle',
  attr_shift: 'foeMove',
  card_removed: 'foeHide',
  time_stolen: 'foeSteal',
  inactivity: 'foeGrowl',
  fire: 'fire',
  hint: 'hint',
  mistake: 'mistake',
  time_up: 'toll',
  moves_out: 'toll',
  time_gain: 'timeGain',
  nine_lives: 'nineLives',
  combo: null, // the streak ladder rings it
  hot_streak: 'hotStreak',
  hot_streak_hit: 'bigHit',
  grudge: 'grudge',
  grudge_release: 'bigHit',
  thick_hide: 'shield',
  patience: 'patience',
  freeze: 'freeze',
  redeal: 'redeal',
  scoop: 'scoop',
  tidal_counter: 'scoop',
  fetch: 'fetch',
  free_mistake: 'phew',
  rule: 'ding',
  blast: 'blast',
  laser: 'laser',
  ricochet: 'ricochet',
  doubled: 'doubled',
  double_ready: 'armed',
  charged: 'charged',
  empowered: 'warDrum',
  simplified: 'clarity',
  simplify_end: 'clarityEnd',
  pinata: 'pinata',
  pinata_break: 'pinataBreak',
  link: 'link',
  holo_spawn: 'twinkle',
  marked: 'armed',
  purity: 'purity',
  purity_max: 'rainbow',
  evo_progress: 'evoProgress',
  evo_almost: 'evoAlmost',
  evo_charge: 'evoCharge',
  evolution_start: null, // the band hears the evolution via playCutInEvolve(evoId)
  evolution_ascend: 'evoCharge', // permanent evolution Ascension tier-up sting
  evolution_end: null, // the band hears expiry via setMood -> devolve() -> evoEnd
  evo_counter: null, // evolution_start / evolution_ascend carry the audio sting
  trap_placed: 'trapSet',
  trap_defused: 'trapDefused',
  trap_sprung: 'trapSprung',
  overkill: 'overkill',
  echo: 'ding', // the echo weapon's own sting speaks for it
  link_burst: 'link',
  grow: 'twinkle',
  surge_warn: 'armed',
  surge_start: 'charged',
  surge_end: 'clarityEnd',
  surge_hit: null, // a Set's own hit: the payout plays it
  dimension_up: 'charged',
  breather: 'heal',
  power_up: 'armed',
  parry_warn: 'parryWarn',
  parry: 'parry',
  perfect_parry: 'perfectParry',
  foe_strike: 'foeStrike',
  parry_skipped: 'foeGrowl',
  board_wipe: 'bigHit',
  wipe_cancelled: 'shield',
  shrink: 'redeal',
  slot_empower: 'warDrum',
  slot_drain: 'bigHit',
  sticky_applied: 'pinata',
  sticky_stripped: 'pinataBreak',
  links_snapped: 'link',
  holo_drained: 'twinkle',
  coins_spent: 'coins',
  shading_on: 'charged',
  shading_quenched: 'clarityEnd',
  evo_ended_early: 'evoEnd',
  shield_gained: 'shield',
  shield_blocked: 'shield',
  // 8 Brotato Fighters
  cairn_petrify: 'pinata',
  cairn_chisel: 'warDrum',
  cairn_shatter: 'pinataBreak',
  cairn_crumble: 'sour',
  ember_kindle: 'fire',
  ember_devour: 'burn',
  ember_ash: 'sour',
  ladder_climb: 'purity',
  ladder_repeat: 'sour',
  contraband: 'bigHit',
  stamp_ready: 'armed',
  felony_bust: 'foeStrike',
  shell_veil: 'foeHide',
  shell_match: 'doubled',
  shell_peek: 'clarity',
  shell_snap: 'sour',
  storm_start: 'charged',
  storm_escalate: 'rainbow',
  storm_satisfied: 'shield',
  storm_end: 'clarityEnd',
  storm_backlash: 'hurt',
  viper_strike: 'hotStreak',
  viper_overextend: 'hurt',
  beat_hit: 'ding',
  beat_miss: 'sour',
  // Monkey (Fighter #15)
  monkey_crown: 'ricochet',
};

/** Events whose `amount` is damage to the foe: together they size the hit */
const DAMAGE: ReadonlySet<RunEventType> = new Set<RunEventType>([
  'hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet', 'hot_streak_hit', 'grudge_release', 'pinata_break', 'trap_defused', 'board_wipe', 'links_snapped',
]);

/** Damage of one move that makes a hit big, huge and MEGA (the same steps the floating numbers grow at) */
export const HIT_SIZES = [10, 25, 50] as const;
export const hitSize = (damage: number): number => getActiveAudioConfig().payouts.hitSizes.filter(s => damage >= s).length;

/** Callouts that are a trick weapon going wrong */
export const SOUR_CALLS = ['Off the rope', 'Glass Sword shattered', 'Thorns bite', 'Fuse burnt out', 'The curse spreads', 'Rust'] as const;
export const isSour = (e: RunEvent): boolean =>
  e.type === 'rule' && ((e.amount ?? 0) < 0 || (e.text !== undefined && SOUR_CALLS.some(c => e.text!.startsWith(c))));

/** A chain this long ends on the cash register */
export const JACKPOT_CHAIN = 5;
/** Most sounds one move may make (the rest of a huge chain is felt, not heard) */
export const MAX_CHAIN = 12;

/**
 * A fight event as the stage plays it: `heardAfterMs` says how long after its
 * step its picture lands (the Set's cards reaching the foe, a coin reaching
 * the counter), so its sound is heard then and not before (src/adventure/fx/script.ts).
 */
export type TimedEvent = RunEvent & { heardAfterMs?: number };

/** `after`: ms after its step that it is heard, so it lands on its picture */
export type FightSound =
  | { kind: 'payout'; combo: number; tier: number; rainbow: boolean; after?: number }
  | { kind: 'cue'; name: CueName; amount: number; slot: number; after?: number }
  | { kind: 'sting'; weapon: string; slot: number; after?: number };

/** The Set's own hit: it is the payout, never a link of the chain */
export const isSetHit = (e: RunEvent): boolean => (e.type === 'hit' && !e.text) || e.type === 'surge_hit';

/** The weapon an event speaks for: the one whose rule caused it, or the held weapon that owns that kind of event */
export const weaponOfEvent = (e: RunEvent, held: readonly string[]): string | null =>
  (e.source ? weaponIdOf(e.source) : null) ?? ownerOfEvent(e.type, e.text, held);

/** Evolution events handled by dedicated cues/fanfares that must never emit a stray weapon sting. */
const EVO_SILENT_STING: ReadonlySet<RunEventType> = new Set<RunEventType>([
  'evo_progress',
  'evo_almost',
  'evolution_start',
  'evolution_end',
]);

/**
 * Does this event take a step of the chain? The effects on screen
 * (src/adventure/fx/script.ts) ask the same question, so sound and picture
 * step together. `setHit`: the events include a Set's own hit.
 */
export const takesChainSlot = (e: RunEvent, held: readonly string[], setHit: boolean): boolean => {
  if (isSetHit(e) || (e.type === 'rainbow' && setHit)) return false;
  if (e.type === 'evolution_start' || e.type === 'evolution_end' || e.type === 'evo_progress') return false;
  if (isSour(e)) return true;
  if (EVO_SILENT_STING.has(e.type)) return EVENT_CUE[e.type] !== null;
  return (e.type === 'hit' ? 'ding' : EVENT_CUE[e.type]) !== null || weaponOfEvent(e, held) !== null;
};

/** How long the Set's cards (and every orb) take to reach their target, at 120 bpm (src/adventure/fx/script.ts) */
export const IMPACT_MS = 240;

/** A sound is heard one frame after its picture lands, never before: light comes first, as in life */
export const SOUND_AFTER_PICTURE_MS = 16;

/** The chain's first step when a Set leads it: the payout rings first */
export const CHAIN_LEAD = 2;

export const soundsFor = (events: readonly TimedEvent[], ctx: { weapons: readonly string[]; combo: number }): FightSound[] => {
  const out: FightSound[] = [];
  const damage = events.reduce((sum, e) => sum + (DAMAGE.has(e.type) ? e.amount ?? 0 : 0), 0);
  const setHit = events.some(isSetHit);
  const rainbow = events.some(e => e.type === 'rainbow');
  const leadAfter = events.find(isSetHit)?.heardAfterMs;
  if (setHit) out.push({ kind: 'payout', combo: Math.max(1, ctx.combo), tier: hitSize(damage), rainbow, ...(leadAfter ? { after: leadAfter } : {}) });

  let slot = setHit ? CHAIN_LEAD : 0;
  let chain = 0;
  const stung = new Set<string>();
  // Sakurai Ep. #032: rate-limit Tier C evo_progress to max 1 per Set (and mute it if evo_almost / evolution_start fired)
  const hasEvoMilestone = events.some(e => e.type === 'evo_almost' || e.type === 'evolution_start');
  const maxEvoProgressAmount = events.reduce(
    (best, e) => (e.type === 'evo_progress' ? Math.max(best, e.amount ?? 1) : best),
    0
  );
  let evoProgressEmitted = false;
  let evoAlmostEmitted = false;

  const payoutsCfg = getActiveAudioConfig().payouts;
  for (const e of events) {
    if (out.length >= payoutsCfg.maxChain) break;
    if (isSetHit(e) || (e.type === 'rainbow' && setHit)) continue;
    if (e.type === 'evolution_start' || e.type === 'evolution_end') continue;
    if (e.type === 'evo_progress') {
      if (hasEvoMilestone || evoProgressEmitted) continue;
      evoProgressEmitted = true;
      const after = e.heardAfterMs ? { after: e.heardAfterMs } : {};
      out.push({ kind: 'cue', name: 'evoProgress', amount: maxEvoProgressAmount, slot, ...after });
      continue;
    }
    if (e.type === 'evo_almost') {
      if (evoAlmostEmitted) continue;
      evoAlmostEmitted = true;
      const after = e.heardAfterMs ? { after: e.heardAfterMs } : {};
      out.push({ kind: 'cue', name: 'evoAlmost', amount: e.amount ?? 0, slot, ...after });
      slot += 1;
      continue;
    }
    // Bad news from your own gear (a shattered sword, a thorn that bit) never sounds like a win
    if (isSour(e)) {
      out.push({ kind: 'cue', name: 'sour', amount: 0, slot, ...(e.heardAfterMs ? { after: e.heardAfterMs } : {}) });
      slot += 1;
      continue;
    }
    const weapon = EVO_SILENT_STING.has(e.type) ? null : weaponOfEvent(e, ctx.weapons);
    const rawCue = e.type === 'hit' ? 'ding' : EVENT_CUE[e.type];
    // Suppress duplicate rainbow cue when purity_max / storm_escalate fires inside a Rainbow Set (payout already plays rainbow shimmer)
    const cue = rawCue === 'rainbow' && rainbow && setHit ? null : rawCue;
    // A weapon speaks for itself: its sting replaces the plain "ding" of a rule or a bonus hit
    const plain = cue === 'ding' && weapon !== null;
    const after = e.heardAfterMs ? { after: e.heardAfterMs } : {};
    const pushedCue = Boolean(cue && !plain);
    let pushedSting = false;
    if (pushedCue) out.push({ kind: 'cue', name: cue!, amount: e.amount ?? 0, slot, ...after });
    if (weapon && !stung.has(weapon)) {
      stung.add(weapon);
      pushedSting = true;
      // Place accompanying weapon sting at +0.5 step so it answers the cue without colliding with the next event's slot
      out.push({ kind: 'sting', weapon, slot: pushedCue ? slot + 0.5 : slot, ...after });
    }
    if (rawCue || weapon) {
      slot += 1;
      if (pushedCue || pushedSting) chain += 1;
    }
  }
  if (setHit && chain >= payoutsCfg.jackpotChain) out.push({ kind: 'cue', name: 'register', amount: chain, slot: slot + 1 });
  return out;
};

/**
 * `stride`: how many 32nd notes one step of the chain lasts. The effects on
 * screen pick it (a short chain plays slower, so each step can be read) and
 * pass it here, so every sound lands with its picture.
 * `paceScale`: optional playback speed multiplier (`0.1`..`4`, default `band.sfxPace` / `1`)
 * so `/fx-feedback` slow-mo & fast-forward keep audio cascade steps locked to picture.
 */
export const playSounds = (sounds: readonly FightSound[], stride = 1, paceScale?: number): number | null => {
  const rawPace = paceScale ?? (typeof band.sfxPace === 'number' ? band.sfxPace : 1);
  const pace = Number.isFinite(rawPace) && rawPace > 0 ? Math.max(0.1, Math.min(4, rawPace)) : 1;
  const effectiveStride = stride / pace;
  // The steps count from the band's next note; each sound is heard `after` its step, when its picture lands
  const untilFirst = band.stretch(() => {
    for (const s of sounds) {
      const scaledAfter = typeof s.after === 'number' ? s.after / pace : undefined;
      if (s.kind === 'payout') band.payout({ ...s, afterMs: scaledAfter });
      else if (s.kind === 'cue') band.cue(s.name, { amount: s.amount, slot: s.slot * effectiveStride, afterMs: scaledAfter });
      else band.fire(s.weapon, s.slot * effectiveStride, scaledAfter);
    }
  });
  // How much later than planned the stage should play, so that every picture lands one frame before its sound
  const soundAfterMs = getActiveAudioConfig().payouts.soundAfterPictureMs;
  return untilFirst === null ? null : Math.max(0, untilFirst - soundAfterMs);
};

// ─── Mood ───────────────────────────────────────────────────────────────────

/** Warnings last this long before the thing happens */
export const ALERT_MS = { potato: 2500, thorn: 5000, glass: 2500, bombSeconds: 5 } as const;

const timerSecondsOf = (raw?: number): number =>
  raw === undefined ? Infinity : raw > 120 ? raw / 1000 : raw;

export const alertsOf = (run: RunState, glassWindowMs = 0): FightAlerts => {
  const now = run.elapsedMs;
  return {
    cursed: run.board.filter(c => c.cursedUntil !== undefined).length,
    potatoSoon: run.board.some(c => c.hot) && run.gear.potatoAtMs - now <= ALERT_MS.potato,
    fuseHot: run.board.filter(c => c.fuseHot).length,
    thornSoon: run.board.some(c => c.thornAt !== undefined && c.thornAt - now <= ALERT_MS.thorn),
    glassLow: glassWindowMs > 0 && !run.gear.glassBroken && now - run.gear.glassSinceMs >= glassWindowMs - ALERT_MS.glass,
    bombSoon: run.board.some(
      c =>
        (c.hasBomb && timerSecondsOf(c.bombTimer) <= ALERT_MS.bombSeconds) ||
        (c.hasCountdown && timerSecondsOf(c.countdownTimer) <= ALERT_MS.bombSeconds)
    ),
  };
};

/** How much longer the band waits before thinning out, per trait beyond three */
export const IDLE_PATIENCE_PER_TRAIT = 0.4;

/** Untimed levels count moves: each move left is worth this many "seconds" to the director's clock */
const SECONDS_PER_MOVE = 4;

export const moodOf = (
  run: RunState,
  o: { arrangement: string; paused: boolean; timeTotal: number | null; glassWindowMs?: number }
): FightMood => {
  const timed = run.timeLeft !== null;
  const moves = !timed && run.movesLeft !== null;
  // Non-boss World 5 Summit fights use the dedicated 136 BPM 'summit' arrangement,
  // reserving 'boss' strictly for boss encounters even if biome.music still points at 'boss'.
  const arrangement =
    !run.level.isBoss && run.level.biome === 'summit' && o.arrangement === 'boss'
      ? 'summit'
      : o.arrangement;
  const activeEvos = run.weaponEvolutions.filter(e => e.phase === 'active');

  const weaponLevels: Record<string, number> = {};
  for (const w of run.weapons) {
    const lv = w.level ?? 1;
    weaponLevels[w.id] = Math.max(weaponLevels[w.id] ?? 0, lv);
  }

  const passives: string[] = [];
  const addPassive = (tag: string) => {
    if (!passives.includes(tag)) passives.push(tag);
  };
  if (run.passive.hotStreak) addPassive('hotStreak');
  if (run.passive.grudge > 0) addPassive('grudge');
  if (run.shields > 0 || run.waveShields > 0) addPassive('thickHide');
  if (run.passives.includes('patience') && run.lastMatchAtMs > 0) addPassive('patience');
  if (run.passive.stormTier > 0) addPassive('voltaicStorm');
  if (run.passive.hareHarmony >= 2) addPassive('hareHarmony');
  if (run.passive.prismRung >= 2) addPassive('chromaticLadder');
  if (run.passive.viperCoilMult > 1.05 || run.passive.viperFlurryStep > 0) addPassive('coiledAmbush');
  if (run.passive.stampReady) addPassive('counterfeitStamp');
  if (run.passive.cairnShatteredCount > 0) addPassive('livingMonument');
  if (run.passive.tidalCounters > 0) addPassive('tidalCounter');
  if (run.surge?.active) addPassive('shadingSurge');
  if (run.skillNodes.length > 0) addPassive(`skills:${run.skillNodes.length}`);

  let activeSynergies = 0;
  if (run.synergy) {
    for (const v of Object.values(run.synergy)) {
      if (typeof v === 'number' && v > 0) activeSynergies += 1;
    }
  }
  const boonCount =
    (run.tailwindActive ? 1 : 0) +
    ((run.level.rules.extraEvolutionDurationMs ?? 0) > 0 || (run.level.rules.extraEvolutionChargeBonus ?? 0) > 0 ? 1 : 0) +
    (run.fightBaseDamageBonus > 0 ? 1 : 0) +
    (run.purityChain >= 2 ? 1 : 0) +
    Math.floor(activeSynergies / 3);

  // Entering an active fight launches immediately into the full `'battle'` groove
  // (even before the first Set!), reserving `'intro'` for Before Battle previews and intermissions.
  const battlePhase: BattlePhase = run.status === 'intermission' ? 'intro' : 'battle';

  return {
    arrangement,
    boss: Boolean(run.level.isBoss),
    status: run.status,
    paused: o.paused,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    timeLeft: timed ? run.timeLeft : moves ? (run.movesLeft as number) * SECONDS_PER_MOVE : null,
    timeTotal: timed ? o.timeTotal ?? run.timeLeft : moves ? 400 : null,
    foeHp: run.foeMaxHp > 0 ? Math.max(0, run.foeHp) / run.foeMaxHp : 0,
    wave: run.wave,
    waves: run.level.foes.length,
    combo: run.combo,
    hotStreak: run.passive.hotStreak,
    evolutions: activeEvos.map(e => e.evoId),
    evolutionEndsMs: activeEvos.reduce((min, e) => Math.min(min, e.activeRemainingMs), Infinity),
    // A harder board takes longer to read: the band's patience grows with every trait beyond three
    idleMs:
      Math.max(0, run.elapsedMs - run.lastMatchAtMs) /
      (1 + getActiveAudioConfig().director.idlePatiencePerTrait * Math.max(0, run.attributes.length - 3)),
    frozen: run.frozenMs > 0,
    weapons: run.weapons.map(w => w.id),
    alerts: alertsOf(run, o.glassWindowMs),
    battlePhase,
    weaponLevels,
    passives,
    boonCount,
  };
};
