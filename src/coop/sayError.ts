/**
 * What the room server says, in words for players. The server is shared with older apps and speaks of hosts, parties and
 * sessions; none of that reaches the screen.
 */
import { toFriendlyError } from '@/utils/friendlyError';

const SAYS: readonly { when: RegExp; say: string }[] = [
  { when: /removed from th(is|e) party|KICKED/i, say: 'You were taken off the team.' },
  { when: /already full|ROOM_FULL/i, say: 'This team is full. 8 friends can play together.' },
  { when: /already in progress|already started/i, say: 'Your friends have already started. Join them for the next climb!' },
  { when: /is a .* party/i, say: 'That code is from an older game. Ask your friend for a new one.' },
  { when: /not found|has closed|has expired/i, say: 'There is no team with this code. Ask your friend for a new one.' },
  { when: /valid 4-character/i, say: 'A code has 4 letters or numbers.' },
  { when: /session/i, say: 'You were away for too long. Please try again.' },
  { when: /all teammates to ready up|get ready before/i, say: 'One moment, not everybody is in yet.' },
  { when: /gift/i, say: 'That gift did not arrive.' },
];
/** Words that only make sense to somebody who plays online games a lot. */
export const COOP_JARGON = /\b(part(y|ies)|hosts?|co-?op|rooms?|lobby|session|token|server|teammates?|ready up|all(y|ies)|battle|syncing|invalid)\b/i;

export const sayCoopError = (raw: unknown, fallback = 'That did not work. Please try again.'): string => {
  const text = typeof raw === 'string' ? raw : (raw as { message?: string } | null)?.message ?? '';
  const known = SAYS.find(rule => rule.when.test(text));
  if (known) return known.say;
  const plain = toFriendlyError(raw, fallback);
  return COOP_JARGON.test(plain) ? fallback : plain;
};
