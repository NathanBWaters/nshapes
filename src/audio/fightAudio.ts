/**
 * Pure bridge between a fight (RunState / RunEvent) and the band.
 */
import type { RunEvent, RunEventType, RunState } from '@/adventure/types';
import { ownerOfEvent } from '@/adventure/data/weaponGuide';
import { band, type CueName } from './band';
import { getActiveAudioConfig } from './config';
import type { FightAlerts, FightMood } from './director';
import type { BattlePhase } from './types';
import { weaponIdOf } from './voices';

export const EVENT_CUE: Record<RunEventType, CueName | null> = {
  hit: null, rainbow: 'rainbow', heal: 'heal', hurt: 'hurt', coins: 'coins',
  foe_defeated: 'foeDefeated', wave: 'wave', regen: 'foeRegen', dud: 'foeDud',
  face_down: 'foeHide', card_revealed: 'cardReveal', countdown: 'foeFuse', bomb: 'foeFuse',
  triple: 'foeMove', shuffle: 'foeShuffle', attr_shift: 'foeMove', card_removed: 'foeHide',
  time_stolen: 'foeSteal', inactivity: 'foeGrowl', fire: 'fire', hint: 'hint', mistake: 'mistake',
  time_up: 'toll', moves_out: 'toll', time_gain: 'timeGain', nine_lives: 'nineLives',
  combo: null, hot_streak: 'hotStreak', hot_streak_hit: 'bigHit', grudge: 'grudge',
  grudge_release: 'bigHit', thick_hide: 'shield', last_stand: 'bigHit', patience: 'patience', freeze: 'freeze',
  redeal: 'redeal', scoop: 'scoop', tidal_counter: 'scoop', fetch: 'fetch', free_mistake: 'phew',
  rule: 'ding', blast: 'blast', laser: 'laser', ricochet: 'ricochet', doubled: 'doubled',
  double_ready: 'armed', charged: 'charged', empowered: 'warDrum', simplified: 'clarity',
  simplify_end: 'clarityEnd', pinata: 'pinata', pinata_break: 'pinataBreak', link: 'link',
  holo_spawn: 'twinkle', marked: 'armed', purity: 'purity', purity_max: 'rainbow',
  evo_progress: 'evoProgress', evo_almost: 'evoAlmost', evo_charge: 'evoCharge',
  evolution_start: null, evolution_ascend: 'evoCharge', evolution_end: null, evo_counter: null,
  trap_placed: 'trapSet', trap_defused: 'trapDefused', trap_sprung: 'trapSprung', overkill: 'overkill',
  echo: 'ding', link_burst: 'linkBurst', grow: 'twinkle', surge_warn: 'armed', surge_start: 'charged',
  surge_end: 'clarityEnd', surge_hit: null, dimension_up: 'charged', breather: 'heal', power_up: 'armed',
  parry_warn: 'parryWarn', parry: 'parry', perfect_parry: 'perfectParry', foe_strike: 'foeStrike',
  parry_skipped: 'foeGrowl', board_wipe: 'bigHit', wipe_cancelled: 'shield', shrink: 'redeal',
  slot_empower: 'warDrum', slot_drain: 'bigHit', sticky_applied: 'pinata', sticky_stripped: 'pinataBreak',
  links_snapped: 'linksSnapped', holo_drained: 'twinkle', coins_spent: 'coins', shading_on: 'charged',
  shading_quenched: 'clarityEnd', evo_ended_early: 'evoEnd', shield_gained: 'shield', shield_blocked: 'shield',
  // Fighters
  cairn_petrify: 'pinata', cairn_chisel: 'warDrum', cairn_shatter: 'pinataBreak', cairn_crumble: 'sour',
  ember_kindle: 'fire', ember_devour: 'burn', ember_ash: 'sour', ladder_climb: 'purity', ladder_repeat: 'sour',
  contraband: 'bigHit', stamp_ready: 'armed', felony_bust: 'foeStrike',
  shell_veil: 'foeHide', shell_match: 'doubled', shell_peek: 'clarity', shell_snap: 'sour',
  storm_start: 'charged', storm_escalate: 'rainbow', storm_satisfied: 'shield', storm_end: 'clarityEnd', storm_backlash: 'hurt',
  viper_strike: 'hotStreak', viper_overextend: 'hurt', beat_hit: 'ding', beat_miss: 'sour',
  monkey_crown: 'ricochet',
};

