import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { getLabEnemySquad, LAB_ENEMY_ABILITIES, labEnemySquadSize } from '@/lab/catalog';
import { LAB_DIFFICULTIES, labEnemyFor } from '@/lab/difficulty';
import { computeLabLiveStats, createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { getBoardShrinkIntervalSeconds, getStallStrikeSeconds } from '@/lab/enemyEngine';
import { FOE_MAX_LETTERS, FOE_MAX_WORDS, labFoeAlso, labFoePartnerLead, labFoeSays } from '@/lab/foeSays';
import { LabFightHud } from '@/lab/LabFightHud';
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

describe('multi-foe endless squads in Shop & Fight HUD', () => {
  it('scales squad size cleanly: 1 on F1-6, 2 on F7-17, 3 on F18-28, 4 on F29+', () => {
    for (let f = 1; f <= 6; f++) expect(labEnemySquadSize(f)).toBe(1);
    for (let f = 7; f <= 17; f++) expect(labEnemySquadSize(f)).toBe(2);
    for (let f = 18; f <= 28; f++) expect(labEnemySquadSize(f)).toBe(3);
    for (let f = 29; f <= 39; f++) expect(labEnemySquadSize(f)).toBe(4);
    expect(labEnemySquadSize(40)).toBe(5);
  });

  it('shows both foes, cycles with "Also:" lead-in on tap, and lists every challenge in LabNextFoe (Floor 7 & Floor 18)', () => {
    const run7 = { ...createLabRunForFighter('Corgi', 19), floor: 7 };
    const foe7 = labEnemyFor(7, 'standard', { seed: 19 });
    const squad7 = getLabEnemySquad(foe7);
    expect(squad7).toHaveLength(2);

    const view7 = render(<LabNextFoe run={run7} foe={foe7} short={false} narrow={false} />);
    expect(view7.getByTestId('lab-shop-enemy-squad')).toBeTruthy();
    expect(view7.getByTestId('lab-shop-squad-tab-0')).toBeTruthy();
    expect(view7.getByTestId('lab-shop-squad-tab-1')).toBeTruthy();
    expect(view7.getByText(squad7[0].name)).toBeTruthy();

    fireEvent.press(view7.getByTestId('lab-shop-squad-tab-1'));
    expect(view7.getByText(squad7[1].name)).toBeTruthy();
    expect(view7.getByText(new RegExp(labFoePartnerLead(1)!))).toBeTruthy();

    const run18 = { ...createLabRunForFighter('Corgi', 19), floor: 18 };
    const foe18 = labEnemyFor(18, 'standard', { seed: 19 });
    const squad18 = getLabEnemySquad(foe18);
    expect(squad18).toHaveLength(3);

    const view18 = render(<LabNextFoe run={run18} foe={foe18} short={false} narrow={false} />);
    expect(view18.getByTestId('lab-shop-squad-tab-0')).toBeTruthy();
    expect(view18.getByTestId('lab-shop-squad-tab-1')).toBeTruthy();
    expect(view18.getByTestId('lab-shop-squad-tab-2')).toBeTruthy();

    fireEvent.press(view18.getByTestId('lab-shop-squad-tab-2'));
    expect(view18.getByText(squad18[2].name)).toBeTruthy();
    expect(view18.getByText(new RegExp(labFoePartnerLead(2)!))).toBeTruthy();
  });

  it('shows multi-foe squad standees, live compact pills, and full Squad Inspect Card in LabFightHud', () => {
    const base = createLabRunForFighter('Corgi', 23);
    const { run, fight } = startLabFloor({ ...base, floor: 18 });
    const squad = getLabEnemySquad(fight.enemy);
    expect(squad).toHaveLength(3);

    const noopAnchors = {
      ref: () => () => undefined,
      measure: () => undefined,
      measureLive: async () => null,
      rect: () => null,
      originRef: { current: null },
    } as unknown as Parameters<typeof LabFightHud>[0]['anchors'];

    const hud = render(
      <LabFightHud
        run={run}
        fight={fight}
        stats={computeLabLiveStats(run, fight)}
        attrs={[]}
        anchors={noopAnchors}
        biomeId="meadow"
        displayHp={fight.foeHp}
        hitNonce={0}
        lastHitDmg={null}
        step={null}
        chainIdx={-1}
        runningDamage={0}
        fast={false}
        onToggleFast={() => undefined}
        onSkip={() => undefined}
        onOpenBuild={() => undefined}
        onOpenDamage={() => undefined}
        onExit={() => undefined}
        onHint={() => undefined}
        shieldNotice={false}
        traitNotice={null}
        live={false}
        reduced
        topInset={0}
        short={false}
        wide={false}
      />
    );

    expect(hud.getByTestId('lab-enemy-squad')).toBeTruthy();
    expect(hud.getByTestId('lab-squad-progress')).toBeTruthy();
    expect(hud.getByTestId('lab-enemy-ability-pill-0')).toBeTruthy();
    expect(hud.getByTestId('lab-enemy-ability-pill-1')).toBeTruthy();
    expect(hud.getByTestId('lab-enemy-ability-pill-2')).toBeTruthy();

    fireEvent.press(hud.getByTestId('lab-enemy-ability-pill-1'));
    expect(hud.getByTestId('lab-squad-inspect-card')).toBeTruthy();
    expect(hud.getByTestId('lab-squad-inspect-row-0')).toBeTruthy();
    expect(hud.getByTestId('lab-squad-inspect-row-1')).toBeTruthy();
    expect(hud.getByTestId('lab-squad-inspect-row-2')).toBeTruthy();
    expect(hud.getAllByText(squad[0].name).length).toBeGreaterThanOrEqual(1);
    expect(hud.getByText(squad[1].name)).toBeTruthy();
    expect(hud.getByText(squad[2].name)).toBeTruthy();

    // After Enemy 0 is knocked out (displaySquadIdx = 1): only 2 surviving pills remain and Enemy 0 is marked KO in inspect!
    hud.rerender(
      <LabFightHud
        run={run}
        fight={{ ...fight, squadIndex: 1, squadHps: [0, fight.squadMaxHps![1], fight.squadMaxHps![2]] }}
        stats={computeLabLiveStats(run, fight)}
        attrs={[]}
        anchors={noopAnchors}
        biomeId="meadow"
        displayHp={fight.squadMaxHps![1] + fight.squadMaxHps![2]}
        displaySquadIdx={1}
        hitNonce={1}
        lastHitDmg={500}
        step={null}
        chainIdx={-1}
        runningDamage={0}
        fast={false}
        onToggleFast={() => undefined}
        onSkip={() => undefined}
        onOpenBuild={() => undefined}
        onOpenDamage={() => undefined}
        onExit={() => undefined}
        onHint={() => undefined}
        shieldNotice={false}
        traitNotice={null}
        live={false}
        reduced
        topInset={0}
        short={false}
        wide={false}
      />
    );
    expect(hud.getByTestId('lab-enemy-ability-pill-0')).toBeTruthy();
    expect(hud.getByTestId('lab-enemy-ability-pill-1')).toBeTruthy();
    expect(hud.queryByTestId('lab-enemy-ability-pill-2')).toBeNull();
    expect(hud.getByText('Knocked out! Effect stopped.')).toBeTruthy();
  });
});
