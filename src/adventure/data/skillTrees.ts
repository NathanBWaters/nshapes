/**
 * Skill trees, Clair Obscur style: every fighter has a web of nodes with its
 * own silhouette, grown from the fighter's passive root(s) (data/fighters.ts):
 * two roots for the original 6 fighters, or one centered core root radiating
 * into 6 interconnected synergy branches for the 8 Brotato fighters.
 * A node can be bought once ANY node it links to is owned, or straight away
 * if it hangs off a passive root. Branches fork and rejoin, so most nodes can
 * be reached more than one way. Every node is a RuleSource: rules and
 * modifiers in the shared vocabulary (rules/types.ts).
 *
 * Design rules (keep these true when editing):
 *  - Each tree has its passives' themes as clusters (like Lune's elements):
 *    nodes of one flavour sit together. "Crossroads" nodes (`x-*`) sit where
 *    branches meet and bridge synergies. Capstones (`cap-*`) sit at the
 *    tips; one per fighter is sealed until World 4's star gate (SEALED_AT).
 *  - Costs are authored as WEIGHTS that follow the node's role, not its
 *    distance: 1 next to a root, 2-4 in the body, 5-6 for build-defining tips.
 *    The real star costs are those weights scaled so every fighter's full tree
 *    costs exactly TREE_BUDGET (see the star budget below).
 *  - `text` is exact and short (≤ 90 chars) and true in ANY buying order:
 *    passive tuning nodes say "+1 more", never "was X".
 *  - No bare "+1 heart" nodes and zero `laser` effects in fighter trees.
 *  - Ids are `<fighter slug>-<key>`. Keys `0-n`/`1-n` are the old two-branch
 *    ids, kept so saves keep what they own; never rename a key.
 */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import { migrateSkillNodeId, normalizeFighterName } from '@/utils/fighterMigration';
import type { PassiveId, SkillNode, TreePos } from '../types';
import type { Area, CardInSetTag, Condition, Effect, Modifiers, Rule, SlotPowerTarget, TraitPredicate, Trigger } from '../rules/types';
import { FIGHTERS } from './fighters';
import { LEVELS } from './levels';
import { getBiome } from './biomes';
import { scalingPassivesForFighter } from './passives';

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
 * Active Star Capacity: each fighter may equip at most 65% of their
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
  'Cairn Turtle': 'turtle',
  'Ember Tiger': 'drake',
  'Plump Pig': 'frog',
  'Bandit Raccoon': 'raccoon',
  'Crafty Platypus': 'octopus',
  'Chill Capybara': 'jellyfish',
  'Sleepy Sloth': 'viper',
  'March Hare': 'hare',
  Monkey: 'monkey',
};

// ─── Tiny authoring helpers ─────────────────────────────────────────────────

type Body = { rules?: Rule[]; modifiers?: Modifiers };
type Spot = [col: number, row: number];
/** name, icon, text, body, cost weight (scaled to stars by scaleCosts), where it sits, and whether it is sealed until SEALED_AT stars */
type Row = [name: string, icon: IconName, text: string, body: Body, cost: number, at: Spot, sealed?: 'sealed'];

interface TreeSpec {
  /** Where the fighter's passive root(s) sit (1 centered root for radial webs, or 2 roots for dual-passive trees) */
  roots: readonly [Spot] | readonly [Spot, Spot];
  nodes: Record<string, Row>;
  /** Paths through the tree; consecutive keys are linked. `P1` (and `P2` on dual-root trees) are the passives. */
  paths: string[][];
  /** Mutually exclusive capstone choice pairs (`[keyA, keyB]`) for build identity. */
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
  trapDefused: { on: 'trapDefused' } as Trigger,
  stickyBroken: { on: 'stickyBroken' } as Trigger,
  fieldGrew: { on: 'fieldGrew' } as Trigger,
  cairnChiseled: { on: 'cairnChiseled' } as Trigger,
  cairnShattered: { on: 'cairnShattered' } as Trigger,
  emberDevoured: (whiteHotOnly?: boolean): Trigger =>
    whiteHotOnly ? { on: 'emberDevoured', whiteHotOnly: true } : { on: 'emberDevoured' },
  ladderClimb: (minRung?: 2 | 3 | 4): Trigger =>
    minRung ? { on: 'ladderClimb', minRung } : { on: 'ladderClimb' },
  contrabandSet: { on: 'contrabandSet' } as Trigger,
  blindShellMatched: (minVeiled?: number): Trigger =>
    minVeiled && minVeiled > 1 ? { on: 'blindShellMatched', minVeiled } : { on: 'blindShellMatched' },
  stormChanged: (phase: 'start' | 'escalate' | 'satisfied' | 'end'): Trigger => ({ on: 'stormChanged', phase }),
  viperStrike: (step: 1 | 2 | 3 | 4): Trigger => ({ on: 'viperStrike', step }),
  onBeat: (minHarmony?: number): Trigger =>
    minHarmony ? { on: 'onBeat', minHarmony } : { on: 'onBeat' },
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
  diffCount: (n: number): Condition => ({ kind: 'diffCount', n }),
  rainbowSet: { kind: 'rainbowSet' } as Condition,
  shadingActive: { kind: 'shadingActive' } as Condition,
  trait: (match: TraitPredicate): Condition => ({ kind: 'traitMatch', match }),
  boltSet: { kind: 'traitMatch', match: { shape: 'squiggle' } } as Condition,
  hintedSet: { kind: 'hintedSet' } as Condition,
  evolutionActive: { kind: 'evolutionActive' } as Condition,
  board: (n: number): Condition => ({ kind: 'boardAtLeast', n }),
  /** A Patience Set (unified 5s real-time window, shortened by Emperor Penguin skills) */
  patient: { kind: 'patient' } as Condition,
  /** Caps mistake-setup nodes to at most once between valid Sets */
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
  /** Cairn Turtle: Set includes (or excludes) live/shattered Cairn card(s) */
  cairnInSet: (min?: number, opts?: { exclude?: boolean; shatteredOnly?: boolean }): Condition => ({
    kind: 'cairnInSet',
    ...(min !== undefined ? { min } : {}),
    ...(opts ?? {}),
  }),
  /** Cinder Drake: Set includes at least `min` live Ember card(s) */
  emberInSet: (min?: number, whiteHotOnly?: boolean): Condition => ({
    kind: 'emberInSet',
    ...(min !== undefined ? { min } : {}),
    ...(whiteHotOnly ? { whiteHotOnly: true } : {}),
  }),
  /** Prism Frog: current Chromatic Ladder rung >= `n` */
  ladderRungAtLeast: (n: number): Condition => ({ kind: 'ladderRungAtLeast', n }),
  /** Bandit Raccoon: current Set is a Contraband Set */
  contrabandSet: { kind: 'contrabandSet' } as Condition,
  /** Matched cards include at least `min` (default 1) card carrying `tag` */
  cardInSet: (tag: CardInSetTag, min?: number): Condition => ({
    kind: 'cardInSet',
    tag,
    ...(min !== undefined ? { min } : {}),
  }),
  /** Monkey: 3rd-tapped focal card carries `tag` */
  focalCardTagged: (tag: 'any_special' | 'holo' | 'marked' | 'sticky' | 'hazard' | 'veiled'): Condition => ({
    kind: 'focalCardTagged',
    tag,
  }),
  /** Crafty Platypus: consecutive manual blind-shell match chain >= `n` (Echo-safe) */
  blindChainAtLeast: (n: number): Condition => ({ kind: 'blindChainAtLeast', n }),
  /** Crafty Platypus: current manual match contains at least `min` face-down shells (Echo-safe) */
  veiledInSetAtLeast: (min: number): Condition => ({ kind: 'veiledInSetAtLeast', min }),
  /** Storm Jellyfish: active (or just-ended) Storm tier >= `n` */
  stormTierAtLeast: (n: 1 | 2): Condition => ({ kind: 'stormTierAtLeast', n }),
  /** Snap Viper: current or just-spent Coil multiplier >= `mult` */
  viperCoilAtLeast: (mult: number): Condition => ({ kind: 'viperCoilAtLeast', mult }),
  /** Snap Viper: current Set is Fang Chain strike step `step` */
  viperStep: (step: 1 | 2 | 3 | 4): Condition => ({ kind: 'viperStep', step }),
  /** March Hare: current Harmony stacks >= `n` */
  harmonyAtLeast: (n: number): Condition => ({ kind: 'harmonyAtLeast', n }),
  /** All 3 matched cards share the same color OR all 3 share the same shape */
  pureColorOrShapeSet: (onRepeatOnly?: boolean): Condition =>
    onRepeatOnly ? { kind: 'pureColorOrShapeSet', onRepeatOnly: true } : { kind: 'pureColorOrShapeSet' },
};

const A = {
  block: (cols: number, rows: number): Area => ({ shape: 'block', cols, rows }),
  row: { shape: 'row' } as Area,
  column: { shape: 'column' } as Area,
  matchedRow: { shape: 'matched_row' } as Area,
  cross: { shape: 'cross' } as Area,
  random: (count: number): Area => ({ shape: 'random', count }),
};

