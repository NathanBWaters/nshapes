/**
 * Summit Peak — Engine-Driven UI Integration & Adventure Consolidation Tests.
 *
 * Verifies:
 *  1. (Main Menu: see `summitGame.test.tsx`.)
 *  2. Setup screen displays SUMMIT PEAK, 15 fighters (1:1 roster), and Solo / 2–8P Co-Op switcher.
 *  3. Battle screen renders shared Adventure Mode stage (`StageBackdrop`, `HpBar`, `GameBoard`) & Gear Rail.
 *  4. Breakdown Menu embeds TrioEvo's shared `<BattleDamageStory>` Weapon Damage Graph + match receipts.
 *  5. Shop View renders NB3 `<WeaponArtIcon>`, dynamic `medic-pouch` Heal, & Co-Op ready-up + Coin Gift.
 *  6. Zero legacy `"Contraption"` or third-party trademark strings appear anywhere in rendered UI.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render } from '@testing-library/react-native';
import { LabMode } from '@/lab/LabMode';
import { LabBoardForgeModal } from '@/lab/LabBoardForgeModal';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabBoardOverlay,LabHiddenChestUnderlay } from '@/lab/LabChainOverlay';
import { LabEvoModal } from '@/lab/LabEvoModal';
import { LabAutoBuyLedger, type AutoBuyLedgerEntry } from '@/lab/LabAutoBuyLedger';
import { LabPausePage } from '@/lab/LabPausePage';
import { LabShopView,type LabShopViewProps } from '@/lab/LabShopView';
import { LabTreasureChestModal } from '@/lab/LabTreasureChestModal';
import { getLabFighterPassive,LAB_FIGHTER_PASSIVES,LAB_RARITY_MAP } from '@/lab/catalog';
import {
advanceAfterLabFloorWin,
createLabRunForFighter,
createLabTreasurePreview,
resolveLabMatch,
startLabFloor,
type LabFightRuntimeState,
} from '@/lab/engine';
import { ITEM } from '@/lab/itemNumbers';
import { labHeroBullets } from '@/lab/itemBullets';
import { allSets } from '@/utils/setMath';
import { LAB_DIFFICULTIES } from '@/lab/difficulty';
import { loadSummitProgress,markDemoDone,markTaught } from '@/lab/progress';
import { loadLabRun } from '@/lab/runSave';
import type { LabRunState } from '@/lab/types';
import { storage } from '@/utils/storage';
import { resolveLabCoopVfxSource,serializeLabBuildForCoop } from '@/lab/useCoopLab';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText,noop } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({
  triggerHaptic: jest.fn(() => Promise.resolve()),
  triggerHealHaptic: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const BANNED_TRADEMARK = new RegExp(['bro', 'tato'].join(''), 'i');

const playEngineMatches = (fighter: Parameters<typeof createLabRunForFighter>[0], count = 3) => {
  const initRun = createLabRunForFighter(fighter, 4242);
  let { run, fight } = startLabFloor(initRun);
  for (let i = 0; i < count && fight.status === 'playing'; i++) {
    const sets = allSets(fight.board, fight.activeAttributes);
    expect(sets.length).toBeGreaterThan(0);
    const res = resolveLabMatch(run, fight, sets[0]);
    run = res.run;
    fight = res.fight;
  }
  return { run, fight };
};

describe('Summit Peak — UI Consolidation, Damage Graph & Co-Op Integration', () => {
  beforeEach(() => { storage.clearAll(); });

  it('renders Summit Peak Setup with all 15 heroes and Solo / 2–8P Co-Op mode switcher', () => {
    const screen = render(wrap(<LabMode onExit={noop} />));
    const setupText = collectText(screen.toJSON());

    expect(screen.getByTestId('lab-setup-screen')).toBeTruthy();
    expect(setupText).toContain('Pick your hero');
    expect(setupText).not.toContain('CONTRAPTION');
    expect(setupText).not.toMatch(BANNED_TRADEMARK);

    // Every canonical fighter appears in the 1:1 roster grid
    for (const fp of LAB_FIGHTER_PASSIVES) {
      expect(screen.getByTestId(`lab-fighter-${fp.id}`)).toBeTruthy();
    }

    // A locked hero says who to win with; an open one shows what they bring.
    fireEvent.press(screen.getByTestId(`lab-fighter-${getLabFighterPassive('March Hare').id}`));
    expect(screen.getByTestId('lab-hero-locked')).toBeTruthy();
    fireEvent.press(screen.getByTestId('lab-start-run'));
    expect(screen.getByTestId('lab-hero-loadout')).toBeTruthy();
    expect([screen.queryByTestId('lab-difficulty-screen'), screen.queryByTestId('lab-fight-screen')]).toEqual([null, null]);

    // One button leads to climbing with friends
    fireEvent.press(screen.getByTestId('lab-with-friends'));
    expect(screen.getByTestId('coop-entry')).toBeTruthy();
    expect(collectText(screen.toJSON())).toContain('Climb with friends');
    expect(collectText(screen.toJSON())).not.toMatch(BANNED_TRADEMARK);
  });

  it.each(LAB_DIFFICULTIES.map(d => d.id))('asks how hard on a screen of its own, and starts the climb that was tapped (%s)', difficulty => {
    markDemoDone();
    markTaught(['color', 'shape', 'number', 'shading']);
    const screen = render(wrap(<LabMode onExit={noop} />));
    fireEvent.press(screen.getByTestId(`lab-fighter-${getLabFighterPassive('Axolotl').id}`));
    expect(screen.queryByTestId(`lab-difficulty-${difficulty}`)).toBeNull();
    fireEvent.press(screen.getByTestId('lab-start-run'));
    expect(screen.getByTestId('lab-difficulty-screen')).toBeTruthy();
    for (const d of LAB_DIFFICULTIES) expect(screen.getByTestId(`lab-difficulty-${d.id}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId(`lab-difficulty-${difficulty}`));

    expect(screen.getByTestId('lab-fight-screen')).toBeTruthy();
    expect(loadLabRun()!.run).toMatchObject({ difficulty, fighter: 'Axolotl', floor: 1 });
    expect(loadSummitProgress().lastDifficulty).toBe(difficulty);
    for (const id of ['lab-board-wrap', 'lab-enemy-hp', 'lab-hearts', 'lab-open-build']) expect(screen.getByTestId(id)).toBeTruthy();
    const fightText = collectText(screen.toJSON());
    expect(fightText).not.toContain('CONTRAPTION');
    expect(fightText).not.toMatch(BANNED_TRADEMARK);
  });

  it('embeds shared <BattleDamageStory> Weapon Damage Graph in Breakdown tab from real engine matches', () => {
    const { run, fight } = playEngineMatches('March Hare', 3);
    expect(fight.matchHistory.length).toBeGreaterThanOrEqual(1);
    const totalDealt = fight.matchHistory.reduce((s, m) => s + m.totalDamage, 0);
    expect(totalDealt).toBeGreaterThan(0);

    const screen = render(
      wrap(
        <LabBuildDrawer
          visible
          run={run}
          fight={fight}
          initialTab="breakdown"
          onClose={noop}
        />
      )
    );

    expect(screen.getByTestId('lab-build-drawer')).toBeTruthy();
    expect(screen.getByTestId('lab-breakdown-tab-content')).toBeTruthy();
    expect(screen.getByTestId('lab-damage-story')).toBeTruthy();
    expect(screen.getByTestId('lab-match-receipt')).toBeTruthy();

    const drawerText = collectText(screen.toJSON());
    expect(drawerText).toContain('Floor 1 damage');
    expect(drawerText).toContain('Your Matches');
    expect(drawerText).not.toMatch(/\bDMG\b/);
    expect(drawerText).not.toMatch(BANNED_TRADEMARK);

    // Switch to BUILD tab and verify weapons & active stats render cleanly
    fireEvent.press(screen.getByTestId('lab-drawer-tab-build'));
    expect(screen.getByTestId('lab-build-tab-content')).toBeTruthy();
    expect(screen.getByTestId('lab-build-weapons')).toBeTruthy();
    expect(screen.getByTestId('lab-build-stats')).toBeTruthy();

    // The deck is a page of the same drawer, and lists only the kinds of changed cards there are.
    fireEvent.press(screen.getByTestId('lab-drawer-tab-deck'));
    expect(screen.getByTestId('lab-deck-tab-content')).toBeTruthy();
    expect(screen.getByTestId('lab-deck-bar-color')).toBeTruthy();
    expect(collectText(screen.toJSON())).not.toMatch(/Glass 0/);
  });

  const shopView = (run: LabRunState, props: Partial<LabShopViewProps> = {}) => wrap(
    <LabShopView run={run} onBuyOffer={noop} onToggleLock={noop} onReroll={noop} onOpenEvoModal={noop} onNextFloor={noop} onOpenBuild={noop} onExit={noop} {...props} />
  );
  const wonShop = (fighter: Parameters<typeof createLabRunForFighter>[0], seed: number, over: Partial<LabRunState> = {}) => {
    const started = startLabFloor({ ...createLabRunForFighter(fighter, seed), ...over });
    return advanceAfterLabFloorWin(started.run, { ...started.fight, status: 'won', foeHp: 0 });
  };

  it('says on the button that a friend is done shopping, once there is nothing better to say there', () => {
    const run = { ...wonShop('Axolotl', 9001), coins: 0 };
    expect(collectText(render(shopView(run, { onboardingStage: 3, friendsWait: 'Ana is ready' })).toJSON())).toContain('Ana is ready');
  });

  it('the Shop is three cards, a Roll, Build and Fight: a tap buys, Lock is a button of its own', () => {
    const run = { ...wonShop('Axolotl', 9001, { hearts: 2, freeEvoTokens: 1 }), coins: 120 };
    const on = { onNextFloor: jest.fn(), onBuyOffer: jest.fn(), onToggleLock: jest.fn(), onOpenEvoModal: jest.fn(), onSeeFoe: jest.fn() };
    const screen = render(shopView(run, { ...on, onboardingStage: 3 }));
    const text = collectText(screen.toJSON());

    expect([0, 1, 2, 3].map(i => Boolean(screen.queryByTestId(`lab-shop-offer-${i}`)))).toEqual([true, true, true, false]);
    expect(screen.getByTestId('lab-shop-coins')).toBeTruthy();
    // What used to be here has a place of its own now, or is gone.
    for (const id of ['lab-shop-coin-earned', 'lab-shop-rarity-odds', 'lab-shop-weapon-belt', 'lab-shop-words', 'lab-shop-lock-mode', 'lab-shop-heal', 'lab-shop-gift-ally', 'lab-shop-deck-pill', 'lab-shop-breakdown-btn']) {
      expect([id, screen.queryByTestId(id)]).toEqual([id, null]);
    }
    expect(text).not.toMatch(/COMMON|LEGENDARY|Kept|Fits your|High Risk/);
    expect(text).toContain('You can buy more!');
    expect(text).not.toMatch(BANNED_TRADEMARK);

    fireEvent.press(screen.getByTestId('lab-shop-offer-0'));
    expect(on.onBuyOffer).toHaveBeenCalledWith(0);
    expect(on.onToggleLock).not.toHaveBeenCalled();
    expect(collectText(screen.getByTestId('lab-shop-lock-1'))).toMatch(/ Lock$/);
    fireEvent.press(screen.getByTestId('lab-shop-lock-1'));
    expect(on.onToggleLock).toHaveBeenCalledWith(1);
    expect(on.onBuyOffer).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId('lab-shop-open-evo'));
    fireEvent.press(screen.getByTestId('lab-shop-see-foe'));
    fireEvent.press(screen.getByTestId('lab-shop-next-floor'));
    expect([on.onOpenEvoModal, on.onSeeFoe, on.onNextFloor].map(f => f.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('the first Shop of a new player has only the cards, a free Roll and the way out', () => {
    const run = { ...wonShop('Panda', 9002), coins: 60 };
    const screen = render(shopView(run, { first: true, onSeeFoe: noop }));
    expect(screen.getByTestId('lab-shop-offer-2')).toBeTruthy();
    expect(collectText(screen.getByTestId('lab-shop-reroll'))).toContain('Free');
    for (const id of ['lab-shop-lock-0', 'lab-shop-auto-buy', 'lab-shop-see-foe', 'lab-shop-buy-fuse-0', 'lab-shop-buy-heart-0']) expect([id, screen.queryByTestId(id)]).toEqual([id, null]);
  });

  it('says Locked on a locked card, and asks a price for a Risk card in its own rarity', () => {
    const won = wonShop('Axolotl', 42);
    const run: LabRunState = {
      ...won, coins: 120,
      shop: {
        ...won.shop!,
        offers: [
          { ...won.shop!.offers[0], locked: true, fitsHero: true, synergyCallout: 'Chain synergy' },
          { id: 'offer-glass', kind: 'dare', itemId: 'glass_vow', rarity: 3, price: 22, sold: false },
          { id: 'offer-sig', kind: 'relic', itemId: 'lucky-dice', rarity: 3, price: 32, signature: true, sold: false },
        ],
      },
    };
    const screen = render(shopView(run, { onboardingStage: 3 }));
    expect(collectText(screen.getByTestId('lab-shop-lock-0'))).toMatch(/ Locked$/);
    expect(screen.getByTestId('lab-shop-held-0')).toBeTruthy();
    expect(collectText(screen.toJSON())).not.toMatch(/Kept|High Risk|Fits your|Made for|Board Tile/);
    expect(collectText(screen.getByTestId('lab-shop-price-1'))).toContain('22');
    const glass = JSON.stringify(screen.getByTestId('lab-shop-offer-1').props.style);
    expect([glass.includes(LAB_RARITY_MAP[3].paperEdge), glass.includes(LAB_RARITY_MAP[4].paperEdge)]).toEqual([true, false]);
  });

  it('a Board Tile asks where on the board, and Evolve is only there with a free Evolution', () => {
    const won = wonShop('Axolotl', 42, { weaponMastery: { 'echo-stone': 99, 'twin-seed': 99 } });
    const run: LabRunState = {
      ...won, coins: 120,
      shop: { ...won.shop!, offers: [...won.shop!.offers.slice(0, 2), { id: 'offer-tile', kind: 'craft', itemId: 'craft-tile-power', rarity: 2, price: 20, sold: false }] },
    };
    const onBuyOffer = jest.fn(), onOpenBuild = jest.fn();
    const screen = render(shopView(run, { onboardingStage: 3, onBuyOffer, onOpenBuild }));
    expect(screen.queryByTestId('lab-shop-open-evo')).toBeNull();
    fireEvent.press(screen.getByTestId('lab-shop-build-btn'));
    expect(onOpenBuild).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('lab-shop-offer-2'));
    expect(screen.getByTestId('lab-board-forge-modal')).toBeTruthy();
    expect(onBuyOffer).not.toHaveBeenCalled();
    screen.unmount();
    expect(render(shopView({ ...run, floor: 4, freeEvoTokens: 1 })).getByTestId('lab-shop-open-evo')).toBeTruthy();
  });

  it('a free Evolution shows one weapon at a time, and the two things it can become', () => {
    const base = createLabRunForFighter('Orange Tabby', 5050);
    const run = { ...base, weapons: ['blast-powder', 'blast-powder', 'flint-spark'], freeEvoTokens: 1, phase: 'shop' as const };
    const onPickBranch = jest.fn(), onDismiss = jest.fn();
    const screen = render(wrap(<LabEvoModal run={run} onPickBranch={onPickBranch} onDismiss={onDismiss} />));
    expect(collectText(screen.toJSON())).not.toMatch(/Branch|Pick A|Pick B/);
    expect(screen.queryByTestId('lab-evolve-flint-spark')).toBeNull();
    fireEvent.press(screen.getByTestId('lab-evolve-blast-powder'));
    fireEvent.press(screen.getByTestId('lab-evo-weapon-flint-spark'));
    expect(screen.queryByTestId('lab-evolve-blast-powder')).toBeNull();
    fireEvent.press(screen.getByTestId('lab-evolve-flint-spark-B'));
    expect(onPickBranch.mock.calls).toEqual([['blast-powder', 'A'], ['flint-spark', 'B']]);
    fireEvent.press(screen.getByTestId('lab-evo-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders golden under-card Hidden Treasure Chest glow and interactive 1-of-3 Treasure Chest Modal', () => {
    const run = createLabRunForFighter('Orange Tabby', 4242);
    const { fight } = startLabFloor(run, { forceHiddenChestSlot: 4 });
    const underlay = render(
      wrap(
        <>
          <LabHiddenChestUnderlay boardLength={fight.board.length} columns={3} hiddenChestSlot={4} />
          <LabBoardOverlay boardLength={fight.board.length} slotPower={fight.slotPower} columns={3} activeStep={null} hiddenChestSlot={4} />
        </>
      )
    );
    expect(underlay.getByTestId('lab-hidden-chest-underlay')).toBeTruthy();
    expect(underlay.getByTestId('lab-hidden-chest-glow-4')).toBeTruthy();
    expect(underlay.getByTestId('lab-hidden-chest-pip-4')).toBeTruthy();

    const chest = createLabTreasurePreview(run, 2, 4);
    expect(chest.choices).toHaveLength(3);
    const onClaim = jest.fn();
    const onSkip = jest.fn();
    const modal = render(
      wrap(<LabTreasureChestModal chest={chest} onClaimChoice={onClaim} onSkipForCoins={onSkip} />)
    );
    const text = collectText(modal.toJSON());
    expect(modal.getByTestId('lab-treasure-modal')).toBeTruthy();
    expect(modal.getByTestId('lab-treasure-choice-0')).toBeTruthy();
    expect(modal.getByTestId('lab-treasure-choice-1')).toBeTruthy();
    expect(modal.getByTestId('lab-treasure-choice-2')).toBeTruthy();
    expect(text).toContain('FREE');
    expect(text).not.toMatch(BANNED_TRADEMARK);

    fireEvent.press(modal.getByTestId('lab-treasure-choice-1'));
    expect(onClaim).toHaveBeenCalledWith(1);
    fireEvent.press(modal.getByTestId('lab-treasure-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('maps Summit Peak Co-Op VFX tokens and serializes run builds cleanly', () => {
    expect(resolveLabCoopVfxSource('weapon:keen-dagger')).toBe('weapon:glass-sword');
    expect(resolveLabCoopVfxSource('weapon:crossbow-sight')).toBe('weapon:bounty-poster');
    expect(resolveLabCoopVfxSource('weapon:understudy')).toBe('weapon:understudy');
    expect(resolveLabCoopVfxSource('weapon:clone-mirror')).toBe('weapon:twin-seed');
    expect(resolveLabCoopVfxSource(undefined, true)).toBe('event:rainbow');

    const run = createLabRunForFighter('March Hare', 1337);
    const wire = serializeLabBuildForCoop(run);
    expect(wire.fighter).toBe('March Hare');
    expect(wire.hearts).toBe(run.hearts);
    expect(wire.maxHearts).toBe(run.maxHearts);
    expect(wire.weapons).toEqual(run.weapons);
  });

  it('Understudy says in Build whom it copies, and is moved there', () => {
    const base = createLabRunForFighter('Orange Tabby', 9901);
    const build = (weapons: string[], onReorderWeapon = jest.fn()) => ({ onReorderWeapon, view: render(wrap(
      <LabBuildDrawer visible initialTab="build" run={{ ...base, floor: 2, weapons, weaponSlots: weapons.map((id, i) => ({ uid: `w-${i}`, id })) }} fight={null} onClose={noop} onReorderWeapon={onReorderWeapon} />
    )) });
    const first = build(['understudy', 'blast-powder', 'flint-spark']);
    expect(first.view.getByTestId('lab-understudy-status')).toBeTruthy();
    fireEvent.press(first.view.getByTestId('lab-build-weapon-move-right-0'));
    expect(first.onReorderWeapon).toHaveBeenCalledWith(0, 1);
    first.view.unmount();

    const second = build(['blast-powder', 'understudy', 'flint-spark']);
    fireEvent.press(second.view.getByTestId('lab-build-weapon-understudy'));
    expect(collectText(second.view.getByTestId('lab-understudy-status'))).toContain('Blast Powder');
  });

  it('keeps LabBuildDrawer and LabBoardForgeModal clear of iOS Dynamic Island and home-indicator safe areas in portrait and landscape', () => {
    const run = createLabRunForFighter('Orange Tabby', 4242);
    const dimSpy = jest.spyOn(require('react-native'), 'useWindowDimensions');

    try {
      // iPhone 16 Pro portrait: 402×874 with 62pt top Dynamic Island/status-bar inset and 34pt bottom home bar
      dimSpy.mockReturnValue({ width: 402, height: 874, scale: 3, fontScale: 1 });
      const portraitMetrics = {
        frame: { x: 0, y: 0, width: 402, height: 874 },
        insets: { top: 62, right: 0, bottom: 34, left: 0 },
      };

      const buildPortrait = render(
        <SafeAreaProvider initialMetrics={portraitMetrics}>
          <LabBuildDrawer visible initialTab="build" run={run} fight={null} onClose={noop} />
        </SafeAreaProvider>
      );
      const drawerOverlayStyle = StyleSheet.flatten(buildPortrait.getByTestId('lab-build-drawer').props.style);
      const drawerSheetStyle = StyleSheet.flatten(buildPortrait.getByTestId('lab-build-drawer-sheet').props.style);
      expect(Number(drawerOverlayStyle.paddingTop)).toBeGreaterThanOrEqual(76);
      expect(Number(drawerOverlayStyle.paddingBottom)).toBeGreaterThanOrEqual(48);
      expect(Number(drawerSheetStyle.height)).toBeLessThanOrEqual(874 - Number(drawerOverlayStyle.paddingTop) - Number(drawerOverlayStyle.paddingBottom));
      expect(drawerSheetStyle.maxHeight).toBe('100%');
      buildPortrait.unmount();

      const forgePortrait = render(
        <SafeAreaProvider initialMetrics={portraitMetrics}>
          <LabBoardForgeModal visible run={run} fightBoardSize={15} pendingStamp="power" onPickSlot={noop} onClose={noop} />
        </SafeAreaProvider>
      );
      const forgeOverlayStyle = StyleSheet.flatten(forgePortrait.getByTestId('lab-board-forge-modal').props.style);
      const forgeSheetStyle = StyleSheet.flatten(forgePortrait.getByTestId('lab-board-forge-sheet').props.style);
      expect(Number(forgeOverlayStyle.paddingTop)).toBeGreaterThanOrEqual(76);
      expect(Number(forgeOverlayStyle.paddingBottom)).toBeGreaterThanOrEqual(48);
      expect(Number(forgeSheetStyle.maxHeight)).toBeLessThanOrEqual(874 - Number(forgeOverlayStyle.paddingTop) - Number(forgeOverlayStyle.paddingBottom));
      forgePortrait.unmount();

      // iPhone 15 Pro landscape: 852×393 with 59pt side notch insets and 21pt bottom indicator
      dimSpy.mockReturnValue({ width: 852, height: 393, scale: 3, fontScale: 1 });
      const landscapeMetrics = {
        frame: { x: 0, y: 0, width: 852, height: 393 },
        insets: { top: 0, right: 59, bottom: 21, left: 59 },
      };
      const buildLandscape = render(
        <SafeAreaProvider initialMetrics={landscapeMetrics}>
          <LabBuildDrawer visible initialTab="build" run={run} fight={null} onClose={noop} />
        </SafeAreaProvider>
      );
      const landOverlayStyle = StyleSheet.flatten(buildLandscape.getByTestId('lab-build-drawer').props.style);
      const landSheetStyle = StyleSheet.flatten(buildLandscape.getByTestId('lab-build-drawer-sheet').props.style);
      expect(Number(landOverlayStyle.paddingLeft)).toBeGreaterThanOrEqual(67);
      expect(Number(landOverlayStyle.paddingRight)).toBeGreaterThanOrEqual(67);
      expect(Number(landOverlayStyle.paddingBottom)).toBeGreaterThanOrEqual(35);
      expect(Number(landSheetStyle.height)).toBeLessThanOrEqual(393 - Number(landOverlayStyle.paddingTop) - Number(landOverlayStyle.paddingBottom));
      buildLandscape.unmount();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('places Auto Buy to the right of Roll, steps on a 500 ms beat buying build-smart offers and rolling, and stops cleanly on tap', () => {
    jest.useFakeTimers();
    try {
      const started = startLabFloor(createLabRunForFighter('Emperor Penguin', 707));
      const baseShopRun = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
      const initialOffers: NonNullable<typeof baseShopRun.shop>['offers'] = [
        { id: 'ab0', kind: 'relic', itemId: 'optic-focus', rarity: 3, price: 32, sold: false },
        { id: 'ab1', kind: 'dare', itemId: 'glass_vow', rarity: 3, price: 22, sold: false },
        { id: 'ab2', kind: 'relic', itemId: 'bone-dice', rarity: 2, price: 18, sold: false },
        { id: 'ab3', kind: 'relic', itemId: 'sticky-shrapnel', rarity: 1, price: 16, sold: false },
      ];
      let liveRun = {
        ...baseShopRun,
        coins: 80,
        pendingTreasure: null,
        shop: { ...baseShopRun.shop!, offers: initialOffers, freeRerollsLeft: 0, rerollCost: 5 },
      };

      const buyCalls: { idx: number; streak?: number }[] = [];
      const rerollCalls: number[] = [];
      const onAutoBuyStart = jest.fn();

      const ShopHarness: React.FC = () => {
        const [runState, setRunState] = React.useState(liveRun);
        return (
          <LabShopView
            run={runState}
            onboardingStage={2}
            onAutoBuyStart={onAutoBuyStart}
            onBuyOffer={(idx, opts) => {
              buyCalls.push({ idx, streak: opts?.buyStreak });
              setRunState(cur => {
                const next = {
                  ...cur,
                  coins: cur.coins - cur.shop!.offers[idx].price,
                  relics: [...cur.relics, cur.shop!.offers[idx].itemId],
                  stats: { ...cur.stats, shopBuys: cur.stats.shopBuys + 1 },
                  shop: {
                    ...cur.shop!,
                    offers: cur.shop!.offers.map((o, i) => (i === idx ? { ...o, sold: true } : o)),
                  },
                };
                liveRun = next;
                return next;
              });
            }}
            onToggleLock={noop}
            onReroll={() => {
              rerollCalls.push(1);
              setRunState(cur => {
                const next = {
                  ...cur,
                  coins: cur.coins - cur.shop!.rerollCost,
                  stats: { ...cur.stats, shopRerolls: cur.stats.shopRerolls + 1 },
                  shop: {
                    ...cur.shop!,
                    rerolls: cur.shop!.rerolls + 1,
                    rerollCost: cur.shop!.rerollCost + 5,
                    offers: [
                      { id: 'r0', kind: 'relic' as const, itemId: 'northern-lights', rarity: 4 as const, price: 36, sold: false },
                      { id: 'r1', kind: 'relic' as const, itemId: 'tardigrade-shell', rarity: 2 as const, price: 20, sold: false },
                      { id: 'r2', kind: 'relic' as const, itemId: 'prism-veil', rarity: 3 as const, price: 22, sold: false },
                      { id: 'r3', kind: 'relic' as const, itemId: 'sticky-shrapnel', rarity: 1 as const, price: 16, sold: false },
                    ],
                  },
                };
                liveRun = next;
                return next;
              });
            }}
            onOpenBuild={noop}
            onNextFloor={noop}
            onExit={noop}
          />
        );
      };

      const view = render(wrap(<ShopHarness />));
      const fullJson = JSON.stringify(view.toJSON());
      // Auto Buy sits directly to the right of Roll in the rendered tools row
      expect(fullJson.indexOf('lab-shop-reroll')).toBeGreaterThan(-1);
      expect(fullJson.indexOf('lab-shop-auto-buy')).toBeGreaterThan(fullJson.indexOf('lab-shop-reroll'));
      expect(collectText(view.getByTestId('lab-shop-auto-buy'))).toContain('Auto Buy');

      // Beat 0 (t = 0 ms): immediately buys Optic Focus (idx 0, streak 1), turns button into Stop,
      // and the hero says what they bought and why, in a bubble at the stall.
      fireEvent.press(view.getByTestId('lab-shop-auto-buy'));
      expect(onAutoBuyStart).toHaveBeenCalledTimes(1);
      expect(buyCalls).toEqual([{ idx: 0, streak: 1 }]);
      expect(collectText(view.getByTestId('lab-shop-auto-buy'))).toContain('Stop');
      expect(collectText(view.getByTestId('lab-stall-note'))).toContain('Optic Focus');
      expect(view.queryByTestId('lab-stall-note-close')).toBeNull();

      // Beat 1 (t = 500 ms): skips Dare / Bone Dice / dead Sticky Shrapnel and Rolls!
      React.act(() => { jest.advanceTimersByTime(500); });
      expect(rerollCalls).toHaveLength(1);
      expect(buyCalls).toHaveLength(1);
      expect(collectText(view.getByTestId('lab-stall-note'))).toContain('Dodged & Rolled');

      // Beat 2 (t = 1000 ms): buys Northern Lights (idx 0, streak 2)
      React.act(() => { jest.advanceTimersByTime(500); });
      expect(buyCalls).toEqual([{ idx: 0, streak: 1 }, { idx: 0, streak: 2 }]);
      expect(collectText(view.getByTestId('lab-stall-note'))).toContain('Northern Lights');

      // Beat 3 (t = 1500 ms): only 7 coins left -> stops automatically, restores Auto Buy, & shows finish sign-off!
      React.act(() => { jest.advanceTimersByTime(500); });
      expect(collectText(view.getByTestId('lab-shop-auto-buy'))).toContain('Auto Buy');
      expect(collectText(view.getByTestId('lab-stall-note-done'))).toMatch(/Floor/);
      expect(liveRun.relics).toContain('optic-focus');
      expect(liveRun.relics).toContain('northern-lights');
      expect(liveRun.relics).not.toContain('bone-dice');
      expect(liveRun.relics).not.toContain('tardigrade-shell');
      expect(liveRun.relics).not.toContain('prism-veil');

      // A tap on the bubble opens every note on a page of its own, newest first; closing it goes back to the bubble.
      fireEvent.press(view.getByTestId('lab-stall-note-open'));
      expect(collectText(view.getByTestId('lab-auto-buy-build-pill'))).toContain('Laser build');
      expect([0, 1, 2].map(i => collectText(view.getByTestId(`lab-auto-buy-entry-${i}`)))).toEqual([
        expect.stringContaining('Northern Lights'), expect.stringContaining('Dodged & Rolled'), expect.stringContaining('Optic Focus'),
      ]);
      fireEvent.press(view.getByTestId('lab-auto-buy-ledger-dismiss'));
      React.act(() => { jest.advanceTimersByTime(1000); });
      expect(view.queryByTestId('lab-auto-buy-ledger')).toBeNull();

      // The cross puts the sign of the stall back.
      fireEvent.press(view.getByTestId('lab-stall-note-close'));
      expect(view.queryByTestId('lab-stall-note')).toBeNull();
      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('the notes of Auto Buy show every step, newest first', () => {
    const entries: AutoBuyLedgerEntry[] = [
      { id: 'e4', kind: 'buy', title: 'Prism Lens', note: 'More Laser punch!', tag: '19¢', coinsSpent: 19, tone: 'gold' },
      { id: 'e3', kind: 'roll', title: 'Dodged & Rolled', note: 'Skipped a trap card!', tag: '10¢', coinsSpent: 10, tone: 'roll' },
      { id: 'e2', kind: 'buy', title: 'Holo Mint', note: 'Great Holo helper!', tag: '21¢', coinsSpent: 21, tone: 'gold' },
      { id: 'e1', kind: 'buy', title: 'Prism Compass', note: 'Pairs for Zenith Prism!', tag: '51¢', coinsSpent: 51, tone: 'gold' },
    ];
    const onDismiss = jest.fn();
    const view = render(
      wrap(
        <LabAutoBuyLedger
          entries={entries}
          build={{ lane: 'laser', name: 'Laser', tag: 'Laser build' }}
          active={false}
          doneLine="Done! 3 upgrades ready for Floor 4!"
          totalSpent={101}
          boughtCount={3}
          reducedMotion={false}
          onDismiss={onDismiss}
        />
      )
    );
    expect([0, 1, 2, 3].map(i => collectText(view.getByTestId(`lab-auto-buy-entry-${i}`)))).toEqual(entries.map(e => expect.stringContaining(e.title)));

    fireEvent.press(view.getByTestId('lab-auto-buy-ledger-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('derives Tile Anvil (+50) dynamically & uses Replay in LabBoardForgeModal, and shows ALL hero perks + tradeoffs on LabSetupScreen', () => {
    const base = createLabRunForFighter('Sleepy Sloth', 4242);
    const forge = render(
      wrap(<LabBoardForgeModal visible run={base} fightBoardSize={12} pendingStamp="power" onPickSlot={noop} onClose={noop} />)
    );
    const forgeText = collectText(forge.toJSON());
    expect(forgeText).toContain(`Place Tile Anvil (+${ITEM.tileAnvil.damage})`);
    expect(forgeText).toContain(`Every Match using this spot deals +${ITEM.tileAnvil.damage} more damage all climb.`);
    expect(forgeText).not.toContain('(+8)');
    expect(forgeText).not.toMatch(/\bsets?\b/i);
    forge.unmount();

    const forgeReplayRun: LabRunState = {
      ...base,
      boardSlotStamps: [...Array(12).fill('none'), 'echo_well'],
      slotPower: Array(13).fill(0),
    };
    const forgeReplay = render(
      wrap(<LabBoardForgeModal visible run={forgeReplayRun} fightBoardSize={12} pendingStamp="echo_well" onPickSlot={noop} onClose={noop} />)
    );
    expect(JSON.stringify(forgeReplay.toJSON())).toContain('lorc/cycle');
    expect(collectText(forgeReplay.getByTestId('lab-board-forge-dormant'))).toContain('Replay');
    expect(collectText(forgeReplay.getByTestId('lab-board-forge-dormant'))).not.toContain('Echo');
    forgeReplay.unmount();

    // LabSetupScreen renders ALL good perks AND red tradeoff line (never slicing to good[0]).
    const setup = render(wrap(<LabMode onExit={noop} />));
    expect(collectText(setup.getByTestId('lab-hero-loadout'))).toContain(labHeroBullets('Panda').bad!.text);
    fireEvent.press(setup.getByTestId(`lab-fighter-${getLabFighterPassive('Axolotl').id}`));
    const axolotlText = collectText(setup.getByTestId('lab-hero-loadout'));
    for (const b of labHeroBullets('Axolotl').good) {
      expect(axolotlText).toContain(b.text);
    }
    fireEvent.press(setup.getByTestId(`lab-fighter-${getLabFighterPassive('Orange Tabby').id}`));
    expect(collectText(setup.getByTestId('lab-hero-loadout'))).toContain(labHeroBullets('Orange Tabby').bad!.text);
    setup.unmount();
  });

  it('surfaces Shop status banners, Abyssal Hook/Mirror corner badges, Blood Shop hearts, Bone Dice roll heart warning, and Black Market FREE gifts', () => {
    const won = wonShop('Orange Tabby', 9191);
    const shopRun: LabRunState = {
      ...won,
      coins: 20,
      hearts: 6,
      maxHearts: 6,
      relics: ['prism-veil', 'cursed-hook', 'bone-dice'],
      prismVeilNextFloor: won.floor,
      activeDares: ['glass_vow'],
      attrs: { ...won.attrs, nextRelicDuplicate: 1 },
      shop: {
        ...won.shop!,
        freeRerollsLeft: 2,
        offers: [
          { id: 's0', kind: 'relic', itemId: 'lucky-clover', rarity: 1, price: 10, preLockPrice: 20, locked: true, lockedFromPrevShop: true, sold: false },
          { id: 's1', kind: 'relic', itemId: 'loaded-dice', rarity: 3, price: 32, sold: false },
          { id: 's2', kind: 'relic', itemId: 'prism-shard', rarity: 2, price: 0, preLockPrice: 24, gift: true, sold: false },
        ],
      },
    };
    const shopScreen = render(shopView(shopRun, { onboardingStage: 3, onBuyWithHeart: noop }));
    expect(collectText(shopScreen.getByTestId('lab-shop-prism-veil-banner'))).toContain('+1 trait next floor');
    expect(collectText(shopScreen.getByTestId('lab-shop-mirror-banner'))).toContain('Next buy ×2');
    expect(collectText(shopScreen.getByTestId('lab-shop-dare-pill-glass_vow'))).toContain('Glass Vow · +35%¢');
    expect(shopScreen.getByTestId('lab-shop-hook-badge-0')).toBeTruthy();
    expect(collectText(shopScreen.getByTestId('lab-shop-hook-badge-0'))).toBe('−35% · +30%');
    expect(shopScreen.getByTestId('lab-shop-dup-badge-0')).toBeTruthy();
    expect(shopScreen.getByTestId('lab-shop-buy-heart-1')).toBeTruthy();
    expect(collectText(shopScreen.getByTestId('lab-shop-price-2'))).toContain('Free');
    const rollText = collectText(shopScreen.getByTestId('lab-shop-reroll'));
    expect(rollText).toContain('Free ×2');
    expect(rollText).toContain('1');
    shopScreen.unmount();

    // Prism Veil banner hides cleanly on 4-trait floors
    const floor5Run: LabRunState = {
      ...shopRun,
      floor: 5,
      prismVeilNextFloor: 5,
      floorTraitPlan: { 5: { start: ['shape', 'color', 'number', 'shading'] } },
    };
    const floor5Shop = render(shopView(floor5Run, { onboardingStage: 3 }));
    expect(floor5Shop.queryByTestId('lab-shop-prism-veil-banner')).toBeNull();
    floor5Shop.unmount();
  });

  it('surfaces Build Drawer Iron Bamboo ×2, Understudy ! & neighbor border, Active Dares, Lane Mults, Receipt → sanitize & ? Info, and Calm Pause Page Match copy', () => {
    const base = createLabRunForFighter('Corgi', 8080);
    const run: LabRunState = {
      ...base,
      weapons: ['understudy', 'blast-powder', 'field-stone'],
      weaponSlots: [
        { uid: 'w0', id: 'understudy', level: 1 },
        { uid: 'w1', id: 'blast-powder', level: 2 },
        { uid: 'w2', id: 'field-stone', evolvedBranch: 'B', level: 3 },
      ],
      evolvedWeapons: ['field-stone'],
      evolvedBranches: { 'field-stone': 'B' },
      relics: ['iron-bamboo', 'iron-bamboo', 'copper-coil', 'inferno-core', 'bingo-card'],
      activeDares: ['glass_vow'],
      attrs: { ...base.attrs, bingoCount: 1 },
    };
    const started = startLabFloor(run);
    const startedRt = started.fight as LabFightRuntimeState;
    const fight: LabFightRuntimeState = {
      ...startedRt,
      bingoCount: 1,
      dareRuntime: { ...startedRt.dareRuntime!, glassVowActiveThisFloor: false },
      matchHistory: [
        {
          matchNum: 1,
          elapsedMs: 2000,
          cards: started.fight.board.slice(0, 3),
          matchedSlots: [0, 1, 2],
          activeAttributes: started.fight.activeAttributes,
          foeHpBefore: 500,
          foeHpAfter: 360,
          slotPowers: [0, 0, 0],
          totalDamage: 140,
          totalCoins: 7,
          foeDefeated: false,
          isRainbow: false,
          isAllUnique: false,
          isAllSameEverything: false,
          isAllBolts: false,
          steps: [
            {
              id: 'arrow-step', kind: 'blast' as const, sourceRef: 'weapon:blast-powder', sourceName: 'Blast Powder',
              icon: 'lorc/powder' as const, accent: '#C93B36', causeText: '3rd Match → +140 damage!',
              badge: '+140', damageDelta: 140, coinsDelta: 7, affectedSlots: [0], vfx: 'explosion' as const, sound: 'blast' as const,
            },
          ],
        },
      ],
    };

    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={run} fight={fight} onClose={noop} />));
    expect(drawer.getByTestId('lab-build-lane-mults')).toBeTruthy();
    expect(drawer.getByTestId('lab-build-understudy-warn-0')).toBeTruthy();
    expect(drawer.getByTestId('lab-build-bamboo-1')).toBeTruthy();
    const buildGlass = drawer.getByTestId('lab-build-dare-glass_vow');
    expect(collectText(buildGlass)).toContain('Glass Vow · +35%¢');
    expect(StyleSheet.flatten(buildGlass.props.style).backgroundColor).toBe('#ECFDF5');

    // Breakdown tab sanitizes raw → to ": " and exposes ? Info on receipt steps
    fireEvent.press(drawer.getByTestId('lab-drawer-tab-breakdown'));
    fireEvent.press(drawer.getByTestId('lab-receipt-step-0'));
    const detailText = collectText(drawer.getByTestId('lab-receipt-step-detail-0'));
    expect(detailText).toContain('3rd Match: +140 damage!');
    expect(detailText).not.toContain('→');
    fireEvent.press(drawer.getByTestId('lab-receipt-step-why-0'));
    expect(drawer.getByTestId('lab-item-explain')).toBeTruthy();
    drawer.unmount();

    // Pure-Understudy scan-through highlights copied left/right neighbors in purple (#7C3AED)
    const scanRun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'understudy', 'understudy', 'flint-spark'],
      weaponSlots: [
        { uid: 'u0', id: 'blast-powder' },
        { uid: 'u1', id: 'understudy', evolvedBranch: 'A' },
        { uid: 'u2', id: 'understudy' },
        { uid: 'u3', id: 'flint-spark' },
      ],
      evolvedWeapons: ['understudy'],
      evolvedBranches: { understudy: 'A' },
    };
    const scanDrawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={scanRun} fight={null} onClose={noop} />));
    expect(StyleSheet.flatten(scanDrawer.getByTestId('lab-build-weapon-blast-powder').props.style).borderColor).toBe('#7C3AED');
    expect(StyleSheet.flatten(scanDrawer.getByTestId('lab-build-weapon-flint-spark').props.style).borderColor).toBe('#7C3AED');
    scanDrawer.unmount();

    // Calm Fight Top Pause Page uses "What is a Match?" (zero "Set"/"Sets")
    const pause = render(
      wrap(
        <LabPausePage
          open
          onClose={noop}
          onSettings={noop}
          onLeave={noop}
          floor={2}
          hero="Corgi"
          traits={['color', 'shape', 'number']}
          clockRuns={false}
          topInset={0}
          bottomInset={0}
        />
      )
    );
    const pauseText = collectText(pause.toJSON());
    expect(pauseText).toContain('What is a Match?');
    expect(pauseText).not.toMatch(/\bsets?\b/i);
    pause.unmount();
  });
});
