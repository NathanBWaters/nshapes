/**
 * Wave 3 Lane C (`w3-customization-labs`) verification suite covering [GP-20], [GP-21], [GP-23], [UI-20], [TP-11..14].
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import Camp from '@/adventure/components/Camp';
import CritterGallery, { collectGalleryFoes } from '@/adventure/components/CritterGallery';
import FieldGuide from '@/adventure/components/FieldGuide';
import FightDebugDrawer from '@/adventure/components/FightDebugDrawer';
import FightReplay from '@/adventure/components/FightReplay';
import HighlightStageModal from '@/adventure/components/HighlightStageModal';
import LevelPreview from '@/adventure/components/LevelPreview';
import TrainingLabBar, { computeRollingDps } from '@/adventure/components/TrainingLabBar';
import WeaponDemoClip, { WEAPON_DEMO_ARCHETYPE, getWeaponDemoSpec } from '@/adventure/components/WeaponDemoClip';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { PARRY_RULES } from '@/adventure/data/parry';
import { SURGE_RULES } from '@/adventure/data/rules';
import {
  applyDevOverridesJson, buildDevOverridesDiff, getDevOverrides, getEffectiveParryRules,
  getEffectiveSurgeRules, getEffectiveWeaponStats, resetDevOverrides, setDevLayers, setDevSlowMo,
} from '@/adventure/engine/devOverrides';
import { FightRecorder, replayMoveSnapshot, synthesizeHighlightSnapshot } from '@/adventure/engine/replay';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { fxClock } from '@/adventure/fx/clock';
import { fightReplayOf } from '@/adventure/history';
import {
  applyLoadoutPreset, autoBuildLoadout, clearLoadoutPreset, filterAndSortArmory,
  loadLoadoutPresets, reorderCharmSlots, saveLoadoutPreset,
} from '@/adventure/loadoutPresets';
import { applyLevelResult, createMaxedSave, createNewSave, toggleCharm } from '@/adventure/progress';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import DevFightersPage from '../app/dev/fighters';
import DevStudioHub, { DEV_STUDIOS } from '../app/dev/index';
import SynergyGraphStudio from '@/adventure/components/SynergyGraphStudio';
import { findSet } from './testUtils/adventureFight';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

let mockReducedMotion = false;
const mockRouterPush = jest.fn();
const mockStorageMap = new Map<string, string>();
const mockClipboardSet = jest.fn(async (_text: string) => true);

jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockRouterPush(...args) } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockClipboardSet(text) }));
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((key: string) => mockStorageMap.get(key)),
    set: jest.fn((key: string, val: string) => { mockStorageMap.set(key, val); }),
    remove: jest.fn((key: string) => { mockStorageMap.delete(key); }),
  },
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => true }));
jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('id'));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());

const noop = () => {};
const press = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) fireEvent.press(v.getByTestId(id)); };
const expectIds = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) expect(v.getByTestId(id)).toBeTruthy(); };
const expectNoIds = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) expect(v.queryByTestId(id)).toBeNull(); };

beforeEach(() => { mockReducedMotion = false; mockRouterPush.mockClear(); mockClipboardSet.mockClear(); mockStorageMap.clear(); resetDevOverrides(); fxClock.slow = 1; });

describe('[GP-20] WeaponDemoClip inside WeaponExplainer', () => {
  it('maps every single one of the 69 Armory weapons to an explicit visual demo archetype', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const spec = getWeaponDemoSpec(id);
      expect([WEAPON_DEMO_ARCHETYPE[id] !== undefined, spec.caption.length > 8, spec.matchSlots.length]).toEqual([true, true, 3]);
    }
  });

  it('embeds looping 2s demo in WeaponExplainer and switches to static schematic under Reduced Motion', () => {
    const animated = render(wrap(<WeaponExplainer weapon={getArmoryWeapon('blast-powder')!} defaultOpen />));
    expectIds(animated, 'weapon-demo-clip-blast-powder', 'weapon-demo-loop-blast-powder');
    animated.unmount();
    mockReducedMotion = true;
    const staticView = render(wrap(<WeaponDemoClip weaponId="prismatic-ray" />));
    expectIds(staticView, 'weapon-demo-schematic-prismatic-ray');
    expect(staticView.getByText('SCHEMATIC')).toBeTruthy();
  });
});

describe('[GP-21] & [UI-20] Loadout Presets, Auto-Equip, Slot Reorder, Camp & LevelPreview', () => {
  it('reorders belt slots cleanly for Understudy and saves/loads 3 MMKV presets', () => {
    const reordered = reorderCharmSlots({ ...createMaxedSave(), charms: ['understudy', 'blast-powder', 'flint-spark'] }, 0, 1);
    expect(reordered.charms).toEqual(['blast-powder', 'understudy', 'flint-spark']);

    saveLoadoutPreset(0, reordered, 'Burst');
    saveLoadoutPreset(1, { ...reordered, charms: ['mending-charm', 'life-vessel'] }, 'Survival');
    const loaded = loadLoadoutPresets();
    expect([loaded[0]?.name, loaded[0]?.charms, loaded[1]?.name, loaded[2]]).toEqual(['Burst', ['blast-powder', 'understudy', 'flint-spark'], 'Survival', null]);
    expect(applyLoadoutPreset({ ...createMaxedSave(), charms: [] }, loaded[0]!).charms).toEqual(['blast-powder', 'understudy', 'flint-spark']);
    expect(clearLoadoutPreset(0)[0]).toBeNull();
  });

  it('autoBuildLoadout avoids clashing pairs, respects Understudy placement, and arms an Evolution', () => {
    const built = autoBuildLoadout({ ...createMaxedSave(), charms: [] }, getLevel('3-1'));
    expect([built.save.charms.length >= 3, built.save.charms[0] !== 'understudy', Boolean(built.armedEvolution)]).toEqual([true, true, true]);
    expect(built.summary).toContain('Auto-equipped');
  });

  it('filterAndSortArmory filters by search, role, Lv 2+, Equipped, and Synergy', () => {
    const save = { ...createMaxedSave(), charms: ['blast-powder'] };
    expect(filterAndSortArmory(save, { quick: 'all', role: 'all', query: 'prismatic', sort: 'az' }).map(w => w.id)).toEqual(['prismatic-ray']);
    expect(filterAndSortArmory(save, { quick: 'equipped', role: 'all', query: '', sort: 'level' }).map(w => w.id)).toEqual(['blast-powder']);
    const synergy = filterAndSortArmory(save, { quick: 'synergy', role: 'all', query: '', sort: 'synergy' });
    expect(synergy.length > 0 && synergy.every(w => w.id !== 'blast-powder')).toBe(true);
  });

  it('Camp renders Hub tiles, TEST LOADOUT, progressive search/filter/presets trays, Understudy warning, and belt reorder', () => {
    let save = { ...createMaxedSave(), charms: ['understudy', 'blast-powder'] };
    const onChange = jest.fn(next => { save = next; });
    const onTestLoadout = jest.fn();

    const hub = render(wrap(<Camp save={save} onChange={onChange} onClose={noop} onTestLoadout={onTestLoadout} />));
    expectIds(hub, 'camp-tab-fighters', 'camp-open-settings');
    press(hub, 'camp-test-loadout');
    expect(onTestLoadout).toHaveBeenCalledTimes(1);
    hub.unmount();

    const renderArmory = () => wrap(<Camp save={save} initialTab="armory" onChange={onChange} onClose={noop} onTestLoadout={onTestLoadout} />);
    const armory = render(renderArmory());
    expectIds(armory, 'camp-understudy-warning');
    press(armory, 'camp-slot-0', 'camp-slot-right-0');
    expect(save.charms).toEqual(['blast-powder', 'understudy']);
    armory.rerender(renderArmory());
    expectIds(armory, 'camp-understudy-link');

    press(armory, 'camp-armory-presets-toggle', 'camp-preset-save-0');
    expect(loadLoadoutPresets()[0]?.charms).toEqual(['blast-powder', 'understudy']);
    press(armory, 'camp-auto-equip');
    expectIds(armory, 'camp-auto-equip-undo');
    press(armory, 'camp-auto-equip-undo', 'camp-armory-search-toggle');
    fireEvent.changeText(armory.getByTestId('camp-armory-search'), 'marker');
    expectIds(armory, 'camp-armory-magnet');
    expectNoIds(armory, 'camp-armory-blast-powder');
  });

  const makePreview = (save: ReturnType<typeof createMaxedSave>, extra: Partial<React.ComponentProps<typeof LevelPreview>> = {}) =>
    wrap(<LevelPreview level={getLevel('1-5')} save={save} onClose={noop} onPlay={noop} onSelectFighter={noop} onShowMechanic={noop} onSelectCharm={noop} onApplyLoadout={noop} {...extra} />);

  it('LevelPreview splits Briefing | Loadout cleanly and offers TEST LOADOUT alongside FIGHT', () => {
    let save = { ...createMaxedSave(), charms: ['blast-powder', 'flint-spark'] };
    const onTestLoadout = jest.fn();
    const view = render(makePreview(save, { onTestLoadout, onApplyLoadout: jest.fn(n => { save = n; }), onSelectCharm: jest.fn(id => { save = toggleCharm(save, id); }) }));
    expectIds(view, 'preview-tabs', 'preview-tab-briefing', 'preview-tab-enemy', 'preview-tab-objectives', 'preview-tab-loadout', 'preview-brief-visual-card');
    expectNoIds(view, 'preview-loadout-pane');
    press(view, 'preview-tab-objectives');
    expectIds(view, 'preview-objectives-pane', 'preview-main-objective');
    press(view, 'preview-test-loadout');
    expect(onTestLoadout).toHaveBeenCalledTimes(1);

    press(view, 'preview-tab-loadout');
    expectIds(view, 'preview-loadout-pane', 'preview-charm-guide', 'weapon-explainer-blast-powder');
    expectNoIds(view, 'preview-armory-filters', 'preview-auto-equip', 'weapon-explainer-flint-spark');
  });

  it('LevelPreview separates inspect vs Equip/Unequip, supports double-tap quick-equip, keeps carousel order stable, and inspects equipped belt weapons cleanly', () => {
    let save = { ...createMaxedSave(), charms: ['blast-powder', 'flint-spark', 'prismatic-ray'] };
    const onApplyLoadout = jest.fn(n => { save = n; });
    const onSelectCharm = jest.fn((id: string) => { save = toggleCharm(save, id); });
    const renderView = () => makePreview(save, { initialTab: 'loadout', onApplyLoadout, onSelectCharm });
    const view = render(renderView());
    const order = () => view.getAllByTestId(/^charm-(?!equipped-|viewing-)/).map(n => String(n.props.testID).replace(/^charm-/, ''));
    const initialOrder = order();
    expect(initialOrder.length).toBeGreaterThan(10);

    for (const [slot, id] of [['preview-slot-1', 'flint-spark'], ['preview-slot-2', 'prismatic-ray']] as const) {
      press(view, slot);
      expectIds(view, `weapon-explainer-${id}`);
      expect(save.charms).toEqual(['blast-powder', 'flint-spark', 'prismatic-ray']);
    }

    const nextUnequipped = () => initialOrder.find(id => !save.charms.includes(id))!;
    const u1 = nextUnequipped();
    press(view, `charm-${u1}`);
    expectIds(view, `weapon-explainer-${u1}`, `charm-viewing-${u1}`);
    expect(onSelectCharm).not.toHaveBeenCalled();
    expect(order()).toEqual(initialOrder);

    press(view, 'preview-equip-btn');
    expect(onSelectCharm).toHaveBeenCalledWith(u1);
    view.rerender(renderView());
    expect(save.charms).toContain(u1);
    expectIds(view, `charm-equipped-${u1}`);
    expectNoIds(view, 'preview-resort');
    expect(order()).toEqual(initialOrder);

    const u2 = nextUnequipped();
    press(view, `charm-${u2}`);
    expect(save.charms).not.toContain(u2);
    press(view, `charm-${u2}`);
    view.rerender(renderView());
    expect(save.charms).toContain(u2);
    expect(order()).toEqual(initialOrder);

    press(view, `charm-${nextUnequipped()}`, 'preview-equip-btn');
    view.rerender(renderView());
    expect(save.charms).toHaveLength(6);

    const swapCandidate = nextUnequipped();
    press(view, `charm-${swapCandidate}`);
    expectIds(view, 'preview-belt-full-note');
    press(view, 'preview-swap-slot-0');
    view.rerender(renderView());
    expect(save.charms[0]).toBe(swapCandidate);
    expectIds(view, `weapon-explainer-${swapCandidate}`);
    expect(order()).toEqual(initialOrder);
  });
});

describe('[GP-23] FighterBuildAura worn-build overlay', () => {
  it('derives dominant role and Evolution halo and renders cleanly', () => {
    expect(deriveBuildTheme([], 0)).toBeNull();
    const theme = deriveBuildTheme(['blast-powder', 'flint-spark', 'mending-charm'], 1);
    expect(theme).toEqual({ dominantRole: 'damage', evolved: true });
    const view = render(wrap(<FighterBuildAura theme={theme} size={56} />));
    const label = view.getByTestId('fighter-build-aura').props.accessibilityLabel;
    expect(label).toContain('Ember Glow');
    expect(label).toContain('Evolved halo');
    view.unmount();
    mockReducedMotion = true;
    expectIds(render(wrap(<FighterBuildAura theme={theme} size={56} quiet />)), 'fighter-build-aura');
  });
});

describe('[TP-11] devOverrides, FightDebugDrawer & /dev Studio Hub', () => {
  it('applies live JSON overrides, slow-mo clock sync, layer toggles, and clean source diff', () => {
    expect(applyDevOverridesJson('{not-json').ok).toBe(false);
    expect(applyDevOverridesJson(JSON.stringify({ parry: { perfectWindowMs: 4500 }, surge: { multiplier: 6 }, weapons: { 'blast-powder': { explosionChance: 55 } } })).ok).toBe(true);
    expect([getEffectiveParryRules().perfectWindowMs, getEffectiveSurgeRules().multiplier, getEffectiveWeaponStats('blast-powder', { explosionChance: 20 }).explosionChance]).toEqual([4500, 6, 55]);

    setDevSlowMo(0.25);
    setDevLayers({ hideFx: true, showAnchors: true });
    expect([fxClock.slow, getDevOverrides().layers]).toEqual([4, { hideFx: true, dimBoard: false, showAnchors: true }]);

    const diff = buildDevOverridesDiff();
    expect(diff).toContain(`PARRY_RULES.perfectWindowMs: ${PARRY_RULES.perfectWindowMs} -> 4500`);
    expect(diff).toContain(`SURGE_RULES.multiplier: ${SURGE_RULES.multiplier} -> 6`);
    expect(diff).toContain('WEAPON[blast-powder].explosionChance = 55');

    resetDevOverrides();
    expect([fxClock.slow, getEffectiveParryRules().perfectWindowMs]).toEqual([1, PARRY_RULES.perfectWindowMs]);
  });

  it('FightDebugDrawer dispatches state controls, hot-swap weapon, slow-mo, layers & Copy Diff', () => {
    const actions = {
      onSetFoeHp: jest.fn(), onToggleFreezeClock: jest.fn(), onTriggerEvo: jest.fn(), onAdvanceEvo: jest.fn(),
      onForceParry: jest.fn(), onForceSurge: jest.fn(), onHotSwapWeapon: jest.fn(), onSetHearts: jest.fn(),
    };
    const view = render(wrap(
      <FightDebugDrawer run={{ foeHp: 80, foeMaxHp: 100, hearts: 4, maxHearts: 5, weapons: [], surge: null, parry: null, frozenMs: 0 }} actions={actions} />
    ));
    expectNoIds(view, 'debug-drawer-panel');
    press(view, 'debug-drawer-toggle');
    expectIds(view, 'debug-drawer-panel');

    for (const [id, fn, args] of [
      ['debug-foe-hp-1', actions.onSetFoeHp, [1]], ['debug-freeze-clock', actions.onToggleFreezeClock],
      ['debug-trigger-evo', actions.onTriggerEvo], ['debug-advance-evo', actions.onAdvanceEvo],
      ['debug-parry-perfect', actions.onForceParry, ['perfect']], ['debug-force-surge', actions.onForceSurge],
      ['debug-hearts-1', actions.onSetHearts, [1]],
    ] as [string, jest.Mock, unknown[]?][]) {
      press(view, id);
      if (args) expect(fn).toHaveBeenCalledWith(...args); else expect(fn).toHaveBeenCalledTimes(1);
    }
    press(view, 'debug-weapon-lv-4', 'debug-weapon-apply');
    expect(actions.onHotSwapWeapon).toHaveBeenCalledWith(ALL_ARMORY_WEAPON_IDS[0], 4);
    press(view, 'debug-slowmo-0.5', 'debug-copy-diff');
    expect([fxClock.slow, mockClipboardSet.mock.calls.length > 0]).toEqual([2, true]);
  });

  it('/dev Studio Hub links cleanly to all 13 live studios and preset routes', () => {
    expect(DEV_STUDIOS).toHaveLength(13);
    const view = render(wrap(<DevStudioHub />));
    for (const studio of DEV_STUDIOS) expectIds(view, `dev-studio-card-${studio.id}`);
    for (const [testId, route] of [
      ['dev-preset-sandbox', '/dev/adventure?save=maxed&level=1-4D'], ['dev-studio-link-summit', '/dev/summit?start=true'],
      ['dev-studio-link-rewards', '/dev/rewards'], ['dev-preset-rewards-reel', '/dev/rewards?tab=summit&crew=3&modal=reel'],
      ['dev-studio-link-rig-studio', '/dev/rig-studio'], ['dev-studio-link-svg-pipeline', '/dev/svg-pipeline'],
      ['dev-studio-link-living-items', '/dev/living-items'], ['dev-studio-link-synergy', '/dev/synergy'], ['dev-studio-link-spotlight', '/dev/spotlight'],
    ] as const) { press(view, testId); expect(mockRouterPush).toHaveBeenCalledWith(route); }
  });

  it('renders live /dev/synergy Studio with 31-node audit badges and interactive tabs', () => {
    const onBack = jest.fn();
    const view = render(wrap(<SynergyGraphStudio onBack={onBack} />));
    expectIds(view, 'dev-synergy-studio');
    for (const txt of ['30/30 Nodes PASS', 'Honesty: 100% Verified', 'Solo / Co-Op: 30/30']) expect(view.getByText(txt)).toBeTruthy();
    press(view, 'synergy-tab-scorecard', 'synergy-tab-armory', 'dev-synergy-back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('[TP-12] TrainingLabBar sandbox controls & rolling 15s DPS', () => {
  it('computes rolling 15s DPS, Peak Hit, and Trigger Counter accurately', () => {
    const base = { wave: 0, kind: 'set' as const, coins: 1, xp: 1, hearts: 4, heartsDelta: 0, foeHp: 999, foeMaxHp: 999 };
    expect(computeRollingDps([
      { ...base, t: 1000, damage: 30, setDamage: 20, lines: [{ type: 'blast' as const, amount: 10 }] },
      { ...base, t: 18_000, damage: 45, setDamage: 30, lines: [{ type: 'laser' as const, amount: 15 }, { type: 'fire' as const, amount: 4 }] },
      { ...base, t: 25_000, damage: 15, setDamage: 15, lines: [] },
    ], 26_000, 15_000)).toMatchObject({ windowDamage: 60, dps: 4, peakHit: 45, triggerCount: 3 });
  });

  it('wires hot-swap Fighter/Weapons, Trigger/Step Evo, Parry, Surge, Dummy Modes, Reset & Return', () => {
    const actions = {
      onSwapFighter: jest.fn(), onToggleWeapon: jest.fn(), onTriggerEvo: jest.fn(), onAdvanceEvo: jest.fn(),
      onTriggerParry: jest.fn(), onToggleSurge: jest.fn(), onChangeDummyMode: jest.fn(), onResetDummy: jest.fn(), onReturn: jest.fn(),
    };
    const view = render(wrap(
      <TrainingLabBar
        save={createMaxedSave()} returnLabel="Back to Preview" actions={actions}
        run={{
          fighter: 'Orange Tabby', weapons: [getArmoryWeapon('blast-powder')!], surge: null, parry: null, elapsedMs: 10_000, biggestHit: 42, log: [], totalDamage: 42,
          weaponEvolutions: [{ weaponId: 'blast-powder', evoId: 'blast-powder:cluster-charge', phase: 'charging', progress: 0, target: 3, almostReady: false, activeRemainingMs: 0, durationMs: 15000, cooldownRemainingMs: 0, triggersCount: 0 }],
        }}
      />
    ));
    expectNoIds(view, 'training-lab-dps');
    press(view, 'training-lab-tools-toggle');
    expectIds(view, 'training-lab-dps', 'training-lab-peak');

    for (const [id, fn, arg] of [
      ['training-lab-trigger-evo', actions.onTriggerEvo], ['training-lab-step-evo', actions.onAdvanceEvo],
      ['training-lab-parry', actions.onTriggerParry, 'immortal'], ['training-lab-surge', actions.onToggleSurge],
      ['training-dummy-counter_color', actions.onChangeDummyMode, 'counter_color'],
      ['training-lab-reset', actions.onResetDummy], ['training-lab-return', actions.onReturn],
    ] as const) {
      press(view, id);
      if (arg !== undefined) expect(fn).toHaveBeenCalledWith(arg); else expect(fn).toHaveBeenCalledTimes(1);
    }
    expect(view.getByTestId('training-dummy-desc')).toHaveTextContent(/Orange/);
    press(view, 'training-lab-swap-toggle', 'training-swap-weapon-blast-powder');
    expect(actions.onToggleWeapon).toHaveBeenCalledWith('blast-powder');
    press(view, 'training-swap-tab-fighter', 'training-swap-fighter-Sly Fox');
    expect(actions.onSwapFighter).toHaveBeenCalledWith('Sly Fox');
  });
});

describe('[TP-13] replayMoveSnapshot, HighlightStageModal & FightReplay', () => {
  it('replays a deterministic FightRecording up to move i and drives 0.5x / 1x HighlightStageModal', () => {
    const [level, save, rec] = [getLevel('1-2'), { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'] }, new FightRecorder(4242)];
    let state = createRun(level, save, { seed: 4242 });
    const triple = findSet(state)!;
    const action = { type: 'MATCH' as const, cards: triple, rewards: triple.map(baseCardReward), resolveWeapons: true };
    rec.record(action, state);
    state = runReducer(state, action);

    const setMoveIdx = state.log.findIndex(e => e.kind === 'set');
    const snap = replayMoveSnapshot(level, save, rec.toJSON(), setMoveIdx);
    const fallbackSnap = synthesizeHighlightSnapshot(fightReplayOf(state), setMoveIdx, state.weapons);
    expect([setMoveIdx > 0, snap !== null, snap!.boardBefore.length >= 9, snap!.entry.kind, snap!.ignition !== null]).toEqual([true, true, true, 'set', true]);
    expect([fallbackSnap !== null, fallbackSnap!.ignition?.math.hit]).toEqual([true, state.log[setMoveIdx].set?.hit]);

    const replay = render(wrap(<FightReplay run={state} recording={rec.toJSON()} save={save} visible onClose={noop} />));
    expectIds(replay, 'replay-watch-biggest');
    expectNoIds(replay, 'replay-watch-selected');
    expect(snap!.events.find(e => e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit')?.cards?.length).toBeGreaterThanOrEqual(3);

    press(replay, 'replay-watch-biggest');
    expectIds(replay, 'highlight-stage-modal');
    expect(fxClock.slow).toBe(2);
    press(replay, 'highlight-speed-1'); expect(fxClock.slow).toBe(1);
    press(replay, 'highlight-speed-0.5'); expect(fxClock.slow).toBe(2);
    press(replay, 'highlight-replay', 'highlight-close'); expect(fxClock.slow).toBe(1);
    replay.unmount();

    mockReducedMotion = true;
    expect(render(wrap(<HighlightStageModal visible snapshot={snap} onClose={noop} />)).getByText(/STATIC/)).toBeTruthy();
    expect(fxClock.slow).toBe(1);
  });
});

describe('[TP-14] CritterGallery, FieldGuide Critters tab & /dev/fighters', () => {
  it('tracks defeated vs undefeated foes and displays v0.1.173 Parry rule in FieldGuide Critters tab', () => {
    let save = applyLevelResult(createNewSave(), getLevel('1-1'), 2, 0).save;
    save = applyLevelResult(save, getLevel('1-8'), 2, 0).save;
    const foes = collectGalleryFoes(save);
    expect([foes.length > 20, foes.some(f => f.defeated), foes.some(f => !f.defeated), LEVELS.length]).toEqual([true, true, true, 61]);

    const guide = render(wrap(<FieldGuide save={save} onClose={noop} />));
    press(guide, 'guide-tab-critters');
    expectIds(guide, 'critter-gallery', 'critter-gallery-stage');
    press(guide, 'critter-hp-2', 'critter-fighter-react-dizzy_joy', 'critter-gallery-tab-foes');
    const defeatedFoe = foes.find(f => f.defeated && f.parrySpec)!;
    const undefeatedFoe = foes.find(f => !f.defeated)!;
    press(guide, `critter-foe-${defeatedFoe.key}`);
    expectIds(guide, 'critter-foe-parry-rule', `critter-foe-silhouette-${undefeatedFoe.key}`);
  });

  it('app/dev/fighters renders unlocked-all CritterGallery studio wrapper cleanly', () => {
    const view = render(wrap(<DevFightersPage />));
    expectIds(view, 'studio-tab-fighters', 'studio-tab-enemies', 'studio-tab-weapons');
    press(view, 'studio-tab-enemies');
    expectIds(view, 'studio-enemy-card-0');
    press(view, 'studio-tab-weapons');
    view.unmount();

    const emptyGallery = render(wrap(<CritterGallery mode="gallery" save={createNewSave()} />));
    press(emptyGallery, 'critter-gallery-tab-foes');
    expectIds(emptyGallery, 'critter-gallery-no-foes');
  });
});
