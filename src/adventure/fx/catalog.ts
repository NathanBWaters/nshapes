/**
 * How every fight event looks: ONE row per event type.
 *
 * It is a full Record, so the type checker refuses a new event type until it
 * has a row here (`null` = deliberately nothing to see, with the reason).
 * The rows are data; the stage (fx/FxStage.tsx) is the only thing that draws.
 *
 * The same effect looks the same whoever caused it: a laser from a weapon,
 * a skill node or an evolution is the same laser. What differs is who jumps
 * on the HUD when it fires (the weapon on the belt, the passive's chip, the
 * evolution's ring), which the script works out from the event's source.
 */
import { COLORS } from '@/utils/colors';
import { BIG_HIT_THRESHOLDS, formatBigNumber, formatMultiplier, type BigHitTier } from '@/utils/bigNumber';
import type { HitKind } from '@/utils/motion';
import type { CombatShakeKind } from '@/hooks/useCombatShake';
import type { RunEvent, RunEventType } from '../types';
import type { FxRow, HitTier } from './types';

export type { HitKind };

/** Semantic hit-style lookup keyed by event type (without mutating shared `FxRow`). */
export const EVENT_HIT_KIND: Partial<Record<RunEventType, HitKind>> = {
  hit: 'throw',
  rainbow: 'throw',
  surge_hit: 'throw',
  echo: 'throw',
  hot_streak_hit: 'throw',
  grudge_release: 'throw',
  patience: 'throw',
  purity: 'throw',
  purity_max: 'throw',
  trap_defused: 'throw',
  parry: 'throw',
  perfect_parry: 'throw',
  blast: 'blast',
  board_wipe: 'blast',
  pinata_break: 'blast',
  trap_sprung: 'blast',
  foe_defeated: 'blast',
  evolution_start: 'blast',
  laser: 'zap',
  ricochet: 'zap',
  link_burst: 'zap',
  link: 'zap',
  links_snapped: 'zap',
};

/** Resolve the enemy damage-pose style (`throw` | `blast` | `zap`) for an event or catalog row. */
export const hitKindOf = (typeOrRow: RunEventType | Pick<FxRow, 'board'>): HitKind => {
  if (typeof typeOrRow === 'string') {
    const tagged = EVENT_HIT_KIND[typeOrRow];
    if (tagged) return tagged;
    const board = EVENT_FX[typeOrRow]?.board;
    if (board === 'burst') return 'blast';
    if (board === 'beam' || board === 'zap') return 'zap';
    return 'throw';
  }
  if (typeOrRow.board === 'burst') return 'blast';
  if (typeOrRow.board === 'beam' || typeOrRow.board === 'zap') return 'zap';
  return 'throw';
};

/** Map an event + damage tier to its pattern-varied `useCombatShake` tier. */
export const combatShakeKindOf = (type: RunEventType, tier: HitTier): CombatShakeKind | null => {
  if (type === 'foe_defeated' || type === 'perfect_parry' || type === 'board_wipe' || tier >= 3) return 'large';
  if (type === 'blast' || type === 'pinata_break' || type === 'parry' || type === 'links_snapped' || tier === 2) return 'medium';
  if (type === 'foe_strike' || type === 'hurt' || type === 'trap_sprung' || type === 'parry_skipped' || tier === 1) return 'small';
  return null;
};

/** The effects' own colours. One meaning each, the same everywhere. */
export const FX_COLOR = {
  hit: '#148A52',
  rainbow: '#9333EA',
  blast: '#FF7A1A',
  laser: '#19C2E6',
  ricochet: '#F5B800',
  fire: '#EA580C',
  link: '#7B68EE',
  echo: '#8B5CF6',
  heal: COLORS.logicTeal,
  coin: '#E0A800',
  /** Coin-coloured words: the coin yellow is too pale to read as text */
  coinText: '#B07D00',
  time: '#3B82F6',
  hint: '#D9A400',
  grace: '#16A34A',
  frost: '#3B82F6',
  combo: '#F97316',
  purity: '#0D9488',
  buff: '#D97706',
  evo: '#7C3AED',
  pinata: '#DB2777',
  surge: '#DB2777',
  shield: COLORS.logicTeal,
  foe: '#9F1239',
  sour: '#B91C1C',
  ink: COLORS.slateCharcoal,
} as const;

