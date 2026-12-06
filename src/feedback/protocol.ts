/**
 * Pure Leaf Protocol for Item, Visual FX & Sound FX Feedback
 * (Weapons, Evolutions, Passives, Fighters, Weapon FX, Board FX, Weapon SFX & Board SFX).
 *
 * Shared cleanly across the Expo app (`src/feedback/*`), the Cloudflare Worker
 * (`workers/coop-room/src/socialHub.ts`), and the Node CLI (`scripts/feedback-cli.ts`)
 * with zero React Native or DOM dependencies.
 */

export const FEEDBACK_TARGET_TYPES = [
  'weapon',
  'evolution',
  'passive',
  'fighter',
  'weapon_fx',
  'board_fx',
  'weapon_sfx',
  'board_sfx',
] as const;
export type FeedbackTargetType = (typeof FEEDBACK_TARGET_TYPES)[number];

export const ITEM_FEEDBACK_TARGET_TYPES = ['weapon', 'evolution', 'passive', 'fighter'] as const;
export type ItemFeedbackTargetType = (typeof ITEM_FEEDBACK_TARGET_TYPES)[number];

export const FX_FEEDBACK_TARGET_TYPES = ['weapon_fx', 'board_fx'] as const;
export type FxFeedbackTargetType = (typeof FX_FEEDBACK_TARGET_TYPES)[number];

export const SFX_FEEDBACK_TARGET_TYPES = ['weapon_sfx', 'board_sfx'] as const;
export type SfxFeedbackTargetType = (typeof SFX_FEEDBACK_TARGET_TYPES)[number];

export type StudioFeedbackTargetType = FxFeedbackTargetType | SfxFeedbackTargetType;

export function isFxFeedbackTargetType(raw: unknown): raw is FxFeedbackTargetType {
  return raw === 'weapon_fx' || raw === 'board_fx';
}

export function isSfxFeedbackTargetType(raw: unknown): raw is SfxFeedbackTargetType {
  return raw === 'weapon_sfx' || raw === 'board_sfx';
}

export function isStudioFeedbackTargetType(raw: unknown): raw is StudioFeedbackTargetType {
  return isFxFeedbackTargetType(raw) || isSfxFeedbackTargetType(raw);
}

export const FEEDBACK_VERDICTS = ['love', 'ok', 'needs_work', 'delete'] as const;
export type FeedbackVerdict = (typeof FEEDBACK_VERDICTS)[number];

