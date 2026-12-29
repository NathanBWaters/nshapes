/**
 * Gate D Telemetry & Co-Op Bugfix Unit Tests (`__tests__/labAnalyticsGateD.test.ts`).
 *
 * Verifies:
 *  1. All 6 Gate D blind spots are emitted cleanly on the SINGLE wide `fight_ended` event
 *     (zero extra PostHog events, completely independent of the 8 KB `lab_fight_recording` cap).
 *  2. Host-authoritative Co-Op `dread-banner` boss HP scaling (`computeCoopFloorBossHp`),
 *     Peak Boss Phase-2 damage clamping (`clampCoopBossPhaseDamage`), and party-size time-delta
 *     scaling (`scaleCoopPartyTimeDelta`).
 */
import { act, renderHook } from '@testing-library/react-native';
import { storage } from '@/utils/storage';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  flush,
} from '@/analytics/posthog';
import { scaleCoopPartyTimeDelta, type CoopPlayerInfo } from '@/coop/protocol';
import { buildLabFightEventProps, commitLabFight, stageLabFight } from '@/lab/analytics';
import {
  buyLabShopOffer,
  createLabRunForFighter,
  enterLabShop,
  findValidLabSets,
  LAB_FINAL_FLOOR,
  LAB_MAX_RETRIES,
  rerollLabShop,
  resolveLabMatch,
  retryLabFloor,
  startLabFloor,
} from '@/lab/engine';
import { MAX_LAB_RECORDING_BYTES } from '@/lab/replay';
import {
  clampCoopBossPhaseDamage,
  computeCoopBossPhaseFloor,
  computeCoopFloorBossHp,
  computeCoopPersonalDmgShare,
  serializeLabBuildForCoop,
  useCoopLab,
} from '@/lab/useCoopLab';
import type { LabDeckCard, LabFightState, LabRunState } from '@/lab/types';
import {
  makeCoopFightSnapshot,
  makeCoopPlayer,
  makeCoopRoomSnapshot,
  MockCoopClient,
} from './testUtils/coopSpireTestHarness';

jest.mock('@/utils/storage', () => {
  const mem = new Map<string, string>();
  return {
    storage: {
      getString: (k: string) => mem.get(k),
      set: (k: string, v: string) => void mem.set(k, v),
      remove: (k: string) => void mem.delete(k),
    },
  };
});

const fetchMock = jest.fn();

beforeAll(() => {
  __enableAnalyticsForTests();
  (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
});

beforeEach(() => {
  __resetAnalyticsForTests();
  storage.remove('analytics_queue');
  storage.remove('analytics_opt_out');
  storage.remove('analytics_player_profile');
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200 });
});

