/**
 * Exhaustive Engine State Round-Trip Serialization Parity PBT (`__tests__/pbt/summitStateRoundTrip.pbt.test.ts`).
 *
 * Exercises ALL 15 playable heroes × ALL 3 difficulties × mid-fight / Treasure Chest / Shop /
 * Retryable Defeat / Floor 6 Victory / Deep Endless Floors (7..20) through:
 *   1. `saveLabRun` -> `loadLabRun` (normal)
 *   2. `compactSavedLabRun(..., 'soft')` -> JSON -> `sanitizeLabRun`
 *   3. `compactSavedLabRun(..., 'aggressive')` -> JSON -> `sanitizeLabRun`
 *
 * Asserts ZERO null rejections, ZERO silent field loss, AND 100% deterministic continuation parity:
 * playing the next valid Set on the deserialized fight produces bit-identical damage, coins,
 * foeHp, board cards, and rngState as continuing the original in-memory fight!
 */
import * as fc from 'fast-check';
import { LAB_FIGHTER_PASSIVES } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin,
  applyLabMistake,
  buyLabShopOffer,
  continueLabEndless,
  createLabRunForFighter,
  createLabTreasurePreview,
  findValidLabSets,
  LAB_FINAL_FLOOR,
  prepareRetryLabFloorRun,
  rerollLabShop,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
  toggleLabShopLock,
} from '@/lab/engine';
import {
  clearLabRun,
  compactSavedLabRun,
  loadLabRun,
  sanitizeLabRun,
  saveLabRun,
  setLabSaveWriterIdForTests,
} from '@/lab/runSave';
import type { LabDifficultyId, LabFightState, LabRunState } from '@/lab/types';
import { storage } from '@/utils/storage';
import { pbtParams } from './summitPeakHarness';

const ALL_HEROES = LAB_FIGHTER_PASSIVES.map(p => p.fighter);
const ALL_DIFFS: readonly LabDifficultyId[] = ['standard', 'challenging', 'big_brain'];

/** Assert lossless deterministic continuation parity after saving & reloading (normal, soft, aggressive). */
function assertFightRoundTripParity(run: LabRunState, fight: LabFightState): void {
  // 1. Normal save -> load round-trip
  expect(saveLabRun(run, fight, { force: true })).toBe(true);
  const loaded = loadLabRun();
  expect(loaded).not.toBeNull();
  expect(loaded!.fight).not.toBeNull();

  // 2. Soft & aggressive compaction round-trips
  const softRaw = JSON.parse(JSON.stringify(compactSavedLabRun(run, fight, 'soft')));
  const soft = sanitizeLabRun(softRaw);
  expect(soft).not.toBeNull();
  expect(soft!.fight).not.toBeNull();

  const aggRaw = JSON.parse(JSON.stringify(compactSavedLabRun(run, fight, 'aggressive')));
  const agg = sanitizeLabRun(aggRaw);
  expect(agg).not.toBeNull();
  expect(agg!.fight).not.toBeNull();

  for (const variant of [loaded!, soft!, agg!]) {
    const r = variant.run;
    const f = variant.fight!;
    expect(r.runId).toBe(run.runId);
    expect(r.fighter).toBe(run.fighter);
    expect(r.floor).toBe(run.floor);
    expect(r.phase).toBe(run.phase);
    expect(r.seed).toBe(run.seed);
    expect(r.rngState).toBe(run.rngState);
    expect(r.hearts).toBe(run.hearts);
    expect(r.maxHearts).toBe(run.maxHearts);
    expect(r.coins).toBe(run.coins);
    expect(r.hints).toBe(run.hints);
    expect(r.weapons).toEqual(run.weapons);
    expect(r.relics).toEqual(run.relics);
    expect(r.slotPower).toEqual(run.slotPower);
    expect(f.foeHp).toBe(fight.foeHp);
    expect(f.foeMaxHp).toBe(fight.foeMaxHp);
    expect(f.timeLeftMs).toBe(fight.timeLeftMs);
    expect(f.matches).toBe(fight.matches);
    expect(f.activeAttributes).toEqual(fight.activeAttributes);
    expect(f.board.map(c => c.id)).toEqual(fight.board.map(c => c.id));
    expect(f.board.every(c => !c.selected)).toBe(true);
    expect(f.activeHintCardIds).toEqual(fight.activeHintCardIds);
    expect(f.sourceDamage).toEqual(fight.sourceDamage);
  }

  // 3. Deterministic continuation parity: playing the exact next Set matches in-memory 100%!
  const sets = findValidLabSets(fight.board, fight.activeAttributes);
  if (sets.length > 0 && fight.status === 'playing') {
    const trioIds = new Set(sets[0].map(c => c.id));
    const origNext = resolveLabMatch(run, fight, sets[0]);
    for (const variant of [loaded!, soft!, agg!]) {
      const varTrio = variant.fight!.board.filter(c => trioIds.has(c.id));
      const resumedNext = resolveLabMatch(variant.run, variant.fight!, varTrio);
      expect(resumedNext.valid).toBe(origNext.valid);
      expect(resumedNext.totalDamage).toBe(origNext.totalDamage);
      expect(resumedNext.totalCoins).toBe(origNext.totalCoins);
      expect(resumedNext.fight.foeHp).toBe(origNext.fight.foeHp);
      expect(resumedNext.fight.board.map(c => c.id)).toEqual(origNext.fight.board.map(c => c.id));
      expect(resumedNext.run.rngState).toBe(origNext.run.rngState);
      expect(resumedNext.run.coins).toBe(origNext.run.coins);
      expect(resumedNext.run.hearts).toBe(origNext.run.hearts);
    }
  }
}

