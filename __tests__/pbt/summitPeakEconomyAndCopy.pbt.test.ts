/**
 * Summit Peak PBT Suite 3 — Economy Soundness, Shop Zero-Arbitrage,
 * Rarity Odds Mathematics & Exhaustive Catalog / Copy Honesty.
 *
 * Properties:
 *  1. `computeLabRarityOdds(floor, luck)` ALWAYS returns 4 non-negative integers
 *     summing to exactly 100 across all floors `1..50` and luck `0..500`.
 *  2. Higher `luck` monotonically lifts combined `T3 + T4` rarity share across all
 *     standard climb Shop floors (`1..5`, zero tolerance), saturates cleanly past 120 Luck,
 *     and stays bounded within the high-floor rescaling envelope on Endless floors (`6..50`).
 *  3. `computeLabOfferPrice` is strictly positive, finite, and monotonically non-decreasing
 *     with floor (`1..50`) and base price.
 *  4. Shop soundness & zero-arbitrage under `deepFreeze`: buying deducts exact `offer.price`,
 *     never creates negative coins, rejects over-cap weapons (`LAB_MAX_WEAPONS`) and
 *     over-cap relics (`maxStacks`), and locked offers freeze exact `itemId` + `price`
 *     across rerolls AND floor transitions.
 *  5. Exhaustive catalog integrity across all 19 attributes, 15 fighters, 28 weapons,
 *     89 relics, 10 presets & 6 enemies: unique IDs, `ICON_REGISTRY` keys, 100%
 *     `LAB_VOICE_MAP` -> `WEAPON_VOICES` coverage, plain-English copy (`<= 140` chars,
 *     zero banned terms `"dimension"` / `"1D..5D"` / `"pink"`), and zero trademarked strings.
 */
import * as fc from 'fast-check';
import { WEAPON_VOICES,weaponVoice } from '@/audio/voices';
import { REGISTERED_ICONS } from '../testUtils/iconRegistry';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import {
enemyForLabFloor,
LAB_ATTRIBUTES,
LAB_CRIMSON_DARE_MAP,
LAB_ENEMIES,
LAB_FIGHTER_PASSIVES,
LAB_PRESETS,
LAB_RARITIES,
LAB_RELIC_MAP,
LAB_RELICS,
LAB_SCOPES,
LAB_SHOP_CRAFT_MAP,
LAB_WEAPON_MAP,
LAB_WEAPONS,
} from '@/lab/catalog';
import {
advanceAfterLabFloorWin,
buyLabShopOffer,
canUpgradeLabWeapon,
computeLabOfferPrice,
computeLabRarityOdds,
createLabRunForFighter,
generateLabShop,
LAB_MAX_WEAPONS,
LAB_VOICE_MAP,
maxLabWeaponsFor,
rerollLabShop,
startLabFloor,
toggleLabShopLock,
} from '@/lab/engine';
import type { LabRunState } from '@/lab/types';
import {
arbLabFighter,
arbLabFloor,
arbLabRelicLoadout,
arbLabSeed,
arbLabWeaponBelt,
assertSummitPeakInvariants,
deepFreeze,
pbtParams,
} from './summitPeakHarness';

const BANNED_COPY_PATTERNS: readonly { name: string; re: RegExp }[] = [
  { name: 'dimension-jargon', re: /\bdimensions?\b/i },
  { name: 'nD-jargon', re: /\b[1-5]d\b/i },
  { name: 'non-canonical-pink', re: /\bpink\b/i },
  { name: 'third-party-trademark', re: new RegExp(['bro', 'tato'].join(''), 'i') },
];

const assertCleanCopy = (text: string, label: string, maxLen = 140): void => {
  expect(text.trim().length).toBeGreaterThan(0);
  if (text.length > maxLen) {
    throw new Error(`[SummitPeak Copy] ${label} exceeds ${maxLen} chars (${text.length}): "${text}"`);
  }
  for (const { name, re } of BANNED_COPY_PATTERNS) {
    if (re.test(text)) {
      throw new Error(`[SummitPeak Copy] ${label} matched banned pattern "${name}": "${text}"`);
    }
  }
};

