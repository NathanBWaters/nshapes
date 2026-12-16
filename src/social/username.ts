/**
 * Pure Shared Username Validation, Profanity Filtering & Collision Formatting.
 * ZERO React Native / MMKV / DOM / Node deps (shared 1:1 with Cloudflare Worker).
 */

export const USERNAME_MIN_LEN = 2;
export const USERNAME_MAX_LEN = 20;
export const DEFAULT_FALLBACK_DISPLAY_NAME = 'Trail Critter';

export type UsernameInvalidReason =
  | 'too_short' | 'too_long' | 'invalid_chars' | 'profanity' | 'reserved' | 'url_or_email';

export type UsernameValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; reason: UsernameInvalidReason; message: string };

const INVISIBLE_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;
const INVISIBLE_GLOBAL_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const ALLOWED_CHARS_RE = /^[\p{L}\p{M}\p{N} _.'-]+$/u;
const HAS_ALNUM_RE = /[\p{L}\p{N}]/u;
const URL_OR_EMAIL_RE =
  /(?:https?:\/\/|www\.|@|\b[a-z0-9-]+\.(?:com|net|org|io|gg|tv|me|co|app|dev|xyz|ly|ai|edu|gov|uk|ca|de|jp)\b)/i;

const RESERVED_COMPACT: ReadonlySet<string> = new Set([
  'admin', 'administrator', 'moderator', 'mod', 'system', 'support', 'staff', 'official', 'developer', 'devteam',
  'nshapes', 'nshapesdev', 'nshapesadmin', 'nshapesmod', 'nshapessupport', 'nshapesstaff', 'nshapesofficial',
  'trioevo', 'trioevodev', 'trioevoadmin', 'trioevomod', 'trioevosupport', 'trioevostaff', 'trioevoofficial',
]);

const WORD_SET: ReadonlySet<string> = new Set([
  'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bullshit', 'bitch', 'bastard',
  'asshole', 'dumbass', 'jackass', 'dickhead', 'cocksucker', 'cunt', 'slut', 'whore',
  'nigger', 'nigga', 'faggot', 'fag', 'retard', 'retarded', 'kike', 'chink', 'spic',
  'wetback', 'tranny', 'nazi', 'hitler', 'rape', 'rapist', 'pedo', 'pedophile', 'porn',
  'pornhub', 'penis', 'vagina', 'blowjob', 'handjob', 'jizz', 'kys',
]);

const BLOCKED_SUBSTRINGS = [
  'fuck', 'shit', 'bitch', 'nigger', 'nigga', 'faggot', 'retard', 'nazi',
  'hitler', 'pedophile', 'pornhub', 'cocksucker', 'motherfucker', 'asshole', 'dickhead',
] as const;

const LEET_MAP: Readonly<Record<string, string>> = {
  '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b',
};
/** Cyrillic, Greek & extended Latin lookalikes folded to ASCII before moderation & reserved checks. */
const CONFUSABLE_MAP: Readonly<Record<string, string>> = {
  '\u0430': 'a', '\u0432': 'b', '\u0441': 'c', '\u0501': 'd', '\u0435': 'e', '\u0451': 'e', '\u0454': 'e',
  '\u0493': 'f', '\u0261': 'g', '\u04bb': 'h', '\u043d': 'h', '\u0456': 'i', '\u0457': 'i', '\u0458': 'j',
  '\u043a': 'k', '\u04cf': 'l', '\u043c': 'm', '\u043f': 'n', '\u043e': 'o', '\u0440': 'p', '\u051b': 'q',
  '\u0433': 'r', '\u0455': 's', '\u0442': 't', '\u0443': 'y', '\u04af': 'y', '\u0475': 'v', '\u051d': 'w',
  '\u0445': 'x', '\u0437': 'e', '\u044c': 'b', '\u044a': 'b', '\u0438': 'u',
  '\u03b1': 'a', '\u03b2': 'b', '\u03b5': 'e', '\u03b6': 'z', '\u03b7': 'n', '\u03b9': 'i', '\u03ba': 'k',
  '\u03bc': 'u', '\u03bd': 'v', '\u03bf': 'o', '\u03c1': 'p', '\u03c2': 's', '\u03c3': 's', '\u03c4': 't',
  '\u03c5': 'u', '\u03c7': 'x', '\u03c9': 'w',
  '\u0131': 'i', '\u017f': 's', '\u00f8': 'o', '\u00f0': 'd', '\u00fe': 'p', '\u0142': 'l', '\u0111': 'd',
  '\u00df': 'ss', '\u00e6': 'ae', '\u0153': 'oe',
};
const ADMIN_ROLES = new Set(['admin', 'administrator', 'moderator']);
const STAFF_ROLES = new Set(['official', 'staff', 'support', 'system', 'team']);

export function foldConfusables(raw: string): string {
  const compat = raw.normalize('NFKC').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let out = '';
  for (const ch of compat) out += CONFUSABLE_MAP[ch] ?? ch;
  return out;
}
const foldAscii = (raw: string): string => foldConfusables(raw);
const collapseRepeats = (token: string): string => token.replace(/(.)\1{2,}/g, '$1$1');
const matchesBlocked = (s: string): boolean =>
  Boolean(s && (WORD_SET.has(s) || WORD_SET.has(collapseRepeats(s)) || WORD_SET.has(s.replace(/(.)\1+/g, '$1'))));

export function isProfaneText(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const lowered = foldAscii(raw.replace(INVISIBLE_GLOBAL_RE, ''));
  const normalized = lowered.replace(/[01!34@5$78]/g, ch => LEET_MAP[ch] ?? ch);
  const tokens = normalized.split(/[^a-z]+/).filter(Boolean);
  if (tokens.some(matchesBlocked)) return true;
  if (normalized.split(/\s+/).some(chunk => matchesBlocked(chunk.replace(/[^a-z]/g, '')))) return true;

  let letterRun = '';
  for (const token of tokens) {
    if (token.length === 1) letterRun += token;
    else {
      if (letterRun.length >= 3 && matchesBlocked(letterRun)) return true;
      letterRun = '';
    }
  }
  if (letterRun.length >= 3 && matchesBlocked(letterRun)) return true;

  const compact = normalized.replace(/[^a-z]/g, '');
  if (matchesBlocked(compact)) return true;
  const collapsed = collapseRepeats(compact);
  const single = compact.replace(/(.)\1+/g, '$1');
  return BLOCKED_SUBSTRINGS.some(r => compact.includes(r) || collapsed.includes(r) || single.includes(r));
}

export const containsObjectionableLanguage = isProfaneText;

export function safeDisplayNameForViewer(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return DEFAULT_FALLBACK_DISPLAY_NAME;
  const cleaned = raw.replace(INVISIBLE_GLOBAL_RE, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
  if (!cleaned || isProfaneText(cleaned) || isProfaneText(raw)) return DEFAULT_FALLBACK_DISPLAY_NAME;
  return cleaned;
}

function isReservedUsername(normalized: string): boolean {
  const folded = foldAscii(normalized);
  const compact = folded.replace(/[^a-z0-9]/g, '');
  if (!compact) return false;
  if (RESERVED_COMPACT.has(compact) || compact.startsWith('nshapes') || compact.startsWith('trioevo')) return true;
  const words = folded.split(/[^a-z0-9]+/).filter(Boolean);
  return (
    words.includes('nshapes') ||
    words.includes('trioevo') ||
    (words.length <= 2 && words.some(w => ADMIN_ROLES.has(w)) && words.some(w => STAFF_ROLES.has(w)))
  );
}

const fail = (reason: UsernameInvalidReason, message: string): UsernameValidationResult => ({ ok: false, reason, message });

export function validateUsername(raw: string): UsernameValidationResult {
  if (typeof raw !== 'string') return fail('too_short', `Username must be at least ${USERNAME_MIN_LEN} characters.`);
  if (INVISIBLE_RE.test(raw)) return fail('invalid_chars', "Use letters, numbers, spaces, or _ - . ' only.");
  const normalized = raw.trim().replace(/\s+/g, ' ');
  if (normalized.length < USERNAME_MIN_LEN) return fail('too_short', `Username must be at least ${USERNAME_MIN_LEN} characters.`);
  if (normalized.length > USERNAME_MAX_LEN) return fail('too_long', `Username must be ${USERNAME_MAX_LEN} characters or fewer.`);
  if (URL_OR_EMAIL_RE.test(normalized) || URL_OR_EMAIL_RE.test(foldAscii(normalized))) {
    return fail('url_or_email', 'Usernames cannot contain links or email addresses.');
  }
  if (!ALLOWED_CHARS_RE.test(normalized) || !HAS_ALNUM_RE.test(normalized)) {
    return fail('invalid_chars', "Use letters, numbers, spaces, or _ - . ' only.");
  }
  if (isReservedUsername(normalized)) return fail('reserved', 'That username is reserved. Please pick another.');
  if (isProfaneText(normalized)) return fail('profanity', 'Please choose a family-friendly username.');
  return { ok: true, normalized };
}

export function formatDisambiguatedName(
  displayName: string,
  friendCode: string,
  hasCollision: boolean,
  fallbackId?: string,
): string {
  if (!hasCollision) return displayName;
  const cleanCode = (friendCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleanCode.length >= 3) return `${displayName} #${cleanCode.slice(0, 3)}`;
  const cleanFallback = (fallbackId || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-3);
  return cleanFallback.length >= 3 ? `${displayName} #${cleanFallback}` : displayName;
}

export function findCollidingDisplayNames(entries: readonly { displayName: string }[]): Set<string> {
  const counts = new Map<string, number>();
  for (const e of entries) {
    const key = safeDisplayNameForViewer(e.displayName).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
}
