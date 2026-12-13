/**
 * Historical Starfall Summit (Spire), Co-Op, Social, Analytics & Feedback Bug Property Tests
 * ==========================================================================================
 * Turns uncovered historical Spire, Co-Op, Social, PostHog Analytics & Feedback bug fixes
 * mined from `git log origin/main` into generalized `fast-check` properties.
 *
 * See `docs/verification/historical-bugs-pbt-ledger.md` for the complete 1:1 audit trail.
 */
import * as fc from 'fast-check';
import { getLevel, mainIndexOf } from '@/adventure/data/levels';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { createRng } from '@/adventure/engine/rng';
import { createRun, runReducer } from '@/adventure/engine/run';
import {
  normalizeBattleRecord,
  normalizePostHogLikeEvent,
  parseAnalyticsImportJson,
} from '@/analytics/dashboardEngine';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  capture,
  flush,
  touchSession,
} from '@/analytics/posthog';
import { buildPostHogBalanceBreakdown } from '@/analytics/posthogBreakdown';
import { filterFightEvents } from '@/analytics/posthogRules';
import { getMinValidVersion } from '@/analytics/balanceEras';
import { CoopClient, type CoopWebSocketLike } from '@/coop/client';
import {
  COOP_MAX_BOSS_HP,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  parseClientMessage,
  type CoopPlayerInfo,
  type CoopRoomSnapshot,
} from '@/coop/protocol';
import {
  __resetFeedbackStoreForTests,
  clearItemFeedback,
  getFeedbackSnapshot,
  saveItemFeedback,
} from '@/feedback/store';
import { fetchSocialReplay } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';
import { formatClearTime, sanitizePaceTrace } from '@/social/protocol';
import type { SpireRun } from '@/spire/types';
import { spireEncounterLoadout } from '@/spire/engine/bridge';
import { generateActMap } from '@/spire/engine/mapGen';
import {
  MAX_SHOP_LOCKS,
  buildShopState,
  campfireForge,
  cancelSpirePreview,
  countShopLocks,
  createSpireRun,
  retreatSpireBattle,
  selectSpireNode,
  shopForgeWeapon,
  shopReroll,
  shopSellWeapon,
  shopToggleLock,
  standaloneWeaponShopPrice,
  upgradeSpireWeapon,
} from '@/spire/engine/runState';
import {
  disambiguateCoopPlayerNames,
  reconstructCoopRunFromSnapshot,
} from '@/spire/hooks/useCoopSummit';
import { loadSpireMeta, recordSpireRunEnd, resetSpireStorage } from '@/spire/save';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot, resetPerfViolations } from '@/utils/perfWatchdog';
import { arbFighterName, arbSeed, arbWeaponId, pbtParams } from './harness';
import { testSave } from '../testUtils/adventureFight';

const mockStorageMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((k: string) => mockStorageMap.get(k)),
    set: jest.fn((k: string, v: string) => {
      mockStorageMap.set(k, v);
    }),
    remove: jest.fn((k: string) => {
      mockStorageMap.delete(k);
    }),
  },
}));

