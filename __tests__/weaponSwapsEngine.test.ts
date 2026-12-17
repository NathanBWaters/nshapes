import type { Card } from '@/types';
import { storage } from '@/utils/storage';
import {
  ALL_ARMORY_WEAPON_IDS,
  charmWeapons,
  getArmoryWeapon,
  getSwappedArmoryWeapon,
} from '@/adventure/data/armory';
import { CAMPAIGN_FEATURES, LENS_SLOT_2_UNLOCK_LEVEL_ID } from '@/adventure/data/features';
import { getLevel } from '@/adventure/data/levels';
import { SYNERGY_ATTR_ID_SET } from '@/adventure/data/synergyIds';
import { WEAPON_EVOLUTION_MAP, getWeaponEvolution } from '@/adventure/data/weaponEvolutions';
import { conditionTarget, MIN_EVOLUTION_TARGET } from '@/adventure/engine/evolutions';
import { createRun, runReducer } from '@/adventure/engine/run';
import {
  getFeaturesForLevel,
  resolveAdventureWeaponSwaps,
  startingLoadout,
  swapLensSlotsOf,
} from '@/adventure/loadout';
import {
  applyLevelResult,
  createMaxedSave,
  createNewSave,
  equipSwapLens,
  reconcileUnlocks,
  toggleActiveBlueprint,
  unequipLensOnWeapon,
  unequipSwapLens,
  upsertSummitBlueprint,
} from '@/adventure/progress';
import {
  ADVENTURE_BACKUP_KEY,
  ADVENTURE_SAVE_KEY,
  hydrateAdventureSave,
  loadAdventureSave,
  resetAdventureSave,
  saveSummitBlueprintToAdventure,
  writeAdventureSave,
} from '@/adventure/save';
import {
  BASE_TRIGGER_SPECS,
  FIXED_CADENCE_DONOR_IDS,
  MAX_SUMMIT_BLUEPRINTS,
  SLOT_A_PROC_WEAPON_IDS,
  SLOT_C_TRAIT_SWAPS,
  SLOT_D_EVO_RULE_PATCHES,
  STARTER_SWAP_LENS_ID,
  SWAP_DEFS,
  SWAP_LENSES,
  appliedSwapFromDef,
  appliedSwapFromLens,
  applySwapsToWeapon,
  buildWeaponSwapDiff,
  explainSwapIneligibility,
  getSwapLens,
  getWeaponSwapDef,
  isSwapSpecEligibleForWeapon,
  listEligibleCrossWeaponSwaps,
  listEligibleLensesForWeapon,
  listEligibleSwapsForWeapon,
  resolveWeaponEvolution,
  snapshotBlueprintSwaps,
  swapsForWeapon,
} from '@/adventure/swaps';
import type { AdventureSave, AdventureWeapon, AppliedWeaponSwap, FeatureFlag, SummitBlueprint } from '@/adventure/types';
import { buildEvolutionLiveState, buildWeaponEvolutionVM } from '@/adventure/ui/evolutionViewModel';
import { playSet, testLevel, testSave } from './testUtils/adventureFight';

const SWAP_FEATURES: FeatureFlag[] = [
  'hearts',
  'gear',
  'power',
  'rainbow',
  'purity',
  'coins',
  'hints',
  'evolutions',
  'swaps',
];

const makeCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'],
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

const makeBlueprint = (
  weaponId: string,
  swaps: readonly AppliedWeaponSwap[],
  overrides: Partial<SummitBlueprint> = {}
): SummitBlueprint => ({
  id: `bp:${weaponId}:${overrides.provenance?.savedAt ?? 1}`,
  weaponId,
  name: `Forged ${getArmoryWeapon(weaponId)?.name ?? weaponId}`,
  swaps,
  provenance: {
    fighter: 'Orange Tabby',
    ascension: 1,
    actCleared: 1,
    wonClimb: true,
    seed: 42,
    savedAt: 1000,
    ...overrides.provenance,
  },
  ...overrides,
});

