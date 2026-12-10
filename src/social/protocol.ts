/**
 * NShapes Social, Leaderboards, Friends & Watchable Replays — Shared Protocol.
 *
 * Pure TypeScript (zero React Native / DOM / Node dependencies) shared 1:1
 * between the Cloudflare Worker (`workers/coop-room`) and the NShapes client
 * (Web, iOS, Android, Steam).
 */

export const SOCIAL_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SOCIAL_FRIEND_CODE_LENGTH = 6;
export const SOCIAL_REPLAY_ID_LENGTH = 7;
export const SOCIAL_MAX_DISPLAY_NAME_LEN = 24;
export const SOCIAL_MAX_RECORDING_BYTES = 192 * 1024; // 192 KB generous cap for long multi-wave fights
export const SOCIAL_MAX_APPEARANCE_BYTES = 16 * 1024; // 16 KB cap for frozen appearance snapshots
export const SOCIAL_MAX_PACE_POINTS = 64;
export const SOCIAL_MAX_LEADERBOARD_LIMIT = 50;

export type SocialMetric = 'dpm' | 'fastest' | 'biggest_hit';
export type SocialAudience = 'global' | 'friends';
export type SocialRunMode = 'adventure' | 'summit';

export const SOCIAL_METRICS: readonly SocialMetric[] = ['dpm', 'fastest', 'biggest_hit'] as const;

export const SOCIAL_METRIC_LABELS: Readonly<Record<SocialMetric, { short: string; label: string }>> = {
  dpm: { short: 'DPM', label: 'Damage / Min' },
  fastest: { short: 'Fastest', label: 'Fastest Win' },
  biggest_hit: { short: 'Big Hit', label: 'Biggest Hit' },
};

export interface SocialWeaponBuildEntry {
  id: string;
  level: number;
  evolutionId?: string;
}

export interface SocialBuildSnapshot {
  fighter: string;
  weapons: SocialWeaponBuildEntry[];
  skillNodes?: string[];
  upgrades?: Record<string, number>;
  levelId?: string;
  levelName?: string;
  foeName?: string;
  foeIcon?: string;
  stars?: number;
  ascension?: number;
  mutatorId?: string;
  mutatorName?: string;
  dailyDate?: string;
  floorsCleared?: number;
  act?: number;
}

/** Compact enemy-HP & cumulative-damage trace point for Head-to-Head curves & Challenge Pace Pip. */
export interface PaceTracePoint {
  /** Fight elapsed time in milliseconds. */
  tMs: number;
  /** Remaining enemy HP ratio (0..1, 0 = defeated). */
  foeHpPct: number;
  /** Cumulative damage dealt at `tMs`. */
  dmg: number;
}

export interface SocialRunStats {
  dpm: number;
  clearMs: number;
  biggestHit: number;
  totalDamage: number;
  matches: number;
  mistakes: number;
  stars: number;
  victory: boolean;
  floorsCleared?: number;
  act?: number;
  ascension?: number;
}

/** Minimal deterministic state needed to replay a fight 1:1 on any client (pre-serialized JSON strings for zero-overhead Worker RPC). */
export interface SocialReplayBundle {
  /** Compact serialized `FightRecording` JSON string. */
  recordingJson: string;
  /** Minimal serialized save snapshot (`selectedFighter`, `equipped`, `weaponLevels`, `equippedEvolutions`, `skillNodes`, `upgrades`, `stars`). */
  saveSnapshotJson?: string;
  /** Optional serialized Summit synthetic LevelDef snapshot so Summit boss/peak fights replay identically. */
  levelSnapshotJson?: string;
}

// ─── Frozen Appearance & Wardrobe Snapshot Contracts ────────────────────────

export const FROZEN_COSMETIC_SLOTS = [
  'hat',
  'eyewear',
  'neck',
  'outfit',
  'cape',
  'prop',
] as const;

export type FrozenCosmeticSlot = (typeof FROZEN_COSMETIC_SLOTS)[number];

