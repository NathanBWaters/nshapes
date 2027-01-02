/**
 * Round 9 side fixes outside engine.ts: deck crafts & Copy hazards, Dare chest fallback, beat words, combo seats,
 * Snowball `:B` growth, wild traits in `checkSet`, and Auto-Buy routing.
 */
import {
  applyMirrorStampCopy,
  applyShopCraftAction,
  buildClonedDeckCardTemplate,
  isDeckCardBoltForgeEligible,
  isDeckCardBuffEligible,
  isDeckCardPopOffStampEligible,
  isDeckCardRepaintEligible,
  isDeckCardStickyEligible,
  type LabBoardCard,
  type ShopCraftAction,
} from '@/lab/deckEngine';
import {
  createCrimsonDareRuntimeState,
  dareChestFallbackCoins,
  resolveCrimsonDareOnMatch,
} from '@/lab/bigBrainEngine';
import { giverOf, storyOf, tellChain } from '@/lab/story';
import { comboAt } from '@/lab/combo';
import { LAB_GROWS } from '@/lab/growth';
import { checkSet } from '@/lab/setCheck';
import { atLv, WEAPON_UPGRADES } from '@/lab/weaponUpgrades';
import { getAutoBuyBuildIdentity, scoreAutoBuyOffer } from '@/lab/autoBuy';
import { advanceAfterLabFloorWin, createLabRunForFighter, startLabFloor } from '@/lab/engine';
import type { ChainStep, LabDeckCard, LabRunState, LabShopOffer } from '@/lab/types';

jest.setTimeout(60_000);

const deckCard = (id: string, over: Partial<LabDeckCard> = {}): LabDeckCard => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
  material: 'paper',
  ...over,
});

/** 27 distinct plain cards so the 40% identical-DNA cap never blocks a craft. */
const plainDeck = (): LabDeckCard[] => {
  const shapes = ['oval', 'diamond', 'squiggle'] as const;
  const colors = ['red', 'green', 'purple'] as const;
  const numbers = [1, 2, 3] as const;
  const out: LabDeckCard[] = [];
  for (const shape of shapes) for (const color of colors) for (const number of numbers) {
    out.push(deckCard(`d-${shape}-${color}-${number}`, { shape, color, number }));
  }
  return out;
};

const craft = (deck: LabDeckCard[], action: ShopCraftAction) => applyShopCraftAction(deck, [], action, () => 0.3);

describe('1. Copy (clone template) never clones fight hazards', () => {
  const board: LabBoardCard = {
    id: 'live-1', shape: 'oval', color: 'red', number: 1, shading: 'solid',
    isTrapSpike: true, isCursedChest: true, isBombedChest: true, isTrapBomb: true,
  } as LabBoardCard;

  it('strips a board-only Spike and every Dare chest', () => {
    const t = buildClonedDeckCardTemplate({ boardCard: board, canonical: deckCard('c'), activeAttributes: ['color', 'shape'], simplifiedTrait: null });
    const raw = t as Record<string, unknown>;
    for (const flag of ['isTrapSpike', 'isCursedChest', 'isBombedChest', 'isTrapBomb']) expect(raw[flag]).toBeUndefined();
  });

  it('keeps a Spike that is permanent in the deck', () => {
    const t = buildClonedDeckCardTemplate({ boardCard: board, canonical: deckCard('c', { isTrapSpike: true, isCursedChest: true }), activeAttributes: ['color'], simplifiedTrait: null });
    expect(t.isTrapSpike).toBe(true);
    expect(t.isCursedChest).toBeUndefined();
  });
});