describe('Gate D Telemetry on single fight_ended event', () => {
  it('closes all 6 blind spots independently of the 8 KB recording cap and emits exactly one event', async () => {
    const base = createLabRunForFighter('Monkey', 9191);
    const deck = [...(base.deck ?? [])];
    // Trim 5 cards and mutate distinct deck cards so every lab_deck_mods counter is non-zero
    const trimmedDeck: LabDeckCard[] = deck.slice(5).map((c, idx) => {
      if (idx === 0) return { ...c, material: 'glass', holo: true };
      if (idx === 1) return { ...c, material: 'gold', stamps: ['oil'] };
      if (idx === 2) return { ...c, material: 'steel' };
      if (idx === 3) return { ...c, stickyCharges: 2, stamps: ['sticky'] };
      if (idx === 4) return { ...c, wildMask: { color: true }, retriggerCount: 2, stamps: ['retrigger', 'powder'] };
      return c;
    });

    const enrichedRun: LabRunState = {
      ...base,
      floor: 5,
      retriesLeft: 1,
      deck: trimmedDeck,
      boardSlotStamps: ['none', 'echo_well', 'none', 'echo_well'],
      weapons: ['magnet', 'pinata', 'crossbow-sight'],
      evolvedWeapons: ['magnet', 'pinata'],
      evolvedBranches: { pinata: 'B', magnet: 'A' },
      weaponSlots: [
        { uid: 'w1', id: 'magnet', evolvedBranch: 'A', unionPartnerId: 'card-lasso', unionId: 'union-bounty-corral', unionName: 'Bounty Corral' },
        { uid: 'w2', id: 'pinata', evolvedBranch: 'B', unionPartnerId: 'pinata', unionId: 'union-self-pinata', unionName: 'Super Piñata' },
        { uid: 'w3', id: 'crossbow-sight' },
      ],
      stats: {
        ...base.stats,
        shopBuys: 6,
        shopRerolls: 3,
        retriesUsed: 1,
        shopFunnel: {
          visits: 4,
          offersSeen: 20,
          archOffersSeen: 9,
          nonSigRelicsSeen: 10,
          craftsSeen: 4,
          buys: 6,
          archBuys: 4,
          rerolls: 3,
          freeRerolls: 1,
          whiffShops: 1,
          chestsOpened: 2,
          _sawArchThisVisit: true,
        },
        shopOffers: {
          lastShop: Array.from({ length: 40 }, (_, i) => `offer-${i}`),
          lastChest: Array.from({ length: 10 }, (_, i) => `chest-${i}`),
          offeredRunItems: Array.from({ length: 60 }, (_, i) => `run-item-${i}`),
        },
      },
    };

    const started = startLabFloor(enrichedRun);
    // Construct 15 positive damage sources + 1 zero entry to test top-12 truncation and archetype aggregation
    const sourceDamage: Record<string, number> = {
      board: 2000,
      'weapon:magnet': 1500.4,
      'weapon:crossbow-sight': 900.2,
      'weapon:pinata': 600,
      'relic:sticky-shrapnel': 300,
      'weapon:prismatic-ray': 250,
      'weapon:blast-powder': 200,
      'weapon:flint-spark': 180,
      'weapon:overvolt-coil': 160,
      'weapon:echo-stone': 140,
      'weapon:field-stone': 120,
      'weapon:link-stone': 100,
      'weapon:golden-goose': 80,
      'weapon:aegis-ward': 60,
      'weapon:twin-seed': 40,
      'relic:zero-source': 0,
    };
    const fight: LabFightState = {
      ...started.fight,
      elapsedMs: 42_000,
      matches: 14,
      damageDealt: 6630,
      foeMaxHp: 12_000,
      foeHp: 0,
      peakBoardMarks: 5,
      sourceDamage,
      sourceTriggers: { 'weapon:magnet': 12, 'weapon:pinata': 6 },
    };

    // Oversized (> 8 KB) recording gets dropped, yet Gate D fields MUST remain present!
    const oversizedRecording = 'x'.repeat(MAX_LAB_RECORDING_BYTES + 256);
    const props = buildLabFightEventProps(started.run, fight, {
      fightId: 'gate-d-coop-f5',
      outcome: 'won',
      endReason: 'ko',
      isCoop: true,
      coopPartySize: 3,
      coopPartnerHeroes: ['Chill Capybara', 'Emperor Penguin'],
      recording: oversizedRecording,
    });

    // Recording dropped for exceeding 8 KB
    expect('lab_fight_recording' in props).toBe(false);

    // 1. Shop offers & funnel (bounded + stripped internal flag)
    expect(props.lab_shop_offers.lastShop).toHaveLength(32);
    expect(props.lab_shop_offers.lastChest).toHaveLength(6);
    expect(props.lab_shop_offers.offeredRunItems).toHaveLength(48);
    expect(props.lab_shop_funnel).not.toBeNull();
    expect('_sawArchThisVisit' in (props.lab_shop_funnel as Record<string, unknown>)).toBe(false);
    expect(props.lab_shop_funnel?.whiffShops).toBe(1);
    expect(props.lab_shop_whiff_shops).toBe(1);
    expect(props.lab_shop_arch_offer_rate).toBe(0.45);

    // 2. Evolved branches (map + sorted HogQL array) + fused unionPartnerId credit in weapons[]
    expect(props.lab_evolved_branches).toEqual({ pinata: 'B', magnet: 'A' });
    expect(props.lab_evolved_branch_list).toEqual(['magnet:A', 'pinata:B']);
    expect(props.weapons).toContain('card-lasso');
    expect(props.weapons).toContain('magnet');
    expect(props.weapons.filter(w => w === 'pinata')).toHaveLength(2);

    // 3. Unions forged (both cross-unions and self-fusions)
    expect(props.lab_unions_forged).toEqual(['union-bounty-corral', 'union-self-pinata']);

    // 4. Top-12 source damage + top-5 archetype shares + top non-base primary archetype
    expect(Object.keys(props.lab_source_damage)).toHaveLength(12);
    expect(props.lab_source_damage['weapon:magnet']).toBe(1500);
    expect(props.lab_source_damage['weapon:twin-seed']).toBeUndefined();
    expect(props.lab_source_damage['relic:zero-source']).toBeUndefined();
    expect(Object.keys(props.lab_archetype_shares).length).toBeLessThanOrEqual(5);
    expect(props.lab_primary_archetype).toBe('marks');
    expect(props.lab_archetype_shares.marks).toBeGreaterThan(props.lab_archetype_shares.pinata_sticky);

    // 5. Deck mods + echo wells + peak board marks
    expect(props.lab_deck_mods.size).toBe(76);
    expect(props.lab_deck_mods.trimmed).toBe(5);
    expect(props.lab_deck_mods.glass).toBe(1);
    expect(props.lab_deck_mods.gold).toBe(1);
    expect(props.lab_deck_mods.holo).toBe(1);
    expect(props.lab_deck_mods.steel).toBe(1);
    expect(props.lab_deck_mods.sticky).toBe(1);
    expect(props.lab_deck_mods.wilds).toBe(1);
    expect(props.lab_deck_mods.retriggers).toBe(2);
    expect(props.lab_deck_mods.popOffs).toBe(2);
    expect(props.lab_deck_mods.echoWells).toBe(2);
    expect(props.lab_deck_mods.peakBoardMarks).toBe(5);

    // 6. Co-op context & retries
    expect(props.lab_coop_context).toEqual({
      isCoop: true,
      partySize: 3,
      personalDmgShare: Math.round((6630 / 12_000) * 1000) / 1000,
      partnerHeroes: ['Chill Capybara', 'Emperor Penguin'],
      retriesUsed: 1,
    });
    expect(props.lab_coop_dmg_share).toBe(Math.round((6630 / 12_000) * 1000) / 1000);
    expect(props.lab_retries_used).toBe(1);

    // Single wide fight_ended event emitted on flush
    stageLabFight(started.run, fight, {
      fightId: 'gate-d-coop-f5',
      outcome: 'won',
      endReason: 'ko',
      isCoop: true,
      coopPartySize: 3,
      coopPartnerHeroes: ['Chill Capybara', 'Emperor Penguin'],
    });
    expect(commitLabFight('gate_d_test')).toBe(true);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.batch).toHaveLength(1);
    expect(body.batch[0].event).toBe('fight_ended');
    expect(body.batch[0].properties.lab_primary_archetype).toBe('marks');
  });

  it('defaults solo co-op context cleanly and derives retriesUsed from LAB_MAX_RETRIES - retriesLeft when stats.retriesUsed is absent', () => {
    const base = createLabRunForFighter('Corgi', 1234);
    const { retriesUsed: _omit, ...legacyStats } = base.stats;
    const started = startLabFloor({ ...base, retriesLeft: LAB_MAX_RETRIES - 2, stats: legacyStats });
    const props = buildLabFightEventProps(started.run, started.fight, {
      outcome: 'lost',
      endReason: 'timeout',
    });

    expect(props.lab_is_coop).toBe(false);
    expect(props.lab_coop_party_size).toBe(1);
    expect(props.lab_coop_dmg_share).toBeNull();
    expect(props.lab_retries_used).toBe(2);
    expect(props.lab_coop_context).toEqual({
      isCoop: false,
      partySize: 1,
      personalDmgShare: null,
      partnerHeroes: [],
      retriesUsed: 2,
    });
    expect(props.lab_shop_whiff_shops).toBe(0);
    expect(props.lab_shop_arch_offer_rate).toBeNull();
    expect(props.lab_primary_archetype).toBe('base');
  });

  it('captures live engine Gate D hooks end-to-end across shop visits, rerolls, buys, fights, and floor retries without double-counting', () => {
    // Monkey starts with clone-mirror + magnet -> real board marks >= 2
    let run = createLabRunForFighter('Monkey', 4242);
    run = { ...run, coins: 200, floor: 2 };
    run = enterLabShop(run);
    run = rerollLabShop(run);
    const offerIdx = run.shop?.offers.findIndex(o => !o.sold && o.kind !== 'craft' && o.kind !== 'dare') ?? -1;
    if (offerIdx >= 0) {
      run = buyLabShopOffer(run, offerIdx);
    }

    const started = startLabFloor(run);
    const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
    expect(sets.length).toBeGreaterThan(0);
    const afterMatch = resolveLabMatch(started.run, { ...started.fight, elapsedMs: 5_000 }, sets[0]);
    expect(afterMatch.valid).toBe(true);

    const props = buildLabFightEventProps(afterMatch.run, afterMatch.fight, {
      outcome: 'lost',
      endReason: 'timeout',
    });

    expect(props.lab_shop_offers.lastShop.length).toBeGreaterThan(0);
    expect(props.lab_shop_funnel).not.toBeNull();
    expect(props.lab_shop_funnel!.visits).toBe(1);
    expect(props.lab_shop_funnel!.offersSeen).toBeGreaterThanOrEqual(4);
    expect(props.lab_shop_funnel!.rerolls).toBe(1);
    expect('_sawArchThisVisit' in (props.lab_shop_funnel as Record<string, unknown>)).toBe(false);
    expect(props.lab_deck_mods.peakBoardMarks).toBeGreaterThanOrEqual(2);
    expect(Object.keys(props.lab_source_damage).length).toBeGreaterThan(0);
    expect(props.lab_retries_used).toBe(0);

    // Retrying the floor increments retriesUsed and does NOT double-count shop visits/offers
    const retried = retryLabFloor({ ...afterMatch.run, phase: 'defeat' });
    expect(retried).not.toBeNull();
    const retryProps = buildLabFightEventProps(retried!.run, retried!.fight, {
      outcome: 'won',
      endReason: 'ko',
    });
    expect(retryProps.lab_retries_used).toBe(1);
    expect(retryProps.lab_shop_funnel?.visits).toBe(1);
    expect(retryProps.lab_shop_funnel?.offersSeen).toBe(props.lab_shop_funnel?.offersSeen);
  });

  it('keeps Host-authoritative Co-Op dread-banner HP identical across engine startLabFloor without double-multiplying', () => {
    const baseRun = createLabRunForFighter('Orange Tabby', 5555);
    const soloEnemy = startLabFloor({ ...baseRun, relics: [] }).fight.enemy;
    const hostAuthoritativeHp = computeCoopFloorBossHp(
      soloEnemy.hp,
      [
        makeCoopPlayer({ playerId: 'p1', role: 'host', fighter: 'Orange Tabby' }),
        makeCoopPlayer({ playerId: 'p2', role: 'guest', fighter: 'Sly Fox' }),
      ],
      'p1',
      ['dread-banner'],
    );
    // 2P with 1 dread-banner: enemy.hp * 2.2 (exact single-source-of-truth)
    expect(hostAuthoritativeHp).toBe(Math.round(soloEnemy.hp * 2.2));
    // Passing foeMaxHpOverride into startLabFloor for BOTH the holder and non-holder yields identical foeMaxHp!
    const holderFight = startLabFloor(
      { ...baseRun, relics: ['dread-banner'] },
      { foeMaxHpOverride: hostAuthoritativeHp, coopPartySize: 2 },
    ).fight;
    const allyFight = startLabFloor(
      { ...baseRun, relics: [] },
      { foeMaxHpOverride: hostAuthoritativeHp, coopPartySize: 2 },
    ).fight;
    expect(holderFight.foeMaxHp).toBe(hostAuthoritativeHp);
    expect(allyFight.foeMaxHp).toBe(hostAuthoritativeHp);
  });

  it('clamps overkill lab_coop_dmg_share to [0, 1] and prefers authoritative server damageByPlayer equity', () => {
    const base = createLabRunForFighter('Emperor Penguin', 8181);
    const started = startLabFloor(base);
    // Huge overkill hit: 28,000 dmg on 10,000 HP boss MUST clamp to 1.0 (never 2.8!)
    const overkillFight: LabFightState = {
      ...started.fight,
      damageDealt: 28_000,
      foeMaxHp: 10_000,
      foeHp: 0,
    };
    const clampedProps = buildLabFightEventProps(started.run, overkillFight, {
      outcome: 'won',
      endReason: 'ko',
      isCoop: true,
      coopPartySize: 2,
      coopPartnerHeroes: ['Corgi'],
    });
    expect(clampedProps.lab_coop_dmg_share).toBe(1);
    expect(clampedProps.lab_coop_context.personalDmgShare).toBe(1);

    // Server damageByPlayer equity splits 6k vs 18k cleanly into 0.25 vs 0.75 (sum === 1.0!)
    const p1Share = computeCoopPersonalDmgShare({ p1: 6_000, p2: 18_000 }, 'p1', 28_000, 10_000);
    const p2Share = computeCoopPersonalDmgShare({ p1: 6_000, p2: 18_000 }, 'p2', 18_000, 10_000);
    expect(p1Share).toBe(0.25);
    expect(p2Share).toBe(0.75);

    const serverShareProps = buildLabFightEventProps(started.run, overkillFight, {
      outcome: 'won',
      endReason: 'ko',
      isCoop: true,
      coopPartySize: 2,
      coopPartnerHeroes: ['Corgi'],
      coopPersonalDmgShare: p1Share,
    });
    expect(serverShareProps.lab_coop_dmg_share).toBe(0.25);
    expect(serverShareProps.lab_coop_context.personalDmgShare).toBe(0.25);
  });

  it('preserves fused unionPartnerId weapons and partnerEvolvedBranch in PostHog telemetry and Co-Op build sync', () => {
    const base = createLabRunForFighter('Monkey', 9292);
    const fusedRun: LabRunState = {
      ...base,
      weapons: ['magnet'], // fuseWeaponSlots removes parentB ('card-lasso') from run.weapons
      evolvedWeapons: ['magnet'],
      evolvedBranches: { magnet: 'A' },
      weaponSlots: [
        {
          uid: 'w-union-1',
          id: 'magnet',
          evolvedBranch: 'A',
          unionPartnerId: 'card-lasso',
          partnerEvolvedBranch: 'B',
          unionId: 'union-bounty-corral',
          unionName: 'Bounty Corral',
        },
      ],
    };
    const started = startLabFloor(fusedRun);
    const props = buildLabFightEventProps(started.run, started.fight, {
      outcome: 'won',
      endReason: 'ko',
    });
    expect(props.weapons).toEqual(['magnet', 'card-lasso']);
    expect(props.lab_evolved_branches).toEqual({ magnet: 'A', 'card-lasso': 'B' });
    expect(props.lab_evolved_branch_list).toEqual(['card-lasso:B', 'magnet:A']);

    const wire = serializeLabBuildForCoop(fusedRun);
    expect(wire.weapons).toEqual(['magnet', 'card-lasso']);
    expect(wire.weaponLevels['card-lasso']).toBe(2);
    expect(wire.equippedEvolutions?.['card-lasso']).toBe('card-lasso:B');
    expect((wire.phaseState as { weaponCounts?: Record<string, number> })?.weaponCounts).toEqual({
      magnet: 1,
      'card-lasso': 1,
    });
  });
});

