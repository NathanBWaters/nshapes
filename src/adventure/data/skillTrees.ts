/**
 * Skill trees, Clair Obscur style: every fighter has a web of nodes with its
 * own silhouette, grown from the fighter's two passives (data/fighters.ts).
 * A node can be bought once ANY node it links to is owned, or straight away
 * if it hangs off a passive root. Branches fork and rejoin, so most nodes can
 * be reached more than one way. Every node is a RuleSource: rules and
 * modifiers in the shared vocabulary (rules/types.ts).
 *
 * Design rules (keep these true when editing):
 *  - Each tree has its passives' themes as clusters (like Lune's elements):
 *    nodes of one flavour sit together. "Crossroads" nodes (`x-*`) sit where
 *    the two halves meet and use both passives. Capstones (`cap-*`) sit at the
 *    tips; one per fighter is sealed until World 4's star gate (SEALED_AT).
 *  - Costs are authored as WEIGHTS that follow the node's role, not its
 *    distance: 1 next to a root, 2-4 in the body, 5-6 for build-defining tips.
 *    The real star costs are those weights scaled so every fighter's full tree
 *    costs exactly TREE_BUDGET (see the star budget below).
 *  - `text` is exact and short (≤ 90 chars) and true in ANY buying order:
 *    passive tuning nodes say "+1 more", never "was X".
 *  - No bare "+1 heart" nodes.
 *  - Ids are `<fighter slug>-<key>`. Keys `0-n`/`1-n` are the old two-branch
 *    ids, kept so saves keep what they own; never rename a key.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import { migrateSkillNodeId, normalizeFighterName } from '@/utils/fighterMigration';
import type { PassiveId, SkillNode, TreePos } from '../types';
import type { Area, Condition, Effect, Modifiers, Rule, SlotPowerTarget, Trigger } from '../rules/types';
import { FIGHTERS } from './fighters';
import { LEVELS } from './levels';
import { getBiome } from './biomes';

// ─── Star budget ────────────────────────────────────────────────────────────
//
// Stars are earned once (3 per level) and EVERY fighter may spend all of them:
// each fighter's tree has its own pool of "stars earned" (progress.ts
// availableStars). A full tree costs the whole campaign minus a little slack,
// so maxing a fighter takes (almost) every star, and you can grow every fighter
// at once without refunding one to fund another.
//
// The budget is derived from the level list. Adding levels (or elite
// branches) adds 3 stars each and every tree's node costs scale up with it,
// keeping "a full tree ≈ a full campaign". If you'd rather new levels give
// headroom instead, raise TREE_SLACK. __tests__/adventureProgressionSystems
// checks every tree sums to TREE_BUDGET and fits inside CAMPAIGN_STARS.

/** Every star the campaign can award: 3 per level, elite branches included (168 with 56 levels). */
export const CAMPAIGN_STARS = LEVELS.length * 3;
/** Stars a fully bought tree leaves unspent, so the last few stars aren't required to finish a tree. */
export const TREE_SLACK = 8;
/** What one fighter's whole tree costs (160 with 168 campaign stars). */
export const TREE_BUDGET = CAMPAIGN_STARS - TREE_SLACK;
/**
 * Active Star Capacity ([GP-13]): each fighter may equip at most 65% of their
 * tree's total star cost at once (free respecs let you swap builds anytime).
 */
export const ACTIVE_TREE_CAP_RATIO = 0.65;
export const ACTIVE_TREE_CAP = Math.round(TREE_BUDGET * ACTIVE_TREE_CAP_RATIO);

/** Stars a player must have earned before a sealed capstone opens (World 4's gate). */
export const SEALED_AT = getBiome('peaks').starGate;

/**
 * Scale authored weights to whole star costs that sum to exactly `budget`
 * (largest remainder; every node costs at least 1).
 */
export const scaleCosts = (weights: readonly number[], budget: number = TREE_BUDGET): number[] => {
  const total = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map(w => (w / total) * budget);
  const costs = raw.map(r => Math.max(1, Math.floor(r)));
  let left = budget - costs.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) costs[order[k][1]] += 1;
  return costs;
};

const SLUG: Record<CharacterName, string> = {
  'Orange Tabby': 'tabby',
  'Sly Fox': 'fox',
  Panda: 'panda',
  'Emperor Penguin': 'penguin',
  Corgi: 'corgi',
  Axolotl: 'axolotl',
};

// ─── Tiny authoring helpers ─────────────────────────────────────────────────

type Body = { rules?: Rule[]; modifiers?: Modifiers };
type Spot = [col: number, row: number];
/** name, icon, text, body, cost weight (scaled to stars by scaleCosts), where it sits, and whether it is sealed until SEALED_AT stars */
type Row = [name: string, icon: IconName, text: string, body: Body, cost: number, at: Spot, sealed?: 'sealed'];

interface TreeSpec {
  /** Where the fighter's first and second passive sit */
  roots: [Spot, Spot];
  nodes: Record<string, Row>;
  /** Paths through the tree; consecutive keys are linked. `P1`/`P2` are the passives. */
  paths: string[][];
  /** Mutually exclusive capstone choice pairs (`[keyA, keyB]`) for build identity ([GP-13]). */
  exclusivePairs?: readonly (readonly [string, string])[];
}

const on = (trigger: Trigger, effects: Effect[], when?: Condition[], callout?: string): Rule => ({
  trigger,
  effects,
  ...(when ? { when } : {}),
  ...(callout ? { callout } : {}),
});
const rule = (...args: Parameters<typeof on>): Body => ({ rules: [on(...args)] });
const tune = (key: string, delta: number): Body => ({ modifiers: { passiveTuning: { [key]: delta } } });

const T = {
  set: { on: 'set' } as Trigger,
  manualSet: { on: 'manualSet' } as Trigger,
  echoSet: { on: 'echoSet' } as Trigger,
  firstSetOfWave: { on: 'firstSetOfWave' } as Trigger,
  rainbow: { on: 'rainbow' } as Trigger,
  mistake: { on: 'mistake' } as Trigger,
  healed: { on: 'healed' } as Trigger,
  overheal: { on: 'overheal' } as Trigger,
  hurt: { on: 'hurt' } as Trigger,
  shieldBlocked: { on: 'shieldBlocked' } as Trigger,
  fightStart: { on: 'fightStart' } as Trigger,
  waveStart: { on: 'waveStart' } as Trigger,
  evolutionStart: { on: 'evolutionStart' } as Trigger,
  bonusCard: { on: 'bonusCardMatched' } as Trigger,
  markedMatched: { on: 'markedMatched' } as Trigger,
  hintUsed: { on: 'hintUsed' } as Trigger,
  graceUsed: { on: 'graceUsed' } as Trigger,
  graceGained: { on: 'graceGained' } as Trigger,
  grudgeRelease: { on: 'grudgeRelease' } as Trigger,
  parry: { on: 'parry' } as Trigger,
  perfectParry: { on: 'parry', perfect: true } as Trigger,
  parrySkipped: { on: 'parrySkipped' } as Trigger,
  nth: (n: number): Trigger => ({ on: 'everyNthSet', n }),
  within: (count: number, withinMs: number): Trigger => ({ on: 'setsWithin', count, withinMs }),
  idle: (ms: number): Trigger => ({ on: 'idle', ms }),
  weapon: (kind: Extract<Trigger, { on: 'weapon' }>['kind']): Trigger => ({ on: 'weapon', kind }),
};

const C = {
  chance: (pct: number): Condition => ({ kind: 'chance', pct }),
  heartsAtMost: (n: number): Condition => ({ kind: 'heartsAtMost', n }),
  heartsAbove: (n: number): Condition => ({ kind: 'heartsAbove', n }),
  missingHearts: (n: number): Condition => ({ kind: 'missingHeartsAtLeast', n }),
  heartsFull: { kind: 'heartsFull' } as Condition,
  hasShield: { kind: 'hasShield' } as Condition,
  fullHpAndShield: { kind: 'fullHpAndShield' } as Condition,
  combo: (n: number): Condition => ({ kind: 'comboAtLeast', n }),
  rainbowSet: { kind: 'rainbowSet' } as Condition,
  shadingActive: { kind: 'shadingActive' } as Condition,
  boltSet: { kind: 'traitMatch', match: { shape: 'squiggle' } } as Condition,
  evolutionActive: { kind: 'evolutionActive' } as Condition,
  board: (n: number): Condition => ({ kind: 'boardAtLeast', n }),
  /** A Patience Set (unified 5s real-time window, shortened by Emperor Penguin skills) */
  patient: { kind: 'patient' } as Condition,
  /** Caps mistake-setup nodes to at most once between valid Sets ([GP-06]) */
  firstMistakeSinceSet: { kind: 'firstMistakeSinceSet' } as Condition,
  /** True while the clock & foe are frozen (Deep Freeze / Aurora / Icicle) */
  frozen: { kind: 'frozen' } as Condition,
  /** True while the foe is Staggered from a Parry */
  staggered: { kind: 'foeStaggered' } as Condition,
  /** Restricts rule to manual player Sets (ignores Echo Sets) */
  manualOnly: { kind: 'manualSetOnly' } as Condition,
  /** Matched quickly after the prior Set */
  fastSet: (ms: number): Condition => ({ kind: 'timeSinceLastSetAtMost', ms }),
  /** Currently holding at least `n` graces */
  holdingGraces: (n: number): Condition => ({ kind: 'holdingAtLeast', resource: 'graces', n }),
};

