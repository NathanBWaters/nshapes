/** What a card says: at most two good bullets and one bad, short, plain, and with the same numbers as the full rule. */
import { LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_WEAPONS } from '@/lab/catalog';
import { LAB_HERO_BULLETS, LAB_RELIC_BULLETS, LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_BULLETS, labBulletsText } from '@/lab/itemBullets';
import { labWordsIn } from '@/lab/LabBullets';
import type { LabBullets } from '@/lab/types';

interface Entry { owner: string; bullets: LabBullets; rule: string; price?: string }
const entries: Entry[] = [
  ...LAB_FIGHTER_PASSIVES.map(f => ({ owner: f.fighter, bullets: LAB_HERO_BULLETS[f.fighter]!, rule: f.summary, price: f.isTradeoff ? 'yes' : undefined })),
  ...LAB_WEAPONS.map(w => ({ owner: w.id, bullets: LAB_WEAPON_BULLETS[w.id], rule: w.summary, price: w.tradeoffLabel })),
  ...LAB_WEAPONS.map(w => ({ owner: `${w.id} evolved`, bullets: LAB_WEAPON_EVO_BULLETS[w.id], rule: w.evoSummary })),
  ...LAB_RELICS.map(r => ({ owner: r.id, bullets: LAB_RELIC_BULLETS[r.id], rule: r.summary, price: r.tradeoffLabel })),
];
const all = (b: LabBullets) => [...b.good, ...(b.bad ? [b.bad] : [])];

/** Numbers a card has and the full rule words differently ("double", "both") or leaves out. The engine has them all. */
const NUMBER_ELSEWHERE: Readonly<Record<string, readonly string[]>> = {
  'Plump Pig': ['2'],
  'world-brush': ['1'],
  'paint-roller evolved': ['2'],
  'war-drum evolved': ['5.5'],
  'chaos-shard evolved': ['1'],
  'card-lasso evolved': ['3'],
  'golden-goose evolved': ['1'],
  'trash-compactor evolved': ['3'],
  'echo-stone evolved': ['10'],
  'phoenix-feather': ['35'],
  'chalk-stencil': ['6'],
};
/** `+3 Cards` is not a price: more cards to pick from is what Field Stone is for. */
const NOT_A_PRICE = new Set(['field-stone']);

describe('Summit Peak item bullets', () => {
  it('covers every hero, weapon, evolution and item, and nothing else', () => {
    expect(entries.filter(e => !e.bullets).map(e => e.owner)).toEqual([]);
    expect(Object.keys(LAB_RELIC_BULLETS).sort()).toEqual(LAB_RELICS.map(r => r.id).sort());
    expect(Object.keys(LAB_WEAPON_BULLETS).sort()).toEqual(LAB_WEAPONS.map(w => w.id).sort());
    expect(Object.keys(LAB_WEAPON_EVO_BULLETS).sort()).toEqual(LAB_WEAPONS.map(w => w.id).sort());
  });

  it('never says more than two good things and one bad thing', () => {
    expect(entries.filter(e => e.bullets.good.length < 1 || e.bullets.good.length > 2).map(e => e.owner)).toEqual([]);
  });

  it('keeps each bullet to one short plain fact', () => {
    const wrong = entries.flatMap(e => all(e.bullets).filter(b => b.text.length > 36 || /[,;:()→!¢]/.test(b.text) || (b.text.match(/\band\b/g) ?? []).length > 1).map(b => `${e.owner}: ${b.text}`));
    expect(wrong).toEqual([]);
    expect(entries.filter(e => (e.bullets.when?.length ?? 0) > 34).map(e => e.owner)).toEqual([]);
  });

  it('uses the words players know', () => {
    const banned = /\b(proc|procs|DMG|KO|trio|trios|ricochet|overshield|reroll|relic|slot power|chain damage|match damage|pts)\b/i;
    expect(entries.filter(e => banned.test(labBulletsText(e.bullets))).map(e => e.owner)).toEqual([]);
  });

  it('never hides what an item costs, and shows every bad thing as bad', () => {
    expect(entries.filter(e => e.price && !e.bullets.bad && !NOT_A_PRICE.has(e.owner)).map(e => e.owner)).toEqual([]);
    expect(entries.flatMap(e => e.bullets.good.filter(b => b.text.startsWith('−')).map(b => `${e.owner}: ${b.text}`))).toEqual([]);
  });

  it('has the same numbers as the full rule', () => {
    const wrong = entries.flatMap(e => {
      const rule = new Set(e.rule.match(/\d+(?:\.\d+)?/g)?.map(Number).map(String) ?? []);
      const said = [...all(e.bullets).map(b => b.text), e.bullets.when ?? ''].join(' ').match(/\d+(?:\.\d+)?/g) ?? [];
      const ok = NUMBER_ELSEWHERE[e.owner] ?? [];
      return said.filter(n => !rule.has(String(Number(n))) && !ok.includes(n)).map(n => `${e.owner}: ${n} | ${labBulletsText(e.bullets)} | ${e.rule}`);
    });
    expect(wrong).toEqual([]);
  });

  it('finds the words worth explaining on a set of cards', () => {
    expect(labWordsIn([LAB_RELIC_BULLETS['holo-fuse'], LAB_RELIC_BULLETS['razor-links']])).toEqual(expect.arrayContaining(['blast', 'fire', 'links', 'crit', 'laser']));
    expect(labWordsIn([LAB_RELIC_BULLETS['midas-debt']])).toEqual([]);
  });
});
