/**
 * Wordle-style spoiler-free Share Card formatter, URL seed builder/parser,
 * and portable pure-JS base64url Save Backup Code encoder/decoder with checksum.
 */
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import type { AnteRecord, PrismMeta, PrismRun, StarterDeckId } from '../types';
import { DAILY_MUTATOR_BY_ID, STARTER_DECK_BY_ID, VICTORY_ANTE } from '../data/blinds';
import {
  getTodayDateString,
  hashStringToSeed,
  isValidCalendarDate,
  normalizeDailyDate,
  normalizeSeed,
} from './rng';

const BACKUP_PREFIX = 'PRISM1';

const formatNumberCompact = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
};

const renderBlindPip = (
  status: 'cleared' | 'skipped' | 'failed' | 'pending',
  isAnte8Boss: boolean,
  isEndlessBoss: boolean
): string => {
  if (status === 'cleared') {
    if (isAnte8Boss) return '👑';
    if (isEndlessBoss) return '✨';
    return '🟩';
  }
  if (status === 'skipped') return '🟨';
  if (status === 'failed') return '🟥';
  return '⬜';
};

const formatAnteChunk = (rec: AnteRecord): string => {
  const s = renderBlindPip(rec.small, false, false);
  const b = renderBlindPip(rec.big, false, false);
  const boss = renderBlindPip(rec.boss, rec.ante === VICTORY_ANTE, rec.ante > VICTORY_ANTE);
  return `A${rec.ante} ${s}${b}${boss}`;
};

/** Build a shareable URL containing `?mode=prism&seed=...` (and optional daily/deck params). */
export const buildPrismShareUrl = (
  seed: string,
  options: { baseUrl?: string; dailyDate?: string | null; deckId?: StarterDeckId } = {}
): string => {
  const base = (options.baseUrl ?? DEFAULT_SHARE_BASE_URL).replace(/\/+$/, '');
  const params: string[] = ['mode=prism'];
  const cleanSeed = normalizeSeed(seed);
  if (cleanSeed) params.push(`seed=${encodeURIComponent(cleanSeed)}`);
  if (options.dailyDate && isValidCalendarDate(options.dailyDate)) {
    params.push(`daily=${encodeURIComponent(options.dailyDate.trim())}`);
  }
  if (options.deckId && options.deckId !== 'classic_prism') {
    params.push(`deck=${encodeURIComponent(options.deckId)}`);
  }
  return `${base}/?${params.join('&')}`;
};

export interface ParsedPrismUrlParams {
  isPrism: boolean;
  seed?: string;
  dailyDate?: string;
  deckId?: StarterDeckId;
}

const safeDecodeQueryPart = (raw: string): string => {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

/** Parse `?mode=prism&seed=...&daily=...&deck=...` from a full URL or query string. */
export const parsePrismUrlParams = (urlOrSearch: string): ParsedPrismUrlParams | null => {
  if (!urlOrSearch || typeof urlOrSearch !== 'string') return null;
  const qIndex = urlOrSearch.indexOf('?');
  const rawQuery = qIndex >= 0 ? urlOrSearch.slice(qIndex + 1) : urlOrSearch;
  const hashIndex = rawQuery.indexOf('#');
  const query = hashIndex >= 0 ? rawQuery.slice(0, hashIndex) : rawQuery;
  if (!query) return null;

  const map = new Map<string, string>();
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = eq >= 0 ? safeDecodeQueryPart(part.slice(0, eq)) : safeDecodeQueryPart(part);
    const v = eq >= 0 ? safeDecodeQueryPart(part.slice(eq + 1)) : '';
    map.set(k.toLowerCase(), v);
  }

  if (map.get('mode')?.toLowerCase() !== 'prism') return null;

  const rawSeed = map.get('seed');
  const seed = rawSeed ? normalizeSeed(rawSeed) || undefined : undefined;
  const rawDaily = map.get('daily');
  const dailyDate = rawDaily
    ? isValidCalendarDate(rawDaily)
      ? normalizeDailyDate(rawDaily)
      : rawDaily === '1' || rawDaily.toLowerCase() === 'true'
        ? getTodayDateString()
        : undefined
    : undefined;
  const rawDeck = map.get('deck');
  const deckId: StarterDeckId | undefined =
    rawDeck && Object.prototype.hasOwnProperty.call(STARTER_DECK_BY_ID, rawDeck)
      ? (rawDeck as StarterDeckId)
      : undefined;

  return {
    isPrism: true,
    seed,
    dailyDate,
    deckId,
  };
};

