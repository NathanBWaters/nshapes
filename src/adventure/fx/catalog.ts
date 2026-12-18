/**
 * Fight event visual catalog: ONE data row per `RunEventType` (`null` = silent).
 */
import type { CombatShakeKind } from '@/hooks/useCombatShake';
import { BIG_HIT_THRESHOLDS, formatBigNumber, formatMultiplier, type BigHitTier } from '@/utils/bigNumber';
import { COLORS } from '@/utils/colors';
import type { HitKind } from '@/utils/motion';
import type { RunEvent, RunEventType } from '../types';
import { PARRY_RULES } from '../data/parry';
import type { AnchorName, BoardFx, FxRow, HitTier } from './types';

export type { HitKind };

export const EVENT_HIT_KIND: Partial<Record<RunEventType, HitKind>> = {
  hit: 'throw', rainbow: 'throw', surge_hit: 'throw', echo: 'throw', hot_streak_hit: 'throw',
  grudge_release: 'throw', patience: 'throw', purity: 'throw', purity_max: 'throw',
  trap_defused: 'throw', parry: 'throw', perfect_parry: 'throw',
  blast: 'blast', board_wipe: 'blast', pinata_break: 'blast', trap_sprung: 'blast',
  foe_defeated: 'blast', evolution_start: 'blast',
  laser: 'zap', ricochet: 'zap', link_burst: 'zap', link: 'zap', links_snapped: 'zap',
};

export const hitKindOf = (typeOrRow: RunEventType | Pick<FxRow, 'board'>): HitKind => {
  if (typeof typeOrRow === 'string') {
    const tagged = EVENT_HIT_KIND[typeOrRow];
    if (tagged) return tagged;
    const board = EVENT_FX[typeOrRow]?.board;
    return board === 'burst' ? 'blast' : board === 'beam' || board === 'zap' ? 'zap' : 'throw';
  }
  return typeOrRow.board === 'burst' ? 'blast' : typeOrRow.board === 'beam' || typeOrRow.board === 'zap' ? 'zap' : 'throw';
};

export const combatShakeKindOf = (type: RunEventType, tier: HitTier): CombatShakeKind | null => {
  if (type === 'foe_defeated' || type === 'perfect_parry' || type === 'board_wipe' || tier >= 3) return 'large';
  if (type === 'blast' || type === 'pinata_break' || type === 'parry' || type === 'links_snapped' || type === 'trap_defused' || tier === 2) return 'medium';
  if (type === 'foe_strike' || type === 'hurt' || type === 'trap_sprung' || type === 'parry_skipped' || tier === 1) return 'small';
  return null;
};

export const FX_COLOR = {
  hit: '#148A52', rainbow: '#9333EA', blast: '#FF7A1A', laser: '#19C2E6', ricochet: '#F5B800',
  fire: '#EA580C', link: '#7B68EE', echo: '#8B5CF6', heal: COLORS.logicTeal, coin: '#E0A800',
  coinText: '#B07D00', time: '#3B82F6', hint: '#D9A400', emerald: '#16A34A', frost: '#3B82F6',
  combo: '#F97316', purity: '#0D9488', buff: '#D97706', evo: '#7C3AED', pinata: '#DB2777',
  surge: '#DB2777', shield: COLORS.logicTeal, foe: '#9F1239', sour: '#B91C1C', ink: COLORS.slateCharcoal,
} as const;

const C = FX_COLOR;
const n = (e: RunEvent) => e.amount ?? 0;
const fmt = (x: number) => formatBigNumber(x, { compactFrom: 1000, decimals: 1 });
const fmtMult = (x: number) => formatMultiplier(x);
const txt = (s: string) => () => s;

export const bigHitCalloutPrefix = (amount: number): string | null =>
  amount >= BIG_HIT_THRESHOLDS.cosmic ? 'COSMIC'
  : amount >= BIG_HIT_THRESHOLDS.tier5 ? 'STARFALL'
  : amount >= BIG_HIT_THRESHOLDS.tier4 ? 'ULTRA'
  : amount >= BIG_HIT_THRESHOLDS.tier3 ? 'MEGA'
  : null;

export const BIG_HIT_ACCENT: Readonly<Record<BigHitTier, { ringColor?: string; outerRingColor?: string; wordColor?: string }>> = {
  0: {}, 1: {}, 2: {}, 3: {},
  4: { ringColor: '#F5B800', outerRingColor: '#7C3AED', wordColor: '#7C3AED' },
  5: { ringColor: '#FFE84D', outerRingColor: '#DB2777', wordColor: '#B45309' },
};

