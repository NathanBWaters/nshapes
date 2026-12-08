/**
 * Pure Shared Username Validation, Profanity Filtering & Collision Formatting.
 *
 * ZERO React Native / MMKV / DOM / Node dependencies so BOTH the Cloudflare
 * Worker (`workers/coop-room`) and the NShapes client (Web, iOS, Android, Steam)
 * enforce the exact same username rules and UGC safety filter (Apple Guideline 1.2).
 */

export const USERNAME_MIN_LEN = 2;
export const USERNAME_MAX_LEN = 20;
export const DEFAULT_FALLBACK_DISPLAY_NAME = 'Trail Critter';

export type UsernameInvalidReason =
  | 'too_short'
  | 'too_long'
  | 'invalid_chars'
  | 'profanity'
  | 'reserved'
  | 'url_or_email';

export type UsernameValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; reason: UsernameInvalidReason; message: string };

/** Control chars, zero-width spaces, and Unicode bidi-override spoofing characters. */
const DISALLOWED_INVISIBLE_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;
/** Global variant for `.replace(...)` — never share a `/g` regex with `.test(...)`. */
const DISALLOWED_INVISIBLE_GLOBAL_RE =
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

/** Letters (any script), combining marks, digits, spaces, and _ - . ' */
const ALLOWED_USERNAME_CHARS_RE = /^[\p{L}\p{M}\p{N} _.'-]+$/u;

/** Must contain at least one letter or digit (rejects pure punctuation like "---" or "..."). */
const HAS_ALPHANUMERIC_RE = /[\p{L}\p{N}]/u;

/** Detects URLs, email addresses, or domain-like handles (without blocking "Dr. Fox" or "J.R."). */
const URL_OR_EMAIL_RE =
  /(?:https?:\/\/|www\.|@|\b[a-z0-9-]+\.(?:com|net|org|io|gg|tv|me|co|app|dev|xyz|ly|ai|edu|gov|uk|ca|de|jp)\b)/i;

/** Reserved staff/system identifiers (compared against lowercase alphanumeric-stripped form). */
const RESERVED_COMPACT_NAMES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'moderator',
  'mod',
  'nshapes',
  'nshapesdev',
  'nshapesadmin',
  'nshapesmod',
  'nshapessupport',
  'nshapesstaff',
  'nshapesofficial',
  'trioevo',
  'trioevodev',
  'trioevoadmin',
  'trioevomod',
  'trioevosupport',
  'trioevostaff',
  'trioevoofficial',
  'system',
  'support',
  'staff',
  'official',
  'developer',
  'devteam',
]);

/**
 * Unambiguous severe profanity / hate-speech / explicit terms checked on word
 * boundaries (after normalizing leetspeak & punctuation) so normal words and
 * animal names (`Swift Tabby`, `Classic`, `Bass`, etc.) never false-positive.
 */
const BLOCKED_WORD_TERMS: readonly string[] = [
  'fuck',
  'fucker',
  'fucking',
  'motherfucker',
  'shit',
  'bullshit',
  'bitch',
  'bastard',
  'asshole',
  'dumbass',
  'jackass',
  'dickhead',
  'cocksucker',
  'cunt',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'retard',
  'retarded',
  'kike',
  'chink',
  'spic',
  'wetback',
  'tranny',
  'nazi',
  'hitler',
  'rape',
  'rapist',
  'pedo',
  'pedophile',
  'porn',
  'pornhub',
  'penis',
  'vagina',
  'blowjob',
  'handjob',
  'jizz',
  'kys',
];

/** Severe roots that should also be caught even when concatenated without spaces. */
const BLOCKED_SUBSTRING_TERMS: readonly string[] = [
  'fuck',
  'shit',
  'bitch',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'nazi',
  'hitler',
  'pedophile',
  'pornhub',
  'cocksucker',
  'motherfucker',
  'asshole',
  'dickhead',
];

const LEET_MAP: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  '$': 's',
  '7': 't',
  '8': 'b',
};

const WORD_SET = new Set<string>(BLOCKED_WORD_TERMS);

function normalizeForFilter(raw: string): string {
  const stripped = raw.replace(DISALLOWED_INVISIBLE_GLOBAL_RE, '');
  const lowered = stripped.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let mapped = '';
  for (let i = 0; i < lowered.length; i++) {
    const ch = lowered[i];
    mapped += LEET_MAP[ch] ?? ch;
  }
  return mapped;
}

function collapseRepeats(token: string): string {
  return token.replace(/(.)\1{2,}/g, '$1$1');
}

function matchesBlockedWord(candidate: string): boolean {
  if (!candidate) return false;
  if (WORD_SET.has(candidate)) return true;
  if (WORD_SET.has(collapseRepeats(candidate))) return true;
  if (WORD_SET.has(candidate.replace(/(.)\1+/g, '$1'))) return true;
  return false;
}