describe('Weapon Swaps — Catalog, Mom Readability & Verified Invariants', () => {
  it('registers all 12 Swap Lenses, all 19 Slot A proc weapons, and all 5 cadence donors cleanly', () => {
    expect(SWAP_LENSES).toHaveLength(12);
    expect(new Set(SWAP_LENSES.map(l => l.id)).size).toBe(12);
    expect(SLOT_A_PROC_WEAPON_IDS).toHaveLength(19);
    expect(FIXED_CADENCE_DONOR_IDS).toHaveLength(5);

    for (const wId of [...SLOT_A_PROC_WEAPON_IDS, ...FIXED_CADENCE_DONOR_IDS]) {
      expect(ALL_ARMORY_WEAPON_IDS).toContain(wId);
    }
    expect(getSwapLens(STARTER_SWAP_LENS_ID)?.name).toBe('Cadence Lens');
  });

  it('every Slot D evo_rule patch matches its real evolution tagline verbatim and targets a valid ruleIndex', () => {
    expect(SLOT_D_EVO_RULE_PATCHES.length).toBeGreaterThanOrEqual(20);

    for (const patch of SLOT_D_EVO_RULE_PATCHES) {
      const def = WEAPON_EVOLUTION_MAP.get(patch.evoId);
      expect(def).toBeDefined();
      expect(def!.source.rules).toBeDefined();
      expect(patch.ruleIndex).toBeGreaterThanOrEqual(0);
      expect(patch.ruleIndex).toBeLessThan(def!.source.rules!.length);
      expect(def!.tagline.includes(patch.beforePhrase)).toBe(true);
      expect(patch.afterPhrase).not.toBe(patch.beforePhrase);
      expect(patch.afterShortVerb.length).toBeLessThanOrEqual(58);

      const swap: AppliedWeaponSwap = {
        swapId: `swap:evo-rule:${patch.evoId}`,
        weaponId: def!.weaponId,
        evoId: patch.evoId,
        slot: 'evo_rule',
        payload: { slot: 'evo_rule', patch },
        source: 'summit_forge',
        label: patch.afterPhrase,
      };
      const resolved = resolveWeaponEvolution(patch.evoId, [swap]);
      expect(resolved).toBeDefined();
      expect(resolved!.tagline).toContain(patch.afterPhrase);
      expect(resolved!.tagline).not.toBe(def!.tagline);
      expect(resolved!.tagline.length).toBeLessThanOrEqual(155);
      for (const syn of patch.addsSynergy) {
        expect(SYNERGY_ATTR_ID_SET.has(syn)).toBe(true);
      }
    }
  });

  it('passes 70-Year-Old Mom Readability Gate (zero banned jargon, clean 5% intervals, valid synergy IDs)', () => {
    const BANNED_JARGON =
      /\b(compound|compounding|perm|mult|dmg|evo|diff-shape|diffCount|Same-#|Overheal|Overhealing|Trio|points)\b|\/Max♥|\/Overheal|\/card over 12|\(Ascend:|Charged Card|1\/turn/i;
    const PCT_RE = /(\d+)%/g;

    const assertCleanCopy = (label: string, text: string) => {
      expect({ label, text, match: text.match(BANNED_JARGON)?.[0] ?? null }).toEqual({
        label,
        text,
        match: null,
      });
      for (const m of text.matchAll(PCT_RE)) {
        const pct = Number(m[1]);
        expect({ label, text, pctMod5: pct % 5 }).toEqual({ label, text, pctMod5: 0 });
      }
    };

    for (const lens of SWAP_LENSES) {
      assertCleanCopy(`${lens.id}.name`, lens.name);
      assertCleanCopy(`${lens.id}.summary`, lens.summary);
      assertCleanCopy(`${lens.id}.compatibleHint`, lens.compatibleHint);
      assertCleanCopy(`${lens.id}.exampleBefore`, lens.exampleBefore);
      assertCleanCopy(`${lens.id}.exampleAfter`, lens.exampleAfter);
      for (const tag of lens.synergyTags) {
        expect(SYNERGY_ATTR_ID_SET.has(tag)).toBe(true);
      }
    }

    for (const def of SWAP_DEFS) {
      assertCleanCopy(`${def.id}.name`, def.name);
      assertCleanCopy(`${def.id}.summary`, def.summary);
      assertCleanCopy(`${def.id}.hint`, def.hint);
      if (def.payload.slot === 'base_trigger') {
        assertCleanCopy(`${def.id}.phrase`, def.payload.spec.phrase);
        assertCleanCopy(`${def.id}.leadIn`, def.payload.spec.leadIn);
        expect(def.payload.spec.powerScalePct % 5).toBe(0);
        for (const tag of def.payload.spec.addsSynergy) {
          expect(SYNERGY_ATTR_ID_SET.has(tag)).toBe(true);
        }
      } else if (def.payload.slot === 'evo_condition') {
        for (const tag of def.payload.addsSynergy) {
          expect(SYNERGY_ATTR_ID_SET.has(tag)).toBe(true);
        }
      } else if (def.payload.slot === 'evo_rule') {
        assertCleanCopy(`${def.id}.afterPhrase`, def.payload.patch.afterPhrase);
        assertCleanCopy(`${def.id}.afterShortVerb`, def.payload.patch.afterShortVerb);
      }
    }
  });
});

describe('Weapon Swaps — Slot A (base_trigger) & Frequency Scaling', () => {
  it('replaces Blast Powder random % with Cadence Lens (every 3rd match) live through createRun + runReducer and tags #swap', () => {
    const cadenceLens = getSwapLens('lens:cadence-3rd')!;
    const swap = appliedSwapFromLens(cadenceLens, 'blast-powder');

    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd'],
      equippedSwapLenses: { 'lens:cadence-3rd': { weaponId: 'blast-powder' } },
    });

    const run0 = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), save, {
      seed: 11,
      features: new Set(SWAP_FEATURES),
    });

    // Primary explosionChance is zeroed while explosionDamage is preserved
    expect(run0.stats.explosionChance).toBe(0);
    expect(run0.weapons[0].effects.explosionChance).toBe(0);
    expect(run0.weapons[0].effects.explosionDamage).toBeGreaterThan(0);
    expect(run0.weaponSwaps).toEqual([swap]);

    // Match 1 & Match 2: zero swap blast firings
    let run = playSet(run0);
    expect(run.events.some(e => e.source?.includes('#swap'))).toBe(false);
    expect(run.explosionsTriggered).toBe(0);

    run = playSet(run);
    expect(run.events.some(e => e.source?.includes('#swap'))).toBe(false);
    expect(run.explosionsTriggered).toBe(0);

    // Match 3: deterministic Cadence Blast fires and tags #swap on events!
    run = playSet(run);
    expect(run.explosionsTriggered).toBeGreaterThanOrEqual(1);
    const swapEvents = run.events.filter(e => e.source?.includes('#swap'));
    expect(swapEvents.length).toBeGreaterThan(0);
    expect(swapEvents.some(e => e.type === 'rule' && e.text === 'Swap Blast!')).toBe(true);
    expect(run.fightMetrics.ownTriggers['blast-powder']).toBeGreaterThanOrEqual(1);
  });

  it('scales Slot A effects cleanly across 1x (Common), 1.5x (Tactical), and 2x (Rare) frequency tiers', () => {
    const commonSwap = appliedSwapFromDef(getWeaponSwapDef('swap:trigger:every-3rd')!, 'blast-powder');
    const tacticalSwap = appliedSwapFromDef(getWeaponSwapDef('swap:trigger:marked')!, 'blast-powder');
    const rareSwap = appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'blast-powder');

    const w1 = getSwappedArmoryWeapon('blast-powder', undefined, undefined, [commonSwap]) as AdventureWeapon;
    const w15 = getSwappedArmoryWeapon('blast-powder', undefined, undefined, [tacticalSwap]) as AdventureWeapon;
    const w2 = getSwappedArmoryWeapon('blast-powder', undefined, undefined, [rareSwap]) as AdventureWeapon;

    expect(w1.rules?.[0]?.effects[0]).toEqual({ do: 'explode', area: { shape: 'around_trigger', cols: 2, rows: 2 } });
    expect(w15.rules?.[0]?.effects[0]).toEqual({ do: 'explode', area: { shape: 'around_trigger', cols: 3, rows: 2 } });
    expect(w2.rules?.[0]?.effects[0]).toEqual({ do: 'explode', area: { shape: 'cross' } });
    expect(w1.rules?.[0]?.maxPerTurn).toBe(2);

    // Also verify time-drop scaling (Lv1 base 3s: 1x = 3s, 1.5x = 5s, 2x = 6s) and laser cross scaling
    const t1 = getSwappedArmoryWeapon('time-drop', undefined, undefined, [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:every-3rd')!, 'time-drop'),
    ]) as AdventureWeapon;
    const t15 = getSwappedArmoryWeapon('time-drop', undefined, undefined, [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:marked')!, 'time-drop'),
    ]) as AdventureWeapon;
    const t2 = getSwappedArmoryWeapon('time-drop', undefined, undefined, [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'time-drop'),
    ]) as AdventureWeapon;
    expect(t1.rules?.[0]?.effects[0]).toEqual({ do: 'time', seconds: 3 });
    expect(t15.rules?.[0]?.effects[0]).toEqual({ do: 'time', seconds: 5 });
    expect(t2.rules?.[0]?.effects[0]).toEqual({ do: 'time', seconds: 6 });

    // Rule-based proc weapons (Amplifier Coil & Piñata) replace chance rule directly & scale payoff
    const ampRare = getSwappedArmoryWeapon('amplifier-coil', undefined, undefined, [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'amplifier-coil'),
    ]) as AdventureWeapon;
    expect(ampRare.rules?.[0]?.trigger).toEqual({ on: 'parry' });
    expect(ampRare.rules?.[0]?.when).toBeUndefined();
    expect(ampRare.rules?.[0]?.effects.filter(e => e.do === 'doubleNext')).toHaveLength(2);

    const pinataRare = getSwappedArmoryWeapon('pinata', undefined, undefined, [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'pinata'),
    ]) as AdventureWeapon;
    expect(pinataRare.rules?.[1]?.trigger).toEqual({ on: 'parry' });
    expect(pinataRare.rules?.[1]?.effects[0]).toMatchObject({ do: 'makeSticky', count: 2, asPinata: true });
  });

  it('rejects self-referential proc loops (healed on healing weapons, echoSet on Echo weapons) and enforces maxPerTurn', () => {
    const vitalLens = getSwapLens('lens:heal-trigger')!;
    expect(isSwapSpecEligibleForWeapon('mending-charm', vitalLens.payload)).toBe(false);
    expect(isSwapSpecEligibleForWeapon('life-vessel', vitalLens.payload)).toBe(false);
    expect(isSwapSpecEligibleForWeapon('prismatic-ray', vitalLens.payload)).toBe(true);

    // Defense-in-depth inside applySwapsToWeapon even if forced directly
    const baseMend = getArmoryWeapon('mending-charm')!;
    const forcedMend = applySwapsToWeapon(baseMend, [appliedSwapFromLens(vitalLens, 'mending-charm')]);
    expect(forcedMend.effects.healingChance).toBe(baseMend.effects.healingChance);

    const echoRelay = getWeaponSwapDef('swap:trigger:echo')!;
    expect(isSwapSpecEligibleForWeapon('echo-stone', echoRelay.payload)).toBe(false);
    expect(isSwapSpecEligibleForWeapon('chain-reaction', echoRelay.payload)).toBe(false);
    expect(isSwapSpecEligibleForWeapon('cascade-core', echoRelay.payload)).toBe(false);
    expect(isSwapSpecEligibleForWeapon('blast-powder', echoRelay.payload)).toBe(true);

    // Loop-guard maxPerTurn === 1 on healed/hurt/echoSet/boardWipe
    expect(BASE_TRIGGER_SPECS.healed.maxPerTurn).toBe(1);
    expect(BASE_TRIGGER_SPECS.hurt.maxPerTurn).toBe(1);
    expect(BASE_TRIGGER_SPECS.echo.maxPerTurn).toBe(1);
    expect(BASE_TRIGGER_SPECS['board-wipe'].maxPerTurn).toBe(1);
  });

  it('preserves active Slot A swaps across mid-fight weapon growth rebuilds (growth.ts)', () => {
    // Blast Powder grows every 2 explosions -> rebuild(d, 'blast-powder')
    const cadenceSwap = appliedSwapFromLens(getSwapLens('lens:cadence-3rd')!, 'blast-powder');
    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
    });
    let run = createRun(testLevel({ foes: [{ name: 'Tank', hp: 2000 }] }), save, {
      seed: 19,
      features: new Set(SWAP_FEATURES),
      overrides: { weaponSwaps: [cadenceSwap] },
    });

    // Play 6 Sets -> 2 Cadence blasts (Set 3 & Set 6) -> triggers Blast Powder growth rebuild!
    for (let i = 0; i < 6; i++) {
      run = playSet(run);
    }

    expect(run.explosionsTriggered).toBeGreaterThanOrEqual(2);
    // After mid-fight growth rebuild, explosionChance MUST remain 0 and swapped rule MUST still exist!
    const bp = run.weapons.find(w => w.id === 'blast-powder') as AdventureWeapon;
    expect(bp.effects.explosionChance).toBe(0);
    expect(run.stats.explosionChance).toBe(0);
    expect(bp.rules?.some(r => r.trigger.on === 'everyNthSet' && r.trigger.n === 3)).toBe(true);
  });
});

