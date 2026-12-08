/**
 * PBT 4.0 — Layer 2: Starfall Summit & Co-Op Client Soundness Suite.
 *
 * Property-based verification of every Summit economy, reconnect hydration,
 * challenge realizability, Endless scaling, Daily/Share URL, and Recap invariant:
 *
 *  1. No-Arbitrage Shop & Co-Op Gifting Conservation Law:
 *     - `standaloneWeaponShopPrice > spireWeaponSellValue` across all 60 weapons,
 *       Lv 1–5, all Acts, all Ascensions 0–20, all Daily Mutators (incl. golden_bazaar),
 *       and onSale true/false.
 *     - Co-Op Shop Weapon Gifting (`applyCoopShopGiftWeapon` + `applyCoopReceivedWeaponGift`
 *       + immediate sell / full-belt fallback) ALWAYS satisfies `netPartyCoins <= 0`
 *       and rejects maxed Lv-5 upgrade offers.
 *  2. `serializeSpireBuildForCoop` + `reconstructCoopRunFromSnapshot` Round-Trip
 *     & Stale-`phaseState` Isolation Law (2–8P, all 14 fighters incl. Glass Cannon):
 *     - Floor preservation (`max(snapshot.floor, build.floor)`), real STARTER_KITS HP
 *       on early reconnect without `build`, `phase === 'map'` clears `activeEncounter`
 *       & `prevNodeId`, `act > 1 => endless === true`, and stale `phaseState` from
 *       earlier nodes/acts is rejected (preventing Final-Boss victory softlocks).
 *  3. Challenge Realizability Law (`generateSpireChallenges` + real `createRun`):
 *     - Never rolls `hintsLeft` when effective starting hints < 1 or against foes
 *       that disable manual hints (`The Reaper`, `Creeping Shadow`).
 *     - Never rolls `explosions` solely from full-heart-gated `life-link`.
 *     - Every generated challenge starts with `failed === false` at frame 0 of a
 *       real `createRun` Summit fight.
 *  4. Endless Act 1–20 × Ascension 0–20 × 1–8P Scaling, `actThemeFor` Bounds,
 *     14×7×21 Daily Mutator Matrix, Share URL Safety & `completeSpireBattle` Idempotence:
 *     - Safe integer HP (`<= MAX_SAFE_ENDLESS_HP`, `<= COOP_MAX_BOSS_HP` even at 8P),
 *       strict `Row0Skirmish < Row6Skirmish < Row6Elite < Boss` across all Acts/Asc/Party sizes,
 *       no `actThemeFor(0)`/`NaN` crash, valid calendar date enforcement in
 *       `parseShareUrlParams`, finite share cards, idempotent `completeSpireBattle`,
 *       and accurate `+2`/`+4` Heavy Hitter event copy.
 *  5. `buildSummitRecap` 1–8P Crew Law:
 *     - Non-local teammates fall back to `coopBreakdowns` / `build.stats` when
 *       `coopComparison` is absent (never zeroed by dead `??` chains).
 *     - Guaranteed unique titles across 1–8P crews and zero hang / finite output
 *       under adversarial `NaN`/`Infinity` stats.
 */
