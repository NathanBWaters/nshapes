/** Living items, coats, eye colours and Summit Peak souvenirs: everything named exists, is saved, and is given once. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { IRISES, coatOf, coatsFor } from '@/heroes/coats';
import { HERO_KITS } from '@/heroes/heroKits.generated';
import { ITEM_ART } from '@/heroes/itemArt.generated';
import { LIVING, livingOf, type LivingItemId } from '@/heroes/living';
import { LabSouvenirs } from '@/lab/LabSouvenirs';
import { bringHomeSouvenirs, souvenirsDue } from '@/lab/souvenirs';
import type { LabRunState } from '@/lab/types';
import { CHARACTERS, COSMETICS, COSMETICS_BY_ID, LIVING_ITEMS, SkeletalRigRenderer } from '@/rig';
import { PEAK_SOUVENIRS, STARTER_WARDROBE_ASSET_SET, cosmeticAssetKey, getWardrobeUnlockSource } from '@/rig/cosmeticUnlocks';
import { normalizeLoadout } from '@/rig/loadout';
import { WardrobeStorage, areLoadoutsEqual, hasCustomWardrobeStyle } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';

const climb = (runId: string, phase: LabRunState['phase'], floor: number, seed = 7) => ({ runId, phase, floor, seed });

beforeEach(() => { storage.set('lab_souvenirs', ''); WardrobeStorage.resetAll(); });

describe('living items', () => {
  it('every one is in the store, sits in the slot it was painted for, and has a picture for every layer', () => {
    expect(LIVING_ITEMS.map((i) => i.id).sort()).toEqual(Object.keys(LIVING).sort());
    for (const item of LIVING_ITEMS) {
      const def = LIVING[item.id as LivingItemId];
      expect([item.id, def.slot, livingOf(item) !== null, COSMETICS.includes(item)]).toEqual([item.id, item.slot, true, true]);
      for (const l of def.layers) expect([item.id, l.art, l.art in ITEM_ART[item.id as LivingItemId]]).toEqual([item.id, l.art, true]);
    }
  });

  it('every hero can wear every one', () => {
    for (const c of CHARACTERS) for (const item of LIVING_ITEMS) {
      const v = render(<SkeletalRigRenderer character={c} equipped={{ [item.slot]: item }} size={90} animate={false} />);
      expect(JSON.stringify(v.toJSON())).not.toMatch(/NaN|Infinity/);
      v.unmount();
    }
  });
});

describe('coats and eye colours', () => {
  it('every hero has three coats, each with a picture for every painted piece', () => {
    for (const c of CHARACTERS) {
      const coats = coatsFor(c.id), pieces = Object.keys(HERO_KITS[c.id]).filter((k) => (HERO_KITS[c.id] as never as Record<string, { src?: unknown } | undefined>)[k]?.src);
      expect(coats).toHaveLength(3);
      for (const coat of coats) expect([c.id, coat.id, Object.keys(coat.art).sort()]).toEqual([c.id, coat.id, pieces.sort()]);
    }
  });

  it('are saved per hero, survive a reload, and go back to natural without a trace', () => {
    WardrobeStorage.setLook('sly_fox', { coat: 'arctic', iris: 'violet' });
    WardrobeStorage.setLook('sly_fox', { iris: IRISES[0].id });
    const worn = WardrobeStorage.get('sly_fox');
    expect([worn.coat, worn.iris, WardrobeStorage.get('panda').coat, hasCustomWardrobeStyle(worn)]).toEqual(['arctic', IRISES[0].id, undefined, true]);
    expect(normalizeLoadout(JSON.parse(JSON.stringify(worn)))).toEqual(worn);
    expect(areLoadoutsEqual(worn, { ...worn, coat: 'silver' })).toBe(false);
    WardrobeStorage.setLook('sly_fox', { coat: null, iris: null });
    expect(WardrobeStorage.get('sly_fox')).toEqual(normalizeLoadout(null));
  });

  it('a coat nobody painted falls back to the natural one', () => {
    expect([coatOf('orange_tabby', 'plaid'), coatOf('orange_tabby', undefined), coatOf('orange_tabby', 'smoke')?.name]).toEqual([null, null, 'Smoke']);
  });
});

describe('Summit Peak souvenirs', () => {
  it('everything living is either yours from the start or brought home from the Peak', () => {
    for (const i of LIVING_ITEMS) {
      const key = cosmeticAssetKey(i.id);
      expect([i.id, getWardrobeUnlockSource(key).kind]).toEqual([i.id, STARTER_WARDROBE_ASSET_SET.has(key) ? 'starter' : 'peak_souvenir']);
    }
  });

  it('floor 3 earns one, the top earns two, and retrying the same climb never pays twice', () => {
    expect([souvenirsDue(climb('a', 'defeat', 2)), souvenirsDue(climb('a', 'defeat', 3)), souvenirsDue(climb('a', 'victory', 10)), souvenirsDue(climb('a', 'fight', 9))]).toEqual([0, 1, 2, 0]);
    expect(bringHomeSouvenirs(climb('a', 'defeat', 2))).toHaveLength(0);
    const first = bringHomeSouvenirs(climb('a', 'defeat', 5));
    expect(first).toHaveLength(1);
    expect(bringHomeSouvenirs(climb('a', 'defeat', 6))).toHaveLength(0);
    const top = bringHomeSouvenirs(climb('a', 'victory', 10));
    expect(top).toHaveLength(1);
    expect(top[0]).not.toBe(first[0]);
    expect(WardrobeStorage.getUnlockedAssets().has(first[0])).toBe(true);
  });

  it('the whole litter comes home in the end, with no repeats, and then the shelf is quietly empty', () => {
    const got: string[] = [];
    for (let i = 0; i < 40; i++) got.push(...bringHomeSouvenirs(climb(`r${i}`, 'defeat', 4, i * 911)));
    expect([got.length, new Set(got).size]).toEqual([PEAK_SOUVENIRS.length, PEAK_SOUVENIRS.length]);
  });

  it('the end screen shows it, and one tap puts it on the hero who climbed', () => {
    const run = { ...climb('b', 'defeat', 5), fighter: 'Panda' } as unknown as LabRunState;
    const v = render(<WardrobeProvider><LabSouvenirs run={run} /></WardrobeProvider>);
    const [key] = [...WardrobeStorage.getUnlockedAssets()].filter((k) => PEAK_SOUVENIRS.includes(k)), item = COSMETICS_BY_ID[key.split(':')[1]];
    expect(StyleSheet.flatten(v.getByTestId(`lab-souvenir-${item.id}`).props.style).flexDirection).toBe('row');
    fireEvent.press(v.getByTestId(`lab-souvenir-wear-${item.id}`));
    expect(WardrobeStorage.get('panda')[item.slot]).toBe(item.id);
    fireEvent.press(v.getByTestId(`lab-souvenir-wear-${item.id}`));
    expect(WardrobeStorage.get('panda')[item.slot] ?? null).toBeNull();
  });
});
