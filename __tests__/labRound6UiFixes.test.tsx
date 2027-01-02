/**
 * Round 6 UI clarity & v0.1.534 / v0.1.535 parity regressions:
 *  A. Calm Fight Top Pause Page uses Match terminology ("What is a Match?", zero "Set"/"Sets").
 *  B. Calm Fight Top HUD exposes ? Info inside the tapped hero inspect banner.
 *  C. Lv 1..5 upgrade track + glossary scan in LabItemExplain + unified 8s/12s Fast Match wording.
 *  D. LabTreasureChestModal low-heart guard prevents 1-heart soft-lock while keeping ? Info usable.
 *  E. LabBuildDrawer hides Blast/Fire lane multipliers under Pure Optics Rig and resolves labOwnedInfo cleanly.
 */
import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { advanceAfterLabFloorWin, createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { boardViewOf } from '@/lab/boardView';
import { foeNowLabel } from '@/lab/foeNow';
import { EntryThumb, type AutoBuyLedgerEntry } from '@/lab/LabAutoBuyLedger';
import { LabBoardForgeModal } from '@/lab/LabBoardForgeModal';
import { labWordInfo } from '@/lab/LabBullets';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabFightHud } from '@/lab/LabFightHud';
import { labItemInfo, labOwnedInfo } from '@/lab/LabItemCard';
import { explainHero, explainSlot, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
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
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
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
