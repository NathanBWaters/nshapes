import { WardrobeStorage } from '@/rig/wardrobeStore';
import {
EMPTY_FROZEN_WARDROBE,SOCIAL_MAX_RECORDING_BYTES,resolveFrozenWardrobe
} from '@/social/protocol';
import {
USERNAME_MAX_LEN,USERNAME_MIN_LEN,findCollidingDisplayNames,formatDisambiguatedName,validateUsername
} from '@/social/username';

const textResp = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }) as Response;

describe('Shared Username Validation & Profanity Module (src/social/username.ts)', () => {
  it('accepts clean ASCII & Unicode names and normalizes whitespace', () => {
    const valid: [string, string][] = [
      ['  Nathan   W.  ', 'Nathan W.'], ["O'Malley_99", "O'Malley_99"], ['Kitsune-Fox', 'Kitsune-Fox'],
      ['Renée', 'Renée'], ['Dr. Fox', 'Dr. Fox'], ['AB', 'AB'],
    ];
    for (const [input, normalized] of valid) expect(validateUsername(input)).toEqual({ ok: true, normalized });
    expect([USERNAME_MIN_LEN, USERNAME_MAX_LEN]).toEqual([2, 20]);
  });

  it('rejects too_short, too_long, invalid_chars, url_or_email, reserved, profanity, and Cyrillic/Greek homoglyphs (#81)', () => {
    const invalid: [string, string][] = [
      ['A', 'too_short'], ['   ', 'too_short'], ['A'.repeat(21), 'too_long'],
      ['Bad\u202EName', 'invalid_chars'], ['Zero\u200BWidth', 'invalid_chars'], ['---...', 'invalid_chars'], ['Fire🔥Fox', 'invalid_chars'],
      ['https://spam.com', 'url_or_email'], ['me@example.com', 'url_or_email'], ['play.gg', 'url_or_email'],
      ['Admin', 'reserved'], ['\u0430dmin', 'reserved'], ['\u03b1dmin', 'reserved'], ['tr\u0456\u043e\u0435v\u043e', 'reserved'],
      ['NShapes Official', 'reserved'], ['TrioEvo Official', 'reserved'], ['Moderator', 'reserved'], ['System', 'reserved'],
      ['SuperFuck99', 'profanity'], ['f.u.c.k', 'profanity'], ['fu\u0441k', 'profanity'], ['sh\u0456t', 'profanity'], ['f\u03c5ck', 'profanity'],
    ];
    for (const [input, reason] of invalid) expect(validateUsername(input)).toMatchObject({ ok: false, reason });
  });

  it('formats disambiguated names ONLY on case-insensitive board collisions, falling back to playerId when friendCode is redacted (#81)', () => {
    expect(formatDisambiguatedName('Alex', 'K7M2P9', false)).toBe('Alex');
    expect(formatDisambiguatedName('Alex', 'K7M2P9', true)).toBe('Alex #K7M');
    expect(formatDisambiguatedName('Alex', 'k7m-2p9', true)).toBe('Alex #K7M');
    expect(formatDisambiguatedName('Alex', '', true, 'p_abc987')).toBe('Alex #987');
    const collisions = findCollidingDisplayNames([{ displayName: 'Alex' }, { displayName: 'alex' }, { displayName: 'Jordan' }]);
    expect(collisions.has('alex')).toBe(true);
    expect(collisions.has('jordan')).toBe(false);
  });
});

describe('Frozen Appearance Snapshots & Protocol Sanitizers', () => {
  beforeEach(() => WardrobeStorage.resetAll());

  it('bumps recording cap to 192KB and provides explicit EMPTY_FROZEN_WARDROBE for legacy rows', () => {
    expect(SOCIAL_MAX_RECORDING_BYTES).toBe(192 * 1024);
    expect(resolveFrozenWardrobe(null)).toEqual(EMPTY_FROZEN_WARDROBE);
    expect(resolveFrozenWardrobe(undefined)).toEqual(EMPTY_FROZEN_WARDROBE);
  });
});