describe('2. Sticky Coat eligibility', () => {
  it('predicate skips Steel, Chrysalis, Spikes, Dare chests and full cards', () => {
    expect(isDeckCardStickyEligible(deckCard('a'))).toBe(true);
    for (const over of [
      { material: 'steel' as const }, { isChrysalis: true }, { isTrapSpike: true }, { isCursedChest: true }, { isBombedChest: true }, { stickyCharges: 2 },
    ]) expect(isDeckCardStickyEligible(deckCard('a', over))).toBe(false);
    expect(isDeckCardStickyEligible(deckCard('a', { stickyCharges: 2 }), 3)).toBe(true);
  });

  it('sticky_coat never coats a Chrysalis or hazard card', () => {
    const deck = [
      deckCard('chrys', { isChrysalis: true }), deckCard('spike', { shape: 'diamond', isTrapSpike: true }),
      deckCard('curse', { color: 'green', isCursedChest: true }), deckCard('bomb', { number: 2, isBombedChest: true }),
      deckCard('ok', { shading: 'open' }),
    ];
    const res = craft(deck, { kind: 'sticky_coat', count: 7 });
    expect(res.affectedCardIds).toEqual(['ok']);
    const targeted = craft(deck, { kind: 'sticky_coat', count: 7, targetCardIds: ['chrys', 'spike', 'curse', 'bomb'] });
    expect(targeted.applied).toBe(false);
  });
});

describe('3. Copy keeps hazards in place; buffs skip Spikes; repaints skip Steel & Wild', () => {
  it('applyMirrorStampCopy keeps the target’s hazards and never copies the source’s', () => {
    const deck = [
      deckCard('src', { shape: 'diamond', color: 'purple', holo: true, isTrapSpike: true, isCursedChest: true }),
      deckCard('dst', { isBombedChest: true }),
      ...plainDeck().slice(0, 10),
    ];
    const res = applyMirrorStampCopy(deck, 'src', 'dst');
    expect(res.copied).toBe(true);
    const dst = res.deck.find(c => c.id === 'dst')!;
    expect(dst.holo).toBe(true);
    expect(dst.shape).toBe('diamond');
    expect(dst.isTrapSpike).toBeUndefined();
    expect(dst.isCursedChest).toBeUndefined();
    expect(dst.isBombedChest).toBe(true);
  });

  it('every beneficial card buff skips Spiked cards', () => {
    const deck = [deckCard('spike', { isTrapSpike: true }), deckCard('ok', { shape: 'diamond' })];
    const actions: ShopCraftAction[] = [
      { kind: 'mark_coat', count: 6 }, { kind: 'gold_dip', count: 4 }, { kind: 'gold_bonus', count: 2 },
      { kind: 'glass_coat', count: 6 }, { kind: 'steel_forge', count: 2, targetCardIds: ['spike', 'ok'] },
      { kind: 'wild_stamp', count: 2, trait: 'color' }, { kind: 'retrigger_pack', stamps: 3 },
      { kind: 'pop_off_stamp', stamp: 'prism_splitter', count: 2 },
    ];
    for (const action of actions) {
      const res = craft(deck, action);
      expect({ kind: action.kind, hit: res.affectedCardIds.includes('spike') }).toEqual({ kind: action.kind, hit: false });
      expect(res.affectedCardIds).toContain('ok');
    }
    expect(isDeckCardBuffEligible(deckCard('x', { isTrapSpike: true }))).toBe(false);
    expect(isDeckCardBuffEligible(deckCard('x', { material: 'steel' }))).toBe(false);
  });

  it('mirror_stamp skips Dare chests', () => {
    expect(isDeckCardPopOffStampEligible(deckCard('x', { isCursedChest: true }), 'mirror_stamp')).toBe(false);
    expect(isDeckCardPopOffStampEligible(deckCard('x', { isBombedChest: true }), 'mirror_stamp')).toBe(false);
    expect(isDeckCardPopOffStampEligible(deckCard('x', { isCursedChest: true }), 'prism_splitter')).toBe(true);
    const deck = [deckCard('curse', { isCursedChest: true }), deckCard('ok', { shape: 'diamond' })];
    expect(craft(deck, { kind: 'pop_off_stamp', stamp: 'mirror_stamp', count: 2 }).affectedCardIds).toEqual(['ok']);
  });

  it('repaint_8_trait skips Steel and cards Wild on that trait', () => {
    expect(isDeckCardRepaintEligible(deckCard('x', { material: 'steel' }), 'color')).toBe(false);
    expect(isDeckCardRepaintEligible(deckCard('x', { wildMask: { color: true } }), 'color')).toBe(false);
    expect(isDeckCardRepaintEligible(deckCard('x', { wildMask: { color: true } }), 'shape')).toBe(true);
    const deck = [...plainDeck()];
    deck[0] = { ...deck[0], material: 'steel' };
    deck[1] = { ...deck[1], wildMask: { color: true } };
    const res = craft(deck, { kind: 'repaint_8_trait', trait: 'color', value: 'purple', count: 27 });
    expect(res.applied).toBe(true);
    expect(res.affectedCardIds).not.toContain(deck[0].id);
    expect(res.affectedCardIds).not.toContain(deck[1].id);
  });

  it('repaint_8_bolts skips Steel and Shape-Wild cards', () => {
    expect(isDeckCardBoltForgeEligible(deckCard('x', { material: 'steel' }))).toBe(false);
    expect(isDeckCardBoltForgeEligible(deckCard('x', { wildMask: { shape: true } }))).toBe(false);
    expect(isDeckCardBoltForgeEligible(deckCard('x', { wildMask: { color: true } }))).toBe(true);
    const deck = [...plainDeck()];
    deck[0] = { ...deck[0], material: 'steel' };
    deck[1] = { ...deck[1], wildMask: { shape: true } };
    const res = craft(deck, { kind: 'repaint_8_bolts', count: 27 });
    expect(res.applied).toBe(true);
    expect(res.affectedCardIds).not.toContain(deck[0].id);
    expect(res.affectedCardIds).not.toContain(deck[1].id);
  });
});