const hitLabel = (e: RunEvent) => (e.text ? `${e.text} ${fmt(n(e))} DMG` : `${fmt(n(e))} DMG`);
const destroyLabel = (word: string) => (e: RunEvent) => (n(e) > 0 ? `${word} ${fmt(n(e))} DMG` : `${word}!`);
const ruleLabel = (e: RunEvent) => {
  const text = e.text ?? '!';
  if (text.includes('×') || e.slots || !e.amount || !Number.isFinite(e.amount)) return text;
  return e.amount > 0 ? `${text} +${fmt(e.amount)}` : `${text} −${fmt(-e.amount)}`;
};

const foeBoard = (label: (e: RunEvent) => string | null): FxRow => ({
  color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label,
});
const dmgRow = (color: string, board: BoardFx, word: string, extra?: Partial<FxRow>): FxRow => ({
  color, board, orb: 'damage', to: 'foe', damage: true, shake: true, enemy: 'hit', label: destroyLabel(word), ...extra,
});
const passiveSpark = (color: string, passive: AnchorName, label: (e: RunEvent) => string | null, extra?: Partial<FxRow>): FxRow => ({
  color, orb: 'spark', from: passive, to: 'foe', bump: [passive], fighter: 'ecstatic', enemy: 'hit', label, ...extra,
});
const sourHeart = (label: (e: RunEvent) => string | null, extra?: Partial<FxRow>): FxRow => ({
  color: C.sour, orb: 'dark', from: 'foe', to: 'hearts', fighter: 'pain', labelColor: C.sour, label, ...extra,
});