describe('Weapon Swaps — Slot B (evo_condition), Sub-Min Targets & Overcharge', () => {
  it('keeps MIN_EVOLUTION_TARGET = 3 for unswapped conditions while allowing 2 and 1 when swappedCondition is set', () => {
    expect(conditionTarget({ kind: 'rainbow_set', target: 1 })).toBe(MIN_EVOLUTION_TARGET);
    expect(conditionTarget({ kind: 'rainbow_set', target: 1 }, true)).toBe(1);
    expect(conditionTarget({ kind: 'parry_feat', mode: 'any', target: 2 }, true)).toBe(2);
  });

  it('Quicken Lens reduces 3-step evolution target to 2 and ignites on 2 steps live', () => {
    const evoId = 'blast-powder:napalm-payload'; // base: Make 3 Orange matches
    const quickenSwap = appliedSwapFromLens(getSwapLens('lens:evo-quicken')!, 'blast-powder', evoId);
    const resolved = resolveWeaponEvolution(evoId, [quickenSwap])!;
    expect(resolved.swappedCondition).toBe(true);
    expect(resolved.condition).toMatchObject({ kind: 'color_set', color: 'red', target: 2 });
    expect(resolved.conditionText).toContain('2 Orange');

    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [evoId],
      equippedEvolutions: { 'blast-powder': evoId },
    });
    let run = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 999 }] }), save, {
      seed: 3,
      features: new Set(SWAP_FEATURES),
      overrides: { weaponSwaps: [quickenSwap] },
    });
    expect(run.weaponEvolutions[0].target).toBe(2);

    const orangeSet1 = [
      makeCard('o1', 'oval', 'red', 1),
      makeCard('o2', 'diamond', 'red', 2),
      makeCard('o3', 'squiggle', 'red', 3),
    ];
    const orangeSet2 = [
      makeCard('o4', 'oval', 'red', 1),
      makeCard('o5', 'oval', 'red', 2),
      makeCard('o6', 'oval', 'red', 3),
    ];
    run = { ...run, board: [...orangeSet1, ...orangeSet2, ...run.board.slice(6)] };
    run = playSet(run, orangeSet1);
    expect(run.weaponEvolutions[0].phase).toBe('charging');
    expect(run.weaponEvolutions[0].progress).toBe(1);

    run = playSet(run, orangeSet2);
    expect(run.weaponEvolutions[0].phase).toBe('active');
  });

  it('Prism-Apex Lens ignites on 1 Rainbow Match and sets Ascension overchargeTarget = 2', () => {
    const evoId = 'blast-powder:cluster-charge';
    const prismSwap = appliedSwapFromLens(getSwapLens('lens:evo-one-rainbow')!, 'blast-powder', evoId);
    const resolved = resolveWeaponEvolution(evoId, [prismSwap])!;
    expect(resolved.swappedCondition).toBe(true);
    expect(resolved.swappedOverchargeTarget).toBe(2);
    expect(resolved.condition).toEqual({ kind: 'rainbow_set', target: 1 });
    expect(resolved.conditionText).toBe('Make 1 Rainbow Match');

    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [evoId],
      equippedEvolutions: { 'blast-powder': evoId },
    });
    let run = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 999 }] }), save, {
      seed: 5,
      features: new Set(SWAP_FEATURES),
      overrides: { weaponSwaps: [prismSwap] },
    });
    expect(run.weaponEvolutions[0].target).toBe(1);

    const rainbow = [
      makeCard('r1', 'oval', 'red', 1),
      makeCard('r2', 'diamond', 'green', 2),
      makeCard('r3', 'squiggle', 'purple', 3),
    ];
    run = { ...run, board: [...rainbow, ...run.board.slice(3)] };
    run = playSet(run, rainbow);
    expect(run.weaponEvolutions[0].phase).toBe('active');
    expect(run.weaponEvolutions[0].overchargeTarget).toBe(2);
  });

  it('Duelist Lens sets evolution target to 2 Parries and ignites after 2 Parries', () => {
    const evoId = 'blast-powder:napalm-payload';
    const duelistSwap = appliedSwapFromLens(getSwapLens('lens:evo-parry-bridge')!, 'blast-powder', evoId);
    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [evoId],
      equippedEvolutions: { 'blast-powder': evoId },
    });
    const lvl = testLevel({
      foes: [
        {
          name: 'Sparring Knight',
          hp: 999,
          parry: {
            attackName: 'Swipe',
            icon: 'lorc/claw-slashes',
            counter: { kind: 'any' },
            cooldownMs: 1000,
            windupMs: 4000,
            perfectWindowMs: 1000,
            penalty: 'heart',
          },
        },
      ],
    });
    let run = createRun(lvl, save, {
      seed: 7,
      features: new Set(SWAP_FEATURES),
      overrides: { weaponSwaps: [duelistSwap] },
    });
    expect(run.weaponEvolutions[0].target).toBe(2);

    // Parry #1
    run = runReducer(run, { type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
    run = playSet(run);
    expect(run.weaponEvolutions[0].phase).toBe('charging');
    expect(run.weaponEvolutions[0].progress).toBe(1);

    // Parry #2 -> ignites!
    run = runReducer(run, { type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
    run = playSet(run);
    expect(run.weaponEvolutions[0].phase).toBe('active');
  });
});

