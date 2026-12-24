import type { CoopWebSocketLike } from '@/coop/client';
import {
createEmptySynergyCounters,
type CoopFightSnapshot,type CoopFighterName,type CoopPlayerDamageBreakdown,type CoopPlayerInfo,
type CoopRoomMode,type CoopRoomSnapshot,type CoopServerMessage,
} from '@/coop/protocol';
import { CURRENT_BALANCE_ERA } from '@/analytics/balanceEras';
import type { NormalizedFightRow } from '@/analytics/dashboardEngine';
import type { SocialLeaderboardEntry,SocialReplayResponse } from '@/social/protocol';
import type { CoopClientLike } from '@/coop/types';
import type { CoopClientOptions,CoopConnectionStatus } from '@/coop/client';
import type { CoopDamageComparison } from '@/coop/types';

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

export const FULL_BELT_SIX = ['blast-powder', 'mending-charm', 'flint-spark', 'understudy', 'war-drum', 'snowball'];

export const coopLobbyProps = (over: Record<string, unknown> = {}) => ({
  roomCode: 'K7NP', connectionState: 'connected' as const, isHost: true, localPlayer: null, allyPlayer: null,
  selectedFighter: 'Orange Tabby' as CoopFighterName, canStartClimb: false,
  onSelectFighter: noop, onCreateRoom: noop, onJoinRoom: noop, onLeaveRoom: noop, onToggleReady: noop, onStartClimb: noop,
  title: 'Climb Together', subtitle: 'Up to 8 heroes', fighterPicker: null, startButtonLabel: 'Start Climb',
  ...over,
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