export const FROZEN_EYE_STYLE_IDS = [
  'happy_arcs',
  'chill_lines',
  'diamond_gleam',
  'googly_wide',
  'star_eyes',
  'spiral_swirl',
  'plus_cross',
  'sleepy_lids',
  'target_rings',
  'cozy_dots',
] as const;

export type FrozenEyeStyleId = (typeof FROZEN_EYE_STYLE_IDS)[number];
export type FrozenEyeStyleSelection = 'default' | FrozenEyeStyleId;

const FROZEN_EYE_STYLE_SET: ReadonlySet<string> = new Set(FROZEN_EYE_STYLE_IDS);

/**
 * Pure structural mirror of `WardrobeLoadout` (zero RN/rig imports) so both
 * Worker and Client can freeze/serialize/validate cosmetics 1:1 and pass
 * `appearance.wardrobe` directly to `<FighterAvatar loadoutOverride={...} />`.
 */
export interface FrozenWardrobeSnapshot {
  hat: string | null;
  eyewear: string | null;
  neck: string | null;
  outfit: string | null;
  cape: string | null;
  prop: string | null;
  eyeStyle: FrozenEyeStyleSelection;
  swatches: Partial<Record<FrozenCosmeticSlot, string>>;
  favoriteEmoteId: string | null;
}

/**
 * Explicit empty wardrobe passed as `loadoutOverride` for legacy leaderboard/replay
 * rows that predate frozen appearance snapshots, so the viewer's own local wardrobe
 * NEVER leaks onto other players' portraits.
 */
export const EMPTY_FROZEN_WARDROBE: Readonly<FrozenWardrobeSnapshot> = Object.freeze({
  hat: null,
  eyewear: null,
  neck: null,
  outfit: null,
  cape: null,
  prop: null,
  eyeStyle: 'default',
  swatches: Object.freeze({}),
  favoriteEmoteId: null,
});

export interface FrozenWeaponSnapshot {
  id: string;
  name: string;
  icon?: string;
  level: number;
  evolutionId?: string;
  evolutionName?: string;
}

export interface FrozenAppearanceSnapshot {
  v: 1;
  fighter: string;
  rigId?: string;
  wardrobe: FrozenWardrobeSnapshot;
  weaponSnapshots?: FrozenWeaponSnapshot[];
  foeName?: string;
  foeIcon?: string;
  appVersion?: string;
}

export interface SocialProfile {
  playerId: string;
  displayName: string;
  /** True once the player explicitly chose a custom username; false while on auto-generated name. */
  hasCustomName?: boolean;
  fighter: string;
  /** Optional current default wardrobe for Friends list avatars. */
  wardrobe?: FrozenWardrobeSnapshot | null;
  friendCode: string;
  createdAt: number;
  updatedAt: number;
}

export interface SocialProfileWithToken extends SocialProfile {
  token: string;
}

export interface SocialFriendEntry {
  playerId: string;
  displayName: string;
  hasCustomName?: boolean;
  fighter: string;
  wardrobe?: FrozenWardrobeSnapshot | null;
  friendCode: string;
  pairedAt: number;
}

/** Canonical run metadata shared 1:1 between Leaderboard rows and Shared Replays. */
export interface SocialRunSummary {
  replayId: string;
  scope: string;
  mode: SocialRunMode;
  playerId: string;
  displayName: string;
  hasCustomName?: boolean;
  friendCode: string;
  fighter: string;
  /** Frozen art/cosmetics snapshot from submission time (`null` on legacy rows). */
  appearance?: FrozenAppearanceSnapshot | null;
  seed: number;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  paceTrace: PaceTracePoint[];
  hasRecording?: boolean;
  createdAt: number;
  appVersion?: string;
  balanceEra?: string;
}

export interface SocialLeaderboardEntry extends SocialRunSummary {
  rank: number;
  hasRecording: boolean;
  isSelf?: boolean;
  isFriend?: boolean;
}