const C = FX_COLOR;
const n = (e: RunEvent) => e.amount ?? 0;
/** Compact <=6-char big-number formatter (`42`, `999`, `1.2K`, `48.5K`, `1.4M`). */
const fmt = (x: number) => formatBigNumber(x, { compactFrom: 1000, decimals: 1 });
const fmtMult = (x: number) => formatMultiplier(x);

/** Escalating Sakurai callout prefix for big exponential hits (`MEGA` 50+, `ULTRA` 500+, `STARFALL` 5K+, `COSMIC` 50K+). */
export const bigHitCalloutPrefix = (amount: number): string | null => {
  if (amount >= BIG_HIT_THRESHOLDS.cosmic) return 'COSMIC';
  if (amount >= BIG_HIT_THRESHOLDS.tier5) return 'STARFALL';
  if (amount >= BIG_HIT_THRESHOLDS.tier4) return 'ULTRA';
  if (amount >= BIG_HIT_THRESHOLDS.tier3) return 'MEGA';
  return null;
};

/** Tier-specific visual accents for Tier 4 (`ULTRA`) & Tier 5 (`STARFALL`/`COSMIC`) impacts. */
export const BIG_HIT_ACCENT: Readonly<Record<BigHitTier, { ringColor?: string; outerRingColor?: string; wordColor?: string }>> = {
  0: {},
  1: {},
  2: {},
  3: {},
  4: { ringColor: '#F5B800', outerRingColor: '#7C3AED', wordColor: '#7C3AED' },
  5: { ringColor: '#FFE84D', outerRingColor: '#DB2777', wordColor: '#B45309' },
};

/** "12 DMG", or "Burn 12 DMG" when the hit names what it came from (positive enemy damage: never red, never a minus sign) */
const hitLabel = (e: RunEvent) => (e.text ? `${e.text} ${fmt(n(e))} DMG` : `${fmt(n(e))} DMG`);
/** "BLAST 6 DMG" when it dealt its own damage, "BLAST!" when its damage is part of the Set's hit */
const destroyLabel = (word: string) => (e: RunEvent) => (n(e) > 0 ? `${word} ${fmt(n(e))} DMG` : `${word}!`);
/** A weapon's callout: "Mirror! +4", "Rust −1", "Curse broken ×2" */
const ruleLabel = (e: RunEvent) => {
  const text = e.text ?? '!';
  if (text.includes('×') || e.slots || !e.amount || !Number.isFinite(e.amount)) return text;
  return e.amount > 0 ? `${text} +${fmt(e.amount)}` : `${text} −${fmt(-e.amount)}`;
};