describe('4. Dare chest overflow pays the Treasure Map bonus', () => {
  const setup = (difficulty: 'standard' | 'challenging') => {
    const base = createLabRunForFighter('Corgi', 9191, { difficulty });
    const started = startLabFloor({ ...base, weapons: [], relics: ['treasure-map', 'treasure-map'] });
    const run: LabRunState = {
      ...started.run,
      relics: ['treasure-map', 'treasure-map'],
      pendingTreasure: { id: 'waiting' } as unknown as LabRunState['pendingTreasure'],
    };
    return { run, fight: started.fight };
  };

  it('helper: 25¢ + 20¢ per Treasure Map', () => {
    expect(dareChestFallbackCoins({ relics: [] })).toBe(25);
    expect(dareChestFallbackCoins({ relics: ['treasure-map', 'x', 'treasure-map'] })).toBe(65);
  });

  it('Hourglass Hoard chest with a chest already waiting pays +65¢ with 2 Treasure Maps', () => {
    const { run, fight } = setup('standard');
    const board = fight.board.map((c, i) => (i === 0 ? { ...c, isCursedChest: true } : c));
    const res = resolveCrimsonDareOnMatch(
      { ...run, activeDares: ['hourglass_hoard'] },
      { ...fight, board },
      createCrimsonDareRuntimeState(),
      { matchedSlots: [0, 1, 2], matchedCards: [board[0], board[1], board[2]], heroId: 'Corgi' },
      'standard'
    );
    expect(res.run.coins - run.coins).toBe(65);
  });

  it('Bombed Chest with a chest already waiting pays +65¢ with 2 Treasure Maps', () => {
    const { run, fight } = setup('challenging');
    const board = fight.board.map((c, i) => (i === 0 ? { ...c, isBombedChest: true, isTrapBomb: true } : c));
    const rt = { ...createCrimsonDareRuntimeState(), bombedChest: { slot: 0, cardId: board[0].id, armedAtMs: 0, fuseMs: 30_000 } };
    const res = resolveCrimsonDareOnMatch(
      run,
      { ...fight, board },
      rt,
      { matchedSlots: [0, 1, 2], matchedCards: [board[0], board[1], board[2]], heroId: 'Corgi' },
      'challenging'
    );
    expect(res.run.coins - run.coins).toBe(65);
  });
});