/** Format a crisp Wordle-style spoiler-free Share Card for a finished or in-progress Prism Deck run. */
export const formatShareCard = (run: PrismRun, baseUrl: string = DEFAULT_SHARE_BASE_URL): string => {
  const deckName = Object.prototype.hasOwnProperty.call(STARTER_DECK_BY_ID, run.deckId)
    ? STARTER_DECK_BY_ID[run.deckId].name
    : 'Prism Standard';
  const mutatorName = run.dailyMutatorId ? DAILY_MUTATOR_BY_ID[run.dailyMutatorId]?.name : null;

  const headerTag = run.isDaily && run.dailyDate
    ? `Daily ${run.dailyDate}${mutatorName ? ` (${mutatorName})` : ''}`
    : `Seed ${run.seed}`;

  const wonAnte8 =
    run.phase === 'victory' ||
    run.ante > VICTORY_ANTE ||
    run.anteHistory.some(a => a.ante === VICTORY_ANTE && a.boss === 'cleared');

  const outcomeLine = run.isEndless
    ? `Endless Ante ${run.ante} ✨`
    : wonAnte8
      ? `Ante ${VICTORY_ANTE} Cleared 👑`
      : `Reached Ante ${run.ante}`;

  const chunks = run.anteHistory.map(formatAnteChunk);
  const rows: string[] = [];
  for (let i = 0; i < chunks.length; i += 4) {
    rows.push(chunks.slice(i, i + 4).join('  '));
  }

  const shareUrl = buildPrismShareUrl(run.seed, {
    baseUrl,
    dailyDate: run.isDaily ? run.dailyDate : undefined,
    deckId: run.deckId,
  });

  return [
    `Prism Deck ✦ ${headerTag}`,
    `${outcomeLine} | Best Set: ${formatNumberCompact(run.stats.bestSingleSet)} | ${deckName}`,
    ...rows,
    `${run.charms.length} Charms • ${run.stats.setsPlayed} Sets • ${shareUrl}`,
  ].join('\n');
};

export interface PrismBackupPayload {
  v: 1;
  meta: PrismMeta;
  run: PrismRun | null;
}

const VALID_PRISM_PHASES: ReadonlySet<string> = new Set([
  'blind_select',
  'playing',
  'cash_out',
  'shop',
  'victory',
  'defeat',
]);

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isFiniteNonNeg = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

const isNonNegNumberRecord = (v: unknown): v is Record<string, number> => {
  if (!isPlainObject(v)) return false;
  for (const val of Object.values(v)) {
    if (!isFiniteNonNeg(val)) return false;
  }
  return true;
};

