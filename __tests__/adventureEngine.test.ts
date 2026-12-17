import { branchUnlockChallenge, branchUnlockChallengeId, getLevel, LEVELS, MAIN_LEVELS } from '@/adventure/data/levels';
import { createNewSave, applyLevelResult, getLockReason, isLevelUnlocked, totalStars } from '@/adventure/progress';
import { getFeaturesForLevel, startingLoadout } from '@/adventure/loadout';
import { createRun, runReducer, computeStars } from '@/adventure/engine/run';
import { hasAnySet, isRainbow } from '@/adventure/engine/sets';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { ADVENTURE_TUNING } from '@/adventure/data/weaponTuning';
import { TUNING_MULTIPLIERS } from '@/adventure/data/weaponStats';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import type { AdventureWeapon, RunState } from '@/adventure/types';
import { eventsOf, findSet, miss, playSet, startFight, testLevel, tick } from './testUtils/adventureFight';

describe('features accumulate along the map', () => {
  it('1-1 has no hearts, 1-2 introduces them, later levels keep them', () => {
    const s = createNewSave();
    expect([getFeaturesForLevel(getLevel('1-1'), s).has('hearts'), getFeaturesForLevel(getLevel('1-2'), s).has('hearts'), getFeaturesForLevel(MAIN_LEVELS[MAIN_LEVELS.length - 1], s).has('hearts')]).toEqual([false, true, true]);
  });

  it('first level: infinite hearts, no gear, no passives, no hints', () => {
    const run = createRun(getLevel('1-1'), createNewSave(), { seed: 1 });
    expect([run.hearts, run.weapons.length, run.passives.length, run.stats.hints, hasAnySet(run.board, run.attributes)]).toEqual([null, 0, 0, 0, true]);
  });
});

describe('run reducer', () => {
  it('a Set deals its elevated base points (6 × 5 on 3D) and counts as a match', () => {
    let s = playSet(startFight({ level: testLevel({ foes: [{ name: 'Dummy', hp: 18 * 5 }] }), features: ['hearts'] }));
    expect([s.foeHp, s.matches]).toEqual([12 * 5, 1]);
    while (s.status === 'playing') s = playSet(s);
    expect([s.status, s.endReason]).toEqual(['won', 'defeated']);
  });

  it.each([[0, 3], [1, 2], [2, 1], [5, 1]])('accuracy levels: %i mistakes → %i stars', (mistakes, stars) => {
    let s = startFight({ level: testLevel({ foes: [{ name: 'Dummy', hp: 1800 }], starRule: { kind: 'accuracy', threeStarMax: 0, twoStarMax: 1 } }), features: [] });
    for (let i = 0; i < mistakes; i++) s = miss(s);
    expect(s.status).toBe('playing');
    while (s.status === 'playing') s = playSet(s);
    expect(computeStars(s)).toBe(stars);
  });

  it('move-limited levels count down moves and end survived', () => {
    let s = playSet(startFight({ level: testLevel({ rules: { moves: 2 } }), features: ['hearts'] }));
    expect(s.movesLeft).toBe(1);
    s = playSet(s);
    expect([s.status, computeStars(s)]).toEqual(['won', 1]);
  });

  it('mistakes cost hearts and can lose the level', () => {
    let s = startFight({ level: testLevel({ rules: { hearts: 3 } }), features: ['hearts'] });
    for (let i = 0; i < 3; i++) s = miss(s);
    expect([s.hearts, s.status, computeStars(s)]).toEqual([0, 'lost', 0]);
  });

  it('timed levels give 1 star for surviving the clock', () => {
    const s = tick(startFight({ level: testLevel({ rules: { timer: 20 } }), features: ['hearts'] }), 21000, 1000);
    expect([s.status, s.endReason]).toEqual(['won', 'survived']);
  });

  it('waves advance through an intermission', () => {
    let s = startFight({ level: testLevel({ foes: [{ name: 'A', hp: 1200 }, { name: 'B', hp: 1800 }] }), features: ['hearts'] });
    while (s.status === 'playing') s = playSet(s);
    expect(s.status).toBe('intermission');
    s = runReducer(s, { type: 'NEXT_WAVE' });
    expect([s.wave, s.foeHp, s.setsThisWave]).toEqual([1, 1800, 0]);
  });

  it('the board keeps the same reference across quiet ticks', () => {
    const s = startFight({ level: testLevel({ rules: { timer: 60 } }), features: ['hearts'] });
    expect(runReducer(s, { type: 'TICK', ms: 250 }).board).toBe(s.board);
  });

  it('is deterministic for a given seed', () => {
    const play = () => { let s = startFight({ seed: 123, save: { selectedFighter: 'Corgi' } }); for (let i = 0; i < 8; i++) s = playSet(tick(s, 1500)); return s; };
    const a = play(), b = play();
    expect(a.board.map(c => `${c.shape}${c.color}${c.number}`)).toEqual(b.board.map(c => `${c.shape}${c.color}${c.number}`));
    expect([a.totalDamage, a.rng]).toEqual([b.totalDamage, b.rng]);
  });

  it('cards waiting to be replaced are left alone until REPLACE', () => {
    let s = startFight();
    const set = findSet(s)!;
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(c => ({ cardId: c.id, points: 2 })) });
    expect(s.replacing).toEqual(set.map(c => c.id));
    s = runReducer(s, { type: 'REPLACE', ids: set.map(c => c.id) });
    expect(s.replacing).toEqual([]);
    expect(s.board.some(c => set.some(x => x.id === c.id))).toBe(false);
  });

  it('tracks the biggest hit and total damage', () => {
    const s = playSet(startFight({ features: ['hearts'] }));
    expect([s.biggestHit, s.totalDamage]).toEqual([30, 30]);
  });
});

