/**
 * Round 6 UI clarity & v0.1.534 / v0.1.535 parity regressions:
 *  A. Calm Fight Top Pause Page uses Match terminology ("What is a Match?", zero "Set"/"Sets").
 *  B. Calm Fight Top HUD exposes ? Info inside the tapped hero inspect banner.
 *  C. Lv 1..5 upgrade track + glossary scan in LabItemExplain + unified 8s/12s Fast Match wording.
 *  D. LabTreasureChestModal low-heart guard prevents 1-heart soft-lock while keeping ? Info usable.
 *  E. LabBuildDrawer hides Blast/Fire lane multipliers under Pure Optics Rig and resolves labOwnedInfo cleanly.
 */
import React from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { LAB_CHEST_BADGE } from '@/lab/combo';
import * as damageStoryMod from '@/lab/damageStory';
import { advanceAfterLabFloorWin, createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { itemScene } from '@/lab/itemScene';
import { getPureOpticsPartialPauseLabel } from '@/lab/weaponUpgrades';
import { boardViewOf } from '@/lab/boardView';
import { foeNowLabel } from '@/lab/foeNow';
import { EntryThumb, type AutoBuyLedgerEntry } from '@/lab/LabAutoBuyLedger';
import { LabBoardForgeModal } from '@/lab/LabBoardForgeModal';
import { labWordInfo } from '@/lab/LabBullets';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabEvoModal } from '@/lab/LabEvoModal';
import { LabGroupPhoto } from '@/lab/LabGroupPhoto';
import { LabFightHud } from '@/lab/LabFightHud';
import { labItemInfo, labOwnedInfo } from '@/lab/LabItemCard';
import { explainHero, explainSlot, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
import { LabMode } from '@/lab/LabMode';
import { LabPausePage } from '@/lab/LabPausePage';
import { LabShopView } from '@/lab/LabShopView';
import { LabTreasureChestModal } from '@/lab/LabTreasureChestModal';
import type { LabPendingTreasureChest, LabRunState } from '@/lab/types';
import { makeStubAnchors } from './testUtils/audioFxTestHarness';
import { collectText, noop } from './testUtils/coopSpireTestHarness';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({
  triggerHaptic: jest.fn(() => Promise.resolve()),
  triggerHealHaptic: jest.fn(() => Promise.resolve()),
  selectionHaptic: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const ExplainHost: React.FC<{ about: ExplainedItem }> = ({ about }) => {
  const { explain, page } = useItemExplain();
  React.useEffect(() => { explain(about); }, [about, explain]);
  return <>{page}</>;
};

describe('Round 6 UI & Calm Fight Top / Lv 1..5 parity fixes', () => {
  it('A. LabPausePage uses Match terminology on rule button and speed accessibility label', () => {
    const view = render(
      wrap(
        <LabPausePage
          open
          onClose={noop}
          onSettings={noop}
          onLeave={noop}
          floor={3}
          hero="Panda"
          traits={['color', 'shape', 'number']}
          clockRuns={false}
          topInset={0}
          bottomInset={0}
        />
      )
    );
    expect(collectText(view.getByTestId('lab-rule-btn'))).toContain('What is a Match?');
    expect(view.getByTestId('lab-speed-toggle').props.accessibilityLabel).toContain('Matches');
    expect(view.getByTestId('lab-speed-toggle').props.accessibilityLabel).not.toMatch(/\bsets?\b/i);
    view.unmount();
  });

  it('B. LabFightHud Calm Fight Top exposes ? Info inside hero inspect banner and closes banner on tap', () => {
    const started = startLabFloor(createLabRunForFighter('Sly Fox', 6101));
    const onExplainHero = jest.fn();
    const hud = render(
      wrap(
        <LabFightHud
          run={started.run}
          fight={started.fight}
          anchors={makeStubAnchors() as never}
          biomeId="meadow"
          displayHp={started.fight.foeHp}
          hitNonce={0}
          lastHitDmg={null}
          step={null}
          onPause={noop}
          onOpenBuild={noop}
          onHint={noop}
          onExit={noop}
          shieldNotice={false}
          traitNotice={null}
          live
          reduced
          topInset={0}
          roomW={390}
          roomH={844}
          wide={false}
          onExplainHero={onExplainHero}
        />
      )
    );
    fireEvent.press(hud.getByTestId('lab-fighter-stage-btn'));
    expect(hud.getByTestId('lab-inspect-banner')).toBeTruthy();
    fireEvent.press(hud.getByTestId('lab-inspect-hero-why'));
    expect(onExplainHero).toHaveBeenCalledTimes(1);
    expect(hud.queryByTestId('lab-inspect-banner')).toBeNull();
    hud.unmount();
  });

  it('C. LabItemExplain shows Lv 1..5 upgrade track with Set-free glossary and unified 8s/12s Fast Match rule', () => {
    expect(labWordInfo('fast_set').meaning).toBe('Under 8s (12s on 4-trait floors; Match 1 always counts).');
    const run = createLabRunForFighter('Sly Fox', 6102);
    const about = explainSlot(run, { uid: 'w0', id: 'war-drum', level: 3 })!;
    const view = render(wrap(<ExplainHost about={about} />));
    expect(view.getByTestId('lab-item-explain-levels')).toBeTruthy();
    const wordsText = collectText(view.getByTestId('lab-item-explain-words'));
    expect(wordsText).toContain('Under 8s (12s on 4-trait floors; Match 1 always counts).');
    expect(wordsText).not.toMatch(/\bsets?\b/i);
    view.unmount();
  });

  it('D. LabTreasureChestModal prevents 1-heart soft-lock while keeping ? Info responsive on dimmed cards', () => {
    const chest: LabPendingTreasureChest = {
      id: 'r6-low-hearts',
      floor: 5,
      slotIndex: 4,
      peakRarity: 4,
      skipCoins: 25,
      choices: [
        { id: 'c0', kind: 'relic', itemId: 'glass-furnace', rarity: 4 },
        { id: 'c1', kind: 'relic', itemId: 'harvest-scythe', rarity: 3 },
        { id: 'c2', kind: 'weapon', itemId: 'flint-spark', rarity: 1 },
      ],
    };
    const lowRun = { ...createLabRunForFighter('Panda', 6103), hearts: 1, maxHearts: 5 };
    const onClaim = jest.fn();
    const view = render(wrap(<LabTreasureChestModal chest={chest} run={lowRun} onClaimChoice={onClaim} onSkipForCoins={noop} />));
    fireEvent.press(view.getByTestId('lab-treasure-choice-0'));
    fireEvent.press(view.getByTestId('lab-treasure-choice-1'));
    expect(onClaim).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('lab-treasure-why-0'));
    const explain = within(view.getByTestId('lab-item-explain'));
    expect(explain.getByTestId('lab-item-explain-how')).toBeTruthy();
    fireEvent.press(explain.getByTestId('lab-item-explain-got-it'));

    fireEvent.press(view.getByTestId('lab-treasure-choice-2'));
    expect(onClaim).toHaveBeenCalledWith(2);
    view.unmount();
  });

  it('E. LabBuildDrawer hides Blast/Fire lane multipliers under Pure Optics Rig and labOwnedInfo preserves Lv & branch', () => {
    const base = createLabRunForFighter('Emperor Penguin', 6104);
    const opticsRun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 4, evolvedBranch: 'B' },
        { uid: 'w1', id: 'prismatic-ray', level: 2 },
      ],
      evolvedWeapons: ['blast-powder'],
      evolvedBranches: { 'blast-powder': 'B' },
      relics: ['pure-optics-rig', 'copper-coil', 'inferno-core', 'optic-focus'],
    };
    const owned = labOwnedInfo(opticsRun, 'weapon:blast-powder');
    expect(owned).toMatchObject({ level: 4, branch: 'B' });
    expect(owned?.item.id).toBe('blast-powder');
    expect(labItemInfo('relic', 'union-nova-cannon')?.name).toBe('Nova Cannon');

    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={opticsRun} fight={null} onClose={noop} />));
    const laneText = collectText(drawer.getByTestId('lab-build-lane-mults'));
    expect(laneText).toContain('Laser');
    expect(laneText).not.toContain('Blast');
    expect(laneText).not.toContain('Fire');
    drawer.unmount();
  });
});

