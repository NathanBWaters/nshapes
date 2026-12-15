import React from 'react';
import { StyleSheet } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CompanionBubble from '@/adventure/components/CompanionBubble';
import AdventureMap from '@/adventure/components/AdventureMap';
import AdventureRun from '@/adventure/components/AdventureRun';
import BountyBoard from '@/adventure/components/BountyBoard';
import Camp from '@/adventure/components/Camp';
import DamageSourceExplainer from '@/adventure/components/DamageSourceExplainer';
import FieldGuide from '@/adventure/components/FieldGuide';
import LevelPreview from '@/adventure/components/LevelPreview';
import { GearChips, gearModifiers, hasGearChips } from '@/adventure/components/GearChips';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import Card, { CardBoardProvider } from '@/components/Card';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireHeader from '@/spire/components/SpireHeader';
import SpireSetup from '@/spire/components/SpireSetup';
import SpireSwapPicker from '@/spire/components/SpireSwapPicker';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import { createSpireRun, selectSpireNode } from '@/spire/engine/runState';
import { createInitialSpireMeta } from '@/spire/save';
import { NEGATIVE_FUN_TAGS } from '@/analytics/fightEvent';
import type { Card as CardType } from '@/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: { getString: (k: string) => mockKvStore.get(k), set: (k: string, v: string) => mockKvStore.set(k, v), remove: (k: string) => mockKvStore.delete(k) },
}));
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>;

function collectNodes(node: any, out: any[] = []): any[] {
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  if (Array.isArray(node.children)) for (const child of node.children) collectNodes(child, out);
  return out;
}

const assertClampedShrink = (tree: unknown) => {
  const nodes = collectNodes(tree);
  for (const n of nodes) {
    if (n.type === 'Text' && n.props?.numberOfLines) expect((StyleSheet.flatten(n.props?.style) ?? {}).flexShrink).toBeGreaterThan(0);
  }
  return nodes;
};

