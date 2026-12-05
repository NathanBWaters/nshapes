/**
 * Adventure's numbers for the 28 weapons it shares with Free Play
 * (utils/gameDefinitions.ts SHARED_WEAPONS), and each weapon's sharp role job.
 *
 * Design principles:
 *  1. Role purity: pure utility, survival, board, hint, and economy weapons
 *     amplify their real utility instead of bolting on homogenizing raw DPS riders.
 *  2. Crisp differentiation: every overlapping cluster (2 Hints, 4 Graces,
 *     2 Economy, 5 Links, 3 Echoes, 3 Time) has a non-overlapping one-sentence job.
 *  3. Clean integer whole stats: every `WHOLE_STATS` field uses explicit Lv 1–5
 *     integer breakpoints (`byLevel`), with zero fight-start fractional coin flips.
 *  4. Every chance stays at or below `EFFECT_CAPS` at Lv 5 + T4 + max growth.
 */
import type { Rule, RuleSource, Trigger } from '../rules/types';
import type { LevelBreakpoints, WeaponStatDef } from '../types';
import { WEAPON_CADENCE } from './weapons/schema';

type V = Record<string, number>;

export interface AdventureTuning {
  /** Level-1 numbers. `bridgeChance` is the trigger chance of a reacting weapon. */
  effects?: Record<string, number>;
  /** Gain per level, by the same keys */
  perLevel?: Record<string, number>;
  /** Explicit Lv 1–5 breakpoints (used for clean integer `WHOLE_STATS` progression) */
  byLevel?: Record<string, LevelBreakpoints>;
  /** Stat keys on `effects`/`bridgeChance` that the Workshop does not tune (levels only) */
  untunable?: readonly string[];
  /** Numbers that only the rider reads */
  extra?: Record<string, WeaponStatDef>;
  /** What else the weapon does in Adventure, from its current numbers */
  rider?: (v: V) => RuleSource;
}

const strike = (trigger: Trigger, amount: number, callout?: string): Rule => ({
  trigger,
  effects: [{ do: 'damage', amount }],
  ...(callout ? { callout } : {}),
});
const dmg = (label: string, base: number, perLevel: number): WeaponStatDef => ({ label, unit: 'dmg', base, perLevel });

/** Re-exported from `weapons/schema.ts` WEAPON_CADENCE so callers keep stable imports. */
export const SEEKER_DAMAGE_PER_HINT = WEAPON_CADENCE.SEEKER_DAMAGE_PER_HINT;
export const LIFE_LINK_PULSE_EVERY = WEAPON_CADENCE.LIFE_LINK_PULSE_EVERY;

