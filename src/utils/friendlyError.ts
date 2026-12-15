/**
 * Central plain-English error translator so players never see raw technical jargon
 * (`Malformed...`, `HTTP 503`, `Invalid JSON`, `TypeError:`, `checksum mismatch`, etc.).
 */

const DEFAULT_FALLBACK = 'Something hiccuped — please try again in a moment.';

/** Machine error code overrides (when passed inside `{ code, message }`). */
const CODE_OVERRIDES: Readonly<Record<string, string>> = {
  KICKED_BY_HOST: 'You were removed from the party by the host.',
  ROOM_FULL: 'This party room is already full.',
  ROOM_NOT_FOUND: 'That party room could not be found — double-check the 4-letter code.',
  GRACE_EXPIRED: 'Your party session timed out — rejoin with the room code.',
};

interface FriendlyRule {
  test: RegExp;
  message: string;
}

const FRIENDLY_RULES: readonly FriendlyRule[] = [
  { test: /\bKICKED_BY_HOST\b|removed from the party by the host/i, message: 'You were removed from the party by the host.' },
  { test: /\bmalformed\b|unsupported message payload|invalid payload|invalid json|unexpected token|unexpected end of json|could not be parsed|json\.parse/i, message: 'Your game got slightly out of sync — try again or reconnect.' },
  { test: /\bchecksum\b|invalid base64|expected (?:TRIOEVO1|TRIOEVO1)|backup code.*(empty|format|version|payload|invalid|corrupt|parsed)/i, message: 'That backup code looks incomplete — try copying the whole code again.' },
  { test: /failed to fetch|networkerror|load failed|fetch failed|network request failed|network unavailable|network fetch unavailable|econnrefused|enotfound|err_network|err_internet|offline|unreachable/i, message: "Couldn't reach the server. Check your internet and try again." },
  { test: /\babort(ed)?\b|\btimeout\b|timed out|etimedout/i, message: 'That took too long to respond — check your connection and try again.' },
  { test: /unrecognized websocket session|session token|bearer token|unauthorized|\bhttp\s*401\b|\(401\)/i, message: 'Your session expired — please reconnect and try again.' },
  { test: /too many requests|rate limit|\bhttp\s*429\b|\(429\)/i, message: 'Whoa, slow down! Please wait a moment and try again.' },
  { test: /internal server error|service unavailable|bad gateway|gateway timeout|\bhttp\s*5\d\d\b|\(5\d\d\)|allocate unique room code/i, message: 'The game server is taking a quick breather — try again in a moment.' },
  { test: /room state has expired|room not found|climb_in_progress/i, message: 'This party room is no longer open — start a new room or double-check the code.' },
  { test: /invalid (4-character |co-op )?room code/i, message: 'Please enter a valid 4-letter room code.' },
  { test: /unable to reconnect|connection lost|failed to open websocket|global websocket is unavailable|websocket|econnreset|room rejected connection/i, message: 'Lost connection to the party — tap Reconnect to jump back in.' },
  { test: /global fetch is unavailable/i, message: "Couldn't connect from this device — please try again." },
  { test: /quotaexceeded|storage.*full|disk.*full/i, message: 'Your device storage looks full — free up a little space to save progress.' },
  { test: /invalid create-room response|missing replaybundle|recordingjson|savesnapshotjson|job payload|valid .* job id|status response was/i, message: "The server sent back something unexpected — please try again." },
  { test: /\b(typeerror|referenceerror|rangeerror|syntaxerror|urierror)\b|cannot read propert|is not a function|is not defined|undefined is not|null is not/i, message: DEFAULT_FALLBACK },
  { test: /\bhttp\s*404\b|\(404\)|^not found$/i, message: "We couldn't find that item — please double-check and try again." },
  { test: /\bhttp\s*4\d\d\b|\(4\d\d\)|^bad request$/i, message: "That didn't quite work — double-check and try again." },
  { test: /\b(targetType|targetId|friendCode|playerCode|node_challenges|fight_json|SELECT_ADVENTURE_LEVEL|RETURN_TO_ADVENTURE_MAP|CoopClient has been disposed)\b/i, message: DEFAULT_FALLBACK },
];

/** True when a string contains developer/network jargon that should not be shown verbatim to players. */
export function isTechnicalErrorString(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/^\w*Error:\s*/.test(trimmed)) return true;
  if (/\bat\s+\S+\s+\([^)]+:\d+:\d+\)/.test(trimmed)) return true;
  return FRIENDLY_RULES.some(r => r.test.test(trimmed));
}

function extractRawError(raw: unknown): { text: string; code?: string; name?: string } {
  if (raw == null) return { text: '' };
  if (typeof raw === 'string') return { text: raw.trim() };
  if (raw instanceof Error) {
    const maybeCode = (raw as unknown as { code?: unknown }).code;
    return {
      text: raw.message?.trim() || raw.name || '',
      name: raw.name,
      code: typeof maybeCode === 'string' ? maybeCode : undefined,
    };
  }
  if (typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const code = typeof rec.code === 'string' ? rec.code.trim() : undefined;
    const msg =
      typeof rec.message === 'string'
        ? rec.message.trim()
        : typeof rec.error === 'string'
          ? rec.error.trim()
          : '';
    const name = typeof rec.name === 'string' ? rec.name.trim() : undefined;
    return { text: msg, code, name };
  }
  return { text: String(raw).trim() };
}

/**
 * Translate any thrown error, server message, or error object into a calm,
 * plain-English single sentence safe to render directly in player UI.
 */
export function toFriendlyError(raw: unknown, fallback: string = DEFAULT_FALLBACK): string {
  const { text, code, name } = extractRawError(raw);
  const safeFallback = fallback.trim() || DEFAULT_FALLBACK;

  if (code && CODE_OVERRIDES[code]) {
    // Preserve friendly details if the server already sent a clean human message (e.g. max 8 players).
    if (text && !isTechnicalErrorString(text) && code !== 'KICKED_BY_HOST') return text;
    return CODE_OVERRIDES[code];
  }

  if (name === 'AbortError') {
    return 'That took too long to respond — check your connection and try again.';
  }

  const combined = name && text && !text.startsWith(name) ? `${name}: ${text}` : text || name || '';
  if (!combined) return safeFallback;

  for (const rule of FRIENDLY_RULES) {
    if (rule.test.test(combined)) {
      return rule.message === DEFAULT_FALLBACK ? safeFallback : rule.message;
    }
  }

  // Strip any leading `Error:` prefix or stack lines while preserving already-friendly sentences.
  const firstLine = text.split('\n')[0]?.trim() ?? '';
  if (!firstLine || /^\w*Error:\s*/.test(firstLine) || firstLine.length > 180) {
    return safeFallback;
  }

  return firstLine;
}
