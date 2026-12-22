/** Deterministic Daily Seeds, Rotating Daily Summit Mutators, Summit Rating Tiers, Share URLs & Cards. */
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import { COOP_CODE_LENGTH, normalizeRoomCode } from '@/coop/protocol';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { fnv1a32 } from '@/utils/prng';
import { FIGHTERS } from './data/fighters';

export const DEFAULT_SHARE_BASE_URL = 'https://trioevo.com';
export const SUMMIT_FLOORS_PER_ACT = 9;

const safeFinite = (v: number | undefined, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

export const getTodayUtcDate = (now: Date = new Date()): string => {
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
};

export const isValidDateKey = (raw?: string | null): boolean => {
  if (!raw || typeof raw !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

export const normalizeDateKey = (raw?: string | null, fallbackNow: Date = new Date()): string =>
  isValidDateKey(raw) ? raw!.trim() : getTodayUtcDate(fallbackNow);

export const utcDayNumber = (dateKey: string): number => {
  const [y, m, d] = normalizeDateKey(dateKey).split('-').map(n => Number.parseInt(n, 10));
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};
export const diffUtcDays = (dateA: string, dateB: string): number => utcDayNumber(dateB) - utcDayNumber(dateA);

export const hashSeedString = (input: string): number => {
  const positive = fnv1a32(input) & 0x7fffffff;
  return positive === 0 ? 0x6d2b79f5 & 0x7fffffff : positive;
};

export const parseNumericSeed = (raw?: string | null): number | undefined => {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return undefined;
  if (/^\d{1,10}$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(n) && n > 0) return n & 0x7fffffff || 1;
  }
  return hashSeedString(trimmed.toUpperCase());
};

export type DailySeedScope = 'summit' | 'adventure';
export const dailySeedFor = (scope: DailySeedScope, dateKey?: string | null): number =>
  hashSeedString(`TRIOEVO:${scope.toUpperCase()}:${normalizeDateKey(dateKey)}`);

export type SummitDailyMutatorId = 'catalyst_surge' | 'double_elites' | 'gamble_mastery' | 'hyper_parries' | 'golden_bazaar' | 'glass_sprint';
export interface SummitDailyMutator { id: SummitDailyMutatorId; name: string; tagline: string; description: string; icon: IconName; accentColor: string; }

const MUTATOR_ROWS: readonly (readonly [SummitDailyMutatorId, string, string, string, IconName, string])[] = [
  ['catalyst_surge', 'Evolution Surge', 'Weapon evolutions power up faster across the entire climb.', 'Start with +1 Evolution Lab tier — permanent evolutions need 1 fewer step to power up again (minimum 2).', 'lorc/crystal-shine', '#7C3AED'],
  ['double_elites', 'Double Elites', 'More Elites stalk the trail — richer bounties await.', '+1 Elite room per Act map and +35% bonus coins from every Elite victory.', 'lorc/daemon-skull', '#B91C1C'],
  ['gamble_mastery', 'Gamble Mastery', 'High-stakes board tricks take center stage.', 'Start with +45 coins, +1 Hint, and boosted Board Gamble offers.', 'delapouite/rolling-dices', '#D97706'],
  ['hyper_parries', 'Hyper Parries', 'Snappier wind-ups with lucrative counter bounties.', 'Foes wind up 12% faster, and every Parry pays +8 bonus coins.', 'lorc/shield-reflect', '#0F766E'],
  ['golden_bazaar', 'Golden Bazaar', 'Flush purse & bargain shelves at every Merchant Tent.', 'Start with +60 coins and enjoy 15% off all Merchant Shop wares.', 'lorc/crown-coin', '#B45309'],
  ['glass_sprint', 'Starfall Sprint', 'Leaner hearts, sharper hits from Floor 1.', 'Start with −1 Max Heart (min 3), +4 base match damage, and +1 Starting Hint.', 'lorc/comet-spark', '#1D4ED8'],
];
export const SUMMIT_DAILY_MUTATORS: readonly SummitDailyMutator[] = MUTATOR_ROWS.map(
  ([id, name, tagline, description, icon, accentColor]) => ({ id, name, tagline, description, icon, accentColor })
);
const MUTATOR_BY_ID = Object.fromEntries(SUMMIT_DAILY_MUTATORS.map(m => [m.id, m])) as Record<SummitDailyMutatorId, SummitDailyMutator>;
export const getSummitDailyMutator = (id: SummitDailyMutatorId): SummitDailyMutator =>
  Object.prototype.hasOwnProperty.call(MUTATOR_BY_ID, id) ? MUTATOR_BY_ID[id] : SUMMIT_DAILY_MUTATORS[0];

const FIGHTER_ROTATION: readonly CharacterName[] = FIGHTERS.map(f => f.name);
export interface DailySummitConfig { dateKey: string; seed: number; fighter: CharacterName; mutator: SummitDailyMutator; ascension: number; }

export const getDailySummitConfig = (dateKey?: string | null): DailySummitConfig => {
  const day = normalizeDateKey(dateKey);
  const dayNum = utcDayNumber(day);
  const mod = (n: number, len: number) => ((n % len) + len) % len;
  return {
    dateKey: day, seed: dailySeedFor('summit', day),
    fighter: FIGHTER_ROTATION[mod(dayNum, FIGHTER_ROTATION.length)] ?? 'Orange Tabby',
    mutator: SUMMIT_DAILY_MUTATORS[mod(Math.floor(dayNum / FIGHTER_ROTATION.length) + dayNum, SUMMIT_DAILY_MUTATORS.length)] ?? SUMMIT_DAILY_MUTATORS[0],
    ascension: 0,
  };
};

export interface SummitRatingInput {
  floorsCleared: number; victory: boolean; peakDpm: number; parries: number; perfectParries: number;
  evolutionsForged: number; ascension: number; act: number; endless?: boolean;
}
export interface SummitRatingBreakdown {
  rating: number;
  /** Progress percentage (0–100) toward the Starfall Apex rating tier (3,400). */
  tierProgress: number;
  /** Alias for `tierProgress` kept for callers expecting a numeric 0–100 progress bar value (never a fabricated player percentile). */
  percentile: number;
  tierName: string; tierColor: string; framingLine: string;
  floorPoints: number; dpmPoints: number; parryPoints: number; evolutionPoints: number; ascensionMultiplier: number;
}
const RATING_TIERS: readonly (readonly [number, string, string])[] = [
  [3400, 'Starfall Apex', '#7C3AED'], [2400, 'Ascendant', '#D97706'],
  [1600, 'Peak Seeker', '#0F766E'], [900, 'Ridge Climber', '#2563EB'], [0, 'Trailblazer', '#475569'],
];
const APEX_RATING_TARGET = 3400;

export const computeSummitRating = (input: SummitRatingInput): SummitRatingBreakdown => {
  const floors = Math.max(0, Math.floor(safeFinite(input.floorsCleared)));
  const act = Math.max(1, Math.floor(safeFinite(input.act, 1)));
  const floorPoints = floors * 70 + (input.victory ? 450 : 0) + (input.endless && act >= 2 ? (act - 1) * 320 : 0);
  const dpmPoints = Math.min(1200, Math.round(Math.sqrt(Math.max(0, safeFinite(input.peakDpm))) * 18));
  const parryPoints = Math.max(0, safeFinite(input.parries)) * 18 + Math.max(0, safeFinite(input.perfectParries)) * 45;
  const evolutionPoints = Math.max(0, safeFinite(input.evolutionsForged)) * 35;
  const ascensionMultiplier = Number((1 + Math.max(0, safeFinite(input.ascension)) * 0.08).toFixed(2));
  const rating = Math.max(100, Math.round((floorPoints + dpmPoints + parryPoints + evolutionPoints) * ascensionMultiplier));
  const tierProgress = Math.max(0, Math.min(100, Math.round((rating / APEX_RATING_TARGET) * 100)));
  const [, tierName, tierColor] = RATING_TIERS.find(([min]) => rating >= min) ?? RATING_TIERS[RATING_TIERS.length - 1];
  const framingLine = `Summit Rating: ${rating.toLocaleString('en-US')} · ${tierName} Tier`;
  return { rating, tierProgress, percentile: tierProgress, tierName, tierColor, framingLine, floorPoints, dpmPoints, parryPoints, evolutionPoints, ascensionMultiplier };
};

const buildShareUrl = (baseUrl: string | undefined, params: string[]): string =>
  `${(baseUrl ?? DEFAULT_SHARE_BASE_URL).replace(/\/+$/, '')}/?${params.join('&')}`;

export const buildSummitShareUrl = (o: { seed?: number; dailyDate?: string | null; fighter?: CharacterName; ascension?: number; baseUrl?: string }): string => {
  const params = ['mode=summit'];
  if (typeof o.seed === 'number' && Number.isFinite(o.seed) && o.seed > 0) params.push(`seed=${Math.floor(o.seed)}`);
  const validDailyDate = o.dailyDate && isValidDateKey(o.dailyDate) ? o.dailyDate.trim() : undefined;
  if (validDailyDate) params.push(`daily=${encodeURIComponent(validDailyDate)}`);
  if (o.fighter && !validDailyDate) params.push(`fighter=${encodeURIComponent(o.fighter)}`);
  if (typeof o.ascension === 'number' && o.ascension > 0 && !validDailyDate) params.push(`asc=${Math.min(20, Math.max(0, Math.floor(o.ascension)))}`);
  return buildShareUrl(o.baseUrl, params);
};

export const buildAdventureShareUrl = (o: { levelId: string; seed?: number; baseUrl?: string }): string => {
  const params = ['mode=adventure', `level=${encodeURIComponent(o.levelId)}`];
  if (typeof o.seed === 'number' && Number.isFinite(o.seed) && o.seed > 0) params.push(`seed=${Math.floor(o.seed)}`);
  return buildShareUrl(o.baseUrl, params);
};

export const normalizeCoopRoomCode = (raw?: string | null): string | undefined => {
  const cleaned = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return cleaned.length === COOP_CODE_LENGTH ? (normalizeRoomCode(cleaned) ?? undefined) : undefined;
};

const buildCoopShareUrl = (mode: 'summit' | 'adventure' | 'peak', code: string, baseUrl?: string, coopServer?: string | null, levelId?: string | null): string => {
  const params = [`mode=${mode}`, `coop=${encodeURIComponent(normalizeCoopRoomCode(code) ?? code.trim().toUpperCase())}`];
  if (levelId?.trim()) params.push(`level=${encodeURIComponent(levelId.trim())}`);
  if (coopServer?.trim()) params.push(`coopServer=${encodeURIComponent(coopServer.trim())}`);
  return buildShareUrl(baseUrl, params);
};
export const buildSummitCoopShareUrl = (o: { code: string; baseUrl?: string; coopServer?: string | null }): string =>
  buildCoopShareUrl('summit', o.code, o.baseUrl, o.coopServer);
export const buildAdventureCoopShareUrl = (o: { code: string; levelId?: string | null; baseUrl?: string; coopServer?: string | null }): string =>
  buildCoopShareUrl('adventure', o.code, o.baseUrl, o.coopServer, o.levelId);
export const buildLabCoopShareUrl = (o: { code: string; baseUrl?: string; coopServer?: string | null }): string =>
  buildCoopShareUrl('peak', o.code, o.baseUrl, o.coopServer);

export type ParsedModeParam = 'summit' | 'adventure' | 'lab';
export interface ParsedShareUrlParams {
  mode?: ParsedModeParam; seedRaw?: string; seedNumeric?: number; daily?: boolean; dailyDate?: string;
  levelId?: string; fighter?: CharacterName; ascension?: number; coop?: string; coopServer?: string;
  friend?: string; replay?: string;
}

const matchFighterName = (raw?: string): CharacterName | undefined => {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  const normalized = trimmed ? normalizeFighterName(trimmed) : undefined;
  return typeof normalized === 'string' ? FIGHTER_ROTATION.find(name => name.toLowerCase() === normalized.toLowerCase()) : undefined;
};
const safeDecodeParam = (raw: string): string => {
  const s = raw.replace(/\+/g, ' ');
  try { return decodeURIComponent(s); } catch { return s; }
};

export const parseShareUrlParams = (urlOrSearch: string): ParsedShareUrlParams => {
  if (!urlOrSearch || typeof urlOrSearch !== 'string') return {};
  const qIndex = urlOrSearch.indexOf('?');
  const rawQuery = qIndex >= 0 ? urlOrSearch.slice(qIndex + 1) : urlOrSearch;
  const query = rawQuery.split('#')[0];
  if (!query) return {};
  const map = new Map<string, string>();
  const valuelessFlags = new Set<string>();
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = safeDecodeParam(eq >= 0 ? part.slice(0, eq) : part).toLowerCase();
    map.set(k, eq >= 0 ? safeDecodeParam(part.slice(eq + 1)) : '');
    if (eq < 0) valuelessFlags.add(k); else valuelessFlags.delete(k);
  }
  const rawMode = map.get('mode')?.toLowerCase();
  const mode: ParsedModeParam | undefined =
    rawMode === 'summit' || rawMode === 'spire'
      ? 'summit'
      : rawMode === 'adventure'
        ? 'adventure'
        : rawMode === 'peak' || rawMode === 'lab' || rawMode === 'summit-peak'
          ? 'lab'
          : undefined;
  const seedRaw = map.get('seed')?.trim() || undefined;
  const seedNumeric = parseNumericSeed(seedRaw);
  const rawDaily = map.get('daily')?.trim();
  const dailyDate = rawDaily && isValidDateKey(rawDaily) ? rawDaily : undefined;
  const rawDailyLower = rawDaily?.toLowerCase();
  const daily = valuelessFlags.has('daily') || rawDailyLower === '1' || rawDailyLower === 'true' || rawDailyLower === 'yes' || Boolean(dailyDate);
  const levelId = map.get('level')?.trim() || undefined;
  const fighter = matchFighterName(map.get('fighter'));
  const rawAsc = map.get('asc')?.trim();
  const ascension = rawAsc && /^\d+$/.test(rawAsc) ? Math.max(0, Math.min(20, Number.parseInt(rawAsc, 10))) : undefined;
  const coop = normalizeCoopRoomCode(map.get('coop'));
  const coopServer = map.get('coopserver')?.trim() || undefined;
  const cleanAlnum = (s?: string) => s?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const rawFriend = cleanAlnum(map.get('friend'));
  const friend = rawFriend && /^[A-Z0-9]{6}$/.test(rawFriend) ? rawFriend : undefined;
  const rawReplay = cleanAlnum(map.get('replay') ?? map.get('r'));
  const replay = rawReplay && /^[A-Z0-9]{5,12}$/.test(rawReplay) ? rawReplay : undefined;
  return {
    ...(mode ? { mode } : {}), ...(seedRaw ? { seedRaw } : {}), ...(seedNumeric !== undefined ? { seedNumeric } : {}),
    ...(daily ? { daily } : {}), ...(dailyDate ? { dailyDate } : {}), ...(levelId ? { levelId } : {}),
    ...(fighter ? { fighter } : {}), ...(ascension !== undefined ? { ascension } : {}),
    ...(coop ? { coop } : {}), ...(coopServer ? { coopServer } : {}), ...(friend ? { friend } : {}), ...(replay ? { replay } : {}),
  };
};

const renderActEmojiTrack = (act: number, floorsCleared: number, victory: boolean, defeatedAct: number): string => {
  const effectiveCleared = victory && act <= defeatedAct
    ? Math.max(floorsCleared, act * SUMMIT_FLOORS_PER_ACT)
    : floorsCleared;
  const clearedInAct = Math.max(0, Math.min(SUMMIT_FLOORS_PER_ACT, effectiveCleared - (act - 1) * SUMMIT_FLOORS_PER_ACT));
  let pips = '';
  for (let i = 0; i < SUMMIT_FLOORS_PER_ACT; i++) {
    pips += i < clearedInAct ? (i === SUMMIT_FLOORS_PER_ACT - 1 ? '👑' : '🟩') : !victory && act === defeatedAct && i === clearedInAct ? '🟥' : '⬜';
  }
  return `Act ${act === 1 ? 'I' : act === 2 ? 'II' : act === 3 ? 'III' : String(act)} ${pips}`;
};

export const formatSummitShareCard = (input: {
  seed: number; fighter: CharacterName; ascension: number; act: number; floor: number; floorsCleared: number;
  victory: boolean; endless?: boolean; peakDpm: number; biggestHit: number; parries: number; perfectParries: number;
  evolutionsForged: number; isDaily?: boolean; dailyDate?: string; dailyMutatorName?: string;
  rating?: SummitRatingBreakdown; baseUrl?: string;
}): string => {
  const rating = input.rating ?? computeSummitRating(input);
  const safeSeed = Math.max(1, Math.floor(safeFinite(input.seed, 1)));
  const safeAscension = Math.max(0, Math.min(20, Math.floor(safeFinite(input.ascension, 0))));
  const validDailyDate = input.isDaily && isValidDateKey(input.dailyDate) ? input.dailyDate!.trim() : undefined;
  const headerTag = validDailyDate
    ? `Daily ${validDailyDate}${input.dailyMutatorName ? ` (${input.dailyMutatorName})` : ''}`
    : `Seed #${safeSeed}${safeAscension > 0 ? ` · A${safeAscension}` : ''}`;
  const safeAct = Math.max(1, Math.floor(safeFinite(input.act, 1)));
  const safeFloorsCleared = Math.max(0, Math.floor(safeFinite(input.floorsCleared)));
  const outcome = input.victory ? (input.endless ? `Endless Act ${safeAct} ✨` : 'Summit Conquered 👑') : `Act ${safeAct} · Floor ${Math.max(1, Math.floor(safeFinite(input.floor, 1)))}`;
  const actRows = Array.from({ length: Math.max(1, Math.min(safeAct, 4)) }, (_, idx) =>
    renderActEmojiTrack(idx + 1, safeFloorsCleared, input.victory, safeAct)
  );
  return [
    `Starfall Summit ✦ ${headerTag}`,
    `${input.fighter} · ${outcome} · Best Hit ${Math.max(0, Math.round(safeFinite(input.biggestHit))).toLocaleString('en-US')}`,
    ...actRows,
    rating.framingLine,
    buildSummitShareUrl({ seed: safeSeed, dailyDate: validDailyDate, fighter: input.fighter, ascension: safeAscension, baseUrl: input.baseUrl }),
  ].join('\n');
};

export const formatAdventureShareCard = (input: {
  levelId: string; levelName: string; stars: number; biggestHit: number; dpm: number; seed: number; baseUrl?: string;
}): string => {
  const stars = Math.max(0, Math.min(25, Math.floor(safeFinite(input.stars))));
  const starBadge = stars <= 3 ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : `${stars}★`;
  const safeSeed = Math.max(1, Math.floor(safeFinite(input.seed, 1)));
  return [
    `TrioEvo Adventure · ${input.levelId} ${input.levelName} · ${starBadge}`,
    `Best Hit ${Math.max(0, Math.round(safeFinite(input.biggestHit))).toLocaleString('en-US')} · DPM ${Math.max(0, Math.round(safeFinite(input.dpm))).toLocaleString('en-US')} · Seed #${safeSeed}`,
    buildAdventureShareUrl({ levelId: input.levelId, seed: safeSeed, baseUrl: input.baseUrl }),
  ].join('\n');
};
