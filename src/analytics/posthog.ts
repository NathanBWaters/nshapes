/** PostHog Batch API client: single-event `fight_ended` staging, `app_opened`, sessions, profiles, MMKV queue. */
import { Platform } from 'react-native';
import { fnv1a32 } from '@/utils/prng';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { subscribeAppActive } from '@/utils/appLifecycle';
import { isCrazyGamesBuild } from '@/platform/crazygames';
import { version as APP_VERSION } from '../../package.json';
import { CURRENT_BALANCE_ERA_ID } from './currentBalanceEra';
import { POSTHOG_HOST, POSTHOG_PROJECT_ID, POSTHOG_PROJECT_KEY, SESSION_TIMEOUT_MS } from './config';

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export { POSTHOG_HOST, POSTHOG_PROJECT_KEY, POSTHOG_PROJECT_ID, SESSION_TIMEOUT_MS };

const KEYS = {
  install: 'analytics_install_id', distinctId: 'analytics_distinct_id', playerCode: 'analytics_player_code',
  queue: 'analytics_queue', optOut: 'analytics_opt_out', session: 'analytics_session',
  profile: 'analytics_profile', staged: 'analytics_staged_event', localHistory: 'analytics_local_history',
} as const;
const MAX_QUEUE_BYTES = 512_000, MAX_EVENT_BYTES = 128_000, MAX_LOCAL_HISTORY = 120, MAX_LOCAL_HISTORY_BYTES = 180_000;
const TEST_UUID = '00000000-0000-4000-8000-000000000000';
const OPTED_OUT_ID = 'opted-out';
const OPTED_OUT_PLAYER_CODE = 'TRIO-OPTEDOUT';

export type JourneyStage = 'new_player' | 'onboarding' | 'early_adventure' | 'mid_adventure' | 'late_adventure' | 'veteran' | 'free_play_explorer';
export interface PlayerAnalyticsProfile {
  firstSeenAt: string; lastSeenAt: string; firstSeenDate: string; firstAppVersion: string;
  totalFights: number; totalWins: number; totalLosses: number; totalAbandons: number; totalPlayMs: number;
  adventureFights: number; spireFights: number; spireHighestFloor?: number; spireHighestAct?: number;
  freePlayFights: number; classicFights: number; labFights?: number; funUpCount: number; funDownCount: number;
  highestWorldUnlocked: number; highestLevelOrder: number; highestLevelId: string | null;
  levelsClearedCount: number; starsTotal: number; unlocksCount: number;
  favoriteFighter: string | null; favoriteWeapon: string | null;
  fighterCounts: Record<string, number>; weaponCounts: Record<string, number>; sessionCount: number; initialMode: string | null;
}
export interface FightProfileUpdate {
  mode: 'adventure' | 'spire' | 'free_play' | 'classic' | 'lab'; outcome: 'won' | 'survived' | 'lost' | 'practice' | 'left';
  durationMs: number; fighter?: string; weapons?: string[]; levelOrder?: number; levelId?: string; world?: number;
  highestWorldUnlocked?: number; levelsClearedCount?: number; starsTotal?: number; unlocksCount?: number;
  spireFloor?: number; spireAct?: number; funRating?: 'up' | 'down' | null;
}
export interface SessionInfo { sessionId: string; startedAtMs: number; lastActivityAtMs: number; sessionNumber: number; fightIndex: number; }
export interface QueuedEvent { uuid: string; event: string; distinct_id: string; timestamp: string; properties: Record<string, unknown>; }
export interface LocalAnalyticsEvent { uuid: string; event: string; distinctId: string; timestamp: string; properties: Record<string, unknown>; }
interface StagedEvent { uuid: string; event: string; distinctId: string; fightId?: string; timestamp: string; properties: Record<string, unknown>; profileDelta?: FightProfileUpdate; }
export interface CaptureOptions { distinctId?: string; profileDelta?: FightProfileUpdate; deferFlush?: boolean; }
export interface AnalyticsInspectorState {
  enabled: boolean; optedOut: boolean; installId: string; distinctId: string; playerCode: string;
  profile: PlayerAnalyticsProfile; journeyStage: JourneyStage; queuedCount: number; stagedFightId: string | null; localEvents: LocalAnalyticsEvent[];
}

