/**
 * TrioEvo Social, Leaderboards, Friends & Watchable Replays — Shared Protocol.
 * Pure TypeScript (zero React Native / DOM / Node deps) shared 1:1 between Worker & Client.
 */

export const SOCIAL_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SOCIAL_FRIEND_CODE_LENGTH = 6;
export const SOCIAL_REPLAY_ID_LENGTH = 7;
export const SOCIAL_MAX_DISPLAY_NAME_LEN = 24;
export const SOCIAL_MAX_RECORDING_BYTES = 192 * 1024;
export const SOCIAL_MAX_APPEARANCE_BYTES = 16 * 1024;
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

export interface SocialWeaponBuildEntry { id: string; level: number; evolutionId?: string }

export interface SocialBuildSnapshot {
  fighter: string;
  weapons: SocialWeaponBuildEntry[];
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

export interface PaceTracePoint { tMs: number; foeHpPct: number; dmg: number }

export interface SocialRunStats {
  dpm: number; clearMs: number; biggestHit: number; totalDamage: number;
  matches: number; mistakes: number; stars: number; victory: boolean;
  floorsCleared?: number; act?: number; ascension?: number;
}

export interface SocialReplayBundle { recordingJson: string; saveSnapshotJson?: string; levelSnapshotJson?: string }

export const FROZEN_COSMETIC_SLOTS = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'] as const;
export type FrozenCosmeticSlot = (typeof FROZEN_COSMETIC_SLOTS)[number];

export const FROZEN_EYE_STYLE_IDS = [
  'happy_arcs', 'chill_lines', 'diamond_gleam', 'googly_wide', 'star_eyes',
  'spiral_swirl', 'plus_cross', 'sleepy_lids', 'target_rings', 'cozy_dots',
] as const;
export type FrozenEyeStyleId = (typeof FROZEN_EYE_STYLE_IDS)[number];
export type FrozenEyeStyleSelection = 'default' | FrozenEyeStyleId;

const FROZEN_EYE_STYLE_SET: ReadonlySet<string> = new Set(FROZEN_EYE_STYLE_IDS);

export interface FrozenWardrobeSnapshot extends Record<FrozenCosmeticSlot, string | null> {
  eyeStyle: FrozenEyeStyleSelection;
  swatches: Partial<Record<FrozenCosmeticSlot, string>>;
  favoriteEmoteId: string | null;
}

export const EMPTY_FROZEN_WARDROBE: Readonly<FrozenWardrobeSnapshot> = Object.freeze({
  hat: null, eyewear: null, neck: null, outfit: null, cape: null, prop: null,
  eyeStyle: 'default', swatches: Object.freeze({}), favoriteEmoteId: null,
});

export interface FrozenWeaponSnapshot extends SocialWeaponBuildEntry { name: string; icon?: string; evolutionName?: string }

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

interface SocialIdentityBase {
  playerId: string; displayName: string; hasCustomName?: boolean; fighter: string; friendCode: string;
}

export interface SocialProfile extends SocialIdentityBase {
  wardrobe?: FrozenWardrobeSnapshot | null; createdAt: number; updatedAt: number;
}

export interface SocialProfileWithToken extends SocialProfile { token: string }
export interface SocialFriendEntry extends SocialIdentityBase { wardrobe?: FrozenWardrobeSnapshot | null; pairedAt: number }

export interface SocialRunSummary extends SocialIdentityBase {
  replayId: string; scope: string; mode: SocialRunMode;
  appearance?: FrozenAppearanceSnapshot | null; seed: number;
  stats: SocialRunStats; build: SocialBuildSnapshot; paceTrace: PaceTracePoint[];
  hasRecording?: boolean; createdAt: number; appVersion?: string; balanceEra?: string;
}

export interface SocialLeaderboardEntry extends SocialRunSummary {
  rank: number; hasRecording: boolean; isSelf?: boolean; isFriend?: boolean;
}

export interface SocialRivalSummary {
  entry: SocialLeaderboardEntry; relation: 'challenged' | 'ahead' | 'behind';
  dpmDelta: number; clearMsDelta: number; biggestHitDelta: number;
}

export interface SocialReplayResponse extends SocialRunSummary { replayBundle: SocialReplayBundle | null }
export interface PatchProfileRequest { displayName?: string; fighter?: string; wardrobe?: FrozenWardrobeSnapshot | null }
export interface UpsertProfileRequest extends PatchProfileRequest { playerId?: string; displayName: string; fighter: string; hasCustomName?: boolean }
export interface PairFriendRequest { friendCode: string }
export interface PairFriendResponse {
  friend: SocialFriendEntry;
  alreadyFriends: boolean;
  pending?: boolean;
  status?: 'friends' | 'pending';
}

export interface SocialFriendRequestEntry {
  playerId: string;
  displayName: string;
  hasCustomName?: boolean;
  fighter: string;
  wardrobe?: FrozenWardrobeSnapshot | null;
  requestedAt: number;
  direction: 'incoming' | 'outgoing';
}

export interface SubmitModerationReportRequest {
  targetPlayerId?: string;
  targetDisplayName?: string;
  replayId?: string;
  scope?: string;
  reason?: string;
  details?: string;
}

export interface SubmitModerationReportResponse {
  reportId: string;
  received: true;
}

export interface SubmitRunRequest {
  scope: string; mode: SocialRunMode; seed: number; stats: SocialRunStats;
  build: SocialBuildSnapshot; paceTrace: PaceTracePoint[];
  replayBundle?: SocialReplayBundle | null; challengedReplayId?: string;
  appearance?: FrozenAppearanceSnapshot | null; clientRunId?: string;
  appVersion?: string; balanceEra?: string;
}

export type SocialSubmitRunRequest = SubmitRunRequest;

export interface SubmitRunResponse {
  replayId: string; scope: string;
  ranks: { global: Record<SocialMetric, number | null>; friends: Record<SocialMetric, number | null> };
  friendCount: number; rival: SocialRivalSummary | null;
}

export interface LeaderboardResponse {
  scope: string; metric: SocialMetric; view: SocialAudience;
  entries: SocialLeaderboardEntry[]; selfEntry: SocialLeaderboardEntry | null;
  totalCount: number; friendCount: number; balanceEra?: string;
}

const CTRL_RE = /[\u0000-\u001F\u007F]/g;
const INVISIBLE_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const cleanUpperAlnum = (raw?: string | null): string =>
  typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';

export function normalizeFriendCode(raw?: string | null): string | undefined {
  const cleaned = cleanUpperAlnum(raw);
  return cleaned.length === SOCIAL_FRIEND_CODE_LENGTH ? cleaned : undefined;
}

export function formatFriendCodeDisplay(code: string): string {
  const clean = normalizeFriendCode(code);
  return clean ? `${clean.slice(0, 3)}-${clean.slice(3)}` : code.trim().toUpperCase();
}

export function normalizeReplayId(raw?: string | null): string | undefined {
  const cleaned = cleanUpperAlnum(raw);
  return cleaned.length >= 5 && cleaned.length <= 12 ? cleaned : undefined;
}

export function sanitizeDisplayName(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return 'Trail Critter';
  return raw.replace(INVISIBLE_RE, '').replace(/\s+/g, ' ').trim().slice(0, SOCIAL_MAX_DISPLAY_NAME_LEN).trim() || 'Trail Critter';
}

function cleanAssetId(raw: unknown, maxLen = 64): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(CTRL_RE, '').trim();
  return cleaned.length > 0 && cleaned.length <= maxLen ? cleaned : null;
}

