/**
 * Comprehensive unit tests for the Dynamic Enemy Dimensions Engine
 * (1D -> 2D -> 3D -> 4D -> 5D, unified ×10 per effective dimension).
 */
import type { AttributeName, Card } from '@/types';
import { createDeck } from '@/utils/gameUtils';
import type { DimensionProfile, ParrySpec, RunState } from '@/adventure/types';
import { SURGE_RULES } from '@/adventure/data/rules';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { PASSIVES, PASSIVE_TUNING } from '@/adventure/data/passives';
import {
  activeSimplifiedTraits,
  adaptParryRequirement,
  dimensionLabel,
  dimensionMultiplier,
  effectiveDimensions,
  pickSurgeTrait,
} from '@/adventure/engine/dimensions';
import { buildDeck, deckCopies, variedDeal } from '@/adventure/engine/dealer';
import { boardHasCounterSet } from '@/adventure/engine/parry';
import { allSets, hasAnySet } from '@/adventure/engine/sets';
import { computeStars, createRun, runReducer, SACRIFICE_BASE_DAMAGE } from '@/adventure/engine/run';
import { BOTS, pickBotSet, simulateRun } from '@/adventure/engine/bot';
import { FightRecorder, replayFight } from '@/adventure/engine/replay';
import { buildBalatroBreakdown, buildIgnitionPlan, computePrimedEquation } from '@/adventure/fx/MultiplierIgnition';
import { EVENT_FX } from '@/adventure/fx/catalog';
import { EVENT_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/eventProfiles';
import { EVENT_CUE } from '@/audio/fightAudio';
import {
  ALL_FEATURES,
  findSet,
  plainRewards,
  playSet,
  relic,
  startFight,
  testLevel,
  testSave,
  tick,
  withWeapons,
} from './testUtils/adventureFight';

const plainFeatures = ALL_FEATURES.filter(f => f !== 'power' && f !== 'purity' && f !== 'evolutions');

const stripCardBonuses = (s: RunState): RunState => ({
  ...s,
  board: s.board.map(c => ({ ...c, bonusPoints: undefined, holo: undefined, bonusMoney: undefined })),
});

describe('Dynamic Enemy Dimensions Engine', () => {
  describe('1. Unified ×10 multiplier per effective dimension (1D..5D, ZERO double-dip)', () => {
    const cases: [number, AttributeName[], number][] = [
      [1, ['color'], 1],
      [2, ['shape', 'color'], 10],
      [3, ['shape', 'color', 'number'], 100],
      [4, ['shape', 'color', 'number', 'shading'], 1_000],
      [5, ['shape', 'color', 'number', 'shading', 'background'], 10_000],
    ];

    it.each(cases)('%iD board (%j) applies exact ×%i multiplier to Sets without double-dipping', (dim, attrs, expectedMult) => {
      const level = testLevel({
        foes: [{ name: 'Colossus', hp: 10_000_000 }],
        rules: { attributes: attrs, boardSize: Math.max(12, dim >= 4 ? 15 : 12), hearts: 5 },
      });
      const s0 = stripCardBonuses(startFight({ level, features: plainFeatures, seed: 42, save: { selectedFighter: 'Orange Tabby' } }));
      expect(effectiveDimensions(s0)).toBe(dim);
      expect(dimensionMultiplier(s0)).toBe(expectedMult);

      const set = findSet(s0)!;
      expect(set).toBeDefined();
      const s1 = runReducer(s0, { type: 'MATCH', cards: set, rewards: plainRewards(set) });

      // Plain 3-card Set base = 6 (2 per card) + Orange Tabby Scrappy baseline (+4) = 10
      const baseExpected = 6 + 4;
      expect(s1.totalDamage).toBe(baseExpected * expectedMult);
      expect(s1.lastSetIgnition?.effectiveDimensions).toBe(dim);
      expect(s1.lastSetIgnition?.dimensionMultiplier).toBe(expectedMult);
      expect(s1.lastSetIgnition?.math.dimensionMultiplier).toBe(expectedMult);

      if (expectedMult > 1) {
        const dimItem = s1.lastSetIgnition?.math.multItems?.find(it => it.sourceRef === 'bonus:dimension');
        expect(dimItem).toBeDefined();
        expect(dimItem!.amount).toBe(expectedMult);
        expect(dimItem!.label).toBe(`${dim}D Board`);
      }
    });

    it('applies exact ×10/dim ONCE to standalone dealDamage (rule procs, collateral blasts, fire burns, Sacrifice)', () => {
      // 3D board = ×100; test rule damage, collateral explosion, fire burn, and Sacrifice
      const level = testLevel({
        foes: [{ name: 'Colossus', hp: 10_000_000 }],
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 },
      });

      // (a) Standalone Sacrifice shockwave = 18 * 100 = 1,800
      const sac0 = stripCardBonuses(startFight({ level, features: plainFeatures, seed: 7 }));
      const sac1 = runReducer(sac0, { type: 'SACRIFICE', cardIds: sac0.board.slice(0, 3).map(c => c.id) });
      expect(sac1.totalDamage).toBe(SACRIFICE_BASE_DAMAGE * 100);

      // (b) Standalone rule damage + explosion + fire burn via relic on 2D (×10)
      const level2D = testLevel({
        foes: [{ name: 'Colossus', hp: 10_000_000 }],
        rules: { attributes: ['shape', 'color'], boardSize: 12, hearts: 5 },
      });
      const r = relic([
        { trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 10 }] },
      ]);
      const base0 = stripCardBonuses(startFight({ level: level2D, features: plainFeatures, seed: 11 }));
      const withRelic = withWeapons(base0, r);
      const set = findSet(withRelic)!;
      const afterRelic = runReducer(withRelic, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
      // Base 10 (6 cards + 4 Scrappy) + 10 folded rule = 20, ×10 (2D) = 200 (NOT 2000!)
      expect(afterRelic.totalDamage).toBe(20 * 10);

      // (c) Collateral explosion via weapon effects on 2D (×10)
      const exp0 = stripCardBonuses(startFight({ level: level2D, features: plainFeatures, seed: 13 }));
      const expSet = findSet(exp0)!;
      const extraCard = exp0.board.find(c => !expSet.some(m => m.id === c.id))!;
      const afterExp = runReducer(exp0, {
        type: 'MATCH',
        cards: [...expSet, extraCard],
        rewards: [...plainRewards(expSet), { cardId: extraCard.id, points: 2, effectType: 'explosion' }],
        effects: {
          explosiveCards: [extraCard],
          laserCards: [],
          laserCount: 0,
          ricochetCards: [],
          ricochetCount: 0,
          fireCards: [],
          autoMatchedSets: [],
          bonusHealing: 0,
          bonusHints: 0,
          bonusTime: 0,
          bonusGraces: 0,
          bonusCoins: 0,
          bonusMoney: 0,
          boardGrowth: 0,
          bonusPoints: 0,
          notifications: [],
          timeGainTriggered: false,
        },
      });
      // Set = 10 * 10 = 100; 1 exploded plain card (raw 2) = 2 * 10 = 20 -> total 120 (zero double-dip!)
      expect(afterExp.totalDamage).toBe((10 + 2) * 10);

      // (d) Synchronous Fire burn on 2D (×10): ignite 1 card via relic -> burns synchronously for 2 * 10 = 20
      const fireRelic = relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 1 }] }]);
      const fire0 = withWeapons(stripCardBonuses(startFight({ level: level2D, features: plainFeatures, seed: 19 })), fireRelic);
      const fireSet = findSet(fire0)!;
      const afterFire = runReducer(fire0, { type: 'MATCH', cards: fireSet, rewards: plainRewards(fireSet) });
      // Zero cards left burning (synchronous Fire invariant preserved)
      expect(afterFire.board.some(c => c.onFire)).toBe(false);
      // Set 100 + Burn (2 * 10 = 20) = 120 (or more if fire spread; strictly a clean multiple of 10, never ×100!)
      expect(afterFire.totalDamage).toBeGreaterThanOrEqual(100 + 20);
      expect(afterFire.totalDamage).toBeLessThan(1000);
      expect(afterFire.totalDamage % 10).toBe(0);
    });
  });

  describe('2. Clarity Lens (-1D / ÷10 tradeoff)', () => {
    it('drops 3D (×100) to 2D (×10) while simplified, and 1D stays floored at ×1', () => {
      const level3D = testLevel({
        foes: [{ name: 'Colossus', hp: 10_000_000 }],
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 },
      });
      const s0 = stripCardBonuses(startFight({ level: level3D, features: plainFeatures, seed: 3 }));
      expect(dimensionMultiplier(s0)).toBe(100);

      // Single simplify: 3D -> 2D (×10)
      const simplified1: RunState = {
        ...s0,
        simplified: { attribute: 'number', value: 1, remainingMs: 10_000 },
        board: s0.board.map(c => ({ ...c, number: 1 })),
      };
      expect(activeSimplifiedTraits(simplified1)).toEqual(['number']);
      expect(effectiveDimensions(simplified1)).toBe(2);
      expect(dimensionMultiplier(simplified1)).toBe(10);

      const set1 = findSet(simplified1)!;
      const after1 = runReducer(simplified1, { type: 'MATCH', cards: set1, rewards: plainRewards(set1) });
      expect(after1.totalDamage).toBe(10 * 10);

      // Double Clarity simplify: 3D -> 1D (×1)
      const simplified2: RunState = {
        ...s0,
        simplified: {
          attribute: 'number',
          value: 1,
          remainingMs: 10_000,
          also: { attribute: 'shape', value: 'oval' },
        },
        board: s0.board.map(c => ({ ...c, number: 1, shape: 'oval' })),
      };
      expect(effectiveDimensions(simplified2)).toBe(1);
      expect(dimensionMultiplier(simplified2)).toBe(1);
      const set2 = findSet(simplified2)!;
      const after2 = runReducer(simplified2, { type: 'MATCH', cards: set2, rewards: plainRewards(set2) });
      expect(after2.totalDamage).toBe(10);

      // Clarity Lens weapon copy explains the ÷10 tradeoff clearly
      const lens = getArmoryWeapon('clarity-lens');
      expect(lens?.description).toMatch(/÷10/);
    });
  });

  describe('3. Chill Capybara (Voltaic Storm +1D ×10 / +2D ×100, 4D -> 5D = ×10,000)', () => {
    it('delivers pure ×10 / ×100 dimension jump with zero redundant base flat/mult double-dip', () => {
      expect(PASSIVE_TUNING.voltaic_storm['storm.tier1Flat']).toBe(0);
      expect(PASSIVE_TUNING.voltaic_storm['storm.tier1Mult']).toBe(1);
      expect(PASSIVE_TUNING.voltaic_storm['storm.tier2Flat']).toBe(0);
      expect(PASSIVE_TUNING.voltaic_storm['storm.tier2Mult']).toBe(1);
      expect(PASSIVES.voltaic_storm.text).toMatch(/×10/);

      // Start on 4D board (×1,000); matching All-Bolts starts Storm T1 -> adds 'background' -> 5D (×10,000)!
      const level4D = testLevel({
        foes: [{ name: 'Titan', hp: 100_000_000 }],
        rules: { attributes: ['shape', 'color', 'number', 'shading'], boardSize: 15, hearts: 5 },
      });
      let s = stripCardBonuses(
        startFight({ level: level4D, features: plainFeatures, seed: 5, save: { selectedFighter: 'Chill Capybara' } })
      );
      expect(effectiveDimensions(s)).toBe(4);
      expect(dimensionMultiplier(s)).toBe(1_000);

      // Force an All-Bolt Set on the board
      const boltTriple: Card[] = [
        { ...s.board[0], shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
        { ...s.board[1], shape: 'squiggle', color: 'green', number: 2, shading: 'striped' },
        { ...s.board[2], shape: 'squiggle', color: 'purple', number: 3, shading: 'open' },
      ];
      s = { ...s, board: [...boltTriple, ...s.board.slice(3)] };

      // All-Bolt Set while Calm: base 6 * 1,000 = 6,000 (exempt from Calm Damper), triggers Storm T1 (+background -> 5D!)
      const sStorm = runReducer(s, { type: 'MATCH', cards: boltTriple, rewards: plainRewards(boltTriple) });
      expect(sStorm.totalDamage).toBe(6 * 1_000);
      expect(sStorm.passive.stormTier).toBe(1);
      expect(sStorm.attributes).toContain('background');
      expect(effectiveDimensions(sStorm)).toBe(5);
      expect(dimensionMultiplier(sStorm)).toBe(10_000);
      expect(dimensionLabel(sStorm)).toBe('5D Storm');

      // Replace and score a Set during 5D Storm: pure 6 * 10,000 = 60,000 (zero redundant +12 or ×1.6 double-dip!)
      let sStormBoard = stripCardBonuses(runReducer(sStorm, { type: 'REPLACE', ids: boltTriple.map(c => c.id) }));
      const nextSet = findSet(sStormBoard)!;
      expect(nextSet).toBeDefined();
      const beforeDmg = sStormBoard.totalDamage;
      const sHit5D = runReducer(sStormBoard, { type: 'MATCH', cards: nextSet, rewards: plainRewards(nextSet) });
      expect(sHit5D.totalDamage - beforeDmg).toBe(6 * 10_000);
      expect(sHit5D.passive.stormSatisfied).toBe(true);

      // Letting Storm expire cleanly removes 'background' back to 4D without backlash (satisfied!)
      const sAfter = tick(sHit5D, 12_000);
      expect(sAfter.passive.stormTier).toBe(0);
      expect(sAfter.attributes).not.toContain('background');
      expect(effectiveDimensions(sAfter)).toBe(4);
      expect(sAfter.hearts).toBe(5);
    });
  });

  describe('4. Locked visual traits & 1D deck/dealer support', () => {
    it('generates Blue Bolts 1D deck with locked visual traits and sufficient copies on 9/12/15-card boards', () => {
      const locks = { color: 'green' as const, shape: 'squiggle' as const, shading: 'striped' as const };
      const deck1D = createDeck(['number'], locks);
      expect(deck1D).toHaveLength(3);
      expect(deck1D.every(c => c.color === 'green' && c.shape === 'squiggle' && c.shading === 'striped')).toBe(true);
      expect(new Set(deck1D.map(c => c.number))).toEqual(new Set([1, 2, 3]));

      for (const boardSize of [9, 12, 15]) {
        const lvl = testLevel({
          rules: {
            attributes: ['number'],
            boardSize,
            hearts: 5,
            dimensions: { start: ['number'], locks, steps: [] },
          },
        });
        expect(deckCopies(lvl, ['number'])).toBeGreaterThanOrEqual(Math.ceil((boardSize + 9) / 3));
        const built = buildDeck(lvl, ['number'], locks);
        expect(built.length).toBeGreaterThanOrEqual(boardSize + 9);
        expect(built.every(c => c.color === 'green' && c.shape === 'squiggle')).toBe(true);

        // Start a real 1D fight and play 5 consecutive Sets without deck starvation or losing locked visual traits
        let s = startFight({ level: lvl, features: plainFeatures, seed: 100 + boardSize });
        expect(s.board).toHaveLength(boardSize);
        expect(s.board.every(c => c.color === 'green' && c.shape === 'squiggle')).toBe(true);
        for (let m = 0; m < 5; m++) {
          const set = findSet(s)!;
          expect(set).toBeDefined();
          // Confirm variedDeal works cleanly when matching all 3 unique 1D kinds
          const slots = set.map(c => s.board.findIndex(b => b.id === c.id));
          const picks = variedDeal(s.board, slots, s.deck, s.attributes);
          expect(picks === null || picks.length === 3).toBe(true);
          s = playSet(s, set);
          expect(s.board).toHaveLength(boardSize);
          expect(s.board.every(c => c.color === 'green' && c.shape === 'squiggle')).toBe(true);
        }
        // Locked Blue/Bolt visual traits still count for Blue & Bolt synergies!
        expect(s.synergy.color_blue).toBeGreaterThanOrEqual(5);
        expect(s.synergy.shape_bolt).toBeGreaterThanOrEqual(5);
      }
    });
  });

  describe('5. In-place escalation preserving card flags, board size & guaranteed Set', () => {
    it('escalates 1D -> 2D -> 3D in place without changing board size or stripping flags/links/slotBonus', () => {
      const profile: DimensionProfile = {
        start: ['color'],
        locks: { shape: 'diamond', number: 2, shading: 'solid' },
        steps: [
          { addTrait: 'shape', atSec: 10 },
          { addTrait: 'number', atSec: 20 },
        ],
      };
      const level = testLevel({
        foes: [{ name: 'Shifter', hp: 500_000 }],
        rules: { attributes: ['color'], boardSize: 12, hearts: 5, dimensions: profile },
      });
      let s = startFight({ level, features: plainFeatures, seed: 21 });
      expect(s.attributes).toEqual(['color']);
      expect(s.board).toHaveLength(12);
      expect(s.board.every(c => c.shape === 'diamond' && c.number === 2)).toBe(true);

      // Stamp rich flags, power, holo, traps, links, and slotBonus onto board cards
      s = {
        ...s,
        slotBonus: s.board.map((_, i) => (i === 0 ? 7 : 0)),
        connections: [{ id: 'conn-1', positionA: 0, positionB: 1, createdAt: 0 }],
        board: s.board.map((c, i) =>
          i === 0
            ? { ...c, bonusPoints: 9, holo: true, marked: true }
            : i === 1
              ? { ...c, health: 2, bounty: 12, snare: 'left' as const }
              : i === 2
                ? { ...c, cairnTier: 2, veiled: true }
                : c
        ),
      };
      const idsBefore = s.board.map(c => c.id);

      // Tick to 10s -> escalates 1D -> 2D (+shape)
      s = tick(s, 10_000);
      expect(s.attributes).toEqual(['color', 'shape']);
      expect(effectiveDimensions(s)).toBe(2);
      expect(s.board).toHaveLength(12); // Fixed board size!
      expect(s.board.map(c => c.id)).toEqual(idsBefore); // Mutated in-place!
      expect(s.board[0].bonusPoints).toBe(9);
      expect(s.board[0].holo).toBe(true);
      expect(s.board[0].marked).toBe(true);
      expect(s.board[1].health).toBe(2);
      expect(s.board[1].bounty).toBe(12);
      expect(s.board[1].snare).toBe('left');
      expect(s.board[2].cairnTier).toBe(2);
      expect(s.board[2].veiledFlashUntilMs).toBeGreaterThan(s.elapsedMs); // Veiled shells reflashed!
      expect(s.slotBonus?.[0]).toBe(7);
      expect(s.connections).toHaveLength(1);
      // Still locked on number = 2, varied on shape, guaranteed >= 1 Set!
      expect(s.board.every(c => c.number === 2)).toBe(true);
      expect(new Set(s.board.map(c => c.shape)).size).toBeGreaterThanOrEqual(2);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
      // Deck enriched with varied shapes and locked number = 2
      expect(new Set(s.deck.map(c => c.shape)).size).toBe(3);
      expect(s.deck.every(c => c.number === 2)).toBe(true);
      // Emitted 'dimension_up' event
      const dimEv = s.events.find(e => e.type === 'dimension_up');
      expect(dimEv).toBeDefined();
      expect(dimEv!.amount).toBe(2);
      expect(dimEv!.text).toBe('shape');

      // Tick another 10s -> escalates 2D -> 3D (+number)
      s = tick(s, 10_000);
      expect(s.attributes).toEqual(['color', 'shape', 'number']);
      expect(effectiveDimensions(s)).toBe(3);
      expect(s.board).toHaveLength(12);
      expect(new Set(s.board.map(c => c.number)).size).toBeGreaterThanOrEqual(2);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
    });
  });

  describe('6. Generalized Trait Surge (+1D ×10, zero double-dip, clean revert)', () => {
    it('surges +number on a 2D [shading, color] board -> 3D ×100, then reverts cleanly to locked number', () => {
      expect(SURGE_RULES.multiplier).toBe(1);
      expect(SURGE_RULES.flatBonus).toBe(0);

      const profile: DimensionProfile = {
        start: ['shading', 'color'],
        locks: { shape: 'oval', number: 3 },
        steps: [],
        surge: { calmMs: 5_000, surgeMs: 4_000 },
      };
      const level = testLevel({
        foes: [{ name: 'Prism', hp: 500_000 }],
        rules: { attributes: ['shading', 'color'], boardSize: 12, hearts: 5, dimensions: profile },
      });
      let s = stripCardBonuses(startFight({ level, features: plainFeatures, seed: 31 }));
      expect(pickSurgeTrait(s)).toBe('number');
      expect(s.board.every(c => c.number === 3)).toBe(true);
      expect(dimensionMultiplier(s)).toBe(10);

      // Tick 5s -> Number Surge starts! (2D -> 3D, ×10 -> ×100)
      s = tick(s, 5_000);
      expect(s.surge?.active).toBe(true);
      expect(s.surge?.surgeTrait).toBe('number');
      expect(s.attributes).toEqual(['shading', 'color', 'number']);
      expect(effectiveDimensions(s)).toBe(3);
      expect(dimensionMultiplier(s)).toBe(100);
      expect(dimensionLabel(s)).toBe('3D Surge');
      expect(new Set(s.board.map(c => c.number)).size).toBeGreaterThanOrEqual(2);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
      expect(s.events.some(e => e.type === 'surge_start' && e.text === 'Number')).toBe(true);

      // Score a Set during Number Surge: pure 10 * 100 = 1,000 (no +12 or ×1.8 double-dip!), emits surge_hit & counts surge.sets
      const set = findSet(s)!;
      const sHit = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
      expect(sHit.totalDamage).toBe(10 * 100);
      expect(sHit.surge?.sets).toBe(1);
      expect(sHit.fightMetrics.surgeSets).toBe(1);
      expect(sHit.events.some(e => e.type === 'surge_hit')).toBe(true);

      // End Surge after 4s -> reverts cleanly to 2D with number locked back to 3!
      const sReplaced = runReducer(sHit, { type: 'REPLACE', ids: set.map(c => c.id) });
      const sCalm = tick(sReplaced, 4_000);
      expect(sCalm.surge?.active).toBe(false);
      expect(sCalm.surge?.surgeTrait).toBeNull();
      expect(sCalm.attributes).toEqual(['shading', 'color']);
      expect(sCalm.board.every(c => c.number === 3)).toBe(true);
      expect(dimensionMultiplier(sCalm)).toBe(10);
    });
  });

  describe('7. Conditional fast-track gates, slow fallbacks & per-wave foe overrides', () => {
    it('escalates immediately when fast-track gate target is met (rainbow_sets) and resets cleanly across per-wave overrides', () => {
      const wave1Dim: DimensionProfile = {
        start: ['color', 'shape'],
        locks: { number: 1 },
        steps: [
          {
            addTrait: 'number',
            gate: { kind: 'rainbow_sets', target: 1, label: '1 Rainbow Match', fallbackSec: 40, fallbackMoves: 6 },
          },
        ],
      };
      const wave2Dim: DimensionProfile = {
        start: ['number'],
        locks: { color: 'purple', shape: 'diamond' },
        steps: [{ addTrait: 'color', atMoves: 2 }],
      };
      const level = testLevel({
        foes: [
          { name: 'Hydra Head 1', hp: 50, dimensions: wave1Dim },
          { name: 'Hydra Head 2', hp: 100_000, dimensions: wave2Dim },
        ],
        rules: { attributes: ['color', 'shape'], boardSize: 12, hearts: 5 },
      });

      // Wave 1: fast-track gate fires on Rainbow Match before fallbackSec/fallbackMoves
      let s = startFight({ level: { ...level, foes: [{ name: 'Hydra Head 1', hp: 500_000, dimensions: wave1Dim }, level.foes[1]] }, features: plainFeatures, seed: 77 });
      expect(s.attributes).toEqual(['color', 'shape']);
      const rainbowSet = findSet(s, set => new Set(set.map(c => c.color)).size === 3)!;
      expect(rainbowSet).toBeDefined();
      s = playSet(s, rainbowSet);
      expect(s.attributes).toEqual(['color', 'shape', 'number']);
      expect(s.dimension?.nextStepIndex).toBe(1);

      // Slow fallbackSec test when player never triggers gate
      let sSlow = startFight({ level: { ...level, foes: [{ name: 'Hydra Head 1', hp: 500_000, dimensions: wave1Dim }] }, features: plainFeatures, seed: 77 });
      sSlow = tick(sSlow, 39_000);
      expect(sSlow.attributes).toEqual(['color', 'shape']);
      sSlow = tick(sSlow, 1_500);
      expect(sSlow.attributes).toEqual(['color', 'shape', 'number']);

      // Per-wave override: KO Wave 1 -> NEXT_WAVE switches to Wave 2's 1D purple-diamond profile, then escalates at 2 moves
      let sWave = startFight({ level, features: plainFeatures, seed: 88 });
      sWave = playSet(sWave); // 9 * 10 = 90 >= 50 HP -> intermission!
      expect(sWave.status).toBe('intermission');
      sWave = runReducer(sWave, { type: 'NEXT_WAVE' });
      expect(sWave.status).toBe('playing');
      expect(sWave.attributes).toEqual(['number']);
      expect(sWave.board).toHaveLength(12);
      expect(sWave.board.every(c => c.color === 'purple' && c.shape === 'diamond')).toBe(true);
      expect(hasAnySet(sWave.board, sWave.attributes)).toBe(true);

      sWave = playSet(sWave);
      expect(sWave.attributes).toEqual(['number']); // 1 move < 2
      sWave = playSet(sWave);
      expect(sWave.attributes).toEqual(['number', 'color']); // 2 moves -> escalated!
    });

    it('advances ignite_cards gate via synchronous fire ignition', () => {
      const profile: DimensionProfile = {
        start: ['color'],
        steps: [
          {
            addTrait: 'shape',
            gate: { kind: 'ignite_cards', target: 1, label: 'Ignite 1 card', fallbackMoves: 5 },
          },
        ],
      };
      const level = testLevel({
        foes: [{ name: 'Cinder', hp: 100_000 }],
        rules: { attributes: ['color'], boardSize: 12, hearts: 5, dimensions: profile },
      });
      const spark = relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 1 }] }]);
      let s = withWeapons(startFight({ level, features: plainFeatures, seed: 12 }), spark);
      expect(s.attributes).toEqual(['color']);
      s = playSet(s);
      expect(s.attributes).toEqual(['color', 'shape']);
    });
  });

  describe('8. Parry auto-adaptation for locked / lower-dimension boards', () => {
    it('adapts impossible Parry requirements to { kind: "any" } until required trait unlocks', () => {
      const blueBoltLocks = { color: 'green' as const, shape: 'squiggle' as const };
      // All-Orange while color locked to Blue -> { kind: 'any' }
      expect(adaptParryRequirement({ kind: 'color', color: 'red' }, ['number'], blueBoltLocks)).toEqual({ kind: 'any' });
      // All-Blue while color locked to Blue -> stays achievable
      expect(adaptParryRequirement({ kind: 'color', color: 'green' }, ['number'], blueBoltLocks)).toEqual({ kind: 'color', color: 'green' });
      // diff_number while number inactive -> { kind: 'any' }
      expect(adaptParryRequirement({ kind: 'diff_number' }, ['color', 'shape'])).toEqual({ kind: 'any' });
      // exact_same(2) on 1D or 2D -> { kind: 'any' }; on 3D -> kept
      expect(adaptParryRequirement({ kind: 'exact_same', count: 2 }, ['color'])).toEqual({ kind: 'any' });
      expect(adaptParryRequirement({ kind: 'exact_same', count: 2 }, ['color', 'shape'])).toEqual({ kind: 'any' });
      expect(adaptParryRequirement({ kind: 'exact_same', count: 2 }, ['color', 'shape', 'number'])).toEqual({ kind: 'exact_same', count: 2 });
      // exact_diff(2) on 1D -> { kind: 'any' }; on 2D -> kept
      expect(adaptParryRequirement({ kind: 'exact_diff', count: 2 }, ['color'])).toEqual({ kind: 'any' });
      expect(adaptParryRequirement({ kind: 'exact_diff', count: 2 }, ['color', 'shape'])).toEqual({ kind: 'exact_diff', count: 2 });

      // Live combat Parry verification: foe asks for All-Orange on a Blue-locked 1D board -> any Set parries!
      const parry: ParrySpec = {
        attackName: 'Flame Sweep',
        icon: 'lorc/sword-clash',
        counter: { kind: 'color', color: 'red' },
        cooldownMs: 4_000,
        windupMs: 8_000,
        perfectWindowMs: 2_500,
        penalty: 'heart',
      };
      const level = testLevel({
        foes: [{ name: 'Pyro', hp: 500_000, parry }],
        rules: {
          attributes: ['number'],
          boardSize: 12,
          hearts: 5,
          dimensions: {
            start: ['number'],
            locks: blueBoltLocks,
            steps: [{ addTrait: 'color', atMoves: 1 }],
          },
        },
      });
      let s = startFight({ level, features: plainFeatures, seed: 55 });
      expect(boardHasCounterSet(s.board, s.attributes, parry.counter, blueBoltLocks)).toBe(true);
      // Enter windup
      s = { ...s, parry: { ...s.parry!, phase: 'windup', msLeft: 6_000, durationMs: 8_000 } };
      const set = findSet(s)!;
      s = playSet(s, set);
      expect(s.parriesLanded).toBe(1);
      // After 1st move, color unlocked -> now { kind: 'color', color: 'red' } is active and unadapted!
      expect(s.attributes).toEqual(['number', 'color']);
      expect(adaptParryRequirement(parry.counter, s.attributes, blueBoltLocks)).toEqual({ kind: 'color', color: 'red' });
    });
  });

  describe('9. Bot 1D play, DimensionGate prioritization & deterministic replay invariance', () => {
    it('bot prioritizes Sets that advance an active DimensionGate and replays deterministically', () => {
      const profile: DimensionProfile = {
        start: ['color', 'shape'],
        locks: { number: 1 },
        steps: [
          {
            addTrait: 'number',
            gate: { kind: 'rainbow_sets', target: 1, label: '1 Rainbow Match', fallbackSec: 60 },
          },
        ],
        surge: { calmMs: 12_000, surgeMs: 6_000 },
      };
      const level = testLevel({
        foes: [{ name: 'Gatekeeper', hp: 6_000 }],
        rules: { attributes: ['color', 'shape'], boardSize: 12, timer: 90, hearts: 5, dimensions: profile },
      });
      const save = testSave();
      const s0 = startFight({ level, save, features: ALL_FEATURES, seed: 99 });
      const sets = allSets(s0.board, s0.attributes);
      const hasRainbow = sets.some(set => new Set(set.map(c => c.color)).size === 3);
      expect(hasRainbow).toBe(true);
      const picked = pickBotSet(s0, sets, BOTS.expert, 99)!;
      expect(new Set(picked.map(c => c.color)).size).toBe(3);

      // Deterministic replay invariance across dynamic escalation + surge
      const seed = 314;
      const rec = new FightRecorder(seed);
      const run1 = simulateRun(level, save, BOTS.average, seed);
      const run2 = simulateRun(level, save, BOTS.average, seed);
      expect(run1.state.totalDamage).toBe(run2.state.totalDamage);
      expect(run1.state.matches).toBe(run2.state.matches);
      expect(run1.state.attributes).toEqual(run2.state.attributes);
      expect(run1.state.dimension).toEqual(run2.state.dimension);

      // Replay through FightRecorder & replayFight cleanly (same default createRun feature set)
      let cur = createRun(level, save, { seed });
      for (let i = 0; i < 4 && cur.status === 'playing'; i++) {
        const tAct = { type: 'TICK' as const, ms: 3_000 };
        rec.record(tAct, cur);
        cur = runReducer(cur, tAct);
        const st = findSet(cur);
        if (!st) break;
        const mAct = { type: 'MATCH' as const, cards: st, resolveWeapons: true };
        rec.record(mAct, cur);
        cur = runReducer(cur, mAct);
        const rAct = { type: 'REPLACE' as const, ids: st.map(c => c.id) };
        rec.record(rAct, cur);
        cur = runReducer(cur, rAct);
      }
      const replayed = replayFight(level, save, JSON.parse(JSON.stringify(rec.toJSON())));
      expect(replayed.totalDamage).toBe(cur.totalDamage);
      expect(replayed.matches).toBe(cur.matches);
      expect(replayed.attributes).toEqual(cur.attributes);
      expect(replayed.dimension?.nextStepIndex).toBe(cur.dimension?.nextStepIndex);
    });
  });

  describe('10. FX, Audio, MultiplierIgnition & Primed Equation integration', () => {
    it('wires dimension_up in FX/Dopamine/Audio catalogs and displays dimension multiplier in MultiplierIgnition', () => {
      expect(EVENT_FX.dimension_up).not.toBeNull();
      expect(EVENT_FX.dimension_up!.label!({ id: 1, type: 'dimension_up', amount: 3, text: 'number' })).toBe('3D UNLOCKED! +NUMBER');
      expect(EVENT_DOPAMINE_PROFILES.dimension_up).toBeDefined();
      expect(EVENT_CUE.dimension_up).toBe('charged');

      const level3D = testLevel({
        foes: [{ name: 'Colossus', hp: 500_000 }],
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 },
      });
      const s0 = stripCardBonuses(startFight({ level: level3D, features: plainFeatures, seed: 42 }));
      const primed = computePrimedEquation(s0);
      expect(primed.mult).toBe(100);
      expect(primed.items.some(it => it.label === '3D Board' && it.value === '×100')).toBe(true);

      const set = findSet(s0)!;
      const s1 = runReducer(s0, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
      const ignition = s1.lastSetIgnition!;
      const plan = buildIgnitionPlan(ignition);
      expect(plan.steps.some(st => st.label === '3D BOARD' && st.value === '×100')).toBe(true);
      const breakdown = buildBalatroBreakdown(ignition);
      expect(breakdown.finalMult).toBe(100);
      expect(breakdown.finalTotal).toBe(1000);
    });
  });

  describe('11. Co-Op Adventure wave sync & move-limit survivor handling', () => {
    it('advances waves atomically in COOP_SYNC_BOSS and awards 1★ on out_of_moves survival', () => {
      const level = testLevel({
        foes: [
          { name: 'Hydra Head 1', hp: 10_000, dimensions: { start: ['color'], steps: [] } },
          { name: 'Hydra Head 2', hp: 20_000, dimensions: { start: ['number'], locks: { color: 'purple' }, steps: [] } },
        ],
        rules: { attributes: ['color'], boardSize: 12, moves: 2, hearts: 5 },
      });
      let s = createRun(level, testSave(), { seed: 42, features: new Set(plainFeatures), overrides: { isCoop: true } });
      expect(s.wave).toBe(0);
      expect(s.attributes).toEqual(['color']);

      // Atomic multi-wave advance via COOP_SYNC_BOSS (no intermission lag)
      s = runReducer(s, {
        type: 'COOP_SYNC_BOSS',
        waveIndex: 1,
        totalWaves: 2,
        foeName: 'Hydra Head 2',
        foeHp: 40_000,
        foeMaxHp: 40_000,
      });
      expect(s.wave).toBe(1);
      expect(s.status).toBe('playing');
      expect(s.foeHp).toBe(40_000);
      expect(s.foeMaxHp).toBe(40_000);
      expect(s.attributes).toEqual(['number']);
      expect(s.board.every(c => c.color === 'purple')).toBe(true);

      // Exhaust local moves in Co-Op -> stays playing (spectating allies) rather than ending solo
      s = playSet(s);
      s = playSet(s);
      expect(s.movesLeft).toBe(0);
      expect(s.status).toBe('playing');

      // Server ends move-limited fight with out_of_moves -> living uncaged survivor wins 1★!
      const survived = runReducer(s, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
      expect(survived.status).toBe('won');
      expect(survived.endReason).toBe('survived');
      expect(computeStars(survived)).toBe(1);
    });
  });
});
