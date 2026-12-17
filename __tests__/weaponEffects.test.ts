import {
  getGridDimensions, getAdjacentIndices, getLineIndices, getExplosiveCards,
  isAllCircleSet, isAllOrangeSet, orderExplosionWaveIndices, orderFireWaveIndices,
  getLaserCards, getRicochetCards, getFireSpreadCards, processWeaponEffects, findValidSet,
} from '@/utils/weaponEffects';
import { resolveMatch } from '@/utils/matchResolution';
import { Card, PlayerStats, Weapon, AttributeName, EffectCaps } from '@/types';
import { DEFAULT_PLAYER_STATS, WEAPONS } from '@/utils/gameDefinitions';
import { createRng } from '@/adventure/engine/rng';

const UNCAPPED: EffectCaps = {
  echo: 100, laser: 100, explosion: 100, hint: 100, timeGain: 100,
  healing: 100, fire: 100, ricochet: 100, boardGrowth: 100, coinGain: 100,
};
const mkStats = (overrides: Partial<PlayerStats> = {}): PlayerStats => ({ ...DEFAULT_PLAYER_STATS, ...overrides });
const mkLaser = (id: string, laserChance: number): Weapon => ({
  id, name: 'Prismatic Ray', rarity: 'common', level: 1, description: 'Test laser weapon',
  shortDescription: 'May destroy a row or column', price: 10, effects: { laserChance }, specialEffect: 'laser',
});
const mkCard = (
  id: string, shape: Card['shape'] = 'oval', color: Card['color'] = 'red', number: Card['number'] = 1,
): Card => ({ id, shape, color, number, shading: 'solid', background: 'white', selected: false });
const mkBoard = (n = 12): Card[] => Array.from({ length: n }, (_, i) => mkCard(`card-${i}`));
const withMockRandom = (fn: () => number, body: () => void) => {
  const spy = jest.spyOn(Math, 'random').mockImplementation(fn);
  try { body(); } finally { spy.mockRestore(); }
};

describe('getGridDimensions', () => {
  it('should return 3 columns for any board size', () => {
    for (const n of [9, 12, 15]) expect(getGridDimensions(n).cols).toBe(3);
  });
  it('should calculate correct row count', () => {
    for (const [n, rows] of [[9, 3], [12, 4], [15, 5], [10, 4]] as const) expect(getGridDimensions(n).rows).toBe(rows);
  });
});

describe('getAdjacentIndices', () => {
  it.each([
    ['center card', 4, [1, 3, 5, 7]],
    ['top-left corner', 0, [1, 3]],
    ['top-right corner', 2, [1, 5]],
    ['bottom-left corner', 9, [6, 10]],
    ['bottom-right corner', 11, [8, 10]],
    ['edge card (top edge)', 1, [0, 2, 4]],
    ['edge card (left edge)', 3, [0, 4, 6]],
  ])('should return correct adjacent indices for %s', (_label, idx, expected) => {
    const adj = getAdjacentIndices(idx, 12);
    expect(adj).toHaveLength(expected.length);
    for (const e of expected) expect(adj).toContain(e);
  });
});

describe('getLineIndices', () => {
  it.each([
    ['all indices in a row', 4, true, [3, 4, 5]],
    ['all indices in first row', 1, true, [0, 1, 2]],
    ['all indices in a column', 4, false, [1, 4, 7, 10]],
    ['all indices in first column', 0, false, [0, 3, 6, 9]],
    ['all indices in last column', 2, false, [2, 5, 8, 11]],
  ])('should return %s', (_label, idx, isRow, expected) => {
    expect(getLineIndices(idx, 12, isRow)).toEqual(expected);
  });
});