export const ADVENTURE_TUNING: Record<string, AdventureTuning> = {
  // ── Damage ────────────────────────────────────────────────────────────────
  'blast-powder': {
    effects: { explosionChance: 20, explosionDamage: 2 },
    perLevel: { explosionChance: 5, explosionDamage: 1 },
    byLevel: { explosionChance: [20, 25, 25, 30, 35] },
  },
  'flint-spark': {
    effects: { fireSpreadChance: 15, burnDamage: 1 },
    perLevel: { fireSpreadChance: 5, burnDamage: 0.5 },
    byLevel: { fireSpreadChance: [15, 15, 20, 20, 25] },
    extra: {
      scorch: { label: 'Board-Slot Power per fire', unit: 'dmg', base: 1, perLevel: 0.5, byLevel: [1, 1, 2, 2, 3], tunable: false },
    },
    rider: v => ({
      rules: [
        {
          trigger: { on: 'weapon', kind: 'fire' },
          effects: [{ do: 'empowerSlots', amount: v.scorch, target: 'matched' }],
          callout: 'Scorched!',
        },
      ],
    }),
  },
  'prismatic-ray': {
    effects: { laserChance: 15, laserDamage: 3 },
    perLevel: { laserChance: 5, laserDamage: 1.5 },
    byLevel: { laserChance: [15, 15, 20, 20, 20], laserDamage: [3, 4, 6, 7, 9] },
  },
  'chaos-shard': {
    effects: { ricochetChance: 20, ricochetChainChance: 20, ricochetDamage: 1 },
    perLevel: { ricochetChance: 5, ricochetChainChance: 5, ricochetDamage: 0.7 },
  },
  // Reliable single echo (Echo Sets fire all on-match weapon & evolution rules identically to manual Sets)
  'echo-stone': {
    effects: { echoChance: 15 },
    perLevel: { echoChance: 5 },
    byLevel: { echoChance: [15, 15, 20, 20, 25] },
    extra: { strike: dmg('Echo damage', 6, 3) },
    rider: v => ({ rules: [strike({ on: 'weapon', kind: 'echo' }, v.strike)] }),
  },
  // Active Weaver: high link rate, links persist across waves at Lv 3+
  connector: {
    effects: { connectionChance: 25 },
    perLevel: { connectionChance: 5 },
    extra: {
      persist: { label: 'Keep links between waves (Lv 3+)', unit: 'count', base: 0, perLevel: 0.25, byLevel: [0, 0, 1, 1, 1], tunable: false },
    },
    rider: v => (v.persist > 0 ? { modifiers: { keepLinks: 1 } } : {}),
  },
  // Opening Web: starts every wave with 2..6 pre-wired links (clean integers)
  'web-weaver': {
    effects: { startingConnections: 2 },
    perLevel: { startingConnections: 1 },
    byLevel: { startingConnections: [2, 3, 4, 5, 6] },
  },

  // ── Board ─────────────────────────────────────────────────────────────────
  'growth-seed': {
    effects: { boardGrowthChance: 15 },
    perLevel: { boardGrowthChance: 2.5 },
    byLevel: { boardGrowthChance: [15, 15, 20, 20, 25] },
    rider: () => ({ rules: [{ trigger: { on: 'weapon', kind: 'growth' }, effects: [{ do: 'empowerBoard', amount: 2 }], callout: 'Bloom!' }] }),
  },
  // Pure board expansion: clean integer +3..+7 starting field size
  'field-stone': {
    effects: { fieldSize: 3 },
    perLevel: { fieldSize: 1 },
    byLevel: { fieldSize: [3, 4, 5, 6, 7] },
  },

  // ── Hearts & Overshields (Survival) ───────────────────────────────────────
  // Pure survival: clean 5% heal steps; at full hearts grants +1 persistent Overshield (blocks any 1 heart loss)
  'mending-charm': {
    effects: { healingChance: 15 },
    perLevel: { healingChance: 5 },
    byLevel: { healingChance: [15, 20, 20, 25, 30] },
    rider: () => ({
      rules: [
        {
          trigger: { on: 'weapon', kind: 'heal' },
          when: [{ kind: 'heartsFull' }],
          effects: [{ do: 'shield', amount: 1 }],
          callout: 'Shield!',
        },
      ],
    }),
  },
  // Pure HP tank: clean integer +1..+3 max hearts + 10%..20% chance per Set to heal 1 heart (no DPS rider)
  'life-vessel': {
    effects: { maxHealth: 1, health: 1, healingChance: 10 },
    perLevel: { maxHealth: 0.5, health: 0.5, healingChance: 2.5 },
    byLevel: { maxHealth: [1, 1, 2, 2, 3], health: [1, 1, 2, 2, 3], healingChance: [10, 10, 15, 15, 20] },
  },
  'soul-harvest': {
    effects: { ricochetChance: 15, ricochetDamage: 1, bridgeChance: 15 },
    perLevel: { ricochetChance: 5, ricochetDamage: 0.5, bridgeChance: 5 },
    extra: { strike: dmg('Soul heal damage', 5, 2) },
    rider: v => ({ rules: [strike({ on: 'healed' }, v.strike, 'Soul Harvest!')] }),
  },
  // Full-heart blast forward + heart-loss blast back (clean integer hearts [1,1,2,2,3], 35% hurt retaliation)
  'life-link': {
    effects: { maxHealth: 1, health: 1, bridgeChance: 35 },
    perLevel: { maxHealth: 0.5, health: 0.5, bridgeChance: 5 },
    byLevel: { maxHealth: [1, 1, 2, 2, 3], health: [1, 1, 2, 2, 3] },
    untunable: ['maxHealth'],
    extra: { strike: dmg('Full-heart blast damage', 10, 4) },
    rider: v => ({
      rules: [
        { trigger: { on: 'waveStart' }, effects: [{ do: 'shield', amount: 1, scope: 'wave' }], callout: 'Life Ward!' },
        {
          trigger: { on: 'everyNthSet', n: LIFE_LINK_PULSE_EVERY },
          when: [{ kind: 'heartsFull' }],
          effects: [{ do: 'damage', amount: v.strike }, { do: 'explode', area: { shape: 'random', count: 2 } }],
          callout: 'Life Pulse!',
        },
      ],
    }),
  },

  // ── Graces (Survival) ─────────────────────────────────────────────────────
  // Grace Hoarder: clean +2..+5 starting Graces + +2..+6 Set damage per Grace held (spend to survive, or hoard for power!)
  'second-chance': {
    effects: { graces: 2 },
    perLevel: { graces: 1 },
    byLevel: { graces: [2, 3, 3, 4, 5] },
    extra: { perGrace: dmg('Set damage per Grace held', 2, 1) },
    rider: v => ({ modifiers: { graceHeldDamage: v.perGrace } }),
  },
  // Grace Generator: 10%..20% base Grace chance (grows +10% per 3 all-different-color Sets in a row, up to +40%) + 1 Grace each wave
  'fortune-token': {
    effects: { graceGainChance: 10 },
    perLevel: { graceGainChance: 2.5 },
    byLevel: { graceGainChance: [10, 10, 15, 15, 20] },
    rider: () => ({
      rules: [{ trigger: { on: 'waveStart' }, effects: [{ do: 'grace', amount: 1 }], callout: 'Lucky Wave!' }],
    }),
  },
  // Blast-to-Grace Bridge: blasts generate Graces; spent Graces trigger a 2×2 blast
  'chaos-conduit': {
    effects: { explosionChance: 10, bridgeChance: 30 },
    perLevel: { explosionChance: 5, bridgeChance: 5 },
    rider: () => ({
      rules: [{ trigger: { on: 'graceUsed' }, effects: [{ do: 'explode', area: { shape: 'block', cols: 2, rows: 2 } }], callout: 'Chaos Blast!' }],
    }),
  },
  // Defensive Retaliator: clean integer graces [1,1,2,2,3], proactive row laser every 3rd Set while holding Grace, 50%→90% laser retaliation on Grace save
  'grace-conduit': {
    effects: { graces: 1, laserDamage: 2, bridgeChance: 50 },
    perLevel: { graces: 0.5, laserDamage: 1, bridgeChance: 10 },
    byLevel: { graces: [1, 1, 2, 2, 3] },
    untunable: ['graces', 'bridgeChance'],
    rider: () => ({
      rules: [
        {
          trigger: { on: 'everyNthSet', n: 3 },
          when: [{ kind: 'holdingAtLeast', resource: 'graces', n: 1 }],
          effects: [{ do: 'laser', area: { shape: 'row', at: 'matched' } }],
          callout: 'Grace Beam!',
        },
      ],
    }),
  },

  // ── Hints (Insight) ───────────────────────────────────────────────────────
  // Hint Hoarder: generates hints + +3→+5 dmg per unspent hint held (growth rewards unhinted hoarding!)
  'seeker-lens': {
    effects: { hintGainChance: 15 },
    perLevel: { hintGainChance: 5 },
    extra: { perHint: dmg('Set damage per unspent hint', SEEKER_DAMAGE_PER_HINT, 0.5) },
    rider: v => ({ modifiers: { hintHeldDamage: v.perHint } }),
  },
  // Active Hint Bank: +2..+5 filled hint slots; using a hint freezes the clock for 2s→4s (zero raw DPS)
  'crystal-orb': {
    effects: { maxHints: 2, hints: 2 },
    perLevel: { maxHints: 1, hints: 1 },
    byLevel: { maxHints: [2, 3, 3, 4, 5], hints: [2, 3, 3, 4, 5] },
    extra: {
      freeze: { label: 'Clock freeze on hint', unit: 's', base: 2, perLevel: 0.5 },
    },
    rider: v => ({
      rules: [{ trigger: { on: 'hintUsed' }, effects: [{ do: 'freeze', ms: Math.round(v.freeze * 1000) }], callout: 'Time Stop!' }],
    }),
  },

  // ── Economy (Insight) ─────────────────────────────────────────────────────
  // Coin economy: 20%→40% coin procs + +20%→+40% all coins + Gold Card every 3rd Set (zero raw DPS)
  'fortunes-favor': {
    effects: { coinGainChance: 20 },
    perLevel: { coinGainChance: 5 },
    extra: { coinBonus: { label: 'All coin gains', unit: '%', base: 20, perLevel: 5 } },
    rider: v => ({
      modifiers: { coinPercent: v.coinBonus },
      rules: [{ trigger: { on: 'everyNthSet', n: 3 }, effects: [{ do: 'convert', to: 'gold', count: 1 }], callout: 'Windfall!' }],
    }),
  },
  // Gold Cards -> Coins & Hints bridge: wave + 4th-Set Gold card, extra bonus-card coins, coins grant hints (zero raw DPS)
  'fortunes-blessing': {
    effects: { bridgeChance: 40 },
    perLevel: { bridgeChance: 5 },
    extra: {
      extraCoins: { label: 'Extra coins per bonus card', unit: 'count', base: 3, perLevel: 1, byLevel: [3, 4, 5, 6, 7], whole: true, tunable: false },
    },
    rider: v => ({
      rules: [
        { trigger: { on: 'waveStart' }, effects: [{ do: 'convert', to: 'gold', count: 1 }], callout: 'Gilded!' },
        { trigger: { on: 'everyNthSet', n: 4 }, effects: [{ do: 'convert', to: 'gold', count: 1 }], callout: 'Gilded!' },
        { trigger: { on: 'bonusCardMatched' }, effects: [{ do: 'coins', amount: v.extraCoins }], callout: 'Gilded!' },
      ],
    }),
  },

  // ── Time (Tempo) ──────────────────────────────────────────────────────────
  // Flat starting clock + standing clock slow (tempered for exponential fight scaling)
  'chrono-shard': {
    effects: { startingTime: 8 },
    perLevel: { startingTime: 4 },
    extra: { slow: { label: 'Clock slow', unit: '%', base: 5, perLevel: 2.5, byLevel: [5, 10, 10, 15, 15] } },
    rider: v => ({ modifiers: { clockSlowPct: v.slow } }),
  },
  // Mid-fight clock refills (clean 15% base)
  'time-drop': {
    effects: { timeGainChance: 15, timeGainAmount: 4 },
    perLevel: { timeGainChance: 5, timeGainAmount: 0.75 },
    byLevel: { timeGainChance: [15, 15, 20, 20, 25] },
  },
  // Time-to-echo bridge (clean 15% / 30% base)
  'temporal-rift': {
    effects: { timeGainChance: 15, timeGainAmount: 4, bridgeChance: 30 },
    perLevel: { timeGainChance: 5, timeGainAmount: 0.5, bridgeChance: 5 },
    byLevel: { timeGainChance: [15, 15, 20, 20, 25] },
  },

  // ── Echoes & Links (Chains) ───────────────────────────────────────────────
  // Double-echo cascade
  'chain-reaction': {
    effects: { echoChance: 10, chainReactionChance: 30 },
    perLevel: { echoChance: 5, chainReactionChance: 5 },
    extra: { strike: dmg('Echo damage', 5, 2) },
    rider: v => ({ rules: [strike({ on: 'weapon', kind: 'echo' }, v.strike)] }),
  },
  // Echo-to-fire bridge
  'cascade-core': {
    effects: { echoChance: 15, burnDamage: 3, bridgeChance: 50 },
    perLevel: { echoChance: 5, burnDamage: 1, bridgeChance: 5 },
    byLevel: { echoChance: [15, 15, 20, 20, 25], bridgeChance: [50, 50, 55, 55, 60] },
  },
  // Branching Mesh: links fork into chains of 3 and surge on break
  'neural-network': {
    effects: { connectionChance: 15, bonusConnectionChance: 30 },
    perLevel: { connectionChance: 5, bonusConnectionChance: 10 },
    byLevel: { bonusConnectionChance: [30, 40, 45, 55, 65] },
    extra: { strike: dmg('Link surge damage', 4, 2) },
    rider: v => ({ rules: [strike({ on: 'linkDestroyed' }, v.strike)] }),
  },
  // Link-to-Time bridge: clean integer starting links [1,2,2,3,4], +1s→+2s per linked card destroyed
  'echo-chamber': {
    effects: { startingConnections: 1, echoTimeBonusPerLink: 1 },
    perLevel: { startingConnections: 0.75, echoTimeBonusPerLink: 0.25 },
    byLevel: { startingConnections: [1, 2, 2, 3, 4] },
    untunable: ['startingConnections'],
  },
};
