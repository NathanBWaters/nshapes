/** The fight tells its story: whatever changes a Set is seen, named and heard, and the beats add up to the hit. */
import { CUE_NAMES } from '@/audio/band';
import { auditStory, storySubjects } from '@/lab/balance/storyAudit';
import { comboAt, sayStep } from '@/lab/combo';
import { createLabRunForFighter, findValidLabSets, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { stepCues } from '@/lab/stepSound';
import { landsOf, STORY_CARDS, storyOf, tellChain, whoIs, type StoryPart } from '@/lab/story';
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