describe('getExplosiveCards', () => {
  it('should return empty array when explosion chance is 0', () => {
    const b = mkBoard();
    expect(getExplosiveCards(b, [b[4]], 0)).toEqual([]);
  });
  it('should potentially return adjacent cards when explosion chance is 100', () => {
    const b = mkBoard();
    let hasExploded = false;
    for (let i = 0; i < 10; i++) {
      const res = getExplosiveCards(b, [b[4]], 100);
      if (res.length > 0) { hasExploded = true; res.forEach(c => expect(['card-1', 'card-3', 'card-5', 'card-7']).toContain(c.id)); }
    }
    expect(hasExploded).toBe(true);
  });
  it('should not include matched cards in explosion result', () => {
    const b = mkBoard();
    for (let i = 0; i < 10; i++) getExplosiveCards(b, [b[4], b[1]], 100).forEach(c => {
      expect(c.id).not.toBe('card-1');
      expect(c.id).not.toBe('card-4');
    });
  });
  it('should handle multiple matched cards', () => {
    const b = mkBoard();
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const res = getExplosiveCards(b, [b[0], b[1], b[2]], 100);
      total += res.length;
      res.forEach(c => expect(['card-3', 'card-4', 'card-5']).toContain(c.id));
    }
    expect(total).toBeGreaterThan(0);
  });
  it('should not duplicate exploded cards', () => {
    const b = mkBoard();
    for (let i = 0; i < 10; i++) {
      const ids = getExplosiveCards(b, [b[3], b[4]], 100).map(c => c.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('only triggers on all-Circle (oval) matches (Wild cards pass) and never on non-Circle Sets', () => {
    const b = mkBoard();
    const mixedMatched = [mkCard('m0', 'oval', 'red', 1), mkCard('m1', 'diamond', 'green', 2), mkCard('m2', 'squiggle', 'purple', 3)];
    const boardMixed = [b[0], mixedMatched[0], b[2], b[3], mixedMatched[1], b[5], b[6], mixedMatched[2], b[8], b[9], b[10], b[11]];
    expect(isAllCircleSet(mixedMatched)).toBe(false);
    expect(isAllCircleSet([])).toBe(false);
    expect(getExplosiveCards(boardMixed, mixedMatched, 100)).toEqual([]);
    expect(processWeaponEffects(boardMixed, mixedMatched, mkStats({ explosionChance: 100 })).explosiveCards).toEqual([]);

    const diamonds = [mkCard('d0', 'diamond', 'red', 1), mkCard('d1', 'diamond', 'green', 2), mkCard('d2', 'diamond', 'purple', 3)];
    const boardDiamonds = [b[0], diamonds[0], b[2], b[3], diamonds[1], b[5], b[6], diamonds[2], b[8], b[9], b[10], b[11]];
    expect(isAllCircleSet(diamonds)).toBe(false);
    expect(getExplosiveCards(boardDiamonds, diamonds, 100)).toEqual([]);

    const wildCircles = [mkCard('c0', 'oval', 'red', 1), { ...mkCard('c1', 'diamond', 'green', 2), isWild: true }, mkCard('c2', 'oval', 'purple', 3)];
    const boardWild = [b[0], wildCircles[0], b[2], b[3], wildCircles[1], b[5], b[6], wildCircles[2], b[8], b[9], b[10], b[11]];
    expect(isAllCircleSet(wildCircles)).toBe(true);
    const wildExploded = getExplosiveCards(boardWild, wildCircles, 100);
    expect(wildExploded.map(c => c.id)).toEqual(['card-0', 'card-3', 'card-6', 'card-10', 'card-8', 'card-5', 'card-2']);
  });
  it('rolls once for the whole blast and explodes ALL orthogonally touching cards in contiguous domino wave order', () => {
    const b = mkBoard();
    const matched = [b[1], b[4], b[7]];
    // Roll succeeds -> ALL 7 orthogonally touching cards explode in contiguous wave order
    withMockRandom(() => 0.1, () => {
      const res = getExplosiveCards(b, matched, 70);
      expect(res.map(c => c.id)).toEqual(['card-0', 'card-3', 'card-6', 'card-10', 'card-8', 'card-5', 'card-2']);
    });
    // Roll misses -> ZERO cards explode (not independent per-neighbor rolls)
    withMockRandom(() => 0.85, () => {
      expect(getExplosiveCards(b, matched, 70)).toEqual([]);
      expect(processWeaponEffects(b, matched, mkStats({ explosionChance: 70 })).explosiveCards).toEqual([]);
    });
    // Contiguous wave helper
    expect(orderExplosionWaveIndices([2, 8, 0, 5, 10, 6, 3], 12)).toEqual([0, 3, 6, 10, 8, 5, 2]);
  });
});

describe('getLaserCards', () => {
  it('should return cards in a row or column (excluding matched cards)', () => {
    const b = mkBoard();
    let gotRow = false; let gotCol = false;
    for (let i = 0; i < 20; i++) {
      const ids = getLaserCards(b, [b[4]]).map(c => c.id);
      expect(ids).not.toContain('card-4');
      if (ids.includes('card-3') && ids.includes('card-5')) { gotRow = true; expect(ids).toEqual(['card-3', 'card-5']); }
      if (ids.includes('card-1') && ids.includes('card-7') && ids.includes('card-10')) { gotCol = true; expect(ids).toEqual(['card-1', 'card-7', 'card-10']); }
    }
    expect(gotRow || gotCol).toBe(true);
  });
  it('should work with corner matched card', () => {
    const b = mkBoard();
    for (let i = 0; i < 10; i++) {
      const res = getLaserCards(b, [b[0]]);
      expect(res.length).toBeGreaterThan(0);
      res.forEach(c => expect(c.id).not.toBe('card-0'));
    }
  });
});

describe('getFireSpreadCards', () => {
  it('should return empty array when fire chance is 0', () => {
    const b = mkBoard();
    expect(getFireSpreadCards(b, [b[4]], 0)).toEqual([]);
  });
  it('isAllOrangeSet passes all-Orange (red) and Wild Sets, rejecting non-Orange Sets', () => {
    expect(isAllOrangeSet([mkCard('a', 'oval', 'red', 1), mkCard('b', 'diamond', 'red', 2), mkCard('c', 'squiggle', 'red', 3)])).toBe(true);
    expect(isAllOrangeSet([mkCard('a', 'oval', 'red', 1), { ...mkCard('w', 'diamond', 'green', 2), isWild: true }, mkCard('c', 'squiggle', 'red', 3)])).toBe(true);
    expect(isAllOrangeSet([mkCard('a', 'oval', 'red', 1), mkCard('b', 'diamond', 'green', 2), mkCard('c', 'squiggle', 'purple', 3)])).toBe(false);
    expect(isAllOrangeSet([mkCard('a', 'oval', 'purple', 1), mkCard('b', 'diamond', 'purple', 2), mkCard('c', 'squiggle', 'purple', 3)])).toBe(false);
  });
  it('orderFireWaveIndices climbs bottom-to-top in a smooth rising serpentine wildfire', () => {
    expect(orderFireWaveIndices([0, 2, 3, 5, 6, 8, 10], 12)).toEqual([10, 6, 8, 5, 3, 0, 2]);
    expect(orderFireWaveIndices([1, 3, 5, 7, 9, 11], 12)).toEqual([9, 11, 7, 3, 5, 1]);
  });
  it('never ignites on non-Orange matches even at 100% fireSpreadChance', () => {
    const b = mkBoard().map(c => ({ ...c, color: 'green' as const }));
    expect(getFireSpreadCards(b, [b[1], b[4], b[7]], 100)).toEqual([]);
    const r = processWeaponEffects(b, [b[1], b[4], b[7]], mkStats({ fireSpreadChance: 100, effectCaps: UNCAPPED }));
    expect(r.fireCards).toEqual([]);
  });
  it('rolls once on an all-Orange match and ignites ALL touching cards in rising bottom-to-top order', () => {
    const b = mkBoard();
    const res = getFireSpreadCards(b, [b[1], b[4], b[7]], 100);
    expect(res.map(c => c.id)).toEqual(['card-10', 'card-6', 'card-8', 'card-5', 'card-3', 'card-0', 'card-2']);
    withMockRandom(() => 0.99, () => expect(getFireSpreadCards(b, [b[1], b[4], b[7]], 70)).toEqual([]));
  });
  it('should not ignite already burning cards', () => {
    const b = mkBoard();
    b[1].onFire = true;
    for (let i = 0; i < 10; i++) getFireSpreadCards(b, [b[4]], 100).forEach(c => expect(c.id).not.toBe('card-1'));
  });
  it('should not ignite matched cards', () => {
    const b = mkBoard();
    for (let i = 0; i < 10; i++) getFireSpreadCards(b, [b[4], b[1]], 100).forEach(c => {
      expect(c.id).not.toBe('card-4');
      expect(c.id).not.toBe('card-1');
    });
  });
});

describe('getRicochetCards', () => {
  it('should return empty array when ricochet chance is 0', () => {
    const b = mkBoard();
    expect(getRicochetCards(b, [b[4]], [], 0, 50)).toEqual([]);
  });
  it('should return empty array when ricochet does not trigger', () => {
    const b = mkBoard();
    withMockRandom(() => 0.99, () => expect(getRicochetCards(b, [b[4]], [], 10, 50)).toEqual([]));
  });
  it('should destroy at least one card when ricochet triggers at 100%', () => {
    const b = mkBoard();
    for (let i = 0; i < 10; i++) expect(getRicochetCards(b, [b[4]], [], 100, 0)).toHaveLength(1);
  });
  it('should chain to multiple cards when chain chance is 100%', () => {
    const b = mkBoard();
    expect(getRicochetCards(b, [b[4]], [], 100, 100)).toHaveLength(11);
  });
  it('should not target matched cards', () => {
    const b = mkBoard();
    for (let i = 0; i < 20; i++) getRicochetCards(b, [b[0], b[1], b[2]], [], 100, 50).forEach(c => {
      expect(['card-0', 'card-1', 'card-2']).not.toContain(c.id);
    });
  });
  it('should not target excluded cards (exploded/lasered)', () => {
    const b = mkBoard();
    for (let i = 0; i < 20; i++) getRicochetCards(b, [b[4]], [b[0], b[1], b[2]], 100, 50).forEach(c => {
      expect(['card-0', 'card-1', 'card-2', 'card-4']).not.toContain(c.id);
    });
  });
  it('should not duplicate card hits in a single chain', () => {
    const b = mkBoard();
    for (let i = 0; i < 20; i++) {
      const ids = getRicochetCards(b, [b[4]], [], 100, 70).map(c => c.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('should stop chaining when no cards available', () => {
    const b = mkBoard(3);
    expect(getRicochetCards(b, [b[0]], [], 100, 100).length).toBeLessThanOrEqual(2);
  });
  it('should handle empty available board gracefully', () => {
    const b = mkBoard();
    expect(getRicochetCards(b, b.slice(0, 6), b.slice(6), 100, 100)).toEqual([]);
  });
  it('should pick random targets from entire board', () => {
    const rng = createRng(4101);
    withMockRandom(() => rng.next(), () => {
      const b = mkBoard();
      const hits = new Set<string>();
      for (let i = 0; i < 100; i++) getRicochetCards(b, [b[4]], [], 100, 0).forEach(c => hits.add(c.id));
      expect(hits.size).toBeGreaterThan(5);
    });
  });
  it('should chain probabilistically with low chain chance', () => {
    const rng = createRng(4102);
    withMockRandom(() => rng.next(), () => {
      const b = mkBoard();
      const lens = Array.from({ length: 100 }, () => getRicochetCards(b, [b[4]], [], 100, 30).length);
      expect(new Set(lens).size).toBeGreaterThan(1);
      expect(lens.some(l => l === 1)).toBe(true);
      expect(lens.some(l => l > 1)).toBe(true);
    });
  });
});

describe('processWeaponEffects', () => {
  it('should return empty results when no weapon effects active', () => {
    const b = mkBoard();
    const res = processWeaponEffects(b, [b[0], b[1], b[2]], mkStats());
    expect(res.explosiveCards).toEqual([]);
    expect(res.laserCards).toEqual([]);
    expect(res.fireCards).toEqual([]);
    expect(res.notifications).toEqual([]);
  });
  it.each([
    ['explosion effect when explosionChance > 0', { explosionChance: 100 }, 'explosiveCards', 'Explosion', true],
    ['laser effect when laserChance triggers', { laserChance: 100, effectCaps: UNCAPPED }, 'laserCards', 'Laser', true],
    ['fire spread when fireSpreadChance > 0', { fireSpreadChance: 100 }, 'fireCards', 'Fire', false],
  ] as const)('should process %s', (_label, overrides, key, notif, checkPts) => {
    const b = mkBoard();
    let fired = false;
    for (let i = 0; i < 10; i++) {
      const r = processWeaponEffects(b, [b[4]], mkStats(overrides));
      if (r[key].length > 0) {
        fired = true;
        if (checkPts) expect(r.bonusPoints).toBeGreaterThan(0);
        expect(r.notifications.some(n => n.includes(notif))).toBe(true);
      }
    }
    expect(fired).toBe(true);
  });
  it.each([
    ['healing chance', { healingChance: 100 }, 'bonusHealing', 1, '+1 HP'],
    ['hint gain chance', { hintGainChance: 100 }, 'bonusHints', 1, '+1 Hint'],
    ['time gain chance', { timeGainChance: 100, timeGainAmount: 15 }, 'bonusTime', 15, '+15s'],
    ['board growth chance', { boardGrowthChance: 100, boardGrowthAmount: 2 }, 'boardGrowth', 2, '+2 Cards'],
  ] as const)('should process %s', (_label, overrides, field, val, notif) => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[0], b[1], b[2]], mkStats({ ...overrides, effectCaps: UNCAPPED }));
    expect(r[field]).toBe(val);
    expect(r.notifications).toContain(notif);
  });
  it('should filter laser cards that were already exploded', () => {
    const b = mkBoard();
    for (let i = 0; i < 20; i++) {
      const r = processWeaponEffects(b, [b[4]], mkStats({ explosionChance: 100, laserChance: 100 }));
      const expIds = r.explosiveCards.map(c => c.id);
      r.laserCards.forEach(c => expect(expIds).not.toContain(c.id));
    }
  });
  it('should process ricochet effect when ricochetChance triggers', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ ricochetChance: 100, ricochetChainChance: 0, effectCaps: UNCAPPED }));
    expect(r.ricochetCards).toHaveLength(1);
    expect(r.ricochetCount).toBe(1);
    expect(r.bonusPoints).toBeGreaterThan(0);
    expect(r.bonusMoney).toBeGreaterThan(0);
    expect(r.notifications.some(n => n.includes('Ricochet'))).toBe(true);
  });
  it('should show "Ricochet!" for single hit', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ ricochetChance: 100, ricochetChainChance: 0, effectCaps: UNCAPPED }));
    expect(r.notifications).toContain('Ricochet!');
  });
  it('should show "Ricochet xN!" for multiple hits', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ ricochetChance: 100, ricochetChainChance: 100, effectCaps: UNCAPPED }));
    expect(r.ricochetCount).toBe(11);
    expect(r.notifications.some(n => n.includes('Ricochet x11!'))).toBe(true);
  });
  it.each([
    ['exploded', { explosionChance: 100, ricochetChance: 100, ricochetChainChance: 50 }, 'explosiveCards'],
    ['lasered', { laserChance: 100, ricochetChance: 100, ricochetChainChance: 50 }, 'laserCards'],
  ] as const)('should not ricochet already %s cards', (_label, overrides, key) => {
    const b = mkBoard();
    for (let i = 0; i < 20; i++) {
      const r = processWeaponEffects(b, [b[4]], mkStats(overrides));
      const ids = r[key].map(c => c.id);
      r.ricochetCards.forEach(c => expect(ids).not.toContain(c.id));
    }
  });
  it('should handle all destruction effects together without duplicates', () => {
    const b = mkBoard();
    for (let i = 0; i < 20; i++) {
      const r = processWeaponEffects(b, [b[4]], mkStats({ explosionChance: 100, laserChance: 100, ricochetChance: 100, ricochetChainChance: 70 }));
      const all = [...r.explosiveCards, ...r.laserCards, ...r.ricochetCards].map(c => c.id);
      expect(new Set(all).size).toBe(all.length);
    }
  });
  it('should award +1 point and +1 money per ricocheted card', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ ricochetChance: 100, ricochetChainChance: 100, effectCaps: UNCAPPED }));
    expect(r.ricochetCount).toBe(11);
    expect(r.bonusPoints).toBe(11);
    expect(r.bonusMoney).toBe(11);
  });
  it('should return 0 ricochets when ricochet does not trigger', () => {
    const b = mkBoard();
    withMockRandom(() => 0.99, () => {
      const r = processWeaponEffects(b, [b[4]], mkStats({ ricochetChance: 10, ricochetChainChance: 50 }));
      expect(r.ricochetCards).toEqual([]);
      expect(r.ricochetCount).toBe(0);
      expect(r.notifications.some(n => n.includes('Ricochet'))).toBe(false);
    });
  });
});

