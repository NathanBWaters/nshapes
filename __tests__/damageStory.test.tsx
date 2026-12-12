/**
 * Brotato-style Cumulative Weapon/Passive Damage Story (`damageStory.ts`)
 * & Shared Component (`BattleDamageStory.tsx`) tests across Adventure Mode
 * and Starfall Spire.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  buildDamageStory,
  buildSpireRunDamageStory,
  mergeSpireDamageLedger,
  resolveDamageSourceMeta,
  type DamageSourceSummary,
  type DamageStory,
} from '@/adventure/engine/damageStory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { PASSIVES } from '@/adventure/data/passives';
import { simulateRun, BOTS } from '@/adventure/engine/bot';
import { getLevel } from '@/adventure/data/levels';
import { applyLevelResult, createMaxedSave, createNewSave } from '@/adventure/progress';
import { computeStars, createRun, runReducer } from '@/adventure/engine/run';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import FightReplay from '@/adventure/components/FightReplay';
import LevelResults from '@/adventure/components/LevelResults';
import type { FightReplayData } from '@/adventure/history';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import { completeSpireBattle, createSpireRun, selectSpireNode } from '@/spire/engine/runState';
import { buildSpireWeaponBuilds, SPIRE_FIGHT_FEATURES, spireEncounterToLevel, spireHeldWeapons, spireRunOverrides, spireRunToVirtualSave } from '@/spire/engine/bridge';
import type { SpireLastFightSnapshot } from '@/spire/types';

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
  Pattern: 'Pattern',
}));

jest.mock('@/utils/storage', () => ({
  storage: { getString: jest.fn(() => undefined), set: jest.fn() },
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    {},
    {
      get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined),
    }
  );
  return { band, sfx: () => undefined, sound: { play: () => undefined } };
});

jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView, Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(
      RNView,
      { testID: `icon-${name}` },
      ReactActual.createElement(RNText, null, name)
    );
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy.name}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { id: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon.id}` }),
  };
});

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider
    initialMetrics={{
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    }}
  >
    {node}
  </SafeAreaProvider>
);

const noop = () => {};

const runGearedFight = () => {
  const save = createMaxedSave();
  const level = getLevel('2-4');
  const sim = simulateRun(level, save, BOTS.expert, 7);
  return { save, level, run: sim.state };
};

describe('damageStory attribution & timeline engine', () => {
  it('conserves exact fight damage and produces monotonic cumulative timelines on a geared Adventure fight', () => {
    const { run } = runGearedFight();
    const story = buildDamageStory(run);

    expect(story.totalDamage).toBeGreaterThan(0);
    expect(story.xAxisMode).toBe('time');
    expect(story.sources.length).toBeGreaterThanOrEqual(3);
    expect(story.chartSources.length).toBeGreaterThan(0);
    expect(story.chartSources.length).toBeLessThanOrEqual(5);

    // Conservation: sum of individual sources equals total fight damage within rounding tolerance
    const attributedSum = story.sources.reduce((acc, s) => acc + s.totalDamage, 0);
    expect(Math.abs(attributedSum - story.totalDamage)).toBeLessThanOrEqual(story.sources.length);

    // Sources sorted descending by cumulative damage
    for (let i = 1; i < story.sources.length; i++) {
      expect(story.sources[i - 1].totalDamage).toBeGreaterThanOrEqual(story.sources[i].totalDamage);
    }

    // Weapon attribution includes canonical weaponId so WeaponExplainer can inspect it
    const weapons = story.sources.filter(s => s.kind === 'weapon');
    expect(weapons.length).toBeGreaterThan(0);
    for (const w of weapons) {
      expect(typeof w.weaponId).toBe('string');
      expect(w.weaponId!.length).toBeGreaterThan(0);
    }

    // Timeline starts at 0 and climbs monotonically to totalDamage
    expect(story.points[0].totalCumulative).toBe(0);
    for (let i = 1; i < story.points.length; i++) {
      expect(story.points[i].totalCumulative).toBeGreaterThanOrEqual(story.points[i - 1].totalCumulative);
    }
    expect(Math.round(story.points[story.points.length - 1].totalCumulative)).toBe(Math.round(story.totalDamage));

    // Crescendo beats stay cleanly inside [0.06, 0.985] and strictly ascending
    expect(story.crescendoBeats.length).toBeGreaterThan(0);
    expect(story.crescendoBeats.length).toBeLessThanOrEqual(7);
    for (let i = 0; i < story.crescendoBeats.length; i++) {
      const b = story.crescendoBeats[i];
      expect(b.progress).toBeGreaterThanOrEqual(0.06);
      expect(b.progress).toBeLessThanOrEqual(0.985);
      if (i > 0) expect(b.pointIndex).toBeGreaterThan(story.crescendoBeats[i - 1].pointIndex);
    }

    expect(story.headline.length).toBeGreaterThan(10);
  });

  it('accumulates floor-by-floor Spire damage across wins and defeats into a full-climb story', () => {
    const { run: fight1 } = runGearedFight();
    const { run: fight2 } = runGearedFight();

    const step1 = mergeSpireDamageLedger(undefined, undefined, 1, fight1);
    const step2 = mergeSpireDamageLedger(step1.sourceDamage, step1.floorLedger, 2, fight2);

    expect(step2.floorLedger).toHaveLength(2);
    expect(step2.floorLedger[0].floor).toBe(1);
    expect(step2.floorLedger[1].floor).toBe(2);

    const climbStory = buildSpireRunDamageStory(step2.sourceDamage, step2.floorLedger);
    expect(climbStory).not.toBeNull();
    expect(climbStory!.xAxisMode).toBe('floors');
    expect(climbStory!.points).toHaveLength(3); // Start + Floor 1 + Floor 2
    expect(climbStory!.points[0].label).toBe('Start');
    expect(climbStory!.points[1].label).toBe('Floor 1');
    expect(climbStory!.points[2].label).toBe('Floor 2');
    expect(Math.round(climbStory!.totalDamage)).toBe(Math.round(fight1.totalDamage + fight2.totalDamage));

    // Complete a real Spire battle (both victory & defeat) and verify sourceDamage persists on SpireRun.stats
    let spire = createSpireRun('Orange Tabby', 0, 101);
    const firstNode = spire.map.nodes.find(n => n.row === 0 && n.encounter);
    expect(firstNode).toBeTruthy();
    spire = selectSpireNode(spire, firstNode!.id);
    const lvl = spireEncounterToLevel(spire, spire.activeEncounter!);
    const simWon = simulateRun(lvl, createNewSave(), BOTS.expert, 17).state;
    const wonSpire = completeSpireBattle(spire, { ...simWon, status: 'won', endReason: 'defeated', foeHp: 0 });
    expect(wonSpire.stats.sourceDamage).toBeDefined();
    expect(wonSpire.stats.floorLedger).toHaveLength(1);
    expect(Object.keys(wonSpire.stats.sourceDamage!).length).toBeGreaterThan(0);

    const lostSpire = completeSpireBattle(spire, { ...simWon, status: 'lost', endReason: 'hearts', hearts: 0 });
    expect(lostSpire.phase).toBe('defeat');
    expect(lostSpire.stats.sourceDamage).toBeDefined();
    expect(lostSpire.stats.floorLedger).toHaveLength(1);
  });

  it('attributes Spire fights with zero Power Scaling and credits active Evolutions by their canonical name & kind', () => {
    let spire = createSpireRun('Corgi', 0, 2027);
    const firstNode = spire.map.nodes.find(n => n.row === 0 && n.encounter)!;
    spire = selectSpireNode(spire, firstNode.id);
    const sim = simulateRun(
      spireEncounterToLevel(spire, spire.activeEncounter!),
      spireRunToVirtualSave(spire),
      BOTS.expert,
      42,
      undefined,
      {
        skipPicks: true,
        features: new Set(SPIRE_FIGHT_FEATURES),
        overrides: spireRunOverrides(spire),
      }
    );
    const story = buildDamageStory(sim.state);
    expect(story.sources.find(s => s.id === 'power:scale')).toBeUndefined();
    expect(story.sources.find(s => s.name === 'Active Evolution')).toBeUndefined();

    // Direct-damage evolutions (e.g. Crack the Vessel) are credited under canonical name & `kind: 'evolution'` (even with zero universal chassis)
    const evoDef = getWeaponEvolution('life-vessel:titans-pulse')!;
    const evoSave = {
      ...createMaxedSave(),
      selectedFighter: 'Axolotl' as const,
      armory: ['life-vessel'],
      charms: ['life-vessel'],
      unlockedWeaponEvolutions: [evoDef.id],
      equippedEvolutions: { 'life-vessel': evoDef.id },
    };
    let evoRun = createRun(getLevel('2-4'), evoSave, { seed: 42 });
    evoRun = runReducer(evoRun, { type: 'DEV_TRIGGER_EVO', weaponId: 'life-vessel' });
    const evoStory = buildDamageStory(evoRun);
    const evoRow = evoStory.sources.find(s => s.kind === 'evolution' && s.id === `evo:${evoDef.id}`);
    expect(evoRow).toBeDefined();
    expect(evoRow!.name).toBe(evoDef.name);
    expect(evoRow!.totalDamage).toBeGreaterThan(0);
  });
});

describe('BattleDamageStory shared UI across Adventure Mode and Starfall Spire', () => {
  it('renders by default on geared LevelResults and opens canonical WeaponExplainer when tapping a weapon row', () => {
    const { save, level, run } = runGearedFight();
    const stars = Math.max(1, computeStars(run));
    const result = applyLevelResult(save, level, stars, 0, run);
    const story = buildDamageStory(run);
    const weaponIdx = story.sources.slice(0, 4).findIndex(s => s.kind === 'weapon');

    const view = render(
      wrap(
        <LevelResults
          level={level}
          run={run}
          stars={stars}
          result={result}
          unlocksRevealed
          nextLevel={null}
          nextUnlocked={false}
          onRetry={noop}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );

    // Expanded by default on LevelResults so Damage Breakdown is front & center (and toggle collapses/re-expands cleanly)
    expect(view.getByTestId('battle-damage-story')).toBeTruthy();
    expect(view.getByTestId('battle-damage-story-chart')).toBeTruthy();
    expect(view.getByTestId('battle-damage-story-rows')).toBeTruthy();
    expect(view.queryByTestId('battle-damage-story-replay-btn')).toBeNull();
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(view.queryByTestId('battle-damage-story-chart')).toBeNull();
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(view.getByTestId('battle-damage-story-chart')).toBeTruthy();

    // Tap a row (weapon if in top 4, else row 0) to isolate its curve & expand inspector directly under that row
    const tapIdx = weaponIdx >= 0 ? weaponIdx : 0;
    fireEvent.press(view.getByTestId(`battle-damage-story-row-${tapIdx}`));
    const inspector = view.getByTestId('battle-damage-story-inspector');
    expect(inspector).toBeTruthy();
    const tappedItem = view.getByTestId(`battle-damage-story-item-${tapIdx}`);
    // Verify the inspector is rendered inline inside the tapped row's container (not at the bottom of the list)
    expect(tappedItem.findByProps({ testID: 'battle-damage-story-inspector' })).toBeTruthy();
    if (story.sources.length > 1) {
      const otherIdx = tapIdx === 0 ? 1 : 0;
      fireEvent.press(view.getByTestId(`battle-damage-story-row-${otherIdx}`));
      expect(
        view.getByTestId(`battle-damage-story-item-${otherIdx}`).findByProps({ testID: 'battle-damage-story-inspector' })
      ).toBeTruthy();
    }
  });

  it('respects reduced motion, starts collapsed with summary total, and shows final total immediately when expanded', () => {
    const { run } = runGearedFight();
    const story = buildDamageStory(run);
    const view = render(
      wrap(<BattleDamageStory story={story} weaponBuilds={run.weaponBuilds} reduced muted />)
    );
    expect(view.queryByTestId('battle-damage-story-replay-btn')).toBeNull();
    expect(view.getByTestId('battle-damage-story-summary-total').props.children.join('')).toContain(
      Math.round(story.totalDamage).toLocaleString()
    );
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(view.getByTestId('battle-damage-story-total').props.children.join('')).toContain(
      Math.round(story.totalDamage).toLocaleString()
    );
  });

  it('renders on SpireRewardScreen and SpireEndScreen (default collapsed, with Climb / Last Fight scope toggle)', () => {
    const { run: fight1 } = runGearedFight();
    const { run: fight2 } = runGearedFight();
    let spire = createSpireRun('Sly Fox', 0, 555);
    const firstNode = spire.map.nodes.find(n => n.row === 0 && n.encounter)!;
    spire = selectSpireNode(spire, firstNode.id);
    // Win floor 1
    spire = completeSpireBattle(spire, { ...fight1, status: 'won', endReason: 'defeated', foeHp: 0 });
    const snapshot: SpireLastFightSnapshot = {
      run: fight2,
      weapons: spireHeldWeapons(spire),
      builds: buildSpireWeaponBuilds(spire),
    };

    const rewardView = render(
      wrap(
        <SpireRewardScreen
          run={spire}
          reward={spire.reward!}
          lastFight={snapshot}
          onClaimWeapon={noop}
          onRerollWeapons={noop}
          onSkipWeapon={noop}
          onContinue={noop}
        />
      )
    );
    expect(rewardView.getByTestId('spire-reward-damage-story')).toBeTruthy();
    expect(rewardView.queryByTestId('spire-reward-damage-story-chart')).toBeNull();
    fireEvent.press(rewardView.getByTestId('spire-reward-damage-story-toggle'));
    expect(rewardView.getByTestId('spire-reward-damage-story-chart')).toBeTruthy();
    rewardView.unmount();

    // Add a 2nd floor to spire.stats so SpireEndScreen offers both Full Climb and Final Fight toggle
    const merged2 = mergeSpireDamageLedger(spire.stats.sourceDamage, spire.stats.floorLedger, 2, fight2);
    const endedSpire = {
      ...spire,
      floor: 2,
      phase: 'victory' as const,
      stats: { ...spire.stats, ...merged2, floorsCleared: 2 },
    };

    const endView = render(
      wrap(
        <SpireEndScreen
          run={endedSpire}
          victory
          lastFight={snapshot}
          onNewRun={noop}
          onExitToMenu={noop}
        />
      )
    );
    expect(endView.getByTestId('spire-end-damage-story')).toBeTruthy();
    fireEvent.press(endView.getByTestId('spire-end-damage-story-toggle'));
    expect(endView.getByTestId('spire-story-scope-climb')).toBeTruthy();
    expect(endView.getByTestId('spire-story-scope-final')).toBeTruthy();

    fireEvent.press(endView.getByTestId('spire-story-scope-final'));
    expect(endView.getByText('FINAL FIGHT DAMAGE')).toBeTruthy();
    fireEvent.press(endView.getByTestId('spire-story-scope-climb'));
    expect(endView.getByText('FULL CLIMB DAMAGE')).toBeTruthy();
  });

  it('resolves Shading Surge, Trap Defusal, Workshop Upgrades, and Summit copy cleanly in damageStory', () => {
    // Shading Surge resolves to bonus:surge
    expect(resolveDamageSourceMeta({ label: 'Shading Surge' }).id).toBe('bonus:surge');

    // Traps cleared flat item resolves to bonus:traps
    expect(resolveDamageSourceMeta({ label: 'Traps cleared' })).toMatchObject({
      id: 'bonus:traps',
      name: 'Trap Defusal',
    });

    // Workshop upgrade
    expect(resolveDamageSourceMeta({ label: 'Heavy Hitter' }).id).toBe('upgrade:heavy_hitter');

    // Full climb story uses Starfall Summit wording (never stale "Spire" copy)
    const { run: fight } = runGearedFight();
    const merged = mergeSpireDamageLedger(undefined, undefined, 1, fight);
    const climbStory = buildSpireRunDamageStory(merged.sourceDamage, merged.floorLedger);
    expect(climbStory).not.toBeNull();
    expect(climbStory!.headline).not.toMatch(/\bSpire\b/i);
  });

  it('opens rich DamageSourceExplainer cards for every non-weapon breakdown source and keeps WeaponExplainer for weapons', () => {
    const cluster = getWeaponEvolution('blast-powder:cluster-charge')!;

    const makeSource = (
      partial: Pick<DamageSourceSummary, 'id' | 'name' | 'kind' | 'icon' | 'color' | 'totalDamage'> & { weaponId?: string }
    ): DamageSourceSummary => ({
      ...partial,
      share: partial.totalDamage / 1420,
      hits: 4,
      biggestHit: Math.round(partial.totalDamage * 0.4),
      cumulative: [0, partial.totalDamage],
    });

    const sources: DamageSourceSummary[] = [
      makeSource({ id: 'weapon:blast-powder', weaponId: 'blast-powder', name: 'Blast Powder', kind: 'weapon', icon: 'lorc/bright-explosion', color: '#F5B800', totalDamage: 200 }),
      makeSource({ id: `evo:${cluster.id}`, weaponId: cluster.weaponId, name: cluster.name, kind: 'evolution', icon: cluster.icon, color: '#16AA98', totalDamage: 180 }),
      makeSource({ id: 'bonus:parry', name: 'Set-Parry Counter', kind: 'bonus', icon: 'lorc/sword-clash', color: '#F0483E', totalDamage: 160 }),
      makeSource({ id: 'bonus:surge', name: 'Shading Surge', kind: 'bonus', icon: 'lorc/power-lightning', color: '#38BDF8', totalDamage: 150 }),
      makeSource({ id: 'bonus:rainbow', name: 'Rainbow Strike', kind: 'bonus', icon: 'lorc/rainbow-star', color: '#FB923C', totalDamage: 140 }),
      makeSource({ id: 'bonus:purity', name: 'Purity Chain', kind: 'bonus', icon: 'lorc/crystal-shine', color: '#C084FC', totalDamage: 130 }),
      makeSource({ id: 'bonus:traps', name: 'Trap Defusal', kind: 'bonus', icon: 'lorc/checked-shield', color: '#4ADE80', totalDamage: 120 }),
      makeSource({ id: 'passive:scrappy', name: PASSIVES.scrappy.name, kind: 'passive', icon: PASSIVES.scrappy.icon, color: '#F5B800', totalDamage: 110 }),
      makeSource({ id: 'upgrade:heavy_hitter', name: 'Heavy Hitter', kind: 'passive', icon: 'lorc/fist', color: '#FB923C', totalDamage: 60 }),
      makeSource({ id: 'set:cards', name: 'Matched Sets', kind: 'set', icon: 'lorc/crossed-swords', color: '#C084FC', totalDamage: 30 }),
      makeSource({ id: 'set:card_bonus', name: 'Power, Holo & Charged Cards', kind: 'bonus', icon: 'lorc/flat-star', color: '#4ADE80', totalDamage: 20 }),
      makeSource({ id: 'bonus:holo', name: 'Holo Shine', kind: 'bonus', icon: 'delapouite/sparkles', color: '#16AA98', totalDamage: 15 }),
      makeSource({ id: 'fx:burn', name: 'Burn Damage', kind: 'bonus', icon: 'lorc/candle-flame', color: '#F0483E', totalDamage: 15 }),
    ];

    const story: DamageStory = {
      totalDamage: 1420,
      durationMs: 60000,
      xAxisMode: 'time',
      sources,
      chartSources: sources.slice(0, 5),
      points: [
        { tMs: 0, label: '0:00', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 60000, label: '1:00', totalCumulative: 1420, stepDamage: 1420, peakSourceId: 'weapon:blast-powder' },
      ],
      headline: 'Blast Powder led with 200 dmg (14%)',
      crescendoBeats: [],
    };

    const view = render(
      wrap(
        <BattleDamageStory
          story={story}
          equippedEvolutions={{ 'blast-powder': cluster.id }}
          reduced
          muted
        />
      )
    );
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    fireEvent.press(view.getByTestId('battle-damage-story-show-all'));

    // 1. Standard weapon MUST render canonical WeaponExplainer (never DamageSourceExplainer!)
    fireEvent.press(view.getByTestId('battle-damage-story-row-0'));
    expect(view.getByTestId('weapon-explainer-blast-powder')).toBeTruthy();
    expect(view.queryByTestId('damage-source-explainer-weapon:blast-powder')).toBeNull();

    // 2. Per-Weapon Permanent Evolution (zero universal +0 boilerplate or stale timed duration)
    fireEvent.press(view.getByTestId('battle-damage-story-row-1'));
    expect(view.getByTestId(`damage-source-explainer-evo:${cluster.id}`)).toBeTruthy();
    expect(view.getByTestId(`damage-source-what-evo:${cluster.id}`)).toHaveTextContent(
      cluster.tagline.replace(/\{evo\}/g, 'EVO'),
      { exact: false }
    );
    expect(view.getByTestId(`damage-source-what-evo:${cluster.id}`)).toHaveTextContent(
      /Permanent — stays active all fight/
    );
    expect(view.getByTestId(`damage-source-what-evo:${cluster.id}`)).not.toHaveTextContent(/Lasts \d+s/);
    expect(view.getByTestId(`damage-source-what-evo:${cluster.id}`)).not.toHaveTextContent(/\+0 opening burst|\+0 flat base|\+0% Set multiplier/);
    expect(view.getByTestId(`damage-source-result-evo:${cluster.id}`)).toHaveTextContent(/THIS BATTLE.*180 total damage/);
    fireEvent.press(view.getByTestId(`damage-source-toggle-evo:${cluster.id}`));
    expect(view.getByTestId(`damage-source-more-evo:${cluster.id}`)).toHaveTextContent(cluster.conditionText, { exact: false });

    // 3. Set-Parry Counter
    fireEvent.press(view.getByTestId('battle-damage-story-row-2'));
    expect(view.getByTestId('damage-source-what-bonus:parry')).toHaveTextContent(/×1\.25.*×1\.35/);
    fireEvent.press(view.getByTestId('damage-source-toggle-bonus:parry'));
    expect(view.getByTestId('damage-source-more-bonus:parry')).toHaveTextContent(/Perfect Parry.*Stagger/);
    expect(view.getByTestId('damage-source-more-bonus:parry')).not.toHaveTextContent(/Evolution progress tick/i);

    // 4. Trait Surge (+1 Trait · ×4)
    fireEvent.press(view.getByTestId('battle-damage-story-row-3'));
    expect(view.getByTestId('damage-source-what-bonus:surge')).toHaveTextContent(/45 seconds.*15 seconds.*\+1 Trait.*×4/);

    // 5. Rainbow Strike
    fireEvent.press(view.getByTestId('battle-damage-story-row-4'));
    expect(view.getByTestId('damage-source-what-bonus:rainbow')).toHaveTextContent(/all 3 cards have different colors/);

    // 6. Purity Chain
    fireEvent.press(view.getByTestId('battle-damage-story-row-5'));
    expect(view.getByTestId('damage-source-what-bonus:purity')).toHaveTextContent(/Escalating across diversity tiers/);

    // 7. Trap Defusal
    fireEvent.press(view.getByTestId('battle-damage-story-row-6'));
    expect(view.getByTestId('damage-source-what-bonus:traps')).toHaveTextContent(/Time Bombs or Snares/);

    // 8. Fighter Passive
    fireEvent.press(view.getByTestId('battle-damage-story-row-7'));
    expect(view.getByTestId('damage-source-explainer-passive:scrappy')).toHaveTextContent('Orange Tabby Passive', { exact: false });
    expect(view.getByTestId('damage-source-what-passive:scrappy')).toHaveTextContent(PASSIVES.scrappy.text, { exact: false });

    // 9. Workshop Upgrade
    fireEvent.press(view.getByTestId('battle-damage-story-row-8'));
    expect(view.getByTestId('damage-source-explainer-upgrade:heavy_hitter')).toHaveTextContent('UPGRADE', { exact: false });
    expect(view.getByTestId('damage-source-what-upgrade:heavy_hitter')).toHaveTextContent(/\+2.*base damage|\+1 damage/i);

    // 10. Matched Sets, Power/Holo/Charged Cards, Holo Shine, Burn FX
    fireEvent.press(view.getByTestId('battle-damage-story-row-9'));
    expect(view.getByTestId('damage-source-what-set:cards')).toHaveTextContent(/Base damage from every valid 3-card match/);

    fireEvent.press(view.getByTestId('battle-damage-story-row-10'));
    expect(view.getByTestId('damage-source-what-set:card_bonus')).toHaveTextContent(/Power cards.*Holo cards.*War Drum boosts/);

    fireEvent.press(view.getByTestId('battle-damage-story-row-11'));
    expect(view.getByTestId('damage-source-what-bonus:holo')).toHaveTextContent(/Each Holo card matched adds \+4 base damage and \+20% additive match multiplier/);

    fireEvent.press(view.getByTestId('battle-damage-story-row-12'));
    expect(view.getByTestId('damage-source-what-fx:burn')).toHaveTextContent(/Burning cards scorch the foe/);

    view.unmount();

    // Verify full-climb mode (`xAxisMode: 'floors'`) labels result strip as "THIS CLIMB"
    const climbView = render(
      wrap(<BattleDamageStory story={{ ...story, xAxisMode: 'floors' }} reduced muted />)
    );
    fireEvent.press(climbView.getByTestId('battle-damage-story-toggle'));
    fireEvent.press(climbView.getByTestId('battle-damage-story-row-1'));
    expect(climbView.getByTestId(`damage-source-result-evo:${cluster.id}`)).toHaveTextContent('THIS CLIMB', { exact: false });
    climbView.unmount();
  });

  it('upgrades FightReplay non-weapon cards (Evolutions, Passives) to DamageSourceExplainer while preserving testIDs', () => {
    const evoId = 'blast-powder:cluster-charge';
    const replay: FightReplayData = {
      levelId: '2-4',
      foeName: 'Test Foe',
      fighter: 'Orange Tabby',
      status: 'won',
      endReason: 'defeated',
      totalDamage: 120,
      matches: 3,
      mistakes: 0,
      elapsedMs: 20000,
      maxHearts: 5,
      weapons: ['blast-powder', 'flint-spark'],
      weaponBuilds: {},
      equippedEvolutions: { 'blast-powder': evoId },
      passives: ['nine_lives', 'scrappy'],
      log: [
        {
          t: 5000,
          wave: 0,
          kind: 'set',
          damage: 60,
          setDamage: 30,
          coins: 0,
          hearts: 5,
          heartsDelta: 0,
          foeHp: 60,
          foeMaxHp: 120,
          lines: [
            { type: 'evolution_start', text: 'Cluster Charge', source: 'Cluster Charge', sourceRef: `evo:${evoId}` },
            { type: 'hit', amount: 18, text: 'Cluster Charge', source: 'Cluster Charge', sourceRef: `evo:${evoId}` },
          ],
        },
      ],
    };

    const view = render(wrap(<FightReplay replay={replay} visible onClose={noop} />));

    // Weapons still use WeaponExplainer
    expect(view.getByTestId('weapon-explainer-blast-powder')).toBeTruthy();
    expect(view.getByTestId('weapon-explainer-flint-spark')).toBeTruthy();

    // Evolution timeline chips & non-weapon DamageSourceExplainer cards mount cleanly
    expect(view.getByTestId('replay-evos-triggered')).toBeTruthy();
    expect(view.getByTestId(`replay-gear-evo:${evoId}`)).toBeTruthy();
    expect(view.getByTestId('replay-gear-passive:nine_lives')).toBeTruthy();
    expect(view.getByTestId('replay-gear-passive:scrappy')).toBeTruthy();

    // Rich canonical copy & expandable details work inside FightReplay too
    expect(view.getByTestId(`damage-source-what-evo:${evoId}`)).toHaveTextContent(/Permanent — stays active all fight/);
    expect(view.getByTestId(`damage-source-what-evo:${evoId}`)).not.toHaveTextContent(/Lasts \d+s/);
    expect(view.getByTestId('damage-source-what-passive:scrappy')).toHaveTextContent(PASSIVES.scrappy.text, { exact: false });

    view.unmount();
  });

  it('attributes legacy unattributed Encore! hit lines to weapon:encore-mask (defense-in-depth)', () => {
    const base = createRun(
      getLevel('2-4'),
      { ...createNewSave(), armory: ['encore-mask'], charms: ['encore-mask'] },
      { seed: 42 }
    );
    const story = buildDamageStory({
      ...base,
      totalDamage: 32,
      elapsedMs: 4000,
      log: [
        {
          t: 4000,
          wave: 0,
          kind: 'time',
          damage: 32,
          setDamage: 0,
          coins: 0,
          hearts: 4,
          heartsDelta: 0,
          foeHp: 68,
          foeMaxHp: 100,
          lines: [{ type: 'hit', amount: 32, text: 'Encore!' }],
        },
      ],
    });
    const encoreSrc = story.sources.find(s => s.id === 'weapon:encore-mask');
    expect(encoreSrc).toBeDefined();
    expect(encoreSrc!.totalDamage).toBeCloseTo(32, 4);
    expect(story.sources.some(s => s.id === 'fx:triggered')).toBe(false);
  });

  it('never attributes damage to board trait count (bonus:dimension) and scales real weapon/match/multiplier shares proportionally', () => {
    const base = createRun(
      getLevel('3-1'),
      { ...createNewSave(), armory: ['war-drum', 'rainbow-charm'], charms: ['war-drum', 'rainbow-charm'] },
      { seed: 77 }
    );

    // Case A: 3 Traits (×16) with flat base only (Matches 6 + War Drum 10 = 16 -> 256 total)
    const storyFlatOnly = buildDamageStory({
      ...base,
      totalDamage: 256,
      elapsedMs: 4000,
      log: [
        {
          t: 4000,
          wave: 0,
          kind: 'set',
          damage: 256,
          setDamage: 256,
          coins: 0,
          hearts: 5,
          heartsDelta: 0,
          foeHp: 1000,
          foeMaxHp: 1256,
          set: {
            cards: 6,
            cardCount: 3,
            baseCards: 6,
            collateral: {},
            flatBonus: 10,
            flatItems: [{ label: 'War Drum', amount: 10, sourceRef: 'weapon:war-drum' }],
            dimensionMultiplier: 16,
            effectiveDimensions: 3,
            multiplier: 16,
            multItems: [{ label: '3 Traits', amount: 16, sourceRef: 'bonus:dimension' }],
            rainbow: false,
            extra: 0,
            hit: 256,
            diffTraits: 2,
            graceUsed: false,
            sinceLastMs: 2000,
            combo: 1,
          },
          lines: [{ type: 'hit', amount: 256 }],
        },
      ],
    });

    expect(storyFlatOnly.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(storyFlatOnly.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(160, 1);
    expect(storyFlatOnly.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(96, 1);
    expect(storyFlatOnly.headline).toContain('War Drum');

    // Case B: 4 Traits Surge (×64) with flat weapon (+10) AND multiplier weapon (Rainbow Charm ×2) -> 16 * 2 * 64 = 2048
    const storyWithMult = buildDamageStory({
      ...base,
      totalDamage: 2048,
      elapsedMs: 8000,
      log: [
        {
          t: 8000,
          wave: 0,
          kind: 'set',
          damage: 2048,
          setDamage: 2048,
          coins: 0,
          hearts: 5,
          heartsDelta: 0,
          foeHp: 1000,
          foeMaxHp: 3048,
          set: {
            cards: 6,
            cardCount: 3,
            baseCards: 6,
            collateral: {},
            flatBonus: 10,
            flatItems: [{ label: 'War Drum', amount: 10, sourceRef: 'weapon:war-drum' }],
            dimensionMultiplier: 64,
            effectiveDimensions: 4,
            multiplier: 128,
            multItems: [
              { label: '4 Traits Surge', amount: 64, sourceRef: 'bonus:dimension' },
              { label: 'Rainbow Charm', amount: 2, sourceRef: 'weapon:rainbow-charm' },
            ],
            rainbow: true,
            extra: 0,
            hit: 2048,
            diffTraits: 3,
            graceUsed: false,
            sinceLastMs: 2000,
            combo: 2,
          },
          lines: [{ type: 'surge_hit', amount: 2048 }],
        },
      ],
    });

    expect(storyWithMult.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    // Exact trait-scaled shares: Matches 6*64=384, War Drum 10*64=640, Rainbow Charm (16*64)*(2-1)=1024
    expect(storyWithMult.sources.find(s => s.id === 'weapon:rainbow-charm')?.totalDamage).toBeCloseTo(1024, 1);
    expect(storyWithMult.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(640, 1);
    expect(storyWithMult.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(384, 1);

    // Case C: Penalty (<1) + positive multiplier (Holo ×1.4) on 3 Traits (×16): 10 * 0.45 * 1.4 * 16 = 100.8
    const storyPenalty = buildDamageStory({
      ...base,
      totalDamage: 100.8,
      elapsedMs: 9000,
      log: [
        {
          t: 9000,
          wave: 0,
          kind: 'set',
          damage: 100.8,
          setDamage: 100.8,
          coins: 0,
          hearts: 5,
          heartsDelta: 0,
          foeHp: 900,
          foeMaxHp: 1000,
          set: {
            cards: 6,
            cardCount: 3,
            baseCards: 6,
            collateral: {},
            flatBonus: 4,
            flatItems: [{ label: 'War Drum', amount: 4, sourceRef: 'weapon:war-drum' }],
            dimensionMultiplier: 16,
            effectiveDimensions: 3,
            multiplier: 10.08,
            multItems: [
              { label: '3D Board', amount: 16, sourceRef: 'bonus:dimension' },
              { label: 'Holo Card', amount: 1.4, sourceRef: 'bonus:holo' },
              { label: 'Calm Damper', amount: 0.45 },
            ],
            rainbow: false,
            extra: 0,
            hit: 100.8,
            diffTraits: 2,
            graceUsed: false,
            sinceLastMs: 2000,
            combo: 1,
          },
          lines: [{ type: 'hit', amount: 100.8 }],
        },
      ],
    });

    expect(storyPenalty.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(storyPenalty.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(43.2, 1);
    expect(storyPenalty.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(28.8, 1);
    expect(storyPenalty.sources.find(s => s.id === 'bonus:holo')?.totalDamage).toBeCloseTo(28.8, 1);

    // Case D: Legacy persisted Summit ledger containing `bonus:dimension` redistributes proportionally
    const legacyClimb = buildSpireRunDamageStory(
      {
        'bonus:dimension': { id: 'bonus:dimension', name: '3D Board', kind: 'bonus', icon: 'lorc/cubes', damage: 900, hits: 5, biggestHit: 300 },
        'weapon:war-drum': { id: 'weapon:war-drum', name: 'War Drum', kind: 'weapon', weaponId: 'war-drum', icon: 'delapouite/drum', damage: 60, hits: 5, biggestHit: 20 },
        'set:cards': { id: 'set:cards', name: 'Matches', kind: 'set', icon: 'lorc/crossed-swords', damage: 40, hits: 5, biggestHit: 10 },
      },
      [
        { floor: 1, foeName: 'Guard', totalDamage: 1000, bySource: { 'bonus:dimension': 900, 'weapon:war-drum': 60, 'set:cards': 40 } },
      ]
    );
    expect(legacyClimb).not.toBeNull();
    expect(legacyClimb!.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(legacyClimb!.totalDamage).toBeCloseTo(1000, 1);
    expect(legacyClimb!.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(600, 1);
    expect(legacyClimb!.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(400, 1);
  });
});