const A = {
  block: (cols: number, rows: number): Area => ({ shape: 'block', cols, rows }),
  row: { shape: 'row' } as Area,
  column: { shape: 'column' } as Area,
  random: (count: number): Area => ({ shape: 'random', count }),
};

const E = {
  damage: (amount: number): Effect => ({ do: 'damage', amount }),
  explode: (area: Area): Effect => ({ do: 'explode', area }),
  laser: (area: Area): Effect => ({ do: 'laser', area }),
  ignite: (count: number): Effect => ({ do: 'ignite', count }),
  heal: (amount: number): Effect => ({ do: 'heal', amount }),
  emptyHeart: (amount: number, fill = false, maxPerFight?: number): Effect => ({
    do: 'emptyHeart',
    amount,
    fill,
    ...(maxPerFight !== undefined ? { maxPerFight } : {}),
  }),
  coins: (amount: number): Effect => ({ do: 'coins', amount }),
  time: (seconds: number): Effect => ({ do: 'time', seconds }),
  hint: (amount: number): Effect => ({ do: 'hint', amount }),
  grace: (amount: number): Effect => ({ do: 'grace', amount }),
  growBoard: (count: number): Effect => ({ do: 'growBoard', count }),
  empower: (amount: number): Effect => ({ do: 'empowerBoard', amount }),
  empowerSlots: (amount: number, target: SlotPowerTarget): Effect => ({ do: 'empowerSlots', amount, target }),
  mark: (count: number): Effect => ({ do: 'markCard', count }),
  link: (count: number): Effect => ({ do: 'link', count }),
  makeSticky: (count: number, opts?: { alsoMark?: boolean; bounty?: number }): Effect => ({
    do: 'makeSticky',
    target: 'random',
    count,
    ...(opts ?? {}),
  }),
  convert: (to: 'power' | 'gold' | 'holo', count: number): Effect => ({ do: 'convert', to, count }),
  shield: (amount: number, scope?: 'fight' | 'wave'): Effect => ({ do: 'shield', amount, ...(scope ? { scope } : {}) }),
  cleanse: { do: 'cleanse' } as Effect,
  simplify: (ms: number): Effect => ({ do: 'simplify', ms }),
  freeze: (ms: number): Effect => ({ do: 'freeze', ms }),
  extend: (ms: number): Effect => ({ do: 'extendEvolutions', ms }),
  combo: (amount: number): Effect => ({ do: 'comboStep', amount }),
  times: (times: number): Effect => ({ do: 'nextSetMultiplier', times }),
  doubleNext: { do: 'doubleNext' } as Effect,
  ricochet: (count: number): Effect => ({ do: 'ricochet', count }),
  redeal: { do: 'redeal' } as Effect,
  autoSet: { do: 'autoSet' } as Effect,
};

// ─── The trees ──────────────────────────────────────────────────────────────

