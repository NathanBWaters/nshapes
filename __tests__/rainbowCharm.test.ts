/**
 * Verifies that:
 *  1. Base Set matching is clean (all-different Sets deal 1× base damage with
 *     no built-in Rainbow multiplier when no Rainbow gear is equipped).
 *  2. Rainbow Charm (`rainbow-charm`) grants the ×2 Rainbow multiplier, works
 *     immediately on 2-trait intro levels (1-3 All Kinds), levels up, grows
 *     during a fight, shows up in the Balatro equation & GearBelt badges, and
 *     is credited cleanly in cumulative BattleDamageStory.
 *  3. Campaign placement: Rainbow Charm replaces Flint Spark on 1-2 ★★, while
 *     Flint Spark moves later to World 2 (2-1 ★★).
 */
import { BASE_RULES } from '@/adventure/data/rules';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { NO_GROWTH, WEAPON_GROWTH } from '@/adventure/data/weaponGrowth';
import { weaponStatDefs } from '@/adventure/data/weaponStats';
import { getLevel } from '@/adventure/data/levels';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { buildBalatroBreakdown } from '@/adventure/fx/MultiplierIgnition';
import { isRainbow } from '@/adventure/engine/sets';
import { createNewSave, applyLevelResult } from '@/adventure/progress';
import type { Card } from '@/types';
import { eventsOf, playSet, startFight, testLevel, withWeapons } from './testUtils/adventureFight';

const makeRainbowBoard = (base: Card[], attrs: ('shape' | 'color' | 'number')[]): Card[] => {
  const next = [...base];
  const rainbowCards: Pick<Card, 'shape' | 'color' | 'number'>[] = [
    { shape: 'oval', color: 'red', number: 1 },
    { shape: 'diamond', color: 'green', number: 2 },
    { shape: 'squiggle', color: 'purple', number: 3 },
  ];
  for (let i = 0; i < 3; i++) {
    next[i] = {
      ...next[i],
      shape: rainbowCards[i].shape,
      color: rainbowCards[i].color,
      number: attrs.includes('number') ? rainbowCards[i].number : 1,
      shading: 'solid',
      bonusPoints: undefined,
      bonusMoney: undefined,
    };
  }
  return next;
};

