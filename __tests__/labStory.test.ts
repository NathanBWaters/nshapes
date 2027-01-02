/** The fight tells its story: whatever changes a Match is seen, named and heard, and the beats add up to the hit. */
import * as fs from 'fs';
import * as path from 'path';
import { CUE_NAMES } from '@/audio/band';
import { auditStory, storySubjects } from '@/lab/balance/storyAudit';
import { comboAt, sayStep } from '@/lab/combo';
import { createLabRunForFighter, findValidLabSets, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { stepCues } from '@/lab/stepSound';
import { giverOf, landsOf, replaceStepDamageText, STORY_CARDS, storyOf, tellChain, whoIs, type StoryPart } from '@/lab/story';
import type { ChainStep } from '@/lab/types';

jest.setTimeout(60_000);

/** They work in the Shop, between floors, or at a moment an ordinary Set does not bring. */
const NOT_ON_A_SET = new Set([
  'fighter:Orange Tabby', 'weapon:field-stone',
  ...['lucky-clover', 'sticky-shrapnel', 'coupon-clip', 'loaded-dice', 'overheal-cannon', 'piggy-bank', 'lucky-bunny', 'bone-dice', 'cursed-hook', 'treasure-map',
    'tardigrade-shell', 'amber-hammer', 'double-dip-sap', 'smelt-hammer', 'color-waltz', 'count-cadence', 'clean-floor', 'phoenix-feather', 'dread-banner', 'silver-bullet',
    'duplicator-mirror', 'trait-sculptor', 'miracle-fertilizer', 'harvest-scythe', 'kintsugi-gold', 'slim-deck-blade', 'nine-lives', 'black-market',
    'master-anvil', 'five-star-genius'].map(id => `relic:${id}`),
]);

const step = (over: Partial<ChainStep>): ChainStep => ({
  id: 'x', kind: 'match', sourceRef: 'board', sourceName: 'Set', icon: 'lorc/crossed-swords', accent: '#000', causeText: '', badge: '',
  damageDelta: 0, coinsDelta: 0, affectedSlots: [0, 1, 2], vfx: 'ring', sound: 'match', ...over,
});

describe('every hero, weapon, union, item and deck card', () => {
  const rows = storySubjects().map(s => auditStory(s, 60));

  it('never changes the number unseen', () => expect(rows.filter(r => r.hidden > 0.05).map(r => r.id)).toEqual([]));
  it('says something whenever it goes off', () => expect(rows.filter(r => r.mute.length > 0).map(r => `${r.id}: ${r.mute.join(', ')}`)).toEqual([]));
  it('has no reason missing from the sum', () => expect(rows.filter(r => r.off > 0).map(r => `${r.id}: ${r.examples.join(' / ')}`)).toEqual([]));
  it('gets its seat above the number', () => {
    // Too rare for 60 Sets: these get a longer look.
    const unseen = rows.filter(r => r.seat === 0 && !NOT_ON_A_SET.has(r.id)).map(r => r.id);
    expect(storySubjects().filter(s => unseen.includes(s.id)).filter(s => auditStory(s, 480).seat === 0).map(s => s.id)).toEqual([]);
  });
});

describe('a hit told in beats', () => {
  const parts: StoryPart[] = [{ ref: 'card:spots', add: 20 }, { ref: 'relic:glass-furnace', mult: 1.75 }, { ref: 'card:count', mult: 2 }, { ref: 'card:glass', mult: 0.5 }, { ref: 'card:crit', mult: 2, say: 'CRIT ×2' }];
  const hit = step({ damageDelta: 112, isCrit: true, story: storyOf(12, parts, 112) });
  const told = tellChain([hit]);

  it('adds first, then takes prices, then multiplies, and the crit comes last', () => {
    expect(told.map(sayStep)).toEqual(['+12', '+20', '−50%', '×2', '×1.75', 'CRIT ×2']);
    expect(told.reduce((sum, s) => sum + s.damageDelta, 0)).toBe(112);
  });
  it('reaches the foe once, all of it, on the last beat', () => {
    expect(told.map(landsOf)).toEqual([0, 0, 0, 0, 0, 112]);
  });
  it('keeps under each seat what it did', () => {
    const end = comboAt(told, told.length - 1);
    expect(end.seats.map(s => s.did)).toEqual(['+12', '+20', '−50%', '×2', '×1.75', '×2']);
  });
  it('leaves a hit without reasons as it is', () => expect(tellChain([step({ damageDelta: 12 })])).toEqual([step({ damageDelta: 12 })]));
});

it('has a name, a picture and a sentence for everything on the cards', () => {
  for (const id of STORY_CARDS) expect(whoIs(`card:${id}`)).toEqual(expect.objectContaining({ name: expect.any(String), icon: expect.any(String), does: expect.any(String) }));
});

it('only plays sounds the band knows', () => {
  const sounds: ChainStep['sound'][] = ['match', 'blast', 'fire', 'laser', 'ricochet', 'link', 'coin', 'rainbow', 'clarity', 'shield', 'drum', 'echo', 'holo', 'luck', 'anvil', 'fighter', 'heal', 'time', 'pinata', 'pinataBreak', 'grow', 'stamp', 'free', 'boost', 'price', 'crit'];
  for (const sound of sounds) for (const { cue } of stepCues(step({ sound }), false)) expect(CUE_NAMES).toContain(cue);
  expect(stepCues(step({ kind: 'boost', sound: 'boost', damageDelta: 5, lands: 50 }), false).map(c => c.cue)).toEqual(['multSlam']);
});

it('counts every Fire for Eternal Flame, whoever is shown for it', () => {
  const run = { ...createLabRunForFighter('Panda', 7, { difficulty: 'standard' }), floor: 4, weapons: [], weaponSlots: undefined, relics: ['speed-sparks', 'eternal-flame'], coins: 0 };
  let { run: r, fight } = startLabFloor(run);
  let burned = false;
  for (let i = 0; i < 40 && !burned; i++) {
    const set = findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 })[0];
    if (!set) break;
    const res = resolveLabMatch(r, { ...fight, foeHp: 9e8, foeMaxHp: 9e8, elapsedMs: fight.elapsedMs + 1500, timeLeftMs: 50_000 }, set);
    burned = res.steps.some(s => s.kind === 'fire' && s.sourceRef === 'relic:eternal-flame');
    r = res.run;
    fight = res.fight;
  }
  expect(burned).toBe(true);
});

