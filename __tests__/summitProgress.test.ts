/** What Summit Peak keeps: progress and prizes, the climb you are in, the demo, who was who, and the backup code. */
import { ALL_WARDROBE_ASSET_KEYS } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { eraseSummit, canUndoImport, exportBackup, importBackup, undoImport } from '@/lab/backup';
import { LAB_FIGHTER_PASSIVES, LAB_RELIC_MAP, LAB_RELICS, LAB_WEAPON_MAP } from '@/lab/catalog';
import { crewStories, type CrewClimber, type CrewStats } from '@/lab/crewStory';
import { DEMO_LESSONS, demoAnswer, demoLesson, demoMistake, isDemoRun, playDemoSet, startDemo, turnDemoPage } from '@/lab/demo';
import { LAB_DIFFICULTIES } from '@/lab/difficulty';
import { createLabRunForFighter, generateLabShop, startLabFloor } from '@/lab/engine';
import {
  countClimb, hardestWin, heroNextIn, isNewPlayer, keepStyle, loadSummitProgress, markDemoDone, settleStyles, SUMMIT_PROGRESS_KEY, winsWith, winSummit,
} from '@/lab/progress';
import { clearLabRun, LAB_RUN_KEY, loadLabRun, saveLabRun } from '@/lab/runSave';
import { heroWhoBrings, LAB_LOCKED_HEROES, LAB_SIGNATURE_ITEM, LAB_STARTING_HEROES } from '@/lab/signatures';
import type { LabRunState } from '@/lab/types';
import { storage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());

beforeEach(() => { storage.clearAll(); WardrobeStorage.resetAll(); });
const win = (fighter: LabRunState['fighter'], difficulty: LabRunState['difficulty'] = 'standard', n = 1) => winSummit({ runId: `${fighter}-${difficulty}-${n}`, seed: 40 + n, fighter, difficulty });

describe('who is in the cast', () => {
  it('opens with half of it, and every locked hero has someone who brings them', () => {
    const all = LAB_FIGHTER_PASSIVES.map(f => f.fighter).sort();
    expect([...LAB_STARTING_HEROES, ...LAB_LOCKED_HEROES].sort()).toEqual(all);
    expect(LAB_STARTING_HEROES).toHaveLength(8);
    for (const hero of LAB_LOCKED_HEROES) expect(LAB_STARTING_HEROES).toContain(heroWhoBrings(hero));
    expect(loadSummitProgress().heroes).toEqual(LAB_STARTING_HEROES);
  });

  it('has one item made for each hero, rare or legendary, that no shop sells before it is won', () => {
    for (const { fighter } of LAB_FIGHTER_PASSIVES) {
      const item = LAB_RELIC_MAP.get(LAB_SIGNATURE_ITEM[fighter]!)!;
      expect([fighter, item.signatureOf, item.rarity >= 3]).toEqual([fighter, fighter, true]);
    }
    expect(LAB_RELICS.filter(r => r.signatureOf)).toHaveLength(LAB_FIGHTER_PASSIVES.length);
    const made = new Set(Object.values(LAB_SIGNATURE_ITEM));
    const offers = (run: LabRunState) => [...Array(40)].flatMap((_, i) => generateLabShop({ ...run, floor: 1 + (i % 5), rngState: 900 + i * 13 }).shop!.offers.map(o => o.itemId));
    const run = createLabRunForFighter('Sly Fox', 5);
    expect(offers({ ...run, unlockedItems: [] }).filter(id => made.has(id))).toEqual([]);
    expect(generateLabShop({ ...run, floor: 3, unlockedItems: ['lightning-tail'] }).shop!.offers.map(o => o.itemId)).toContain('lightning-tail');
  });
});

