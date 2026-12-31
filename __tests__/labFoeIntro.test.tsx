import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { getLabEnemySquad, LAB_ENEMY_ABILITIES, labEnemySquadSize } from '@/lab/catalog';
import { LAB_DIFFICULTIES, labEnemyFor } from '@/lab/difficulty';
import { computeLabLiveStats, createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { getBoardShrinkIntervalSeconds, getStallStrikeSeconds } from '@/lab/enemyEngine';
import { FOE_MAX_LETTERS, FOE_MAX_WORDS, labFoeAlso, labFoeSays } from '@/lab/foeSays';
import { LabFightHud } from '@/lab/LabFightHud';
import { allDifferent, foeHasSomethingToSay, LabFoeIntro, LabFoeSets, nextLabFoe } from '@/lab/LabFoeIntro';
import type { LabDifficultyId, LabRunState } from '@/lab/types';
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
      // Relaxed: a foe without a habit has nothing to say.
      if (!foe.abilityId) { expect([d.id, floor < 6, labFoeAlso(foe, d.id)]).toEqual(['relaxed', true, null]); continue; }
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

});

const intro = (run: LabRunState, over: Partial<React.ComponentProps<typeof LabFoeIntro>> = {}) =>
  render(<LabFoeIntro run={run} onGo={() => undefined} onBack={() => undefined} topInset={0} bottomInset={0} {...over} />);

describe('the screen before a fight', () => {
  it('says what the foe does and what you match, with one way on and one way back', () => {
    const go = jest.fn(), back = jest.fn();
    const run = { ...createLabRunForFighter('Corgi', 7, { difficulty: 'standard' }), floor: 3 };
    const foe = nextLabFoe(run), view = intro(run, { onGo: go, onBack: back });
    expect(view.getByText(foe.name)).toBeTruthy();
    expect(view.getByTestId('lab-foe-rule')).toBeTruthy();
    expect(view.getByTestId('lab-foe-sets')).toBeTruthy();
    fireEvent.press(view.getByTestId('lab-foe-go'));
    fireEvent.press(view.getByTestId('lab-foe-back'));
    expect([go.mock.calls.length, back.mock.calls.length]).toEqual([1, 1]);
  });

  it('is skipped when there is nothing to say: floor 1, and Relaxed before the boss', () => {
    const at = (difficulty: LabDifficultyId, floor: number) => foeHasSomethingToSay({ ...createLabRunForFighter('Corgi', 7, { difficulty }), floor });
    expect([1, 2, 5, 6, 7].map(f => at('relaxed', f))).toEqual([false, false, false, true, true]);
    expect([1, 2, 5, 6].map(f => at('standard', f))).toEqual([false, true, true, true]);
  });

  it('leads back to the Shop when it was opened from there', () => {
    expect(intro({ ...createLabRunForFighter('Corgi', 7), floor: 3 }, { peek: true }).getByText('Back to the Shop')).toBeTruthy();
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

  it('gives every foe of a squad its own row, with its own words', () => {
    for (const floor of [7, 18, 29]) {
      const run = { ...createLabRunForFighter('Corgi', 19), floor };
      const squad = getLabEnemySquad(nextLabFoe(run)), view = intro(run);
      expect(squad).toHaveLength(labEnemySquadSize(floor));
      expect(view.getByTestId('lab-foe-squad')).toBeTruthy();
      for (const m of squad) expect(view.getAllByText(m.name).length).toBeGreaterThan(0);
    }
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
