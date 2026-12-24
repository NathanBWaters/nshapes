/**
 * PBT 2.0 — Enemies, Bosses, Campaign Levels, Starfall Summit & Co-Op Protocol Suite.
 *
 * Ruthlessly property-tests three major TrioEvo game surfaces outside solo sandbox combat:
 *  1. ALL Campaign Levels (`LEVELS` + `PRACTICE_LEVELS`), ALL registered enemies & bosses
 *     (`getEnemyNames()` + 3-phase `The Hydra`), enemy `pointsMultiplier` deduplication,
 *     Set-Parrying & Stagger state machine, and Multi-Wave transition laws.
 *  2. Starfall Summit (`src/spire/`): Ascension 0..20 × all fighters, branching DAG map
 *     generation, combat/reward/shop/campfire/treasure/event state transitions, Starforge &
 *     Resonance scaling ceilings, all Mystery Events, and JSON save/load
 *     round-trip + malformed-payload hydration safety.
 *  3. Online Co-Op (`src/coop/` + `COOP_*` combat reducer + `coopHelpers.ts`): valid wire
 *     message round-trips, adversarial/malformed payload safety, shared-boss HP monotonicity &
 *     finite non-negative clamping, Quick-Gift / Golden Cage / revive state machine, Summit
 *     co-op helpers, and `CoopClient` WebSocket stream resilience.
 */
import * as fc from 'fast-check';
import { pbtParams } from './harness';
import {
COOP_CODE_ALPHABET,
COOP_COSMETIC_SLOTS,
COOP_EMOTE_KINDS,
COOP_EYE_STYLE_IDS,
COOP_FIGHTER_NAMES,
COOP_GIFT_KINDS,
COOP_MAX_BOSS_HP,
COOP_MAX_SINGLE_HIT_DAMAGE,
COOP_NODE_KINDS,
COOP_PARRY_PHASES,
COOP_PHASES,
COOP_SYNERGY_ATTR_IDS,
COOP_THEME_PACK_IDS,
createEmptySynergyCounters,
generateRoomCode,
isStrictRoomCode,
normalizeRoomCode,
parseClientMessage,
parseCreateRoomResponse,
parsePlayerHighlightStats,
parseServerMessage,
parseWardrobeLoadout,
type CoopClientMessage,
type CoopRoomSnapshot,
type CoopServerMessage,
} from '@/coop/protocol';
import { normalizeCoopServerBase,resolveCoopServerConfig } from '@/coop/config';
import { CoopClient,type CoopWebSocketLike } from '@/coop/client';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
const ALL_HYDRA_KEYS = ['The Hydra#1', 'The Hydra#2', 'The Hydra#3'] as const;

