/**
 * Pure Leaf Protocol for Item, Visual FX & Sound FX Feedback.
 * Shared across Expo (`src/feedback/*`), SocialHub Worker, and Node CLI with zero RN/DOM imports.
 */

export const FEEDBACK_TARGET_TYPES = [
  'weapon', 'evolution', 'passive', 'fighter',
  'weapon_fx', 'board_fx', 'weapon_sfx', 'board_sfx',
] as const;
export type FeedbackTargetType = (typeof FEEDBACK_TARGET_TYPES)[number];

export const ITEM_FEEDBACK_TARGET_TYPES = ['weapon', 'evolution', 'passive', 'fighter'] as const;
export type ItemFeedbackTargetType = (typeof ITEM_FEEDBACK_TARGET_TYPES)[number];

export const FX_FEEDBACK_TARGET_TYPES = ['weapon_fx', 'board_fx'] as const;
export type FxFeedbackTargetType = (typeof FX_FEEDBACK_TARGET_TYPES)[number];

export const SFX_FEEDBACK_TARGET_TYPES = ['weapon_sfx', 'board_sfx'] as const;
export type SfxFeedbackTargetType = (typeof SFX_FEEDBACK_TARGET_TYPES)[number];
export type StudioFeedbackTargetType = FxFeedbackTargetType | SfxFeedbackTargetType;

export const isFxFeedbackTargetType = (raw: unknown): raw is FxFeedbackTargetType =>
  raw === 'weapon_fx' || raw === 'board_fx';
export const isSfxFeedbackTargetType = (raw: unknown): raw is SfxFeedbackTargetType =>
  raw === 'weapon_sfx' || raw === 'board_sfx';
export const isStudioFeedbackTargetType = (raw: unknown): raw is StudioFeedbackTargetType =>
  isFxFeedbackTargetType(raw) || isSfxFeedbackTargetType(raw);

