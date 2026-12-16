/**
 * Shared test harness & typed fixture factories for Co-Op, Starfall Summit,
 * Social/Recap, Analytics, and Director Jest suites. Pure-TS + type-only UI imports
 * so hoisted `jest.mock(...)` calls stay unaffected.
 */
import type {
  CoopCombatCallbacks, CoopCombatSession, CoopCombatState, FightLogEntry, FightLogSetMath,
} from '@/adventure/types';
import type { CoopWebSocketLike } from '@/coop/client';
import {
  createEmptySynergyCounters,
  type CoopFightSnapshot, type CoopFighterName, type CoopPlayerDamageBreakdown, type CoopPlayerInfo,
  type CoopRoomMode, type CoopRoomSnapshot, type CoopServerMessage,
} from '@/coop/protocol';
import { CURRENT_BALANCE_ERA } from '@/analytics/balanceEras';
import type { NormalizedFightRow } from '@/analytics/dashboardEngine';
import type { SocialLeaderboardEntry, SocialReplayResponse } from '@/social/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import { createSpireRun, selectSpireNode } from '@/spire/engine/runState';
import type { SummitCrewMemberRecap, SummitRecapBundle } from '@/spire/engine/summitRecap';
import type { CoopClientLike, CoopClientOptions, CoopConnectionStatus } from '@/spire/hooks/coopContracts';
import type {
  CoopDamageComparison, SpireCampfireState, SpireEventState, SpireNode,
  SpireNodeKind, SpireRewardBundle, SpireRun, SpireShopState,
} from '@/spire/types';
import type { CharacterName } from '@/types';

export const noop = () => undefined;

export function collectStrings(node: unknown, a11y = true, out: string[] = []): string[] {
  if (node == null || typeof node === 'boolean') return out;
  if (typeof node === 'string' || typeof node === 'number') {
    const s = String(node).trim();
    if (s) out.push(s);
    return out;
  }
  if (Array.isArray(node)) { for (const c of node) collectStrings(c, a11y, out); return out; }
  if (typeof node === 'object') {
    const obj = node as { props?: Record<string, unknown>; children?: unknown };
    if (a11y && typeof obj.props?.accessibilityLabel === 'string') out.push(obj.props.accessibilityLabel);
    if (obj.children !== undefined) collectStrings(obj.children, a11y, out);
    else if (obj.props?.children !== undefined) collectStrings(obj.props.children, a11y, out);
  }
  return out;
}

export const collectText = (node: unknown, opts: { a11y?: boolean; sep?: string } = {}): string =>
  collectStrings(node, opts.a11y ?? true).join(opts.sep ?? ' ');

export function assertNoSpireText(tree: unknown, label?: string): string {
  const strings = collectStrings(tree, true);
  const offenders = strings.filter(s => /spire/i.test(s));
  if (label) expect({ screen: label, offenders }).toEqual({ screen: label, offenders: [] });
  else expect(offenders).toEqual([]);
  return strings.join('\n');
}

export function expectIds(view: { getByTestId: (id: string) => unknown }, ids: readonly string[]): void {
  for (const id of ids) expect(view.getByTestId(id)).toBeTruthy();
}

export function expectTexts(view: { getByText: (t: string | RegExp) => unknown }, texts: readonly (string | RegExp)[]): void {
  for (const t of texts) expect(view.getByText(t)).toBeTruthy();
}

export async function withPatchedProps<T extends object, R>(
  target: T, patch: Record<string, unknown>, fn: () => R | Promise<R>,
): Promise<R> {
  const saved = Object.keys(patch).map(k => [k, Object.getOwnPropertyDescriptor(target, k)] as const);
  for (const [k, v] of Object.entries(patch)) Object.defineProperty(target, k, { value: v, configurable: true, writable: true });
  try { return await fn(); } finally {
    for (const [k, desc] of saved) {
      if (desc) Object.defineProperty(target, k, desc);
      else delete (target as Record<string, unknown>)[k];
    }
  }
}

export interface MockCoopClientConfig {
  playerId?: string; sessionToken?: string | null; defaultCode?: string;
  mode?: CoopRoomMode; initialStatus?: CoopConnectionStatus;
}

