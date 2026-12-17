import type { AttributeName, Card } from '@/types';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import { createDeck } from '@/utils/gameUtils';
import type { DimensionProfile, ParrySpec, RunState } from '@/adventure/types';
import { SURGE_RULES } from '@/adventure/data/rules';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { PASSIVES, PASSIVE_TUNING } from '@/adventure/data/passives';
import { activeSimplifiedTraits, adaptParryRequirement, dimensionLabel, dimensionMultiplier, dimensionMultiplierFor, effectiveDimensions, isParryCounterPossible, matchDimensionMultiplier, matchDimensionTier, pickSurgeTrait } from '@/adventure/engine/dimensions';
import { buildDeck, deckCopies, variedDeal } from '@/adventure/engine/dealer';
import { boardHasCounterSet } from '@/adventure/engine/parry';
import { allSets, hasAnySet } from '@/adventure/engine/sets';
import { computeStars, createRun, runReducer, SACRIFICE_BASE_DAMAGE } from '@/adventure/engine/run';
import { baseThinkSecondsForTraits, BOTS, CALIBRATED_HUMAN_CLEAN, pickBotSet, simulateRun } from '@/adventure/engine/bot';
import { FightRecorder, replayFight } from '@/adventure/engine/replay';
import { buildBalatroBreakdown, buildIgnitionPlan, computePrimedEquation } from '@/adventure/fx/MultiplierIgnition';
import { EVENT_FX } from '@/adventure/fx/catalog';
import { EVENT_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/eventProfiles';
import { EVENT_CUE } from '@/audio/fightAudio';
import { ALL_FEATURES, findSet, plainRewards, playSet, relic, startFight, testLevel, testSave, tick, withWeapons } from './testUtils/adventureFight';

const plainFeatures = ALL_FEATURES.filter(f => f !== 'power' && f !== 'purity' && f !== 'evolutions');
const stripCardBonuses = (s: RunState): RunState => ({ ...s, board: s.board.map(c => ({ ...c, bonusPoints: undefined, holo: undefined, bonusMoney: undefined })) });
const makeFx = (over: Partial<WeaponEffectResult>): WeaponEffectResult => ({
  explosiveCards: [], laserCards: [], laserCount: 0, ricochetCards: [], ricochetCount: 0, fireCards: [],
  autoMatchedSets: [], bonusHealing: 0, bonusHints: 0, bonusTime: 0, bonusCoins: 0, bonusMoney: 0,
  boardGrowth: 0, bonusPoints: 0, notifications: [], timeGainTriggered: false, ...over,
});
const colossusLevel = (attributes: AttributeName[], boardSize = 12, extra: Partial<NonNullable<Parameters<typeof testLevel>[0]>['rules']> = {}) =>
  testLevel({ foes: [{ name: 'Colossus', hp: 10_000_000 }], rules: { attributes, boardSize, hearts: 5, ...extra } });

describe('Dynamic Enemy Dimensions Engine', () => {
  describe('1. Unified convex multiplier per effective dimension (1D..5D = ×1/×2/×5/×25/×150, ZERO double-dip)', () => {
    const cases: [number, AttributeName[], number][] = [
      [1, ['color'], 1], [2, ['shape', 'color'], 2], [3, ['shape', 'color', 'number'], 5],
      [4, ['shape', 'color', 'number', 'shading'], 25], [5, ['shape', 'color', 'number', 'shading', 'background'], 150],
    ];

    it.each(cases)('%iD board (%j) applies exact ×%i multiplier to Sets without double-dipping', (dim, attrs, expectedMult) => {
      const s0 = stripCardBonuses(startFight({ level: colossusLevel(attrs, Math.max(12, dim >= 4 ? 15 : 12)), features: plainFeatures, seed: 42, save: { selectedFighter: 'Orange Tabby' } }));
      expect([effectiveDimensions(s0), dimensionMultiplier(s0)]).toEqual([dim, expectedMult]);
      const set = findSet(s0)!;
      expect(set).toBeDefined();
      const s1 = runReducer(s0, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
      expect(s1.totalDamage).toBe(10 * expectedMult);
      expect(s1.lastSetIgnition?.effectiveDimensions).toBe(dim);
      expect(s1.lastSetIgnition?.dimensionMultiplier).toBe(expectedMult);
      expect(s1.lastSetIgnition?.math.dimensionMultiplier).toBe(expectedMult);
      if (expectedMult > 1) {
        const dimItem = s1.lastSetIgnition?.math.multItems?.find(it => it.sourceRef === 'bonus:dimension');
        expect(dimItem).toBeDefined();
        expect([dimItem!.amount, dimItem!.label]).toEqual([expectedMult, `${dim} Traits`]);
      }
    });

    it('steps hinted matches down 1 trait tier across primary Set hits, collateral damage, and primed previews', () => {
      const s4 = stripCardBonuses(startFight({
        level: colossusLevel(['shape', 'color', 'number', 'shading'], 15),
        features: plainFeatures,
        seed: 42,
        save: { selectedFighter: 'Orange Tabby' },
      }));
      expect([matchDimensionTier(s4, false), matchDimensionMultiplier(s4, false)]).toEqual([4, 25]);
      expect([matchDimensionTier(s4, true), matchDimensionMultiplier(s4, true)]).toEqual([3, 5]);

      // Hinted 4D match scores at 3D (×5 instead of ×25) and labels as "(Hinted)"
      const set4 = findSet(s4)!;
      const hinted4 = runReducer(s4, { type: 'MATCH', cards: set4, rewards: plainRewards(set4), hinted: true });
      expect(hinted4.totalDamage).toBe(10 * 5);
      expect(hinted4.lastSetIgnition?.dimensionMultiplier).toBe(5);
      const dimItem = hinted4.lastSetIgnition?.math.multItems?.find(it => it.sourceRef === 'bonus:dimension');
      expect(dimItem?.amount).toBe(5);
      expect(dimItem?.label).toBe('4 Traits (Hinted)');

      // Collateral weapon procs during a hinted turn also step down 1 tier (never double-rewarding hints)
      const withRelic4 = withWeapons(s4, relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 10 }] }]));
      const hintedRelic4 = runReducer(withRelic4, { type: 'MATCH', cards: set4, rewards: plainRewards(set4), hinted: true });
      expect(hintedRelic4.totalDamage).toBe((10 + 10) * 5);

      // Live primed equation reflects the 1-tier step-down while a Hint is active
      const primedUnhinted = computePrimedEquation(s4);
      expect(primedUnhinted.mult).toBe(25);
      const primedHinted = computePrimedEquation({ ...s4, hintUsedThisSet: true });
      expect(primedHinted.mult).toBe(5);
      expect(primedHinted.items.some(it => it.label === '4 Traits (Hinted)' && it.value === '×5')).toBe(true);

      // 2D hinted steps down to 1D (×1); 1D hinted floors at 1D (×1)
      const s2 = stripCardBonuses(startFight({ level: colossusLevel(['shape', 'color'], 12), features: plainFeatures, seed: 42, save: { selectedFighter: 'Orange Tabby' } }));
      expect(runReducer(s2, { type: 'MATCH', cards: findSet(s2)!, rewards: plainRewards(findSet(s2)!), hinted: true }).totalDamage).toBe(10 * 1);
      expect(dimensionMultiplierFor(1)).toBe(1);
    });

    it('applies convex 4D/5D scan slowdown in baseThinkSecondsForTraits and gives 4D Surges >= 20s windows', () => {
      const t3 = baseThinkSecondsForTraits(CALIBRATED_HUMAN_CLEAN, 3);
      const t4 = baseThinkSecondsForTraits(CALIBRATED_HUMAN_CLEAN, 4);
      const t5 = baseThinkSecondsForTraits(CALIBRATED_HUMAN_CLEAN, 5);
      expect(t3).toBeCloseTo(4.0, 2);
      expect(t4 / t3).toBeGreaterThanOrEqual(2.75);
      expect(t5 / t4).toBeGreaterThanOrEqual(3.15);
      expect(SURGE_RULES.surgeMs).toBeGreaterThanOrEqual(20_000);
    });

    it('applies exact stepwise trait multiplier ONCE to standalone dealDamage (rule procs, collateral blasts, fire burns, Sacrifice)', () => {
      const sac0 = stripCardBonuses(startFight({ level: colossusLevel(['shape', 'color', 'number']), features: plainFeatures, seed: 7 }));
      expect(runReducer(sac0, { type: 'SACRIFICE', cardIds: sac0.board.slice(0, 3).map(c => c.id) }).totalDamage).toBe(SACRIFICE_BASE_DAMAGE * 5);

      const level2D = colossusLevel(['shape', 'color']);
      const withRelic = withWeapons(stripCardBonuses(startFight({ level: level2D, features: plainFeatures, seed: 11 })), relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 10 }] }]));
      const set = findSet(withRelic)!;
      expect(runReducer(withRelic, { type: 'MATCH', cards: set, rewards: plainRewards(set) }).totalDamage).toBe(20 * 2);

      const exp0 = stripCardBonuses(startFight({ level: level2D, features: plainFeatures, seed: 13 }));
      const expSet = findSet(exp0)!;
      const extraCard = exp0.board.find(c => !expSet.some(m => m.id === c.id))!;
      const afterExp = runReducer(exp0, {
        type: 'MATCH', cards: [...expSet, extraCard],
        rewards: [...plainRewards(expSet), { cardId: extraCard.id, points: 2, effectType: 'explosion' }],
        effects: makeFx({ explosiveCards: [extraCard] }),
      });
      expect(afterExp.totalDamage).toBe(12 * 2);

      const fire0 = withWeapons(stripCardBonuses(startFight({ level: level2D, features: plainFeatures, seed: 19 })), relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 1 }] }]));
      const fireSet = findSet(fire0)!;
      const afterFire = runReducer(fire0, { type: 'MATCH', cards: fireSet, rewards: plainRewards(fireSet) });
      expect(afterFire.board.some(c => c.onFire)).toBe(false);
      expect(afterFire.totalDamage).toBeGreaterThanOrEqual(24);
      expect(afterFire.totalDamage).toBeLessThan(80);
      expect(afterFire.totalDamage % 2).toBe(0);
    });
  });

  describe('2. Clarity Lens (preserves full trait multiplier while simplifying)', () => {
    it('keeps 3D (×5) damage multiplier intact while simplifying 1 or 2 traits', () => {
      const s0 = stripCardBonuses(startFight({ level: colossusLevel(['shape', 'color', 'number']), features: plainFeatures, seed: 3 }));
      expect(dimensionMultiplier(s0)).toBe(5);

      const simplified1: RunState = { ...s0, simplified: { attribute: 'number', value: 1, remainingMs: 10_000 }, board: s0.board.map(c => ({ ...c, number: 1 })) };
      expect(activeSimplifiedTraits(simplified1)).toEqual(['number']);
      expect([effectiveDimensions(simplified1), dimensionMultiplier(simplified1)]).toEqual([3, 5]);
      const set1 = findSet(simplified1)!;
      expect(runReducer(simplified1, { type: 'MATCH', cards: set1, rewards: plainRewards(set1) }).totalDamage).toBe(50);

      const simplified2: RunState = {
        ...s0, simplified: { attribute: 'number', value: 1, remainingMs: 10_000, also: { attribute: 'shape', value: 'oval' } },
        board: s0.board.map(c => ({ ...c, number: 1, shape: 'oval' })),
      };
      expect([effectiveDimensions(simplified2), dimensionMultiplier(simplified2)]).toEqual([3, 5]);
      const set2 = findSet(simplified2)!;
      expect(runReducer(simplified2, { type: 'MATCH', cards: set2, rewards: plainRewards(set2) }).totalDamage).toBe(50);
      expect(getArmoryWeapon('clarity-lens')?.description).toMatch(/keeping your full trait multiplier/);
    });
  });

  describe('3. Chill Capybara (Voltaic Storm +1D/+2D step jump, 4D -> 5D = ×150)', () => {
    it('delivers pure +1/+2 trait step jump with zero redundant base flat/mult double-dip', () => {
      expect([PASSIVE_TUNING.voltaic_storm['storm.tier1Flat'], PASSIVE_TUNING.voltaic_storm['storm.tier1Mult'], PASSIVE_TUNING.voltaic_storm['storm.tier2Flat'], PASSIVE_TUNING.voltaic_storm['storm.tier2Mult']]).toEqual([0, 1, 0, 1]);
      expect(PASSIVES.voltaic_storm.text).toMatch(/up to ×5 damage/);

      const level4D = testLevel({ foes: [{ name: 'Titan', hp: 100_000_000 }], rules: { attributes: ['shape', 'color', 'number', 'shading'], boardSize: 15, hearts: 5 } });
      let s = stripCardBonuses(startFight({ level: level4D, features: plainFeatures, seed: 5, save: { selectedFighter: 'Chill Capybara' } }));
      expect([effectiveDimensions(s), dimensionMultiplier(s)]).toEqual([4, 25]);

      const boltTriple: Card[] = [
        { ...s.board[0], shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
        { ...s.board[1], shape: 'squiggle', color: 'green', number: 2, shading: 'striped' },
        { ...s.board[2], shape: 'squiggle', color: 'purple', number: 3, shading: 'open' },
      ];
      s = { ...s, board: [...boltTriple, ...s.board.slice(3)] };
      const sStorm = runReducer(s, { type: 'MATCH', cards: boltTriple, rewards: plainRewards(boltTriple) });
      expect([sStorm.totalDamage, sStorm.passive.stormTier, effectiveDimensions(sStorm), dimensionMultiplier(sStorm), dimensionLabel(sStorm)]).toEqual([150, 1, 5, 150, '5 Traits Storm']);
      expect(sStorm.attributes).toContain('background');

      const sStormBoard = stripCardBonuses(runReducer(sStorm, { type: 'REPLACE', ids: boltTriple.map(c => c.id) }));
      const nextSet = findSet(sStormBoard)!;
      expect(nextSet).toBeDefined();
      const sHit5D = runReducer(sStormBoard, { type: 'MATCH', cards: nextSet, rewards: plainRewards(nextSet) });
      expect(sHit5D.totalDamage - sStormBoard.totalDamage).toBe(6 * 150);
      expect(sHit5D.passive.stormSatisfied).toBe(true);

      const sAfter = tick(sHit5D, 12_000);
      expect([sAfter.passive.stormTier, effectiveDimensions(sAfter), sAfter.hearts]).toEqual([0, 4, 5]);
      expect(sAfter.attributes).not.toContain('background');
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
        const lvl = testLevel({ rules: { attributes: ['number'], boardSize, hearts: 5, dimensions: { start: ['number'], locks, steps: [] } } });
        expect(deckCopies(lvl, ['number'])).toBeGreaterThanOrEqual(Math.ceil((boardSize + 9) / 3));
        const built = buildDeck(lvl, ['number'], locks);
        expect(built.length).toBeGreaterThanOrEqual(boardSize + 9);
        expect(built.every(c => c.color === 'green' && c.shape === 'squiggle')).toBe(true);

        let s = startFight({ level: lvl, features: plainFeatures, seed: 100 + boardSize });
        expect(s.board).toHaveLength(boardSize);
        expect(s.board.every(c => c.color === 'green' && c.shape === 'squiggle')).toBe(true);
        for (let m = 0; m < 5; m++) {
          const set = findSet(s)!;
          expect(set).toBeDefined();
          const picks = variedDeal(s.board, set.map(c => s.board.findIndex(b => b.id === c.id)), s.deck, s.attributes);
          expect(picks === null || picks.length === 3).toBe(true);
          s = playSet(s, set);
          expect(s.board).toHaveLength(boardSize);
          expect(s.board.every(c => c.color === 'green' && c.shape === 'squiggle')).toBe(true);
        }
        expect(s.synergy.color_blue).toBeGreaterThanOrEqual(5);
        expect(s.synergy.shape_bolt).toBeGreaterThanOrEqual(5);
      }
    });
  });

  describe('5. In-place escalation preserving card flags, board size & guaranteed Set', () => {
    it('escalates 1D -> 2D -> 3D in place without changing board size or stripping flags/links/slotBonus', () => {
      const profile: DimensionProfile = { start: ['color'], locks: { shape: 'diamond', number: 2, shading: 'solid' }, steps: [{ addTrait: 'shape', atSec: 10 }, { addTrait: 'number', atSec: 20 }] };
      let s = startFight({ level: testLevel({ foes: [{ name: 'Shifter', hp: 500_000 }], rules: { attributes: ['color'], boardSize: 12, hearts: 5, dimensions: profile } }), features: plainFeatures, seed: 21 });
      expect(s.attributes).toEqual(['color']);
      expect(s.board).toHaveLength(12);
      expect(s.board.every(c => c.shape === 'diamond' && c.number === 2)).toBe(true);

      s = {
        ...s,
        slotBonus: s.board.map((_, i) => (i === 0 ? 7 : 0)),
        connections: [{ id: 'conn-1', positionA: 0, positionB: 1, createdAt: 0 }],
        board: s.board.map((c, i) =>
          i === 0 ? { ...c, bonusPoints: 9, holo: true, marked: true }
            : i === 1 ? { ...c, health: 2, bounty: 12, snare: 'left' as const }
              : i === 2 ? { ...c, cairnTier: 2, veiled: true } : c
        ),
      };
      const idsBefore = s.board.map(c => c.id);

      s = tick(s, 10_000);
      expect(s.attributes).toEqual(['color', 'shape']);
      expect([effectiveDimensions(s), s.board.length, s.slotBonus?.[0], s.connections.length]).toEqual([2, 12, 7, 1]);
      expect(s.board.map(c => c.id)).toEqual(idsBefore);
      expect([s.board[0].bonusPoints, s.board[0].holo, s.board[0].marked]).toEqual([9, true, true]);
      expect([s.board[1].health, s.board[1].bounty, s.board[1].snare, s.board[2].cairnTier]).toEqual([2, 12, 'left', 2]);
      expect(s.board[2].veiledFlashUntilMs).toBeGreaterThan(s.elapsedMs);
      expect(s.board.every(c => c.number === 2)).toBe(true);
      expect(new Set(s.board.map(c => c.shape)).size).toBeGreaterThanOrEqual(2);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
      expect(new Set(s.deck.map(c => c.shape)).size).toBe(3);
      expect(s.deck.every(c => c.number === 2)).toBe(true);
      const dimEv = s.events.find(e => e.type === 'dimension_up');
      expect(dimEv).toBeDefined();
      expect([dimEv!.amount, dimEv!.text]).toEqual([2, 'shape']);

      s = tick(s, 10_000);
      expect(s.attributes).toEqual(['color', 'shape', 'number']);
      expect([effectiveDimensions(s), s.board.length]).toEqual([3, 12]);
      expect(new Set(s.board.map(c => c.number)).size).toBeGreaterThanOrEqual(2);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
    });
  });

  describe('6. Generalized Trait Surge (+1 trait step jump, zero double-dip, clean revert)', () => {
    it('surges +number on a 2D [shading, color] board -> 3D ×5 (×2.5 jump), then reverts cleanly to locked number', () => {
      expect([SURGE_RULES.multiplier, SURGE_RULES.flatBonus]).toEqual([1, 0]);
      const profile: DimensionProfile = { start: ['shading', 'color'], locks: { shape: 'oval', number: 3 }, steps: [], surge: { calmMs: 5_000, surgeMs: 4_000 } };
      let s = stripCardBonuses(startFight({ level: testLevel({ foes: [{ name: 'Prism', hp: 500_000 }], rules: { attributes: ['shading', 'color'], boardSize: 12, hearts: 5, dimensions: profile } }), features: plainFeatures, seed: 31 }));
      expect([pickSurgeTrait(s), dimensionMultiplier(s)]).toEqual(['number', 2]);
      expect(s.board.every(c => c.number === 3)).toBe(true);

      s = tick(s, 5_000);
      expect([s.surge?.active, s.surge?.surgeTrait, effectiveDimensions(s), dimensionMultiplier(s), dimensionLabel(s)]).toEqual([true, 'number', 3, 5, '3 Traits Surge']);
      expect(s.attributes).toEqual(['shading', 'color', 'number']);
      expect(new Set(s.board.map(c => c.number)).size).toBeGreaterThanOrEqual(2);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
      expect(s.events.some(e => e.type === 'surge_start' && e.amount === 2.5 && e.text === 'Number')).toBe(true);

      const set = findSet(s)!;
      const sHit = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
      expect([sHit.totalDamage, sHit.surge?.sets, sHit.fightMetrics.surgeSets]).toEqual([50, 1, 1]);
      expect(sHit.events.some(e => e.type === 'surge_hit')).toBe(true);

      const sCalm = tick(runReducer(sHit, { type: 'REPLACE', ids: set.map(c => c.id) }), 4_000);
      expect([sCalm.surge?.active, sCalm.surge?.surgeTrait, dimensionMultiplier(sCalm)]).toEqual([false, null, 2]);
      expect(sCalm.attributes).toEqual(['shading', 'color']);
      expect(sCalm.board.every(c => c.number === 3)).toBe(true);
    });
  });

  describe('7. Conditional fast-track gates, slow fallbacks & per-wave foe overrides', () => {
    it('escalates immediately when fast-track gate target is met (rainbow_sets) and resets cleanly across per-wave overrides', () => {
      const wave1Dim: DimensionProfile = { start: ['color', 'shape'], locks: { number: 1 }, steps: [{ addTrait: 'number', gate: { kind: 'rainbow_sets', target: 1, label: '1 Rainbow Match', fallbackSec: 40, fallbackMoves: 6 } }] };
      const wave2Dim: DimensionProfile = { start: ['number'], locks: { color: 'purple', shape: 'diamond' }, steps: [{ addTrait: 'color', atMoves: 2 }] };
      const level = testLevel({
        foes: [{ name: 'Hydra Head 1', hp: 20, dimensions: wave1Dim }, { name: 'Hydra Head 2', hp: 100_000, dimensions: wave2Dim }],
        rules: { attributes: ['color', 'shape'], boardSize: 12, hearts: 5 },
      });

      let s = startFight({ level: { ...level, foes: [{ name: 'Hydra Head 1', hp: 500_000, dimensions: wave1Dim }, level.foes[1]] }, features: plainFeatures, seed: 77 });
      expect(s.attributes).toEqual(['color', 'shape']);
      const rainbowSet = findSet(s, st => new Set(st.map(c => c.color)).size === 3)!;
      expect(rainbowSet).toBeDefined();
      s = playSet(s, rainbowSet);
      expect(s.attributes).toEqual(['color', 'shape', 'number']);
      expect(s.dimension?.nextStepIndex).toBe(1);

      let sSlow = tick(startFight({ level: { ...level, foes: [{ name: 'Hydra Head 1', hp: 500_000, dimensions: wave1Dim }] }, features: plainFeatures, seed: 77 }), 39_000);
      expect(sSlow.attributes).toEqual(['color', 'shape']);
      expect(tick(sSlow, 1_500).attributes).toEqual(['color', 'shape', 'number']);

      let sWave = playSet(startFight({ level, features: plainFeatures, seed: 88 }));
      expect(sWave.status).toBe('intermission');
      sWave = runReducer(sWave, { type: 'NEXT_WAVE' });
      expect([sWave.status, sWave.board.length]).toEqual(['playing', 12]);
      expect(sWave.attributes).toEqual(['number']);
      expect(sWave.board.every(c => c.color === 'purple' && c.shape === 'diamond')).toBe(true);
      expect(hasAnySet(sWave.board, sWave.attributes)).toBe(true);
      sWave = playSet(sWave);
      expect(sWave.attributes).toEqual(['number']);
      expect(playSet(sWave).attributes).toEqual(['number', 'color']);
    });

    it('advances ignite_cards gate via synchronous fire ignition', () => {
      const profile: DimensionProfile = { start: ['color'], steps: [{ addTrait: 'shape', gate: { kind: 'ignite_cards', target: 1, label: 'Ignite 1 card', fallbackMoves: 5 } }] };
      const level = testLevel({ foes: [{ name: 'Cinder', hp: 100_000 }], rules: { attributes: ['color'], boardSize: 12, hearts: 5, dimensions: profile } });
      const s0 = withWeapons(startFight({ level, features: plainFeatures, seed: 12 }), relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 1 }] }]));
      expect(s0.attributes).toEqual(['color']);
      expect(playSet(s0).attributes).toEqual(['color', 'shape']);
    });
  });

  describe('8. Parry possibility gating for locked / lower-dimension / simplified / banished boards', () => {
    it('evaluates isParryCounterPossible accurately, rejects trivially free locked color/shape counters, and falls back to fair opening Timing Parries until required trait unlocks', () => {
      const blueBoltLocks = { color: 'green' as const, shape: 'squiggle' as const };
      expect(isParryCounterPossible({ kind: 'color', color: 'red' }, { attributes: ['number'], locks: blueBoltLocks })).toBe(false);
      // Locked color trait must NOT allow trivially free Counter-Parries on every match
      expect(isParryCounterPossible({ kind: 'color', color: 'green' }, { attributes: ['number'], locks: blueBoltLocks })).toBe(false);
      expect(isParryCounterPossible({ kind: 'shape', shape: 'squiggle' }, { attributes: ['number'], locks: blueBoltLocks })).toBe(false);
      expect(isParryCounterPossible({ kind: 'diff_number' }, { attributes: ['color', 'shape'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'same_number' }, { attributes: ['color', 'shape'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'exact_same', count: 2 }, { attributes: ['color'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'exact_same', count: 2 }, { attributes: ['color', 'shape'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'exact_same', count: 2 }, { attributes: ['color', 'shape', 'number'] })).toBe(true);
      expect(isParryCounterPossible({ kind: 'exact_diff', count: 2 }, { attributes: ['color'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'exact_diff', count: 2 }, { attributes: ['color', 'shape'] })).toBe(true);
      expect(isParryCounterPossible({ kind: 'color', color: 'purple' }, { attributes: ['shape', 'color', 'number'], simplified: { attribute: 'color', value: 'red', remainingMs: 5000 } })).toBe(false);
      expect(isParryCounterPossible({ kind: 'color', color: 'red' }, { attributes: ['shape', 'color', 'number'], simplified: { attribute: 'color', value: 'red', remainingMs: 5000 } })).toBe(true);
      expect(isParryCounterPossible({ kind: 'all_different' }, { attributes: ['shape', 'color', 'number'], simplified: { attribute: 'color', value: 'red', remainingMs: 5000 } })).toBe(false);
      expect(isParryCounterPossible({ kind: 'color', color: 'purple' }, { attributes: ['shape', 'color', 'number'], banishedColors: ['purple'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'all_different' }, { attributes: ['shape', 'color', 'number'], banishedColors: ['red'] })).toBe(false);
      expect(isParryCounterPossible({ kind: 'exact_diff', count: 2 }, { attributes: ['shape', 'color', 'number'], banishedColors: ['red'] })).toBe(true);
      expect(isParryCounterPossible({ kind: 'diff_number' }, { attributes: ['shape', 'color', 'number'], forbid123: true })).toBe(false);
      expect(adaptParryRequirement({ kind: 'color', color: 'red' }, ['number'], blueBoltLocks)).toEqual({ kind: 'any' });
      expect(adaptParryRequirement({ kind: 'color', color: 'green' }, ['number'], blueBoltLocks)).toEqual({ kind: 'any' });

      const parry: ParrySpec = { attackName: 'Flame Sweep', icon: 'lorc/sword-clash', counter: { kind: 'color', color: 'red' }, cooldownMs: 4_000, windupMs: 8_000, perfectWindowMs: 2_500, penalty: 'heart' };
      const level = testLevel({
        foes: [{ name: 'Pyro', hp: 500_000, parry }],
        rules: { attributes: ['number'], boardSize: 12, hearts: 5, dimensions: { start: ['number'], locks: blueBoltLocks, steps: [{ addTrait: 'color', atMoves: 1 }] } },
      });
      let s = startFight({ level, features: plainFeatures, seed: 55 });
      expect(boardHasCounterSet(s.board, s.attributes, parry.counter, blueBoltLocks)).toBe(false);

      // Past the opening 4s cooldown while Color is pending unlock, foe telegraphs a fair Timing Parry (`any`) instead of freezing pacifist!
      s = tick(s, 6_000, 500);
      expect(s.parry?.phase).toBe('windup');
      expect(s.parry?.spec.counter).toEqual({ kind: 'any' });

      // Matching parries the opening Timing Parry AND unlocks Color -> next windup restores the canonical ALL ORANGE counter!
      s = playSet(s, findSet(s)!);
      expect(s.attributes).toEqual(['number', 'color']);
      expect(s.parry?.phase).toBe('calm');
      expect(s.parry?.spec.counter).toEqual({ kind: 'color', color: 'red' });
      s = tick(s, 5_000, 500);
      expect(s.parry?.phase).toBe('windup');
      expect(s.parry?.spec.counter).toEqual({ kind: 'color', color: 'red' });
    });

    it('falls back to opening Timing Parry while 2D is pending 3D escalation, then restores exact_same(2) once 3D unlocks', () => {
      const parry: ParrySpec = { attackName: 'Scrap Hurl', icon: 'lorc/stone-block', counter: { kind: 'exact_same', count: 2 }, cooldownMs: 5_000, windupMs: 10_000, perfectWindowMs: 3_000, penalty: 'heart' };
      const level = testLevel({
        foes: [{ name: 'Scrapper', hp: 500_000, parry }],
        rules: { attributes: ['number', 'color'], boardSize: 12, hearts: 5, dimensions: { start: ['number', 'color'], locks: { shape: 'diamond' }, steps: [{ addTrait: 'shape', atMoves: 1 }] } },
      });
      let s = startFight({ level, features: plainFeatures, seed: 71 });
      s = tick(s, 6_000, 500);
      expect(s.parry?.phase).toBe('windup');
      expect(s.parry?.spec.counter).toEqual({ kind: 'any' });

      s = playSet(s, findSet(s)!);
      expect(s.attributes).toEqual(['number', 'color', 'shape']);
      expect(s.parry?.phase).toBe('calm');
      expect(s.parry?.spec.counter).toEqual({ kind: 'exact_same', count: 2 });
      s = tick(s, 6_000, 500);
      expect(s.parry?.phase).toBe('windup');
      expect(s.parry?.spec.counter).toEqual({ kind: 'exact_same', count: 2 });
    });
  });

  describe('9. Bot 1D play, DimensionGate prioritization & deterministic replay invariance', () => {
    it('bot prioritizes Sets that advance an active DimensionGate and replays deterministically', () => {
      const profile: DimensionProfile = {
        start: ['color', 'shape'], locks: { number: 1 },
        steps: [{ addTrait: 'number', gate: { kind: 'rainbow_sets', target: 1, label: '1 Rainbow Match', fallbackSec: 60 } }],
        surge: { calmMs: 12_000, surgeMs: 6_000 },
      };
      const level = testLevel({ foes: [{ name: 'Gatekeeper', hp: 6_000 }], rules: { attributes: ['color', 'shape'], boardSize: 12, timer: 90, hearts: 5, dimensions: profile } });
      const save = testSave();
      const s0 = startFight({ level, save, features: ALL_FEATURES, seed: 99 });
      const sets = allSets(s0.board, s0.attributes);
      expect(sets.some(set => new Set(set.map(c => c.color)).size === 3)).toBe(true);
      expect(new Set(pickBotSet(s0, sets, BOTS.expert, 99)!.map(c => c.color)).size).toBe(3);

      const seed = 314;
      const run1 = simulateRun(level, save, BOTS.average, seed);
      const run2 = simulateRun(level, save, BOTS.average, seed);
      expect([run1.state.totalDamage, run1.state.matches]).toEqual([run2.state.totalDamage, run2.state.matches]);
      expect(run1.state.attributes).toEqual(run2.state.attributes);
      expect(run1.state.dimension).toEqual(run2.state.dimension);

      const rec = new FightRecorder(seed);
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
      expect([replayed.totalDamage, replayed.matches, replayed.dimension?.nextStepIndex]).toEqual([cur.totalDamage, cur.matches, cur.dimension?.nextStepIndex]);
      expect(replayed.attributes).toEqual(cur.attributes);
    });
  });

  describe('10. FX, Audio, MultiplierIgnition & Primed Equation integration', () => {
    it('wires dimension_up in FX/Dopamine/Audio catalogs and displays dimension multiplier in MultiplierIgnition', () => {
      expect(EVENT_FX.dimension_up).not.toBeNull();
      expect(EVENT_FX.dimension_up!.label!({ id: 1, type: 'dimension_up', amount: 3, text: 'number' })).toBe('3 TRAITS! +NUMBER');
      expect(EVENT_DOPAMINE_PROFILES.dimension_up).toBeDefined();
      expect(EVENT_CUE.dimension_up).toBe('charged');

      const s0 = stripCardBonuses(startFight({ level: testLevel({ foes: [{ name: 'Colossus', hp: 500_000 }], rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 5 } }), features: plainFeatures, seed: 42 }));
      const primed = computePrimedEquation(s0);
      expect(primed.mult).toBe(5);
      expect(primed.items.some(it => it.label === '3 Traits' && it.value === '×5')).toBe(true);

      const set = findSet(s0)!;
      const ignition = runReducer(s0, { type: 'MATCH', cards: set, rewards: plainRewards(set) }).lastSetIgnition!;
      expect(buildIgnitionPlan(ignition).steps.some(st => st.label === '3 TRAITS' && st.value === '×5')).toBe(true);
      const breakdown = buildBalatroBreakdown(ignition);
      expect([breakdown.finalMult, breakdown.finalTotal]).toEqual([5, 50]);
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
      expect([s.wave, s.attributes]).toEqual([0, ['color']]);

      s = runReducer(s, { type: 'COOP_SYNC_BOSS', waveIndex: 1, totalWaves: 2, foeName: 'Hydra Head 2', foeHp: 40_000, foeMaxHp: 40_000 });
      expect([s.wave, s.status, s.foeHp, s.foeMaxHp, s.attributes]).toEqual([1, 'playing', 40_000, 40_000, ['number']]);
      expect(s.board.every(c => c.color === 'purple')).toBe(true);

      s = playSet(playSet(s));
      expect([s.movesLeft, s.status]).toEqual([0, 'playing']);

      const survived = runReducer(s, { type: 'COOP_FORCE_DEFEAT', reason: 'out_of_moves' });
      expect([survived.status, survived.endReason, computeStars(survived)]).toEqual(['won', 'survived', 1]);
    });
  });
});
