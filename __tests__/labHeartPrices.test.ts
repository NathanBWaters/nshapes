import {
  buyLabShopOffer,
  canRollLabShop,
  createLabRunForFighter,
  generateLabShop,
  rerollLabShop,
} from '@/lab/engine';
import { LAB_RELICS, LAB_RELIC_MAP } from '@/lab/catalog';
import { labItemInfo } from '@/lab/LabItemCard';
import { canPayHearts, heartPrice, LAB_HEART_PRICES } from '@/lab/prices';
import type { LabRunState, LabShopOffer } from '@/lab/types';

const inShop = (over: Partial<LabRunState> = {}, offers: Partial<LabShopOffer>[] = [], hero: LabRunState['fighter'] = 'Corgi'): LabRunState => {
  const base: LabRunState = { ...createLabRunForFighter(hero, 71), coins: 500, floor: 4, phase: 'shop', ...over };
  const run = generateLabShop(base, 0).run;
  return {
    ...run,
    ...over,
    shop: {
      ...run.shop!,
      offers: offers.map((o, i) => ({ id: `o${i}`, kind: 'relic', itemId: 'lucky-clover', rarity: 1, price: 20, sold: false, ...o }) as LabShopOffer),
    },
  };
};

const costly = Object.keys(LAB_HEART_PRICES).map(ref => ref.replace('relic:', ''));

describe('A heart is a price', () => {
  it('is what the card says, for every card that says it', () => {
    for (const relic of LAB_RELICS) {
      const said = /^−(\d+) hearts?(?: all climb)?$/.exec(labItemInfo('relic', relic.id)?.bullets.bad?.text ?? '');
      expect([relic.id, heartPrice('relic', relic.id)]).toEqual([relic.id, said ? Number(said[1]) : 0]);
    }
    expect(costly.every(id => LAB_RELIC_MAP.has(id))).toBe(true);
  });

  it.each(costly)('%s takes its hearts, and cannot be bought with the last one', id => {
    const price = heartPrice('relic', id);
    const poor = inShop({ hearts: price, maxHearts: 8 }, [{ itemId: id }]);
    expect(buyLabShopOffer(poor, 0)).toBe(poor);
    const paid = buyLabShopOffer(inShop({ hearts: price + 1, maxHearts: 8 }, [{ itemId: id }]), 0);
    expect(paid.relics).toContain(id);
    expect([paid.hearts, paid.maxHearts]).toEqual([1, 8 - price]);
  });

  it('is never asked of somebody who cannot pay it: the Shop does not show the card', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) {
      for (const hearts of [1, 2, 4, 8]) {
        // Build with Crit, Blast, and Orchard so heart-priced relics are eligible when hearts allow.
        const base = {
          ...createLabRunForFighter('Corgi', seed),
          weapons: ['keen-dagger', 'blast-powder', 'greedy-chest'],
          weaponSlots: undefined,
          hearts,
          maxHearts: 8,
          floor: 2 + (seed % 4),
          coins: 200,
          phase: 'shop' as const,
        };
        const { shop } = generateLabShop(base, 0);
        for (const o of shop.offers) {
          expect([seed, hearts, o.itemId, canPayHearts(base, o.kind, o.itemId)]).toEqual([seed, hearts, o.itemId, true]);
          if (heartPrice(o.kind, o.itemId) > 0) seen.add(o.itemId);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(4);
  });

  it('is paid on top when Orange Tabby pays with a heart', () => {
    const offer = { itemId: 'glass-lance', price: 30, bloodShopEligible: true };
    const two = inShop({ hearts: 2, maxHearts: 9 }, [offer], 'Orange Tabby');
    expect(buyLabShopOffer(two, 0, { payWithHeart: true })).toBe(two);
    const three = buyLabShopOffer(inShop({ hearts: 3, maxHearts: 9 }, [offer], 'Orange Tabby'), 0, { payWithHeart: true });
    expect([three.hearts, three.maxHearts, three.coins]).toEqual([1, 7, 500]);
    const one = inShop({ hearts: 1, maxHearts: 9 }, [{ kind: 'weapon', itemId: 'magnet', price: 30, bloodShopEligible: true }], 'Orange Tabby');
    expect(buyLabShopOffer(one, 0, { payWithHeart: true })).toBe(one);
  });

  it('charges hearts only once when Duplicator Mirror doubles a heart-priced relic', () => {
    const run = inShop({ hearts: 2, maxHearts: 8 }, [{ itemId: 'loaded-dice' }]);
    const bought = buyLabShopOffer({ ...run, attrs: { ...run.attrs, nextRelicDuplicate: 1 } }, 0);
    expect(bought.relics.filter(r => r === 'loaded-dice')).toHaveLength(2);
    expect([bought.hearts, bought.maxHearts, bought.attrs.nextRelicDuplicate]).toEqual([1, 7, 0]);
  });

  it('is what a Roll costs with Bone Dice: no heart to spare, no Roll, free ones too', () => {
    const own = { relics: ['bone-dice'], maxHearts: 8 };
    for (const freeRerollsLeft of [0, 1]) {
      const at = (hearts: number) => { const r = inShop({ ...own, hearts }, [{}]); return { ...r, shop: { ...r.shop!, freeRerollsLeft } }; };
      expect(canRollLabShop(at(1))).toBe(false);
      const last = at(1);
      expect(rerollLabShop(last)).toBe(last);
      const rolled = rerollLabShop(at(2));
      expect(rolled.hearts).toBe(1);
      expect(rolled.attrs.bonusMatchDmgPct).toBe((at(2).attrs.bonusMatchDmgPct ?? 0) + 10);
    }
    expect(canRollLabShop(inShop({ hearts: 1, maxHearts: 8 }, [{}]))).toBe(true);
  });
});