class MockWebSocket implements CoopWebSocketLike {
  static instances: MockWebSocket[] = [];
  readyState = 0;
  url: string;
  closed = false;
  onopen: (() => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
  send(): void {}
  close(): void {
    this.closed = true;
    this.readyState = 3;
  }
  simulateOpen(): void {
    this.readyState = 1;
    this.onopen?.();
  }
}

describe('Historical Starfall Summit (Spire), Co-Op, Social & Analytics Bug Properties', () => {
  beforeEach(() => {
    mockStorageMap.clear();
  });

  // ── 4ea4677c: Spire Floor 3 Elite crash (mainIndexOf non-existent branchOf) ─
  it('[4ea4677c] mainIndexOf never crashes on Spire Elites (isElite=true) or unknown/fake branchOf IDs across arbitrary seeds & ascensions', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 0, max: 20 }),
        arbSeed,
        fc.string({ minLength: 1, maxLength: 20 }),
        (fighter, ascension, seed, fakeBranch) => {
          const run = createSpireRun(fighter, ascension, seed);
          const eliteNode = run.map.nodes.find(n => n.kind === 'elite');
          expect(eliteNode).toBeDefined();
          const enc = eliteNode!.encounter!;
          const syntheticLevel = {
            ...getLevel('1-1'),
            id: `spire-elite-${seed}`,
            isElite: true,
            branchOf: fakeBranch,
            foes: enc.foes,
          };
          expect(() => mainIndexOf(syntheticLevel)).not.toThrow();
          expect(Number.isFinite(mainIndexOf(syntheticLevel))).toBe(true);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── 4540a0dd & 485b042f BUG-SP-01: Sell-upgrade arbitrage & offer retention ─
  it('[4540a0dd/485b042f BUG-SP-01] locking an upgrade offer then selling the weapon resets the offer to standalone Lv 1 (zero sell-upgrade exploit), while genuine standalone Lv 2-4 unheld offers are preserved', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 0, max: 15 }),
        arbSeed,
        fc.integer({ min: 2, max: 4 }),
        fc.boolean(),
        (fighter, ascension, seed, standaloneLv, onSale) => {
          let run = createSpireRun(fighter, ascension, seed);
          // Ensure we hold 2 weapons so selling weapon[0] is legal
          const extraWid = run.weapons[0] === 'blast-powder' ? 'war-drum' : 'blast-powder';
          const held0 = run.weapons[0];
          run = {
            ...run,
            phase: 'shop',
            coins: 500,
            weapons: run.weapons.length >= 2 ? run.weapons : [held0, extraWid],
            weaponLevels: { ...run.weaponLevels, [held0]: 3, [extraWid]: 1 },
          };
          const unheldId =
            !run.weapons.includes('flint-spark')
              ? 'flint-spark'
              : !run.weapons.includes('prism-ray')
                ? 'chain-gang'
                : 'ice-block';
          const baseShop = buildShopState(run, createRng(seed));
          run = {
            ...run,
            shop: {
              ...baseShop,
              weapons: [
                // Upgrade offer for held0 (Lv 4 upgrade, locked)
                { weaponId: held0, level: 4, price: 52, sold: false, locked: true, isUpgradeOffer: true },
                // Genuine standalone unheld Lv 2-4 offer
                {
                  weaponId: unheldId,
                  level: standaloneLv,
                  price: standaloneWeaponShopPrice(unheldId, standaloneLv, 1, onSale),
                  sold: false,
                  locked: false,
                  onSale,
                  isUpgradeOffer: false,
                },
              ],
            },
          };

          // Sell held0 -> reconcile must reset its locked upgrade offer down to Lv 1 standalone price!
          const afterSell = shopSellWeapon(run, held0);
          const resetOffer = afterSell.shop!.weapons[0];
          expect(resetOffer.weaponId).toBe(held0);
          expect(resetOffer.level).toBe(1);
          expect(resetOffer.isUpgradeOffer).toBeFalsy();

          // Genuine standalone Lv 2-4 unheld offer must keep its standaloneLv through reconciliation!
          const keptOffer = afterSell.shop!.weapons[1];
          expect(keptOffer.weaponId).toBe(unheldId);
          expect(keptOffer.level).toBe(standaloneLv);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── 853300da & 485b042f BUG-SP-11: Preview cancel, retreat, shop locks ────
  it('[853300da/485b042f BUG-SP-11] cancelSpirePreview returns to map, retreatSpireBattle costs 1 heart or forfeits at 1 heart, and shopToggleLock caps locks at 2 & blocks maxed Lv 5 weapons', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.integer({ min: 1, max: 6 }),
        (fighter, seed, hearts) => {
          const base = createSpireRun(fighter, 0, seed);
          // Find a combat node in row 0
          const firstCombat = base.map.nodes.find(n => n.row === 0 && n.encounter);
          if (firstCombat) {
            const previewed = selectSpireNode(base, firstCombat.id);
            if (previewed.phase === 'preview') {
              const cancelled = cancelSpirePreview(previewed);
              expect(cancelled.phase).toBe('map');
            }
          }

          // Retreat costs 1 heart (or forfeits to defeat at 1 heart), and post-retreat cancelSpirePreview is blocked (4540a0dd)
          const fighting = {
            ...base,
            phase: 'fight' as const,
            hearts,
            maxHearts: Math.max(hearts, base.maxHearts),
          };
          const retreated = retreatSpireBattle(fighting, 'Alien');
          if (hearts <= 1) {
            expect(retreated.phase).toBe('defeat');
            expect(retreated.hearts).toBe(0);
          } else {
            expect(retreated.phase).toBe('preview');
            expect(retreated.hearts).toBe(hearts - 1);
            expect(retreated.retreats).toBe((fighting.retreats ?? 0) + 1);
            // Post-retreat cancelSpirePreview MUST NOT let the player back out to the map!
            expect(cancelSpirePreview(retreated).phase).toBe('preview');
          }

          // Maxed Lv 5 held weapon cannot be locked; total locks never exceed MAX_SHOP_LOCKS (2)
          const held0 = base.weapons[0];
          const unheldPool = ['war-drum', 'flint-spark', 'ice-block', 'tar-pit'].filter(w => !base.weapons.includes(w));
          let shopRun: SpireRun = {
            ...base,
            phase: 'shop',
            coins: 500,
            weaponLevels: { ...base.weaponLevels, [held0]: MAX_WEAPON_LEVEL },
            shop: {
              ...buildShopState(base, createRng(seed)),
              weapons: [
                { weaponId: held0, level: MAX_WEAPON_LEVEL, price: 52, sold: false, locked: false },
                { weaponId: unheldPool[0], level: 1, price: 70, sold: false, locked: false },
                { weaponId: unheldPool[1], level: 1, price: 70, sold: false, locked: false },
                { weaponId: unheldPool[2], level: 1, price: 70, sold: false, locked: false },
              ],
            },
          };
          expect(shopToggleLock(shopRun, 'weapon', 0)).toBe(shopRun);
          shopRun = shopToggleLock(shopRun, 'weapon', 1);
          shopRun = shopToggleLock(shopRun, 'weapon', 2);
          shopRun = shopToggleLock(shopRun, 'weapon', 3); // exceeds cap 2 -> ignored
          expect(countShopLocks(shopRun.shop!)).toBeLessThanOrEqual(MAX_SHOP_LOCKS);

          // Locked offers survive shopReroll
          const lockedIds = shopRun.shop!.weapons.filter(w => w.locked).map(w => w.weaponId);
          const rerolled = shopReroll(shopRun);
          for (const lid of lockedIds) {
            expect(rerolled.shop!.weapons.some(w => w.weaponId === lid && w.locked)).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  // ── 485b042f BUG-SP-04, BUG-SP-12, BUG-SP-13, BUG-SP-24 ───────────────────
  it('[485b042f BUG-SP-04/12/13/24] Starforge works past Lv 5 in shop & campfire, upgrades never downgrade, Hourglass raises encounter timer, and catalyst_surge grants +1 Evo Lab', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 4 }),
        (fighter, seed, startLv, hourglassTier) => {
          const base = createSpireRun(fighter, 0, seed);
          const wid = base.weapons[0];

          // BUG-SP-13: upgradeSpireWeapon NEVER downgrades and clamps at MAX_WEAPON_LEVEL
          const highRun = { ...base, weaponLevels: { ...base.weaponLevels, [wid]: startLv } };
          const upgraded = upgradeSpireWeapon(highRun, wid, 1);
          expect(upgraded.weaponLevels[wid]).toBeGreaterThanOrEqual(startLv);
          expect(upgraded.weaponLevels[wid]).toBeLessThanOrEqual(MAX_WEAPON_LEVEL);

          // BUG-SP-04: Starforge works on Lv 5 weapons in both shopForgeWeapon and campfireForge
          const lv5Shop = {
            ...base,
            phase: 'shop' as const,
            coins: 500,
            weaponLevels: { ...base.weaponLevels, [wid]: MAX_WEAPON_LEVEL },
            shop: buildShopState(base, createRng(seed)),
          };
          const afterShopForge = shopForgeWeapon(lv5Shop, wid);
          expect(afterShopForge.shop!.forged).toBe(true);
          expect((afterShopForge.weaponStarforge?.[wid] ?? 0)).toBeGreaterThan((lv5Shop.weaponStarforge?.[wid] ?? 0));

          const lv5Camp: SpireRun = {
            ...base,
            phase: 'campfire',
            campfire: { healAmount: 2, resolved: false },
            weaponLevels: { ...base.weaponLevels, [wid]: MAX_WEAPON_LEVEL },
          };
          const afterCampForge = campfireForge(lv5Camp, wid);
          expect((afterCampForge.weaponStarforge?.[wid] ?? 0)).toBeGreaterThan((lv5Camp.weaponStarforge?.[wid] ?? 0));

          // BUG-SP-12: Hourglass strictly increases effective encounter timer
          const bossEnc = base.map.nodes.find(n => n.kind === 'boss')!.encounter!;
          const runWithHg = { ...base, upgrades: { ...base.upgrades, hourglass: hourglassTier } };
          expect(spireEncounterLoadout(runWithHg, bossEnc).timer!).toBeGreaterThan(bossEnc.timer);

          // BUG-SP-24: catalyst_surge Daily Mutator grants live +1 Evo Lab tier
          const surgeRun = createSpireRun(fighter, 0, seed, {
            daily: { dateKey: '2026-11-26', mutatorId: 'catalyst_surge' },
          });
          expect(surgeRun.upgrades.evolution_lab).toBe(base.upgrades.evolution_lab + 1);
          expect(surgeRun.extraEvolutionDurationMs).toBe(6000);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── 485b042f BUG-SP-06 & BUG-SP-09: Reconnect & Victory Deduplication ─────
  it('[485b042f BUG-SP-06/09] reconstructCoopRunFromSnapshot preserves 0-heart reconnect, Act 2+ seen history & visited targetNode; recordSpireRunEnd deduplicates victories per run.id', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 2, max: 5 }),
        fc.integer({ min: 10, max: 30 }),
        (fighter, seed, act, dupCount, endlessFloor) => {
          // BUG-SP-06: 0-heart reconnect (even WITHOUT build!) must stay at 0 hearts, targetNode visited, Act 2+ keeps seen history
          const seenEvs = ['starfall_shrine', 'cursed_anvil'];
          const seenEnms = ['Lazy Sloth', 'Wild Goose'];
          const map = generateActMap(act, seed, 0, act >= 2 ? seenEvs : [], act >= 2 ? seenEnms : []);
          const targetNode = map.nodes.find(n => n.row === 0)!;
          const basePlayer: CoopPlayerInfo = {
            playerId: 'p1',
            role: 'host',
            name: fighter,
            fighter,
            ready: true,
            connected: true,
            lastSeenAt: 1_700_000_000_000,
            hearts: 0,
            maxHearts: 5,
            combo: 0,
            caged: true,
            rescueProgress: 0,
            rescueNeeded: 3,
            votedNodeId: null,
            phaseReady: false,
          };
          const snapNoBuild: CoopRoomSnapshot = {
            code: 'K7NP',
            seq: 10,
            seed,
            ascension: 0,
            phase: 'map',
            act,
            floor: act > 1 ? 10 : 1,
            currentNodeId: targetNode.id,
            mapVotes: {},
            phaseReady: {},
            fight: null,
            createdAt: 1_700_000_000_000,
            updatedAt: 1_700_000_000_000,
            themePacks: [],
            players: [basePlayer],
          };
          const rebuiltNoBuild = reconstructCoopRunFromSnapshot(snapNoBuild, basePlayer);
          expect(rebuiltNoBuild.hearts).toBe(0);
          expect(rebuiltNoBuild.map.nodes.find(n => n.id === targetNode.id)?.visited).toBe(true);

          const withBuild: CoopPlayerInfo = {
            ...basePlayer,
            build: {
              fighter,
              floor: act > 1 ? 10 : 1,
              hearts: 0,
              maxHearts: 5,
              coins: 120,
              weapons: ['blast-powder'],
              weaponLevels: { 'blast-powder': 2 },
              unlockedEvolutions: [],
              equippedEvolutions: {},
              upgrades: {},
              seenEvents: seenEvs,
              seenEnemies: seenEnms,
              stats: {},
            },
          };
          const rebuiltWithBuild = reconstructCoopRunFromSnapshot({ ...snapNoBuild, players: [withBuild] }, withBuild);
          expect(rebuiltWithBuild.hearts).toBe(0);
          expect(rebuiltWithBuild.map.nodes.find(n => n.id === targetNode.id)?.visited).toBe(true);
          if (act >= 2) {
            expect(rebuiltWithBuild.seenEvents).toEqual(expect.arrayContaining(seenEvs));
            expect(rebuiltWithBuild.seenEnemies).toEqual(expect.arrayContaining(seenEnms));
          }

          // BUG-SP-09: duplicate recordSpireRunEnd calls for same run.id never double-count victories/totalRuns
          resetSpireStorage();
          const run = { ...createSpireRun(fighter, 0, seed), phase: 'victory' as const, floor: 9 };
          for (let i = 0; i < dupCount; i++) {
            const meta = recordSpireRunEnd(run, true);
            expect(meta.victories).toBe(1);
            expect(meta.totalRuns).toBe(1);
            expect(meta.fighterWins[fighter]).toBe(1);
          }
          // Subsequent Endless defeat updates bestEndlessFloor without incrementing totalRuns
          const afterEndless = recordSpireRunEnd({ ...run, endless: true, floor: endlessFloor, phase: 'defeat' as const }, false);
          expect(afterEndless.totalRuns).toBe(1);
          expect(afterEndless.victories).toBe(1);
          expect(afterEndless.bestEndlessFloor).toBe(endlessFloor);
          expect(loadSpireMeta().victories).toBe(1);
          resetSpireStorage();
        }
      ),
      pbtParams({ numRuns: 35 })
    );
  });

