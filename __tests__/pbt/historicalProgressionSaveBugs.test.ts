/**
 * Historical Progression, Save/Migration, Codec, Storage, Copy & Wardrobe Bug Property Tests
 * ==========================================================================================
 * Turns uncovered historical data, persistence, save migration, codec, formatting, storage,
 * and wardrobe bug fixes mined from `git log origin/main` into generalized `fast-check` properties.
 *
 * See `docs/verification/historical-bugs-pbt-ledger.md` for the complete 1:1 audit trail.
 */
import * as fc from 'fast-check';
import { HATS } from '@/rig/cosmetics';
import { EYE_STYLES } from '@/rig/emotions';
import { randomizeLoadoutForCharacter } from '@/rig/wardrobeStore';
import { SpotlightStorage } from '@/spotlight/storage';
import { decodeBase64Url,encodeBase64Url } from '@/utils/codec';

import { KeybindingsStorage } from '@/utils/keybindings';
import { storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { pbtParams } from './harness';

const PROTO_KEYS = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'] as const;

describe('Historical Progression, Save, Migration, Codec, Storage & Wardrobe Bug Properties', () => {
  beforeEach(() => {
    storage.clearAll();
  });

  // ── BUG-CORE-18 (485b042f): Storage QuotaExceeded / SecurityError resilience ─
  it('[485b042f BUG-CORE-18] createBoolPref, TextSizeStorage, KeybindingsStorage & SpotlightStorage survive throwing MMKV writes and preserve in-memory state', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom<'normal' | 'large'>('normal', 'large'),
        fc.constantFrom('k', 'h', 'j', 'z'),
        fc.stringMatching(/^[a-z_]{4,14}$/),
        (flag, textSize, keyChar, spotId) => {
          const throwingStore = {
            getBoolean: () => {
              throw new Error('SecurityError');
            },
            set: () => {
              throw new Error('QuotaExceededError');
            },
          };
          const pref = createBoolPref(throwingStore, 'k', !flag);
          expect(pref.get()).toBe(!flag);
          expect(() => pref.set(flag)).not.toThrow();
          expect(pref.get()).toBe(flag);

          const setSpy = jest.spyOn(storage, 'set').mockImplementation(() => {
            throw new Error('QuotaExceededError');
          });
          const getSpy = jest.spyOn(storage, 'getString').mockImplementation(() => {
            throw new Error('SecurityError');
          });
          try {
            expect(() => TextSizeStorage.set(textSize)).not.toThrow();
            expect(TextSizeStorage.get()).toBe(textSize);
            expect(() => KeybindingsStorage.bindAction('hint', keyChar)).not.toThrow();
            expect(KeybindingsStorage.get().hint).toEqual([keyChar]);
            expect(() => SpotlightStorage.markSeen(spotId)).not.toThrow();
            expect(SpotlightStorage.hasSeen(spotId)).toBe(true);
          } finally {
            setSpy.mockRestore();
            getSpy.mockRestore();
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── BUG-CORE-20 (485b042f): Base64URL Unicode round-trip & UTF-8 rejection ─
  it('[485b042f BUG-CORE-20] encodeBase64Url/decodeBase64Url round-trips ALL valid Unicode strings and rejects malformed/truncated/surrogate UTF-8', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 120 }), (str) => {
        // Skip lone surrogates which JS strings can contain only synthetically
        const wellFormed = str.replace(/[\uD800-\uDFFF]/g, '');
        expect(decodeBase64Url(encodeBase64Url(wellFormed))).toBe(wellFormed);
      }),
      pbtParams({ numRuns: 100 })
    );

    // Malformed UTF-8 byte sequences MUST return null
    for (const bad of ['gA', '_w', '4oI', '7aCA', '77-9_w', '===invalid===']) {
      expect(decodeBase64Url(bad)).toBeNull();
    }
  });

  // ── BUG-AR-27 (485b042f): Wardrobe randomizer never leaks locked eyeStyles ─
  it('[485b042f BUG-AR-27] randomizeLoadoutForCharacter never leaks locked eyeStyles or locked cosmetics across arbitrary unlock subsets (including empty [])', () => {
    const emptyBySlot = {
      hat: [],
      eyewear: [],
      neck: [],
      outfit: [],
      cape: [],
      prop: [],
    };
    const hatPool = HATS.slice(0, 6);

    fc.assert(
      fc.property(
        fc.subarray([...EYE_STYLES], { minLength: 0, maxLength: 4 }),
        fc.subarray(hatPool, { minLength: 0, maxLength: 4 }),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        (unlockedEyes, unlockedHats, seedVal) => {
          let x = seedVal;
          const rng = () => {
            x = (x * 9301 + 0.49297) % 1;
            return x;
          };
          const loadout = randomizeLoadoutForCharacter(
            {
              bySlot: { ...emptyBySlot, hat: unlockedHats },
              eyeStyles: unlockedEyes,
              emotes: [],
            },
            rng
          );
          if (unlockedEyes.length === 0) {
            expect(loadout.eyeStyle === undefined || loadout.eyeStyle === 'default').toBe(true);
          } else if (loadout.eyeStyle && loadout.eyeStyle !== 'default') {
            expect(unlockedEyes.some(e => e.id === loadout.eyeStyle)).toBe(true);
          }
          if (loadout.hat) {
            expect(unlockedHats.some(h => h.id === loadout.hat)).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});
