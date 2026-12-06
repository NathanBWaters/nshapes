/**
 * Comprehensive verification suite covering all 12 Co-Op & Starfall Summit
 * playtest overhaul improvements from end-to-end user testing.
 */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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
import FreePlayMode from '@/components/FreePlayMode';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { createWildGoose } from '@/utils/enemies/tier1/wildGoose';
import { createProwlingDirewolf } from '@/utils/enemies/tier2/prowlingDirewolf';
import { createAbyssalOctopus } from '@/utils/enemies/tier3/abyssalOctopus';
import { createNightmareSquid } from '@/utils/enemies/tier3/nightmareSquid';
import { createKrakensGrasp } from '@/utils/enemies/tier4/krakensGrasp';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  claimRewardEvolution,
  completeSpireBattle,
  createSpireRun,
  rerollRewardWeapons,
  rewardRerollCost,
  rollEvolutionOptions,
  selectSpireNode,
  shopBuyWeapon,
  shopForgeWeapon,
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

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});
jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => <RNText>{enemy.name}</RNText> };
});
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string | { name: string } }) => (
      <RNText>{typeof character === 'string' ? character : character.name}</RNText>
    ),
  };
});
jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText> };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

const collectText = (node: unknown, out: string[] = []): string => {
  if (node == null) return out.join(' ');
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out.join(' ');
  }
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, out);
    return out.join(' ');
  }
  if (typeof node === 'object') {
    const anyNode = node as { children?: unknown; props?: { children?: unknown } };
    if (anyNode.children) collectText(anyNode.children, out);
    else if (anyNode.props?.children) collectText(anyNode.props.children, out);
  }
  return out.join(' ');
};