describe('Round 7 UI, Calm Fight Top, Shop, Drawer, BoardView & FoeNow fixes', () => {
  it('1. LabFightHud avoids nested <button> on lab-inspect-banner and shows Pure Optics paused pill on Ember Tiger', () => {
    const base = createLabRunForFighter('Ember Tiger', 7101);
    const started = startLabFloor({ ...base, relics: ['pure-optics-rig'] });
    const onExplainHero = jest.fn();
    const hud = render(
      wrap(
        <LabFightHud
          run={started.run}
          fight={started.fight}
          anchors={makeStubAnchors() as never}
          biomeId="meadow"
          displayHp={started.fight.foeHp}
          hitNonce={0}
          lastHitDmg={null}
          step={null}
          onPause={noop}
          onOpenBuild={noop}
          onHint={noop}
          onExit={noop}
          shieldNotice={false}
          traitNotice={null}
          live
          reduced
          topInset={0}
          roomW={390}
          roomH={844}
          wide={false}
          onExplainHero={onExplainHero}
        />
      )
    );
    fireEvent.press(hud.getByTestId('lab-fighter-stage-btn'));
    const banner = hud.getByTestId('lab-inspect-banner');
    expect(banner.props.accessibilityRole).not.toBe('button');
    expect(collectText(hud.getByTestId('lab-inspect-hero-paused'))).toBe('Paused · Pure Optics Rig');
    expect(hud.getByTestId('lab-inspect-dismiss').props.accessibilityRole).toBe('button');

    // Tapping dismiss closes the banner without triggering ? Info
    fireEvent.press(hud.getByTestId('lab-inspect-dismiss'));
    expect(hud.queryByTestId('lab-inspect-banner')).toBeNull();
    expect(onExplainHero).not.toHaveBeenCalled();

    // Re-open and tap ? Info sibling button cleanly
    fireEvent.press(hud.getByTestId('lab-fighter-stage-btn'));
    fireEvent.press(hud.getByTestId('lab-inspect-hero-why'));
    expect(onExplainHero).toHaveBeenCalledTimes(1);
    expect(hud.queryByTestId('lab-inspect-banner')).toBeNull();
    hud.unmount();
  });

  it('2. LabItemExplain uses Lv 1–5 (zero raw →) and routes onRequestClose back from Starter Weapon to Hero', () => {
    const run = createLabRunForFighter('Sly Fox', 7102);
    const slotView = render(wrap(<ExplainHost about={explainSlot(run, { uid: 'w0', id: 'war-drum', level: 2 })!} />));
    const trackText = collectText(slotView.getByTestId('lab-item-explain-levels'));
    expect(trackText).toContain('Upgrades (Lv 1–5)');
    expect(trackText).not.toContain('→');
    slotView.unmount();

    const heroView = render(wrap(<ExplainHost about={explainHero('Corgi')} />));
    const starterBtn = heroView.getAllByTestId(/^lab-explain-starter-why-/)[0];
    fireEvent.press(starterBtn);
    expect(heroView.getByTestId('lab-item-explain-back')).toBeTruthy();

    // Escape / native Back from starter weapon returns to Hero instead of dismissing the modal
    fireEvent(heroView.getByTestId('lab-item-explain'), 'requestClose');
    expect(heroView.queryByTestId('lab-item-explain-back')).toBeNull();
    expect(heroView.getByTestId('lab-item-explain')).toBeTruthy();
    heroView.unmount();
  });

  it('3. LabPausePage onRequestClose from What is a Match returns to Pause without unpausing', () => {
    const onClose = jest.fn();
    const view = render(
      wrap(
        <LabPausePage
          open
          onClose={onClose}
          onSettings={noop}
          onLeave={noop}
          floor={3}
          hero="Panda"
          traits={['color', 'shape', 'number']}
          clockRuns={false}
          topInset={0}
          bottomInset={0}
        />
      )
    );
    fireEvent.press(view.getByTestId('lab-rule-btn'));
    expect(view.getByTestId('lab-rule-card')).toBeTruthy();
    fireEvent(view.getByTestId('lab-pause-page'), 'requestClose');
    expect(onClose).not.toHaveBeenCalled();
    expect(view.queryByTestId('lab-rule-card')).toBeNull();
    expect(view.getByTestId('lab-pause-go')).toBeTruthy();

    // Second requestClose from main Pause page calls onClose
    fireEvent(view.getByTestId('lab-pause-page'), 'requestClose');
    expect(onClose).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('4. LabShopView handles Duplicator Mirror ×2 preview/a11y, Pure Optics Paused crafts, and 0-unevolved master-anvil', () => {
    const started = startLabFloor({
      ...createLabRunForFighter('Emperor Penguin', 7104),
      floor: 3,
      coins: 120,
      weapons: ['prismatic-ray'],
      weaponSlots: [{ uid: 'w0', id: 'prismatic-ray', level: 1 }],
      evolvedWeapons: [],
      relics: ['pure-optics-rig'],
    });
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    const run: LabRunState = {
      ...won,
      pendingTreasure: null,
      coins: 120,
      attrs: { ...won.attrs, nextRelicDuplicate: 1 },
      shop: {
        ...won.shop!,
        offers: [
          { id: 'o0', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 18, sold: false },
          { id: 'o1', kind: 'weapon', itemId: 'mirror-shard', rarity: 2, price: 18, sold: false },
          { id: 'o2', kind: 'craft', itemId: 'craft-oil-3', rarity: 2, price: 25, sold: false },
        ],
      },
    };
    const onBuy = jest.fn();
    const view = render(
      wrap(
        <LabShopView
          run={run}
          onboardingStage={3}
          onBuyOffer={onBuy}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );

    // Owned weapon upgrade under Duplicator Mirror previews Lv 1→3 + duplicated a11y
    const upCard = view.getByTestId('lab-shop-offer-0');
    expect(collectText(upCard)).toContain('Lv 1→3');
    expect(upCard.props.accessibilityLabel).toContain('level 1 to level 3');
    expect(upCard.props.accessibilityLabel).toContain('duplicated times 2');

    // New weapon under Duplicator Mirror previews Lv 2 + duplicated a11y
    const newCard = view.getByTestId('lab-shop-offer-1');
    expect(collectText(newCard)).toContain('Lv 2');
    expect(newCard.props.accessibilityLabel).toContain('duplicated times 2');

    // Pure Optics blocked craft renders Paused, no ×2 badge, disabled
    const deadCard = view.getByTestId('lab-shop-offer-2');
    expect(collectText(view.getByTestId('lab-shop-price-2'))).toBe('Paused');
    expect(view.queryByTestId('lab-shop-dup-badge-2')).toBeNull();
    expect(deadCard.props.accessibilityState?.disabled).toBe(true);
    expect(deadCard.props.accessibilityLabel).toContain('paused by Pure Optics Rig');
    fireEvent.press(deadCard);
    expect(onBuy).not.toHaveBeenCalled();
    view.unmount();

    // Master's Anvil with all weapons evolved renders All evolved & disabled
    const allEvoRun: LabRunState = {
      ...run,
      evolvedWeapons: ['prismatic-ray'],
      evolvedBranches: { 'prismatic-ray': 'A' },
      weaponSlots: [{ uid: 'w0', id: 'prismatic-ray', level: 2, evolvedBranch: 'A' }],
      shop: {
        ...run.shop!,
        offers: [
          { id: 'm0', kind: 'relic', itemId: 'master-anvil', rarity: 4, price: 45, sold: false },
          run.shop!.offers[0],
          run.shop!.offers[1],
        ],
      },
    };
    const v2 = render(
      wrap(
        <LabShopView
          run={allEvoRun}
          onboardingStage={3}
          onBuyOffer={onBuy}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );
    expect(collectText(v2.getByTestId('lab-shop-price-0'))).toBe('All evolved');
    expect(v2.getByTestId('lab-shop-offer-0').props.accessibilityState?.disabled).toBe(true);
    v2.unmount();
  });

  it('5. LabBuildDrawer shows Pure Optics paused pills, plain-English Clarity trait, Paused Big Brain label, and Snowball readout', () => {
    const base = createLabRunForFighter('Ember Tiger', 7105);
    const run: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'snowball'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 2 },
        { uid: 'w1', id: 'snowball', level: 2 },
      ],
      relics: ['pure-optics-rig', 'copper-coil', 'ascending-ladder', 'clarity-lens'],
      attrs: { ...base.attrs, snowballDmg: 45 },
    };
    const started = startLabFloor(run);
    const fight = {
      ...started.fight,
      activeAttributes: ['color', 'shape'] as typeof started.fight.activeAttributes,
      simplifiedTrait: 'number' as const,
      clarityMatchesLeft: 2,
    };
    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={started.run} fight={fight} onClose={noop} />));

    // Hero, Blast weapon, and Blast relic show Paused · Pure Optics Rig
    expect(collectText(drawer.getByTestId('lab-build-hero-paused'))).toBe('Paused · Pure Optics Rig');
    expect(collectText(drawer.getByTestId('lab-build-weapon-paused-blast-powder'))).toBe('Paused · Pure Optics Rig');

    // Snowball displays grown damage
    fireEvent.press(drawer.getByTestId('lab-build-weapon-snowball'));
    expect(collectText(drawer.getByTestId('lab-snowball-status'))).toBe('Grown all climb: +45 damage');

    // Blast relic displays Paused · Pure Optics Rig
    fireEvent.press(drawer.getByTestId('lab-build-relic-copper-coil'));
    expect(collectText(drawer.getByTestId('lab-build-relic-paused-copper-coil'))).toBe('Paused · Pure Optics Rig');

    // Board stat shows plain-English Count off (2), never raw "number" or "−1T"
    const boardStat = collectText(drawer.getByTestId('lab-build-stat-board'));
    expect(boardStat).toContain('Count off (2)');
    expect(boardStat).not.toContain('number');
    expect(boardStat).not.toContain('−1T');

    // Paused Big Brain want never says "Next: Paused"
    const wantText = collectText(drawer.getByTestId('lab-build-next-ascending_ladder'));
    expect(wantText).toContain('Paused');
    expect(wantText).not.toContain('Next: Paused');
    drawer.unmount();
  });

  it('6. LabAutoBuyLedger evolved sparkles gate on explain.branch & LabBoardForgeModal doubles Tile Anvil and avoids 1♥ duplication', () => {
    const baseItem = labItemInfo('weapon', 'blast-powder', false, 'A', 2)!;
    const plainUpgrade: AutoBuyLedgerEntry = {
      id: 'e1',
      kind: 'upgrade',
      title: '▲ Blast Powder Lv 2',
      note: 'Upgraded!',
      tag: '▲ 16¢',
      coinsSpent: 16,
      item: baseItem,
      explain: { item: baseItem, level: 2, upgradeFromLevel: 1 },
      tone: 'upgrade',
    };
    const vPlain = render(wrap(<EntryThumb entry={plainUpgrade} latest />));
    expect(JSON.stringify(vPlain.toJSON())).not.toContain('"top":-7');
    vPlain.unmount();

    const evoItem = labItemInfo('weapon', 'blast-powder', true, 'A', 3)!;
    const evoUpgrade: AutoBuyLedgerEntry = {
      ...plainUpgrade,
      id: 'e2',
      item: evoItem,
      explain: { item: evoItem, branch: 'A', level: 3, upgradeFromLevel: 2 },
    };
    const vEvo = render(wrap(<EntryThumb entry={evoUpgrade} latest />));
    expect(JSON.stringify(vEvo.toJSON())).toContain('"top":-7');
    expect(JSON.stringify(vEvo.toJSON())).toContain('#FFEB6E');
    vEvo.unmount();

    // LabBoardForgeModal: +100 ×2 under Duplicator Mirror & plain '1' beside heart icon
    const base = createLabRunForFighter('Orange Tabby', 7106);
    const dupRun: LabRunState = { ...base, attrs: { ...base.attrs, nextRelicDuplicate: 1 } };
    const forge = render(
      wrap(
        <LabBoardForgeModal
          visible
          run={dupRun}
          fightBoardSize={12}
          pendingStamp="power"
          payWithHeart
          onPickSlot={noop}
          onClose={noop}
        />
      )
    );
    const sheetText = collectText(forge.getByTestId('lab-board-forge-sheet'));
    expect(sheetText).toContain('+100 ×2');
    expect(sheetText).not.toContain('1♥');
    forge.unmount();
  });

  it('7. boardViewOf scales eggStoredStep across Lv 1–5 + enables againSlots for union-ironwood-grove, and foeNowLabel unifies Chrono Zero Co-Op clock', () => {
    const base = createLabRunForFighter('Corgi', 7107);
    const groveRun: LabRunState = {
      ...base,
      weapons: ['golden-goose'],
      weaponSlots: [{ uid: 'w0', id: 'golden-goose', level: 5, evolvedBranch: 'B' }],
      evolvedWeapons: ['golden-goose'],
      evolvedBranches: { 'golden-goose': 'B' },
      relics: ['union-ironwood-grove'],
    };
    const started = startLabFloor(groveRun);
    const view = boardViewOf(started.run, { ...started.fight, lastMatchedSlots: [0, 1, 2] });
    expect(view.againSlots).toEqual([0, 1, 2]);
    expect(view.eggStoredStep).toBe(440);

    // Co-Op boss_chrono_zero uses fight.elapsedMs just like Solo (independent of Date.now())
    const chronoStarted = startLabFloor({ ...base, floor: 6, selectedBossSlug: 'chrono-architect' });
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(19_500);
    try {
      const f = { ...chronoStarted.fight, elapsedMs: 5_000 };
      const solo = foeNowLabel('boss_chrono_zero', f, chronoStarted.run, false);
      const coop = foeNowLabel('boss_chrono_zero', f, chronoStarted.run, true);
      expect(solo).toBe('+40% · 9s');
      expect(coop).toBe(solo);
    } finally {
      nowSpy.mockRestore();
    }
  });
});