export class MockCoopClient implements CoopClientLike {
  playerId: string;
  sessionToken: string | null;
  snapshot: CoopRoomSnapshot | null = null;
  status: CoopConnectionStatus;
  roomCode: string | null = null;
  socketOpen = true;
  private defaultCode: string;
  private mode: CoopRoomMode;
  private snapCbs = new Set<(s: CoopRoomSnapshot) => void>();
  private msgCbs = new Set<(m: CoopServerMessage) => void>();
  private statusCbs = new Set<(s: CoopConnectionStatus, detail?: string) => void>();
  private errCbs = new Set<(e: { code: string; message: string }) => void>();

  connectCalls: { code: string; opts?: Record<string, unknown> }[] = [];
  phaseReadyCalls: { ready: boolean; opts?: Record<string, unknown> }[] = [];
  dealDamageCalls: { amount: number; combo: number }[] = [];
  cancelPreviewCalls = 0;
  reconnectCalls = 0;
  syncPlayerStateCalls: unknown[] = [];

  constructor(opts: Partial<CoopClientOptions> & MockCoopClientConfig = {}) {
    this.playerId = opts.playerId ?? 'p1';
    this.sessionToken = opts.sessionToken !== undefined ? opts.sessionToken : 'tok-1';
    this.defaultCode = opts.defaultCode ?? 'K7NP';
    this.mode = opts.mode ?? 'summit';
    this.status = opts.initialStatus ?? 'idle';
  }

  getPlayerId = () => this.playerId;
  getSessionToken = () => this.sessionToken;
  getSnapshot = () => this.snapshot;
  getStatus = () => this.status;
  getRoomCode = () => this.roomCode ?? this.snapshot?.code ?? null;
  getLocalPlayer = () => this.snapshot?.players.find(p => p.playerId === this.playerId) ?? null;
  getAllyPlayer = () => this.snapshot?.players.find(p => p.playerId !== this.playerId) ?? null;

  onSnapshot = (cb: (s: CoopRoomSnapshot) => void) => { this.snapCbs.add(cb); return () => { this.snapCbs.delete(cb); }; };
  onMessage = (cb: (m: CoopServerMessage) => void) => { this.msgCbs.add(cb); return () => { this.msgCbs.delete(cb); }; };
  onStatusChange = (cb: (s: CoopConnectionStatus, detail?: string) => void) => { this.statusCbs.add(cb); return () => { this.statusCbs.delete(cb); }; };
  onError = (cb: (e: { code: string; message: string }) => void) => { this.errCbs.add(cb); return () => { this.errCbs.delete(cb); }; };

  emitSnapshot(snap: CoopRoomSnapshot) { this.snapshot = snap; this.roomCode = snap.code; this.snapCbs.forEach(cb => cb(snap)); }
  emitMessage(msg: CoopServerMessage) { this.msgCbs.forEach(cb => cb(msg)); }
  emitStatus(st: CoopConnectionStatus, detail?: string) { this.status = st; this.statusCbs.forEach(cb => cb(st, detail)); }
  emitError(err: { code: string; message: string }) { this.errCbs.forEach(cb => cb(err)); }

  createAndJoin = jest.fn(async () => {
    this.roomCode = this.defaultCode;
    this.emitStatus('connected');
    return { code: this.defaultCode, ...(this.mode === 'adventure' ? { mode: 'adventure' as const } : {}), wsPath: `/room/${this.defaultCode}/ws`, serverUrl: 'http://127.0.0.1:8787' };
  });
  connect = jest.fn((code: string, opts?: Record<string, unknown>) => {
    this.roomCode = code;
    this.connectCalls.push({ code, opts });
    if (this.status === 'idle') this.emitStatus('connected');
  });
  disconnect = jest.fn(() => { this.socketOpen = false; this.emitStatus('disconnected'); });
  reconnectNow = jest.fn(() => { this.reconnectCalls += 1; this.socketOpen = true; });
  dispose = jest.fn();
  kickPlayer = jest.fn(() => true);
  leaveLobby = jest.fn(() => true);
  updateLobby = jest.fn(() => true);
  startClimb = jest.fn(() => true);
  voteNode = jest.fn(() => true);
  cancelPreview = jest.fn(() => { this.cancelPreviewCalls += 1; return true; });
  setPhaseReady = jest.fn((ready: boolean, opts?: Record<string, unknown>) => { this.phaseReadyCalls.push({ ready, opts }); return this.socketOpen; });
  startFight = jest.fn(() => true);
  dealDamage = jest.fn((p: { amount: number; combo: number }) => { this.dealDamageCalls.push(p); return true; });
  reportParry = jest.fn(() => true);
  reportBoardCounterStatus = jest.fn(() => true);
  sendSynergyDelta = jest.fn(() => true);
  sendTimeDelta = jest.fn(() => true);
  updateHearts = jest.fn(() => true);
  reportFightTimeout = jest.fn(() => true);
  sendGift = jest.fn(() => true);
  sendEmote = jest.fn(() => true);
  setPhase = jest.fn(() => true);
  requestSnapshot = jest.fn(() => true);
  selectAdventureLevel = jest.fn(() => true);
  reportMovesExhausted = jest.fn(() => true);
  returnToAdventureMap = jest.fn(() => true);
  leaveFight = jest.fn(() => true);
  syncPlayerState = jest.fn((build: unknown) => { this.syncPlayerStateCalls.push(build); return true; });
  submitFightBreakdown = jest.fn(() => true);
  send = jest.fn(() => true);
}

