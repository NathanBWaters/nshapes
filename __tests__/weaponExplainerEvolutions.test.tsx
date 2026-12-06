/**
 * Comprehensive UI tests for `WeaponExplainer.tsx` — the SOLE weapon description
 * card across NShapes (Camp Armory, LevelPreview, In-Fight Inspect, FightReplay,
 * BattleHistory, BattleDamageStory, and Starfall Summit).
 *
 * Covers:
 * - 1-of-3 Per-Weapon Timed Evolution radio selection (`evolutionMode="select"`)
 * - 1-tap `onSelectEvolution` + audio motif audition (`band.auditionEvolution`)
 * - Locked evolution Bounty deep-link (`onJumpToBounty`)
 * - 1–3 Synergy Graph tag chips + teal belt-match glow (`beltSynergyIds`)
 * - Workshop Evolution Lab `+2s/tier` duration reflection
 * - Read-only in-fight live tracker (`evolutionMode="live"` across charging / almost / active / cooldown)
 * - Zero legacy Power / Catalyst / pair-recipe strings across all modes
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { bountyForEvolution } from '@/adventure/data/bounties';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { weaponSynergyAttrs } from '@/adventure/data/synergy';
import { createNewSave } from '@/adventure/progress';
import { buildEvolutionLiveState } from '@/adventure/ui/evolutionViewModel';
import type { WeaponEvolutionRuntime } from '@/adventure/types';
import { COLORS } from '@/utils/colors';

const mockSfx = jest.fn();
const mockAudition = jest.fn();
const mockAuditionEvolution = jest.fn();

jest.mock('@/audio', () => ({
  sfx: (...args: unknown[]) => mockSfx(...args),
  band: {
    inFight: false,
    audition: (...args: unknown[]) => mockAudition(...args),
    auditionEvolution: (...args: unknown[]) => mockAuditionEvolution(...args),
  },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { id: string; name: string } }) =>
      ReactActual.createElement(View, { testID: `weapon-avatar-${weapon.id}`, accessibilityLabel: weapon.name }),
  };
});

jest.mock('@/adventure/components/WeaponDemoClip', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return function MockWeaponDemoClip({ weaponId }: { weaponId: string }) {
    return ReactActual.createElement(View, { testID: `mock-demo-${weaponId}` });
  };
});

function collectAllText(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    const s = String(node).trim();
    if (s) out.push(s);
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) collectAllText(c, out);
    return out;
  }
  if (typeof node === 'object') {
    const obj = node as { children?: unknown[] };
    if (obj.children) collectAllText(obj.children, out);
  }
  return out;
}

describe('WeaponExplainer — 1-of-3 Evolutions, Synergy Tags & Live Tracker', () => {
  beforeEach(() => {
    mockSfx.mockClear();
    mockAudition.mockClear();
    mockAuditionEvolution.mockClear();
  });

  it('shows spoiler-free lock + BountyCard / Achievement requirements for locked evolutions and radio equip for unlocked ones', () => {
    const weapon = getArmoryWeapon('flint-spark')!;
    const [evoA, evoB, evoC] = evolutionsForWeapon('flint-spark');
    expect(evoA).toBeDefined();
    expect(evoB).toBeDefined();
    expect(evoC).toBeDefined();
    const bountyA = bountyForEvolution(evoA.id)!;
    const bountyC = bountyForEvolution(evoC.id)!;
    expect(bountyA).toBeDefined();
    expect(bountyC).toBeDefined();

    const onSelectEvolution = jest.fn();
    const onJumpToBounty = jest.fn();
    const saveWithProgress = {
      ...createNewSave(),
      armory: ['flint-spark', 'blast-powder'],
      charms: ['flint-spark'],
      bountiesUnlocked: true,
      bountyProgress: { [bountyA.id]: 1 },
    };

    // 0 unlocked evolutions (select mode): shows EVOLUTIONS (0/3) with lock icon + reused BountyCard, NEVER spoiling what evos do
    const zeroView = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        defaultOpen
        unlockedEvolutionIds={[]}
        saveContext={saveWithProgress}
        onSelectEvolution={onSelectEvolution}
        onJumpToBounty={onJumpToBounty}
      />
    );
    expect(zeroView.getByTestId('weapon-explainer-evo-selector-flint-spark')).toBeTruthy();
    expect(zeroView.getByText('EVOLUTIONS (0/3)')).toBeTruthy();
    expect(zeroView.getByTestId(`evo-lock-icon-${evoA.id}`)).toBeTruthy();
    expect(zeroView.getByTestId(`evo-locked-${evoA.id}`)).toBeTruthy();
    expect(zeroView.getByTestId(`evo-bounty-card-${evoA.id}`)).toBeTruthy();
    expect(zeroView.getByText(bountyA.name)).toBeTruthy();
    expect(zeroView.getByText(bountyA.description)).toBeTruthy();
    const zeroText = collectAllText(zeroView.toJSON()).join(' ');
    expect(zeroText).not.toContain(evoA.name);
    expect(zeroText).not.toContain(evoA.tagline);
    expect(zeroText).not.toContain(evoC.name);
    expect(zeroText).not.toContain(evoC.tagline);
    fireEvent.press(zeroView.getByTestId(`evo-bounty-jump-${evoA.id}`));
    expect(onJumpToBounty).toHaveBeenCalledWith(bountyA.id);
    zeroView.unmount();

    // 0 unlocked evolutions on Blast Powder: slot 0 shows Achievement milestone (1-10 ★), slots 1-2 show BountyCards, zero spoilers
    const blastWeapon = getArmoryWeapon('blast-powder')!;
    const [bpStarter, bpNapalm] = evolutionsForWeapon('blast-powder');
    const bpView = render(
      <WeaponExplainer
        weapon={blastWeapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        unlockedEvolutionIds={[]}
        saveContext={saveWithProgress}
        onSelectEvolution={onSelectEvolution}
      />
    );
    expect(bpView.getByTestId(`evo-achievement-${bpStarter.id}`)).toBeTruthy();
    expect(bpView.getByText(/1-10 Shell Shock/)).toBeTruthy();
    expect(bpView.getByTestId(`evo-bounty-card-${bpNapalm.id}`)).toBeTruthy();
    const bpText = collectAllText(bpView.toJSON()).join(' ');
    expect(bpText).not.toContain(bpStarter.name);
    expect(bpText).not.toContain(bpStarter.tagline);
    expect(bpText).not.toContain(bpNapalm.name);
    expect(bpText).not.toContain(bpNapalm.tagline);
    bpView.unmount();

    // 0 unlocked in preview mode: shows locked summary bar when collapsed & locked requirement cards when expanded
    const zeroPreview = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="preview"
        defaultOpen
        unlockedEvolutionIds={[]}
      />
    );
    expect(zeroPreview.getByTestId('weapon-explainer-evo-summary-flint-spark')).toBeTruthy();
    expect(zeroPreview.getByTestId('weapon-explainer-evo-preview-flint-spark')).toBeTruthy();
    expect(zeroPreview.getByTestId(`evo-bounty-card-${evoA.id}`)).toBeTruthy();
    zeroPreview.unmount();

    // 1 unlocked evolution collapsed: shows equipped summary bar + 1/3 progress indicator (no Switch until 2+ unlocked)
    const oneCollapsed = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        equippedEvolutionId={evoA.id}
        unlockedEvolutionIds={[evoA.id]}
        onSelectEvolution={onSelectEvolution}
      />
    );
    expect(oneCollapsed.getByTestId('weapon-explainer-evo-summary-flint-spark')).toBeTruthy();
    expect(oneCollapsed.queryByText(/Switch/i)).toBeNull();
    expect(oneCollapsed.getByText('1/3')).toBeTruthy();
    oneCollapsed.unmount();

    // 2 unlocked evolutions: shows EVOLUTIONS (2/3) — unlocked A & B selectable, locked C shows padlock + BountyCard + jump without spoiling C
    onJumpToBounty.mockClear();
    const view = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        equippedEvolutionId={evoA.id}
        unlockedEvolutionIds={[evoA.id, evoB.id]}
        saveContext={saveWithProgress}
        onSelectEvolution={onSelectEvolution}
        onJumpToBounty={onJumpToBounty}
      />
    );

    expect(view.getByTestId('weapon-explainer-evo-selector-flint-spark')).toBeTruthy();
    expect(view.getByText('EVOLUTIONS (2/3)')).toBeTruthy();

    // Evo A is equipped (ACTIVE + checked), Evo B is unlocked (EQUIP), Evo C is locked with BountyCard + jump
    expect(view.getByTestId(`evo-active-${evoA.id}`)).toBeTruthy();
    expect(view.getByTestId(`evo-option-${evoA.id}`).props.accessibilityState?.checked).toBe(true);
    expect(view.getByTestId(`evo-option-${evoB.id}`).props.accessibilityState?.checked).toBe(false);
    expect(view.queryByTestId(`evo-active-${evoB.id}`)).toBeNull();
    expect(view.getByTestId(`evo-option-${evoC.id}`)).toBeTruthy();
    expect(view.getByTestId(`evo-locked-${evoC.id}`)).toBeTruthy();
    expect(view.getByTestId(`evo-bounty-card-${evoC.id}`)).toBeTruthy();
    expect(view.getByText(bountyC.description)).toBeTruthy();

    fireEvent.press(view.getByTestId(`evo-bounty-jump-${evoC.id}`));
    expect(onJumpToBounty).toHaveBeenCalledWith(bountyC.id);

    // 1-tap equip on Evo B triggers callback + motif audition
    fireEvent.press(view.getByTestId(`evo-option-${evoB.id}`));
    expect(onSelectEvolution).toHaveBeenCalledTimes(1);
    expect(onSelectEvolution).toHaveBeenCalledWith('flint-spark', evoB.id);
    expect(mockAuditionEvolution).toHaveBeenCalledWith(evoB.id);

    // Locked Evo C's name & effect tagline are never leaked; zero legacy Power / Catalyst copy
    const copy = collectAllText(view.toJSON()).join(' ');
    expect(copy).not.toContain(evoC.name);
    expect(copy).not.toContain(evoC.tagline);
    expect(copy).not.toMatch(/\bCatalyst\b/i);
    expect(copy).not.toMatch(/Power scaling|Weapon Power/i);
    view.unmount();

    // Starfall Summit (`allEvolutionsUnlocked={true}`) shows all 3 unlocked evolutions seamlessly
    const summitView = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        allEvolutionsUnlocked
        equippedEvolutionId={evoA.id}
        onSelectEvolution={onSelectEvolution}
      />
    );
    expect(summitView.getByText('EVOLUTIONS (3)')).toBeTruthy();
    expect(summitView.getByTestId(`evo-option-${evoA.id}`)).toBeTruthy();
    expect(summitView.getByTestId(`evo-option-${evoB.id}`)).toBeTruthy();
    expect(summitView.getByTestId(`evo-option-${evoC.id}`)).toBeTruthy();
    expect(summitView.queryByTestId(`evo-locked-${evoC.id}`)).toBeNull();
    summitView.unmount();
  });

  it('highlights the base weapon box, matching Synergy chips, and matching unlocked evolutions when a filter is active', () => {
    const weapon = getArmoryWeapon('blast-powder')!;
    const [evoCluster, evoNapalm, evoThird] = evolutionsForWeapon('blast-powder');
    const baseAttrs = weaponSynergyAttrs('blast-powder');
    const baseMatchedAttr = baseAttrs[0];

    // 1. Base weapon matches filter: highlights base weapon box + FILTER MATCH pill + matching base Synergy chip
    const baseView = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        unlockedEvolutionIds={[evoCluster.id]}
        equippedEvolutionId={evoCluster.id}
        highlightBaseMatch
        activeFilterAttrs={new Set([baseMatchedAttr])}
      />
    );
    expect(baseView.getByTestId('weapon-explainer-base-match-blast-powder')).toBeTruthy();
    expect(baseView.getByTestId('weapon-base-filter-match-blast-powder')).toBeTruthy();
    const baseChip = baseView.getByTestId(`weapon-synergy-chip-blast-powder-${baseMatchedAttr}`);
    expect(StyleSheet.flatten(baseChip.props.style).borderColor).toBe(COLORS.tealSurface);
    expect(baseChip.props.accessibilityLabel).toMatch(/matches filter/);
    baseView.unmount();

    // 2. Unlocked evolution matches filter (e.g. Marks on blast-powder:cluster-charge):
    //    base box is NOT highlighted; unlocked Cluster Charge card + its Marks chip highlight; locked evos stay hidden
    const evoView = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        unlockedEvolutionIds={[evoCluster.id]}
        equippedEvolutionId={evoCluster.id}
        highlightBaseMatch={false}
        highlightedEvolutionIds={new Set([evoCluster.id, evoNapalm.id, evoThird.id])}
        activeFilterAttrs={new Set(['marks'])}
      />
    );
    expect(evoView.queryByTestId('weapon-explainer-base-match-blast-powder')).toBeNull();
    expect(evoView.getByTestId(`evo-filter-match-${evoCluster.id}`)).toBeTruthy();
    const evoMarksChip = evoView.getByTestId(`evo-synergy-chip-${evoCluster.id}-marks`);
    expect(StyleSheet.flatten(evoMarksChip.props.style).borderColor).toBe(COLORS.tealSurface);
    expect(evoMarksChip.props.accessibilityLabel).toMatch(/matches filter/);
    // Locked Napalm & 3rd evo render as spoiler-free locked requirement cards without filter-match highlights or synergy chips
    expect(evoView.getByTestId(`evo-locked-${evoNapalm.id}`)).toBeTruthy();
    expect(evoView.queryByTestId(`evo-filter-match-${evoNapalm.id}`)).toBeNull();
    expect(evoView.getByTestId(`evo-locked-${evoThird.id}`)).toBeTruthy();
    expect(evoView.queryByTestId(`evo-filter-match-${evoThird.id}`)).toBeNull();
    evoView.unmount();

    // 3. Collapsed summary bar also highlights when an unlocked evolution matches
    const closedView = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        unlockedEvolutionIds={[evoCluster.id, evoNapalm.id]}
        equippedEvolutionId={evoCluster.id}
        highlightedEvolutionIds={new Set([evoNapalm.id])}
        activeFilterAttrs={new Set(['burn'])}
      />
    );
    expect(closedView.getByTestId('weapon-evo-summary-filter-match-blast-powder')).toBeTruthy();
    expect(closedView.getByText('Switch (2)')).toBeTruthy();
    closedView.unmount();
  });

  it('highlights matching Synergy Graph chips in teal when linked to belt and shows Permanent/One-Shot pills with zero stale countdown durations', () => {
    const weapon = getArmoryWeapon('flint-spark')!;
    const attrs = weaponSynergyAttrs('flint-spark');
    expect(attrs.length).toBeGreaterThanOrEqual(1);
    const matchedAttr = attrs[0];
    const [evoA] = evolutionsForWeapon('flint-spark');

    const view = render(
      <WeaponExplainer
        weapon={weapon}
        defaultOpen
        evolutionMode="select"
        allEvolutionsUnlocked
        equippedEvolutionId={evoA.id}
        beltSynergyIds={new Set([matchedAttr])}
        evolutionLabTier={3}
        onSelectEvolution={() => {}}
      />
    );

    const matchedChip = view.getByTestId(`weapon-synergy-chip-flint-spark-${matchedAttr}`);
    expect(StyleSheet.flatten(matchedChip.props.style).borderColor).toBe(COLORS.logicTeal);
    expect(matchedChip.props.accessibilityLabel).toMatch(/matches your belt/);

    for (const otherAttr of attrs.slice(1)) {
      const otherChip = view.getByTestId(`weapon-synergy-chip-flint-spark-${otherAttr}`);
      expect(otherChip.props.accessibilityLabel).not.toMatch(/matches your belt/);
    }

    // Pruned passive SYNERGY SCALING filler section is omitted when weapon has zero passive hooks
    expect(view.queryByTestId('weapon-explainer-scaling-flint-spark')).toBeNull();
    expect(view.queryByText('SYNERGY SCALING')).toBeNull();

    // Permanent evolutions show a clean "Permanent" pill even with Evolution Lab Tier 3 — NEVER fake 26s/28s timers!
    expect(view.getByTestId(`evo-permanent-${evoA.id}`)).toBeTruthy();
    expect(view.getAllByText('Permanent').length).toBeGreaterThanOrEqual(1);
    const staleLabSec = Math.round((evoA.durationMs + 6000) / 1000);
    expect(view.queryByText(`${staleLabSec}s`)).toBeNull();
    view.unmount();

    // One-Shot evolutions (e.g. Rally Horn: Counter Fanfare) show "One-Shot" cleanly
    const rally = getArmoryWeapon('rally-horn')!;
    const rallyEvos = evolutionsForWeapon('rally-horn');
    const oneShotEvo = rallyEvos.find(e => e.oneShot)!;
    expect(oneShotEvo).toBeDefined();
    const oneShotView = render(
      <WeaponExplainer
        weapon={rally}
        evolutionMode="select"
        showEvolutionsWhenClosed
        allEvolutionsUnlocked
        equippedEvolutionId={oneShotEvo.id}
        evolutionLabTier={3}
      />
    );
    expect(oneShotView.getByTestId(`evo-oneshot-${oneShotEvo.id}`)).toBeTruthy();
    expect(oneShotView.getByText('One-Shot')).toBeTruthy();
    oneShotView.unmount();
  });

  it('omits auto-trigger note on always-on passive weapons and formats in-fight growth in Mom-clear English', () => {
    // Field Stone is an always-on passive weapon: never show "Triggers automatically when you match"
    const fieldStone = getArmoryWeapon('field-stone')!;
    const passiveView = render(<WeaponExplainer weapon={fieldStone} evolutionMode="none" />);
    expect(passiveView.queryByTestId('weapon-explainer-auto-field-stone')).toBeNull();
    expect(passiveView.queryByText(/Triggers automatically when you match/i)).toBeNull();
    passiveView.unmount();

    // Blast Powder is a triggered weapon: keeps the helpful auto-trigger note
    const blast = getArmoryWeapon('blast-powder')!;
    const activeView = render(<WeaponExplainer weapon={blast} evolutionMode="none" />);
    expect(activeView.getByTestId('weapon-explainer-auto-blast-powder')).toBeTruthy();
    activeView.unmount();

    // In-fight growth active summary uses plain Mom-English (no "mult", no "gentler after 3", no "stacks")
    const thorn = getArmoryWeapon('thorn-bush', { 'thorn-bush': { level: 3, tuning: {} } })!;
    const growthView = render(
      <WeaponExplainer
        weapon={thorn}
        build={{ level: 3, tuning: {} }}
        growth={{ 'thorn-bush#0': { stacks: 5, progress: 0 } }}
        growthScopeLabel="End of fight"
        evolutionMode="none"
      />
    );
    const summary = String(growthView.getByTestId('weapon-explainer-growth-active-thorn-bush').props.children);
    expect(summary).toContain('Matches hit 1.64× harder');
    expect(summary).not.toMatch(/\bmult\b|gentler after|\bstacks?\b/i);
    growthView.unmount();
  });

  it('renders read-only live evolution progress, almost-ready, permanent Tier + Overcharge, and cooldown states in evolutionMode="live"', () => {
    const weapon = getArmoryWeapon('flint-spark')!;
    const [evoA] = evolutionsForWeapon('flint-spark');
    const makeEvoState = (overrides: Partial<WeaponEvolutionRuntime>): WeaponEvolutionRuntime => ({
      weaponId: 'flint-spark',
      evoId: evoA.id,
      phase: 'charging',
      progress: 1,
      target: 3,
      almostReady: false,
      activeRemainingMs: 0,
      durationMs: evoA.durationMs,
      cooldownRemainingMs: 0,
      triggersCount: 0,
      permanent: true,
      ascensionTier: 0,
      overchargeProgress: 0,
      overchargeTarget: 5,
      ...overrides,
    });

    // 1. Charging (1/3)
    const chargingVM = buildEvolutionLiveState(makeEvoState({ phase: 'charging', progress: 1, target: 3, almostReady: false }))!;
    const view = render(
      <WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={chargingVM} />
    );
    expect(view.getByTestId('weapon-explainer-live-evo-flint-spark')).toBeTruthy();
    expect(view.queryByTestId('weapon-explainer-evo-selector-flint-spark')).toBeNull();
    expect(view.getByText('1/3')).toBeTruthy();

    // 2. Almost ready (2/3)
    const almostVM = buildEvolutionLiveState(makeEvoState({ phase: 'charging', progress: 2, target: 3, almostReady: true }))!;
    view.rerender(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={almostVM} />);
    expect(view.getByText('ALMOST! 2/3')).toBeTruthy();

    // 3. Active permanent evolution (Tier 2, 2/5 toward Tier 3 — ZERO fake countdown timer!)
    const activeVM = buildEvolutionLiveState(
      makeEvoState({
        phase: 'active',
        progress: 3,
        target: 3,
        activeRemainingMs: 13_400,
        triggersCount: 2,
        ascensionTier: 2,
        overchargeProgress: 2,
        overchargeTarget: 5,
      })
    )!;
    view.rerender(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={activeVM} />);
    expect(view.getByText('ACTIVE · Tier 2')).toBeTruthy();
    expect(view.getByText(/Next boost \(Tier 3\):.*\(2\/5\)/)).toBeTruthy();
    expect(view.getByText(/Permanent · Stays active all fight/)).toBeTruthy();
    expect(view.queryByText(/ACTIVE · 14s/)).toBeNull();

    // 4. Cooldown (3s, e.g. after a One-Shot finisher)
    const coolingVM = buildEvolutionLiveState(
      makeEvoState({ phase: 'cooldown', progress: 0, target: 3, cooldownRemainingMs: 2_600, triggersCount: 1, permanent: false })
    )!;
    view.rerender(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={coolingVM} />);
    expect(view.getByText('COOLING · 3s')).toBeTruthy();

    const copy = collectAllText(view.toJSON()).join(' ');
    expect(copy).not.toMatch(/\bCatalyst\b/i);
    expect(copy).not.toMatch(/Power scaling|Weapon Power/i);
  });

  it('renders compact Elite unlock guidance instead of Adventure Bounties/Achievements when evolutionUnlockContext="summit"', () => {
    const weapon = getArmoryWeapon('twin-seed')!;
    const [evoA, evoB, evoC] = evolutionsForWeapon('twin-seed');
    expect(evoA).toBeDefined();
    expect(evoB).toBeDefined();
    expect(evoC).toBeDefined();
    const bountyA = bountyForEvolution(evoA.id)!;
    expect(bountyA).toBeDefined();

    // 1. Preview mode (0/3 unlocked, e.g. SpireRewardScreen weapon draft): single Elite unlock card, zero Adventure Bounties or spoilers
    const zeroPreview = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="preview"
        defaultOpen
        unlockedEvolutionIds={[]}
        evolutionUnlockContext="summit"
      />
    );
    expect(zeroPreview.getByText('EVOLUTIONS (0/3)')).toBeTruthy();
    expect(zeroPreview.getByTestId('weapon-explainer-evo-summary-twin-seed')).toBeTruthy();
    expect(zeroPreview.getByText('Evolutions: 0/3 unlocked · Defeat Elites to unlock')).toBeTruthy();
    expect(zeroPreview.getByTestId('evo-summit-locked-twin-seed')).toBeTruthy();
    expect(zeroPreview.getByTestId('evo-summit-lock-icon-twin-seed')).toBeTruthy();
    expect(zeroPreview.getByText('3 Locked Evolutions')).toBeTruthy();
    expect(zeroPreview.getByText('ELITE REWARD')).toBeTruthy();
    expect(zeroPreview.queryByTestId(`evo-bounty-card-${evoA.id}`)).toBeNull();
    expect(zeroPreview.queryByTestId(`evo-locked-${evoA.id}`)).toBeNull();
    expect(zeroPreview.queryByTestId(`evo-achievement-${evoA.id}`)).toBeNull();

    const zeroCopy = collectAllText(zeroPreview.toJSON()).join(' ');
    expect(zeroCopy).not.toContain(bountyA.name);
    expect(zeroCopy).not.toMatch(/Complete this Bounty/i);
    expect(zeroCopy).not.toContain(evoA.name);
    expect(zeroCopy).not.toContain(evoA.tagline);
    expect(zeroCopy).not.toContain(evoB.name);
    expect(zeroCopy).not.toContain(evoC.name);
    zeroPreview.unmount();

    // 2. Select mode (1/3 unlocked, e.g. SpireBuildModal / SpireBeltBar): shows unlocked Evo A + 1 compact Summit locked card for the remaining 2
    const partialSelect = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="select"
        showEvolutionsWhenClosed
        equippedEvolutionId={evoA.id}
        unlockedEvolutionIds={[evoA.id]}
        evolutionUnlockContext="summit"
        onSelectEvolution={jest.fn()}
      />
    );
    expect(partialSelect.getByText('EVOLUTIONS (1/3)')).toBeTruthy();
    expect(partialSelect.getByTestId(`evo-option-${evoA.id}`)).toBeTruthy();
    expect(partialSelect.getByTestId('evo-summit-locked-twin-seed')).toBeTruthy();
    expect(partialSelect.getByText('2 Locked Evolutions')).toBeTruthy();
    expect(partialSelect.queryByTestId(`evo-bounty-card-${evoB.id}`)).toBeNull();
    expect(partialSelect.queryByTestId(`evo-bounty-card-${evoC.id}`)).toBeNull();
    const partialCopy = collectAllText(partialSelect.toJSON()).join(' ');
    expect(partialCopy).toContain(evoA.name);
    expect(partialCopy).not.toContain(evoB.name);
    expect(partialCopy).not.toContain(evoC.name);
    partialSelect.unmount();

    // 3. Live in-fight inspect with 0 unlocked evolutions: shows Elite summary bar
    const liveLocked = render(
      <WeaponExplainer
        weapon={weapon}
        evolutionMode="live"
        liveEvolution={null}
        unlockedEvolutionIds={[]}
        evolutionUnlockContext="summit"
        defaultOpen
      />
    );
    expect(liveLocked.getByText(/Defeat Elites to unlock/)).toBeTruthy();
    expect(liveLocked.queryByText(/Tap to view unlock requirements/)).toBeNull();
    liveLocked.unmount();
  });

  it('hides the evolution section completely when evolutionMode="none"', () => {
    const weapon = getArmoryWeapon('blast-powder')!;
    const view = render(<WeaponExplainer weapon={weapon} evolutionMode="none" defaultOpen />);
    expect(view.queryByTestId('weapon-explainer-evo-summary-blast-powder')).toBeNull();
    expect(view.queryByTestId('weapon-explainer-evo-selector-blast-powder')).toBeNull();
    expect(view.queryByTestId('weapon-explainer-evo-preview-blast-powder')).toBeNull();
    expect(view.queryByTestId('weapon-explainer-live-evo-blast-powder')).toBeNull();
  });
});
