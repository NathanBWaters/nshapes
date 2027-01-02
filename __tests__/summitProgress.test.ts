/** What Summit Peak keeps: progress and prizes, the climb you are in, the demo, who was who, and the backup code. */
import { ALL_WARDROBE_ASSET_KEYS,isValidWardrobeAssetKey,STARTER_WARDROBE_ASSET_SET } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { eraseSummit,canUndoImport,exportBackup,importBackup,undoImport } from '@/lab/backup';
import { LAB_FIGHTER_PASSIVES,LAB_RELIC_MAP,LAB_RELICS,LAB_WEAPON_MAP } from '@/lab/catalog';
import { crewStories,type CrewClimber,type CrewStats } from '@/lab/crewStory';
import { answerDemoQuiz,DEMO_LESSONS,demoAnswer,demoLesson,demoMistake,isDemoRun,nextDemoQuestion,playDemoSet,startDemo,turnDemoPage } from '@/lab/demo';
import { LAB_DIFFICULTIES } from '@/lab/difficulty';
import { NEVER_TWO,SET_RULE } from '@/lab/setCheck';
import { dressedIn,wears } from '@/lab/LabLookPieces';
import { LAB_LOOKS,labLook,lookHint } from '@/lab/looks';
import { createLabRunForFighter,generateLabShop,startLabFloor } from '@/lab/engine';
import {
countClimb,countPractice,giveWonLooks,hardestWin,heroNextIn,isNewPlayer,isPracticing,loadSummitProgress,looksWon,markDemoDone,markTaught,nextLook,SUMMIT_PROGRESS_KEY,traitsToTeach,winSummit,
} from '@/lab/progress';
import { clearLabRun,LAB_RUN_KEY,loadLabRun,saveLabRun } from '@/lab/runSave';
import { heroWhoBrings,LAB_FIRST_HERO,LAB_LOCKED_HEROES,LAB_SIGNATURE_ITEM,LAB_STARTING_HEROES } from '@/lab/signatures';
import type { LabRunState } from '@/lab/types';
import { storage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());

beforeEach(() => { storage.clearAll(); WardrobeStorage.resetAll(); });
const win = (fighter: LabRunState['fighter'], difficulty: LabRunState['difficulty'] = 'standard', n = 1) => winSummit({ runId: `${fighter}-${difficulty}-${n}`, seed: 40 + n, fighter, difficulty });

describe('who is in the cast', () => {
  it('opens with three, and every locked hero has someone who brings them', () => {
    const all = LAB_FIGHTER_PASSIVES.map(f => f.fighter).sort();
    expect([...LAB_STARTING_HEROES, ...LAB_LOCKED_HEROES].sort()).toEqual(all);
    expect(LAB_STARTING_HEROES).toHaveLength(3);
    expect(LAB_STARTING_HEROES).toContain(LAB_FIRST_HERO);
    // Back along the chain of friends there is always somebody who was there from the start.
    for (const hero of LAB_LOCKED_HEROES) {
      let who: ReturnType<typeof heroWhoBrings> = hero;
      for (let i = 0; i < 15 && who && !LAB_STARTING_HEROES.includes(who); i++) who = heroWhoBrings(who);
      expect([hero, LAB_STARTING_HEROES.includes(who!)]).toEqual([hero, true]);
    }
    expect(loadSummitProgress().heroes).toEqual(LAB_STARTING_HEROES);
  });

  it('has one Global Signature for each hero (T2–T4), unlocks your own from Run 1 in Shop 2 (B14), and caps cross-hero cameos at 1/Shop', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) {
      const item = LAB_RELIC_MAP.get(LAB_SIGNATURE_ITEM[fighter]!)!;
      expect([fighter, item.signatureOf, item.rarity >= 2]).toEqual([fighter, fighter, true]);
    }
    expect(LAB_RELICS.filter(r => r.signatureOf)).toHaveLength(LAB_FIGHTER_PASSIVES.length);
    const made = new Set(Object.values(LAB_SIGNATURE_ITEM));
    const run = createLabRunForFighter('Sly Fox', 5);
    // Bug B14 fixed: current hero's own Signature is ALWAYS unlocked on Run 1 and guaranteed in Shop 2 (Floor 3)!
    expect(generateLabShop({ ...run, floor: 3, unlockedItems: [] }).shop!.offers.map(o => o.itemId)).toContain('lightning-tail');
    // Cross-hero cameos never exceed 1 per Shop visit
    for (let i = 0; i < 40; i++) {
      const ids = generateLabShop({ ...run, floor: 1 + (i % 5), unlockedItems: [], rngState: 900 + i * 13 }).shop!.offers.map(o => o.itemId);
      const cameos = ids.filter(id => made.has(id) && id !== 'lightning-tail');
      expect(cameos.length).toBeLessThanOrEqual(1);
    }
  });
});

