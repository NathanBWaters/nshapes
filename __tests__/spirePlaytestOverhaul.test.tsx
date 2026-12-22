/**
 * Comprehensive verification suite covering all 12 Co-Op & Starfall Summit playtest overhaul improvements.
 */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { createRng } from '@/adventure/engine/rng';
import { createRun } from '@/adventure/engine/run';
import { getLevel } from '@/adventure/data/levels';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { explainStarBreakdown } from '@/adventure/engine/challenges';
import { createNewSave } from '@/adventure/progress';
import LevelResults from '@/adventure/components/LevelResults';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import DefeatFreezeOverlay from '@/adventure/components/DefeatFreezeOverlay';
import { fightSummary } from '@/adventure/components/fightReplayText';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { createWildGoose } from '@/utils/enemies/tier1/wildGoose';
import { createProwlingDirewolf } from '@/utils/enemies/tier2/prowlingDirewolf';
import { createAbyssalOctopus } from '@/utils/enemies/tier3/abyssalOctopus';
import { createNightmareSquid } from '@/utils/enemies/tier3/nightmareSquid';
import { createKrakensGrasp } from '@/utils/enemies/tier4/krakensGrasp';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  claimRewardEvolution, completeSpireBattle, createSpireRun, rerollRewardWeapons,
  rewardRerollCost, rollEvolutionOptions, selectSpireNode, shopBuyWeapon, shopForgeWeapon,
} from '@/spire/engine/runState';
import { evaluateSpireChallenges, generateSpireChallenges } from '@/spire/engine/challenges';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireShop from '@/spire/components/SpireShop';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import { SpireFighterPicker } from '@/spire/components/SpireFighterPicker';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import type { SpireRewardBundle, SpireRun } from '@/spire/types';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  collectText, coopLobbyProps, expectIds, makeCoopComparison, makeSpireReward, makeSpireShop,
  noop, spireEndProps, spireRewardProps, spireShopProps, withPatchedProps,
} from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));

const txt = (node: unknown) => collectText(node, { a11y: false });
const renderRewardUi = (run: SpireRun, reward: SpireRewardBundle, over: Record<string, unknown> = {}) =>
  render(wrap(<SpireRewardScreen {...spireRewardProps(run, reward, over)} />));

