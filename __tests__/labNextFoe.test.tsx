import React from 'react';
import { render } from '@testing-library/react-native';
import { LAB_ENEMY_ABILITIES } from '@/lab/catalog';
import { LAB_DIFFICULTIES, labEnemyFor } from '@/lab/difficulty';
import { createLabRunForFighter } from '@/lab/engine';
import { getBoardShrinkIntervalSeconds, getStallStrikeSeconds } from '@/lab/enemyEngine';
import { FOE_MAX_LETTERS, FOE_MAX_WORDS, labFoeAlso, labFoeSays } from '@/lab/foeSays';
import { allDifferent, LabFoeSets, LabNextFoe } from '@/lab/LabNextFoe';
import type { AttributeName } from '@/types';

const MIXES: AttributeName[][] = [['shape', 'color'], ['color', 'shading'], ['shape', 'number', 'shading'], ['shape', 'color', 'number', 'shading']];

describe('what a foe says', () => {
  it('is short for every ability, difficulty and number of traits', () => {
    for (const ab of LAB_ENEMY_ABILITIES) for (const d of LAB_DIFFICULTIES) for (const traits of MIXES) {
      const says = labFoeSays(ab.id, { traits, difficulty: d.id });
      expect(says).not.toMatch(/undefined|NaN/);
      expect(`${ab.id}: ${says.split(/\s+/).length <= FOE_MAX_WORDS && says.length <= FOE_MAX_LETTERS}`).toBe(`${ab.id}: true`);
    }
  });

  it('stays short with the numbers of every real foe, and its second habit is a few words more', () => {
    for (const d of LAB_DIFFICULTIES) for (let seed = 1; seed <= 40; seed++) for (let floor = 1; floor <= 8; floor++) {
      const foe = labEnemyFor(floor, d.id, { seed });
      for (const coop of [false, true]) {
        const says = labFoeSays(foe.abilityId!, { traits: foe.startTraits, difficulty: d.id, foe, coop });
        const also = labFoeAlso(foe, d.id) ?? '';
        expect(`${says} ${also}`).not.toMatch(/undefined|NaN|null/);
        expect([says, says.split(/\s+/).length <= FOE_MAX_WORDS && says.length <= FOE_MAX_LETTERS]).toEqual([says, true]);
        expect([also, also.length <= 30]).toEqual([also, true]);
      }
    }
  });

  it('gives the seconds the engine will use, also for the hero who gets more', () => {
    for (const d of LAB_DIFFICULTIES) for (const traits of MIXES) {
      expect(labFoeSays('board_shrinker', { traits, difficulty: d.id })).toContain(`${getBoardShrinkIntervalSeconds(traits.length, d.id)} seconds`);
      expect(labFoeSays('stall_striker', { traits, difficulty: d.id, fighter: 'Sleepy Sloth' })).toContain(`${getStallStrikeSeconds(traits.length, d.id, 'Sleepy Sloth')} seconds`);
      const maw = labFoeSays('boss_void_maw', { traits, difficulty: d.id, fighter: 'Sleepy Sloth' });
      expect(maw).toContain(`${getBoardShrinkIntervalSeconds(traits.length, d.id)}s`);
      expect(maw).toContain(`${getStallStrikeSeconds(traits.length, d.id, 'Sleepy Sloth')}s`);
    }
  });
});

describe('the cards you will match', () => {
  it('differ in every trait that counts and in nothing else', () => {
    const at: AttributeName[] = ['shape', 'color', 'number', 'shading'];
    for (const traits of MIXES) {
      const cards = allDifferent(traits);
      at.forEach((t, i) => expect(new Set(cards.map(c => c[i])).size).toBe(traits.includes(t) ? 3 : 1));
    }
  });

  it('say in words what they show, for a screen reader', () => {
    const view = render(<LabFoeSets first={['number', 'color']} then={['shape', 'number']} />);
    expect(view.getByLabelText('You match Color, Count. Later in the fight: Shape, Count')).toBeTruthy();
  });

  it('show no arrow when your gear already brought the later trait', () => {
    const run = createLabRunForFighter('Corgi', 7);
    const foe = { ...labEnemyFor(2, 'standard', { seed: 7 }), startTraits: ['color', 'shape'] as const, shiftTraits: ['shape', 'color'] as const };
    const view = render(<LabNextFoe run={run} foe={foe} short={false} narrow={false} />);
    expect(view.getByLabelText('You match Color, Shape')).toBeTruthy();
    expect(view.queryByText(/Peak/)).toBeNull();
  });
});
