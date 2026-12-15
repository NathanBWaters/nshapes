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

const mockSfx = jest.fn(), mockAudition = jest.fn(), mockAuditionEvolution = jest.fn();

jest.mock('@/audio', () => ({
  sfx: (...a: unknown[]) => mockSfx(...a),
  band: { inFight: false, audition: (...a: unknown[]) => mockAudition(...a), auditionEvolution: (...a: unknown[]) => mockAuditionEvolution(...a) },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/components/weapons', () => {
  const R = require('react'), { View } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { id: string; name: string } }) => R.createElement(View, { testID: `weapon-avatar-${weapon.id}`, accessibilityLabel: weapon.name }) };
});
jest.mock('@/adventure/components/WeaponDemoClip', () => {
  const R = require('react'), { View } = require('react-native');
  return ({ weaponId }: { weaponId: string }) => R.createElement(View, { testID: `mock-demo-${weaponId}` });
});

function collectAllText(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string' || typeof node === 'number') { const s = String(node).trim(); if (s) out.push(s); return out; }
  if (Array.isArray(node)) { for (const c of node) collectAllText(c, out); return out; }
  if (typeof node === 'object' && (node as { children?: unknown[] }).children) collectAllText((node as { children?: unknown[] }).children, out);
  return out;
}

describe('WeaponExplainer — 1-of-3 Evolutions, Synergy Tags & Live Tracker', () => {
  beforeEach(() => { mockSfx.mockClear(); mockAudition.mockClear(); mockAuditionEvolution.mockClear(); });

  it('shows spoiler-free lock + BountyCard / Achievement requirements for locked evolutions and radio equip for unlocked ones', () => {
    const weapon = getArmoryWeapon('flint-spark')!;
    const [evoA, evoB, evoC] = evolutionsForWeapon('flint-spark');
    expect([evoA, evoB, evoC].every(Boolean)).toBe(true);
    const bountyA = bountyForEvolution(evoA.id)!, bountyC = bountyForEvolution(evoC.id)!;
    expect(bountyA && bountyC).toBeTruthy();

    const onSelectEvolution = jest.fn(), onJumpToBounty = jest.fn();
    const saveWithProgress = { ...createNewSave(), armory: ['flint-spark', 'blast-powder'], charms: ['flint-spark'], bountiesUnlocked: true, bountyProgress: { [bountyA.id]: 1 } };

    const zeroView = render(<WeaponExplainer weapon={weapon} evolutionMode="select" showEvolutionsWhenClosed defaultOpen unlockedEvolutionIds={[]} saveContext={saveWithProgress} onSelectEvolution={onSelectEvolution} onJumpToBounty={onJumpToBounty} />);
    for (const id of ['weapon-explainer-evo-selector-flint-spark', `evo-lock-icon-${evoA.id}`, `evo-locked-${evoA.id}`, `evo-bounty-card-${evoA.id}`]) expect(zeroView.getByTestId(id)).toBeTruthy();
    expect(zeroView.getByText('EVOLUTIONS (0/3)')).toBeTruthy();
    expect(zeroView.getByText(bountyA.name)).toBeTruthy();
    expect(zeroView.getByText(bountyA.description)).toBeTruthy();
    const zeroText = collectAllText(zeroView.toJSON()).join(' ');
    for (const s of [evoA.name, evoA.tagline, evoC.name, evoC.tagline]) expect(zeroText).not.toContain(s);
    fireEvent.press(zeroView.getByTestId(`evo-bounty-jump-${evoA.id}`));
    expect(onJumpToBounty).toHaveBeenCalledWith(bountyA.id);
    zeroView.unmount();

    const [bpStarter, bpNapalm] = evolutionsForWeapon('blast-powder');
    const bpClosed = render(<WeaponExplainer weapon={getArmoryWeapon('blast-powder')!} evolutionMode="select" showEvolutionsWhenClosed unlockedEvolutionIds={[]} saveContext={saveWithProgress} onSelectEvolution={onSelectEvolution} />);
    expect(bpClosed.queryByTestId(`evo-achievement-${bpStarter.id}`)).toBeNull();
    bpClosed.unmount();

    const bpView = render(<WeaponExplainer weapon={getArmoryWeapon('blast-powder')!} evolutionMode="select" showEvolutionsWhenClosed defaultOpen unlockedEvolutionIds={[]} saveContext={saveWithProgress} onSelectEvolution={onSelectEvolution} />);
    expect(bpView.getByTestId(`evo-achievement-${bpStarter.id}`)).toBeTruthy();
    expect(bpView.getByText(/1-10 Colander Clash/)).toBeTruthy();
    expect(bpView.getByTestId(`evo-bounty-card-${bpNapalm.id}`)).toBeTruthy();
    const bpText = collectAllText(bpView.toJSON()).join(' ');
    for (const s of [bpStarter.name, bpStarter.tagline, bpNapalm.name, bpNapalm.tagline]) expect(bpText).not.toContain(s);
    bpView.unmount();

    const zeroPreview = render(<WeaponExplainer weapon={weapon} evolutionMode="preview" defaultOpen unlockedEvolutionIds={[]} />);
    for (const id of ['weapon-explainer-evo-summary-flint-spark', 'weapon-explainer-evo-preview-flint-spark', `evo-bounty-card-${evoA.id}`]) expect(zeroPreview.getByTestId(id)).toBeTruthy();
    zeroPreview.unmount();

    const oneCollapsed = render(<WeaponExplainer weapon={weapon} evolutionMode="select" equippedEvolutionId={evoA.id} unlockedEvolutionIds={[evoA.id]} onSelectEvolution={onSelectEvolution} />);
    expect(oneCollapsed.getByTestId('weapon-explainer-evo-summary-flint-spark')).toBeTruthy();
    expect(oneCollapsed.queryByText(/Switch/i)).toBeNull();
    expect(oneCollapsed.getByText('1/3')).toBeTruthy();
    oneCollapsed.unmount();

    onJumpToBounty.mockClear();
    const view = render(<WeaponExplainer weapon={weapon} evolutionMode="select" showEvolutionsWhenClosed equippedEvolutionId={evoA.id} unlockedEvolutionIds={[evoA.id, evoB.id]} saveContext={saveWithProgress} onSelectEvolution={onSelectEvolution} onJumpToBounty={onJumpToBounty} />);
    expect(view.getByTestId('weapon-explainer-evo-selector-flint-spark')).toBeTruthy();
    expect(view.getByText('EVOLUTIONS (2/3)')).toBeTruthy();
    expect(view.getByTestId(`evo-active-${evoA.id}`)).toBeTruthy();
    expect(view.getByTestId(`evo-option-${evoA.id}`).props.accessibilityState?.checked).toBe(true);
    expect(view.getByTestId(`evo-option-${evoB.id}`).props.accessibilityState?.checked).toBe(false);
    expect(view.queryByTestId(`evo-active-${evoB.id}`)).toBeNull();
    for (const id of [`evo-option-${evoC.id}`, `evo-locked-${evoC.id}`, `evo-bounty-card-${evoC.id}`]) expect(view.getByTestId(id)).toBeTruthy();
    expect(view.getByText(bountyC.description)).toBeTruthy();
    fireEvent.press(view.getByTestId(`evo-bounty-jump-${evoC.id}`));
    expect(onJumpToBounty).toHaveBeenCalledWith(bountyC.id);
    fireEvent.press(view.getByTestId(`evo-option-${evoB.id}`));
    expect(onSelectEvolution).toHaveBeenCalledTimes(1);
    expect(onSelectEvolution).toHaveBeenCalledWith('flint-spark', evoB.id);
    expect(mockAuditionEvolution).toHaveBeenCalledWith(evoB.id);

    const copy = collectAllText(view.toJSON()).join(' ');
    expect(copy).not.toContain(evoC.name);
    expect(copy).not.toContain(evoC.tagline);
    expect(copy).not.toMatch(/\bCatalyst\b/i);
    expect(copy).not.toMatch(/Power scaling|Weapon Power/i);
    view.unmount();

    const summitView = render(<WeaponExplainer weapon={weapon} evolutionMode="select" showEvolutionsWhenClosed allEvolutionsUnlocked equippedEvolutionId={evoA.id} onSelectEvolution={onSelectEvolution} />);
    expect(summitView.getByText('EVOLUTIONS (3)')).toBeTruthy();
    for (const e of [evoA, evoB, evoC]) expect(summitView.getByTestId(`evo-option-${e.id}`)).toBeTruthy();
    expect(summitView.queryByTestId(`evo-locked-${evoC.id}`)).toBeNull();
    summitView.unmount();
  });

  it('highlights the base weapon box, matching Synergy chips, and matching unlocked evolutions when a filter is active', () => {
    const weapon = getArmoryWeapon('blast-powder')!;
    const [evoCluster, evoNapalm, evoThird] = evolutionsForWeapon('blast-powder');
    const baseMatchedAttr = weaponSynergyAttrs('blast-powder')[0];

    const baseView = render(<WeaponExplainer weapon={weapon} evolutionMode="select" showEvolutionsWhenClosed unlockedEvolutionIds={[evoCluster.id]} equippedEvolutionId={evoCluster.id} highlightBaseMatch activeFilterAttrs={new Set([baseMatchedAttr])} />);
    expect(baseView.getByTestId('weapon-explainer-base-match-blast-powder')).toBeTruthy();
    expect(baseView.getByTestId('weapon-base-filter-match-blast-powder')).toBeTruthy();
    const baseChip = baseView.getByTestId(`weapon-synergy-chip-blast-powder-${baseMatchedAttr}`);
    expect(StyleSheet.flatten(baseChip.props.style).borderColor).toBe(COLORS.tealSurface);
    expect(baseChip.props.accessibilityLabel).toMatch(/matches filter/);
    baseView.unmount();

    const evoView = render(<WeaponExplainer weapon={weapon} evolutionMode="select" showEvolutionsWhenClosed unlockedEvolutionIds={[evoCluster.id]} equippedEvolutionId={evoCluster.id} highlightBaseMatch={false} highlightedEvolutionIds={new Set([evoCluster.id, evoNapalm.id, evoThird.id])} activeFilterAttrs={new Set(['marks'])} />);
    expect(evoView.queryByTestId('weapon-explainer-base-match-blast-powder')).toBeNull();
    expect(evoView.getByTestId(`evo-filter-match-${evoCluster.id}`)).toBeTruthy();
    const evoMarksChip = evoView.getByTestId(`evo-synergy-chip-${evoCluster.id}-marks`);
    expect(StyleSheet.flatten(evoMarksChip.props.style).borderColor).toBe(COLORS.tealSurface);
    expect(evoMarksChip.props.accessibilityLabel).toMatch(/matches filter/);
    for (const e of [evoNapalm, evoThird]) {
      expect(evoView.getByTestId(`evo-locked-${e.id}`)).toBeTruthy();
      expect(evoView.queryByTestId(`evo-filter-match-${e.id}`)).toBeNull();
    }
    evoView.unmount();

    const closedView = render(<WeaponExplainer weapon={weapon} evolutionMode="select" unlockedEvolutionIds={[evoCluster.id, evoNapalm.id]} equippedEvolutionId={evoCluster.id} highlightedEvolutionIds={new Set([evoNapalm.id])} activeFilterAttrs={new Set(['burn'])} />);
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

    const view = render(<WeaponExplainer weapon={weapon} defaultOpen evolutionMode="select" allEvolutionsUnlocked equippedEvolutionId={evoA.id} beltSynergyIds={new Set([matchedAttr])} evolutionLabTier={3} onSelectEvolution={() => {}} />);
    const matchedChip = view.getByTestId(`weapon-synergy-chip-flint-spark-${matchedAttr}`);
    expect(StyleSheet.flatten(matchedChip.props.style).borderColor).toBe(COLORS.logicTeal);
    expect(matchedChip.props.accessibilityLabel).toMatch(/matches your belt/);
    for (const otherAttr of attrs.slice(1)) expect(view.getByTestId(`weapon-synergy-chip-flint-spark-${otherAttr}`).props.accessibilityLabel).not.toMatch(/matches your belt/);
    expect(view.queryByTestId('weapon-explainer-scaling-flint-spark')).toBeNull();
    expect(view.queryByText('SYNERGY SCALING')).toBeNull();
    expect(view.getByTestId(`evo-permanent-${evoA.id}`)).toBeTruthy();
    expect(view.getAllByText('Permanent').length).toBeGreaterThanOrEqual(1);
    expect(view.queryByText(`${Math.round((evoA.durationMs + 6000) / 1000)}s`)).toBeNull();
    view.unmount();

    const rally = getArmoryWeapon('rally-horn')!;
    const oneShotEvo = evolutionsForWeapon('rally-horn').find(e => e.oneShot)!;
    expect(oneShotEvo).toBeDefined();
    const oneShotView = render(<WeaponExplainer weapon={rally} evolutionMode="select" showEvolutionsWhenClosed allEvolutionsUnlocked equippedEvolutionId={oneShotEvo.id} evolutionLabTier={3} />);
    expect(oneShotView.getByTestId(`evo-oneshot-${oneShotEvo.id}`)).toBeTruthy();
    expect(oneShotView.getByText('One-Shot')).toBeTruthy();
    oneShotView.unmount();
  });

  it('omits auto-trigger note on always-on passive weapons and formats in-fight growth in Mom-clear English', () => {
    const passiveView = render(<WeaponExplainer weapon={getArmoryWeapon('field-stone')!} evolutionMode="none" />);
    expect(passiveView.queryByTestId('weapon-explainer-auto-field-stone')).toBeNull();
    expect(passiveView.queryByText(/Triggers automatically when you match/i)).toBeNull();
    passiveView.unmount();

    const activeView = render(<WeaponExplainer weapon={getArmoryWeapon('blast-powder')!} evolutionMode="none" />);
    expect(activeView.getByTestId('weapon-explainer-auto-blast-powder')).toBeTruthy();
    activeView.unmount();

    const growthView = render(<WeaponExplainer weapon={getArmoryWeapon('thorn-bush', { 'thorn-bush': { level: 3, tuning: {} } })!} build={{ level: 3, tuning: {} }} growth={{ 'thorn-bush#0': { stacks: 5, progress: 0 } }} growthScopeLabel="End of fight" evolutionMode="none" />);
    const summary = String(growthView.getByTestId('weapon-explainer-growth-active-thorn-bush').props.children);
    expect(summary).toContain('Matches hit 2.49× harder');
    expect(summary).not.toMatch(/\bmult\b|gentler after|\bstacks?\b/i);
    growthView.unmount();
  });

  it('renders read-only live evolution progress, almost-ready, permanent Tier + Overcharge, and cooldown states in evolutionMode="live"', () => {
    const weapon = getArmoryWeapon('flint-spark')!;
    const [evoA] = evolutionsForWeapon('flint-spark');
    const makeEvo = (over: Partial<WeaponEvolutionRuntime>): WeaponEvolutionRuntime => ({
      weaponId: 'flint-spark', evoId: evoA.id, phase: 'charging', progress: 1, target: 3, almostReady: false,
      activeRemainingMs: 0, durationMs: evoA.durationMs, cooldownRemainingMs: 0, triggersCount: 0,
      permanent: true, ascensionTier: 0, overchargeProgress: 0, overchargeTarget: 5, ...over,
    });

    const view = render(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={buildEvolutionLiveState(makeEvo({}))!} />);
    expect(view.getByTestId('weapon-explainer-live-evo-flint-spark')).toBeTruthy();
    expect(view.queryByTestId('weapon-explainer-evo-selector-flint-spark')).toBeNull();
    expect(view.getByText('1/3')).toBeTruthy();

    view.rerender(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={buildEvolutionLiveState(makeEvo({ progress: 2, almostReady: true }))!} />);
    expect(view.getByText('ALMOST! 2/3')).toBeTruthy();

    view.rerender(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={buildEvolutionLiveState(makeEvo({ phase: 'active', progress: 3, activeRemainingMs: 13_400, triggersCount: 2, ascensionTier: 2, overchargeProgress: 2 }))!} />);
    expect(view.getByText('ACTIVE · Tier 2')).toBeTruthy();
    expect(view.getByText(/Next boost \(Tier 3\):.*\(2\/5\)/)).toBeTruthy();
    expect(view.getByText(/Permanent · Stays active all fight/)).toBeTruthy();
    expect(view.queryByText(/ACTIVE · 14s/)).toBeNull();

    view.rerender(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={buildEvolutionLiveState(makeEvo({ phase: 'cooldown', progress: 0, cooldownRemainingMs: 2_600, triggersCount: 1, permanent: false }))!} />);
    expect(view.getByText('COOLING · 3s')).toBeTruthy();

    const copy = collectAllText(view.toJSON()).join(' ');
    expect(copy).not.toMatch(/\bCatalyst\b/i);
    expect(copy).not.toMatch(/Power scaling|Weapon Power/i);
  });

  it('renders compact Elite unlock guidance instead of Adventure Bounties/Achievements when evolutionUnlockContext="summit"', () => {
    const weapon = getArmoryWeapon('twin-seed')!;
    const [evoA, evoB, evoC] = evolutionsForWeapon('twin-seed');
    expect([evoA, evoB, evoC].every(Boolean)).toBe(true);
    const bountyA = bountyForEvolution(evoA.id)!;
    expect(bountyA).toBeDefined();

    const zeroPreview = render(<WeaponExplainer weapon={weapon} evolutionMode="preview" defaultOpen unlockedEvolutionIds={[]} evolutionUnlockContext="summit" />);
    for (const t of ['EVOLUTIONS (0/3)', 'Evolutions: 0/3 unlocked · Defeat Elites to unlock', '3 Locked Evolutions', 'ELITE REWARD']) expect(zeroPreview.getByText(t)).toBeTruthy();
    for (const id of ['weapon-explainer-evo-summary-twin-seed', 'evo-summit-locked-twin-seed', 'evo-summit-lock-icon-twin-seed']) expect(zeroPreview.getByTestId(id)).toBeTruthy();
    for (const id of [`evo-bounty-card-${evoA.id}`, `evo-locked-${evoA.id}`, `evo-achievement-${evoA.id}`]) expect(zeroPreview.queryByTestId(id)).toBeNull();
    const zeroCopy = collectAllText(zeroPreview.toJSON()).join(' ');
    for (const s of [bountyA.name, evoA.name, evoA.tagline, evoB.name, evoC.name]) expect(zeroCopy).not.toContain(s);
    expect(zeroCopy).not.toMatch(/Complete this Bounty/i);
    zeroPreview.unmount();

    const partialSelect = render(<WeaponExplainer weapon={weapon} evolutionMode="select" showEvolutionsWhenClosed equippedEvolutionId={evoA.id} unlockedEvolutionIds={[evoA.id]} evolutionUnlockContext="summit" onSelectEvolution={jest.fn()} />);
    expect(partialSelect.getByText('EVOLUTIONS (1/3)')).toBeTruthy();
    expect(partialSelect.getByTestId(`evo-option-${evoA.id}`)).toBeTruthy();
    expect(partialSelect.getByTestId('evo-summit-locked-twin-seed')).toBeTruthy();
    expect(partialSelect.getByText('2 Locked Evolutions')).toBeTruthy();
    for (const e of [evoB, evoC]) expect(partialSelect.queryByTestId(`evo-bounty-card-${e.id}`)).toBeNull();
    const partialCopy = collectAllText(partialSelect.toJSON()).join(' ');
    expect(partialCopy).toContain(evoA.name);
    expect(partialCopy).not.toContain(evoB.name);
    expect(partialCopy).not.toContain(evoC.name);
    partialSelect.unmount();

    const liveLocked = render(<WeaponExplainer weapon={weapon} evolutionMode="live" liveEvolution={null} unlockedEvolutionIds={[]} evolutionUnlockContext="summit" defaultOpen />);
    expect(liveLocked.getByText(/Defeat Elites to unlock/)).toBeTruthy();
    expect(liveLocked.queryByText(/Tap to view unlock requirements/)).toBeNull();
    liveLocked.unmount();
  });

  it('hides the evolution section completely when evolutionMode="none"', () => {
    const view = render(<WeaponExplainer weapon={getArmoryWeapon('blast-powder')!} evolutionMode="none" defaultOpen />);
    for (const p of ['summary', 'selector', 'preview', 'live-evo']) {
      expect(view.queryByTestId(`weapon-explainer-${p === 'live-evo' ? p : `evo-${p}`}-blast-powder`)).toBeNull();
    }
  });
});
