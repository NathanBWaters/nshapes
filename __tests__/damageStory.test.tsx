import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildDamageStory, buildSpireRunDamageStory, mergeSpireDamageLedger, resolveDamageSourceMeta, type DamageSourceSummary, type DamageStory } from '@/adventure/engine/damageStory';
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

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/utils/storage', () => ({ storage: { getString: jest.fn(() => undefined), set: jest.fn() } }));
jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { band, sfx: () => undefined, sound: { play: () => undefined } };
});
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
jest.mock('@/components/Icon', () => {
  const ReactActual = require('react'), { View: RNView, Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(RNView, { testID: `icon-${name}` }, ReactActual.createElement(RNText, null, name));
  };
});
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('id'));

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}>{node}</SafeAreaProvider>
);
const noop = () => {};
const runGearedFight = () => {
  const save = createMaxedSave(), level = getLevel('2-4');
  return { save, level, run: simulateRun(level, save, BOTS.expert, 7).state };
};

describe('damageStory attribution & timeline engine', () => {
  it('conserves exact fight damage and produces monotonic cumulative timelines on a geared Adventure fight', () => {
    const story = buildDamageStory(runGearedFight().run);
    expect(story.totalDamage).toBeGreaterThan(0);
    expect(story.xAxisMode).toBe('time');
    expect(story.sources.length).toBeGreaterThanOrEqual(3);
    expect(story.chartSources.length).toBeGreaterThan(0);
    expect(story.chartSources.length).toBeLessThanOrEqual(5);

    const attributedSum = story.sources.reduce((acc, s) => acc + s.totalDamage, 0);
    expect(Math.abs(attributedSum - story.totalDamage)).toBeLessThanOrEqual(story.sources.length);
    for (let i = 1; i < story.sources.length; i++) expect(story.sources[i - 1].totalDamage).toBeGreaterThanOrEqual(story.sources[i].totalDamage);

    const weapons = story.sources.filter(s => s.kind === 'weapon');
    expect(weapons.length).toBeGreaterThan(0);
    for (const w of weapons) { expect(typeof w.weaponId).toBe('string'); expect(w.weaponId!.length).toBeGreaterThan(0); }

    expect(story.points[0].totalCumulative).toBe(0);
    for (let i = 1; i < story.points.length; i++) expect(story.points[i].totalCumulative).toBeGreaterThanOrEqual(story.points[i - 1].totalCumulative);
    expect(Math.round(story.points.at(-1)!.totalCumulative)).toBe(Math.round(story.totalDamage));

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
    const { run: fight1 } = runGearedFight(), { run: fight2 } = runGearedFight();
    const step1 = mergeSpireDamageLedger(undefined, undefined, 1, fight1);
    const step2 = mergeSpireDamageLedger(step1.sourceDamage, step1.floorLedger, 2, fight2);
    expect(step2.floorLedger.map(f => f.floor)).toEqual([1, 2]);

    const climbStory = buildSpireRunDamageStory(step2.sourceDamage, step2.floorLedger)!;
    expect(climbStory.xAxisMode).toBe('floors');
    expect(climbStory.points.map(p => p.label)).toEqual(['Start', 'Floor 1', 'Floor 2']);
    expect(Math.round(climbStory.totalDamage)).toBe(Math.round(fight1.totalDamage + fight2.totalDamage));

    let spire = createSpireRun('Orange Tabby', 0, 101);
    spire = selectSpireNode(spire, spire.map.nodes.find(n => n.row === 0 && n.encounter)!.id);
    const simWon = simulateRun(spireEncounterToLevel(spire, spire.activeEncounter!), createNewSave(), BOTS.expert, 17).state;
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
    spire = selectSpireNode(spire, spire.map.nodes.find(n => n.row === 0 && n.encounter)!.id);
    const sim = simulateRun(spireEncounterToLevel(spire, spire.activeEncounter!), spireRunToVirtualSave(spire), BOTS.expert, 42, undefined, {
      skipPicks: true, features: new Set(SPIRE_FIGHT_FEATURES), overrides: spireRunOverrides(spire),
    });
    const story = buildDamageStory(sim.state);
    expect(story.sources.find(s => s.id === 'power:scale')).toBeUndefined();
    expect(story.sources.find(s => s.name === 'Active Evolution')).toBeUndefined();

    const evoDef = getWeaponEvolution('life-vessel:titans-pulse')!;
    const evoSave = { ...createMaxedSave(), selectedFighter: 'Axolotl' as const, armory: ['life-vessel'], charms: ['life-vessel'], unlockedWeaponEvolutions: [evoDef.id], equippedEvolutions: { 'life-vessel': evoDef.id } };
    const evoRun = runReducer(createRun(getLevel('2-4'), evoSave, { seed: 42 }), { type: 'DEV_TRIGGER_EVO', weaponId: 'life-vessel' });
    const evoRow = buildDamageStory(evoRun).sources.find(s => s.kind === 'evolution' && s.id === `evo:${evoDef.id}`);
    expect(evoRow).toBeDefined();
    expect(evoRow!.name).toBe(evoDef.name);
    expect(evoRow!.totalDamage).toBeGreaterThan(0);
  });
});