/** Returns true when text contains severe profanity, hate speech, or explicit slurs. */
export function isProfaneText(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const normalized = normalizeForFilter(raw);
  const tokens = normalized
    .split(/[^a-z]+/)
    .map(t => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    if (matchesBlockedWord(token)) {
      return true;
    }
  }

  // Catch punctuation-split words within whitespace chunks (e.g. "c.u.n.t", "p_o_r_n", "Mr c.u.n.t")
  // without false-positiving on normal words like "Scunthorpe", "Assessor", or "Classic".
  for (const chunk of normalized.split(/\s+/)) {
    const chunkCompact = chunk.replace(/[^a-z]/g, '');
    if (matchesBlockedWord(chunkCompact)) {
      return true;
    }
  }

  // Catch space-separated single-letter spelling (e.g. "c u n t", "Super p o r n")
  let letterRun = '';
  for (const token of tokens) {
    if (token.length === 1) {
      letterRun += token;
    } else {
      if (letterRun.length >= 3 && matchesBlockedWord(letterRun)) return true;
      letterRun = '';
    }
  }
  if (letterRun.length >= 3 && matchesBlockedWord(letterRun)) {
    return true;
  }

  // Catch spaced-out or concatenated severe slurs/profanity (e.g. "f.u.c.k", "c.u.n.t", "superfuck99")
  const compact = normalized.replace(/[^a-z]/g, '');
  if (matchesBlockedWord(compact)) {
    return true;
  }
  const compactCollapsed = collapseRepeats(compact);
  const compactSingle = compact.replace(/(.)\1+/g, '$1');
  for (const root of BLOCKED_SUBSTRING_TERMS) {
    if (
      compact.includes(root) ||
      compactCollapsed.includes(root) ||
      compactSingle.includes(root)
    ) {
      return true;
    }
  }

  return false;
}

/** Backward-compatible alias for `isProfaneText`. */
export const containsObjectionableLanguage = isProfaneText;

/**
 * Returns a clean, family-friendly display name for rendering on Leaderboards,
 * Rival Cards, Shared Replays, and Open Graph previews. Replaces objectionable
 * or empty names with `'Trail Critter'`.
 */
export function safeDisplayNameForViewer(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return DEFAULT_FALLBACK_DISPLAY_NAME;
  const cleaned = raw
    .replace(DISALLOWED_INVISIBLE_GLOBAL_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  if (!cleaned) return DEFAULT_FALLBACK_DISPLAY_NAME;
  return isProfaneText(cleaned) || isProfaneText(raw) ? DEFAULT_FALLBACK_DISPLAY_NAME : cleaned;
}

function isReservedUsername(normalized: string): boolean {
  const asciiFolded = normalized.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const compact = asciiFolded.replace(/[^a-z0-9]/g, '');
  if (!compact) return false;
  if (RESERVED_COMPACT_NAMES.has(compact)) return true;
  if (compact.startsWith('nshapes') || compact.startsWith('trioevo')) return true;
  const words = asciiFolded.split(/[^a-z0-9]+/).filter(Boolean);
  if (words.includes('nshapes') || words.includes('trioevo')) return true;
  if (
    words.length <= 2 &&
    words.some(w => w === 'admin' || w === 'administrator' || w === 'moderator') &&
    words.some(w => w === 'official' || w === 'staff' || w === 'support' || w === 'system' || w === 'team')
  ) {
    return true;
  }
  return false;
}

/**
 * Validates and normalizes a player-chosen username identically on both client
 * and Cloudflare Worker.
 */
export function validateUsername(raw: string): UsernameValidationResult {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      reason: 'too_short',
      message: `Username must be at least ${USERNAME_MIN_LEN} characters.`,
    };
  }

  if (DISALLOWED_INVISIBLE_RE.test(raw)) {
    return {
      ok: false,
      reason: 'invalid_chars',
      message: "Use letters, numbers, spaces, or _ - . ' only.",
    };
  }

  const normalized = raw.trim().replace(/\s+/g, ' ');

  if (normalized.length < USERNAME_MIN_LEN) {
    return {
      ok: false,
      reason: 'too_short',
      message: `Username must be at least ${USERNAME_MIN_LEN} characters.`,
    };
  }

  if (normalized.length > USERNAME_MAX_LEN) {
    return {
      ok: false,
      reason: 'too_long',
      message: `Username must be ${USERNAME_MAX_LEN} characters or fewer.`,
    };
  }

  if (URL_OR_EMAIL_RE.test(normalized)) {
    return {
      ok: false,
      reason: 'url_or_email',
      message: 'Usernames cannot contain links or email addresses.',
    };
  }

  if (!ALLOWED_USERNAME_CHARS_RE.test(normalized) || !HAS_ALPHANUMERIC_RE.test(normalized)) {
    return {
      ok: false,
      reason: 'invalid_chars',
      message: "Use letters, numbers, spaces, or _ - . ' only.",
    };
  }

  if (isReservedUsername(normalized)) {
    return {
      ok: false,
      reason: 'reserved',
      message: 'That username is reserved. Please pick another.',
    };
  }

  if (isProfaneText(normalized)) {
    return {
      ok: false,
      reason: 'profanity',
      message: 'Please choose a family-friendly username.',
    };
  }

  return { ok: true, normalized };
}

/**
 * Formats a display name with a subtle `#XXX` friend-code discriminator ONLY
 * when two players on the same board share the same case-insensitive name.
 */
export function formatDisambiguatedName(
  displayName: string,
  friendCode: string,
  hasCollision: boolean,
): string {
  if (!hasCollision) return displayName;
  const cleanCode = (friendCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleanCode.length < 3) return displayName;
  return `${displayName} #${cleanCode.slice(0, 3)}`;
}

/**
 * Returns the set of lowercased display names that appear more than once across
 * a list of entries (for pairing with `formatDisambiguatedName`).
 */
export function findCollidingDisplayNames(
  entries: readonly { displayName: string }[],
): Set<string> {
  const counts = new Map<string, number>();
  for (const e of entries) {
    const key = safeDisplayNameForViewer(e.displayName).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const collisions = new Set<string>();
  for (const [key, count] of counts.entries()) {
    if (count > 1) collisions.add(key);
  }
  return collisions;
}