describe('Co-Op F4 Bugfix Helpers (dread-banner HP, bossPhaseFloor damage clamp, party time-delta scaling)', () => {
  const mkPlayer = (
    playerId: string,
    role: 'host' | 'guest',
    dreadBanners = 0,
  ): CoopPlayerInfo => ({
    playerId,
    role,
    name: playerId,
    fighter: 'Orange Tabby',
    ready: true,
    connected: true,
    lastSeenAt: 0,
    hearts: 8,
    maxHearts: 8,
    combo: 0,
    caged: false,
    rescueProgress: 0,
    rescueNeeded: 3,
    votedNodeId: null,
    phaseReady: false,
    build: dreadBanners > 0
      ? {
          fighter: 'Orange Tabby',
          hearts: 8,
          maxHearts: 8,
          coins: 50,
          weapons: ['blast-powder'],
          weaponLevels: { 'blast-powder': 1 },
          upgrades: { 'dread-banner': dreadBanners },
        }
      : null,
  });

  it('scales party boss HP linearly with party-wide dread-banner stacks (1P parity through 4P)', () => {
    // 1P parity with Solo: 500 * (1 + 0.2) = 600
    expect(computeCoopFloorBossHp(500, [mkPlayer('p1', 'host', 0)], 'p1', ['dread-banner'])).toBe(600);
    // 2P, zero dread-banner: 500 * 2 = 1000
    expect(computeCoopFloorBossHp(500, [mkPlayer('p1', 'host', 0), mkPlayer('p2', 'guest', 0)], 'p1', [])).toBe(1000);
    // 2P, only guest holds 1 dread-banner: 500 * (2 + 0.2) = 1100
    expect(computeCoopFloorBossHp(500, [mkPlayer('p1', 'host', 0), mkPlayer('p2', 'guest', 1)], 'p1', [])).toBe(1100);
    // 2P, both hold 1 dread-banner: 500 * (2 + 0.4) = 1200 (+20% of party HP, matching Solo!)
    expect(computeCoopFloorBossHp(500, [mkPlayer('p1', 'host', 0), mkPlayer('p2', 'guest', 1)], 'p1', ['dread-banner'])).toBe(1200);
    // 4P, host has 2 stacks + 1 ally has 1 stack: 500 * (4 + 0.6) = 2300
    expect(
      computeCoopFloorBossHp(
        500,
        [mkPlayer('p1', 'host', 0), mkPlayer('p2', 'guest', 1), mkPlayer('p3', 'guest', 0), mkPlayer('p4', 'guest', 0)],
        'p1',
        ['dread-banner', 'dread-banner'],
      ),
    ).toBe(2300);
  });

  it('clamps Peak Boss damage sent to the DO at bossPhaseFloor before Phase 2 shift, and passes full damage after shift', () => {
    const run = createLabRunForFighter('Emperor Penguin', 777);
    const bossStart = startLabFloor({ ...run, floor: LAB_FINAL_FLOOR }, { foeMaxHpOverride: 10_000, coopPartySize: 2 });
    const bossFight: LabFightState = {
      ...bossStart.fight,
      foeHp: 6_200,
      foeMaxHp: 10_000,
      traitShifted: false,
      enemy: {
        ...bossStart.fight.enemy,
        isBoss: true,
        shiftAtHpPct: 0.5,
        shiftTraits: ['color', 'shape', 'number', 'shading'],
      },
    };

    expect(computeCoopBossPhaseFloor(bossFight)).toBe(5_000);
    // Huge overkill hit is clamped to 6200 - 5000 = 1200 so Phase 2 triggers cleanly in Co-Op!
    expect(clampCoopBossPhaseDamage(bossFight, 9_500)).toBe(1_200);
    // Smaller hit that does not cross 50% passes through untouched
    expect(clampCoopBossPhaseDamage(bossFight, 450)).toBe(450);

    // Once shifted (or at/below 50% HP), full lethal damage goes through untouched
    const shiftedBoss = { ...bossFight, foeHp: 5_000, traitShifted: true };
    expect(computeCoopBossPhaseFloor(shiftedBoss)).toBe(0);
    expect(clampCoopBossPhaseDamage(shiftedBoss, 9_500)).toBe(9_500);

    // Non-boss floors are never clamped
    const nonBoss = { ...bossFight, enemy: { ...bossFight.enemy, isBoss: false } };
    expect(clampCoopBossPhaseDamage(nonBoss, 9_500)).toBe(9_500);
  });

  it('scales per-player Co-Op match/mistake time deltas by partySize to 0.1s precision', () => {
    expect(scaleCoopPartyTimeDelta(8, 1)).toBe(8);
    expect(scaleCoopPartyTimeDelta(8, 2)).toBe(4);
    expect(scaleCoopPartyTimeDelta(8, 4)).toBe(2);
    expect(scaleCoopPartyTimeDelta(3, 4)).toBe(0.8);
    expect(scaleCoopPartyTimeDelta(-12, 3)).toBe(-4);
    expect(scaleCoopPartyTimeDelta(-6, 4)).toBe(-1.5);
    expect(scaleCoopPartyTimeDelta(0, 4)).toBe(0);
  });

  it('syncs cleanse (+6s) with sharedTimerSync without rewinding on BOSS_DAMAGED or double-adding on server TIME_SYNC', () => {
    const clients: MockCoopClient[] = [];
    const onGiftReceived = jest.fn();
    const { result } = renderHook(() =>
      useCoopLab({
        fighter: 'Orange Tabby',
        onGiftReceived,
        clientFactory: opts => {
          const c = new MockCoopClient({ ...opts, playerId: 'p2', fighter: 'Orange Tabby' });
          clients.push(c);
          return c;
        },
      }),
    );

    act(() => {
      result.current.joinRoom('CLNS');
    });
    const client = clients[0];
    const startedAt = Date.now() - 10_000;
    const fight = makeCoopFightSnapshot({
      fightId: 'f-cleanse-1',
      nodeId: 'lab-f1',
      bossHp: 400,
      bossMaxHp: 400,
      timerSec: 60,
      startedAt,
      timerRemainingMs: 50_000,
      timerUpdatedAt: startedAt + 10_000,
    });
    const baseSnap = makeCoopRoomSnapshot({
      code: 'CLNS',
      mode: 'lab',
      phase: 'fight',
      floor: 1,
      seq: 5,
      players: [
        makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Host', fighter: 'Sly Fox' }),
        makeCoopPlayer({ playerId: 'p2', role: 'guest', name: 'Guest', fighter: 'Orange Tabby' }),
      ],
      fight,
    });

    act(() => {
      client.emitStatus('connected');
      client.emitSnapshot(baseSnap);
    });
    expect(result.current.sharedTimerSync?.remainingMs).toBe(50_000);
    const seqAfterStart = result.current.sharedTimerSync!.seq;

    // A BOSS_DAMAGED snapshot patch that does NOT change timerRemainingMs/timerUpdatedAt must NOT rewind sharedTimerSync!
    act(() => {
      client.emitSnapshot({
        ...baseSnap,
        seq: 6,
        fight: { ...fight, bossHp: 320 },
      });
    });
    expect(result.current.sharedTimerSync!.seq).toBe(seqAfterStart);

    // Receiving cleanse GIFT_RECEIVED optimistically bumps sharedTimerSync by +6s before TIME_SYNC arrives
    act(() => {
      client.emitMessage({
        type: 'GIFT_RECEIVED',
        fromPlayerId: 'p1',
        toPlayerId: 'p2',
        kind: 'cleanse',
        seq: 7,
      });
    });
    expect(onGiftReceived).toHaveBeenCalledWith('cleanse', 'Host');
    expect(result.current.sharedTimerSync!.remainingMs).toBeGreaterThanOrEqual(55_500);
    expect(result.current.sharedTimerSync!.remainingMs).toBeLessThanOrEqual(56_100);

    // Authoritative server TIME_SYNC immediately following reconciles exact server remainingMs (zero double-add!)
    const serverNow = Date.now();
    act(() => {
      client.emitMessage({
        type: 'TIME_SYNC',
        timerRemainingMs: 55_800,
        timerSec: 60,
        serverNow,
        fightStartedAt: startedAt,
        deltaSec: 6,
        fromPlayerId: 'p1',
        seq: 8,
      });
    });
    expect(result.current.sharedTimerSync!.remainingMs).toBe(55_800);
  });
});
