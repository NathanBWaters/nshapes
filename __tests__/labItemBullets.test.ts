/** What a card says: at most two good lines and one bad one, short, plain, with its own glossary words stored right on the card. */
import { LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_RELIC_MAP, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS } from '@/lab/catalog';
import { formatAutoBuyNote } from '@/lab/autoBuyNotes';
import { createLabRunForFighter, LAB_MAX_ACTIVE_LINKS, LAB_MAX_SHIELDS, LAB_SHOP_SIZE } from '@/lab/engine';
import {
  isLabLaneCard, LAB_CRAFT_BULLETS, LAB_DARE_BULLETS, LAB_EXTRA_WORDS, LAB_HERO_BULLETS, LAB_LANE_CARDS, LAB_RELIC_BULLETS,
  LAB_SET_WORDS, LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_BULLETS, LAB_WEAPON_EVO_B_BULLETS, LAB_WORD_MEANINGS, labBulletsText, labWeaponBullets,
} from '@/lab/itemBullets';
import { itemHow } from '@/lab/itemHow';
import { labWordInfo, labWordsIn } from '@/lab/LabBullets';
import { buildWeaponLevelTrack, WEAPON_UPGRADES } from '@/lab/weaponUpgrades';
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
    const forms: { label: string; evolved: boolean; branch?: 'A' | 'B' }[] = [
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
    const banned = /\b(procs?|DMG|KO|trio|trios|ricochet|overshield|reroll|relic|slot power|spot power|card power|bolt charge|max hearts?|chain damage|match damage|pts|snaps?|weaves?|stamps?|fresh|ripe|refills?|safe set|clean set)\b/i;
    const rawShorthand = /\bCLIMB!|\b(?:Turned off|Eased)\s+(?:number|shape|color|shading)\b/;
    expect(failing(b => banned.test(labBulletsText(b)) || rawShorthand.test(labBulletsText(b)))).toEqual([]);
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

  it('never uses "Set" or "Sets" anywhere in card bullets, pattern labels, Lv 1..5 upgrades, or glossary text', () => {
    const setRe = /\bsets?\b/i;
    expect(failing(b => setRe.test(labBulletsText(b)))).toEqual([]);
    for (const w of LAB_WEAPONS) {
      for (const lv of [1, 2, 3, 4, 5] as const) {
        for (const [evolved, branch] of [[false, undefined], [true, 'A'], [true, 'B']] as const) {
          const txt = labBulletsText(labWeaponBullets(w.id, evolved, branch, lv)!);
          expect([`${w.id}:${branch ?? 'base'}:L${lv}`, txt.match(setRe)?.[0]]).toEqual([`${w.id}:${branch ?? 'base'}:L${lv}`, undefined]);
        }
      }
    }
    for (const [k, v] of Object.entries(LAB_SET_WORDS)) expect([k, v.match(setRe)?.[0]]).toEqual([k, undefined]);
    for (const [k, v] of Object.entries(LAB_WORD_MEANINGS)) expect([k, v.match(setRe)?.[0]]).toEqual([k, undefined]);
    for (const [k, v] of Object.entries(LAB_EXTRA_WORDS)) {
      expect([k, v.label.match(setRe)?.[0]]).toEqual([k, undefined]);
      expect([k, v.meaning.match(setRe)?.[0]]).toEqual([k, undefined]);
    }
  });

  it('keeps shared glossary entries truthful to the live engine', () => {
    expect(LAB_EXTRA_WORDS.replay.meaning).not.toMatch(/weapons and all/i);
    expect(LAB_WORD_MEANINGS.luck).not.toMatch(/Gold cards/i);
    expect(LAB_WORD_MEANINGS.luck).toMatch(/coin cards/i);
    expect(LAB_WORD_MEANINGS.marks).toMatch(/Mines.*Piñatas.*Chests/i);
    expect(LAB_WORD_MEANINGS.crit).toMatch(/Super Crits/i);
    expect(LAB_EXTRA_WORDS.fast_set.label).toBe('Fast Match');
    expect(LAB_EXTRA_WORDS.fast_set.meaning).toContain('8 seconds');
    expect(LAB_EXTRA_WORDS.fast_set.meaning).toContain('12 seconds');
    expect(LAB_EXTRA_WORDS.fast_set.meaning).not.toMatch(/resets your count/i);
    expect(LAB_EXTRA_WORDS.mine.meaning).not.toMatch(/or blast/i);
    expect(LAB_EXTRA_WORDS.line.meaning).toMatch(/diagonal/i);
    // Spike trap uses claw-slashes (never royal crown spiked-halo); Gold aligns with two-coins badge; Replay aligns with cycle
    expect(LAB_EXTRA_WORDS.spike_trap.icon).toBe('lorc/claw-slashes');
    expect(LAB_EXTRA_WORDS.gold.icon).toBe('delapouite/two-coins');
    expect(LAB_EXTRA_WORDS.replay.icon).toBe('lorc/cycle');
    expect(LAB_EXTRA_WORDS.growing.meaning).toMatch(/pays off or powers up/i);
    // Replay crafts, dare, and relic use the Replay recycle icon (never Echo rings)
    expect(LAB_CRAFT_BULLETS['craft-retrigger'].good.every(g => g.icon === 'replay')).toBe(true);
    expect(LAB_CRAFT_BULLETS['craft-echo-well'].good.every(g => g.icon === 'replay')).toBe(true);
    expect(LAB_DARE_BULLETS.clockwork_snare.good[0].icon).toBe('replay');
    expect(LAB_RELIC_BULLETS['count-cadence'].good[0].icon).toBe('replay');
    // Nine Lives omits spurious 'vitality' glossary word
    expect(LAB_RELIC_BULLETS['nine-lives'].words).toEqual(['this_floor']);
  });

  it('keeps evolved weapon cards self-contained with accurate triggers, payoffs, and glossary words', () => {
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['blast-powder'])).toMatch(/65% \+ 1 on 3 circles/);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['trash-compactor'])).toMatch(/−3 cards on the board/);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['golden-goose'])).toMatch(/Matching the Egg breaks it/);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['wild-card'])).toMatch(/Wild Matches deal half damage/);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['wild-card'])).toMatch(/next non-Wild Match/);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['world-brush'])).toMatch(/\+100%/);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['world-brush'])).toMatch(/\+125%/);
    expect(LAB_WEAPON_BULLETS['world-brush'].words ?? []).not.toContain('trait');
    expect(LAB_WEAPON_EVO_BULLETS['world-brush'].words ?? []).not.toContain('trait');
    expect(LAB_WEAPON_EVO_B_BULLETS['world-brush'].words ?? []).not.toContain('trait');
    expect(LAB_WEAPON_EVO_B_BULLETS['bonsai-sapling'].when).toMatch(/tree/i);
    expect(LAB_WEAPON_EVO_BULLETS['rally-horn'].words).toContain('all_climb');
    expect(LAB_WEAPON_EVO_B_BULLETS['rally-horn'].words).toContain('all_climb');
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['aegis-ward'])).toMatch(/\+12/);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['aegis-ward'])).toMatch(/\+12/);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['pinata'])).toMatch(/Match both to wipe the board/);
    expect(LAB_HERO_BULLETS['Sly Fox']?.words).toContain('fast_set');
  });

  it('classifies damage lanes by card text rather than bullet icons or the verb "Fires", and tracks evolved weapons and promoted Relics', () => {
    expect(LAB_LANE_CARDS.fire.has('relic:chroma-supernova')).toBe(false);
    expect(LAB_LANE_CARDS.blast.has('relic:phoenix-feather')).toBe(false);
    expect(LAB_LANE_CARDS.echo.has('relic:count-cadence')).toBe(false);
    expect(LAB_LANE_CARDS.blast.has('weapon:blast-powder')).toBe(true);
    expect(LAB_LANE_CARDS.blast.has('weapon:proximity-mine')).toBe(true);
    expect(isLabLaneCard('fire', 'weapon', 'blast-powder', 'A')).toBe(true);
    expect(isLabLaneCard('laser', 'weapon', 'magnet', 'A')).toBe(true);
    expect(isLabLaneCard('echo', 'weapon', 'magnet', 'B')).toBe(true);
    expect(isLabLaneCard('blast', 'weapon', 'snowball', 'A')).toBe(true);
    expect(isLabLaneCard('blast', 'weapon', 'oil-canister', 'B')).toBe(true);
    expect(isLabLaneCard('laser', 'weapon', 'rally-horn', 'A')).toBe(true);
    expect(isLabLaneCard('laser', 'weapon', 'rally-horn', 'B')).toBe(true);
    expect(isLabLaneCard('ricochet', 'weapon', 'war-drum', 'A')).toBe(true);
    expect(isLabLaneCard('blast', 'weapon', 'aegis-ward', 'B')).toBe(true);
    expect(isLabLaneCard('laser', 'weapon', 'crossbow-sight', 'B')).toBe(true);
    // Promoted standalone `union-*` Relics whose effect grants a lane are included in LAB_LANE_CARDS and isLabLaneCard
    expect(LAB_LANE_CARDS.blast.has('relic:union-avalanche-peak')).toBe(true);
    expect(isLabLaneCard('blast', 'relic', 'union-avalanche-peak')).toBe(true);
    expect(isLabLaneCard('fire', 'relic', 'union-avalanche-peak')).toBe(false);
    expect(isLabLaneCard('blast', 'relic', 'union-nova-cannon')).toBe(true);
    expect(isLabLaneCard('laser', 'relic', 'union-storm-beam')).toBe(true);
    expect(isLabLaneCard('fire', 'relic', 'union-storm-beam')).toBe(false);
    expect(isLabLaneCard('ricochet', 'relic', 'union-pinball-tether')).toBe(true);
    expect(isLabLaneCard('echo', 'relic', 'union-sonic-boom')).toBe(true);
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
    expect(labWordsIn([LAB_RELIC_BULLETS['harvest-scythe']])).toEqual(['growing', 'all_climb']);
    expect(labWordsIn([LAB_RELIC_BULLETS['tardigrade-shell']])).toEqual(['shields', 'spike_trap', 'deck']);
    expect(labWordsIn([LAB_CRAFT_BULLETS['craft-sticky-7']])).toEqual(['deck', 'sticky']);
    expect(labWordsIn([LAB_CRAFT_BULLETS['craft-retrigger']])).toEqual(['deck', 'replay']);
    expect(labWordsIn([LAB_DARE_BULLETS['guillotine_crown']])).toEqual(['timed_trap', 'all_climb', 'hint']);
  });

  it('enforces Round 7 Lv 1..5 evo dominance, Link cap, and buildWeaponLevelTrack column parity', () => {
    // Meteor Slam (:B) must strictly beat Avalanche Drop (:A) damage-per-row at all 5 levels (since :A also grants coins)
    const ft = WEAPON_UPGRADES['falling-tiles'];
    for (let i = 0; i < 5; i++) {
      expect(ft.evoBDmgPerRow[i]).toBeGreaterThan(ft.evoADmgPerRow[i]);
    }
    // Neural Web (link-stone:A) must never promise more Links than LAB_MAX_ACTIVE_LINKS
    for (const n of WEAPON_UPGRADES['link-stone'].evoALinks) {
      expect(n).toBeLessThanOrEqual(LAB_MAX_ACTIVE_LINKS);
    }
    // Every weapon Base / Evo A / Evo B keeps identical numeric-slot count across Lv 1..5 so track columns never shift
    const numSlotRe = /[+×]?\d+(?:\.\d+)?(?:%|st|nd|rd|th|s(?!\w))?/g;
    for (const w of LAB_WEAPONS) {
      for (const [evolved, branch] of [[false, 'A'], [true, 'A'], [true, 'B']] as const) {
        const counts = ([1, 2, 3, 4, 5] as const).map(lv => {
          const b = labWeaponBullets(w.id, evolved, branch, lv)!;
          const src = [b.when ?? '', ...b.good.map(g => g.text)].join(' · ');
          return (src.match(numSlotRe) ?? []).length;
        });
        expect([`${w.id}:${evolved ? branch : 'base'}`, new Set(counts).size]).toEqual([`${w.id}:${evolved ? branch : 'base'}`, 1]);
      }
    }
    // Understudy Base & Evo A stay aligned across Lv 1..5 (`1 · +6` -> `3 · +65`)
    const baseTrack = buildWeaponLevelTrack('understudy', false);
    expect(baseTrack[0].summary).toBe('1 · +6');
    expect(baseTrack[4].summary).toBe('3 · +65');
    const evoATrack = buildWeaponLevelTrack('understudy', true, 'A');
    expect(evoATrack[0].summary).toBe('1 · +14');
    expect(evoATrack[4].summary).toBe('3 · +110');
  });

  it('enforces Round 7 Shield cap, hero/weapon copy truth, icon alignment, catalog tags, and Auto-Buy notes', () => {
    // LAB_MAX_SHIELDS (8) reflected in glossary & all Shield-capped itemHow entries (zero stale "up to 5")
    expect(LAB_WORD_MEANINGS.shields).toContain(`up to ${LAB_MAX_SHIELDS} Shields`);
    for (const [kind, id, branch] of [
      ['weapon', 'aegis-ward', undefined],
      ['weapon', 'aegis-ward', 'A'],
      ['relic', 'shield-mint', undefined],
      ['relic', 'aegis-nova', undefined],
      ['relic', 'union-crushed-bulwark', undefined],
    ] as const) {
      const how = itemHow(kind, id, branch)!;
      expect(how).toContain(`up to ${LAB_MAX_SHIELDS}`);
      expect(how).not.toContain('up to 5');
    }

    // Hero & glossary icon/copy alignment
    expect(LAB_HERO_BULLETS['Bandit Raccoon']?.good[0].text).toContain('+25% per level');
    expect(itemHow('hero', 'Bandit Raccoon')).toContain('weapon level');
    expect(LAB_HERO_BULLETS['March Hare']?.good[1].icon).toBe('replay');
    expect(LAB_EXTRA_WORDS.hidden_chest.icon).toBe('lorc/locked-chest');
    expect(LAB_WEAPON_EVO_BULLETS['greedy-chest'].good.every(g => g.icon !== 'chest')).toBe(true);
    expect(LAB_WEAPON_EVO_B_BULLETS['greedy-chest'].good.every(g => g.icon !== 'chest')).toBe(true);

    // Grammar & carried-over Lv 1..5 stat truth on weapons/evos
    expect(labBulletsText(labWeaponBullets('blast-powder', true, 'A', 2)!)).toContain('starts a Fire at 85% damage');
    expect(labBulletsText(labWeaponBullets('crossbow-sight', false, 'A', 1)!)).toContain('Marks 1 card that always Crits');
    expect(labBulletsText(labWeaponBullets('crossbow-sight', false, 'A', 2)!)).toContain('Marks 2 cards that always Crit');
    expect(labBulletsText(labWeaponBullets('aegis-ward', true, 'A', 1)!)).toContain('1 more Shield every 3rd Match');
    expect(labBulletsText(labWeaponBullets('aegis-ward', true, 'A', 3)!)).toContain('2 more Shields every 3rd Match');
    expect(labBulletsText(labWeaponBullets('oil-canister', true, 'A', 1)!)).toContain('+20% Oil Fire');
    expect(itemHow('weapon', 'oil-canister', 'B')).toMatch(/strengthen their spots/);
    expect(labBulletsText(labWeaponBullets('pinata', true, 'A', 1)!)).toContain('Pays +488 and +30 coins');
    expect(labBulletsText(labWeaponBullets('pinata', true, 'A', 5)!)).toContain('Pays +4550 and +293 coins');
    expect(labBulletsText(labWeaponBullets('pinata', true, 'B', 1)!)).toContain('+12 coins');
    expect(labWeaponBullets('trash-compactor', true, 'B', 1)?.bad?.text).toBe('Only 6 cards on the board');
    expect(labBulletsText(labWeaponBullets('trash-compactor', true, 'B', 1)!)).toContain('+34 and +25% damage');
    expect(labBulletsText(labWeaponBullets('trash-compactor', true, 'B', 1)!)).toContain('+25% Blast chance');
    expect(labBulletsText(labWeaponBullets('sniper-lens', true, 'B', 1)!)).toContain('adds +3 to a spot');
    expect(labWeaponBullets('sniper-lens', true, 'B', 1)?.words).toContain('slot_power');
    expect(labBulletsText(labWeaponBullets('echo-stone', true, 'B', 1)!)).toContain('+30% Echo chance');
    expect(labBulletsText(labWeaponBullets('echo-stone', true, 'B', 1)!)).toContain('+45 and ×1.2');
    expect(labBulletsText(labWeaponBullets('wild-card', true, 'B', 1)!)).toContain('5% of new cards are Wild');
    expect(labBulletsText(labWeaponBullets('wild-card', true, 'B', 1)!)).toContain('+15 damage +15 coins +2s');
    expect(labBulletsText(labWeaponBullets('bonsai-sapling', true, 'A', 1)!)).toContain('+22% damage all climb');

    // Catalog tags, stacks & icon alignment
    expect(LAB_RELIC_MAP.get('crit-shrapnel')?.to).toEqual(['crit', 'blast']);
    expect(LAB_RELIC_MAP.get('crit-echo')?.to).toEqual(['crit', 'echo']);
    expect(LAB_RELIC_MAP.get('mirror-echo')?.maxStacks).toBe(2);
    expect(LAB_RELIC_MAP.get('union-frostbite-shiv')?.to).toEqual(['board']);
    expect(LAB_RELIC_MAP.get('union-deadeye-scope')?.to).toEqual(['slot_power']);
    expect(LAB_RELIC_MAP.get('union-gilded-dragon')?.from).toEqual(['holo']);
    expect(LAB_RELIC_MAP.get('union-avalanche-peak')?.to).toEqual(['blast']);
    expect(LAB_RELIC_MAP.get('union-dragon-forge')?.icon).toBe('lorc/anvil-impact');

    // Auto-Buy notes: LAB_SHOP_SIZE (3) on roll_paid & heart cost on Bone Dice free rolls
    const run = createLabRunForFighter('Corgi', 42);
    for (let step = 0; step < 20; step++) {
      const paidNote = formatAutoBuyNote({
        run,
        action: { type: 'roll', cost: 5, wasFree: false, meta: { reason: 'roll_paid', rollCost: 5 } },
        itemName: 'Roll',
        stepIndex: step,
      });
      expect(paidNote).not.toContain('4 new');
      if (paidNote.includes('new ')) expect(paidNote).toContain(`${LAB_SHOP_SIZE} new`);
    }
    const boneRun = { ...run, relics: ['bone-dice'] };
    const freeNote = formatAutoBuyNote({
      run: boneRun,
      action: { type: 'roll', cost: 0, wasFree: true, meta: { reason: 'roll_free', rollCost: 0 } },
      itemName: 'Roll',
      stepIndex: 0,
    });
    expect(freeNote).toMatch(/1 heart/i);

    // Round 8: Bone Dice paid & dodged rolls also state heart cost; bowling-ball:B pre-multiplies Strike damage across Lv 1..5
    for (const [reason, cost] of [['roll_paid', 5], ['roll_dodged_danger', 5]] as const) {
      for (let step = 0; step < 6; step++) {
        const note = formatAutoBuyNote({
          run: boneRun,
          action: { type: 'roll', cost, wasFree: false, meta: { reason, rollCost: cost, dodgedItemName: 'Glass Furnace' } },
          itemName: 'Roll',
          stepIndex: step,
        });
        expect(note).toMatch(/1 heart/i);
      }
    }

    const expectedStrikes = [120, 197, 345, 627, 1275];
    for (const [idx, lv] of ([1, 2, 3, 4, 5] as const).entries()) {
      expect(labBulletsText(labWeaponBullets('bowling-ball', true, 'B', lv)!)).toContain(`+${expectedStrikes[idx]} for all 3 in a line`);
    }
  });
  it('Round 9: Clone Mirror Base & Infinite Hall drop the stale Identical Matches word (Prism Reflection keeps it); Color Waltz stays off the Rainbow lane', () => {
    for (const lv of [1, 2, 3, 4, 5] as const) {
      expect(labWeaponBullets('clone-mirror', false, 'A', lv)!.words ?? []).not.toContain('clones');
      expect(labWeaponBullets('clone-mirror', true, 'A', lv)!.words ?? []).not.toContain('clones');
      expect(labWeaponBullets('clone-mirror', true, 'B', lv)!.words ?? []).toContain('clones');
    }
    // Color Waltz wants 3 same-color Matches in a row: Rainbows only pause it, so it never baits a Rainbow build
    const waltz = LAB_RELIC_MAP.get('color-waltz')!;
    expect(waltz.from).toEqual(['board']);
    expect(waltz.to).toEqual(['board']);
    expect(LAB_RELICS.filter(r => r.id !== 'color-waltz' && (r.from?.includes('rainbow') || r.to?.includes('rainbow'))).length).toBeGreaterThanOrEqual(3);
  });
});