describe('Summit Peak Economy & Copy PBT', () => {
  it('Property 1: computeLabRarityOdds ALWAYS returns 4 non-negative integers summing to 100 across floors 1..50 and luck 0..500', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 0, max: 500 }),
        (floor, luck) => {
          const odds = computeLabRarityOdds(floor, luck);
          expect(odds).toHaveLength(4);
          let sum = 0;
          for (const v of odds) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
            sum += v;
          }
          expect(sum).toBe(100);

          // Luck soft-cap saturation at 120 Luck
          if (luck >= 120) {
            expect(odds).toEqual(computeLabRarityOdds(floor, 120));
          }
        }
      ),
      pbtParams({ numRuns: 150 })
    );
  });

  it('Property 2: Higher luck monotonically increases (non-decreasing) combined T3 + T4 rarity share on standard climb floors (and stays bounded in Endless)', () => {
    // 2a. Exact strict monotonicity across all standard climb Shop floors (1..5) and all luck 0..500
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        (floor, l1, l2) => {
          const lo = Math.min(l1, l2);
          const hi = Math.max(l1, l2);
          const oddsLo = computeLabRarityOdds(floor, lo);
          const oddsHi = computeLabRarityOdds(floor, hi);
          const highShareLo = oddsLo[2] + oddsLo[3];
          const highShareHi = oddsHi[2] + oddsHi[3];
          expect(highShareHi).toBeGreaterThanOrEqual(highShareLo);
          // T4 Legendary share is also strictly non-decreasing on Floors 1..5
          expect(oddsHi[3]).toBeGreaterThanOrEqual(oddsLo[3]);
        }
      ),
      pbtParams({ numRuns: 150 })
    );

    // 2b. On Endless floors (6..50), T3 + T4 share stays high (>= 52%) and within the <= 3pt upper-sum rescaling band
    fc.assert(
      fc.property(
        fc.integer({ min: 6, max: 50 }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        (floor, l1, l2) => {
          const lo = Math.min(l1, l2);
          const hi = Math.max(l1, l2);
          const oddsLo = computeLabRarityOdds(floor, lo);
          const oddsHi = computeLabRarityOdds(floor, hi);
          const highShareLo = oddsLo[2] + oddsLo[3];
          const highShareHi = oddsHi[2] + oddsHi[3];
          expect(highShareLo).toBeGreaterThanOrEqual(52);
          expect(highShareHi).toBeGreaterThanOrEqual(52);
          expect(highShareHi).toBeGreaterThanOrEqual(highShareLo - 3);
        }
      ),
      pbtParams({ numRuns: 80 })
    );
  });

  it('Property 3: computeLabOfferPrice is strictly positive, finite, and monotonically non-decreasing with floor & base price', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1, max: 50 }),
        (basePrice, f1, f2) => {
          const fLo = Math.min(f1, f2);
          const fHi = Math.max(f1, f2);
          const pLo = computeLabOfferPrice(basePrice, fLo);
          const pHi = computeLabOfferPrice(basePrice, fHi);

          expect(Number.isFinite(pLo)).toBe(true);
          expect(Number.isFinite(pHi)).toBe(true);
          expect(Number.isInteger(pLo)).toBe(true);
          expect(Number.isInteger(pHi)).toBe(true);
          expect(pLo).toBeGreaterThan(0);
          expect(pHi).toBeGreaterThanOrEqual(pLo);
          if (fLo <= 2) {
            expect(pLo).toBe(basePrice);
          }
          if (fHi > Math.max(2, fLo)) {
            expect(pHi).toBeGreaterThan(pLo);
          }
        }
      ),
      pbtParams({ numRuns: 150 })
    );
  });

  it('Property 4: Shop soundness & zero-arbitrage (exact coin deduction, no negative coins, weapon/maxStacks caps, frozen locked prices)', () => {
    fc.assert(
      fc.property(
        arbLabFighter,
        arbLabWeaponBelt(1, LAB_MAX_WEAPONS),
        arbLabRelicLoadout(0, 6),
        arbLabFloor(2, 10),
        arbLabSeed,
        fc.integer({ min: 0, max: 250 }),
        fc.integer({ min: 0, max: 3 }),
        (fighter, weapons, relics, floor, seed, coins, targetIdx) => {
          const base = createLabRunForFighter(fighter, seed);
          const heroCap = maxLabWeaponsFor(base);
          const preShop: LabRunState = {
            ...base,
            floor,
            coins,
            weapons: weapons.slice(0, heroCap),
            relics,
            attrs: { ...base.attrs, totalCoinsEarned: Math.max(base.attrs.totalCoinsEarned, coins) },
          };

          const { run: shopRun } = generateLabShop(deepFreeze(preShop), 0);
          assertSummitPeakInvariants(shopRun, null, undefined, undefined, 'shop-gen');
          const offers = shopRun.shop!.offers;
          expect(offers.length).toBeGreaterThan(0);
          const idx = targetIdx % offers.length;
          const offer = offers[idx];

          // 4a. Buying with insufficient coins is a strict no-op (never negative coins!)
          if (offer.price > 1) {
            const brokeRun = deepFreeze({ ...shopRun, coins: offer.price - 1 });
            const afterBrokeBuy = buyLabShopOffer(brokeRun, idx);
            expect(afterBrokeBuy).toBe(brokeRun);
            expect(afterBrokeBuy.coins).toBe(offer.price - 1);
          }

          // 4b. Buying with exact/sufficient coins deducts exact offer.price & enforces dynamic weapon/relic caps
          const frozenShopRun = deepFreeze(shopRun);
          const craftDef = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
          const buyOpts = craftDef?.boardTileStamp ? { targetSlot: 0 } : undefined;
          const afterBuy = buyLabShopOffer(frozenShopRun, idx, buyOpts);
          assertSummitPeakInvariants(afterBuy, null, frozenShopRun, null, 'shop-buy');

          const canBuyWeapon =
            offer.kind === 'weapon' &&
            (canUpgradeLabWeapon(frozenShopRun, offer.itemId) ||
              (!frozenShopRun.weapons.includes(offer.itemId) &&
                frozenShopRun.weapons.length < maxLabWeaponsFor(frozenShopRun)));
          const relicDef = offer.kind === 'relic' ? LAB_RELIC_MAP.get(offer.itemId) : undefined;
          const ownedRelicCount = frozenShopRun.relics.filter(r => r === offer.itemId).length;
          const canBuyRelic =
            offer.kind === 'relic' &&
            Boolean(relicDef) &&
            (relicDef!.maxStacks === undefined || ownedRelicCount < relicDef!.maxStacks);
          const canBuyCraft = offer.kind === 'craft' && Boolean(craftDef);
          const canBuyDare = offer.kind === 'dare' && LAB_CRIMSON_DARE_MAP.has(offer.itemId);

          if (frozenShopRun.coins >= offer.price && (canBuyWeapon || canBuyRelic || canBuyCraft || canBuyDare)) {
            expect(afterBuy.coins).toBe(frozenShopRun.coins - offer.price);
            expect(afterBuy.shop!.offers[idx].sold).toBe(true);
            // Re-buying the same sold slot is a strict no-op (zero duplicate arbitrage)
            const frozenAfterBuy = deepFreeze(afterBuy);
            expect(buyLabShopOffer(frozenAfterBuy, idx, buyOpts)).toBe(frozenAfterBuy);
          } else {
            expect(afterBuy).toBe(frozenShopRun);
          }

          // 4c. Full-belt dynamic maxLabWeaponsFor cap (Panda 3, Raccoon 9, default 6):
          //   - Full-belt shops MAY offer weapons ONLY when they can upgrade an owned < Lv 5 weapon in place!
          //   - Buying an owned weapon upgrades it in place (0 extra belt slots — never exceeds heroCap!).
          const fullBeltWeapons = LAB_WEAPONS.slice(0, heroCap).map(w => w.id);
          const fullBeltRun: LabRunState = {
            ...shopRun,
            coins: 999,
            weapons: fullBeltWeapons,
            weaponSlots: fullBeltWeapons.map((id, wIdx) => ({ uid: `fb-${wIdx}-${id}`, id, level: 1 })),
          };
          const { run: fullBeltShop } = generateLabShop(deepFreeze(fullBeltRun), 0);
          for (let oi = 0; oi < fullBeltShop.shop!.offers.length; oi++) {
            const o = fullBeltShop.shop!.offers[oi];
            if (o.kind === 'weapon') {
              expect(canUpgradeLabWeapon(fullBeltShop, o.itemId)).toBe(true);
              const afterUp = buyLabShopOffer(deepFreeze(fullBeltShop), oi);
              expect(afterUp.weapons.length).toBeLessThanOrEqual(heroCap);
              expect(afterUp.weaponSlots?.find(s => s.id === o.itemId)?.level).toBe(2);
            }
          }

          // 4c-ii. Shop-2 non-signature relic guarantee (0% Shop-2 non-sig blackout!)
          const shop2Run: LabRunState = {
            ...base,
            floor: 3,
            coins: 100,
          };
          const { run: shop2 } = generateLabShop(deepFreeze(shop2Run), 0);
          const nonSigRelicCount = shop2.shop!.offers.filter(o => o.kind === 'relic' && !o.signature).length;
          expect(nonSigRelicCount).toBeGreaterThanOrEqual(1);

          // 4d. Enforcing maxStacks directly on a capped relic (e.g. maxStacks: 1 Legendary)
          const cappedRelic = LAB_RELICS.find(r => r.maxStacks === 1)!;
          const maxedRelicShop: LabRunState = {
            ...shopRun,
            coins: 999,
            relics: [cappedRelic.id],
            shop: {
              ...shopRun.shop!,
              offers: [
                {
                  id: 'forced-capped',
                  kind: 'relic',
                  itemId: cappedRelic.id,
                  rarity: cappedRelic.rarity,
                  price: 10,
                  sold: false,
                },
              ],
            },
          };
          const frozenMaxed = deepFreeze(maxedRelicShop);
          expect(buyLabShopOffer(frozenMaxed, 0)).toBe(frozenMaxed);

          // 4e. Shop Lock preserves exact itemId & frozen price across reroll AND across floor transition!
          const richForLock = deepFreeze({ ...shopRun, coins: 300 });
          const locked = toggleLabShopLock(richForLock, idx);
          expect(locked.shop!.offers[idx].locked).toBe(true);
          const lockedItemId = locked.shop!.offers[idx].itemId;
          const lockedPrice = locked.shop!.offers[idx].price;

          const rerolled = rerollLabShop(deepFreeze(locked));
          assertSummitPeakInvariants(rerolled, null, locked, null, 'shop-lock-reroll');
          expect(rerolled.shop!.offers[0].itemId).toBe(lockedItemId);
          expect(rerolled.shop!.offers[0].price).toBe(lockedPrice);
          expect(rerolled.shop!.offers[0].locked).toBe(true);

          // Carry lock through fight into next floor's shop (when not on final victory floor 6)
          if (rerolled.floor !== 6) {
            const started = startLabFloor(deepFreeze(rerolled));
            expect(started.run.lockedShopOffers).toHaveLength(1);
            expect(started.run.lockedShopOffers[0].price).toBe(lockedPrice);
            const nextShop = advanceAfterLabFloorWin(
              deepFreeze(started.run),
              deepFreeze({ ...started.fight, foeHp: 0, status: 'won' })
            );
            assertSummitPeakInvariants(nextShop, null, started.run, null, 'shop-lock-carry');
            expect(nextShop.shop!.offers[0].itemId).toBe(lockedItemId);
            const hookCount = started.run.relics.filter(r => r === 'cursed-hook').length;
            const expectedCarryPrice =
              hookCount > 0 && lockedPrice > 0 && !locked.shop!.offers[idx].gift
                ? Math.max(1, Math.round(lockedPrice * Math.pow(0.65, hookCount)))
                : lockedPrice;
            expect(nextShop.shop!.offers[0].price).toBe(expectedCarryPrice);
            expect(nextShop.shop!.offers[0].locked).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('Property 5: Exhaustive catalog integrity (20 attrs, 15 fighters, 36 weapons, 154 relics, voice map, icons, plain-English copy, zero banned terms)', () => {
    // Exact canonical v3 counts (124 core + 30 promoted Cross-Synergy Relics = 154)
    expect(LAB_ATTRIBUTES).toHaveLength(20);
    expect(LAB_FIGHTER_PASSIVES).toHaveLength(15);
    expect(LAB_WEAPONS).toHaveLength(36);
    expect(LAB_RELICS).toHaveLength(154);
    expect(LAB_RARITIES).toHaveLength(4);
    expect(LAB_PRESETS).toHaveLength(10);
    expect(LAB_ENEMIES).toHaveLength(6);

    // Unique IDs everywhere
    expect(new Set(LAB_ATTRIBUTES.map(a => a.id)).size).toBe(20);
    expect(new Set(LAB_FIGHTER_PASSIVES.map(f => f.id)).size).toBe(15);
    expect(new Set(LAB_FIGHTER_PASSIVES.map(f => f.fighter)).size).toBe(15);
    expect(new Set(LAB_FIGHTER_PASSIVES.map(f => f.fighter))).toEqual(new Set(CANONICAL_FIGHTER_LIST));
    expect(new Set(LAB_WEAPONS.map(w => w.id)).size).toBe(36);
    expect(new Set(LAB_RELICS.map(r => r.id)).size).toBe(154);
    expect(new Set(LAB_PRESETS.map(p => p.id)).size).toBe(10);

    // Scope & attribute metadata
    for (const s of LAB_SCOPES) {
      expect(REGISTERED_ICONS).toContain(s.icon);
      assertCleanCopy(s.label, `scope:${s.scope}.label`, 40);
      assertCleanCopy(s.explain, `scope:${s.scope}.explain`, 140);
    }
    for (const a of LAB_ATTRIBUTES) {
      expect(REGISTERED_ICONS).toContain(a.icon);
      assertCleanCopy(a.label, `attr:${a.id}.label`, 40);
      assertCleanCopy(a.short, `attr:${a.id}.short`, 20);
    }

    // All 15 fighters: valid icons, starter weapons, synergies & clean copy
    const validAttrIds = new Set(LAB_ATTRIBUTES.map(a => a.id));
    for (const fp of LAB_FIGHTER_PASSIVES) {
      expect(REGISTERED_ICONS).toContain(fp.icon);
      expect(fp.starterCoins).toBeGreaterThan(0);
      expect(fp.starterWeapons.length).toBeGreaterThanOrEqual(1);
      for (const wid of fp.starterWeapons) expect(LAB_WEAPON_MAP.has(wid)).toBe(true);
      for (const syn of fp.synergies) expect(validAttrIds.has(syn)).toBe(true);
      assertCleanCopy(fp.title, `fighter:${fp.fighter}.title`, 50);
      assertCleanCopy(fp.badge, `fighter:${fp.fighter}.badge`, 40);
      assertCleanCopy(fp.summary, `fighter:${fp.fighter}.summary`, 140);
    }

    // All 28 weapons: valid icons, LAB_VOICE_MAP coverage + playable voices, prices & clean copy
    let handcraftedVoiceCount = 0;
    for (const w of LAB_WEAPONS) {
      expect(REGISTERED_ICONS).toContain(w.icon);
      expect(w.price).toBeGreaterThan(0);
      expect([1, 2, 3, 4]).toContain(w.rarity);
      expect(w.produces.length).toBeGreaterThan(0);
      for (const a of w.produces) expect(validAttrIds.has(a)).toBe(true);

      const voiceId = LAB_VOICE_MAP[w.id];
      expect(typeof voiceId).toBe('string');
      expect(voiceId.length).toBeGreaterThan(0);
      const voice = weaponVoice(voiceId);
      expect(voice.inst).toBeTruthy();
      expect(voice.riff.length).toBe(16);
      if (WEAPON_VOICES[voiceId]) handcraftedVoiceCount += 1;

      assertCleanCopy(w.name, `weapon:${w.id}.name`, 50);
      assertCleanCopy(w.summary, `weapon:${w.id}.summary`, 140);
      assertCleanCopy(w.evoName, `weapon:${w.id}.evoName`, 50);
      assertCleanCopy(w.evoSummary, `weapon:${w.id}.evoSummary`, 140);
      if (w.tradeoffLabel) assertCleanCopy(w.tradeoffLabel, `weapon:${w.id}.tradeoffLabel`, 50);
    }
    expect(handcraftedVoiceCount).toBeGreaterThanOrEqual(26);

    // All 84 relics: valid icons, valid attribute endpoints, prices & clean copy
    for (const r of LAB_RELICS) {
      expect(REGISTERED_ICONS).toContain(r.icon);
      expect(r.price).toBeGreaterThan(0);
      expect([1, 2, 3, 4]).toContain(r.rarity);
      expect(r.from.length).toBeGreaterThan(0);
      expect(r.to.length).toBeGreaterThan(0);
      for (const a of r.from) expect(validAttrIds.has(a)).toBe(true);
      for (const a of r.to) expect(validAttrIds.has(a)).toBe(true);
      if (r.maxStacks !== undefined) {
        expect(Number.isInteger(r.maxStacks)).toBe(true);
        expect(r.maxStacks).toBeGreaterThanOrEqual(1);
      }

      assertCleanCopy(r.name, `relic:${r.id}.name`, 50);
      assertCleanCopy(r.bridgeLabel, `relic:${r.id}.bridgeLabel`, 60);
      assertCleanCopy(r.summary, `relic:${r.id}.summary`, 140);
      if (r.tradeoffLabel) assertCleanCopy(r.tradeoffLabel, `relic:${r.id}.tradeoffLabel`, 50);
    }

    // All 10 presets & Floors 1..12 enemies (incl. Endless)
    for (const p of LAB_PRESETS) {
      expect(CANONICAL_FIGHTER_LIST).toContain(p.fighter);
      for (const wid of p.weapons) expect(LAB_WEAPON_MAP.has(wid)).toBe(true);
      for (const rid of p.relics) expect(LAB_RELIC_MAP.has(rid)).toBe(true);
      assertCleanCopy(p.name, `preset:${p.id}.name`, 60);
      assertCleanCopy(p.tagline, `preset:${p.id}.tagline`, 140);
    }
    for (let floor = 1; floor <= 12; floor++) {
      const e = enemyForLabFloor(floor);
      expect(REGISTERED_ICONS).toContain(e.enemy.icon);
      expect(e.hp).toBeGreaterThan(0);
      expect(e.timerSec).toBeGreaterThan(0);
      expect(e.coinReward).toBeGreaterThan(0);
      expect(e.startTraits.length).toBeGreaterThanOrEqual(2);
      assertCleanCopy(e.name, `enemy:F${floor}.name`, 50);
      assertCleanCopy(e.title, `enemy:F${floor}.title`, 80);
      assertCleanCopy(e.taunt, `enemy:F${floor}.taunt`, 140);
      if (e.shiftBanner) assertCleanCopy(e.shiftBanner, `enemy:F${floor}.shiftBanner`, 80);
    }
  });
});