describe('Round 3 live causeText, badge & giverOf hygiene', () => {
  it('never emits raw → arrows in live causeText or forbidden CLIMB! badges in engine.ts / bigBrainEngine.ts', () => {
    const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'lab', 'engine.ts'), 'utf8');
    const bbSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'lab', 'bigBrainEngine.ts'), 'utf8');
    const arrowCauseLines = [...engineSrc.split('\n'), ...bbSrc.split('\n')].filter(
      line => /causeText\s*:/.test(line) && line.includes('→')
    );
    expect(arrowCauseLines).toEqual([]);
    expect(engineSrc).not.toContain('CLIMB!');
    expect(bbSrc).not.toContain('CLIMB!');
  });

  it('registers CARDS.chest, uses lorc/cycle on CARDS.replay, and guards prism-compass:A & coin-threshold givers', () => {
    expect(STORY_CARDS).toContain('chest');
    expect(whoIs('card:chest')?.icon).toBe('lorc/locked-chest');
    expect(whoIs('card:replay')?.icon).toBe('lorc/cycle');

    const base = createLabRunForFighter('Corgi', 901);
    const started = startLabFloor({
      ...base,
      weapons: ['prism-compass'],
      evolvedWeapons: ['prism-compass'],
      evolvedBranches: { 'prism-compass': 'A' },
      relics: ['chain-reaction', 'powder-purse'],
      attrs: { ...base.attrs, bonusEchoPct: 0, chainReactionEchoPct: 15, uniqueCount: 0, totalCoinsEarned: 80 },
    });
    // prism-compass:A must NOT steal Echo credit when uniqueCount === 0 (echo came from chain-reaction)
    expect(giverOf('echo', 0, started.run, started.fight, id => started.run.weapons.includes(id))).toBe('relic:chain-reaction');
    // chain-reaction must NOT steal Echo credit from prism-compass:A when chainReactionEchoPct === 0
    const compassOnly = startLabFloor({
      ...base,
      weapons: ['prism-compass'],
      evolvedWeapons: ['prism-compass'],
      evolvedBranches: { 'prism-compass': 'A' },
      relics: ['chain-reaction'],
      attrs: { ...base.attrs, bonusEchoPct: 15, chainReactionEchoPct: 0, uniqueCount: 1 },
    });
    expect(giverOf('echo', 0, compassOnly.run, compassOnly.fight, id => compassOnly.run.weapons.includes(id))).toBe('weapon:prism-compass');
    // powder-purse must respect startOfSetTotalCoins snapshot (< 60 -> not credited!)
    expect(
      giverOf('blast', 0, started.run, started.fight, id => started.run.weapons.includes(id), { coinsEarnedSnapshot: 40 })
    ).not.toBe('relic:powder-purse');
  });
});