const E = {
  damage: (amount: number): Effect => ({ do: 'damage', amount }),
  explode: (area: Area): Effect => ({ do: 'explode', area }),
  ignite: (count: number, target?: 'random' | 'neighbors' | 'row'): Effect => ({
    do: 'ignite',
    count,
    ...(target ? { target } : {}),
  }),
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
  makeSticky: (count: number, opts?: { alsoMark?: boolean; bounty?: number; asPinata?: boolean }): Effect => ({
    do: 'makeSticky',
    target: 'random',
    count,
    ...(opts ?? {}),
  }),
  convert: (to: 'power' | 'gold' | 'holo', count: number, target?: 'cairn'): Effect => ({
    do: 'convert',
    to,
    count,
    ...(target ? { target } : {}),
  }),
  shield: (amount: number, scope?: 'fight' | 'wave'): Effect => ({ do: 'shield', amount, ...(scope ? { scope } : {}) }),
  cleanse: { do: 'cleanse' } as Effect,
  cleanseOneHazard: { do: 'cleanseOneHazard' } as Effect,
  simplify: (ms: number): Effect => ({ do: 'simplify', ms }),
  freeze: (ms: number): Effect => ({ do: 'freeze', ms }),
  extend: (ms: number): Effect => ({ do: 'extendEvolutions', ms }),
  combo: (amount: number): Effect => ({ do: 'comboStep', amount }),
  times: (times: number): Effect => ({ do: 'nextSetMultiplier', times }),
  doubleNext: { do: 'doubleNext' } as Effect,
  ricochet: (count: number): Effect => ({ do: 'ricochet', count }),
  redeal: { do: 'redeal' } as Effect,
  autoSet: { do: 'autoSet' } as Effect,
  chiselCairns: (amount: number, resetErosion?: boolean): Effect => ({
    do: 'chiselCairns',
    amount,
    ...(resetErosion ? { resetErosion: true } : {}),
  }),
  igniteEmbers: (count: number, target?: 'random' | 'neighbors' | 'row', whiteHot?: boolean): Effect => ({
    do: 'igniteEmbers',
    count,
    ...(target ? { target } : {}),
    ...(whiteHot ? { whiteHot: true } : {}),
  }),
  freezeEmbers: (ms: number): Effect => ({ do: 'freezeEmbers', ms }),
  chargeEvolutions: (amount: number): Effect => ({ do: 'chargeEvolutions', amount }),
  revealShells: (ms: number, bonusPower?: number): Effect => ({
    do: 'revealShells',
    ms,
    ...(bonusPower !== undefined ? { bonusPower } : {}),
  }),
  extendStorm: (ms: number, satisfy?: boolean): Effect => ({
    do: 'extendStorm',
    ms,
    ...(satisfy ? { satisfy: true } : {}),
  }),
  extendViperChain: (ms: number): Effect => ({ do: 'extendViperChain', ms }),
  addHarmony: (amount: number): Effect => ({ do: 'addHarmony', amount }),
  rechargeStamp: { do: 'rechargeStamp' } as Effect,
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
      '0-2': ['Warm Lap', 'lorc/shining-heart', 'The first match of each wave heals 1 heart and deals +6 damage.', rule(T.firstSetOfWave, [E.heal(1), E.damage(6)]), 1, [2, 5]],
      '0-1': ['Purr Punch', 'lorc/fist', 'Every heal also deals 10 damage to the foe.', rule(T.healed, [E.damage(10)]), 1, [1, 6]],
      '0-3': ['Spare Life', 'lorc/cat', 'Nine Lives works 1 more time per fight.', tune('nineLives.charges', 1), 2, [2, 7]],
      '1-2': ['Lick Wounds', 'lorc/heart-inside', 'Every 3rd match heals 1 heart.', rule(T.nth(3), [E.heal(1)]), 2, [1, 7]],
      '0-7': [
        'Cat Reflexes',
        'lorc/heart-bottle',
        'Parries give 1 Shield & +1 Max Heart once; full-heart heal adds +1 empty Max Heart once.',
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
      '1-6': ['Second Helping', 'lorc/crossed-swords', 'Every heal: 75% chance to hit +10 and charge ×1.35 next match.', rule(T.healed, [E.times(1.35), E.damage(10)], [C.chance(75)]), 3, [2, 1]],
      '1-3': ['Hot-Blooded', 'lorc/campfire', 'First mistake between matches lights 2 cards on fire.', rule(T.mistake, [E.ignite(2)], [C.firstMistakeSinceSet]), 2, [3, 5]],
      'x-1': [
        'Ninth Life Scrap',
        'lorc/chained-heart',
        'Nine Lives +1 save; Scrappy deals +2 damage and +1 per missing heart.',
        { modifiers: { passiveTuning: { 'nineLives.charges': 1, 'scrappy.base': 2, 'scrappy.perHeart': 1 } } },
        4,
        [3, 6],
      ],
      '0-6': ['Last Breath', 'lorc/snowflake-1', 'Taking a hit while missing 2+ hearts freezes clock & foe 3s.', rule(T.hurt, [E.freeze(3000)], [C.missingHearts(2)], 'Last Breath!'), 3, [3, 7]],
      'x-2': ['Shake It Off', 'lorc/broken-heart-zone', 'Losing a heart has a 25% chance to heal it right back.', rule(T.hurt, [E.heal(1)], [C.chance(25)], 'Shake it off!'), 3, [3, 8]],
      'cap-2': ['Purrfect Storm', 'lorc/comet-spark', 'Every heal makes your next weapon trigger fire twice.', rule(T.healed, [E.doubleNext], undefined, 'Purrfect!'), 5, [3, 9]],
      '1-1': ['Scuffle', 'lorc/claw-slashes', 'Losing a heart deals 10 damage; every 3rd match scratches for 8.', { rules: [on(T.hurt, [E.damage(10)]), on(T.nth(3), [E.damage(8)], undefined, 'Scuffle!')] }, 1, [5, 6]],
      '0-4': ['Hiss', 'lorc/bright-explosion', 'Losing a heart explodes 3 cards; every 4th match explodes 2.', { rules: [on(T.hurt, [E.explode(A.random(3))], undefined, 'Hiss!'), on(T.nth(4), [E.explode(A.random(2))], undefined, 'Hiss!')] }, 2, [4, 5]],
      '1-4': ['Street Smarts', 'lorc/fist', 'Scrappy deals +4 more base damage and +1 more per missing heart.', { modifiers: { passiveTuning: { 'scrappy.base': 4, 'scrappy.perHeart': 1 } } }, 2, [4, 7]],
      '1-9': [
        'Cornered',
        'lorc/broken-heart',
        'Missing 1+ heart: +8 & ×1.2; at full hearts: +5 & ×1.15 per match.',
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
        'Every 2nd match Marks 1 card. Matching a Mark adds +1 Board-Slot Power and +8 damage.',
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
        'Hurt: +14 & +1 Board Slot Power to a row. Every 3rd match: +10 & +1 Slot Power.',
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
        'Hurt: +14 & ×1.5 next match; every 4th match: +10 & ×1.35 next match.',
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
        'Missing a heart: every match blasts 2×2 (at full hearts: every 5th match).',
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
        'Missing a heart: every match doubles next trigger (at full hearts: every 4th).',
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
        'Hurt while down 2+ hearts: blast 3×3. Every 5th match: 2×2 & +10.',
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
      'glass-1': [
        "Razor's Edge",
        'lorc/glass-heart',
        'Max Hearts locked at 1. Matches hit ×1.75; heals hit +12 & boost future matches ×1.15!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.tabby': 1 },
          },
        },
        5,
        [3, 4],
      ],
    },
    paths: [
      ['P1', '0-2', '1-3', '0-4', 'P2'],
      ['0-2', 'glass-1', '0-4'],
      ['1-3', 'glass-1'],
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
      '0-3': ['Sniff Out', 'lorc/light-bulb', 'Start each wave with +1 grace; going 5s without a match gives a hint.', { rules: [on(T.waveStart, [E.grace(1)]), on(T.idle(5000), [E.hint(1)])] }, 1, [1, 0]],
      '0-1': ['Quick Paws', 'lorc/stopwatch', 'Combo window +1s; matches at Combo 2+ deal +3 damage.', { modifiers: { passiveTuning: { 'combo.windowMs': 1000 }, conditionalDamage: [{ when: [C.combo(2)], amount: 3 }] } }, 1, [1, 1]],
      '0-2': ['Tailwind', 'lorc/hourglass', 'Every match at Combo 2+ adds +1s to the clock (up to +15s).', { rules: [{ trigger: T.set, when: [C.combo(2)], effects: [E.time(1)], maxPerFight: 15 }] }, 2, [2, 2]],
      '0-4': ['Long Tail', 'lorc/lightning-branches', 'Combo deals +1 more damage per step.', tune('combo.perStep', 1), 3, [1, 3]],
      '0-5': ['Coin Trick', 'lorc/crown-coin', 'Every match at Combo 3+ drops a coin; every 8th match heals 1 heart.', { rules: [on(T.set, [E.coins(1)], [C.combo(3)]), on(T.nth(8), [E.heal(1)])] }, 2, [0, 4]],
      '0-7': [
        'Volt Link',
        'lorc/lightning-branches',
        'All-Bolt matches Link 2 cards & deal +6; fast matches (<3.5s) Link 2 cards.',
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
        '3 matches in 6s: +2 Combo steps and +3s to the clock (up to +15s).',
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
      '0-8': ['Chain Lightning', 'lorc/lightning-branches', 'At Combo 3+, matches ricochet 1 card and add +1s (up to +12s).', { rules: [on(T.set, [E.ricochet(1)], [C.combo(3)], 'Zap!'), { trigger: T.set, when: [C.combo(3)], effects: [E.time(1)], maxPerFight: 12 }] }, 4, [2, 6]],
      '0-10': ['Foxfire', 'lorc/fireball', 'At Combo 4+, every match ignites 1 card and deals +8 damage.', rule(T.set, [E.ignite(1), E.damage(8)], [C.combo(4)], 'Foxfire!'), 5, [1, 7]],
      '1-1': ['Warm Up', 'lorc/sword-clash', 'First match of each wave adds 2 Combo steps, +8 damage, and 1 Shield.', rule(T.firstSetOfWave, [E.combo(2), E.shield(1), E.damage(8)]), 1, [5, 0]],
      '1-3': ['Prism Dash', 'lorc/rainbow-star', 'Rainbow matches add 1 Combo step and grant 1 grace.', rule(T.rainbow, [E.combo(1), E.grace(1)]), 1, [5, 1]],
      '1-2': ['Blaze', 'lorc/campfire', 'At Combo 4+, every match ignites a card.', rule(T.set, [E.ignite(1)], [C.combo(4)]), 2, [4, 2]],
      '1-4': ['Scorcher', 'lorc/fireball', 'Hot Streak gains +15% and +4 damage; matches at Combo 2+ deal +5.', { modifiers: { passiveTuning: { 'hotStreak.multiplier': 0.15, 'hotStreak.damage': 4 }, conditionalDamage: [{ when: [C.combo(2)], amount: 5 }] } }, 3, [5, 3]],
      '1-6': ['Echo Step', 'lorc/echo-ripples', 'Echo Matches advance Speed Combo by +1 step.', rule(T.echoSet, [E.combo(1)], undefined, 'Echo Step!'), 2, [6, 4]],
      '1-5': ['Overdrive', 'lorc/lightning-helix', '3 matches within 4s: your next weapon trigger fires twice.', rule(T.within(3, 4000), [E.doubleNext], undefined, 'Overdrive!'), 3, [4, 4]],
      '1-9': ['Afterburn', 'lorc/bright-explosion', 'Every explosion has a 50% chance to add a Combo step.', rule(T.weapon('explosion'), [E.combo(1)], [C.chance(50)]), 3, [5, 5]],
      '1-8': ['Flash Fire', 'lorc/fire-ring', 'At Combo 4+, matches have a 50% chance to double your next trigger.', rule(T.set, [E.doubleNext], [C.combo(4), C.chance(50)]), 4, [6, 6]],
      '1-7': ['Showstopper', 'lorc/flat-star', 'Hot Streak gains +0.15× multiplier and +6 extra base damage.', { modifiers: { passiveTuning: { 'hotStreak.multiplier': 0.15, 'hotStreak.damage': 6 } } }, 4, [4, 6]],
      '1-10': ['Blaze of Glory', 'lorc/trophy', 'At Combo 4+, matches have a 35% chance to hit +8 and charge ×1.3 next match.', rule(T.set, [E.times(1.3), E.damage(8)], [C.combo(4), C.chance(35)], 'Glory!'), 5, [5, 7]],
      'x-1': [
        'Hot Pursuit',
        'lorc/comet-spark',
        'Every 2nd match at Combo 2+ lights 2 Fires & boosts evolutions; Fires add +1s (max +10s).',
        {
          rules: [
            { trigger: T.set, when: [C.combo(2)], effects: [E.ignite(2), E.extend(1500)], everyNth: 2, callout: 'Hot Pursuit!' },
            { trigger: T.weapon('fire'), effects: [E.time(1)], maxPerFight: 10 },
          ],
        },
        3,
        [3, 3],
      ],
      'x-2': ['Double Time', 'lorc/cycle', 'Every match has a 25% chance to add an extra Combo step.', rule(T.set, [E.combo(1)], [C.chance(25)]), 4, [3, 5]],
      'cap-1': ['Kitsune', 'caro-asercion/fox', 'At Combo 3+, Rainbows deal +8, ignite 2 cards, and charge ×1.2 next match.', rule(T.rainbow, [E.times(1.2), E.ignite(2), E.damage(8)], [C.combo(3)], 'Kitsune!'), 5, [3, 8]],
      'cap-2': [
        'Nine-Tailed Storm',
        'lorc/chained-arrow-heads',
        'At Combo 3+, matches fire 2 ricochets, Link 2 cards & add +1 Board-Slot Power.',
        rule(T.set, [E.ricochet(2), E.link(1), E.empowerSlots(1, 'matched_one')], [C.combo(3)], 'Storm!'),
        6,
        [3, 9],
        'sealed',
      ],
      'glass-1': [
        'Glass Afterburner',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Matches at Combo 2+ hit ×1.8, and Hot Streak hits ×2.4!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.fox': 1 },
          },
        },
        5,
        [3, 1],
      ],
    },
    paths: [
      ['P1', '0-3', '0-1', 'P1'],
      ['P1', 'glass-1', 'P2'],
      ['0-2', 'glass-1', '1-2'],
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
      '0-2': ['Snarl', 'lorc/bestial-fangs', 'While holding Shield: Matches deal +5; releasing Grudge hits +10.', { modifiers: { conditionalDamage: [{ when: [C.hasShield], amount: 5 }] }, rules: [on(T.grudgeRelease, [E.damage(10)], undefined, 'Snarl!')] }, 1, [1, 1]],
      '0-1': ['Bad Temper', 'lorc/fist', 'Matches deal +2 per Shield held; each Grudge releases +2 more.', { modifiers: { setDamagePerScale: [{ scale: 'shields', amount: 2 }], passiveTuning: { 'grudge.damage': 2 } } }, 2, [1, 2]],
      '0-7': ['Hard Lesson', 'lorc/light-bulb', 'Your first mistake between matches gives you a hint.', rule(T.mistake, [E.hint(1)], [C.firstMistakeSinceSet]), 2, [2, 2]],
      '0-3': ['Seething', 'lorc/skull-crack', 'Hold 1 more Grudge.', tune('grudge.max', 1), 2, [0, 3]],
      '0-4': ['Lash Out', 'lorc/bright-explosion', 'Releasing Grudge explodes 3 random cards; every 3rd match explodes 2.', { rules: [on(T.grudgeRelease, [E.explode(A.random(3))], undefined, 'Lash Out!'), on(T.nth(3), [E.explode(A.random(2))], undefined, 'Lash Out!')] }, 3, [0, 4]],
      '0-6': [
        'Vendetta',
        'lorc/claw-slashes',
        'Grudge +3 damage each; Shield blocks hit +10, and matches missing hearts deal +4.',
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
      '0-8': ['Rage Slam', 'lorc/bright-explosion', 'Grudge release: +8 per Grudge & 2 blasts; every 3rd match: +10 & +1 Card Power.', { rules: [on(T.grudgeRelease, [{ do: 'damage', amount: 8, per: 'grudgeReleased' }, E.explode(A.random(2))], undefined, 'Rage Slam!'), on(T.nth(3), [E.damage(10), E.empower(1)], undefined, 'Slam!')] }, 4, [1, 6]],
      '0-9': ['Payback', 'lorc/crossed-swords', 'First miss between matches (+8, ×1.3) or every 4th match (+8, ×1.25).', { rules: [on(T.mistake, [E.times(1.3), E.damage(8)], [C.firstMistakeSinceSet], 'Payback!'), on(T.nth(4), [E.times(1.25), E.damage(8)], undefined, 'Payback!')] }, 4, [2, 7]],
      '0-10': [
        'Panda Rampage',
        'lorc/wolverine-claws',
        'Hold +3 Grudges; Grudge hits +12, blasts 2×2 & primes ×1.3. Every 3rd match: +12 & ×1.3.',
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
      '0-5': ['Lucky Miss', 'lorc/clover', 'First mistake between matches has a 50% chance to give a Grace.', rule(T.mistake, [E.grace(1)], [C.firstMistakeSinceSet, C.chance(50)]), 2, [2, 4]],
      '1-6': ['Wild Guess', 'lorc/lightning-helix', 'First mistake between matches has a 50% chance to double your next trigger.', rule(T.mistake, [E.doubleNext], [C.firstMistakeSinceSet, C.chance(50)]), 3, [4, 4]],
      '1-1': ['Bamboo Stance', 'lorc/clover', 'Start each wave with +2 Graces; at full hearts with a Shield, matches deal +6.', { modifiers: { conditionalDamage: [{ when: [C.fullHpAndShield], amount: 6 }] }, rules: [on(T.waveStart, [E.grace(2)])] }, 1, [5, 1]],
      '1-3': ['Hunker Down', 'lorc/checked-shield', 'Losing a heart gives a Grace and explodes 2 random cards.', rule(T.hurt, [E.grace(1), E.explode(A.random(2))], undefined, 'Hunker!'), 2, [5, 2]],
      '1-2': ['Scavenger', 'lorc/crown-coin', 'First mistake between matches drops 2 coins.', rule(T.mistake, [E.coins(2)], [C.firstMistakeSinceSet]), 2, [4, 2]],
      '1-4': ['Thicker Hide', 'lorc/turtle-shell', 'Start each wave with +1 extra Overshield.', tune('thickHide.perWave', 1), 2, [6, 3]],
      '1-5': ['Lucky Tumble', 'lorc/cycle', 'Every 3rd match: 50% +1 Grace. Each Grace gained deals 10 damage.', { rules: [on(T.nth(3), [E.grace(1)], [C.chance(50)]), on(T.graceGained, [E.damage(10)], undefined, 'Tumble!')] }, 3, [6, 4]],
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
      '1-8': ['Grace Strike', 'lorc/angel-outfit', 'Grace save hits +10 & +1 Shield; matches deal +4 while holding Grace.', { modifiers: { conditionalDamage: [{ when: [C.holdingGraces(1)], amount: 4 }] }, rules: [on(T.graceUsed, [E.damage(10), E.shield(1, 'fight')], undefined, 'Saved!')] }, 4, [5, 6]],
      '1-9': [
        'Stubborn',
        'lorc/diamond-hard',
        'Start each fight with +2 Shields; matches deal +2 per Grace held.',
        { modifiers: { startingShields: 2 }, rules: [on(T.set, [{ do: 'damage', amount: 2, per: 'grace' }])] },
        4,
        [4, 7],
      ],
      '1-10': ['Jackpot', 'delapouite/coins-pile', 'Releasing Grudge triggers an Echo Match + 4 coins; every 5th match triggers an Echo Match.', { rules: [on(T.grudgeRelease, [E.autoSet, E.coins(4)], undefined, 'Jackpot!'), on(T.nth(5), [E.autoSet], undefined, 'Jackpot!')] }, 5, [5, 8]],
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
      'x-2': ['Bite Back', 'lorc/wolverine-claws', 'Grace save or hurt deals +8, charges ×1.3 next match, and hurt heals 1 (40%).', { rules: [on(T.graceUsed, [E.times(1.3), E.damage(8)], undefined, 'Bite back!'), on(T.hurt, [E.times(1.3), E.damage(8)], undefined, 'Bite back!'), on(T.hurt, [E.heal(1)], [C.chance(40)])] }, 4, [3, 6]],
      'cap-1': ['Iron Panda', 'lorc/shining-heart', 'Grudge release: heal 1 & +1 Shield. Every 3rd match: heal 1, +10 & ×1.25.', { rules: [on(T.grudgeRelease, [E.heal(1), E.shield(1, 'fight')], undefined, 'Tough!'), on(T.nth(3), [E.heal(1), E.times(1.25), E.damage(10)], undefined, 'Tough!')] }, 5, [3, 8]],
      'cap-2': ['Bamboo Crash', 'lorc/stone-block', 'Grudge release crashes a 3×2 block; every 5th match crashes 2×2 & +8.', { rules: [on(T.grudgeRelease, [E.explode(A.block(3, 2))], undefined, 'Crash!'), on(T.nth(5), [E.explode(A.block(2, 2)), E.damage(8)], undefined, 'Crash!')] }, 6, [3, 9], 'sealed'],
      'glass-1': [
        'Paper Fortress',
        'lorc/glass-heart',
        'Max Hearts locked at 1 (+2 Shields). Gain +45% match damage per Shield & ×2 Grudge!',
        {
          modifiers: {
            maxHearts: -999,
            startingShields: 2,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.panda': 1 },
          },
        },
        5,
        [3, 1],
      ],
    },
    paths: [
      ['P1', '0-2', '0-1', '0-3', '0-4', '0-6', '0-8', '0-9', '0-10'],
      ['P1', 'glass-1', 'P2'],
      ['0-7', 'glass-1', '1-2'],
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
      '0-1': ['Cold Focus', 'lorc/snowflake-1', 'Patience triggers 0.6s sooner and Patience matches deal +2 more.', { modifiers: { passiveTuning: { 'patience.windowMs': -600, 'patience.damage': 2 } } }, 1, [1, 4]],
      '0-6': ['Glacier', 'lorc/stone-block', 'Patience matches deal +4 more.', tune('patience.damage', 4), 3, [0, 4]],
      '0-2': ['Ice Fishing', 'lorc/crown-coin', 'Patience matches drop 2 coins.', rule(T.set, [E.coins(2)], [C.patient]), 1, [1, 3]],
      '0-4': ['Icicle', 'lorc/snowflake-1', 'Patience matches pierce the foe for +10 bonus sniper damage.', rule(T.set, [E.damage(10)], [C.patient], 'Icicle!'), 3, [0, 2]],
      '0-3': ['Thaw', 'lorc/hourglass', 'Patience matches add +1s (max +12s) and have 50% chance to heal 1.', { rules: [{ trigger: T.set, when: [C.patient], effects: [E.time(1)], maxPerFight: 12 }, on(T.set, [E.heal(1)], [C.patient, C.chance(50)])] }, 1, [1, 5]],
      '0-7': ['Cold Read', 'lorc/light-bulb', 'Patience matches give you a hint.', rule(T.set, [E.hint(1)], [C.patient]), 2, [0, 6]],
      '1-1': ['Frostbite', 'lorc/snowflake-1', 'Deep Freeze lasts +0.5s longer.', tune('deepFreeze.ms', 500), 1, [5, 4]],
      '1-6': [
        'Long Winter',
        'lorc/hourglass',
        'Patience matches Mark 2, freeze 1s & +2s (max 8s); Shading matches +6.',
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
      '1-2': ['Prism Eye', 'lorc/light-bulb', 'Rainbow matches give you a hint.', rule(T.rainbow, [E.hint(1)]), 1, [5, 3]],
      '1-5': ['Hailstorm', 'lorc/snowflake-1', 'Matches during Deep Freeze deal ×1.15; Rainbow matches deal +5.', { modifiers: { conditionalMultiplier: [{ when: [C.frozen], multiplier: 1.15 }] }, rules: [on(T.rainbow, [E.damage(5)], undefined, 'Hail!')] }, 3, [6, 2]],
      '1-3': ['Cold Snap', 'lorc/stopwatch', 'First Rainbow each wave triggers a clean Board Wipe; Rainbows +1s (max +8s).', { rules: [{ trigger: T.rainbow, effects: [E.cleanse], maxPerWave: 1, callout: 'Cold Snap!' }, { trigger: T.rainbow, effects: [E.time(1)], maxPerFight: 8 }] }, 1, [5, 5]],
      '1-4': ['Rainbow Hunter', 'lorc/rainbow-star', 'Rainbow matches (all 3 colors) gain +10% multiplier and +3 base damage.', { modifiers: { rainbowMultiplierBonus: 0.1, conditionalDamage: [{ when: [C.rainbowSet], amount: 3 }] } }, 3, [6, 6]],
      '0-8': [
        'Perfect Strike',
        'lorc/rainbow-star',
        'A Rainbow match that is also a Patience match deals +8.',
        { modifiers: { conditionalDamage: [{ when: [C.patient, C.rainbowSet], amount: 8 }] } },
        4,
        [3, 2],
      ],
      '0-10': ['Absolute Zero', 'delapouite/penguin', 'Patience matches have a 50% chance to trigger an Echo Match.', rule(T.set, [E.autoSet], [C.patient, C.chance(50)], 'Absolute Zero!'), 6, [3, 1]],
      '0-9': ['Avalanche', 'lorc/crossed-swords', 'Patience matches have a 60% chance to hit +10 and make your next match ×1.3.', rule(T.set, [E.times(1.3), E.damage(10)], [C.patient, C.chance(60)], 'Avalanche!'), 5, [2, 1]],
      '1-10': ['Glacier Calving', 'lorc/diamond-hard', 'Rainbows gain +10% multiplier, +4 damage, and +1 Card Power to the board.', { modifiers: { rainbowMultiplierBonus: 0.1, conditionalDamage: [{ when: [C.rainbowSet], amount: 4 }] }, rules: [on(T.rainbow, [E.empower(1)], undefined, 'Calving!')] }, 5, [4, 1]],
      '1-7': ['Ice Mirror', 'lorc/mirror-mirror', 'Rainbow matches make your next weapon trigger fire twice.', rule(T.rainbow, [E.doubleNext]), 3, [3, 6]],
      '1-8': ['Frozen Prism', 'lorc/crystal-shine', 'Rainbows deal +4 prism damage and 50% chance to turn 1 card Holo.', { rules: [on(T.rainbow, [E.damage(4)], undefined, 'Frozen Prism!'), on(T.rainbow, [E.convert('holo', 1)], [C.chance(50)])] }, 4, [3, 7]],
      '0-5': ['Ice Shelf', 'lorc/lightning-helix', 'Patience matches make your next weapon trigger fire twice.', rule(T.set, [E.doubleNext], [C.patient]), 3, [2, 7]],
      '1-9': ['Permafrost', 'lorc/time-trap', 'Rainbows power up your active evolutions toward their next boost.', rule(T.rainbow, [E.extend(4000)], [C.evolutionActive], 'Evo Surge!'), 4, [4, 7]],
      'x-1': [
        'Still Waters',
        'lorc/floating-crystal',
        'Patience triggers 0.6s sooner (+3 damage) and Deep Freeze lasts +0.5s.',
        { modifiers: { passiveTuning: { 'patience.windowMs': -600, 'patience.damage': 3, 'deepFreeze.ms': 500 } } },
        3,
        [3, 3],
      ],
      'x-2': ['Huddle', 'lorc/heart-inside', 'Every Rainbow hits +4, primes ×1.15 next manual match, and +1 Shield.', rule(T.rainbow, [E.times(1.15), E.shield(1), E.damage(4)], undefined, 'Huddle!'), 3, [3, 5]],
      'cap-1': ["Emperor's Crown", 'lorc/trophy', 'Patience matches deal +10 more and ×1.2.', { modifiers: { conditionalDamage: [{ when: [C.patient], amount: 10 }], conditionalMultiplier: [{ when: [C.patient], multiplier: 1.2 }] } }, 6, [3, 0], 'sealed'],
      'cap-2': ['Aurora', 'delapouite/falling-star', 'Starting an evolution freezes the clock and foe for 2s (up to 4 times).', { rules: [{ trigger: T.evolutionStart, effects: [E.freeze(2000)], maxPerFight: 4, callout: 'Aurora!' }] }, 5, [3, 8]],
      'glass-1': [
        'Brittle Ice',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Patience matches hit ×2; Rainbow Patience matches hit ×2.5!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.penguin': 1 },
          },
        },
        5,
        [3, 4],
      ],
    },
    paths: [
      ['P1', '0-1', '0-6'],
      ['P1', 'glass-1', 'P2'],
      ['x-1', 'glass-1', 'x-2'],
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
      '0-4': ['Wide Run', 'delapouite/card-exchange', 'While the board has 15+ cards, every match deals +4.', { modifiers: { conditionalDamage: [{ when: [C.board(15)], amount: 4 }] } }, 2, [1, 0]],
      '0-7': ['Muddy Paws', 'lorc/fist', 'Board growth or every 4th match at 18+ cards adds +1 Card Power.', { rules: [on(T.weapon('growth'), [E.empower(1)]), { trigger: T.manualSet, when: [C.board(18)], effects: [E.empower(1)], everyNth: 4 }] }, 3, [1, 2]],
      '0-9': ['Stampede', 'caro-asercion/boar', 'While the board has 18+ cards, every match deals +5 base damage and ×1.15.', { modifiers: { conditionalMultiplier: [{ when: [C.board(18)], multiplier: 1.15 }], conditionalDamage: [{ when: [C.board(18)], amount: 5 }] } }, 5, [0, 1]],
      '0-1': ['Eager', 'delapouite/jumping-dog', 'Zoomies come 1 match sooner; matches deal +2 & wave opener +1 Shield.', { modifiers: { setDamage: 2, passiveTuning: { 'zoomies.every': -1 } }, rules: [on(T.firstSetOfWave, [E.shield(1)])] }, 1, [4, 1]],
      '0-3': ['Dig', 'caro-asercion/mole', '10s without a match: Corgi re-deals & turns 2 cards into Power.', rule(T.idle(10000), [E.redeal, E.convert('power', 2)], undefined, 'Dig!'), 2, [5, 0]],
      '0-5': ['Speedy', 'lorc/feather', 'Zoomies come 1 match sooner, and every match deals +3 bonus damage.', { modifiers: { setDamage: 3, passiveTuning: { 'zoomies.every': -1 } } }, 3, [5, 2]],
      '0-6': ['Tail Chase', 'lorc/cycle', '3 matches in 5s: re-deal clean, deal +10 & add +1 Card Power to board.', rule(T.within(3, 5000), [E.redeal, E.damage(10), E.empower(1)], undefined, 'Zoom!'), 4, [6, 1]],
      '0-8': ['Puppy Power', 'lorc/flat-star', 'Zoomies spawns +2 more Power cards; matches deal +3 bonus damage.', { modifiers: { setDamage: 3, passiveTuning: { 'zoomies.powerCards': 2 } } }, 4, [3, 2]],
      '0-10': ['Top Dog', 'lorc/trophy', 'Board growth (50%) or every 4th manual match at 18+ cards: +8 & ×1.2.', { rules: [on(T.weapon('growth'), [E.times(1.2), E.damage(8)], [C.chance(50)], 'Top Dog!'), { trigger: T.manualSet, when: [C.board(18)], effects: [E.times(1.2), E.damage(8)], everyNth: 4, callout: 'Top Dog!' }] }, 4, [2, 3]],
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
        '3 matches in 5s: +10 damage, +1 Board-Slot Power to matched spots, 1 Holo & 1 Mark.',
        rule(T.within(3, 5000), [E.empowerSlots(1, 'matched'), E.convert('holo', 1), E.mark(1), E.damage(10)], undefined, 'Frisbee!'),
        5,
        [4, 5],
      ],
      'cap-2': ['Best Friend', 'lorc/shining-heart', 'Every 5th manual match: Corgi triggers an Echo Match and deals 6 bonus damage.', { rules: [{ trigger: T.manualSet, effects: [E.autoSet, E.damage(6)], everyNth: 5, callout: 'Best Friend!' }] }, 6, [3, 6], 'sealed'],
      '1-7': ['Jackpot Pup', 'lorc/lightning-helix', 'Matching a Card Power, Gold, or Holo card doubles your next trigger.', rule(T.bonusCard, [E.doubleNext]), 3, [3, 7]],
      '1-1': ['Treat', 'lorc/shining-heart', 'Matching a bonus card heals 1 (75%); first match each wave heals 1.', { rules: [on(T.bonusCard, [E.heal(1)], [C.chance(75)]), on(T.firstSetOfWave, [E.heal(1)])] }, 1, [2, 8]],
      '1-3': ['Shiny!', 'lorc/stopwatch', 'Matching a bonus card adds +1s to the clock (up to +15s per fight).', { rules: [{ trigger: T.bonusCard, effects: [E.time(1)], maxPerFight: 15 }] }, 2, [1, 7]],
      '1-4': ['Good Nose', 'lorc/light-bulb', 'Matching a Card Power, Gold, or Holo card gives you 1 Hint.', rule(T.bonusCard, [E.hint(1)]), 2, [1, 9]],
      '1-9': ['Lucky Find', 'lorc/crystal-shine', 'Matching a bonus card has a 35% chance to Holo 1 card and power up evolutions.', rule(T.bonusCard, [E.convert('holo', 1), E.extend(2000)], [C.chance(35)], 'Lucky Holo!'), 4, [0, 8]],
      '1-2': ['Fetch Two', 'delapouite/sitting-dog', 'Fetch brings +1 bonus card; bonus matches deal +3 damage, 1st match spawns 2 Power.', { modifiers: { passiveTuning: { 'fetch.count': 1 } }, rules: [on(T.bonusCard, [E.damage(3)]), on(T.firstSetOfWave, [E.convert('power', 2)])] }, 2, [4, 8]],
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
      '1-10': ['Best in Show', 'lorc/trophy', 'Bonus match adds +1 Board-Slot Power to matched slots & spawns 2 Power.', rule(T.bonusCard, [E.empowerSlots(1, 'matched'), E.convert('power', 2)], undefined, 'Best in Show!'), 5, [6, 8]],
      'glass-1': [
        'Glass Fetch',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Each Power, Gold, or Holo card in a match multiplies damage ×1.5!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.corgi': 1 },
          },
        },
        5,
        [3, 0],
      ],
    },
    paths: [
      ['P1', '0-2', '0-4', '0-9', '0-7', '0-2'],
      ['P1', 'glass-1'],
      ['0-4', 'glass-1', '0-3'],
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
      '0-2': ['Full Belly', 'lorc/shining-heart', 'Matches at full hearts deal +4, and the first match of each wave heals 1 heart.', { modifiers: { conditionalDamage: [{ when: [C.heartsFull], amount: 4 }] }, rules: [on(T.firstSetOfWave, [E.heal(1)])] }, 1, [0, 1]],
      '0-1': ['Big Drift', 'caro-asercion/axolotl', 'Big Scoop comes 1 match sooner.', tune('scoop.every', -1), 2, [0, 2]],
      '0-3': ['Tide Pool', 'lorc/echo-ripples', 'The first match of each wave advances Big Scoop +1 and turns 1 card Gold.', rule(T.firstSetOfWave, [{ do: 'advanceScoop', amount: 1 }, E.convert('gold', 1)], undefined, 'Tide Pool!'), 2, [1, 2]],
      '0-5': ['Splash', 'lorc/crown-coin', 'Every 4th match turns 2 cards to Gold and has a 50% chance to heal 1.', { rules: [on(T.nth(4), [E.convert('gold', 2)], undefined, 'Splash!'), on(T.nth(4), [E.heal(1)], [C.chance(50)])] }, 2, [1, 3]],
      '0-6': ['Gulp', 'lorc/hourglass', 'Every 5th manual match clears traps, heals 1, and deals 8 damage.', { rules: [{ trigger: T.manualSet, effects: [E.cleanse, E.heal(1), E.damage(8)], everyNth: 5, callout: 'Gulp!' }] }, 3, [2, 4]],
      '0-4': ['Wide Net', 'lorc/feather', 'Every Echo Match deals +4 bonus damage.', rule(T.echoSet, [E.damage(4)], undefined, 'Wide Net!'), 3, [4, 6]],
      '0-7': ['Pond Luck', 'lorc/rainbow-star', 'Manual Rainbow matches deal +8 damage and turn 1 card to Gold.', rule(T.rainbow, [E.damage(8), E.convert('gold', 1)], [C.manualOnly], 'Pond Luck!'), 3, [5, 7]],
      '0-9': ['Axolotl Dive', 'lorc/hawk-emblem', 'A manual match within 2.5s has a 30% chance to trigger an Echo Match & deal +6.', rule(T.manualSet, [E.autoSet, E.damage(6)], [C.fastSet(2500), C.chance(30)], 'Dive!'), 4, [6, 8]],
      '0-8': ['Feeding Frenzy', 'lorc/crystal-shine', 'Starting an evolution fires 1 Echo Match (up to twice per wave).', { rules: [{ trigger: T.evolutionStart, effects: [E.autoSet], maxPerWave: 2, callout: 'Frenzy!' }] }, 4, [5, 9]],
      '0-10': ['Bottomless Pond', 'lorc/gems', 'Every 2nd Echo Match deals +8 damage and empowers (+1).', { rules: [{ trigger: T.echoSet, effects: [E.damage(8), E.empower(1)], everyNth: 2, callout: 'Bottomless!' }] }, 5, [4, 10]],
      '1-2': ['Calm Reflex', 'lorc/big-wave', 'Every Parry deals +6 damage and heals 1 heart; every 5th match heals 1.', { rules: [on(T.parry, [E.damage(6), E.heal(1)], undefined, 'Calm!'), on(T.nth(5), [E.heal(1)])] }, 1, [6, 1]],
      '1-1': ['Wide Crest', 'lorc/sword-clash', '+25% Perfect Parry window, and Tidal Counter deals +4 more damage.', { modifiers: { passiveTuning: { 'tidalCounter.windowPct': 25, 'tidalCounter.damage': 4 } } }, 2, [6, 2]],
      '1-3': ['Undertow', 'lorc/vortex', 'Matches against a Staggered foe deal +6 damage and drop 2 coins.', rule(T.set, [E.damage(6), E.coins(2)], [C.staggered], 'Undertow!'), 2, [5, 2]],
      '1-5': ['Slippery Gill', 'lorc/checked-shield', 'Every Parry clears traps, adds +2s clock, and grants 1 mistake shield.', rule(T.parry, [E.cleanse, E.time(2), E.shield(1)], undefined, 'Slippery!'), 2, [5, 3]],
      '1-6': ['Bubble Guard', 'lorc/heart-bottle', 'Unparried strikes: 50% chance to gain 1 wave Shield; taking damage heals 1 (35%).', { rules: [on(T.parrySkipped, [E.shield(1, 'wave')], [C.chance(50)], 'Bubble Guard!'), on(T.hurt, [E.heal(1)], [C.chance(35)], 'Regrow!')] }, 3, [4, 4]],
      '1-4': ['Surge Timing', 'lorc/stopwatch', '+25% Perfect Parry window; Tidal Counter advances Big Scoop +1 more.', { modifiers: { passiveTuning: { 'tidalCounter.windowPct': 25, 'tidalCounter.scoopAdvance': 1 } } }, 3, [2, 6]],
      '1-7': ['Riptide Hold', 'lorc/snowflake-1', 'Echo Matches extend Stagger by +1.5s and deal +4 damage.', rule(T.echoSet, [{ do: 'extendStagger', ms: 1500 }, E.damage(4)], [C.staggered], 'Riptide Hold!'), 3, [1, 7]],
      '1-8': ['Counter Surge', 'lorc/lightning-branches', 'Every Perfect Parry triggers an Echo Match and drops 4 coins.', rule(T.perfectParry, [E.autoSet, E.coins(4)], undefined, 'Counter Surge!'), 4, [0, 8]],
      '1-9': ['Mirror Current', 'lorc/mirror-mirror', 'Every Parry empowers the board (+2) and doubles your next trigger.', rule(T.parry, [E.empower(2), E.doubleNext], undefined, 'Mirror Current!'), 4, [1, 9]],
      '1-10': ['Tsunami Riposte', 'lorc/big-wave', 'Staggered matches (+10, ×1.3); every 4th manual match upgrades next Parry.', { modifiers: { conditionalDamage: [{ when: [C.staggered], amount: 10 }], conditionalMultiplier: [{ when: [C.staggered], multiplier: 1.3 }] }, rules: [{ trigger: T.manualSet, effects: [{ do: 'upgradeParryToPerfect' }], everyNth: 4, callout: 'Perfect Ready!' }] }, 5, [2, 10]],
      'x-1': [
        'Riptide',
        'lorc/cycle',
        'Big Scoop comes 1 match sooner; Tidal Counter deals +6 more damage.',
        { modifiers: { passiveTuning: { 'scoop.every': -1, 'tidalCounter.damage': 6 } } },
        4,
        [3, 5],
      ],
      'x-2': ['High Tide', 'lorc/echo-ripples', 'Every Parry has a 50% chance to trigger an Echo Match & turns 1 card Holo.', { rules: [on(T.parry, [E.convert('holo', 1)], undefined, 'High Tide!'), on(T.parry, [E.autoSet], [C.chance(50)], 'High Tide Echo!')] }, 5, [3, 11]],
      'cap-1': ['Tidal Wave', 'lorc/echo-ripples', 'Perfect Parries & every 2nd manual Rainbow fire an Echo Match & 2 Gold.', { rules: [on(T.perfectParry, [E.autoSet, E.convert('gold', 2)], undefined, 'Tidal Wave!'), { trigger: T.rainbow, when: [C.manualOnly], effects: [E.autoSet, E.convert('gold', 2)], everyNth: 2, callout: 'Tidal Wave!' }] }, 6, [3, 12], 'sealed'],
      'glass-1': [
        'Glass Riposte',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Echo Matches hit ×2; Parries hit ×2.5 & stack ×1.2 all fight!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.axolotl': 1 },
          },
        },
        5,
        [3, 2],
      ],
    },
    paths: [
      ['P1', '0-2', '0-1', '0-5', '0-6', 'x-1', '0-4', '0-7', '0-9', '0-8', '0-10', 'x-2', 'cap-1'],
      ['P1', 'glass-1', 'P2'],
      ['0-3', 'glass-1', '1-3'],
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

  // ─── 8 Single-Root 6-Branch Interconnected Radial Skill Webs ───────────────

  // Cairn Turtle: hexagonal tortoise shell centered on Living Monument (`[3,4]`).
  // 6 spokes branch into Sticky/Board-Power, Marks/Holo, Links/Field-Size,
  // Coins/Board-Wipe, Destruction/Burn, and Shields/Parries, bridged by 5
  // cross-branch ring nodes (`x-1..x-5`) up to the sealed Mountain King apex.
  'Cairn Turtle': {
    roots: [[3, 4]],
    nodes: {
      'b1-1': ['Hard Granite', 'lorc/stone-block', 'Cairn chisels add +6 more bounty and +2 more Card Power.', { modifiers: { passiveTuning: { 'cairn.stepBounty': 6, 'cairn.stepPower': 2 } } }, 1, [2, 3]],
      'b1-2': ['Keystone', 'lorc/anvil-impact', 'Shattering a Cairn stamps +2 permanent Board-Slot Power on its slot.', rule(T.cairnShattered, [E.empowerSlots(2, 'matched_one')], undefined, 'Keystone!'), 2, [1, 2]],
      'b1-3': [
        'Tall Monolith',
        'delapouite/stone-wall',
        'Cairns grow 1 step higher (up to Tier 4) and shatters deal ×1.25.',
        {
          modifiers: {
            passiveTuning: { 'cairn.maxTier': 1 },
            conditionalMultiplier: [{ when: [C.cairnInSet(undefined, { shatteredOnly: true })], multiplier: 1.25 }],
          },
        },
        5,
        [2, 1],
      ],
      'b2-1': ['Carved Rune', 'lorc/archery-target', 'Chiseling a Cairn Marks 1 random card and deals +6 damage.', rule(T.cairnChiseled, [E.mark(1), E.damage(6)], undefined, 'Carved Rune!'), 1, [4, 3]],
      'b2-2': ['Quartz Vein', 'delapouite/sparkles', 'Chiseling a Cairn turns the Cairn Holo (+4 & ×1.2).', rule(T.cairnChiseled, [E.convert('holo', 1, 'cairn')], undefined, 'Quartz Vein!'), 2, [5, 2]],
      'b2-3': ['Runed Beacon', 'lorc/crystal-shine', 'Matching any Mark resets Cairn Erosion and deals +8 per Cairn Tier.', rule(T.markedMatched, [E.chiselCairns(0, true), { do: 'damage', amount: 8, per: 'cairnTier' }], undefined, 'Runed Beacon!'), 5, [4, 1]],
      'b3-1': [
        'Quarry Tether',
        'lorc/linked-rings',
        'Forming or chiseling a Cairn Links 2 board slots.',
        {
          rules: [
            on(T.cairnChiseled, [E.link(1)]),
            on(T.manualSet, [E.link(1)], [C.cairnInSet(undefined, { exclude: true })]),
          ],
        },
        1,
        [2, 4],
      ],
      'b3-2': ['Wide Terrace', 'lorc/field', 'Shattering a Cairn grows the board by +1 card (up to 21).', rule(T.cairnShattered, [E.growBoard(1)], undefined, 'Wide Terrace!'), 2, [1, 4]],
      'b3-3': ['Fault Line', 'lorc/spider-web', 'Shattering a Cairn snaps all Links for +8 damage each and +1 Board-Slot Power.', rule(T.cairnShattered, [{ do: 'snapAllLinks', damagePerLink: 8 }, E.empowerSlots(1, 'linked')], undefined, 'Fault Line!'), 4, [0, 4]],
      'b4-1': [
        'Fossil Gold',
        'lorc/crown-coin',
        'Chiseling a Cairn drops +3 coins; shattering turns 1 card Gold.',
        {
          rules: [
            on(T.cairnChiseled, [E.coins(3)]),
            on(T.cairnShattered, [E.convert('gold', 1)], undefined, 'Fossil Gold!'),
          ],
        },
        1,
        [4, 4],
      ],
      'b4-2': ['Relic Auction', 'delapouite/coins-pile', 'Shattering a Cairn pays +4 coins per Tier and +6 base damage.', rule(T.cairnShattered, [{ do: 'coins', amount: 4, per: 'cairnTier' }, E.damage(6)], undefined, 'Relic Auction!'), 2, [5, 4]],
      'b4-3': ['Tectonic Sweep', 'skoll/nuclear-bomb', 'Every 2nd Cairn shatter triggers a clean Board Wipe (paying all Cairns).', { rules: [{ trigger: T.cairnShattered, everyNth: 2, effects: [E.cleanse], callout: 'Tectonic!' }] }, 4, [6, 4]],
      'b5-1': ['Pebble Shards', 'lorc/bright-explosion', 'Unanchored matches blast 1 random card and deal +4 base damage.', rule(T.manualSet, [E.explode(A.random(1)), E.damage(4)], [C.cairnInSet(undefined, { exclude: true })], 'Pebble Shards!'), 1, [2, 5]],
      'b5-2': ['Magma Core', 'lorc/campfire', 'Shattering a Cairn ignites 2 cards and blasts an extra 3×2 block.', rule(T.cairnShattered, [E.ignite(2), E.explode(A.block(3, 2))], undefined, 'Magma Core!'), 3, [1, 6]],
      'b5-3': [
        'Volcanic Kiln',
        'lorc/fireball',
        'Cairns start +6 bounty higher; every blast or fire deals +6 damage.',
        {
          modifiers: { passiveTuning: { 'cairn.baseBounty': 6 } },
          rules: [
            on(T.weapon('explosion'), [E.damage(6)]),
            on(T.weapon('fire'), [E.damage(6)]),
          ],
        },
        4,
        [2, 8],
      ],
      'b6-1': [
        'Mossy Base',
        'lorc/turtle-shell',
        'Wave start petrifies board center (Tier 1) and grants 1 wave Overshield.',
        {
          modifiers: { passiveTuning: { 'cairn.waveStartCenter': 1 } },
          rules: [on(T.waveStart, [E.shield(1, 'wave')])],
        },
        1,
        [4, 5],
      ],
      'b6-2': ['Iron Carapace', 'lorc/shield-reflect', 'Every Parry chisels all Cairns +1 Tier, resets Erosion, and +1 Overshield.', rule(T.parry, [E.chiselCairns(1, true), E.shield(1, 'wave')], undefined, 'Iron Carapace!'), 3, [5, 6]],
      'b6-3': ['Shell Bastion', 'lorc/checked-shield', 'Overshield blocks deal +14, reset Cairn decay, and add +1 Max Heart once.', rule(T.shieldBlocked, [E.damage(14), E.chiselCairns(0, true), E.emptyHeart(1, true, 1)], undefined, 'Shell Bastion!'), 4, [4, 8]],
      'x-1': ['Prism Statue', 'delapouite/prism', 'Rainbows containing a Cairn turn 1 card Holo and prime ×1.25 next match.', rule(T.rainbow, [E.convert('holo', 1), E.times(1.25)], [C.cairnInSet(1)], 'Prism Statue!'), 3, [3, 2]],
      'x-2': [
        'Reinforced Rib',
        'delapouite/sticky-boot',
        'Cairns last +1 more match before crumbling; Sticky breaks deal +8.',
        {
          modifiers: { passiveTuning: { 'cairn.erosionSets': 1 } },
          rules: [on(T.stickyBroken, [E.damage(8)], undefined, 'Reinforced!')],
        },
        3,
        [0, 3],
      ],
      'x-3': ['Gilded Mark', 'delapouite/wanted-reward', 'Matching a Mark with a Cairn drops +4 coins and adds +2 Card Power.', rule(T.markedMatched, [E.coins(4), E.empower(2)], [C.cairnInSet(1)], 'Gilded Mark!'), 3, [6, 3]],
      'x-4': ['Quarry Blast', 'lorc/time-bomb', 'Board growth has a 50% chance to blast 2 cards and chisel Cairns +1.', rule(T.fieldGrew, [E.explode(A.random(2)), E.chiselCairns(1)], [C.chance(50)], 'Quarry Blast!'), 3, [0, 6]],
      'x-5': [
        'Vault Shell',
        'delapouite/locked-box',
        'Unanchored penalty softens (+0.10×); wave start grants 1 wave Overshield.',
        {
          modifiers: { passiveTuning: { 'cairn.unanchoredMult': 0.10 } },
          rules: [on(T.waveStart, [E.shield(1, 'wave')])],
        },
        3,
        [6, 6],
      ],
      'cap-1': [
        'Mountain King',
        'lorc/mountaintop',
        'Hold +1 max Cairn; shatters fire an Echo Match and +2 Board-Slot Power.',
        {
          modifiers: { passiveTuning: { 'cairn.maxCount': 1 } },
          rules: [on(T.cairnShattered, [E.autoSet, E.empowerSlots(2, 'matched_one')], undefined, 'Mountain King!')],
        },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'Fragile Colossus',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Cairn matches hit ×1.6 (×2.5 on shatter) & shatters stack ×1.2!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.turtle': 1 },
          },
        },
        5,
        [3, 6],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'x-2', 'b1-2', 'x-1', 'b2-2', 'x-3', 'b4-3', 'b4-2', 'b4-1', 'P1'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'glass-1', 'b6-1'],
      ['b5-3', 'glass-1', 'b6-3'],
      ['b3-3', 'x-4', 'b5-2'],
      ['b4-3', 'x-5', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Ember Tiger: spread blaze web centered on Crucible Blaze (`[3,5]`).
  // 6 spokes fan into Burn/Orange, Echoes, Destruction/Hazards, Time/Streaks,
  // Vitality/Shields, and Board-Power/Holo up to the sealed apex.
  'Ember Tiger': {
    roots: [[3, 5]],
    nodes: {
      'b1-1': ['Hot Coals', 'lorc/campfire', 'White-Hot window lasts +1s longer and deals +5 extra damage.', { modifiers: { passiveTuning: { 'ember.whiteHotMs': 1000, 'ember.whiteHotFlat': 5 } } }, 1, [2, 4]],
      'b1-2': [
        'Sunfire Pounce',
        'lorc/sun',
        'Devouring Embers refills 1 slot Orange; All-Orange matches ignite 2 Embers.',
        {
          rules: [
            on(T.emberDevoured(), [{ do: 'setRefillBias', bias: { forceColor: 'red', count: 1 } }]),
            on(T.set, [E.igniteEmbers(2)], [C.trait({ color: 'red' })], 'Sunfire!'),
          ],
        },
        2,
        [1, 3],
      ],
      'b1-3': [
        'Hearth Tyrant',
        'delapouite/fire-gem',
        'Each matched Ember adds +10% more damage and +2 permanent Burn damage.',
        {
          modifiers: { passiveTuning: { 'ember.perCardMult': 0.10 } },
          rules: [on(T.emberDevoured(), [{ do: 'addFightScaling', stat: 'burnDamage', amount: 2 }])],
        },
        5,
        [1, 1],
      ],
      'b2-1': ['Cinder Ripple', 'lorc/echo-ripples', 'White-Hot devours have a 35% chance to trigger an Echo Match.', rule(T.emberDevoured(true), [E.autoSet], [C.chance(35)], 'Cinder Ripple!'), 1, [4, 4]],
      'b2-2': ['Flashback Flame', 'lorc/flame-spin', 'Echo Matches ignite 1 Ember and deal +8 bonus damage.', rule(T.echoSet, [E.igniteEmbers(1), E.damage(8)], undefined, 'Flashback!'), 2, [5, 3]],
      'b2-3': ['Wildfire Loop', 'delapouite/burning-forest', 'Devouring 2+ Embers in 1 match fires an Echo Match & doubles next trigger.', rule(T.emberDevoured(), [E.autoSet, E.doubleNext], [C.emberInSet(2)], 'Wildfire!'), 5, [5, 1]],
      'b3-1': ['Spark Pop', 'lorc/bright-explosion', 'Devouring any Ember blasts 1 random card for collateral damage.', rule(T.emberDevoured(), [E.explode(A.random(1))], undefined, 'Spark Pop!'), 1, [2, 5]],
      'b3-2': ['Roast Cinders', 'delapouite/matchbox', 'White-Hot devours cleanse 1 Hazard, add +2 Card Power & kindle 1 Ember.', rule(T.emberDevoured(true), [E.cleanseOneHazard, E.empower(2), E.igniteEmbers(1)], undefined, 'Roast Cinders!'), 2, [1, 5]],
      'b3-3': ['Thermite Roar', 'lorc/bombing-run', 'White-Hot devours blast 2×2 and ignite 1 more neighbor Ember.', rule(T.emberDevoured(true), [E.explode(A.block(2, 2)), E.igniteEmbers(1, 'neighbors')], undefined, 'Thermite!'), 4, [0, 4]],
      'b4-1': [
        'Fan the Flames',
        'lorc/stopwatch',
        'White-Hot devours add +1.5s clock (max +15s) and +1 Speed Combo step.',
        {
          rules: [
            { trigger: T.emberDevoured(true), effects: [E.time(1.5)], maxPerFight: 10 },
            on(T.emberDevoured(true), [E.combo(1)]),
          ],
        },
        1,
        [4, 5],
      ],
      'b4-2': ['Stoked Belly', 'lorc/hourglass', 'Every 3rd White-Hot devour freezes all Ember timers for 2.5s.', { rules: [{ trigger: T.emberDevoured(true), everyNth: 3, effects: [E.freezeEmbers(2500)], callout: 'Stoked!' }] }, 2, [5, 5]],
      'b4-3': [
        'Blaze Tempo',
        'lorc/lightning-helix',
        'White-Hot lasts +1.5s; at Combo 3+, matching an Ember powers up active evolutions.',
        {
          modifiers: { passiveTuning: { 'ember.whiteHotMs': 1500 } },
          rules: [on(T.emberDevoured(), [E.extend(1500)], [C.combo(3)], 'Blaze Tempo!')],
        },
        4,
        [6, 4],
      ],
      'b5-1': [
        'Warm Stripes',
        'lorc/fire-shield',
        'Devouring 2+ Embers heals 1 heart; healing at full hearts gives 1 wave Overshield.',
        {
          rules: [
            on(T.emberDevoured(), [E.heal(1)], [C.emberInSet(2)], 'Warm Stripes!'),
            on(T.overheal, [E.shield(1, 'wave')]),
          ],
        },
        1,
        [2, 6],
      ],
      'b5-2': [
        'Ash Guard',
        'lorc/checked-shield',
        'Wave start grants 1 wave Overshield; blocks ignite 2 White-Hot Embers.',
        {
          rules: [
            on(T.waveStart, [E.shield(1, 'wave')]),
            on(T.shieldBlocked, [E.igniteEmbers(2, 'random', true)], undefined, 'Ash Guard!'),
          ],
        },
        3,
        [1, 7],
      ],
      'b5-3': ['Tiger Heart', 'lorc/shining-heart', 'Every 5th White-Hot heals 1 heart and adds +1 Max Heart (up to twice).', { rules: [{ trigger: T.emberDevoured(true), everyNth: 5, effects: [E.heal(1), E.emptyHeart(1, true, 2)], callout: 'Tiger Heart!' }] }, 4, [2, 9]],
      'b6-1': ['Forged Claws', 'lorc/anvil', 'Every devoured Ember match adds +2 temporary Card Power to board cards.', rule(T.emberDevoured(), [E.empower(2)]), 1, [4, 6]],
      'b6-2': ['Tempered Slot', 'lorc/anvil-impact', 'White-Hot devours stamp +1 permanent Board-Slot Power on a matched slot.', rule(T.emberDevoured(true), [E.empowerSlots(1, 'matched_one')], undefined, 'Tempered!'), 3, [5, 7]],
      'b6-3': ['Prismatic Ash', 'delapouite/sparkles', 'White-Hot devours have a 40% chance to turn 1 board card Holo.', rule(T.emberDevoured(true), [E.convert('holo', 1)], [C.chance(40)], 'Prismatic Ash!'), 4, [4, 9]],
      'x-1': ['Furnace Overdrive', 'lorc/fire-ring', 'Raise passive Ember cap by +1; Cold-Bite softens (+0.10×).', { modifiers: { passiveTuning: { 'ember.passiveCap': 1, 'ember.coldBiteMult': 0.10 } } }, 3, [3, 3]],
      'x-2': ['Blast Bellows', 'lorc/sparky-bomb', 'Explosions have a 50% chance to kindle 1 White-Hot Ember.', rule(T.weapon('explosion'), [E.igniteEmbers(1, 'random', true)], [C.chance(50)], 'Bellows!'), 3, [0, 2]],
      'x-3': ['Quick Draft', 'lorc/comet-spark', 'Fast matches (<3.5s) devouring Embers prime ×1.25 next match and +1s clock.', rule(T.emberDevoured(), [E.times(1.25), E.time(1)], [C.fastSet(3500)], 'Quick Draft!'), 3, [6, 2]],
      'x-4': [
        'Cauterize',
        'lorc/heart-inside',
        'Defusing a trap blasts 1 random card and has a 35% chance to heal 1.',
        {
          rules: [
            on(T.trapDefused, [E.heal(1)], [C.chance(35)]),
            on(T.trapDefused, [E.explode(A.random(1))], undefined, 'Cauterize!'),
          ],
        },
        3,
        [0, 6],
      ],
      'x-5': ['Molten Crown', 'lorc/crown', 'Matching a bonus card lights 2 Embers and powers up active evolutions.', rule(T.bonusCard, [E.igniteEmbers(2), E.extend(2000)], undefined, 'Molten Crown!'), 3, [6, 6]],
      'cap-1': [
        'Supernova Tiger',
        'delapouite/tiger-head',
        'Devouring 2+ Embers ignites the whole row, deals ×1.30, and fires Echo!',
        {
          modifiers: { conditionalMultiplier: [{ when: [C.emberInSet(2)], multiplier: 1.30 }] },
          rules: [on(T.emberDevoured(), [E.igniteEmbers(3, 'row'), E.autoSet], [C.emberInSet(2)], 'Supernova!')],
        },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'White-Hot Glass',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Ember matches hit ×1.75; White-Hot Embers hit ×2.75 & blast 2!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.drake': 1 },
          },
          rules: [on(T.emberDevoured(true), [E.explode(A.random(2))], undefined, 'Glass Blast!')],
        },
        5,
        [3, 7],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'x-2', 'b1-3'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'b2-3'],
      ['b1-2', 'x-1', 'b2-2'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'glass-1', 'b6-1'],
      ['b5-2', 'glass-1', 'b6-2'],
      ['b3-2', 'x-4', 'b5-2'],
      ['b4-2', 'x-5', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Plump Pig: chromatic diamond centered on Chromatic Ladder (`[3,5]`).
  // 6 spokes branch into Prism, Shading/Holo, Number-Diff/Same, Time/Streaks,
  // Color/Shape Purity, and Marks/Hints up to the sealed Grand Symphony apex.
  'Plump Pig': {
    roots: [[3, 5]],
    nodes: {
      'b1-1': ['High Note', 'delapouite/harp', 'Step 2 climbs deal +4 more damage; step 3 climbs deal +6 more damage.', { modifiers: { passiveTuning: { 'ladder.rung2Flat': 4, 'ladder.rung3Flat': 6 } } }, 1, [2, 4]],
      'b1-2': ['Vault Step', 'lorc/spiral-arrow', 'Jumping from 1 differing feature straight to 3 counts as a full step 3 climb.', tune('ladder.vaultSkip', 1), 2, [2, 2]],
      'b1-3': [
        'Prism Encore',
        'lorc/rainbow-star',
        'Step 3+ climbs gain +20% multiplier and boost your next match by ×1.25.',
        {
          modifiers: { passiveTuning: { 'ladder.rung3Mult': 0.20 } },
          rules: [on(T.ladderClimb(3), [E.times(1.25)], undefined, 'Prism Encore!')],
        },
        5,
        [2, 1],
      ],
      'b2-1': ['Mist Trot', 'lorc/layered-armor', 'Rung 3 climbs switch Shading ON for 8s (opening Rung 4!) and Holo 1.', rule(T.ladderClimb(3), [{ do: 'triggerShading', ms: 8000 }, E.convert('holo', 1)], undefined, 'Mist Trot!'), 1, [4, 4]],
      'b2-2': [
        'Glossy Coat',
        'delapouite/sparkles',
        'Climbing while Shading is ON deals +10 base and +15% Holo odds.',
        {
          modifiers: {
            conditionalDamage: [{ when: [C.shadingActive, C.ladderRungAtLeast(2)], amount: 10 }],
            holoChance: 15,
          },
        },
        2,
        [4, 2],
      ],
      'b2-3': ['Quadra Spectrum', 'lorc/crystal-shine', 'Step 4 climbs fire an Echo Match, Holo 2 cards, and add +2 evolution charge.', rule(T.ladderClimb(4), [E.autoSet, E.convert('holo', 2), E.chargeEvolutions(2)], undefined, 'Quadra!'), 5, [4, 1]],
      'b3-1': ['Split Count', 'delapouite/dice-six-faces-three', '1-2-3 Number climbs add +6 damage and +1 temporary Card Power to board.', rule(T.ladderClimb(2), [E.damage(6), E.empower(1)], [C.trait({ number: 'diff' })], 'Split Count!'), 1, [1, 5]],
      'b3-2': ['Solid Beat', 'lorc/cubes', 'Same-number matches with 1 differing feature deal +6 damage and give 1 wave Shield.', rule(T.manualSet, [E.damage(6), E.shield(1, 'wave')], [C.diffCount(1), C.trait({ number: 'same' })], 'Solid Beat!'), 2, [0, 4]],
      'b3-3': ['Numeric Triad', 'delapouite/rolling-dices', '1-2-3 climbs stamp +1 permanent Board-Slot Power on matched slots.', rule(T.ladderClimb(2), [E.empowerSlots(1, 'matched')], [C.trait({ number: 'diff' })], 'Triad!'), 4, [0, 2]],
      'b4-1': ['Trot Tempo', 'lorc/stopwatch', 'Every climb adds +1 Speed Combo step and powers up active evolutions.', rule(T.ladderClimb(2), [E.combo(1), E.extend(1500)]), 1, [5, 5]],
      'b4-2': [
        'Still Meadow',
        'lorc/hourglass',
        'Rung 3+ climbs freeze clock & foe 2s and add +2s clock (max +12s).',
        {
          rules: [
            on(T.ladderClimb(3), [E.freeze(2000)], undefined, 'Still Meadow!'),
            { trigger: T.ladderClimb(3), effects: [E.time(2)], maxPerFight: 6 },
          ],
        },
        2,
        [6, 4],
      ],
      'b4-3': [
        'Crescendo Rush',
        'lorc/power-lightning',
        'At Combo 3+, every climb charges evolutions (+1) and has a 50% chance to double next.',
        {
          rules: [
            on(T.ladderClimb(2), [E.chargeEvolutions(1)], [C.combo(3)], 'Crescendo!'),
            on(T.ladderClimb(2), [E.doubleNext], [C.combo(3), C.chance(50)]),
          ],
        },
        4,
        [6, 2],
      ],
      'b5-1': ['Pure Tone', 'delapouite/palette', 'Matches with 1 differing feature deal +6 damage and turn 1 card into Card Power.', rule(T.manualSet, [E.damage(6), E.convert('power', 1)], [C.diffCount(1)], 'Pure Tone!'), 1, [2, 6]],
      'b5-2': [
        'Chroma Grace',
        'lorc/flowers',
        'All-Same-Color or Shape repeats soften (×1.20 counter) & deal +4 base.',
        {
          modifiers: {
            conditionalMultiplier: [{ when: [C.pureColorOrShapeSet(true)], multiplier: 1.20 }],
            conditionalDamage: [{ when: [C.pureColorOrShapeSet()], amount: 4 }],
          },
        },
        3,
        [1, 7],
      ],
      'b5-3': ['Monochrome Trot', 'lorc/sun', 'Matches with 1 differing feature drop +3 coins and deal +8 extra damage.', rule(T.manualSet, [E.coins(3), E.damage(8)], [C.diffCount(1)], 'Monochrome!'), 4, [2, 9]],
      'b6-1': [
        'Glass Eye',
        'lorc/archery-target',
        'Every climb Marks 1 card; matching a Mark on a climb deals +10.',
        {
          rules: [
            on(T.ladderClimb(2), [E.mark(1)]),
            on(T.markedMatched, [E.damage(10)], [C.ladderRungAtLeast(2)], 'Glass Eye!'),
          ],
        },
        1,
        [4, 6],
      ],
      'b6-2': ['Tuning Bulb', 'lorc/light-bulb', 'Every 2nd Rung 3+ climb grants +1 Hint and +1 Grace.', { rules: [{ trigger: T.ladderClimb(3), everyNth: 2, effects: [E.hint(1), E.grace(1)], callout: 'Tuning Bulb!' }] }, 3, [5, 7]],
      'b6-3': [
        'Spotlight Sight',
        'lorc/third-eye',
        'Every held Hint adds +3 damage on climbs; Hinted climbs turn 1 card Holo.',
        {
          modifiers: { setDamagePerScale: [{ scale: 'heldHints', amount: 3, when: [C.ladderRungAtLeast(2)] }] },
          rules: [on(T.ladderClimb(2), [E.convert('holo', 1)], [C.hintedSet], 'Spotlight!')],
        },
        4,
        [4, 9],
      ],
      'x-1': ['Prism Focus', 'delapouite/prism', 'Step 2 climbs gain +10% multiplier and Rainbows gain +10% multiplier.', { modifiers: { passiveTuning: { 'ladder.rung2Mult': 0.10 }, rainbowMultiplierBonus: 0.10 } }, 3, [3, 3]],
      'x-2': ['Harmonic Count', 'delapouite/triangle-target', 'All-different shapes on a climb blast 2 random cards and deal +6.', rule(T.ladderClimb(2), [E.explode(A.random(2)), E.damage(6)], [C.trait({ allDiffShape: true })], 'Harmonic!'), 3, [1, 3]],
      'x-3': [
        'Shimmer Beat',
        'lorc/floating-crystal',
        'Bonus card climbs power up active evolutions and add +1s clock (max +10s).',
        {
          rules: [
            on(T.bonusCard, [E.extend(2000)], [C.ladderRungAtLeast(2)]),
            { trigger: T.bonusCard, when: [C.ladderRungAtLeast(2)], effects: [E.time(1)], maxPerFight: 10 },
          ],
        },
        3,
        [5, 3],
      ],
      'x-4': ['Clover Cushion', 'lorc/shining-heart', 'Every 3rd climb heals 1 heart and adds +2 temporary Card Power.', { rules: [{ trigger: T.ladderClimb(2), everyNth: 3, effects: [E.heal(1), E.empower(2)], callout: 'Clover!' }] }, 3, [0, 6]],
      'x-5': ['Echo Meadow', 'lorc/water-splash', 'Matching a Mark on Rung 2+ has a 35% chance to fire an Echo Match.', rule(T.markedMatched, [E.autoSet], [C.ladderRungAtLeast(2), C.chance(35)], 'Echo Meadow!'), 3, [6, 6]],
      'cap-1': [
        'Grand Symphony',
        'lorc/pig-face',
        'Going down in differences (3, 2, 1) also climbs (+8 & ×1.25); step 3+ fires Echo!',
        {
          modifiers: { passiveTuning: { 'ladder.reverseOctave': 1 } },
          rules: [on(T.ladderClimb(3), [E.autoSet], undefined, 'Symphony!')],
        },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'Crystal Prism',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Ladder climbs hit ×1.6 at step 2, ×2.4 at step 3+ & Rainbows +25%!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.frog': 1 },
          },
        },
        5,
        [3, 7],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['b1-1', 'x-1', 'b2-1'],
      ['b1-2', 'x-1', 'b2-2'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'x-2', 'b1-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'b2-2'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'glass-1', 'b6-1'],
      ['b5-2', 'glass-1', 'b6-2'],
      ['b3-1', 'x-4', 'b5-2'],
      ['b4-1', 'x-5', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Bandit Raccoon: domino mask & dual loops centered on Counterfeit Stamp (`[3,4]`).
  // 6 spokes branch into Graces, Destruction, Coins, Streaks/Echoes,
  // Marks/Hazards, and Hints/Shields up to the sealed Grand Heist apex.
  'Bandit Raccoon': {
    roots: [[3, 4]],
    nodes: {
      'b1-1': ['Spare Key', 'lorc/clover', 'Start each fight with +1 extra Grace; Stamp recharges 1 match sooner.', { modifiers: { passiveTuning: { 'contraband.startGraces': 1, 'contraband.stampEvery': -1 } } }, 1, [2, 3]],
      'b1-2': ['Loaded Sleeve', 'lorc/poker-hand', 'Contraband matches deal +3 extra damage for each Grace you hold.', rule(T.contrabandSet, [{ do: 'damage', amount: 3, per: 'grace' }], undefined, 'Loaded Sleeve!'), 2, [1, 2]],
      'b1-3': [
        'Master Forger',
        'delapouite/stamper',
        'Contraband matches gain +20% multiplier and have a 35% chance to keep Grace.',
        {
          modifiers: { passiveTuning: { 'contraband.mult': 0.20 } },
          rules: [on(T.contrabandSet, [E.grace(1)], [C.chance(35)], 'Forged!')],
        },
        5,
        [2, 1],
      ],
      'b2-1': ['Safe Cracker', 'lorc/sparky-bomb', 'Every Contraband match blasts the forged row and deals +4 damage.', rule(T.contrabandSet, [E.explode(A.matchedRow), E.damage(4)], undefined, 'Safe Cracker!'), 1, [4, 3]],
      'b2-2': ['Vault Charge', 'lorc/bright-explosion', 'Every 2nd Contraband match blasts a 2×2 block and adds +8 base damage.', { rules: [{ trigger: T.contrabandSet, everyNth: 2, effects: [E.explode(A.block(2, 2)), E.damage(8)], callout: 'Vault Charge!' }] }, 2, [5, 2]],
      'b2-3': [
        'Nitro Heist',
        'delapouite/dynamite',
        'Every blast has a 25% chance to print +1 Grace; lasers deal +6 more.',
        {
          rules: [
            on(T.weapon('explosion'), [E.grace(1)], [C.chance(25)], 'Nitro Grace!'),
            on(T.weapon('laser'), [E.damage(6)]),
          ],
        },
        5,
        [4, 1],
      ],
      'b3-1': ['Cutpurse', 'lorc/crown-coin', 'Every Contraband match steals +4 battle coins and turns 1 card Gold.', rule(T.contrabandSet, [E.coins(4), E.convert('gold', 1)], undefined, 'Cutpurse!'), 1, [2, 4]],
      'b3-2': ['Fence Ledger', 'delapouite/two-coins', 'Matches deal +1 damage per 5 battle coins held (max +14).', { modifiers: { setDamagePerScale: [{ scale: 'coinsDiv5', amount: 1, cap: 14 }] } }, 2, [1, 4]],
      'b3-3': [
        'Bail Bond',
        'delapouite/gold-stack',
        'Spend 15 coins once per fight to cancel a big bust; taking damage gives 1 wave Shield.',
        {
          modifiers: { passiveTuning: { 'contraband.bailBondCoins': 15 } },
          rules: [{ trigger: T.hurt, maxPerFight: 1, effects: [E.shield(1, 'wave')], callout: 'Bail Bond!' }],
        },
        4,
        [0, 3],
      ],
      'b4-1': [
        'Getaway Dash',
        'lorc/power-lightning',
        'Contraband matches add +2 Speed Combo steps and +1.5s clock (max +12s).',
        {
          rules: [
            on(T.contrabandSet, [E.combo(2)]),
            { trigger: T.contrabandSet, effects: [E.time(1.5)], maxPerFight: 8 },
          ],
        },
        1,
        [4, 4],
      ],
      'b4-2': [
        'Clean Alibi',
        'lorc/stopwatch',
        'Fast matches (<3.5s) deal +5 base and boost ×1.11 to offset Honest Tax.',
        {
          modifiers: {
            conditionalDamage: [{ when: [C.fastSet(3500)], amount: 5 }],
            conditionalMultiplier: [{ when: [C.fastSet(3500)], multiplier: 1.111 }],
          },
        },
        2,
        [5, 4],
      ],
      'b4-3': ['Double Cross', 'lorc/echo-ripples', 'Contraband matches have a 35% chance to fire an Echo Match & double trigger.', rule(T.contrabandSet, [E.autoSet, E.doubleNext], [C.chance(35)], 'Double Cross!'), 4, [6, 3]],
      'b5-1': [
        'Marked Goods',
        'lorc/archery-target',
        'Every Contraband match Marks 2 cards; forging a Mark deals +10 damage.',
        {
          rules: [
            on(T.contrabandSet, [E.mark(2)]),
            on(T.markedMatched, [E.damage(10)], [C.contrabandSet], 'Marked Goods!'),
          ],
        },
        1,
        [2, 5],
      ],
      'b5-2': ['Inside Job', 'lorc/time-bomb', 'Defusing a trap refunds 1 Grace (once per wave) and deals +12 damage.', { rules: [{ trigger: T.trapDefused, maxPerWave: 1, effects: [E.grace(1), E.damage(12)], callout: 'Inside Job!' }] }, 3, [1, 6]],
      'b5-3': ["Smuggler's Den", 'delapouite/mimic-chest', 'Contraband matches cleanse 1 Hazard and stamp +1 Board-Slot Power.', rule(T.contrabandSet, [E.cleanseOneHazard, E.empowerSlots(1, 'matched_one')], undefined, 'Smuggled!'), 4, [2, 8]],
      'b6-1': ['Casing', 'lorc/light-bulb', 'Using a Hint grants +1 Grace (up to 3 times per fight) and deals +6 damage.', { rules: [{ trigger: T.hintUsed, maxPerFight: 3, effects: [E.grace(1), E.damage(6)], callout: 'Casing!' }] }, 1, [4, 5]],
      'b6-2': ['Padded Coat', 'lorc/checked-shield', 'Contraband matches grant 1 wave Shield (up to twice per wave) to block busts.', { rules: [{ trigger: T.contrabandSet, maxPerWave: 2, effects: [E.shield(1, 'wave')], callout: 'Padded Coat!' }] }, 3, [5, 6]],
      'b6-3': ['Escape Artist', 'lorc/domino-mask', 'Overshield blocks grant +1 Grace, +1 Hint, and prime ×1.30 next match.', rule(T.shieldBlocked, [E.grace(1), E.hint(1), E.times(1.30)], undefined, 'Escape Artist!'), 4, [4, 8]],
      'x-1': [
        'Counterfeit Ink',
        'delapouite/sparkles',
        'Contraband matches deal +5 more base and have a 40% chance to Holo 1 card.',
        {
          modifiers: { passiveTuning: { 'contraband.flat': 5 } },
          rules: [on(T.contrabandSet, [E.convert('holo', 1)], [C.chance(40)], 'Ink Holo!')],
        },
        3,
        [3, 2],
      ],
      'x-2': [
        'Black Market',
        'lorc/swap-bag',
        'Matching a Mark or defusing a trap drops +4 coins; Marks add +2 Power.',
        {
          rules: [
            on(T.markedMatched, [E.coins(4), E.empower(2)], undefined, 'Black Market!'),
            on(T.trapDefused, [E.coins(4)]),
          ],
        },
        3,
        [0, 5],
      ],
      'x-3': ['Smoke Escape', 'darkzaitzev/smoke-bomb', 'Parrying recharges your Forgery Stamp and grants 1 wave Overshield.', { rules: [{ trigger: T.parry, maxPerWave: 2, effects: [E.rechargeStamp, E.shield(1, 'wave')], callout: 'Smoke Escape!' }] }, 3, [6, 5]],
      'x-4': ['Safe House', 'lorc/heart-bottle', 'Every 3rd Contraband match heals 1 heart and adds +2 Card Power to board.', { rules: [{ trigger: T.contrabandSet, everyNth: 3, effects: [E.heal(1), E.empower(2)], callout: 'Safe House!' }] }, 3, [3, 6]],
      'x-5': [
        'Golden Alibi',
        'lorc/trophy',
        'Honest Tax softens (+0.10×); wave openers drop +4 coins and +1 Hint.',
        {
          modifiers: { passiveTuning: { 'contraband.honestMult': 0.10 } },
          rules: [on(T.firstSetOfWave, [E.coins(4), E.hint(1)], undefined, 'Golden Alibi!')],
        },
        3,
        [3, 9],
      ],
      'cap-1': [
        'Grand Heist',
        'delapouite/raccoon-head',
        'Contraband matches blast a cross, fire Echo, and have 35% to keep Grace!',
        {
          rules: [
            on(T.contrabandSet, [E.explode(A.cross), E.autoSet], undefined, 'Grand Heist!'),
            on(T.contrabandSet, [E.grace(1)], [C.chance(35)]),
          ],
        },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'All-In Heist',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Contraband pays +8 coins, hits ×2.25 & +10% per 10 battle coins!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.raccoon': 1 },
          },
          rules: [on(T.contrabandSet, [E.coins(8)], undefined, 'All-In!')],
        },
        5,
        [3, 7],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['b1-2', 'x-1', 'b2-2'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'b1-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'b2-2'],
      ['b3-2', 'x-2', 'b5-2'],
      ['b4-2', 'x-3', 'b6-2'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'x-5', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'x-4', 'b6-1'],
      ['x-4', 'glass-1'],
      ['b5-2', 'glass-1', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Crafty Platypus: six-spoke star centered on Shell Game (`[3,4]`).
  // 6 spokes branch into Holo, Board-Power, Hints, Marks, Coins, and Streaks
  // across blind-chain & multi-shell sweeps up to the sealed Grand Shell Finale apex.
  'Crafty Platypus': {
    roots: [[3, 4]],
    nodes: {
      'b1-1': [
        'Pearl Sheen',
        'delapouite/sparkles',
        '+5% Holo card chance on dealt cards.',
        { modifiers: { holoChance: 5 } },
        1,
        [2, 3],
      ],
      'b1-2': [
        'Prism Shell',
        'lorc/rainbow-star',
        'Face-down matches turn 1 random card Holo.',
        rule(T.blindShellMatched(), [E.convert('holo', 1)], undefined, 'Prism Shell!'),
        2,
        [1, 2],
      ],
      'b1-3': [
        'Iridescent Chain',
        'lorc/crystal-shine',
        'At blind chain 2+, face-down matches hit ×1.4 and turn 1 card Holo.',
        {
          modifiers: {
            conditionalMultiplier: [{ when: [C.veiledInSetAtLeast(1), C.blindChainAtLeast(2)], multiplier: 1.40 }],
          },
          rules: [on(T.blindShellMatched(), [E.convert('holo', 1)], [C.blindChainAtLeast(2)], 'Iridescent!')],
        },
        5,
        [2, 1],
      ],
      'b2-1': [
        'Memory Slots',
        'lorc/anvil-impact',
        'Face-down matches stamp +2 permanent Board-Slot Power on matched spots.',
        rule(T.blindShellMatched(), [E.empowerSlots(2, 'matched')], undefined, 'Memory Slots!'),
        1,
        [4, 3],
      ],
      'b2-2': [
        'Double Sweep',
        'lorc/anvil',
        'Matching 2+ face-down cards at once adds +2 Card Power to the board.',
        rule(T.blindShellMatched(2), [E.empower(2)], undefined, 'Double Sweep!'),
        2,
        [5, 2],
      ],
      'b2-3': [
        'Shell Momentum',
        'lorc/two-shadows',
        'Face-down chain steps grow +15% stronger per consecutive match.',
        tune('mimic.blindChainStep', 0.15),
        5,
        [4, 1],
      ],
      'b3-1': [
        'Sharp Eye',
        'lorc/light-bulb',
        'Using a Hint X-Rays all face-down cards for 4s.',
        rule(T.hintUsed, [E.revealShells(4000, 0)], undefined, 'X-Ray!'),
        1,
        [2, 4],
      ],
      'b3-2': [
        'Photographic Peek',
        'lorc/eyeball',
        'New face-down cards flash face-up +1.5s longer before flipping.',
        tune('mimic.shellFlashMs', 1500),
        2,
        [1, 4],
      ],
      'b3-3': [
        'Card Shark Peek',
        'lorc/third-eye',
        'Every 3rd match X-Rays face-down cards for 2.5s and adds +1 Card Power.',
        { rules: [{ trigger: T.nth(3), effects: [E.revealShells(2500, 1)], callout: 'X-Ray!' }] },
        4,
        [0, 5],
      ],
      'b4-1': [
        'Shell Mark',
        'lorc/archery-target',
        'Face-down matches Mark 1 random card and deal +4 bonus damage.',
        rule(T.blindShellMatched(), [E.mark(1), E.damage(4)], undefined, 'Shell Mark!'),
        1,
        [4, 4],
      ],
      'b4-2': [
        'Marked Shell',
        'delapouite/wanted-reward',
        'Matching a face-down card with a Marked card hits ×1.25 damage.',
        {
          modifiers: {
            conditionalMultiplier: [{ when: [C.veiledInSetAtLeast(1), C.cardInSet('marked')], multiplier: 1.25 }],
          },
        },
        2,
        [5, 4],
      ],
      'b4-3': [
        'Bounty Sweep',
        'delapouite/pinata',
        'Matching 2+ face-down cards at once Marks 2 cards and deals +14 damage.',
        rule(T.blindShellMatched(2), [E.mark(2), E.damage(14)], undefined, 'Bounty Sweep!'),
        4,
        [6, 5],
      ],
      'b5-1': [
        'Three-Card Monte',
        'lorc/crown-coin',
        'Face-down matches award +2 battle coins.',
        rule(T.blindShellMatched(), [E.coins(2)], undefined, 'Monte!'),
        1,
        [2, 5],
      ],
      'b5-2': [
        'Double Hustle',
        'delapouite/two-coins',
        'Matching 2+ face-down cards at once awards +5 bonus coins.',
        rule(T.blindShellMatched(2), [E.coins(5)], undefined, 'Jackpot!'),
        3,
        [1, 7],
      ],
      'b5-3': [
        'Shell Hustle',
        'delapouite/coins-pile',
        'At blind chain 2+, face-down matches add +1 damage per 5 coins (max +15).',
        rule(
          T.blindShellMatched(),
          [{ do: 'damage', amount: 1, per: 'coinsDiv5', cap: 15 }],
          [C.blindChainAtLeast(2)],
          'Shell Hustle!'
        ),
        4,
        [2, 9],
      ],
      'b6-1': [
        'Chain Rhythm',
        'lorc/stopwatch',
        'Combo window +2s, and face-down matches add +1 Combo step.',
        {
          modifiers: { passiveTuning: { 'combo.windowMs': 2000 } },
          rules: [on(T.blindShellMatched(), [E.combo(1)])],
        },
        1,
        [4, 5],
      ],
      'b6-2': [
        'Safety Net',
        'lorc/checked-shield',
        'Your first skipped face-down match each wave keeps your blind chain intact.',
        tune('mimic.chainKeepSkip', 1),
        3,
        [5, 7],
      ],
      'b6-3': [
        'Chain Master',
        'lorc/hourglass',
        'At blind chain 3+, face-down matches add +2s to the clock (max +20s).',
        {
          rules: [
            {
              trigger: T.blindShellMatched(),
              when: [C.blindChainAtLeast(3)],
              effects: [E.time(2)],
              maxPerFight: 10,
              callout: 'Chain Time!',
            },
          ],
        },
        4,
        [4, 9],
      ],
      'x-1': [
        'Deep Chain',
        'lorc/mirror-mirror',
        'Face-down chain steps rise +15% more, but wrong face-down guesses cost +2s.',
        { modifiers: { passiveTuning: { 'mimic.blindChainStep': 0.15, 'mimic.veiledMistakeSec': 2 } } },
        3,
        [3, 2],
      ],
      'x-2': [
        'Board Sweeper',
        'delapouite/card-joker',
        'Matching 2+ face-down cards adds +35% damage for each extra face-down card.',
        tune('mimic.multiShellStep', 0.35),
        3,
        [0, 3],
      ],
      'x-3': [
        'Fog Diver',
        'lorc/lantern-flame',
        'Fog Lantern cards act as face-down shells; face-down matches X-Ray 1s.',
        {
          modifiers: { passiveTuning: { 'mimic.fogAsShell': 1 } },
          rules: [on(T.blindShellMatched(), [E.revealShells(1000, 0)], undefined, 'Fog Peek!')],
        },
        3,
        [6, 3],
      ],
      'x-4': [
        'Quick Peek',
        'lorc/drama-masks',
        'Each wave starts with 2 flashed face-down cards; face-down matches hit +25%.',
        {
          modifiers: {
            passiveTuning: { 'mimic.waveStartShells': 2 },
            conditionalMultiplier: [{ when: [C.veiledInSetAtLeast(1)], multiplier: 1.25 }],
          },
        },
        3,
        [3, 6],
      ],
      'x-5': [
        'Steady Flash',
        'lorc/shining-heart',
        'Face-down cards flash +1s longer; every 3rd face-down match heals 1 heart.',
        {
          modifiers: { passiveTuning: { 'mimic.shellFlashMs': 1000 } },
          rules: [{ trigger: T.blindShellMatched(), everyNth: 3, effects: [E.heal(1)], callout: 'Shell Mend!' }],
        },
        3,
        [3, 8],
      ],
      'cap-1': [
        'Grand Shell Finale',
        'ui/platypus',
        'At blind chain 2+, face-down matches fire an Echo Match and X-Ray shells for 2s.',
        {
          rules: [
            on(
              T.blindShellMatched(),
              [E.autoSet, E.revealShells(2000, 0)],
              [C.blindChainAtLeast(2)],
              'Grand Finale!'
            ),
          ],
        },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'Glass Illusion',
        'lorc/glass-heart',
        'Max 1 Heart. Face-down chain steps add +60% each; 2+ face-down cards hit ×1.5.',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.octopus': 1 },
          },
        },
        5,
        [3, 7],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['b1-2', 'x-1', 'b2-2'],
      ['b1-2', 'x-2', 'b3-2'],
      ['b2-2', 'x-3', 'b4-2'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'b5-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'b6-2'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'x-5', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'x-4', 'b6-1'],
      ['x-4', 'glass-1', 'x-5'],
      ['b5-2', 'glass-1', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Chill Capybara: voltaic web centered on Voltaic Storm (`[3,2]`).
  // 6 spokes branch into Bolt/Shading, Prism/Holo, Shields/Vitality, Time,
  // Links/Destruction, and Hints/Board-Wipe down to the sealed storm apex.
  'Chill Capybara': {
    roots: [[3, 2]],
    nodes: {
      'b1-1': ['Static Spark', 'sbed/electric', '+15% Bolt odds outside a Storm; Tier 1 and Tier 2 Storms gain +5 and +8 damage.', { modifiers: { passiveTuning: { 'storm.boltBiasPct': 15, 'storm.tier1Flat': 5, 'storm.tier2Flat': 8 } } }, 1, [2, 3]],
      'b1-2': ['Bolt Socket', 'lorc/lightning-arc', 'All-Bolt matches stamp +1 permanent Board-Slot Power on matched slots.', rule(T.set, [E.empowerSlots(1, 'matched')], [C.boltSet], 'Bolt Socket!'), 2, [2, 5]],
      'b1-3': [
        'Supercell Core',
        'lorc/thunder-struck',
        'Tier 1 and Tier 2 Storms gain +20% multiplier; entering Storm makes 1 Bolt Holo.',
        {
          modifiers: { passiveTuning: { 'storm.tier1Mult': 0.20, 'storm.tier2Mult': 0.20 } },
          rules: [
            on(
              T.stormChanged('start'),
              [{ do: 'transformBoardCards', target: 'random', count: 1, toShape: 'squiggle', makeHolo: true }],
              undefined,
              'Supercell!'
            ),
          ],
        },
        5,
        [2, 7],
      ],
      'b2-1': ['Prism Cloud', 'lorc/rainbow-star', 'Rainbows during Storm deal +12 damage and turn 1 card Holo.', rule(T.rainbow, [E.damage(12), E.convert('holo', 1)], [C.stormTierAtLeast(1)], 'Prism Cloud!'), 1, [4, 3]],
      'b2-2': [
        'Storm Whisker',
        'delapouite/sparkles',
        'Holo matches satisfy Storm even if Hinted; Storm bonus cards deal +8.',
        {
          modifiers: { passiveTuning: { 'storm.holoSatisfiesHinted': 1 } },
          rules: [on(T.bonusCard, [E.damage(8)], [C.stormTierAtLeast(1)], 'Glow!')],
        },
        2,
        [4, 5],
      ],
      'b2-3': [
        'Refraction Storm',
        'delapouite/prism',
        'During Tier 2 Storm, Rainbows deal ×1.3 damage and turn 2 cards Holo.',
        {
          modifiers: { conditionalMultiplier: [{ when: [C.stormTierAtLeast(2), C.rainbowSet], multiplier: 1.30 }] },
          rules: [on(T.rainbow, [E.convert('holo', 2)], [C.stormTierAtLeast(2)], 'Refraction!')],
        },
        5,
        [4, 7],
      ],
      'b3-1': ['Insulated Coat', 'lorc/checked-shield', 'Entering Storm grants 1 wave Overshield (absorbs Lightning Backlash!).', rule(T.stormChanged('start'), [E.shield(1, 'wave')], undefined, 'Insulated!'), 1, [1, 2]],
      'b3-2': ['Voltaic Pulse', 'lorc/shining-heart', 'Satisfying a Tier 2 Storm heals 1 heart and grants 1 wave Overshield.', rule(T.stormChanged('satisfied'), [E.heal(1), E.shield(1, 'wave')], [C.stormTierAtLeast(2)], 'Voltaic Pulse!'), 2, [0, 3]],
      'b3-3': ['Grounded Aegis', 'lorc/eye-shield', 'Overshield blocks extend Storm +4s, satisfy the timer, and deal +14.', rule(T.shieldBlocked, [E.extendStorm(4000, true), E.damage(14)], undefined, 'Grounded!'), 4, [0, 5]],
      'b4-1': [
        'Eye of the Storm',
        'lorc/hourglass',
        'Storm timer lasts +2.5s longer; satisfying adds +2s clock (max +14s).',
        {
          modifiers: { passiveTuning: { 'storm.durationMs': 2500 } },
          rules: [{ trigger: T.stormChanged('satisfied'), effects: [E.time(2)], maxPerFight: 7 }],
        },
        1,
        [5, 2],
      ],
      'b4-2': ['Storm Front', 'lorc/time-trap', 'Matches during a Storm power up your active weapon evolutions.', rule(T.set, [E.extend(2000)], [C.stormTierAtLeast(1)]), 2, [6, 3]],
      'b4-3': ['Chrono Tempest', 'delapouite/time-synchronization', 'Reaching Tier 2 Storm freezes the foe and clock 3s and charges evolutions (+1).', rule(T.stormChanged('escalate'), [E.freeze(3000), E.chargeEvolutions(1)], undefined, 'Chrono Tempest!'), 4, [6, 5]],
      'b5-1': ['Arc Tether', 'lorc/linked-rings', 'Entering Storm Links 2 cards and blasts 1 random card.', rule(T.stormChanged('start'), [E.link(1), E.explode(A.random(1))], undefined, 'Arc Tether!'), 1, [2, 1]],
      'b5-2': [
        'Grounding Zap',
        'lorc/tesla-coil',
        'Finishing a Storm safely blasts a row and deals +14 damage (+28 at Tier 2).',
        {
          rules: [
            on(T.stormChanged('end'), [E.explode(A.row), E.damage(14)], undefined, 'Grounding Zap!'),
            on(T.stormChanged('end'), [E.damage(14)], [C.stormTierAtLeast(2)]),
          ],
        },
        3,
        [1, 0],
      ],
      'b5-3': ['Chain Surge', 'lorc/lightning-branches', 'Escalating to Tier 2 snaps all Links for +10 each & blasts 2×2.', rule(T.stormChanged('escalate'), [{ do: 'snapAllLinks', damagePerLink: 10 }, E.explode(A.block(2, 2))], undefined, 'Chain Surge!'), 4, [0, 1]],
      'b6-1': [
        'Sonar Beacon',
        'lorc/light-bulb',
        'Wave start grants +1 Hint; Hinted matches during a Storm still deal +10 damage.',
        {
          modifiers: { conditionalDamage: [{ when: [C.stormTierAtLeast(1), C.hintedSet], amount: 10 }] },
          rules: [on(T.waveStart, [E.hint(1)])],
        },
        1,
        [4, 1],
      ],
      'b6-2': [
        'Cloudburst',
        'lorc/big-wave',
        'Making an unhinted Storm match grants +1 Hint (up to 3 times) and +3 coins.',
        {
          rules: [
            { trigger: T.stormChanged('satisfied'), maxPerFight: 3, effects: [E.hint(1)], callout: 'Cloudburst!' },
            on(T.stormChanged('satisfied'), [E.coins(3)]),
          ],
        },
        3,
        [5, 0],
      ],
      'b6-3': ['Monsoon Wipe', 'skoll/nuclear-bomb', 'Ending a satisfied Tier 2 Storm triggers a clean Board Wipe & +1 Hint.', rule(T.stormChanged('end'), [E.cleanse, E.hint(1)], [C.stormTierAtLeast(2)], 'Monsoon!'), 4, [6, 1]],
      'x-1': ['Lightning Rod', 'lorc/shield-reflect', 'Parrying during a Storm adds +4s to Storm, blasts 2 cards, and deals +10 damage.', rule(T.parry, [E.extendStorm(4000), E.explode(A.random(2)), E.damage(10)], [C.stormTierAtLeast(1)], 'Lightning Rod!'), 3, [3, 0]],
      'x-2': ['Charged Ripple', 'lorc/anvil', 'Every Storm match adds +2 temporary Card Power to all board cards.', rule(T.set, [E.empower(2)], [C.stormTierAtLeast(1)]), 3, [1, 4]],
      'x-3': [
        'Surge Rhythm',
        'lorc/power-lightning',
        'Every Storm match adds +1 Speed Combo step & 25% to double next trigger.',
        {
          rules: [
            on(T.set, [E.combo(1)], [C.stormTierAtLeast(1)]),
            on(T.set, [E.doubleNext], [C.stormTierAtLeast(1), C.chance(25)]),
          ],
        },
        3,
        [5, 4],
      ],
      'x-4': [
        'Calm Current',
        'sbed/water-drop',
        'Calm Damper softens (+0.10×); All-Bolt matches deal +6 even while Calm.',
        {
          modifiers: {
            passiveTuning: { 'storm.calmMult': 0.10 },
            conditionalDamage: [{ when: [C.boltSet], amount: 6 }],
          },
        },
        3,
        [3, 4],
      ],
      'x-5': ['Volt Echo', 'lorc/echo-ripples', 'Satisfying Tier 2 Storm has a 50% chance to fire an Echo Match.', rule(T.stormChanged('satisfied'), [E.autoSet], [C.stormTierAtLeast(2), C.chance(50)], 'Volt Echo!'), 3, [3, 6]],
      'cap-1': [
        'Calm Cataclysm',
        'caro-asercion/capybara',
        'All-Bolt matches at Tier 2 fire Echo & cross blast; Calm penalty gone!',
        {
          modifiers: { passiveTuning: { 'storm.calmMult': 0.55 } },
          rules: [on(T.set, [E.autoSet, E.explode(A.cross)], [C.stormTierAtLeast(2), C.boltSet], 'Cataclysm!')],
        },
        6,
        [3, 9],
        'sealed',
      ],
      'glass-1': [
        'Glass Lightning',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Storm matches hit ×1.85 (×2.6 at Tier 2) & All-Bolt adds +30%!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.jellyfish': 1 },
          },
        },
        5,
        [3, 1],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['P1', 'glass-1', 'x-1'],
      ['b5-1', 'glass-1', 'b6-1'],
      ['b1-1', 'x-4', 'b2-1'],
      ['b1-2', 'x-4', 'b2-2'],
      ['b1-2', 'x-5', 'b2-2'],
      ['b1-3', 'x-5', 'b2-3'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'x-2', 'b1-2'],
      ['b3-2', 'x-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'b2-2'],
      ['b4-2', 'x-3'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'b3-1'],
      ['P1', 'b6-1', 'b6-2', 'b6-3', 'b4-1'],
      ['b5-2', 'x-1', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Sleepy Sloth: cozy ambush web centered on Slow Stretch (`[3,4]`).
  // 6 spokes branch into Streaks, Parries, Time, Echoes, Destruction/Board-Wipe,
  // and Shields/Vitality/Max-Hearts up to the sealed Wide Awake apex.
  'Sleepy Sloth': {
    roots: [[3, 4]],
    nodes: {
      'b1-1': [
        'Quick Claws',
        'lorc/claw-slashes',
        'Chain window lasts +0.5s longer; your 2nd chain match adds +2 Combo steps.',
        {
          modifiers: { passiveTuning: { 'viper.chainWindowMs': 500 } },
          rules: [on(T.viperStrike(2), [E.combo(2)])],
        },
        1,
        [2, 3],
      ],
      'b1-2': [
        'Wake-Up Surge',
        'lorc/power-lightning',
        'Your 2nd chain match deals +8 damage; at Combo 3+, your 3rd match deals ×1.15.',
        {
          modifiers: { conditionalMultiplier: [{ when: [C.combo(3), C.viperStep(3)], multiplier: 1.15 }] },
          rules: [on(T.viperStrike(2), [E.damage(8)], undefined, 'Wake-Up Surge!')],
        },
        2,
        [1, 2],
      ],
      'b1-3': [
        'Claw Flurry',
        'lorc/wolverine-claws',
        'Your 3rd chain match gains +25% multiplier and boosts your next match by ×1.25!',
        {
          modifiers: { passiveTuning: { 'viper.thirdStrikeMult': 0.25 } },
          rules: [on(T.viperStrike(3), [E.times(1.25)], undefined, 'Claw Flurry!')],
        },
        5,
        [2, 1],
      ],
      'b2-1': [
        'Sleepy Reflex',
        'lorc/shield-reflect',
        'Nap Charge builds 2× faster during foe wind-up; Parries deal +8 damage.',
        {
          modifiers: { passiveTuning: { 'viper.windupDoubleCoil': 1 } },
          rules: [on(T.parry, [E.damage(8)], undefined, 'Sleepy Reflex!')],
        },
        1,
        [4, 3],
      ],
      'b2-2': ['Claw Riposte', 'lorc/sword-clash', 'Parrying extends Stagger +2s and widens your chain window by +2.0s.', rule(T.parry, [{ do: 'extendStagger', ms: 2000 }, E.extendViperChain(2000)], undefined, 'Claw Riposte!'), 2, [5, 2]],
      'b2-3': [
        'Heavy Swipe',
        'lorc/fist',
        'Staggered 2nd and 3rd chain matches deal +14 damage and charge evolutions (+1).',
        {
          rules: [
            on(T.viperStrike(2), [E.damage(14), E.chargeEvolutions(1)], [C.staggered], 'Heavy Swipe!'),
            on(T.viperStrike(3), [E.damage(14), E.chargeEvolutions(1)], [C.staggered], 'Heavy Swipe!'),
          ],
        },
        5,
        [4, 1],
      ],
      'b3-1': [
        'Power Nap',
        'lorc/hourglass',
        'Nap Charge maxes 1.5s sooner; 1st match at ×1.35+ charge deals +6 damage.',
        {
          modifiers: {
            passiveTuning: { 'viper.coilChargeMs': -1500 },
            conditionalDamage: [{ when: [C.viperStep(1), C.viperCoilAtLeast(1.35)], amount: 6 }],
          },
        },
        1,
        [2, 4],
      ],
      'b3-2': ['Chill Snooze', 'lorc/snowflake-1', '3rd chain matches freeze foe & clock 2.5s so Nap Charge builds calmly.', rule(T.viperStrike(3), [E.freeze(2500)], undefined, 'Chill Snooze!'), 2, [1, 4]],
      'b3-3': [
        'Timeless Nap',
        'lorc/sands-of-time',
        'Every 3rd chain match adds +2s clock (max +12s) and powers up active evolutions.',
        {
          rules: [
            { trigger: T.viperStrike(3), effects: [E.time(2)], maxPerFight: 6 },
            on(T.viperStrike(3), [E.extend(3000)], undefined, 'Timeless Nap!'),
          ],
        },
        4,
        [0, 3],
      ],
      'b4-1': [
        'Sleepwalk Echo',
        'lorc/echo-ripples',
        'Echo Matches satisfy the 3s follow-up rule and extend the window +1.5s.',
        {
          modifiers: { passiveTuning: { 'viper.echoSatisfiesChain': 1 } },
          rules: [on(T.echoSet, [E.extendViperChain(1500)], undefined, 'Sleepwalk!')],
        },
        1,
        [4, 4],
      ],
      'b4-2': ['Double Stretch', 'lorc/lightning-helix', 'Your 2nd chain match has a 35% chance to double your next weapon trigger.', rule(T.viperStrike(2), [E.doubleNext], [C.chance(35)], 'Double Stretch!'), 2, [5, 4]],
      'b4-3': ['Dream Burst', 'lorc/ghost', '3rd chain matches have a 50% chance to fire an Echo Match & double trigger.', rule(T.viperStrike(3), [E.autoSet, E.doubleNext], [C.chance(50)], 'Dream Burst!'), 4, [6, 3]],
      'b5-1': [
        'Branch Drop',
        'lorc/bright-explosion',
        '2nd chain match blasts 2 random cards; 1st match at ×1.35+ charge blasts 1.',
        {
          rules: [
            on(T.viperStrike(2), [E.explode(A.random(2))], undefined, 'Branch Drop!'),
            on(T.viperStrike(1), [E.explode(A.random(1))], [C.viperCoilAtLeast(1.35)]),
          ],
        },
        1,
        [2, 5],
      ],
      'b5-2': ['Cross Swipe', 'lorc/sparky-bomb', '3rd chain matches blast a full cross and ricochet 2 random cards.', rule(T.viperStrike(3), [E.explode(A.cross), E.ricochet(2)], undefined, 'Cross Swipe!'), 3, [1, 6]],
      'b5-3': ['Canopy Sweep', 'skoll/nuclear-bomb', 'Every 2nd 3rd-chain match triggers a Board Wipe & +2 Board-Slot Power.', { rules: [{ trigger: T.viperStrike(3), everyNth: 2, effects: [E.cleanse, E.empowerSlots(2, 'matched_one')], callout: 'Canopy Sweep!' }] }, 4, [2, 8]],
      'b6-1': ['Cozy Blanket', 'lorc/checked-shield', '1st match at max Nap Charge grants 1 wave Shield (up to twice per wave).', { rules: [{ trigger: T.viperStrike(1), when: [C.viperCoilAtLeast(1.48)], maxPerWave: 2, effects: [E.shield(1, 'wave')], callout: 'Cozy Blanket!' }] }, 1, [4, 5]],
      'b6-2': [
        'Rested Heart',
        'lorc/shining-heart',
        '3rd chain matches drop +4 coins and have a 50% chance to heal 1 heart.',
        {
          rules: [
            on(T.viperStrike(3), [E.heal(1)], [C.chance(50)], 'Rested Heart!'),
            on(T.viperStrike(3), [E.coins(4)]),
          ],
        },
        3,
        [5, 6],
      ],
      'b6-3': [
        'Thick Moss',
        'zeromancer/heart-plus',
        'Overshield blocks deal +12, add +1 Max Heart once, and max Nap Charge.',
        {
          modifiers: { passiveTuning: { 'viper.shieldFullCoil': 1 } },
          rules: [on(T.shieldBlocked, [E.damage(12), E.emptyHeart(1, true, 1)], undefined, 'Thick Moss!')],
        },
        4,
        [4, 8],
      ],
      'x-1': [
        'Lazy Aim',
        'lorc/archery-target',
        '1st chain match Marks 2 cards; matching a Mark deals +12 & turns 1 Holo.',
        {
          rules: [
            on(T.viperStrike(1), [E.mark(2)]),
            on(T.markedMatched, [E.damage(12), E.convert('holo', 1)], undefined, 'Lazy Aim!'),
          ],
        },
        3,
        [3, 2],
      ],
      'x-2': [
        'Campfire Nap',
        'lorc/campfire',
        '2nd chain match ignites 2 cards; 3rd chain match ignites a full row.',
        {
          rules: [
            on(T.viperStrike(2), [E.ignite(2)], undefined, 'Warm Spark!'),
            on(T.viperStrike(3), [E.ignite(3, 'row')], undefined, 'Warm Row!'),
          ],
        },
        3,
        [0, 5],
      ],
      'x-3': [
        'Vine Link',
        'lorc/linked-rings',
        '1st chain match Links 2 cards; 2nd chain match adds +2 Card Power to board.',
        {
          rules: [
            on(T.viperStrike(1), [E.link(1)]),
            on(T.viperStrike(2), [E.empower(2)], undefined, 'Vine Link!'),
          ],
        },
        3,
        [6, 5],
      ],
      'x-4': ['Canopy Peek', 'lorc/light-bulb', 'Every 2nd 3-match chain grants +1 Hint and +1 Grace (up to 3 times).', { rules: [{ trigger: T.viperStrike(3), everyNth: 2, maxPerFight: 3, effects: [E.hint(1), E.grace(1)], callout: 'Canopy Peek!' }] }, 3, [3, 6]],
      'x-5': ['Prism Stretch', 'lorc/rainbow-star', 'Rainbows deal +12 damage and extend any active chain window by +1.5s.', rule(T.rainbow, [E.damage(12), E.extendViperChain(1500)], undefined, 'Prism Stretch!'), 3, [3, 9]],
      'cap-1': [
        'Wide Awake',
        'caro-asercion/sloth',
        'Max Nap Charge rises +0.25×; 3rd match opens an optional ×2.5 4th match!',
        { modifiers: { passiveTuning: { 'viper.coilMaxMult': 0.25, 'viper.fourthStrikeMult': 2.50 } } },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'Glass Hammock',
        'lorc/glass-heart',
        'Max Hearts locked at 1. Max Nap hits ×1.8, 2nd chain ×1.75, 3rd chain ×2.5!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.viper': 1 },
          },
        },
        5,
        [3, 7],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['b1-2', 'x-1', 'b2-2'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'b1-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'b2-2'],
      ['b3-2', 'x-2', 'b5-2'],
      ['b4-2', 'x-3', 'b6-2'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'x-5', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'x-4', 'b6-1'],
      ['x-4', 'glass-1'],
      ['b5-2', 'glass-1', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // March Hare: tall rabbit ears & metronome base centered on The 4/4 Pocket (`[3,5]`).
  // 6 spokes branch into Streaks, Echoes, Time, Parries/Shields, Board-Power/Coins,
  // and Prism/Bolt/1-2-3 up to the sealed Grand Crescendo apex.
  'March Hare': {
    roots: [[3, 5]],
    nodes: {
      'b1-1': [
        'Steady Cadence',
        'delapouite/speedometer',
        'Beat window widens both ways (-0.5s/+0.9s); on-beat matches add +1 Combo.',
        {
          modifiers: { passiveTuning: { 'beat.minMs': -500, 'beat.maxMs': 900 } },
          rules: [on(T.onBeat(), [E.combo(1)])],
        },
        1,
        [2, 4],
      ],
      'b1-2': [
        'Double-Time',
        'lorc/power-lightning',
        'Unlocks a quick 0.9–1.3s Half-Beat window that adds +2 Harmony and +6 damage!',
        {
          modifiers: {
            passiveTuning: { 'beat.halfBeatEnabled': 1 },
            conditionalDamage: [{ when: [C.fastSet(1300), C.harmonyAtLeast(1)], amount: 6 }],
          },
        },
        2,
        [2, 2],
      ],
      'b1-3': ['Virtuoso Tempo', 'delapouite/metronome', 'Max Harmony rises by +1 step, and each Harmony step adds +1 extra damage.', { modifiers: { passiveTuning: { 'beat.maxStacks': 1, 'beat.flatPerStack': 1 } } }, 5, [2, 0]],
      'b2-1': [
        'Resonance Beat',
        'lorc/echo-ripples',
        'Every 4th on-beat match fires an Echo Match; Echoes deal +3 damage per Harmony.',
        {
          rules: [
            { trigger: T.onBeat(), everyNth: 4, effects: [E.autoSet], callout: 'Resonance!' },
            on(T.echoSet, [{ do: 'damage', amount: 3, per: 'harmony' }]),
          ],
        },
        1,
        [4, 4],
      ],
      'b2-2': ['Echo Downbeat', 'lorc/lightning-helix', 'At Harmony 3+, every On-Beat has a 35% chance to fire an Echo Match.', rule(T.onBeat(3), [E.autoSet], [C.chance(35)], 'Downbeat!'), 2, [4, 2]],
      'b2-3': [
        'Encore Cadence',
        'delapouite/trumpet-flag',
        'At Peak Harmony (4+ stacks), EVERY on-beat doubles next trigger & hits +10!',
        {
          modifiers: { passiveTuning: { 'beat.everyPeakDoubles': 1 } },
          rules: [on(T.onBeat(4), [E.damage(10)], undefined, 'Encore!')],
        },
        5,
        [4, 0],
      ],
      'b3-1': [
        'Keep Time',
        'lorc/hourglass',
        'Every on-beat match adds +1s clock (max +14s) and powers up active evolutions.',
        {
          rules: [
            { trigger: T.onBeat(), effects: [E.time(1)], maxPerFight: 14 },
            on(T.onBeat(), [E.extend(1500)]),
          ],
        },
        1,
        [1, 5],
      ],
      'b3-2': ['Fermata Hold', 'lorc/snowflake-1', 'Every 3rd On-Beat at Harmony 3+ freezes foe 2s while Beat stays green.', { rules: [{ trigger: T.onBeat(3), everyNth: 3, effects: [E.freeze(2000)], callout: 'Fermata!' }] }, 2, [0, 4]],
      'b3-3': ['Chrono Baton', 'delapouite/time-synchronization', 'Every 4th On-Beat advances all charging weapon evolutions by +1 tick.', { rules: [{ trigger: T.onBeat(), everyNth: 4, effects: [E.chargeEvolutions(1)], callout: 'Baton!' }] }, 4, [0, 2]],
      'b4-1': [
        'Syncopation',
        'lorc/shield-reflect',
        'ANY Parry counts as On-Beat (+2 Harmony) and grants 1 wave Overshield.',
        {
          modifiers: { passiveTuning: { 'beat.anyParryOnBeat': 1 } },
          rules: [on(T.parry, [E.addHarmony(2), E.shield(1, 'wave')], undefined, 'Syncopated!')],
        },
        1,
        [5, 5],
      ],
      'b4-2': [
        'Rest Measure',
        'lorc/checked-shield',
        'On-beat Rainbow matches (all 3 colors) give 1 wave Shield & forgive 1 off-beat!',
        {
          modifiers: { passiveTuning: { 'beat.rainbowFermata': 1 } },
          rules: [on(T.rainbow, [E.shield(1, 'wave')], [C.harmonyAtLeast(1)], 'Rest Measure!')],
        },
        2,
        [6, 4],
      ],
      'b4-3': ['Counter Measure', 'lorc/sword-clash', 'Staggered On-Beat matches deal +12 base and prime ×1.25 next match.', rule(T.onBeat(), [E.damage(12), E.times(1.25)], [C.staggered], 'Counter!'), 4, [6, 2]],
      'b5-1': [
        'Drum Major',
        'delapouite/drum',
        'Every On-Beat adds +1 Card Power to board (+2 at Harmony 3+).',
        {
          rules: [
            on(T.onBeat(), [E.empower(1)]),
            on(T.onBeat(3), [E.empower(1)]),
          ],
        },
        1,
        [2, 6],
      ],
      'b5-2': [
        'Brass Tip',
        'lorc/crown-coin',
        'Every On-Beat drops +2 battle coins; Harmony 4+ turns 1 card Gold.',
        {
          rules: [
            on(T.onBeat(), [E.coins(2)]),
            on(T.onBeat(4), [E.convert('gold', 1)], undefined, 'Brass Tip!'),
          ],
        },
        3,
        [1, 7],
      ],
      'b5-3': ['Stamped Stage', 'lorc/anvil-impact', 'At Harmony 4+, On-Beat stamps +1 permanent Board-Slot Power on slots.', rule(T.onBeat(4), [E.empowerSlots(1, 'matched')], undefined, 'Stamped!'), 4, [1, 9]],
      'b6-1': ['Polyrhythm', 'lorc/rainbow-star', 'On-beat Rainbow matches (all 3 colors) add +2 Harmony and turn 1 card Holo.', rule(T.rainbow, [E.addHarmony(2), E.convert('holo', 1)], [C.harmonyAtLeast(1)], 'Polyrhythm!'), 1, [4, 6]],
      'b6-2': [
        'Waltz Count',
        'delapouite/dice-six-faces-three',
        'On-beat 1-2-3 or All-Bolt matches deal +10 damage and charge evolutions (+1).',
        {
          rules: [
            on(T.onBeat(), [E.damage(10), E.chargeEvolutions(1)], [C.trait({ number: 'diff' })], 'Waltz!'),
            on(T.onBeat(), [E.damage(10), E.chargeEvolutions(1)], [C.boltSet], 'Waltz!'),
          ],
        },
        3,
        [5, 7],
      ],
      'b6-3': [
        'Harmonic Arc',
        'lorc/hunting-horn',
        'At 3+ Harmony, All-Bolt or Rainbow (all 3 colors) matches blast a row & Holo 1.',
        {
          rules: [
            on(T.onBeat(3), [E.explode(A.row), E.convert('holo', 1)], [C.boltSet], 'Harmonic Arc!'),
            on(T.rainbow, [E.explode(A.row), E.convert('holo', 1)], [C.harmonyAtLeast(3)], 'Harmonic Arc!'),
          ],
        },
        4,
        [5, 9],
      ],
      'x-1': [
        'Grace Note',
        'lorc/clover',
        'First off-beat each wave is forgiven, off-beat penalty softens & start at 1 Harmony.',
        {
          modifiers: { passiveTuning: { 'beat.offBeatMult': 0.15, 'beat.waveStartFermata': 1 } },
          rules: [on(T.waveStart, [E.addHarmony(1)])],
        },
        3,
        [3, 3],
      ],
      'x-2': ['Tempo Blast', 'lorc/bright-explosion', 'At Harmony 3+, every 2nd on-beat match blasts 2 random cards and deals +6 damage.', { rules: [{ trigger: T.onBeat(3), everyNth: 2, effects: [E.explode(A.random(2)), E.damage(6)], callout: 'Tempo Blast!' }] }, 3, [1, 3]],
      'x-3': [
        'Beat Mark',
        'lorc/archery-target',
        'On-Beat Marks 1 card (50%); matching a Mark at Harmony 1+ deals +10.',
        {
          rules: [
            on(T.onBeat(), [E.mark(1)], [C.chance(50)]),
            on(T.markedMatched, [E.damage(10)], [C.harmonyAtLeast(1)], 'Beat Mark!'),
          ],
        },
        3,
        [5, 3],
      ],
      'x-4': ['Meadow Lullaby', 'lorc/shining-heart', 'Every 4th On-Beat heals 1 heart and adds +2 Card Power to board.', { rules: [{ trigger: T.onBeat(), everyNth: 4, effects: [E.heal(1), E.empower(2)], callout: 'Lullaby!' }] }, 3, [3, 7]],
      'x-5': [
        'Lucky Tempo',
        'lorc/light-bulb',
        'Harmony 4+ On-Beats have 35% for +1 Hint and 35% for +1 Grace.',
        {
          rules: [
            on(T.onBeat(4), [E.hint(1)], [C.chance(35)]),
            on(T.onBeat(4), [E.grace(1)], [C.chance(35)]),
          ],
        },
        3,
        [3, 9],
      ],
      'cap-1': ['Symphonic Finale', 'delapouite/rabbit', 'At 5+ Harmony, EVERY on-beat fires an Echo Match, +1 Slot Power & boosts evolutions!', rule(T.onBeat(5), [E.autoSet, E.empowerSlots(1, 'matched_one'), E.extend(2000)], undefined, 'Symphony!'), 6, [3, 1], 'sealed'],
      'glass-1': [
        'Glass Metronome',
        'lorc/glass-heart',
        'Max Hearts locked at 1. On-beat matches gain +35% per Harmony & ×1.5 at Peak Harmony!',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.hare': 1 },
          },
        },
        5,
        [3, 8],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['b1-1', 'x-1', 'b2-1'],
      ['b1-2', 'x-1', 'b2-2'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'x-2', 'b1-2'],
      ['b3-2', 'x-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'b2-2'],
      ['b4-2', 'x-3'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'x-5', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'x-4', 'b6-1'],
      ['b5-2', 'x-4', 'b6-2'],
      ['x-4', 'glass-1', 'x-5'],
      ['b5-2', 'glass-1', 'b6-2'],
    ],
    exclusivePairs: [
      ['b1-3', 'b2-3'],
      ['b5-3', 'b6-3'],
    ],
  },

  // Monkey: six-branch canopy web centered on Third-Card Crown (`[3,4]`).
  // 6 spokes branch into Holo, Board-Power, Marks, Coins, Sticky, and Hazards
  // with 2 symmetric exclusive pairs (All-In Finale vs Balanced Swing,
  // Crown Spotlight vs Encore Tail) up to the sealed King of the Canopy apex.
  Monkey: {
    roots: [[3, 4]],
    nodes: {
      'b1-1': [
        'Shiny Peel',
        'delapouite/sparkles',
        '+10% Holo card chance on dealt cards.',
        { modifiers: { holoChance: 10 } },
        1,
        [2, 3],
      ],
      'b1-2': [
        'Prism Crown',
        'lorc/rainbow-star',
        'Picking a Holo card 3rd turns 1 random board card Holo.',
        rule(T.manualSet, [E.convert('holo', 1)], [C.focalCardTagged('holo')], 'Prism Crown!'),
        2,
        [1, 2],
      ],
      'b1-3': [
        'Sunburst Finale',
        'lorc/crystal-shine',
        'Picking a Holo card 3rd multiplies match damage by ×1.3.',
        { modifiers: { conditionalMultiplier: [{ when: [C.focalCardTagged('holo')], multiplier: 1.30 }] } },
        5,
        [2, 1],
      ],
      'b2-1': [
        'Canopy Perch',
        'lorc/anvil-impact',
        "Every manual match stamps +2 permanent Board-Slot Power on the 3rd card's spot.",
        rule(T.manualSet, [E.empowerSlots(2, 'last_slot')], undefined, 'Perch!'),
        1,
        [4, 3],
      ],
      'b2-2': [
        'Canopy Boost',
        'lorc/anvil',
        'Picking any special card 3rd adds +2 Card Power to the board.',
        rule(T.manualSet, [E.empower(2)], [C.focalCardTagged('any_special')], 'Canopy Boost!'),
        2,
        [5, 2],
      ],
      'b2-3': [
        'Heavy Crown',
        'lorc/crown',
        'Your 3rd selected card gains +0.5× extra value.',
        tune('monkey.thirdMult', 0.50),
        5,
        [4, 1],
      ],
      'b3-1': [
        'Cheeky Target',
        'lorc/archery-target',
        'Start every wave with 2 random cards Marked.',
        rule(T.waveStart, [E.mark(2)], undefined, 'Marked!'),
        1,
        [2, 4],
      ],
      'b3-2': [
        'Bullseye Toss',
        'delapouite/wanted-reward',
        'Picking a Marked card 3rd deals +10 bonus damage and Marks 1 card.',
        rule(T.manualSet, [E.damage(10), E.mark(1)], [C.focalCardTagged('marked')], 'Bullseye!'),
        2,
        [1, 4],
      ],
      'b3-3': [
        'Marked Finale',
        'lorc/sword-clash',
        'Picking a Marked card 3rd multiplies match damage by ×1.25.',
        { modifiers: { conditionalMultiplier: [{ when: [C.focalCardTagged('marked')], multiplier: 1.25 }] } },
        4,
        [0, 5],
      ],
      'b4-1': [
        'Gold Rush',
        'lorc/crown-coin',
        '+15% coins earned, and start every wave with 2 Gold cards.',
        {
          modifiers: { coinPercent: 15 },
          rules: [on(T.waveStart, [E.convert('gold', 2)])],
        },
        1,
        [4, 4],
      ],
      'b4-2': [
        'Treasure Grab',
        'delapouite/two-coins',
        'Picking any special card 3rd awards +3 bonus coins.',
        rule(T.manualSet, [E.coins(3)], [C.focalCardTagged('any_special')], 'Treasure!'),
        2,
        [5, 4],
      ],
      'b4-3': [
        'Golden Hoard',
        'delapouite/coins-pile',
        'Manual matches deal +2 damage per 10 coins held (max +20).',
        { modifiers: { setDamagePerScale: [{ scale: 'coinsDiv10', amount: 2, cap: 20, when: [C.manualOnly] }] } },
        4,
        [6, 5],
      ],
      'b5-1': [
        'Sticky Mischief',
        'delapouite/sticky-boot',
        'Picking a Sticky or Armored card 3rd cracks it instantly.',
        tune('monkey.thirdInstaCrack', 1),
        1,
        [2, 5],
      ],
      'b5-2': [
        'Sap Splash',
        'delapouite/pinata',
        'Picking a Sticky card 3rd adds +3 Card Power to the board.',
        rule(T.manualSet, [E.empower(3)], [C.focalCardTagged('sticky')], 'Sap Splash!'),
        3,
        [1, 7],
      ],
      'b5-3': [
        'Glue Breaker',
        'lorc/fist',
        'Picking a Sticky card 3rd multiplies match damage by ×1.3.',
        { modifiers: { conditionalMultiplier: [{ when: [C.focalCardTagged('sticky')], multiplier: 1.30 }] } },
        4,
        [2, 9],
      ],
      'b6-1': [
        'Daredevil Guard',
        'lorc/checked-shield',
        'Picking a Hazard card 3rd grants +1 wave Shield (once per wave).',
        {
          rules: [
            {
              trigger: T.manualSet,
              when: [C.focalCardTagged('hazard')],
              maxPerWave: 1,
              effects: [E.shield(1, 'wave')],
              callout: 'Daredevil!',
            },
          ],
        },
        1,
        [4, 5],
      ],
      'b6-2': [
        'Thrill Seeker',
        'lorc/hourglass',
        'Picking a Hazard card 3rd deals +8 damage and adds +2s (max +16s).',
        {
          rules: [
            on(T.manualSet, [E.damage(8)], [C.focalCardTagged('hazard')], 'Daredevil!'),
            { trigger: T.manualSet, when: [C.focalCardTagged('hazard')], maxPerFight: 8, effects: [E.time(2)] },
          ],
        },
        3,
        [5, 7],
      ],
      'b6-3': [
        'Daredevil Swing',
        'lorc/sparky-bomb',
        'Picking a Hazard card 3rd multiplies match damage by ×1.35.',
        { modifiers: { conditionalMultiplier: [{ when: [C.focalCardTagged('hazard')], multiplier: 1.35 }] } },
        4,
        [4, 9],
      ],
      'x-1': [
        'All-In Finale',
        'lorc/trophy',
        '1st & 2nd cards drop -0.25× value, while your 3rd card gains +1× value!',
        { modifiers: { passiveTuning: { 'monkey.earlyMult': -0.25, 'monkey.thirdMult': 1.00 } } },
        3,
        [0, 3],
      ],
      'x-2': [
        'Balanced Swing',
        'lorc/shield-reflect',
        '1st & 2nd cards gain +0.25× value, while your 3rd card drops -0.5× value.',
        { modifiers: { passiveTuning: { 'monkey.earlyMult': 0.25, 'monkey.thirdMult': -0.50 } } },
        3,
        [6, 3],
      ],
      'x-3': [
        'Crown Spotlight',
        'lorc/light-bulb',
        'Picking any special card 3rd stamps +2 permanent Board-Slot Power there.',
        tune('monkey.thirdSlotPaint', 2),
        3,
        [0, 7],
      ],
      'x-4': [
        'Encore Tail',
        'lorc/echo-ripples',
        'Picking a Holo, Marked, Sticky, or Hazard 3rd fires an Echo Match once per wave.',
        tune('monkey.thirdEchoOnce', 1),
        3,
        [6, 7],
      ],
      'x-5': [
        'Canopy Stash',
        'lorc/power-lightning',
        'Start every wave with 2 random cards turned into Power cards.',
        rule(T.waveStart, [E.convert('power', 2)], undefined, 'Canopy Stash!'),
        3,
        [3, 2],
      ],
      'cap-1': [
        'King of the Canopy',
        'lorc/monkey',
        'Picking a special card 3rd hits ×1.35 damage and turns 1 random card into Power.',
        {
          modifiers: { conditionalMultiplier: [{ when: [C.focalCardTagged('any_special')], multiplier: 1.35 }] },
          rules: [on(T.manualSet, [E.convert('power', 1)], [C.focalCardTagged('any_special')], 'Canopy King!')],
        },
        6,
        [3, 0],
        'sealed',
      ],
      'glass-1': [
        'Glass Crown',
        'lorc/glass-heart',
        'Max 1 Heart. Your 3rd card hits for 4.5× value, and special 3rd cards add ×1.5.',
        {
          modifiers: {
            maxHearts: -999,
            passiveTuning: { 'glass.lockOneHp': 1, 'glass.monkey': 1 },
          },
        },
        5,
        [3, 7],
      ],
    },
    paths: [
      ['P1', 'b1-1', 'b1-2', 'b1-3', 'cap-1', 'b2-3', 'b2-2', 'b2-1', 'P1'],
      ['b1-2', 'x-5', 'b2-2'],
      ['b1-2', 'x-1', 'b3-2'],
      ['b2-2', 'x-2', 'b4-2'],
      ['P1', 'b3-1', 'b3-2', 'b3-3', 'b5-2'],
      ['P1', 'b4-1', 'b4-2', 'b4-3', 'b6-2'],
      ['b3-3', 'x-3', 'b5-2'],
      ['b4-3', 'x-4', 'b6-2'],
      ['P1', 'b5-1', 'b5-2', 'b5-3', 'b6-3', 'b6-2', 'b6-1', 'P1'],
      ['b5-1', 'glass-1', 'b6-1'],
      ['b5-2', 'glass-1', 'b6-2'],
    ],
    exclusivePairs: [
      ['x-1', 'x-2'],
      ['x-3', 'x-4'],
    ],
  },
};

// ─── Build the node list ────────────────────────────────────────────────────

const ROOT_KEYS = ['P1', 'P2'] as const;

interface CrownLayout {
  sealedCapKey: string;
  rowOffset: number;
  spots: readonly [Spot, Spot, Spot];
}

/**
 * Compute collision-free crown coordinates for a fighter's 3 mutually-exclusive
 * late-game passives (`scale-1`, `scale-2`, `scale-3`), branching directly off
 * the fighter's sealed capstone (`SEALED_AT`).
 */
const crownLayoutOf = (fighter: CharacterName): CrownLayout => {
  const spec = TREES[fighter];
  const entries = Object.entries(spec.nodes);
  const sealedEntry = entries.find(([, row]) => row[6] === 'sealed');
  if (!sealedEntry) throw new Error(`Missing sealed capstone for ${fighter}`);
  const [sealedCapKey, sealedRow] = sealedEntry;
  const [, capRow] = sealedRow[5];
  const maxRow = Math.max(
    ...entries.map(([, r]) => r[5][1]),
    ...spec.roots.map(([, r]) => r)
  );
  if (fighter === 'Corgi') {
    // Corgi's sealed capstone sits centrally at [3, 6] between the two passive webs
    return { sealedCapKey, rowOffset: 0, spots: [[2, 6], [3, 5], [4, 6]] };
  }
  if (fighter === 'March Hare') {
    // March Hare's sealed capstone sits at [3, 1] (shifts to [3, 2]) with b1-3/b2-3 at [2,1]/[4,1]
    return { sealedCapKey, rowOffset: 1, spots: [[0, 0], [3, 0], [6, 0]] };
  }
  if (capRow <= 1) {
    // Top capstone ([3, 0] -> shifts to [3, 1]): place the 3 passives along dedicated top row 0
    return { sealedCapKey, rowOffset: 1, spots: [[1, 0], [3, 0], [5, 0]] };
  }
  // Bottom capstone ([3, maxRow]): place the 3 passives directly below on maxRow + 1
  return { sealedCapKey, rowOffset: 0, spots: [[1, maxRow + 1], [3, maxRow + 1], [5, maxRow + 1]] };
};

const buildTree = (fighter: CharacterName): SkillNode[] => {
  const spec = TREES[fighter];
  const passives = FIGHTERS.find(f => f.name === fighter)!.passives;
  const rootKeys = ROOT_KEYS.slice(0, passives.length);
  const idOf = (key: string) => `${SLUG[fighter]}-${key}`;
  const crown = crownLayoutOf(fighter);
  const scalingDefs = scalingPassivesForFighter(fighter);
  const scaleKeys = ['scale-1', 'scale-2', 'scale-3'] as const;
  const exclusiveGroup = `${SLUG[fighter]}-apex-passive`;

  const links = new Map<string, Set<string>>(Object.keys(spec.nodes).map(k => [k, new Set<string>()]));
  const roots = new Map<string, Set<PassiveId>>(Object.keys(spec.nodes).map(k => [k, new Set<PassiveId>()]));
  for (const path of spec.paths) {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const ra = rootKeys.indexOf(a as (typeof ROOT_KEYS)[number]);
      const rb = rootKeys.indexOf(b as (typeof ROOT_KEYS)[number]);
      if (ra >= 0 && rb >= 0) continue;
      if (ra >= 0) roots.get(b)?.add(passives[ra]);
      else if (rb >= 0) roots.get(a)?.add(passives[rb]);
      else {
        links.get(a)?.add(b);
        links.get(b)?.add(a);
      }
    }
  }
  for (const sk of scaleKeys) {
    links.set(sk, new Set([crown.sealedCapKey]));
    links.get(crown.sealedCapKey)?.add(sk);
  }
  const exclusive = new Map<string, string>();
  for (const [a, b] of spec.exclusivePairs ?? []) {
    exclusive.set(a, idOf(b));
    exclusive.set(b, idOf(a));
  }
  const baseEntries = Object.entries(spec.nodes);
  // Each of the 3 mutually-exclusive late-tree passives carries weight 3 (~6★, diamond tier)
  // so only the 1 active choice taxes ACTIVE_TREE_CAP without deflating World 1–3 node costs.
  const weights = [...baseEntries.map(([, row]) => row[4]), 3, 3, 3];
  const costs = scaleCosts(weights);
  const baseNodes: SkillNode[] = baseEntries.map(([key, [name, icon, text, body, , [col, row], sealed]], i): SkillNode => ({
    id: idOf(key),
    fighter,
    name,
    text,
    cost: costs[i],
    icon,
    pos: { col, row: row + crown.rowOffset },
    links: [...(links.get(key) ?? [])].map(idOf),
    roots: [...(roots.get(key) ?? [])],
    ...(sealed ? { requires: { starsEarned: SEALED_AT } } : {}),
    ...(exclusive.has(key) ? { exclusiveWith: exclusive.get(key) } : {}),
    ...body,
  }));
  const scaleNodes: SkillNode[] = scalingDefs.map((def, idx): SkillNode => {
    const sk = scaleKeys[idx];
    const [col, row] = crown.spots[idx];
    return {
      id: idOf(sk),
      fighter,
      name: def.name,
      text: def.tagline,
      cost: costs[baseEntries.length + idx],
      icon: def.icon,
      pos: { col, row },
      links: [idOf(crown.sealedCapKey)],
      roots: [],
      exclusiveGroup,
      scalingPassiveId: def.id,
    };
  });
  return [...baseNodes, ...scaleNodes];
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

/** All mutually-exclusive peer nodes sharing a pair (`exclusiveWith`) or group (`exclusiveGroup`) with `nodeId`. */
export const exclusivePeersOf = (nodeId: string): SkillNode[] => {
  const node = getSkillNode(nodeId);
  if (!node) return [];
  const peers = new Map<string, SkillNode>();
  if (node.exclusiveWith) {
    const partner = BY_ID.get(node.exclusiveWith);
    if (partner && partner.id !== node.id) peers.set(partner.id, partner);
  }
  if (node.exclusiveGroup) {
    for (const candidate of skillTreeOf(node.fighter)) {
      if (candidate.id !== node.id && candidate.exclusiveGroup === node.exclusiveGroup) {
        peers.set(candidate.id, candidate);
      }
    }
  }
  return [...peers.values()];
};

/** If `nodeId` is mutually exclusive with an already-owned node, returns that conflicting node. */
export const exclusiveConflictFor = (ownedNodeIds: readonly string[], nodeId: string): SkillNode | undefined => {
  const peers = exclusivePeersOf(nodeId);
  if (peers.length === 0) return undefined;
  const canonicalOwned = new Set(ownedNodeIds.map(migrateSkillNodeId));
  return peers.find(peer => canonicalOwned.has(peer.id));
};

/** Where a fighter's passive root(s) sit on its tree map (same order as `passives`). */
export const skillTreeRoots = (fighter: CharacterName): { passive: PassiveId; pos: TreePos }[] => {
  const canonical = normalizeFighterName(fighter) as CharacterName;
  const passives = FIGHTERS.find(f => f.name === canonical)!.passives;
  const { rowOffset } = crownLayoutOf(canonical);
  return TREES[canonical].roots
    .slice(0, passives.length)
    .map(([col, row], i) => ({ passive: passives[i], pos: { col, row: row + rowOffset } }));
};

/** True when `node` is a fighter's additive 1-Max-HP Glass Cannon keystone. */
export const isGlassCannonNode = (node: Pick<SkillNode, 'id' | 'modifiers'> | undefined): boolean =>
  Boolean(node && ((node.modifiers?.passiveTuning?.['glass.lockOneHp'] ?? 0) > 0 || node.id.endsWith('-glass-1')));

/** PoE-style color-coded build archetype grouping for SkillTree visual clarity. */
export interface FighterArchetype {
  id: string;
  label: string;
  summary: string;
  color: string;
  icon: IconName;
  /** Raw node keys inside this fighter's tree (resolved to `${slug}-${key}` by `archetypesOf`). */
  nodeKeys: readonly string[];
}

export const FIGHTER_ARCHETYPES: Readonly<Record<CharacterName, readonly FighterArchetype[]>> = {
  'Orange Tabby': [
    {
      id: 'heal-blast',
      label: 'Heal & Blast',
      summary: 'Turn every heal into blasts, Shields, and double triggers.',
      color: '#0D9488',
      icon: 'lorc/shining-heart',
      nodeKeys: ['0-1', '0-2', '0-3', '0-5', '0-7', '0-9', '1-2', '1-5', '1-6', 'cap-2', 'scale-1', 'scale-2'],
    },
    {
      id: 'scrappy-rage',
      label: 'Scrappy Rage',
      summary: 'Low-heart fury, Marks, Board-Slot Power, and massive blasts.',
      color: '#EA580C',
      icon: 'lorc/claw-slashes',
      nodeKeys: ['1-1', '0-4', '1-3', '1-4', '1-7', '1-8', '1-9', '0-8', '0-10', '1-10', 'cap-1', 'x-1', 'x-2', '0-6', 'scale-1', 'scale-3'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×1.75 hits & stacking Overheal bursts!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', '0-1', '0-2', '1-2', '0-9', 'cap-2'],
    },
  ],
  'Sly Fox': [
    {
      id: 'speed-clock',
      label: 'Speed & Clock',
      summary: 'Wider Combo window, extra clock time, Links, and rapid ricochets.',
      color: '#0284C7',
      icon: 'lorc/stopwatch',
      nodeKeys: ['0-1', '0-2', '0-3', '0-4', '0-5', '0-7', '0-8', '0-9', 'x-2', 'cap-2', 'scale-1', 'scale-3'],
    },
    {
      id: 'hot-streak-fire',
      label: 'Hot Streak Fire',
      summary: 'Ignite cards at high Combo and double-trigger Hot Streaks.',
      color: '#EA580C',
      icon: 'lorc/fireball',
      nodeKeys: ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', '0-6', '0-10', 'x-1', 'cap-1', 'scale-1', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×1.8 Combo matches & ×2.4 Hot Streaks!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', '0-1', '1-1', '1-4', '1-7', 'x-2'],
    },
  ],
  Panda: [
    {
      id: 'grudge-bruiser',
      label: 'Grudge Bruiser',
      summary: 'Store massive Grudge stacks for explosive counter-blasts.',
      color: '#EA580C',
      icon: 'lorc/fist',
      nodeKeys: ['0-1', '0-2', '0-3', '0-4', '0-5', '0-6', '0-7', '0-8', '0-9', '0-10', 'x-1', 'x-2', 'cap-2', 'scale-1', 'scale-3'],
    },
    {
      id: 'shield-grace',
      label: 'Shield & Grace',
      summary: 'Stack Overshields and Graces to block hits and fire Echo Matches.',
      color: '#0D9488',
      icon: 'lorc/turtle-shell',
      nodeKeys: ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', 'cap-1', 'scale-1', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1 (+2 Shields): +45% match damage per Shield!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', '0-2', '0-1', '1-4', '1-9', 'x-1'],
    },
  ],
  'Emperor Penguin': [
    {
      id: 'patience-sniper',
      label: 'Patience Sniper',
      summary: 'Shorten Patience wait and turn deliberate matches into huge snipes.',
      color: '#2563EB',
      icon: 'lorc/hourglass',
      nodeKeys: ['0-1', '0-2', '0-3', '0-4', '0-5', '0-6', '0-7', '0-8', '0-9', '0-10', 'x-1', 'cap-1', 'scale-3'],
    },
    {
      id: 'freeze-rainbow',
      label: 'Freeze Rainbow',
      summary: 'Chain Rainbow matches (all 3 colors) to freeze foes and empower Holos.',
      color: '#7C3AED',
      icon: 'lorc/rainbow-star',
      nodeKeys: ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', 'x-2', 'cap-2', 'scale-1', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2 Patience snipes & ×2.5 Rainbow Patience!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', '0-1', '0-8', '1-1', '1-4', 'x-1', 'cap-1'],
    },
  ],
  Corgi: [
    {
      id: 'big-board',
      label: 'Big Board Zoomies',
      summary: 'Grow to 18+ cards and fire frequent Zoomies board refreshes.',
      color: '#16A34A',
      icon: 'lorc/field',
      nodeKeys: ['0-1', '0-2', '0-3', '0-4', '0-5', '0-6', '0-7', '0-8', '0-9', '0-10', 'x-1', 'x-2', 'cap-2', 'scale-1', 'scale-3'],
    },
    {
      id: 'bonus-fetch',
      label: 'Bonus Fetch',
      summary: 'Chain Power, Gold, and Holo fetches for Slot Power & heals.',
      color: '#CA8A04',
      icon: 'delapouite/sitting-dog',
      nodeKeys: ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', 'cap-1', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×1.5 damage per Power, Gold, or Holo card!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', '0-8', '1-2', '1-5', '1-7', '1-9', '1-10'],
    },
  ],
  Axolotl: [
    {
      id: 'scoop-echo',
      label: 'Big Scoop Echo',
      summary: 'Fire rapid Echo Matches, Gold refills, and clean board clears.',
      color: '#0891B2',
      icon: 'lorc/echo-ripples',
      nodeKeys: ['0-1', '0-2', '0-3', '0-4', '0-5', '0-6', '0-7', '0-8', '0-9', '0-10', 'x-1', 'cap-1', 'scale-2', 'scale-3'],
    },
    {
      id: 'parry-counter',
      label: 'Parry Counter',
      summary: 'Widen Perfect Parries to Stagger foes and flood counter-Echoes.',
      color: '#7C3AED',
      icon: 'lorc/big-wave',
      nodeKeys: ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10', 'x-2', 'scale-1'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2 Echo Matches & ×2.5 stacking Parries!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', '0-1', '1-1', '1-4', '1-8', 'x-1', 'x-2'],
    },
  ],
  'Cairn Turtle': [
    {
      id: 'monolith-marks',
      label: 'Monolith & Marks',
      summary: 'Grow Tier-4 Holo Cairns and cash out Marks for huge shatters.',
      color: '#78716C',
      icon: 'lorc/stone-block',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b2-1', 'b2-2', 'b2-3', 'x-1', 'x-2', 'cap-1', 'scale-1'],
    },
    {
      id: 'quarry-gold',
      label: 'Quarry & Gold',
      summary: 'Link slots, widen the board, and trigger Board-Wipe coin jackpots.',
      color: '#CA8A04',
      icon: 'lorc/crown-coin',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'x-4', 'scale-2'],
    },
    {
      id: 'kiln-carapace',
      label: 'Kiln & Carapace',
      summary: 'Stack wave Shields, Parry chisels, and fiery magma shatter blasts.',
      color: '#EA580C',
      icon: 'lorc/turtle-shell',
      nodeKeys: ['b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-5', 'scale-3'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2.5 Cairn shatters that stack ×1.2 all fight!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'b1-3', 'b6-1', 'b6-2', 'cap-1'],
    },
  ],
  'Ember Tiger': [
    {
      id: 'white-hot-burn',
      label: 'White-Hot Burn',
      summary: 'Widen White-Hot Ember windows, flood Orange, and blast 2×2 blocks.',
      color: '#EA580C',
      icon: 'lorc/fireball',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b3-1', 'b3-2', 'b3-3', 'x-1', 'x-2', 'cap-1', 'scale-1'],
    },
    {
      id: 'wildfire-echo',
      label: 'Wildfire Echo',
      summary: 'Freeze Ember clocks and chain multi-Ember Echo loops.',
      color: '#7C3AED',
      icon: 'lorc/echo-ripples',
      nodeKeys: ['b2-1', 'b2-2', 'b2-3', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'x-5', 'scale-3'],
    },
    {
      id: 'forged-scales',
      label: 'Forged Stripes',
      summary: 'Shield blocks ignite White-Hot Embers and stamp Board-Slot Power.',
      color: '#0D9488',
      icon: 'lorc/fire-shield',
      nodeKeys: ['b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-4', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2.75 White-Hot Ember bursts & bonus blasts!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'b4-2', 'b5-2', 'cap-1'],
    },
  ],
  'Plump Pig': [
    {
      id: 'ladder-shading',
      label: 'Ladder & Shading',
      summary: 'Vault to step 3–4 climbs, switch Shading on, and cascade Holos.',
      color: '#7C3AED',
      icon: 'lorc/rainbow-star',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b2-1', 'b2-2', 'b2-3', 'x-1', 'cap-1', 'scale-1', 'scale-2'],
    },
    {
      id: 'numbers-tempo',
      label: 'Numbers & Tempo',
      summary: 'Pair 1-2-3 climbs with Freeze, Speed Combo, and fast evolution charge.',
      color: '#0284C7',
      icon: 'delapouite/dice-six-faces-three',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b4-1', 'b4-2', 'b4-3', 'x-2', 'x-3', 'scale-3'],
    },
    {
      id: 'purity-sight',
      label: 'Purity & Sight',
      summary: 'Soften repeats, stack Hints/Marks, and turn climbs into Echoes.',
      color: '#0D9488',
      icon: 'lorc/third-eye',
      nodeKeys: ['b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-4', 'x-5', 'scale-3'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2.4 step-3+ Ladder climbs & +25% Rainbows!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'b1-2', 'b1-3', 'x-1', 'cap-1'],
    },
  ],
  'Bandit Raccoon': [
    {
      id: 'forger-blasts',
      label: 'Forger & Blasts',
      summary: 'Chain 1-off Contraband near-misses with cross blasts and free Graces.',
      color: '#EA580C',
      icon: 'delapouite/stamper',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b2-1', 'b2-2', 'b2-3', 'x-1', 'cap-1', 'scale-3'],
    },
    {
      id: 'heist-coins',
      label: 'Heist & Coins',
      summary: 'Steal piles of coins, scale off gold, and fire Contraband Echoes.',
      color: '#CA8A04',
      icon: 'lorc/crown-coin',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b4-1', 'b4-2', 'b4-3', 'x-2', 'x-5', 'scale-1'],
    },
    {
      id: 'escape-safety',
      label: 'Escape & Safety',
      summary: 'Stack Shields, Hints, and Marks so big busts never catch you.',
      color: '#0D9488',
      icon: 'lorc/domino-mask',
      nodeKeys: ['b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-3', 'x-4', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2.25 Contraband matches +10% per 10 coins!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'b3-1', 'b3-2', 'b6-2', 'cap-1'],
    },
  ],
  'Crafty Platypus': [
    {
      id: 'blind-chain',
      label: 'Blind Chain',
      summary: 'Keep your face-down chain rolling with bigger steps, Combo extensions, and Echo finales.',
      color: '#7C3AED',
      icon: 'lorc/drama-masks',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b6-1', 'b6-2', 'b6-3', 'x-1', 'x-5', 'cap-1', 'scale-1'],
    },
    {
      id: 'triple-sweep',
      label: 'Triple Sweep',
      summary: 'Stack face-down cards and sweep 2 or 3 at once for Slot Power, Marks, and huge bursts.',
      color: '#EA580C',
      icon: 'delapouite/jester-hat',
      nodeKeys: ['b2-1', 'b2-2', 'b2-3', 'b4-1', 'b4-2', 'b4-3', 'x-2', 'x-4', 'cap-1', 'scale-2', 'scale-3'],
    },
    {
      id: 'xray-hustler',
      label: 'X-Ray Hustler',
      summary: 'Longer face-up previews, Hint X-Rays, Fog shells, and coin-scaled payoffs.',
      color: '#0284C7',
      icon: 'lorc/eyeball',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b5-1', 'b5-2', 'b5-3', 'x-3', 'x-4', 'scale-1', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: +60% blind chain steps & ×1.5 multi-shell sweeps!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b3-1', 'b3-2', 'b6-2', 'x-1', 'x-2', 'cap-1'],
    },
  ],
  'Chill Capybara': [
    {
      id: 'supercell-bolts',
      label: 'Supercell Bolts',
      summary: 'Flood Bolts, stack Holo Rainbows, and unleash Tier-2 Storm blasts.',
      color: '#2563EB',
      icon: 'lorc/thunder-struck',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b2-1', 'b2-2', 'b2-3', 'x-4', 'x-5', 'cap-1', 'scale-1', 'scale-2'],
    },
    {
      id: 'insulated-chrono',
      label: 'Shield & Time',
      summary: 'Longer Storm timers, wave Shields for Backlash, and Freeze stops.',
      color: '#0D9488',
      icon: 'lorc/checked-shield',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b4-1', 'b4-2', 'b4-3', 'x-2', 'x-3', 'scale-3'],
    },
    {
      id: 'arc-monsoon',
      label: 'Links & Monsoon',
      summary: 'Snap Links on Tier-2 escalation and end Storms in clean Board Wipes.',
      color: '#7C3AED',
      icon: 'lorc/tesla-coil',
      nodeKeys: ['b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-1', 'scale-3'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×2.6 Tier-2 Storm & +30% All-Bolt nukes!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'b3-1', 'b4-1', 'x-1', 'cap-1'],
    },
  ],
  'Sleepy Sloth': [
    {
      id: 'lethal-chain',
      label: 'Claw Chain & Parry',
      summary: 'Wider 3s chain window, faster wind-up Nap Charge, and unlock a 4th match.',
      color: '#15803D',
      icon: 'lorc/claw-slashes',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b2-1', 'b2-2', 'b2-3', 'x-1', 'cap-1', 'scale-1', 'scale-2'],
    },
    {
      id: 'cold-blood-echo',
      label: 'Freeze & Echoes',
      summary: 'Faster Nap Charge, Freeze breaks, and Echoes that safely satisfy your 3s chain.',
      color: '#0284C7',
      icon: 'lorc/hourglass',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b4-1', 'b4-2', 'b4-3', 'x-3', 'x-5', 'scale-3'],
    },
    {
      id: 'venom-blasts',
      label: 'Canopy & Shields',
      summary: 'Cross-blasts, Board Wipes, and max-Nap wave Shields.',
      color: '#EA580C',
      icon: 'lorc/sparky-bomb',
      nodeKeys: ['b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-2', 'x-4', 'scale-2'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: ×1.8 Max Nap & ×2.5 3rd-chain finishers!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'b3-1', 'b4-1', 'b6-1', 'cap-1'],
    },
  ],
  'March Hare': [
    {
      id: 'easy-groove',
      label: 'Easy Groove',
      summary: 'Wider beat window both ways, free off-beat forgiveness each wave, and Parry beats!',
      color: '#0D9488',
      icon: 'delapouite/speedometer',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'x-1', 'b4-1', 'b4-2', 'scale-3'],
    },
    {
      id: 'echo-conductor',
      label: 'Echo Conductor',
      summary: 'Chain Peak Harmony Echo Matches, double triggers, and Freeze holds.',
      color: '#7C3AED',
      icon: 'lorc/echo-ripples',
      nodeKeys: ['b2-1', 'b2-2', 'b2-3', 'b3-1', 'b3-2', 'b3-3', 'x-2', 'cap-1', 'scale-2'],
    },
    {
      id: 'stage-prism',
      label: 'Stage & Prism',
      summary: 'Board-Slot Power, Gold, All-Bolt blasts, and Rainbow Harmony surges.',
      color: '#CA8A04',
      icon: 'lorc/rainbow-star',
      nodeKeys: ['b4-3', 'b5-1', 'b5-2', 'b5-3', 'b6-1', 'b6-2', 'b6-3', 'x-3', 'x-4', 'x-5', 'scale-1'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: +35% per Harmony & ×1.5 at Peak Harmony!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b1-1', 'x-1', 'b4-1', 'b4-2', 'b2-3'],
    },
  ],
  Monkey: [
    {
      id: 'all-in-crown',
      label: 'All-In Crown',
      summary: 'Crank your 3rd card up to 4× value with Holo shine, Power cards, and Slot Power.',
      color: '#D97706',
      icon: 'lorc/crown',
      nodeKeys: ['b1-1', 'b1-2', 'b1-3', 'b2-1', 'b2-2', 'b2-3', 'x-1', 'x-3', 'x-5', 'cap-1', 'scale-1'],
    },
    {
      id: 'bounty-showstopper',
      label: 'Bounty Showstopper',
      summary: 'Finish every match on a Marked or Sticky card for instant cracks and Echo tails.',
      color: '#7C3AED',
      icon: 'lorc/archery-target',
      nodeKeys: ['b3-1', 'b3-2', 'b3-3', 'b5-1', 'b5-2', 'b5-3', 'x-4', 'cap-1', 'scale-2'],
    },
    {
      id: 'daredevil-hoard',
      label: 'Daredevil Hoard',
      summary: 'Balance early picks, stack Gold coins, and turn Hazards picked 3rd into Shields and bursts.',
      color: '#0D9488',
      icon: 'lorc/crown-coin',
      nodeKeys: ['b4-1', 'b4-2', 'b4-3', 'b6-1', 'b6-2', 'b6-3', 'x-2', 'x-5', 'scale-3'],
    },
    {
      id: 'glass-1hp',
      label: '1-HP Glass',
      summary: 'Lock Max Hearts at 1: 4.5× 3rd-card value & ×1.5 special finishers!',
      color: '#DC2626',
      icon: 'lorc/glass-heart',
      nodeKeys: ['glass-1', 'b2-1', 'b2-3', 'b3-1', 'x-1', 'x-3', 'cap-1'],
    },
  ],
};

/** Resolved PoE-style build archetypes for a fighter with concrete globally-unique node IDs. */
export const archetypesOf = (
  fighter: CharacterName | string
): (Omit<FighterArchetype, 'nodeKeys'> & { nodeIds: string[] })[] => {
  const canonical = normalizeFighterName(fighter) as CharacterName;
  const slug = SLUG[canonical];
  return (FIGHTER_ARCHETYPES[canonical] ?? []).map(({ nodeKeys, ...rest }) => ({
    ...rest,
    nodeIds: nodeKeys.map(k => `${slug}-${k}`),
  }));
};
