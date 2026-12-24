/** Living items, coats, eye colours and Summit Peak souvenirs: everything named exists, is saved, and is given once. */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent,render } from '@testing-library/react-native';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { IRISES,coatOf,coatsFor } from '@/heroes/coats';
import { HERO_KITS } from '@/heroes/heroKits.generated';
import { ITEM_ART } from '@/heroes/itemArt.generated';
import { LIVING,type LivingItemId } from '@/heroes/living';
import { dyeOf,pieceOf,wornOf,type WornItemId } from '@/heroes/wardrobe';
import { WARDROBE_ART } from '@/heroes/wardrobeArt.generated';
import { LabSouvenirs } from '@/lab/LabSouvenirs';
import { labLook } from '@/lab/looks';
import { bringHomeSouvenir,souvenirDue } from '@/lab/souvenirs';
import type { LabRunState } from '@/lab/types';
import { CHARACTERS,COSMETICS,COSMETICS_BY_ID,LIVING_ITEMS,SkeletalRigRenderer } from '@/rig';
import { normalizeLoadout } from '@/rig/loadout';
import { WardrobeStorage,areLoadoutsEqual,hasCustomWardrobeStyle } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';

const climb = (runId: string, phase: LabRunState['phase'], floor: number, seed = 7, difficulty: LabRunState['difficulty'] = 'standard') => ({ runId, phase, floor, seed, fighter: 'Panda' as const, difficulty });

beforeEach(() => { storage.set('lab_souvenirs', ''); WardrobeStorage.resetAll(); });

describe('living items', () => {
  it('every one is in the store, sits in the slot it was painted for, and has a picture for every layer', () => {
    expect(LIVING_ITEMS.map((i) => i.id).sort()).toEqual(Object.keys(LIVING).sort());
    for (const item of LIVING_ITEMS) {
      const def = LIVING[item.id as LivingItemId];
      expect([item.id, def.slot, wornOf(item) === def, COSMETICS.includes(item)]).toEqual([item.id, item.slot, true, true]);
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

describe('the painted wardrobe', () => {
  const PAINTED = COSMETICS.filter((i) => !i.living), DIR = path.join(__dirname, '../assets/heroes/wardrobe');

  it('every item is painted, every layer has a picture (and a paper edge unless it is tiny), and no painting is left over', () => {
    expect(PAINTED.map((i) => i.id).sort()).toEqual(Object.keys(WARDROBE_ART).sort());
    for (const item of PAINTED) {
      const def = wornOf(item)!;
      expect([item.id, def.slot, def.layers.length > 0]).toEqual([item.id, item.slot, true]);
      for (const l of [...def.layers, ...(def.thumb ?? [])]) {
        const { src, rim, w, h } = pieceOf(item.id as WornItemId, l.art);
        expect([item.id, l.art, Boolean(src && (rim || w < 7)), [w, h, ...l.at].every(Number.isFinite)]).toEqual([item.id, l.art, true, true]);
      }
    }
  });

  it('every colour on the shelf has its own picture, and looks different from the first', () => {
    for (const item of PAINTED) {
      const pieces = Object.entries(WARDROBE_ART[item.id as keyof typeof WARDROBE_ART] as Record<string, { dyed: readonly unknown[] }>), swatches = item.swatches!;
      expect([item.id, dyeOf(item), dyeOf(item, item.defaultColors), swatches.map((s) => dyeOf(item, s.colors))]).toEqual([item.id, 0, 0, swatches.map((_, i) => i)]);
      for (const [p, { dyed }] of pieces) expect([item.id, p, dyed.length]).toEqual([item.id, p, swatches.length - 1]);
      const file = (p: string, i: number) => fs.readFileSync(path.join(DIR, `${item.id}-${p}${i ? `-${i}` : ''}.webp`));
      for (let i = 1; i < swatches.length; i++) expect([item.id, i, pieces.some(([p]) => !file(p, i).equals(file(p, 0)))]).toEqual([item.id, i, true]);
    }
  });

  it('is worn and shown in every colour without a stray number', () => {
    PAINTED.forEach((item, n) => item.swatches!.forEach(({ colors }, i) => {
      const v = render(<><SkeletalRigRenderer character={CHARACTERS[(n + i) % CHARACTERS.length]} equipped={{ [item.slot]: item }} colorOverrides={{ [item.slot]: colors }} size={90} animate={false} /><CosmeticThumb item={item} colors={colors} /></>);
      expect(JSON.stringify(v.toJSON())).not.toMatch(/NaN|Infinity/);
      v.unmount();
    }));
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
  it('a fall on floor 3 or higher earns one, a win pays in looks instead, and retrying the same climb never pays twice', () => {
    expect([souvenirDue(climb('a', 'defeat', 2)), souvenirDue(climb('a', 'defeat', 3)), souvenirDue(climb('a', 'victory', 10)), souvenirDue(climb('a', 'fight', 9))]).toEqual([false, true, false, false]);
    expect(bringHomeSouvenir(climb('a', 'defeat', 2))).toBeNull();
    const first = bringHomeSouvenir(climb('a', 'defeat', 5))!;
    expect(WardrobeStorage.getUnlockedAssets().has(first)).toBe(true);
    expect([bringHomeSouvenir(climb('a', 'defeat', 6)), bringHomeSouvenir(climb('a', 'victory', 10))]).toEqual([null, null]);
  });

  it('brings only pieces of the hero’s own looks, up to the difficulty climbed, and never the star of one', () => {
    const fall = (n: number, d: LabRunState['difficulty']) => Array.from({ length: n }, (_, i) => bringHomeSouvenir(climb(`${d}${i}`, 'defeat', 4, i * 911, d))).filter(Boolean);
    const wearable = (d: 'standard' | 'challenging' | 'big_brain') => labLook('Panda', d)!.pieces.slice(1).filter(k => k.startsWith('cosmetic:'));
    expect(fall(12, 'standard').sort()).toEqual([...wearable('standard')].sort());
    expect(fall(12, 'big_brain').sort()).toEqual([...wearable('challenging'), ...wearable('big_brain')].sort());
    for (const d of ['standard', 'challenging', 'big_brain'] as const) expect(WardrobeStorage.isAssetUnlocked(labLook('Panda', d)!.pieces[0])).toBe(false);
  });

  it('the end screen shows it, and one tap puts it on the hero who climbed', () => {
    const run = climb('b', 'defeat', 5) as unknown as LabRunState;
    const before = WardrobeStorage.getUnlockedAssets();
    const v = render(<WardrobeProvider><LabSouvenirs run={run} /></WardrobeProvider>);
    const [key] = [...WardrobeStorage.getUnlockedAssets()].filter((k) => !before.has(k)), item = COSMETICS_BY_ID[key.split(':')[1]];
    expect(StyleSheet.flatten(v.getByTestId(`lab-souvenir-${item.id}`).props.style).flexDirection).toBe('row');
    fireEvent.press(v.getByTestId(`lab-souvenir-wear-${item.id}`));
    expect(WardrobeStorage.get('panda')[item.slot]).toBe(item.id);
    fireEvent.press(v.getByTestId(`lab-souvenir-wear-${item.id}`));
    expect(WardrobeStorage.get('panda')[item.slot] ?? null).toBeNull();
  });
});