let isTest = typeof process !== 'undefined' && !!process.env?.JEST_WORKER_ID;
let flushing: Promise<void> | null = null, started = false, startRequested = false, unsubscribeLifecycle: (() => void) | null = null;
let stagedMemory: StagedEvent | null | undefined;

export const __enableAnalyticsForTests = () => { isTest = false; };
export const __resetAnalyticsForTests = () => {
  started = false; startRequested = false; flushing = null; stagedMemory = undefined;
  if (unsubscribeLifecycle) { unsubscribeLifecycle(); unsubscribeLifecycle = null; }
};

const readKey = (k: string): string | undefined => { try { const v = storage.getString(k); return v && v.length > 0 ? v : undefined; } catch { return undefined; } };
const writeKey = (k: string, v: string) => { try { storage.set(k, v); } catch { /* quota */ } };
const removeKey = (k: string) => safeStorageRemove(storage, k, true);
const readJson = <T>(k: string, fallback: T): T => { try { const raw = readKey(k); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; } };
const readArray = <T>(k: string): T[] => { const v = readJson<unknown>(k, []); return Array.isArray(v) ? (v as T[]) : []; };
const uuid = (): string => {
  const gc = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto : undefined;
  return gc?.randomUUID ? gc.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = (Math.random() * 16) | 0; return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16); });
};

const isAutoBrowser = () => typeof navigator !== 'undefined' && (navigator as { webdriver?: boolean }).webdriver === true;
export const analyticsOptedOut = (): boolean => readKey(KEYS.optOut) === '1';
export const analyticsEnabled = (): boolean => !isTest && !isCrazyGamesBuild() && !isAutoBrowser() && !analyticsOptedOut();

export const installId = (): string => {
  if (isTest) return TEST_UUID;
  if (analyticsOptedOut()) return readKey(KEYS.install) ?? OPTED_OUT_ID;
  let id = readKey(KEYS.install);
  if (!id) { id = uuid(); writeKey(KEYS.install, id); }
  return id;
};
export const distinctId = (): string => {
  if (analyticsOptedOut()) return readKey(KEYS.distinctId) ?? readKey(KEYS.install) ?? OPTED_OUT_ID;
  return readKey(KEYS.distinctId) ?? installId();
};
export const playerCode = (): string => {
  const cached = readKey(KEYS.playerCode);
  if (cached) return cached;
  if (analyticsOptedOut()) return OPTED_OUT_PLAYER_CODE;
  const code = `TRIO-${fnv1a32(installId()).toString(16).toUpperCase().padStart(8, '0')}`;
  writeKey(KEYS.playerCode, code);
  return code;
};

const ensureLifecycleSubscribed = () => {
  if (unsubscribeLifecycle) return;
  unsubscribeLifecycle = subscribeAppActive(active => {
    if (!analyticsEnabled()) return;
    if (active) { touchSession(); void flush(); }
    else if (!commitStagedEvent('app_backgrounded', true)) void flush();
  });
};

export const resetLocalAnalyticsState = () => {
  removeKey(KEYS.queue);
  removeKey(KEYS.staged);
  removeKey(KEYS.session);
  removeKey(KEYS.profile);
  removeKey(KEYS.localHistory);
  stagedMemory = null;
};

export const setAnalyticsEnabled = (on: boolean) => {
  if (on) {
    removeKey(KEYS.optOut);
    stagedMemory = undefined;
    if (startRequested) {
      if (!started) startAnalytics();
      else ensureLifecycleSubscribed();
    }
  } else {
    writeKey(KEYS.optOut, '1');
    removeKey(KEYS.queue);
    removeKey(KEYS.staged);
    removeKey(KEYS.session);
    stagedMemory = null;
    started = false;
    if (unsubscribeLifecycle) { unsubscribeLifecycle(); unsubscribeLifecycle = null; }
  }
};