describe('Round 10 story & attribution fixes', () => {
  it('unit-safe replaceStepDamageText & tellChain preserve coins, Bolt growth, clock & prefix numbers', () => {
    expect(
      replaceStepDamageText('3 bolts: +10 damage (+6 Bolt all climb) & +10 coins!', 10, 5)
    ).toBe('3 bolts: +5 damage (+6 Bolt all climb) & +10 coins!');
    expect(replaceStepDamageText('+10 · +10¢', 10, 5)).toBe('+5 · +10¢');
    expect(
      replaceStepDamageText('3 bolts grew Bolt damage by +5 and dealt +5 damage!', 5, 3)
    ).toBe('3 bolts grew Bolt damage by +5 and dealt +3 damage!');
    expect(replaceStepDamageText('3 bolts: +100 damage & +10 coins!', 10, 5)).toBe(
      '3 bolts: +100 damage & +10 coins!'
    );

    const staticStep = step({
      kind: 'bolt',
      sourceRef: 'relic:static-mint',
      sourceName: 'Static Coin',
      causeText: '3 bolts: +10 damage (+6 Bolt all climb) & +10 coins!',
      badge: '+10 · +10¢',
      damageDelta: 10,
      coinsDelta: 10,
      story: storyOf(5, [{ ref: 'relic:storm-capacitor', mult: 2 }], 10),
    });
    const told = tellChain([staticStep]);
    expect(told[0].causeText).toBe('3 bolts: +5 damage (+6 Bolt all climb) & +10 coins!');
    expect(told[0].badge).toBe('+5 · +10¢');
  });

  it('tellBolt on Crafty Platypus + storm-capacitor keeps Beat-1 causeText aligned with badge & story.from', () => {
    const platBase = createLabRunForFighter('Crafty Platypus', 10060, { difficulty: 'standard' });
    const started = startLabFloor(
      {
        ...platBase,
        weapons: ['overvolt-coil'],
        weaponSlots: [{ uid: 'w-ov', id: 'overvolt-coil', level: 1 }],
        relics: ['storm-capacitor'],
      },
      { foeMaxHpOverride: 99999 }
    );
    const board = started.fight.board.map((c, i) =>
      i < 3
        ? { ...c, shape: 'squiggle' as const, color: (['red', 'green', 'purple'] as const)[i], material: 'paper' as const, isWild: false, wildMask: undefined, locked: false, frozen: 0, isCrystalLocked: false }
        : c
    );
    const res = resolveLabMatch(
      started.run,
      { ...started.fight, board, activeAttributes: ['shape', 'color'], baseAttributes: ['shape', 'color'] },
      [board[0], board[1], board[2]]
    );
    const told = tellChain(res.steps, res.run);
    const boltBeat1 = told.find(s => s.kind === 'bolt' && s.sourceRef === 'weapon:overvolt-coil');
    expect(boltBeat1).toBeDefined();
    expect(boltBeat1!.causeText).toContain(`+${boltBeat1!.damageDelta} damage`);
    expect(boltBeat1!.badge).toContain(`+${boltBeat1!.damageDelta}`);
  });

  it('giverOf isolates union-zenith-prism laser credit via zenithPrismLaserPct (zero bleed with prism-compass)', () => {
    const base = createLabRunForFighter('Corgi', 10061, { difficulty: 'standard' });
    // Prism Compass grew +15% Laser while Zenith Prism has 0 triggers -> Zenith Prism must NOT steal Laser credit!
    const compassOnly = startLabFloor({
      ...base,
      weapons: ['prism-compass'],
      relics: ['union-zenith-prism'],
      attrs: { ...base.attrs, bonusLaserPct: 15, zenithPrismLaserPct: 0, uniqueCount: 1 },
    });
    expect(
      giverOf('laser', 1, compassOnly.run, compassOnly.fight, id => compassOnly.run.weapons.includes(id))
    ).toBe('weapon:prism-compass');

    // Zenith Prism grew +15% Laser while Prism Compass has 0 triggers -> Prism Compass must NOT steal Laser credit!
    const zenithOnly = startLabFloor({
      ...base,
      weapons: ['prism-compass'],
      relics: ['union-zenith-prism'],
      attrs: { ...base.attrs, bonusLaserPct: 15, zenithPrismLaserPct: 15, uniqueCount: 1 },
    });
    expect(
      giverOf('laser', 0, zenithOnly.run, zenithOnly.fight, id => zenithOnly.run.weapons.includes(id))
    ).toBe('relic:union-zenith-prism');
  });
});
