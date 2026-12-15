/**
 * Historical Combat, Rules, Weapons, Tricks, Enemies & Scoring Bug Property Tests
 * ==============================================================================
 * Turns uncovered historical combat-engine bug fixes mined from `git log origin/main`
 * into generalized, mutation-resistant `fast-check` properties.
 *
 * Every property cites the exact commit SHA(s) and historical defect class it guards.
 * See `docs/verification/historical-bugs-pbt-ledger.md` for the complete 1:1 audit trail.
 */
import * as fc from 'fast-check';
import type { Card, PlayerStats, Weapon } from '@/types';
import type { RoundStats } from '@/types/enemy';
import { computeClearScore } from '@/adventure/balance/gauntlet';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { BASE_RULES } from '@/adventure/data/rules';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { WEAPON_GROWTH, growthKey } from '@/adventure/data/weaponGrowth';
import { chooseSet } from '@/adventure/engine/bot';
import { BOTS } from '@/adventure/engine/botProfiles';
import { challengeCount, evaluateChallenge } from '@/adventure/engine/challenges';
import { buildDamageStory, buildDamageStoryFromReplay } from '@/adventure/engine/damageStory';
import { dimensionMultiplierFor } from '@/adventure/engine/dimensions';
import { setAdvancesChargingEvo } from '@/adventure/engine/evolutions';
import {
  MAX_BOARD,
  begin,
  ensureBoardHasSet,
  finish,
  igniteCardSlots,
  removeBoardSlots,
  shrinkBoard,
  simplify,
  type FightHooks,
} from '@/adventure/engine/fight';
import { advanceTricks } from '@/adventure/engine/gear';
import { setWouldGrow } from '@/adventure/engine/growth';
import {
  applyParryWindowBonus,
  applyUnparriedStrike,
  isInPerfectWindow,
  perfectWindowBounds,
} from '@/adventure/engine/parry';
import { endStorm, isCardWhiteHotEmber } from '@/adventure/engine/passives';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets, isAllUniqueMatch, isRainbowMatch } from '@/adventure/engine/sets';
import { shadeBoard, triggerShading } from '@/adventure/engine/surge';
import type { FightReplayData } from '@/adventure/history';
import { createNewSave } from '@/adventure/progress';
import { MAX_CHAIN_OCCURRENCES } from '@/adventure/rules/engine';
import type { FightLogEntry, LevelDef, RunState } from '@/adventure/types';
import { arePositionsConnected } from '@/utils/connectionUtils';
import { ENEMY_CREATORS } from '@/utils/enemies';
import { createIronShell } from '@/utils/enemies/tier1/ironShell';
import { createTrapWeaver } from '@/utils/enemies/tier1/trapWeaver';
import { createHuntingEagle } from '@/utils/enemies/tier2/huntingEagle';
import { createKrakensGrasp } from '@/utils/enemies/tier4/krakensGrasp';
import { createTheReaper } from '@/utils/enemies/tier4/theReaper';
import {
  BombEffect,
  CountdownEffect,
  ExtraCardRemovalOnMatchEffect,
  HintDisableEffect,
  composeEffects,
} from '@/utils/enemyEffects';
import { getActiveAttributesForRound } from '@/utils/gameConfig';
import { DEFAULT_EFFECT_CAPS, DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { createDeck, generateGameBoard } from '@/utils/gameUtils';
import { resolveMatch } from '@/utils/matchResolution';
import { getLaserCards, processWeaponEffects } from '@/utils/weaponEffects';
import {
  ALL_TIMED_LEVEL_IDS,
  ALL_UNTIMED_LEVEL_IDS,
  arbFighterName,
  arbSeed,
  deepFreeze,
  pbtParams,
} from './harness';
import {
  eventsOf,
  findSet,
  miss,
  plainRewards,
  playSet,
  relic,
  startFight,
  testLevel,
  testSave,
  tick,
  withWeapons,
} from '../testUtils/adventureFight';

const SHAPES: readonly Card['shape'][] = ['oval', 'diamond', 'squiggle'];
const COLORS: readonly Card['color'][] = ['red', 'green', 'purple'];
const NUMBERS: readonly Card['number'][] = [1, 2, 3];
const SHADINGS: readonly Card['shading'][] = ['solid', 'striped', 'open'];
const NOOP_HOOKS: FightHooks = { autoSet: () => false, burnPending: () => 0 };

const mkCard = (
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

const emptyRoundStats = (overrides: Partial<RoundStats> = {}): RoundStats => ({
  totalMatches: 0,
  currentStreak: 0,
  maxStreak: 0,
  invalidMatches: 0,
  matchTimes: [],
  timeRemaining: 30,
  cardsRemaining: 12,
  tripleCardsCleared: 0,
  faceDownCardsMatched: 0,
  bombsDefused: 0,
  countdownCardsMatched: 0,
  shapesMatched: new Set(),
  colorsMatched: new Set(),
  colorMatchCounts: new Map(),
  allDifferentMatches: 0,
  allSameColorMatches: 0,
  squiggleMatches: 0,
  hintsUsed: 0,
  hintsRemaining: 0,
  damageReceived: 0,
  weaponEffectsTriggered: new Set(),
  currentScore: 0,
  targetScore: 100,
  timeGainTriggersThisRound: 0,
  timeGainTriggerCapBonus: 0,
  consecutiveInvalidMatches: 0,
  prismaticPerfectionTriggered: false,
  tabulaRasaTriggered: false,
  ...overrides,
});

const traitMultiplier = (attrCount: number): number => dimensionMultiplierFor(attrCount);

describe('Historical Combat & Rules Bug Properties', () => {
  // ── BUG-ENG-01 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-01] autoSet preserves full-board geometry & connection indices across arbitrary layouts when d.replacing is non-empty', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }), // echoBlockOffset in [0, 1, 2] -> Echo starts at 3, 6, or 9
        fc.integer({ min: 0, max: 2 }), // which card of Echo Set is linked
        fc.constantFrom<Card['color']>('red', 'green', 'purple'),
        (blockShift, linkedOffset, color) => {
          const otherColor: Card['color'] = color === 'red' ? 'green' : 'red';
          const thirdColor: Card['color'] = color === 'purple' ? 'green' : 'purple';
          const echoStart = 3 + blockShift * 3; // 3, 6, or 9
          const linkedEchoSlot = echoStart + linkedOffset;
          // Pick a surviving partner slot outside [0,1,2] and outside [echoStart..echoStart+2]
          const partnerSlot = echoStart === 9 ? 4 : 11;

          const board: Card[] = Array.from({ length: 12 }, (_, idx) => {
            if (idx < 3) {
              return mkCard(`p${idx}`, 'oval', color, ((idx % 3) + 1) as Card['number']);
            }
            if (idx >= echoStart && idx < echoStart + 3) {
              return mkCard(`e${idx}`, 'squiggle', thirdColor, (((idx - echoStart) % 3) + 1) as Card['number']);
            }
            // Non-set filler: same color otherColor, only numbers 1 & 2, only oval/diamond
            const shape: Card['shape'] = idx % 2 === 0 ? 'oval' : 'diamond';
            const num: Card['number'] = idx % 3 === 0 ? 1 : 2;
            return mkCard(`f${idx}`, shape, otherColor, num);
          });

          // Verify disjoint Echo Set is the only valid Set among non-primary slots
          const remainingSets = allSets(board.slice(3), ['shape', 'color', 'number']);
          if (remainingSets.length !== 1) return;

          let s = withWeapons(
            startFight({
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }], undefined, 'echo-trigger')
          );
          const partnerId = board[partnerSlot].id;
          const unlinkedIds = board
            .filter((_, idx) => idx >= 3 && (idx < echoStart || idx >= echoStart + 3) && idx !== partnerSlot)
            .map(c => c.id);

          s = {
            ...s,
            board,
            connections: [{ id: 'conn-echo', positionA: linkedEchoSlot, positionB: partnerSlot, createdAt: 0 }],
          };

          const after = runReducer(s, {
            type: 'MATCH',
            cards: [board[0], board[1], board[2]],
            rewards: plainRewards([board[0], board[1], board[2]]),
          });

          // Exact linked partner breaks, and NO unrelated surviving filler card is shifted-deleted
          expect(after.board.some(c => c.id === partnerId)).toBe(false);
          for (const uid of unlinkedIds) {
            expect(after.board.some(c => c.id === uid)).toBe(true);
          }
          expect(after.fightMetrics.linksDestroyed).toBe(1);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── BUG-ENG-02 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-02] fightScaling.snowballStepBonus is applied strictly once per Snowball stack across arbitrary stacks, steps & trait counts', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 15 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 8 }),
        fc.constantFrom<2 | 3 | 4>(2, 3, 4),
        (stacks, baseStep, bonusStep, traitCount) => {
          const attrs = (['shape', 'color', 'number', 'shading'] as const).slice(0, traitCount);
          let s = withWeapons(
            startFight({
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({
                rules: { attributes: [...attrs] },
                foes: [{ name: 'Dummy', hp: 10_000_000 }],
              }),
              features: ['hearts', 'gear'],
            }),
            relic([], { snowballStep: baseStep, snowballMax: 30 }, 'snowball')
          );
          s = {
            ...s,
            gear: { ...s.gear, snowball: stacks },
            fightScaling: { ...(s.fightScaling ?? {}), snowballStepBonus: bonusStep },
          };
          const hpBefore = s.foeHp;
          const after = playSet(s);
          const expectedBase = 6 + stacks * (baseStep + bonusStep);
          const expectedDmg = expectedBase * traitMultiplier(traitCount);
          expect(hpBefore - after.foeHp).toBe(expectedDmg);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-ENG-03 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-03] Echo Stone damped-entropy pity bag advances procAccum.echo on misses and guarantees Echo within bounded dry streak', () => {
    const echoWeapon = getArmoryWeapon('echo-stone')!;
    expect(echoWeapon).toBeDefined();
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 0, max: 40 }), (seed, initialAccum) => {
        let s = createRun(
          testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
          testSave({ selectedFighter: 'Axolotl', armory: ['echo-stone'], charms: ['echo-stone'] }),
          { seed, features: new Set(['hearts', 'gear']) }
        );
        s = { ...s, procAccum: { ...(s.procAccum ?? {}), echo: initialAccum } };
        const set1 = findSet(s)!;
        const m1 = runReducer(s, { type: 'MATCH', cards: set1, resolveWeapons: true });
        if (m1.fightMetrics.echoes === 0) {
          expect(m1.procAccum?.echo).toBeGreaterThan(initialAccum);
        }
        let cur = runReducer(m1, { type: 'REPLACE', ids: m1.replacing });
        let totalEchoes = m1.fightMetrics.echoes;
        for (let i = 1; i < 16 && totalEchoes === 0 && cur.status === 'playing'; i++) {
          const set = findSet(cur);
          if (!set) break;
          const m = runReducer(cur, { type: 'MATCH', cards: set, resolveWeapons: true });
          totalEchoes = m.fightMetrics.echoes;
          cur = runReducer(m, { type: 'REPLACE', ids: m.replacing });
        }
        expect(totalEchoes).toBeGreaterThanOrEqual(1);
      }),
      pbtParams({ numRuns: 25 })
    );
  });

  // ── BUG-ENG-04 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-04] Holo Refraction triggers perpendicular cross laser even when the laser-hit Holo card is the ONLY Holo on board', () => {
    const evo = getWeaponEvolution('prismatic-ray:prism-refraction')!;
    fc.assert(
      fc.property(arbSeed, (seed) => {
        let s = createRun(
          testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
          testSave({
            selectedFighter: 'Axolotl',
            armory: ['prismatic-ray'],
            charms: ['prismatic-ray'],
            unlockedWeaponEvolutions: [evo.id],
            equippedEvolutions: { 'prismatic-ray': evo.id },
          }),
          { seed, features: new Set(['hearts', 'gear', 'evolutions']) }
        );
        s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });
        s = withWeapons(
          { ...s, board: s.board.map(c => ({ ...c, holo: false })) },
          relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'laser', area: { shape: 'matched_row' } }] }], undefined, 'force-row-laser')
        );
        const set = findSet(s)!;
        const setIds = new Set(set.map(c => c.id));
        const matchedSlot0 = s.board.findIndex(c => c.id === set[0].id);
        const targetRow = Math.floor(matchedSlot0 / 3);
        const holoSlot = [targetRow * 3, targetRow * 3 + 1, targetRow * 3 + 2].find(
          idx => idx < s.board.length && !setIds.has(s.board[idx].id)
        );
        if (holoSlot === undefined) return; // all 3 matched cards sit in the exact same row

        const primed: RunState = {
          ...s,
          board: s.board.map((c, i) => (i === holoSlot ? { ...c, holo: true, health: undefined } : { ...c, holo: false })),
        };
        const after = playSet(primed, set);
        expect(after.fightMetrics.lasers).toBeGreaterThanOrEqual(2);
        expect(after.fightScaling?.blastMult ?? 1).toBeGreaterThanOrEqual(1.19);
        expect(eventsOf(after, 'holo_drained').length).toBeGreaterThanOrEqual(1);
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── BUG-ENG-06 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-06] tickGear never bites hearts or spreads curse on Thorn Bush / Cursed Idol cards already in d.replacing', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 50, max: 400 }),
        fc.integer({ min: 500, max: 5000 }),
        (seed, expiryOffsetMs, tickMs) => {
          let s = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ rules: { hearts: 5, timer: 120 }, foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([], { thornChance: 50, thornDamage: 10, curseChance: 50 }, 'thorn-curse')
          );
          const set = findSet(s)!;
          s = {
            ...s,
            board: s.board.map(c =>
              c.id === set[0].id
                ? { ...c, thornAt: s.elapsedMs + expiryOffsetMs }
                : c.id === set[1].id
                  ? { ...c, cursedUntil: s.elapsedMs + expiryOffsetMs }
                  : c
            ),
          };
          const matched = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
          const heartsBefore = matched.hearts!;
          const ticked = tick(matched, tickMs);
          expect(ticked.hearts).toBe(heartsBefore);
          expect(eventsOf(ticked, 'rule').some(e => e.text === 'Thorns bite')).toBe(false);
          expect(eventsOf(ticked, 'rule').some(e => e.text?.includes('curse'))).toBe(false);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-ENG-07 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-07] matching 2 or 3 Greedy Chests in one Set pays out EVERY chest damage and coins', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 2, max: 3 }),
        fc.integer({ min: 10, max: 50 }),
        fc.integer({ min: 10, max: 50 }),
        fc.integer({ min: 10, max: 50 }),
        (seed, chestCount, v0, v1, v2) => {
          let s = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
              features: ['hearts', 'gear', 'coins'],
            }),
            relic([], { chestStart: 10, chestGrowth: 5 }, 'greedy-chest')
          );
          const set = findSet(s)!;
          const values = [v0, v1, v2].slice(0, chestCount);
          const chestSum = values.reduce((a, b) => a + b, 0);
          s = {
            ...s,
            board: s.board.map(c => {
              const idx = set.findIndex(sc => sc.id === c.id);
              return idx >= 0 && idx < chestCount ? { ...c, chest: values[idx] } : c;
            }),
          };
          const hpBefore = s.foeHp;
          const coinsBefore = s.coins;
          const after = playSet(s, set);
          expect(hpBefore - after.foeHp).toBe((6 + chestSum) * 6);
          // Every chest pays at least 2 coins plus base 3 coins for the Set
          expect(after.coins - coinsBefore).toBeGreaterThanOrEqual(3 + chestCount * 2);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-ENG-08 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-08] advanceTricks honors iceDamageBonus, releases all bankedEchoes on thaw, and applies compact chest growth on <12 boards', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<6 | 9>(6, 9),
        fc.integer({ min: 5, max: 30 }),
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 6, max: 20 }),
        (boardSize, frozenDamage, iceDamageBonus, bankedEchoes, compactGrowth) => {
          let s = withWeapons(
            startFight({
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ rules: { boardSize }, foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic(
              [],
              {
                frozenDamage,
                suppressEchoesWhileFrozen: { maxBank: 3 },
                chestStart: 10,
                chestGrowth: 2,
                chestCompactMode: { growthPerSet: compactGrowth, biteThreshold: 999, biteHearts: 1 },
              },
              'ice-chest'
            )
          );
          let autoSetsCalled = 0;
          s = {
            ...s,
            bankedEchoes,
            fightScaling: { ...(s.fightScaling ?? {}), iceDamageBonus },
            board: s.board.map((c, i) =>
              i === 0 ? { ...c, frozen: 1, locked: true, bonusPoints: 0 } : i === 1 ? { ...c, chest: 10 } : c
            ),
          };
          const d = begin(s, {
            autoSet: () => {
              autoSetsCalled += 1;
              return true;
            },
            burnPending: () => 0,
          });
          advanceTricks(d, 3000);
          const next = finish(d, s);
          expect(next.board[0].thawed).toBe(true);
          expect(next.board[0].bonusPoints).toBe(frozenDamage + iceDamageBonus);
          expect(autoSetsCalled).toBe(bankedEchoes);
          expect(next.bankedEchoes).toBe(0);
          expect(next.board[1].chest).toBe(10 + compactGrowth);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-ENG-09 & BUG-ENG-10 (485b042f) ────────────────────────────────────
  it('[485b042f BUG-ENG-09/10] calm-Surge shading override preserves valid non-solid shading; endStorm & NEXT_WAVE cleanly prune dynamic attributes & Double Clarity .also', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<Card['shading']>('solid', 'striped', 'open'),
        fc.constantFrom<Card['shading']>('solid', 'striped', 'open'),
        (seed, sh1, sh2) => {
          // Part A: calm Surge + triggerShading -> ensureBoardHasSet respects non-solid shading
          const s = startFight({
            seed,
            save: { selectedFighter: 'Axolotl' },
            level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], shadingSurge: true, boardSize: 6 }, foes: [{ name: 'Dummy', hp: 500 }] }),
            features: ['hearts', 'gear'],
          });
          const d = begin(s, NOOP_HOOKS);
          triggerShading(d, 10000);
          expect(d.attributes).toContain('shading');
          const expectedThirdShading: Card['shading'] =
            sh1 === sh2 ? sh1 : SHADINGS.find(x => x !== sh1 && x !== sh2)!;
          const candidate: Card[] = [
            mkCard('x0', 'oval', 'red', 1, { shading: 'solid' }),
            mkCard('x1', 'oval', 'red', 1, { shading: sh1 }),
            mkCard('x2', 'oval', 'red', 2, { shading: sh2 }),
          ];
          ensureBoardHasSet(d, candidate, [0]);
          expect(allSets(candidate, d.attributes).length).toBeGreaterThanOrEqual(1);
          expect(candidate[0].shading).toBe(expectedThirdShading);

          // Part B: 2-trait Storm + Double Clarity .also -> endStorm resets number=1, shading='solid', prunes .also
          const capy = startFight({
            seed,
            save: { selectedFighter: 'Chill Capybara' },
            level: testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }),
            features: ['hearts', 'gear'],
          });
          const dStorm = begin(capy, NOOP_HOOKS);
          dStorm.attributes = ['shape', 'color', 'number', 'shading'];
          dStorm.passive.stormTier = 2;
          dStorm.passive.stormAddedAttrs = ['number', 'shading'];
          dStorm.board = dStorm.board.map((c, i) => ({
            ...c,
            number: ((i % 3) + 1) as Card['number'],
            shading: SHADINGS[i % 3],
          }));
          dStorm.simplified = {
            attribute: 'shape',
            value: 'oval',
            remainingMs: 5000,
            also: { attribute: 'number', value: 2 },
          };
          endStorm(dStorm, { backlash: false, silent: true });
          const afterStorm = finish(dStorm, capy);
          expect(afterStorm.attributes).toEqual(['shape', 'color']);
          expect(afterStorm.board.every(c => c.number === 1 && c.shading === 'solid')).toBe(true);
          expect(afterStorm.simplified?.attribute).toBe('shape');
          expect(afterStorm.simplified?.also).toBeUndefined();

          // Part C: shadeBoard with Storm-added background still yields a valid 4-trait Set
          const dShade = begin(capy, NOOP_HOOKS);
          dShade.attributes = ['shape', 'color', 'background', 'shading'];
          dShade.board = [
            mkCard('a0', 'oval', 'red', 1, { background: 'white' }),
            mkCard('a1', 'diamond', 'green', 1, { background: 'beige' }),
            mkCard('a2', 'squiggle', 'purple', 1, { background: 'charcoal' }),
            mkCard('a3', 'oval', 'green', 1, { background: 'white' }),
            mkCard('a4', 'diamond', 'purple', 1, { background: 'white' }),
            mkCard('a5', 'squiggle', 'red', 1, { background: 'white' }),
          ];
          shadeBoard(dShade);
          expect(findSet(finish(dShade, capy))).toBeDefined();
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── BUG-ENG-12 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-12] removeBoardSlots & shrinkBoard remap surviving connections to exact card IDs, clamp tarRow, and clear off-board snares', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<9 | 12 | 15>(9, 12, 15),
        fc.uniqueArray(fc.integer({ min: 0, max: 8 }), { minLength: 1, maxLength: 4 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 8 }), fc.integer({ min: 0, max: 8 })), { minLength: 1, maxLength: 6 }),
        (seed, boardSize, removedRaw, rawLinks) => {
          const removeSet = new Set(removedRaw.filter(i => i < boardSize));
          if (boardSize - removeSet.size < 4) return;
          let s = startFight({
            seed,
            save: { selectedFighter: 'Axolotl' },
            level: testLevel({ rules: { boardSize }, foes: [{ name: 'Dummy', hp: 500 }] }),
            features: ['hearts', 'gear'],
          });
          const links = rawLinks
            .filter(([a, b]) => a !== b && a < s.board.length && b < s.board.length)
            .map(([a, b], idx) => ({
              id: `link-${idx}`,
              positionA: a,
              positionB: b,
              createdAt: 0,
              idA: s.board[a].id,
              idB: s.board[b].id,
            }));
          s = {
            ...s,
            connections: links.map(({ id, positionA, positionB, createdAt }) => ({ id, positionA, positionB, createdAt })),
            gear: { ...s.gear, tarRow: Math.ceil(s.board.length / 3) - 1 },
          };

          const d = begin(s, NOOP_HOOKS);
          removeBoardSlots(d, d.board.map((_, i) => !removeSet.has(i)));
          const next = finish(d, s);

          const expectedSurviving = links.filter(l => !removeSet.has(l.positionA) && !removeSet.has(l.positionB));
          expect(next.connections).toHaveLength(expectedSurviving.length);
          for (const exp of expectedSurviving) {
            const actual = next.connections.find(c => c.id === exp.id);
            expect(actual).toBeDefined();
            expect(next.board[actual!.positionA]?.id).toBe(exp.idA);
            expect(next.board[actual!.positionB]?.id).toBe(exp.idB);
          }

          // Shrink down to 6 cards and verify tarRow & bottom-row downward snare cleanup
          if (next.board.length > 6) {
            const withSnare: RunState = {
              ...next,
              board: next.board.map((c, i) => (i === 5 ? { ...c, snare: 'down' as const } : c)),
            };
            const d2 = begin(withSnare, NOOP_HOOKS);
            shrinkBoard(d2, next.board.length - 6);
            const shrunk = finish(d2, withSnare);
            expect(shrunk.board.length).toBe(6);
            expect(shrunk.gear.tarRow).toBeLessThan(Math.ceil(shrunk.board.length / 3));
            expect(shrunk.board[5].snare).toBeUndefined();
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-ENG-13 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-13] MATCH with contraband=true is ALWAYS rejected when fighter lacks counterfeit_stamp or stampReady is false', () => {
    fc.assert(
      fc.property(arbFighterName, arbSeed, (fighter, seed) => {
        const s = startFight({
          seed,
          save: { selectedFighter: fighter },
          level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
          features: ['hearts', 'gear'],
        });
        const state =
          fighter === 'Bandit Raccoon' ? { ...s, passive: { ...s.passive, stampReady: false } } : s;
        const picked = state.board.slice(0, 3);
        const next = runReducer(state, { type: 'MATCH', cards: picked, contraband: true });
        expect(next).toBe(state);
        expect(next.foeHp).toBe(500);
      }),
      pbtParams({ numRuns: 45 })
    );
  });

  // ── BUG-ENG-14 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-14] direct linked collateral cards are ALWAYS counted in maxCardsDestroyedInSet', () => {
    fc.assert(
      fc.property(arbSeed, fc.integer({ min: 1, max: 6 }), (seed, linkCount) => {
        let s = createRun(
          testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
          testSave({ selectedFighter: 'Orange Tabby' }),
          { seed, features: new Set(['hearts', 'gear']) }
        );
        const set = findSet(s)!;
        const slot0 = s.board.findIndex(c => c.id === set[0].id);
        const setIds = new Set(set.map(c => c.id));
        const partners = s.board
          .map((c, i) => (!setIds.has(c.id) ? i : -1))
          .filter(i => i >= 0)
          .slice(0, linkCount);
        s = {
          ...s,
          connections: partners.map((p, idx) => ({ id: `l-${idx}`, positionA: slot0, positionB: p, createdAt: 0 })),
        };
        const after = runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true });
        expect(after.fightMetrics.maxCardsDestroyedInSet).toBeGreaterThanOrEqual(partners.length);
      }),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-ENG-15 & BUG-ENG-16 (485b042f) ────────────────────────────────────
  it('[485b042f BUG-ENG-15/16] blocked heal/fire suppresses cascade listeners; evoCounterKey scales damage linearly & thenEffects stamps callouts', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 0, max: 12 }),
        fc.integer({ min: 2, max: 30 }),
        (seed, perCounterDmg, counterVal, thenDmg) => {
          // Blocked heal & fire never fire weapon listeners
          const blockedRun = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic(
              [
                { trigger: { on: 'set' }, effects: [{ do: 'heal', amount: 1 }, { do: 'ignite', count: 1 }] },
                { trigger: { on: 'weapon', kind: 'heal' }, effects: [{ do: 'damage', amount: 17 }] },
                { trigger: { on: 'weapon', kind: 'fire' }, effects: [{ do: 'damage', amount: 19 }] },
              ],
              { blockHealing: true, suppressFire: true },
              'blocked-test'
            )
          );
          const afterBlocked = playSet(blockedRun);
          expect(blockedRun.foeHp - afterBlocked.foeHp).toBe(6 * 6);

          // evoCounterKey linear scaling
          let counterRun = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: perCounterDmg, evoCounterKey: 'supernova123' }] }])
          );
          counterRun = { ...counterRun, evoCounters: { supernova123: counterVal } };
          const afterCounter = playSet(counterRun);
          expect(counterRun.foeHp - afterCounter.foeHp).toBe((6 + perCounterDmg * counterVal) * 6);

          // thenEffects foldedBase callout stamping
          let slamRun = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 5_000_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([
              {
                trigger: { on: 'set' },
                effects: [{ do: 'forfeitShield', amount: 1, thenEffects: [{ do: 'damage', amount: thenDmg }] }],
                callout: 'Shield Slam!',
              },
            ])
          );
          slamRun = { ...slamRun, shields: 2 };
          const afterSlam = playSet(slamRun);
          expect(eventsOf(afterSlam, 'rule').find(e => e.text === 'Shield Slam!')?.amount).toBe(thenDmg);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-ENG-17 (485b042f, 8f85e81a) ───────────────────────────────────────
  it('[485b042f/8f85e81a BUG-ENG-17] mid-windup parry widening stays inside [0.16, 0.92], glancing strike never kills from >=2 hearts, and direct windup->calm counter counts perfectParries', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.25, max: 0.7, noNaN: true }),
        fc.double({ min: 0.08, max: 0.2, noNaN: true }),
        fc.integer({ min: 15, max: 150 }),
        fc.integer({ min: 2, max: 8 }),
        fc.integer({ min: 2, max: 10 }),
        (startPct, halfWidth, bonusPct, startHearts, glancingPenalty) => {
          const endPct = Math.min(0.9, startPct + halfWidth);
          const s = startFight({
            save: { selectedFighter: 'Axolotl' },
            level: testLevel({
              rules: { hearts: startHearts },
              foes: [
                {
                  name: 'Parry Foe',
                  hp: 500,
                  parry: {
                    attackName: 'Swipe',
                    icon: 'lorc/sword-clash',
                    counter: { kind: 'any' },
                    cooldownMs: 5000,
                    windupMs: 10000,
                    perfectWindowMs: Math.round((endPct - startPct) * 10000),
                    penalty: 'glancing',
                    penaltyAmount: glancingPenalty,
                  },
                },
              ],
            }),
            features: ['hearts', 'gear'],
          });
          const d = begin(s, NOOP_HOOKS);
          d.parry = {
            ...d.parry!,
            phase: 'windup',
            msLeft: 5000,
            durationMs: 10000,
            effectivePerfectWindowMs: Math.round((endPct - startPct) * 10000),
            perfectStartPct: startPct,
            perfectEndPct: endPct,
          };
          const before = perfectWindowBounds(d.parry);
          applyParryWindowBonus(d, bonusPct);
          const after = perfectWindowBounds(d.parry!);
          expect(after.startPct).toBeGreaterThanOrEqual(0.16 - 1e-9);
          expect(after.endPct).toBeLessThanOrEqual(0.92 + 1e-9);
          expect(after.endPct - after.startPct).toBeGreaterThanOrEqual(before.endPct - before.startPct - 1e-9);
          // Midpoint of widened window is always a valid Perfect Parry
          const midPct = (after.startPct + after.endPct) / 2;
          expect(isInPerfectWindow({ ...d.parry!, msLeft: (1 - midPct) * 10000 })).toBe(true);

          // Glancing unparried strike can NEVER kill when player has >= 2 hearts
          applyUnparriedStrike(d, {
            attackName: 'Glance',
            icon: 'lorc/sword-clash',
            counter: { kind: 'any' },
            cooldownMs: 5000,
            windupMs: 10000,
            perfectWindowMs: 2000,
            penalty: 'glancing',
            penaltyAmount: glancingPenalty,
          });
          expect(d.hearts).toBeGreaterThanOrEqual(1);
          expect(d.status).toBe('playing');

          // Perfect Parry transitioning directly windup -> calm increments perfectParries
          const parryReady: RunState = {
            ...s,
            parry: {
              ...s.parry!,
              phase: 'windup',
              msLeft: Math.round((1 - midPct) * 10000),
              durationMs: 10000,
              perfectStartPct: after.startPct,
              perfectEndPct: after.endPct,
            },
          };
          const parried = playSet(parryReady);
          expect(parried.perfectParriesLanded).toBe(1);
          expect(parried.parry?.perfectParries).toBe(1);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-ENG-18 & BUG-ENG-28 (485b042f, 8f85e81a) ──────────────────────────
  it('[485b042f/8f85e81a BUG-ENG-18/28] Wild cards satisfy allCircle, rainbow, lastSetColor & setWouldGrow regardless of Wild slot or decoy traits', () => {
    const circleWid = Object.entries(WEAPON_GROWTH).find(([, tracks]) =>
      tracks.some(t => t.watch.on === 'set' && t.watch.test === 'allCircle')
    )?.[0];
    const rainbowWid = Object.entries(WEAPON_GROWTH).find(([, tracks]) =>
      tracks.some(t => t.watch.on === 'set' && t.watch.test === 'rainbow')
    )?.[0];
    expect(circleWid).toBeDefined();
    expect(rainbowWid).toBeDefined();

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }),
        fc.constantFrom<Card['color']>('red', 'green', 'purple'),
        fc.constantFrom<Card['shape']>('oval', 'diamond', 'squiggle'),
        fc.constantFrom<Card['color']>('red', 'green', 'purple'),
        (wildPos, realColor, decoyShape, decoyColor) => {
          const otherColor = COLORS.find(c => c !== realColor)!;
          // 2 ovals of realColor + 1 Wild with arbitrary decoy shape/color
          const circleCards: Card[] = [
            mkCard('c0', 'oval', realColor, 1),
            mkCard('c1', 'oval', realColor, 2),
          ];
          circleCards.splice(wildPos, 0, mkCard('cw', decoyShape, decoyColor, 3, { isWild: true }));
          const circleTrio = circleCards as [Card, Card, Card];

          let sCircle = createRun(
            testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
            testSave({ selectedFighter: 'Axolotl', armory: [circleWid!], charms: [circleWid!] }),
            { seed: 1, features: new Set(['hearts', 'gear']) }
          );
          sCircle = { ...sCircle, board: [...circleTrio, ...sCircle.board.slice(3)] };
          expect(setWouldGrow(sCircle, circleTrio, sCircle.attributes)).toBe(true);
          const afterCircle = playSet(sCircle, circleTrio);
          const cIdx = WEAPON_GROWTH[circleWid!].findIndex(t => t.watch.on === 'set' && t.watch.test === 'allCircle');
          const cTr = afterCircle.growth[growthKey(circleWid!, cIdx)];
          expect((cTr?.progress ?? 0) + (cTr?.stacks ?? 0)).toBeGreaterThan(0);
          expect(afterCircle.growthMemo.lastSetColor).toBe(realColor);

          // 2 distinct colors + 1 Wild with arbitrary decoy color -> Rainbow!
          const diffCards: Card[] = [
            mkCard('r0', 'oval', realColor, 1),
            mkCard('r1', 'oval', otherColor, 2),
          ];
          diffCards.splice(wildPos, 0, mkCard('rw', decoyShape, decoyColor, 3, { isWild: true }));
          const diffTrio = diffCards as [Card, Card, Card];

          let sRainbow = createRun(
            testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
            testSave({ selectedFighter: 'Axolotl', armory: [rainbowWid!], charms: [rainbowWid!] }),
            { seed: 2, features: new Set(['hearts', 'gear', 'rainbow']) }
          );
          sRainbow = { ...sRainbow, board: [...diffTrio, ...sRainbow.board.slice(3)] };
          expect(setWouldGrow(sRainbow, diffTrio, sRainbow.attributes)).toBe(true);
          const afterRainbow = playSet(sRainbow, diffTrio);
          const rIdx = WEAPON_GROWTH[rainbowWid!].findIndex(t => t.watch.on === 'set' && t.watch.test === 'rainbow');
          const rTr = afterRainbow.growth[growthKey(rainbowWid!, rIdx)];
          expect((rTr?.progress ?? 0) + (rTr?.stacks ?? 0)).toBeGreaterThan(0);
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  // ── BUG-ENG-19 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-19] ricochetCompactRebounce never clamps down ricochetCircleBonus on >=12-card boards', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.constantFrom<12 | 15>(12, 15),
        fc.integer({ min: 0, max: 40 }),
        (seed, boardSize, compactMaxPct) => {
          let s = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ rules: { boardSize }, foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic(
              [{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'ricochet', count: 1 }] }],
              {
                ricochetCircleBonus: { pct: 100, maxPct: 100, refillCircle: false },
                ricochetCompactRebounce: { pctPerMissingSlot: 10, maxPct: compactMaxPct, shrinkPerHit: 0 },
              },
              'ricochet-both'
            )
          );
          s = { ...s, board: s.board.map(c => ({ ...c, shape: 'oval' as const })) };
          const set = findSet(s)!;
          const after = playSet(s, set);
          expect(after.fightMetrics.ricochets).toBe(5);
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });

  // ── BUG-ENG-20 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-20] igniteCardSlots & quenchFires never leave stale burnMults on re-ignited cards', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.double({ min: 1.5, max: 8, noNaN: true }),
        fc.integer({ min: 0, max: 11 }),
        (seed, staleMult, slotIdx) => {
          const s = startFight({
            seed,
            save: { selectedFighter: 'Axolotl' },
            level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
            features: ['hearts', 'gear'],
          });
          const targetId = s.board[slotIdx].id;
          const stale: RunState = { ...s, burnMults: { [targetId]: staleMult } };
          const d = begin(stale, NOOP_HOOKS);
          igniteCardSlots(d, [slotIdx], 1);
          expect(d.burnMults?.[targetId]).toBeUndefined();
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-ENG-22 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-22] Gauntlet computeClearScore divides by total multi-wave encounter HP across ALL multi-wave campaign levels', () => {
    const multiWaveLevels = LEVELS.filter(l => l.foes.length >= 2);
    expect(multiWaveLevels.length).toBeGreaterThan(0);

    fc.assert(
      fc.property(
        fc.constantFrom(...multiWaveLevels),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        (lvl, wave2Frac) => {
          const totalHp = lvl.foes.reduce((sum, f) => sum + f.hp, 0);
          const wave1Hp = lvl.foes[0].hp;
          const wave2Dmg = Math.max(1, Math.floor(lvl.foes[1].hp * wave2Frac));
          const totalDamage = wave1Hp + wave2Dmg;
          const baseRun = startFight({ level: lvl });
          const lostWave2: RunState = {
            ...baseRun,
            status: 'lost',
            endReason: 'hearts',
            wave: 1,
            foeMaxHp: lvl.foes[1].hp,
            foeHp: Math.max(1, lvl.foes[1].hp - wave2Dmg),
            totalDamage,
          };
          const metrics = computeClearScore(lostWave2, lvl);
          expect(metrics.damageRatio).toBeCloseTo(totalDamage / totalHp, 4);
          expect(metrics.damageRatio).toBeLessThan(1);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-ENG-23 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-23] isCardWhiteHotEmber is strictly pure and never mutates deep-frozen RunState objects', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 0, max: 60_000 }),
        fc.integer({ min: -5000, max: 20_000 }),
        (fighter, elapsedMs, offsetMs) => {
          const s = { ...startFight({ save: { selectedFighter: fighter } }), elapsedMs };
          const frozen = deepFreeze(s);
          const emberCard = mkCard('e1', 'oval', 'red', 1, { emberUntil: elapsedMs + offsetMs });
          expect(() => isCardWhiteHotEmber(emberCard, frozen)).not.toThrow();
          expect(typeof isCardWhiteHotEmber(emberCard, frozen)).toBe('boolean');
          expect('_mods' in frozen).toBe(false);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  // ── BUG-ENG-24 (485b042f) & 8f85e81a legacy BattleRecord safety ───────────
  it('[485b042f/8f85e81a BUG-ENG-24] damageStory never counts non-damage fire ignitions as damage and handles legacy BattleRecords missing collateral/setDamage', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 5, max: 500 }),
        fc.integer({ min: 6, max: 200 }),
        (ignitedCount, blastDmg, setDmg) => {
          const s = startFight({ save: { selectedFighter: 'Axolotl' } });
          const total = setDmg + blastDmg;
          const log: FightLogEntry[] = [
            {
              t: 2000,
              kind: 'set',
              wave: 0,
              damage: total,
              setDamage: setDmg,
              coins: 3,
              heartsDelta: 0,
              foeHp: Math.max(0, 10_000 - total),
              foeMaxHp: 10_000,
              hearts: 5,
              set: {
                cards: setDmg,
                baseCards: setDmg,
                cardBonus: 0,
                collateral: {},
                flatBonus: 0,
                multiplier: 1,
                rainbow: false,
                extra: 0,
                hit: setDmg,
                diffTraits: 1,
                sinceLastMs: 2000,
                combo: 1,
              },
              lines: [
                { type: 'fire', amount: ignitedCount, sourceRef: 'weapon:flint-spark' },
                { type: 'blast', amount: blastDmg, sourceRef: 'weapon:blast-powder' },
              ],
            },
          ];
          const story = buildDamageStory({ ...s, log, totalDamage: total });
          const blastSrc = story.sources.find(src => src.id === 'weapon:blast-powder');
          const flintSrc = story.sources.find(src => src.id === 'weapon:flint-spark');
          expect(blastSrc?.totalDamage).toBe(blastDmg);
          expect(flintSrc).toBeUndefined();

          // Legacy BattleRecord missing e.set.collateral and e.setDamage never throws or emits NaN
          const legacyEntry = {
            t: 1500,
            kind: 'set' as const,
            wave: 0,
            damage: setDmg,
            coins: 3,
            heartsDelta: 0,
            foeHp: Math.max(0, 10_000 - setDmg),
            foeMaxHp: 10_000,
            hearts: 5,
            set: {
              cards: setDmg,
              flatBonus: 0,
              multiplier: 1,
              rainbow: false,
              extra: 0,
              hit: setDmg,
              diffTraits: 1,
              sinceLastMs: 1500,
              combo: 1,
            },
            lines: [],
          } as unknown as FightLogEntry;
          const legacyReplay: FightReplayData = {
            levelId: '1-1',
            levelName: 'Legacy',
            foeName: 'Dummy',
            fighter: 'Axolotl',
            status: 'won',
            endReason: 'defeated',
            maxHearts: 5,
            boardSize: 12,
            totalDamage: setDmg,
            matches: 1,
            mistakes: 0,
            elapsedMs: 1500,
            weapons: [],
            weaponBuilds: {},
            log: [legacyEntry],
          };
          const legacyStory = buildDamageStoryFromReplay(legacyReplay);
          expect(Number.isFinite(legacyStory.totalDamage)).toBe(true);
          expect(legacyStory.totalDamage).toBe(setDmg);
          for (const src of legacyStory.sources) {
            expect(Number.isFinite(src.totalDamage)).toBe(true);
            expect(Number.isFinite(src.share)).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-ENG-25 (485b042f, 8f85e81a) ───────────────────────────────────────
  it('[485b042f/8f85e81a BUG-ENG-25] bot prefers cracked Sticky Piñatas over uncracked ones and recognizes Wild cards for colorSets challenges', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 60 }),
        fc.constantFrom<Card['color']>('red', 'green', 'purple'),
        (bounty, targetColor) => {
          const otherColor = COLORS.find(c => c !== targetColor)!;
          const thirdColor = COLORS.find(c => c !== targetColor && c !== otherColor)!;
          const detRng = {
            state: 1,
            next: () => 0,
            int: () => 0,
            pick: <T,>(xs: readonly T[]): T => xs[0],
            shuffle: <T,>(xs: readonly T[]): T[] => [...xs],
          };

          // Cracked Piñata vs uncracked Piñata
          const s = startFight({ save: { selectedFighter: 'Axolotl' }, level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }), features: ['hearts', 'gear'] });
          const uncrackedSet = [
            mkCard('a0', 'oval', targetColor, 1, { health: 2, bounty }),
            mkCard('a1', 'oval', targetColor, 2),
            mkCard('a2', 'oval', targetColor, 3),
          ];
          const crackedSet = [
            mkCard('b0', 'diamond', otherColor, 1, { health: undefined, wasSticky: true, bounty }),
            mkCard('b1', 'diamond', otherColor, 2),
            mkCard('b2', 'diamond', otherColor, 3),
          ];
          const pickedPinata = chooseSet({ ...s, board: [...uncrackedSet, ...crackedSet] }, [uncrackedSet, crackedSet], BOTS.expert, detRng, {});
          expect(pickedPinata.some(c => c.id === 'b0')).toBe(true);

          // Wild card colorSets challenge targeting
          const lvl = testLevel({ challenge: { kind: 'colorSets', color: targetColor, n: 3 } });
          const sColor = startFight({ save: { selectedFighter: 'Axolotl' }, level: lvl, features: ['hearts', 'gear'] });
          const nonTargetSet = [
            mkCard('n0', 'oval', otherColor, 1),
            mkCard('n1', 'oval', otherColor, 2),
            mkCard('n2', 'oval', otherColor, 3),
          ];
          const wildTargetSet = [
            mkCard('t0', 'diamond', targetColor, 1),
            mkCard('t1', 'diamond', targetColor, 2),
            mkCard('tw', 'squiggle', thirdColor, 3, { isWild: true }),
          ];
          const pickedColor = chooseSet({ ...sColor, board: [...nonTargetSet, ...wildTargetSet] }, [nonTargetSet, wildTargetSet], BOTS.expert, detRng, {});
          expect(pickedColor.some(c => c.id === 'tw')).toBe(true);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── BUG-ENG-27 (485b042f) ─────────────────────────────────────────────────
  it('[485b042f BUG-ENG-27] simplify() Double Clarity extension always reflashes face-down Crafty Platypus Veiled Shells', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 1000, max: 20_000 }),
        (seed, veiledSlot, elapsedMs) => {
          let s = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Crafty Platypus' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([], { doubleClarityChance: 100 }, 'double-clarity')
          );
          s = {
            ...s,
            elapsedMs,
            simplified: { attribute: 'shape', value: 'oval', remainingMs: 4000 },
            board: s.board.map((c, i) => (i === veiledSlot ? { ...c, veiled: true, veiledFlashUntilMs: undefined } : c)),
          };
          const d = begin(s, NOOP_HOOKS);
          simplify(d, 6000);
          const next = finish(d, s);
          expect(next.simplified?.also).toBeDefined();
          expect(next.board[veiledSlot].veiled).toBe(false);
          expect(next.board[veiledSlot].veiledFlashUntilMs).toBe(elapsedMs + 1500);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── 8f85e81a Combat Phase-B: 1-2 Tabby Shield Gate & Rainbow vs All Unique ─
  it('[8f85e81a] gates Orange Tabby Wave-1 Overshield OFF on 1-2 (ON on 1-3+) and distinguishes color-only Rainbow vs 4-feature All Unique', () => {
    fc.assert(
      fc.property(arbSeed, fc.constantFrom<Card['shape']>('oval', 'diamond', 'squiggle'), (seed, sharedShape) => {
        const save = { ...createNewSave(), selectedFighter: 'Orange Tabby' as const, armory: ['blast-powder'], charms: ['blast-powder'] };
        const run12 = createRun(getLevel('1-2'), save, { seed });
        expect(run12.waveShields).toBe(0);
        const missed12 = miss(run12);
        expect(missed12.hearts).toBe((run12.hearts ?? 3) - 1);

        const run13 = createRun(getLevel('1-3'), save, { seed });
        expect(run13.waveShields).toBeGreaterThanOrEqual(1);

        // Color-only Rainbow (same shape, all-different colors) isRainbowMatch=true, isAllUniqueMatch=false
        const colorOnlyRainbow: [Card, Card, Card] = [
          mkCard('cr0', sharedShape, 'red', 1, { shading: 'solid' }),
          mkCard('cr1', sharedShape, 'green', 1, { shading: 'solid' }),
          mkCard('cr2', sharedShape, 'purple', 1, { shading: 'solid' }),
        ];
        expect(isRainbowMatch(colorOnlyRainbow, ['shape', 'color', 'number', 'shading'])).toBe(true);
        expect(isAllUniqueMatch(colorOnlyRainbow, ['shape', 'color', 'number', 'shading'])).toBe(false);

        // True 4-feature All Unique satisfies both
        const allUnique4: [Card, Card, Card] = [
          mkCard('au0', 'oval', 'red', 1, { shading: 'solid' }),
          mkCard('au1', 'diamond', 'green', 2, { shading: 'striped' }),
          mkCard('au2', 'squiggle', 'purple', 3, { shading: 'open' }),
        ];
        expect(isAllUniqueMatch(allUnique4, ['shape', 'color', 'number', 'shading'])).toBe(true);
      }),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── 7a2585ae: Cinder Drake / Ember Tiger live Ember timers on untimed levels ─
  it('[7a2585ae] Ember Tiger live Ember timers run in real time (emberUntil defined, emberSetsLeft undefined) on BOTH timed and untimed levels', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_UNTIMED_LEVEL_IDS.slice(0, 6), ...ALL_TIMED_LEVEL_IDS.slice(0, 6)),
        arbSeed,
        (levelId, seed) => {
          const s = createRun(
            getLevel(levelId),
            testSave({ selectedFighter: 'Ember Tiger', armory: ['blast-powder'], charms: ['blast-powder'] }),
            { seed }
          );
          const emberCards = s.board.filter(c => c.emberUntil !== undefined || c.emberSetsLeft !== undefined);
          for (const c of emberCards) {
            expect(c.emberUntil).toBeDefined();
            expect(c.emberSetsLeft).toBeUndefined();
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── c0623654, 0deac755, 30792fd1, 445b3796, 4eb39f6c, b03b4feb ──────────────
  it('[c0623654/0deac755/30792fd1/445b3796/4eb39f6c/b03b4feb] MAX_BOARD grow overflow empowers board, heal at full hearts emits healed without overheal, synchronous Fire ignites & resolves with zero cards left onFire, and scores are always finite whole integers', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 3 }),
        (seed, growAmt, healAmt, fireCount) => {
          // growBoard at MAX_BOARD (21) overflows into Card Power without exceeding MAX_BOARD cards;
          // ignite actually fires and resolves synchronously inside playSet (4eb39f6c / 5e5f3bf0)
          const sMax = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ rules: { boardSize: MAX_BOARD, hearts: 4 }, foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([
              {
                trigger: { on: 'firstSetOfWave' },
                effects: [
                  { do: 'growBoard', count: growAmt },
                  { do: 'heal', amount: healAmt },
                  { do: 'ignite', count: fireCount, target: 'random' },
                ],
              },
              { trigger: { on: 'healed' }, effects: [{ do: 'damage', amount: 7 }], callout: 'CleanHeal!' },
            ])
          );
          const powerBefore = sMax.board.reduce((sum, c) => sum + (c.bonusPoints ?? 0), 0);
          const after = playSet(sMax);
          expect(after.board.length).toBeLessThanOrEqual(MAX_BOARD);
          // No overheal past maxHearts
          expect(after.hearts!).toBeLessThanOrEqual(after.maxHearts!);
          // Healed listener still fired at full hearts
          expect(eventsOf(after, 'rule').some(e => e.text === 'CleanHeal!')).toBe(true);
          // Board power increased from MAX_BOARD overflow
          const powerAfter = after.board.reduce((sum, c) => sum + (c.bonusPoints ?? 0), 0);
          expect(powerAfter).toBeGreaterThan(powerBefore);
          // Whole-number damage & HP invariant (b03b4feb)
          expect(Number.isInteger(after.totalDamage)).toBe(true);
          expect(Number.isInteger(after.foeHp)).toBe(true);
          // 4eb39f6c / 5e5f3bf0: Fire ACTUALLY ignited & burned (non-vacuous!), AND zero cards remain onFire synchronously
          expect(eventsOf(after, 'fire').length).toBeGreaterThan(0);
          expect(after.fightMetrics.synergy.burn).toBeGreaterThan(0);
          expect(after.board.some(c => c.onFire)).toBe(false);
        }
      ),
      pbtParams({ numRuns: 35 })
    );
  });

  // ── c0623654: getLaserCards geometry, frozenMs pause, & 67b5dd0e hints ────
  it('[c0623654/67b5dd0e] getLaserCards aims along shared row/col without whiffing on 3-in-a-row, frozenMs pauses elapsedMs, and USE_HINT never picks dud or face-down cards', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 0, max: 3 }), // row index in 12-card 4x3 grid
        fc.integer({ min: 100, max: 4000 }),
        (seed, row, dtMs) => {
          // 3-in-a-row matched cards -> getLaserCards still targets non-matched cards (never whiffs)
          const board: Card[] = Array.from({ length: 12 }, (_, i) =>
            mkCard(`c${i}`, SHAPES[i % 3], COLORS[Math.floor(i / 3) % 3], NUMBERS[i % 3])
          );
          const rowMatched = [board[row * 3], board[row * 3 + 1], board[row * 3 + 2]];
          const laserTargets = getLaserCards(board, rowMatched, () => 0.25);
          expect(laserTargets.length).toBeGreaterThan(0);
          for (const t of laserTargets) {
            expect(rowMatched.some(m => m.id === t.id)).toBe(false);
          }

          // frozenMs pauses elapsedMs while frozen
          const s = startFight({
            seed,
            save: { selectedFighter: 'Axolotl' },
            level: testLevel({ rules: { timer: 120 }, foes: [{ name: 'Dummy', hp: 500 }] }),
            features: ['hearts', 'gear'],
          });
          const frozenState: RunState = { ...s, frozenMs: dtMs + 500 };
          const ticked = tick(frozenState, dtMs);
          expect(ticked.elapsedMs).toBe(frozenState.elapsedMs);
          expect(ticked.frozenMs).toBe(500);

          // USE_HINT never selects dud or face-down cards (67b5dd0e)
          const sHint = startFight({
            seed,
            save: { selectedFighter: 'Axolotl' },
            level: testLevel({ foes: [{ name: 'Dummy', hp: 500 }] }),
            features: ['hearts', 'gear'],
          });
          const validSet = findSet(sHint)!;
          const validIds = new Set(validSet.map(c => c.id));
          const pollutedBoard = sHint.board.map((c, idx) =>
            validIds.has(c.id) ? c : idx % 2 === 0 ? { ...c, isDud: true } : { ...c, isFaceDown: true }
          );
          const hinted = runReducer(
            { ...sHint, board: pollutedBoard, stats: { ...sHint.stats, hints: 3 } },
            { type: 'USE_HINT' }
          );
          expect(hinted.manualHintCardIds.length).toBe(3);
          for (const hid of hinted.manualHintCardIds) {
            const card = hinted.board.find(c => c.id === hid);
            expect(card).toBeDefined();
            expect(card!.isDud).not.toBe(true);
            expect(card!.isFaceDown).not.toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-CORE-14 & BUG-CORE-15 (485b042f) + Enemy Historical Fixes ─────────
  it('[485b042f/f30b171b/4d4a69c3/f0076f94/8a1b67e1] Enemy effects & factory laws: Kraken 0-card safety, multi-bomb minBoardSize, Countdown recovery, ExtraCardRemoval non-overlap, seconds timeRemaining & Trap Weaver spawn', () => {
    // 8a1b67e1: Every enemy in ENEMY_CREATORS instantiates cleanly with non-empty metadata
    expect(ENEMY_CREATORS.length).toBeGreaterThanOrEqual(40);
    for (const creator of ENEMY_CREATORS) {
      const inst = creator(() => 0.5);
      expect(inst.name.length).toBeGreaterThan(0);
      expect(typeof inst.checkDefeatCondition).toBe('function');
    }

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 6, max: 12 }),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        (dudCount, timeSec, boardLen, rngVal) => {
          // Kraken's Grasp on all-dud board NEVER locks a weapon
          const kraken = createKrakensGrasp();
          const dudBoard = Array.from({ length: dudCount }, (_, i) => mkCard(`d${i}`, 'oval', 'red', 1, { isDud: true }));
          kraken.onRoundStart(dudBoard);
          kraken.onTick(10_000, dudBoard, () => rngVal);
          expect(kraken.getStatModifiers()).toEqual({});
          expect(kraken.getUIModifiers().weaponCounters).toBeUndefined();

          // BombEffect when multiple bombs expire on same tick strictly obeys minBoardSize
          const minBoardSize = 6;
          const bombBoard = Array.from({ length: boardLen }, (_, i) =>
            mkCard(`b${i}`, 'oval', 'red', 1, i < 3 ? { hasBomb: true, bombTimer: 0.5 } : {})
          );
          const bombState: Record<string, unknown> = { bombTimers: { b0: 500, b1: 500, b2: 500 } };
          const bombRes = BombEffect.onTick!(1000, bombBoard, bombState, { minBoardSize });
          const removedCount = bombRes.cardsToRemove?.length ?? 0;
          expect(boardLen - removedCount).toBeGreaterThanOrEqual(minBoardSize);
          // Every bomb timer is cleared (zero 0s zombies)
          expect(BombEffect.getUIModifiers!(bombState, { minBoardSize }).showBombCards).toBeUndefined();

          // CountdownEffect recovers after all-dud start & expires when countdownTimer === 0
          const cdState: Record<string, unknown> = {};
          CountdownEffect.onRoundStart!(dudBoard, cdState, { countdownMs: 8000 }, () => rngVal);
          const fresh = [mkCard('v0', 'oval', 'red', 1)];
          const rec = CountdownEffect.onTick!(500, fresh, cdState, { countdownMs: 8000 }, () => rngVal);
          expect(rec.cardModifications?.some(m => m.cardId === 'v0' && m.changes.hasCountdown === true)).toBe(true);
          cdState.countdownTimer = 0;
          const exp = CountdownEffect.onTick!(100, fresh, cdState, { countdownMs: 8000 }, () => rngVal);
          expect(exp.healthDelta).toBe(-1);

          // ExtraCardRemovalOnMatchEffect never removes already-matched cards
          const exBoard = Array.from({ length: Math.max(7, boardLen) }, (_, i) => mkCard(`x${i}`, 'oval', 'red', 1));
          const matched = exBoard.slice(0, 3);
          const exRes = ExtraCardRemovalOnMatchEffect.onValidMatch!(matched, exBoard, {}, { count: 1, minBoardSize: 6 }, () => rngVal);
          for (const rid of exRes.cardsToRemove ?? []) {
            expect(['x0', 'x1', 'x2']).not.toContain(rid);
          }

          // composeEffects resets countdown/bomb state on round boundary & merges HintDisableEffect cleanly
          const dual = composeEffects(
            { name: 'Dual', tier: 2, description: 'T', defeatConditionText: 'T' },
            [
              { behavior: HintDisableEffect, config: { disableAuto: true } },
              { behavior: HintDisableEffect, config: { disableManual: true } },
              { behavior: CountdownEffect, config: { countdownMs: 10000 } },
            ]
          );
          dual.onRoundStart(fresh, () => rngVal);
          expect(dual.getUIModifiers().disableAutoHint).toBe(true);
          expect(dual.getUIModifiers().disableManualHint).toBe(true);
          dual.onRoundEnd();
          expect(dual.getUIModifiers().showCountdownCards).toBeUndefined();

          // 4d4a69c3: Hunting Eagle (>=20s) & The Reaper (>=10s) evaluate timeRemaining in seconds, NOT ms
          const eagle = createHuntingEagle();
          expect(eagle.checkDefeatCondition(emptyRoundStats({ tripleCardsCleared: 1, timeRemaining: timeSec }))).toBe(timeSec >= 20);
          const reaper = createTheReaper();
          expect(reaper.checkDefeatCondition(emptyRoundStats({ totalMatches: 1, damageReceived: 0, timeRemaining: timeSec }))).toBe(timeSec >= 10);

          // f30b171b: Iron Shell defeat condition tracks tripleCardsCleared >= 1
          const iron = createIronShell();
          expect(iron.checkDefeatCondition(emptyRoundStats({ tripleCardsCleared: 0 }))).toBe(false);
          expect(iron.checkDefeatCondition(emptyRoundStats({ tripleCardsCleared: 1 }))).toBe(true);

          // f0076f94: Trap Weaver spawns a bomb card at round start
          const weaver = createTrapWeaver();
          const weaverBoard = Array.from({ length: 9 }, (_, i) => mkCard(`w${i}`, 'oval', 'red', 1));
          const wStart = weaver.onRoundStart(weaverBoard, () => rngVal);
          expect(wStart.cardModifications.some(m => m.changes.hasBomb === true)).toBe(true);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-CORE-16, BUG-CORE-17, BUG-CORE-19 (485b042f) & f1736655 ───────────
  it('[485b042f/f1736655 BUG-CORE-16/17/19] resolveMatch Echo shackles & timeGain cap, fire bridge candidate guard, round>10 attrs, symmetric connections & unique deck IDs', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 11, max: 100 }),
        fc.constantFrom<'easy' | 'medium' | 'hard'>('easy', 'medium', 'hard'),
        fc.integer({ min: 0, max: 17 }),
        fc.integer({ min: 0, max: 17 }),
        fc.integer({ min: 1, max: 5 }),
        (round, diff, posA, posB, cap) => {
          // BUG-CORE-17: rounds > 10 preserve final progression tier (never drop to 2)
          const attrs = getActiveAttributesForRound(round, diff);
          expect(attrs).toEqual(getActiveAttributesForRound(10, diff));
          expect(attrs.length).toBeGreaterThanOrEqual(3);

          // BUG-CORE-19: arePositionsConnected is strictly symmetric for sorted & unsorted pairs
          if (posA !== posB) {
            const conns = [{ id: 'c', positionA: posA, positionB: posB, createdAt: 0 }];
            expect(arePositionsConnected(conns, posA, posB)).toBe(true);
            expect(arePositionsConnected(conns, posB, posA)).toBe(true);
          }

          // BUG-CORE-16: resolveMatch breaks shackled Echo partners & enforces timeGain cap on Echoes
          const board: Card[] = [
            mkCard('m0', 'oval', 'red', 1),
            mkCard('m1', 'oval', 'red', 2),
            mkCard('m2', 'oval', 'red', 3),
            mkCard('e0', 'diamond', 'green', 1, { shackle: 'e1' }),
            mkCard('e1', 'diamond', 'green', 2, { shackle: 'e0' }),
            mkCard('e2', 'diamond', 'green', 3),
            mkCard('linked-p', 'squiggle', 'purple', 1),
            mkCard('fil1', 'squiggle', 'purple', 2),
            mkCard('fil2', 'squiggle', 'purple', 2),
          ];
          const stats: PlayerStats = {
            ...DEFAULT_PLAYER_STATS,
            echoChance: 100,
            timeGainChance: 100,
            timeGainAmount: 10,
            effectCaps: { ...DEFAULT_EFFECT_CAPS, echo: 100, timeGain: 100 },
          };
          const res = resolveMatch({
            board,
            selected: [board[0], board[1], board[2]],
            playerStats: stats,
            weapons: [],
            activeAttributes: ['shape', 'color', 'number'],
            connections: [{ id: 'c1', positionA: 3, positionB: 6, createdAt: 0 }],
            timeGainContext: { triggersThisRound: cap, effectiveCap: cap },
            rng: () => 0.1,
          });
          expect(res.connectedCards.map(c => c.id)).toContain('linked-p');
          expect(res.weaponEffects.bonusTime).toBe(0);
          expect(res.weaponEffects.timeGainTriggered).toBe(false);

          // onEcho fireCard bridge emits zero false Fire notification when all remaining cards are already onFire
          const litBoard = [
            mkCard('m0', 'oval', 'red', 1),
            mkCard('m1', 'oval', 'red', 2),
            mkCard('m2', 'oval', 'red', 3),
            mkCard('e0', 'diamond', 'green', 1),
            mkCard('e1', 'diamond', 'green', 2),
            mkCard('e2', 'diamond', 'green', 3),
            mkCard('lit', 'squiggle', 'purple', 1, { onFire: true }),
          ];
          const bridgeWeapon: Weapon = {
            id: 'echo-fire-bridge',
            name: 'Phoenix Echo',
            rarity: 'legendary',
            level: 1,
            description: 'Echoes ignite cards',
            shortDescription: 'Echoes ignite',
            price: 50,
            effects: {},
            specialEffect: 'bridge',
            bridgeEffect: { trigger: 'onEcho', chance: 100, effect: 'fireCard', amount: 1 },
          };
          const fxRes = processWeaponEffects(
            litBoard,
            litBoard.slice(0, 3),
            { ...DEFAULT_PLAYER_STATS, echoChance: 100, fireSpreadChance: 100, effectCaps: { ...DEFAULT_EFFECT_CAPS, echo: 100, fire: 100 } },
            [bridgeWeapon],
            ['shape', 'color', 'number'],
            false,
            undefined,
            () => 0.01
          );
          expect(fxRes.notifications).not.toContain('Phoenix Echo: Fire!');
        }
      ),
      pbtParams({ numRuns: 40 })
    );

    // f1736655: createDeck & generateGameBoard NEVER emit duplicate card IDs
    fc.assert(
      fc.property(fc.constantFrom<2 | 3 | 4 | 5>(2, 3, 4, 5), fc.constantFrom<9 | 12 | 15>(9, 12, 15), (attrCount, boardSize) => {
        const allAttrs = ['shape', 'color', 'number', 'shading', 'background'] as const;
        const active = [...allAttrs.slice(0, attrCount)];
        const deck = createDeck(active);
        expect(new Set(deck.map(c => c.id)).size).toBe(deck.length);
        const board = generateGameBoard(Math.min(boardSize, deck.length), 1, 1, active);
        expect(new Set(board.map(c => c.id)).size).toBe(board.length);
      }),
      pbtParams({ numRuns: 25 })
    );
  });

  // ── 2669177c, 17299e64, b4857fe3, d283c383, 485b042f BUG-ENG-05 ───────────
  it('[2669177c/17299e64/b4857fe3/d283c383/485b042f] evolution catalog has zero legacy extendEvolutions, Glacier Juggernaut <=6 Snowball, setAdvancesChargingEvo respects active attributes, Corgi Zoomies deals clean boards, and fights reset hearts to full Life Vessel maxHearts', () => {
    // b4857fe3: zero remaining extendEvolutions effects anywhere in WEAPON_EVOLUTIONS
    let totalRuleEffects = 0;
    for (const evo of WEAPON_EVOLUTIONS) {
      const ruleEffects = (evo.source.rules ?? []).flatMap(r => r.effects);
      totalRuleEffects += ruleEffects.length;
      const allEffects = [
        ...(evo.openingEffects ?? []),
        ...(evo.onAscend ?? []),
        ...ruleEffects,
      ];
      for (const eff of allEffects) {
        expect(eff.do).not.toBe('extendEvolutions');
      }
    }
    expect(totalRuleEffects).toBeGreaterThan(100);

    // 17299e64: Glacier Juggernaut activates at <=6 Snowball (both condition & rule gate)
    const juggernaut = getWeaponEvolution('snowball:glacier-juggernaut');
    expect(juggernaut).toBeDefined();
    expect(juggernaut!.condition).toEqual(expect.objectContaining({ kind: 'snowball_reach' }));
    if (juggernaut!.condition.kind === 'snowball_reach') {
      expect(juggernaut!.condition.target).toBeLessThanOrEqual(6);
    }
    const snowCond = (juggernaut!.source.rules ?? [])
      .flatMap(r => r.when ?? [])
      .find(c => c.kind === 'snowballAtLeast');
    expect(snowCond).toBeDefined();
    if (snowCond && snowCond.kind === 'snowballAtLeast') {
      expect(snowCond.n).toBeLessThanOrEqual(6);
    }

    // BUG-ENG-05b: number_set charging predictor returns false on 2-trait boards lacking 'number'
    const numEvos = WEAPON_EVOLUTIONS.filter(e => e.condition.kind === 'number_set');
    fc.assert(
      fc.property(fc.constantFrom(...numEvos), arbSeed, (evo, seed) => {
        const s2 = createRun(
          testLevel({ rules: { attributes: ['shape', 'color'], boardSize: 9 }, foes: [{ name: 'Dummy', hp: 500 }] }),
          testSave({
            selectedFighter: 'Axolotl',
            armory: [evo.weaponId],
            charms: [evo.weaponId],
            unlockedWeaponEvolutions: [evo.id],
            equippedEvolutions: { [evo.weaponId]: evo.id },
          }),
          { seed, features: new Set(['hearts', 'gear', 'evolutions']) }
        );
        const trio: [Card, Card, Card] = [
          mkCard('n0', 'oval', 'red', 1),
          mkCard('n1', 'oval', 'red', 2),
          mkCard('n2', 'oval', 'red', 3),
        ];
        const st: RunState = { ...s2, board: [...trio, ...s2.board.slice(3)] };
        expect(setAdvancesChargingEvo(st, trio, [0, 1, 2], new Set(), st.weaponEvolutions[0])).toBe(false);
      }),
      pbtParams({ numRuns: 20 })
    );

    // 2669177c: Corgi Zoomies re-deal clears duds & face-down cards cleanly across randomized seeds
    fc.assert(
      fc.property(arbSeed, (seed) => {
        const s = createRun(
          getLevel('1-4'), // has foe effects (Sunny Gecko)
          testSave({ selectedFighter: 'Corgi', armory: ['blast-powder'], charms: ['blast-powder'] }),
          { seed }
        );
        // Set zoomies counter to 1 Set away from triggering (zoomies.every = 5 -> matches = 4)
        let cur: RunState = {
          ...s,
          matches: 4,
          passive: { ...s.passive },
          board: s.board.map((c, idx) => (idx === 11 ? { ...c, isDud: true } : c)),
        };
        const set = findSet(cur);
        if (!set) return;
        cur = playSet(cur, set);
        // After Zoomies re-deal (when Zoomies fired), zero dud cards remain on board
        if (eventsOf(cur, 'passive').some(e => e.text?.toLowerCase().includes('zoom'))) {
          expect(cur.board.some(c => c.isDud)).toBe(false);
        }
      }),
      pbtParams({ numRuns: 20 })
    );

    // d283c383: Every fight initializes hearts === maxHearts INCLUDING Life Vessel max-heart bonuses across fighters, seeds & levels
    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.integer({ min: 2, max: 6 }),
        fc.integer({ min: 1, max: 5 }),
        (fighter, seed, baseHearts, vesselLv) => {
          const lvl = testLevel({ rules: { hearts: baseHearts }, foes: [{ name: 'Dummy', hp: 500 }] });
          const baseRun = createRun(lvl, testSave({ selectedFighter: fighter }), {
            seed,
            features: new Set(['hearts', 'gear']),
          });
          expect(baseRun.hearts).toBe(baseRun.maxHearts);
          expect(baseRun.maxHearts).toBeGreaterThanOrEqual(1);

          const vesselRun = createRun(
            lvl,
            testSave({
              selectedFighter: fighter,
              armory: ['life-vessel'],
              charms: ['life-vessel'],
              legacyWeaponTiers: { 'life-vessel': vesselLv - 1 },
            }),
            { seed, features: new Set(['hearts', 'gear']) }
          );
          // Life Vessel strictly raises maxHearts AND starting hearts reset to the full boosted maxHearts
          expect(vesselRun.maxHearts).toBeGreaterThan(baseRun.maxHearts!);
          expect(vesselRun.hearts).toBe(vesselRun.maxHearts);
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  // ── c0623654 & 17d673f8: rule chain termination & nextSetMultiplier cap ───
  it('[c0623654/17d673f8] mutually-triggering rule chains terminate strictly within MAX_CHAIN_OCCURRENCES and nextSetMultiplier adds/caps cleanly', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 6 }),
        fc.double({ min: 1.25, max: 3.0, noNaN: true }),
        (seed, multRulesCount, multVal) => {
          // Mutually recursive heal <-> shield rules must terminate cleanly (no infinite loop)
          const loopRun = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ rules: { hearts: 5 }, foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic([
              { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'heal', amount: 1 }], callout: 'Kick!' },
              { trigger: { on: 'healed' }, effects: [{ do: 'shield', amount: 1 }], callout: 'LoopA!' },
              { trigger: { on: 'shieldGained' }, effects: [{ do: 'heal', amount: 1 }], callout: 'LoopB!' },
            ])
          );
          const afterLoop = playSet(loopRun);
          const loopACount = eventsOf(afterLoop, 'rule').filter(e => e.text === 'LoopA!').length;
          const loopBCount = eventsOf(afterLoop, 'rule').filter(e => e.text === 'LoopB!').length;
          expect(loopACount).toBeLessThanOrEqual(MAX_CHAIN_OCCURRENCES);
          expect(loopBCount).toBeLessThanOrEqual(MAX_CHAIN_OCCURRENCES);

          // Stacked nextSetMultiplier rules add (not multiply) and respect cap
          const multRules = Array.from({ length: multRulesCount }, (_, i) => ({
            trigger: { on: 'firstSetOfWave' as const },
            effects: [{ do: 'nextSetMultiplier' as const, times: multVal }],
            callout: `M${i}`,
          }));
          const multRun = withWeapons(
            startFight({
              seed,
              save: { selectedFighter: 'Axolotl' },
              level: testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }] }),
              features: ['hearts', 'gear'],
            }),
            relic(multRules)
          );
          const afterMult = playSet(multRun);
          expect(Number.isFinite(afterMult.nextSetMultiplier)).toBe(true);
          expect(afterMult.nextSetMultiplier).toBeLessThanOrEqual(BASE_RULES.maxNextSetMultiplier);
          const expectedAdditive = Math.min(BASE_RULES.maxNextSetMultiplier, 1 + multRulesCount * (multVal - 1));
          expect(afterMult.nextSetMultiplier).toBeCloseTo(expectedAdditive, 5);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── 8f85e81a: collateral Piñata crack/break & 1-2 respawn guarantee ───────
  it('[8f85e81a] collateral Blast Powder credits pinatasMatched on crack & break, and 1-2 spawns a fresh Piñata whenever none remains and target is unmet', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 8, max: 30 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 5 }),
        (seed, bounty, matchedCount, brokenCount) => {
          const save12 = {
            ...createNewSave(),
            selectedFighter: 'Orange Tabby' as const,
            armory: ['blast-powder', 'pinata'],
            charms: ['blast-powder', 'pinata'],
          };
          const pinataLevel: LevelDef = {
            ...getLevel('1-2'),
            challenges: undefined,
            starRule: {
              kind: 'goals',
              star2: { kind: 'colorSets', color: 'red', n: 2 },
              star3: { kind: 'pinatas', n: 2 },
            },
          };
          let s = createRun(pinataLevel, save12, { seed });

          // challengeCount uses Math.max(pinatasMatched, pinatasBroken)
          const synth = {
            ...s,
            pinatasMatched: matchedCount,
            fightMetrics: { ...s.fightMetrics, pinatasBroken: brokenCount },
          };
          expect(challengeCount(synth, { kind: 'pinatas', n: 2 })).toBe(Math.max(matchedCount, brokenCount));

          // Collateral blast cracks a Sticky Piñata (health: 2 -> cracked) and credits pinatasMatched >= 1
          const matchCards = [
            mkCard('m0', 'oval', 'red', 1),
            mkCard('m1', 'oval', 'red', 1),
            mkCard('m2', 'oval', 'red', 1),
          ];
          const stickyPinata = mkCard('pin-adj', 'diamond', 'green', 1, { health: 2, bounty });
          const rest = s.board.slice(4).map(c => ({ ...c, bounty: undefined, health: undefined, wasSticky: undefined }));
          s = {
            ...s,
            board: [...matchCards, stickyPinata, ...rest],
            pinatasMatched: 0,
            fightMetrics: { ...s.fightMetrics, pinatasBroken: 0 },
          };
          let afterBlast = runReducer(s, {
            type: 'MATCH',
            cards: matchCards,
            rewards: [],
            effects: {
              explosiveCards: [stickyPinata],
              laserCards: [],
              laserCount: 0,
              fireCards: [],
              ricochetCards: [],
              ricochetCount: 0,
              autoMatchedSets: [],
              bonusPoints: 0,
              bonusMoney: 0,
              bonusTime: 0,
              bonusHealing: 0,
              bonusHints: 0,
              bonusCoins: 0,
              boardGrowth: 0,
              notifications: [],
              timeGainTriggered: false,
            },
          });
          if (afterBlast.replacing.length > 0) {
            afterBlast = runReducer(afterBlast, { type: 'REPLACE', ids: [...afterBlast.replacing] });
          }
          expect(afterBlast.pinatasMatched).toBeGreaterThanOrEqual(1);
          const pinCard = afterBlast.board.find(c => c.id === 'pin-adj');
          // Either still on board cracked (wasSticky), re-armored by Piñata with stacked bounty (> bounty), or already broken
          expect(
            Boolean(pinCard?.wasSticky) ||
              (pinCard?.bounty ?? 0) > bounty ||
              afterBlast.fightMetrics.pinatasBroken >= 1
          ).toBe(true);

          // Breaking the sole cracked Piñata with pinatasMatched = 0 spawns a replacement Piñata on board
          const trioCracked = [
            mkCard('p0', 'oval', 'red', 1, { bounty, wasSticky: true }),
            mkCard('p1', 'oval', 'red', 1),
            mkCard('p2', 'oval', 'red', 1),
          ];
          let sRespawn = createRun(pinataLevel, save12, { seed });
          sRespawn = {
            ...sRespawn,
            board: [...trioCracked, ...sRespawn.board.slice(3).map(c => ({ ...c, bounty: undefined, health: undefined, wasSticky: undefined }))],
            pinatasMatched: 0,
            fightMetrics: { ...sRespawn.fightMetrics, pinatasBroken: 0 },
          };
          sRespawn = playSet(sRespawn, trioCracked);
          if (sRespawn.status === 'playing') {
            expect(sRespawn.pinatasMatched).toBe(1);
            expect(sRespawn.board.some(c => (c.bounty ?? 0) > 0)).toBe(true);
            expect(evaluateChallenge(sRespawn, { kind: 'pinatas', n: 1 }).met).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 25 })
    );
  });
});