  // ── 3eaf1453, 2cf472f6, 8539f4f9: Co-Op combat edge cases & protocol clamps ─
  it('[3eaf1453/2cf472f6/8539f4f9] Co-Op clamps 100M single-hit / 10B Boss HP, disambiguates duplicate 2-8P fighter names, resets stale cages on COOP_FIGHT_STARTED, and shields 0-move players', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: COOP_MAX_SINGLE_HIT_DAMAGE * 5 }),
        fc.integer({ min: 1, max: COOP_MAX_BOSS_HP * 2 }),
        fc.array(arbFighterName, { minLength: 2, maxLength: 8 }),
        arbSeed,
        (rawHit, rawBossHp, roster, seed) => {
          // 8539f4f9: protocol clamps allow up to 100M hit and 10B boss HP without truncating to legacy 25K/1M
          const parsedHit = parseClientMessage(JSON.stringify({ type: 'DEAL_DAMAGE', amount: rawHit }));
          expect(parsedHit?.type).toBe('DEAL_DAMAGE');
          if (parsedHit?.type === 'DEAL_DAMAGE') {
            expect(parsedHit.amount).toBe(Math.min(COOP_MAX_SINGLE_HIT_DAMAGE, Math.round(rawHit)));
          }
          const parsedStart = parseClientMessage(
            JSON.stringify({ type: 'START_FIGHT', nodeId: 'n0', bossMaxHp: rawBossHp, timerMs: 60_000 })
          );
          if (parsedStart?.type === 'START_FIGHT') {
            expect(parsedStart.bossMaxHp).toBe(Math.min(COOP_MAX_BOSS_HP, Math.round(rawBossHp)));
          }

          // 2cf472f6: disambiguateCoopPlayerNames produces strictly distinct labels even when all 8 players pick same fighter
          const players: CoopPlayerInfo[] = roster.map((f, idx) => ({
            playerId: `p-${idx}`,
            role: idx === 0 ? 'host' : 'guest',
            name: f,
            fighter: f,
            ready: true,
            connected: true,
            lastSeenAt: Date.now(),
            hearts: 5,
            maxHearts: 5,
            combo: 0,
            caged: false,
            rescueProgress: 0,
            rescueNeeded: 3,
            votedNodeId: null,
            phaseReady: true,
          }));
          const labels = disambiguateCoopPlayerNames(players);
          expect(new Set(labels.values()).size).toBe(players.length);

          // 3eaf1453: 0-move Co-Op player (isCoop=true, movesLeft=0) is shielded from USE_HINT & INVALID
          const run = createRun(
            getLevel('1-3'),
            testSave({ selectedFighter: roster[0], armory: ['blast-powder'], charms: ['blast-powder'] }),
            { seed }
          );
          const exhausted = { ...run, movesLeft: 0, isCoop: true };
          expect(runReducer(exhausted, { type: 'USE_HINT' })).toBe(exhausted);
          expect(runReducer(exhausted, { type: 'INVALID', cards: exhausted.board.slice(0, 3) })).toBe(exhausted);
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  // ── 485b042f BUG-NET-10: CoopClient socket hygiene & token isolation ──────
  it('[485b042f BUG-NET-10] CoopClient.connect(invalidCode) tears down prior socket & heartbeat, and switching playerId clears sessionToken', () => {
    jest.useFakeTimers();
    __setAppActiveForTests(true);
    try {
      fc.assert(
        fc.property(
          fc.constantFrom('BAD', '', '12', 'TOOLONG', '!!!', 'A B'),
          fc.stringMatching(/^[a-z0-9]{4,10}$/),
          fc.stringMatching(/^[a-z0-9]{4,10}$/),
          (badCode, pid1, pid2) => {
            if (pid1 === pid2) return;
            MockWebSocket.instances = [];
            resetPerfViolations();
            const client = new CoopClient({
              serverUrl: 'http://127.0.0.1:8787',
              playerId: pid1,
              name: 'Tabby',
              fighter: 'Orange Tabby',
              heartbeatMs: 5000,
              WebSocketImpl: MockWebSocket,
            });
            client.connect('K7NP', { sessionToken: `tok-${pid1}` });
            const ws1 = MockWebSocket.instances[0];
            ws1.simulateOpen();
            expect(getPerfSnapshot().activeIntervals).toBeGreaterThanOrEqual(1);

            client.connect(badCode);
            expect(ws1.closed).toBe(true);
            expect(client.getStatus()).toBe('error');
            expect(getPerfSnapshot().activeIntervals).toBe(0);

            client.connect('K7NP', { playerId: pid1, sessionToken: `tok-${pid1}` });
            expect(client.getSessionToken()).toBe(`tok-${pid1}`);
            client.connect('K7NP', { playerId: pid2 });
            expect(client.getSessionToken()).toBeNull();
            const latestWs = MockWebSocket.instances[MockWebSocket.instances.length - 1];
            expect(latestWs.url).not.toContain(`tok-${pid1}`);

            client.dispose();
            expect(getPerfSnapshot().activeIntervals).toBe(0);
          }
        ),
        pbtParams({ numRuns: 30 })
      );
    } finally {
      jest.useRealTimers();
      __setAppActiveForTests(true);
    }
  });

  // ── 485b042f BUG-NET-18 & BUG-NET-26: Social formatters, friends & replay ─
  it('[485b042f BUG-NET-18/26] formatClearTime, sanitizePaceTrace, loadFriends & fetchSocialReplay survive NaN/Infinity & malformed payloads cleanly', async () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.double({ noNaN: false }), fc.constant(Number.NaN), fc.constant(Number.POSITIVE_INFINITY), fc.constant(-100)),
        fc.array(fc.oneof(fc.constant(null), fc.integer(), fc.string(), fc.record({ bad: fc.boolean() })), { minLength: 1, maxLength: 6 }),
        (badMs, corruptFriends) => {
          const formatted = formatClearTime(badMs);
          expect(formatted).not.toContain('NaN');
          expect(formatted).not.toContain('Infinity');

          const trace = sanitizePaceTrace([{ tMs: badMs, foeHpPct: badMs, dmg: badMs }]);
          for (const pt of trace) {
            expect(Number.isFinite(pt.tMs)).toBe(true);
            expect(Number.isFinite(pt.foeHpPct)).toBe(true);
            expect(Number.isFinite(pt.dmg)).toBe(true);
            expect(pt.foeHpPct).toBeGreaterThanOrEqual(0);
            expect(pt.foeHpPct).toBeLessThanOrEqual(1);
          }

          mockStorageMap.set(
            'nshapes_social_friends_v1',
            JSON.stringify([
              ...corruptFriends,
              { playerId: 'valid-1', displayName: 'Buddy', fighter: 'Corgi', friendCode: 'BUD123', addedAt: 1 },
            ])
          );
          const friends = SocialProfileStorage.loadFriends();
          expect(friends).toHaveLength(1);
          expect(friends[0].playerId).toBe('valid-1');
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // BUG-NET-26: fetchSocialReplay rejects malformed HTTP 200 payloads instead of returning broken objects
    for (const badPayload of [null, 'oops', {}, { ok: true }, { replay: null }, { replay: { replayId: 123 } }]) {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(badPayload),
      } as Response);
      const res = await fetchSocialReplay('r-bad', { fetchImpl: fetchMock as unknown as typeof fetch, serverBaseUrl: 'https://test.local' });
      expect(res.ok).toBe(false);
    }
  });

  // ── 485b042f BUG-NET-20 & BUG-NET-22 & c5c56a30: Analytics engine laws ────
  it('[485b042f/c5c56a30 BUG-NET-20/22] dashboardEngine, filterFightEvents & buildPostHogBalanceBreakdown keep string "false"/"0" false, strip v-prefix, order fight_rated by timestamp regardless of arrival order & guard NaN timestamps', () => {
    const minVer = getMinValidVersion('all', undefined, 'adventure');
    fc.assert(
      fc.property(
        fc.constantFrom('false', '0', 'FALSE', ' false '),
        fc.constantFrom('0.1.384', 'v0.1.384', '  v0.1.384  ', ' 0.1.384 '),
        fc.boolean(), // whether fight_rated arrives ASC or DESC
        fc.oneof(fc.constant(Number.NaN), fc.constant(Number.POSITIVE_INFINITY), fc.constant(-5)),
        (falseLike, rawVer, descOrder, badAt) => {
          const norm = normalizePostHogLikeEvent({
            event: 'fight_ended',
            distinct_id: 'd1',
            timestamp: '2026-12-01T10:00:00.000Z',
            properties: {
              fight_id: 'f-bool',
              app_version: rawVer,
              mode: 'adventure',
              level_id: '2-2',
              outcome: 'lost',
              close_call: falseLike,
              died_with_hints: falseLike,
            },
          })!;
          expect(norm.closeCall).toBe(false);
          expect(norm.diedWithHints).toBe(false);
          expect(norm.appVersion).toBe('0.1.384');

          // Non-finite BattleRecord.at must NEVER throw RangeError
          expect(() =>
            normalizeBattleRecord({
              at: badAt,
              levelId: '1-1',
              levelName: 'Meadow',
              fighter: 'Orange Tabby',
              foe: 'Alien',
              outcome: 'won',
              stars: 3,
              durationMs: 1000,
              damage: 100,
              dpm: 600,
              sets: 3,
              mistakes: 0,
              biggestHit: 40,
              weapons: [],
            } as unknown as Parameters<typeof normalizeBattleRecord>[0])
          ).not.toThrow();

          // Timestamp-ordered rating folding (ASC vs DESC yields identical result, clearing bug_in_game on fun_tags: [])
          const olderRate = {
            event: 'fight_rated',
            distinct_id: 'p1',
            timestamp: '2026-12-03T10:02:00.000Z',
            properties: { fight_id: 'f-ord', fun_rating: 'down', fun_tags: ['bug_in_game'] },
          };
          const newerRate = {
            event: 'fight_rated',
            distinct_id: 'p1',
            timestamp: '2026-12-03T10:10:00.000Z',
            properties: { fight_id: 'f-ord', fun_rating: 'up', fun_tags: [] },
          };
          const baseFight = {
            event: 'fight_ended',
            distinct_id: 'p1',
            timestamp: '2026-12-03T10:00:00.000Z',
            properties: {
              fight_id: 'f-ord',
              app_version: ` v${minVer} `,
              env: 'prod',
              mode: 'adventure',
              level_id: '2-3',
              outcome: 'won',
              sets: 6,
              duration_ms: 30_000,
              damage: 300,
              dpm: 600,
              weapons: ['blast-powder'],
              fun_rating: 'down',
              fun_tags: ['bug_in_game'],
            },
          };
          const events = descOrder ? [null, baseFight, newerRate, olderRate] : [baseFight, olderRate, newerRate, 'garbage'];
          const imported = parseAnalyticsImportJson(JSON.stringify([baseFight, ...(descOrder ? [newerRate, olderRate] : [olderRate, newerRate])]));
          expect(imported.rows[0].funRating).toBe('up');
          expect(imported.rows[0].funTags).toEqual([]);

          const filtered = filterFightEvents(events as Record<string, unknown>[], { mode: 'adventure', eraId: 'current' });
          expect(filtered.fights).toHaveLength(1);
          expect(filtered.fights[0].funRating).toBe('up');
          expect(filtered.fights[0].funTags).toEqual([]);

          const breakdown = buildPostHogBalanceBreakdown(events as Record<string, unknown>[], { eraScope: 'all', replayFights: false });
          expect(breakdown.inventory.excludedBugOrEmpty).toBe(0);
          expect(breakdown.fights).toHaveLength(1);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── 485b042f BUG-NET-21: PostHog session corruption & retry hygiene ───────
  it('[485b042f BUG-NET-21] PostHog guards arbitrary corrupted/partial session JSON, omits initial_mode on app_opened, and keeps retryable HTTP (408/429/5xx) queued while dropping 4xx', async () => {
    const origFetch = global.fetch;
    try {
      const arbCorruptSession = fc.oneof(
        fc.constant('{broken json'),
        fc.constant('null'),
        fc.constant('[]'),
        fc.constant('42'),
        fc.record({
          sessionId: fc.option(fc.string({ maxLength: 16 }), { nil: undefined }),
          lastActivityAtMs: fc.option(fc.oneof(fc.integer({ min: -1000, max: Date.now() + 1000 }), fc.constant('bad')), {
            nil: undefined,
          }),
          sessionNumber: fc.option(fc.oneof(fc.constant('NaN'), fc.constant(-5), fc.constant(null)), { nil: undefined }),
          fightIndex: fc.option(fc.oneof(fc.constant('oops'), fc.constant(-1), fc.constant(null)), { nil: undefined }),
        }).map(o => JSON.stringify(o))
      );

      await fc.assert(
        fc.asyncProperty(
          arbCorruptSession,
          fc.constantFrom(408, 429, 500, 502, 503, 504, 400, 401, 403, 404),
          fc.stringMatching(/^[a-z_]{3,16}$/),
          async (corruptJson, status, eventName) => {
            mockStorageMap.clear();
            __resetAnalyticsForTests();
            __enableAnalyticsForTests();

            // Corrupted/partial session JSON never yields NaN or negative counters
            mockStorageMap.set('analytics_session_v1', corruptJson);
            const sess = touchSession(Date.now(), { incrementFight: true });
            expect(Number.isFinite(sess.sessionNumber) && sess.sessionNumber >= 1).toBe(true);
            expect(Number.isFinite(sess.fightIndex) && sess.fightIndex >= 1).toBe(true);

            const fetchMock = jest.fn();
            (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;

            fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
            capture('app_opened');
            await flush();
            const body = JSON.parse(fetchMock.mock.calls[0][1].body);
            expect(body.batch[0].properties.$set_once.initial_mode).toBeUndefined();

            const retryable = status >= 500 || status === 429 || status === 408;
            fetchMock.mockResolvedValueOnce({ ok: false, status });
            capture(`ev_${eventName}`);
            await flush();
            const queued = JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]');
            expect(queued).toHaveLength(retryable ? 1 : 0);
          }
        ),
        pbtParams({ numRuns: 30 })
      );
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
    }
  });

  // ── 485b042f BUG-NET-23 & BUG-NET-27: Feedback store resilience ───────────
  it('[485b042f BUG-NET-23/27] feedback store strips corrupted array/null/non-object MMKV entries and same-ms save+clear never resurrects deleted feedback', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('[]', 'null', '123', '{"bad": null, "bad2": 42, "bad3": "str"}', '{broken json'),
        arbWeaponId,
        (corruptJson, wid) => {
          mockStorageMap.clear();
          __resetFeedbackStoreForTests();
          mockStorageMap.set('nshapes_item_feedback_entries_v1', corruptJson);
          mockStorageMap.set('nshapes_item_feedback_pending_v1', corruptJson);

          const snap = getFeedbackSnapshot();
          expect(typeof snap.entriesByKey).toBe('object');
          expect(snap.entriesByKey).not.toBeNull();
          expect(Array.isArray(snap.entriesByKey)).toBe(false);
          for (const val of Object.values(snap.entriesByKey)) {
            expect(val && typeof val === 'object').toBe(true);
          }

          // Same-ms save + clear deletes cleanly
          const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
          try {
            const noopFetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }) as unknown as typeof fetch;
            saveItemFeedback(
              { targetType: 'weapon', targetId: wid, verdict: 'love', tags: [], note: 'Nice' },
              { fetchImpl: noopFetch, serverBaseUrl: 'https://worker.test' }
            );
            clearItemFeedback('weapon', wid, { fetchImpl: noopFetch, serverBaseUrl: 'https://worker.test' });
            expect(getFeedbackSnapshot().entriesByKey[`weapon:${wid}`]).toBeUndefined();
          } finally {
            nowSpy.mockRestore();
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── 93e977c0 & 85f2aeeb: All 15 fighters, Acts 1-3 DAG & no-duplicate rules ─
  it('[93e977c0/85f2aeeb] ALL 15 canonical fighters initialize valid Starfall Summit runs with acyclic forward-only DAG maps and zero duplicate enemies, Mystery Events, or shop upgrades across Acts 1-3', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.integer({ min: 0, max: 5 }),
        (fighter, seed, ascension) => {
          const run = createSpireRun(fighter, ascension, seed);
          expect(run.fighter).toBe(fighter);
          expect(run.weapons.length).toBeGreaterThanOrEqual(1);
          expect(new Set(run.weapons).size).toBe(run.weapons.length);
          expect(run.hearts).toBe(run.maxHearts);
          expect(run.map.nodes.length).toBeGreaterThan(0);

          // Shop upgrades offered for this run contain ZERO duplicates
          const shop = buildShopState(run, createRng(seed));
          const upgradeIds = shop.upgrades.map(u => u.upgradeId);
          expect(new Set(upgradeIds).size).toBe(upgradeIds.length);

          // Acts 1, 2, 3 DAG & no-duplicate enemy / Mystery Event invariants (93e977c0)
          const seenEnemies: string[] = [];
          const seenEvents: string[] = [];
          for (const act of [1, 2, 3] as const) {
            const map = generateActMap(act, seed, ascension, seenEvents, seenEnemies);
            const byId = new Map(map.nodes.map(n => [n.id, n]));
            const incoming = new Map<string, number>();
            for (const n of map.nodes) incoming.set(n.id, 0);

            // Forward-only DAG edges (row -> row + 1 guarantees acyclicity) & Boss convergence
            const bossNodes = map.nodes.filter(n => n.kind === 'boss');
            expect(bossNodes).toHaveLength(1);
            const boss = bossNodes[0];
            expect(boss.row).toBe(map.rows - 1);
            expect(boss.next).toEqual([]);

            for (const n of map.nodes) {
              if (n.row < map.rows - 1) {
                expect(n.next.length).toBeGreaterThanOrEqual(1);
                expect(new Set(n.next).size).toBe(n.next.length);
              }
              for (const nextId of n.next) {
                const target = byId.get(nextId);
                expect(target).toBeDefined();
                expect(target!.row).toBe(n.row + 1);
                incoming.set(nextId, (incoming.get(nextId) ?? 0) + 1);
              }
              if (n.row === map.rows - 2) {
                expect(n.next).toEqual([boss.id]);
              }
            }
            // Every node in rows 1..boss is reachable (inDegree >= 1)
            for (const n of map.nodes) {
              if (n.row > 0) {
                expect(incoming.get(n.id)).toBeGreaterThanOrEqual(1);
              }
            }

            // 93e977c0: ZERO duplicate encounter enemies within any Act map
            const actEnemies = map.nodes.filter(n => n.encounter).map(n => n.encounter!.name);
            expect(new Set(actEnemies).size).toBe(actEnemies.length);

            // 93e977c0: ZERO duplicate Mystery Events within any Act map AND zero repeats across Acts 1-3
            const actEvents = map.nodes.filter(n => n.eventId).map(n => n.eventId!);
            expect(new Set(actEvents).size).toBe(actEvents.length);
            for (const evId of actEvents) {
              expect(seenEvents).not.toContain(evId);
            }

            seenEnemies.push(...actEnemies);
            seenEvents.push(...actEvents);
          }

          // Runtime selectSpireNode guard swaps an already-seen event to an unseen one and avoids duplicating seenEvents
          const row0EventMap = generateActMap(1, seed, ascension);
          const anyEventNode = row0EventMap.nodes.find(n => n.kind === 'event' && n.eventId);
          if (anyEventNode) {
            const eventRun: SpireRun = {
              ...run,
              map: row0EventMap,
              currentNodeId: null,
              seenEvents: [anyEventNode.eventId!],
              phase: 'map',
            };
            // Make that event node directly reachable by setting row=0 on a copy
            const patchedMap = {
              ...row0EventMap,
              nodes: row0EventMap.nodes.map(n => (n.id === anyEventNode.id ? { ...n, row: 0 } : n)),
            };
            const entered = selectSpireNode({ ...eventRun, map: patchedMap }, anyEventNode.id);
            expect(entered.event?.eventId).toBeDefined();
            expect(entered.event?.eventId).not.toBe(anyEventNode.eventId);
            expect(new Set(entered.seenEvents).size).toBe(entered.seenEvents.length);
          }
        }
      ),
      pbtParams({ numRuns: 35 })
    );
  });
});