const isValidPrismMeta = (v: unknown): v is PrismMeta => {
  if (!isPlainObject(v) || v.version !== 1) return false;
  if (
    !isFiniteNonNeg(v.totalRuns) ||
    !isFiniteNonNeg(v.victories) ||
    !isFiniteNonNeg(v.bestAnte) ||
    !isFiniteNonNeg(v.bestEndlessAnte) ||
    !isFiniteNonNeg(v.bestSingleSet) ||
    !isFiniteNonNeg(v.bestRunScore) ||
    !isFiniteNonNeg(v.totalSetsPlayed) ||
    !isFiniteNonNeg(v.totalSpellsUsed) ||
    !isFiniteNonNeg(v.dailyStreak) ||
    !isFiniteNonNeg(v.bestDailyStreak)
  ) {
    return false;
  }
  if (
    !Array.isArray(v.unlockedDecks) ||
    !v.unlockedDecks.every(
      id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(STARTER_DECK_BY_ID, id)
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(v.completedDailyDates) ||
    !v.completedDailyDates.every(d => typeof d === 'string' && isValidCalendarDate(d))
  ) {
    return false;
  }
  if (
    v.lastDailyCompletedDate !== null &&
    (typeof v.lastDailyCompletedDate !== 'string' || !isValidCalendarDate(v.lastDailyCompletedDate))
  ) {
    return false;
  }
  if (!isNonNegNumberRecord(v.deckWins) || !isNonNegNumberRecord(v.dailyBestScores)) {
    return false;
  }
  return true;
};

const isValidPrismRun = (v: unknown): v is PrismRun => {
  if (!isPlainObject(v) || v.version !== 1) return false;
  if (typeof v.runId !== 'string' || v.runId.length === 0) return false;
  if (typeof v.seed !== 'string') return false;
  if (typeof v.rngState !== 'number' || !Number.isFinite(v.rngState)) return false;
  if (typeof v.deckId !== 'string' || !Object.prototype.hasOwnProperty.call(STARTER_DECK_BY_ID, v.deckId)) {
    return false;
  }
  if (typeof v.phase !== 'string' || !VALID_PRISM_PHASES.has(v.phase)) return false;
  if (typeof v.ante !== 'number' || !Number.isFinite(v.ante) || v.ante < 1) return false;
  if (typeof v.blindIndex !== 'number' || !Number.isInteger(v.blindIndex) || v.blindIndex < 0 || v.blindIndex > 2) {
    return false;
  }
  if (typeof v.gold !== 'number' || !Number.isFinite(v.gold)) return false;
  if (
    !Array.isArray(v.deck) ||
    !Array.isArray(v.charms) ||
    !Array.isArray(v.spells) ||
    !Array.isArray(v.vouchers) ||
    !Array.isArray(v.anteBlinds) ||
    v.anteBlinds.length !== 3 ||
    !Array.isArray(v.anteHistory) ||
    !isPlainObject(v.stats) ||
    !isPlainObject(v.handLevels) ||
    !isPlainObject(v.pendingTags)
  ) {
    return false;
  }
  return true;
};

const computeUnsignedChecksum = (b64: string): string =>
  (hashStringToSeed(b64) >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);

const computeLegacySignedChecksum = (b64: string): string =>
  (hashStringToSeed(b64) & 0xffffffff).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);

/** Encode Prism Deck career meta (+ optional active run) into a checksummed portable Backup Code. */
export const encodeSaveBackup = (meta: PrismMeta, run: PrismRun | null = null): string => {
  const payload: PrismBackupPayload = { v: 1, meta, run };
  const json = JSON.stringify(payload);
  const b64 = encodeBase64Url(json);
  const checksum = computeUnsignedChecksum(b64);
  return `${BACKUP_PREFIX}:${checksum}:${b64}`;
};

export type DecodeBackupResult =
  | { ok: true; meta: PrismMeta; run: PrismRun | null }
  | { ok: false; error: string };

/** Decode and verify a portable Prism Deck Save Backup Code. */
export const decodeSaveBackup = (rawCode: string): DecodeBackupResult => {
  if (!rawCode || typeof rawCode !== 'string') {
    return { ok: false, error: 'Backup code is empty.' };
  }
  const trimmed = rawCode.trim().replace(/\s+/g, '');
  const parts = trimmed.split(':');
  if (parts.length !== 3 || parts[0] !== BACKUP_PREFIX) {
    return { ok: false, error: 'Unrecognized backup code format.' };
  }
  const [, checksum, b64] = parts;
  const upperChecksum = checksum.toUpperCase();
  if (
    upperChecksum !== computeUnsignedChecksum(b64) &&
    upperChecksum !== computeLegacySignedChecksum(b64)
  ) {
    return { ok: false, error: 'Backup code checksum mismatch — check for missing characters.' };
  }
  const json = decodeBase64Url(b64);
  if (!json) {
    return { ok: false, error: 'Backup code contains invalid base64 characters.' };
  }
  try {
    const parsed = JSON.parse(json) as Partial<PrismBackupPayload>;
    if (!isPlainObject(parsed) || parsed.v !== 1 || !isValidPrismMeta(parsed.meta)) {
      return { ok: false, error: 'Unsupported or corrupted backup save payload.' };
    }
    if (parsed.run !== null && parsed.run !== undefined) {
      if (!isValidPrismRun(parsed.run)) {
        return { ok: false, error: 'Backup code contains corrupted run data.' };
      }
      return { ok: true, meta: parsed.meta, run: parsed.run };
    }
    return { ok: true, meta: parsed.meta, run: null };
  } catch {
    return { ok: false, error: 'Backup code JSON could not be parsed.' };
  }
};