const DAMAGE: ReadonlySet<RunEventType> = new Set<RunEventType>([
  'hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet', 'link_burst', 'hot_streak_hit',
  'grudge_release', 'pinata_break', 'trap_defused', 'board_wipe', 'links_snapped',
]);

export const HIT_SIZES = [10, 25, 50] as const;
export const hitSize = (damage: number): number => getActiveAudioConfig().payouts.hitSizes.filter((s) => damage >= s).length;

export const SOUR_CALLS = ['Off the rope', 'Glass Sword shattered', 'Thorns bite', 'Fuse burnt out', 'The curse spreads', 'Rust', 'Egg cracked'] as const;
export const isSour = (e: RunEvent): boolean =>
  e.type === 'rule' && ((e.amount ?? 0) < 0 || (e.text !== undefined && SOUR_CALLS.some((c) => e.text!.startsWith(c))));

export const JACKPOT_CHAIN = 5;
export const MAX_CHAIN = 12;
export const IMPACT_MS = 240;
export const SOUND_AFTER_PICTURE_MS = 16;
export const CHAIN_LEAD = 2;

export type TimedEvent = RunEvent & { heardAfterMs?: number; popDelaysMs?: number[]; popSlots?: number[] };
export type FightSound =
  | { kind: 'payout'; combo: number; tier: number; rainbow: boolean; after?: number }
  | { kind: 'cue'; name: CueName; amount: number; slot: number; after?: number; popDelaysMs?: number[]; popSlots?: number[] }
  | { kind: 'sting'; weapon: string; slot: number; after?: number };

export const isSetHit = (e: RunEvent): boolean => (e.type === 'hit' && !e.text) || e.type === 'surge_hit';

export const weaponOfEvent = (e: RunEvent, held: readonly string[]): string | null =>
  (e.source ? weaponIdOf(e.source) : null) ?? ownerOfEvent(e.type, e.text, held);

const EVO_SILENT_STING: ReadonlySet<RunEventType> = new Set<RunEventType>([
  'evo_progress', 'evo_almost', 'evolution_start', 'evolution_end',
]);

export const takesChainSlot = (e: RunEvent, held: readonly string[], setHit: boolean): boolean => {
  if (isSetHit(e) || (e.type === 'rainbow' && setHit)) return false;
  if (e.type === 'evolution_start' || e.type === 'evolution_end' || e.type === 'evo_progress') return false;
  if (isSour(e)) return true;
  if (EVO_SILENT_STING.has(e.type)) return EVENT_CUE[e.type] !== null;
  return (e.type === 'hit' ? 'ding' : EVENT_CUE[e.type]) !== null || weaponOfEvent(e, held) !== null;
};

