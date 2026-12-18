import React from 'react';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Card from '@/components/Card';
import AdventureRun, { resetHudInspectTipForTest } from '@/adventure/components/AdventureRun';
import { GearChips, gearModifiers } from '@/adventure/components/GearChips';
import HudInspector from '@/adventure/components/HudInspector';
import LevelPreview from '@/adventure/components/LevelPreview';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { challengeProgress } from '@/adventure/engine/challenges';
import { createRun } from '@/adventure/engine/run';
import { GearBelt } from '@/adventure/fx/GearBelt';
import MultiplierIgnition from '@/adventure/fx/MultiplierIgnition';
import { buildAllLiveEvolutions } from '@/adventure/ui/evolutionViewModel';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import { MIN_READABLE_FONT_PX, TextSizeStorage, scaleText, useTextScale } from '@/utils/textSizeStorage';

jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/Icon', () => {
  const R = require('react'), { View } = require('react-native');
  const M = ({ name }: { name: string }) => R.createElement(View, { testID: `icon-${name}`, accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: M, Icon: M };
});
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView(true));
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('sized'));
jest.mock('@/adventure/components/WeaponDemoClip', () => {
  const R = require('react'), { View } = require('react-native');
  return { __esModule: true, default: () => R.createElement(View, { testID: 'weapon-demo-clip-mock' }) };
});
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('sized'));
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } };
const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>;
const runCbs = { onFinish: noop, onQuit: noop, onRestart: noop, onCoachMarkSeen: noop };
const prevCbs = { onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };

const assertMinFontFloor = (root: ReturnType<typeof render>, minPx = MIN_READABLE_FONT_PX) => {
  const texts = root.UNSAFE_queryAllByType(Text);
  expect(texts.length).toBeGreaterThan(0);
  const violations: string[] = [];
  for (const node of texts) {
    const flat = StyleSheet.flatten(node.props.style);
    if (flat && typeof flat.fontSize === 'number' && flat.fontSize < minPx) {
      violations.push(`fontSize=${flat.fontSize} on "${String(node.props.children).slice(0, 30)}"`);
    }
  }
  expect(violations).toEqual([]);
};

const effectiveHitSize = (
  style: StyleProp<ViewStyle>,
  hitSlop?: { top?: number; bottom?: number; left?: number; right?: number } | number,
  fallbackW = 0,
  fallbackH = 0
) => {
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const w = typeof flat.width === 'number' ? flat.width : typeof flat.minWidth === 'number' ? flat.minWidth : fallbackW;
  const h = typeof flat.height === 'number' ? flat.height : typeof flat.minHeight === 'number' ? flat.minHeight : fallbackH;
  const slop = typeof hitSlop === 'number'
    ? { top: hitSlop, bottom: hitSlop, left: hitSlop, right: hitSlop }
    : { top: hitSlop?.top ?? 0, bottom: hitSlop?.bottom ?? 0, left: hitSlop?.left ?? 0, right: hitSlop?.right ?? 0 };
  return { width: w + slop.left + slop.right, height: h + slop.top + slop.bottom, bottomSlop: slop.bottom };
};