const emptyProfile = (nowIso: string): PlayerAnalyticsProfile => ({
  firstSeenAt: nowIso, lastSeenAt: nowIso, firstSeenDate: nowIso.slice(0, 10), firstAppVersion: APP_VERSION,
  totalFights: 0, totalWins: 0, totalLosses: 0, totalAbandons: 0, totalPlayMs: 0, adventureFights: 0, spireFights: 0,
  spireHighestFloor: 0, spireHighestAct: 0, freePlayFights: 0, classicFights: 0, labFights: 0, funUpCount: 0, funDownCount: 0,
  highestWorldUnlocked: 1, highestLevelOrder: 0, highestLevelId: null, levelsClearedCount: 0, starsTotal: 0, unlocksCount: 0,
  favoriteFighter: null, favoriteWeapon: null, fighterCounts: {}, weaponCounts: {}, sessionCount: 0, initialMode: null,
});

export const readPlayerProfile = (): PlayerAnalyticsProfile => {
  const parsed = readJson<Partial<PlayerAnalyticsProfile> | null>(KEYS.profile, null);
  if (parsed && typeof parsed.firstSeenAt === 'string') {
    return { ...emptyProfile(parsed.firstSeenAt), ...parsed, fighterCounts: parsed.fighterCounts ?? {}, weaponCounts: parsed.weaponCounts ?? {} };
  }
  const created = emptyProfile(new Date().toISOString());
  if (!analyticsOptedOut()) writeKey(KEYS.profile, JSON.stringify(created));
  return created;
};

export const computeJourneyStage = (p: PlayerAnalyticsProfile): JourneyStage => {
  // Stage names are older than Summit Peak; they are kept so a player's history stays on one line.
  const floor = p.spireHighestFloor ?? 0, act = p.spireHighestAct ?? 0, climbed = p.labFights ?? 0;
  const any = Math.max(p.totalFights, p.adventureFights + p.spireFights + p.freePlayFights + p.classicFights + (p.labFights ?? 0));
  if (p.levelsClearedCount >= 12 || p.highestWorldUnlocked >= 4 || p.spireFights >= 15 || floor >= 15 || act >= 3 || climbed >= 40) return 'veteran';
  if (p.highestLevelOrder >= 15 || p.highestWorldUnlocked >= 3 || p.spireFights >= 8 || floor >= 8 || act >= 2 || climbed >= 20) return 'late_adventure';
  if (p.highestLevelOrder >= 7 || p.highestWorldUnlocked >= 2 || p.spireFights >= 4 || floor >= 4 || climbed >= 8) return 'mid_adventure';
  if ((p.adventureFights > 0 && p.levelsClearedCount >= 1) || p.spireFights >= 2 || (p.spireFights >= 1 && p.totalWins >= 1) || floor >= 2 || climbed >= 2) return 'early_adventure';
  return p.freePlayFights >= 2 ? 'free_play_explorer' : any >= 1 ? 'onboarding' : 'new_player';
};

const topKey = (counts: Record<string, number>): string | null => {
  let best: string | null = null, max = 0;
  for (const [k, v] of Object.entries(counts)) if (v > max) { best = k; max = v; }
  return best;
};