describe('UI Text Visibility Style-Contract Guardrails', () => {
  it('enforces shrinkable row wrapping contracts on CompanionBubble (static & clickable)', () => {
    const pills = [
      { attr: 'color' as const, status: 'pass' as const, label: 'Color: all red', detail: 'Color: all red', brief: 'Color: all red' },
      { attr: 'shape' as const, status: 'fail' as const, label: 'Shape: 2 diamonds + 1 oval', detail: 'Shape: 2 diamonds + 1 oval', brief: 'Shape: 2 diamonds + 1 oval' },
    ];
    for (const clickable of [false, true]) {
      const screen = render(<CompanionBubble testID="bubble" character="Orange Tabby" badge="Magic Rule" title="The Magic Rule of Set" text="Meow! Tap Dozy Bunny (1-1) to begin! I'll teach you the Magic Rule of Set right on the board!" pills={pills} onPress={clickable ? noop : undefined} />);
      const rootStyle = StyleSheet.flatten(screen.getByTestId('bubble').props.style);
      expect([rootStyle.flexDirection, rootStyle.width, rootStyle.maxWidth, rootStyle.flexShrink, rootStyle.minWidth]).toEqual(['row', '100%', '100%', 1, 0]);

      const nodes = collectNodes(screen.toJSON());
      const bubbleNode = nodes.find(n => n.type === 'View' && StyleSheet.flatten(n.props?.style)?.borderRadius === 12);
      expect(bubbleNode).toBeTruthy();
      const bs = StyleSheet.flatten(bubbleNode.props.style);
      expect([bs.flex, bs.flexShrink, bs.minWidth, bs.maxWidth]).toEqual([1, 1, 0, '100%']);

      const textNodes = nodes.filter(n => n.type === 'Text');
      expect(textNodes.length).toBeGreaterThanOrEqual(5);
      for (const tn of textNodes) {
        const ts = StyleSheet.flatten(tn.props?.style) ?? {};
        if (ts.fontSize !== 9) expect(ts.flexShrink).toBeGreaterThan(0);
      }
      screen.unmount();
    }
  });

  it('keeps AdventureMap guide banner in a bounded container so CompanionBubble wraps cleanly', () => {
    const screen = render(wrap(<AdventureMap save={createNewSave()} onSelectLevel={noop} onOpenCamp={noop} onOpenGuide={noop} onExit={noop} />));
    const s = StyleSheet.flatten(screen.getByTestId('map-guide-banner').props.style);
    expect([s.width, s.maxWidth, s.flexShrink, s.minWidth]).toEqual(['100%', '100%', 1, 0]);
    screen.unmount();
  });

  it('renders crisp countdown badges on all 5 timed Gambles without bogus text when clock is null', () => {
    const base: CardType = { id: 'c1', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false };
    const cases: [string, Partial<CardType>, Record<string, unknown>, number, string][] = [
      ['card-timer-thorn', { id: 'thorn-1', thornAt: 15000 }, {}, 11000, '4s'],
      ['card-timer-curse', { id: 'curse-1', locked: true, cursedUntil: 10000 }, {}, 3000, '7s'],
      ['card-timer-fog', { id: 'fog-1', isFaceDown: true, fogFlipAt: 8000 }, {}, 2000, '6s'],
      ['card-timer-potato', { id: 'potato-1', hot: true }, { potatoAtMs: 12000 }, 4000, '8s'],
    ];
    for (const [tid, patch, overlay, clockMs, txt] of cases) {
      const v = render(<CardBoardProvider overlay={overlay} clockMs={clockMs}><Card card={{ ...base, ...patch }} onClick={noop} /></CardBoardProvider>);
      expect(v.getByTestId(tid)).toBeTruthy();
      expect(v.getByText(txt)).toBeTruthy();
      v.unmount();
    }

    const fuseView = render(<CardBoardProvider overlay={{}} clockMs={9000}><Card card={{ ...base, id: 'fuse-1', fuseAt: 20000, fuseHot: false }} onClick={noop} /></CardBoardProvider>);
    expect(fuseView.getByTestId('card-timer-fuse')).toBeTruthy();
    expect(fuseView.getByText('11s')).toBeTruthy();
    fuseView.rerender(<CardBoardProvider overlay={{}} clockMs={17000}><Card card={{ ...base, id: 'fuse-1', fuseAt: 20000, fuseHot: true }} onClick={noop} /></CardBoardProvider>);
    expect(fuseView.getByText('3s!')).toBeTruthy();
    fuseView.unmount();

    const staticFog = render(<CardBoardProvider overlay={{}} clockMs={null}><Card card={{ ...base, id: 'fog-static', isFaceDown: true, fogFlipAt: 8000 }} onClick={noop} /></CardBoardProvider>);
    expect(staticFog.queryByTestId('card-timer-fog')).toBeNull();
    staticFog.unmount();
  });

  it('highlights Mirror Shard, Tightrope, Holo sheen/badge, and Marked badge on Card without Catalyst copy', () => {
    const baseCard: CardType = { id: 'slot-card', shape: 'diamond', color: 'purple', number: 2, shading: 'solid', selected: false };
    const view = render(<CardBoardProvider overlay={{ mirrorCardIds: new Set(['slot-card']), tightropeCardIds: new Set(['slot-card']) }} clockMs={null}><Card card={{ ...baseCard, holo: true, marked: true }} onClick={noop} /></CardBoardProvider>);
    for (const id of ['card-mirror-frame', 'card-slot-mirror', 'card-tightrope-frame', 'card-slot-tightrope', 'card-holo-sheen', 'card-holo-badge', 'card-marked-badge']) expect(view.getByTestId(id)).toBeTruthy();
    view.unmount();

    const plain = render(<CardBoardProvider overlay={{ mirrorCardIds: new Set(['other']), tightropeCardIds: new Set(['other']) }} clockMs={null}><Card card={baseCard} onClick={noop} /></CardBoardProvider>);
    for (const id of ['card-slot-mirror', 'card-slot-tightrope', 'card-holo-badge', 'card-marked-badge']) expect(plain.queryByTestId(id)).toBeNull();
    plain.unmount();
  });

  it('displays live Trick chips in GearChips without Role Set pills and shows counter alert in WeaponExplainer', () => {
    const save = { ...createNewSave(), armory: ['bounty-poster', 'snowball', 'blast-powder', 'flint-spark'], charms: ['bounty-poster', 'snowball', 'blast-powder', 'flint-spark'], upgrades: { charm_belt: 1 } };
    const run = createRun(getLevel('2-3'), save, { seed: 7, features: new Set(['hearts', 'gear']) });
    const mods = gearModifiers(run);
    expect(hasGearChips(mods)).toBe(true);

    const chips = render(<GearChips run={run} mods={mods} />);
    const bountyChip = chips.getByTestId('run-bounty-chip');
    expect(bountyChip).toBeTruthy();
    expect(chips.queryByTestId('run-role-bonus-damage')).toBeNull();
    expect(StyleSheet.flatten(bountyChip.props.style).maxWidth).toBe('100%');
    chips.unmount();

    const explainer = render(<WeaponExplainer weapon={getArmoryWeapon('flint-spark')!} counter={{ type: 'fire', label: 'Fire Spread', stat: 'fireSpreadChance', baseChance: 18, effectiveChance: 6, reduction: 15 }} defaultOpen />);
    expect(explainer.queryByTestId('weapon-explainer-role-bonus-flint-spark')).toBeNull();
    expect(explainer.getByTestId('weapon-explainer-counter-flint-spark')).toHaveTextContent(/⅓.*18%.*6%/);
    explainer.unmount();
  });

  it('wires enemy counter badges and per-weapon evolution rails inside AdventureRun without Role Set or PowerMeter chips', () => {
    const maxed = createMaxedSave();
    const [flintEvoA] = evolutionsForWeapon('flint-spark'), [blastEvoA] = evolutionsForWeapon('blast-powder');
    const multiSave = {
      ...createNewSave(), seenMechanics: maxed.seenMechanics, seenCoachMarks: maxed.seenCoachMarks,
      armory: ['flint-spark', 'blast-powder', 'mending-charm'], charms: ['flint-spark', 'blast-powder', 'mending-charm'],
      unlockedWeaponEvolutions: [flintEvoA.id, blastEvoA.id], equippedEvolutions: { 'flint-spark': flintEvoA.id, 'blast-powder': blastEvoA.id },
    };
    const view = render(wrap(<AdventureRun level={getLevel('3-5P')} save={multiSave} seed={42} effects={false} onFinish={noop} onQuit={noop} onRestart={noop} onCoachMarkSeen={noop} />));
    expect(view.queryByTestId('run-role-bonus-damage')).toBeNull();
    expect(view.getByTestId('belt-counter-flint-spark')).toBeTruthy();
    expect(view.queryByTestId('belt-counter-blast-powder')).toBeNull();
    expect(view.getByTestId('belt-evo-rail-flint-spark')).toBeTruthy();
    expect(view.getByTestId('belt-evo-rail-blast-powder')).toBeTruthy();
    view.unmount();
  });

  it('enforces 375px-safe width, shrinkable clamped text, and zero Spire/Catalyst copy on WeaponExplainer 1-of-3 Evolution selector', () => {
    const [evoA, evoB] = evolutionsForWeapon('flint-spark');
    const onSelectEvolution = jest.fn();
    const view = render(<WeaponExplainer weapon={getArmoryWeapon('flint-spark')!} defaultOpen evolutionMode="select" showEvolutionsWhenClosed equippedEvolutionId={evoA.id} unlockedEvolutionIds={[evoA.id, evoB.id]} beltSynergyIds={new Set(['burn'])} onSelectEvolution={onSelectEvolution} onJumpToBounty={noop} />);
    expect(view.getByTestId('weapon-explainer-evo-selector-flint-spark')).toBeTruthy();
    const nodes = assertClampedShrink(view.toJSON());
    const allText = nodes.filter(n => n.type === 'Text').map(n => (Array.isArray(n.children) ? n.children.join('') : String(n.children ?? ''))).join(' ');
    expect(allText).not.toMatch(/spire|\bcatalyst\b/i);
    fireEvent.press(view.getByTestId(`evo-option-${evoB.id}`));
    expect(onSelectEvolution).toHaveBeenCalledWith('flint-spark', evoB.id);
    view.unmount();
  });

  it('enforces shrinkable row wrapping layout contracts on DamageSourceExplainer', () => {
    const sourceId = `evo:${evolutionsForWeapon('blast-powder')[0].id}`;
    const view = render(<DamageSourceExplainer sourceId={sourceId} accentColor="#16AA98" badge="MVP" result={{ text: '240 cumulative dmg (48%) · 6 hits · biggest spike +72.', share: 0.48 }} defaultOpen />);
    const cs = StyleSheet.flatten(view.getByTestId(`damage-source-explainer-${sourceId}`).props.style);
    expect([cs.width, cs.maxWidth]).toEqual(['100%', '100%']);
    expect(StyleSheet.flatten(view.getByTestId(`damage-source-what-${sourceId}`).props.style).flexShrink).toBeGreaterThan(0);
    assertClampedShrink(view.toJSON());
    view.unmount();
  });

  it('wraps all 6 negative feedback tag chips cleanly in RoundFunPrompt (default & compact, 375px safe)', () => {
    for (const compact of [false, true]) {
      const view = render(<RoundFunPrompt rating="down" tags={['too_easy', 'bug_in_game']} onChange={noop} compact={compact} testIDPrefix="guard-fun" />);
      const box = StyleSheet.flatten(view.getByTestId('guard-fun-prompt').props.style);
      expect([box.alignSelf, box.maxWidth, box.minWidth]).toEqual(['stretch', '100%', 0]);
      const wrapS = StyleSheet.flatten(view.getByTestId('guard-fun-tags').props.style);
      expect([wrapS.flexDirection, wrapS.flexWrap, wrapS.maxWidth]).toEqual(['row', 'wrap', '100%']);
      expect(NEGATIVE_FUN_TAGS).toHaveLength(6);
      for (const tag of NEGATIVE_FUN_TAGS) {
        expect(StyleSheet.flatten(view.getByTestId(`guard-fun-tag-${tag.id}`).props.style).maxWidth).toBe('100%');
        expect(StyleSheet.flatten(view.getByText(tag.label).props.style).flexShrink).toBeGreaterThan(0);
      }
      view.unmount();
    }
  });

  it('enforces 375px-safe width & shrinkable text contracts on SpireSwapPicker at 6/6', () => {
    const six = ['blast-powder', 'mending-charm', 'flint-spark', 'understudy', 'war-drum', 'snowball'];
    const fullRun = { ...createSpireRun('Orange Tabby', 0, 6060), weapons: six, weaponLevels: Object.fromEntries(six.map(id => [id, 3])) };
    const view = render(<SpireSwapPicker run={fullRun} incomingWeaponId="echo-stone" incomingLevel={3} price={65} onConfirmSwap={noop} onCancel={noop} testIDPrefix="guard-swap" />);
    const ps = StyleSheet.flatten(view.getByTestId('guard-swap-panel').props.style);
    expect([ps.width, ps.maxWidth]).toEqual(['100%', '100%']);
    const ts = StyleSheet.flatten(view.getByText('Belt Full (6/6) — Swap out which weapon?').props.style);
    expect(ts.flexShrink).toBeGreaterThan(0);
    expect(ts.minWidth).toBe(0);
    for (const id of six) expect(view.getByTestId(`guard-swap-drop-${id}`)).toBeTruthy();
    view.unmount();
  });

  it('uses the standard mobile ui/back-arrow icon (never lorc/return-arrow) on navigation back buttons', () => {
    const save = createNewSave(), run = createSpireRun('Orange Tabby', 0, 7777), meta = createInitialSpireMeta();
    const screens: (() => React.ReactElement)[] = [
      () => <SpireHeader run={run} onOpenBuild={noop} onExitToMenu={noop} />,
      () => <SpireSetup activeRun={null} meta={meta} onStartNew={noop} onResume={noop} onAbandonActive={noop} onExit={noop} />,
      () => <AdventureMap save={save} onSelectLevel={noop} onOpenCamp={noop} onOpenGuide={noop} onExit={noop} />,
      () => <Camp save={save} onChange={noop} onClose={noop} />,
      () => <BountyBoard save={save} onClose={noop} />,
      () => <FieldGuide save={save} onClose={noop} />,
    ];
    for (const makeElement of screens) {
      const view = render(wrap(makeElement()));
      expect(view.getAllByLabelText('icon-ui/back-arrow').length).toBeGreaterThanOrEqual(1);
      expect(view.queryByLabelText('icon-lorc/return-arrow')).toBeNull();
      view.unmount();
    }
  });

  it('renders LevelPreview 4-tab ManilaTabs with equal-width flexBasis:0, stacked big icons over clean labels, and no 0/7 or 5/5 clutter badges', () => {
    const maxed = createMaxedSave();
    const save = { ...maxed, stars: { ...maxed.stars, '3-1': 0 }, charms: maxed.armory.slice(0, 5) };
    const view = render(
      wrap(
        <LevelPreview
          level={getLevel('3-1')}
          save={save}
          onClose={noop}
          onPlay={noop}
          onSelectFighter={noop}
          onSelectCharm={noop}
          onShowMechanic={noop}
        />
      )
    );

    const tabIds = ['preview-tab-briefing', 'preview-tab-enemy', 'preview-tab-objectives', 'preview-tab-loadout'] as const;
    const expectedLabels = ['Brief', 'Enemy', 'Goals', 'Belt'];
    const tabBar = view.getByTestId('preview-tabs');
    const barText = collectNodes(view.toJSON())
      .filter(n => n.type === 'Text' && typeof n.children?.[0] === 'string')
      .map(n => n.children[0] as string);

    expect(barText).not.toContain('0/7');
    expect(barText).not.toContain('5/5');
    expect(tabBar).toBeTruthy();

    tabIds.forEach((id, idx) => {
      const tabNode = view.getByTestId(id);
      const tabStyle = StyleSheet.flatten(typeof tabNode.props.style === 'function' ? tabNode.props.style({ pressed: false }) : tabNode.props.style);
      expect([tabStyle.flex, tabStyle.flexBasis, tabStyle.minWidth]).toEqual([1, 0, 0]);
      expect(tabNode).toHaveTextContent(expectedLabels[idx]);
    });

    const tabTree = collectNodes(view.toJSON()).filter(n => tabIds.includes(n.props?.testID));
    expect(tabTree).toHaveLength(4);
    for (const tabJson of tabTree) {
      const descendants = collectNodes(tabJson);
      const stackedCol = descendants.find(n => n.type === 'View' && StyleSheet.flatten(n.props?.style)?.flexDirection === 'column');
      expect(stackedCol).toBeTruthy();
      const labelNode = descendants.find(n => n.type === 'Text');
      const labelStyle = StyleSheet.flatten(labelNode.props?.style);
      expect(labelStyle.fontSize).toBeGreaterThanOrEqual(11);
      expect(labelStyle.flexShrink).toBeGreaterThan(0);
    }
    view.unmount();
  });

  it('renders Starfall Summit SpireSetup (3 tabs) and SpireEncounterPreview (4 tabs) with equal-width stacked icons, clean labels, and no (1/6) clutter', () => {
    const setupView = render(
      wrap(
        <SpireSetup
          activeRun={null}
          meta={createInitialSpireMeta()}
          onStartNew={noop}
          onResume={noop}
          onAbandonActive={noop}
          onExit={noop}
        />
      )
    );
    const setupTabIds = ['spire-mode-solo', 'spire-tab-daily', 'spire-mode-coop'] as const;
    const setupLabels = ['Solo', 'Daily', 'Co-Op'];
    setupTabIds.forEach((id, idx) => {
      const tabNode = setupView.getByTestId(id);
      const tabStyle = StyleSheet.flatten(typeof tabNode.props.style === 'function' ? tabNode.props.style({ pressed: false }) : tabNode.props.style);
      expect([tabStyle.flex, tabStyle.flexBasis, tabStyle.minWidth]).toEqual([1, 0, 0]);
      expect(tabNode).toHaveTextContent(setupLabels[idx]);
    });
    setupView.unmount();

    const base = createSpireRun('Orange Tabby', 0, 4242);
    const inPreview = selectSpireNode(base, reachableNodeIds(base.map, null)[0]);
    const preview = render(
      wrap(
        <SpireEncounterPreview
          run={inPreview}
          encounter={inPreview.activeEncounter!}
          onFight={noop}
          onInspectBuild={noop}
          onBack={noop}
        />
      )
    );

    const previewTabIds = ['spire-preview-tab-briefing', 'spire-preview-tab-enemy', 'spire-preview-tab-goals', 'spire-preview-tab-gear'] as const;
    const previewLabels = ['Brief', 'Enemy', 'Goals', 'Belt'];
    previewTabIds.forEach((id, idx) => {
      const tabNode = preview.getByTestId(id);
      const tabStyle = StyleSheet.flatten(typeof tabNode.props.style === 'function' ? tabNode.props.style({ pressed: false }) : tabNode.props.style);
      expect([tabStyle.flex, tabStyle.flexBasis, tabStyle.minWidth]).toEqual([1, 0, 0]);
      expect(tabNode).toHaveTextContent(previewLabels[idx]);
      expect(tabNode).not.toHaveTextContent(/\(\d+\/\d+\)/);
    });

    const tabTree = collectNodes(preview.toJSON()).filter(n => previewTabIds.includes(n.props?.testID));
    expect(tabTree).toHaveLength(4);
    for (const tabJson of tabTree) {
      const descendants = collectNodes(tabJson);
      const stackedCol = descendants.find(n => n.type === 'View' && StyleSheet.flatten(n.props?.style)?.flexDirection === 'column');
      expect(stackedCol).toBeTruthy();
      const labelNode = descendants.find(n => n.type === 'Text');
      const labelStyle = StyleSheet.flatten(labelNode.props?.style);
      expect(labelStyle.fontSize).toBeGreaterThanOrEqual(11);
      expect(labelStyle.flexShrink).toBeGreaterThan(0);
    }
    preview.unmount();
  });
});