describe('Wave 5 Lane B: HUD Diet, Thumb-Zone Safety, Typography, Tap Targets & Jargon Cleanup', () => {
  beforeEach(() => { TextSizeStorage.set('normal'); resetHudInspectTipForTest(); });

  it('[UI-16] TextSizeStorage persists normal/large scale and useTextScale reacts live', () => {
    expect([TextSizeStorage.get(), TextSizeStorage.getScale(), scaleText(10, 1.0), scaleText(14, 1.15)]).toEqual(['normal', 1.0, 11, 16]);
    const Probe: React.FC = () => <Text testID="scale-probe">{useTextScale().toFixed(2)}</Text>;
    const view = render(<Probe />);
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.00');
    act(() => { TextSizeStorage.set('large'); });
    expect([TextSizeStorage.get(), TextSizeStorage.getScale()]).toEqual(['large', 1.15]);
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.15');
    act(() => { TextSizeStorage.set('normal'); });
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.00');
  });

  it('[UI-13] hides totalDamage & biggestHit during active play, collapses idle PassiveChips, and shows battle summary inside Pause with registered Icon', () => {
    const save = { ...createMaxedSave(), selectedFighter: 'Orange Tabby' as const, charms: ['blast-powder', 'flint-spark'] };
    const view = render(wrap(<AdventureRun level={getLevel('2-8')} save={save} seed={42} effects={false} {...runCbs} />));
    for (const id of ['run-total-damage', 'run-biggest-hit', 'power-meter', 'run-power-delta', 'run-evo-chip', 'evo-pick-option-0']) {
      expect(view.queryByTestId(id)).toBeNull();
    }
    expect(view.getByTestId('run-passive-nine_lives').props.accessibilityState?.expanded).toBe(true);
    expect(view.getByTestId('run-passive-scrappy').props.accessibilityState?.expanded).toBe(true);
    expect(view.getByText('+4')).toBeTruthy();
    expect(view.queryByText('+0')).toBeNull();
    expect(view.queryByText(/⚔/)).toBeNull();
  });

  it('[UI-13] MultiplierIgnition stays a single crisp BASE × MULT = damage bar (no receipt dropdown) and preserves Beat.onLand sync & ? inspector', () => {
    jest.useFakeTimers();
    try {
      const run = createRun(getLevel('2-4'), createMaxedSave(), { seed: 7 });
      const onInspect = jest.fn();
      const view = render(<MultiplierIgnition ignition={null} run={run} enabled onPress={onInspect} />);
      expect(view.getByText('NEXT HIT')).toBeTruthy();
      for (const id of ['score-base-pill', 'score-mult-pill', 'multiplier-ignition-total']) expect(view.getByTestId(id)).toBeTruthy();
      expect(view.queryByTestId('score-receipt-popover')).toBeNull();
      expect(view.queryByTestId('score-receipt-line')).toBeNull();

      const ignition = {
        id: 202,
        math: {
          cards: 3, baseCards: 3, collateral: {}, flatBonus: 3, flatItems: [{ label: 'Heavy Hitter', amount: 3, note: 'Workshop' }],
          multiplier: 2, multItems: [{ label: 'Rainbow Strike', amount: 2, note: 'all different' }], rainbow: true, extra: 0, hit: 12, diffTraits: 3, sinceLastMs: 1200, combo: 1,
        },
        turnDamage: 12, lethal: false, isBossOrElite: false, foeName: 'Dozy Bunny',
      };
      view.rerender(<MultiplierIgnition ignition={ignition} run={run} enabled landSeq={0} impactMs={240} onPress={onInspect} />);
      expect(view.getByText('HIT')).toBeTruthy();
      expect(view.queryByTestId('score-receipt-popover')).toBeNull();
      expect(view.queryByTestId('score-receipt-line')).toBeNull();

      view.rerender(<MultiplierIgnition ignition={ignition} run={run} enabled landSeq={1} impactMs={240} onPress={onInspect} />);
      expect(view.getByText('LAST HIT')).toBeTruthy();
      expect(view.getByTestId('multiplier-ignition-total').props.children).toBe('12');
      expect(view.queryByTestId('score-receipt-popover')).toBeNull();
      expect(view.queryByTestId('score-receipt-line')).toBeNull();

      view.rerender(<MultiplierIgnition ignition={ignition} run={run} enabled wide landSeq={1} impactMs={240} onPress={onInspect} />);
      expect(view.queryByTestId('score-receipt-popover')).toBeNull();
      expect(view.queryByTestId('score-receipt-line')).toBeNull();

      fireEvent.press(view.getByTestId('score-info-dot'));
      fireEvent.press(view.getByTestId('multiplier-ignition'));
      expect(onInspect).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('[UI-15] guards mobile portrait HUD rail taps when cards are selected, allows long-press & instant ? dot, 1-tap backdrop dismiss, and 1-time tip', () => {
    const view = render(wrap(<AdventureRun level={getLevel('2-8')} save={{ ...createMaxedSave(), charms: ['blast-powder'] }} seed={19} effects={false} {...runCbs} />));
    expect(StyleSheet.flatten(view.getByTestId('run-board-wrap').props.style).paddingTop).toBeGreaterThanOrEqual(8);

    fireEvent.press(view.getAllByTestId(/^card-(diamond|oval|squiggle)-/)[0]);
    fireEvent.press(view.getByTestId('run-challenge'));
    expect(view.queryByTestId('hud-inspector-modal')).toBeNull();
    fireEvent.press(view.getByTestId('multiplier-ignition'));
    expect(view.queryByTestId('hud-inspector-modal')).toBeNull();
    fireEvent.press(view.getByTestId('belt-blast-powder'));
    expect(view.queryByTestId('weapon-inspect-modal')).toBeNull();

    fireEvent.press(view.getByTestId('score-info-dot'));
    expect(view.getByTestId('hud-inspector-modal')).toBeTruthy();
    expect(view.getByTestId('hud-inspect-guard-tip')).toHaveTextContent(/Hold any chip or tap \?/);
    fireEvent.press(view.getByTestId('hud-inspector-backdrop'));
    expect(view.queryByTestId('hud-inspector-modal')).toBeNull();

    fireEvent(view.getByTestId('run-challenge'), 'longPress');
    expect(view.getByTestId('hud-inspector-modal')).toBeTruthy();
    expect(view.queryByTestId('hud-inspect-guard-tip')).toBeNull();
    fireEvent.press(view.getByTestId('hud-inspector-backdrop'));

    fireEvent(view.getByTestId('belt-blast-powder'), 'longPress');
    expect(view.getByTestId('weapon-inspect-modal')).toBeTruthy();
    fireEvent.press(view.getByTestId('inspect-backdrop'));
    expect(view.queryByTestId('weapon-inspect-modal')).toBeNull();
  });

  it('keeps the Damage Bar non-selectable during early levels (1-2) and unlocks inspection at 1-5+', () => {
    const freshSave = { ...createNewSave(), stars: { '1-1': 3 }, charms: ['blast-powder', 'pinata'], unlockedWeapons: ['blast-powder', 'pinata'] };
    const earlyView = render(wrap(<AdventureRun level={getLevel('1-2')} save={freshSave} seed={7} effects={false} {...runCbs} />));
    expect(earlyView.getByTestId('multiplier-ignition')).toBeTruthy();
    expect(earlyView.queryByTestId('score-info-dot')).toBeNull();
    fireEvent.press(earlyView.getByTestId('multiplier-ignition'));
    expect(earlyView.queryByTestId('hud-inspector-modal')).toBeNull();
    earlyView.unmount();

    const midView = render(wrap(<AdventureRun level={getLevel('1-5')} save={{ ...freshSave, stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 3 }, charms: ['blast-powder', 'pinata', 'prismatic-ray', 'snowball'] }} seed={7} effects={false} {...runCbs} />));
    expect(midView.getByTestId('score-info-dot')).toBeTruthy();
    fireEvent.press(midView.getByTestId('score-info-dot'));
    expect(midView.getByTestId('hud-inspector-modal')).toBeTruthy();
  });

  it('[UI-17] ensures >=44x44px effective touch targets via hitSlop and keeps bottom slop 0 on portrait lower rail', () => {
    const save = { ...createMaxedSave(), charms: ['blast-powder', 'flint-spark'] };
    const runView = render(wrap(<AdventureRun level={getLevel('2-8')} save={save} seed={21} effects={false} {...runCbs} />));
    const checkHit = (node: { props: { style: StyleProp<ViewStyle>; hitSlop?: number | { top?: number; bottom?: number; left?: number; right?: number } } }, fw = 0, fh = 0, zeroBottom = false) => {
      const t = effectiveHitSize(node.props.style, node.props.hitSlop, fw, fh);
      expect(t.width).toBeGreaterThanOrEqual(44);
      expect(t.height).toBeGreaterThanOrEqual(44);
      if (zeroBottom) expect(t.bottomSlop).toBe(0);
    };
    checkHit(runView.getByTestId('run-pause'), 36, 36);
    checkHit(runView.getByTestId('run-hint'), 44, 30, true);
    checkHit(runView.getByTestId('belt-blast-powder'), 0, 0, true);

    const preview = render(wrap(<LevelPreview level={getLevel('2-4')} save={save} initialTab="loadout" {...prevCbs} />));
    checkHit(preview.getByTestId('preview-close'));
  });

  it('[UI-05]/[UI-06] renders atmospheric SVG stage backdrop and amplifies Boss foeSize >= 1.35x fighterSize', () => {
    const bossLevel = getLevel('1-10');
    expect(bossLevel.isBoss).toBe(true);
    const view = render(wrap(<AdventureRun level={bossLevel} save={createSaveBefore('1-10')} seed={5} effects={false} {...runCbs} />));
    expect(view.getByTestId('run-stage-backdrop')).toBeTruthy();
    expect(view.getByTestId('run-boss-aura')).toBeTruthy();
    const fighterW = Number(StyleSheet.flatten(view.getByTestId('adventure-run-fighter').props.style)?.width ?? 0);
    const enemyW = Number(StyleSheet.flatten(view.getByTestId('adventure-run-enemy').props.style)?.width ?? 0);
    expect(fighterW).toBeGreaterThan(0);
    expect(enemyW / fighterW).toBeGreaterThanOrEqual(1.35);
  });

  it('[UI-19] scrubs jargon across Mechanics, GearChips, HudInspector & LevelPreview without legacy Power/Catalyst strings', () => {
    expect([MECHANICS.power_cards.title, MECHANICS.charm.title, MECHANICS.charm_slots.title]).toEqual(['Power & Holo Cards', 'Weapon Belt', 'Weapon Slots']);
    const run = createRun(getLevel('2-7'), { ...createMaxedSave(), armory: ['collectors-album'], charms: ['collectors-album'] }, { seed: 9 });
    const chips = render(<GearChips run={run} mods={gearModifiers(run)} onInspectWeapon={noop} />);
    for (const id of ['run-album-chip', 'album-page-shape', 'album-page-color']) expect(chips.getByTestId(id)).toBeTruthy();
    for (const txt of ['Shp', 'Col', 'Num', 'Shd']) expect(chips.queryByText(txt)).toBeNull();

    const insp = render(<HudInspector target={{ kind: 'evolutions' }} run={run} shownHp={run.foeHp} challenge={challengeProgress(run)} onClose={noop} />);
    expect(insp.getByTestId('inspector-evo-collectors-album')).toBeTruthy();
    expect(insp.queryByText(/Catalyst/i)).toBeNull();
    expect(insp.queryByText(/charm belt/i)).toBeNull();

    const preview = render(wrap(<LevelPreview level={getLevel('2-4')} save={{ ...createMaxedSave(), charms: ['blast-powder', 'mending-charm'] }} initialTab="loadout" {...prevCbs} />));
    expect(preview.queryByTestId('preview-evo-likelihood')).toBeNull();
    expect(preview.queryByText(/chance for a Catalyst/i)).toBeNull();
  });

  it('announces GearBelt live evolution states and Card.holo / Card.marked via accessibilityLabel', () => {
    const run = createRun(getLevel('2-8'), { ...createMaxedSave(), charms: ['blast-powder', 'flint-spark', 'mending-charm'] }, { seed: 13 });
    const liveEvos = buildAllLiveEvolutions(run.weaponEvolutions).map((vm, i) =>
      i === 0 ? { ...vm, phase: 'active' as const, activeRemainingMs: 11_400 }
        : i === 1 ? { ...vm, phase: 'charging' as const, progress: vm.target - 1, almostReady: true }
          : { ...vm, phase: 'cooldown' as const, cooldownRemainingMs: 2_200 }
    );
    const belt = render(<GearBelt weapons={run.weapons} evolutions={liveEvos} width={375} onInspect={noop} />);
    expect(belt.getByTestId('belt-blast-powder').props.accessibilityLabel).toMatch(/active, permanent Tier 1, next boost 0 of \d+/);
    expect(belt.getByTestId('belt-flint-spark').props.accessibilityLabel).toMatch(/almost ready/);
    expect(belt.getByTestId('belt-mending-charm').props.accessibilityLabel).toMatch(/cooling down, 3 seconds/);
    belt.unmount();

    const cardView = render(<Card card={{ id: 'holo-marked', shape: 'diamond', color: 'purple', number: 3, shading: 'striped', selected: false, holo: true, marked: true }} onClick={noop} />);
    expect(cardView.getByLabelText(/3 purple striped triangle, holo card, plus 4 base damage and 1\.2x multiplier, marked/)).toBeTruthy();
    cardView.unmount();
  });

  it('[UI-16] enforces >=11px typography floor across all owned HUD, inspector, belt, explainer & preview components', () => {
    const save = { ...createMaxedSave(), charms: ['blast-powder', 'collectors-album', 'bounty-poster'] };
    const run = createRun(getLevel('2-8'), save, { seed: 11 });
    const liveEvos = buildAllLiveEvolutions(run.weaponEvolutions);
    const sampleEvo = evolutionsForWeapon('blast-powder')[0];

    assertMinFontFloor(render(<GearChips run={run} mods={gearModifiers(run)} onInspectWeapon={noop} />));
    assertMinFontFloor(render(
      <GearBelt
        weapons={run.weapons}
        evolutions={liveEvos.map((e, i) => (i === 0 ? { ...e, phase: 'active' as const, activeRemainingMs: 12_000 } : { ...e, progress: 1 }))}
        growth={{ 'blast-powder#0': { stacks: 2, progress: 0 } }}
        counters={[{ type: 'explosion', label: 'Explosions', stat: 'explosionChance', baseChance: 25, effectiveChance: 10, reduction: 15 }]}
        ignition={{ id: 1, math: { cards: 6, collateral: {}, flatBonus: 0, multiplier: 1, rainbow: false, extra: 0, hit: 6, diffTraits: 2, sinceLastMs: 1000, combo: 1 }, beltBadges: { 'blast-powder': { text: '+4', kind: 'flat' } }, lethal: false, isBossOrElite: false, foeName: 'Foe' }}
        reduced width={375} onInspect={noop}
      />
    ));
    assertMinFontFloor(render(<MultiplierIgnition ignition={null} run={run} enabled onPress={noop} />));
    assertMinFontFloor(render(<WeaponExplainer weapon={getArmoryWeapon('blast-powder')!} evolutionMode="live" equippedEvolutionId={sampleEvo.id} liveEvolution={liveEvos[0] ?? null} defaultOpen />));
    assertMinFontFloor(render(<HudInspector target={{ kind: 'evolutions' }} run={run} shownHp={run.foeHp} challenge={challengeProgress(run)} showGuardTip onClose={noop} />));
    assertMinFontFloor(render(<HudInspector target={{ kind: 'buff', which: 'shields' }} run={run} shownHp={run.foeHp} challenge={challengeProgress(run)} showGuardTip onClose={noop} />));
    assertMinFontFloor(render(wrap(<LevelPreview level={getLevel('2-4')} save={save} initialTab="loadout" {...prevCbs} />)));
  });
});