const applyProfileDelta = (p: PlayerAnalyticsProfile, d: FightProfileUpdate | undefined, sessNum: number, nowIso: string): PlayerAnalyticsProfile => {
  const next: PlayerAnalyticsProfile = {
    ...p, fighterCounts: { ...p.fighterCounts }, weaponCounts: { ...p.weaponCounts },
    lastSeenAt: nowIso, sessionCount: Math.max(p.sessionCount, sessNum),
  };
  if (!d) return next;
  next.totalFights += 1;
  if (d.outcome === 'won' || d.outcome === 'survived') next.totalWins += 1;
  else if (d.outcome === 'lost') next.totalLosses += 1;
  else if (d.outcome === 'left') next.totalAbandons += 1;
  next.totalPlayMs += Math.max(0, Math.round(d.durationMs));
  if (!next.initialMode) next.initialMode = d.mode;
  if (d.mode === 'lab') next.labFights = (next.labFights ?? 0) + 1;
  else next[d.mode === 'adventure' ? 'adventureFights' : d.mode === 'spire' ? 'spireFights' : d.mode === 'free_play' ? 'freePlayFights' : 'classicFights'] += 1;
  if (d.funRating === 'up') next.funUpCount += 1; else if (d.funRating === 'down') next.funDownCount += 1;

  const maxOf = (cur: number | undefined, v: number | undefined) => (typeof v === 'number' ? Math.max(cur ?? 0, v) : cur ?? 0);
  next.highestWorldUnlocked = maxOf(next.highestWorldUnlocked, d.highestWorldUnlocked);
  next.levelsClearedCount = maxOf(next.levelsClearedCount, d.levelsClearedCount);
  next.starsTotal = maxOf(next.starsTotal, d.starsTotal);
  next.unlocksCount = maxOf(next.unlocksCount, d.unlocksCount);
  next.spireHighestFloor = maxOf(next.spireHighestFloor, d.spireFloor);
  next.spireHighestAct = maxOf(next.spireHighestAct, d.spireAct);
  if (typeof d.levelOrder === 'number' && d.levelOrder > next.highestLevelOrder) {
    next.highestLevelOrder = d.levelOrder; next.highestLevelId = d.levelId ?? next.highestLevelId;
  }
  if (d.fighter) { next.fighterCounts[d.fighter] = (next.fighterCounts[d.fighter] ?? 0) + 1; next.favoriteFighter = topKey(next.fighterCounts); }
  if (d.weapons) { for (const w of d.weapons) next.weaponCounts[w] = (next.weaponCounts[w] ?? 0) + 1; next.favoriteWeapon = topKey(next.weaponCounts); }
  return next;
};

const buildPersonProps = (p: PlayerAnalyticsProfile) => {
  const decided = p.totalWins + p.totalLosses, rated = p.funUpCount + p.funDownCount, stage = computeJourneyStage(p);
  return {
    stage,
    $set_once: {
      first_seen_at: p.firstSeenAt, first_seen_date: p.firstSeenDate, first_app_version: p.firstAppVersion,
      install_platform: Platform.OS, ...(p.initialMode ? { initial_mode: p.initialMode } : {}),
    },
    $set: {
      player_code: playerCode(), journey_stage: stage, app_version: APP_VERSION, last_seen_at: p.lastSeenAt,
      total_fights: p.totalFights, total_wins: p.totalWins, total_losses: p.totalLosses, total_abandons: p.totalAbandons,
      win_rate: decided > 0 ? round3(p.totalWins / decided) : null, fun_rate: rated > 0 ? round3(p.funUpCount / rated) : null,
      fun_ratings_count: rated, adventure_fights: p.adventureFights, spire_fights: p.spireFights,
      spire_highest_floor: p.spireHighestFloor ?? 0, spire_highest_act: p.spireHighestAct ?? 0,
      free_play_fights: p.freePlayFights, classic_fights: p.classicFights, lab_fights: p.labFights ?? 0,
      highest_world_unlocked: p.highestWorldUnlocked, highest_level_order: p.highestLevelOrder,
      highest_level_id: p.highestLevelId, levels_cleared_count: p.levelsClearedCount, stars_total: p.starsTotal,
      unlocks_count: p.unlocksCount, favorite_fighter: p.favoriteFighter, favorite_weapon: p.favoriteWeapon,
      session_count: p.sessionCount, total_play_min: round1(p.totalPlayMs / 60_000),
    },
  };
};