describe('Round 8 UI, Chrome visual, Shop, Drawer, LabMode & BoardView fixes', () => {
  it('1. LabBuildDrawer branchCorner is standalone (no right anchor stretch) and Super Crit >200% uses smooth formula', () => {
    const base = createLabRunForFighter('March Hare', 8101);
    const run: LabRunState = {
      ...base,
      weapons: ['keen-dagger'],
      weaponSlots: [{ uid: 'w0', id: 'keen-dagger', level: 5, evolvedBranch: 'A' }],
      evolvedWeapons: ['keen-dagger'],
      evolvedBranches: { 'keen-dagger': 'A' },
    };
    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={run} fight={null} onClose={noop} />));

    // Branch corner badge must NOT inherit right: -3 from s.count (which stretches 56px on RN Web and hides L5)
    const branchStyle = StyleSheet.flatten(drawer.getByTestId('lab-build-weapon-branch-keen-dagger').props.style);
    expect(branchStyle.position).toBe('absolute');
    expect(branchStyle.left).toBe(-3);
    expect(branchStyle.bottom).toBe(-4);
    expect(branchStyle.right).toBeUndefined();

    // keen-dagger:A Lv 5 (240% crit, critMult 2) displays 240% ×3.4! matching live rollCritHit (NOT ×3!)
    expect(collectText(drawer.getByTestId('lab-build-stat-crit'))).toContain('240%');
    expect(collectText(drawer.getByTestId('lab-build-stat-crit'))).toContain('×3.4!');
    drawer.unmount();
  });

  it('2. LabBuildDrawer distinguishes partially active Pure Optics relics and displays Avalanche Peak grown damage', () => {
    const base = createLabRunForFighter('Corgi', 8102);
    const run: LabRunState = {
      ...base,
      relics: ['pure-optics-rig', 'union-avalanche-peak', 'crit-shrapnel', 'copper-coil'],
      attrs: { ...base.attrs, bonusBaseDmg: 32 },
    };
    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={run} fight={null} onClose={noop} />));

    // Partially active relics stay non-dimmed in grid; fully paused copper-coil IS dimmed
    const avStyle = StyleSheet.flatten(drawer.getByTestId('lab-build-relic-union-avalanche-peak').props.style);
    const csStyle = StyleSheet.flatten(drawer.getByTestId('lab-build-relic-crit-shrapnel').props.style);
    const ccStyle = StyleSheet.flatten(drawer.getByTestId('lab-build-relic-copper-coil').props.style);
    expect(avStyle.opacity).toBeUndefined();
    expect(csStyle.opacity).toBeUndefined();
    expect(ccStyle.opacity).toBeLessThan(1);

    // Avalanche Peak shows non-dimmed "Blast paused · Pure Optics Rig" + "Grown all climb: +32 damage"
    fireEvent.press(drawer.getByTestId('lab-build-relic-union-avalanche-peak'));
    expect(collectText(drawer.getByTestId('lab-build-relic-paused-union-avalanche-peak'))).toBe('Blast paused · Pure Optics Rig');
    expect(collectText(drawer.getByTestId('lab-avalanche-peak-status'))).toBe('Grown all climb: +32 damage');

    // Crit Shrapnel shows non-dimmed "Blast paused · Pure Optics Rig"
    fireEvent.press(drawer.getByTestId('lab-build-relic-crit-shrapnel'));
    expect(collectText(drawer.getByTestId('lab-build-relic-paused-crit-shrapnel'))).toBe('Blast paused · Pure Optics Rig');

    // Copper Coil remains fully "Paused · Pure Optics Rig"
    fireEvent.press(drawer.getByTestId('lab-build-relic-copper-coil'));
    expect(collectText(drawer.getByTestId('lab-build-relic-paused-copper-coil'))).toBe('Paused · Pure Optics Rig');

    // More numbers includes Avalanche Peak +32
    fireEvent.press(drawer.getByTestId('lab-build-more-numbers'));
    expect(collectText(drawer.getByTestId('lab-build-stats'))).toContain('Avalanche Peak');
    expect(collectText(drawer.getByTestId('lab-build-stats'))).toContain('+32');
    drawer.unmount();
  });

  it('3. LabShopView pauses weapons, relics, and crafts uniformly under Pure Optics Rig and reports low hearts on Bone Dice Roll', () => {
    const started = startLabFloor({
      ...createLabRunForFighter('Orange Tabby', 8103),
      floor: 3,
      hearts: 9,
      maxHearts: 9,
      coins: 120,
      relics: ['pure-optics-rig'],
    });
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    const run: LabRunState = {
      ...won,
      pendingTreasure: null,
      hearts: 9,
      maxHearts: 9,
      coins: 120,
      attrs: { ...won.attrs, nextRelicDuplicate: 1 },
      shop: {
        ...won.shop!,
        offers: [
          { id: 'p0', kind: 'weapon', itemId: 'blast-powder', rarity: 2, price: 18, sold: false },
          { id: 'p1', kind: 'relic', itemId: 'union-nova-cannon', rarity: 4, price: 32, sold: false },
          { id: 'p2', kind: 'craft', itemId: 'craft-powder-3', rarity: 2, price: 25, sold: false },
        ],
      },
    };
    const onBuy = jest.fn();
    const onBuyHeart = jest.fn();
    const view = render(
      wrap(
        <LabShopView
          run={run}
          onboardingStage={3}
          onBuyOffer={onBuy}
          onBuyWithHeart={onBuyHeart}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );

    for (const i of [0, 1, 2]) {
      expect(collectText(view.getByTestId(`lab-shop-price-${i}`))).toBe('Paused');
      const card = view.getByTestId(`lab-shop-offer-${i}`);
      expect(card.props.accessibilityState?.disabled).toBe(true);
      expect(card.props.accessibilityLabel).toContain('paused by Pure Optics Rig');
      expect(view.queryByTestId(`lab-shop-dup-badge-${i}`)).toBeNull();
      expect(view.queryByTestId(`lab-shop-buy-heart-${i}`)).toBeNull();
      fireEvent.press(card);
    }
    expect(onBuy).not.toHaveBeenCalled();
    expect(onBuyHeart).not.toHaveBeenCalled();
    // Fight button does NOT claim "You can buy more!" when all remaining offers are paused
    expect(collectText(view.getByTestId('lab-shop-next-floor'))).not.toContain('You can buy more');
    view.unmount();

    // Bone Dice Roll at 1 heart includes "low hearts" in accessibilityLabel
    const boneLowRun: LabRunState = {
      ...run,
      hearts: 1,
      maxHearts: 5,
      relics: ['bone-dice'],
    };
    const vBone = render(
      wrap(
        <LabShopView
          run={boneLowRun}
          onboardingStage={3}
          onBuyOffer={noop}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );
    const rollBtn = vBone.getByTestId('lab-shop-reroll');
    expect(rollBtn.props.accessibilityState?.disabled).toBe(true);
    expect(rollBtn.props.accessibilityLabel).toMatch(/low hearts/i);
    vBone.unmount();
  });

  it('4. LabShopView Auto-Buy ledger labels Bone Dice free rolls and 0¢ heart-priced gifts with heart cost (never Free!)', () => {
    jest.useFakeTimers();
    try {
      const started = startLabFloor({
        ...createLabRunForFighter('Corgi', 8104),
        floor: 2,
        hearts: 7,
        maxHearts: 7,
        coins: 20,
        relics: ['bone-dice', 'lucky-bunny'],
      });
      const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
      const rollRun: LabRunState = {
        ...won,
        pendingTreasure: null,
        hearts: 7,
        maxHearts: 7,
        coins: 20,
        relics: ['bone-dice', 'lucky-bunny'],
        shop: {
          ...won.shop!,
          rerolls: 0,
          freeRerollsLeft: 1,
          offers: [
            { id: 'r0', kind: 'weapon', itemId: 'oil-canister', rarity: 1, price: 35, sold: false },
            { id: 'r1', kind: 'craft', itemId: 'craft-oil-3', rarity: 2, price: 35, sold: false },
            { id: 'r2', kind: 'craft', itemId: 'craft-powder-3', rarity: 2, price: 35, sold: false },
          ],
        },
      };
      const vRoll = render(
        wrap(
          <LabShopView
            run={rollRun}
            onboardingStage={3}
            onBuyOffer={noop}
            onToggleLock={noop}
            onReroll={noop}
            onOpenBuild={noop}
            onNextFloor={noop}
            onExit={noop}
          />
        )
      );
      fireEvent.press(vRoll.getByTestId('lab-shop-auto-buy'));
      const rollStallText = collectText(vRoll.getByTestId('lab-shop-view'));
      expect(rollStallText).toContain('Bone Dice Roll');
      expect(rollStallText).toContain('−1♥');
      expect(rollStallText).not.toContain('Free Roll');
      vRoll.unmount();

      // 0¢ Black Market gift with heart cost (`loaded-dice` = 1♥) must show −1♥ (not "Free!")
      const giftRun: LabRunState = {
        ...won,
        pendingTreasure: null,
        hearts: 7,
        maxHearts: 7,
        coins: 0,
        relics: ['black-market'],
        shop: {
          ...won.shop!,
          rerolls: 0,
          freeRerollsLeft: 0,
          offers: [
            { id: 'g0', kind: 'relic', itemId: 'loaded-dice', rarity: 3, price: 0, gift: true, sold: false },
            { id: 'g1', kind: 'craft', itemId: 'craft-oil-3', rarity: 2, price: 35, sold: false },
            { id: 'g2', kind: 'craft', itemId: 'craft-powder-3', rarity: 2, price: 35, sold: false },
          ],
        },
      };
      const vGift = render(
        wrap(
          <LabShopView
            run={giftRun}
            onboardingStage={3}
            onBuyOffer={noop}
            onToggleLock={noop}
            onReroll={noop}
            onOpenBuild={noop}
            onNextFloor={noop}
            onExit={noop}
          />
        )
      );
      fireEvent.press(vGift.getByTestId('lab-shop-auto-buy'));
      const giftStallText = collectText(vGift.getByTestId('lab-shop-view'));
      expect(giftStallText).toContain('−1♥');
      expect(giftStallText).not.toContain('Free!');
      vGift.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('5. boardViewOf hides oiledSlots under pure-optics-rig and LabMode scales snowball:B melt toast by evoBHitMult', () => {
    const base = createLabRunForFighter('Corgi', 8105);
    const started = startLabFloor(base);
    const fightWithOil = { ...started.fight, oiledSlots: [0, 3, 7] };
    expect(boardViewOf(started.run, fightWithOil).oiledSlots).toEqual([0, 3, 7]);
    expect(boardViewOf({ ...started.run, relics: ['pure-optics-rig'] }, fightWithOil).oiledSlots).toBeUndefined();

    // LabMode snowball:B (Glacier Crush Lv 5, ×2.7) mistake melt toast reports −135 damage (270 -> 135), not raw −50
    jest.useFakeTimers();
    try {
      const snowRun: LabRunState = {
        ...createLabRunForFighter('Panda', 8106),
        hearts: 5,
        maxHearts: 5,
        weapons: ['snowball'],
        weaponSlots: [{ uid: 'w0', id: 'snowball', level: 5, evolvedBranch: 'B' }],
        evolvedWeapons: ['snowball'],
        evolvedBranches: { snowball: 'B' },
        attrs: { ...createLabRunForFighter('Panda', 8106).attrs, snowballDmg: 100 },
      };
      const snowFight = startLabFloor(snowRun);
      // Craft 3 guaranteed non-Set cards on slots 0, 1, 2 (2 red ovals + 1 green oval on color+shape+number floor)
      const board = snowFight.fight.board.map((c, idx) =>
        idx === 0
          ? { ...c, color: 'red' as const, shape: 'oval' as const, number: 1 as const, shading: 'solid' as const, isWild: false, wildMask: undefined, material: 'paper' as const }
          : idx === 1
            ? { ...c, color: 'red' as const, shape: 'oval' as const, number: 1 as const, shading: 'solid' as const, isWild: false, wildMask: undefined, material: 'paper' as const }
            : idx === 2
              ? { ...c, color: 'green' as const, shape: 'oval' as const, number: 1 as const, shading: 'solid' as const, isWild: false, wildMask: undefined, material: 'paper' as const }
              : c
      );
      const mode = render(
        wrap(
          <LabMode
            onExit={noop}
            devBoot={{
              run: snowFight.run,
              fight: { ...snowFight.fight, board, shields: 0 },
            }}
          />
        )
      );
      const c0 = mode.getAllByTestId('card-oval-red-1-solid')[0];
      const c1 = mode.getAllByTestId('card-oval-red-1-solid')[1];
      const c2 = mode.getAllByTestId('card-oval-green-1-solid')[0];
      act(() => {
        fireEvent(c0, 'pressIn');
        fireEvent(c1, 'pressIn');
        fireEvent(c2, 'pressIn');
        jest.advanceTimersByTime(400);
      });
      const text = collectText(mode.getByTestId('lab-fight-screen'));
      expect(text).toContain('Glacier Crush melts: −135 damage');
      expect(text).not.toContain('−50 damage');
      mode.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('6. LabMode displays traitShiftBanner when a reactive Phoenix Feather wipe triggers Boss Mid-Fight Trait Shift', () => {
    jest.useFakeTimers();
    try {
      const baseRun: LabRunState = {
        ...createLabRunForFighter('Panda', 8107),
        floor: 6,
        hearts: 1,
        maxHearts: 5,
        relics: ['phoenix-feather'],
      };
      const started = startLabFloor(baseRun);
      const shiftAt = started.fight.enemy.shiftAtHpPct ?? 0.5;
      // Start 50 HP above the Boss shift threshold so Phoenix Feather's reactive wipe crosses into Phase-2 Trait Shift
      const preShiftHp = Math.min(started.fight.foeMaxHp, Math.floor(started.fight.foeMaxHp * shiftAt) + 50);
      const board = started.fight.board.map((c, idx) =>
        idx === 0
          ? { ...c, color: 'red' as const, shape: 'oval' as const, number: 1 as const, shading: 'solid' as const, isWild: false, wildMask: undefined, material: 'paper' as const }
          : idx === 1
            ? { ...c, color: 'red' as const, shape: 'oval' as const, number: 1 as const, shading: 'solid' as const, isWild: false, wildMask: undefined, material: 'paper' as const }
            : idx === 2
              ? { ...c, color: 'green' as const, shape: 'oval' as const, number: 1 as const, shading: 'solid' as const, isWild: false, wildMask: undefined, material: 'paper' as const }
              : c
      );
      const mode = render(
        wrap(
          <LabMode
            onExit={noop}
            devBoot={{
              run: started.run,
              fight: { ...started.fight, board, shields: 0, foeHp: preShiftHp, traitShifted: false },
            }}
          />
        )
      );
      const c0 = mode.getAllByTestId('card-oval-red-1-solid')[0];
      const c1 = mode.getAllByTestId('card-oval-red-1-solid')[1];
      const c2 = mode.getAllByTestId('card-oval-green-1-solid')[0];
      act(() => {
        fireEvent(c0, 'pressIn');
        fireEvent(c1, 'pressIn');
        fireEvent(c2, 'pressIn');
        jest.advanceTimersByTime(400);
      });
      const text = collectText(mode.getByTestId('lab-fight-screen'));
      expect(text).toContain(started.fight.enemy.shiftBanner ?? 'The traits changed!');
      // Once traitShiftNotice finishes its 2600ms window, the 3200ms Phoenix revive toast remains visible cleanly
      act(() => { jest.advanceTimersByTime(2700); });
      expect(collectText(mode.getByTestId('lab-fight-screen'))).toContain('Phoenix Feather: back with 1 heart!');
      mode.unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Round 9 UI, landscape Shop, Pure Optics parity, Back handlers & BoardView fixes', () => {
  const shopRunWith = (seed: number, over: Partial<LabRunState>, offers: NonNullable<LabRunState['shop']>['offers']): LabRunState => {
    const started = startLabFloor({ ...createLabRunForFighter('Corgi', seed), floor: 3, hearts: 6, maxHearts: 6, coins: 40 });
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    return { ...won, pendingTreasure: null, hearts: 6, maxHearts: 6, coins: 40, ...over, shop: { ...won.shop!, offers } };
  };
  const shopView = (run: LabRunState, extra: Partial<React.ComponentProps<typeof LabShopView>> = {}) =>
    render(
      wrap(
        <LabShopView run={run} onboardingStage={3} onBuyOffer={noop} onToggleLock={noop} onReroll={noop} onOpenBuild={noop} onNextFloor={noop} onExit={noop} {...extra} />
      )
    );

  it('1. LabShopView lays landscape-phone offers out two by two (never 4 crushed columns) with room under Roll', () => {
    const dimSpy = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 667, height: 375, scale: 2, fontScale: 1 });
    try {
      const run = shopRunWith(9101, {}, [
        { id: 'l0', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 18, sold: false },
        { id: 'l1', kind: 'weapon', itemId: 'blast-powder', rarity: 2, price: 18, sold: false },
        { id: 'l2', kind: 'relic', itemId: 'gilded-ember', rarity: 2, price: 24, sold: false },
        { id: 'l3', kind: 'craft', itemId: 'craft-powder-3', rarity: 2, price: 25, sold: false },
      ]);
      const view = shopView(run);
      for (const i of [0, 1, 2, 3]) {
        const slot = StyleSheet.flatten(view.getByTestId(`lab-shop-offer-slot-${i}`).props.style);
        expect(slot.width).toBe('48.5%');
        expect(slot.flexGrow).toBe(0);
        expect(slot.flex).toBeUndefined();
        expect(view.getByTestId(`lab-shop-offer-${i}`)).toBeTruthy();
      }
      expect(view.getByTestId('lab-shop-reroll')).toBeTruthy();
      view.unmount();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('2. LabShopView pauses dead Tar Detonator, hides Lock on paused/dead/maxed offers, aligns Master Anvil, and never shows a heart price with Low hearts', () => {
    const offers: NonNullable<LabRunState['shop']>['offers'] = [
      { id: 't0', kind: 'relic', itemId: 'tar-detonator', rarity: 2, price: 99, sold: false },
      { id: 't1', kind: 'relic', itemId: 'master-anvil', rarity: 3, price: 99, sold: false },
      { id: 't2', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 99, sold: false },
    ];
    const run = shopRunWith(9102, {
      relics: ['pure-optics-rig'],
      weapons: ['magnet'],
      weaponSlots: [{ uid: 'w0', id: 'magnet', level: 2 }],
      evolvedWeapons: [],
      evolvedBranches: {},
      freeEvoTokens: 1,
    }, offers);
    const view = shopView(run);
    // Tar Detonator without a non-Blast Sticky payoff is as dead as the Build Drawer says
    expect(collectText(view.getByTestId('lab-shop-price-0'))).toBe('Paused');
    expect(view.queryByTestId('lab-shop-lock-0')).toBeNull();
    // 1 unevolved weapon and 1 free Evolution already waiting: Master's Anvil would be an unspendable spark
    expect(collectText(view.getByTestId('lab-shop-price-1'))).toBe('Evolve first');
    expect(view.getByTestId('lab-shop-offer-1').props.accessibilityLabel).toContain('use your free Evolution first');
    expect(view.queryByTestId('lab-shop-lock-1')).toBeNull();
    // A healthy offer can still be locked, and the Lock Spotlight points at it (not at the paused ones before it)
    expect(view.getByTestId('lab-shop-lock-2')).toBeTruthy();
    view.unmount();

    // A Sticky payoff wakes Tar Detonator back up
    const woke = shopView({ ...run, relics: ['pure-optics-rig', 'amber-hammer'] });
    expect(collectText(woke.getByTestId('lab-shop-price-0'))).not.toBe('Paused');
    expect(woke.getByTestId('lab-shop-lock-0')).toBeTruthy();
    woke.unmount();

    // Locked offers can always be unlocked, even once paused
    const lockedRun = { ...run, shop: { ...run.shop!, offers: run.shop!.offers.map((o, i) => (i === 0 ? { ...o, locked: true } : o)) } };
    const lockedView = shopView(lockedRun);
    expect(lockedView.getByTestId('lab-shop-lock-0')).toBeTruthy();
    lockedView.unmount();

    // Black Market 0¢ heart-priced gift at low hearts: only the "Low hearts" word, never a clipped heart price beside it
    const giftRun = shopRunWith(9103, { hearts: 1, maxHearts: 1, relics: ['black-market'] }, [
      { id: 'g0', kind: 'relic', itemId: 'loaded-dice', rarity: 3, price: 0, gift: true, sold: false },
      { id: 'g1', kind: 'craft', itemId: 'craft-oil-3', rarity: 2, price: 35, sold: false },
      { id: 'g2', kind: 'craft', itemId: 'craft-powder-3', rarity: 2, price: 35, sold: false },
    ]);
    const giftView = shopView(giftRun);
    const giftPrice = collectText(giftView.getByTestId('lab-shop-price-0'));
    expect(giftPrice).toContain('Low hearts');
    expect(giftPrice).not.toContain('♥');
    giftView.unmount();
  });

  it('3. LabShopView notes page and LabTreasureChestModal share Android Back parity; Chest pauses Pure Optics choices and aligns Master Anvil', () => {
    const origOS = Platform.OS;
    const listeners: (() => boolean | null | undefined)[] = [];
    const backSpy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_evt, cb) => {
      listeners.push(cb);
      return { remove: jest.fn() };
    });
    jest.useFakeTimers();
    try {
      (Platform as { OS: string }).OS = 'android';
      const run = shopRunWith(9104, { coins: 80, relics: [] }, [
        { id: 'n0', kind: 'weapon', itemId: 'prismatic-ray', rarity: 1, price: 10, sold: false },
        { id: 'n1', kind: 'craft', itemId: 'craft-oil-3', rarity: 2, price: 10, sold: false },
        { id: 'n2', kind: 'craft', itemId: 'craft-powder-3', rarity: 2, price: 10, sold: false },
      ]);
      const onBuy = jest.fn();
      const view = shopView(run, { onBuyOffer: onBuy });
      fireEvent.press(view.getByTestId('lab-shop-auto-buy'));
      act(() => { jest.advanceTimersByTime(10000); });
      const before = listeners.length;
      fireEvent.press(view.getByTestId('lab-stall-note-open'));
      // The notes page owns Android Back now: it closes the page instead of leaving the climb
      expect(listeners.length).toBeGreaterThan(before);
      let handled: boolean | null | undefined;
      act(() => { handled = listeners[listeners.length - 1](); });
      expect(handled).toBe(true);
      view.unmount();
    } finally {
      jest.useRealTimers();
      (Platform as { OS: string }).OS = origOS;
      backSpy.mockRestore();
    }

    const chest: LabPendingTreasureChest = {
      id: 'r9-optics',
      floor: 4,
      slotIndex: 2,
      peakRarity: 3,
      skipCoins: 25,
      choices: [
        { id: 'c0', kind: 'weapon', itemId: 'blast-powder', rarity: 2 },
        { id: 'c1', kind: 'relic', itemId: 'master-anvil', rarity: 3 },
        { id: 'c2', kind: 'relic', itemId: 'tar-detonator', rarity: 2 },
      ],
    };
    const chestRun: LabRunState = {
      ...createLabRunForFighter('Panda', 9105),
      floor: 4,
      relics: ['pure-optics-rig'],
      weapons: ['magnet'],
      weaponSlots: [{ uid: 'w0', id: 'magnet', level: 2 }],
      evolvedWeapons: [],
      evolvedBranches: {},
      freeEvoTokens: 1,
    };
    const onClaim = jest.fn();
    const c = render(wrap(<LabTreasureChestModal chest={chest} run={chestRun} onClaimChoice={onClaim} onSkipForCoins={noop} />));
    for (const i of [0, 1, 2]) fireEvent.press(c.getByTestId(`lab-treasure-choice-${i}`));
    expect(onClaim).not.toHaveBeenCalled();
    const text = collectText(c.getByTestId('lab-treasure-choice-0'));
    expect(text).toContain('Paused');
    expect(c.getByTestId('lab-treasure-choice-0').props.accessibilityLabel).toContain('paused by Pure Optics Rig');
    expect(collectText(c.getByTestId('lab-treasure-choice-1'))).toContain('Evolve first');
    expect(collectText(c.getByTestId('lab-treasure-choice-2'))).toContain('Paused');
    c.unmount();
  });

  it('4. LabBuildDrawer shows partial Pure Optics pills on Blast-hybrid relics, live Tar Detonator, banked Smelter\'s Echo and half-paused weapons', () => {
    const base = createLabRunForFighter('Panda', 9106);
    const run: LabRunState = {
      ...base,
      weapons: ['snowball'],
      weaponSlots: [{ uid: 'w0', id: 'snowball', level: 3, evolvedBranch: 'A' }],
      evolvedWeapons: ['snowball'],
      evolvedBranches: { snowball: 'A' },
      relics: ['pure-optics-rig', 'chroma-supernova', 'jackpot-crown', 'bolt-surge', 'tar-detonator', 'amber-hammer', 'smelters-echo'],
      attrs: { ...base.attrs, smeltersEchoPct: 15 },
    };
    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={run} fight={null} onClose={noop} />));
    // Snowball A: its Blast rests, the rest of it keeps working (non-dimmed pill)
    expect(collectText(drawer.getByTestId('lab-build-weapon-partial-paused-snowball'))).toBe('Blast paused · Pure Optics Rig');
    expect(drawer.getByTestId('lab-build-weapon-snowball').props.accessibilityLabel).toContain('Blast paused by Pure Optics Rig');
    for (const id of ['chroma-supernova', 'jackpot-crown', 'bolt-surge', 'tar-detonator']) {
      expect(StyleSheet.flatten(drawer.getByTestId(`lab-build-relic-${id}`).props.style).opacity).toBeUndefined();
      fireEvent.press(drawer.getByTestId(`lab-build-relic-${id}`));
      expect(collectText(drawer.getByTestId(`lab-build-relic-paused-${id}`))).toBe('Blast paused · Pure Optics Rig');
    }
    expect(StyleSheet.flatten(drawer.getByTestId('lab-build-relic-smelters-echo').props.style).opacity).toBeUndefined();
    fireEvent.press(drawer.getByTestId('lab-build-relic-smelters-echo'));
    expect(collectText(drawer.getByTestId('lab-build-relic-paused-smelters-echo'))).toBe('Fire paused · Pure Optics Rig');
    expect(collectText(drawer.getByTestId('lab-smelters-echo-status'))).toBe('Grown all climb: +15% Echo');
    drawer.unmount();

    // Without a Sticky payoff or a banked Echo, both stay fully paused (dimmed)
    const deadRun: LabRunState = { ...run, relics: ['pure-optics-rig', 'tar-detonator', 'smelters-echo'], attrs: { ...base.attrs, smeltersEchoPct: 0 } };
    const dead = render(wrap(<LabBuildDrawer visible initialTab="build" run={deadRun} fight={null} onClose={noop} />));
    for (const id of ['tar-detonator', 'smelters-echo']) {
      expect(StyleSheet.flatten(dead.getByTestId(`lab-build-relic-${id}`).props.style).opacity).toBeLessThan(1);
      fireEvent.press(dead.getByTestId(`lab-build-relic-${id}`));
      expect(collectText(dead.getByTestId(`lab-build-relic-paused-${id}`))).toBe('Paused · Pure Optics Rig');
    }
    dead.unmount();
  });

  it('5. LabBuildDrawer surfaces Horizon Monolith Sticky progress and a primed Joker\'s Deal', () => {
    const base = createLabRunForFighter('Panda', 9107);
    const horizonRun = {
      ...base,
      weapons: ['field-stone'],
      weaponSlots: [{ uid: 'w0', id: 'field-stone', level: 2, evolvedBranch: 'B' as const }],
      evolvedWeapons: ['field-stone'],
      evolvedBranches: { 'field-stone': 'B' as const },
      horizonStickyCleared: 7,
    } as LabRunState;
    const h = render(wrap(<LabBuildDrawer visible initialTab="build" run={horizonRun} fight={null} onClose={noop} />));
    // 7 cleared: 1 on the way to the next 3, two rewards of Lv 2's +8% already gained
    expect(collectText(h.getByTestId('lab-horizon-status'))).toBe('1/3 Sticky cleared (+16% gained all climb)');
    h.unmount();

    const jokerRun: LabRunState = {
      ...base,
      weapons: ['wild-card'],
      weaponSlots: [{ uid: 'w0', id: 'wild-card', level: 3, evolvedBranch: 'B' }],
      evolvedWeapons: ['wild-card'],
      evolvedBranches: { 'wild-card': 'B' },
    };
    const started = startLabFloor(jokerRun);
    const idle = render(wrap(<LabBuildDrawer visible initialTab="build" run={started.run} fight={started.fight} onClose={noop} />));
    expect(idle.queryByTestId('lab-joker-primed')).toBeNull();
    idle.unmount();
    const primedFight = { ...started.fight, wildJokerNextDouble: true } as typeof started.fight;
    const primed = render(wrap(<LabBuildDrawer visible initialTab="build" run={started.run} fight={primedFight} onClose={noop} />));
    expect(collectText(primed.getByTestId('lab-joker-primed'))).toBe('Ready: ×2.7 on your next non-Wild Match!');
    primed.unmount();
  });

  it('6. LabEvoModal never offers a Pure-Optics-paused weapon and flags half-paused branches', () => {
    const base = createLabRunForFighter('Panda', 9108);
    const run: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'snowball'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 2 },
        { uid: 'w1', id: 'snowball', level: 2 },
      ],
      evolvedWeapons: [],
      evolvedBranches: {},
      relics: ['pure-optics-rig'],
      freeEvoTokens: 1,
    };
    const onPick = jest.fn();
    const evo = render(wrap(<LabEvoModal run={run} onPickBranch={onPick} onDismiss={noop} />));
    expect(evo.queryByTestId('lab-evo-weapon-blast-powder')).toBeNull();
    expect(evo.queryByTestId('lab-evolve-blast-powder')).toBeNull();
    expect(evo.getByTestId('lab-evolve-snowball')).toBeTruthy();
    expect(collectText(evo.getByTestId('lab-evolve-partial-paused-snowball-A'))).toBe('Blast paused · Pure Optics Rig');
    expect(evo.queryByTestId('lab-evolve-partial-paused-snowball-B')).toBeNull();
    evo.unmount();
  });

  it('7. boardViewOf hides deck Oil stamps under pure-optics-rig (same board, same cards) while Powder Mines keep their picture', () => {
    const started = startLabFloor(createLabRunForFighter('Corgi', 9109));
    const board = started.fight.board.map((c, i) => (i === 0 ? { ...c, stamps: ['oil' as const, 'powder' as const] } : i === 1 ? { ...c, stamps: ['oil' as const] } : c));
    const fight = { ...started.fight, board };
    expect(boardViewOf(started.run, fight).cards).toBe(board);
    const opticsRun = { ...started.run, relics: ['pure-optics-rig'] };
    const view = boardViewOf(opticsRun, fight);
    expect(view.cards?.[0].stamps).toEqual(['powder']);
    expect(view.cards?.[1].stamps).toEqual([]);
    expect(view.cards?.[2]).toBe(board[2]);
    // The same board never makes new cards twice
    expect(boardViewOf(opticsRun, fight).cards).toBe(view.cards);
  });

  it('8. LabGroupPhoto registers Android Back handler to close the photo without leaving the summit', () => {
    const origOS = Platform.OS;
    const listeners: (() => boolean | null | undefined)[] = [];
    const backSpy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_evt, cb) => {
      listeners.push(cb);
      return { remove: jest.fn() };
    });
    const onClose = jest.fn();
    try {
      (Platform as { OS: string }).OS = 'android';
      const photo = render(
        wrap(
          <LabGroupPhoto
            visible
            won
            subtitle="Floor 6"
            topInset={0}
            bottomInset={0}
            onClose={onClose}
            stories={[{ id: 'p1', name: 'Panda', hero: 'Panda', isLocal: true, color: '#F59E0B', stats: { totalDamage: 500, mistakes: 0 }, titleId: 't1', title: 'Top Climber', icon: 'lorc/crown', accent: '#F59E0B', line: 'Carried the team' }]}
          />
        )
      );
      expect(listeners.length).toBeGreaterThan(0);
      act(() => { expect(listeners[listeners.length - 1]()).toBe(true); });
      expect(onClose).toHaveBeenCalledTimes(1);
      photo.unmount();
    } finally {
      (Platform as { OS: string }).OS = origOS;
      backSpy.mockRestore();
    }
  });
});

describe('Round 10 UI, Pure Optics partial-pause offers, Evo guard & Build Drawer fixes', () => {
  const shopRunWith = (seed: number, over: Partial<LabRunState>, offers: NonNullable<LabRunState['shop']>['offers']): LabRunState => {
    const started = startLabFloor({ ...createLabRunForFighter('Corgi', seed), floor: 3, hearts: 6, maxHearts: 6, coins: 80 });
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    return { ...won, pendingTreasure: null, hearts: 6, maxHearts: 6, coins: 80, ...over, shop: { ...won.shop!, offers } };
  };

  it('1. LabMode, LabShopView & LabEvoModal never open a blank Evo modal when only Pure-Optics-paused weapons are unevolved', () => {
    const pausedOnlyRun = shopRunWith(10101, {
      relics: ['pure-optics-rig'],
      weapons: ['blast-powder', 'flint-spark'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 2 },
        { uid: 'w1', id: 'flint-spark', level: 2 },
      ],
      evolvedWeapons: [],
      evolvedBranches: {},
      freeEvoTokens: 1,
    }, [
      { id: 'o0', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 20, sold: false },
      { id: 'o1', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 20, sold: false },
      { id: 'o2', kind: 'relic', itemId: 'optic-focus', rarity: 2, price: 24, sold: false },
    ]);

    const mode = render(wrap(<LabMode onExit={noop} devBoot={{ run: pausedOnlyRun, fight: null }} />));
    expect(mode.queryByTestId('lab-evo-window')).toBeNull();
    expect(mode.getByTestId('lab-shop-view')).toBeTruthy();
    expect(mode.queryByTestId('lab-shop-open-evo')).toBeNull();
    mode.unmount();

    // With one non-paused unevolved weapon (snowball), LabMode opens LabEvoModal showing only snowball
    const mixedRun: LabRunState = {
      ...pausedOnlyRun,
      weapons: ['blast-powder', 'snowball'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 2 },
        { uid: 'w1', id: 'snowball', level: 2 },
      ],
    };
    const mixedMode = render(wrap(<LabMode onExit={noop} devBoot={{ run: mixedRun, fight: null }} />));
    expect(mixedMode.getByTestId('lab-evo-window')).toBeTruthy();
    expect(mixedMode.queryByTestId('lab-evo-weapon-blast-powder')).toBeNull();
    expect(mixedMode.getByTestId('lab-evolve-snowball')).toBeTruthy();
    expect(collectText(mixedMode.getByTestId('lab-evolve-partial-paused-snowball-A'))).toBe('Blast paused · Pure Optics Rig');
    mixedMode.unmount();
  });

  it('2. getPureOpticsPartialPauseLabel & LabShopView render compact partial-pause pills and a11y notes on buyable offers', () => {
    const base = createLabRunForFighter('Corgi', 10102);
    const noOptics: LabRunState = { ...base, relics: [] };
    expect(getPureOpticsPartialPauseLabel(noOptics, 'weapon', 'trash-compactor', null)).toBeNull();

    const opticsRun: LabRunState = {
      ...base,
      relics: ['pure-optics-rig', 'amber-hammer'],
      attrs: { ...base.attrs, smeltersEchoPct: 12 },
    };
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'weapon', 'snowball', 'A')).toBe('Blast paused · Pure Optics Rig');
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'weapon', 'snowball', 'B')).toBeNull();
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'weapon', 'aegis-ward', 'B')).toBe('Blast paused · Pure Optics Rig');
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'weapon', 'aegis-ward', 'A')).toBeNull();
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'weapon', 'trash-compactor', null)).toBe('Blast paused · Pure Optics Rig');
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'weapon', 'prism-compass', null)).toBe('Blast paused · Pure Optics Rig');
    for (const id of ['union-avalanche-peak', 'crit-shrapnel', 'chroma-supernova', 'jackpot-crown', 'bolt-surge', 'tar-detonator']) {
      expect(getPureOpticsPartialPauseLabel(opticsRun, 'relic', id)).toBe('Blast paused · Pure Optics Rig');
    }
    expect(getPureOpticsPartialPauseLabel(opticsRun, 'relic', 'smelters-echo')).toBe('Fire paused · Pure Optics Rig');
    expect(getPureOpticsPartialPauseLabel({ ...opticsRun, relics: ['pure-optics-rig'], attrs: { ...base.attrs, smeltersEchoPct: 0 } }, 'relic', 'tar-detonator')).toBeNull();
    expect(getPureOpticsPartialPauseLabel({ ...opticsRun, relics: ['pure-optics-rig'], attrs: { ...base.attrs, smeltersEchoPct: 0 } }, 'relic', 'smelters-echo')).toBeNull();

    // Live Shop offers for Snowball A upgrade, Trash Compactor, and active Tar Detonator / Bolt Surge / Jackpot Crown show partial-pause pill
    const shopRun = shopRunWith(10103, {
      hearts: 6,
      maxHearts: 6,
      relics: ['pure-optics-rig', 'amber-hammer'],
      weapons: ['snowball', 'aegis-ward'],
      weaponSlots: [
        { uid: 'w0', id: 'snowball', level: 2, evolvedBranch: 'A' },
        { uid: 'w1', id: 'aegis-ward', level: 2, evolvedBranch: 'B' },
      ],
      evolvedWeapons: ['snowball', 'aegis-ward'],
      evolvedBranches: { snowball: 'A', 'aegis-ward': 'B' },
    }, [
      { id: 's0', kind: 'weapon', itemId: 'snowball', rarity: 2, price: 20, sold: false },
      { id: 's1', kind: 'weapon', itemId: 'trash-compactor', rarity: 2, price: 22, sold: false },
      { id: 's2', kind: 'relic', itemId: 'tar-detonator', rarity: 2, price: 24, sold: false },
      { id: 's3', kind: 'relic', itemId: 'bolt-surge', rarity: 2, price: 24, sold: false },
    ]);
    const view = render(
      wrap(
        <LabShopView
          run={shopRun}
          onboardingStage={3}
          onBuyOffer={noop}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );
    for (const i of [0, 1, 2, 3]) {
      expect(collectText(view.getByTestId(`lab-shop-partial-paused-${i}`))).toBe('Blast paused · Pure Optics Rig');
      expect(view.getByTestId(`lab-shop-offer-${i}`).props.accessibilityLabel).toContain('Blast paused by Pure Optics Rig');
    }
    view.unmount();

    // Fully paused (blast-powder), sold, or unaffected (prismatic-ray) offers never show the partial-pause pill
    const cleanRun = shopRunWith(10104, {
      relics: ['pure-optics-rig', 'amber-hammer'],
    }, [
      { id: 'c0', kind: 'weapon', itemId: 'blast-powder', rarity: 2, price: 20, sold: false },
      { id: 'c1', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 20, sold: false },
      { id: 'c2', kind: 'relic', itemId: 'chroma-supernova', rarity: 3, price: 28, sold: true },
    ]);
    const cleanView = render(
      wrap(
        <LabShopView
          run={cleanRun}
          onboardingStage={3}
          onBuyOffer={noop}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );
    for (const i of [0, 1, 2]) {
      expect(cleanView.queryByTestId(`lab-shop-partial-paused-${i}`)).toBeNull();
    }
    cleanView.unmount();
  });

  it('3. LabBuildDrawer wires slotUnderstudy.text to a11y, reads exact horizonStickyDmgPct, and renders Match-0 reactive DamageStory', () => {
    const base = createLabRunForFighter('Panda', 10105);
    // (a) Understudy a11y reflects slotUnderstudy.text both when warning in slot 0 and when copying a neighbor
    const usWarnRun: LabRunState = {
      ...base,
      weapons: ['understudy', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w0', id: 'understudy', level: 1 },
        { uid: 'w1', id: 'prismatic-ray', level: 1 },
      ],
    };
    const warnDrawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={usWarnRun} fight={null} onClose={noop} />));
    expect(warnDrawer.getByTestId('lab-build-weapon-understudy').props.accessibilityLabel).toContain('MOVE RIGHT TO COPY A WEAPON');
    warnDrawer.unmount();

    const usCopyRun: LabRunState = {
      ...base,
      weapons: ['prismatic-ray', 'understudy'],
      weaponSlots: [
        { uid: 'w0', id: 'prismatic-ray', level: 1 },
        { uid: 'w1', id: 'understudy', level: 1 },
      ],
    };
    const copyDrawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={usCopyRun} fight={null} onClose={noop} />));
    expect(copyDrawer.getByTestId('lab-build-weapon-understudy').props.accessibilityLabel).toContain('COPIES Prismatic Ray');
    copyDrawer.unmount();

    // (b) Horizon Monolith reads exact banked horizonStickyDmgPct (10% banked at Lv 1 w/ Iron Bamboo, now Lv 5) instead of recomputing 28%
    const horizonRun = {
      ...base,
      weapons: ['field-stone'],
      weaponSlots: [{ uid: 'w0', id: 'field-stone', level: 5, evolvedBranch: 'B' as const }],
      evolvedWeapons: ['field-stone'],
      evolvedBranches: { 'field-stone': 'B' as const },
      horizonStickyCleared: 4,
      horizonStickyDmgPct: 10,
    } as LabRunState;
    const hDrawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={horizonRun} fight={null} onClose={noop} />));
    expect(collectText(hDrawer.getByTestId('lab-horizon-status'))).toBe('1/3 Sticky cleared (+10% gained all climb)');
    hDrawer.unmount();

    // (c) DamageTab passes sourceDamage to buildLabFloorDamageStory and renders <BattleDamageStory> even on Match-0 reactive Phoenix kills
    const phoenixStart = startLabFloor({ ...base, relics: ['phoenix-feather'] });
    const reactiveFight = {
      ...phoenixStart.fight,
      matchHistory: [],
      damageDealt: 108,
      sourceDamage: { 'relic:phoenix-feather': 108 },
    };
    const storySpy = jest.spyOn(damageStoryMod, 'buildLabFloorDamageStory').mockReturnValue({
      totalDamage: 108,
      durationMs: 4000,
      xAxisMode: 'time',
      sources: [
        {
          id: 'lab_relic:phoenix-feather',
          name: 'Phoenix Feather',
          kind: 'bonus',
          icon: 'lorc/feather',
          color: '#EF4444',
          totalDamage: 108,
          share: 1,
          hits: 1,
          biggestHit: 108,
          cumulative: [0, 108],
        },
      ],
      chartSources: [
        {
          id: 'lab_relic:phoenix-feather',
          name: 'Phoenix Feather',
          kind: 'bonus',
          icon: 'lorc/feather',
          color: '#EF4444',
          totalDamage: 108,
          share: 1,
          hits: 1,
          biggestHit: 108,
          cumulative: [0, 108],
        },
      ],
      points: [
        { tMs: 0, label: 'Start', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 4000, label: 'Reactive', totalCumulative: 108, stepDamage: 108, peakSourceId: 'lab_relic:phoenix-feather' },
      ],
      headline: 'Phoenix Feather did the most: 100% of your damage.',
      crescendoBeats: [],
    });
    try {
      const dmgDrawer = render(
        wrap(<LabBuildDrawer visible initialTab="breakdown" run={phoenixStart.run} fight={reactiveFight} onClose={noop} />)
      );
      expect(storySpy).toHaveBeenCalledWith(
        phoenixStart.run,
        [],
        reactiveFight.floor,
        reactiveFight.enemy.name,
        { 'relic:phoenix-feather': 108 }
      );
      expect(dmgDrawer.getByTestId('lab-damage-story')).toBeTruthy();
      expect(dmgDrawer.queryByTestId('lab-match-receipt')).toBeNull();
      dmgDrawer.unmount();
    } finally {
      storySpy.mockRestore();
    }
  });
});