const step = (over: Partial<ChainStep>): ChainStep => ({
  id: 'x', kind: 'match', sourceRef: 'board', sourceName: 'Set', icon: 'lorc/crossed-swords', accent: '#000', causeText: '', badge: '',
  damageDelta: 0, coinsDelta: 0, affectedSlots: [0, 1, 2], vfx: 'ring', sound: 'match', ...over,
});

describe('5. story.ts', () => {
  it('Beat 1 words show the damage before the boosts, plain and with commas', () => {
    const hit = step({
      sourceRef: 'relic:double-dip-sap', causeText: 'Sticky popped: +4,500 damage and +10¢', badge: '+4,500 · +10¢', damageDelta: 4500,
      story: storyOf(1500, [{ ref: 'fighter:Crafty Platypus', mult: 3, say: '×3' }], 4500),
    });
    const [first] = tellChain([hit]);
    expect(first.damageDelta).toBe(1500);
    expect(first.causeText).toBe('Sticky popped: +1,500 damage and +10¢');
    expect(first.badge).toBe('+1,500 · +10¢');
    const small = tellChain([step({ causeText: 'Hit +210 damage', badge: '+210', damageDelta: 210, story: storyOf(70, [{ ref: 'fighter:Crafty Platypus', mult: 3 }], 210) })])[0];
    expect(small.causeText).toBe('Hit +70 damage');
    expect(small.badge).toBe('+70');
  });

  it('Zenith Prism gives the Laser chance once there is a Nothing-the-same Match, not a Rainbow', () => {
    const base = createLabRunForFighter('Corgi', 77, { difficulty: 'standard' });
    const started = startLabFloor({ ...base, weapons: [] });
    // Storm Capacitor sits before Zenith Prism on the fallback list, so it shows whenever Zenith's strict check fails.
    const run: LabRunState = { ...started.run, weapons: [], weaponSlots: [], relics: ['union-zenith-prism', 'storm-capacitor'] };
    const withUnique = { ...run, attrs: { ...run.attrs, bonusLaserPct: 10, rainbowCount: 0, uniqueCount: 2 } };
    expect(giverOf('laser', 0, withUnique, started.fight, () => false)).toBe('relic:union-zenith-prism');
    const rainbowsOnly = { ...run, attrs: { ...run.attrs, bonusLaserPct: 10, rainbowCount: 5, uniqueCount: 0 } };
    expect(giverOf('laser', 0, rainbowsOnly, started.fight, () => false)).toBe('relic:storm-capacitor');
  });
});

describe('6. combo.ts: an item’s own boost stays its damage', () => {
  it('counts a same-source boost child toward the seat', () => {
    const hit = step({
      id: 'hit-1', sourceRef: 'weapon:snowball', sourceName: 'Snowball', damageDelta: 300,
      story: storyOf(100, [{ ref: 'weapon:snowball', mult: 3, say: '×3' }], 300),
    });
    const told = tellChain([hit]);
    expect(told.map(s => s.id)).toEqual(['hit-1', 'hit-1-b0']);
    const end = comboAt(told, told.length - 1);
    expect(end.seats).toHaveLength(1);
    expect(end.seats[0].damage).toBe(300);
    expect(end.seats[0].did).toBe('+300');
  });

  it('a boost from someone else still is not damage of its own', () => {
    const told = tellChain([step({ id: 'h', damageDelta: 200, story: storyOf(100, [{ ref: 'card:count', mult: 2 }], 200) })]);
    const end = comboAt(told, told.length - 1);
    expect(end.seats.find(s => s.ref === 'board')!.damage).toBe(100);
    expect(end.seats.find(s => s.ref === 'card:count')!.damage).toBe(0);
  });
});

