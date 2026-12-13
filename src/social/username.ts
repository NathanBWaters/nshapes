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
const ADMIN_ROLES = new Set(['admin', 'administrator', 'moderator']);
const STAFF_ROLES = new Set(['official', 'staff', 'support', 'system', 'team']);

const foldAscii = (raw: string): string => raw.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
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
  if (URL_OR_EMAIL_RE.test(normalized)) return fail('url_or_email', 'Usernames cannot contain links or email addresses.');
  if (!ALLOWED_CHARS_RE.test(normalized) || !HAS_ALNUM_RE.test(normalized)) {
    return fail('invalid_chars', "Use letters, numbers, spaces, or _ - . ' only.");
  }
  if (isReservedUsername(normalized)) return fail('reserved', 'That username is reserved. Please pick another.');
  if (isProfaneText(normalized)) return fail('profanity', 'Please choose a family-friendly username.');
  return { ok: true, normalized };
}

export function formatDisambiguatedName(displayName: string, friendCode: string, hasCollision: boolean): string {
  if (!hasCollision) return displayName;
  const cleanCode = (friendCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return cleanCode.length < 3 ? displayName : `${displayName} #${cleanCode.slice(0, 3)}`;
}

export function findCollidingDisplayNames(entries: readonly { displayName: string }[]): Set<string> {
  const counts = new Map<string, number>();
  for (const e of entries) {
    const key = safeDisplayNameForViewer(e.displayName).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
}