describe('Round 11 UI, Master Anvil Pure Optics label & Dare Chest demo scene fixes', () => {
  const shopRunWith = (seed: number, over: Partial<LabRunState>, offers: NonNullable<LabRunState['shop']>['offers']): LabRunState => {
    const started = startLabFloor({ ...createLabRunForFighter('Corgi', seed), floor: 3, hearts: 6, maxHearts: 6, coins: 120 });
    const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    return { ...won, pendingTreasure: null, hearts: 6, maxHearts: 6, coins: 120, ...over, shop: { ...won.shop!, offers } };
  };
  const renderShop = (run: LabRunState, onBuyOffer = noop) =>
    render(
      wrap(
        <LabShopView
          run={run}
          onboardingStage={3}
          onBuyOffer={onBuyOffer}
          onToggleLock={noop}
          onReroll={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );

  it('1. LabShopView labels master-anvil "Paused" when all remaining unevolved weapons are Optics-paused, keeping "All evolved" and "Evolve first" accurate', () => {
    const offers: NonNullable<LabRunState['shop']>['offers'] = [
      { id: 'm0', kind: 'relic', itemId: 'master-anvil', rarity: 4, price: 45, sold: false },
      { id: 'm1', kind: 'relic', itemId: 'hot-spot', rarity: 2, price: 20, sold: false },
      { id: 'm2', kind: 'weapon', itemId: 'prismatic-ray', rarity: 2, price: 20, sold: false },
    ];

    // Only unevolved Optics-paused weapon owned -> Paused (paused by Pure Optics Rig)
    const pausedOnlyRun = shopRunWith(11101, {
      relics: ['pure-optics-rig'],
      weapons: ['blast-powder'],
      weaponSlots: [{ uid: 'w0', id: 'blast-powder', level: 1 }],
      evolvedWeapons: [],
      evolvedBranches: {},
      freeEvoTokens: 0,
    }, offers);
    const onBuy = jest.fn();
    const v1 = renderShop(pausedOnlyRun, onBuy);
    const anvil1 = v1.getByTestId('lab-shop-offer-0');
    expect(collectText(v1.getByTestId('lab-shop-price-0'))).toBe('Paused');
    expect(anvil1.props.accessibilityLabel).toContain('paused by Pure Optics Rig');
    expect(anvil1.props.accessibilityLabel).not.toContain('all weapons already evolved');
    expect(anvil1.props.accessibilityState?.disabled).toBe(true);
    expect(v1.queryByTestId('lab-shop-lock-0')).toBeNull();
    fireEvent.press(anvil1);
    expect(onBuy).not.toHaveBeenCalled();
    v1.unmount();

    // Mixed belt: non-paused weapon evolved + Optics-paused weapon still unevolved -> still Paused
    const mixedPausedRun: LabRunState = {
      ...pausedOnlyRun,
      weapons: ['blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1 },
        { uid: 'w1', id: 'prismatic-ray', level: 2, evolvedBranch: 'A' },
      ],
      evolvedWeapons: ['prismatic-ray'],
      evolvedBranches: { 'prismatic-ray': 'A' },
    };
    const v2 = renderShop(mixedPausedRun, onBuy);
    expect(collectText(v2.getByTestId('lab-shop-price-0'))).toBe('Paused');
    expect(v2.getByTestId('lab-shop-offer-0').props.accessibilityLabel).toContain('paused by Pure Optics Rig');
    v2.unmount();

    // All owned weapons genuinely evolved -> All evolved
    const allEvolvedRun: LabRunState = {
      ...mixedPausedRun,
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1, evolvedBranch: 'A' },
        { uid: 'w1', id: 'prismatic-ray', level: 2, evolvedBranch: 'A' },
      ],
      evolvedWeapons: ['blast-powder', 'prismatic-ray'],
      evolvedBranches: { 'blast-powder': 'A', 'prismatic-ray': 'A' },
    };
    const v3 = renderShop(allEvolvedRun, onBuy);
    expect(collectText(v3.getByTestId('lab-shop-price-0'))).toBe('All evolved');
    expect(v3.getByTestId('lab-shop-offer-0').props.accessibilityLabel).toContain('all weapons already evolved');
    v3.unmount();

    // Non-paused unevolved weapon already covered by a pending Free Evolution -> Evolve first
    const evolveFirstRun: LabRunState = {
      ...mixedPausedRun,
      evolvedWeapons: [],
      evolvedBranches: {},
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1 },
        { uid: 'w1', id: 'prismatic-ray', level: 2 },
      ],
      freeEvoTokens: 1,
    };
    const v4 = renderShop(evolveFirstRun, onBuy);
    expect(collectText(v4.getByTestId('lab-shop-price-0'))).toBe('Evolve first');
    expect(v4.getByTestId('lab-shop-offer-0').props.accessibilityLabel).toContain('use your free Evolution first');
    v4.unmount();
  });

  it('2. itemScene keeps the card:chest TREASURE! beat on dare:hourglass_hoard and dare:bombed_chest demos', () => {
    for (const ref of ['dare:hourglass_hoard', 'dare:bombed_chest'] as const) {
      const scene = itemScene(ref);
      expect(scene).not.toBeNull();
      expect(scene!.beats).toHaveLength(2);
      expect(scene!.beats[0].sourceRef).toBe('board');
      expect(scene!.beats[1].sourceRef).toBe('card:chest');
      expect(scene!.beats[1].badge).toBe(LAB_CHEST_BADGE);
    }

    // Lethal Trap dares keep their 2-beat card:trap sequences; non-chest Vows stay 1-beat board sequences
    for (const ref of ['dare:guillotine_crown', 'dare:clockwork_snare'] as const) {
      const scene = itemScene(ref);
      expect(scene!.beats).toHaveLength(2);
      expect(scene!.beats[1].sourceRef).toBe('card:trap');
    }
    for (const ref of ['dare:tight_box_vow', 'dare:glass_vow'] as const) {
      const scene = itemScene(ref);
      expect(scene!.beats).toHaveLength(1);
      expect(scene!.beats[0].sourceRef).toBe('board');
    }
  });
});