export const soundsFor = (events: readonly TimedEvent[], ctx: { weapons: readonly string[]; combo: number }): FightSound[] => {
  const out: FightSound[] = [];
  const damage = events.reduce((sum, e) => sum + (DAMAGE.has(e.type) ? e.amount ?? 0 : 0), 0);
  const setHit = events.some(isSetHit);
  const rainbow = events.some((e) => e.type === 'rainbow');
  const leadAfter = events.find(isSetHit)?.heardAfterMs;
  if (setHit) out.push({ kind: 'payout', combo: Math.max(1, ctx.combo), tier: hitSize(damage), rainbow, ...(leadAfter ? { after: leadAfter } : {}) });

  let slot = setHit ? CHAIN_LEAD : 0;
  let chain = 0;
  const stung = new Set<string>();
  const hasEvoMilestone = events.some((e) => e.type === 'evo_almost' || e.type === 'evolution_start');
  const maxEvoProg = events.reduce((best, e) => (e.type === 'evo_progress' ? Math.max(best, e.amount ?? 1) : best), 0);
  let evoProgSent = false; let evoAlmostSent = false;
  const payoutsCfg = getActiveAudioConfig().payouts;

  for (const e of events) {
    if (out.length >= payoutsCfg.maxChain) break;
    if (isSetHit(e) || (e.type === 'rainbow' && setHit) || e.type === 'evolution_start' || e.type === 'evolution_end') continue;
    const after = e.heardAfterMs ? { after: e.heardAfterMs } : {};
    if (e.type === 'evo_progress') {
      if (!hasEvoMilestone && !evoProgSent) { evoProgSent = true; out.push({ kind: 'cue', name: 'evoProgress', amount: maxEvoProg, slot, ...after }); }
      continue;
    }
    if (e.type === 'evo_almost') {
      if (!evoAlmostSent) { evoAlmostSent = true; out.push({ kind: 'cue', name: 'evoAlmost', amount: e.amount ?? 0, slot, ...after }); slot += 1; }
      continue;
    }
    if (isSour(e)) { out.push({ kind: 'cue', name: 'sour', amount: 0, slot, ...after }); slot += 1; continue; }

    const weapon = EVO_SILENT_STING.has(e.type) ? null : weaponOfEvent(e, ctx.weapons);
    const rawCue =
      e.type === 'hit'
        ? 'ding'
        : e.type === 'trap_placed' && e.text === 'bomb'
          ? 'foeFuse'
          : EVENT_CUE[e.type];
    const cue = rawCue === 'rainbow' && rainbow && setHit ? null : rawCue;
    const pushedCue = Boolean(cue && !(cue === 'ding' && weapon !== null));
    let pushedSting = false;
    const popMeta = e.popDelaysMs && e.popDelaysMs.length >= 2
      ? { popDelaysMs: e.popDelaysMs, ...(e.popSlots ? { popSlots: e.popSlots } : {}) }
      : {};
    if (pushedCue) out.push({ kind: 'cue', name: cue!, amount: e.amount ?? 0, slot, ...after, ...popMeta });
    if (weapon && !stung.has(weapon)) { stung.add(weapon); pushedSting = true; out.push({ kind: 'sting', weapon, slot: pushedCue ? slot + 0.5 : slot, ...after }); }
    if (rawCue || weapon) { slot += 1; if (pushedCue || pushedSting) chain += 1; }
  }
  if (setHit && chain >= payoutsCfg.jackpotChain) out.push({ kind: 'cue', name: 'register', amount: chain, slot: slot + 1 });
  return out;
};

export const playSounds = (sounds: readonly FightSound[], stride = 1, paceScale?: number): number | null => {
  const rawPace = paceScale ?? (typeof band.sfxPace === 'number' ? band.sfxPace : 1);
  const pace = Number.isFinite(rawPace) && rawPace > 0 ? Math.max(0.1, Math.min(4, rawPace)) : 1;
  const effStride = stride / pace;
  const untilFirst = band.stretch(() => {
    for (const s of sounds) {
      const afterMs = typeof s.after === 'number' ? s.after / pace : undefined;
      if (s.kind === 'payout') band.payout({ ...s, afterMs });
      else if (s.kind === 'cue') {
        const scaledPops = s.popDelaysMs ? s.popDelaysMs.map(ms => ms / pace) : undefined;
        band.cue(s.name, { amount: s.amount, slot: s.slot * effStride, afterMs, ...(scaledPops ? { popDelaysMs: scaledPops, popSlots: s.popSlots } : {}) });
      }
      else band.fire(s.weapon, s.slot * effStride, afterMs);
    }
  });
  return untilFirst === null ? null : Math.max(0, untilFirst - getActiveAudioConfig().payouts.soundAfterPictureMs);
};

// ─── Mood ───────────────────────────────────────────────────────────────────

export const ALERT_MS = { potato: 2500, thorn: 5000, glass: 2500, bombSeconds: 9 } as const;
const timerSecondsOf = (raw?: number): number => (raw === undefined ? Infinity : raw > 120 ? raw / 1000 : raw);