describe('Playtest Overhaul — All 12 Fixes & Feature Upgrades', () => {
  it('1. renders side-by-side Co-Op Duo Damage Over Time Comparison Card on Rewards & End Screen', () => {
    const comparison = {
      mode: 'fight' as const,
      durationMs: 62_000,
      players: [
        {
          playerId: 'p1',
          name: 'Nathan',
          fighter: 'Corgi' as const,
          isLocal: true,
          totalDamage: 640,
          sets: 14,
          color: '#F5B800',
        },
        {
          playerId: 'p2',
          name: 'Partner',
          fighter: 'Axolotl' as const,
          isLocal: false,
          totalDamage: 360,
          sets: 9,
          color: '#16AA98',
        },
      ],
      points: [
        { tMs: 0, label: '0:00', byPlayer: { p1: 0, p2: 0 } },
        { tMs: 30_000, label: '0:30', byPlayer: { p1: 280, p2: 190 } },
        { tMs: 62_000, label: '1:02', byPlayer: { p1: 640, p2: 360 } },
      ],
    };

    const cardView = render(wrap(<CoopDamageComparisonCard comparison={comparison} />));
    expect(cardView.getByTestId('coop-damage-comparison')).toBeTruthy();
    expect(cardView.getByTestId('coop-damage-player-local')).toBeTruthy();
    expect(cardView.getByTestId('coop-damage-player-ally')).toBeTruthy();
    const text = collectText(cardView.toJSON()).replace(/\s+/g, ' ');
    expect(text).toContain('Nathan Leads');
    expect(text).toContain('640 DMG');
    expect(text).toContain('360 DMG');
    expect(text).toContain('64 % share');
    expect(text).toContain('36 % share');
  });

  it('2 & 3. stages Brotato Results → Weapon → Passive → Evolution pages and allows repeated rerolls even after modals', () => {
    const run = { ...createSpireRun('Orange Tabby', 0, 7777), coins: 300 };
    const [evoA, evoB, evoC] = evolutionsForWeapon(run.weapons[0]);
    let rerolls = 0;
    const reward = {
      nodeKind: 'elite' as const,
      foeName: 'Bully Boar',
      coinsEarned: 80,
      parryBonusCoins: 10,
      dpm: 920,
      biggestHit: 85,
      parries: 2,
      perfectParries: 1,
      timeLeftSec: 47.4,
      timerTotalSec: 95,
      weaponOptions: [
        { weaponId: 'war-drum', level: 2 },
        { weaponId: 'snowball', level: 2 },
        { weaponId: 'long-fuse', level: 2 },
      ],
      weaponClaimed: false,
      weaponRerolled: false,
      weaponRerolls: 0,
      skillOptions: ['tabby-0-1', 'tabby-0-2'],
      skillClaimed: false,
      evolutionOptions: [evoA.id, evoB.id, evoC.id],
      evolutionClaimed: false,
      isActBoss: false, // Elite victory drafts weapon + skill + evolution!
    };

    const onReroll = jest.fn(() => {
      rerolls += 1;
    });
    const view = render(
      wrap(
        <SpireRewardScreen
          run={run}
          reward={reward}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={onReroll}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onClaimEvolution={() => {}}
          onSkipEvolution={() => {}}
          onContinue={() => {}}
        />
      )
    );

    // Starts on Results page: draft cards are on separate pages, timer & stages shown
    expect(view.getByTestId('spire-reward-time-left')).toBeTruthy();
    expect(collectText(view.getByTestId('spire-reward-time-left'))).toContain('48s left');
    expect(view.queryByTestId('spire-weapon-draft')).toBeNull();
    expect(view.getByTestId('spire-reward-stage-pill-weapon')).toBeTruthy();
    expect(view.getByTestId('spire-reward-stage-pill-skill')).toBeTruthy();
    expect(view.getByTestId('spire-reward-stage-pill-evolution')).toBeTruthy();

    // Advance to Weapon Draft page -> reroll multiple times cleanly!
    fireEvent.press(view.getByTestId('spire-reward-next-stage'));
    expect(view.getByTestId('spire-weapon-draft')).toBeTruthy();
    fireEvent.press(view.getByTestId('spire-draft-reroll'));
    expect(onReroll).toHaveBeenCalledTimes(1);

    view.rerender(
      wrap(
        <SpireRewardScreen
          run={{ ...run, coins: 250 }}
          reward={{ ...reward, weaponRerolled: true, weaponRerolls: rerolls }}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={onReroll}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onClaimEvolution={() => {}}
          onSkipEvolution={() => {}}
          onContinue={() => {}}
        />
      )
    );
    // Still enabled after reroll #1 (no 1-reroll Act 1 boss lock!)
    fireEvent.press(view.getByTestId('spire-draft-reroll'));
    expect(onReroll).toHaveBeenCalledTimes(2);

    // State reducer also supports multiple rerolls with escalating cost & free rerolls
    const inReward = { ...run, coins: 200, phase: 'reward' as const, reward };
    expect(rewardRerollCost(inReward.reward)).toBe(20);
    const after1 = rerollRewardWeapons(inReward);
    expect(after1.reward!.weaponRerolls).toBe(1);
    expect(rewardRerollCost(after1.reward!)).toBe(35);
    const after2 = rerollRewardWeapons(after1);
    expect(after2.reward!.weaponRerolls).toBe(2);
    const freeReward = { ...inReward, reward: { ...reward, freeWeaponReroll: true } };
    expect(rewardRerollCost(freeReward.reward!)).toBe(0);
    const afterFree = rerollRewardWeapons(freeReward);
    expect(afterFree.coins).toBe(200);
    expect(afterFree.reward!.freeWeaponReroll).toBe(false);
  });

  it('4. keeps screen awake during active play and releases when inactive or backgrounded', async () => {
    const origOs = Platform.OS;
    (Platform as { OS: string }).OS = 'web';
    const releaseMock = jest.fn(() => Promise.resolve());
    const requestMock = jest.fn(() => Promise.resolve({ released: false, release: releaseMock }));
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    const Probe: React.FC<{ active: boolean }> = ({ active }) => {
      useKeepAwake(active, 'test-wake');
      return null;
    };

    try {
      __setAppActiveForTests(true);

      // Node 20 / restricted environment where `navigator` is undefined should never crash
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        writable: true,
        value: undefined,
      });
      const noNavRender = render(<Probe active />);
      noNavRender.unmount();

      // Standard web Wake Lock acquisition and release
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        writable: true,
        value: { wakeLock: { request: requestMock } },
      });
      const rendered = render(<Probe active />);
      await waitFor(() => expect(requestMock).toHaveBeenCalledWith('screen'));

      rendered.rerender(<Probe active={false} />);
      await waitFor(() => expect(releaseMock).toHaveBeenCalled());
    } finally {
      (Platform as { OS: string }).OS = origOs;
      if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
      else delete (globalThis as { navigator?: unknown }).navigator;
      __setAppActiveForTests(true);
    }
  });

  it('5. doubles board-shuffle intervals across all 5 enemies', () => {
    const goose = createWildGoose();
    const wolf = createProwlingDirewolf();
    const octo = createAbyssalOctopus();
    const squid = createNightmareSquid();
    const kraken = createKrakensGrasp();

    expect(goose.description).toContain('60s');
    expect(wolf.description).toContain('50s');
    expect(octo.description).toContain('40s');
    expect(squid.description).toContain('30s');
    expect(kraken.description).toContain('32s');
  });

  it('6. requires 2-tap Sell confirmation in SpireBeltBar and lets Cancel abort safely', () => {
    const starter = createSpireRun('Orange Tabby', 0, 5050);
    const run = {
      ...starter,
      weapons: [...starter.weapons, 'war-drum'],
      weaponLevels: { ...starter.weaponLevels, 'war-drum': 2 },
    };
    const firstId = run.weapons[0];
    const onSell = jest.fn();
    const beltView = render(
      wrap(<SpireBeltBar run={run} onSell={onSell} testIDPrefix="belt-safe" />)
    );

    // Tap 1 does NOT sell — enters confirmation
    fireEvent.press(beltView.getByTestId(`belt-safe-sell-${firstId}`));
    expect(onSell).not.toHaveBeenCalled();
    expect(beltView.getByTestId(`belt-safe-sell-cancel-${firstId}`)).toBeTruthy();
    expect(beltView.getByTestId(`belt-safe-sell-confirm-${firstId}`)).toBeTruthy();

    // Cancel aborts without selling
    fireEvent.press(beltView.getByTestId(`belt-safe-sell-cancel-${firstId}`));
    expect(onSell).not.toHaveBeenCalled();
    expect(beltView.getByTestId(`belt-safe-sell-${firstId}`)).toBeTruthy();

    // Second full flow -> Confirm actually sells
    fireEvent.press(beltView.getByTestId(`belt-safe-sell-${firstId}`));
    fireEvent.press(beltView.getByTestId(`belt-safe-sell-confirm-${firstId}`));
    expect(onSell).toHaveBeenCalledWith(firstId);
  });

  it('7. synchronizes Forge Weapon (+1 Level) with Armory Wares offers and prevents maxed purchases', () => {
    const base = createSpireRun('Orange Tabby', 0, 9191);
    const heldId = base.weapons[0];
    const shopBase = {
      ...base,
      coins: 500,
      phase: 'shop' as const,
      weaponLevels: { ...base.weaponLevels, [heldId]: MAX_WEAPON_LEVEL - 1 },
      shop: {
        weapons: [
          { weaponId: heldId, level: MAX_WEAPON_LEVEL, price: 60, sold: false },
          { weaponId: 'war-drum', level: 1, price: 70, sold: false },
        ],
        upgrades: [],
        healCost: 45,
        healAmount: 2,
        healed: false,
        forgeCost: 55,
        forged: false,
        rerollCost: 25,
        rerolls: 0,
      },
    };

    // Forge held weapon from Lv 4 -> Lv 5
    const afterForge = shopForgeWeapon(shopBase, heldId);
    expect(afterForge.weaponLevels[heldId]).toBe(MAX_WEAPON_LEVEL);

    // Buying the now-maxed Armory offer must be a no-op (zero wasted coins!)
    const afterBlockedBuy = shopBuyWeapon(afterForge, 0);
    expect(afterBlockedBuy.coins).toBe(afterForge.coins);
    expect(afterBlockedBuy.shop!.weapons[0].sold).toBeFalsy();

    // UI renders MAX disabled button and MAXED (Lv 5) badge & live updated Forge chips
    const shopUi = render(
      wrap(
        <SpireShop
          run={afterForge}
          shop={afterForge.shop!}
          onBuyWeapon={() => {}}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={() => {}}
          onReroll={() => {}}
          onLeave={() => {}}
        />
      )
    );
    const text = collectText(shopUi.toJSON());
    expect(text).toContain('MAXED (Lv 5)');
    expect(shopUi.getByTestId('spire-shop-weapon-0').props.accessibilityState?.disabled).toBe(true);
  });

  it('8. displays remaining timer at end of fights across Adventure, Defeat, Replay, FreePlay Daily & Summit', () => {
    const level = getLevel('1-2');
    const winRun = { ...createRun(level, createNewSave(), { seed: 111 }), timeLeft: 34.8, status: 'won' as const };

    // Adventure LevelResults
    const resView = render(
      wrap(
        <LevelResults
          run={winRun}
          level={level}
          stars={3}
          unlocksRevealed
          nextLevel={getLevel('1-3')}
          nextUnlocked
          result={{
            save: createNewSave(),
            granted: [],
            coinsBanked: 20,
            starCoins: 0,
            bountyCoins: 0,
            completedBounties: [],
            unlocks: [],
            newlyOpenedBiomes: [],
          }}
          onNext={() => {}}
          onRetry={() => {}}
          onCamp={() => {}}
          onMap={() => {}}
        />
      )
    );
    expect(collectText(resView.getByTestId('results-time-left'))).toContain('35s left');

    // Star breakdown timeLeft explanation
    const timeLevel = { ...level, starRule: undefined, challenge: { kind: 'timeLeft' as const, n: 20 } };
    expect(explainStarBreakdown(timeLevel, { ...winRun, level: timeLevel }, 3)[2].reason).toContain('35s left');

    // Adventure DefeatOverlay & DefeatFreezeOverlay
    const defeatView = render(
      wrap(
        <DefeatOverlay
          run={{ ...winRun, status: 'lost', foeHp: 25, timeLeft: 12.2 }}
          level={level}
          result={{ save: createNewSave(), newlyOpenedBiomes: [], completedBounties: [], unlocks: [], tailwindApplied: false, hiddenPurseDeposited: 0, isClosestYet: false, cauldronStakeLost: 0 } as any}
          onRetry={() => {}}
          onFullBreakdown={() => {}}
          onCamp={() => {}}
          onMap={() => {}}
        />
      )
    );
    expect(collectText(defeatView.getByTestId('defeat-time-left'))).toContain('13s left');

    const freezeView = render(
      wrap(
        <DefeatFreezeOverlay
          active
          enabled
          fatal={{ anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' }}
          anchors={{ rect: () => ({ x: 20, y: 20, width: 100, height: 40 }) } as never}
          stageSize={{ w: 390, h: 844 }}
          timeLeft={19.4}
        />
      )
    );
    expect(collectText(freezeView.getByTestId('defeat-freeze-time-left'))).toContain('20s left');

    // Replay text summary includes remaining timer
    expect(
      fightSummary({ totalDamage: 120, ms: 42_000, sets: 5, mistakes: 0, setDamage: 90, timeLeft: 18 })
    ).toContain('18s left');

    // Summit End Screen
    const endView = render(
      wrap(
        <SpireEndScreen
          run={{
            ...createSpireRun('Orange Tabby', 0, 1234),
            phase: 'victory',
            stats: { ...createSpireRun('Orange Tabby', 0, 1234).stats, lastFightTimeLeftSec: 72 },
          }}
          victory
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    expect(collectText(endView.getByTestId('spire-end-time-left'))).toContain('1:12');

    // Free Play Daily Score Attack results shows remaining timer
    const fp = render(wrap(<FreePlayMode onExit={() => {}} />));
    fireEvent.press(fp.getByTestId('freeplay-daily-launch'));
    fireEvent.press(fp.getByTestId('freeplay-daily-finish-now'));
    expect(fp.getByTestId('freeplay-daily-time-left')).toBeTruthy();
    expect(collectText(fp.getByTestId('freeplay-daily-time-left'))).toContain('left');
  });

  it('9. shows Adventure-style Before Fight Briefing + My Gear tabs and dynamic weapon-inspired Challenge rewards', () => {
    const base = createSpireRun('Orange Tabby', 0, 3232);
    const nodeId = reachableNodeIds(base.map, null)[0];
    const inPreview = selectSpireNode(base, nodeId);
    const enc = inPreview.activeEncounter!;
    const challenges = generateSpireChallenges(inPreview, enc, createRng(99));
    expect(challenges).toHaveLength(2);
    expect(challenges[0].inspiredBy).toBeTruthy();

    const preview = render(
      wrap(
        <SpireEncounterPreview
          run={inPreview}
          encounter={enc}
          onFight={() => {}}
          onInspectBuild={() => {}}
          onBack={() => {}}
        />
      )
    );
    expect(preview.getByTestId('spire-preview-tab-briefing')).toBeTruthy();
    expect(preview.getByTestId('spire-preview-tab-gear')).toBeTruthy();
    expect(preview.getByTestId('spire-preview-challenges')).toBeTruthy();

    // Evaluate Challenge completion payout (extra coins) on win
    const lvRun = createRun(
      { ...getLevel('1-1'), challenge: { kind: 'noMistakes' } },
      createNewSave(),
      { seed: 555 }
    );
    const evaluated = evaluateSpireChallenges(
      [{ id: 'ch1', challenge: { kind: 'noMistakes' }, text: '0 wrong Sets', rewardKind: 'bonus_coins', rewardLabel: '+50¢', rewardAmount: 50 }],
      { ...lvRun, mistakes: 0, status: 'won' }
    );
    expect(evaluated[0].completed).toBe(true);
  });

  it('9b. never rolls impossible explosion or evolution challenges for non-explosive builds like Corgi Floor 1', () => {
    const corgiRun = createSpireRun('Corgi', 1, 7777);
    const firstNodeId = reachableNodeIds(corgiRun.map, null)[0];
    const corgiPreview = selectSpireNode(corgiRun, firstNodeId);
    const enc = corgiPreview.activeEncounter!;

    // Corgi starts with Growth Seed + Twin Seed (non-explosive) -> must NEVER get an explosions challenge
    for (let seed = 1; seed <= 50; seed++) {
      const rolled = generateSpireChallenges(corgiPreview, enc, createRng(seed));
      expect(rolled.some(c => c.challenge.kind === 'explosions')).toBe(false);
    }

    // Other non-explosive Destruction weapons must also never trigger explosions challenges
    const nonExplosiveDestruction = {
      ...corgiPreview,
      weapons: ['twin-seed', 'prismatic-ray', 'chaos-shard', 'soul-harvest', 'grace-conduit', 'revenge-linker'],
    };
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = generateSpireChallenges(nonExplosiveDestruction, enc, createRng(seed));
      expect(rolled.some(c => c.challenge.kind === 'explosions')).toBe(false);
    }

    // Actual explosive weapons (Blast Powder / Life Link) CAN roll explosions challenges
    const explosiveRun = { ...corgiPreview, weapons: ['blast-powder'], weaponLevels: { 'blast-powder': 2 } };
    let sawExplosionChallenge = false;
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = generateSpireChallenges(explosiveRun, enc, createRng(seed));
      if (rolled.some(c => c.challenge.kind === 'explosions')) sawExplosionChallenge = true;
    }
    expect(sawExplosionChallenge).toBe(true);

    // When unlockedEvolutions contains no evolutions for held weapons, never roll an evolutions challenge
    const noHeldEvoRun = {
      ...corgiPreview,
      unlockedEvolutions: ['blast-powder:cluster-charge'],
      equippedEvolutions: {},
    };
    for (let seed = 1; seed <= 30; seed++) {
      const rolled = generateSpireChallenges(noHeldEvoRun, enc, createRng(seed));
      expect(rolled.some(c => c.challenge.kind === 'evolutions')).toBe(false);
    }
  });

  it('10. suppresses weapon, passive, and evolution upgrade drafts after winning the Final Summit Boss', () => {
    const base = createSpireRun('Orange Tabby', 0, 8888);
    const bossNode = base.map.nodes.find(n => n.kind === 'boss')!;
    const finalBossRun = {
      ...base,
      act: 1,
      floor: 9,
      endless: false,
      phase: 'fight' as const,
      currentNodeId: bossNode.id,
      activeEncounter: bossNode.encounter!,
    };
    const fightWin = {
      ...createRun(getLevel('1-1'), createNewSave(), { seed: 1 }),
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 15,
    };
    const resolved = completeSpireBattle(finalBossRun, fightWin);
    expect(resolved.phase).toBe('reward');
    expect(resolved.reward!.isActBoss).toBe(true);
    expect(resolved.reward!.weaponOptions).toEqual([]);
    expect(resolved.reward!.skillOptions).toEqual([]);
    expect(resolved.reward!.evolutionOptions).toEqual([]);
    expect(resolved.reward!.weaponClaimed).toBe(true);
    expect(resolved.reward!.skillClaimed).toBe(true);
    expect(resolved.reward!.evolutionClaimed).toBe(true);

    const screen = render(
      wrap(
        <SpireRewardScreen
          run={resolved}
          reward={resolved.reward!}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onContinue={() => {}}
        />
      )
    );
    expect(screen.queryByTestId('spire-reward-next-stage')).toBeNull();
    expect(screen.queryByTestId('spire-reward-stage-pill-weapon')).toBeNull();
    expect(collectText(screen.getByTestId('spire-reward-continue'))).toContain('Claim Summit Victory!');
  });

  it('11. aligns Ascension star win pills cleanly in uniform corners & forwards fighterWins to Co-Op lobby', () => {
    const wins = { 'Orange Tabby': 4, Axolotl: 1 };
    const picker = render(
      <SpireFighterPicker
        selectedFighter="Orange Tabby"
        onSelectFighter={() => {}}
        fighterWins={wins}
        testIdPrefix="spire-fighter"
        kitTestID="spire-starter-kit"
      />
    );
    expect(picker.getByTestId('spire-fighter-Orange Tabby-wins')).toBeTruthy();
    expect(picker.getByTestId('spire-fighter-Axolotl-wins')).toBeTruthy();

    const lobby = render(
      <SpireCoopLobby
        roomCode="AB23"
        connectionState="connected"
        errorMessage={null}
        isHost
        localPlayer={null}
        allyPlayer={null}
        selectedFighter="Orange Tabby"
        fighterWins={wins}
        ascension={0}
        maxSelectableAsc={3}
        canStartClimb={false}
        onSelectFighter={() => {}}
        onChangeAscension={() => {}}
        onCreateRoom={() => {}}
        onJoinRoom={() => {}}
        onLeaveRoom={() => {}}
        onToggleReady={() => {}}
        onStartClimb={() => {}}
      />
    );
    expect(lobby.getByTestId('coop-fighter-Orange Tabby-wins')).toBeTruthy();
  });

  it('12. drafts 3 unowned Weapon Evolutions from Elites and unlocks + equips the picked evolution', () => {
    const fresh = createSpireRun('Orange Tabby', 0, 6161);
    expect(fresh.unlockedEvolutions).toEqual([]);
    const evoPicks = rollEvolutionOptions(fresh, createRng(12), 3);
    expect(evoPicks).toHaveLength(3);

    const eliteNode = fresh.map.nodes.find(n => n.kind === 'elite')!;
    const fightingElite = {
      ...fresh,
      phase: 'fight' as const,
      currentNodeId: eliteNode.id,
      activeEncounter: eliteNode.encounter!,
    };
    const fightWin = {
      ...createRun(getLevel('1-1'), createNewSave(), { seed: 2 }),
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 25,
    };
    const rewardRun = completeSpireBattle(fightingElite, fightWin);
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
    const reward = {
      nodeKind: 'skirmish' as const,
      foeName: 'Golden Mole',
      coinsEarned: 98,
      parryBonusCoins: 8,
      dpm: 214,
      biggestHit: 64,
      parries: 2,
      perfectParries: 0,
      timeLeftSec: 47,
      timerTotalSec: 90,
      weaponOptions: [
        { weaponId: 'twin-seed', level: 1 },
        { weaponId: 'flint-spark', level: 1 },
        { weaponId: 'blast-powder', level: 1 },
      ],
      weaponClaimed: false,
      weaponRerolled: false,
      weaponRerolls: 0,
      freeWeaponReroll: false,
      skillOptions: ['corgi-0-1', 'corgi-0-2'],
      skillClaimed: false,
      isActBoss: false,
    };

    const view = render(
      wrap(
        <SpireRewardScreen
          run={run}
          reward={reward}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onClaimEvolution={() => {}}
          onSkipEvolution={() => {}}
          onContinue={() => {}}
        />
      )
    );

    // Move to the Weapon Draft stage and tap Twin Seed to inspect its WeaponExplainer
    fireEvent.press(view.getByTestId('spire-reward-next-stage'));
    fireEvent.press(view.getAllByText('Twin Seed')[0]);
    expect(view.getByTestId('evo-summit-locked-twin-seed')).toBeTruthy();
    expect(view.getByText('ELITE REWARD')).toBeTruthy();
    expect(view.getAllByText(/Defeat Elites/).length).toBeGreaterThanOrEqual(1);

    const treeText = collectText(view.toJSON());
    expect(treeText).not.toMatch(/Complete this Bounty/i);
    expect(treeText).not.toContain('Linked Sprouts');
  });
});