export const EVENT_FX: Record<RunEventType, FxRow | null> = {
  // ── Your hits: something flies from the cards to the foe ─────────────────
  hit: { color: C.hit, board: 'ring', orb: 'damage', to: 'foe', from: 'fighter', damage: true, shake: true, enemy: 'hit', label: hitLabel },
  rainbow: { color: C.rainbow, board: 'ring', orb: 'rainbow', to: 'foe', damage: true, shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => `RAINBOW ${fmt(n(e))} DMG` },
  blast: { color: C.blast, board: 'burst', orb: 'damage', to: 'foe', damage: true, shake: true, enemy: 'hit', label: destroyLabel('BLAST') },
  laser: { color: C.laser, board: 'beam', orb: 'damage', to: 'foe', damage: true, shake: true, enemy: 'hit', label: destroyLabel('LASER') },
  ricochet: { color: C.ricochet, board: 'zap', orb: 'damage', to: 'foe', damage: true, enemy: 'hit', label: destroyLabel('RICOCHET') },
  link_burst: { color: C.link, board: 'zap', orb: 'damage', to: 'foe', enemy: 'hit', label: () => 'LINKED!' },
  echo: { color: C.echo, board: 'ring', orb: 'damage', to: 'foe', enemy: 'hit', label: () => 'ECHO!' },
  fire: { color: C.fire, board: 'flame' },
  pinata_break: { color: C.pinata, board: 'burst', orb: 'damage', to: 'foe', damage: true, shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: destroyLabel('PIÑATA') },
  overkill: { color: C.coin, orb: 'coin', from: 'foe', to: 'coins', labelColor: C.coinText, label: e => `OVERKILL +${fmt(n(e))}` },

  // ── What a Set pays into the HUD ─────────────────────────────────────────
  heal: { color: C.heal, orb: 'heart', from: 'set', to: 'hearts', fighter: 'heal', label: e => `+${n(e) || 1}♥` },
  coins: { color: C.coin, orb: 'coin', from: 'set', to: 'coins', labelColor: C.coinText, label: e => `+${n(e)}¢` },
  time_gain: { color: C.time, orb: 'time', from: 'set', to: 'clock', label: e => `+${fmt(n(e))}s` },
  hint: { color: C.hint, orb: 'hint', from: 'set', to: 'hint', labelColor: C.coinText, label: e => `+${n(e) || 1} hint` },
  grace: { color: C.grace, aura: true, bump: ['graces'], label: () => 'GRACE!' },
  grow: { color: C.grace, board: 'sparkle', label: e => `+${n(e)} ${n(e) === 1 ? 'card' : 'cards'}` },

  // ── Getting hurt, and what saves you ─────────────────────────────────────
  hurt: { color: C.foe, orb: 'dark', from: 'foe', to: 'hearts', enemy: 'gloat', labelColor: C.sour, label: e => `−${n(e) || 1}♥` },
  // The board's own red flash and shake show the miss; the heart it costs is `hurt`
  mistake: null,
  nine_lives: { color: C.shield, aura: true, bump: ['passive:nine_lives', 'hearts'], fighter: 'heal', label: () => 'NINE LIVES!' },
  // A weapon grew for the rest of the fight: its place on the belt jumps and says what it gained
  // (what it gained is on the weapon's card; the label stays short so a busy cascade can be read)
  power_up: { color: C.buff, aura: true, fighter: 'powerup', label: () => 'POWER UP' },
  // Practice: out of hearts, so they come back
  breather: { color: C.heal, aura: true, orb: 'heart', from: 'fighter', to: 'hearts', fighter: 'heal', label: () => 'HEARTS REFILLED' },
  thick_hide: { color: C.shield, aura: true, bump: ['passive:thick_hide'], fighter: 'heal', label: () => 'THICK HIDE!' },
  free_mistake: { color: C.shield, aura: true, label: () => 'NO HARM' },

  // ── The foe's moves: something dark flies from the foe ───────────────────
  dud: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: () => 'DUD' },
  face_down: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: () => 'HIDDEN' },
  card_revealed: { color: C.coin, labelColor: '#92400E', board: 'flip', fighter: 'ecstatic', label: () => 'FLIPPED!' },
  // The foe's fuse warns again and again as it burns down: a pulse on the card, nothing more
  countdown: { color: C.sour, board: 'ring', ambient: true },
  bomb: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: () => 'BOMB' },
  triple: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: () => 'ARMORED' },
  attr_shift: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: () => 'CHANGED' },
  card_removed: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: () => 'CARD TAKEN' },
  shuffle: { color: C.foe, sweep: 'dark', enemy: 'attack', label: () => 'SHUFFLED!' },
  time_stolen: { color: C.foe, orb: 'dark', from: 'foe', to: 'clock', fighter: 'pain', enemy: 'attack', labelColor: C.sour, label: () => 'TIME STOLEN' },
  inactivity: { color: C.foe, orb: 'dark', from: 'foe', to: 'fighter', fighter: 'pain', enemy: 'attack', labelColor: C.sour, label: () => 'TOO SLOW!' },
  regen: { color: C.heal, from: 'foe', board: 'sparkle', ambient: true, enemy: 'regen', label: e => `+${fmt(n(e))} HP` },
  trap_placed: { color: C.foe, board: 'puff', orb: 'dark', from: 'foe', to: 'board', enemy: 'attack', label: e => (e.text === 'bomb' ? 'TIME BOMB' : 'SNARE') },
  trap_defused: { color: C.shield, board: 'sparkle', orb: 'damage', to: 'foe', enemy: 'hit', label: e => (n(e) > 0 ? `DEFUSED +${fmt(n(e))}` : 'DEFUSED!') },
  trap_sprung: { color: C.sour, board: 'burst', from: 'hearts', fighter: 'pain', enemy: 'gloat', labelColor: C.sour, label: () => 'SPRUNG!' },

  // ── The fight itself ─────────────────────────────────────────────────────
  foe_defeated: { color: C.blast, from: 'foe', board: 'burst', bump: ['foe'], fighter: 'ecstatic', banner: true, label: () => 'K.O.!' },
  wave: { color: C.ink, sweep: 'gold', fighter: 'entrance', enemy: 'entrance', label: e => `WAVE ${n(e)}` },
  time_up: { color: C.time, bump: ['clock'], label: () => "TIME'S UP" },
  moves_out: { color: C.ink, bump: ['clock'], label: () => 'OUT OF MOVES' },

  // ── Fighter passives: the passive's own chip jumps ───────────────────────
  combo: { color: C.combo, bump: ['passive:combo', 'combo'], fighter: 'ecstatic', label: e => `COMBO ×${n(e)}` },
  hot_streak: { color: C.combo, aura: true, bump: ['passive:hot_streak'], fighter: 'powerup', label: () => 'HOT STREAK READY' },
  hot_streak_hit: { color: C.combo, orb: 'spark', from: 'passive:hot_streak', to: 'foe', fighter: 'ecstatic', enemy: 'criticalHit', label: e => `HOT STREAK ${fmtMult(n(e))}` },
  grudge: { color: '#7A3E00', aura: true, bump: ['passive:grudge'], label: e => `GRUDGE ${n(e) || ''}`.trim() },
  grudge_release: { color: '#7A3E00', orb: 'spark', from: 'passive:grudge', to: 'foe', fighter: 'ecstatic', enemy: 'criticalHit', label: e => `GRUDGE +${fmt(n(e))}` },
  patience: { color: C.frost, orb: 'spark', from: 'passive:patience', to: 'foe', enemy: 'hit', label: e => `PATIENCE +${fmt(n(e))}` },
  freeze: { color: C.frost, sweep: 'frost', bump: ['passive:deep_freeze', 'clock'], fighter: 'ecstatic', label: () => 'FROZEN!' },
  redeal: { color: C.combo, sweep: 'whirl', bump: ['passive:zoomies'], fighter: 'ecstatic', label: () => 'ZOOMIES!' },
  scoop: { color: C.heal, aura: true, bump: ['passive:big_scoop'], fighter: 'ecstatic', enemy: 'criticalHit', label: () => 'BIG SCOOP!' },
  tidal_counter: { color: C.frost, orb: 'spark', from: 'passive:tidal_counter', to: 'foe', bump: ['passive:tidal_counter'], fighter: 'ecstatic', enemy: 'hit', label: e => (n(e) ? `TIDAL COUNTER +${fmt(n(e))}` : 'TIDAL COUNTER!') },
  fetch: { color: C.coin, board: 'sparkle', bump: ['passive:fetch'], label: () => 'FETCH!' },

  // ── Trait Surge & Dynamic Dimensions ─────────────────────────────────────
  surge_warn: { color: C.surge, bump: ['clock'], label: e => `SURGE IN ${n(e)}s` },
  surge_start: {
    color: C.surge,
    sweep: 'surge',
    fighter: 'powerup',
    label: e => {
      const trait = e.text ? `${e.text.toUpperCase()} ` : '';
      const mult = n(e);
      return mult > 1 ? `${trait}SURGE ${fmtMult(mult)}!` : `${trait}SURGE!`;
    },
  },
  surge_end: { color: C.surge, sweep: 'surge', label: () => 'SURGE OVER' },
  surge_hit: { color: C.surge, board: 'ring', orb: 'damage', to: 'foe', damage: true, shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => `SURGE ${fmt(n(e))} DMG` },
  dimension_up: {
    color: C.evo,
    board: 'sparkle',
    sweep: 'rainbow',
    fighter: 'powerup',
    label: e => {
      const dim = n(e);
      const trait = e.text ? e.text.toUpperCase() : 'TRAIT';
      return dim > 0 ? `${dim} ${dim === 1 ? 'TRAIT' : 'TRAITS'}! +${trait}` : `NEW TRAIT! +${trait}`;
    },
  },

  // ── Weapons, skills and evolutions that change what comes next ───────────
  rule: { color: C.rainbow, board: 'sparkle', orb: 'spark', to: 'foe', label: ruleLabel },
  doubled: { color: C.rainbow, aura: true, label: () => '×2!' },
  double_ready: { color: C.rainbow, aura: true, label: () => 'NEXT ×2' },
  charged: { color: C.combo, aura: true, label: e => `NEXT MATCH ${fmtMult(n(e))}` },
  empowered: { color: C.buff, sweep: 'gold', fighter: 'powerup', label: e => `WAR DRUM +${fmt(n(e))}` },
  simplified: { color: C.purity, sweep: 'teal', label: () => 'CLARITY!' },
  simplify_end: { color: C.purity, sweep: 'teal', label: () => 'CLARITY ENDS' },
  pinata: { color: C.pinata, board: 'sparkle', label: () => 'PIÑATA!' },
  link: { color: C.link, board: 'zap', label: () => 'LINKED' },
  purity: { color: C.purity, orb: 'spark', from: 'set', to: 'foe', label: e => `PURITY ×${n(e)}!` },
  purity_max: { color: C.rainbow, orb: 'rainbow', from: 'set', to: 'foe', sweep: 'rainbow', fighter: 'ecstatic', enemy: 'criticalHit', label: e => `MAX PURITY ×${n(e)}!` },
  holo_spawn: { color: C.evo, board: 'sparkle', label: () => 'HOLO!' },
  marked: { color: C.hit, board: 'sparkle', label: () => 'MARKED!' },
  // Per-weapon timed evolutions: progress ticks are lightweight & ambient, awakening fires from the weapon's belt slot
  evo_progress: { color: C.evo, ambient: true, label: e => (e.text ? `EVO ${e.text}` : 'EVO +1') },
  evo_almost: { color: C.buff, ambient: true, label: () => 'ALMOST READY!' },
  evo_charge: { color: C.evo, board: 'sparkle', label: e => `EVO +${fmt(n(e) || 1)}` },
  evolution_start: { color: C.evo, board: 'burst', sweep: 'rainbow', fighter: 'ecstatic', enemy: 'criticalHit' },
  evolution_ascend: { color: C.evo, board: 'burst', sweep: 'gold', aura: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => (e.text ? `${e.text.toUpperCase()}!` : `ASCEND T${n(e) || 2}!`) },
  evolution_end: { color: C.evo, sweep: 'dark', label: e => `${e.text ?? 'Evolution'} ends` },
  evo_counter: null, // Dedicated EvoHudPill springs & sparks +1/-N directly in the top HUD bar

  // ── Match-Parrying ────────────────────────────────────────────────────────
  parry_warn: { color: C.buff, from: 'foe', bump: ['foe'], ambient: true, label: () => '★ PERFECT PARRY ZONE!' },
  parry: { color: C.shield, sweep: 'teal', aura: true, orb: 'spark', from: 'fighter', to: 'foe', bump: ['fighter', 'foe'], shake: true, fighter: 'parry', enemy: 'hit', label: e => `BLOCKED! PARRY ${fmtMult(n(e) || 1.25)}` },
  perfect_parry: { color: C.coin, sweep: 'gold', aura: true, orb: 'spark', from: 'fighter', to: 'foe', bump: ['fighter', 'foe'], shake: true, fighter: 'perfect_parry', enemy: 'criticalHit', label: () => 'PERFECT PARRY! STAGGERED!' },
  // Attacking foe lunges cleanly (`enemy: 'attack'`) without self-shake or `foe` anchor jump
  foe_strike: { color: C.sour, orb: 'dark', from: 'foe', to: 'hearts', bump: ['hearts'], fighter: 'pain', enemy: 'attack', labelColor: C.sour, label: e => `${(e.text ?? 'STRIKE').toUpperCase()}!` },
  parry_skipped: { color: C.foe, from: 'foe', bump: ['foe'], labelColor: C.sour, label: () => 'PARRY SKIPPED' },

  // ── 28-Node combat primitives: Board Wipes, Compact Shrink, Slot Power, Sticky, Shading, 1-Shot ──
  board_wipe: { color: C.blast, board: 'burst', sweep: 'gold', orb: 'damage', to: 'foe', damage: true, shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: destroyLabel('BOARD WIPE') },
  wipe_cancelled: { color: C.shield, aura: true, sweep: 'teal', fighter: 'powerup', label: () => 'WIPE ANCHORED!' },
  shrink: { color: C.purity, sweep: 'whirl', label: e => (n(e) > 0 ? `COMPACT −${n(e)}` : 'COMPACT MAX!') },
  slot_empower: { color: C.buff, board: 'sparkle', fighter: 'powerup', label: e => `SLOT +${fmt(n(e) || 1)}` },
  slot_drain: { color: C.coin, sweep: 'gold', orb: 'spark', to: 'foe', fighter: 'ecstatic', label: e => `DRAINED ${fmt(n(e))}` },
  sticky_applied: { color: C.buff, board: 'sparkle', label: () => 'STICKY!' },
  sticky_stripped: { color: C.blast, board: 'burst', label: () => 'UNSTUCK!' },
  links_snapped: { color: C.link, board: 'zap', orb: 'damage', to: 'foe', damage: true, shake: true, enemy: 'hit', label: destroyLabel('LINKS SNAPPED') },
  holo_drained: { color: C.evo, board: 'sparkle', orb: 'spark', to: 'foe', label: () => 'HOLO SIPHON!' },
  coins_spent: { color: C.coin, bump: ['coins'], labelColor: C.coinText, label: e => `−${n(e)}¢` },
  shading_on: { color: C.surge, sweep: 'surge', fighter: 'powerup', label: () => 'SHADING ON!' },
  shading_quenched: { color: C.purity, sweep: 'teal', fighter: 'ecstatic', label: () => 'SHADING QUENCHED!' },
  evo_ended_early: { color: C.evo, aura: true, fighter: 'ecstatic', label: e => `${e.text ?? 'FINISHER'}!` },
  shield_gained: { color: C.shield, aura: true, fighter: 'powerup', label: e => `+${n(e) || 1} SHIELD` },
  shield_blocked: { color: C.shield, aura: true, bump: ['hearts'], fighter: 'powerup', label: e => (e.text ? e.text.toUpperCase() : 'SHIELDED!') },

  // ── 9 Brotato Fighters: Cairn, Ember, Ladder, Contraband, Shell, Storm, Viper, Beat, Monkey ──
  cairn_petrify: { color: '#6F7A82', board: 'sparkle', bump: ['passive:living_monument'], label: () => 'CAIRN T1' },
  cairn_chisel: { color: '#7DAE8A', board: 'sparkle', bump: ['passive:living_monument'], fighter: 'powerup', label: e => e.text ?? `CAIRN T${n(e)}` },
  cairn_shatter: { color: C.pinata, board: 'burst', orb: 'damage', to: 'foe', bump: ['passive:living_monument'], shake: true, fighter: 'ecstatic', enemy: 'criticalHit', label: e => (e.text ?? 'SHATTER!').toUpperCase() },
  cairn_crumble: { color: C.foe, board: 'puff', labelColor: C.sour, label: () => 'CRUMBLED!' },
  ember_kindle: { color: C.fire, board: 'flame', label: e => (e.text ? e.text.toUpperCase() : 'EMBER!') },
  ember_devour: { color: C.fire, board: 'burst', orb: 'spark', from: 'passive:crucible_blaze', to: 'foe', bump: ['passive:crucible_blaze'], fighter: 'ecstatic', enemy: 'hit', label: e => (e.text ?? 'DEVOURED!').toUpperCase() },
  ember_ash: { color: C.foe, board: 'puff', labelColor: C.sour, label: () => 'ASH DUD!' },
  ladder_climb: { color: C.rainbow, orb: 'spark', from: 'passive:chromatic_ladder', to: 'foe', bump: ['passive:chromatic_ladder'], fighter: 'ecstatic', label: e => e.text ?? `RUNG ${n(e)}!` },
  ladder_repeat: { color: C.sour, bump: ['passive:chromatic_ladder'], labelColor: C.sour, label: e => e.text ?? 'REPEAT ×0.75' },
  contraband: { color: C.grace, board: 'sparkle', orb: 'spark', from: 'passive:counterfeit_stamp', to: 'foe', bump: ['passive:counterfeit_stamp', 'graces'], fighter: 'ecstatic', enemy: 'hit', label: () => 'CONTRABAND!' },
  stamp_ready: { color: C.grace, aura: true, bump: ['passive:counterfeit_stamp'], fighter: 'powerup', label: () => 'STAMP READY!' },
  felony_bust: { color: C.sour, orb: 'dark', from: 'foe', to: 'hearts', bump: ['hearts', 'graces'], fighter: 'pain', enemy: 'gloat', labelColor: C.sour, label: e => e.text ?? 'FELONY BUST!' },
  shell_veil: { color: '#6A3256', board: 'puff' },
  shell_match: { color: C.evo, board: 'sparkle', orb: 'spark', from: 'passive:three_shell_finale', to: 'foe', bump: ['passive:three_shell_finale'], fighter: 'ecstatic', enemy: 'hit', label: e => (e.text ?? 'SHELL GAME!').toUpperCase() },
  shell_peek: { color: C.purity, board: 'sparkle', label: () => 'PEEK' },
  shell_snap: { color: C.sour, board: 'puff', bump: ['clock'], fighter: 'pain', labelColor: C.sour, label: e => e.text ?? 'SHELL SNAP!' },
  storm_start: { color: C.surge, sweep: 'surge', bump: ['passive:voltaic_storm'], fighter: 'powerup', label: () => 'STORM T1! 10s' },
  storm_escalate: { color: C.surge, sweep: 'rainbow', bump: ['passive:voltaic_storm'], fighter: 'ecstatic', label: e => e.text ?? 'STORM T2! +10s' },
  storm_satisfied: { color: C.shield, aura: true, bump: ['passive:voltaic_storm'], fighter: 'powerup', label: () => 'STORM SAFE!' },
  storm_end: { color: C.purity, sweep: 'teal', bump: ['passive:voltaic_storm'], label: e => (e.text ?? 'STORM CLEAR').toUpperCase() },
  storm_backlash: { color: C.sour, orb: 'dark', from: 'foe', to: 'hearts', bump: ['hearts', 'passive:voltaic_storm'], fighter: 'pain', labelColor: C.sour, label: () => 'BACKLASH −1♥' },
  viper_strike: { color: C.combo, orb: 'spark', from: 'passive:coiled_ambush', to: 'foe', bump: ['passive:coiled_ambush'], fighter: 'ecstatic', enemy: 'criticalHit', label: e => e.text ?? `FANG ${n(e)}!` },
  viper_overextend: { color: C.sour, orb: 'dark', from: 'foe', to: 'hearts', bump: ['hearts', 'passive:coiled_ambush'], fighter: 'pain', labelColor: C.sour, label: () => 'OVEREXTENDED −1♥' },
  beat_hit: { color: C.time, aura: true, bump: ['passive:four_four_pocket'], fighter: 'ecstatic', label: e => e.text ?? `HARMONY ${n(e)}` },
  beat_miss: { color: C.sour, bump: ['passive:four_four_pocket'], labelColor: C.sour, label: e => (e.text ?? 'OFF-BEAT').toUpperCase() },
  monkey_crown: { color: C.coin, board: 'burst', orb: 'spark', from: 'passive:third_card_crown', to: 'foe', bump: ['passive:third_card_crown'], fighter: 'ecstatic', enemy: 'criticalHit', labelColor: C.coinText, label: e => (e.text ?? '3× CROWN!').toUpperCase() },
};