export const alertsOf = (run: RunState, glassWindowMs = 0): FightAlerts => {
  const now = run.elapsedMs;
  return {
    cursed: run.board.filter((c) => c.cursedUntil !== undefined).length,
    potatoSoon: run.board.some((c) => c.hot) && run.gear.potatoAtMs - now <= ALERT_MS.potato,
    fuseHot: run.board.filter((c) => c.fuseHot).length,
    thornSoon: run.board.some((c) => c.thornAt !== undefined && c.thornAt - now <= ALERT_MS.thorn),
    glassLow: glassWindowMs > 0 && !run.gear.glassBroken && now - run.gear.glassSinceMs >= glassWindowMs - ALERT_MS.glass,
    bombSoon: run.board.some((c) => (c.hasBomb && timerSecondsOf(c.bombTimer) <= ALERT_MS.bombSeconds) || (c.hasCountdown && timerSecondsOf(c.countdownTimer) <= ALERT_MS.bombSeconds)),
  };
};

export const IDLE_PATIENCE_PER_TRAIT = 0.4;

export const moodOf = (run: RunState, o: { arrangement: string; paused: boolean; timeTotal: number | null; glassWindowMs?: number }): FightMood => {
  const timed = run.timeLeft !== null;
  const moves = !timed && run.movesLeft !== null;
  const activeEvos = run.weaponEvolutions.filter((e) => e.phase === 'active');
  const weaponLevels: Record<string, number> = {};
  for (const w of run.weapons) weaponLevels[w.id] = Math.max(weaponLevels[w.id] ?? 0, w.level ?? 1);

  const p = run.passive;
  const passives = ([
    [Boolean(p.hotStreak), 'hotStreak'], [run.passives.includes('last_stand') && run.hearts === 1, 'grudge'], [run.shields > 0 || run.waveShields > 0, 'thickHide'],
    [run.passives.includes('patience') && run.lastMatchAtMs > 0, 'patience'], [p.stormTier > 0, 'voltaicStorm'],
    [p.hareHarmony >= 2, 'hareHarmony'], [p.prismRung >= 2, 'chromaticLadder'],
    [p.viperCoilMult > 1.05 || p.viperFlurryStep > 0, 'coiledAmbush'], [Boolean(p.stampReady), 'counterfeitStamp'],
    [(p.turtleSlot !== null && p.turtleSpotDamage >= 20) || p.cairnShatteredCount > 0, 'livingMonument'], [p.tidalCounters > 0, 'tidalCounter'], [Boolean(run.surge?.active), 'shadingSurge'],
  ] as [boolean, string][]).filter(([on]) => on).map(([, tag]) => tag);

  let activeSynergies = 0;
  if (run.synergy) for (const v of Object.values(run.synergy)) if (typeof v === 'number' && v > 0) activeSynergies += 1;
  const boonCount = (run.tailwindActive ? 1 : 0)
    + ((run.level.rules.extraEvolutionDurationMs ?? 0) > 0 || (run.level.rules.extraEvolutionChargeBonus ?? 0) > 0 ? 1 : 0)
    + (run.fightBaseDamageBonus > 0 ? 1 : 0) + (run.purityChain >= 2 ? 1 : 0) + Math.floor(activeSynergies / 3);

  const battlePhase: BattlePhase = run.status === 'intermission' ? 'intro' : 'battle';
  return {
    arrangement: !run.level.isBoss && run.level.biome === 'summit' && o.arrangement === 'boss' ? 'summit' : o.arrangement,
    boss: Boolean(run.level.isBoss), status: run.status, paused: o.paused, hearts: run.hearts, maxHearts: run.maxHearts,
    timeLeft: timed ? run.timeLeft : null,
    timeTotal: timed ? o.timeTotal ?? run.timeLeft : null,
    movesLeft: moves ? run.movesLeft : null,
    foeHp: run.foeMaxHp > 0 ? Math.max(0, run.foeHp) / run.foeMaxHp : 0,
    wave: run.wave, waves: run.level.foes.length, combo: run.combo, hotStreak: p.hotStreak,
    evolutions: activeEvos.map((e) => e.evoId),
    evolutionEndsMs: activeEvos.reduce((min, e) => Math.min(min, e.activeRemainingMs), Infinity),
    idleMs: Math.max(0, run.elapsedMs - run.lastMatchAtMs) / (1 + getActiveAudioConfig().director.idlePatiencePerTrait * Math.max(0, run.attributes.length - 3)),
    frozen: run.frozenMs > 0, weapons: run.weapons.map((w) => w.id),
    alerts: alertsOf(run, o.glassWindowMs), battlePhase, weaponLevels, passives, boonCount,
  };
};