export const FEEDBACK_VERDICTS = ['love', 'ok', 'needs_work', 'delete'] as const;
export type FeedbackVerdict = (typeof FEEDBACK_VERDICTS)[number];
export const FEEDBACK_STATUSES = ['open', 'addressed', 'archived'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export type FeedbackTagGroup = 'clarity' | 'balance' | 'love' | 'fx_issue' | 'fx_love' | 'sfx_issue' | 'sfx_love';
export type FeedbackTagScope = 'item' | 'fx' | 'sfx';

const TAG_SPECS = [
  // Clarity & Identity (Items)
  ['hard_to_read', 'Hard to read', 'Hard to read', 'clarity', 'item'],
  ['too_many_effects', 'Too many things', 'Too many things', 'clarity', 'item'],
  ['boring_generic', 'Boring / generic', 'Boring', 'clarity', 'item'],
  ['not_unique', 'Not unique', 'Not unique', 'clarity', 'item'],
  // Gameplay, Scaling & Balance (Items)
  ['too_weak', 'Too weak', 'Too weak', 'balance', 'item'],
  ['too_strong', 'Too strong', 'Too strong', 'balance', 'item'],
  ['weak_scaling', 'Flat scaling', 'Flat scaling', 'balance', 'item'],
  ['hard_to_trigger', 'Too hard to trigger', 'Hard trigger', 'balance', 'item'],
  ['needs_tradeoff', 'Needs tradeoff', 'Needs tradeoff', 'balance', 'item'],
  ['bug_or_mismatch', 'Feels buggy / wrong', 'Bug / mismatch', 'balance', 'item'],
  // Positive signals (Items)
  ['great_fantasy', 'Great fantasy', 'Great fantasy', 'love', 'item'],
  ['fun_build_around', 'Fun build-around', 'Build-around', 'love', 'item'],
  ['awesome_tradeoff', 'Awesome tradeoff', 'Great tradeoff', 'love', 'item'],
  ['clear_first_read', 'Clear on 1st read', 'Clear 1st read', 'love', 'item'],
  // Visual FX Issues
  ['fx_too_subtle', 'Too subtle / weak', 'Too subtle', 'fx_issue', 'fx'],
  ['fx_too_busy', 'Too noisy / cluttered', 'Too noisy', 'fx_issue', 'fx'],
  ['fx_too_slow', 'Too slow / drags', 'Too slow', 'fx_issue', 'fx'],
  ['fx_too_fast', 'Too fast to read', 'Too fast', 'fx_issue', 'fx'],
  ['fx_lingers', 'Lingers / not calm after', 'Lingers', 'fx_issue', 'fx'],
  ['fx_wrong_vibe', "Doesn't match weapon theme", 'Wrong vibe', 'fx_issue', 'fx'],
  ['fx_unclear_cause', "Can't tell what caused it", 'Unclear cause', 'fx_issue', 'fx'],
  ['fx_generic_particles', 'Particles look generic', 'Generic particles', 'fx_issue', 'fx'],
  ['fx_weak_card_break', 'Card break feels flat', 'Flat card break', 'fx_issue', 'fx'],
  ['fx_colors_clash', 'Colors clash / muddy', 'Colors clash', 'fx_issue', 'fx'],
  // Visual FX Positive Signals
  ['fx_awesome_destruction', 'Awesome card destruction', 'Great card break', 'fx_love', 'fx'],
  ['fx_great_particles', 'Awesome particles', 'Great particles', 'fx_love', 'fx'],
  ['fx_super_readable', 'Super clear & readable', 'Clear narrative', 'fx_love', 'fx'],
  ['fx_hype_juice', 'Peak dopamine / hype!', 'Peak dopamine', 'fx_love', 'fx'],
  // Sound FX Issues
  ['sfx_too_quiet', 'Too quiet / buried in music', 'Too quiet', 'sfx_issue', 'sfx'],
  ['sfx_too_loud', 'Too loud / piercing', 'Too loud', 'sfx_issue', 'sfx'],
  ['sfx_harsh_pitch', 'Harsh / grating pitch', 'Harsh pitch', 'sfx_issue', 'sfx'],
  ['sfx_clashes_music', 'Clashes with this song', 'Clashes w/ song', 'sfx_issue', 'sfx'],
  ['sfx_generic_sound', 'Generic / forgets identity', 'Generic sound', 'sfx_issue', 'sfx'],
  ['sfx_wrong_instrument', 'Wrong instrument / timbre', 'Wrong timbre', 'sfx_issue', 'sfx'],
  ['sfx_weak_punch', 'Weak impact / needs punch', 'Needs punch', 'sfx_issue', 'sfx'],
  ['sfx_off_beat', 'Off-beat / awkward timing', 'Off-beat', 'sfx_issue', 'sfx'],
  ['sfx_repetitive', 'Fatiguing / repetitive on loop', 'Fatiguing', 'sfx_issue', 'sfx'],
  ['sfx_evo_weak', 'Evolution fanfare feels weak', 'Weak evo theme', 'sfx_issue', 'sfx'],
  // Sound FX Positive Signals
  ['sfx_fits_song', 'Blends amazingly with song', 'Fits song!', 'sfx_love', 'sfx'],
  ['sfx_great_punch', 'Punchy & juicy impact', 'Great punch', 'sfx_love', 'sfx'],
  ['sfx_iconic_voice', 'Unmistakable weapon voice', 'Iconic voice', 'sfx_love', 'sfx'],
  ['sfx_awesome_evo', 'Awesome evolution fanfare', 'Great evo theme', 'sfx_love', 'sfx'],
] as const satisfies readonly (readonly [string, string, string, FeedbackTagGroup, FeedbackTagScope])[];

export type FeedbackTagId = (typeof TAG_SPECS)[number][0];

export interface FeedbackTagMeta {
  id: FeedbackTagId;
  label: string;
  shortLabel: string;
  group: FeedbackTagGroup;
  scope: FeedbackTagScope;
}

export const FEEDBACK_TAG_IDS: readonly FeedbackTagId[] = TAG_SPECS.map(t => t[0]);
export const FEEDBACK_TAGS: readonly FeedbackTagMeta[] = TAG_SPECS.map(
  ([id, label, shortLabel, group, scope]) => ({ id, label, shortLabel, group, scope }),
);
export const FEEDBACK_TAG_BY_ID: Readonly<Record<FeedbackTagId, FeedbackTagMeta>> = Object.fromEntries(
  FEEDBACK_TAGS.map(t => [t.id, t]),
) as Record<FeedbackTagId, FeedbackTagMeta>;

export interface FeedbackFightContext {
  mode?: 'adventure' | 'spire' | 'free_play';
  levelId?: string; floor?: number; act?: number; ascension?: number;
  fighter?: string; equippedWeapons?: string[]; damageDealt?: number;
  songId?: string; songTitle?: string; musicPlaying?: boolean;
  arrangement?: string; sfxMode?: string;
}

export interface FeedbackLedgerEntry {
  id: string; round: number; verdict: FeedbackVerdict; tags: FeedbackTagId[];
  note: string; copySnapshot: string; appVersion: string; balanceEra: string;
  submittedAt: number; agentReply: string; resolvedInVersion: string; resolvedAt: number;
}

export interface ItemFeedbackEntry {
  id: string; targetType: FeedbackTargetType; targetId: string; targetName: string;
  parentId?: string; playerId: string; playerCode: string; authorName: string;
  verdict: FeedbackVerdict; tags: FeedbackTagId[]; note: string; copySnapshot: string;
  appVersion: string; balanceEra: string; fightContext?: FeedbackFightContext;
  status: FeedbackStatus; agentReply?: string; resolvedInVersion?: string;
  history?: FeedbackLedgerEntry[]; createdAt: number; updatedAt: number;
}

export interface SubmitItemFeedbackRequest {
  targetType: FeedbackTargetType; targetId: string; targetName?: string; parentId?: string;
  playerCode?: string; authorName?: string; verdict: FeedbackVerdict; tags?: FeedbackTagId[];
  note?: string; copySnapshot?: string; appVersion?: string; balanceEra?: string;
  fightContext?: FeedbackFightContext;
}

export interface ResolveItemFeedbackRequest {
  status?: FeedbackStatus; agentReply?: string; resolvedInVersion?: string;
}

export interface ItemFeedbackAggregate {
  targetType: FeedbackTargetType; targetId: string; targetName: string;
  total: number; love: number; ok: number; needsWork: number;
  deleteVotes: number; openCount: number; topTags: FeedbackTagId[];
}

export interface ListItemFeedbackResponse {
  entries: ItemFeedbackEntry[]; aggregates: ItemFeedbackAggregate[]; totalCount: number;
}

export interface ListMyFeedbackResponse {
  entries: ItemFeedbackEntry[]; playerId: string;
}

export const FEEDBACK_MAX_NOTE_LENGTH = 1200;
export const FEEDBACK_MAX_SNAPSHOT_LENGTH = 1400;
export const FEEDBACK_MAX_REPLY_LENGTH = 500;
export const FEEDBACK_MAX_AUTHOR_LENGTH = 32;
export const FEEDBACK_MAX_TAGS = 10;

const TARGET_TYPE_SET = new Set<string>(FEEDBACK_TARGET_TYPES);
const VERDICT_SET = new Set<string>(FEEDBACK_VERDICTS);
const STATUS_SET = new Set<string>(FEEDBACK_STATUSES);
const TAG_SET = new Set<string>(FEEDBACK_TAG_IDS);

export const isValidFeedbackTargetType = (raw: unknown): raw is FeedbackTargetType =>
  typeof raw === 'string' && TARGET_TYPE_SET.has(raw);
export const isValidFeedbackVerdict = (raw: unknown): raw is FeedbackVerdict =>
  typeof raw === 'string' && VERDICT_SET.has(raw);
export const isValidFeedbackStatus = (raw: unknown): raw is FeedbackStatus =>
  typeof raw === 'string' && STATUS_SET.has(raw);
export const feedbackItemKey = (targetType: FeedbackTargetType, targetId: string): string =>
  `${targetType}:${targetId}`;

export function sanitizeFeedbackTargetId(raw: unknown): string | null {
  const cleaned = typeof raw === 'string' ? raw.trim().slice(0, 120) : '';
  return cleaned.length > 0 ? cleaned : null;
}

export function sanitizeFeedbackTags(raw: unknown): FeedbackTagId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<FeedbackTagId>();
  const out: FeedbackTagId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && TAG_SET.has(item) && !seen.has(item as FeedbackTagId)) {
      seen.add(item as FeedbackTagId);
      out.push(item as FeedbackTagId);
      if (out.length >= FEEDBACK_MAX_TAGS) break;
    }
  }
  return out;
}