describe('7. growth.ts: Snowball :B damage is told ×evoBHitMult', () => {
  it('kept and live both multiply the grown Snowball damage on branch B', () => {
    const g = LAB_GROWS.find(x => x.id === 'damage')!;
    const base = createLabRunForFighter('Corgi', 5, { difficulty: 'standard' });
    const run: LabRunState = {
      ...base,
      weapons: ['snowball'],
      weaponSlots: [{ uid: 'ws-0', id: 'snowball', level: 3 }],
      evolvedWeapons: ['snowball'],
      evolvedBranches: { snowball: 'B' },
      attrs: { ...base.attrs, bonusBaseDmg: 0, snowballDmg: 100, frostbiteShivDmg: 0 },
    };
    const mult = atLv(WEAPON_UPGRADES.snowball.evoBHitMult, 3);
    expect(g.kept(run)).toBe(Math.round(100 * mult));
    const stats = { bonusBaseDmg: 0, snowballDmg: 100, frostbiteShivDmg: 0 } as Parameters<typeof g.live>[0];
    expect(g.live(stats, run)).toBe(Math.round(100 * mult));
    const runA: LabRunState = { ...run, evolvedBranches: { snowball: 'A' } };
    expect(g.kept(runA)).toBe(100);
    expect(g.live(stats, runA)).toBe(100);
  });
});

describe('8. setCheck.ts: wild traits fit anything', () => {
  const c = (color: string, over: Record<string, unknown> = {}) =>
    ({ color, shape: 'oval', number: 1, shading: 'solid', ...over }) as Parameters<typeof checkSet>[0][number];

  it('a Color-Wild card completes a valid Match instead of breaking it', () => {
    const [line] = checkSet([c('red'), c('red'), c('green', { wildMask: { color: true } })], ['color']);
    expect(line.verdict).toBe('same');
    expect(line.values[2]).toBeNull();
  });

  it('a wildMask on another trait does not hide a broken color', () => {
    const [line] = checkSet([c('red'), c('red'), c('green', { wildMask: { shape: true } })], ['color']);
    expect(line.verdict).toBe('broken');
  });

  it('phantom overlay: on one trait when named, on all when not', () => {
    expect(checkSet([c('red'), c('red'), c('green', { phantomWildOverlay: true, phantomWildTrait: 'color' })], ['color'])[0].verdict).toBe('same');
    expect(checkSet([c('red'), c('red'), c('green', { phantomWildOverlay: true, phantomWildTrait: 'shape' })], ['color'])[0].verdict).toBe('broken');
    expect(checkSet([c('red'), c('red'), c('green', { phantomWildOverlay: true })], ['color'])[0].verdict).toBe('same');
  });
});