const TREES: Record<CharacterName, TreeSpec> = {
  // Orange Tabby: a cat's paw print. The main pad holds both passives (Nine
  // Lives left, Scrappy right) with crossroads in the middle; four toes are
  // clusters: heal-into-blast (outer left), heal-into-power (inner left),
  // rage (inner right), 1-heart wrecking ball (outer right). The sealed claw
  // tip joins the two inner toes; the heel is the healer's capstone.
  'Orange Tabby': {
    roots: [[2, 6], [4, 6]],
    nodes: {
      '0-2': ['Warm Lap', 'lorc/shining-heart', 'The first Set of each wave heals 1 heart and deals +6 damage.', rule(T.firstSetOfWave, [E.heal(1), E.damage(6)]), 1, [2, 5]],
      '0-1': ['Purr Punch', 'lorc/fist', 'Every heal also deals 10 damage to the foe.', rule(T.healed, [E.damage(10)]), 1, [1, 6]],
      '0-3': ['Spare Life', 'lorc/cat', 'Nine Lives works 1 more time per fight.', tune('nineLives.charges', 1), 2, [2, 7]],
      '1-2': ['Lick Wounds', 'lorc/heart-inside', 'Every 3rd Set heals 1 heart.', rule(T.nth(3), [E.heal(1)]), 2, [1, 7]],
      '0-7': [
        'Cat Reflexes',
        'lorc/heart-bottle',
        'Parries grant 1 Shield & +1 Max ♥ (1×/fight); overheal adds +1 empty Max ♥ (1×).',
        {
          rules: [
            on(T.parry, [E.shield(1), E.emptyHeart(1, true, 1)], undefined, 'Cat Reflexes!'),
            { trigger: T.overheal, effects: [E.emptyHeart(1, false, 1)], maxPerFight: 1, callout: 'Nine Hearts!' },
          ],
        },
        3,
        [2, 8],
      ],
      '0-5': ['Catnip', 'lorc/clover', 'Every explosion has a 25% chance to heal 1 heart.', rule(T.weapon('explosion'), [E.heal(1)], [C.chance(25)]), 2, [0, 4]],
      '0-9': ['Sunbeam', 'lorc/shining-heart', 'Every heal adds +3 Card Power to board and grants 1 Shield.', rule(T.healed, [E.empower(3), E.shield(1)], undefined, 'Sunbeam!'), 4, [0, 3]],
      '1-5': ['Rebound', 'lorc/bright-explosion', 'Every heal explodes 2 random cards.', rule(T.healed, [E.explode(A.random(2))]), 3, [2, 2]],
      '1-6': ['Second Helping', 'lorc/crossed-swords', 'Every heal: 75% chance to hit +10 and charge ×1.35 next Set.', rule(T.healed, [E.times(1.35), E.damage(10)], [C.chance(75)]), 3, [2, 1]],
      '1-3': ['Hot-Blooded', 'lorc/campfire', 'First mistake between Sets sets 2 cards on fire.', rule(T.mistake, [E.ignite(2)], [C.firstMistakeSinceSet]), 2, [3, 5]],
      'x-1': [
        'Ninth Life Scrap',
        'lorc/chained-heart',
        'Nine Lives +1 charge; Scrappy deals +2 base and +1/missing heart.',
        { modifiers: { passiveTuning: { 'nineLives.charges': 1, 'scrappy.base': 2, 'scrappy.perHeart': 1 } } },
        4,
        [3, 6],
      ],
      '0-6': ['Last Breath', 'lorc/snowflake-1', 'Taking a hit while missing 2+ hearts freezes clock & foe 3s.', rule(T.hurt, [E.freeze(3000)], [C.missingHearts(2)], 'Last Breath!'), 3, [3, 7]],
      'x-2': ['Shake It Off', 'lorc/broken-heart-zone', 'Losing a heart has a 25% chance to heal it right back.', rule(T.hurt, [E.heal(1)], [C.chance(25)], 'Shake it off!'), 3, [3, 8]],
      'cap-2': ['Purrfect Storm', 'lorc/comet-spark', 'Every heal makes your next weapon trigger fire twice.', rule(T.healed, [E.doubleNext], undefined, 'Purrfect!'), 5, [3, 9]],
      '1-1': ['Scuffle', 'lorc/claw-slashes', 'Losing a heart deals 10 damage; every 3rd Set scratches for 8.', { rules: [on(T.hurt, [E.damage(10)]), on(T.nth(3), [E.damage(8)], undefined, 'Scuffle!')] }, 1, [5, 6]],
      '0-4': ['Hiss', 'lorc/bright-explosion', 'Losing a heart explodes 3 cards; every 4th Set explodes 2.', { rules: [on(T.hurt, [E.explode(A.random(3))], undefined, 'Hiss!'), on(T.nth(4), [E.explode(A.random(2))], undefined, 'Hiss!')] }, 2, [4, 5]],
      '1-4': ['Street Smarts', 'lorc/fist', 'Scrappy deals +4 more base damage and +1 more per missing heart.', { modifiers: { passiveTuning: { 'scrappy.base': 4, 'scrappy.perHeart': 1 } } }, 2, [4, 7]],
      '1-9': [
        'Cornered',
        'lorc/broken-heart',
        'Missing 1+ heart: +8 & ×1.2; at full hearts: +5 & ×1.15 per Set.',
        {
          modifiers: {
            conditionalDamage: [
              { when: [C.missingHearts(1)], amount: 8 },
              { when: [C.heartsFull], amount: 5 },
            ],
            conditionalMultiplier: [
              { when: [C.missingHearts(1)], multiplier: 1.2 },
              { when: [C.heartsFull], multiplier: 1.15 },
            ],
          },
        },
        4,
        [5, 7],
      ],
      '1-7': [
        'Territory Mark',
        'lorc/wolverine-claws',
        'Every 2nd Set Marks 1 card. Matching a Mark adds +1 Board Slot Power & +8 dmg.',
        {
          rules: [
            on(T.nth(2), [E.mark(1)], undefined, 'Marked!'),
            on(T.markedMatched, [E.empowerSlots(1, 'matched_one'), E.damage(8)], undefined, 'Territory!'),
          ],
        },
        3,
        [4, 8],
      ],
      '1-8': [
        'Blood Rage',
        'lorc/wolverine-claws',
        'Hurt: +14 & +1 Board Slot Power to a row. Every 3rd Set: +10 & +1 Slot Power.',
        {
          rules: [
            on(T.hurt, [E.damage(14), E.empowerSlots(1, 'matched_row')], undefined, 'Blood Rage!'),
            on(T.nth(3), [E.damage(10), E.empowerSlots(1, 'matched')], undefined, 'Feral!'),
          ],
        },
        4,
        [4, 2],
      ],
      '0-10': [
        'Ninth Life Fury',
        'lorc/skull-crack',
        'Hurt: +14 & ×1.5 next Set; every 4th Set: +10 & ×1.35 next Set.',
        {
          rules: [
            on(T.hurt, [E.times(1.5), E.damage(14)], undefined, 'Fury ×1.5!'),
            on(T.nth(4), [E.times(1.35), E.damage(10)], undefined, 'Fury ×1.35!'),
          ],
        },
        5,
        [4, 1],
      ],
      '0-8': [
        'Kamikaze Kitty',
        'lorc/bright-explosion',
        'Missing 1+ heart: every Set blasts 2×2 (full HP: every 5th Set).',
        {
          rules: [
            on(T.set, [E.explode(A.block(2, 2))], [C.missingHearts(1)], 'Kamikaze!'),
            on(T.nth(5), [E.explode(A.block(2, 2))], [C.heartsFull], 'Pounce!'),
          ],
        },
        4,
        [6, 4],
      ],
      '1-10': [
        'Feral Frenzy',
        'lorc/lightning-helix',
        'Missing 1+ heart: every Set doubles trigger (full HP: every 4th).',
        {
          rules: [
            on(T.set, [E.doubleNext], [C.missingHearts(1)], 'Frenzy!'),
            on(T.nth(4), [E.doubleNext], [C.heartsFull], 'Frenzy!'),
          ],
        },
        5,
        [6, 3],
      ],
      'cap-1': [
        'Nine Claws',
        'lorc/time-bomb',
        'Hurt while down 2+ hearts: blast 3×3. Every 5th Set: 2×2 & +10.',
        {
          rules: [
            on(T.hurt, [E.explode(A.block(3, 3))], [C.missingHearts(2)], 'Nine Claws!'),
            on(T.nth(5), [E.explode(A.block(2, 2)), E.damage(10)], undefined, 'Nine Claws!'),
          ],
        },
        6,
        [3, 0],
        'sealed',
      ],
    },
    paths: [
      ['P1', '0-2', '1-3', '0-4', 'P2'],
      ['P1', '0-1', '1-2', '0-3', 'P1'],
      ['0-3', '0-7', 'x-2', '1-7', '1-4', 'P2'],
      ['P2', '1-1', '1-9', '1-4', '0-6', '0-3'],
      ['1-3', 'x-1', '0-6', 'x-2', 'cap-2'],
      ['0-1', '0-5', '0-9'],
      ['0-2', '1-5', '1-6', 'cap-1', '0-10', '1-8', '0-4'],
      ['1-1', '0-8', '1-10'],
    ],
    exclusivePairs: [
      ['cap-1', 'cap-2'],
      ['0-9', '1-10'],
    ],
  },

  // Sly Fox: two zigzag lightning bolts (a forked tail) running down from
  // Combo (left: speed, coins, time) and Hot Streak (right: fire, echoes,
  // multipliers). Sparks fly off each bend, the bolts cross-link at two
  // crossroads and fuse into one tail tip.
  'Sly Fox': {
    roots: [[2, 0], [4, 0]],
    nodes: {
      '0-3': ['Sniff Out', 'lorc/light-bulb', 'Start each wave with +1 grace; going 5s without a Set gives a hint.', { rules: [on(T.waveStart, [E.grace(1)]), on(T.idle(5000), [E.hint(1)])] }, 1, [1, 0]],
      '0-1': ['Quick Paws', 'lorc/stopwatch', 'Combo window +1s; Sets at Combo 2+ deal +3 damage.', { modifiers: { passiveTuning: { 'combo.windowMs': 1000 }, conditionalDamage: [{ when: [C.combo(2)], amount: 3 }] } }, 1, [1, 1]],
      '0-2': ['Tailwind', 'lorc/hourglass', 'Every Set at Combo 2+ adds +1s to the clock (up to +15s/fight).', { rules: [{ trigger: T.set, when: [C.combo(2)], effects: [E.time(1)], maxPerFight: 15 }] }, 2, [2, 2]],
      '0-4': ['Long Tail', 'lorc/lightning-branches', 'Combo deals +1 more damage per step.', tune('combo.perStep', 1), 3, [1, 3]],
      '0-5': ['Coin Trick', 'lorc/crown-coin', 'Every Set at Combo 3+ drops a coin; every 8th Set heals 1 heart.', { rules: [on(T.set, [E.coins(1)], [C.combo(3)]), on(T.nth(8), [E.heal(1)])] }, 2, [0, 4]],
      '0-7': [
        'Volt Link',
        'lorc/lightning-branches',
        'All-Bolt Sets Link 2 cards & deal +6; fast Sets (<3.5s) Link 2 cards.',
        {
          rules: [
            on(T.set, [E.link(1), E.damage(6)], [C.boltSet], 'Volt Link!'),
            on(T.manualSet, [E.link(1)], [C.fastSet(3500)], 'Quick Link!'),
          ],
        },
        3,
        [2, 4],
      ],
      '0-9': [
        'Fox Trot',
        'lorc/stopwatch',
        '3 Sets in 6s: +2 Combo steps & +3s clock (up to +15s/fight).',
        {
          rules: [
            on(T.within(3, 6000), [E.combo(2)], undefined, 'Fox Trot!'),
            { trigger: T.within(3, 6000), effects: [E.time(3)], maxPerFight: 5 },
          ],
        },
        4,
        [1, 5],
      ],
      '0-6': ['Spark Step', 'lorc/campfire', 'Every fire has a 50% chance to add a Combo step.', rule(T.weapon('fire'), [E.combo(1)], [C.chance(50)]), 2, [0, 6]],
      '0-8': ['Chain Lightning', 'lorc/lightning-branches', 'At Combo 3+, Sets ricochet 1 card & +1s (up to +12s/fight).', { rules: [on(T.set, [E.ricochet(1)], [C.combo(3)], 'Zap!'), { trigger: T.set, when: [C.combo(3)], effects: [E.time(1)], maxPerFight: 12 }] }, 4, [2, 6]],
      '0-10': ['Foxfire', 'lorc/fireball', 'At Combo 4+, every Set ignites 1 card and deals +8 damage.', rule(T.set, [E.ignite(1), E.damage(8)], [C.combo(4)], 'Foxfire!'), 5, [1, 7]],
      '1-1': ['Warm Up', 'lorc/sword-clash', 'First Set of each wave adds 2 Combo steps, +8 dmg & 1 Shield.', rule(T.firstSetOfWave, [E.combo(2), E.shield(1), E.damage(8)]), 1, [5, 0]],
      '1-3': ['Prism Dash', 'lorc/rainbow-star', 'Rainbow Strikes add 1 Combo step and grant 1 grace.', rule(T.rainbow, [E.combo(1), E.grace(1)]), 1, [5, 1]],
      '1-2': ['Blaze', 'lorc/campfire', 'At Combo 4+, every Set ignites a card.', rule(T.set, [E.ignite(1)], [C.combo(4)]), 2, [4, 2]],
      '1-4': ['Scorcher', 'lorc/fireball', "Hot Streak +0.15× & +4 base dmg; Sets at Combo 2+ deal +5.", { modifiers: { passiveTuning: { 'hotStreak.multiplier': 0.15, 'hotStreak.damage': 4 }, conditionalDamage: [{ when: [C.combo(2)], amount: 5 }] } }, 3, [5, 3]],
      '1-6': ['Echo Step', 'lorc/echo-ripples', 'Echo Sets advance Speed Combo by +1 step.', rule(T.echoSet, [E.combo(1)], undefined, 'Echo Step!'), 2, [6, 4]],
      '1-5': ['Overdrive', 'lorc/lightning-helix', '3 Sets within 4s: your next weapon trigger fires twice.', rule(T.within(3, 4000), [E.doubleNext], undefined, 'Overdrive!'), 3, [4, 4]],
      '1-9': ['Afterburn', 'lorc/bright-explosion', 'Every explosion has a 50% chance to add a Combo step.', rule(T.weapon('explosion'), [E.combo(1)], [C.chance(50)]), 3, [5, 5]],
      '1-8': ['Flash Fire', 'lorc/fire-ring', 'At Combo 4+, Sets have a 50% chance to double your next trigger.', rule(T.set, [E.doubleNext], [C.combo(4), C.chance(50)]), 4, [6, 6]],
      '1-7': ['Showstopper', 'lorc/flat-star', 'Hot Streak gains +0.15× multiplier and +6 extra base damage.', { modifiers: { passiveTuning: { 'hotStreak.multiplier': 0.15, 'hotStreak.damage': 6 } } }, 4, [4, 6]],
      '1-10': ['Blaze of Glory', 'lorc/trophy', 'At Combo 4+, Sets have a 35% chance to hit +8 and charge ×1.3 next Set.', rule(T.set, [E.times(1.3), E.damage(8)], [C.combo(4), C.chance(35)], 'Glory!'), 5, [5, 7]],
      'x-1': [
        'Hot Pursuit',
        'lorc/comet-spark',
        'Every 2nd Set at Combo 2+ ignites 2 & +1.5s evos; Fires add +1s (max +10s).',
        {
          rules: [
            { trigger: T.set, when: [C.combo(2)], effects: [E.ignite(2), E.extend(1500)], everyNth: 2, callout: 'Hot Pursuit!' },
            { trigger: T.weapon('fire'), effects: [E.time(1)], maxPerFight: 10 },
          ],
        },
        3,
        [3, 3],
      ],
      'x-2': ['Double Time', 'lorc/cycle', 'Every Set has a 25% chance to add an extra Combo step.', rule(T.set, [E.combo(1)], [C.chance(25)]), 4, [3, 5]],
      'cap-1': ['Kitsune', 'caro-asercion/fox', 'At Combo 3+, Rainbows deal +8, ignite 2 cards, and charge ×1.2 next Set.', rule(T.rainbow, [E.times(1.2), E.ignite(2), E.damage(8)], [C.combo(3)], 'Kitsune!'), 5, [3, 8]],
      'cap-2': [
        'Nine-Tailed Storm',
        'lorc/chained-arrow-heads',
        'At Combo 3+, Sets fire 2 ricochets, Link 2 cards & add +1 Board Slot Power.',
        rule(T.set, [E.ricochet(2), E.link(1), E.empowerSlots(1, 'matched_one')], [C.combo(3)], 'Storm!'),
        6,
        [3, 9],
        'sealed',
      ],
    },
    paths: [
      ['P1', '0-3', '0-1', 'P1'],
      ['0-1', '0-2', '0-4', '0-7', '0-9', '0-8', '0-10', 'cap-1', '1-10', '1-7', '1-9', '1-5', '1-4', '1-2', '1-3', 'P2', '1-1', '1-3'],
      ['0-4', '0-5', '0-9', '0-6', '0-10'],
      ['1-4', '1-6', '1-9', '1-8', '1-10'],
      ['0-2', 'x-1', '1-2'],
      ['0-7', 'x-2', '1-5'],
      ['0-8', 'x-2', '1-7'],
      ['cap-1', 'cap-2'],
    ],
    exclusivePairs: [
      ['0-10', '1-10'],
      ['0-8', '1-8'],
    ],
  },

  // Panda: bamboo grove trails running down from the surface. Grudge's path (left) is
  // retaliation from lost hearts & blocked hits; Thick Hide's (right) stacks Overshields,
  // Graces, and Sticky counter-blasts. Two bridges cross between the paths, and both end
  // in a deep bamboo hollow.
  Panda: {
    roots: [[1, 0], [5, 0]],
    nodes: {
      '0-2': ['Snarl', 'lorc/bestial-fangs', 'While holding Shield: Sets deal +5; releasing Grudge hits +10.', { modifiers: { conditionalDamage: [{ when: [C.hasShield], amount: 5 }] }, rules: [on(T.grudgeRelease, [E.damage(10)], undefined, 'Snarl!')] }, 1, [1, 1]],
      '0-1': ['Bad Temper', 'lorc/fist', 'Sets deal +2 per Shield held; each Grudge releases +2 more.', { modifiers: { setDamagePerScale: [{ scale: 'shields', amount: 2 }], passiveTuning: { 'grudge.damage': 2 } } }, 2, [1, 2]],
      '0-7': ['Hard Lesson', 'lorc/light-bulb', 'Your first mistake between Sets gives you a hint.', rule(T.mistake, [E.hint(1)], [C.firstMistakeSinceSet]), 2, [2, 2]],
      '0-3': ['Seething', 'lorc/skull-crack', 'Hold 1 more Grudge.', tune('grudge.max', 1), 2, [0, 3]],
      '0-4': ['Lash Out', 'lorc/bright-explosion', 'Releasing Grudge explodes 3 random cards; every 3rd Set explodes 2.', { rules: [on(T.grudgeRelease, [E.explode(A.random(3))], undefined, 'Lash Out!'), on(T.nth(3), [E.explode(A.random(2))], undefined, 'Lash Out!')] }, 3, [0, 4]],
      '0-6': [
        'Vendetta',
        'lorc/claw-slashes',
        'Grudge +3/stack; Shield blocks hit +10, Sets down HP deal +4.',
        {
          modifiers: {
            passiveTuning: { 'grudge.damage': 3 },
            conditionalDamage: [{ when: [C.missingHearts(1)], amount: 4 }],
          },
          rules: [on(T.shieldBlocked, [E.damage(10)], undefined, 'Vendetta!')],
        },
        3,
        [1, 5],
      ],
      '0-8': ['Rage Slam', 'lorc/bright-explosion', 'Grudge release: +8/stack & 2 blasts; every 3rd Set: +10 & +1 Card Power.', { rules: [on(T.grudgeRelease, [{ do: 'damage', amount: 8, per: 'grudgeReleased' }, E.explode(A.random(2))], undefined, 'Rage Slam!'), on(T.nth(3), [E.damage(10), E.empower(1)], undefined, 'Slam!')] }, 4, [1, 6]],
      '0-9': ['Payback', 'lorc/crossed-swords', 'First miss between Sets (+8, ×1.3) or every 4th Set (+8, ×1.25).', { rules: [on(T.mistake, [E.times(1.3), E.damage(8)], [C.firstMistakeSinceSet], 'Payback!'), on(T.nth(4), [E.times(1.25), E.damage(8)], undefined, 'Payback!')] }, 4, [2, 7]],
      '0-10': [
        'Panda Rampage',
        'lorc/wolverine-claws',
        'Hold +3 Grudges; release hits +12/2×2/×1.3. Every 3rd Set: +12 & ×1.3.',
        {
          modifiers: { passiveTuning: { 'grudge.max': 3 } },
          rules: [
            on(T.grudgeRelease, [E.explode(A.block(2, 2)), E.times(1.3), E.damage(12)], undefined, 'Rampage!'),
            on(T.nth(3), [E.times(1.3), E.damage(12)], undefined, 'Rampage!'),
          ],
        },
        5,
        [1, 8],
      ],
      '0-5': ['Lucky Miss', 'lorc/clover', 'First mistake between Sets has a 50% chance to give a Grace.', rule(T.mistake, [E.grace(1)], [C.firstMistakeSinceSet, C.chance(50)]), 2, [2, 4]],
      '1-6': ['Wild Guess', 'lorc/lightning-helix', 'First mistake between Sets has a 50% chance to double your next trigger.', rule(T.mistake, [E.doubleNext], [C.firstMistakeSinceSet, C.chance(50)]), 3, [4, 4]],
      '1-1': ['Bamboo Stance', 'lorc/clover', 'Start each wave with +2 Graces; at full HP + Shield, Sets deal +6.', { modifiers: { conditionalDamage: [{ when: [C.fullHpAndShield], amount: 6 }] }, rules: [on(T.waveStart, [E.grace(2)])] }, 1, [5, 1]],
      '1-3': ['Hunker Down', 'lorc/checked-shield', 'Losing a heart gives a Grace and explodes 2 random cards.', rule(T.hurt, [E.grace(1), E.explode(A.random(2))], undefined, 'Hunker!'), 2, [5, 2]],
      '1-2': ['Scavenger', 'lorc/crown-coin', 'First mistake between Sets drops 2 coins.', rule(T.mistake, [E.coins(2)], [C.firstMistakeSinceSet]), 2, [4, 2]],
      '1-4': ['Thicker Hide', 'lorc/turtle-shell', 'Start each wave with +1 extra Overshield.', tune('thickHide.perWave', 1), 2, [6, 3]],
      '1-5': ['Lucky Tumble', 'lorc/cycle', 'Every 3rd Set: 50% +1 Grace. Each Grace gained deals 10 damage.', { rules: [on(T.nth(3), [E.grace(1)], [C.chance(50)]), on(T.graceGained, [E.damage(10)], undefined, 'Tumble!')] }, 3, [6, 4]],
      '1-7': [
        'Bamboo Bastion',
        'lorc/turtle',
        'Shield block or Parry: blast 2 cards and make 2 cards Marked & Sticky.',
        {
          rules: [
            on(T.shieldBlocked, [E.explode(A.random(2)), E.makeSticky(2, { alsoMark: true })], undefined, 'Bastion!'),
            on(T.parry, [E.explode(A.random(2)), E.makeSticky(2, { alsoMark: true })], undefined, 'Bastion!'),
          ],
        },
        3,
        [5, 5],
      ],
      '1-8': ['Grace Strike', 'lorc/angel-outfit', 'Grace save hits +10 & +1 Shield; Sets deal +4 while holding Grace.', { modifiers: { conditionalDamage: [{ when: [C.holdingGraces(1)], amount: 4 }] }, rules: [on(T.graceUsed, [E.damage(10), E.shield(1, 'fight')], undefined, 'Saved!')] }, 4, [5, 6]],
      '1-9': [
        'Stubborn',
        'lorc/diamond-hard',
        'Start each fight with +2 Shields; Sets deal +2 per Grace held.',
        { modifiers: { startingShields: 2 }, rules: [on(T.set, [{ do: 'damage', amount: 2, per: 'grace' }])] },
        4,
        [4, 7],
      ],
      '1-10': ['Jackpot', 'delapouite/coins-pile', 'Releasing Grudge triggers an Echo Set + 4 coins; every 5th Set triggers an Echo Set.', { rules: [on(T.grudgeRelease, [E.autoSet, E.coins(4)], undefined, 'Jackpot!'), on(T.nth(5), [E.autoSet], undefined, 'Jackpot!')] }, 5, [5, 8]],
      'x-1': [
        'Grudge Match',
        'delapouite/panda',
        '+1 max Grudge & +1 wave Shield; Shield blocks prime ×1.2, Parries +1 wave Shield.',
        {
          modifiers: { passiveTuning: { 'grudge.max': 1, 'thickHide.perWave': 1 } },
          rules: [
            on(T.shieldBlocked, [E.times(1.2)], undefined, 'Grudge Match!'),
            on(T.parry, [E.shield(1, 'wave')], undefined, 'Thick Parry!'),
          ],
        },
        3,
        [3, 4],
      ],
      'x-2': ['Bite Back', 'lorc/wolverine-claws', 'Grace save or hurt deals +8, charges ×1.3 next Set, and hurt heals 1 (40%).', { rules: [on(T.graceUsed, [E.times(1.3), E.damage(8)], undefined, 'Bite back!'), on(T.hurt, [E.times(1.3), E.damage(8)], undefined, 'Bite back!'), on(T.hurt, [E.heal(1)], [C.chance(40)])] }, 4, [3, 6]],
      'cap-1': ['Iron Panda', 'lorc/shining-heart', 'Grudge release: heal 1 & +1 Shield. Every 3rd Set: heal 1, +10 & ×1.25.', { rules: [on(T.grudgeRelease, [E.heal(1), E.shield(1, 'fight')], undefined, 'Tough!'), on(T.nth(3), [E.heal(1), E.times(1.25), E.damage(10)], undefined, 'Tough!')] }, 5, [3, 8]],
      'cap-2': ['Bamboo Crash', 'lorc/stone-block', 'Grudge release crashes a 3×2 block; every 5th Set crashes 2×2 & +8.', { rules: [on(T.grudgeRelease, [E.explode(A.block(3, 2))], undefined, 'Crash!'), on(T.nth(5), [E.explode(A.block(2, 2)), E.damage(8)], undefined, 'Crash!')] }, 6, [3, 9], 'sealed'],
    },
    paths: [
      ['P1', '0-2', '0-1', '0-3', '0-4', '0-6', '0-8', '0-9', '0-10'],
      ['0-1', '0-7', '0-5', '0-4'],
      ['0-5', 'x-1', '1-6', '1-5'],
      ['P2', '1-1', '1-3', '1-4', '1-5', '1-7', '1-8', '1-9', '1-10'],
      ['1-3', '1-2', '1-6'],
      ['0-8', 'x-2', '1-8'],
      ['0-8', '0-10'],
      ['1-8', '1-10'],
      ['0-9', 'cap-1', '1-9'],
      ['0-10', 'cap-1', '1-10'],
      ['cap-1', 'cap-2'],
    ],
    exclusivePairs: [
      ['0-10', '1-10'],
      ['0-9', '1-9'],
    ],
  },

  // Emperor Penguin: a snowflake. Patience (left) and Deep Freeze (right)
  // are the core; six arms radiate out. The left arms are slow heavy hits,
  // the right arms Rainbow hunting; the vertical arms are crossroads, power
  // upward (to the sealed crown) and evolutions downward. Twigs off the
  // vertical arms close the flake into rings.
  'Emperor Penguin': {
    roots: [[2, 4], [4, 4]],
    nodes: {
      '0-1': ['Cold Focus', 'lorc/snowflake-1', 'Patience triggers 0.6s sooner and Patience Sets deal +2 more.', { modifiers: { passiveTuning: { 'patience.windowMs': -600, 'patience.damage': 2 } } }, 1, [1, 4]],
      '0-6': ['Glacier', 'lorc/stone-block', 'Patience Sets deal +4 more.', tune('patience.damage', 4), 3, [0, 4]],
      '0-2': ['Ice Fishing', 'lorc/crown-coin', 'Patience Sets drop 2 coins.', rule(T.set, [E.coins(2)], [C.patient]), 1, [1, 3]],
      '0-4': ['Icicle', 'lorc/snowflake-1', 'Patience Sets pierce the foe for +10 bonus sniper damage.', rule(T.set, [E.damage(10)], [C.patient], 'Icicle!'), 3, [0, 2]],
      '0-3': ['Thaw', 'lorc/hourglass', 'Patience Sets add +1s (max +12s) and have 50% chance to heal 1.', { rules: [{ trigger: T.set, when: [C.patient], effects: [E.time(1)], maxPerFight: 12 }, on(T.set, [E.heal(1)], [C.patient, C.chance(50)])] }, 1, [1, 5]],
      '0-7': ['Cold Read', 'lorc/light-bulb', 'Patience Sets give you a hint.', rule(T.set, [E.hint(1)], [C.patient]), 2, [0, 6]],
      '1-1': ['Frostbite', 'lorc/snowflake-1', 'Deep Freeze lasts +0.5s longer.', tune('deepFreeze.ms', 500), 1, [5, 4]],
      '1-6': [
        'Long Winter',
        'lorc/hourglass',
        'Patience Sets Mark 2, freeze 1s & +2s (max 8s); Shading Sets +6.',
        {
          modifiers: { conditionalDamage: [{ when: [C.shadingActive], amount: 6 }] },
          rules: [
            on(T.set, [E.mark(2), E.freeze(1000)], [C.patient], 'Long Winter!'),
            { trigger: T.set, when: [C.patient], effects: [E.time(2)], maxPerFight: 4 },
          ],
        },
        3,
        [6, 4],
      ],
      '1-2': ['Prism Eye', 'lorc/light-bulb', 'Rainbow Strikes give you a hint.', rule(T.rainbow, [E.hint(1)]), 1, [5, 3]],
      '1-5': ['Hailstorm', 'lorc/snowflake-1', 'Sets during Deep Freeze deal ×1.15; Rainbow Strikes deal +5.', { modifiers: { conditionalMultiplier: [{ when: [C.frozen], multiplier: 1.15 }] }, rules: [on(T.rainbow, [E.damage(5)], undefined, 'Hail!')] }, 3, [6, 2]],
      '1-3': ['Cold Snap', 'lorc/stopwatch', 'First Rainbow each wave triggers a clean Board Wipe; Rainbows +1s (max +8s).', { rules: [{ trigger: T.rainbow, effects: [E.cleanse], maxPerWave: 1, callout: 'Cold Snap!' }, { trigger: T.rainbow, effects: [E.time(1)], maxPerFight: 8 }] }, 1, [5, 5]],
      '1-4': ['Rainbow Hunter', 'lorc/rainbow-star', 'All-different Sets gain +0.10× multiplier and +3 base damage.', { modifiers: { rainbowMultiplierBonus: 0.1, conditionalDamage: [{ when: [C.rainbowSet], amount: 3 }] } }, 3, [6, 6]],
      '0-8': [
        'Perfect Strike',
        'lorc/rainbow-star',
        'A Rainbow Strike that is also a Patience Set deals +8.',
        { modifiers: { conditionalDamage: [{ when: [C.patient, C.rainbowSet], amount: 8 }] } },
        4,
        [3, 2],
      ],
      '0-10': ['Absolute Zero', 'delapouite/penguin', 'Patience Sets have a 50% chance to trigger an Echo Set.', rule(T.set, [E.autoSet], [C.patient, C.chance(50)], 'Absolute Zero!'), 6, [3, 1]],
      '0-9': ['Avalanche', 'lorc/crossed-swords', 'Patience Sets have a 60% chance to hit +10 and make your next Set ×1.3.', rule(T.set, [E.times(1.3), E.damage(10)], [C.patient, C.chance(60)], 'Avalanche!'), 5, [2, 1]],
      '1-10': ['Glacier Calving', 'lorc/diamond-hard', 'Rainbows gain +0.10× mult, +4 base dmg, and +1 Card Power to board.', { modifiers: { rainbowMultiplierBonus: 0.1, conditionalDamage: [{ when: [C.rainbowSet], amount: 4 }] }, rules: [on(T.rainbow, [E.empower(1)], undefined, 'Calving!')] }, 5, [4, 1]],
      '1-7': ['Ice Mirror', 'lorc/mirror-mirror', 'Rainbow Strikes make your next weapon trigger fire twice.', rule(T.rainbow, [E.doubleNext]), 3, [3, 6]],
      '1-8': ['Frozen Prism', 'lorc/crystal-shine', 'Rainbows deal +4 prism damage and 50% chance to turn 1 card Holo.', { rules: [on(T.rainbow, [E.damage(4)], undefined, 'Frozen Prism!'), on(T.rainbow, [E.convert('holo', 1)], [C.chance(50)])] }, 4, [3, 7]],
      '0-5': ['Ice Shelf', 'lorc/lightning-helix', 'Patience Sets make your next weapon trigger fire twice.', rule(T.set, [E.doubleNext], [C.patient]), 3, [2, 7]],
      '1-9': ['Permafrost', 'lorc/time-trap', 'Rainbows during an evolution extend it by 4s.', rule(T.rainbow, [E.extend(4000)], [C.evolutionActive], '+4s Evo!'), 4, [4, 7]],
      'x-1': [
        'Still Waters',
        'lorc/floating-crystal',
        'Patience triggers 0.6s sooner (+3 dmg) and Deep Freeze +0.5s.',
        { modifiers: { passiveTuning: { 'patience.windowMs': -600, 'patience.damage': 3, 'deepFreeze.ms': 500 } } },
        3,
        [3, 3],
      ],
      'x-2': ['Huddle', 'lorc/heart-inside', 'Every Rainbow hits +4, primes ×1.15 next manual Set, and +1 Shield.', rule(T.rainbow, [E.times(1.15), E.shield(1), E.damage(4)], undefined, 'Huddle!'), 3, [3, 5]],
      'cap-1': ["Emperor's Crown", 'lorc/trophy', 'Patience Sets deal +10 more and ×1.2.', { modifiers: { conditionalDamage: [{ when: [C.patient], amount: 10 }], conditionalMultiplier: [{ when: [C.patient], multiplier: 1.2 }] } }, 6, [3, 0], 'sealed'],
      'cap-2': ['Aurora', 'delapouite/falling-star', 'Evolution start freezes clock & foe 2s (up to 4×/fight).', { rules: [{ trigger: T.evolutionStart, effects: [E.freeze(2000)], maxPerFight: 4, callout: 'Aurora!' }] }, 5, [3, 8]],
    },
    paths: [
      ['P1', '0-1', '0-6'],
      ['P1', '0-2', '0-4', '0-9', '0-10', '1-10', '1-5', '1-2', 'P2'],
      ['P1', '0-3', '0-7', '0-5', '1-8', '1-9', '1-4', '1-3', 'P2'],
      ['P2', '1-1', '1-6'],
      ['P1', 'x-1', 'P2'],
      ['x-1', '0-8', '0-10', 'cap-1'],
      ['P1', 'x-2', 'P2'],
      ['x-2', '1-7', '1-8', 'cap-2'],
    ],
    exclusivePairs: [
      ['cap-1', 'cap-2'],
      ['0-9', '1-10'],
    ],
  },

  // Corgi: a dog bone. Zoomies sits between the top knobs (board size on the
  // left knob, re-deals on the right), Fetch between the bottom knobs (rewards
  // left, fetch count right). Each knob is a little loop; the shaft is a
  // ladder of crossroads with the sealed Best Friend in the middle.
  Corgi: {
    roots: [[3, 1], [3, 8]],
    nodes: {
      '0-2': ['Big Yard', 'lorc/field', 'Every fight starts with 3 extra cards on the board.', rule(T.fightStart, [E.growBoard(3)]), 1, [2, 1]],
      '0-4': ['Wide Run', 'delapouite/card-exchange', 'While the board has 15+ cards, every Set deals +4.', { modifiers: { conditionalDamage: [{ when: [C.board(15)], amount: 4 }] } }, 2, [1, 0]],
      '0-7': ['Muddy Paws', 'lorc/fist', 'Board growth or every 4th Set at 18+ cards adds +1 Card Power.', { rules: [on(T.weapon('growth'), [E.empower(1)]), { trigger: T.manualSet, when: [C.board(18)], effects: [E.empower(1)], everyNth: 4 }] }, 3, [1, 2]],
      '0-9': ['Stampede', 'caro-asercion/boar', 'While the board has 18+ cards, every Set deals +5 base damage and ×1.15.', { modifiers: { conditionalMultiplier: [{ when: [C.board(18)], multiplier: 1.15 }], conditionalDamage: [{ when: [C.board(18)], amount: 5 }] } }, 5, [0, 1]],
      '0-1': ['Eager', 'delapouite/jumping-dog', 'Zoomies come 1 Set sooner; Sets deal +2 & wave opener +1 Shield.', { modifiers: { setDamage: 2, passiveTuning: { 'zoomies.every': -1 } }, rules: [on(T.firstSetOfWave, [E.shield(1)])] }, 1, [4, 1]],
      '0-3': ['Dig', 'caro-asercion/mole', '10s without a Set: Corgi re-deals & turns 2 cards into Power.', rule(T.idle(10000), [E.redeal, E.convert('power', 2)], undefined, 'Dig!'), 2, [5, 0]],
      '0-5': ['Speedy', 'lorc/feather', 'Zoomies come 1 Set sooner, and every Set deals +3 bonus damage.', { modifiers: { setDamage: 3, passiveTuning: { 'zoomies.every': -1 } } }, 3, [5, 2]],
      '0-6': ['Tail Chase', 'lorc/cycle', '3 Sets in 5s: re-deal clean, deal +10 & add +1 Card Power to board.', rule(T.within(3, 5000), [E.redeal, E.damage(10), E.empower(1)], undefined, 'Zoom!'), 4, [6, 1]],
      '0-8': ['Puppy Power', 'lorc/flat-star', 'Zoomies spawns +2 more Power cards; Sets deal +3 bonus damage.', { modifiers: { setDamage: 3, passiveTuning: { 'zoomies.powerCards': 2 } } }, 4, [3, 2]],
      '0-10': ['Top Dog', 'lorc/trophy', 'Board growth (50%) or every 4th manual Set at 18+ cards: +8 & ×1.2.', { rules: [on(T.weapon('growth'), [E.times(1.2), E.damage(8)], [C.chance(50)], 'Top Dog!'), { trigger: T.manualSet, when: [C.board(18)], effects: [E.times(1.2), E.damage(8)], everyNth: 4, callout: 'Top Dog!' }] }, 4, [2, 3]],
      '1-8': ['Power Fetch', 'lorc/fist', 'Card Power, Gold, or Holo match: 40% +1 Board Slot Power to matched slots.', rule(T.bonusCard, [E.empowerSlots(1, 'matched')], [C.chance(40)], 'Slot Power!'), 4, [4, 3]],
      'x-1': ['Good Boy', 'delapouite/sitting-dog', 'Matching a Card Power, Gold, or Holo card grows the board by 1.', rule(T.bonusCard, [E.growBoard(1)]), 3, [3, 4]],
      'x-2': [
        'Herding',
        'lorc/crossed-swords',
        'With 15+ cards on the board, matching a bonus card deals 8 more.',
        rule(T.bonusCard, [E.damage(8)], [C.board(15)]),
        3,
        [2, 5],
      ],
      'cap-1': [
        'Frisbee Frenzy',
        'lorc/cracked-ball-dunk',
        '3 Sets in 5s: +10 dmg, +1 Board Slot Power to slots, 1 Holo & 1 Mark.',
        rule(T.within(3, 5000), [E.empowerSlots(1, 'matched'), E.convert('holo', 1), E.mark(1), E.damage(10)], undefined, 'Frisbee!'),
        5,
        [4, 5],
      ],
      'cap-2': ['Best Friend', 'lorc/shining-heart', 'Every 5th manual Set: Corgi triggers an Echo Set and deals 6 bonus damage.', { rules: [{ trigger: T.manualSet, effects: [E.autoSet, E.damage(6)], everyNth: 5, callout: 'Best Friend!' }] }, 6, [3, 6], 'sealed'],
      '1-7': ['Jackpot Pup', 'lorc/lightning-helix', 'Matching a Card Power, Gold, or Holo card doubles your next trigger.', rule(T.bonusCard, [E.doubleNext]), 3, [3, 7]],
      '1-1': ['Treat', 'lorc/shining-heart', 'Matching a bonus card heals 1 (75%); first Set each wave heals 1.', { rules: [on(T.bonusCard, [E.heal(1)], [C.chance(75)]), on(T.firstSetOfWave, [E.heal(1)])] }, 1, [2, 8]],
      '1-3': ['Shiny!', 'lorc/stopwatch', 'Matching a bonus card adds +1s to the clock (up to +15s/fight).', { rules: [{ trigger: T.bonusCard, effects: [E.time(1)], maxPerFight: 15 }] }, 2, [1, 7]],
      '1-4': ['Good Nose', 'lorc/light-bulb', 'Matching a Card Power, Gold, or Holo card gives you 1 Hint.', rule(T.bonusCard, [E.hint(1)]), 2, [1, 9]],
      '1-9': ['Lucky Find', 'lorc/crystal-shine', 'Matching a bonus card: 35% chance to turn 1 card Holo & extend active evos +2s.', rule(T.bonusCard, [E.convert('holo', 1), E.extend(2000)], [C.chance(35)], 'Lucky Holo!'), 4, [0, 8]],
      '1-2': ['Fetch Two', 'delapouite/sitting-dog', 'Fetch brings +1 bonus card; bonus matches +3 dmg, wave opener +2 Power.', { modifiers: { passiveTuning: { 'fetch.count': 1 } }, rules: [on(T.bonusCard, [E.damage(3)]), on(T.firstSetOfWave, [E.convert('power', 2)])] }, 2, [4, 8]],
      '1-5': ['Dig Up', 'lorc/crown-coin', 'Matching a bonus card turns 2 cards into Power and drops 2 coins.', rule(T.bonusCard, [E.convert('power', 2), E.coins(2)], undefined, 'Dig Up!'), 2, [5, 9]],
      '1-6': [
        'Buried Bone',
        'delapouite/token',
        'Fetch +1 card; bonus matches stamp +1 Board Slot Power & deal +4.',
        {
          modifiers: { passiveTuning: { 'fetch.count': 1 } },
          rules: [on(T.bonusCard, [E.empowerSlots(1, 'matched_one'), E.damage(4)], undefined, 'Buried Bone!')],
        },
        3,
        [5, 7],
      ],
      '1-10': ['Best in Show', 'lorc/trophy', 'Bonus match adds +1 Board Slot Power to matched slots & spawns 2 Power.', rule(T.bonusCard, [E.empowerSlots(1, 'matched'), E.convert('power', 2)], undefined, 'Best in Show!'), 5, [6, 8]],
    },
    paths: [
      ['P1', '0-2', '0-4', '0-9', '0-7', '0-2'],
      ['P1', '0-1', '0-3', '0-6', '0-5', '0-1'],
      ['P1', '0-8', '0-10', 'x-1', '1-8', '0-8'],
      ['0-7', '0-10'],
      ['0-5', '1-8'],
      ['x-1', 'x-2', 'cap-2', 'cap-1', 'x-1'],
      ['cap-2', '1-7', 'P2'],
      ['P2', '1-1', '1-3', '1-9', '1-4', '1-1'],
      ['P2', '1-2', '1-6', '1-10', '1-5', '1-2'],
      ['1-3', 'x-2'],
      ['1-6', 'cap-1'],
    ],
    exclusivePairs: [
      ['0-9', '1-10'],
      ['0-10', '1-9'],
    ],
  },

  // Axolotl: two pond ripples braided together. Big Scoop's strand (Echo Sets)
  // starts top left, Tidal Counter's (Parry & Stagger cascades) top right; they
  // swap sides at the Riptide crossing, curl back and meet again at High Tide,
  // with the sealed Tidal Wave breaking below.
  Axolotl: {
    roots: [[1, 0], [5, 0]],
    nodes: {
      '0-2': ['Full Belly', 'lorc/shining-heart', 'Sets at full hearts deal +4, and the first Set of each wave heals 1 heart.', { modifiers: { conditionalDamage: [{ when: [C.heartsFull], amount: 4 }] }, rules: [on(T.firstSetOfWave, [E.heal(1)])] }, 1, [0, 1]],
      '0-1': ['Big Drift', 'caro-asercion/axolotl', 'Big Scoop comes 1 Set sooner.', tune('scoop.every', -1), 2, [0, 2]],
      '0-3': ['Tide Pool', 'lorc/echo-ripples', 'The first Set of each wave advances Big Scoop +1 and turns 1 card Gold.', rule(T.firstSetOfWave, [{ do: 'advanceScoop', amount: 1 }, E.convert('gold', 1)], undefined, 'Tide Pool!'), 2, [1, 2]],
      '0-5': ['Splash', 'lorc/crown-coin', 'Every 4th Set turns 2 cards to Gold and has a 50% chance to heal 1.', { rules: [on(T.nth(4), [E.convert('gold', 2)], undefined, 'Splash!'), on(T.nth(4), [E.heal(1)], [C.chance(50)])] }, 2, [1, 3]],
      '0-6': ['Gulp', 'lorc/hourglass', 'Every 5th manual Set clears traps, heals 1, and deals 8 damage.', { rules: [{ trigger: T.manualSet, effects: [E.cleanse, E.heal(1), E.damage(8)], everyNth: 5, callout: 'Gulp!' }] }, 3, [2, 4]],
      '0-4': ['Wide Net', 'lorc/feather', 'Every Echo Set deals +4 bonus damage.', rule(T.echoSet, [E.damage(4)], undefined, 'Wide Net!'), 3, [4, 6]],
      '0-7': ['Pond Luck', 'lorc/rainbow-star', 'Manual Rainbow Strikes deal +8 damage and turn 1 card to Gold.', rule(T.rainbow, [E.damage(8), E.convert('gold', 1)], [C.manualOnly], 'Pond Luck!'), 3, [5, 7]],
      '0-9': ['Axolotl Dive', 'lorc/hawk-emblem', 'A manual Set within 2.5s has a 30% chance to trigger an Echo Set & deal +6.', rule(T.manualSet, [E.autoSet, E.damage(6)], [C.fastSet(2500), C.chance(30)], 'Dive!'), 4, [6, 8]],
      '0-8': ['Feeding Frenzy', 'lorc/crystal-shine', 'Evolution start triggers 1 Echo Set (up to 2×/wave).', { rules: [{ trigger: T.evolutionStart, effects: [E.autoSet], maxPerWave: 2, callout: 'Frenzy!' }] }, 4, [5, 9]],
      '0-10': ['Bottomless Pond', 'lorc/gems', 'Every 2nd Echo Set deals +8 damage and empowers (+1).', { rules: [{ trigger: T.echoSet, effects: [E.damage(8), E.empower(1)], everyNth: 2, callout: 'Bottomless!' }] }, 5, [4, 10]],
      '1-2': ['Calm Reflex', 'lorc/big-wave', 'Every Parry deals +6 damage and heals 1 heart; every 5th Set heals 1.', { rules: [on(T.parry, [E.damage(6), E.heal(1)], undefined, 'Calm!'), on(T.nth(5), [E.heal(1)])] }, 1, [6, 1]],
      '1-1': ['Wide Crest', 'lorc/sword-clash', '+25% Perfect Parry window, and Tidal Counter deals +4 more damage.', { modifiers: { passiveTuning: { 'tidalCounter.windowPct': 25, 'tidalCounter.damage': 4 } } }, 2, [6, 2]],
      '1-3': ['Undertow', 'lorc/vortex', 'Sets against a Staggered foe deal +6 damage and drop 2 coins.', rule(T.set, [E.damage(6), E.coins(2)], [C.staggered], 'Undertow!'), 2, [5, 2]],
      '1-5': ['Slippery Gill', 'lorc/checked-shield', 'Every Parry clears traps, adds +2s clock, and grants 1 mistake shield.', rule(T.parry, [E.cleanse, E.time(2), E.shield(1)], undefined, 'Slippery!'), 2, [5, 3]],
      '1-6': ['Bubble Guard', 'lorc/heart-bottle', 'Unparried strikes: 50% chance to gain 1 wave Shield; taking damage heals 1 (35%).', { rules: [on(T.parrySkipped, [E.shield(1, 'wave')], [C.chance(50)], 'Bubble Guard!'), on(T.hurt, [E.heal(1)], [C.chance(35)], 'Regrow!')] }, 3, [4, 4]],
      '1-4': ['Surge Timing', 'lorc/stopwatch', '+25% Perfect Parry window; Tidal Counter advances Big Scoop +1 more.', { modifiers: { passiveTuning: { 'tidalCounter.windowPct': 25, 'tidalCounter.scoopAdvance': 1 } } }, 3, [2, 6]],
      '1-7': ['Riptide Hold', 'lorc/snowflake-1', 'Echo Sets extend Stagger by +1.5s and deal +4 damage.', rule(T.echoSet, [{ do: 'extendStagger', ms: 1500 }, E.damage(4)], [C.staggered], 'Riptide Hold!'), 3, [1, 7]],
      '1-8': ['Counter Surge', 'lorc/lightning-branches', 'Every Perfect Parry triggers an Echo Set and drops 4 coins.', rule(T.perfectParry, [E.autoSet, E.coins(4)], undefined, 'Counter Surge!'), 4, [0, 8]],
      '1-9': ['Mirror Current', 'lorc/mirror-mirror', 'Every Parry empowers the board (+2) and doubles your next trigger.', rule(T.parry, [E.empower(2), E.doubleNext], undefined, 'Mirror Current!'), 4, [1, 9]],
      '1-10': ['Tsunami Riposte', 'lorc/big-wave', 'Staggered Sets (+10, ×1.3); every 4th manual Set upgrades next Parry.', { modifiers: { conditionalDamage: [{ when: [C.staggered], amount: 10 }], conditionalMultiplier: [{ when: [C.staggered], multiplier: 1.3 }] }, rules: [{ trigger: T.manualSet, effects: [{ do: 'upgradeParryToPerfect' }], everyNth: 4, callout: 'Perfect Ready!' }] }, 5, [2, 10]],
      'x-1': [
        'Riptide',
        'lorc/cycle',
        'Big Scoop comes 1 Set sooner; Tidal Counter deals +6 more damage.',
        { modifiers: { passiveTuning: { 'scoop.every': -1, 'tidalCounter.damage': 6 } } },
        4,
        [3, 5],
      ],
      'x-2': ['High Tide', 'lorc/echo-ripples', 'Every Parry has a 50% chance to trigger an Echo Set & turns 1 card Holo.', { rules: [on(T.parry, [E.convert('holo', 1)], undefined, 'High Tide!'), on(T.parry, [E.autoSet], [C.chance(50)], 'High Tide Echo!')] }, 5, [3, 11]],
      'cap-1': ['Tidal Wave', 'lorc/echo-ripples', 'Perfect Parries & every 2nd manual Rainbow trigger an Echo Set & 2 Gold.', { rules: [on(T.perfectParry, [E.autoSet, E.convert('gold', 2)], undefined, 'Tidal Wave!'), { trigger: T.rainbow, when: [C.manualOnly], effects: [E.autoSet, E.convert('gold', 2)], everyNth: 2, callout: 'Tidal Wave!' }] }, 6, [3, 12], 'sealed'],
    },
    paths: [
      ['P1', '0-2', '0-1', '0-5', '0-6', 'x-1', '0-4', '0-7', '0-9', '0-8', '0-10', 'x-2', 'cap-1'],
      ['0-2', '0-3', '0-5'],
      ['0-9', '0-10'],
      ['P2', '1-2', '1-1', '1-5', '1-6', 'x-1', '1-4', '1-7', '1-8', '1-9', '1-10', 'x-2'],
      ['1-2', '1-3', '1-5'],
      ['1-7', '1-9'],
    ],
    exclusivePairs: [
      ['0-10', '1-10'],
      ['0-8', '1-8'],
    ],
  },
};