describe('BattleDamageStory shared UI across Adventure Mode and Starfall Spire', () => {
  it('renders by default on geared LevelResults and opens canonical WeaponExplainer when tapping a weapon row', () => {
    const { save, level, run } = runGearedFight();
    const stars = Math.max(1, computeStars(run)), story = buildDamageStory(run);
    const weaponIdx = story.sources.slice(0, 4).findIndex(s => s.kind === 'weapon');
    const view = render(wrap(<LevelResults level={level} run={run} stars={stars} result={applyLevelResult(save, level, stars, 0, run)} unlocksRevealed nextLevel={null} nextUnlocked={false} onRetry={noop} onNext={noop} onMap={noop} onCamp={noop} />));

    for (const id of ['battle-damage-story', 'battle-damage-story-chart', 'battle-damage-story-rows']) expect(view.getByTestId(id)).toBeTruthy();
    expect(view.queryByTestId('battle-damage-story-replay-btn')).toBeNull();
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(view.queryByTestId('battle-damage-story-chart')).toBeNull();
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(view.getByTestId('battle-damage-story-chart')).toBeTruthy();

    const tapIdx = weaponIdx >= 0 ? weaponIdx : 0;
    fireEvent.press(view.getByTestId(`battle-damage-story-row-${tapIdx}`));
    expect(view.getByTestId('battle-damage-story-inspector')).toBeTruthy();
    expect(view.getByTestId(`battle-damage-story-item-${tapIdx}`).findByProps({ testID: 'battle-damage-story-inspector' })).toBeTruthy();
    if (story.sources.length > 1) {
      const otherIdx = tapIdx === 0 ? 1 : 0;
      fireEvent.press(view.getByTestId(`battle-damage-story-row-${otherIdx}`));
      expect(view.getByTestId(`battle-damage-story-item-${otherIdx}`).findByProps({ testID: 'battle-damage-story-inspector' })).toBeTruthy();
    }
  });

  it('respects reduced motion, starts collapsed with summary total, and shows final total immediately when expanded', () => {
    const { run } = runGearedFight(), story = buildDamageStory(run), totalStr = Math.round(story.totalDamage).toLocaleString();
    const view = render(wrap(<BattleDamageStory story={story} weaponBuilds={run.weaponBuilds} reduced muted />));
    expect(view.queryByTestId('battle-damage-story-replay-btn')).toBeNull();
    expect(view.getByTestId('battle-damage-story-summary-total').props.children.join('')).toContain(totalStr);
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    expect(view.getByTestId('battle-damage-story-total').props.children.join('')).toContain(totalStr);
  });

  it('renders on SpireRewardScreen and SpireEndScreen (default collapsed, with Climb / Last Fight scope toggle)', () => {
    const { run: fight1 } = runGearedFight(), { run: fight2 } = runGearedFight();
    let spire = createSpireRun('Sly Fox', 0, 555);
    spire = completeSpireBattle(selectSpireNode(spire, spire.map.nodes.find(n => n.row === 0 && n.encounter)!.id), { ...fight1, status: 'won', endReason: 'defeated', foeHp: 0 });
    const snapshot: SpireLastFightSnapshot = { run: fight2, weapons: spireHeldWeapons(spire), builds: buildSpireWeaponBuilds(spire) };

    const rewardView = render(wrap(<SpireRewardScreen run={spire} reward={spire.reward!} lastFight={snapshot} onClaimWeapon={noop} onRerollWeapons={noop} onSkipWeapon={noop} onContinue={noop} />));
    expect(rewardView.getByTestId('spire-reward-damage-story')).toBeTruthy();
    expect(rewardView.queryByTestId('spire-reward-damage-story-chart')).toBeNull();
    fireEvent.press(rewardView.getByTestId('spire-reward-damage-story-toggle'));
    expect(rewardView.getByTestId('spire-reward-damage-story-chart')).toBeTruthy();
    rewardView.unmount();

    const endedSpire = { ...spire, floor: 2, phase: 'victory' as const, stats: { ...spire.stats, ...mergeSpireDamageLedger(spire.stats.sourceDamage, spire.stats.floorLedger, 2, fight2), floorsCleared: 2 } };
    const endView = render(wrap(<SpireEndScreen run={endedSpire} victory lastFight={snapshot} onNewRun={noop} onExitToMenu={noop} />));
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
    expect(resolveDamageSourceMeta({ label: 'Shading Surge' }).id).toBe('bonus:surge');
    expect(resolveDamageSourceMeta({ label: 'Traps cleared' })).toMatchObject({ id: 'bonus:traps', name: 'Trap Defusal' });
    expect(resolveDamageSourceMeta({ label: 'Heavy Hitter' }).id).toBe('upgrade:heavy_hitter');
    const merged = mergeSpireDamageLedger(undefined, undefined, 1, runGearedFight().run);
    expect(buildSpireRunDamageStory(merged.sourceDamage, merged.floorLedger)!.headline).not.toMatch(/\bSpire\b/i);
  });

  it('opens rich DamageSourceExplainer cards for every non-weapon breakdown source and keeps WeaponExplainer for weapons', () => {
    const cluster = getWeaponEvolution('blast-powder:cluster-charge')!;
    const mkSrc = (p: Pick<DamageSourceSummary, 'id' | 'name' | 'kind' | 'icon' | 'color' | 'totalDamage'> & { weaponId?: string }): DamageSourceSummary => ({
      ...p, share: p.totalDamage / 1420, hits: 4, biggestHit: Math.round(p.totalDamage * 0.4), cumulative: [0, p.totalDamage],
    });
    const sources: DamageSourceSummary[] = [
      mkSrc({ id: 'weapon:blast-powder', weaponId: 'blast-powder', name: 'Blast Powder', kind: 'weapon', icon: 'lorc/bright-explosion', color: '#F5B800', totalDamage: 200 }),
      mkSrc({ id: `evo:${cluster.id}`, weaponId: cluster.weaponId, name: cluster.name, kind: 'evolution', icon: cluster.icon, color: '#16AA98', totalDamage: 180 }),
      mkSrc({ id: 'bonus:parry', name: 'Set-Parry Counter', kind: 'bonus', icon: 'lorc/sword-clash', color: '#F0483E', totalDamage: 160 }),
      mkSrc({ id: 'bonus:surge', name: 'Shading Surge', kind: 'bonus', icon: 'lorc/power-lightning', color: '#38BDF8', totalDamage: 150 }),
      mkSrc({ id: 'bonus:rainbow', name: 'Rainbow Strike', kind: 'bonus', icon: 'lorc/rainbow-star', color: '#FB923C', totalDamage: 140 }),
      mkSrc({ id: 'bonus:purity', name: 'Purity Chain', kind: 'bonus', icon: 'lorc/crystal-shine', color: '#C084FC', totalDamage: 130 }),
      mkSrc({ id: 'bonus:traps', name: 'Trap Defusal', kind: 'bonus', icon: 'lorc/checked-shield', color: '#4ADE80', totalDamage: 120 }),
      mkSrc({ id: 'passive:scrappy', name: PASSIVES.scrappy.name, kind: 'passive', icon: PASSIVES.scrappy.icon, color: '#F5B800', totalDamage: 110 }),
      mkSrc({ id: 'upgrade:heavy_hitter', name: 'Heavy Hitter', kind: 'passive', icon: 'lorc/fist', color: '#FB923C', totalDamage: 60 }),
      mkSrc({ id: 'set:cards', name: 'Matched Sets', kind: 'set', icon: 'lorc/crossed-swords', color: '#C084FC', totalDamage: 30 }),
      mkSrc({ id: 'set:card_bonus', name: 'Power, Holo & Charged Cards', kind: 'bonus', icon: 'lorc/flat-star', color: '#4ADE80', totalDamage: 20 }),
      mkSrc({ id: 'bonus:holo', name: 'Holo Shine', kind: 'bonus', icon: 'delapouite/sparkles', color: '#16AA98', totalDamage: 15 }),
      mkSrc({ id: 'fx:burn', name: 'Burn Damage', kind: 'bonus', icon: 'lorc/candle-flame', color: '#F0483E', totalDamage: 15 }),
    ];
    const story: DamageStory = {
      totalDamage: 1420, durationMs: 60000, xAxisMode: 'time', sources, chartSources: sources.slice(0, 5),
      points: [{ tMs: 0, label: '0:00', totalCumulative: 0, stepDamage: 0, peakSourceId: null }, { tMs: 60000, label: '1:00', totalCumulative: 1420, stepDamage: 1420, peakSourceId: 'weapon:blast-powder' }],
      headline: 'Blast Powder led with 200 dmg (14%)', crescendoBeats: [],
    };
    const view = render(wrap(<BattleDamageStory story={story} equippedEvolutions={{ 'blast-powder': cluster.id }} reduced muted />));
    fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
    fireEvent.press(view.getByTestId('battle-damage-story-show-all'));

    fireEvent.press(view.getByTestId('battle-damage-story-row-0'));
    expect(view.getByTestId('weapon-explainer-blast-powder')).toBeTruthy();
    expect(view.queryByTestId('damage-source-explainer-weapon:blast-powder')).toBeNull();

    fireEvent.press(view.getByTestId('battle-damage-story-row-1'));
    const evoWhat = view.getByTestId(`damage-source-what-evo:${cluster.id}`);
    expect(view.getByTestId(`damage-source-explainer-evo:${cluster.id}`)).toBeTruthy();
    expect(evoWhat).toHaveTextContent(cluster.tagline.replace(/\{evo\}/g, 'EVO'), { exact: false });
    expect(evoWhat).toHaveTextContent(/Permanent — stays active all fight/);
    expect(evoWhat).not.toHaveTextContent(/Lasts \d+s/);
    expect(evoWhat).not.toHaveTextContent(/\+0 opening burst|\+0 flat base|\+0% Set multiplier/);
    expect(view.getByTestId(`damage-source-result-evo:${cluster.id}`)).toHaveTextContent(/THIS BATTLE.*180 total damage/);
    fireEvent.press(view.getByTestId(`damage-source-toggle-evo:${cluster.id}`));
    expect(view.getByTestId(`damage-source-more-evo:${cluster.id}`)).toHaveTextContent(cluster.conditionText, { exact: false });

    fireEvent.press(view.getByTestId('battle-damage-story-row-2'));
    expect(view.getByTestId('damage-source-what-bonus:parry')).toHaveTextContent(/×1\.65.*×2/);
    fireEvent.press(view.getByTestId('damage-source-toggle-bonus:parry'));
    expect(view.getByTestId('damage-source-more-bonus:parry')).toHaveTextContent(/Perfect Counter.*explosion/);
    expect(view.getByTestId('damage-source-more-bonus:parry')).not.toHaveTextContent(/Evolution progress tick/i);

    const rowChecks: [number, string, RegExp | string][] = [
      [3, 'bonus:surge', /45 seconds.*15 seconds.*\+1 Trait.*×4/], [4, 'bonus:rainbow', /all 3 cards have different colors/],
      [5, 'bonus:purity', /Escalating across diversity tiers/], [6, 'bonus:traps', /Time Bombs or Snares/],
      [7, 'passive:scrappy', PASSIVES.scrappy.text], [8, 'upgrade:heavy_hitter', /\+2.*base damage|\+1 damage/i],
      [9, 'set:cards', /Base damage from every valid 3-card match/], [10, 'set:card_bonus', /Power cards.*Holo cards.*War Drum boosts/],
      [11, 'bonus:holo', /Each Holo card matched adds \+4 base damage and \+20% additive match multiplier/], [12, 'fx:burn', /Burning cards scorch the foe/],
    ];
    for (const [idx, sid, matcher] of rowChecks) {
      fireEvent.press(view.getByTestId(`battle-damage-story-row-${idx}`));
      expect(view.getByTestId(`damage-source-what-${sid}`)).toHaveTextContent(matcher, { exact: false });
    }
    fireEvent.press(view.getByTestId('battle-damage-story-row-7'));
    expect(view.getByTestId('damage-source-explainer-passive:scrappy')).toHaveTextContent('Orange Tabby Passive', { exact: false });
    fireEvent.press(view.getByTestId('battle-damage-story-row-8'));
    expect(view.getByTestId('damage-source-explainer-upgrade:heavy_hitter')).toHaveTextContent('UPGRADE', { exact: false });
    view.unmount();

    const climbView = render(wrap(<BattleDamageStory story={{ ...story, xAxisMode: 'floors' }} reduced muted />));
    fireEvent.press(climbView.getByTestId('battle-damage-story-toggle'));
    fireEvent.press(climbView.getByTestId('battle-damage-story-row-1'));
    expect(climbView.getByTestId(`damage-source-result-evo:${cluster.id}`)).toHaveTextContent('THIS CLIMB', { exact: false });
    climbView.unmount();
  });

  it('upgrades FightReplay non-weapon cards (Evolutions, Passives) to DamageSourceExplainer while preserving testIDs', () => {
    const evoId = 'blast-powder:cluster-charge';
    const replay: FightReplayData = {
      levelId: '2-4', foeName: 'Test Foe', fighter: 'Orange Tabby', status: 'won', endReason: 'defeated',
      totalDamage: 120, matches: 3, mistakes: 0, elapsedMs: 20000, maxHearts: 5,
      weapons: ['blast-powder', 'flint-spark'], weaponBuilds: {}, equippedEvolutions: { 'blast-powder': evoId }, passives: ['nine_lives', 'scrappy'],
      log: [{
        t: 5000, wave: 0, kind: 'set', damage: 60, setDamage: 30, coins: 0, hearts: 5, heartsDelta: 0, foeHp: 60, foeMaxHp: 120,
        lines: [{ type: 'evolution_start', text: 'Cluster Charge', source: 'Cluster Charge', sourceRef: `evo:${evoId}` }, { type: 'hit', amount: 18, text: 'Cluster Charge', source: 'Cluster Charge', sourceRef: `evo:${evoId}` }],
      }],
    };
    const view = render(wrap(<FightReplay replay={replay} visible onClose={noop} />));
    for (const id of ['weapon-explainer-blast-powder', 'weapon-explainer-flint-spark', 'replay-evos-triggered', `replay-gear-evo:${evoId}`, 'replay-gear-passive:nine_lives', 'replay-gear-passive:scrappy']) {
      expect(view.getByTestId(id)).toBeTruthy();
    }
    expect(view.getByTestId(`damage-source-what-evo:${evoId}`)).toHaveTextContent(/Permanent — stays active all fight/);
    expect(view.getByTestId(`damage-source-what-evo:${evoId}`)).not.toHaveTextContent(/Lasts \d+s/);
    expect(view.getByTestId('damage-source-what-passive:scrappy')).toHaveTextContent(PASSIVES.scrappy.text, { exact: false });
    view.unmount();
  });

  it('attributes legacy unattributed Encore! hit lines to weapon:encore-mask (defense-in-depth)', () => {
    const base = createRun(getLevel('2-4'), { ...createNewSave(), armory: ['encore-mask'], charms: ['encore-mask'] }, { seed: 42 });
    const story = buildDamageStory({ ...base, totalDamage: 32, elapsedMs: 4000, log: [{ t: 4000, wave: 0, kind: 'time', damage: 32, setDamage: 0, coins: 0, hearts: 4, heartsDelta: 0, foeHp: 68, foeMaxHp: 100, lines: [{ type: 'hit', amount: 32, text: 'Encore!' }] }] });
    expect(story.sources.find(s => s.id === 'weapon:encore-mask')?.totalDamage).toBeCloseTo(32, 4);
    expect(story.sources.some(s => s.id === 'fx:triggered')).toBe(false);
  });

  it('never attributes damage to board trait count (bonus:dimension) and scales real weapon/match/multiplier shares proportionally', () => {
    const base = createRun(getLevel('3-1'), { ...createNewSave(), armory: ['war-drum', 'rainbow-charm'], charms: ['war-drum', 'rainbow-charm'] }, { seed: 77 });
    const mkSetStory = (t: number, dmg: number, flatBonus: number, dim: number, effD: number, mult: number, multItems: { label: string; amount: number; sourceRef?: string }[], rainbow: boolean, lineType: 'hit' | 'surge_hit' = 'hit') =>
      buildDamageStory({
        ...base, totalDamage: dmg, elapsedMs: t,
        log: [{
          t, wave: 0, kind: 'set', damage: dmg, setDamage: dmg, coins: 0, hearts: 5, heartsDelta: 0, foeHp: 1000, foeMaxHp: 1000 + dmg,
          set: { cards: 6, cardCount: 3, baseCards: 6, collateral: {}, flatBonus, flatItems: [{ label: 'War Drum', amount: flatBonus, sourceRef: 'weapon:war-drum' }], dimensionMultiplier: dim, effectiveDimensions: effD, multiplier: mult, multItems, rainbow, extra: 0, hit: dmg, diffTraits: rainbow ? 3 : 2, sinceLastMs: 2000, combo: 1 },
          lines: [{ type: lineType, amount: dmg }],
        }],
      });

    const sFlat = mkSetStory(4000, 256, 10, 16, 3, 16, [{ label: '3 Traits', amount: 16, sourceRef: 'bonus:dimension' }], false);
    expect(sFlat.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(sFlat.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(160, 1);
    expect(sFlat.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(96, 1);
    expect(sFlat.headline).toContain('War Drum');

    const sMult = mkSetStory(8000, 2048, 10, 64, 4, 128, [{ label: '4 Traits Surge', amount: 64, sourceRef: 'bonus:dimension' }, { label: 'Rainbow Charm', amount: 2, sourceRef: 'weapon:rainbow-charm' }], true, 'surge_hit');
    expect(sMult.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(sMult.sources.find(s => s.id === 'weapon:rainbow-charm')?.totalDamage).toBeCloseTo(1024, 1);
    expect(sMult.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(640, 1);
    expect(sMult.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(384, 1);

    const sPen = mkSetStory(9000, 100.8, 4, 16, 3, 10.08, [{ label: '3D Board', amount: 16, sourceRef: 'bonus:dimension' }, { label: 'Holo Card', amount: 1.4, sourceRef: 'bonus:holo' }, { label: 'Calm Damper', amount: 0.45 }], false);
    expect(sPen.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(sPen.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(43.2, 1);
    expect(sPen.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(28.8, 1);
    expect(sPen.sources.find(s => s.id === 'bonus:holo')?.totalDamage).toBeCloseTo(28.8, 1);

    const legacyClimb = buildSpireRunDamageStory(
      {
        'bonus:dimension': { id: 'bonus:dimension', name: '3D Board', kind: 'bonus', icon: 'lorc/cubes', damage: 900, hits: 5, biggestHit: 300 },
        'weapon:war-drum': { id: 'weapon:war-drum', name: 'War Drum', kind: 'weapon', weaponId: 'war-drum', icon: 'delapouite/drum', damage: 60, hits: 5, biggestHit: 20 },
        'set:cards': { id: 'set:cards', name: 'Matches', kind: 'set', icon: 'lorc/crossed-swords', damage: 40, hits: 5, biggestHit: 10 },
      },
      [{ floor: 1, foeName: 'Guard', totalDamage: 1000, bySource: { 'bonus:dimension': 900, 'weapon:war-drum': 60, 'set:cards': 40 } }],
    )!;
    expect(legacyClimb.sources.some(s => s.id === 'bonus:dimension')).toBe(false);
    expect(legacyClimb.totalDamage).toBeCloseTo(1000, 1);
    expect(legacyClimb.sources.find(s => s.id === 'weapon:war-drum')?.totalDamage).toBeCloseTo(600, 1);
    expect(legacyClimb.sources.find(s => s.id === 'set:cards')?.totalDamage).toBeCloseTo(400, 1);
  });
});