export const FEEDBACK_STATUSES = ['open', 'addressed', 'archived'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_TAG_IDS = [
  // Clarity & Identity (Items)
  'hard_to_read',
  'too_many_effects',
  'boring_generic',
  'not_unique',
  // Gameplay, Scaling & Balance (Items)
  'too_weak',
  'too_strong',
  'weak_scaling',
  'hard_to_trigger',
  'needs_tradeoff',
  'bug_or_mismatch',
  // Positive signals (Items)
  'great_fantasy',
  'fun_build_around',
  'awesome_tradeoff',
  'clear_first_read',
  // Visual FX & Animation Issues (Weapon FX & Board/Event FX)
  'fx_too_subtle',
  'fx_too_busy',
  'fx_too_slow',
  'fx_too_fast',
  'fx_lingers',
  'fx_wrong_vibe',
  'fx_unclear_cause',
  'fx_generic_particles',
  'fx_weak_card_break',
  'fx_colors_clash',
  // Visual FX Positive Signals
  'fx_awesome_destruction',
  'fx_great_particles',
  'fx_super_readable',
  'fx_hype_juice',
  // Sound FX & Musical Mix Issues (Weapon SFX & Board SFX)
  'sfx_too_quiet',
  'sfx_too_loud',
  'sfx_harsh_pitch',
  'sfx_clashes_music',
  'sfx_generic_sound',
  'sfx_wrong_instrument',
  'sfx_weak_punch',
  'sfx_off_beat',
  'sfx_repetitive',
  'sfx_evo_weak',
  // Sound FX Positive Signals
  'sfx_fits_song',
  'sfx_great_punch',
  'sfx_iconic_voice',
  'sfx_awesome_evo',
] as const;
export type FeedbackTagId = (typeof FEEDBACK_TAG_IDS)[number];

export type FeedbackTagGroup = 'clarity' | 'balance' | 'love' | 'fx_issue' | 'fx_love' | 'sfx_issue' | 'sfx_love';
export type FeedbackTagScope = 'item' | 'fx' | 'sfx';

export interface FeedbackTagMeta {
  id: FeedbackTagId;
  label: string;
  shortLabel: string;
  group: FeedbackTagGroup;
  scope: FeedbackTagScope;
}

export const FEEDBACK_TAGS: readonly FeedbackTagMeta[] = [
  // Clarity & Identity
  { id: 'hard_to_read', label: 'Hard to read', shortLabel: 'Hard to read', group: 'clarity', scope: 'item' },
  { id: 'too_many_effects', label: 'Too many things', shortLabel: 'Too many things', group: 'clarity', scope: 'item' },
  { id: 'boring_generic', label: 'Boring / generic', shortLabel: 'Boring', group: 'clarity', scope: 'item' },
  { id: 'not_unique', label: 'Not unique', shortLabel: 'Not unique', group: 'clarity', scope: 'item' },
  // Gameplay & Scaling
  { id: 'too_weak', label: 'Too weak', shortLabel: 'Too weak', group: 'balance', scope: 'item' },
  { id: 'too_strong', label: 'Too strong', shortLabel: 'Too strong', group: 'balance', scope: 'item' },
  { id: 'weak_scaling', label: 'Flat scaling', shortLabel: 'Flat scaling', group: 'balance', scope: 'item' },
  { id: 'hard_to_trigger', label: 'Too hard to trigger', shortLabel: 'Hard trigger', group: 'balance', scope: 'item' },
  { id: 'needs_tradeoff', label: 'Needs tradeoff', shortLabel: 'Needs tradeoff', group: 'balance', scope: 'item' },
  { id: 'bug_or_mismatch', label: 'Feels buggy / wrong', shortLabel: 'Bug / mismatch', group: 'balance', scope: 'item' },
  // Positive taste signals
  { id: 'great_fantasy', label: 'Great fantasy', shortLabel: 'Great fantasy', group: 'love', scope: 'item' },
  { id: 'fun_build_around', label: 'Fun build-around', shortLabel: 'Build-around', group: 'love', scope: 'item' },
  { id: 'awesome_tradeoff', label: 'Awesome tradeoff', shortLabel: 'Great tradeoff', group: 'love', scope: 'item' },
  { id: 'clear_first_read', label: 'Clear on 1st read', shortLabel: 'Clear 1st read', group: 'love', scope: 'item' },
  // Visual FX Issues
  { id: 'fx_too_subtle', label: 'Too subtle / weak', shortLabel: 'Too subtle', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_too_busy', label: 'Too noisy / cluttered', shortLabel: 'Too noisy', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_too_slow', label: 'Too slow / drags', shortLabel: 'Too slow', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_too_fast', label: 'Too fast to read', shortLabel: 'Too fast', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_lingers', label: 'Lingers / not calm after', shortLabel: 'Lingers', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_wrong_vibe', label: "Doesn't match weapon theme", shortLabel: 'Wrong vibe', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_unclear_cause', label: "Can't tell what caused it", shortLabel: 'Unclear cause', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_generic_particles', label: 'Particles look generic', shortLabel: 'Generic particles', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_weak_card_break', label: 'Card break feels flat', shortLabel: 'Flat card break', group: 'fx_issue', scope: 'fx' },
  { id: 'fx_colors_clash', label: 'Colors clash / muddy', shortLabel: 'Colors clash', group: 'fx_issue', scope: 'fx' },
  // Visual FX Positive Signals
  { id: 'fx_awesome_destruction', label: 'Awesome card destruction', shortLabel: 'Great card break', group: 'fx_love', scope: 'fx' },
  { id: 'fx_great_particles', label: 'Awesome particles', shortLabel: 'Great particles', group: 'fx_love', scope: 'fx' },
  { id: 'fx_super_readable', label: 'Super clear & readable', shortLabel: 'Clear narrative', group: 'fx_love', scope: 'fx' },
  { id: 'fx_hype_juice', label: 'Peak dopamine / hype!', shortLabel: 'Peak dopamine', group: 'fx_love', scope: 'fx' },
  // Sound FX Issues
  { id: 'sfx_too_quiet', label: 'Too quiet / buried in music', shortLabel: 'Too quiet', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_too_loud', label: 'Too loud / piercing', shortLabel: 'Too loud', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_harsh_pitch', label: 'Harsh / grating pitch', shortLabel: 'Harsh pitch', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_clashes_music', label: 'Clashes with this song', shortLabel: 'Clashes w/ song', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_generic_sound', label: 'Generic / forgets identity', shortLabel: 'Generic sound', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_wrong_instrument', label: 'Wrong instrument / timbre', shortLabel: 'Wrong timbre', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_weak_punch', label: 'Weak impact / needs punch', shortLabel: 'Needs punch', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_off_beat', label: 'Off-beat / awkward timing', shortLabel: 'Off-beat', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_repetitive', label: 'Fatiguing / repetitive on loop', shortLabel: 'Fatiguing', group: 'sfx_issue', scope: 'sfx' },
  { id: 'sfx_evo_weak', label: 'Evolution fanfare feels weak', shortLabel: 'Weak evo theme', group: 'sfx_issue', scope: 'sfx' },
  // Sound FX Positive Signals
  { id: 'sfx_fits_song', label: 'Blends amazingly with song', shortLabel: 'Fits song!', group: 'sfx_love', scope: 'sfx' },
  { id: 'sfx_great_punch', label: 'Punchy & juicy impact', shortLabel: 'Great punch', group: 'sfx_love', scope: 'sfx' },
  { id: 'sfx_iconic_voice', label: 'Unmistakable weapon voice', shortLabel: 'Iconic voice', group: 'sfx_love', scope: 'sfx' },
  { id: 'sfx_awesome_evo', label: 'Awesome evolution fanfare', shortLabel: 'Great evo theme', group: 'sfx_love', scope: 'sfx' },
] as const;

export const FEEDBACK_TAG_BY_ID: Readonly<Record<FeedbackTagId, FeedbackTagMeta>> = Object.fromEntries(
  FEEDBACK_TAGS.map(t => [t.id, t]),
) as Record<FeedbackTagId, FeedbackTagMeta>;

export interface FeedbackFightContext {
  mode?: 'adventure' | 'spire' | 'free_play';
  levelId?: string;
  floor?: number;
  act?: number;
  ascension?: number;
  fighter?: string;
  equippedWeapons?: string[];
  damageDealt?: number;
  /** Active soundtrack song ID when grading Sound FX / Audio-Synced FX */
  songId?: string;
  /** Human-readable soundtrack song title (e.g. "Velvet Guillotine") */
  songTitle?: string;
  /** Whether battle music was actively playing during grading */
  musicPlaying?: boolean;
  /** Battle world arrangement (e.g. "meadow", "boss") */
  arrangement?: string;
  /** Specific weapon/event audio layer being auditioned (e.g. "full_proc", "sting", "riff", "in_band", "evo:...") */
  sfxMode?: string;
}

export interface FeedbackLedgerEntry {
  id: string;
  round: number;
  verdict: FeedbackVerdict;
  tags: FeedbackTagId[];
  note: string;
  copySnapshot: string;
  appVersion: string;
  balanceEra: string;
  submittedAt: number;
  agentReply: string;
  resolvedInVersion: string;
  resolvedAt: number;
}

export interface ItemFeedbackEntry {
  id: string;
  targetType: FeedbackTargetType;
  targetId: string;
  targetName: string;
  parentId?: string;
  playerId: string;
  playerCode: string;
  authorName: string;
  verdict: FeedbackVerdict;
  tags: FeedbackTagId[];
  note: string;
  copySnapshot: string;
  appVersion: string;
  balanceEra: string;
  fightContext?: FeedbackFightContext;
  status: FeedbackStatus;
  agentReply?: string;
  resolvedInVersion?: string;
  /** Append-only chronological change ledger of all prior addressed feedback rounds & AI change notes */
  history?: FeedbackLedgerEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface SubmitItemFeedbackRequest {
  targetType: FeedbackTargetType;
  targetId: string;
  targetName?: string;
  parentId?: string;
  playerCode?: string;
  authorName?: string;
  verdict: FeedbackVerdict;
  tags?: FeedbackTagId[];
  note?: string;
  copySnapshot?: string;
  appVersion?: string;
  balanceEra?: string;
  fightContext?: FeedbackFightContext;
}

export interface ResolveItemFeedbackRequest {
  status?: FeedbackStatus;
  agentReply?: string;
  resolvedInVersion?: string;
}

export interface ItemFeedbackAggregate {
  targetType: FeedbackTargetType;
  targetId: string;
  targetName: string;
  total: number;
  love: number;
  ok: number;
  needsWork: number;
  deleteVotes: number;
  openCount: number;
  topTags: FeedbackTagId[];
}

export interface ListItemFeedbackResponse {
  entries: ItemFeedbackEntry[];
  aggregates: ItemFeedbackAggregate[];
  totalCount: number;
}

export interface ListMyFeedbackResponse {
  entries: ItemFeedbackEntry[];
  playerId: string;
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

export function isValidFeedbackTargetType(raw: unknown): raw is FeedbackTargetType {
  return typeof raw === 'string' && TARGET_TYPE_SET.has(raw);
}

export function isValidFeedbackVerdict(raw: unknown): raw is FeedbackVerdict {
  return typeof raw === 'string' && VERDICT_SET.has(raw);
}

export function isValidFeedbackStatus(raw: unknown): raw is FeedbackStatus {
  return typeof raw === 'string' && STATUS_SET.has(raw);
}

export function feedbackItemKey(targetType: FeedbackTargetType, targetId: string): string {
  return `${targetType}:${targetId}`;
}

export function sanitizeFeedbackTargetId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().slice(0, 120);
  return cleaned.length > 0 ? cleaned : null;
}

export function sanitizeFeedbackTags(raw: unknown): FeedbackTagId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<FeedbackTagId>();
  const out: FeedbackTagId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && TAG_SET.has(item)) {
      const id = item as FeedbackTagId;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
        if (out.length >= FEEDBACK_MAX_TAGS) break;
      }
    }
  }
  return out;
}