// ─── Build the node list ────────────────────────────────────────────────────

const ROOT_KEYS = ['P1', 'P2'] as const;

const buildTree = (fighter: CharacterName): SkillNode[] => {
  const spec = TREES[fighter];
  const passives = FIGHTERS.find(f => f.name === fighter)!.passives;
  const idOf = (key: string) => `${SLUG[fighter]}-${key}`;
  const links = new Map<string, Set<string>>(Object.keys(spec.nodes).map(k => [k, new Set<string>()]));
  const roots = new Map<string, Set<PassiveId>>(Object.keys(spec.nodes).map(k => [k, new Set<PassiveId>()]));
  for (const path of spec.paths) {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const ra = ROOT_KEYS.indexOf(a as 'P1'), rb = ROOT_KEYS.indexOf(b as 'P1');
      if (ra >= 0 && rb >= 0) continue;
      if (ra >= 0) roots.get(b)?.add(passives[ra]);
      else if (rb >= 0) roots.get(a)?.add(passives[rb]);
      else {
        links.get(a)?.add(b);
        links.get(b)?.add(a);
      }
    }
  }
  const exclusive = new Map<string, string>();
  for (const [a, b] of spec.exclusivePairs ?? []) {
    exclusive.set(a, idOf(b));
    exclusive.set(b, idOf(a));
  }
  const costs = scaleCosts(Object.values(spec.nodes).map(row => row[4]));
  return Object.entries(spec.nodes).map(([key, [name, icon, text, body, , [col, row], sealed]], i): SkillNode => ({
    id: idOf(key),
    fighter,
    name,
    text,
    cost: costs[i],
    icon,
    pos: { col, row },
    links: [...(links.get(key) ?? [])].map(idOf),
    roots: [...(roots.get(key) ?? [])],
    ...(sealed ? { requires: { starsEarned: SEALED_AT } } : {}),
    ...(exclusive.has(key) ? { exclusiveWith: exclusive.get(key) } : {}),
    ...body,
  }));
};