describe('Weapon Swaps — Slot C (trait) & Slot D (evo_rule)', () => {
  it('Slot C rewrites color, shape, and number AST across weapon rules and evolutions live', () => {
    // 1) Color trait rewrite: Napalm Payload (3 Orange -> 3 Blue)
    const evoId = 'blast-powder:napalm-payload';
    const toBlue = appliedSwapFromDef(getWeaponSwapDef('swap:trait:to-blue')!, 'blast-powder', evoId);
    const resolvedBlue = resolveWeaponEvolution(evoId, [toBlue])!;
    expect(resolvedBlue.condition).toEqual({ kind: 'color_set', color: 'green', target: 3 });
    expect(resolvedBlue.synergyTags).toContain('color_blue');
    expect(resolvedBlue.synergyTags).not.toContain('color_orange');

    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [evoId],
      equippedEvolutions: { 'blast-powder': evoId },
    });
    let run = createRun(testLevel({ foes: [{ name: 'Dummy', hp: 999 }] }), save, {
      seed: 9,
      features: new Set(SWAP_FEATURES),
      overrides: { weaponSwaps: [toBlue] },
    });
    const blueSet = [
      makeCard('b1', 'oval', 'green', 1),
      makeCard('b2', 'diamond', 'green', 2),
      makeCard('b3', 'squiggle', 'green', 3),
    ];
    run = { ...run, board: [...blueSet, ...run.board.slice(3)] };
    run = playSet(run, blueSet);
    expect(run.weaponEvolutions[0].progress).toBe(1);

    // 2) Shape trait rewrite on base weapon: Rally Horn (all Bolts -> all Circles)
    const toCircle = appliedSwapFromDef(getWeaponSwapDef('swap:trait:to-circle')!, 'rally-horn');
    const swappedRally = getSwappedArmoryWeapon('rally-horn', undefined, undefined, [toCircle]) as AdventureWeapon;
    expect(swappedRally.rules?.[2]?.when?.[0]).toEqual({ kind: 'traitMatch', match: { shape: 'oval' } });
    expect(swappedRally.description).toContain('Circles');

    // 3) Number trait rewrite: same-number -> 1-2-3 Ascending
    const sameNumEvoId = 'fortunes-favor:midas-cascade';
    const to123 = appliedSwapFromLens(getSwapLens('lens:trait-123')!, 'fortunes-favor', sameNumEvoId);
    const resolved123 = resolveWeaponEvolution(sameNumEvoId, [to123])!;
    expect(resolved123.source.rules?.[0]?.when?.[0]).toEqual({ kind: 'traitMatch', match: { number: 'diff' } });
    expect(resolved123.synergyTags).toContain('number_diff');
  });

  it('Slot D rewires an evolution rule trigger live (Marked Column -> Every Parry) and tags #swap', () => {
    const evoId = 'blast-powder:cluster-charge';
    const patchDef = getWeaponSwapDef(`swap:evo-rule:${evoId}`)!;
    const swap = appliedSwapFromDef(patchDef, 'blast-powder', evoId);

    const resolved = resolveWeaponEvolution(evoId, [swap])!;
    expect(resolved.source.rules?.[0]?.trigger).toEqual({ on: 'parry' });
    expect(resolved.tagline).toContain('Every Parry blows up the matched column');

    const save = testSave({
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [evoId],
      equippedEvolutions: { 'blast-powder': evoId },
    });
    const lvl = testLevel({
      foes: [
        {
          name: 'Dummy',
          hp: 999,
          parry: {
            attackName: 'Swipe',
            icon: 'lorc/claw-slashes',
            counter: { kind: 'any' },
            cooldownMs: 1000,
            windupMs: 4000,
            perfectWindowMs: 1000,
            penalty: 'heart',
          },
        },
      ],
    });
    let run = createRun(lvl, save, {
      seed: 13,
      features: new Set(SWAP_FEATURES),
      overrides: { weaponSwaps: [swap] },
    });
    run = runReducer(run, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    run = runReducer(run, { type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
    run = playSet(run);

    expect(run.explosionsTriggered).toBeGreaterThanOrEqual(1);
    expect(run.events.some(e => e.source === `evo:${evoId}#0#swap`)).toBe(true);
  });
});

describe('Weapon Swaps — Cross-Weapon Pairs, Blueprints, Understudy & Diff VM', () => {
  it('generates self-contained Cross-Weapon pairs (base_triggers & evo_conditions) that survive partner removal and snapshot cleanly', () => {
    const pairs = listEligibleCrossWeaponSwaps(
      ['blast-powder', 'rally-horn', 'prismatic-ray'],
      {
        'blast-powder': 'blast-powder:cluster-charge',
        'rally-horn': 'rally-horn:vanguard-blast',
        'prismatic-ray': 'prismatic-ray:sweep-beam',
      }
    );

    const triggerPair = pairs.find(
      p => p.exchange === 'base_triggers' && p.weaponAId === 'blast-powder' && p.weaponBId === 'rally-horn'
    );
    expect(triggerPair).toBeDefined();
    expect(triggerPair!.swapA.slot).toBe('cross_weapon');
    expect(triggerPair!.swapA.payload.slot).toBe('base_trigger');
    expect(triggerPair!.swapB.payload.slot).toBe('base_trigger');

    // Removing Rally Horn leaves Blast Powder's concrete swap 100% functional!
    const soloBlast = getSwappedArmoryWeapon('blast-powder', undefined, undefined, [triggerPair!.swapA]) as AdventureWeapon;
    expect(soloBlast.effects.explosionChance).toBe(0);
    expect(soloBlast.rules?.[0]?.trigger).toEqual({ on: 'everyNthSet', n: 4 });

    // Evo condition exchange pair exists too
    const evoPair = pairs.find(
      p => p.exchange === 'evo_conditions' && p.weaponAId === 'blast-powder' && p.weaponBId === 'prismatic-ray'
    );
    expect(evoPair).toBeDefined();

    // snapshotBlueprintSwaps flattens concrete & symbolic cross_weapon swaps into standalone 'blueprint' entries
    const snapped = snapshotBlueprintSwaps('blast-powder', [triggerPair!.swapA]);
    expect(snapped).toHaveLength(1);
    expect(snapped[0].source).toBe('blueprint');
    expect(snapped[0].slot).toBe('base_trigger');
    expect(snapped[0].partnerWeaponId).toBeUndefined();

    const symbolicCross: AppliedWeaponSwap = {
      swapId: 'cross:sym',
      weaponId: 'blast-powder',
      slot: 'cross_weapon',
      payload: { slot: 'cross_weapon', exchange: 'base_triggers', partnerWeaponId: 'catalyst-prism' },
      source: 'summit_forge',
      partnerWeaponId: 'catalyst-prism',
      label: "Catalyst Prism's Trigger",
    };
    const flattenedSymbolic = snapshotBlueprintSwaps('blast-powder', [symbolicCross]);
    expect(flattenedSymbolic).toHaveLength(1);
    expect(flattenedSymbolic[0].payload.slot).toBe('base_trigger');
    expect(flattenedSymbolic[0].powerScalePct).toBe(200);
  });

  it('keeps Understudy copying unswapped base left neighbor so Singleton Lenses cannot be duplicated', () => {
    const cadenceSwap = appliedSwapFromLens(getSwapLens('lens:cadence-3rd')!, 'blast-powder');
    const belt = charmWeapons(['blast-powder', 'understudy'], undefined, [cadenceSwap]);
    const blast = belt[0] as AdventureWeapon;
    const understudy = belt[1] as AdventureWeapon;

    expect(blast.effects.explosionChance).toBe(0);
    expect(blast.rules?.some(r => r.trigger.on === 'everyNthSet')).toBe(true);
    // Understudy retains base unswapped Blast Powder (70% All-Circle chance, no swapped rule)
    expect(understudy.effects.explosionChance).toBe(70);
    expect(understudy.rules).toBeUndefined();
  });

  it('builds CVD-safe Before -> After WeaponSwapDiffVM with exact segments & reflects swapped evos in UI view models', () => {
    const orangeSwap = appliedSwapFromDef(getWeaponSwapDef('swap:trigger:all-orange')!, 'blast-powder');
    const diffNormal = buildWeaponSwapDiff('blast-powder', orangeSwap, { colorblind: false });
    const diffCvd = buildWeaponSwapDiff('blast-powder', orangeSwap, { colorblind: true });

    expect(diffNormal.slotLabel).toBe('TRIGGER SWAP');
    expect(diffNormal.slotLabel).not.toMatch(/Slot [A-D]/i);
    expect(diffNormal.targetScope).toBe('weapon');
    expect(diffNormal.powerBadge).toBe('Guaranteed');
    expect(diffNormal.beforeText).toContain('All-Circle matches have a 70% chance');
    expect(diffNormal.afterText).toContain('all-Orange match');
    expect(diffCvd.afterText).toContain('Orange (O)');
    expect(diffCvd.badgeLabel).toContain('Orange (O)');
    expect(diffNormal.segments.some(s => s.tone === 'removed')).toBe(true);
    expect(diffNormal.segments.some(s => s.tone === 'added')).toBe(true);

    // Quicken Lens inline diff splits cleanly around 3 -> 2
    const evoId = 'blast-powder:cluster-charge';
    const quickenSwap = appliedSwapFromLens(getSwapLens('lens:evo-quicken')!, 'blast-powder', evoId);
    const evoDiff = buildWeaponSwapDiff('blast-powder', quickenSwap, { evoId });
    expect(evoDiff.slotLabel).toBe('EVOLUTION UNLOCK SWAP');
    expect(evoDiff.beforePhrase).toBe('3');
    expect(evoDiff.afterPhrase).toBe('2');
    expect(evoDiff.prefixText + evoDiff.beforePhrase + evoDiff.suffixText).toBe(evoDiff.beforeText);
    expect(evoDiff.prefixText + evoDiff.afterPhrase + evoDiff.suffixText).toBe(evoDiff.afterText);

    // evolutionViewModel reflects swapped condition & tagline
    const baseEvo = getWeaponEvolution(evoId)!;
    const vm = buildWeaponEvolutionVM(baseEvo, { weaponSwaps: [quickenSwap] });
    expect(vm.conditionFull).toContain('2 explosions');
    expect(vm.conditionShort).toContain('2');

    const liveVm = buildEvolutionLiveState(
      {
        weaponId: 'blast-powder',
        evoId,
        phase: 'charging',
        progress: 1,
        target: 2,
        almostReady: true,
        activeRemainingMs: 0,
        durationMs: 18000,
        cooldownRemainingMs: 0,
        triggersCount: 0,
      },
      { weaponSwaps: [quickenSwap] }
    );
    expect(liveVm?.conditionFull).toContain('2 explosions');
  });

  it('lists eligible swaps and lenses without duplicates or no-ops', () => {
    const bpSwaps = listEligibleSwapsForWeapon('blast-powder', { evoId: 'blast-powder:cluster-charge' });
    expect(bpSwaps.length).toBeGreaterThan(15);
    expect(bpSwaps.some(s => s.slot === 'base_trigger')).toBe(true);
    expect(bpSwaps.some(s => s.slot === 'evo_condition')).toBe(true);
    expect(bpSwaps.some(s => s.slot === 'evo_rule')).toBe(true);

    const bpLenses = listEligibleLensesForWeapon('blast-powder', {
      evoId: 'blast-powder:cluster-charge',
      unlockedLensIds: SWAP_LENSES.map(l => l.id),
    });
    expect(bpLenses.some(l => l.id === 'lens:cadence-3rd')).toBe(true);
    expect(bpLenses.some(l => l.id === 'lens:evo-quicken')).toBe(true);
    expect(swapsForWeapon([], 'blast-powder')).toEqual([]);
  });
});

describe('Weapon Swaps — Progression, Persistence, Mutual Exclusion & Migration', () => {
  beforeEach(() => {
    resetAdventureSave();
  });

  it('defaults swap fields cleanly on createNewSave and unlocks Swaps + starter Lens on 3-1 and 2nd Lens Slot on 3-10', () => {
    const fresh = createNewSave();
    expect(fresh.swapsUnlocked).toBe(false);
    expect(fresh.unlockedSwapLenses).toEqual([]);
    expect(fresh.equippedSwapLenses).toEqual({});
    expect(fresh.summitBlueprints).toEqual([]);
    expect(fresh.activeBlueprintId).toBeNull();
    expect(swapLensSlotsOf(fresh)).toBe(0);
    expect(CAMPAIGN_FEATURES.swaps.clearLevel).toBe('3-1');

    // Clear 3-1 -> unlocks swaps feature + starter lens:cadence-3rd + 1 Lens Slot
    const res31 = applyLevelResult(fresh, getLevel('3-1'), 1, 0);
    expect(res31.save.swapsUnlocked).toBe(true);
    expect(res31.save.unlockedSwapLenses).toContain(STARTER_SWAP_LENS_ID);
    expect(swapLensSlotsOf(res31.save)).toBe(1);
    expect(res31.unlocks).toContainEqual({ kind: 'feature', feature: 'swaps', star: 1 });
    expect(res31.unlocks).toContainEqual({
      kind: 'swap_lens',
      id: STARTER_SWAP_LENS_ID,
      star: 1,
      firstLens: true,
    });
    expect(getFeaturesForLevel(getLevel('3-2'), res31.save).has('swaps')).toBe(true);

    // Clear 3-10 -> unlocks 2nd Lens Slot!
    const res310 = applyLevelResult(res31.save, getLevel(LENS_SLOT_2_UNLOCK_LEVEL_ID), 1, 0);
    expect(swapLensSlotsOf(res310.save)).toBe(2);
    expect(res310.unlocks).toContainEqual({
      kind: 'lens_slot',
      slotNumber: 2,
      levelId: '3-10',
      star: 1,
    });
  });

  it('enforces singleton Lenses, 1..2 slot cap, 1 active Blueprint max, and Blueprint <-> Lens mutual exclusion without consuming a Lens Slot', () => {
    let save: AdventureSave = {
      ...createNewSave(),
      armory: ['blast-powder', 'prismatic-ray', 'flint-spark'],
      charms: ['blast-powder', 'prismatic-ray', 'flint-spark'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd', 'lens:marked-trigger'],
      stars: { '3-1': 1 }, // 1 Lens Slot
    };

    // Socket Cadence Lens onto Blast Powder (uses slot 1 of 1)
    save = equipSwapLens(save, 'lens:cadence-3rd', 'blast-powder');
    expect(save.equippedSwapLenses?.['lens:cadence-3rd']?.weaponId).toBe('blast-powder');

    // Trying to add a 2nd lens onto a DIFFERENT weapon while at 1/1 slot cap is rejected
    const capped = equipSwapLens(save, 'lens:marked-trigger', 'prismatic-ray');
    expect(Object.keys(capped.equippedSwapLenses ?? {})).toHaveLength(1);
    expect(capped.equippedSwapLenses?.['lens:marked-trigger']).toBeUndefined();

    // Moving the SAME singleton lens onto Prismatic Ray is allowed & unbinds Blast Powder
    save = equipSwapLens(save, 'lens:cadence-3rd', 'prismatic-ray');
    expect(save.equippedSwapLenses?.['lens:cadence-3rd']?.weaponId).toBe('prismatic-ray');
    expect(Object.keys(save.equippedSwapLenses ?? {})).toHaveLength(1);

    // Replacing the lens on the SAME weapon (Prismatic Ray) stays within 1/1 slot cap
    save = equipSwapLens(save, 'lens:marked-trigger', 'prismatic-ray');
    expect(save.equippedSwapLenses?.['lens:marked-trigger']?.weaponId).toBe('prismatic-ray');
    expect(save.equippedSwapLenses?.['lens:cadence-3rd']).toBeUndefined();

    // Clear 3-10 -> 2 Lens Slots! Now BOTH lenses fit on 2 weapons
    save = { ...save, stars: { ...save.stars, '3-10': 1 } };
    save = equipSwapLens(save, 'lens:cadence-3rd', 'blast-powder');
    expect(Object.keys(save.equippedSwapLenses ?? {})).toHaveLength(2);

    // Save 2 Summit Blueprints (Flint Spark + Blast Powder)
    const bpFlint = makeBlueprint('flint-spark', [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'flint-spark', undefined, 'blueprint'),
    ]);
    const bpBlast = makeBlueprint('blast-powder', [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:rainbow')!, 'blast-powder', undefined, 'blueprint'),
    ]);
    save = upsertSummitBlueprint(save, bpFlint);
    save = upsertSummitBlueprint(save, bpBlast);
    expect(save.summitBlueprints).toHaveLength(2);

    // Activating Flint Spark Blueprint does NOT consume either of the 2 Lens Slots!
    save = toggleActiveBlueprint(save, bpFlint.id);
    expect(save.activeBlueprintId).toBe(bpFlint.id);
    expect(Object.keys(save.equippedSwapLenses ?? {})).toHaveLength(2);
    const activeSwaps = resolveAdventureWeaponSwaps(save);
    expect(activeSwaps).toHaveLength(3); // 1 Blueprint (Flint) + 2 Lenses (Prismatic + Blast)

    // Activating Blast Powder Blueprint switches Flint OFF (cap 1 active) AND auto-unslots Cadence Lens off Blast Powder!
    save = toggleActiveBlueprint(save, bpBlast.id);
    expect(save.activeBlueprintId).toBe(bpBlast.id);
    expect(save.equippedSwapLenses?.['lens:cadence-3rd']).toBeUndefined();
    expect(save.equippedSwapLenses?.['lens:marked-trigger']?.weaponId).toBe('prismatic-ray');

    // Re-socketing a Lens onto Blast Powder auto-disables Blast Powder's active Blueprint!
    save = equipSwapLens(save, 'lens:cadence-3rd', 'blast-powder');
    expect(save.activeBlueprintId).toBeNull();
    expect(save.equippedSwapLenses?.['lens:cadence-3rd']?.weaponId).toBe('blast-powder');

    // Unequip helpers work cleanly
    save = unequipLensOnWeapon(save, 'blast-powder');
    expect(save.equippedSwapLenses?.['lens:cadence-3rd']).toBeUndefined();
    save = unequipSwapLens(save, 'lens:marked-trigger');
    expect(save.equippedSwapLenses).toEqual({});

    // Locked weapon Blueprint cannot be activated before unlocking the weapon in Adventure Armory
    const bpLocked = makeBlueprint('time-drop', [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'time-drop', undefined, 'blueprint'),
    ]);
    save = upsertSummitBlueprint(save, bpLocked);
    expect(toggleActiveBlueprint(save, bpLocked.id).activeBlueprintId).toBeNull();
  });

  it('caps Summit Blueprints at 1 per weaponId (newer replaces older) and max 12 total', () => {
    let save = createNewSave();
    const candidates = SLOT_A_PROC_WEAPON_IDS.slice(0, 14);
    candidates.forEach((wId, idx) => {
      const bp = makeBlueprint(
        wId,
        [appliedSwapFromDef(getWeaponSwapDef('swap:trigger:every-3rd')!, wId, undefined, 'blueprint')],
        { id: `bp:${wId}:v1`, provenance: { fighter: 'Orange Tabby', ascension: 0, actCleared: 1, wonClimb: true, seed: idx, savedAt: idx + 1 } }
      );
      save = upsertSummitBlueprint(save, bp);
    });
    expect(save.summitBlueprints).toHaveLength(MAX_SUMMIT_BLUEPRINTS);

    // Replacing an existing weaponId keeps total count and replaces older entry
    const targetId = save.summitBlueprints![0].weaponId;
    const replacement = makeBlueprint(
      targetId,
      [appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, targetId, undefined, 'blueprint')],
      { id: `bp:${targetId}:v2` }
    );
    save = upsertSummitBlueprint(save, replacement);
    expect(save.summitBlueprints).toHaveLength(MAX_SUMMIT_BLUEPRINTS);
    expect(save.summitBlueprints!.filter(b => b.weaponId === targetId)).toHaveLength(1);
    expect(save.summitBlueprints!.find(b => b.weaponId === targetId)?.id).toBe(`bp:${targetId}:v2`);
  });

  it('reconcileUnlocks backfills swapsUnlocked & starter Cadence Lens on existing W3+ saves without double coins, and createMaxedSave unlocks all 12 Lenses', () => {
    const legacyW3Save = {
      ...createNewSave(),
      coins: 123,
      lifetimeCoins: 500,
      stars: { '3-1': 2 },
      swapsUnlocked: false,
      unlockedSwapLenses: [],
    };
    const reconciled = reconcileUnlocks(legacyW3Save);
    expect(reconciled.swapsUnlocked).toBe(true);
    expect(reconciled.unlockedSwapLenses).toContain(STARTER_SWAP_LENS_ID);
    expect(reconciled.coins).toBe(123); // zero double coins

    const maxed = createMaxedSave();
    expect(maxed.swapsUnlocked).toBe(true);
    expect(maxed.unlockedSwapLenses).toHaveLength(12);
    expect(swapLensSlotsOf(maxed)).toBe(2);
  });

  it('saveSummitBlueprintToAdventure persists transactionally and protects version > 1 saves', () => {
    const base = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
    };
    writeAdventureSave(base);

    const bp = makeBlueprint('blast-powder', [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'blast-powder', undefined, 'blueprint'),
    ]);
    const saved = saveSummitBlueprintToAdventure(bp);
    expect(saved?.summitBlueprints?.map(b => b.id)).toContain(bp.id);

    const reloaded = loadAdventureSave();
    expect(reloaded.summitBlueprints).toHaveLength(1);
    expect(reloaded.summitBlueprints?.[0].id).toBe(bp.id);

    // Future version > 1 save must NOT be downgraded and keeps its backup
    const futurePayload = { ...base, version: 2, futureField: 'keep-me' };
    storage.set(ADVENTURE_SAVE_KEY, JSON.stringify(futurePayload));
    const mergedFuture = saveSummitBlueprintToAdventure(bp);
    expect(mergedFuture?.summitBlueprints?.[0].id).toBe(bp.id);
    const rawAfter = JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!);
    expect(rawAfter.version).toBe(2);
    expect(rawAfter.futureField).toBe('keep-me');
    expect(rawAfter.summitBlueprints).toHaveLength(1);
    expect(storage.getString(ADVENTURE_BACKUP_KEY)).toBeDefined();

    // Hydrating legacy v1 JSON lacking all swap fields defaults cleanly
    const legacyHydrated = hydrateAdventureSave({ version: 1, coins: 50, stars: { '3-1': 1 } });
    expect(legacyHydrated?.swapsUnlocked).toBe(true);
    expect(legacyHydrated?.unlockedSwapLenses).toContain(STARTER_SWAP_LENS_ID);
    expect(legacyHydrated?.summitBlueprints).toEqual([]);
    expect(legacyHydrated?.activeBlueprintId).toBeNull();
  });

  it('startingLoadout automatically applies Adventure Lenses and Active Blueprint into combat loadout', () => {
    const bp = makeBlueprint('flint-spark', [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'flint-spark', undefined, 'blueprint'),
    ]);
    let save = {
      ...createNewSave(),
      armory: ['blast-powder', 'flint-spark'],
      charms: ['blast-powder', 'flint-spark'],
      stars: { '3-1': 1 },
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd'],
      equippedSwapLenses: { 'lens:cadence-3rd': { weaponId: 'blast-powder' } },
      summitBlueprints: [bp],
      activeBlueprintId: bp.id,
    };

    const loadout = startingLoadout(getLevel('3-2'), save);
    expect(loadout.features.has('swaps')).toBe(true);
    expect(loadout.weaponSwaps).toHaveLength(2);
    expect(loadout.stats.explosionChance).toBe(0);
    expect(loadout.stats.fireSpreadChance).toBe(0);
  });

  it('Slot C Trait Swaps have ZERO banish-vs-requirement conflicts or self-transforms across all 207 evolutions', () => {
    const allEvos = [...WEAPON_EVOLUTION_MAP.values()];
    expect(allEvos.length).toBeGreaterThanOrEqual(200);

    const scanEffects = (
      effs: readonly any[] | undefined,
      bC: Set<string>,
      bS: Set<string>,
      wC: Set<string>,
      wS: Set<string>,
      selfXform: string[]
    ) => {
      for (const ef of effs ?? []) {
        if (ef.do === 'setRefillBias') {
          for (const c of ef.bias.banishColors ?? []) bC.add(c);
          for (const s of ef.bias.banishShapes ?? []) bS.add(s);
          if (ef.bias.forceColor) wC.add(ef.bias.forceColor);
          if (ef.bias.forceShape) wS.add(ef.bias.forceShape);
        }
        if (ef.do === 'transformBoardCards' && ef.fromShape && ef.toShape && ef.fromShape === ef.toShape) {
          selfXform.push(ef.fromShape);
        }
        if (ef.thenEffects) scanEffects(ef.thenEffects, bC, bS, wC, wS, selfXform);
      }
    };

    const conflicts: string[] = [];
    for (const evo of allEvos) {
      for (const sw of SLOT_C_TRAIT_SWAPS) {
        if (!isSwapSpecEligibleForWeapon(evo.weaponId, sw.payload, { evoId: evo.id })) continue;
        const res = resolveWeaponEvolution(evo.id, [
          appliedSwapFromDef(sw, evo.weaponId, evo.id),
        ])!;
        const banishC = new Set<string>([
          ...(res.source.modifiers?.refillBias?.banishColors ?? []),
          ...(res.source.modifiers?.echoRefillBias?.banishColors ?? []),
        ]);
        const banishS = new Set<string>([
          ...(res.source.modifiers?.refillBias?.banishShapes ?? []),
          ...(res.source.modifiers?.echoRefillBias?.banishShapes ?? []),
        ]);
        const wantC = new Set<string>();
        const wantS = new Set<string>();
        const selfXform: string[] = [];
        if (res.source.modifiers?.refillBias?.forceColor) wantC.add(res.source.modifiers.refillBias.forceColor);
        if (res.source.modifiers?.refillBias?.forceShape) wantS.add(res.source.modifiers.refillBias.forceShape);
        if (res.condition.kind === 'color_set' && !res.condition.exclude && res.condition.color !== 'any_same') {
          wantC.add(res.condition.color);
        }
        if (
          res.condition.kind === 'shape_set' &&
          !res.condition.exclude &&
          res.condition.shape !== 'any_same' &&
          res.condition.shape !== 'all_diff'
        ) {
          wantS.add(res.condition.shape);
        }
        for (const r of res.source.rules ?? []) {
          for (const c of r.when ?? []) {
            if (c.kind === 'traitMatch') {
              if ('color' in c.match) wantC.add(c.match.color);
              if ('shape' in c.match) wantS.add(c.match.shape);
              if ('noColor' in c.match) banishC.add(c.match.noColor);
              if ('noShape' in c.match) banishS.add(c.match.noShape);
            }
            if (c.kind === 'traitOnBoardAtLeast') {
              if (c.color) wantC.add(c.color);
              if (c.shape) wantS.add(c.shape);
            }
          }
          scanEffects(r.effects, banishC, banishS, wantC, wantS, selfXform);
        }
        scanEffects(res.openingEffects, banishC, banishS, wantC, wantS, selfXform);
        scanEffects(res.onAscend, banishC, banishS, wantC, wantS, selfXform);
        for (const x of [
          ...(res.source.modifiers?.conditionalDamage ?? []),
          ...(res.source.modifiers?.conditionalMultiplier ?? []),
          ...(res.source.modifiers?.setDamagePerScale ?? []),
          ...(res.source.modifiers?.setMultPerScale ?? []),
          ...(res.source.modifiers?.evoDamage ?? []),
          ...(res.source.modifiers?.evoMultiplier ?? []),
        ]) {
          for (const c of x.when ?? []) {
            if (c.kind === 'traitMatch') {
              if ('color' in c.match) wantC.add(c.match.color);
              if ('shape' in c.match) wantS.add(c.match.shape);
              if ('noColor' in c.match) banishC.add(c.match.noColor);
              if ('noShape' in c.match) banishS.add(c.match.noShape);
            }
          }
        }
        const cClash = [...wantC].filter(c => banishC.has(c));
        const sClash = [...wantS].filter(s => banishS.has(s));
        if (cClash.length || sClash.length || selfXform.length) {
          conflicts.push(`${evo.id}+${sw.id}`);
        }
      }
    }
    expect(conflicts).toEqual([]);

    // Specific bijective & anti-trait spot checks
    const circleMold = getWeaponSwapDef('swap:trait:to-circle')!;
    const sweepSwapped = resolveWeaponEvolution('prismatic-ray:sweep-beam', [
      appliedSwapFromDef(circleMold, 'prismatic-ray', 'prismatic-ray:sweep-beam'),
    ])!;
    expect(sweepSwapped.conditionText).toBe('Make 3 Circle matches');
    expect(sweepSwapped.source.modifiers?.refillBias?.banishShapes).toEqual(['diamond']);
    expect(sweepSwapped.tagline).toContain('Banishes Triangles; Circle matches');

    const diff = buildWeaponSwapDiff(
      'prismatic-ray',
      appliedSwapFromDef(circleMold, 'prismatic-ray', 'prismatic-ray:sweep-beam'),
      { evoId: 'prismatic-ray:sweep-beam' }
    );
    expect(diff.targetEvoName).toBe('Triangle Prism');

    // Anti-trait / already-matching evolutions are ineligible
    const emberDye = getWeaponSwapDef('swap:trait:to-orange')!;
    const azureDye = getWeaponSwapDef('swap:trait:to-blue')!;
    expect(
      isSwapSpecEligibleForWeapon('devils-bargain', emberDye.payload, { evoId: 'devils-bargain:brimstone-contract' })
    ).toBe(false);
    expect(
      isSwapSpecEligibleForWeapon('odd-one-out', azureDye.payload, { evoId: 'odd-one-out:outlier-surge' })
    ).toBe(false);
    expect(
      isSwapSpecEligibleForWeapon('chain-reaction', circleMold.payload, { evoId: 'chain-reaction:crystal-choir' })
    ).toBe(false);
  });

  it('rejects Blast Powder + all-circles and Flint Spark + all-orange no-op swaps', () => {
    expect(
      isSwapSpecEligibleForWeapon('blast-powder', { slot: 'base_trigger', spec: BASE_TRIGGER_SPECS['all-circles'] })
    ).toBe(false);
    expect(
      isSwapSpecEligibleForWeapon('flint-spark', { slot: 'base_trigger', spec: BASE_TRIGGER_SPECS['all-orange'] })
    ).toBe(false);
  });

  it('Slot D patches clear leaked everyNth, sync sibling rules, replace trigger-bound effects, and preserve grammar', () => {
    const resolveD = (evoId: string) => {
      const patch = SLOT_D_EVO_RULE_PATCHES.find(p => p.evoId === evoId)!;
      expect(patch).toBeDefined();
      const orig = getWeaponEvolution(evoId)!;
      expect(orig.tagline).toContain(patch.beforePhrase);
      return resolveWeaponEvolution(evoId, [
        {
          swapId: `swap:evo-rule:${evoId}`,
          weaponId: orig.weaponId,
          slot: 'evo_rule',
          payload: { slot: 'evo_rule', patch },
          source: 'summit_forge',
          label: 'Rewire',
          evoId,
        },
      ])!;
    };

    // Leaked everyNth cleared on 4 evos, preserved explicitly on stitch-and-mend
    expect(resolveD('pinata:gilded-jackpot').source.rules?.[0]?.everyNth).toBeUndefined();
    expect(resolveD('amplifier-coil:power-grid').source.rules?.[0]?.everyNth).toBeUndefined();
    expect(resolveD('growth-seed:world-tree').source.rules?.[0]?.everyNth).toBeUndefined();
    expect(resolveD('magnet:shrapnel-magnet').source.rules?.[0]?.everyNth).toBeUndefined();
    expect(resolveD('connector:stitch-and-mend').source.rules?.[0]?.everyNth).toBe(3);

    // Effect overrides fire cleanly without old-trigger state dependencies
    const corona = resolveD('flint-spark:hellfire-corona');
    expect(corona.source.rules?.[0]?.effects.some(e => e.do === 'ignite' && e.target === 'row')).toBe(true);
    expect(corona.source.rules?.[0]?.effects.some(e => e.do === 'stripSticky')).toBe(false);
    expect(corona.tagline).toContain('Matching a Marked card ignites its row');

    const refraction = resolveD('prismatic-ray:prism-refraction');
    expect(refraction.source.rules?.[0]?.effects.some(e => e.do === 'laser' && e.area.shape === 'cross')).toBe(true);
    expect(refraction.source.rules?.[0]?.effects.some(e => e.do === 'drainHolo')).toBe(false);

    // Multi-rule siblings stay in lockstep
    const cadence = resolveD('war-drum:battle-cadence');
    expect(cadence.source.rules?.[0]?.when).toEqual([{ kind: 'traitMatch', match: { shape: 'squiggle' } }]);
    expect(cadence.source.rules?.[1]?.when).toEqual([{ kind: 'traitMatch', match: { shape: 'squiggle' } }]);
    expect(cadence.source.rules?.[1]?.everyNth).toBe(3);

    const resonance = resolveD('echo-stone:resonance-wave');
    expect(resonance.source.rules?.[0]?.trigger).toEqual({ on: 'markedMatched' });
    expect(resonance.source.rules?.[1]?.trigger).toEqual({ on: 'markedMatched' });

    const rewind = resolveD('temporal-rift:rewind-ward');
    expect(rewind.source.rules?.[0]?.trigger).toEqual({ on: 'rainbow' });
    expect(rewind.source.rules?.[1]?.trigger).toEqual({ on: 'rainbow' });
    expect(rewind.source.rules?.[1]?.when).toEqual([{ kind: 'chance', pct: 50 }]);

    // No dangling pronouns
    const cluster = resolveD('blast-powder:cluster-charge');
    expect(cluster.tagline).toContain('Every Parry blows up the matched column');
    expect(cluster.tagline).not.toContain('its whole column');

    const quiver = resolveD('field-stone:megalith-quiver');
    expect(quiver.tagline).toContain('to a matched row');
    expect(quiver.tagline).not.toContain('to that line');
  });

  it('pre-3-1 save with an active Summit Blueprint enables swaps feature on World 1/2 levels', () => {
    const bp = makeBlueprint('blast-powder', [
      appliedSwapFromDef(getWeaponSwapDef('swap:trigger:parry')!, 'blast-powder', undefined, 'blueprint'),
    ]);
    const preW3Save: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-2': 3 },
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      swapsUnlocked: false,
      summitBlueprints: [bp],
      activeBlueprintId: bp.id,
    };
    expect(getFeaturesForLevel(getLevel('1-3'), preW3Save).has('swaps')).toBe(true);
  });
});