function cleanShortText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(CTRL_RE, '').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

export function sanitizeFrozenWardrobe(raw: unknown): FrozenWardrobeSnapshot {
  const base: FrozenWardrobeSnapshot = { ...EMPTY_FROZEN_WARDROBE, swatches: {} };
  if (!isObj(raw)) return base;
  for (const slot of FROZEN_COSMETIC_SLOTS) base[slot] = cleanAssetId(raw[slot]);
  const rawEye = cleanAssetId(raw.eyeStyle, 32);
  base.eyeStyle = rawEye && FROZEN_EYE_STYLE_SET.has(rawEye) ? (rawEye as FrozenEyeStyleId) : 'default';
  if (isObj(raw.swatches)) {
    for (const slot of FROZEN_COSMETIC_SLOTS) {
      const sw = cleanAssetId(raw.swatches[slot]);
      if (sw && base[slot]) base.swatches[slot] = sw;
    }
  }
  base.favoriteEmoteId = cleanAssetId(raw.favoriteEmoteId);
  return base;
}

export function sanitizeFrozenAppearance(raw: unknown, fallbackFighter = 'Orange Tabby'): FrozenAppearanceSnapshot | null {
  if (!isObj(raw)) return null;
  const weaponSnapshots = Array.isArray(raw.weaponSnapshots)
    ? raw.weaponSnapshots.slice(0, 12).reduce<FrozenWeaponSnapshot[]>((acc, item) => {
        if (!isObj(item)) return acc;
        const id = cleanAssetId(item.id, 48);
        if (!id) return acc;
        const icon = cleanAssetId(item.icon, 64);
        const evolutionId = cleanAssetId(item.evolutionId, 80);
        const evolutionName = cleanShortText(item.evolutionName, 64);
        acc.push({
          id,
          name: cleanShortText(item.name, 48) ?? id,
          level: Math.max(1, Math.min(10, Math.round(Number(item.level) || 1))),
          ...(icon ? { icon } : {}),
          ...(evolutionId ? { evolutionId } : {}),
          ...(evolutionName ? { evolutionName } : {}),
        });
        return acc;
      }, [])
    : [];

  const rigId = cleanAssetId(raw.rigId, 40);
  const foeName = cleanShortText(raw.foeName, 48);
  const foeIcon = cleanAssetId(raw.foeIcon, 64);
  const appVersion = cleanShortText(raw.appVersion, 24);
  return {
    v: 1,
    fighter: cleanShortText(raw.fighter, 32) ?? fallbackFighter,
    wardrobe: sanitizeFrozenWardrobe(raw.wardrobe),
    ...(rigId ? { rigId } : {}),
    ...(weaponSnapshots.length > 0 ? { weaponSnapshots } : {}),
    ...(foeName ? { foeName } : {}),
    ...(foeIcon ? { foeIcon } : {}),
    ...(appVersion ? { appVersion } : {}),
  };
}

