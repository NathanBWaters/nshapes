/** What a card says: at most two good lines and one bad one, short, plain, with its own glossary words stored right on the card. */
import { LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS } from '@/lab/catalog';
import {
  LAB_CRAFT_BULLETS, LAB_DARE_BULLETS, LAB_EXTRA_WORDS, LAB_HERO_BULLETS, LAB_RELIC_BULLETS,
  LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_BULLETS, LAB_WEAPON_EVO_B_BULLETS, labBulletsText, labWeaponBullets,
} from '@/lab/itemBullets';
import { labWordInfo, labWordsIn } from '@/lab/LabBullets';
import type { LabBullets, LabWeaponLevel } from '@/lab/types';

const WRITTEN: Readonly<Record<string, Readonly<Record<string, LabBullets>>>> = {
  hero: LAB_HERO_BULLETS as Readonly<Record<string, LabBullets>>, weapon: LAB_WEAPON_BULLETS, 'evolution A': LAB_WEAPON_EVO_BULLETS, 'evolution B': LAB_WEAPON_EVO_B_BULLETS,
  item: LAB_RELIC_BULLETS, craft: LAB_CRAFT_BULLETS, dare: LAB_DARE_BULLETS,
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
    expect(ids(LAB_CRAFT_BULLETS)).toEqual(LAB_SHOP_CRAFTS.map(c => c.id).sort());
    expect(ids(LAB_DARE_BULLETS)).toEqual(LAB_CRIMSON_DARES.map(d => d.id).sort());
  });

  it('is the only place a rule is written: every other text is made from it', () => {
    for (const f of LAB_FIGHTER_PASSIVES) expect(f.summary).toBe(labBulletsText(LAB_HERO_BULLETS[f.fighter]!));
    for (const w of LAB_WEAPONS) expect(w.summary).toBe(labBulletsText(LAB_WEAPON_BULLETS[w.id]));
    for (const r of LAB_RELICS) expect(r.summary).toBe(labBulletsText(LAB_RELIC_BULLETS[r.id]));
  });

  it('scales every weapon cleanly across Lv 1..5 in Base, Evo A, and Evo B forms', () => {
    const levels: LabWeaponLevel[] = [1, 2, 3, 4, 5];
    const forms: Array<{ label: string; evolved: boolean; branch?: 'A' | 'B' }> = [
      { label: 'base', evolved: false },
      { label: 'evoA', evolved: true, branch: 'A' },
      { label: 'evoB', evolved: true, branch: 'B' },
    ];
    for (const w of LAB_WEAPONS) {
      for (const form of forms) {
        let prevText = '';
        for (const lv of levels) {
          const b = labWeaponBullets(w.id, form.evolved, form.branch, lv)!;
          expect(b).toBeDefined();
          expect(b.good.length).toBeGreaterThanOrEqual(1);
          expect(b.good.length).toBeLessThanOrEqual(2);
          for (const line of all(b)) {
            expect(line.text.length).toBeLessThanOrEqual(36);
            expect(/[,;:()→!¢]/.test(line.text)).toBe(false);
          }
          const txt = labBulletsText(b);
          expect(txt.split(/\s+/).length).toBeLessThanOrEqual(20);
          if (prevText) expect(txt).not.toBe(prevText);
          prevText = txt;
        }
      }
    }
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

  it('stores valid, non-duplicate glossary words directly on every card and resolves each to plain English', () => {
    for (const { owner, bullets } of entries) {
      const words = bullets.words ?? [];
      expect(new Set(words).size).toBe(words.length);
      for (const id of words) {
        const info = labWordInfo(id);
        expect(info).toBeDefined();
        expect(info.label.trim().length).toBeGreaterThan(0);
        expect(info.meaning.trim().length).toBeGreaterThan(0);
        expect(info.icon).toContain('/');
      }
      // Smoke sanity: owner string preserved on failure
      expect(owner.length).toBeGreaterThan(0);
    }
    expect(Object.keys(LAB_EXTRA_WORDS).length).toBeGreaterThanOrEqual(25);
  });

  it('reads card-stored glossary words in order, covering game-unique terms a new player would ask about', () => {
    expect(labWordsIn([LAB_RELIC_BULLETS['holo-fuse'], LAB_RELIC_BULLETS['razor-links']])).toEqual(['holo', 'blast', 'crit', 'links', 'laser']);
    expect(labWordsIn([LAB_RELIC_BULLETS['midas-debt']])).toEqual([]);
    // Previously missed lowercase / verb / roguelike-specific terms are now stored right on each card:
    expect(labWordsIn([LAB_WEAPON_BULLETS['blast-powder']])).toContain('blast');
    expect(labWordsIn([LAB_WEAPON_BULLETS['flint-spark']])).toContain('fire');
    expect(labWordsIn([LAB_WEAPON_BULLETS['oil-canister']])).toEqual(['oil', 'fire', 'laser']);
    expect(labWordsIn([LAB_WEAPON_BULLETS['proximity-mine']])).toEqual(['mine', 'blast', 'ricochet']);
    expect(labWordsIn([LAB_WEAPON_BULLETS['pinata']])).toEqual(['pinata']);
    expect(labWordsIn([LAB_WEAPON_BULLETS['golden-goose']])).toEqual(['growing', 'holo', 'gold']);
    expect(labWordsIn([LAB_RELIC_BULLETS['kintsugi-gold']])).toEqual(['glass', 'all_climb']);
    expect(labWordsIn([LAB_RELIC_BULLETS['smelt-hammer']])).toEqual(['blast', 'steel', 'deck']);
    expect(labWordsIn([LAB_RELIC_BULLETS['silver-bullet']])).toEqual(['elite_boss']);
    expect(labWordsIn([LAB_RELIC_BULLETS['harvest-scythe']])).toEqual(['growing']);
    expect(labWordsIn([LAB_RELIC_BULLETS['tardigrade-shell']])).toEqual(['shields', 'spike_trap', 'deck']);
    expect(labWordsIn([LAB_CRAFT_BULLETS['craft-sticky-7']])).toEqual(['deck', 'sticky']);
    expect(labWordsIn([LAB_CRAFT_BULLETS['craft-retrigger']])).toEqual(['deck', 'replay']);
    expect(labWordsIn([LAB_DARE_BULLETS['guillotine_crown']])).toEqual(['timed_trap', 'all_climb']);
  });
});