describe('winning a climb', () => {
  it('pays a new hero, the item made for the winner, and their look, once per climb', () => {
    const first = win('Panda');
    expect([first.hero, first.item, first.looks]).toEqual(['Sly Fox', 'iron-bamboo', ['standard']]);
    expect(win('Panda')).toEqual(first);
    const p = loadSummitProgress();
    expect([p.heroes.includes('Sly Fox'), p.items, hardestWin(p, 'Panda')]).toEqual([true, ['iron-bamboo'], 'standard']);

    const again = win('Panda', 'standard', 2);
    expect([again.hero, again.item, again.looks]).toEqual([null, null, []]);
    const harder = win('Panda', 'big_brain', 3);
    expect(harder.hero).not.toBeNull();
    expect(harder.looks).toEqual(['challenging', 'big_brain']);
    expect(hardestWin(loadSummitProgress(), 'Panda')).toBe('big_brain');
  });

  it('opens the whole cast before every hero has won, and then stops promising heroes', () => {
    let climbs = 0;
    // Somebody who takes a new friend up as soon as they join.
    const waiting = () => { const { heroes, wins } = loadSummitProgress(); return heroes.find(h => !wins[h]); };
    for (let hero = waiting(); hero && loadSummitProgress().heroes.length < 15; hero = waiting()) { win(hero); climbs++; }
    const p = loadSummitProgress();
    expect(climbs).toBeLessThan(15);
    expect(new Set(p.heroes).size).toBe(15);
    expect(heroNextIn(p, 'Monkey', 'big_brain')).toBeNull();
  });

  it('a borrowed co-op hero who wins stays', () => {
    expect(win('Monkey').hero).toBe('Monkey');
  });

  it('reads a broken save as a new game', () => {
    for (const junk of ['nope', '[]', '{"heroes":7,"wins":3,"rewards":{"runId":1}}', 'null']) {
      storage.set(SUMMIT_PROGRESS_KEY, junk);
      expect([loadSummitProgress().heroes, loadSummitProgress().rewards]).toEqual([LAB_STARTING_HEROES, null]);
    }
  });
});