export const SKILL_NODES: SkillNode[] = (Object.keys(TREES) as CharacterName[]).flatMap(buildTree);

const BY_ID = new Map(SKILL_NODES.map(n => [n.id, n]));

/** A fighter's nodes, in authoring order (accepts legacy fighter names gracefully). */
export const skillTreeOf = (fighter: CharacterName | string): SkillNode[] => {
  const canonical = normalizeFighterName(fighter);
  return SKILL_NODES.filter(n => n.fighter === canonical);
};

export const getSkillNode = (id: string): SkillNode | undefined =>
  BY_ID.get(id) ?? BY_ID.get(migrateSkillNodeId(id));

/** Maximum active stars a fighter can equip at once (capped at 65% of TREE_BUDGET). */
export const fighterActiveStarCap = (earnedStars: number): number => Math.min(earnedStars, ACTIVE_TREE_CAP);

/** If `nodeId` is mutually exclusive with an already-owned node, returns that conflicting node. */
export const exclusiveConflictFor = (ownedNodeIds: readonly string[], nodeId: string): SkillNode | undefined => {
  const node = getSkillNode(nodeId);
  if (!node?.exclusiveWith) return undefined;
  const canonicalOwned = ownedNodeIds.map(migrateSkillNodeId);
  return canonicalOwned.includes(node.exclusiveWith) ? BY_ID.get(node.exclusiveWith) : undefined;
};

/** Where a fighter's two passive roots sit on its tree map (same order as `passives`). */
export const skillTreeRoots = (fighter: CharacterName): { passive: PassiveId; pos: TreePos }[] => {
  const canonical = normalizeFighterName(fighter) as CharacterName;
  const passives = FIGHTERS.find(f => f.name === canonical)!.passives;
  return TREES[canonical].roots.map(([col, row], i) => ({ passive: passives[i], pos: { col, row } }));
};