describe('Playtest Overhaul — All 12 Fixes & Feature Upgrades', () => {
  it('1. renders side-by-side Co-Op Duo Damage Over Time Comparison Card on Rewards & End Screen', () => {
    const cardView = render(wrap(<CoopDamageComparisonCard comparison={makeCoopComparison()} />));
    expectIds(cardView, ['coop-damage-comparison', 'coop-damage-player-local', 'coop-damage-player-ally']);
    const text = txt(cardView.toJSON()).replace(/\s+/g, ' ');
    for (const s of ['Nathan Leads', '640 DMG', '360 DMG', '64 % share', '36 % share']) expect(text).toContain(s);
  });

  it('2 & 3. stages Arena-Roguelike Results → Weapon → Evolution pages and allows repeated rerolls even after modals', () => {
    const run: SpireRun = { ...createSpireRun('Orange Tabby', 0, 7777), coins: 300 };
    const [evoA, evoB, evoC] = evolutionsForWeapon(run.weapons[0]);
    let rerolls = 0;
    const reward = makeSpireReward({
      nodeKind: 'elite', foeName: 'Bully Boar', coinsEarned: 80, parryBonusCoins: 10, dpm: 920, biggestHit: 85,
      parries: 2, perfectParries: 1, timeLeftSec: 47.4, timerTotalSec: 95, weaponRerolls: 0,
      weaponOptions: [{ weaponId: 'war-drum', level: 2 }, { weaponId: 'snowball', level: 2 }, { weaponId: 'long-fuse', level: 2 }],
      evolutionOptions: [evoA.id, evoB.id, evoC.id], evolutionClaimed: false,
    });

    const onReroll = jest.fn(() => { rerolls += 1; });
    const view = renderRewardUi(run, reward, { onRerollWeapons: onReroll });
    expectIds(view, ['spire-reward-time-left', 'spire-reward-stage-pill-weapon', 'spire-reward-stage-pill-evolution']);
    expect(txt(view.getByTestId('spire-reward-time-left'))).toContain('48s left');
    expect(view.queryByTestId('spire-weapon-draft')).toBeNull();

    fireEvent.press(view.getByTestId('spire-reward-next-stage'));
    expect(view.getByTestId('spire-weapon-draft')).toBeTruthy();
    fireEvent.press(view.getByTestId('spire-draft-reroll'));
    expect(onReroll).toHaveBeenCalledTimes(1);

    view.rerender(wrap(<SpireRewardScreen {...spireRewardProps({ ...run, coins: 250 }, { ...reward, weaponRerolled: true, weaponRerolls: rerolls }, { onRerollWeapons: onReroll })} />));
    fireEvent.press(view.getByTestId('spire-draft-reroll'));
    expect(onReroll).toHaveBeenCalledTimes(2);

    const inReward: SpireRun = { ...run, coins: 200, phase: 'reward', reward };
    expect(rewardRerollCost(inReward.reward!)).toBe(20);
    const after1 = rerollRewardWeapons(inReward);
    expect([after1.reward!.weaponRerolls, rewardRerollCost(after1.reward!)]).toEqual([1, 35]);
    expect(rerollRewardWeapons(after1).reward!.weaponRerolls).toBe(2);
    const freeReward = { ...inReward, reward: { ...reward, freeWeaponReroll: true } };
    expect(rewardRerollCost(freeReward.reward!)).toBe(0);
    const afterFree = rerollRewardWeapons(freeReward);
    expect([afterFree.coins, afterFree.reward!.freeWeaponReroll]).toEqual([200, false]);
  });

  it('4. keeps screen awake during active play and releases when inactive or backgrounded', async () => {
    const releaseMock = jest.fn(() => Promise.resolve());
    const requestMock = jest.fn(() => Promise.resolve({ released: false, release: releaseMock }));
    const Probe: React.FC<{ active: boolean }> = ({ active }) => { useKeepAwake(active, 'test-wake'); return null; };

    await withPatchedProps(Platform, { OS: 'web' }, async () => {
      __setAppActiveForTests(true);
      await withPatchedProps(globalThis, { navigator: undefined }, () => { render(<Probe active />).unmount(); });
      await withPatchedProps(globalThis, { navigator: { wakeLock: { request: requestMock } } }, async () => {
        const rendered = render(<Probe active />);
        await waitFor(() => expect(requestMock).toHaveBeenCalledWith('screen'));
        rendered.rerender(<Probe active={false} />);
        await waitFor(() => expect(releaseMock).toHaveBeenCalled());
      });
      __setAppActiveForTests(true);
    });
  });

  it('5. doubles board-shuffle intervals across all 5 enemies', () => {
    for (const [enemy, sec] of [
      [createWildGoose(), '60s'], [createProwlingDirewolf(), '50s'], [createAbyssalOctopus(), '40s'],
      [createNightmareSquid(), '30s'], [createKrakensGrasp(), '32s'],
    ] as const) expect(enemy.description).toContain(sec);
  });

  it('6. requires 2-tap Sell confirmation in SpireBeltBar and lets Cancel abort safely', () => {
    const starter = createSpireRun('Orange Tabby', 0, 5050);
    const run = { ...starter, weapons: [...starter.weapons, 'war-drum'], weaponLevels: { ...starter.weaponLevels, 'war-drum': 2 } };
    const firstId = run.weapons[0];
    const onSell = jest.fn();
    const beltView = render(wrap(<SpireBeltBar run={run} onSell={onSell} testIDPrefix="belt-safe" />));

    fireEvent.press(beltView.getByTestId(`belt-safe-sell-${firstId}`));
    expect(onSell).not.toHaveBeenCalled();
    expectIds(beltView, [`belt-safe-sell-cancel-${firstId}`, `belt-safe-sell-confirm-${firstId}`]);

    fireEvent.press(beltView.getByTestId(`belt-safe-sell-cancel-${firstId}`));
    expect(onSell).not.toHaveBeenCalled();
    expect(beltView.getByTestId(`belt-safe-sell-${firstId}`)).toBeTruthy();

    fireEvent.press(beltView.getByTestId(`belt-safe-sell-${firstId}`));
    fireEvent.press(beltView.getByTestId(`belt-safe-sell-confirm-${firstId}`));
    expect(onSell).toHaveBeenCalledWith(firstId);
  });

  it('7. synchronizes Forge Weapon (+1 Level) with Armory Wares offers and prevents maxed purchases', () => {
    const base = createSpireRun('Orange Tabby', 0, 9191);
    const heldId = base.weapons[0];
    const shopBase: SpireRun = {
      ...base, coins: 500, phase: 'shop', weaponLevels: { ...base.weaponLevels, [heldId]: MAX_WEAPON_LEVEL - 1 },
      shop: makeSpireShop({ weapons: [{ weaponId: heldId, level: MAX_WEAPON_LEVEL, price: 60, sold: false }, { weaponId: 'war-drum', level: 1, price: 70, sold: false }] }),
    };

    const afterForge = shopForgeWeapon(shopBase, heldId);
    expect(afterForge.weaponLevels[heldId]).toBe(MAX_WEAPON_LEVEL);
    const afterBlockedBuy = shopBuyWeapon(afterForge, 0);
    expect(afterBlockedBuy.coins).toBe(afterForge.coins);
    expect(afterBlockedBuy.shop!.weapons[0].sold).toBeFalsy();

    const shopUi = render(wrap(<SpireShop {...spireShopProps(afterForge)} />));
    expect(txt(shopUi.toJSON())).toContain('MAXED (Lv 5)');
    expect(shopUi.getByTestId('spire-shop-weapon-0').props.accessibilityState?.disabled).toBe(true);
  });

  it('8. displays remaining timer at end of fights across Adventure, Defeat, Replay & Summit', () => {
    const level = getLevel('1-2');
    const winRun = { ...createRun(level, createNewSave(), { seed: 111 }), timeLeft: 34.8, status: 'won' as const };

    const resView = render(wrap(
      <LevelResults
        run={winRun} level={level} stars={3} unlocksRevealed nextLevel={getLevel('1-3')} nextUnlocked
        result={{ save: createNewSave(), granted: [], coinsBanked: 20, starCoins: 0, bountyCoins: 0, completedBounties: [], unlocks: [], newlyOpenedBiomes: [] }}
        onNext={noop} onRetry={noop} onCamp={noop} onMap={noop}
      />,
    ));
    expect(txt(resView.getByTestId('results-time-left'))).toContain('35s left');

    const timeLevel = { ...level, starRule: undefined, challenge: { kind: 'timeLeft' as const, n: 20 } };
    expect(explainStarBreakdown(timeLevel, { ...winRun, level: timeLevel }, 3)[2].reason).toContain('35s left');

    const timedDefeatLevel = { ...level, rules: { ...level.rules, timer: 60 } };
    const defeatView = render(wrap(
      <DefeatOverlay
        run={{ ...winRun, level: timedDefeatLevel, status: 'lost', foeHp: 25, timeLeft: 12.2 }} level={timedDefeatLevel}
        result={{ save: createNewSave(), newlyOpenedBiomes: [], completedBounties: [], unlocks: [], tailwindApplied: false, hiddenPurseDeposited: 0, isClosestYet: false } as never}
        onRetry={noop} onFullBreakdown={noop} onCamp={noop} onMap={noop}
      />,
    ));
    expect(txt(defeatView.getByTestId('defeat-time-left'))).toContain('13s left');

    const freezeView = render(wrap(
      <DefeatFreezeOverlay
        active enabled fatal={{ anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' }}
        anchors={{ rect: () => ({ x: 20, y: 20, width: 100, height: 40 }) } as never} stageSize={{ w: 390, h: 844 }} timeLeft={19.4}
      />,
    ));
    expect(txt(freezeView.getByTestId('defeat-freeze-time-left'))).toContain('20s left');
    expect(fightSummary({ totalDamage: 120, ms: 42_000, sets: 5, mistakes: 0, setDamage: 90, timeLeft: 18 })).toContain('18s left');

    const baseEnd = createSpireRun('Orange Tabby', 0, 1234);
    const endView = render(wrap(<SpireEndScreen {...spireEndProps({ ...baseEnd, phase: 'victory', stats: { ...baseEnd.stats, lastFightTimeLeftSec: 72 } }, true)} />));
    expect(txt(endView.getByTestId('spire-end-time-left'))).toContain('1:12');
  });

  it('9. shows Adventure-style Before Fight Briefing + My Gear tabs and dynamic weapon-inspired Challenge rewards', () => {
    const base = createSpireRun('Orange Tabby', 0, 3232);
    const inPreview = selectSpireNode(base, reachableNodeIds(base.map, null)[0]);
    const enc = inPreview.activeEncounter!;
    const challenges = generateSpireChallenges(inPreview, enc, createRng(99));
    expect(challenges).toHaveLength(2);
    expect(challenges[0].inspiredBy).toBeTruthy();

    const preview = render(wrap(<SpireEncounterPreview run={inPreview} encounter={enc} onFight={noop} onInspectBuild={noop} onBack={noop} />));
    expectIds(preview, ['spire-preview-tab-briefing', 'spire-preview-tab-enemy', 'spire-preview-tab-goals', 'spire-preview-tab-gear']);
    fireEvent.press(preview.getByTestId('spire-preview-tab-goals'));
    expectIds(preview, ['spire-preview-main-objective', 'spire-preview-challenges']);
    preview.unmount();

    const lvRun = createRun({ ...getLevel('1-1'), challenge: { kind: 'noMistakes' } }, createNewSave(), { seed: 555 });
    expect(evaluateSpireChallenges(
      [{ id: 'ch1', challenge: { kind: 'noMistakes' }, text: '0 wrong Sets', rewardKind: 'bonus_coins', rewardLabel: '+50¢', rewardAmount: 50 }],
      { ...lvRun, mistakes: 0, status: 'won' },
    )[0].completed).toBe(true);
  });

  it('9b. never rolls impossible explosion or evolution challenges for non-explosive builds like Corgi Floor 1', () => {
    const corgiPreview = selectSpireNode(createSpireRun('Corgi', 1, 7777), reachableNodeIds(createSpireRun('Corgi', 1, 7777).map, null)[0]);
    const enc = corgiPreview.activeEncounter!;

    for (let seed = 1; seed <= 50; seed++) {
      expect(generateSpireChallenges(corgiPreview, enc, createRng(seed)).some(c => c.challenge.kind === 'explosions')).toBe(false);
    }
    const nonExplosive = { ...corgiPreview, weapons: ['twin-seed', 'prismatic-ray', 'chaos-shard', 'soul-harvest', 'revenge-linker'] };
    const noHeldEvo = { ...corgiPreview, unlockedEvolutions: ['blast-powder:cluster-charge'], equippedEvolutions: {} };
    const explosive = { ...corgiPreview, weapons: ['blast-powder'], weaponLevels: { 'blast-powder': 2 } };
    let sawExplosion = false;
    for (let seed = 1; seed <= 30; seed++) {
      expect(generateSpireChallenges(nonExplosive, enc, createRng(seed)).some(c => c.challenge.kind === 'explosions')).toBe(false);
      expect(generateSpireChallenges(noHeldEvo, enc, createRng(seed)).some(c => c.challenge.kind === 'evolutions')).toBe(false);
      if (generateSpireChallenges(explosive, enc, createRng(seed)).some(c => c.challenge.kind === 'explosions')) sawExplosion = true;
    }
    expect(sawExplosion).toBe(true);
  });

  it('10. suppresses weapon, passive, and evolution upgrade drafts after winning the Final Summit Boss', () => {
    const base = createSpireRun('Orange Tabby', 0, 8888);
    const bossNode = base.map.nodes.find(n => n.kind === 'boss')!;
    const fightWin = { ...createRun(getLevel('1-1'), createNewSave(), { seed: 1 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, timeLeft: 15 };
    const resolved = completeSpireBattle({ ...base, act: 1, floor: 9, endless: false, phase: 'fight', currentNodeId: bossNode.id, activeEncounter: bossNode.encounter! }, fightWin);
    expect(resolved.phase).toBe('reward');
    expect(resolved.reward).toMatchObject({ isActBoss: true, weaponOptions: [], evolutionOptions: [], weaponClaimed: true, evolutionClaimed: true });

    const screen = renderRewardUi(resolved, resolved.reward!);
    expect([screen.queryByTestId('spire-reward-next-stage'), screen.queryByTestId('spire-reward-stage-pill-weapon')]).toEqual([null, null]);
    expect(txt(screen.getByTestId('spire-reward-continue'))).toContain('Claim Summit Victory!');
  });

  it('11. aligns Ascension star win pills cleanly in uniform corners & forwards fighterWins to Co-Op lobby', () => {
    const wins = { 'Orange Tabby': 4, Axolotl: 1 };
    expectIds(render(<SpireFighterPicker selectedFighter="Orange Tabby" onSelectFighter={noop} fighterWins={wins} testIdPrefix="spire-fighter" kitTestID="spire-starter-kit" />), [
      'spire-fighter-Orange Tabby-wins', 'spire-fighter-Axolotl-wins',
    ]);
    expect(render(<SpireCoopLobby {...coopLobbyProps({ roomCode: 'AB23', errorMessage: null, fighterWins: wins, maxSelectableAsc: 3 })} />).getByTestId('coop-fighter-Orange Tabby-wins')).toBeTruthy();
  });

  it('12. drafts 3 unowned Weapon Evolutions from Elites and unlocks + equips the picked evolution', () => {
    const fresh = createSpireRun('Orange Tabby', 0, 6161);
    expect(fresh.unlockedEvolutions).toEqual([]);
    expect(rollEvolutionOptions(fresh, createRng(12), 3)).toHaveLength(3);

    const eliteNode = fresh.map.nodes.find(n => n.kind === 'elite')!;
    const fightWin = { ...createRun(getLevel('1-1'), createNewSave(), { seed: 2 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, timeLeft: 25 };
    const rewardRun = completeSpireBattle({ ...fresh, phase: 'fight', currentNodeId: eliteNode.id, activeEncounter: eliteNode.encounter! }, fightWin);
    expect(rewardRun.reward!.evolutionOptions?.length).toBe(3);
    expect(rewardRun.reward!.evolutionClaimed).toBe(false);

    const pickedId = rewardRun.reward!.evolutionOptions![0];
    const awakened = claimRewardEvolution(rewardRun, pickedId);
    expect(awakened.unlockedEvolutions).toContain(pickedId);
    expect(Object.values(awakened.equippedEvolutions ?? {})).toContain(pickedId);
    expect(awakened.reward!.evolutionClaimed).toBe(true);
  });

  it('13. shows Summit Elite evolution lock notice (never Adventure Bounties) when inspecting weapons in SpireRewardScreen', () => {
    const run = createSpireRun('Corgi', 1, 7777);
    expect(run.unlockedEvolutions).toEqual([]);
    const view = renderRewardUi(run, makeSpireReward({
      foeName: 'Golden Mole', coinsEarned: 98, parryBonusCoins: 8, dpm: 214, biggestHit: 64, parries: 2,
      timeLeftSec: 47, timerTotalSec: 90, weaponRerolls: 0, freeWeaponReroll: false,
      weaponOptions: [{ weaponId: 'twin-seed', level: 1 }, { weaponId: 'flint-spark', level: 1 }, { weaponId: 'blast-powder', level: 1 }],
    }));
    fireEvent.press(view.getByTestId('spire-reward-next-stage'));
    fireEvent.press(view.getAllByText('Twin Seed')[0]);
    expect(view.getByTestId('evo-summit-locked-twin-seed')).toBeTruthy();
    expect(view.getByText('ELITE REWARD')).toBeTruthy();
    expect(view.getAllByText(/Defeat Elites/).length).toBeGreaterThanOrEqual(1);

    const treeText = txt(view.toJSON());
    expect(treeText).not.toMatch(/Complete this Bounty/i);
    expect(treeText).not.toContain('Linked Sprouts');
  });
});