describe('looks', () => {
  const LOOK_DIFFICULTIES = LAB_DIFFICULTIES.map(d => d.id).filter(id => id !== 'relaxed');
  const has = (hero: LabRunState['fighter']) => LOOK_DIFFICULTIES.map(d => labLook(hero, d)!.pieces.every(k => WardrobeStorage.isAssetUnlocked(k)));

  it('is one for every hero at every difficulty, and every locked style is in exactly one', () => {
    expect(LAB_LOOKS.map(l => l.id).sort()).toEqual(LAB_FIGHTER_PASSIVES.flatMap(f => LOOK_DIFFICULTIES.map(d => `${f.fighter}:${d}`)).sort());
    const pieces = LAB_LOOKS.flatMap(l => l.pieces);
    expect(pieces.filter(k => !isValidWardrobeAssetKey(k))).toEqual([]);
    expect([...pieces].sort()).toEqual(ALL_WARDROBE_ASSET_KEYS.filter(k => !STARTER_WARDROBE_ASSET_SET.has(k)).sort());
    expect(new Set(LAB_LOOKS.map(l => l.name)).size).toBe(45);
    for (const l of LAB_LOOKS) expect([l.id, l.pieces.length >= 3, l.pieces[0].startsWith('cosmetic:')]).toEqual([l.id, true, true]);
  });

  it('a win brings its look and the easier ones, never the harder ones or somebody else’s', () => {
    win('Corgi', 'challenging');
    expect([has('Corgi'), has('Panda')]).toEqual([[true, true, false], [false, false, false]]);
    expect(win('Panda', 'big_brain').looks).toEqual(['standard', 'challenging', 'big_brain']);
    expect(has('Panda')).toEqual([true, true, true]);
    expect(win('Panda', 'standard', 2).looks).toEqual([]);
    // Relaxed is for learning: it brings a new hero and their item, and no look.
    expect(win('Axolotl', 'relaxed')).toMatchObject({ hero: expect.any(String), item: 'high-tide', looks: [] });
    const p = loadSummitProgress();
    expect([looksWon(p), nextLook(p, 'Corgi')?.difficulty, nextLook(p, 'Panda'), nextLook(p, 'Axolotl')?.difficulty]).toEqual([5, 'big_brain', null, 'standard']);
  });

  it('Big Brain with everybody is the whole wardrobe', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) win(fighter, 'big_brain');
    expect(ALL_WARDROBE_ASSET_KEYS.filter(k => !WardrobeStorage.isAssetUnlocked(k))).toEqual([]);
    expect(looksWon(loadSummitProgress())).toBe(45);
  });

  it('dresses wins from before there were looks, and an old prize row does not get in the way', () => {
    storage.set(SUMMIT_PROGRESS_KEY, JSON.stringify({ v: 1, wins: { 'Sly Fox': { challenging: 2 } }, rewards: { runId: 'x', hero: null, item: null, rounds: [['cosmetic:lollipop']], kept: [] } }));
    giveWonLooks();
    expect([has('Sly Fox'), loadSummitProgress().rewards]).toEqual([[true, true, false], null]);
  });

  it('can be worn whole, over nothing else, in the hero’s own coat', () => {
    for (const l of LAB_LOOKS) {
      const on = dressedIn(l, { hat: 'propeller_beanie', cape: 'hero_cape', coat: 'smoke', swatches: { hat: 'x' } });
      expect([l.id, wears(on, l.pieces[0]), on.coat, on.swatches]).toEqual([l.id, true, 'smoke', {}]);
      expect([l.id, on.hat === 'propeller_beanie', on.cape === 'hero_cape']).toEqual([l.id, false, false]);
      expect(l.pieces.filter(k => wears(on, k)).length).toBeGreaterThanOrEqual(3 - (l.pieces.length === 3 ? 1 : 0));
    }
  });

  it('says who wins a locked style', () => {
    expect([lookHint('cosmetic:royal_crown'), lookHint('cosmetic:angry_goose'), lookHint('cosmetic:propeller_beanie')])
      .toEqual(['Win as Corgi on Challenging or harder', 'Win as Sly Fox on Big Brain', 'Yours from the start!']);
  });
});