export const EVENT_FX: Record<RunEventType, FxRow | null> = {
  // ── Player hits ──────────────────────────────────────────────────────────
  hit: { color: C.hit, board: 'ring', orb: 'damage', to: 'foe', from: 'fighter', damage: true, shake: true, enemy: 'hit', label: hitLabel },
  rainbow: { color: C.rainbow, board: 'ring', orb: 'rainbow', to: 'foe', damage: true, shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => `RAINBOW ${fmt(n(e))} DMG` },
  blast: dmgRow(C.blast, 'burst', 'BLAST', { labelColor: '#B9450A' }),
  laser: dmgRow(C.laser, 'beam', 'LASER', { labelColor: '#0E7490' }),
  ricochet: dmgRow(C.ricochet, 'zap', 'RICOCHET', { labelColor: '#9A6300' }),
  link_burst: { color: C.link, board: 'zap', orb: 'damage', to: 'foe', enemy: 'hit', label: txt('LINKED!') },
  echo: { color: C.echo, board: 'ring', orb: 'damage', to: 'foe', enemy: 'hit', label: txt('ECHO!') },
  fire: { color: C.fire, board: 'flame' },
  pinata_break: dmgRow(C.pinata, 'burst', 'PIÑATA', { fighter: 'ecstatic', enemy: 'criticalHit' }),
  overkill: { color: C.coin, orb: 'coin', from: 'foe', to: 'coins', labelColor: C.coinText, label: e => `OVERKILL +${fmt(n(e))}` },

  // ── HUD payouts ──────────────────────────────────────────────────────────
  heal: { color: C.heal, orb: 'heart', from: 'set', to: 'hearts', fighter: 'heal', label: e => `+${n(e) || 1}♥` },
  coins: { color: C.coin, orb: 'coin', from: 'set', to: 'coins', labelColor: C.coinText, label: e => `+${n(e)} ${n(e) === 1 ? 'coin' : 'coins'}` },
  time_gain: { color: C.time, orb: 'time', from: 'set', to: 'clock', label: e => `+${fmt(n(e))}s` },
  hint: { color: C.hint, orb: 'hint', from: 'set', to: 'hint', labelColor: C.coinText, label: e => `+${n(e) || 1} hint` },
  grow: { color: C.emerald, board: 'sparkle', label: e => `+${n(e)} ${n(e) === 1 ? 'card' : 'cards'}` },

  // ── Hurt & saves ─────────────────────────────────────────────────────────
  hurt: { color: C.foe, orb: 'dark', from: 'foe', to: 'hearts', enemy: 'gloat', labelColor: C.sour, label: e => `−${n(e) || 1}♥` },
  mistake: null,
  nine_lives: { color: C.shield, aura: true, bump: ['passive:nine_lives', 'hearts'], fighter: 'heal', label: txt('NINE LIVES!') },
  power_up: { color: C.buff, aura: true, fighter: 'powerup', label: txt('POWER UP') },
  breather: { color: C.heal, aura: true, orb: 'heart', from: 'fighter', to: 'hearts', fighter: 'heal', label: txt('HEARTS REFILLED') },
  thick_hide: { color: C.shield, aura: true, bump: ['hearts'], fighter: 'heal', label: txt('THICK HIDE!') },
  free_mistake: { color: C.shield, aura: true, label: txt('NO HARM') },

  // ── Foe moves ────────────────────────────────────────────────────────────
  dud: foeBoard(txt('DUD')),
  face_down: foeBoard(txt('HIDDEN')),
  card_revealed: { color: C.coin, labelColor: '#92400E', board: 'flip', fighter: 'ecstatic', label: txt('FLIPPED!') },
  countdown: { color: C.sour, board: 'ring', ambient: true },
  bomb: foeBoard(txt('BOMB')),
  triple: foeBoard(txt('ARMORED')),
  attr_shift: foeBoard(txt('CHANGED')),
  card_removed: foeBoard(txt('CARD TAKEN')),
  shuffle: { color: C.foe, sweep: 'dark', enemy: 'attack', label: txt('SHUFFLED!') },
  time_stolen: { color: C.foe, orb: 'dark', from: 'foe', to: 'clock', fighter: 'pain', enemy: 'attack', labelColor: C.sour, label: txt('TIME STOLEN') },
  inactivity: { color: C.foe, orb: 'dark', from: 'foe', to: 'fighter', fighter: 'pain', enemy: 'attack', labelColor: C.sour, label: txt('TOO SLOW!') },
  regen: { color: C.heal, from: 'foe', board: 'sparkle', ambient: true, enemy: 'regen', label: e => `+${fmt(n(e))} HP` },
  trap_placed: foeBoard(e => (e.text === 'bomb' ? 'TIME BOMB' : 'SNARE')),
  trap_defused: {
    color: C.shield,
    board: 'burst',
    sweep: 'teal',
    orb: 'damage',
    to: 'foe',
    shake: true,
    fighter: 'ecstatic',
    enemy: 'criticalHit',
    label: e => (n(e) > 0 ? `UNO REVERSE! +${fmt(n(e))}` : 'DEFUSED!'),
  },
  trap_sprung: {
    color: C.sour,
    board: 'burst',
    orb: 'dark',
    to: 'hearts',
    bump: ['hearts'],
    shake: true,
    fighter: 'pain',
    enemy: 'gloat',
    labelColor: C.sour,
    label: e =>
      e.text === 'bomb'
        ? 'BOMB EXPLODED! −1♥'
        : e.text === 'snare'
          ? 'SNARE BITE! −1♥'
          : e.text === 'countdown'
            ? 'COUNTDOWN! −1♥'
            : 'TRAPPED! −1♥',
  },

  // ── Fight lifecycle ──────────────────────────────────────────────────────
  foe_defeated: { color: C.blast, from: 'foe', board: 'burst', bump: ['foe'], fighter: 'ecstatic', banner: true, label: txt('K.O.!') },
  wave: { color: C.ink, sweep: 'gold', fighter: 'entrance', enemy: 'entrance', label: e => `WAVE ${n(e)}` },
  time_up: { color: C.time, bump: ['clock'], label: txt("TIME'S UP") },
  moves_out: { color: C.ink, bump: ['clock'], label: txt('OUT OF MOVES') },

  // ── Fighter passives ─────────────────────────────────────────────────────
  combo: { color: C.combo, bump: ['passive:combo', 'combo'], fighter: 'ecstatic', label: e => `COMBO ×${n(e)}` },
  hot_streak: { color: C.combo, aura: true, bump: ['passive:hot_streak'], fighter: 'powerup', label: txt('HOT STREAK READY') },
  hot_streak_hit: { color: C.combo, orb: 'spark', from: 'passive:hot_streak', to: 'foe', fighter: 'ecstatic', enemy: 'criticalHit', label: e => `HOT STREAK ${fmtMult(n(e))}` },
  grudge: { color: '#7A3E00', aura: true, bump: ['fighter'], label: e => `GRUDGE ${n(e) || ''}`.trim() },
  grudge_release: { color: '#7A3E00', orb: 'spark', from: 'fighter', to: 'foe', fighter: 'ecstatic', enemy: 'criticalHit', label: e => `GRUDGE +${fmt(n(e))}` },
  last_stand: passiveSpark('#EA580C', 'passive:last_stand', e => (e.text ?? '2× LAST STAND!').toUpperCase(), { board: 'burst', enemy: 'criticalHit' }),
  patience: { color: C.frost, orb: 'spark', from: 'passive:patience', to: 'foe', enemy: 'hit', label: e => `PATIENCE +${fmt(n(e))}` },
  freeze: { color: C.frost, sweep: 'frost', bump: ['passive:deep_freeze', 'clock'], fighter: 'ecstatic', label: txt('FROZEN!') },
  redeal: { color: C.combo, sweep: 'whirl', bump: ['passive:zoomies'], fighter: 'ecstatic', label: txt('ZOOMIES!') },
  scoop: { color: C.heal, aura: true, bump: ['passive:big_scoop'], fighter: 'ecstatic', enemy: 'criticalHit', label: txt('BIG SCOOP!') },
  tidal_counter: passiveSpark(C.frost, 'passive:tidal_counter', e => (n(e) ? `TIDAL COUNTER +${fmt(n(e))}` : 'TIDAL COUNTER!')),
  fetch: { color: C.coin, board: 'sparkle', bump: ['passive:fetch'], label: txt('FETCH!') },

  // ── Trait Surge & Dimensions ─────────────────────────────────────────────
  surge_warn: { color: C.surge, bump: ['clock'], label: e => `SURGE IN ${n(e)}s` },
  surge_start: { color: C.surge, sweep: 'surge', fighter: 'powerup', label: e => `${e.text ? `${e.text.toUpperCase()} ` : ''}SURGE${n(e) > 1 ? ` ${fmtMult(n(e))}` : ''}!` },
  surge_end: { color: C.surge, sweep: 'surge', label: txt('SURGE OVER') },
  surge_hit: { color: C.surge, board: 'ring', orb: 'damage', to: 'foe', damage: true, shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => `SURGE ${fmt(n(e))} DMG` },
  dimension_up: { color: C.evo, board: 'sparkle', sweep: 'rainbow', fighter: 'powerup', label: e => `${n(e) > 0 ? `${n(e)} ${n(e) === 1 ? 'TRAIT' : 'TRAITS'}!` : 'NEW TRAIT!'} +${e.text ? e.text.toUpperCase() : 'TRAIT'}` },

  // ── Rules, skills & evolutions ───────────────────────────────────────────
  rule: { color: C.rainbow, board: 'sparkle', orb: 'spark', to: 'foe', label: ruleLabel },
  doubled: { color: C.rainbow, aura: true, label: txt('×2!') },
  double_ready: { color: C.rainbow, aura: true, label: txt('NEXT ×2') },
  charged: { color: C.combo, aura: true, label: e => `NEXT MATCH ${fmtMult(n(e))}` },
  empowered: { color: C.buff, sweep: 'gold', fighter: 'powerup', label: e => `WAR DRUM +${fmt(n(e))}` },
  simplified: { color: C.purity, sweep: 'teal', label: txt('CLARITY!') },
  simplify_end: { color: C.purity, sweep: 'teal', label: txt('CLARITY ENDS') },
  pinata: { color: C.pinata, board: 'sparkle', label: txt('PIÑATA!') },
  link: { color: C.link, board: 'zap', label: txt('LINKED') },
  purity: { color: C.purity, orb: 'spark', from: 'set', to: 'foe', label: e => `PURITY ×${n(e)}!` },
  purity_max: { color: C.rainbow, orb: 'rainbow', from: 'set', to: 'foe', sweep: 'rainbow', fighter: 'ecstatic', enemy: 'criticalHit', label: e => `MAX PURITY ×${n(e)}!` },
  holo_spawn: { color: C.evo, board: 'sparkle', label: txt('HOLO!') },
  marked: { color: C.hit, board: 'sparkle', label: txt('MARKED!') },
  evo_progress: { color: C.evo, ambient: true, label: e => (e.text ? `EVO ${e.text}` : 'EVO +1') },
  evo_almost: { color: C.buff, ambient: true, label: txt('ALMOST READY!') },
  evo_charge: { color: C.evo, board: 'sparkle', label: e => `EVO +${fmt(n(e) || 1)}` },
  evolution_start: { color: C.evo, board: 'burst', sweep: 'rainbow', fighter: 'ecstatic', enemy: 'criticalHit' },
  evolution_ascend: { color: C.evo, board: 'burst', sweep: 'gold', aura: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => (e.text ? `${e.text.toUpperCase()}!` : `ASCEND T${n(e) || 2}!`) },
  evolution_end: { color: C.evo, sweep: 'dark', label: e => `${e.text ?? 'Evolution'} ends` },
  evo_counter: null,

  // ── Match-Parrying ───────────────────────────────────────────────────────
  parry_warn: { color: C.buff, from: 'counterBar', bump: ['counterBar', 'foe'], ambient: true, label: txt('★ GOLD ZONE!') },
  parry: { color: C.shield, board: 'burst', sweep: 'teal', aura: true, orb: 'spark', from: 'counterBar', to: 'foe', bump: ['counterBar', 'fighter', 'foe'], shake: true, fighter: 'parry', enemy: 'hit', label: e => `COUNTER! ${fmtMult(n(e) || PARRY_RULES.anyParryMult)}` },
  perfect_parry: { color: C.coin, labelColor: '#92400E', board: 'burst', sweep: 'gold', aura: true, orb: 'spark', from: 'counterBar', to: 'foe', bump: ['counterBar', 'fighter', 'foe'], shake: true, fighter: 'perfect_parry', enemy: 'criticalHit', label: e => `★ PERFECT COUNTER! ${fmtMult(n(e) || PARRY_RULES.perfectParryMult)}` },
  foe_strike: sourHeart(e => `${(e.text ?? 'STRIKE').toUpperCase()}!`, { bump: ['hearts'], enemy: 'attack' }),
  parry_skipped: { color: C.foe, from: 'foe', bump: ['foe'], labelColor: C.sour, label: txt('PARRY SKIPPED') },

  // ── 28-Node combat primitives ────────────────────────────────────────────
  board_wipe: dmgRow(C.blast, 'burst', 'BOARD WIPE', { labelColor: '#B9450A', sweep: 'gold', fighter: 'ecstatic', enemy: 'criticalHit' }),
  wipe_cancelled: { color: C.shield, aura: true, sweep: 'teal', fighter: 'powerup', label: txt('WIPE ANCHORED!') },
  shrink: { color: C.purity, sweep: 'whirl', label: e => (n(e) > 0 ? `COMPACT −${n(e)}` : 'COMPACT MAX!') },
  slot_empower: { color: C.buff, board: 'sparkle', fighter: 'powerup', label: e => `SLOT +${fmt(n(e) || 1)}` },
  slot_drain: { color: C.coin, sweep: 'gold', orb: 'spark', to: 'foe', fighter: 'ecstatic', label: e => `DRAINED ${fmt(n(e))}` },
  sticky_applied: { color: C.buff, board: 'sparkle', label: txt('STICKY!') },
  sticky_stripped: { color: C.blast, board: 'burst', label: txt('UNSTUCK!') },
  links_snapped: dmgRow(C.link, 'zap', 'LINKS SNAPPED'),
  holo_drained: { color: C.evo, board: 'sparkle', orb: 'spark', to: 'foe', label: txt('HOLO SIPHON!') },
  coins_spent: { color: C.coin, bump: ['coins'], labelColor: C.coinText, label: e => `−${n(e)} ${n(e) === 1 ? 'coin' : 'coins'}` },
  shading_on: { color: C.surge, sweep: 'surge', fighter: 'powerup', label: txt('SHADING ON!') },
  shading_quenched: { color: C.purity, sweep: 'teal', fighter: 'ecstatic', label: txt('SHADING QUENCHED!') },
  evo_ended_early: { color: C.evo, aura: true, fighter: 'ecstatic', label: e => `${e.text ?? 'FINISHER'}!` },
  shield_gained: { color: C.shield, aura: true, fighter: 'powerup', label: e => `+${n(e) || 1} SHIELD` },
  shield_blocked: { color: C.shield, aura: true, bump: ['hearts'], fighter: 'powerup', label: e => (e.text ? e.text.toUpperCase() : 'SHIELDED!') },

  // ── 9 Brotato Fighters ───────────────────────────────────────────────────
  cairn_petrify: { color: '#059669', board: 'sparkle', bump: ['passive:living_monument'], label: txt('TURTLE SPOT!') },
  cairn_chisel: { color: '#10B981', board: 'sparkle', bump: ['passive:living_monument'], fighter: 'powerup', label: e => (e.text ?? `TURTLE +${n(e)}`).toUpperCase() },
  cairn_shatter: { color: C.pinata, board: 'burst', orb: 'damage', to: 'foe', bump: ['passive:living_monument'], shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => (e.text ?? 'SHATTER!').toUpperCase() },
  cairn_crumble: { color: C.foe, board: 'puff', labelColor: C.sour, label: txt('SHATTERED!') },
  ember_kindle: { color: C.fire, board: 'flame', label: e => (e.text ? e.text.toUpperCase() : 'EMBER!') },
  ember_devour: passiveSpark(C.fire, 'passive:crucible_blaze', e => (e.text ?? 'DEVOURED!').toUpperCase(), { board: 'burst' }),
  ember_ash: { color: C.foe, board: 'puff', labelColor: C.sour, label: txt('ASH DUD!') },
  ladder_climb: passiveSpark(C.rainbow, 'passive:chromatic_ladder', e => e.text ?? `RUNG ${n(e)}!`, { enemy: undefined }),
  ladder_repeat: { color: C.sour, bump: ['passive:chromatic_ladder'], labelColor: C.sour, label: e => e.text ?? 'REPEAT ×0.75' },
  contraband: passiveSpark(C.emerald, 'passive:counterfeit_stamp', txt('CONTRABAND!'), { board: 'sparkle' }),
  stamp_ready: { color: C.emerald, aura: true, bump: ['passive:counterfeit_stamp'], fighter: 'powerup', label: txt('STAMP READY!') },
  felony_bust: sourHeart(e => e.text ?? 'FELONY BUST!', { bump: ['hearts'], enemy: 'gloat' }),
  shell_veil: { color: '#6A3256', board: 'puff' },
  shell_match: passiveSpark(C.evo, 'passive:three_shell_finale', e => (e.text ?? 'SHELL GAME!').toUpperCase(), { board: 'sparkle' }),
  shell_peek: { color: C.purity, board: 'sparkle', label: txt('PEEK') },
  shell_snap: { color: C.sour, board: 'puff', bump: ['clock'], fighter: 'pain', labelColor: C.sour, label: e => e.text ?? 'SHELL SNAP!' },
  storm_start: { color: C.surge, sweep: 'surge', bump: ['passive:voltaic_storm'], fighter: 'powerup', label: e => (e.text && e.text !== 'STORM T1!' ? e.text : 'STORM T1! 7s').toUpperCase().replace(/(\d+)S\b/g, '$1s') },
  storm_escalate: { color: C.surge, sweep: 'rainbow', bump: ['passive:voltaic_storm'], fighter: 'ecstatic', label: e => (e.text ?? 'STORM T2! +7s').toUpperCase().replace(/(\d+)S\b/g, '$1s') },
  storm_satisfied: { color: C.shield, aura: true, bump: ['passive:voltaic_storm'], fighter: 'powerup', label: txt('STORM SAFE!') },
  storm_end: { color: C.purity, sweep: 'teal', bump: ['passive:voltaic_storm'], label: e => (e.text ?? 'STORM CLEAR').toUpperCase() },
  storm_backlash: sourHeart(txt('BACKLASH −1♥'), { bump: ['hearts', 'passive:voltaic_storm'] }),
  viper_strike: passiveSpark(C.combo, 'passive:coiled_ambush', e => e.text ?? `STRETCH ${n(e)}!`, { enemy: 'criticalHit' }),
  viper_overextend: sourHeart(txt('OVEREXTENDED −1♥'), { bump: ['hearts', 'passive:coiled_ambush'] }),
  beat_hit: { color: C.time, aura: true, bump: ['passive:four_four_pocket'], fighter: 'ecstatic', label: e => e.text ?? `HARMONY ${n(e)}` },
  beat_miss: { color: C.sour, bump: ['passive:four_four_pocket'], labelColor: C.sour, label: e => (e.text ?? 'OFF-BEAT').toUpperCase() },
  monkey_crown: passiveSpark(C.coin, 'passive:third_card_crown', e => (e.text ?? '3× CROWN!').toUpperCase(), { board: 'burst', enemy: 'criticalHit', labelColor: C.coinText }),
};