export class MockCoopWebSocket implements CoopWebSocketLike {
  static instances: MockCoopWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(url: string) { this.url = url; MockCoopWebSocket.instances.push(this); }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; this.closed = true; }
  simulateOpen() { this.readyState = 1; this.onopen?.({}); }
}

export const makeCoopPlayer = (overrides: Partial<CoopPlayerInfo> & { playerId: string }): CoopPlayerInfo => ({
  role: 'guest', name: overrides.fighter ?? 'Ally', fighter: 'Sly Fox', ready: false, connected: true,
  lastSeenAt: 1000, hearts: 5, maxHearts: 5, combo: 0, caged: false, rescueProgress: 0, rescueNeeded: 3,
  votedNodeId: null, phaseReady: false, spectatingFight: false, ...overrides,
});

export const makeParty = (
  fighters: readonly CoopFighterName[],
  perPlayer?: (fighter: CoopFighterName, idx: number) => Partial<CoopPlayerInfo>,
): CoopPlayerInfo[] => fighters.map((fighter, i) => makeCoopPlayer({
  playerId: `p${i + 1}`, role: i === 0 ? 'host' : 'guest', name: fighter, fighter, ready: true,
  ...perPlayer?.(fighter, i),
}));

export const makeCoopFightSnapshot = (overrides: Partial<CoopFightSnapshot> = {}): CoopFightSnapshot => ({
  fightId: 'f-1', nodeId: 'a1-r0-c0', foeName: 'Meadow Slime', bossHp: 300, bossMaxHp: 376,
  waveIndex: 0, totalWaves: 1, startedAt: 1000, timerSec: 120, parryPhase: 'calm', parryMsLeft: 0,
  parryDurationMs: 0, parryStallsUsed: 0, boardHasCounter: {}, fairnessStalled: false,
  synergy: createEmptySynergyCounters(), damageByPlayer: {}, setsByPlayer: {}, totalParries: 0, outcome: 'active',
  ...overrides,
});

export const makeCoopRoomSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => ({
  code: 'K7NP', phase: 'lobby', createdAt: 1000, updatedAt: 1000, seed: 4242, ascension: 0, themePacks: [],
  act: 1, floor: 0, currentNodeId: null,
  players: [
    makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Host', fighter: 'Orange Tabby' }),
    makeCoopPlayer({ playerId: 'p2', role: 'guest', name: 'Guest', fighter: 'Sly Fox' }),
  ],
  mapVotes: {}, phaseReady: {}, fight: null, seq: 1, ...overrides,
});

export const makeCoopCombatSession = (
  stateOver: Partial<CoopCombatState & Record<string, unknown>> = {},
  cbOver: Partial<CoopCombatCallbacks & Record<string, unknown>> = {},
): CoopCombatSession => ({
  state: {
    allyFighter: 'Sly Fox', allyName: 'Fox', allyHearts: 5, allyMaxHearts: 5, allyCaged: false,
    allyRescueProgress: 0, allyRescueNeeded: 3, allyConnected: true, allyCombo: 0, giftCharge: 0,
    giftChargeMax: 3, localCaged: false, rescueProgress: 0, rescueNeeded: 3, sharedBossHp: 500,
    sharedBossMaxHp: 500, sharedOutcome: 'playing', inboundEvents: [], ...stateOver,
  } as CoopCombatState,
  callbacks: {
    onDealDamage: jest.fn(), onParryLanded: jest.fn(), onSynergyDelta: jest.fn(),
    onHeartStateChange: jest.fn(), onBoardCounterStatus: jest.fn(), onSendGift: jest.fn(), ...cbOver,
  } as CoopCombatCallbacks,
});