describe('Start or Resume', () => {
  it('a new player is new until the demo is done, a climb begins, or an older mode was played', () => {
    expect(isNewPlayer()).toBe(true);
    markDemoDone();
    expect(isNewPlayer()).toBe(false);
    storage.clearAll();
    countClimb('Panda', 'challenging');
    expect([isNewPlayer(), loadSummitProgress().lastHero, loadSummitProgress().lastDifficulty]).toEqual([false, 'Panda', 'challenging']);
    storage.clearAll();
    storage.set('adventure_v2_save', '{}');
    expect(isNewPlayer()).toBe(false);
  });

  it('comes back to the start of the same floor, or to the same shop', () => {
    const { run, fight } = startLabFloor(createLabRunForFighter('Orange Tabby', 77));
    saveLabRun(run, fight);
    expect(loadLabRun()).toEqual(JSON.parse(JSON.stringify({ run, fight })));
    const shop = generateLabShop({ ...run, phase: 'shop' }).run;
    saveLabRun(shop, fight);
    expect(loadLabRun()).toEqual({ run: JSON.parse(JSON.stringify(shop)), fight: null });
    clearLabRun();
    expect(loadLabRun()).toBeNull();
  });

  it('a climb with no tries left, a broken save and an item that no longer exists are not resumed', () => {
    const { run, fight } = startLabFloor(createLabRunForFighter('Orange Tabby', 77));
    saveLabRun({ ...run, phase: 'defeat', retriesLeft: 1 }, { ...fight, status: 'lost' });
    expect(loadLabRun()?.run.phase).toBe('defeat');
    saveLabRun({ ...run, phase: 'defeat', retriesLeft: 0 }, { ...fight, status: 'lost' });
    expect(storage.getString(LAB_RUN_KEY)).toBeFalsy();
    for (const bad of ['{', '{}', JSON.stringify({ v: 1, run: { ...run, weapons: ['gone'] }, fight }), JSON.stringify({ v: 1, run, fight: null }), JSON.stringify({ v: 1, run, fight: { ...fight, board: [] } })]) {
      storage.set(LAB_RUN_KEY, bad);
      expect(loadLabRun()).toBeNull();
    }
  });
});

describe('the demo', () => {
  it('always has the next step on the board, cannot be lost, and ends with a weapon and a knockout', () => {
    for (let seed = 1; seed <= 25; seed++) {
      let { run, fight, demo } = startDemo(seed), sets = 0;
      expect(isDemoRun(run)).toBe(true);
      const hearts = run.hearts;
      while (fight.status === 'playing' && sets < 60) {
        // Every other player gets each question wrong the first time: the quiz still ends, and still pays.
        for (let asked = 0; demo.quiz && !demo.turning; asked++) {
          expect(asked).toBeLessThan(20);
          const { at, questions } = demo.quiz;
          demo = nextDemoQuestion(answerDemoQuiz(demo, questions[at].isSet !== (seed % 2 === 1 && !questions[at].again)));
          expect(demo.line.length).toBeLessThanOrEqual(62);
        }
        if (demo.turning || demoLesson(demo).id === 'rule') { ({ run, fight, demo } = turnDemoPage(demo, run, fight)); continue; }
        const trio = demoAnswer(demo, fight.board);
        expect([seed, demo.lesson, sets, trio?.length]).toEqual([seed, demo.lesson, sets, 3]);
        const played = playDemoSet(demo, run, fight, trio!);
        expect(played.result.valid).toBe(true);
        ({ run, fight } = played.result); demo = played.demo; sets++;
        if (demo.turning) ({ run, fight, demo } = turnDemoPage(demo, run, fight));
      }
      expect([demoLesson(demo).id, fight.status, run.hearts, run.weapons]).toEqual(['weapon', 'won', hearts, ['blast-powder']]);
      expect(sets).toBeLessThan(12);
    }
  });

  it('teaches in short lines, begins with the rule, and explains a wrong pick with the cards that were picked', () => {
    for (const line of DEMO_LESSONS.flatMap(l => [l.open, l.done, ...l.goals.map(g => g.ask)])) {
      expect(line.length).toBeLessThanOrEqual(62);
      expect(line).not.toMatch(/attribute|dimension/i);
    }
    const start = startDemo(3);
    expect([demoLesson(start.demo).id, start.demo.line]).toEqual(['rule', `A Match is 3 cards. ${SET_RULE}`]);
    const { fight, demo } = turnDemoPage(start.demo, start.run, start.fight);
    const pick = (c: string, n: number) => fight.board.filter(x => x.color === c).slice(0, n);
    expect(demoMistake(demo, [...pick('red', 2), ...pick('green', 1)]).line).toBe(`2 orange and 1 blue. ${NEVER_TWO}`);
  });
});