import * as fc from 'fast-check';
import type { CharacterName } from '@/types';
import type { RunState } from '@/adventure/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { getUpgrade } from '@/adventure/data/upgrades';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { evaluateChallenge } from '@/adventure/engine/challenges';
import {
  SUMMIT_DAILY_MUTATORS,
  buildAdventureShareUrl,
  buildSummitShareUrl,
  formatAdventureShareCard,
  formatSummitShareCard,
  isValidDateKey,
  parseShareUrlParams,
  type SummitDailyMutatorId,
} from '@/adventure/dailySeed';
import {
  COOP_DEFAULT_MAX_HEARTS,
  COOP_MAX_BOSS_HP,
  createEmptySynergyCounters,
  parseClientMessage,
  type CoopPhase,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo,
  type CoopRoomSnapshot,
} from '@/coop/protocol';
import { MAX_ASCENSION, ascensionModifiers } from '@/spire/data/ascensions';
import { dailyMutatorModifiers } from '@/spire/data/dailyModifiers';
import {
  FINAL_SUMMIT_ACT,
  MAX_SAFE_ENDLESS_HP,
  STARTER_KITS,
  actThemeFor,
  expectedSpireEncounterBudget,
  generateSpireEncounter,
} from '@/spire/data/encounters';
import {
  SPIRE_FIGHT_FEATURES,
  scaleFoeHpForParty,
  spireEncounterToLevel,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { generateSpireChallenges, weaponCanTriggerExplosions } from '@/spire/engine/challenges';
import {
  COOP_WEAPON_GIFT_FALLBACK_COINS,
  applyCoopReceivedWeaponGift,
  applyCoopShopGiftWeapon,
} from '@/spire/engine/coopHelpers';
import {
  MAX_SUMMIT_WEAPONS,
  buildShopState,
  chooseEventOption,
  completeSpireBattle,
  createSpireRun,
  grantSpireWeapon,
  selectSpireNode,
  shopSellWeapon,
  spireWeaponSellValue,
  standaloneWeaponShopPrice,
  startSpireEncounter,
} from '@/spire/engine/runState';
import { buildSummitRecap } from '@/spire/engine/summitRecap';
import {
  reconstructCoopRunFromSnapshot,
  serializeSpireBuildForCoop,
} from '@/spire/hooks/useCoopSummit';
import type { SpireCoopPartySize, SpireEncounter, SpireRun, SpireShopWeaponOffer } from '@/spire/types';
import {
  ALL_FIGHTER_NAMES,
  SKILL_TREES,
  arbFighterName,
  arbSeed,
  arbWeaponId,
  arbWeaponLevel,
  arbWeaponLoadout,
  createRng,
  createRun,
  isGlassCannonNode,
  pbtParams,
} from './harness';

const ALL_MUTATOR_IDS: readonly (SummitDailyMutatorId | undefined)[] = [
  undefined,
  ...SUMMIT_DAILY_MUTATORS.map(m => m.id),
];

const arbMutatorId = fc.constantFrom<SummitDailyMutatorId | undefined>(...ALL_MUTATOR_IDS);
const arbPartySize = fc.constantFrom<SpireCoopPartySize>(1, 2, 3, 4, 5, 6, 7, 8);
const arbCoopPartySize = fc.constantFrom<SpireCoopPartySize>(2, 3, 4, 5, 6, 7, 8);

const makeShopRun = (
  fighter: CharacterName,
  seed: number,
  act: number,
  ascension: number,
  mutatorId?: SummitDailyMutatorId,
): SpireRun => {
  const base = createSpireRun(
    fighter,
    ascension,
    seed,
    mutatorId ? { daily: { dateKey: '2026-04-17', mutatorId } } : undefined,
  );
  const withAct: SpireRun = { ...base, act, endless: act > 1, coins: 10_000, phase: 'shop' };
  const shop = buildShopState(withAct, createRng((seed ^ (act * 997)) >>> 0));
  return { ...withAct, shop };
};

const makeBasePlayer = (
  playerId: string,
  role: 'host' | 'guest',
  fighter: CharacterName,
  overrides?: Partial<CoopPlayerInfo>,
): CoopPlayerInfo => ({
  playerId,
  role,
  name: `${fighter} ${playerId}`,
  fighter,
  ready: true,
  connected: true,
  lastSeenAt: 1_700_000_000_000,
  hearts: COOP_DEFAULT_MAX_HEARTS,
  maxHearts: COOP_DEFAULT_MAX_HEARTS,
  combo: 0,
  caged: false,
  rescueProgress: 0,
  rescueNeeded: 3,
  votedNodeId: null,
  phaseReady: false,
  ...overrides,
});

const makeCoopSnapshot = (
  players: CoopPlayerInfo[],
  overrides: Partial<CoopRoomSnapshot> = {},
): CoopRoomSnapshot => ({
  code: 'PBT4',
  phase: 'map',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_001_000,
  seed: 4242,
  ascension: 0,
  themePacks: [],
  act: 1,
  floor: 1,
  currentNodeId: null,
  players,
  mapVotes: {},
  phaseReady: {},
  fight: null,
  seq: 1,
  ...overrides,
});

const partyBeltSellValue = (run: SpireRun): number =>
  run.weapons.reduce((sum, wid) => sum + spireWeaponSellValue(wid, run.weaponLevels[wid] ?? 1), 0);

// ═════════════════════════════════════════════════════════════════════════════
// 1. NO-ARBITRAGE SHOP & CO-OP GIFTING CONSERVATION LAW
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 4.0 L2 — 1. No-Arbitrage Shop & Co-Op Gifting Conservation Law', () => {
  it('enforces standaloneWeaponShopPrice > spireWeaponSellValue across all 60 weapons × Lv 1–5 × Mutators × onSale', () => {
    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      for (let level = 1; level <= MAX_WEAPON_LEVEL; level++) {
        const sell = spireWeaponSellValue(weaponId, level);
        for (const mutatorId of ALL_MUTATOR_IDS) {
          const mutScale = dailyMutatorModifiers(mutatorId).shopPriceScale;
          for (const priceScale of [mutScale, 0.5, 0.85, 1.0, 1.15, 1.5]) {
            for (const onSale of [false, true]) {
              const buy = standaloneWeaponShopPrice(weaponId, level, priceScale, onSale);
              expect(buy).toBeGreaterThan(sell);
            }
          }
        }
      }
    }
  });

  it('enforces netPartyCoins <= 0 for Co-Op shop weapon gifting across arbitrary offers, belts, mutators & recipients', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbFighterName,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        arbMutatorId,
        arbWeaponId,
        arbWeaponLevel,
        fc.boolean(),
        fc.boolean(),
        fc.constantFrom<'empty' | 'holds_low' | 'holds_max' | 'full_belt'>(
          'empty',
          'holds_low',
          'holds_max',
          'full_belt',
        ),
        (
          seed,
          senderFighter,
          recipientFighter,
          act,
          ascension,
          mutatorId,
          weaponId,
          offerLevel,
          isUpgradeOffer,
          onSale,
          recipientMode,
        ) => {
          let sender = makeShopRun(senderFighter, seed, act, ascension, mutatorId);
          const priceScale =
            ascensionModifiers(ascension).shopPriceScale *
            dailyMutatorModifiers(mutatorId).shopPriceScale *
            (1 + (act - 1) * 0.12);

          // Put sender at Lv (offerLevel - 1) if testing an upgrade offer
          if (isUpgradeOffer) {
            const heldLv = Math.max(1, Math.min(MAX_WEAPON_LEVEL - 1, offerLevel - 1));
            sender = {
              ...sender,
              weapons: sender.weapons.includes(weaponId)
                ? sender.weapons
                : [...sender.weapons.slice(0, MAX_SUMMIT_WEAPONS - 1), weaponId],
              weaponLevels: { ...sender.weaponLevels, [weaponId]: heldLv },
            };
          }

          const upgradeBase = Math.round(52 * priceScale);
          const offerPrice = isUpgradeOffer
            ? onSale
              ? Math.max(25, Math.round(upgradeBase * 0.55))
              : upgradeBase
            : standaloneWeaponShopPrice(weaponId, offerLevel, priceScale, onSale);

          const syntheticOffer: SpireShopWeaponOffer = {
            weaponId,
            level: offerLevel,
            price: offerPrice,
            onSale,
            sold: false,
            locked: false,
            isUpgradeOffer,
          };
          sender = {
            ...sender,
            shop: { ...sender.shop!, weapons: [syntheticOffer] },
          };

          // Build recipient belt state
          let recipient = createSpireRun(recipientFighter, ascension, (seed ^ 0x55aa) >>> 0);
          if (recipientMode === 'empty') {
            recipient = { ...recipient, weapons: [], weaponLevels: {} };
          } else if (recipientMode === 'holds_low') {
            recipient = {
              ...recipient,
              weapons: [weaponId],
              weaponLevels: { [weaponId]: 1 },
            };
          } else if (recipientMode === 'holds_max') {
            recipient = {
              ...recipient,
              weapons: [weaponId],
              weaponLevels: { [weaponId]: MAX_WEAPON_LEVEL },
            };
          } else {
            // Full 6-weapon belt that does NOT contain weaponId
            const otherSix = ALL_ARMORY_WEAPON_IDS.filter(id => id !== weaponId).slice(
              0,
              MAX_SUMMIT_WEAPONS,
            );
            recipient = {
              ...recipient,
              weapons: otherSix,
              weaponLevels: Object.fromEntries(otherSix.map(id => [id, 2])),
            };
          }

          const partyLiquidBefore =
            sender.coins + recipient.coins + partyBeltSellValue(recipient);

          const gift = applyCoopShopGiftWeapon(sender, 0);
          expect(gift).not.toBeNull();
          const received = applyCoopReceivedWeaponGift(recipient, gift!.weaponId, gift!.level);

          // Check liquid coin + sellable asset conservation: gifting can NEVER mint net party gold
          const partyLiquidAfter =
            gift!.run.coins + received.run.coins + partyBeltSellValue(received.run);
          expect(partyLiquidAfter - partyLiquidBefore).toBeLessThanOrEqual(0);

          // Explicit full-belt fallback check: coins received strictly < coins spent
          if (received.applied === 'coins') {
            expect(received.bonusCoins).toBe(COOP_WEAPON_GIFT_FALLBACK_COINS);
            expect((received.bonusCoins ?? 0) - gift!.spent).toBeLessThan(0);
          }

          // Explicit immediate-sell check when recipient acquired a new weapon
          if (received.applied === 'added' && received.run.weapons.length >= 2) {
            const afterSell = shopSellWeapon(
              { ...received.run, phase: 'shop', shop: sender.shop },
              gift!.weaponId,
            );
            const netCoins =
              gift!.run.coins - sender.coins + (afterSell.coins - recipient.coins);
            expect(netCoins).toBeLessThan(0);
          }

          // Maxed Lv-5 upgrade offer MUST be rejected
          if (isUpgradeOffer) {
            const maxedSender: SpireRun = {
              ...sender,
              weaponLevels: { ...sender.weaponLevels, [weaponId]: MAX_WEAPON_LEVEL },
            };
            expect(applyCoopShopGiftWeapon(maxedSender, 0)).toBeNull();
          }
        },
      ),
      pbtParams({ numRuns: 100 }),
    );
  });

  it('guarantees every buildShopState offer in golden_bazaar + onSale is arbitrage-free when bought or gifted', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.integer({ min: 1, max: 5 }),
        arbWeaponLoadout(1, 5),
        (seed, fighter, act, loadout) => {
          let sender = makeShopRun(fighter, seed, act, 0, 'golden_bazaar');
          for (const item of loadout) {
            sender = grantSpireWeapon(sender, item.id, item.level);
          }
          const shop = buildShopState(sender, createRng((seed ^ 0x91e10da) >>> 0));
          sender = { ...sender, shop };

          const fullBeltIds = ALL_ARMORY_WEAPON_IDS.slice(0, MAX_SUMMIT_WEAPONS);
          const fullRecipient: SpireRun = {
            ...createSpireRun('Sly Fox', 0, seed ^ 7),
            weapons: fullBeltIds,
            weaponLevels: Object.fromEntries(fullBeltIds.map(id => [id, 2])),
          };

          for (let i = 0; i < shop.weapons.length; i++) {
            const offer = shop.weapons[i];
            if (!offer.isUpgradeOffer) {
              expect(offer.price).toBeGreaterThan(spireWeaponSellValue(offer.weaponId, offer.level));
            }
            const gift = applyCoopShopGiftWeapon(sender, i);
            if (!gift) continue;
            const rec = applyCoopReceivedWeaponGift(fullRecipient, gift.weaponId, gift.level);
            const delta =
              gift.run.coins +
              rec.run.coins +
              partyBeltSellValue(rec.run) -
              (sender.coins + fullRecipient.coins + partyBeltSellValue(fullRecipient));
            expect(delta).toBeLessThanOrEqual(0);
          }
        },
      ),
      pbtParams({ numRuns: 40 }),
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. CO-OP BUILD ROUND-TRIP & STALE phaseState ISOLATION LAW
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 4.0 L2 — 2. serializeSpireBuildForCoop & reconstructCoopRunFromSnapshot Soundness', () => {
  it('round-trips arbitrary 2–8P builds across all 14 fighters (incl. Glass Cannon), preserving floor, starter HP, endless & map cleanup', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbCoopPartySize,
        arbFighterName,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        fc.integer({ min: 1, max: 40 }),
        fc.boolean(),
        arbWeaponLoadout(1, 6),
        fc.constantFrom<CoopPhase>('map', 'preview', 'fight', 'reward', 'shop', 'campfire', 'event', 'treasure'),
        (seed, partySize, fighter, act, ascension, floor, useGlassCannon, loadout, targetPhase) => {
          let run = createSpireRun(fighter, ascension, seed);
          for (const item of loadout) {
            run = grantSpireWeapon(run, item.id, item.level);
          }
          const glassNode = SKILL_TREES[fighter].find(isGlassCannonNode);
          const skillNodes = useGlassCannon && glassNode ? [glassNode.id] : [];
          const maxH = useGlassCannon ? 1 : run.maxHearts;
          const curH = useGlassCannon ? 1 : Math.max(1, Math.min(maxH, maxH - (seed % 2)));

          run = {
            ...run,
            act,
            endless: act > 1,
            floor,
            hearts: curH,
            maxHearts: maxH,
            coins: 120 + (seed % 500),
            skillNodes,
            coopPartySize: partySize,
            coopRoomCode: 'PBT4',
          };

          const serialized = serializeSpireBuildForCoop(run);
          const peers: CoopPlayerInfo[] = [];
          for (let i = 0; i < partySize; i++) {
            const pFighter = i === 0 ? fighter : ALL_FIGHTER_NAMES[(seed + i) % ALL_FIGHTER_NAMES.length];
            peers.push(
              makeBasePlayer(`p${i}`, i === 0 ? 'host' : 'guest', pFighter, {
                // Outside live fights, leave DO hearts at default 5/5 to catch dead fallback bugs;
                // during active fights, DO `localPlayer.hearts` is authoritative live HP (so pass real curH/maxH).
                hearts: i === 0 && targetPhase === 'fight' ? curH : COOP_DEFAULT_MAX_HEARTS,
                maxHearts: i === 0 && targetPhase === 'fight' ? maxH : COOP_DEFAULT_MAX_HEARTS,
                ...(i === 0 ? { build: serialized } : {}),
              }),
            );
          }

          // Pick a real node on the target act map when entering non-map phases
          const probe = reconstructCoopRunFromSnapshot(
            makeCoopSnapshot(peers, { seed, ascension, act, floor: Math.max(1, floor - 2), phase: 'map' }),
            peers[0],
          );
          const wantedKind =
            targetPhase === 'shop' || targetPhase === 'campfire' || targetPhase === 'event' || targetPhase === 'treasure'
              ? targetPhase
              : 'skirmish';
          const targetNode =
            probe.map.nodes.find(n => n.kind === wantedKind) ?? probe.map.nodes[0];

          const snapFloor = Math.max(1, floor - 2);
          const snap = makeCoopSnapshot(peers, {
            seed,
            ascension,
            act,
            floor: snapFloor,
            phase: targetPhase,
            currentNodeId: targetNode.id,
          });

          const rebuilt = reconstructCoopRunFromSnapshot(snap, peers[0]);
          expect(rebuilt.fighter).toBe(fighter);
          expect(rebuilt.act).toBe(act);
          expect(rebuilt.endless).toBe(act > 1);
          expect(rebuilt.floor).toBeGreaterThanOrEqual(Math.max(snapFloor, floor));
          expect(rebuilt.coopPartySize).toBe(partySize);
          expect(rebuilt.weapons).toEqual(run.weapons);
          expect(rebuilt.weaponLevels).toEqual(run.weaponLevels);
          expect(rebuilt.coins).toBeGreaterThanOrEqual(run.coins);

          if (useGlassCannon && glassNode) {
            expect(rebuilt.maxHearts).toBe(1);
            expect(rebuilt.hearts).toBe(1);
          } else {
            expect(rebuilt.maxHearts).toBe(maxH);
            expect(rebuilt.hearts).toBe(curH);
          }

          if (targetPhase === 'map') {
            expect(rebuilt.phase).toBe('map');
            expect(rebuilt.activeEncounter).toBeNull();
            expect(rebuilt.prevNodeId).toBeNull();
          }

          // Early reconnect BEFORE SYNC_PLAYER_STATE (build = undefined, DO default 5/5):
          // must preserve real STARTER_KITS maxHearts/hearts for every fighter!
          const earlyPlayer = makeBasePlayer('p_early', 'guest', fighter, {
            hearts: COOP_DEFAULT_MAX_HEARTS,
            maxHearts: COOP_DEFAULT_MAX_HEARTS,
            build: undefined,
          });
          const earlySnap = makeCoopSnapshot([peers[0], earlyPlayer], {
            seed,
            ascension: 0,
            act: 1,
            floor: 1,
            phase: 'fight',
            currentNodeId: probe.map.nodes.find(n => n.row === 0)!.id,
          });
          const earlyRebuilt = reconstructCoopRunFromSnapshot(earlySnap, earlyPlayer);
          expect(earlyRebuilt.maxHearts).toBe(STARTER_KITS[fighter].maxHearts);
          expect(earlyRebuilt.hearts).toBe(STARTER_KITS[fighter].maxHearts);
        },
      ),
      pbtParams({ numRuns: 50 }),
    );
  });

  it('rejects stale build.phaseState from earlier nodes/acts on Final-Boss reward reconnect (prevents victory softlock)', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.boolean(),
        (seed, fighter, untaggedLegacy) => {
          // 1. Complete Floor 1 skirmish -> capture its reward phaseState (isActBoss: false)
          let run = createSpireRun(fighter, 0, seed);
          const f1Node = run.map.nodes.find(n => n.row === 0 && n.encounter)!;
          run = startSpireEncounter(selectSpireNode(run, f1Node.id));
          const dummyFight = createRun(
            spireEncounterToLevel(run, run.activeEncounter!),
            spireRunToVirtualSave(run),
            { seed, features: new Set(SPIRE_FIGHT_FEATURES), overrides: spireRunOverrides(run) },
          );
          const skirmishRewardRun = completeSpireBattle(run, {
            ...dummyFight,
            status: 'won',
            endReason: 'defeated',
            foeHp: 0,
          });
          expect(skirmishRewardRun.phase).toBe('reward');
          expect(skirmishRewardRun.reward?.isActBoss).toBe(false);

          const staleBuild = serializeSpireBuildForCoop(skirmishRewardRun);
          expect(staleBuild.phaseState).toMatchObject({
            nodeId: f1Node.id,
            act: 1,
          });

          const injectedBuild = untaggedLegacy
            ? { ...staleBuild, phaseState: { reward: skirmishRewardRun.reward } }
            : staleBuild;

          // 2. Reconnect on Act 1 Final Boss ('a1-r8-c1') in 'reward' phase with stale Floor-1 phaseState!
          const bossNode = run.map.nodes.find(n => n.kind === 'boss')!;
          const p1 = makeBasePlayer('p1', 'host', fighter, { build: injectedBuild });
          const p2 = makeBasePlayer('p2', 'guest', 'Sly Fox');
          const bossRewardSnap = makeCoopSnapshot([p1, p2], {
            seed,
            ascension: 0,
            act: FINAL_SUMMIT_ACT,
            floor: 9,
            phase: 'reward',
            currentNodeId: bossNode.id,
          });

          const rebuilt = reconstructCoopRunFromSnapshot(bossRewardSnap, p1);
          expect(rebuilt.phase).toBe('reward');
          expect(rebuilt.reward).not.toBeNull();
          // CRITICAL: stale Floor 1 skirmish reward MUST NOT hijack the Final Boss reward!
          expect(rebuilt.reward!.isActBoss).toBe(true);
          expect(rebuilt.reward!.nodeKind).toBe('boss');
          expect(rebuilt.reward!.weaponOptions).toEqual([]);
          expect(rebuilt.reward!.weaponClaimed).toBe(true);
          expect(rebuilt.reward!.skillClaimed).toBe(true);
          expect(rebuilt.reward!.evolutionClaimed).toBe(true);

          // 3. Matching (nodeId, act) phaseState IS preserved faithfully!
          const matchingSnap = makeCoopSnapshot([p1, p2], {
            seed,
            ascension: 0,
            act: 1,
            floor: 1,
            phase: 'reward',
            currentNodeId: f1Node.id,
          });
          const p1Tagged = makeBasePlayer('p1', 'host', fighter, { build: staleBuild });
          const rebuiltMatching = reconstructCoopRunFromSnapshot(matchingSnap, p1Tagged);
          expect(rebuiltMatching.reward).toEqual(skirmishRewardRun.reward);
        },
      ),
      pbtParams({ numRuns: 30 }),
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. CHALLENGE REALIZABILITY LAW (generateSpireChallenges + real createRun)
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 4.0 L2 — 3. Challenge Realizability Law', () => {
  it('never rolls impossible hintsLeft (0 starting hints or hint-disabling foes) or life-link explosions, and starts !failed at frame 0', () => {
    expect(weaponCanTriggerExplosions(getArmoryWeapon('life-link')!)).toBe(false);
    expect(weaponCanTriggerExplosions(getArmoryWeapon('blast-powder')!)).toBe(true);

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 2 }),
        fc.constantFrom<'generated' | 'reaper' | 'creeping_shadow'>(
          'generated',
          'reaper',
          'creeping_shadow',
        ),
        fc.boolean(),
        (seed, fighter, act, ascension, startingHints, sharpEyesTier, foeMode, lifeLinkOnly) => {
          let run = createSpireRun(fighter, ascension, seed);
          run = {
            ...run,
            act,
            endless: act > 1,
            startingHints,
            upgrades: {
              ...run.upgrades,
              ...(sharpEyesTier > 0 ? { sharp_eyes: sharpEyesTier } : {}),
            },
            ...(lifeLinkOnly
              ? { weapons: ['life-link'], weaponLevels: { 'life-link': 3 } }
              : {}),
          };

          const baseEnc = generateSpireEncounter({
            act,
            row: 2,
            kind: 'skirmish',
            ascension,
            rng: createRng((seed ^ 0x13579) >>> 0),
            id: `pbt-ch-${seed}`,
          });

          const enc: SpireEncounter =
            foeMode === 'reaper'
              ? {
                  ...baseEnc,
                  name: 'The Reaper',
                  foes: [{ ...baseEnc.foes[0], enemy: 'The Reaper', name: 'The Reaper' }],
                }
              : foeMode === 'creeping_shadow'
                ? {
                    ...baseEnc,
                    name: 'Creeping Shadow',
                    foes: [{ ...baseEnc.foes[0], enemy: 'Creeping Shadow', name: 'Creeping Shadow' }],
                  }
                : baseEnc;

          // Sweep 12 distinct RNG seeds per config so every mastery candidate has high probability of being sampled
          const level = spireEncounterToLevel(run, enc);
          const save = spireRunToVirtualSave(run);
          const overrides = spireRunOverrides(run);
          const fightRun = createRun(level, save, {
            seed,
            features: new Set(SPIRE_FIGHT_FEATURES),
            overrides,
          });
          const effectiveHints = startingHints + sharpEyesTier;
          const hintsDisabled = Boolean(fightRun.foe.getUIModifiers().disableManualHint);

          for (let k = 0; k < 12; k++) {
            const challenges = generateSpireChallenges(
              run,
              enc,
              createRng((seed + k * 7919) >>> 0),
            );
            for (const ch of challenges) {
              if (effectiveHints < 1 || hintsDisabled) {
                expect(ch.challenge.kind).not.toBe('hintsLeft');
              }
              if (lifeLinkOnly) {
                expect(ch.challenge.kind).not.toBe('explosions');
              }
              // Frame-0 realizability check against the real initialized combat RunState
              const prog = evaluateChallenge(fightRun, ch.challenge);
              expect(prog.failed).toBe(false);
            }
          }
        },
      ),
      pbtParams({ numRuns: 35 }),
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. ENDLESS SCALING, actThemeFor, DAILY MATRIX, SHARE URL & BATTLE IDEMPOTENCE
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 4.0 L2 — 4. Endless Scaling, actThemeFor, Daily Matrix, Share URLs & completeSpireBattle', () => {
  it('preserves safe-integer HP <= COOP_MAX_BOSS_HP and strict Row0 < Row6 < Elite < Boss across Acts 1–20 × Asc 0–20 × 1–8P', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        arbPartySize,
        (act, ascension, partySize) => {
          const r0 = expectedSpireEncounterBudget({ act, row: 0, kind: 'skirmish', ascension });
          const r6 = expectedSpireEncounterBudget({ act, row: 6, kind: 'skirmish', ascension });
          const elite = expectedSpireEncounterBudget({ act, row: 6, kind: 'elite', ascension });
          const boss = expectedSpireEncounterBudget({ act, row: 8, kind: 'boss', ascension });
          const nextBoss = expectedSpireEncounterBudget({ act: act + 1, row: 8, kind: 'boss', ascension });

          for (const hp of [r0.hp, r6.hp, elite.hp, boss.hp, nextBoss.hp]) {
            expect(Number.isSafeInteger(hp)).toBe(true);
            expect(hp).toBeGreaterThanOrEqual(1);
            expect(hp).toBeLessThanOrEqual(MAX_SAFE_ENDLESS_HP);

            const partyHp = scaleFoeHpForParty(hp, partySize);
            expect(Number.isSafeInteger(partyHp)).toBe(true);
            expect(partyHp).toBeLessThanOrEqual(COOP_MAX_BOSS_HP);
          }

          // Strict tier ordering in 1P, scaled 1–8P, AND after wire protocol START_FIGHT clamp
          const wireClamp = (hp: number): number => {
            const parsed = parseClientMessage({
              type: 'START_FIGHT',
              nodeId: `a${act}-r8-c1`,
              foeName: 'Titan',
              bossMaxHp: scaleFoeHpForParty(hp, partySize),
            });
            expect(parsed?.type).toBe('START_FIGHT');
            return parsed && parsed.type === 'START_FIGHT' ? parsed.bossMaxHp : 0;
          };

          expect(r6.hp).toBeGreaterThan(r0.hp);
          expect(elite.hp).toBeGreaterThan(r6.hp);
          expect(boss.hp).toBeGreaterThan(elite.hp);
          expect(nextBoss.hp).toBeGreaterThan(boss.hp);

          expect(wireClamp(r6.hp)).toBeGreaterThan(wireClamp(r0.hp));
          expect(wireClamp(elite.hp)).toBeGreaterThan(wireClamp(r6.hp));
          expect(wireClamp(boss.hp)).toBeGreaterThan(wireClamp(elite.hp));
          expect(wireClamp(nextBoss.hp)).toBeGreaterThan(wireClamp(boss.hp));

          if (ascension === 0) {
            const nextStart = expectedSpireEncounterBudget({
              act: act + 1,
              row: 0,
              kind: 'skirmish',
              ascension: 0,
            });
            expect(nextStart.hp).toBeGreaterThan(boss.hp);
          }
        },
      ),
      pbtParams({ numRuns: 80 }),
    );

    // Extreme deep Endless (Act 50, 999) still never overflows MAX_SAFE_INTEGER or inverts Boss < Elite
    for (const extremeAct of [50, 100, 999]) {
      const r6 = expectedSpireEncounterBudget({ act: extremeAct, row: 6, kind: 'skirmish', ascension: 20 });
      const elite = expectedSpireEncounterBudget({ act: extremeAct, row: 6, kind: 'elite', ascension: 20 });
      const boss = expectedSpireEncounterBudget({ act: extremeAct, row: 8, kind: 'boss', ascension: 20 });
      expect(Number.isSafeInteger(scaleFoeHpForParty(boss.hp, 8))).toBe(true);
      expect(scaleFoeHpForParty(boss.hp, 8)).toBeLessThanOrEqual(COOP_MAX_BOSS_HP);
      expect(boss.hp).toBeGreaterThan(elite.hp);
      expect(elite.hp).toBeGreaterThan(r6.hp);
    }
  });

  it('actThemeFor never crashes on 0, negative, NaN, Infinity, or deep Endless acts', () => {
    const hostileActs = [0, -1, -999, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0.5, 1, 2, 3, 4, 20, 500];
    for (const act of hostileActs) {
      const theme = actThemeFor(act);
      expect(theme.title.length).toBeGreaterThan(0);
      expect(theme.subtitle.length).toBeGreaterThan(0);
      expect(['woods', 'canyon', 'peaks', 'summit']).toContain(theme.biome);
    }
  });

  it('validates the full 14 Fighters × 7 Daily Mutator States × 21 Ascensions matrix cleanly', () => {
    for (const fighter of ALL_FIGHTER_NAMES) {
      for (const mutatorId of ALL_MUTATOR_IDS) {
        for (let ascension = 0; ascension <= MAX_ASCENSION; ascension++) {
          const run = createSpireRun(
            fighter,
            ascension,
            20260417 + ascension,
            mutatorId ? { daily: { dateKey: '2026-04-17', mutatorId } } : undefined,
          );
          expect(run.maxHearts).toBeGreaterThanOrEqual(3);
          expect(run.hearts).toBe(run.maxHearts);
          expect(run.coins).toBeGreaterThanOrEqual(20);
          expect(run.startingHints).toBeGreaterThanOrEqual(1);
          expect(run.startingGraces).toBeGreaterThanOrEqual(1);
          expect(run.weapons).toHaveLength(1);
          expect(run.map.rows).toBe(9);
          expect(run.map.nodes.some(n => n.kind === 'boss')).toBe(true);
        }
      }
    }
  });

  it('enforces valid calendar dates in parseShareUrlParams and finite share cards on NaN/Infinity seeds', () => {
    // Hostile impossible calendar dates MUST be rejected (both dailyDate and daily omitted!)
    const impossibleDates = [
      '2026-02-29', // non-leap year
      '2026-02-30',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-99-99',
      '0000-00-00',
    ];
    for (const bad of impossibleDates) {
      expect(isValidDateKey(bad)).toBe(false);
      const parsed = parseShareUrlParams(`?mode=summit&daily=${bad}`);
      expect(parsed.dailyDate).toBeUndefined();
      expect(parsed.daily).toBeUndefined();
    }
    // Valid leap day passes
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(parseShareUrlParams('?mode=summit&daily=2024-02-29')).toMatchObject({
      mode: 'summit',
      daily: true,
      dailyDate: '2024-02-29',
    });

    // Randomized valid share URL round-trip + hostile NaN/Infinity share card sanitization
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -42, 0),
        (seed, fighter, ascension, badSeed) => {
          const summitUrl = buildSummitShareUrl({ seed, fighter, ascension });
          const parsedSummit = parseShareUrlParams(summitUrl);
          expect(parsedSummit.mode).toBe('summit');
          expect(parsedSummit.seedNumeric).toBe(seed);
          expect(parsedSummit.fighter).toBe(fighter);
          if (ascension > 0) expect(parsedSummit.ascension).toBe(ascension);

          const advUrl = buildAdventureShareUrl({ levelId: '2-5', seed });
          const parsedAdv = parseShareUrlParams(advUrl);
          expect(parsedAdv.mode).toBe('adventure');
          expect(parsedAdv.levelId).toBe('2-5');
          expect(parsedAdv.seedNumeric).toBe(seed);

          const hostileSummitCard = formatSummitShareCard({
            seed: badSeed,
            fighter,
            ascension: badSeed,
            act: badSeed,
            floor: badSeed,
            floorsCleared: badSeed,
            victory: false,
            peakDpm: badSeed,
            biggestHit: badSeed,
            parries: badSeed,
            perfectParries: badSeed,
            evolutionsForged: badSeed,
          });
          expect(hostileSummitCard).not.toMatch(/NaN|Infinity|undefined/);

          const hostileAdvCard = formatAdventureShareCard({
            levelId: '1-5',
            levelName: 'Meadow',
            stars: badSeed,
            biggestHit: badSeed,
            dpm: badSeed,
            seed: badSeed,
          });
          expect(hostileAdvCard).not.toMatch(/NaN|Infinity|undefined/);
        },
      ),
      pbtParams({ numRuns: 30 }),
    );
  });

  it('completeSpireBattle is strictly idempotent (never double-credits coins/stats/slotPower) and heavy_hitter event copy matches upgrade math', () => {
    fc.assert(
      fc.property(arbSeed, arbFighterName, fc.boolean(), (seed, fighter, won) => {
        let run = createSpireRun(fighter, 0, seed);
        const eliteNode = run.map.nodes.find(n => n.kind === 'elite')!;
        run = startSpireEncounter(
          selectSpireNode(
            {
              ...run,
              currentNodeId: null,
              map: {
                ...run.map,
                nodes: run.map.nodes.map(n => (n.id === eliteNode.id ? { ...n, row: 0 } : n)),
              },
            },
            eliteNode.id,
          ),
        );
        const dummyRun: RunState = {
          ...createRun(
            spireEncounterToLevel(run, run.activeEncounter!),
            spireRunToVirtualSave(run),
            { seed, features: new Set(SPIRE_FIGHT_FEATURES), overrides: spireRunOverrides(run) },
          ),
          status: won ? 'won' : 'lost',
          endReason: won ? 'defeated' : 'hearts',
          foeHp: won ? 0 : 100,
          hearts: won ? run.hearts : 0,
          totalDamage: 500,
          biggestHit: 120,
          matches: 10,
          coins: 40,
        };

        const once = completeSpireBattle(run, dummyRun);
        const twice = completeSpireBattle(once, dummyRun);
        expect(twice).toBe(once);
        expect(twice.coins).toBe(once.coins);
        expect(twice.stats.floorsCleared).toBe(once.stats.floorsCleared);
        expect(twice.stats.totalDamage).toBe(once.stats.totalDamage);
        expect(twice.summitSlotPower).toBe(once.summitSlotPower);
      }),
      pbtParams({ numRuns: 25 }),
    );

    // Heavy Hitter event copy parity (+1 tier => +2 dmg, +2 tiers => +4 dmg)
    const heavy = getUpgrade('heavy_hitter');
    const dmg1 = heavy.bonusDamage!(1);
    const dmg2 = heavy.bonusDamage!(2);
    expect(dmg1).toBe(2);
    expect(dmg2).toBe(4);

    const checkEventCopy = (eventId: string, optionId: string, expectedText: string) => {
      const base = createSpireRun('Orange Tabby', 0, 12345);
      const evRun: SpireRun = {
        ...base,
        phase: 'event',
        event: { eventId, resolved: false },
      };
      const res = chooseEventOption(evRun, optionId);
      expect(res.event?.outcomeText).toContain(expectedText);
    };

    checkEventCopy('cursed_anvil', 'salvage', `+${dmg1} flat damage`);
    checkEventCopy('echoing_cavern', 'strike', `+${dmg1} flat damage`);
    checkEventCopy('bounty_camp', 'spar', `+${dmg2} flat damage`);
    checkEventCopy('prism_obelisk', 'prism_shard', `+${dmg2} flat match damage`);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. buildSummitRecap 1–8P CREW & HUNGARIAN NaN-SAFETY LAW
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 4.0 L2 — 5. buildSummitRecap 1–8P Crew & NaN/Infinity Safety Law', () => {
  it('assigns unique titles across 1–8P crews and preserves teammate stats when coopComparison is omitted', () => {
    fc.assert(
      fc.property(
        arbSeed,
        fc.integer({ min: 1, max: 8 }),
        fc.array(fc.integer({ min: 50, max: 50_000 }), { minLength: 8, maxLength: 8 }),
        fc.array(fc.integer({ min: 1, max: 200 }), { minLength: 8, maxLength: 8 }),
        (seed, crewSize, damages, setsArr) => {
          const localFighter = ALL_FIGHTER_NAMES[seed % ALL_FIGHTER_NAMES.length];
          const localRun: SpireRun = {
            ...createSpireRun(localFighter, 0, seed),
            phase: 'victory',
            coopPartySize: crewSize as SpireCoopPartySize,
            stats: {
              ...createSpireRun(localFighter, 0, seed).stats,
              floorsCleared: 9,
              totalDamage: damages[0],
              totalSets: setsArr[0],
              biggestHit: Math.max(10, Math.round(damages[0] / 4)),
            },
          };

          const coopPlayers: CoopPlayerInfo[] = [];
          const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {};

          for (let i = 0; i < crewSize; i++) {
            const pid = `p${i}`;
            const f = ALL_FIGHTER_NAMES[(seed + i) % ALL_FIGHTER_NAMES.length];
            const useBreakdownForDmg = i % 2 === 1;
            coopPlayers.push(
              makeBasePlayer(pid, i === 0 ? 'host' : 'guest', f, {
                name: `Climber${i + 1}`,
                build: {
                  fighter: f,
                  hearts: 5,
                  maxHearts: 5,
                  coins: 100,
                  weapons: [STARTER_KITS[f].starterWeapon],
                  weaponLevels: { [STARTER_KITS[f].starterWeapon]: 3 },
                  skillNodes: [],
                  stats: {
                    totalDamage: useBreakdownForDmg ? 0 : damages[i],
                    totalSets: setsArr[i],
                    biggestHit: Math.round(damages[i] / 5),
                    parries: i,
                    perfectParries: i % 2,
                  },
                },
              }),
            );
            if (useBreakdownForDmg) {
              coopBreakdowns[pid] = {
                totalDamage: damages[i],
                durationMs: 60_000,
                xAxisMode: 'time',
                headline: 'Big fight',
                sources: [],
                points: [],
                crescendoBeats: [],
              };
            }
          }

          // Omit coopComparison entirely so non-local teammates MUST fall back to breakdown / build.stats!
          const recap = buildSummitRecap({
            run: localRun,
            localPlayerName: 'Climber1',
            coopPlayers: crewSize >= 2 ? coopPlayers : undefined,
            coopBreakdowns: crewSize >= 2 ? coopBreakdowns : undefined,
          });

          expect(recap.crew).toHaveLength(crewSize);
          // Every crew member gets a strictly distinct title!
          const titles = recap.crew.map(c => c.title);
          expect(new Set(titles).size).toBe(crewSize);

          if (crewSize >= 2) {
            for (let i = 1; i < crewSize; i++) {
              const member = recap.crew.find(c => c.id === `p${i}`)!;
              expect(member).toBeDefined();
              // Must NOT be zeroed out by a dead ?? chain!
              expect(member.totalDamage).toBe(damages[i]);
              expect(member.sets).toBe(setsArr[i]);
            }
          }
        },
      ),
      pbtParams({ numRuns: 30 }),
    );
  });

  it('never hangs in assignUniqueTitles or emits NaN on hostile NaN/Infinity/1e308 recap metrics', () => {
    const hostileValues = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e308, -1e308];
    const base = createSpireRun('Orange Tabby', 0, 999);
    const hostileRun: SpireRun = {
      ...base,
      phase: 'victory',
      coopPartySize: 8,
      stats: {
        ...base.stats,
        floorsCleared: 9,
        totalDamage: Number.NaN,
        totalSets: Number.POSITIVE_INFINITY,
        biggestHit: Number.NaN,
        peakDpm: Number.POSITIVE_INFINITY,
        parries: Number.NaN,
        perfectParries: Number.NEGATIVE_INFINITY,
        evolutionsForged: Number.NaN,
      },
    };

    const coopPlayers: CoopPlayerInfo[] = Array.from({ length: 8 }, (_, i) => {
      const h = hostileValues[i % hostileValues.length];
      const f = ALL_FIGHTER_NAMES[i];
      return makeBasePlayer(`p${i}`, i === 0 ? 'host' : 'guest', f, {
        name: `Hostile${i}`,
        combo: h,
        build: {
          fighter: f,
          hearts: 5,
          maxHearts: 5,
          coins: 100,
          weapons: [STARTER_KITS[f].starterWeapon],
          weaponLevels: { [STARTER_KITS[f].starterWeapon]: 2 },
          skillNodes: [],
          stats: {
            totalDamage: h,
            totalSets: h,
            biggestHit: h,
            parries: h,
            perfectParries: h,
            peakDpm: h,
          },
          highlights: {
            biggestHit: h,
            maxCombo: h,
            maxCleanStreak: h,
            parries: h,
            perfectParries: h,
            heals: h,
            shields: h,
            rainbows: h,
            overkillDamage: h,
            mistakes: h,
            clutchWins: h,
            evolutionsForged: h,
            fastestSetMs: h,
            elapsedMs: h,
          },
        },
      });
    });

    const recap = buildSummitRecap({
      run: hostileRun,
      localPlayerName: 'Hostile0',
      coopPlayers,
      coopComparison: {
        mode: 'climb',
        durationMs: Number.NaN,
        players: coopPlayers.map((p, i) => ({
          playerId: p.playerId,
          name: p.name,
          fighter: p.fighter,
          isLocal: i === 0,
          totalDamage: hostileValues[i % hostileValues.length],
          sets: hostileValues[(i + 1) % hostileValues.length],
          color: '#F5B800',
        })),
        points: [],
      },
    });

    expect(recap.crew).toHaveLength(8);
    expect(new Set(recap.crew.map(c => c.title)).size).toBe(8);
    for (const member of recap.crew) {
      expect(Number.isFinite(member.totalDamage)).toBe(true);
      expect(member.totalDamage).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(member.sets)).toBe(true);
      expect(member.sets).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(member.damageSharePct)).toBe(true);
      expect(member.title).toBeTruthy();
      expect(member.compliment).not.toMatch(/NaN|Infinity/);
    }
    // Verify createEmptySynergyCounters helper remains clean
    expect(createEmptySynergyCounters().burn).toBe(0);
  });
});