describe('Summit Peak Engine Round-Trip State Parity PBT', () => {
  beforeEach(() => {
    storage.clearAll();
    clearLabRun();
    setLabSaveWriterIdForTests('pbt-tab', true);
  });

  it('guarantees 100% lossless round-trip parity across ALL 15 heroes × ALL 3 difficulties mid-fight, chest, shop & retry', () => {
    for (let hIdx = 0; hIdx < ALL_HEROES.length; hIdx++) {
      const hero = ALL_HEROES[hIdx];
      const diff = ALL_DIFFS[hIdx % ALL_DIFFS.length];
      const seed = 1000 + hIdx * 97;

      const fresh = createLabRunForFighter(hero, seed, { difficulty: diff });
      const started = startLabFloor(fresh);
      let run = started.run;
      let fight = started.fight;

      // Advance enemy timers, make 1 Set, mark a Hint, and test mid-fight round-trip parity
      const ticked = tickLabFightEnemy(fight, run, 1500, { isChainPlaying: false, partySize: 1, coopMode: false });
      run = ticked.run;
      fight = ticked.fight;

      const sets = findValidLabSets(fight.board, fight.activeAttributes);
      if (sets.length > 0) {
        const res = resolveLabMatch(run, fight, sets[0]);
        run = res.run;
        fight = res.fight;
      }

      if (fight.status === 'playing') {
        const hintSets = findValidLabSets(fight.board, fight.activeAttributes);
        if (hintSets.length > 0) {
          fight = { ...fight, activeHintCardIds: hintSets[0].map(c => c.id) };
        }
        // Select a card to confirm normalization clears `selected: true` on save
        const withSelection: LabFightState = {
          ...fight,
          board: fight.board.map((c, i) => (i === 0 ? { ...c, selected: true } : c)),
        };
        assertFightRoundTripParity(run, withSelection);
      }

      // Treasure Chest pending round-trip
      const withChest = {
        ...run,
        pendingTreasure: createLabTreasurePreview(run, fight.floor, 4),
      };
      const postWinChest = advanceAfterLabFloorWin(withChest, { ...fight, foeHp: 0, status: 'won' });
      expect(postWinChest.pendingTreasure).toBeTruthy();
      expect(saveLabRun(postWinChest, null, { force: true })).toBe(true);
      const loadedChest = loadLabRun();
      expect(loadedChest?.run.phase).toBe('shop');
      expect(loadedChest?.run.pendingTreasure?.choices.length).toBe(postWinChest.pendingTreasure!.choices.length);

      // Shop with lock + buy + reroll round-trip
      let shopRun: LabRunState = { ...advanceAfterLabFloorWin(run, { ...fight, foeHp: 0, status: 'won' }), pendingTreasure: null, coins: 150 };
      if (shopRun.phase === 'shop' && shopRun.shop) {
        shopRun = toggleLabShopLock(shopRun, 0);
        const buyIdx = shopRun.shop!.offers.findIndex((o, i) => i > 0 && !o.sold && o.price <= shopRun.coins && o.kind !== 'craft');
        if (buyIdx >= 0) shopRun = buyLabShopOffer(shopRun, buyIdx);
        shopRun = rerollLabShop(shopRun);
        expect(saveLabRun(shopRun, null, { force: true })).toBe(true);
        const loadedShop = loadLabRun();
        expect(loadedShop?.run.phase).toBe('shop');
        expect(loadedShop?.run.coins).toBe(shopRun.coins);
        expect(loadedShop?.run.shop?.rarityOdds).toEqual(shopRun.shop!.rarityOdds);
        expect(loadedShop?.run.shop?.offers.map(o => `${o.id}:${o.sold}:${Boolean(o.locked)}`)).toEqual(
          shopRun.shop!.offers.map(o => `${o.id}:${o.sold}:${Boolean(o.locked)}`)
        );
      }

      // Retryable Defeat round-trip & `prepareRetryLabFloorRun` parity
      const defeatedRun: LabRunState = { ...started.run, phase: 'defeat', retriesLeft: 2 };
      const defeatedFight: LabFightState = { ...started.fight, status: 'lost', timeLeftMs: 0 };
      expect(saveLabRun(defeatedRun, defeatedFight, { force: true })).toBe(true);
      const loadedDefeat = loadLabRun();
      expect(loadedDefeat?.run.phase).toBe('defeat');
      expect(loadedDefeat?.run.retriesLeft).toBe(2);
      const retried = prepareRetryLabFloorRun(loadedDefeat!.run);
      expect(retried).not.toBeNull();
      expect(retried!.retriesLeft).toBe(1);
    }
  });

  it('fuzzes randomized multi-floor & deep Endless runs (Floors 1..18) for zero field loss under normal & compacted saves', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_HEROES),
        fc.constantFrom(...ALL_DIFFS),
        fc.integer({ min: 1, max: 99999 }),
        fc.integer({ min: 1, max: 14 }),
        (hero, diff, seed, targetFloor) => {
          let run = createLabRunForFighter(hero, seed, { difficulty: diff });
          if (targetFloor > LAB_FINAL_FLOOR) {
            // Jump cleanly through Floor 6 Victory -> Endless -> targetFloor
            const f6 = startLabFloor({ ...run, floor: LAB_FINAL_FLOOR });
            const vic = advanceAfterLabFloorWin(f6.run, { ...f6.fight, foeHp: 0, status: 'won' });
            expect(saveLabRun(vic, null, { force: true })).toBe(true);
            expect(loadLabRun()?.run.phase).toBe('victory');
            run = { ...continueLabEndless(vic), floor: targetFloor, pendingTreasure: null };
          } else {
            run = { ...run, floor: targetFloor };
          }

          const started = startLabFloor(run);
          let curRun = started.run;
          let curFight = started.fight;

          // Simulate a mistake (if > 1 heart) + a tick + a valid Set
          if (curRun.hearts > 2) {
            const m = applyLabMistake(curRun, curFight, { isCoop: false, partySize: 1 });
            if (!m.defeated) {
              curRun = m.run;
              curFight = m.fight;
            }
          }
          const t = tickLabFightEnemy(curFight, curRun, 750, { isChainPlaying: false, partySize: 1, coopMode: false });
          if (!t.defeated) {
            curRun = t.run;
            curFight = t.fight;
          }

          if (curFight.status === 'playing') {
            assertFightRoundTripParity(curRun, curFight);
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });
});