export const makeCoopBreakdown = (
  sourceName: string, dmg: number, headline = `${sourceName} led`,
  overrides: Partial<CoopPlayerDamageBreakdown> = {},
): CoopPlayerDamageBreakdown => ({
  totalDamage: dmg, durationMs: 95_000, xAxisMode: 'time', headline,
  sources: [{
    id: `w:${sourceName}`, name: sourceName, kind: 'weapon', weaponId: 'twin-seed',
    icon: 'lorc/crossed-swords', color: '#16AA98', totalDamage: dmg, share: 1,
    hits: 14, biggestHit: 180, cumulative: [0, Math.round(dmg / 2), dmg],
  }],
  points: [
    { tMs: 0, label: '0:00', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
    { tMs: 45_000, label: '0:45', totalCumulative: Math.round(dmg / 2), stepDamage: Math.round(dmg / 2), peakSourceId: `w:${sourceName}` },
    { tMs: 95_000, label: '1:35', totalCumulative: dmg, stepDamage: Math.round(dmg / 2), peakSourceId: `w:${sourceName}` },
  ],
  crescendoBeats: [], weaponLevels: { 'twin-seed': 4 }, ...overrides,
});

export const makeCoopComparison = (overrides: Partial<CoopDamageComparison> = {}): CoopDamageComparison => ({
  mode: 'fight', durationMs: 62_000,
  players: [
    { playerId: 'p1', name: 'Nathan', fighter: 'Corgi', isLocal: true, totalDamage: 640, sets: 14, color: '#F5B800' },
    { playerId: 'p2', name: 'Partner', fighter: 'Axolotl', isLocal: false, totalDamage: 360, sets: 9, color: '#16AA98' },
  ],
  points: [
    { tMs: 0, label: '0:00', byPlayer: { p1: 0, p2: 0 } },
    { tMs: 30_000, label: '0:30', byPlayer: { p1: 280, p2: 190 } },
    { tMs: 62_000, label: '1:02', byPlayer: { p1: 640, p2: 360 } },
  ],
  ...overrides,
});

export function findSpireNode(run: SpireRun, kindOrPred: SpireNodeKind | ((n: SpireNode) => boolean)): SpireNode {
  const pred = typeof kindOrPred === 'function' ? kindOrPred : (n: SpireNode) => n.kind === kindOrPred;
  const found = run.map.nodes.find(pred);
  if (!found) throw new Error(`Expected spire node matching ${typeof kindOrPred === 'string' ? kindOrPred : 'predicate'}`);
  return found;
}

export function enterSpireNode(
  run: SpireRun, kindOrNode: SpireNodeKind | SpireNode | ((n: SpireNode) => boolean),
  runPatch: Partial<SpireRun> = {}, nodePatch: Partial<SpireNode> = {},
): SpireRun {
  const node = typeof kindOrNode === 'object' ? kindOrNode : findSpireNode(run, kindOrNode);
  return selectSpireNode({
    ...run, currentNodeId: null, ...runPatch,
    map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === node.id ? { ...n, row: 0, visited: false, ...nodePatch } : n)) },
  }, node.id);
}

export const FULL_BELT_SIX = ['blast-powder', 'mending-charm', 'flint-spark', 'understudy', 'war-drum', 'snowball'];
export const makeFullBeltRun = (levels = 2, fighter: CharacterName = 'Orange Tabby', seed = 6060): SpireRun => ({
  ...createSpireRun(fighter, 0, seed), coins: 300, weapons: [...FULL_BELT_SIX],
  weaponLevels: Object.fromEntries(FULL_BELT_SIX.map(id => [id, levels])),
});

export const makeSpireReward = (overrides: Partial<SpireRewardBundle> = {}): SpireRewardBundle => ({
  nodeKind: 'skirmish', foeName: 'Lazy Sloth', coinsEarned: 50, parryBonusCoins: 0, dpm: 400, biggestHit: 40,
  parries: 0, perfectParries: 0, weaponOptions: [], weaponClaimed: false, weaponRerolled: false, isActBoss: false,
  ...overrides,
});

