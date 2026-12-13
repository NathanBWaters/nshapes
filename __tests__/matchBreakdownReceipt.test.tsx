import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HudInspector from '@/adventure/components/HudInspector';
import FightReplay from '@/adventure/components/FightReplay';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { buildBalatroBreakdown, computePrimedEquation, ignitionFromLogEntry } from '@/adventure/fx/MultiplierIgnition';
import { findSet, testLevel, withWeapons, ALL_FEATURES, startFight } from './testUtils/adventureFight';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Mask: 'Mask',
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView, Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactActual.createElement(
        RNView,
        { testID: `icon-${name}` },
        ReactActual.createElement(RNText, null, name)
      ),
  };
});

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: jest.fn(),
}));

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>
);

describe('Unified MatchBreakdownReceipt across in-game HudInspector and end-screen FightReplay', () => {
  it('renders clickable matched cards and rich WeaponExplainer / DamageSourceExplainer dropdowns in live HudInspector', () => {
    const level = testLevel({
      id: '2-4',
      name: 'Receipt Arena',
      foes: [{ name: 'Iron Golem', hp: 500 }],
      rules: { hearts: 5, timer: 120 },
    });
    let run = startFight({
      level,
      save: {
        selectedFighter: 'Corgi',
        upgrades: { heavy_hitter: 2 },
        charms: ['magnet', 'war-drum'],
      },
      features: ALL_FEATURES,
    });
    run = withWeapons(run, getArmoryWeapon('magnet')!, getArmoryWeapon('war-drum')!);

    const triple = findSet(run)!;
    expect(triple).toBeDefined();
    run = {
      ...run,
      board: run.board.map(c =>
        c.id === triple[0].id
          ? { ...c, holo: true, bonusPoints: 0 }
          : c.id === triple[1].id
            ? { ...c, magnet: true, holo: false }
            : { ...c, holo: false }
      ),
    };
    const matchCards = run.board.filter(c => triple.some(t => t.id === c.id));
    run = runReducer(run, { type: 'MATCH', cards: matchCards, rewards: matchCards.map(baseCardReward) });

    expect(run.lastSetIgnition).not.toBeNull();
    const bd = buildBalatroBreakdown(run.lastSetIgnition!);
    expect(bd.steps.some(s => s.sourceRef === 'weapon:magnet')).toBe(true);
    expect(bd.steps.some(s => s.label === 'Heavy Hitter')).toBe(true);

    const view = render(
      wrap(
        <HudInspector
          target={{ kind: 'score' }}
          run={run}
          shownHp={run.foeHp}
          challenge={{ met: true, text: 'No mistakes', failed: false }}
          onClose={jest.fn()}
        />
      )
    );

    // High-level Balatro receipt & 3 clickable matched cards render in-game
    expect(view.getByTestId('hud-score-last-receipt')).toBeTruthy();
    expect(view.getByTestId('hud-score-last-receipt-equation')).toBeTruthy();
    expect(view.getByTestId('hud-score-card-0')).toBeTruthy();

    // Tapping a matched card opens its per-card breakdown dropdown
    fireEvent.press(view.getByTestId('hud-score-card-0'));
    expect(view.getByTestId('hud-score-card-detail-0')).toBeTruthy();

    // Tapping the Magnet row opens canonical WeaponExplainer inline!
    const magnetIdx = bd.steps.findIndex(s => s.sourceRef === 'weapon:magnet');
    expect(magnetIdx).toBeGreaterThanOrEqual(0);
    fireEvent.press(view.getByTestId(`hud-score-last-${magnetIdx}`));
    expect(view.getByTestId(`hud-score-last-detail-${magnetIdx}`)).toBeTruthy();
    expect(view.getByTestId('weapon-explainer-magnet')).toBeTruthy();

    // Tapping Heavy Hitter switches the dropdown to DamageSourceExplainer for the Workshop Upgrade
    const hhIdx = bd.steps.findIndex(s => s.label === 'Heavy Hitter');
    expect(hhIdx).toBeGreaterThanOrEqual(0);
    fireEvent.press(view.getByTestId(`hud-score-last-${hhIdx}`));
    expect(view.getByTestId(`hud-score-last-detail-${hhIdx}`)).toBeTruthy();
    expect(view.getByText('Workshop Upgrade')).toBeTruthy();

    // NEXT SET PRIMED rows are also clickable with canonical source explainers
    const primed = computePrimedEquation(run);
    const primedHhIdx = primed.items.findIndex(it => it.sourceRef === 'upgrade:heavy_hitter');
    expect(primedHhIdx).toBeGreaterThanOrEqual(0);
    fireEvent.press(view.getByTestId(`hud-score-primed-${primedHhIdx}`));
    expect(view.getByTestId(`hud-score-primed-detail-${primedHhIdx}`)).toBeTruthy();
  });

  it('uses the same MatchBreakdownReceipt in FightReplay with follow-ups folded in and WeaponExplainer / DamageSourceExplainer dropdowns', () => {
    const save = createMaxedSave();
    const level = getLevel('2-4');
    let run = createRun(level, { ...save, charms: ['magnet', 'blast-powder'] }, { seed: 42 });
    const triple = findSet(run)!;
    run = {
      ...run,
      board: run.board.map(c =>
        c.id === triple[0].id
          ? { ...c, magnet: true, holo: true }
          : { ...c, holo: false }
      ),
    };
    const matchCards = run.board.filter(c => triple.some(t => t.id === c.id));
    run = runReducer(run, { type: 'MATCH', cards: matchCards, rewards: matchCards.map(baseCardReward) });

    const setEntry = run.log.find(e => e.kind === 'set')!;
    expect(setEntry).toBeDefined();
    const reconstructed = ignitionFromLogEntry(setEntry, run.weapons.map(w => w.id), run.foeName);
    expect(reconstructed).not.toBeNull();
    const bd = buildBalatroBreakdown(reconstructed!);
    expect(bd.steps.length).toBeGreaterThanOrEqual(2);

    const view = render(
      wrap(
        <FightReplay
          run={run}
          save={createNewSave()}
          visible
          onClose={jest.fn()}
        />
      )
    );

    expect(view.getByTestId('replay-match-receipt')).toBeTruthy();
    expect(view.getByTestId('replay-match-receipt-equation')).toBeTruthy();
    expect(view.getByText('HOW THE MATCH HIT')).toBeTruthy();

    // Tap the Magnet row inside FightReplay's MatchBreakdownReceipt -> opens canonical WeaponExplainer
    const magnetIdx = bd.steps.findIndex(s => s.sourceRef === 'weapon:magnet');
    expect(magnetIdx).toBeGreaterThanOrEqual(0);
    fireEvent.press(view.getByTestId(`replay-math-${magnetIdx}`));
    expect(view.getByTestId(`replay-math-detail-${magnetIdx}`)).toBeTruthy();
    expect(view.getAllByTestId('weapon-explainer-magnet').length).toBeGreaterThanOrEqual(1);

    // Tap the Holo multiplier row -> opens DamageSourceExplainer ("Holo Shine")
    const holoIdx = bd.steps.findIndex(s => s.kind === 'mult' && s.label.toLowerCase().includes('holo'));
    expect(holoIdx).toBeGreaterThanOrEqual(0);
    fireEvent.press(view.getByTestId(`replay-math-${holoIdx}`));
    expect(view.getByTestId(`replay-math-detail-${holoIdx}`)).toBeTruthy();
    expect(view.getByText('Holo Shine')).toBeTruthy();
  });

  it('keeps Thorn Bush Lv 3 base damage aligned with the breakdown and shows IN-FIGHT GROWTH immediately on tap', () => {
    const level = testLevel({
      id: 'spire-1-7',
      name: 'Thorn Arena',
      foes: [{ name: 'Iron Shell', hp: 500_000 }],
      rules: { hearts: 5, timer: 120 },
    });
    const thornBuild = { 'thorn-bush': { level: 3, tuning: {} } };
    let run = startFight({
      level,
      save: {
        selectedFighter: 'Corgi',
        charms: ['thorn-bush'],
      },
      features: ALL_FEATURES,
    });
    run = {
      ...withWeapons(run, getArmoryWeapon('thorn-bush', thornBuild)!),
      weaponBuilds: thornBuild,
    };

    // Clear 5 thorned cards across 5 Sets so Thorn Bush grows to 5 stacks (+25 grown damage, ×1.64 end-of-fight)
    for (let i = 0; i < 5; i++) {
      const triple = findSet(run)!;
      expect(triple).toBeDefined();
      run = {
        ...run,
        board: run.board.map(c =>
          c.id === triple[0].id
            ? { ...c, thornAt: run.elapsedMs, holo: false }
            : { ...c, thornAt: undefined, holo: false }
        ),
      };
      const matchCards = run.board.filter(c => triple.some(t => t.id === c.id));
      run = runReducer(run, { type: 'MATCH', cards: matchCards, rewards: matchCards.map(baseCardReward) });
    }

    const setEntries = run.log.filter(e => e.kind === 'set');
    expect(setEntries.length).toBe(5);
    // Inspect move #3 (the 3rd Thorn clear after 1 growth stack at every: 2: +38 Thorns base, +6 Thorns growth, ×1.15 Thorn Bush mult)
    const move3 = setEntries[2];
    const reconstructed = ignitionFromLogEntry(move3, run.weapons.map(w => w.id), run.foeName)!;
    const bd = buildBalatroBreakdown(reconstructed);
    const multIdx = bd.steps.findIndex(s => s.kind === 'mult' && s.sourceRef === 'weapon:thorn-bush');
    expect(multIdx).toBeGreaterThanOrEqual(0);
    expect(bd.steps.some(s => s.label === 'Thorns' && s.value === '+38')).toBe(true);
    expect(bd.steps.some(s => s.label === 'Thorns (growth)' && s.value === '+6')).toBe(true);

    const view = render(
      wrap(
        <FightReplay
          run={run}
          save={createNewSave()}
          visible
          onClose={jest.fn()}
        />
      )
    );

    // Select Set #3 in FightReplay's move list (index 0 is fight start, 1..5 are Set #1..#5)
    const move3LogIdx = run.log.indexOf(move3);
    expect(move3LogIdx).toBeGreaterThanOrEqual(0);
    fireEvent.press(view.getByTestId(`replay-row-${move3LogIdx}`));
    fireEvent.press(view.getByTestId(`replay-math-${multIdx}`));

    const detail = view.getByTestId(`replay-math-detail-${multIdx}`);
    expect(detail).toBeTruthy();

    // All visible Thorn Bush explainers (inline dropdown + gear card) show +38 base damage, NEVER +50
    const whatNodes = view.getAllByTestId('weapon-explainer-what-thorn-bush');
    expect(whatNodes.length).toBeGreaterThanOrEqual(2);
    for (const node of whatNodes) {
      expect(String(node.props.children)).toContain('+38 base damage');
      expect(String(node.props.children)).not.toContain('+50 base damage');
    }

    // IN-FIGHT GROWTH rule & End-of-fight stacks are immediately visible without a second click
    expect(view.getAllByTestId('weapon-explainer-scaling-thorn-bush').length).toBeGreaterThanOrEqual(2);
    expect(view.getAllByText(/Every 2 Thorns cleared in time: Thorn clears deal \+6 more damage and all matches hit 15% harder/i).length).toBeGreaterThanOrEqual(2);
    expect(view.getAllByText('End of fight: 2 times (+12 Thorn damage · Matches hit 1.32× harder)').length).toBeGreaterThanOrEqual(2);
    expect(view.getByText('THIS MATCH')).toBeTruthy();
  });
});