export const touchSession = (nowMs: number = Date.now(), opts: { incrementFight?: boolean } = {}): SessionInfo => {
  const p = readJson<Partial<SessionInfo> | null>(KEYS.session, null);
  const cur = p && typeof p.sessionId === 'string' && Number.isFinite(p.lastActivityAtMs) && Number.isFinite(p.startedAtMs) &&
    Number.isFinite(p.sessionNumber) && Number.isFinite(p.fightIndex) ? (p as SessionInfo) : null;
  const next: SessionInfo = !cur || nowMs - cur.lastActivityAtMs > SESSION_TIMEOUT_MS
    ? { sessionId: isTest ? TEST_UUID : uuid(), startedAtMs: nowMs, lastActivityAtMs: nowMs, sessionNumber: (cur?.sessionNumber ?? 0) + 1, fightIndex: opts.incrementFight ? 1 : 0 }
    : { ...cur, lastActivityAtMs: nowMs, fightIndex: opts.incrementFight ? cur.fightIndex + 1 : cur.fightIndex };
  writeKey(KEYS.session, JSON.stringify(next));
  return next;
};

const writeQueue = (events: QueuedEvent[]) => {
  let kept = events;
  while (kept.length > 1 && JSON.stringify(kept).length > MAX_QUEUE_BYTES) kept = kept.slice(1);
  if (kept.length === 0) removeKey(KEYS.queue); else writeKey(KEYS.queue, JSON.stringify(kept));
};
const stripHeavy = ({
  recording: _r,
  save: _s,
  lab_fight_recording: _lr,
  lab_shop_log: _sl,
  lab_post_shop_log: _psl,
  ...summary
}: Record<string, unknown>) => summary;
const writeLocalHistory = (events: LocalAnalyticsEvent[]) => {
  let kept = events.slice(-MAX_LOCAL_HISTORY);
  while (kept.length > 1 && JSON.stringify(kept).length > MAX_LOCAL_HISTORY_BYTES) {
    kept = kept.slice(1);
  }
  if (kept.length === 0) removeKey(KEYS.localHistory);
  else writeKey(KEYS.localHistory, JSON.stringify(kept));
};
const readStaged = (): StagedEvent | null => {
  if (stagedMemory !== undefined) return stagedMemory;
  const raw = readKey(KEYS.staged);
  if (!raw) return (stagedMemory = null);
  try { return (stagedMemory = JSON.parse(raw) as StagedEvent); } catch { removeKey(KEYS.staged); return (stagedMemory = null); }
};
const writeStaged = (ev: StagedEvent | null) => { stagedMemory = ev; if (!ev) removeKey(KEYS.staged); else writeKey(KEYS.staged, JSON.stringify(ev)); };