export const makeSpireShop = (overrides: Partial<SpireShopState> = {}): SpireShopState => ({
  weapons: [], upgrades: [], healCost: 45, healAmount: 2, healed: false,
  forgeCost: 55, forged: false, rerollCost: 25, rerolls: 0, ...overrides,
});

export const coopLobbyProps = (over: Record<string, unknown> = {}) => ({
  roomCode: 'K7NP', connectionState: 'connected' as const, isHost: true, localPlayer: null, allyPlayer: null,
  selectedFighter: 'Orange Tabby' as CoopFighterName, ascension: 0, maxSelectableAsc: 1, canStartClimb: false,
  onSelectFighter: noop, onCreateRoom: noop, onJoinRoom: noop, onLeaveRoom: noop, onToggleReady: noop, onStartClimb: noop,
  ...over,
});

export const spireRewardProps = (run: SpireRun, reward: SpireRewardBundle, over: Record<string, unknown> = {}) => ({
  run, reward, lastFight: null, onClaimWeapon: noop, onRerollWeapons: noop, onSkipWeapon: noop,
  onClaimEvolution: noop, onRerollEvolutions: noop, onSkipEvolution: noop, onContinue: noop, ...over,
});

export const spireShopProps = (run: SpireRun, over: Record<string, unknown> = {}) => ({
  run, shop: run.shop!, onBuyWeapon: noop, onBuyUpgrade: noop, onBuyHeal: noop,
  onForgeWeapon: noop, onReroll: noop, onLeave: noop, ...over,
});

export const spireCampfireProps = (run: SpireRun, over: Record<string, unknown> = {}) => ({
  run, campfire: (run.campfire ?? { healAmount: 3, resolved: false }) as SpireCampfireState,
  onRest: noop, onForge: noop, onLeave: noop, ...over,
});

export const spireEndProps = (run: SpireRun, victory: boolean, over: Record<string, unknown> = {}) => ({
  run, victory, lastFight: null, onNewRun: noop, onExitToMenu: noop, ...over,
});

export const spireEventProps = (run: SpireRun, eventState: SpireEventState, over: Record<string, unknown> = {}) => ({
  run, eventState, onChoose: noop, onPickWeapon: noop, onPickForge: noop, onLeave: noop, ...over,
});

export const makeJsonResponse = (body: unknown, status = 200): Response => ({
  ok: status >= 200 && status < 300, status,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  json: async () => body,
}) as Response;

export const makeLeaderboardEntry = (overrides: Partial<SocialLeaderboardEntry> = {}): SocialLeaderboardEntry => ({
  rank: 1, replayId: 'REP1234', playerId: 'p-1', displayName: 'StarRunner', fighter: 'Orange Tabby',
  friendCode: 'STR123', seed: 42, mode: 'adventure', scope: 'adventure:1-1',
  stats: { dpm: 420, clearMs: 32000, biggestHit: 88, totalDamage: 240, matches: 7, mistakes: 0, stars: 3, victory: true },
  build: { fighter: 'Orange Tabby', weapons: [{ id: 'blast-powder', level: 2 }] },
  paceTrace: [], hasRecording: true, isFriend: false, isSelf: false, createdAt: 1_700_000_000_000, ...overrides,
});

export const makeSocialReplay = (overrides: Partial<SocialReplayResponse> = {}): SocialReplayResponse => ({
  replayId: 'REP9999', playerId: 'p-rival', displayName: 'StarRunner', fighter: 'Orange Tabby',
  friendCode: 'RIV123', seed: 42, mode: 'adventure', scope: 'adventure:1-1',
  stats: { dpm: 500, clearMs: 30000, biggestHit: 90, totalDamage: 250, matches: 6, mistakes: 0, stars: 3, victory: true },
  build: { fighter: 'Orange Tabby', weapons: [{ id: 'blast-powder', level: 2 }], levelId: '1-1', levelName: 'Meadow' },
  paceTrace: [], replayBundle: null, createdAt: 1_700_000_000_000, ...overrides,
});

export const makeFightLogSet = (
  overrides: Partial<FightLogEntry> = {}, setOverrides: Partial<FightLogSetMath> = {},
): FightLogEntry => {
  const damage = overrides.damage ?? 100;
  const setDamage = overrides.setDamage ?? Math.round(damage * 0.7);
  return {
    t: 3200, wave: 0, kind: 'set', damage, setDamage, coins: 2, heartsDelta: 0, hearts: 4,
    foeHp: 500, foeMaxHp: 600, ...overrides,
    set: {
      cards: 10, collateral: {}, flatBonus: 0, multiplier: 1, rainbow: false, extra: 0,
      hit: setDamage, diffTraits: 2, sinceLastMs: 2500, combo: 1, ...setOverrides,
    },
    lines: overrides.lines ?? [],
  };
};