describe('Weapon Swaps — Fixed-Cadence Trigger Swaps, Compatibility Hints & Diff Casing', () => {
  it('enables base_trigger Lenses on all 5 fixed-cadence weapons with 1x/1.5x/2x scaling and rejects native no-ops', () => {
    const cadenceLens = getSwapLens('lens:cadence-3rd')!;
    const targetLens = getSwapLens('lens:marked-trigger')!;
    const riposteLens = getSwapLens('lens:parry-trigger')!;
    const bloodOathLens = getSwapLens('lens:hurt-trigger')!;
    const rainbowSwap = getWeaponSwapDef('swap:trigger:rainbow')!;

    for (const wId of FIXED_CADENCE_DONOR_IDS) {
      expect(isSwapSpecEligibleForWeapon(wId, cadenceLens.payload)).toBe(true);
      expect(isSwapSpecEligibleForWeapon(wId, targetLens.payload)).toBe(true);
      expect(isSwapSpecEligibleForWeapon(wId, riposteLens.payload)).toBe(true);
    }

    // Native identical triggers are rejected cleanly
    expect(isSwapSpecEligibleForWeapon('revenge-linker', bloodOathLens.payload)).toBe(false);
    expect(isSwapSpecEligibleForWeapon('catalyst-prism', rainbowSwap.payload)).toBe(false);

    // Effect scaling across 1x / 1.5x / 2x on Rally Horn, War Drum, Clarity Lens, Catalyst Prism & Revenge Linker
    const rally15 = getSwappedArmoryWeapon('rally-horn', undefined, undefined, [
      appliedSwapFromLens(targetLens, 'rally-horn'),
    ]) as AdventureWeapon;
    const rally20 = getSwappedArmoryWeapon('rally-horn', undefined, undefined, [
      appliedSwapFromLens(riposteLens, 'rally-horn'),
    ]) as AdventureWeapon;
    expect(rally15.rules?.[1]?.effects[0]).toEqual({ do: 'damage', amount: 27 });
    expect(rally20.rules?.[1]?.effects[0]).toEqual({ do: 'damage', amount: 36 });

    const drum20 = getSwappedArmoryWeapon('war-drum', undefined, undefined, [
      appliedSwapFromLens(riposteLens, 'war-drum'),
    ]) as AdventureWeapon;
    expect(drum20.rules?.[0]?.trigger).toEqual({ on: 'parry' });
    expect(drum20.rules?.[0]?.effects).toEqual([
      { do: 'empowerBoard', amount: 4 },
      { do: 'damage', amount: 28 },
    ]);

    const clarity20 = getSwappedArmoryWeapon('clarity-lens', undefined, undefined, [
      appliedSwapFromLens(riposteLens, 'clarity-lens'),
    ]) as AdventureWeapon;
    expect(clarity20.rules?.[0]?.effects).toEqual([
      { do: 'simplify', ms: 20000 },
      { do: 'empowerBoard', amount: 32 },
    ]);

    const prism20 = getSwappedArmoryWeapon('catalyst-prism', undefined, undefined, [
      appliedSwapFromLens(riposteLens, 'catalyst-prism'),
    ]) as AdventureWeapon;
    expect(prism20.rules?.[0]?.effects).toEqual([
      { do: 'damage', amount: 8 },
      { do: 'convert', to: 'holo', count: 2 },
      { do: 'ascendEvolution', target: 'all', amount: 2 },
    ]);

    const revenge20 = getSwappedArmoryWeapon('revenge-linker', undefined, undefined, [
      appliedSwapFromLens(riposteLens, 'revenge-linker'),
    ]) as AdventureWeapon;
    expect(revenge20.rules?.[2]?.trigger).toEqual({ on: 'parry' });
    expect(revenge20.rules?.[2]?.effects).toEqual([
      { do: 'damage', amount: 40 },
      { do: 'explode', area: { shape: 'random', count: 2 } },
      { do: 'link', count: 2 },
    ]);
  });

  it('runs fixed-cadence weapons with swapped Trigger Lenses live through createRun + runReducer', () => {
    const cadenceLens = getSwapLens('lens:cadence-3rd')!;
    const riposteLens = getSwapLens('lens:parry-trigger')!;
    const parryFoeLevel = testLevel({
      foes: [
        {
          name: 'Sparring Bot',
          hp: 2000,
          parry: {
            attackName: 'Swipe',
            icon: 'lorc/claw-slashes',
            counter: { kind: 'any' },
            cooldownMs: 1000,
            windupMs: 4000,
            perfectWindowMs: 1000,
            penalty: 'heart',
          },
        },
      ],
    });

    // 1) Rally Horn + Riposte Lens fires 2x Rally blast on Parry (and preserves Bolt Rally hook)
    const rallySave = testSave({
      armory: ['rally-horn'],
      charms: ['rally-horn'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:parry-trigger'],
      equippedSwapLenses: { 'lens:parry-trigger': { weaponId: 'rally-horn' } },
    });
    let rallyRun = createRun(parryFoeLevel, rallySave, { seed: 31, features: new Set(SWAP_FEATURES) });
    rallyRun = playSet(rallyRun); // Match 1 (wave opener)
    rallyRun = runReducer(rallyRun, { type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
    rallyRun = playSet(rallyRun); // Match 2 triggers Parry -> swapped Rally rule fires!
    expect(rallyRun.events.some(e => e.source?.includes('rally-horn#1#swap'))).toBe(true);

    // 2) War Drum + Cadence Lens fires on every 3rd match (even without 3 sets within 14s)
    const drumSave = testSave({
      armory: ['war-drum'],
      charms: ['war-drum'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd'],
      equippedSwapLenses: { 'lens:cadence-3rd': { weaponId: 'war-drum' } },
    });
    let drumRun = createRun(testLevel({ foes: [{ name: 'Tank', hp: 2000 }] }), drumSave, {
      seed: 32,
      features: new Set(SWAP_FEATURES),
    });
    drumRun = playSet(drumRun);
    drumRun = runReducer(drumRun, { type: 'TICK', ms: 20000 });
    drumRun = playSet(drumRun);
    drumRun = runReducer(drumRun, { type: 'TICK', ms: 20000 });
    drumRun = playSet(drumRun); // 3rd match, 40s elapsed -> still fires via Cadence Lens!
    expect(drumRun.events.some(e => e.source?.includes('war-drum#0#swap'))).toBe(true);

    // 3) Clarity Lens + Cadence Lens simplifies on match 3 instead of match 5
    const claritySave = testSave({
      armory: ['clarity-lens'],
      charms: ['clarity-lens'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd'],
      equippedSwapLenses: { 'lens:cadence-3rd': { weaponId: 'clarity-lens' } },
    });
    let clarityRun = createRun(testLevel({ foes: [{ name: 'Tank', hp: 2000 }] }), claritySave, {
      seed: 33,
      features: new Set(SWAP_FEATURES),
    });
    clarityRun = playSet(clarityRun);
    clarityRun = playSet(clarityRun);
    expect(clarityRun.events.some(e => e.source?.includes('clarity-lens#0#swap'))).toBe(false);
    clarityRun = playSet(clarityRun);
    expect(clarityRun.events.some(e => e.source?.includes('clarity-lens#0#swap'))).toBe(true);

    // 4) Catalyst Prism + Cadence Lens triggers on match 3 without needing a Rainbow Match
    const prismSave = testSave({
      armory: ['catalyst-prism'],
      charms: ['catalyst-prism'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:cadence-3rd'],
      equippedSwapLenses: { 'lens:cadence-3rd': { weaponId: 'catalyst-prism' } },
    });
    let prismRun = createRun(testLevel({ foes: [{ name: 'Tank', hp: 2000 }] }), prismSave, {
      seed: 34,
      features: new Set(SWAP_FEATURES),
    });
    prismRun = playSet(prismRun);
    prismRun = playSet(prismRun);
    prismRun = playSet(prismRun);
    expect(prismRun.events.some(e => e.source?.includes('catalyst-prism#0#swap'))).toBe(true);

    // 5) Revenge Linker + Riposte Lens triggers swapped Revenge rule on Parry without losing a heart
    const revengeSave = testSave({
      armory: ['revenge-linker'],
      charms: ['revenge-linker'],
      swapsUnlocked: true,
      unlockedSwapLenses: ['lens:parry-trigger'],
      equippedSwapLenses: { 'lens:parry-trigger': { weaponId: 'revenge-linker' } },
    });
    let revengeRun = createRun(parryFoeLevel, revengeSave, { seed: 35, features: new Set(SWAP_FEATURES) });
    revengeRun = runReducer(revengeRun, { type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
    revengeRun = playSet(revengeRun);
    expect(revengeRun.events.some(e => e.source?.includes('revenge-linker#2#swap'))).toBe(true);
    expect(buildWeaponSwapDiff('rally-horn', appliedSwapFromLens(cadenceLens, 'rally-horn')).beforeText).toBe(
      'On every 4th match, fire a Rally blast.'
    );
    expect(buildWeaponSwapDiff('revenge-linker', appliedSwapFromLens(riposteLens, 'revenge-linker')).beforeText).toBe(
      'Whenever you lose a heart, blast a card and link 2 cards.'
    );
  });

  it('produces properly capitalized, grammatical, Mom-readable Before & After diffs across EVERY eligible weapon × EVERY Swap Lens (including Piñata)', () => {
    const BANNED_JARGON =
      /\b(compound|compounding|perm|mult|dmg|evo|diff-shape|diffCount|Same-#|Overheal|Overhealing|Trio|points)\b|\/Max♥|\/Overheal|\/card over 12|\(Ascend:|Charged Card|1\/turn/i;

    // Specific Piñata regression check (previously started with lowercase "each match has a ...")
    const pinataDiff = buildWeaponSwapDiff(
      'pinata',
      appliedSwapFromLens(getSwapLens('lens:cadence-3rd')!, 'pinata')
    );
    expect(pinataDiff.beforePhrase).toBe('Each match has a 25% chance');
    expect(pinataDiff.beforeText).toBe('Each match has a 25% chance to hang a Sticky Piñata card on the board.');
    expect(pinataDiff.afterText).toBe('On every 3rd match, hang a Sticky Piñata card on the board.');

    let checked = 0;
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const evos = [...WEAPON_EVOLUTION_MAP.values()].filter(e => e.weaponId === wId);
      const evoIds: (string | undefined)[] = evos.length > 0 ? evos.map(e => e.id) : [undefined];
      for (const evoId of evoIds) {
        for (const lens of SWAP_LENSES) {
          if (!isSwapSpecEligibleForWeapon(wId, lens.payload, { evoId })) continue;
          const diff = buildWeaponSwapDiff(wId, appliedSwapFromLens(lens, wId, evoId), { evoId });
          checked++;
          expect(diff.beforeText.length).toBeGreaterThan(0);
          expect(diff.afterText.length).toBeGreaterThan(0);
          expect(/^[a-z]/.test(diff.beforeText)).toBe(false);
          expect(/^[a-z]/.test(diff.afterText)).toBe(false);
          if (!diff.prefixText) {
            expect(/^[a-z]/.test(diff.beforePhrase)).toBe(false);
            expect(/^[a-z]/.test(diff.afterPhrase)).toBe(false);
          }
          expect(diff.beforeText).not.toMatch(/\b(Every \d+(?:st|nd|rd|th) match|within \d+s|Rainbow Matches|Losing a heart) to /i);
          expect(diff.beforeText.replace(/\{evo\}/g, '')).not.toMatch(BANNED_JARGON);
          expect(diff.afterText.replace(/\{evo\}/g, '')).not.toMatch(BANNED_JARGON);
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('explainSwapIneligibility returns warm, 1-sentence Mom-readable explanations for every ineligible weapon × Lens pair', () => {
    const cadence = getSwapLens('lens:cadence-3rd')!;
    const vital = getSwapLens('lens:heal-trigger')!;
    const bloodOath = getSwapLens('lens:hurt-trigger')!;
    const quicken = getSwapLens('lens:evo-quicken')!;
    const emberHue = getSwapLens('lens:trait-orange')!;

    // Eligible returns empty string
    expect(explainSwapIneligibility('blast-powder', cadence.payload)).toBe('');
    expect(explainSwapIneligibility('rally-horn', cadence.payload)).toBe('');

    // Specific categories
    expect(explainSwapIneligibility('understudy', cadence.payload)).toBe(
      "Understudy copies your left weapon, so it can't hold its own Lens."
    );
    expect(explainSwapIneligibility('field-stone', cadence.payload)).toContain(
      'passive bonus with no match trigger to swap'
    );
    expect(explainSwapIneligibility('web-weaver', cadence.payload)).toContain(
      'passive bonus with no match trigger to swap'
    );
    expect(explainSwapIneligibility('chrono-shard', cadence.payload)).toContain(
      'passive bonus with no match trigger to swap'
    );
    expect(explainSwapIneligibility('magnet', cadence.payload)).toContain(
      'uses its own board trick instead of a random trigger'
    );
    expect(explainSwapIneligibility('greedy-chest', cadence.payload)).toContain(
      'uses its own board trick instead of a random trigger'
    );
    expect(explainSwapIneligibility('mending-charm', vital.payload)).toContain('already heals');
    expect(explainSwapIneligibility('revenge-linker', bloodOath.payload)).toContain('already uses that exact trigger');
    expect(explainSwapIneligibility('field-stone', quicken.payload)).toContain('needs an equipped evolution');
    expect(
      explainSwapIneligibility('field-stone', emberHue.payload, { evoId: 'field-stone:fertile-expanse' })
    ).toContain("doesn't use that color, shape, or goal");

    // Exhaustive check: EVERY ineligible (weapon, lens) pair yields a non-empty, capitalized, jargon-free 1-sentence reason
    const BANNED_JARGON = /\b(compound|compounding|perm|mult|dmg|evo|diff-shape|diffCount|Same-#|Overheal|Trio|points)\b/i;
    let explainedCount = 0;
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const firstEvoId = [...WEAPON_EVOLUTION_MAP.values()].find(e => e.weaponId === wId)?.id;
      for (const lens of SWAP_LENSES) {
        if (isSwapSpecEligibleForWeapon(wId, lens.payload, { evoId: firstEvoId })) continue;
        const msg = explainSwapIneligibility(wId, lens.payload, { evoId: firstEvoId });
        explainedCount++;
        expect(msg.length).toBeGreaterThan(20);
        expect(/^[A-Z]/.test(msg)).toBe(true);
        expect(msg).not.toMatch(BANNED_JARGON);
      }
    }
    expect(explainedCount).toBeGreaterThan(250);
  });
});