export const flush = (): Promise<void> => {
  if (!analyticsEnabled()) return Promise.resolve();
  if (flushing) return flushing;
  const batch = readArray<QueuedEvent>(KEYS.queue);
  if (batch.length === 0) return Promise.resolve();
  let drainMore = false;
  const body = JSON.stringify({ api_key: POSTHOG_PROJECT_KEY, batch });
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 15_000) : null;
  flushing = fetch(`${POSTHOG_HOST}/batch/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body,
    ...(controller ? { signal: controller.signal } : {}),
    ...(Platform.OS === 'web' ? { keepalive: body.length < 60_000 } : {}),
  })
    .then(res => {
      if (!res.ok && (res.status >= 500 || res.status === 429 || res.status === 408)) return;
      if (!res.ok && __DEV__) console.warn('[analytics] batch rejected', res.status);
      const sent = new Set(batch.map(e => e.uuid));
      const remaining = readArray<QueuedEvent>(KEYS.queue).filter(e => !sent.has(e.uuid));
      writeQueue(remaining);
      if (remaining.length > 0) drainMore = true;
    })
    .catch(() => { /* offline */ })
    .then(() => {
      if (timeoutId) clearTimeout(timeoutId);
      flushing = null;
      return drainMore ? flush() : undefined;
    });
  return flushing;
};

const commitEnvelope = (
  event: string, properties: Record<string, unknown>,
  opts: { uuid?: string; distinctId?: string; timestamp?: string; profileDelta?: FightProfileUpdate; incrementFightSession?: boolean; deferFlush?: boolean } = {}
) => {
  if (!analyticsEnabled()) return;
  try {
    const nowMs = opts.timestamp ? Date.parse(opts.timestamp) || Date.now() : Date.now();
    const nowIso = opts.timestamp ?? new Date(nowMs).toISOString();
    const session = touchSession(nowMs, { incrementFight: opts.incrementFightSession });
    const nextProfile = applyProfileDelta(readPlayerProfile(), opts.profileDelta, session.sessionNumber, nowIso);
    writeKey(KEYS.profile, JSON.stringify(nextProfile));
    const person = buildPersonProps(nextProfile);

    const qEvent: QueuedEvent = {
      uuid: opts.uuid ?? uuid(), event, distinct_id: opts.distinctId ?? distinctId(), timestamp: nowIso,
      properties: {
        $lib: 'trioevo', $app_version: APP_VERSION, app_version: APP_VERSION, balance_era: CURRENT_BALANCE_ERA_ID,
        $os: Platform.OS, platform: Platform.OS, env: __DEV__ ? 'dev' : 'prod', player_code: playerCode(), $process_person_profile: true,
        $geoip_disable: true, $ip: null,
        $session_id: session.sessionId, session_number: session.sessionNumber, session_fight_index: session.fightIndex,
        session_elapsed_sec: Math.max(0, Math.round((nowMs - session.startedAtMs) / 1000)),
        days_since_install: Math.max(0, Math.floor((nowMs - (Date.parse(nextProfile.firstSeenAt) || nowMs)) / 86_400_000)),
        journey_stage: person.stage, ...properties,
        $set_once: { ...person.$set_once, ...((properties.$set_once as Record<string, unknown> | undefined) ?? {}) },
        $set: { ...person.$set, ...((properties.$set as Record<string, unknown> | undefined) ?? {}) },
      },
    };
    if (JSON.stringify(qEvent).length > MAX_EVENT_BYTES) qEvent.properties = { ...stripHeavy(qEvent.properties), truncated: true };
    writeQueue([...readArray<QueuedEvent>(KEYS.queue), qEvent]);
    try {
      const compact: LocalAnalyticsEvent = { uuid: qEvent.uuid, event: qEvent.event, distinctId: qEvent.distinct_id, timestamp: qEvent.timestamp, properties: stripHeavy(qEvent.properties) };
      writeLocalHistory([...readArray<LocalAnalyticsEvent>(KEYS.localHistory), compact]);
    } catch { /* ignore */ }
    if (!opts.deferFlush) void flush();
  } catch (err) {
    if (__DEV__) console.warn('[analytics] capture failed', err);
  }
};

export const capture = (event: string, properties: Record<string, unknown> = {}, options: CaptureOptions = {}) =>
  commitEnvelope(event, properties, { distinctId: options.distinctId, profileDelta: options.profileDelta, incrementFightSession: event === 'fight_ended', deferFlush: options.deferFlush });

export const stageEvent = (event: string, properties: Record<string, unknown>, opts: { fightId?: string; profileDelta?: FightProfileUpdate } = {}) => {
  if (!analyticsEnabled()) return;
  if (readStaged()) commitStagedEvent('superseded', false);
  writeStaged({ uuid: uuid(), event, distinctId: distinctId(), fightId: opts.fightId, timestamp: new Date().toISOString(), properties, profileDelta: opts.profileDelta });
};

export const updateFightFeedbackInAnalytics = (
  fightId: string, feedback: { funRating?: 'up' | 'down' | null; funTags?: string[] } = {}, extra: { replayOpened?: boolean } = {}
): boolean => {
  const patch: Record<string, unknown> = {};
  if (feedback.funRating !== undefined) { patch.fun_rating = feedback.funRating; patch.fun_score = feedback.funRating === 'up' ? 1 : feedback.funRating === 'down' ? 0 : null; }
  if (feedback.funTags !== undefined) patch.fun_tags = feedback.funTags;
  if (extra.replayOpened !== undefined) patch.replay_opened = extra.replayOpened;
  if (Object.keys(patch).length === 0) return false;

  let updated = false;
  const compactPatch = stripHeavy(patch);
  if (Object.keys(compactPatch).length > 0) {
    const nextHist = readArray<LocalAnalyticsEvent>(KEYS.localHistory).map(item =>
      item.properties.fight_id === fightId ? ((updated = true), { ...item, properties: { ...item.properties, ...compactPatch } }) : item
    );
    if (updated) writeLocalHistory(nextHist);
  }
  const staged = readStaged();
  if (!staged || staged.fightId !== fightId) return false;
  writeStaged({
    ...staged, properties: { ...staged.properties, ...patch },
    profileDelta: staged.profileDelta && feedback.funRating !== undefined ? { ...staged.profileDelta, funRating: feedback.funRating } : staged.profileDelta,
  });
  return true;
};

/**
 * Patches additional summary properties onto an already-staged `fight_ended` event in place
 * (e.g. post-fight Shop decisions before Floor N+1 or abandon-in-shop), preserving the strict
 * one-event-per-fight rule without emitting any extra PostHog event.
 */
export const patchStagedFightProperties = (
  fightId: string,
  patch: Record<string, unknown>
): boolean => {
  if (!analyticsEnabled() || !fightId || Object.keys(patch).length === 0) return false;
  const staged = readStaged();
  if (!staged || staged.fightId !== fightId) return false;
  writeStaged({ ...staged, properties: { ...staged.properties, ...patch } });
  let updated = false;
  const compactPatch = stripHeavy(patch);
  if (Object.keys(compactPatch).length > 0) {
    const nextHist = readArray<LocalAnalyticsEvent>(KEYS.localHistory).map(item =>
      item.properties.fight_id === fightId ? ((updated = true), { ...item, properties: { ...item.properties, ...compactPatch } }) : item
    );
    if (updated) writeLocalHistory(nextHist);
  }
  return true;
};

export const commitStagedEvent = (reason = 'navigation', flushNow = true): boolean => {
  const staged = readStaged();
  if (!staged) return false;
  writeStaged(null);
  commitEnvelope(staged.event, { ...staged.properties, commit_reason: reason }, {
    uuid: staged.uuid, distinctId: staged.distinctId, timestamp: staged.timestamp,
    profileDelta: staged.profileDelta, incrementFightSession: staged.event === 'fight_ended', deferFlush: !flushNow,
  });
  return true;
};

export const getAnalyticsInspectorState = (): AnalyticsInspectorState => {
  const profile = readPlayerProfile();
  return {
    enabled: analyticsEnabled(), optedOut: analyticsOptedOut(),
    installId: isTest ? TEST_UUID : installId(), distinctId: isTest ? TEST_UUID : distinctId(),
    playerCode: isTest ? 'TRIO-TEST0000' : playerCode(), profile, journeyStage: computeJourneyStage(profile),
    queuedCount: readArray<QueuedEvent>(KEYS.queue).length, stagedFightId: readStaged()?.fightId ?? null,
    localEvents: readArray<LocalAnalyticsEvent>(KEYS.localHistory),
  };
};

export const clearAnalyticsInspectorHistory = () => removeKey(KEYS.localHistory);

export const startAnalytics = () => {
  startRequested = true;
  if (started || !analyticsEnabled()) return;
  started = true;
  if (readStaged()) commitStagedEvent('recovered_on_start', false);
  touchSession();
  capture('app_opened');
  ensureLifecycleSubscribed();
};