export interface SocialRivalSummary {
  entry: SocialLeaderboardEntry;
  relation: 'challenged' | 'ahead' | 'behind';
  dpmDelta: number;
  clearMsDelta: number;
  biggestHitDelta: number;
}

export interface SocialReplayResponse extends SocialRunSummary {
  replayBundle: SocialReplayBundle | null;
}

// ─── HTTP Request / Response Contracts ──────────────────────────────────────

export interface UpsertProfileRequest {
  playerId?: string;
  displayName: string;
  fighter: string;
  hasCustomName?: boolean;
  wardrobe?: FrozenWardrobeSnapshot | null;
}

export interface PatchProfileRequest {
  displayName?: string;
  fighter?: string;
  wardrobe?: FrozenWardrobeSnapshot | null;
}

export interface PairFriendRequest {
  friendCode: string;
}

export interface PairFriendResponse {
  friend: SocialFriendEntry;
  alreadyFriends: boolean;
}

export interface SubmitRunRequest {
  scope: string;
  mode: SocialRunMode;
  seed: number;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  paceTrace: PaceTracePoint[];
  replayBundle?: SocialReplayBundle | null;
  challengedReplayId?: string;
  /** Frozen fighter cosmetics + weapon display metadata at submission time. */
  appearance?: FrozenAppearanceSnapshot | null;
  /** Deterministic per-run client ID for idempotent retries. */
  clientRunId?: string;
  appVersion?: string;
  balanceEra?: string;
}

export type SocialSubmitRunRequest = SubmitRunRequest;

export interface SubmitRunResponse {
  replayId: string;
  scope: string;
  ranks: {
    global: Record<SocialMetric, number | null>;
    friends: Record<SocialMetric, number | null>;
  };
  friendCount: number;
  rival: SocialRivalSummary | null;
}

export interface LeaderboardResponse {
  scope: string;
  metric: SocialMetric;
  view: SocialAudience;
  entries: SocialLeaderboardEntry[];
  selfEntry: SocialLeaderboardEntry | null;
  totalCount: number;
  friendCount: number;
}

// ─── Pure Normalizers & Scope Helpers ───────────────────────────────────────

export function normalizeFriendCode(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== SOCIAL_FRIEND_CODE_LENGTH) return undefined;
  return /^[A-Z0-9]{6}$/.test(cleaned) ? cleaned : undefined;
}

export function formatFriendCodeDisplay(code: string): string {
  const clean = normalizeFriendCode(code);
  if (!clean) return code.trim().toUpperCase();
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

export function normalizeReplayId(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 5 || cleaned.length > 12) return undefined;
  return cleaned;
}

const DISPLAY_NAME_INVISIBLE_GLOBAL_RE =
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function sanitizeDisplayName(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return 'Trail Critter';
  const cleaned = raw
    .replace(DISPLAY_NAME_INVISIBLE_GLOBAL_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SOCIAL_MAX_DISPLAY_NAME_LEN)
    .trim();
  return cleaned || 'Trail Critter';
}

function cleanAssetId(raw: unknown, maxLen = 64): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned.length > 0 && cleaned.length <= maxLen ? cleaned : null;
}

function cleanShortText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLen) : undefined;
}