export const makePosthogEvent = (
  propOverrides: Record<string, unknown> = {}, topOverrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  event: 'fight_ended', distinct_id: 'player-1', timestamp: '2026-11-21T18:00:00.000Z', ...topOverrides,
  properties: {
    fight_id: `fight-${Math.random().toString(36).slice(2)}`, app_version: CURRENT_BALANCE_ERA.minVersion,
    env: 'prod', mode: 'adventure', level_id: '2-3', world: 2, practice: false, fighter: 'Corgi', outcome: 'won',
    duration_ms: 90_000, damage: 180, dpm: 120, sets: 12, mistakes: 1, helped_sets: 0, median_find_ms: 4200,
    evolutions: 0, evolutions_forged: [], weapons: ['blast-powder', 'flint-spark'],
    weapons_offered: ['blast-powder', 'chrono-shard'], weapons_picked: ['blast-powder'], weapons_bought: [],
    fun_rating: 'up', fun_tags: [], ...propOverrides,
  },
});

export const makeNormalizedFightRow = (overrides: Partial<NormalizedFightRow> = {}): NormalizedFightRow => ({
  fightId: `f-${Math.random()}`, distinctId: 'player-1', playerCode: 'TRIO-PLAYER1', sessionId: 'sess-1',
  timestampMs: 1_700_000_000_000, dayKey: '2026-11-10', mode: 'adventure', levelId: '1-1', levelName: 'Meadow',
  levelOrder: 1, world: 1, fighter: 'Wolf', foe: 'Fox', outcome: 'won', stars: 3, durationMs: 45_000, damage: 45,
  dpm: 60, sets: 5, mistakes: 0, triggeredDamageShare: 0.3, medianFindMs: 5000, maxDroughtMs: 7000,
  closeCall: false, diedWithHints: false, weapons: ['Lucky Coin'], weaponsOffered: ['Lucky Coin'],
  weaponsPicked: ['Lucky Coin'], weaponsBought: [], evolutions: [], funRating: 'up', funTags: [], ...overrides,
});

export const makeSummitCrewMember = (overrides: Partial<SummitCrewMemberRecap> = {}): SummitCrewMemberRecap => ({
  id: 'p1', playerName: 'Nathan', fighter: 'Orange Tabby', color: '#F5B800', isLocal: true,
  wardrobe: { hat: 'hat_crown', outfit: 'outfit_cape_hero', prop: 'prop_star_wand' } as WardrobeLoadout,
  title: 'BOSS MELTER', titleBadgeIcon: 'lorc/fireball', subtitle: 'Unleashed 2.4K total summit damage',
  compliment: 'Melted bosses for 2.4K total carnage with Blast Powder', greatestHitLabel: 'TOTAL CARNAGE',
  greatestHitValue: '2.4K', greatestHitDetail: 'Powered by Blast Powder across 28 Sets',
  keyStats: [{ label: 'Damage', value: '2.4K' }, { label: 'Sets', value: '28' }],
  weapons: [{ id: 'blast-powder', name: 'Blast Powder', icon: 'lorc/fireball', level: 4 }],
  totalDamage: 2400, damageSharePct: 100, sets: 28, suggestedEmoteId: 'muscle_flex', suggestedEmotion: 'fired_up',
  ...overrides,
});

export const makeSummitRecap = (overrides: Partial<SummitRecapBundle> = {}): SummitRecapBundle => {
  const hero = makeSummitCrewMember();
  return {
    won: true, isCoop: false, seed: 'SOLO77', ascent: 4, floorsCleared: 10, totalFloors: 10,
    totalCrewDamage: 2400, totalCrewSets: 28, totalDurationLabel: '2:45', headline: 'SUMMIT SHATTERED!',
    subheadline: 'Orange Tabby conquered Ascension 4.', crewTagline: 'Orange Tabby · 2.4K total damage · 28 Sets',
    ensembleWeapons: hero.weapons, crew: [hero], greatestHitsTimeline: [], ...overrides,
  };
};
