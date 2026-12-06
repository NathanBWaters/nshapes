/**
 * Tests for `weaponLevelDiff` + pre-upgrade stat previews + post-upgrade celebration
 * across `WeaponExplainer`, `SpireShop`, `SpireRewardScreen`, and `SpireCampfire`.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  ALL_ARMORY_WEAPON_IDS,
  armoryBaseWeapon,
  getArmoryWeapon,
} from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createMaxedSave } from '@/adventure/progress';
import {
  MAX_WEAPON_LEVEL,
  weaponStatLines,
} from '@/adventure/data/weaponStats';
import {
  formatStatDelta,
  weaponLevelDiff,
} from '@/adventure/ui/weaponUpgradeDiff';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { reachableNodeIds } from '@/spire/engine/mapGen';
import {
  completeSpireBattle,
  createSpireRun,
  selectSpireNode,
  shopBuyWeapon,
  shopForgeWeapon,
} from '@/spire/engine/runState';
import SpireShop from '@/spire/components/SpireShop';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireCampfire from '@/spire/components/SpireCampfire';
import type { SpireCampfireState, SpireRun, SpireShopState } from '@/spire/types';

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

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({
      testID,
      character,
    }: {
      testID?: string;
      character: string | { name: string };
    }) =>
      ReactActual.createElement(
        RNText,
        { testID },
        typeof character === 'string' ? character : character.name
      ),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { name: string } }) =>
      ReactActual.createElement(RNText, { testID }, weapon.name),
  };
});

jest.mock('@/audio', () => ({
  sfx: Object.assign(jest.fn(), { play: jest.fn(), tap: jest.fn(), tick: jest.fn() }),
  band: { cue: jest.fn(), fire: jest.fn(), finale: jest.fn(), slowMoDefeat: jest.fn(), audition: jest.fn() },
  music: { play: jest.fn(), stop: jest.fn(), setMood: jest.fn() },
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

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
    if (anyNode.children !== undefined) collectText(anyNode.children, out);
    else if (anyNode.props?.children !== undefined) collectText(anyNode.props.children, out);
  }
  return out.join(' ').replace(/\s+/g, ' ');
};

describe('weaponLevelDiff & formatStatDelta', () => {
  it('computes exact stat deltas for continuous weapons across single and multi-level jumps', () => {
    const bp = armoryBaseWeapon('blast-powder')!;
    const d12 = weaponLevelDiff(bp, 1, 2);
    expect(d12.fromLevel).toBe(1);
    expect(d12.toLevel).toBe(2);
    expect(d12.changes.length).toBeGreaterThanOrEqual(2);

    const blast = d12.changes.find(c => c.key === 'explosionChance')!;
    expect(blast.from).toBe(20);
    expect(blast.to).toBe(25);
    expect(blast.delta).toBe(5);
    expect(blast.maxValue).toBe(35);
    expect(blast.fromText).toBe('20%');
    expect(blast.toText).toBe('25%');
    expect(blast.deltaText).toBe('+5%');

    const dmg = d12.changes.find(c => c.key === 'explosionDamage')!;
    expect(dmg.fromText).toBe('+2');
    expect(dmg.toText).toBe('+3');
    expect(dmg.deltaText).toBe('+1 dmg');

    const d13 = weaponLevelDiff(bp, 1, 3);
    const lv3Chance = weaponStatLines(bp, { level: 3, tuning: {} }).find(s => s.key === 'explosionChance')!.value;
    expect(d13.changes.find(c => c.key === 'explosionChance')?.to).toBe(lv3Chance);
    expect(d13.changes.find(c => c.key === 'explosionChance')?.delta).toBe(lv3Chance - 20);
    expect(d13.changes.find(c => c.key === 'explosionDamage')?.deltaText).toBe('+2 dmg');
  });

  it('computes accurate deltas for rule weapons (e.g., prismatic-ray / echo-stone)', () => {
    const ray = armoryBaseWeapon('prismatic-ray')!;
    const diff = weaponLevelDiff(ray, 1, 2);
    expect(diff.changes.length).toBeGreaterThan(0);
    expect(diff.changes.some(c => c.delta > 0)).toBe(true);
  });

  it('handles whole-unit stepping-stone levels with exact nextBreakpoint info', () => {
    const lv = armoryBaseWeapon('life-vessel')!;
    const lv12 = weaponLevelDiff(lv, 1, 2);
    expect(lv12.changes).toEqual([]);
    expect(lv12.nextBreakpoint?.level).toBe(3);
    expect(lv12.nextBreakpoint?.changes.some(c => c.key === 'maxHealth' && c.from === 1 && c.to === 2)).toBe(true);

    const ft = armoryBaseWeapon('fortune-token')!;
    const ft12 = weaponLevelDiff(ft, 1, 2);
    expect(ft12.changes).toEqual([]);
    expect(ft12.nextBreakpoint?.level).toBe(3);

    const mc = armoryBaseWeapon('mending-charm')!;
    const mc23 = weaponLevelDiff(mc, 2, 3);
    expect(mc23.changes).toEqual([]);
    expect(mc23.nextBreakpoint?.level).toBe(4);
  });

  it('produces valid diffs (changes or nextBreakpoint) for every Armory weapon 1→5', () => {
    expect(ALL_ARMORY_WEAPON_IDS.length).toBeGreaterThanOrEqual(60);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const w = armoryBaseWeapon(id)!;
      for (let lv = 1; lv < MAX_WEAPON_LEVEL; lv++) {
        const diff = weaponLevelDiff(w, lv, lv + 1);
        expect(diff.stats.length).toBeGreaterThan(0);
        if (diff.changes.length === 0) {
          expect(diff.nextBreakpoint).toBeDefined();
          expect(diff.nextBreakpoint!.level).toBeGreaterThan(lv + 1);
        }
      }
    }
    expect(formatStatDelta('×', 0.25)).toBe('+×0.25');
    expect(formatStatDelta('s', 2)).toBe('+2s');
    expect(formatStatDelta('count', 1)).toBe('+1');
  });
});

describe('WeaponExplainer upgradeToLevel preview', () => {
  it('displays compact upgrade reward strip and Numbers delta indicators when upgradeToLevel is set', () => {
    const w = getArmoryWeapon('blast-powder', { 'blast-powder': { level: 1, tuning: {} } })!;
    const view = render(
      wrap(
        <WeaponExplainer
          weapon={w}
          build={{ level: 1, tuning: {} }}
          upgradeToLevel={2}
          defaultOpen
          evolutionMode="none"
        />
      )
    );
    const preview = view.getByTestId('weapon-explainer-upgrade-blast-powder');
    const txt = collectText(preview);
    expect(txt).toContain('UPGRADE REWARDS');
    expect(txt).toContain('Blast chance');
    expect(txt).toContain('20% → 25%');
    expect(txt).toContain('+5%');
    expect(collectText(view.toJSON())).toContain('→ 25%');
  });
});

describe('SpireShop pre-upgrade preview & post-upgrade celebration', () => {
  const makeShopSetup = () => {
    const baseRun = createSpireRun('Orange Tabby', 0, 77);
    const run = {
      ...baseRun,
      phase: 'shop' as const,
      coins: 400,
      weapons: ['blast-powder', 'life-vessel'],
      weaponLevels: { 'blast-powder': 1, 'life-vessel': 1 },
    };
    const shop: SpireShopState = {
      weapons: [
        { weaponId: 'blast-powder', level: 1, price: 45, sold: false },
        { weaponId: 'echo-stone', level: 1, price: 50, sold: false },
        { weaponId: 'prismatic-ray', level: 1, price: 55, sold: false },
      ],
      upgrades: [],
      healCost: 25,
      healAmount: 2,
      healed: false,
      forgeCost: 60,
      forged: false,
      rerollCost: 15,
      rerolls: 0,
    };
    return { run, shop };
  };

  it('shows exact Armory Wares upgrade rewards BEFORE buying, and shows animated celebration AFTER buying', () => {
    const init = makeShopSetup();

    const ShopHarness = () => {
      const [run, setRun] = React.useState<SpireRun>({ ...init.run, shop: init.shop });
      return (
        <SpireShop
          run={run}
          shop={run.shop!}
          onBuyWeapon={idx => setRun(prev => shopBuyWeapon(prev, idx))}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={wId => setRun(prev => shopForgeWeapon(prev, wId))}
          onReroll={() => {}}
          onLeave={() => {}}
        />
      );
    };

    const view = render(wrap(<ShopHarness />));

    // Before clicking upgrade: duplicate weapon offer 0 shows exact stat preview strip
    const preview = view.getByTestId('spire-shop-upgrade-preview-0');
    const previewText = collectText(preview);
    expect(previewText).toContain('UPGRADE REWARDS');
    expect(previewText).toContain('Lv 1 → Lv 2');
    expect(previewText).toContain('Blast chance');
    expect(previewText).toContain('20% → 25%');
    expect(previewText).toContain('+5%');

    // No celebration card yet
    expect(view.queryByTestId('spire-shop-upgrade-celebration')).toBeNull();

    // Tapping the ware opens the on-tap WeaponExplainer detail sheet with upgrade preview
    fireEvent.press(view.getByTestId('spire-shop-offer-0'));
    expect(view.getByTestId('weapon-explainer-upgrade-blast-powder')).toBeTruthy();
    fireEvent.press(view.getByTestId('spire-shop-inspect-close'));

    // Buy the duplicate weapon upgrade
    fireEvent.press(view.getByTestId('spire-shop-weapon-0'));
    expect(collectText(view.getByTestId('spire-shop-weapon-0'))).toContain('SOLD');

    const celeb = view.getByTestId('spire-shop-upgrade-celebration');
    const celebText = collectText(celeb);
    expect(celebText).toContain('ARMORY UPGRADE!');
    expect(celebText).toContain('Blast Powder');
    expect(celebText).toContain('Level 1 → Level 2');
    expect(celebText).toContain('Blast chance');
    expect(celebText).toContain('20%');
    expect(celebText).toContain('25%');
    expect(celebText).toContain('+5%');
    expect(celebText).toContain('Extra blast damage (+2 base)');
    expect(celebText).toContain('+1 dmg');

    // Dismissing hides the celebration card
    fireEvent.press(view.getByTestId('spire-shop-upgrade-celebration-dismiss'));
    expect(view.queryByTestId('spire-shop-upgrade-celebration')).toBeNull();
  });

  it('shows per-weapon stat previews inside the Shop Forge drawer and celebration after forging', () => {
    const init = makeShopSetup();

    const ForgeHarness = () => {
      const [run, setRun] = React.useState<SpireRun>({ ...init.run, shop: init.shop });
      return (
        <SpireShop
          run={run}
          shop={run.shop!}
          onBuyWeapon={() => {}}
          onBuyUpgrade={() => {}}
          onBuyHeal={() => {}}
          onForgeWeapon={wId => setRun(prev => shopForgeWeapon(prev, wId))}
          onReroll={() => {}}
          onLeave={() => {}}
        />
      );
    };

    const view = render(wrap(<ForgeHarness />));

    fireEvent.press(view.getByTestId('spire-shop-forge-toggle'));

    // Continuous weapon shows concrete stat deltas before forging
    const bpPreview = collectText(view.getByTestId('spire-shop-forge-preview-blast-powder'));
    expect(bpPreview).toContain('20% → 25%');
    expect(bpPreview).toContain('+5%');

    // Stepping-stone weapon honestly tells player Lv 1→2 unlocks next boost at Lv 3
    const lvPreview = collectText(view.getByTestId('spire-shop-forge-preview-life-vessel'));
    expect(lvPreview).toContain('STEPPING STONE');
    expect(lvPreview).toContain('Lv 3');

    // Forge Blast Powder
    fireEvent.press(view.getByTestId('spire-shop-forge-blast-powder'));
    expect(collectText(view.getByTestId('spire-shop-forge-toggle'))).toContain('DONE');

    const celeb = view.getByTestId('spire-shop-upgrade-celebration');
    const celebText = collectText(celeb);
    expect(celebText).toContain('FORGE COMPLETE!');
    expect(celebText).toContain('Blast Powder');
    expect(celebText).toContain('Level 1 → Level 2');
    expect(celebText).toContain('+5%');
  });
});

describe('SpireRewardScreen & SpireCampfire upgrade delta previews and celebrations', () => {
  it('shows upgrade delta preview on duplicate reward draft and celebration after claiming', () => {
    const save = createMaxedSave();
    const baseFightRun = createRun(getLevel('1-3'), save, { seed: 42 });
    const wonFightRun = {
      ...baseFightRun,
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      timeLeft: 40,
      elapsedMs: 50_000,
      totalDamage: 300,
      biggestHit: 80,
      matches: 10,
      mistakes: 0,
    };

    const base = createSpireRun('Orange Tabby', 0, 99);
    const nodeId = reachableNodeIds(base.map, null)[0];
    const entered = selectSpireNode(base, nodeId);
    const completed = completeSpireBattle(entered, wonFightRun);
    const firstWeaponId = completed.weapons[0];
    const rewardRun = {
      ...completed,
      weaponLevels: { ...completed.weaponLevels, [firstWeaponId]: 1 },
    };
    const reward = {
      ...completed.reward!,
      weaponOptions: [
        { weaponId: firstWeaponId, level: 2 },
        { weaponId: 'echo-stone', level: 1 },
        { weaponId: 'time-drop', level: 1 },
      ],
    };

    const RewardHarness = () => {
      const [claimed, setClaimed] = React.useState(false);
      return (
        <SpireRewardScreen
          run={rewardRun}
          reward={{ ...reward, weaponClaimed: claimed }}
          lastFight={null}
          onClaimWeapon={() => setClaimed(true)}
          onRerollWeapons={() => {}}
          onSkipWeapon={() => {}}
          onClaimSkill={() => {}}
          onSkipSkill={() => {}}
          onContinue={() => {}}
        />
      );
    };

    const view = render(wrap(<RewardHarness />));
    fireEvent.press(view.getByTestId('spire-reward-stage-pill-weapon'));

    expect(view.getByTestId('spire-draft-upgrade-preview-0')).toBeTruthy();

    fireEvent.press(view.getByTestId('spire-draft-pick-0'));
    fireEvent.press(view.getByTestId('spire-reward-stage-pill-weapon'));

    expect(view.getByTestId('spire-weapon-claimed-banner')).toBeTruthy();
    const celeb = view.getByTestId('spire-reward-upgrade-celebration');
    const celebText = collectText(celeb);
    expect(celebText).toContain('WEAPON UPGRADED!');
    expect(celebText).toContain('Level 1 → Level 2');
  });

  it('shows forge stat preview in Campfire Forge and celebration after forging', () => {
    const base = createSpireRun('Orange Tabby', 0, 123);
    const run = {
      ...base,
      weapons: ['blast-powder'],
      weaponLevels: { 'blast-powder': 1 },
    };

    const CampfireHarness = () => {
      const [cf, setCf] = React.useState<SpireCampfireState>({
        healAmount: 2,
        skillOptions: [],
        resolved: false,
      });
      return (
        <SpireCampfire
          run={run}
          campfire={cf}
          onRest={() => {}}
          onForge={wId =>
            setCf(prev => ({
              ...prev,
              resolved: true,
              outcomeText: `${wId} forged to Level 2!`,
            }))
          }
          onMeditate={() => {}}
          onLeave={() => {}}
        />
      );
    };

    const view = render(wrap(<CampfireHarness />));
    fireEvent.press(view.getByTestId('spire-campfire-forge-open'));

    const preview = collectText(view.getByTestId('spire-campfire-forge-preview-blast-powder'));
    expect(preview).toContain('20% → 25%');
    expect(preview).toContain('+5%');

    fireEvent.press(view.getByTestId('spire-campfire-forge-blast-powder'));

    const celeb = view.getByTestId('spire-campfire-upgrade-celebration');
    const celebText = collectText(celeb);
    expect(celebText).toContain('CAMPFIRE FORGE!');
    expect(celebText).toContain('Blast Powder');
    expect(celebText).toContain('Level 1 → Level 2');
    expect(celebText).toContain('+5%');
  });
});