describe('loadout', () => {
  const armory = ['blast-powder', 'mending-charm', 'flint-spark', 'war-drum', 'pinata'];

  it('fighters bring no gear: charms are the whole weapon loadout, capped at 3 base -> 4 (W1) -> 5 (W2) -> 6 (+Belt)', () => {
    const level = testLevel();
    expect(startingLoadout(level, { ...createNewSave(), armory }).weapons).toHaveLength(0);
    const save = { ...createNewSave(), armory, charms: [...armory, 'not-owned'] };
    expect(startingLoadout(level, save).weapons.map(w => w.id)).toEqual(armory.slice(0, 3));
    expect(startingLoadout(level, { ...save, stars: { '1-10': 1 } }).weapons.map(w => w.id)).toEqual(armory.slice(0, 4));
    const afterW2 = { ...save, stars: { '1-10': 1, '2-10': 1 } };
    expect(startingLoadout(level, afterW2).weapons.map(w => w.id)).toEqual(armory);
    expect([startingLoadout(level, { ...afterW2, upgrades: { charm_belt: 1 } }).charmSlots, startingLoadout(level, { ...afterW2, upgrades: { charm_belt: 9 } }).charmSlots]).toEqual([6, 6]);
  });

  it('duplicate and unowned charms are dropped', () => {
    expect(startingLoadout(testLevel(), { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder', 'blast-powder', 'pinata'] }).weapons.map(w => w.id)).toEqual(['blast-powder']);
  });

  it('bare levels stay bare even with charms and nodes equipped', () => {
    const l = startingLoadout(testLevel({ rules: { noGear: true } }), { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'] });
    expect([l.weapons.length, l.passives.length]).toEqual([0, 0]);
  });

  it('passives come from the fighter', () => {
    expect(startFight({ save: { selectedFighter: 'Sly Fox' } }).passives).toEqual(['combo', 'hot_streak']);
    expect(startFight({ save: { selectedFighter: 'Axolotl' } }).passives).toEqual(['big_scoop', 'tidal_counter']);
  });

  it('levels add flat gains to a rule weapon and tuning multiplies them (War Drum)', () => {
    const drum = (level: number, tuning: Record<string, number> = {}) => {
      const r = (getArmoryWeapon('war-drum', { 'war-drum': { level, tuning } }) as AdventureWeapon).rules![0];
      return [r.trigger.on === 'setsWithin' ? r.trigger.withinMs : NaN, r.effects[0].do === 'empowerBoard' ? r.effects[0].amount : NaN, r.effects[1]?.do === 'damage' ? r.effects[1].amount : NaN];
    };
    expect([1, 2, 3, 4, 5].map(l => drum(l))).toEqual([[14000, 2, 14], [14500, 3, 19], [15000, 4, 24], [15500, 5, 29], [16000, 6, 34]]);
    expect(drum(5, { slam: 4 })).toEqual([16000, 6, 51]);
    expect(getArmoryWeapon('war-drum', { 'war-drum': { level: 3, tuning: {} } })!.shortDescription).toBe('3 matches in 15s: +24 damage & +4 Card Power');
  });

  it('every adventure weapon has numbers that grow with level and wording built from them', () => {
    for (const w of ADVENTURE_WEAPONS) {
      expect(Object.keys(w.stats ?? {}).length).toBeGreaterThan(0);
      for (const d of Object.values(w.stats!)) expect(d.perLevel).toBeGreaterThan(0);
      expect(w.description.length).toBeGreaterThan(10);
      expect(w.rules ?? w.modifiers).toBeDefined();
    }
  });

  it('a stat weapon levels every number flatly (with clean 5% odds); tuning multiplies one (Blast Powder)', () => {
    const blast = (level: number, tuning: Record<string, number> = {}) => getArmoryWeapon('blast-powder', { 'blast-powder': { level, tuning } })!.effects;
    const bp = ADVENTURE_TUNING['blast-powder'];
    const expectedChances = [...bp.byLevel!.explosionChance!];
    const expectedDamages = [0, 1, 2, 3, 4].map(i => Math.round((bp.effects!.explosionDamage! + bp.perLevel!.explosionDamage! * i) * 100) / 100);
    for (const pct of expectedChances) expect(pct % 5).toBe(0);
    expect([1, 2, 3, 4, 5].map(l => blast(l).explosionChance)).toEqual(expectedChances);
    expect([1, 2, 3, 4, 5].map(l => blast(l).explosionDamage)).toEqual(expectedDamages);
    expect([blast(5, { explosionDamage: 4 }).explosionChance, blast(5, { explosionDamage: 4 }).explosionDamage]).toEqual([expectedChances[4], Math.round(expectedDamages[4] * TUNING_MULTIPLIERS[4] * 10) / 10]);
    expect(getArmoryWeapon('blast-powder', { 'blast-powder': { level: 3, tuning: { explosionDamage: 2 } } })!.shortDescription).toContain(`${Math.round((2 + expectedDamages[2] * TUNING_MULTIPLIERS[2]) * 10) / 10} damage`);
  });
});

describe('fighter passives', () => {
  const fight = (fighter: RunState['fighter'], over: Parameters<typeof startFight>[0] = {}) => startFight({ ...over, save: { selectedFighter: fighter, ...over.save } });

  it('Orange Tabby — Nine Lives grants a Wave-1 Pounce Shield and survives one knockout', () => {
    let s = fight('Orange Tabby', { level: testLevel({ rules: { hearts: 3 } }) });
    expect(s.waveShields).toBe(1);
    s = miss(s);
    expect([s.hearts, s.waveShields]).toEqual([3, 0]);
    for (let i = 0; i < 3; i++) s = miss(s);
    expect([s.status, s.hearts, s.passive.nineLivesLeft]).toEqual(['playing', 1, 0]);
    expect(miss(s).status).toBe('lost');
  });

  it('Orange Tabby — Scrappy adds +4 base claw damage plus +3 per missing heart', () => {
    let s = fight('Orange Tabby', { features: ['hearts', 'gear'] });
    const fullBefore = s.foeHp;
    s = playSet(s);
    expect(fullBefore - s.foeHp).toBe(50);
    s = miss(miss(miss(s)));
    expect(s.hearts).toBe(s.maxHearts! - 2);
    const before = s.foeHp;
    expect(before - playSet(s).foeHp).toBe(80);
  });

  it('Sly Fox — quick Sets chain a combo (+5/step), a mistake breaks it, max combo (3 steps) arms Hot Streak (+15 & ×1.50)', () => {
    let s = fight('Sly Fox', { features: ['hearts', 'gear'] });
    const hit = (st: RunState) => { const next = playSet(tick(st, 1000)); return { next, dmg: st.foeHp - next.foeHp }; };
    let r = hit(s);
    expect([r.next.combo, r.dmg]).toEqual([1, 30]);
    r = hit(r.next);
    expect([r.next.combo, r.dmg]).toEqual([2, 55]);
    r = hit(hit(r.next).next);
    expect([r.next.combo, r.next.passive.hotStreak]).toEqual([4, true]);
    r = hit(r.next);
    expect(r.dmg).toBe(Math.round((6 + 15 + 15) * 1.5 * 5));
    s = miss(r.next);
    expect([s.combo, s.passive.hotStreak, s.maxCombo]).toEqual([0, false, 5]);
  });

  it('every fighter has a combo counter (it just deals no damage)', () => {
    let s = playSet(tick(playSet(tick(fight('Orange Tabby', { features: ['gear'] }), 500)), 500));
    expect(s.combo).toBe(2);
    expect(tick(s, 7000).combo).toBe(0);
  });

  it('Panda — Last Stand deals 2× damage while at 1 heart (and 1× above 1 heart)', () => {
    let s = fight('Panda', { features: ['hearts', 'gear'] });
    expect(s.waveShields).toBe(0);
    // Above 1 heart: normal 1× damage (6 * 5 = 30)
    let before = s.foeHp;
    s = playSet(s);
    expect(before - s.foeHp).toBe(6 * 5);
    // Drop down to 1 heart via misses
    while (s.hearts! > 1) s = miss(s);
    expect(s.hearts).toBe(1);
    // At 1 heart: exact 2× damage (6 * 2 * 5 = 60)
    before = s.foeHp;
    s = playSet(s);
    expect(before - s.foeHp).toBe(12 * 5);
    expect(eventsOf(s, 'last_stand').length).toBeGreaterThanOrEqual(1);
    // Healing above 1 heart turns Last Stand back off (1× damage)
    s = { ...s, hearts: 2 };
    before = s.foeHp;
    s = playSet(s);
    expect(before - s.foeHp).toBe(6 * 5);
  });

  it('Emperor Penguin — Patience rewards slow Sets (+15 at 4s+); Deep Freeze stops the clock on Rainbows (2.5s)', () => {
    let s = tick(fight('Emperor Penguin', { level: testLevel({ rules: { timer: 120 } }), features: ['hearts', 'gear'] }), 5000, 500);
    let before = s.foeHp;
    s = playSet(s);
    expect(before - s.foeHp).toBe(21 * 5);
    before = s.foeHp;
    expect(before - playSet(tick(s, 1000)).foeHp).toBe(6 * 5);

    let r = fight('Emperor Penguin', { level: testLevel({ rules: { timer: 120 } }), features: ['hearts', 'gear', 'rainbow'], seed: 3 });
    for (let i = 0; i < 40 && !findSet(r, set => isRainbow(set, r.attributes)); i++) r = playSet(r);
    r = playSet(r, findSet(r, set => isRainbow(set, r.attributes))!);
    expect(r.frozenMs).toBe(2500);
    const t = r.timeLeft;
    r = tick(r, 2500, 500);
    expect(r.timeLeft).toBe(t);
    expect(tick(r, 1000, 500).timeLeft).toBeLessThan(t!);
  });

  it.each([6, 11, 21, 34])('Corgi — every 5th Set re-deals a clean board (seed %i)', seed => {
    let s = fight('Corgi', { seed });
    for (let i = 0; i < 4; i++) s = playSet(s);
    expect(s.passive.zoomiesIn).toBe(1);
    const set = findSet(s)!;
    const others = s.board.filter(c => !set.some(x => x.id === c.id) && (c.health ?? 1) <= 1).map(c => c.id);
    s = playSet(s, set);
    expect([eventsOf(s, 'redeal').length, s.board.some(c => others.includes(c.id)), s.board.some(c => c.isDud || c.isFaceDown), hasAnySet(s.board, s.attributes), s.passive.zoomiesIn]).toEqual([1, false, false, true, 5]);
  });

  it('Corgi — Fetch brings a new power card when one is matched', () => {
    let s = fight('Corgi', { features: ['gear', 'power'] });
    for (let i = 0; i < 30 && !findSet(s, set => set.some(c => (c.bonusPoints ?? 0) > 0)); i++) s = playSet(s);
    const set = findSet(s, x => x.some(c => (c.bonusPoints ?? 0) > 0))!;
    const ids = new Set(set.map(c => c.id));
    const powerOthers = (st: RunState) => st.board.filter(c => (c.bonusPoints ?? 0) > 0 && !ids.has(c.id)).length;
    const before = powerOthers(s);
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(c => ({ cardId: c.id, points: 2 + (c.bonusPoints ?? 0) })) });
    expect(eventsOf(s, 'fetch').length).toBeGreaterThan(0);
    expect(powerOthers(s)).toBe(before + 1);
  });

  it('Axolotl — every 6th Set scoops a free Set (no move spent, not counted toward the next scoop)', () => {
    let s = fight('Axolotl', { level: testLevel({ rules: { moves: 30 } }) });
    for (let i = 0; i < 5; i++) s = playSet(s);
    expect(s.matches).toBe(5);
    s = playSet(s);
    expect([s.matches, s.movesLeft, eventsOf(s, 'scoop').length, s.passive.scoopIn, hasAnySet(s.board, s.attributes)]).toEqual([7, 24, 1, 6, true]);
  });

  it('Axolotl — Tidal Counter widens Perfect Parry, adds splash damage, and surges Big Scoop on Counter', () => {
    const parryLevel = testLevel({ foes: [{ name: 'Tidal Dummy', hp: 200_000, parry: { attackName: 'Wave Test', icon: 'lorc/sword-clash', counter: { kind: 'any' }, cooldownMs: 5000, windupMs: 12000, perfectWindowMs: 3000, penalty: 'heart' } }] });
    let s = tick(fight('Axolotl', { level: parryLevel }), 5000, 500);
    expect([s.parry?.phase, s.parry?.effectivePerfectWindowMs]).toEqual(['windup', 4050]);
    s = { ...s, passive: { ...s.passive, scoopIn: 3 } };
    const before = s.matches;
    s = playSet(s);
    expect([s.parry?.phase, s.passive.tidalCounters, eventsOf(s, 'scoop').length, s.matches]).toEqual(['calm', 1, 1, before + 2]);
    expect(eventsOf(s, 'tidal_counter').length).toBeGreaterThanOrEqual(1);
    expect(s.log.some(e => e.set?.flatItems?.some(i => i.label === 'Tidal Counter' && i.amount === 8))).toBe(true);
  });
});

describe('progression', () => {
  it('every star on every level pays coins, rising with the stars', () => {
    for (const l of LEVELS) {
      const { star1, star2, star3 } = l.rewards;
      expect(star1.coins).toBeGreaterThan(0);
      expect(star2.coins).toBeGreaterThanOrEqual(star1.coins);
      expect(star3.coins).toBeGreaterThanOrEqual(star2.coins);
    }
  });

  it('all campaign secret branches open via their parent level’s designated objective and never block the main path', () => {
    const elite = getLevel('3-3E'), parent = getLevel(elite.branchOf!);
    const eliteReq = branchUnlockChallenge(elite)!;
    let save = createNewSave();
    for (const l of MAIN_LEVELS.slice(0, MAIN_LEVELS.indexOf(parent))) save = applyLevelResult(save, l, 10, 0).save;
    save = applyLevelResult(save, parent, 0, 0, undefined, { cleared: true, completedChallengeIds: [] }).save;
    expect(getLockReason(save, elite)).toEqual({ kind: 'branch', parentId: parent.id, need: 1, challengeId: eliteReq.id, challengeTitle: eliteReq.title });
    expect(isLevelUnlocked(applyLevelResult(save, parent, 0, 0, undefined, { cleared: true, completedChallengeIds: [eliteReq.id] }).save, elite)).toBe(true);

    const trial = getLevel('1-5F'), trialParent = getLevel(trial.branchOf!);
    const trialReqId = branchUnlockChallengeId(trial)!;
    let trialSave = createNewSave();
    for (const l of MAIN_LEVELS.slice(0, MAIN_LEVELS.indexOf(trialParent) + 1)) trialSave = applyLevelResult(trialSave, l, 0, 0, undefined, { cleared: true, completedChallengeIds: [] }).save;
    expect(isLevelUnlocked(trialSave, trial)).toBe(false);
    // Opens by completing 1-6's designated objective without needing Sly Fox unlocked
    expect(isLevelUnlocked(applyLevelResult(trialSave, trialParent, 0, 0, undefined, { cleared: true, completedChallengeIds: [trialReqId] }).save, trial)).toBe(true);
  });

  it('levels unlock in order', () => {
    let save = createNewSave();
    expect(isLevelUnlocked(save, MAIN_LEVELS[1])).toBe(false);
    save = applyLevelResult(save, MAIN_LEVELS[0], 1, 0).save;
    expect([isLevelUnlocked(save, MAIN_LEVELS[1]), totalStars(save)]).toEqual([true, 1]);
  });
});