/** Pure sanitizer producing a safe `FrozenWardrobeSnapshot` usable in both Worker & Client. */
export function sanitizeFrozenWardrobe(raw: unknown): FrozenWardrobeSnapshot {
  const base: FrozenWardrobeSnapshot = {
    hat: null,
    eyewear: null,
    neck: null,
    outfit: null,
    cape: null,
    prop: null,
    eyeStyle: 'default',
    swatches: {},
    favoriteEmoteId: null,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  for (const slot of FROZEN_COSMETIC_SLOTS) {
    base[slot] = cleanAssetId(obj[slot]);
  }
  const rawEye = cleanAssetId(obj.eyeStyle, 32);
  base.eyeStyle =
    rawEye && FROZEN_EYE_STYLE_SET.has(rawEye) ? (rawEye as FrozenEyeStyleId) : 'default';

  const rawSwatches = obj.swatches;
  if (rawSwatches && typeof rawSwatches === 'object' && !Array.isArray(rawSwatches)) {
    const swatches: Partial<Record<FrozenCosmeticSlot, string>> = {};
    for (const slot of FROZEN_COSMETIC_SLOTS) {
      const sw = cleanAssetId((rawSwatches as Record<string, unknown>)[slot]);
      if (sw && base[slot]) swatches[slot] = sw;
    }
    base.swatches = swatches;
  }
  base.favoriteEmoteId = cleanAssetId(obj.favoriteEmoteId);
  return base;
}

/** Pure sanitizer for a frozen run appearance snapshot (`null` if missing/invalid). */
export function sanitizeFrozenAppearance(
  raw: unknown,
  fallbackFighter = 'Orange Tabby',
): FrozenAppearanceSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const fighter = cleanShortText(obj.fighter, 32) ?? fallbackFighter;
  const rigId = cleanAssetId(obj.rigId, 40) ?? undefined;
  const wardrobe = sanitizeFrozenWardrobe(obj.wardrobe);

  let weaponSnapshots: FrozenWeaponSnapshot[] | undefined;
  if (Array.isArray(obj.weaponSnapshots)) {
    const cleanedWeapons: FrozenWeaponSnapshot[] = [];
    for (const item of obj.weaponSnapshots.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const w = item as Record<string, unknown>;
      const id = cleanAssetId(w.id, 48);
      if (!id) continue;
      const name = cleanShortText(w.name, 48) ?? id;
      const icon = cleanAssetId(w.icon, 64) ?? undefined;
      const rawLevel = Math.round(Number(w.level) || 1);
      const level = Math.max(1, Math.min(10, rawLevel));
      const evolutionId = cleanAssetId(w.evolutionId, 80) ?? undefined;
      const evolutionName = cleanShortText(w.evolutionName, 64);
      cleanedWeapons.push({
        id,
        name,
        ...(icon ? { icon } : {}),
        level,
        ...(evolutionId ? { evolutionId } : {}),
        ...(evolutionName ? { evolutionName } : {}),
      });
    }
    if (cleanedWeapons.length > 0) weaponSnapshots = cleanedWeapons;
  }

  const foeName = cleanShortText(obj.foeName, 48);
  const foeIcon = cleanAssetId(obj.foeIcon, 64) ?? undefined;
  const appVersion = cleanShortText(obj.appVersion, 24);

  return {
    v: 1,
    fighter,
    ...(rigId ? { rigId } : {}),
    wardrobe,
    ...(weaponSnapshots ? { weaponSnapshots } : {}),
    ...(foeName ? { foeName } : {}),
    ...(foeIcon ? { foeIcon } : {}),
    ...(appVersion ? { appVersion } : {}),
  };
}

/** Resolve a frozen wardrobe safely: returns explicit `EMPTY_FROZEN_WARDROBE` if missing so viewer wardrobe never leaks. */
export function resolveFrozenWardrobe(
  appearance?: FrozenAppearanceSnapshot | null,
): FrozenWardrobeSnapshot {
  if (!appearance?.wardrobe) return EMPTY_FROZEN_WARDROBE as FrozenWardrobeSnapshot;
  return appearance.wardrobe;
}

export function isValidSocialMetric(raw?: string | null): raw is SocialMetric {
  return raw === 'dpm' || raw === 'fastest' || raw === 'biggest_hit';
}

export function isValidSocialAudience(raw?: string | null): raw is SocialAudience {
  return raw === 'global' || raw === 'friends';
}

export function adventureLeaderboardScope(levelId: string): string {
  return `adventure:${levelId.trim()}`;
}

export function summitDailyLeaderboardScope(dateKey: string): string {
  return `summit:daily:${dateKey.trim()}`;
}

export function summitStandardLeaderboardScope(): string {
  return 'summit:standard';
}

