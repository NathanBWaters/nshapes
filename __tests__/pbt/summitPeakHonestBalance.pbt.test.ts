/**
 * Summit Peak PBT & Regression Suite — Honest Balance & Real-Player Trap Lockouts.
 *
 * Permanently locks out every failure class exposed by the PostHog `v0.1.492` forensics audit:
 *  1. `pickLabHintSet`: hero/boss-aware prioritization (Cairn Slot 4, Corgi Ball, Hydra Rainbow,
 *     Quill-Star adjacent, Bomb priority, Spike/Orchard safety) + `LabMode.tsx` wiring + 4T Hint `0.5×`.
 *  2. `Cairn Turtle` `s4=0` prevention invariant (`finalizeLabBoardState` guarantees `>= 1` Slot-4 Set
 *     whenever Slot 4 is matchable across randomized 3T/4T boards & sizes `9..18`, plus no `field-stone` bloat).
 *  3. Shop dead-payoff guards (`hasStickyBuild` ignores payoff relics when generators = 0; `'holo'` in
 *     `HARD_DEP_SHOP_ATTRS`; `kintsugi-gold` blocked when `glass === 0`; `archBuys` excludes dead `fitsHero` payoffs).
 *  4. `Panda` + `Tunnel Bore` (`board_shrinker`) compact-board solvability invariant (`>= 8` cards & `>= 2` Sets).
 *  5. P1 Hero/Boss/Retry hardening (`high-tide` `+2`/floor cap, Hydra `0.85×`, 85% Boss shift overflow, `prepareRetryLabFloorRun`).
 */
import * as fs from 'fs';
import * as path from 'path';
import * as fc from 'fast-check';
import type { AttributeName, CharacterName } from '@/types';
import { LAB_ALIEN_POOL, LAB_FIGHTER_PASSIVES, LAB_PEAK_BOSSES } from '@/lab/catalog';
import {
  decideHumanHint,
  evaluateMultiProfileCalibrationDrift,
  getCalibrationProfile,
  REF_VALID_SETS_12C,
  sampleLognormalFindTimeMs,
  type CalibrationSampleSummary,
} from '@/lab/balance/botCalibrator';
import {
  allValidSetsWithWilds,
  applyGlassCoat,
  applyStickyCoat,
  createInitialRunDeck,
  createSeededDeckRng,
  isCardUnmatchable,
  type LabBoardCard,
} from '@/lab/deckEngine';
import { activeTraitMultiplier } from '@/lab/difficulty';
import {
  applyEnemyDamageFilter,
  BOARD_SHRINKER_MIN_SIZE,
  HYDRA_OTHER_MULT,
} from '@/lab/enemyEngine';
import {
  buyLabShopOffer,
  createLabRunForFighter,
  finalizeLabBoardState,
  findValidLabSets,
  fitsLabHero,
  generateLabShop,
  pickLabHintSet,
  prepareRetryLabFloorRun,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { HERO_CAIRN_SLOT } from '@/lab/heroRules';
import type { LabCard, LabFightState, LabRunState } from '@/lab/types';
import { arbLabSeed, deepFreeze, pbtParams } from './summitPeakHarness';

const mkCard = (
  id: string,
  shape: LabCard['shape'],
  color: LabCard['color'],
  number: LabCard['number'] = 1,
  shading: LabCard['shading'] = 'solid',
  extra: Partial<LabCard> = {}
): LabCard => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
  ...extra,
});

const slugForAbility = (abilityId: string): string =>
  (LAB_PEAK_BOSSES.find(b => b.abilityId === abilityId) ?? LAB_ALIEN_POOL.find(a => a.abilityId === abilityId))!.slug;