export const resolveFrozenWardrobe = (appearance?: FrozenAppearanceSnapshot | null): FrozenWardrobeSnapshot =>
  (appearance?.wardrobe ?? EMPTY_FROZEN_WARDROBE) as FrozenWardrobeSnapshot;

export const isValidSocialMetric = (raw?: string | null): raw is SocialMetric =>
  raw === 'dpm' || raw === 'fastest' || raw === 'biggest_hit';

export const isValidSocialAudience = (raw?: string | null): raw is SocialAudience =>
  raw === 'global' || raw === 'friends';

export const adventureLeaderboardScope = (levelId: string): string => `adventure:${levelId.trim()}`;
export const summitDailyLeaderboardScope = (dateKey: string): string => `summit:daily:${dateKey.trim()}`;
export const summitStandardLeaderboardScope = (opts?: { ascension?: number; endless?: boolean }): string => {
  if (!opts) return 'summit:standard';
  const asc = Math.max(0, Math.min(20, Math.round(Number(opts.ascension) || 0)));
  return opts.endless ? `summit:endless:a${asc}` : `summit:a${asc}`;
};

export function isValidScope(scope?: string | null): boolean {
  if (!scope || typeof scope !== 'string') return false;
  const s = scope.trim();
  return s.length >= 4 && s.length <= 64 && (
    s === 'summit:standard'
    || /^summit:a(?:[0-9]|1[0-9]|20)$/.test(s)
    || /^summit:endless(?::a(?:[0-9]|1[0-9]|20))?$/.test(s)
    || /^adventure:[A-Za-z0-9_-]{1,20}$/.test(s)
    || /^(?:summit|freeplay):daily:\d{4}-\d{2}-\d{2}$/.test(s)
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
  for (let i = 0; i < length; i++) out += SOCIAL_CODE_ALPHABET[randomByte() % SOCIAL_CODE_ALPHABET.length];
  return out;
}

export function sanitizePaceTrace(points?: readonly PaceTracePoint[] | null): PaceTracePoint[] {
  if (!Array.isArray(points) || points.length === 0) return [];
  const safeInt = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
  const valid = points
    .filter((pt): pt is PaceTracePoint => Boolean(pt && typeof pt === 'object'))
    .map(pt => ({
      tMs: safeInt(pt.tMs),
      foeHpPct: Math.round((Number.isFinite(Number(pt.foeHpPct)) ? clamp01(Number(pt.foeHpPct)) : 0) * 1000) / 1000,
      dmg: safeInt(pt.dmg),
    }))
    .sort((a, b) => a.tMs - b.tMs);
  if (valid.length <= SOCIAL_MAX_PACE_POINTS) return valid;
  const step = (valid.length - 1) / (SOCIAL_MAX_PACE_POINTS - 1);
  return Array.from({ length: SOCIAL_MAX_PACE_POINTS }, (_, i) =>
    i === 0 ? valid[0] : i === SOCIAL_MAX_PACE_POINTS - 1 ? valid[valid.length - 1] : valid[Math.round(i * step)],
  );
}

export function formatClearTime(ms: number): string {
  const totalTenths = Math.round((Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0) / 100);
  const totalSec = Math.floor(totalTenths / 10);
  return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, '0')}.${totalTenths % 10}`;
}

export function samplePaceHpPct(trace: readonly PaceTracePoint[], elapsedMs: number): number | null {
  if (!trace?.length || !Number.isFinite(elapsedMs)) return null;
  const safePct = (v: number): number | null => (Number.isFinite(v) ? clamp01(v) : null);
  const first = trace[0];
  const last = trace[trace.length - 1];
  if (!Number.isFinite(first.tMs) || !Number.isFinite(last.tMs)) return null;
  if (elapsedMs <= first.tMs) return safePct(first.foeHpPct);
  if (elapsedMs >= last.tMs) return safePct(last.foeHpPct);
  for (let i = 1; i < trace.length; i++) {
    const [prev, curr] = [trace[i - 1], trace[i]];
    if (!Number.isFinite(prev.tMs) || !Number.isFinite(curr.tMs) || elapsedMs > curr.tMs) continue;
    const span = curr.tMs - prev.tMs;
    return safePct(span <= 0 ? curr.foeHpPct : prev.foeHpPct + (curr.foeHpPct - prev.foeHpPct) * clamp01((elapsedMs - prev.tMs) / span));
  }
  return safePct(last.foeHpPct);
}