describe('Multi-Laser Independent Rolls', () => {
  it('should roll each laser weapon independently', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ laserChance: 300, effectCaps: { ...UNCAPPED, laser: 300 } }), [mkLaser('l1', 100), mkLaser('l2', 100), mkLaser('l3', 100)]);
    expect(r.laserCount).toBe(3);
  });
  it('should track laserCount correctly', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ laserChance: 200, effectCaps: { ...UNCAPPED, laser: 200 } }), [mkLaser('l1', 100), mkLaser('l2', 100)]);
    expect(r.laserCount).toBe(2);
    expect(r.notifications.some(n => n.includes('2x Laser'))).toBe(true);
  });
  it('should show single laser notification for 1 laser', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ laserChance: 100, effectCaps: UNCAPPED }), [mkLaser('l1', 100)]);
    expect(r.laserCount).toBe(1);
    expect(r.notifications.some(n => n.includes('Laser!') && !n.includes('x Laser'))).toBe(true);
  });
  it('should not duplicate laser card rewards for overlapping lasers', () => {
    const b = mkBoard();
    const ws = [mkLaser('l1', 100), mkLaser('l2', 100), mkLaser('l3', 100)];
    const stats = mkStats({ laserChance: 300, effectCaps: { ...UNCAPPED, laser: 300 } });
    for (let i = 0; i < 20; i++) {
      const ids = processWeaponEffects(b, [b[4]], stats, ws).laserCards.map(c => c.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('should return 0 lasers when no laser weapons exist', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats(), []);
    expect(r.laserCount).toBe(0);
    expect(r.laserCards).toHaveLength(0);
  });
  it('should probabilistically fire some lasers with low chance', () => {
    const rng = createRng(4103);
    withMockRandom(() => rng.next(), () => {
      const b = mkBoard();
      const ws = [mkLaser('l1', 50), mkLaser('l2', 50), mkLaser('l3', 50)];
      const stats = mkStats({ laserChance: 150, effectCaps: { ...UNCAPPED, laser: 150 } });
      const counts = new Set(Array.from({ length: 100 }, () => processWeaponEffects(b, [b[4]], stats, ws).laserCount));
      expect(counts.size).toBeGreaterThan(1);
    });
  });
  it('should fallback to single roll when no weapons array provided', () => {
    const b = mkBoard();
    const r = processWeaponEffects(b, [b[4]], mkStats({ laserChance: 100, effectCaps: UNCAPPED }));
    expect(r.laserCount).toBe(1);
    expect(r.laserCards.length).toBeGreaterThan(0);
  });
  it('should only count weapons with specialEffect laser', () => {
    const b = mkBoard();
    const notLaser: Weapon = {
      id: 'not-laser', name: 'Blast Powder', rarity: 'common', level: 1, description: 'Not a laser',
      shortDescription: 'May explode adjacent cards on match', price: 10, effects: { explosionChance: 100 }, specialEffect: 'explosive',
    };
    const r = processWeaponEffects(b, [b[4]], mkStats({ laserChance: 100, effectCaps: UNCAPPED }), [mkLaser('l1', 100), notLaser]);
    expect(r.laserCount).toBe(1);
  });
  it('should work correctly with actual WEAPONS laser definitions', () => {
    const b = mkBoard();
    const laser = WEAPONS.find(w => w.id === 'prismatic-ray')!;
    expect(laser).toBeDefined();
    expect(laser.specialEffect).toBe('laser');
    expect(laser.effects.laserChance).toBe(5);
    withMockRandom(() => 0, () => {
      const r = processWeaponEffects(b, [b[4]], mkStats({ laserChance: 140, effectCaps: { ...UNCAPPED, laser: 140 } }), Array(28).fill(laser));
      expect(r.laserCount).toBe(28);
      expect(r.laserCards.length).toBeGreaterThan(0);
    });
  });
  it('should correctly filter laser weapons from WEAPONS', () => {
    const all = WEAPONS.filter(w => w.specialEffect === 'laser' && w.effects.laserChance);
    expect(all.map(w => w.id)).toEqual(['prismatic-ray']);
    all.forEach(w => { expect(w.specialEffect).toBe('laser'); expect(w.effects.laserChance).toBeGreaterThan(0); });
  });
});