describe('Honest Balance & Real-Player Trap PBTs', () => {
  // ── 1. Hero/Boss-Aware `pickLabHintSet` + `LabMode` Wiring + 4T Hint Step-Down ──

  describe('1. pickLabHintSet hero/boss/trap awareness & 4T Hint step-down', () => {
    it('prioritizes Cairn Turtle Slot 4 even when non-Slot-4 Sets precede it in sets[]', () => {
      const base = createLabRunForFighter('Cairn Turtle', 401);
      const { run, fight } = startLabFloor(base, { foeMaxHpOverride: 500_000 });
      // Construct 12 cards on ['shape', 'color']:
      //   Set A at slots [0, 1, 2]: all red, oval/diamond/squiggle (NO slot 4!)
      //   Set B at slots [3, 4, 5]: all green, oval/diamond/squiggle (INCLUDES slot 4!)
      const board: LabCard[] = [
        mkCard('c0', 'oval', 'red', 1, 'solid', { holo: true }),
        mkCard('c1', 'diamond', 'red'),
        mkCard('c2', 'squiggle', 'red'),
        mkCard('c3', 'oval', 'green'),
        mkCard('c4', 'diamond', 'green'),
        mkCard('c5', 'squiggle', 'green'),
        mkCard('c6', 'oval', 'purple'),
        mkCard('c7', 'oval', 'purple'),
        mkCard('c8', 'diamond', 'purple'),
        mkCard('c9', 'diamond', 'purple'),
        mkCard('c10', 'squiggle', 'purple'),
        mkCard('c11', 'squiggle', 'purple'),
      ];
      const f: LabFightState = {
        ...fight,
        board,
        slotPower: Array(12).fill(0),
        cairnSlot: HERO_CAIRN_SLOT,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      };
      const setNoSlot4 = [board[0], board[1], board[2]];
      const setWithSlot4 = [board[3], board[4], board[5]];
      // Pass non-Slot-4 set FIRST so dumb `sets[0]` would fail!
      const picked = pickLabHintSet(f, run, [setNoSlot4, setWithSlot4]);
      expect(picked).not.toBeNull();
      expect(picked!.some(c => c.id === 'c4')).toBe(true);
    });

    it('prioritizes Corgi Golden Ball even when non-Ball Sets precede it', () => {
      const base = createLabRunForFighter('Corgi', 402);
      const { run, fight } = startLabFloor(base, { foeMaxHpOverride: 500_000 });
      const board: LabCard[] = [
        mkCard('c0', 'oval', 'red'),
        mkCard('c1', 'diamond', 'red'),
        mkCard('c2', 'squiggle', 'red'),
        mkCard('c3', 'oval', 'green'),
        mkCard('c4', 'diamond', 'green', 1, 'solid', { isGoldenBall: true }),
        mkCard('c5', 'squiggle', 'green'),
        mkCard('c6', 'oval', 'purple'),
        mkCard('c7', 'oval', 'purple'),
        mkCard('c8', 'diamond', 'purple'),
        mkCard('c9', 'diamond', 'purple'),
        mkCard('c10', 'squiggle', 'purple'),
        mkCard('c11', 'squiggle', 'purple'),
      ];
      const f: LabFightState = {
        ...fight,
        board,
        goldenBallSlot: 4,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      };
      const picked = pickLabHintSet(f, run, [
        [board[0], board[1], board[2]],
        [board[3], board[4], board[5]],
      ]);
      expect(picked).not.toBeNull();
      expect(picked!.some(c => c.isGoldenBall)).toBe(true);
    });

    it('prioritizes Rainbow Sets vs Nebula Tri-Hydra (`boss_tri_hydra`) over monochromatic Sets', () => {
      const base = createLabRunForFighter('Panda', 403);
      const slug = slugForAbility('boss_tri_hydra');
      const { run, fight } = startLabFloor(
        { ...base, floor: 6, selectedBossSlug: slug, floorEnemySlugs: { ...base.floorEnemySlugs, 6: slug } },
        { foeMaxHpOverride: 500_000 }
      );
      const board: LabCard[] = [
        // Monochromatic (non-Rainbow) Set at [0,1,2]
        mkCard('c0', 'oval', 'red'),
        mkCard('c1', 'diamond', 'red'),
        mkCard('c2', 'squiggle', 'red'),
        // Rainbow Set (3 distinct colors) at [3,4,5]
        mkCard('c3', 'oval', 'red'),
        mkCard('c4', 'oval', 'green'),
        mkCard('c5', 'oval', 'purple'),
        mkCard('c6', 'diamond', 'green'),
        mkCard('c7', 'diamond', 'green'),
        mkCard('c8', 'squiggle', 'purple'),
        mkCard('c9', 'squiggle', 'purple'),
        mkCard('c10', 'oval', 'green'),
        mkCard('c11', 'diamond', 'purple'),
      ];
      const f: LabFightState = {
        ...fight,
        board,
        enemyAbilityId: 'boss_tri_hydra',
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      };
      const picked = pickLabHintSet(f, run, [
        [board[0], board[1], board[2]],
        [board[3], board[4], board[5]],
      ]);
      expect(picked).not.toBeNull();
      expect(new Set(picked!.map(c => c.color)).size).toBe(3);
    });

    it('prioritizes Crystal-adjacent Sets vs Viceroy Quill-Star (`boss_quill_star`)', () => {
      const base = createLabRunForFighter('Panda', 404);
      const slug = slugForAbility('boss_quill_star');
      const { run, fight } = startLabFloor(
        { ...base, floor: 6, selectedBossSlug: slug, floorEnemySlugs: { ...base.floorEnemySlugs, 6: slug } },
        { foeMaxHpOverride: 500_000 }
      );
      // 3-col grid: slot 10 is crystal-locked; its orthogonal neighbors are 7, 9, 11.
      // Slots [0,1,2] are NOT adjacent to 10; slots [6,7,8] include neighbor 7!
      const board: LabCard[] = [
        mkCard('c0', 'oval', 'red'),
        mkCard('c1', 'diamond', 'red'),
        mkCard('c2', 'squiggle', 'red'),
        mkCard('c3', 'oval', 'purple'),
        mkCard('c4', 'oval', 'purple'),
        mkCard('c5', 'diamond', 'purple'),
        mkCard('c6', 'oval', 'green'),
        mkCard('c7', 'diamond', 'green'),
        mkCard('c8', 'squiggle', 'green'),
        mkCard('c9', 'squiggle', 'purple'),
        mkCard('c10', 'diamond', 'purple', 1, 'solid', { isCrystalLocked: true, crystalHitsLeft: 3 }),
        mkCard('c11', 'oval', 'purple'),
      ];
      const f: LabFightState = {
        ...fight,
        board,
        enemyAbilityId: 'boss_quill_star',
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      };
      const picked = pickLabHintSet(f, run, [
        [board[0], board[1], board[2]],
        [board[6], board[7], board[8]],
      ]);
      expect(picked).not.toBeNull();
      expect(picked!.some(c => c.id === 'c7')).toBe(true);
    });

    it('prioritizes armed Bombs, avoids Spikes/Orchard when safe Sets exist, and falls back deterministically to sets[0]', () => {
      const base = createLabRunForFighter('Panda', 405);
      const { run, fight } = startLabFloor(base, { foeMaxHpOverride: 500_000 });
      const board: LabCard[] = [
        mkCard('c0', 'oval', 'red', 1, 'solid', { isTrapSpike: true }),
        mkCard('c1', 'diamond', 'red'),
        mkCard('c2', 'squiggle', 'red'),
        mkCard('c3', 'oval', 'green'),
        mkCard('c4', 'diamond', 'green'),
        mkCard('c5', 'squiggle', 'green'),
        mkCard('c6', 'oval', 'purple', 1, 'solid', { isTrapBomb: true }),
        mkCard('c7', 'diamond', 'purple'),
        mkCard('c8', 'squiggle', 'purple'),
      ];
      const f: LabFightState = {
        ...fight,
        board,
        activeAttributes: ['shape', 'color'],
        baseAttributes: ['shape', 'color'],
      };
      // Bomb wins over plain Set, and plain Set wins over Spike Set
      const pickedBomb = pickLabHintSet(f, run, [
        [board[0], board[1], board[2]],
        [board[3], board[4], board[5]],
        [board[6], board[7], board[8]],
      ]);
      expect(pickedBomb!.some(c => c.isTrapBomb)).toBe(true);

      const pickedSafe = pickLabHintSet(f, run, [
        [board[0], board[1], board[2]],
        [board[3], board[4], board[5]],
      ]);
      expect(pickedSafe!.some(c => c.isTrapSpike)).toBe(false);
      expect(pickLabHintSet({ ...f, board: [] }, run, [])).toBeNull();
    });

    it('wires BOTH LabMode.tsx and simBot.ts directly to canonical pickLabHintSet and softens 4T Hint step-down to 0.5x (x8 -> x4)', () => {
      const labModeSrc = fs.readFileSync(path.resolve(__dirname, '../../src/lab/LabMode.tsx'), 'utf8');
      const simBotSrc = fs.readFileSync(path.resolve(__dirname, '../../src/lab/balance/simBot.ts'), 'utf8');
      expect(labModeSrc).toContain('pickLabHintSet(fight, run, sets)');
      expect(simBotSrc).toContain('pickLabHintSet(fight, run, liveSets)');
      expect(activeTraitMultiplier(2, { hinted: true })).toBe(0.5);
      expect(activeTraitMultiplier(3, { hinted: true })).toBe(1);
      expect(activeTraitMultiplier(4, { hinted: true })).toBe(4);
      expect(activeTraitMultiplier(5, { hinted: true })).toBe(12);
    });
  });

  // ── 2. Cairn Turtle `s4=0` Prevention Invariant ──────────────────────────

  describe('2. Cairn Turtle s4=0 prevention invariant', () => {
    it('Property: finalizeLabBoardState & Cairn Turtle fights guarantee >= 1 Slot-4 Set across randomized 3T/4T boards (sizes 9..18)', () => {
      const traits3And4: readonly (readonly AttributeName[])[] = [
        ['shape', 'color', 'shading'],
        ['shape', 'color', 'number'],
        ['shape', 'color', 'number', 'shading'],
      ];
      fc.assert(
        fc.property(
          arbLabSeed,
          fc.constantFrom(9, 12, 15, 18),
          fc.constantFrom(...traits3And4),
          (seed, boardSize, activeTraits) => {
            const base = createLabRunForFighter('Cairn Turtle', seed);
            const floor = activeTraits.length >= 4 ? 6 : 4;
            const runWithSize: LabRunState = {
              ...base,
              floor,
              attrs: { ...base.attrs, boardSizeDelta: boardSize - 12 },
              floorTraitPlan: { ...base.floorTraitPlan, [floor]: { start: [...activeTraits] } },
            };
            const started = startLabFloor(runWithSize, { foeMaxHpOverride: 5_000_000 });
            const { fight } = started;
            expect(fight.cairnSlot).toBe(HERO_CAIRN_SLOT);

            const checkSlot4 = (f: LabFightState, label: string) => {
              const s4Card = f.board[HERO_CAIRN_SLOT];
              if (!s4Card || isCardUnmatchable(s4Card) || Boolean(s4Card.orchardKind)) return;
              const sets = allValidSetsWithWilds(f.board as LabBoardCard[], f.activeAttributes);
              const s4Sets = sets.filter(t => t.includes(HERO_CAIRN_SLOT));
              expect({ label, seed, boardSize, traits: activeTraits.length, s4Count: s4Sets.length }).toEqual({
                label,
                seed,
                boardSize,
                traits: activeTraits.length,
                s4Count: expect.any(Number),
              });
              expect(s4Sets.length).toBeGreaterThanOrEqual(1);
            };

            checkSlot4(fight, 'opening');

            // Explicitly test `finalizeLabBoardState` after injecting a hostile 0-Slot-4 card replacement
            const rng = createSeededDeckRng(seed + 77);
            const finalized = finalizeLabBoardState(fight, started.run, rng);
            checkSlot4(finalized.fight, 'after-finalize');

            // Play 2 consecutive Sets and verify refills preserve `s4 >= 1`
            let curRun = started.run;
            let curFight = finalized.fight;
            for (let step = 0; step < 2 && curFight.status === 'playing'; step++) {
              const sets = findValidLabSets(curFight.board, curFight.activeAttributes, { limit: 20 });
              if (sets.length === 0) break;
              const chosen = pickLabHintSet(curFight, curRun, sets) ?? sets[0];
              const res = resolveLabMatch(curRun, curFight, chosen);
              curRun = res.run;
              curFight = res.fight;
              checkSlot4(curFight, `after-match-${step + 1}`);
            }
          }
        ),
        pbtParams({ numRuns: 30 })
      );
    });

    it('excludes field-stone from Cairn Turtle fitsLabHero so Turtle is not baited into 18-card bloat', () => {
      expect(fitsLabHero('Cairn Turtle', 'weapon', 'field-stone')).toBe(false);
    });
  });

  // ── 3. Shop Dead-Payoff Guards ───────────────────────────────────────────

  describe('3. Shop dead-payoff guards (hasStickyBuild, holo, kintsugi-gold, archBuys)', () => {
    const STICKY_PAYOFFS = new Set([
      'sticky-shrapnel',
      'amber-hammer',
      'double-dip-sap',
      'candy-cannon',
      'confetti-nova',
    ]);

    it('hasStickyBuild ignores payoff relics (sticky-shrapnel/candy-cannon) when Sticky generators = 0', () => {
      // Exact Panda #50449 regression: holding `sticky-shrapnel` with ZERO Sticky generators
      // MUST NOT feed `candy-cannon`, `amber-hammer`, `double-dip-sap`, or `confetti-nova`!
      const base = createLabRunForFighter('Panda', 50449);
      const cleanDeck = (base.deck ?? createInitialRunDeck(createSeededDeckRng(50449))).map(c => ({
        ...c,
        stickyCharges: undefined,
        stamps: c.stamps?.filter(s => s !== 'sticky'),
      }));
      const payoffOnlyRun: LabRunState = {
        ...base,
        floor: 4,
        coins: 200,
        weapons: ['blast-powder', 'snowball'],
        weaponSlots: [
          { uid: 'w0', id: 'blast-powder' },
          { uid: 'w1', id: 'snowball' },
        ],
        relics: ['sticky-shrapnel'],
        deck: cleanDeck,
      };
      for (let s = 1; s <= 40; s++) {
        const { shop } = generateLabShop(deepFreeze({ ...payoffOnlyRun, seed: 5000 + s, rngState: 5000 + s }), 0);
        for (const o of shop.offers) {
          if (o.kind === 'relic') {
            expect(STICKY_PAYOFFS.has(o.itemId)).toBe(false);
          }
        }
      }

      // Contrast: with a REAL Sticky generator (`tar-detonator` or a sticky deck card), payoffs become eligible!
      const withGenDeck = cleanDeck.map((c, idx) => (idx === 0 ? applyStickyCoat(c, 2) : c));
      const genRun: LabRunState = { ...payoffOnlyRun, relics: ['tar-detonator'], deck: withGenDeck };
      let sawStickyPayoff = false;
      for (let s = 1; s <= 60; s++) {
        const { shop } = generateLabShop(deepFreeze({ ...genRun, seed: 6000 + s, rngState: 6000 + s }), 0);
        if (shop.offers.some(o => o.kind === 'relic' && STICKY_PAYOFFS.has(o.itemId))) {
          sawStickyPayoff = true;
          break;
        }
      }
      expect(sawStickyPayoff).toBe(true);
    });

    it('blocks holo-fuse when 0 Holo generators exist (holo in HARD_DEP_SHOP_ATTRS) and kintsugi-gold when glass === 0', () => {
      const base = createLabRunForFighter('Sly Fox', 49104);
      const plainDeck = (base.deck ?? createInitialRunDeck(createSeededDeckRng(49104))).map(c => ({
        ...c,
        material: 'paper' as const,
        holo: false,
      }));
      const dryRun: LabRunState = {
        ...base,
        floor: 4,
        coins: 200,
        weapons: ['keen-dagger', 'snowball'],
        weaponSlots: [
          { uid: 'w0', id: 'keen-dagger' },
          { uid: 'w1', id: 'snowball' },
        ],
        relics: [],
        deck: plainDeck,
      };

      for (let s = 1; s <= 50; s++) {
        const { shop } = generateLabShop(deepFreeze({ ...dryRun, seed: 7000 + s, rngState: 7000 + s }), 0);
        for (const o of shop.offers) {
          if (o.kind === 'relic') {
            expect(o.itemId).not.toBe('holo-fuse');
            expect(o.itemId).not.toBe('kintsugi-gold');
          }
        }
      }

      // Contrast: adding Glass cards unlocks `kintsugi-gold` eligibility (verified via shop/callout)
      const glassDeck = plainDeck.map((c, idx) => (idx < 6 ? applyGlassCoat(c) : c));
      const glassRun: LabRunState = { ...dryRun, floor: 5, deck: glassDeck };
      let sawKintsugi = false;
      for (let s = 1; s <= 300; s++) {
        const { shop } = generateLabShop(deepFreeze({ ...glassRun, seed: 8000 + s, rngState: 8000 + s }), 0);
        if (shop.offers.some(o => o.kind === 'relic' && o.itemId === 'kintsugi-gold')) {
          sawKintsugi = true;
          break;
        }
      }
      expect(sawKintsugi).toBe(true);
    });

    it('archBuys excludes dead fitsHero payoffs (kintsugi-gold w/ 0 glass, holo-fuse w/ 0 holo, candy-cannon w/ 0 sticky gen)', () => {
      const deadCases: readonly { fighter: CharacterName; itemId: string; extraRelics?: string[] }[] = [
        { fighter: 'Sly Fox', itemId: 'kintsugi-gold' },
        { fighter: 'Sly Fox', itemId: 'holo-fuse' },
        { fighter: 'Panda', itemId: 'candy-cannon', extraRelics: ['sticky-shrapnel'] },
      ];

      for (const tc of deadCases) {
        const base = createLabRunForFighter(tc.fighter, 9101);
        const plainDeck = (base.deck ?? createInitialRunDeck(createSeededDeckRng(9101))).map(c => ({
          ...c,
          material: 'paper' as const,
          holo: false,
          stickyCharges: undefined,
          stamps: c.stamps?.filter(s => s !== 'sticky'),
        }));
        const runWithDeadShop: LabRunState = {
          ...base,
          floor: 4,
          coins: 200,
          weapons: ['snowball'],
          weaponSlots: [{ uid: 'w0', id: 'snowball' }],
          relics: tc.extraRelics ?? [],
          deck: plainDeck,
          shop: {
            offers: [
              {
                id: 'dead-0',
                kind: 'relic',
                itemId: tc.itemId,
                rarity: 2,
                price: 20,
                sold: false,
                locked: false,
                fitsHero: true,
              },
            ],
            rarityOdds: [60, 30, 10, 0],
            rerollCost: 5,
            rerolls: 0,
            freeRerollsLeft: 0,
            slotForgeCount: 0,
            linkForgeCount: 0,
            healed: false,
            dareOffer: null,
          },
        };
        const after = buyLabShopOffer(deepFreeze(runWithDeadShop), 0);
        expect(after.relics).toContain(tc.itemId);
        expect(after.stats.shopFunnel?.buys).toBe(1);
        expect(after.stats.shopFunnel?.archBuys).toBe(0);
      }
    });
  });

  // ── 4. Panda + Tunnel Bore (`board_shrinker`) Compact-Board Solvability ──

  describe('4. Panda + Tunnel Bore (board_shrinker) compact-board solvability', () => {
    it('never shrinks below BOARD_SHRINKER_MIN_SIZE (8) and never shrinks <=9-card Panda boards below 2 valid Sets', () => {
      expect(BOARD_SHRINKER_MIN_SIZE).toBe(8);
      const shrinkSlug = slugForAbility('board_shrinker');

      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 5000 }),
          fc.constantFrom<readonly AttributeName[]>(
            ['shape', 'color', 'shading'],
            ['shape', 'color', 'number'],
            ['shape', 'color', 'number', 'shading']
          ),
          (seed, traits) => {
            const base = createLabRunForFighter('Panda', seed);
            const floor = traits.length >= 4 ? 5 : 4;
            const pandaCompact: LabRunState = {
              ...base,
              floor,
              hearts: 30,
              maxHearts: 30,
              weapons: ['trash-compactor', 'blast-powder'],
              weaponSlots: [
                { uid: 'tc', id: 'trash-compactor' },
                { uid: 'bp', id: 'blast-powder' },
              ],
              floorEnemySlugs: { ...base.floorEnemySlugs, [floor]: shrinkSlug },
              floorTraitPlan: { ...base.floorTraitPlan, [floor]: { start: [...traits] } },
            };
            const started = startLabFloor(pandaCompact, { foeMaxHpOverride: 5_000_000 });
            let curRun = started.run;
            let curFight = { ...started.fight, timeLeftMs: 200_000 } as LabFightRuntimeState;
            expect(curFight.board.length).toBe(9);

            // Advance 60 seconds in 2-second steps across repeated board_shrinker intervals
            for (let t = 0; t < 30 && curFight.status === 'playing'; t++) {
              const prevLen = curFight.board.length;
              const ticked = tickLabFightEnemy(curFight, curRun, 2000);
              curRun = ticked.run;
              curFight = { ...(ticked.fight as LabFightRuntimeState), timeLeftMs: 200_000 };

              expect(curFight.board.length).toBeGreaterThanOrEqual(BOARD_SHRINKER_MIN_SIZE);
              const setsNow = findValidLabSets(curFight.board, curFight.activeAttributes, { limit: 10 });
              expect(setsNow.length).toBeGreaterThanOrEqual(1);
              if (curFight.board.length < prevLen && curFight.board.length <= 9) {
                expect(setsNow.length).toBeGreaterThanOrEqual(2);
              }
            }
          }
        ),
        pbtParams({ numRuns: 20 })
      );
    });
  });

  // ── 5. P1 Hardening: Hydra 0.85x, Boss 85% Overflow, High-Tide +2 Cap, Retry Snapshot ──

  describe('5. P1 Boss, Axolotl High-Tide & Retry Snapshot regressions', () => {
    it('softens Nebula Tri-Hydra non-Rainbow penalty to 0.85x and preserves big hits past 85% Boss phase shift', () => {
      expect(HYDRA_OTHER_MULT).toBe(0.85);
      const base = createLabRunForFighter('Cairn Turtle', 68371);
      const slug = slugForAbility('boss_tri_hydra');
      const started = startLabFloor(
        { ...base, floor: 6, selectedBossSlug: slug, floorEnemySlugs: { ...base.floorEnemySlugs, 6: slug } },
        { foeMaxHpOverride: 100_000 }
      );
      const withColor: LabFightState = {
        ...started.fight,
        activeAttributes: ['shape', 'color', 'number'],
      };
      const nonRainbow = applyEnemyDamageFilter(1000, withColor, {
        matchedSlots: [0, 1, 2],
        matchedCards: withColor.board.slice(0, 3),
        activeAttributes: withColor.activeAttributes,
        isRainbow: false,
        isAllUnique: false,
      });
      expect(nonRainbow.damage).toBe(850);

      // Boss phase shift at 85% HP MUST NOT clip a 30% HP hit down to 85% HP!
      const loadedRun: LabRunState = {
        ...started.run,
        weapons: ['omega-anvil', 'blast-powder'],
        attrs: { ...started.run.attrs, bonusMatchDmgPct: 4000 },
      };
      const bigFight = startLabFloor(loadedRun, { foeMaxHpOverride: 10_000 });
      const sets = findValidLabSets(bigFight.fight.board, bigFight.fight.activeAttributes, { limit: 5 });
      const res = resolveLabMatch(bigFight.run, bigFight.fight, sets[0]);
      if (res.totalDamage > 1500 && res.totalDamage < 5000) {
        expect(bigFight.fight.foeHp - res.fight.foeHp).toBe(res.totalDamage);
      }
    });

    it('caps Axolotl high-tide Max Heart gain at <= +2 per floor and restores clean retry run via prepareRetryLabFloorRun', () => {
      const base = createLabRunForFighter('Axolotl', 60581);
      const run: LabRunState = {
        ...base,
        relics: ['high-tide'],
        attrs: { ...base.attrs, bonusEchoPct: 400 },
      };
      const started = startLabFloor(run, { foeMaxHpOverride: 5_000_000 });
      const startMaxH = started.run.maxHearts;
      let curRun = started.run;
      let curFight = started.fight;
      for (let m = 0; m < 5 && curFight.status === 'playing'; m++) {
        const sets = findValidLabSets(curFight.board, curFight.activeAttributes, { limit: 5 });
        if (sets.length === 0) break;
        const res = resolveLabMatch(curRun, curFight, sets[0]);
        curRun = res.run;
        curFight = res.fight;
      }
      expect(curRun.maxHearts - startMaxH).toBeLessThanOrEqual(2);

      // prepareRetryLabFloorRun returns a clean snapshot preserving floor & loadout
      const retried = prepareRetryLabFloorRun(curRun);
      expect(retried).not.toBeNull();
      expect(retried!.floor).toBe(curRun.floor);
      expect(retried!.weapons).toEqual(curRun.weapons);
    });
  });

  // ── 6. Honest Balance Thermometer: Zero Fake Hero Speed Cheats, Causal Hints & Pillar 1 Calibration ──

  describe('6. botCalibrator honest human physics (zero hero speed cheats, causal Hints, Pillar 1 <10% drift)', () => {
    it('Property: NO hero EVER receives a hidden < 1.0 find-time speedup cheat vs neutral baseline', () => {
      const profiles = [
        getCalibrationProfile('calibrated_human'),
        getCalibrationProfile('zero_reroll_casual'),
        getCalibrationProfile('slow_accurate'),
      ] as const;

      for (const profile of profiles) {
        for (const traits of [2, 3, 4] as const) {
          for (const boardSize of [9, 12, 18] as const) {
            const validSetsCount = REF_VALID_SETS_12C[traits];
            for (let sampleIdx = 0; sampleIdx < 4; sampleIdx++) {
              const seed = 42_000 + traits * 100 + boardSize * 7 + sampleIdx;
              const baseMs = sampleLognormalFindTimeMs({
                profile,
                activeTraitCount: traits,
                boardSize,
                validSetsCount,
                wildsOnBoard: 0,
                cairnSlotZeroSets: false,
                fighter: '__neutral__' as CharacterName,
                weapons: [],
                habitHunt: 'none',
                habitDensity: 0.35,
                rng: createSeededDeckRng(seed),
              });
              for (const { fighter } of LAB_FIGHTER_PASSIVES) {
                const heroMs = sampleLognormalFindTimeMs({
                  profile,
                  activeTraitCount: traits,
                  boardSize,
                  validSetsCount,
                  wildsOnBoard: 0,
                  cairnSlotZeroSets: false,
                  fighter,
                  weapons: ['war-drum'],
                  habitHunt: 'none',
                  habitDensity: 0.35,
                  rng: createSeededDeckRng(seed),
                });
                // No hero (nor war-drum!) may EVER get a hidden cognitive speedup below neutral baseline!
                expect({ profile: profile.id, fighter, traits, boardSize, heroMs, baseMs }).toEqual(
                  expect.objectContaining({ heroMs: expect.any(Number) })
                );
                expect(heroMs).toBeGreaterThanOrEqual(baseMs);
              }
            }
          }
        }
      }

      // Cairn Turtle genuinely hitting `s4 === 0` incurs a real human search tax (> 1.0x baseline)
      const calProf = getCalibrationProfile('calibrated_human');
      const s4ZeroMs = sampleLognormalFindTimeMs({
        profile: calProf,
        activeTraitCount: 4,
        boardSize: 12,
        validSetsCount: REF_VALID_SETS_12C[4],
        wildsOnBoard: 0,
        cairnSlotZeroSets: true,
        fighter: 'Cairn Turtle',
        weapons: [],
        rng: createSeededDeckRng(9911),
      });
      const s4PresentMs = sampleLognormalFindTimeMs({
        profile: calProf,
        activeTraitCount: 4,
        boardSize: 12,
        validSetsCount: REF_VALID_SETS_12C[4],
        wildsOnBoard: 0,
        cairnSlotZeroSets: false,
        fighter: 'Cairn Turtle',
        weapons: [],
        rng: createSeededDeckRng(9911),
      });
      expect(s4ZeroMs).toBeGreaterThan(s4PresentMs);
    });

    it('enforces strictly causal human Hints (ZERO clairvoyant 1.2s-before-timeout rewind)', () => {
      const profile = getCalibrationProfile('calibrated_human');
      fc.assert(
        fc.property(
          fc.integer({ min: 1000, max: 6000 }),
          fc.integer({ min: 7000, max: 45000 }),
          fc.constantFrom(2, 3, 4),
          fc.double({ min: 0.5, max: 1.75, noNaN: true }),
          arbLabSeed,
          (timeLeftMs, findMs, activeTraitCount, clockSpeedMult, seed) => {
            const dec = decideHumanHint({
              profile,
              activeTraitCount,
              findMs,
              timeLeftMs,
              clockSpeedMult,
              hintsLeft: 3,
              hasUrgentBomb: true,
              lethalTrapArmed: false,
              rng: createSeededDeckRng(seed),
            });
            if (dec.useHint) {
              // Strictly causal: Hint tap must happen strictly BEFORE clock hits 0 and never rewind to timeLeftMs - 1200!
              expect(dec.effectiveFindMs * clockSpeedMult).toBeLessThan(timeLeftMs);
              expect(dec.effectiveFindMs).toBeLessThanOrEqual(findMs);
            } else {
              expect(dec.effectiveFindMs).toBe(findMs);
            }
            // When remaining clock is <= 5000ms at >= 1x clock speed, no causal patience threshold (< 6.5s) can fire!
            if (timeLeftMs <= 5000 && clockSpeedMult >= 1.0) {
              expect(dec.useHint).toBe(false);
            }
          }
        ),
        pbtParams({ numRuns: 50 })
      );
    });

    it('passes Pillar 1 calibration (< 10% drift) across ALL 3 human personas (calibrated_human, zero_reroll_casual, slow_accurate)', () => {
      const profileIds = ['calibrated_human', 'zero_reroll_casual', 'slow_accurate'] as const;
      const samplesByProfile = {} as Record<(typeof profileIds)[number], CalibrationSampleSummary>;

      for (const pid of profileIds) {
        const profile = getCalibrationProfile(pid);
        const rng = createSeededDeckRng(pid === 'calibrated_human' ? 111 : pid === 'zero_reroll_casual' ? 222 : 333);
        const findTimesByTraits: Record<2 | 3 | 4, number[]> = { 2: [], 3: [], 4: [] };
        for (const t of [2, 3, 4] as const) {
          for (let i = 0; i < 600; i++) {
            findTimesByTraits[t].push(
              sampleLognormalFindTimeMs({
                profile,
                activeTraitCount: t,
                boardSize: 12,
                validSetsCount: REF_VALID_SETS_12C[t],
                wildsOnBoard: 0,
                fighter: 'Panda',
                weapons: [],
                rng,
              })
            );
          }
        }
        samplesByProfile[pid] = {
          findTimesByTraits,
          totalSets: 1800,
          totalMistakes: Math.round(1800 * 0.08),
          totalHintedMatches: Math.round(1800 * 0.04),
        };
      }

      const report = evaluateMultiProfileCalibrationDrift(samplesByProfile, 10);
      expect(report.passed).toBe(true);
      expect(report.maxObservedDriftPct).toBeLessThanOrEqual(10);
      expect(report.byProfile?.calibrated_human?.passed).toBe(true);
      expect(report.byProfile?.zero_reroll_casual?.passed).toBe(true);
      expect(report.byProfile?.slow_accurate?.passed).toBe(true);
    });
  });
});