export function isValidScope(scope?: string | null): boolean {
  if (!scope || typeof scope !== 'string') return false;
  const s = scope.trim();
  if (s.length < 4 || s.length > 64) return false;
  return (
    /^adventure:[A-Za-z0-9_-]{1,20}$/.test(s) ||
    /^summit:daily:\d{4}-\d{2}-\d{2}$/.test(s) ||
    s === 'summit:standard' ||
    /^freeplay:daily:\d{4}-\d{2}-\d{2}$/.test(s)
  );
}

export function generateSocialCode(
  length: number = SOCIAL_FRIEND_CODE_LENGTH,
  randomByte: () => number = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(1);
      crypto.getRandomValues(buf);
      return buf[0];
    }
    return Math.floor(Math.random() * 256);
  },
): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SOCIAL_CODE_ALPHABET[randomByte() % SOCIAL_CODE_ALPHABET.length];
  }
  return out;
}

export function sanitizePaceTrace(points?: readonly PaceTracePoint[] | null): PaceTracePoint[] {
  if (!Array.isArray(points) || points.length === 0) return [];
  const valid: PaceTracePoint[] = [];
  for (const pt of points) {
    if (!pt || typeof pt !== 'object') continue;
    const rawT = Number(pt.tMs);
    const rawHp = Number(pt.foeHpPct);
    const rawDmg = Number(pt.dmg);
    const tMs = Number.isFinite(rawT) ? Math.max(0, Math.round(rawT)) : 0;
    const foeHpPct = Number.isFinite(rawHp) ? Math.max(0, Math.min(1, rawHp)) : 0;
    const dmg = Number.isFinite(rawDmg) ? Math.max(0, Math.round(rawDmg)) : 0;
    valid.push({ tMs, foeHpPct: Math.round(foeHpPct * 1000) / 1000, dmg });
  }
  valid.sort((a, b) => a.tMs - b.tMs);
  if (valid.length <= SOCIAL_MAX_PACE_POINTS) return valid;
  // Uniformly downsample while strictly preserving first and last points.
  const sampled: PaceTracePoint[] = [valid[0]];
  const step = (valid.length - 1) / (SOCIAL_MAX_PACE_POINTS - 1);
  for (let i = 1; i < SOCIAL_MAX_PACE_POINTS - 1; i++) {
    sampled.push(valid[Math.round(i * step)]);
  }
  sampled.push(valid[valid.length - 1]);
  return sampled;
}

/** Format milliseconds as a crisp leaderboard timer (`0:34.2` or `1:42.8`). */
export function formatClearTime(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;
  const totalTenths = Math.round(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/** Sample remaining enemy HP ratio (0..1) at `elapsedMs` along a pace trace. */
export function samplePaceHpPct(trace: readonly PaceTracePoint[], elapsedMs: number): number | null {
  if (!trace || trace.length === 0 || !Number.isFinite(elapsedMs)) return null;
  const clampPct = (v: number): number | null =>
    Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null;
  if (!Number.isFinite(trace[0].tMs)) return null;
  if (elapsedMs <= trace[0].tMs) return clampPct(trace[0].foeHpPct);
  const last = trace[trace.length - 1];
  if (!Number.isFinite(last.tMs)) return null;
  if (elapsedMs >= last.tMs) return clampPct(last.foeHpPct);
  for (let i = 1; i < trace.length; i++) {
    const prev = trace[i - 1];
    const curr = trace[i];
    if (!Number.isFinite(prev.tMs) || !Number.isFinite(curr.tMs)) continue;
    if (elapsedMs <= curr.tMs) {
      const span = curr.tMs - prev.tMs;
      if (span <= 0) return clampPct(curr.foeHpPct);
      const ratio = Math.max(0, Math.min(1, (elapsedMs - prev.tMs) / span));
      return clampPct(prev.foeHpPct + (curr.foeHpPct - prev.foeHpPct) * ratio);
    }
  }
  return clampPct(last.foeHpPct);
}