describe('winning a climb', () => {
  it('pays a new hero, the item made for the winner, and styles by difficulty, once per climb', () => {
    const first = win('Sly Fox');
    expect([first.hero, first.item, first.rounds.length]).toEqual(['Bandit Raccoon', 'lightning-tail', 1]);
    expect(win('Sly Fox')).toEqual(first);
    const p = loadSummitProgress();
    expect([p.heroes.includes('Bandit Raccoon'), p.items, winsWith(p, 'Sly Fox')]).toEqual([true, ['lightning-tail'], 1]);

    const again = win('Sly Fox', 'standard', 2);
    expect([again.hero, again.item, again.rounds.length]).toEqual([null, null, 1]);
    const harder = win('Sly Fox', 'big_brain', 3);
    expect(harder.hero).not.toBeNull();
    expect(harder.rounds).toHaveLength(LAB_DIFFICULTIES[2].styles);
    expect(hardestWin(loadSummitProgress(), 'Sly Fox')).toBe('big_brain');
  });

  it('opens the whole cast before every hero has won, and then stops promising heroes', () => {
    let climbs = 0;
    for (const hero of LAB_STARTING_HEROES) { win(hero); climbs++; if (LAB_LOCKED_HEROES.every(h => loadSummitProgress().heroes.includes(h))) break; }
    const p = loadSummitProgress();
    expect(climbs).toBeLessThanOrEqual(8);
    expect(new Set(p.heroes).size).toBe(15);
    expect(heroNextIn(p, 'Monkey', 'big_brain')).toBeNull();
  });

  it('a borrowed co-op hero who wins stays', () => {
    expect(win('Monkey').hero).toBe('Monkey');
  });

  it('keeps the style you pick, only from the open row, and never offers one you own', () => {
    const r = win('Corgi', 'challenging');
    const [a, b] = r.rounds;
    expect(new Set([...a, ...b]).size).toBe(6);
    expect(keepStyle(r.runId, b[0])!.kept).toEqual([]);
    expect(keepStyle(r.runId, a[2])!.kept).toEqual([a[2]]);
    expect(WardrobeStorage.isAssetUnlocked(a[2])).toBe(true);
    expect(settleStyles().rewards!.kept).toEqual([a[2], b[0]]);
    const next = win('Corgi', 'big_brain').rounds.flat();
    expect(next).not.toContain(a[2]);
    expect(next).not.toContain(b[0]);
  });

  it('still pays when every style is owned', () => {
    WardrobeStorage.unlockAssets(ALL_WARDROBE_ASSET_KEYS);
    expect(win('Corgi')).toMatchObject({ rounds: [], hero: 'March Hare', item: 'golden-bone' });
  });

  it('reads a broken save as a new game', () => {
    for (const junk of ['nope', '[]', '{"heroes":7,"wins":3,"rewards":{"runId":1}}', 'null']) {
      storage.set(SUMMIT_PROGRESS_KEY, junk);
      expect([loadSummitProgress().heroes, loadSummitProgress().rewards]).toEqual([LAB_STARTING_HEROES, null]);
    }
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
        const trio = demoAnswer(demo, fight.board);
        expect([seed, demo.lesson, sets, trio?.length]).toEqual([seed, demo.lesson, sets, 3]);
        const played = playDemoSet(demo, run, fight, trio!);
        expect(played.result.valid).toBe(true);
        ({ run, fight } = played.result); demo = played.demo; sets++;
        if (demo.turning) ({ run, fight, demo } = turnDemoPage(demo, run, fight));
      }
      expect([demoLesson(demo).id, fight.status, run.hearts, run.weapons]).toEqual(['weapon', 'won', hearts, ['blast-powder']]);
      expect(sets).toBeLessThan(30);
    }
  });

  it('teaches in short lines and explains a wrong pick with the cards that were picked', () => {
    for (const line of DEMO_LESSONS.flatMap(l => [l.open, l.done, ...l.goals.map(g => g.ask)])) expect(line.length).toBeLessThanOrEqual(62);
    const { fight, demo } = startDemo(3);
    const pick = (c: string, n: number) => fight.board.filter(x => x.color === c).slice(0, n);
    expect(demoMistake(demo, [...pick('red', 2), ...pick('green', 1)]).line).toBe('Almost! That was 2 orange and 1 blue. All the same, or all different!');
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