class MockCoopWebSocket implements CoopWebSocketLike {
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  simulateOpen(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  simulateMessage(payload: unknown): void {
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    this.onmessage?.({ data });
  }
}

const makeCoopRoomSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => ({
  code: 'K7NP',
  phase: 'fight',
  createdAt: 1000,
  updatedAt: 1000,
  seed: 4242,
  ascension: 0,
  themePacks: ['pyro_blasts', 'webs_echoes'],
  act: 1,
  floor: 1,
  currentNodeId: 'a1-r0-c0',
  players: [
    {
      playerId: 'p1',
      role: 'host',
      name: 'Tabby',
      fighter: 'Orange Tabby',
      ready: true,
      connected: true,
      lastSeenAt: 1000,
      hearts: 5,
      maxHearts: 5,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    },
    {
      playerId: 'p2',
      role: 'guest',
      name: 'Fox',
      fighter: 'Sly Fox',
      ready: true,
      connected: true,
      lastSeenAt: 1000,
      hearts: 5,
      maxHearts: 5,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    },
  ],
  mapVotes: { p1: null, p2: null },
  phaseReady: { p1: false, p2: false },
  fight: {
    fightId: 'fight-1',
    nodeId: 'a1-r0-c0',
    foeName: 'Iron Shell',
    bossHp: 1000,
    bossMaxHp: 1000,
    waveIndex: 0,
    totalWaves: 1,
    startedAt: 1000,
    timerSec: 90,
    timerRemainingMs: 90_000,
    timerUpdatedAt: 1000,
    serverNow: 1000,
    parryPhase: 'calm',
    parryMsLeft: 8000,
    parryDurationMs: 8000,
    parryStallsUsed: 0,
    boardHasCounter: { p1: true, p2: true },
    fairnessStalled: false,
    synergy: createEmptySynergyCounters(),
    damageByPlayer: { p1: 0, p2: 0 },
    setsByPlayer: { p1: 0, p2: 0 },
    totalParries: 0,
    outcome: 'active',
  },
  seq: 1,
  ...overrides,
});

afterEach(() => {
  __setAppActiveForTests(true);
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. CO-OP PROTOCOL, SHARED-BOSS COMBAT, CAGE/REVIVE & SUMMIT HELPERS PBT
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 2.0 — Co-Op Protocol, Shared-Boss Combat, Quick-Gift & Cage/Revive Laws', () => {
  const arbCleanId = fc.stringMatching(/^[a-zA-Z0-9_-]{1,24}$/);
  const arbSafeLabel = fc.stringMatching(/^[A-Za-z0-9 _-]{1,24}$/).filter(s => s.trim().length > 0);
  const arbCoopFighter = fc.constantFrom(...COOP_FIGHTER_NAMES);
  const arbCoopPhase = fc.constantFrom(...COOP_PHASES);
  const arbCoopNodeKind = fc.constantFrom(...COOP_NODE_KINDS);
  const arbCoopGiftKind = fc.constantFrom(...COOP_GIFT_KINDS);
  const arbCoopEmote = fc.constantFrom(...COOP_EMOTE_KINDS);
  const arbCoopParryPhase = fc.constantFrom(...COOP_PARRY_PHASES);
  const arbThemePacks = fc.uniqueArray(fc.constantFrom(...COOP_THEME_PACK_IDS), { minLength: 0, maxLength: 3 });

  const arbValidClientMessage: fc.Arbitrary<CoopClientMessage> = fc.oneof(
    fc.record({
      type: fc.constant<'JOIN'>('JOIN'),
      playerId: arbCleanId,
      name: arbSafeLabel,
      fighter: arbCoopFighter,
      sessionToken: arbCleanId,
    }),
    fc.record({
      type: fc.constant<'UPDATE_LOBBY'>('UPDATE_LOBBY'),
      fighter: arbCoopFighter,
      name: arbSafeLabel,
      ascension: fc.integer({ min: 0, max: 20 }),
      seed: fc.integer({ min: 1, max: 0x7fffffff }),
      themePacks: arbThemePacks,
      ready: fc.boolean(),
    }),
    fc.record({
      type: fc.constant<'START_CLIMB'>('START_CLIMB'),
      seed: fc.integer({ min: 1, max: 0x7fffffff }),
      ascension: fc.integer({ min: 0, max: 20 }),
      themePacks: arbThemePacks,
    }),
    fc.record({
      type: fc.constant<'VOTE_NODE'>('VOTE_NODE'),
      nodeId: fc.option(arbCleanId, { nil: null }),
      nodeKind: arbCoopNodeKind,
      confirm: fc.boolean(),
    }),
    fc.record({
      type: fc.constant<'PHASE_READY'>('PHASE_READY'),
      ready: fc.boolean(),
      nextPhase: arbCoopPhase,
      act: fc.integer({ min: 1, max: 20 }),
      floor: fc.integer({ min: 1, max: 200 }),
      force: fc.boolean(),
    }),
    fc.constant<CoopClientMessage>({ type: 'CANCEL_PREVIEW' }),
    fc.record({
      type: fc.constant<'START_FIGHT'>('START_FIGHT'),
      fightId: arbCleanId,
      nodeId: arbCleanId,
      foeName: arbSafeLabel,
      bossMaxHp: fc.integer({ min: 1, max: COOP_MAX_BOSS_HP }),
      totalWaves: fc.integer({ min: 1, max: 10 }),
      timerSec: fc.integer({ min: 10, max: 900 }),
      parryCooldownMs: fc.integer({ min: 500, max: 60_000 }),
      parryWindupMs: fc.integer({ min: 500, max: 60_000 }),
    }),
    fc.record({
      type: fc.constant<'DEAL_DAMAGE'>('DEAL_DAMAGE'),
      amount: fc.integer({ min: 0, max: COOP_MAX_SINGLE_HIT_DAMAGE }),
      setIndex: fc.integer({ min: 0, max: 500 }),
      combo: fc.integer({ min: 0, max: 999 }),
      isRainbow: fc.boolean(),
      isPerfect: fc.boolean(),
      label: arbSafeLabel,
      waveIndex: fc.integer({ min: 0, max: 10 }),
    }),
    fc.record({
      type: fc.constant<'PARRY_REPORT'>('PARRY_REPORT'),
      kind: fc.constantFrom<'parry' | 'perfect' | 'windup_start' | 'windup_expired'>(
        'parry',
        'perfect',
        'windup_start',
        'windup_expired'
      ),
      parryPhase: arbCoopParryPhase,
      msLeft: fc.integer({ min: 0, max: 60_000 }),
      durationMs: fc.integer({ min: 0, max: 60_000 }),
    }),
    fc.record({
      type: fc.constant<'BOARD_COUNTER_STATUS'>('BOARD_COUNTER_STATUS'),
      hasCounter: fc.boolean(),
    }),
    fc.record({
      type: fc.constant<'SYNERGY_DELTA'>('SYNERGY_DELTA'),
      deltas: fc.dictionary(
        fc.constantFrom(...COOP_SYNERGY_ATTR_IDS),
        fc.integer({ min: 1, max: 500 }),
        { minKeys: 1, maxKeys: 5 }
      ),
    }),
    fc.record({
      type: fc.constant<'PLAYER_HEART_UPDATE'>('PLAYER_HEART_UPDATE'),
      hearts: fc.integer({ min: 0, max: 50 }),
      maxHearts: fc.integer({ min: 1, max: 50 }),
      combo: fc.integer({ min: 0, max: 999 }),
    }),
    fc.constant<CoopClientMessage>({ type: 'FIGHT_TIMEOUT' }),
    fc.record({
      type: fc.constant<'TIME_DELTA'>('TIME_DELTA'),
      deltaSec: fc.integer({ min: 1, max: 60 }).chain(n => fc.constantFrom(n, -n)),
    }),
    fc.record({
      type: fc.constant<'SYNC_PLAYER_STATE'>('SYNC_PLAYER_STATE'),
      build: fc.record({
        fighter: arbCoopFighter,
        hearts: fc.integer({ min: 0, max: 5 }),
        maxHearts: fc.integer({ min: 5, max: 10 }),
        coins: fc.integer({ min: 0, max: 10000 }),
        weapons: fc.array(arbCleanId, { maxLength: 6 }),
        weaponLevels: fc.dictionary(arbCleanId, fc.integer({ min: 1, max: 5 }), { maxKeys: 6 }),
        skillNodes: fc.array(arbCleanId, { maxLength: 8 }),
      }),
    }),
    fc.record({
      type: fc.constant<'SEND_GIFT'>('SEND_GIFT'),
      kind: arbCoopGiftKind,
      targetPlayerId: arbCleanId,
      label: arbSafeLabel,
    }),
    fc.record({
      type: fc.constant<'EMOTE'>('EMOTE'),
      emote: arbCoopEmote,
      text: arbSafeLabel,
    }),
    fc.record({
      type: fc.constant<'SET_PHASE'>('SET_PHASE'),
      phase: arbCoopPhase,
      act: fc.integer({ min: 1, max: 20 }),
      floor: fc.integer({ min: 1, max: 100 }),
      currentNodeId: fc.option(arbCleanId, { nil: null }),
    }),
    fc.constant<CoopClientMessage>({ type: 'REQUEST_SNAPSHOT' }),
    fc.constant<CoopClientMessage>({ type: 'LEAVE_LOBBY' })
  );

  it('satisfies round-trip identity & idempotence for ALL valid Co-Op wire messages and room codes', () => {
    fc.assert(
      fc.property(arbValidClientMessage, msg => {
        const wire = JSON.stringify(msg);
        const parsedFromStr = parseClientMessage(wire);
        const parsedFromObj = parseClientMessage(msg);
        expect(parsedFromStr).not.toBeNull();
        expect(parsedFromObj).toEqual(parsedFromStr);
        // Idempotence: parsing a normalized message again yields exact equality
        expect(parseClientMessage(parsedFromStr)).toEqual(parsedFromStr);
        expect(parsedFromStr!.type).toBe(msg.type);
      }),
      pbtParams({ numRuns: 80 })
    );

    // Room code generation & normalization
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 4, maxLength: 8 }), bytes => {
        const code = generateRoomCode(bytes);
        expect(code).toHaveLength(4);
        expect(isStrictRoomCode(code)).toBe(true);
        for (const ch of code) expect(COOP_CODE_ALPHABET).toContain(ch);
        expect(normalizeRoomCode(`  ${code.toLowerCase()}  `)).toBe(code);
      }),
      pbtParams({ numRuns: 50 })
    );
  });

  it('gracefully rejects or clamps adversarial/malformed/NaN/non-JSON payloads with ZERO unhandled throws', () => {
    const arbAdversarialPayload: fc.Arbitrary<unknown> = fc.oneof(
      fc.anything(),
      fc.string(),
      fc.constantFrom(
        null,
        undefined,
        NaN,
        Infinity,
        -Infinity,
        '{bad json',
        { type: 'DEAL_DAMAGE', amount: NaN },
        { type: 'DEAL_DAMAGE', amount: Infinity },
        { type: 'DEAL_DAMAGE', amount: -100 },
        { type: 'START_FIGHT', nodeId: 'n1', foeName: 'Boss', bossMaxHp: NaN },
        { type: 'START_FIGHT', nodeId: 'n1', foeName: 'Boss', bossMaxHp: -50 },
        { type: 'TIME_DELTA', deltaSec: NaN },
        { type: 'TIME_DELTA', deltaSec: 0 },
        { type: 'PLAYER_HEART_UPDATE', hearts: NaN },
        { type: 'SYNERGY_DELTA', deltas: { burn: NaN, __proto__: 99 } },
        { type: 'SNAPSHOT', snapshot: null, yourPlayerId: 123 },
        { type: 'ERROR', code: 42, message: null },
        {
          type: 'SYNC_PLAYER_STATE',
          build: {
            fighter: 'Sly Fox',
            hearts: 3,
            maxHearts: 3,
            coins: 0,
            weapons: [],
            weaponLevels: {},
            skillNodes: [],
          },
          lockedNodeId: 'a1-r0-c0',
          lockedChallenges: () => 'unserializable',
        },
        {
          type: 'SYNC_PLAYER_STATE',
          build: {
            fighter: 'Sly Fox',
            hearts: 3,
            maxHearts: 3,
            coins: 0,
            weapons: [],
            weaponLevels: {},
            skillNodes: [],
            stats: (() => {
              const c: Record<string, unknown> = {};
              c.self = c;
              return c;
            })(),
          },
        }
      )
    );

    fc.assert(
      fc.property(arbAdversarialPayload, payload => {
        let clientParsed: CoopClientMessage | null = null;
        expect(() => {
          clientParsed = parseClientMessage(payload);
        }).not.toThrow();

        if (clientParsed) {
          // Clamped numeric safety: zero NaN/Infinity anywhere in parsed output
          const serialized = JSON.stringify(clientParsed);
          expect(serialized).not.toContain('NaN');
          expect(serialized).not.toContain('Infinity');
        }

        expect(() => parseServerMessage(payload)).not.toThrow();
        expect(() => parseCreateRoomResponse(payload)).not.toThrow();
        expect(() => parseWardrobeLoadout(payload)).not.toThrow();
        expect(() => parsePlayerHighlightStats(payload)).not.toThrow();
      }),
      pbtParams({ numRuns: 100 })
    );

    // Malformed server messages missing required numeric/structural fields MUST be rejected (`null`)
    fc.assert(
      fc.property(
        fc.constantFrom(
          { type: 'BOSS_DAMAGED' },
          { type: 'BOSS_DAMAGED', fromPlayerId: 'p1', amount: Number.NaN, bossHp: -10, bossMaxHp: 100, seq: 1 },
          { type: 'PLAYER_REVIVED', playerId: 'p1' },
          { type: 'PLAYER_REVIVED', playerId: 'p1', hearts: Number.NaN, seq: 1 },
          { type: 'FIGHT_STARTED', seq: 1 },
          { type: 'TIME_SYNC', seq: 1 }
        ),
        malformedServer => {
          expect(parseServerMessage(malformedServer)).toBeNull();
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    // Server URL normalizer & resolver never throw on arbitrary strings
    fc.assert(
      fc.property(fc.string(), raw => {
        expect(() => normalizeCoopServerBase(raw)).not.toThrow();
        const cfg = resolveCoopServerConfig({ explicitServerUrl: raw });
        expect(cfg.httpBaseUrl).toMatch(/^https?:\/\//);
        expect(cfg.wsBaseUrl).toMatch(/^wss?:\/\//);
      }),
      pbtParams({ numRuns: 50 })
    );

    // Wardrobe & highlight bounds
    fc.assert(
      fc.property(
        fc.constantFrom(...COOP_COSMETIC_SLOTS),
        fc.constantFrom(...COOP_EYE_STYLE_IDS),
        fc.double({ noNaN: false }),
        (slot, eyeStyle, weirdNum) => {
          const w = parseWardrobeLoadout({ [slot]: 'item_1', eyeStyle, swatches: { [slot]: 'gold' } });
          expect(w).toBeDefined();
          expect(w!.eyeStyle).toBe(eyeStyle);
          const hl = parsePlayerHighlightStats({ biggestHit: weirdNum, maxCombo: weirdNum, fastestSetMs: weirdNum });
          expect(hl).toBeDefined();
          expect(Number.isFinite(hl!.biggestHit)).toBe(true);
          expect(hl!.biggestHit).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(hl!.maxCombo)).toBe(true);
          expect(hl!.maxCombo).toBeGreaterThanOrEqual(0);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('keeps CoopClient snapshot state valid, monotonic & crash-free under fuzzed WebSocket server streams and malformed frames', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant<'dmg'>('dmg'), from: fc.constantFrom('p1', 'p2'), amount: fc.integer({ min: 0, max: 300 }) }),
            fc.record({ kind: fc.constant<'cage'>('cage'), playerId: fc.constantFrom('p1', 'p2') }),
            fc.record({ kind: fc.constant<'rescue'>('rescue'), playerId: fc.constantFrom('p1', 'p2'), progress: fc.integer({ min: 1, max: 3 }) }),
            fc.record({ kind: fc.constant<'revive'>('revive'), playerId: fc.constantFrom('p1', 'p2'), hearts: fc.integer({ min: 1, max: 3 }) }),
            fc.record({
              kind: fc.constant<'corrupt'>('corrupt'),
              raw: fc.constantFrom(
                'not-json',
                '{}',
                '{"type":"UNKNOWN"}',
                '{"type":"ERROR"}',
                '{"type":"BOSS_DAMAGED"}',
                '{"type":"BOSS_DAMAGED","fromPlayerId":"p2","amount":-50,"bossHp":-10,"bossMaxHp":1000,"seq":99}',
                '{"type":"PLAYER_REVIVED","playerId":"p1"}'
              ),
            })
          ),
          { minLength: 8, maxLength: 18 }
        ),
        events => {
          let lastSocket: MockCoopWebSocket | null = null;
          class TestSocket extends MockCoopWebSocket {
            constructor(url: string) {
              super(url);
              lastSocket = this;
            }
          }

          const client = new CoopClient({
            serverUrl: 'https://coop.test.local',
            playerId: 'p1',
            name: 'Tabby',
            fighter: 'Orange Tabby',
            WebSocketImpl: TestSocket,
            heartbeatMs: 60_000,
          });

          try {
            client.connect('K7NP');
            expect(lastSocket).not.toBeNull();
            lastSocket!.simulateOpen();

            const initSnap = makeCoopRoomSnapshot();
            lastSocket!.simulateMessage({
              type: 'SNAPSHOT',
              snapshot: initSnap,
              yourPlayerId: 'p1',
              sessionToken: 'tok-1',
            } satisfies CoopServerMessage);

            let seq = 2;
            let bossHp = initSnap.fight!.bossHp;

            for (const ev of events) {
              const prevSnap = client.getSnapshot()!;
              const prevSeq = prevSnap.seq;
              const prevBossHp = prevSnap.fight!.bossHp;

              if (ev.kind === 'corrupt') {
                expect(() => lastSocket!.simulateMessage(ev.raw)).not.toThrow();
              } else if (ev.kind === 'dmg') {
                bossHp = Math.max(0, bossHp - ev.amount);
                lastSocket!.simulateMessage({
                  type: 'BOSS_DAMAGED',
                  fromPlayerId: ev.from,
                  amount: ev.amount,
                  bossHp,
                  bossMaxHp: initSnap.fight!.bossMaxHp,
                  lethal: bossHp === 0,
                  seq: seq++,
                } satisfies CoopServerMessage);
              } else if (ev.kind === 'cage') {
                lastSocket!.simulateMessage({
                  type: 'PLAYER_CAGED',
                  playerId: ev.playerId,
                  rescueProgress: 0,
                  rescueNeeded: 3,
                  seq: seq++,
                } satisfies CoopServerMessage);
              } else if (ev.kind === 'rescue') {
                lastSocket!.simulateMessage({
                  type: 'PLAYER_RESCUE_PROGRESS',
                  playerId: ev.playerId,
                  rescuerPlayerId: ev.playerId === 'p1' ? 'p2' : 'p1',
                  rescueProgress: ev.progress,
                  rescueNeeded: 3,
                  seq: seq++,
                } satisfies CoopServerMessage);
              } else if (ev.kind === 'revive') {
                lastSocket!.simulateMessage({
                  type: 'PLAYER_REVIVED',
                  playerId: ev.playerId,
                  hearts: ev.hearts,
                  reason: 'ally_sets',
                  seq: seq++,
                } satisfies CoopServerMessage);
              }

              const cur = client.getSnapshot()!;
              expect(cur.seq).toBeGreaterThanOrEqual(prevSeq);
              expect(Number.isFinite(cur.fight!.bossHp)).toBe(true);
              expect(cur.fight!.bossHp).toBeGreaterThanOrEqual(0);
              expect(cur.fight!.bossHp).toBeLessThanOrEqual(prevBossHp);
              for (const p of cur.players) {
                expect(Number.isFinite(p.hearts)).toBe(true);
                expect(p.hearts).toBeGreaterThanOrEqual(0);
                if (p.caged) expect(p.hearts).toBe(0);
              }
            }
          } finally {
            client.dispose();
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });
});