export const sanitizeFeedbackText = (raw: unknown, maxLen: number): string =>
  typeof raw === 'string'
    ? raw.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen)
    : '';

export const sanitizeFeedbackAuthorName = (raw: unknown, fallback = 'Player'): string =>
  sanitizeFeedbackText(raw, FEEDBACK_MAX_AUTHOR_LENGTH).replace(/\s+/g, ' ') || fallback;

export const sanitizeFeedbackPlayerCode = (raw: unknown): string =>
  typeof raw === 'string' ? raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) : '';

const clipStr = (val: unknown, max: number): string | undefined =>
  typeof val === 'string' && val.trim() ? val.trim().slice(0, max) : undefined;
const clampInt = (val: unknown, max: number): number | undefined =>
  typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(max, Math.round(val))) : undefined;

const CONTEXT_STR_FIELDS: readonly [keyof FeedbackFightContext, number][] = [
  ['levelId', 24], ['fighter', 40], ['songId', 48], ['songTitle', 64], ['arrangement', 32], ['sfxMode', 64],
];
const CONTEXT_INT_FIELDS: readonly [keyof FeedbackFightContext, number][] = [
  ['floor', 999], ['act', 99], ['ascension', 99], ['damageDealt', 5_000_000_000],
];

export function sanitizeFightContext(raw: unknown): FeedbackFightContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const out: FeedbackFightContext = {};
  if (obj.mode === 'adventure' || obj.mode === 'spire' || obj.mode === 'free_play') out.mode = obj.mode;
  for (const [k, max] of CONTEXT_STR_FIELDS) {
    const v = clipStr(obj[k], max);
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  for (const [k, max] of CONTEXT_INT_FIELDS) {
    const v = clampInt(obj[k], max);
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  if (Array.isArray(obj.equippedWeapons)) {
    const weapons = obj.equippedWeapons
      .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      .slice(0, 12)
      .map(w => w.trim().slice(0, 48));
    if (weapons.length > 0) out.equippedWeapons = weapons;
  }
  if (typeof obj.musicPlaying === 'boolean') out.musicPlaying = obj.musicPlaying;
  return Object.keys(out).length > 0 ? out : undefined;
}
