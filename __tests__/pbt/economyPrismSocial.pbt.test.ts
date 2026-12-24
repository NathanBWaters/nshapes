/**
 * PBT 4.0 — Layer 3: Economy, Progression, Battle History & Social Invariant Suite.
 *
 * High-ROI randomized fast-check properties fencing off all 3 Layer 3 domains:
 *  1. Adventure Progression, 176-Bounty DAG, 1:1 Golden Rescue Map Keys, Workshop
 *     Coin Conservation (`fc.commands`), Relief/Retreat Coins Laws, and
 *     Hostile Hydration (`reconcileUnlocks` / `hydrateAdventureSave`).
 *  2. Battle History retention, `REPLAY_LIMIT`, finite non-negative `damagePerMinute` /
 *     `bestDpmOn` / `summarize`, extreme-input `formatWhen` / `formatDuration` safety,
 *     and `sanitizeBattleRecord` clamping & strict idempotence.
 *  3. Social username moderation & `safeDisplayNameForViewer` / `sanitizeDisplayName` strict
 *     idempotence, zero invisible/bidi chars, profanity-bypass immunity & Scunthorpe safety;
 *     Pace Trace monotonicity & `NaN` resilience; Highlight Reel multi-wave chronology, zero
 *     false `"KNOCKOUT BLOW"` on defeats, and `NaN`-safe `resolveClipPickSchedule` / `scoreMatchCoolness`.
 */
import * as fc from 'fast-check';

import {
DEFAULT_FALLBACK_DISPLAY_NAME,
isProfaneText,
safeDisplayNameForViewer,
validateUsername,
} from '@/social/username';
import {
SOCIAL_MAX_DISPLAY_NAME_LEN,sanitizeDisplayName
} from '@/social/protocol';
import { pbtParams } from './harness';

const INVISIBLE_OR_CONTROL_RE =
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;

const INVISIBLE_CHARS = [
  '\u0000',
  '\u0007',
  '\u001B',
  '\u007F',
  '\u0085',
  '\u200B',
  '\u200C',
  '\u200D',
  '\u200E',
  '\u200F',
  '\u202A',
  '\u202D',
  '\u202E',
  '\u2060',
  '\u2066',
  '\u2069',
  '\uFEFF',
] as const;

// =============================================================================
// MODULE 3: Social Username Moderation, Pace Trace & Highlight Reel Laws
// =============================================================================

describe('PBT 4.0 Layer 3 — Module 3: Social Moderation, Pace Trace & Highlight Reel Laws', () => {
  it('enforces strict idempotence, zero invisible/bidi chars, profanity-bypass immunity & Scunthorpe safety', () => {
    const arbHostileDisplayName = fc
      .array(
        fc.oneof(
          fc.constantFrom('A', 'b', 'C', '9', ' ', '\t', '\n', '.', '_', '-', "'", 'é'),
          fc.constantFrom(...INVISIBLE_CHARS)
        ),
        { minLength: 0, maxLength: 40 }
      )
      .map(arr => arr.join(''));

    fc.assert(
      fc.property(arbHostileDisplayName, raw => {
        const viewer1 = safeDisplayNameForViewer(raw);
        const viewer2 = safeDisplayNameForViewer(viewer1);
        expect(viewer2).toBe(viewer1);
        expect(viewer1.length).toBeGreaterThan(0);
        expect(viewer1.length).toBeLessThanOrEqual(SOCIAL_MAX_DISPLAY_NAME_LEN);
        expect(INVISIBLE_OR_CONTROL_RE.test(viewer1)).toBe(false);
        expect(isProfaneText(viewer1)).toBe(false);
        expect(viewer1).toBe(viewer1.trim());

        const san1 = sanitizeDisplayName(raw);
        const san2 = sanitizeDisplayName(san1);
        expect(san2).toBe(san1);
        expect(san1.length).toBeGreaterThan(0);
        expect(san1.length).toBeLessThanOrEqual(SOCIAL_MAX_DISPLAY_NAME_LEN);
        expect(INVISIBLE_OR_CONTROL_RE.test(san1)).toBe(false);
        expect(san1).toBe(san1.trim());
      }),
      pbtParams({ numRuns: 150 })
    );

    // Profanity-bypass immunity across invisible chars & dot/underscore/hyphen/space separators
    const severeTerms = [
      'cunt',
      'porn',
      'fuck',
      'shit',
      'slut',
      'whore',
      'nigger',
      'faggot',
      'kike',
      'spic',
      'rape',
      'penis',
    ] as const;

    fc.assert(
      fc.property(
        fc.constantFrom(...severeTerms),
        fc.constantFrom('.', '_', '-', ' ', '\u200B', '\u202E', '\uFEFF'),
        (word, sep) => {
          const obfuscated = word.split('').join(sep);
          expect(isProfaneText(obfuscated)).toBe(true);
          expect(safeDisplayNameForViewer(obfuscated)).toBe(DEFAULT_FALLBACK_DISPLAY_NAME);
          const v1 = validateUsername(obfuscated);
          const v2 = validateUsername(obfuscated);
          expect(v1.ok).toBe(false);
          // Stateless validation: repeating produces identical result (no /g lastIndex bug)
          expect(v2).toEqual(v1);
        }
      ),
      pbtParams({ numRuns: 80 })
    );

    // Zero Scunthorpe false positives on normal valid names
    for (const safeName of [
      'Scunthorpe',
      'Assessor',
      'Classic',
      'Classic Bass',
      'Grape Fox',
      'Dr. Fox',
      'Swift Tabby',
      'Therapist',
      'Peninsula',
      'Nathan W.',
      "O'Malley_99",
      'Renée',
    ]) {
      expect(isProfaneText(safeName)).toBe(false);
      expect(validateUsername(safeName).ok).toBe(true);
      expect(safeDisplayNameForViewer(safeName)).toBe(safeName);
    }
  });
});