describe('clean base Rainbow rules & Rainbow Charm intro weapon', () => {
  it('removes built-in 2× Rainbow damage from the clean base game', () => {
    expect(BASE_RULES.rainbowMultiplier).toBe(1);

    let s = startFight({
      level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], boardSize: 12 }, foes: [{ name: 'Target', icon: 'lorc/target-dummy', hp: 100_000 }] }),
      save: { selectedFighter: 'Corgi' },
      features: ['hearts', 'gear'],
    });
    s = { ...s, board: makeRainbowBoard(s.board, ['shape', 'color', 'number']) };
    const set = s.board.slice(0, 3);
    expect(isRainbow(set, s.attributes)).toBe(true);

    const after = playSet(s, set);
    const lastEntry = after.log[after.log.length - 1];
    // 3D board carries pure ×5 dimension multiplier (zero built-in 2× Rainbow multiplier!)
    expect(lastEntry.set?.multiplier).toBe(5);
    expect(lastEntry.set?.rainbow).toBe(false);
    expect(lastEntry.set?.multItems).toEqual([
      expect.objectContaining({ sourceRef: 'bonus:dimension', amount: 5 }),
    ]);
    expect(lastEntry.set?.hit).toBe(BASE_RULES.cardBasePoints * 3 * 5);
    // Clean base hit emits 'hit', not a flashy 'rainbow' multiplier event
    expect(eventsOf(after, 'rainbow')).toHaveLength(0);
    expect(eventsOf(after, 'hit').length).toBeGreaterThanOrEqual(1);
    // All-different Sets are still tracked for challenges & bounties
    expect(after.roundStats.allDifferentMatches).toBe(1);
  });

  it('Rainbow Charm boosts all-different Sets (including 2-trait 1-3 All Kinds) and credits the weapon across Balatro UI, GearBelt & DamageStory', () => {
    const charm = getArmoryWeapon('rainbow-charm')!;
    expect(charm).toBeDefined();
    expect(charm.name).toBe('Rainbow Charm');

    // Works immediately once 1-3 (All Kinds) escalates from 1D -> 2D (['shape', 'color']) at move 4!
    let s = withWeapons(
      startFight({
        level: getLevel('1-3'),
        save: { selectedFighter: 'Corgi' },
        features: ['hearts', 'gear'],
      }),
      charm
    );
    for (let m = 0; m < 4 && s.attributes.length < 2; m++) {
      s = playSet(s);
    }
    expect(s.attributes).toEqual(['shape', 'color']);
    s = { ...s, board: makeRainbowBoard(s.board, ['shape', 'color']) };
    const set = s.board.slice(0, 3);
    expect(isRainbow(set, s.attributes)).toBe(true);

    const charmStats = weaponStatDefs(armoryBaseWeapon('rainbow-charm')!);
    const lv1Mult = charmStats.mult.base;
    const lv1Prism = charmStats.prism.base;
    const dimMult2D = 2;
    const expectedHit = Math.round((BASE_RULES.cardBasePoints * 3 + lv1Prism) * lv1Mult * dimMult2D);

    const after = playSet(s, set);
    const lastEntry = after.log[after.log.length - 1];
    expect(lastEntry.set?.multiplier).toBeCloseTo(lv1Mult * dimMult2D, 2);
    expect(lastEntry.set?.rainbow).toBe(true);
    // Clean base math with zero legacy passive Synergy hook padding: (6 + prism) × mult
    expect(lastEntry.set?.synergyBonus ?? 0).toBe(0);
    expect(lastEntry.set?.hit).toBe(expectedHit);
    expect(lastEntry.set?.multItems).toContainEqual(
      expect.objectContaining({ label: 'Rainbow Charm', amount: lv1Mult, sourceRef: 'weapon:rainbow-charm' })
    );
    expect(eventsOf(after, 'rainbow').length).toBeGreaterThanOrEqual(1);

    // Balatro breakdown names Rainbow Charm cleanly
    expect(after.lastSetIgnition).toBeTruthy();
    const breakdown = buildBalatroBreakdown(after.lastSetIgnition!);
    expect(breakdown.receiptLine).toContain(`×${lv1Mult} Rainbow Charm`);

    // GearBelt trigger badge shows ×1.3 on Rainbow Charm
    expect(after.lastSetIgnition!.beltBadges?.['rainbow-charm']).toEqual({ kind: 'mult', text: `×${lv1Mult}` });

    // Cumulative Damage Story attributes the bonus damage directly to Rainbow Charm
    const story = buildDamageStory(after);
    const charmSource = story.sources.find(src => src.weaponId === 'rainbow-charm');
    expect(charmSource).toBeDefined();
    expect(charmSource!.totalDamage).toBeGreaterThan(1);
  });

  it('scales cleanly with weapon level (passive in-fight growth track pruned under 28-node redesign)', () => {
    expect(WEAPON_GROWTH['rainbow-charm']).toBeUndefined();
    expect(NO_GROWTH['rainbow-charm']).toBeTruthy();

    const stats = weaponStatDefs(armoryBaseWeapon('rainbow-charm')!);
    const lv1Mult = stats.mult.base;
    const lv3Mult = Math.round((stats.mult.base + stats.mult.perLevel * 2) * 100) / 100;
    const lv3Prism = stats.prism.base + stats.prism.perLevel * 2;

    const lv1 = getArmoryWeapon('rainbow-charm', { 'rainbow-charm': { level: 1, tuning: {} } })!;
    const lv3 = getArmoryWeapon('rainbow-charm', { 'rainbow-charm': { level: 3, tuning: {} } })!;
    expect(lv1.description).toContain(`×${lv1Mult}`);
    expect(lv3.description).toContain(`×${lv3Mult}`);

    // Level 3 Rainbow Charm applies the levelled multiplier & bonus damage in combat without passive growth drift
    let s = withWeapons(
      startFight({
        level: testLevel({ rules: { attributes: ['shape', 'color', 'number'], boardSize: 12 }, foes: [{ name: 'Target', icon: 'lorc/target-dummy', hp: 500_000 }] }),
        save: { selectedFighter: 'Corgi' },
        features: ['hearts', 'gear'],
      }),
      lv3
    );
    for (let i = 0; i < 3; i++) {
      s = { ...s, board: makeRainbowBoard(s.board, ['shape', 'color', 'number']) };
      s = playSet(s, s.board.slice(0, 3));
    }
    const third = s.log[s.log.length - 1];
    expect(third.set?.multiplier).toBeCloseTo(lv3Mult * 5, 2);
    expect(third.set?.hit).toBe(Math.round((BASE_RULES.cardBasePoints * 3 + lv3Prism) * lv3Mult * 5));
  });

  it('places Magnet on 1-2 ★★, Rainbow Charm on 1-5 ★★ (before 1-6 Rainbow Hunt), Field Stone on 1-6 ★★, and keeps Flint Spark in World 2 after Card Power (2-7 ★1)', () => {
    const l12 = getLevel('1-2');
    const l15 = getLevel('1-5');
    const l16 = getLevel('1-6');
    const l27 = getLevel('2-7');
    expect(l12.rewards.star2.weapons).toEqual(['magnet']);
    expect(l12.rewards.star2.weapons).not.toContain('flint-spark');
    expect(l15.rewards.star2.weapons).toEqual(['rainbow-charm']);
    expect(l16.rewards.star2.weapons).toEqual(['field-stone']);
    expect(l27.rewards.star1.weapons).toContain('flint-spark');

    // Earning ★★ on 1-5 unlocks Rainbow Charm into the player's armory RIGHT BEFORE 1-6 Rainbow Hunt
    const applied = applyLevelResult(createNewSave(), l15, 2, 0);
    expect(applied.save.armory).toContain('rainbow-charm');
    expect(applied.save.charms).toContain('rainbow-charm');
    expect(applied.save.armory).not.toContain('flint-spark');
  });
});
