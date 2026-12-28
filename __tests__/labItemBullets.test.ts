/** What a card says: at most two good lines and one bad one, short, plain, and the same words everywhere. */
import { LAB_ICONIC_CROSS_UNIONS, LAB_SELF_UNIONS } from '@/lab/unions';
import { LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS } from '@/lab/catalog';
import {
  LAB_CRAFT_BULLETS, LAB_DARE_BULLETS, LAB_HERO_BULLETS, LAB_RELIC_BULLETS, LAB_SELF_UNION_BULLETS, LAB_UNION_BULLETS,
  LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_BULLETS, LAB_WEAPON_EVO_B_BULLETS, labBulletsText,
} from '@/lab/itemBullets';
import { labWordsIn } from '@/lab/LabBullets';
import type { LabBullets } from '@/lab/types';

const WRITTEN: Readonly<Record<string, Readonly<Record<string, LabBullets>>>> = {
  hero: LAB_HERO_BULLETS as Readonly<Record<string, LabBullets>>, weapon: LAB_WEAPON_BULLETS, 'evolution A': LAB_WEAPON_EVO_BULLETS, 'evolution B': LAB_WEAPON_EVO_B_BULLETS,
  item: LAB_RELIC_BULLETS, union: LAB_UNION_BULLETS, craft: LAB_CRAFT_BULLETS, dare: LAB_DARE_BULLETS, fused: { any: LAB_SELF_UNION_BULLETS },
};
const entries = Object.entries(WRITTEN).flatMap(([kind, cards]) => Object.entries(cards).map(([id, bullets]) => ({ owner: `${kind} ${id}`, bullets })));
const all = (b: LabBullets) => [...b.good, ...(b.bad ? [b.bad] : [])];
const failing = (wrong: (b: LabBullets) => boolean) => entries.filter(e => wrong(e.bullets)).map(e => `${e.owner}: ${labBulletsText(e.bullets)}`);

describe('Summit Peak item bullets', () => {
  it('covers every card of the game, and nothing else', () => {
    const ids = (cards: object) => Object.keys(cards).sort();
    const weapons = LAB_WEAPONS.map(w => w.id).sort();
    expect(ids(LAB_HERO_BULLETS)).toEqual(LAB_FIGHTER_PASSIVES.map(f => f.fighter).sort());
    for (const cards of [LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_BULLETS, LAB_WEAPON_EVO_B_BULLETS]) expect(ids(cards)).toEqual(weapons);
    expect(ids(LAB_RELIC_BULLETS)).toEqual(LAB_RELICS.map(r => r.id).sort());
    expect(ids(LAB_UNION_BULLETS)).toEqual(LAB_ICONIC_CROSS_UNIONS.map(u => u.id).sort());
    expect(ids(LAB_CRAFT_BULLETS)).toEqual(LAB_SHOP_CRAFTS.map(c => c.id).sort());
    expect(ids(LAB_DARE_BULLETS)).toEqual(LAB_CRIMSON_DARES.map(d => d.id).sort());
  });

  it('is the only place a rule is written: every other text is made from it', () => {
    for (const f of LAB_FIGHTER_PASSIVES) expect(f.summary).toBe(labBulletsText(LAB_HERO_BULLETS[f.fighter]!));
    for (const w of LAB_WEAPONS) expect(w.summary).toBe(labBulletsText(LAB_WEAPON_BULLETS[w.id]));
    for (const r of LAB_RELICS) expect(r.summary).toBe(labBulletsText(LAB_RELIC_BULLETS[r.id]));
    for (const u of LAB_SELF_UNIONS) expect(u.bullets?.good).toEqual(LAB_SELF_UNION_BULLETS.good);
  });

  it('never says more than two good things, and never more than 20 words', () => {
    expect(failing(b => b.good.length < 1 || b.good.length > 2)).toEqual([]);
    expect(failing(b => labBulletsText(b).split(/\s+/).length > 20)).toEqual([]);
  });

  it('keeps each line to one short plain fact', () => {
    expect(failing(b => all(b).some(x => x.text.length > 36 || /[,;:()→!¢]/.test(x.text) || (x.text.match(/\band\b/g) ?? []).length > 1))).toEqual([]);
    expect(failing(b => (b.when?.length ?? 0) > 34)).toEqual([]);
  });

  it('uses the words players know', () => {
    const banned = /\b(proc|procs|DMG|KO|trio|trios|ricochet|overshield|reroll|relic|slot power|spot power|card power|bolt charge|max hearts?|chain damage|match damage|pts|snaps?|weaves?|stamps?|fresh|ripe|refills?|safe set|clean set)\b/i;
    expect(failing(b => banned.test(labBulletsText(b)))).toEqual([]);
  });

  it('shows every bad thing as bad', () => {
    expect(failing(b => b.good.some(g => g.text.startsWith('−')))).toEqual([]);
  });

  it('finds the words worth explaining on a set of cards', () => {
    expect(labWordsIn([LAB_RELIC_BULLETS['holo-fuse'], LAB_RELIC_BULLETS['razor-links']])).toEqual(expect.arrayContaining(['holo', 'blast', 'links', 'crit']));
    expect(labWordsIn([LAB_RELIC_BULLETS['midas-debt']])).toEqual([]);
  });
});