describe('9. Auto-Buy routing', () => {
  const makeShopRun = (
    fighter: Parameters<typeof createLabRunForFighter>[0],
    opts: { weapons?: string[]; relics?: string[]; coins?: number } = {}
  ): LabRunState => {
    const base = createLabRunForFighter(fighter, 4242, { difficulty: 'challenging' });
    const started = startLabFloor(base);
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    const weapons = opts.weapons ?? [];
    return {
      ...won,
      pendingTreasure: null,
      coins: opts.coins ?? 90,
      weapons,
      weaponSlots: weapons.map((id, i) => ({ uid: `ws-${i}-${id}`, id })),
      relics: opts.relics ?? [],
    };
  };
  const relic = (itemId: string): LabShopOffer => ({ id: `o-${itemId}`, kind: 'relic', itemId, rarity: 2, price: 20, sold: false });
  const weapon = (itemId: string): LabShopOffer => ({ id: `o-${itemId}`, kind: 'weapon', itemId, rarity: 2, price: 20, sold: false });
  const craftOffer = (itemId: string): LabShopOffer => ({ id: `o-${itemId}`, kind: 'craft', itemId, rarity: 1, price: 10, sold: false });

  it('(a) permanently Marked deck cards make Mark payoffs alive', () => {
    const run = makeShopRun('Corgi');
    const marked: LabRunState = { ...run, deck: (run.deck ?? []).map((d, i) => (i < 6 ? { ...d, marked: true } : d)) };
    expect(scoreAutoBuyOffer(marked, relic('mark-spread')).rejectReason).not.toBe('dead_relic');
  });

  it('(b) Color Waltz is a purist clash on Rainbow / Chameleon builds', () => {
    expect(scoreAutoBuyOffer(makeShopRun('Emperor Penguin'), relic('color-waltz')).rejectReason).toBe('purist_clash');
    expect(scoreAutoBuyOffer(makeShopRun('Ember Tiger'), relic('color-waltz')).rejectReason).toBe('purist_clash');
    expect(scoreAutoBuyOffer(makeShopRun('Corgi', { relics: ['rainbow-focus'] }), relic('color-waltz')).rejectReason).toBe('purist_clash');
    expect(scoreAutoBuyOffer(makeShopRun('Corgi', { relics: ['chameleon-crown'] }), relic('color-waltz')).rejectReason).toBe('purist_clash');
  });

  it('(c) Heavy Purse is never called an econ gem', () => {
    const res = scoreAutoBuyOffer(makeShopRun('Corgi'), relic('heavy-purse'));
    expect(res.meta?.reason).not.toBe('econ_gem');
  });

  it('(d) Pure Optics: a Blast weapon is never bought "for Blast"', () => {
    // Panda's 9-card board lets the board-shrinking Trash Compactor through to scoring.
    const run = makeShopRun('Panda', { weapons: ['prismatic-ray'], relics: ['pure-optics-rig'] });
    const res = scoreAutoBuyOffer(run, weapon('trash-compactor'));
    expect(res.meta).toBeDefined();
    expect(['blast', 'fire']).not.toContain(res.meta?.matchedLane);
  });

  it('(e) Golden Motherlode is never a Holo / Coin build', () => {
    const run: LabRunState = {
      ...makeShopRun('Panda', { weapons: ['golden-goose'], relics: ['pure-optics-rig'] }),
      weaponSlots: [{ uid: 'ws-0-golden-goose', id: 'golden-goose', level: 3 }],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'B' },
    };
    const identity = getAutoBuyBuildIdentity(run);
    expect(identity.lane).not.toBe('holo');
    expect(identity.lane).not.toBe('coins');
  });

  it('(f) World Brush is never bought into a build that feeds on Rainbows', () => {
    const run = makeShopRun('Corgi', { relics: ['rainbow-focus'] });
    expect(scoreAutoBuyOffer(run, weapon('world-brush')).rejectReason).toBe('destroys_rainbow');
  });

  it('(g) Pure Optics: Tar Detonator / Sticky Shrapnel alone do not justify Sticky Coat', () => {
    const tar = makeShopRun('Emperor Penguin', { relics: ['pure-optics-rig', 'tar-detonator'] });
    expect(scoreAutoBuyOffer(tar, craftOffer('craft-sticky-7')).rejectReason).toBe('no_sticky_synergy');
    const shrapnel = makeShopRun('Emperor Penguin', { relics: ['pure-optics-rig', 'sticky-shrapnel'] });
    expect(scoreAutoBuyOffer(shrapnel, craftOffer('craft-sticky-7')).rejectReason).toBe('no_sticky_synergy');
    const withPayoff = makeShopRun('Emperor Penguin', { relics: ['pure-optics-rig', 'tar-detonator', 'amber-hammer'] });
    expect(scoreAutoBuyOffer(withPayoff, craftOffer('craft-sticky-7')).rejectReason).not.toBe('no_sticky_synergy');
  });
});
