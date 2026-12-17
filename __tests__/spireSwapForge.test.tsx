/**
 * Starfall Summit — Challenge-Unlocked Swap Forge & Victory Trophy Blueprint Vault tests.
 *
 * Covers:
 *  1. Battle Challenge `'swap_forge'` generation (Skirmish, Elite, Endless Boss, empty Final Boss) + Preview pill
 *  2. Smart-weighted Pick-1-of-3 offers (`synergy_bridge`, ~25% `cross_weapon` / `wild_pivot`, `rhythm`), zero no-ops
 *  3. Coin reroll progression (`35 -> 55 -> 75`), 2/2 Elite/Boss Free Reroll (`0¢`), reroll exclusion, Skip (`+25¢`)
 *  4. Single & Cross-Weapon Swap claiming, belt grow/replace/sell cleanup (partner keeps concrete payload)
 *  5. Combat bridge (`spireRunOverrides`, `spireEncounterLoadout`, `spireHeldWeapons`) forwarding `readonly AppliedWeaponSwap[]`
 *  6. `SpireRewardScreen` `'swap'` stage + `SpireSwapForgePanel` + `WeaponSwapCelebration`
 *  7. `SpireEndScreen` + `SummitBlueprintVaultCard` (0-swap tip, save, replace note, unlock note, transactional Adventure sync)
 *  8. `SpireBeltBar` & `SpireBuildModal` teal swap pips + `WeaponExplainer` `activeSwap`
 *  9. `hydrateSpireRun` round-trip & sanitization, Co-Op fallback safety (`swapClaimed: true`), and `simulateSpireClimb` smoke check
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { storage } from '@/utils/storage';
import { BOTS } from '@/adventure/engine/bot';
import { createRng } from '@/adventure/engine/rng';
import { createRun } from '@/adventure/engine/run';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import {
  appliedSwapFromDef,
  getWeaponSwapDef,
  listCrossWeaponSwapPairs,
} from '@/adventure/swaps';
import { FINAL_SUMMIT_ACT, generateSpireEncounter } from '@/spire/data/encounters';
import { generateSpireChallenges } from '@/spire/engine/challenges';
import {
  SPIRE_FIGHT_FEATURES,
  spireEncounterLoadout,
  spireEncounterToLevel,
  spireHeldWeapons,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  claimRewardSwap,
  claimRewardWeapon,
  completeSpireBattle,
  createSpireRun,
  markSpireBlueprintSaved,
  replaceSpireWeapon,
  rerollRewardSwaps,
  selectSpireNode,
  shopSellWeapon,
  SKIP_SWAP_COINS,
  skipRewardSwap,
  SWAP_REROLL_COST,
  swapRerollCost,
} from '@/spire/engine/runState';
import {
  buildSummitBlueprintFromRun,
  rollSpireSwapOffers,
} from '@/spire/engine/swapForge';
import { simulateSpireClimb } from '@/spire/engine/bot';
import {
  hydrateSpireRun,
  syncSpireBlueprintToAdventure,
} from '@/spire/save';
import { reconstructCoopRunFromSnapshot } from '@/spire/hooks/useCoopSummit';
import type { CoopPlayerInfo, CoopRoomSnapshot } from '@/coop/protocol';
import type { SpireRewardBundle, SpireRun, SpireSwapOffer } from '@/spire/types';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireBuildModal from '@/spire/components/SpireBuildModal';
import SpireShop from '@/spire/components/SpireShop';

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
  return {
    EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => <RNText>{enemy.name}</RNText>,
  };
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
  return {
    WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText>,
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

const collectText = (node: any): string => {
  if (!node) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  return node.children ? node.children.map(collectText).join(' ') : '';
};

const makeWonFight = (overrides?: Partial<ReturnType<typeof createRun>>) => ({
  ...createRun(getLevel('1-1'), createNewSave(), { seed: 42 }),
  status: 'won' as const,
  endReason: 'defeated' as const,
  foeHp: 0,
  mistakes: 0,
  hearts: 5,
  maxHearts: 5,
  timeLeft: 45,
  ...overrides,
});

describe('Starfall Summit — Challenge-Unlocked Swap Forge & Trophy Blueprint Vault', () => {
  beforeEach(() => {
    storage.clearAll();
  });

  // ── 1. Battle Challenges Unlock Swap Forge ───────────────────────────────

  it('guarantees 1 swap_forge challenge on Skirmish, Elite, and Endless Boss while keeping Final Campaign Boss empty', () => {
    const base = createSpireRun('Orange Tabby', 0, 1010);
    const skirmishEnc = generateSpireEncounter({
      act: 1,
      row: 0,
      kind: 'skirmish',
      ascension: 0,
      rng: createRng(11),
      id: 'sk-1',
    });
    const eliteEnc = generateSpireEncounter({
      act: 1,
      row: 4,
      kind: 'elite',
      ascension: 0,
      rng: createRng(22),
      id: 'el-1',
    });
    const bossEnc = generateSpireEncounter({
      act: 1,
      row: 8,
      kind: 'boss',
      ascension: 0,
      rng: createRng(33),
      id: 'bs-1',
    });

    // Odd skirmish (skirmishesWon = 0 -> alreadyGetsSkill = true): Slot 1 = swap_forge, Slot 2 = survival/economy
    const oddCh = generateSpireChallenges(base, skirmishEnc, createRng(100));
    expect(oddCh).toHaveLength(2);
    expect(oddCh[0].rewardKind).toBe('swap_forge');
    expect(oddCh[0].rewardLabel).toBe('Swap Forge');
    expect(['heal_heart', 'free_reroll', 'bonus_coins']).toContain(oddCh[1].rewardKind);

    // Even skirmish (skirmishesWon = 1 -> alreadyGetsSkill = false): Slot 1 = upgrade_weapon, Slot 2 = swap_forge
    const evenRun: SpireRun = { ...base, stats: { ...base.stats, skirmishesWon: 1 } };
    const evenCh = generateSpireChallenges(evenRun, skirmishEnc, createRng(101));
    expect(evenCh).toHaveLength(2);
    expect(evenCh[0].rewardKind).toBe('upgrade_weapon');
    expect(evenCh[1].rewardKind).toBe('swap_forge');
    expect(evenCh[1].rewardLabel).toBe('Swap Forge');

    // Elite battle: Slot 1 = swap_forge
    const eliteCh = generateSpireChallenges(base, eliteEnc, createRng(102));
    expect(eliteCh).toHaveLength(2);
    expect(eliteCh.filter(c => c.rewardKind === 'swap_forge')).toHaveLength(1);

    // Endless Act 2 Boss: Slot 1 = swap_forge
    const endlessRun: SpireRun = { ...base, act: 2, endless: true };
    const endlessBossEnc = generateSpireEncounter({
      act: 2,
      row: 8,
      kind: 'boss',
      ascension: 0,
      rng: createRng(44),
      id: 'bs-2',
    });
    const endlessBossCh = generateSpireChallenges(endlessRun, endlessBossEnc, createRng(103));
    expect(endlessBossCh).toHaveLength(2);
    expect(endlessBossCh.filter(c => c.rewardKind === 'swap_forge')).toHaveLength(1);

    // Final Campaign Boss (Act 1 non-Endless): strictly []
    expect(FINAL_SUMMIT_ACT).toBe(1);
    const finalBossCh = generateSpireChallenges(base, bossEnc, createRng(104));
    expect(finalBossCh).toEqual([]);

    // Preview highlights swap_forge challenge with anvil-impact icon & distinct pill
    const nodeId = reachableNodeIds(base.map, null)[0];
    const previewRun = selectSpireNode(base, nodeId);
    const screen = render(
      wrap(
        <SpireEncounterPreview
          run={previewRun}
          encounter={previewRun.activeEncounter!}
          onFight={() => {}}
          onInspectBuild={() => {}}
          onBack={() => {}}
        />
      )
    );
    fireEvent.press(screen.getByTestId('spire-preview-tab-goals'));
    const swapPill = screen.getByTestId('spire-preview-challenge-swap-forge');
    expect(collectText(swapPill)).toContain('Swap Forge');
    expect(collectText(swapPill)).toContain('lorc/anvil-impact');
  });

  // ── 2. Smart-Weighted Pick-1-of-3 + 25% Cross-Weapon + Reroll ───────────

  it('rolls 3 distinct non-noop offers, surfaces Cross-Weapon Swaps ~25% on 2+ belts, and handles Coin/Free Rerolls', () => {
    const base = createSpireRun('Orange Tabby', 0, 2020);
    const richRun: SpireRun = {
      ...base,
      coins: 300,
      weapons: ['blast-powder', 'rally-horn', 'mending-charm'],
      weaponLevels: { 'blast-powder': 3, 'rally-horn': 2, 'mending-charm': 2 },
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      unlockedEvolutions: ['blast-powder:cluster-charge'],
    };

    let crossCount = 0;
    for (let s = 1; s <= 80; s++) {
      const offers = rollSpireSwapOffers(richRun, createRng(s * 997));
      expect(offers).toHaveLength(3);
      expect(new Set(offers.map(o => o.id)).size).toBe(3);
      expect(offers[0].bucket).toBe('synergy_bridge');
      expect(['wild_pivot', 'cross_weapon']).toContain(offers[1].bucket);
      expect(offers[2].bucket).toBe('rhythm');
      if (offers[1].bucket === 'cross_weapon') {
        crossCount += 1;
        expect(offers[1].partnerWeaponId).toBeTruthy();
        expect(offers[1].partnerSwap).toBeTruthy();
        expect(offers[1].swap.weaponId).toBe(offers[1].weaponId);
        expect(offers[1].partnerSwap!.weaponId).toBe(offers[1].partnerWeaponId);
      }
    }
    expect(crossCount).toBeGreaterThanOrEqual(6);
    expect(crossCount).toBeLessThanOrEqual(38);

    // Reroll cost progression: 35 -> 55 -> 75
    const rewardBase: SpireRewardBundle = {
      nodeKind: 'skirmish',
      foeName: 'Test Foe',
      coinsEarned: 50,
      parryBonusCoins: 0,
      dpm: 1000,
      biggestHit: 50,
      parries: 0,
      perfectParries: 0,
      weaponOptions: [],
      weaponClaimed: true,
      weaponRerolled: false,
      evolutionOptions: [],
      evolutionClaimed: true,
      swapOffers: rollSpireSwapOffers(richRun, createRng(1234)),
      swapClaimed: false,
      swapRerolls: 0,
      freeSwapReroll: false,
      swapForgeUnlocked: true,
      isActBoss: false,
    };
    expect(swapRerollCost(rewardBase)).toBe(SWAP_REROLL_COST); // 35
    expect(swapRerollCost({ ...rewardBase, swapRerolls: 1 })).toBe(55);
    expect(swapRerollCost({ ...rewardBase, swapRerolls: 2 })).toBe(75);
    expect(swapRerollCost({ ...rewardBase, swapRerolls: 0, freeSwapReroll: true })).toBe(0);

    // Reroll deducts coins and prefers fresh offer IDs
    const inReward: SpireRun = { ...richRun, phase: 'reward', reward: rewardBase };
    const firstIds = new Set(rewardBase.swapOffers!.map(o => o.id));
    const afterReroll = rerollRewardSwaps(inReward);
    expect(afterReroll.coins).toBe(richRun.coins - 35);
    expect(afterReroll.reward!.swapRerolls).toBe(1);
    const secondIds = afterReroll.reward!.swapOffers!.map(o => o.id);
    expect(secondIds.some(id => !firstIds.has(id))).toBe(true);

    // Skip awards +25¢ and marks swapClaimed
    const afterSkip = skipRewardSwap(inReward);
    expect(afterSkip.coins).toBe(richRun.coins + SKIP_SWAP_COINS);
    expect(afterSkip.reward!.swapClaimed).toBe(true);
  });

  // ── 3. Free Swap Reroll on 2/2 Elite Challenges & Belt Safety ───────────

  it('grants freeSwapReroll on 2/2 Elite challenges, refreshes offers when belt grows, and cleans up swapped weapons on replace/sell', () => {
    const base = createSpireRun('Orange Tabby', 0, 3030);
    const eliteEnc = generateSpireEncounter({
      act: 1,
      row: 4,
      kind: 'elite',
      ascension: 0,
      rng: createRng(55),
      id: 'el-free-reroll',
    });
    const inFight: SpireRun = {
      ...base,
      phase: 'fight',
      weapons: ['blast-powder', 'rally-horn'],
      weaponLevels: { 'blast-powder': 2, 'rally-horn': 2 },
      activeEncounter: {
        ...eliteEnc,
        challenges: [
          {
            id: 'c1',
            challenge: { kind: 'noMistakes' },
            text: 'Win with 0 wrong matches',
            rewardKind: 'swap_forge',
            rewardLabel: 'Swap Forge',
          },
          {
            id: 'c2',
            challenge: { kind: 'fullHearts' },
            text: "Don't lose a Heart",
            rewardKind: 'bonus_coins',
            rewardLabel: '+50¢ Bonus',
            rewardAmount: 50,
          },
        ],
      },
    };
    const won = completeSpireBattle(inFight, makeWonFight({ hearts: inFight.maxHearts, maxHearts: inFight.maxHearts }));
    expect(won.phase).toBe('reward');
    expect(won.reward!.freeSwapReroll).toBe(true);
    expect(swapRerollCost(won.reward!)).toBe(0);
    expect(won.reward!.swapOffers!.length).toBeGreaterThan(0);
    expect(won.reward!.swapClaimed).toBe(false);

    // 1st reroll costs 0¢, 2nd reroll costs 55¢
    const afterFree = rerollRewardSwaps(won);
    expect(afterFree.coins).toBe(won.coins);
    expect(afterFree.reward!.freeSwapReroll).toBe(false);
    expect(afterFree.reward!.swapRerolls).toBe(1);
    expect(swapRerollCost(afterFree.reward!)).toBe(55);

    // Belt grow 1 -> 2 on non-proc starter (Sly Fox starts with snowball -> 0 initial swaps, then drafts blast-powder)
    const fox = createSpireRun('Sly Fox', 0, 4040);
    const skEnc = generateSpireEncounter({
      act: 1,
      row: 0,
      kind: 'skirmish',
      ascension: 0,
      rng: createRng(77),
      id: 'sk-fox',
    });
    const foxWin = completeSpireBattle(
      {
        ...fox,
        phase: 'fight',
        activeEncounter: {
          ...skEnc,
          challenges: [
            {
              id: 'fc1',
              challenge: { kind: 'noMistakes' },
              text: 'Win with 0 wrong matches',
              rewardKind: 'swap_forge',
              rewardLabel: 'Swap Forge',
            },
          ],
        },
      },
      makeWonFight()
    );
    // Inject blast-powder into weaponOptions and claim it -> Swap Forge refreshes & unlocks!
    const foxWithBlastOffer: SpireRun = {
      ...foxWin,
      reward: {
        ...foxWin.reward!,
        weaponOptions: [{ weaponId: 'blast-powder', level: 2 }],
        weaponClaimed: false,
      },
    };
    const foxDrafted = claimRewardWeapon(foxWithBlastOffer, 0);
    expect(foxDrafted.weapons).toContain('blast-powder');
    expect(foxDrafted.reward!.swapOffers!.length).toBeGreaterThan(0);
    expect(foxDrafted.reward!.swapClaimed).toBe(false);

    // Cross-Weapon Swap writes BOTH entries; selling/replacing A keeps B's self-contained payload!
    const pair = listCrossWeaponSwapPairs(['blast-powder', 'rally-horn'])[0];
    expect(pair).toBeTruthy();
    const crossOffer: SpireSwapOffer = {
      id: pair.id,
      bucket: 'cross_weapon',
      weaponId: pair.weaponAId,
      swap: pair.swapA,
      partnerWeaponId: pair.weaponBId,
      partnerSwap: pair.swapB,
    };
    const preCross: SpireRun = {
      ...won,
      weapons: ['blast-powder', 'rally-horn'],
      weaponLevels: { 'blast-powder': 2, 'rally-horn': 2 },
      reward: {
        ...won.reward!,
        swapOffers: [crossOffer],
        swapClaimed: false,
      },
    };
    const postCross = claimRewardSwap(preCross, 0);
    expect(postCross.weaponSwaps?.[pair.weaponAId]?.swapId).toBe(pair.swapA.swapId);
    expect(postCross.weaponSwaps?.[pair.weaponBId]?.swapId).toBe(pair.swapB.swapId);
    expect(postCross.reward!.swapClaimed).toBe(true);

    // Replace weaponA -> weaponA swap removed, weaponB keeps its concrete payload
    const replaced = replaceSpireWeapon(postCross, pair.weaponAId, 'mending-charm', 2);
    expect(replaced.weaponSwaps?.[pair.weaponAId]).toBeUndefined();
    expect(replaced.weaponSwaps?.[pair.weaponBId]).toEqual(pair.swapB);

    // Shop sell weaponA -> weaponA swap removed, weaponB keeps its concrete payload
    const inShop: SpireRun = {
      ...postCross,
      phase: 'shop',
      shop: {
        weapons: [],
        upgrades: [],
        healCost: 40,
        healAmount: 2,
        healed: false,
        forgeCost: 50,
        forged: false,
        rerollCost: 25,
        rerolls: 0,
      },
    };
    const sold = shopSellWeapon(inShop, pair.weaponAId);
    expect(sold.weaponSwaps?.[pair.weaponAId]).toBeUndefined();
    expect(sold.weaponSwaps?.[pair.weaponBId]).toEqual(pair.swapB);

    // Bridge forwards readonly AppliedWeaponSwap[] cleanly into Loadout & createRun
    const overrides = spireRunOverrides(postCross);
    expect(Array.isArray(overrides.weaponSwaps)).toBe(true);
    expect(overrides.weaponSwaps).toHaveLength(2);
    const loadout = spireEncounterLoadout(postCross, eliteEnc);
    expect(loadout.weaponSwaps).toHaveLength(2);
    const held = spireHeldWeapons(postCross);
    expect(held.find(w => w.id === pair.weaponAId)?.description).not.toBe('');
    const fightRun = createRun(
      spireEncounterToLevel(postCross, eliteEnc),
      spireRunToVirtualSave(postCross),
      { seed: 777, features: new Set(SPIRE_FIGHT_FEATURES), overrides }
    );
    expect(fightRun.weaponSwaps).toHaveLength(2);
  });

  // ── 4. SpireRewardScreen `'swap'` Stage & SpireSwapForgePanel ───────────

  it('renders SpireRewardScreen Swap Forge stage, handles Reroll & Forge with WeaponSwapCelebration', () => {
    const base = createSpireRun('Orange Tabby', 0, 5050);
    let run: SpireRun = {
      ...base,
      coins: 200,
      phase: 'reward',
      weapons: ['blast-powder', 'rally-horn', 'mending-charm'],
      weaponLevels: { 'blast-powder': 3, 'rally-horn': 2, 'mending-charm': 2 },
    };
    const offers = rollSpireSwapOffers(run, createRng(5051));
    run = {
      ...run,
      reward: {
        nodeKind: 'skirmish',
        foeName: 'Test Golem',
        coinsEarned: 60,
        parryBonusCoins: 0,
        dpm: 1200,
        biggestHit: 80,
        parries: 1,
        perfectParries: 0,
        weaponOptions: [],
        weaponClaimed: true,
        weaponRerolled: false,
        evolutionOptions: [],
        evolutionClaimed: true,
        swapOffers: offers,
        swapClaimed: false,
        swapRerolls: 0,
        freeSwapReroll: false,
        swapForgeUnlocked: true,
        isActBoss: false,
      },
    };

    const Harness: React.FC = () => {
      const [state, setState] = React.useState(run);
      return wrap(
        <SpireRewardScreen
          run={state}
          reward={state.reward!}
          lastFight={null}
          onClaimWeapon={() => {}}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSwap={idx => setState(prev => claimRewardSwap(prev, idx))}
          onRerollSwaps={() => setState(prev => rerollRewardSwaps(prev))}
          onSkipSwap={() => setState(prev => skipRewardSwap(prev))}
          onContinue={() => {}}
        />
      );
    };

    const screen = render(<Harness />);
    // Stage pill and Next CTA point to Swap Forge
    expect(screen.getByTestId('spire-reward-stage-pill-swap')).toBeTruthy();
    const nextBtn = screen.getByTestId('spire-reward-next-stage');
    expect(collectText(nextBtn)).toContain('Next: Swap Forge');

    fireEvent.press(nextBtn);
    expect(screen.getByTestId('spire-swap-forge')).toBeTruthy();
    expect(screen.getByTestId('spire-swap-offer-0')).toBeTruthy();
    expect(screen.getByTestId('spire-swap-offer-1')).toBeTruthy();
    expect(screen.getByTestId('spire-swap-offer-2')).toBeTruthy();

    // Reroll once (35¢ -> 55¢)
    expect(collectText(screen.getByTestId('spire-swap-reroll'))).toContain('35¢');
    fireEvent.press(screen.getByTestId('spire-swap-reroll'));
    expect(collectText(screen.getByTestId('spire-swap-reroll'))).toContain('55¢');

    // Forge offer 0 -> shows WeaponSwapCelebration
    fireEvent.press(screen.getByTestId('spire-swap-pick-0'));
    expect(screen.getByTestId('spire-swap-celebration')).toBeTruthy();
  });

  // ── 5. SpireEndScreen Trophy Blueprint Vault & Transactional Sync ───────

  it('shows discovery tip on 0-swap victory, saves concrete Trophy Blueprint transactionally, and respects version > 1 saves', () => {
    const base = createSpireRun('Orange Tabby', 0, 6060);
    const noSwapVictory: SpireRun = {
      ...base,
      phase: 'victory',
      floor: 9,
      weaponSwaps: {},
      stats: { ...base.stats, floorsCleared: 9, bossesWon: 1 },
    };

    // 0 swapped weapons -> discovery tip
    const tipScreen = render(
      wrap(
        <SpireEndScreen
          run={noSwapVictory}
          victory
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    expect(tipScreen.getByTestId('spire-blueprint-tip')).toBeTruthy();
    expect(tipScreen.queryByTestId('spire-blueprint-vault')).toBeNull();

    // Defeat with 0 bosses won -> neither vault nor tip
    const defeatScreen = render(
      wrap(
        <SpireEndScreen
          run={{ ...noSwapVictory, phase: 'defeat', stats: { ...noSwapVictory.stats, bossesWon: 0 } }}
          victory={false}
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    expect(defeatScreen.queryByTestId('spire-blueprint-vault')).toBeNull();
    expect(defeatScreen.queryByTestId('spire-blueprint-tip')).toBeNull();

    // Victory with Cross-Weapon Swapped weapon (rally-horn NOT in fresh Adventure armory yet!)
    const freshAdv = createNewSave();
    expect(freshAdv.armory).not.toContain('rally-horn');
    writeAdventureSave(freshAdv);

    const pair = listCrossWeaponSwapPairs(['blast-powder', 'rally-horn'])[0];
    const swappedVictory: SpireRun = {
      ...noSwapVictory,
      weapons: ['blast-powder', 'rally-horn'],
      weaponLevels: { 'blast-powder': 4, 'rally-horn': 3 },
      weaponSwaps: {
        [pair.weaponAId]: pair.swapA,
        [pair.weaponBId]: pair.swapB,
      },
    };

    const EndHarness: React.FC = () => {
      const [state, setState] = React.useState(swappedVictory);
      return wrap(
        <SpireEndScreen
          run={state}
          victory
          lastFight={null}
          onBlueprintSaved={bp => setState(prev => markSpireBlueprintSaved(prev, bp.id))}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      );
    };

    const endScreen = render(<EndHarness />);
    expect(endScreen.getByTestId('spire-blueprint-vault')).toBeTruthy();
    expect(endScreen.getByTestId('spire-blueprint-option-rally-horn')).toBeTruthy();
    // Notes that rally-horn isn't unlocked yet in Adventure
    expect(
      collectText(endScreen.getByTestId('spire-blueprint-locked-note-rally-horn'))
    ).toContain('Activates as soon as you unlock');
    // Shows teal swap pip on Final Arsenal chip
    expect(endScreen.getByTestId('spire-end-swapped-rally-horn')).toBeTruthy();

    // Save Blueprint for rally-horn (was cross_weapon -> flattened cleanly!)
    fireEvent.press(endScreen.getByTestId('spire-blueprint-save-rally-horn'));
    expect(endScreen.getByTestId('spire-blueprint-saved-seal')).toBeTruthy();
    expect(collectText(endScreen.getByTestId('spire-blueprint-saved-seal'))).toContain(
      'Saved to Adventure Armory ✓'
    );

    const savedAdv = loadAdventureSave();
    expect(savedAdv.summitBlueprints).toHaveLength(1);
    expect(savedAdv.summitBlueprints![0].weaponId).toBe('rally-horn');
    expect(savedAdv.summitBlueprints![0].swaps[0].source).toBe('blueprint');
    expect(savedAdv.summitBlueprints![0].swaps[0].payload.slot).not.toBe('cross_weapon');

    // Second climb saving another rally-horn Blueprint shows replace warning inline!
    const secondScreen = render(
      wrap(
        <SpireEndScreen
          run={{ ...swappedVictory, savedBlueprintId: null }}
          victory={false}
          // Endless defeat after beating Act 1 Boss still shows Blueprint Vault!
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    // Non-endless defeat won't show, endless defeat with bossesWon >= 1 WILL show
    expect(secondScreen.queryByTestId('spire-blueprint-vault')).toBeNull();

    const endlessDefeatScreen = render(
      wrap(
        <SpireEndScreen
          run={{ ...swappedVictory, phase: 'defeat', endless: true, savedBlueprintId: null }}
          victory={false}
          lastFight={null}
          onNewRun={() => {}}
          onExitToMenu={() => {}}
        />
      )
    );
    expect(
      collectText(endlessDefeatScreen.getByTestId('spire-blueprint-replace-note-rally-horn'))
    ).toContain('Replaces previous');

    // Direct helper sync preserves future `version > 1` Adventure save fields cleanly
    const bp = buildSummitBlueprintFromRun(swappedVictory, 'blast-powder', 99999)!;
    expect(bp).toBeTruthy();
    storage.set(
      'nshapes_adventure_v1',
      JSON.stringify({ ...createNewSave(), version: 2, futureField: 'keep-me' })
    );
    const synced = syncSpireBlueprintToAdventure(bp);
    expect(synced?.summitBlueprints?.some(b => b.weaponId === 'blast-powder')).toBe(true);
    const rawStored = JSON.parse(storage.getString('nshapes_adventure_v1')!);
    expect(rawStored.version).toBe(2);
    expect(rawStored.futureField).toBe('keep-me');
  });

  // ── 6. Belt Bar & Build Modal Teal Swap Pip + WeaponExplainer activeSwap ─

  it('shows teal swap pip and passes activeSwap into WeaponExplainer in SpireBeltBar and SpireBuildModal', () => {
    const parryDef = getWeaponSwapDef('swap:trigger:parry')!;
    const swappedRun: SpireRun = {
      ...createSpireRun('Orange Tabby', 0, 7070),
      weapons: ['blast-powder', 'mending-charm'],
      weaponLevels: { 'blast-powder': 3, 'mending-charm': 2 },
      weaponSwaps: {
        'blast-powder': appliedSwapFromDef(parryDef, 'blast-powder', undefined, 'summit_forge'),
      },
    };

    const belt = render(wrap(<SpireBeltBar run={swappedRun} testIDPrefix="test-belt" />));
    expect(belt.getByTestId('test-belt-swapped-blast-powder')).toBeTruthy();
    expect(belt.queryByTestId('test-belt-swapped-mending-charm')).toBeNull();
    fireEvent.press(belt.getByTestId('test-belt-weapon-blast-powder'));
    expect(belt.getByTestId('weapon-swap-diff')).toBeTruthy();

    const modal = render(
      wrap(<SpireBuildModal visible run={swappedRun} onClose={() => {}} />)
    );
    expect(modal.getByTestId('spire-build-swapped-blast-powder')).toBeTruthy();
    expect(modal.getByTestId('weapon-swap-diff')).toBeTruthy();

    // SpireShop also surfaces swapped badge on Armory Wares + swap pip on held belt + activeSwap on WeaponExplainer
    const shopState = {
      weapons: [{ weaponId: 'blast-powder', level: 4, price: 60, sold: false, isUpgradeOffer: true }],
      upgrades: [],
      healCost: 40,
      healAmount: 2,
      healed: false,
      forgeCost: 50,
      forged: false,
      rerollCost: 25,
      rerolls: 0,
    };
    const shopScreen = render(
      wrap(
        <SpireShop
          run={{ ...swappedRun, phase: 'shop', coins: 200, shop: shopState }}
          shop={shopState}
          onBuyWeapon={() => {}}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={() => {}}
          onReroll={() => {}}
          onSellWeapon={() => {}}
          onLeave={() => {}}
        />
      )
    );
    expect(shopScreen.getByTestId('spire-shop-belt-swapped-blast-powder')).toBeTruthy();
    fireEvent.press(shopScreen.getByTestId('spire-shop-offer-0'));
    expect(shopScreen.getByTestId('weapon-swap-diff')).toBeTruthy();
  });

  // ── 7. Save Hydration, Co-Op Fallback Safety & Bot Smoke Check ──────────

  it('hydrates and sanitizes weaponSwaps / swapOffers cleanly and keeps Co-Op reconnect fallback deadlock-free', () => {
    const parryDef = getWeaponSwapDef('swap:trigger:parry')!;
    const base = createSpireRun('Orange Tabby', 0, 8080);
    const withSwaps: SpireRun = {
      ...base,
      weapons: ['blast-powder'],
      weaponLevels: { 'blast-powder': 2 },
      weaponSwaps: {
        'blast-powder': appliedSwapFromDef(parryDef, 'blast-powder', undefined, 'summit_forge'),
        // Unheld weapon swap should be pruned on hydrate
        'mending-charm': appliedSwapFromDef(parryDef, 'mending-charm', undefined, 'summit_forge'),
      },
      savedBlueprintId: 'bp:blast-powder:8080:123',
    };

    const hydrated = hydrateSpireRun(JSON.parse(JSON.stringify(withSwaps)));
    expect(hydrated).toBeTruthy();
    expect(hydrated!.weaponSwaps?.['blast-powder']?.swapId).toBe(parryDef.id);
    expect(hydrated!.weaponSwaps?.['mending-charm']).toBeUndefined();
    expect(hydrated!.savedBlueprintId).toBe('bp:blast-powder:8080:123');

    // Legacy v1 run without swap fields still hydrates cleanly
    const legacyRaw = JSON.parse(JSON.stringify(base));
    delete legacyRaw.weaponSwaps;
    delete legacyRaw.savedBlueprintId;
    const legacyHydrated = hydrateSpireRun(legacyRaw);
    expect(legacyHydrated).toBeTruthy();
    expect(legacyHydrated!.weaponSwaps).toEqual({});

    // Co-Op fallback reward regeneration sets swapOffers: [], swapClaimed: true so Ready never deadlocks
    const entranceId = reachableNodeIds(base.map, null)[0];
    const localPlayer: CoopPlayerInfo = {
      playerId: 'p1',
      role: 'host',
      name: 'Host',
      fighter: 'Orange Tabby',
      ready: true,
      connected: true,
      lastSeenAt: Date.now(),
      hearts: 6,
      maxHearts: 6,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: false,
    };
    const now = Date.now();
    const snapshot: CoopRoomSnapshot = {
      code: 'ABCD',
      createdAt: now,
      updatedAt: now,
      seed: 8080,
      ascension: 0,
      themePacks: [],
      act: 1,
      floor: 1,
      phase: 'reward',
      currentNodeId: entranceId,
      players: [
        localPlayer,
        { ...localPlayer, playerId: 'p2', role: 'guest', name: 'Ally', fighter: 'Sly Fox' },
      ],
      mapVotes: {},
      phaseReady: {},
      fight: null,
      seq: 1,
    };
    const reconstructed = reconstructCoopRunFromSnapshot(snapshot, localPlayer);
    expect(reconstructed.phase).toBe('reward');
    expect(reconstructed.reward!.swapOffers).toEqual([]);
    expect(reconstructed.reward!.swapClaimed).toBe(true);
  });

  it('runs simulateSpireClimb smoke test cleanly with Swap Forge challenges active', () => {
    const sim = simulateSpireClimb({
      fighter: 'Orange Tabby',
      ascension: 0,
      seed: 9091,
      bot: BOTS.expert,
      playEndless: false,
    });
    expect(sim.battles.length).toBeGreaterThan(0);
    expect(sim.finalFloor).toBeGreaterThan(0);
    // Verify swap map values (if any forged) only belong to held weapons
    for (const [wid, swap] of Object.entries(sim.run.weaponSwaps ?? {})) {
      expect(sim.run.weapons).toContain(wid);
      expect(swap.weaponId).toBe(wid);
    }
  });
});