describe('Echo Stone and Chain Reaction', () => {
  const attrs: AttributeName[] = ['shape', 'color', 'number'];
  const mkTwoSetBoard = (): Card[] => [
    mkCard('row1-0', 'oval', 'red', 1), mkCard('row1-1', 'oval', 'red', 1), mkCard('row1-2', 'oval', 'red', 2),
    mkCard('set1-0', 'oval', 'red', 1), mkCard('set1-1', 'squiggle', 'green', 2), mkCard('set1-2', 'diamond', 'purple', 3),
    mkCard('set2-0', 'oval', 'green', 1), mkCard('set2-1', 'squiggle', 'purple', 2), mkCard('set2-2', 'diamond', 'red', 3),
    mkCard('row4-0', 'squiggle', 'purple', 1), mkCard('row4-1', 'squiggle', 'purple', 1), mkCard('row4-2', 'squiggle', 'purple', 2),
  ];

  it('should find valid sets on the board', () => {
    const b = mkTwoSetBoard();
    const s1 = findValidSet(b, [], attrs);
    const s2 = findValidSet(b, s1!, attrs);
    expect(s1).toHaveLength(3);
    expect(s2).toHaveLength(3);
    expect(s1!.map(c => c.id).some(id => s2!.map(c => c.id).includes(id))).toBe(false);
  });
  it('should trigger echo to auto-match second set when echoChance is 100%', () => {
    const b = mkTwoSetBoard();
    const r = processWeaponEffects(b, b.slice(3, 6), mkStats({ echoChance: 100, explosionChance: 0, effectCaps: UNCAPPED }), [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(1);
    expect(r.autoMatchedSets[0]).toHaveLength(3);
    expect(r.notifications).toContain('Echo!');
    expect(r.autoMatchedSets[0].map(c => c.id)).toEqual(expect.arrayContaining(['set2-0', 'set2-1', 'set2-2']));
  });
  it('should NOT trigger echo when isEchoMatch is true (prevents infinite loops)', () => {
    const b = mkTwoSetBoard();
    const r = processWeaponEffects(b, b.slice(3, 6), mkStats({ echoChance: 100, effectCaps: UNCAPPED }), [], attrs, true);
    expect(r.autoMatchedSets).toHaveLength(0);
    expect(r.notifications).not.toContain('Echo!');
  });
  it('should trigger chain reaction for 2 auto-matches when chainReactionChance is 100%', () => {
    const b: Card[] = [
      mkCard('filler-0', 'oval', 'red', 1), mkCard('filler-1', 'oval', 'red', 2), mkCard('filler-2', 'oval', 'red', 3),
      mkCard('set1-0', 'oval', 'red', 1), mkCard('set1-1', 'squiggle', 'green', 2), mkCard('set1-2', 'diamond', 'purple', 3),
      mkCard('set2-0', 'oval', 'green', 1), mkCard('set2-1', 'squiggle', 'purple', 2), mkCard('set2-2', 'diamond', 'red', 3),
      mkCard('set3-0', 'oval', 'purple', 1), mkCard('set3-1', 'squiggle', 'red', 2), mkCard('set3-2', 'diamond', 'green', 3),
    ];
    const r = processWeaponEffects(b, b.slice(3, 6), mkStats({ echoChance: 100, chainReactionChance: 100, effectCaps: UNCAPPED }), [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(2);
    expect(r.notifications).toContain('Chain Reaction!');
  });
  const mkAllCircleTwoSetBoard = (): Card[] => [
    mkCard('row1-0', 'diamond', 'red', 1), mkCard('row1-1', 'diamond', 'red', 1), mkCard('row1-2', 'diamond', 'red', 2),
    mkCard('set1-0', 'oval', 'red', 1), mkCard('set1-1', 'oval', 'green', 2), mkCard('set1-2', 'oval', 'purple', 3),
    mkCard('set2-0', 'oval', 'green', 1), mkCard('set2-1', 'oval', 'purple', 2), mkCard('set2-2', 'oval', 'red', 3),
    mkCard('row4-0', 'diamond', 'green', 1), mkCard('row4-1', 'diamond', 'green', 1), mkCard('row4-2', 'diamond', 'green', 2),
  ];

  it('should trigger explosions for both original match and echo match', () => {
    const b = mkAllCircleTwoSetBoard();
    const r = processWeaponEffects(b, b.slice(3, 6), mkStats({ echoChance: 100, explosionChance: 100, effectCaps: UNCAPPED }), [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(1);
    expect(r.explosiveCards.length).toBeGreaterThan(0);
    expect(r.explosiveCards.filter(c => c.id.startsWith('row1-')).length).toBeGreaterThan(0);
    expect(r.notifications.some(n => n.includes('Explosion'))).toBe(true);
  });
  it('should have echo-triggered explosions processed separately in GameBoard', () => {
    const b = mkAllCircleTwoSetBoard();
    const stats = mkStats({ echoChance: 100, explosionChance: 100, effectCaps: UNCAPPED });
    const r = processWeaponEffects(b, b.slice(3, 6), stats, [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(1);
    const echoRes = processWeaponEffects(b, r.autoMatchedSets[0], stats, [], attrs, true);
    expect(echoRes.explosiveCards.length).toBeGreaterThan(0);
    expect(echoRes.explosiveCards.filter(c => c.id.startsWith('row4-')).length).toBeGreaterThan(0);
  });
  it('should destroy whole board: match row 2, explode row 1, echo row 3, explode row 4', () => {
    const b = mkAllCircleTwoSetBoard();
    const matched = b.slice(3, 6);
    const stats = mkStats({ echoChance: 100, explosionChance: 100, effectCaps: UNCAPPED });
    const r = processWeaponEffects(b, matched, stats, [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(1);
    const echoSet = r.autoMatchedSets[0];
    const echoRes = processWeaponEffects(b, echoSet, stats, [], attrs, true);
    const unique = [...new Set([...matched, ...r.explosiveCards, ...echoSet, ...echoRes.explosiveCards].map(c => c.id))];
    expect(unique.length).toBe(12);
    expect(unique.filter(id => id.startsWith('set1-'))).toHaveLength(3);
    expect(unique.filter(id => id.startsWith('set2-'))).toHaveLength(3);
    expect(unique.filter(id => id.startsWith('row1-'))).toHaveLength(3);
    expect(unique.filter(id => id.startsWith('row4-'))).toHaveLength(3);
  });
  it('should not trigger echo when echoChance is 0', () => {
    const b = mkTwoSetBoard();
    const r = processWeaponEffects(b, b.slice(3, 6), mkStats({ echoChance: 0, effectCaps: UNCAPPED }), [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(0);
    expect(r.notifications).not.toContain('Echo!');
  });
  it('should not find echo when no valid set remains', () => {
    const b: Card[] = [
      mkCard('set1-0', 'oval', 'red', 1), mkCard('set1-1', 'squiggle', 'green', 2), mkCard('set1-2', 'diamond', 'purple', 3),
      mkCard('filler-0', 'oval', 'red', 1), mkCard('filler-1', 'oval', 'red', 1), mkCard('filler-2', 'oval', 'red', 2),
    ];
    const r = processWeaponEffects(b, b.slice(0, 3), mkStats({ echoChance: 100, effectCaps: UNCAPPED }), [], attrs, false);
    expect(r.autoMatchedSets).toHaveLength(0);
  });
});

describe('Prismatic Ray scaling, geometric aiming, Soul Harvest per-card rolls & Echo fidelity', () => {
  it('Prismatic Ray scales by playerStats.laserChance (Searchlight ×2 / luck / enemy counter)', () => {
    const b = mkBoard();
    const ray = mkLaser('prismatic-ray', 20);
    const stats = mkStats({ laserChance: 100, effectCaps: UNCAPPED });
    let fires = 0;
    for (let i = 0; i < 20; i++) if (processWeaponEffects(b, [b[0], b[4], b[8]], stats, [ray], ['shape', 'color', 'number'], false).laserCount > 0) fires++;
    expect(fires).toBe(20);
  });
  it('getLaserCards aims along shared row/col when 2 matched cards align, and never whiffs on 3-in-a-row', () => {
    const b = mkBoard();
    for (let i = 0; i < 15; i++) {
      expect(getLaserCards(b, [b[3], b[4], b[8]]).map(c => c.id)).toEqual(['card-5']);
      expect(getLaserCards(b, [b[0], b[3], b[8]]).map(c => c.id)).toEqual(['card-6', 'card-9']);
      expect(getLaserCards(b, [b[0], b[1], b[2]])).toHaveLength(3);
    }
  });
  it('Soul Harvest rolls onDestruction once per destroyed card', () => {
    const b = mkBoard();
    const soulHarvest: Weapon = {
      id: 'soul-harvest', name: 'Soul Harvest', rarity: 'rare', level: 1, description: 'Test Soul Harvest',
      shortDescription: 'Heal on destruction', price: 20, effects: {}, specialEffect: 'bridge',
      bridgeEffect: { trigger: 'onDestruction', chance: 100, effect: 'heal', amount: 1 },
    };
    const r = processWeaponEffects(b, [b[4]], mkStats({ explosionChance: 100, effectCaps: UNCAPPED }), [soulHarvest], ['shape', 'color', 'number'], false);
    expect(r.explosiveCards.length).toBeGreaterThanOrEqual(2);
    expect(r.bonusHealing).toBe(r.explosiveCards.length);
  });
  it('resolveMatch preserves fireCards, bonusExperience, bonusCoins and breaks linked partners on echoes', () => {
    const board: Card[] = [
      mkCard('m0', 'oval', 'red', 1), mkCard('m1', 'oval', 'red', 2), mkCard('m2', 'oval', 'red', 3),
      mkCard('e0', 'diamond', 'red', 1), mkCard('e1', 'diamond', 'red', 2), mkCard('e2', 'diamond', 'red', 3),
      mkCard('link-target', 'squiggle', 'purple', 1), mkCard('extra-1', 'squiggle', 'purple', 1), mkCard('extra-2', 'squiggle', 'purple', 2),
    ];
    const res = resolveMatch({
      board, selected: board.slice(0, 3),
      playerStats: mkStats({ echoChance: 100, fireSpreadChance: 100, coinGainChance: 100, effectCaps: UNCAPPED }),
      weapons: [], activeAttributes: ['shape', 'color', 'number'],
      connections: [{ id: 'conn-1', positionA: 3, positionB: 6, createdAt: 0 }],
    });
    expect(res.weaponEffects.autoMatchedSets).toHaveLength(1);
    expect(res.weaponEffects.fireCards.length).toBeGreaterThan(0);
    expect(res.weaponEffects.bonusCoins).toBeGreaterThanOrEqual(2);
    expect(res.cards.some(c => c.id === 'link-target')).toBe(true);
    expect(res.rewards.some(r => r.cardId === 'link-target' && r.effectType === 'connected')).toBe(true);
  });
});