describe('what a player has been shown', () => {
  it('a new player is shown every trait, the demo covers colors and shapes, and somebody who has won knows it all', () => {
    expect(traitsToTeach(['shape', 'color', 'number'])).toEqual(['color', 'shape', 'number']);
    markDemoDone();
    expect(traitsToTeach(['shape', 'color', 'number'])).toEqual(['number']);
    markTaught(['number']);
    expect(traitsToTeach(['shape', 'color', 'number', 'shading'])).toEqual(['shading']);
    win('Sly Fox');
    expect([traitsToTeach(['shading']), isPracticing(['shading'])]).toEqual([[], false]);
  });
  it('helps until eight Sets have been made with a trait, and leaves old climbers alone', () => {
    markDemoDone();
    for (let i = 0; i < 8; i++) { expect(isPracticing(['color', 'shape'])).toBe(true); countPractice(['color', 'shape']); }
    expect([isPracticing(['color', 'shape']), isPracticing(['color', 'number'])]).toEqual([false, true]);
    storage.set(SUMMIT_PROGRESS_KEY, JSON.stringify({ v: 1, demoDone: true, climbs: 3 }));
    expect([isPracticing(['color', 'shape']), traitsToTeach(['color', 'number'])]).toEqual([false, ['number']]);
  });
});

describe('who was who', () => {
  const climber = (id: string, stats: CrewStats): CrewClimber => ({ id, name: id, hero: 'Panda', isLocal: id === 'a', color: '#000', stats });
  it('gives every climber a title of their own, also when they did nothing or the same', () => {
    for (const size of [1, 2, 4, 8]) {
      const same = crewStories([...Array(size)].map((_, i) => climber(String(i), { totalMatches: 40, totalDamage: 9000, totalBlasts: 60, totalLasers: 30, totalEchoes: 12, totalCrits: 20, totalHeals: 5, biggestChainDamage: 900 })));
      expect(new Set(same.map(s => s.titleId)).size).toBe(size);
      const none = crewStories([...Array(size)].map((_, i) => climber(String(i), {})));
      expect(none.every(s => s.title.length > 0 && s.line.length > 0 && !/NaN|undefined/.test(s.line))).toBe(true);
    }
  });
});

describe('moving a game', () => {
  it('copies everything to another device, can be taken back, and refuses a damaged code', () => {
    win('Sly Fox');
    const { run, fight } = startLabFloor(createLabRunForFighter('Sly Fox', 9));
    saveLabRun(run, fight);
    WardrobeStorage.setLook('sly_fox', { coat: 'arctic', iris: null });
    const code = exportBackup(), here = loadSummitProgress();

    storage.clearAll(); WardrobeStorage.resetAll();
    win('Corgi');
    const other = loadSummitProgress();
    expect(importBackup(`  ${code.slice(0, 40)}\n${code.slice(40)} `)).toEqual({ ok: true });
    expect([loadSummitProgress(), loadLabRun()?.run.runId, WardrobeStorage.get('sly_fox').coat]).toEqual([here, run.runId, 'arctic']);
    expect(canUndoImport()).toBe(true);
    expect(undoImport()).toEqual({ ok: true });
    expect([loadSummitProgress(), loadLabRun(), canUndoImport()]).toEqual([other, null, false]);

    for (const bad of ['', 'hello', code.slice(0, -3), code.replace('TRIOEVO2', 'TRIOEVO1'), `${code}:x`]) expect(importBackup(bad).ok).toBe(false);
    expect(loadSummitProgress()).toEqual(other);
  });

  it('starting over makes you a new player again', () => {
    storage.set('spire_v1_meta', '{}');
    win('Corgi'); countClimb('Corgi', 'standard');
    eraseSummit();
    expect([isNewPlayer(), loadLabRun(), loadSummitProgress().items]).toEqual([true, null, []]);
  });
});

it('every weapon of the demo and of a new hero exists', () => {
  for (const f of LAB_FIGHTER_PASSIVES) for (const id of f.starterWeapons) expect(LAB_WEAPON_MAP.has(id)).toBe(true);
});