export function sanitizeFeedbackText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeFeedbackAuthorName(raw: unknown, fallback = 'Player'): string {
  const cleaned = sanitizeFeedbackText(raw, FEEDBACK_MAX_AUTHOR_LENGTH).replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeFeedbackPlayerCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
}

export function sanitizeFightContext(raw: unknown): FeedbackFightContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const out: FeedbackFightContext = {};
  if (obj.mode === 'adventure' || obj.mode === 'spire' || obj.mode === 'free_play') {
    out.mode = obj.mode;
  }
  if (typeof obj.levelId === 'string' && obj.levelId.trim()) {
    out.levelId = obj.levelId.trim().slice(0, 24);
  }
  if (typeof obj.floor === 'number' && Number.isFinite(obj.floor)) {
    out.floor = Math.max(0, Math.min(999, Math.round(obj.floor)));
  }
  if (typeof obj.act === 'number' && Number.isFinite(obj.act)) {
    out.act = Math.max(0, Math.min(99, Math.round(obj.act)));
  }
  if (typeof obj.ascension === 'number' && Number.isFinite(obj.ascension)) {
    out.ascension = Math.max(0, Math.min(99, Math.round(obj.ascension)));
  }
  if (typeof obj.fighter === 'string' && obj.fighter.trim()) {
    out.fighter = obj.fighter.trim().slice(0, 40);
  }
  if (Array.isArray(obj.equippedWeapons)) {
    const weapons = obj.equippedWeapons
      .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      .slice(0, 12)
      .map(w => w.trim().slice(0, 48));
    if (weapons.length > 0) out.equippedWeapons = weapons;
  }
  if (typeof obj.damageDealt === 'number' && Number.isFinite(obj.damageDealt)) {
    out.damageDealt = Math.max(0, Math.min(100_000_000, Math.round(obj.damageDealt)));
  }
  if (typeof obj.songId === 'string' && obj.songId.trim()) {
    out.songId = obj.songId.trim().slice(0, 48);
  }
  if (typeof obj.songTitle === 'string' && obj.songTitle.trim()) {
    out.songTitle = obj.songTitle.trim().slice(0, 64);
  }
  if (typeof obj.musicPlaying === 'boolean') {
    out.musicPlaying = obj.musicPlaying;
  }
  if (typeof obj.arrangement === 'string' && obj.arrangement.trim()) {
    out.arrangement = obj.arrangement.trim().slice(0, 32);
  }
  if (typeof obj.sfxMode === 'string' && obj.sfxMode.trim()) {
    out.sfxMode = obj.sfxMode.trim().slice(0, 64);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
