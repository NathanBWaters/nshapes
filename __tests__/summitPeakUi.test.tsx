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
import { LabShopView } from '@/lab/LabShopView';
import { LabTreasureChestModal } from '@/lab/LabTreasureChestModal';
import { getLabFighterPassive,LAB_FIGHTER_PASSIVES } from '@/lab/catalog';
import {
advanceAfterLabFloorWin,
createLabRunForFighter,
createLabTreasurePreview,
generateLabShop,
resolveLabMatch,
startLabFloor,
} from '@/lab/engine';
import { allSets } from '@/utils/setMath';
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

  it('renders Summit Peak Setup with all 15 heroes and Solo / 2–8P Co-Op mode switcher', () => {
    const screen = render(wrap(<LabMode onExit={noop} />));
    const setupText = collectText(screen.toJSON());

    expect(screen.getByTestId('lab-setup-screen')).toBeTruthy();
    expect(setupText).toContain('SUMMIT PEAK');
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
    expect(screen.queryByTestId('lab-fight-screen')).toBeNull();

    // Switching to 2–8P Co-Op renders the shared SpireCoopLobby tailored for Summit Peak
    fireEvent.press(screen.getByTestId('lab-mode-coop'));
    const coopText = collectText(screen.toJSON());
    expect(coopText).toContain('Summit Peak Party');
    expect(coopText).not.toContain('Ascension');
    expect(coopText).not.toMatch(BANNED_TRADEMARK);

    // Switching back to Solo restores the Start Climb CTA
    fireEvent.press(screen.getByTestId('lab-mode-solo'));
    expect(screen.getByTestId('lab-start-run')).toBeTruthy();
  });

  it('launches a Solo Floor 1 fight using Adventure StageBackdrop, shared HpBar, and Gear Rail', () => {
    const screen = render(wrap(<LabMode onExit={noop} />));
    fireEvent.press(screen.getByTestId(`lab-fighter-${getLabFighterPassive('Axolotl').id}`));
    fireEvent.press(screen.getByTestId('lab-start-run'));

    expect(screen.getByTestId('lab-fight-screen')).toBeTruthy();
    expect(screen.getByTestId('lab-board-wrap')).toBeTruthy();
    expect(screen.getByTestId('lab-enemy-hp')).toBeTruthy();
    expect(screen.getByTestId('lab-gear-rail')).toBeTruthy();
    expect(screen.getByTestId('lab-open-build')).toBeTruthy();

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
    expect(drawerText).toContain('Your Sets');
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

  it('renders visual-first Shop with unified top-right Coin Purse, top-right prices, plain-English copy, Lock Mode & Co-Op controls', () => {
    let run = createLabRunForFighter('Axolotl', 9001);
    run = { ...run, coins: 120, hearts: 2, freeEvoTokens: 1, relics: [...run.relics, 'medic-pouch'] };
    const started = startLabFloor(run);
    run = started.run;
    const wonFight = { ...started.fight, status: 'won' as const, foeHp: 0 };
    const shopRun = advanceAfterLabFloorWin(run, wonFight);
    expect(shopRun.shop).not.toBeNull();

    const onNextFloor = jest.fn();
    const onBuyOffer = jest.fn();
    const onToggleLock = jest.fn();
    const onOpenEvoModal = jest.fn();

    const screen = render(
      wrap(
        <LabShopView
          run={shopRun}
          funRating={null}
          funTags={[]}
          onRateFight={noop}
          onBuyOffer={onBuyOffer}
          onToggleLock={onToggleLock}
          onReroll={noop}
          onOpenEvoModal={onOpenEvoModal}
          onNextFloor={onNextFloor}
          onOpenBuild={noop}
          onExit={noop}
          isCoop
          coopNextFloorLabel="READY FOR FLOOR 2 (1/2)"
          coopNextFloorActive={false}
        />
      )
    );

    const shopText = collectText(screen.toJSON());
    expect(screen.getByTestId('lab-shop-view')).toBeTruthy();
    // ONE single unified top-right coin purse (with initial +X¢ wave payout badge) — zero giant horizontal banner!
    expect(screen.getByTestId('lab-shop-coins')).toBeTruthy();
    expect(screen.getByTestId('lab-shop-coin-earned')).toBeTruthy();
    expect(screen.queryByTestId('lab-coin-bank')).toBeNull();
    expect(screen.getByTestId('lab-shop-price-0')).toBeTruthy();
    expect(screen.getByTestId('lab-shop-rarity-odds')).toBeTruthy();
    expect(screen.getByTestId('lab-shop-weapon-belt')).toBeTruthy();
    // Dropped between-game Board Blueprint & verbose rarity text labels!
    expect(screen.queryByTestId('lab-blueprint-slot-0')).toBeNull();
    expect(screen.queryByTestId('lab-forge-link')).toBeNull();
    expect(screen.queryByTestId('lab-shop-lock-0')).toBeNull();
    expect(shopText).not.toContain('COMMON');
    expect(shopText).not.toContain('UNCOMMON');
    expect(shopText).not.toContain('LEGENDARY');
    expect(shopText).not.toContain('RUN BOARD BLUEPRINT');
    // Hearts are not for sale: they come from items.
    expect(screen.queryByTestId('lab-shop-heal')).toBeNull();

    // Normal mode tap buys the item AND immediately clears the wave payout delta leaving total-only!
    fireEvent.press(screen.getByTestId('lab-shop-offer-0'));
    expect(onBuyOffer).toHaveBeenCalledWith(0);
    expect(onToggleLock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('lab-shop-coin-earned')).toBeNull();

    // Top-Bar Lock Mode toggle switches taps to save/lock for next floor!
    fireEvent.press(screen.getByTestId('lab-shop-lock-mode'));
    expect(screen.getByTestId('lab-lock-mode-banner')).toBeTruthy();
    fireEvent.press(screen.getByTestId('lab-shop-offer-1'));
    expect(onToggleLock).toHaveBeenCalledWith(1);
    expect(onBuyOffer).toHaveBeenCalledTimes(1);

    // Clicking Evolve opens dedicated Evolution modal
    fireEvent.press(screen.getByTestId('lab-shop-open-evo'));
    expect(onOpenEvoModal).toHaveBeenCalledTimes(1);

    // Nobody sends money to a friend
    expect(screen.queryByTestId('lab-shop-gift-ally')).toBeNull();
    // Co-Op ready button displays ready count
    expect(shopText).toContain('READY FOR FLOOR 2 (1/2)');
    expect(shopText).not.toMatch(BANNED_TRADEMARK);

    fireEvent.press(screen.getByTestId('lab-shop-next-floor'));
    expect(onNextFloor).toHaveBeenCalledTimes(1);
  });

  it('renders dedicated Free Evolution window (LabEvoModal) separate from Shop', () => {
    const run = { ...createLabRunForFighter('Orange Tabby', 5050), freeEvoTokens: 1, phase: 'shop' as const };
    const onEvolve = jest.fn();
    const onDismiss = jest.fn();
    const screen = render(
      wrap(<LabEvoModal run={run} onEvolveWeapon={onEvolve} onDismiss={onDismiss} />)
    );
    const text = collectText(screen.toJSON());
    expect(screen.getByTestId('lab-evo-window')).toBeTruthy();
    expect(text).toContain('FREE EVOLUTION');
    expect(text).toContain('EVOLVE A WEAPON');
    fireEvent.press(screen.getByTestId(`lab-evolve-${run.weapons[0]}`));
    expect(onEvolve).toHaveBeenCalledWith(run.weapons[0]);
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
    expect(text).toContain('TAKE FREE');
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

  it('renders Understudy copy status and ◀/▶ belt reorder controls in LabShopView', () => {
    const base = createLabRunForFighter('Orange Tabby', 9901);
    const withUnderstudy = generateLabShop(
      { ...base, floor: 2, coins: 120, weapons: ['understudy', 'blast-powder', 'flint-spark'] },
      0
    ).run;
    const onReorder = jest.fn();
    const view = render(
      wrap(
        <LabShopView
          run={withUnderstudy}
          funRating={null}
          funTags={[]}
          onRateFight={() => {}}
          onBuyOffer={() => {}}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onReorderWeapon={onReorder}
          onOpenBuild={() => {}}
          onNextFloor={() => {}}
          onExit={() => {}}
        />
      )
    );
    expect(view.getByTestId('lab-shop-understudy-status')).toBeTruthy();
    expect(collectText(view.toJSON())).toContain('MOVE RIGHT');
    fireEvent.press(view.getByTestId('lab-shop-weapon-move-right-0'));
    expect(onReorder).toHaveBeenCalledWith(0, 1);

    // When positioned at slot 1, shows ← COPIES Blast Powder
    const slot1Run = { ...withUnderstudy, weapons: ['blast-powder', 'understudy', 'flint-spark'] };
    const view2 = render(
      wrap(
        <LabShopView
          run={slot1Run}
          funRating={null}
          funTags={[]}
          onRateFight={() => {}}
          onBuyOffer={() => {}}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onReorderWeapon={onReorder}
          onOpenBuild={() => {}}
          onNextFloor={() => {}}
          onExit={() => {}}
        />
      )
    );
    expect(view2.getByTestId('lab-shop-understudy-status')).toBeTruthy();
    expect(collectText(view2.toJSON())).toContain('← COPIES Blast Powder');
  });

  it('renders simplified unified 4-card Shop (no Forge/Craft/Dare strips, bottom-left Build/Deck/Damage dock, Elite-only Evos)', () => {
    const started = startLabFloor(createLabRunForFighter('Axolotl', 42));
    const afterF1 = advanceAfterLabFloorWin(
      { ...started.run, weaponMastery: { 'echo-stone': 99, 'twin-seed': 99 } },
      { ...started.fight, foeHp: 0, status: 'won' }
    );
    const withTileItem = {
      ...afterF1,
      coins: 120,
      shop: {
        ...afterF1.shop!,
        offers: [
          ...afterF1.shop!.offers.slice(0, 3),
          { id: 'offer-tile', kind: 'craft' as const, itemId: 'craft-tile-power', rarity: 2 as const, price: 20, sold: false },
        ],
      },
    };
    const onBuyOffer = jest.fn();
    const onOpenBuild = jest.fn();
    const view = render(
      wrap(
        <LabShopView
          run={withTileItem}
          funRating={null}
          funTags={[]}
          onboardingStage={3}
          onRateFight={() => {}}
          onBuyOffer={onBuyOffer}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onOpenEvoModal={() => {}}
          onOpenBuild={onOpenBuild}
          onNextFloor={() => {}}
          onExit={() => {}}
        />
      )
    );

    // Zero Forge button / menu, zero separate Deck Craft / Crimson Dare strip!
    expect(view.queryByTestId('lab-shop-quick-bar')).toBeNull();
    expect(view.queryByTestId('lab-shop-forge-pill')).toBeNull();
    expect(view.queryByTestId('lab-shop-craft-dare-strip')).toBeNull();
    expect(view.queryByTestId('lab-shop-craft-tile')).toBeNull();
    expect(view.queryByTestId('lab-shop-dare-tile')).toBeNull();
    expect(view.queryByTestId('lab-shop-forge-tile')).toBeNull();

    // No Floor-1 evolution button even with maxed mastery!
    expect(view.queryByTestId('lab-shop-open-evo')).toBeNull();

    // Two things in the dock: Build (the deck and the damage are inside it) and Fight.
    expect(view.queryByTestId('lab-shop-deck-pill')).toBeNull();
    expect(view.queryByTestId('lab-shop-breakdown-btn')).toBeNull();
    expect(view.getByTestId('lab-shop-next-floor')).toBeTruthy();
    fireEvent.press(view.getByTestId('lab-shop-build-btn'));
    expect(onOpenBuild).toHaveBeenCalledTimes(1);

    // Clicking a Board-Tile item in the regular 4 offers opens the live board tile picker!
    fireEvent.press(view.getByTestId('lab-shop-offer-3'));
    expect(view.getByTestId('lab-board-forge-modal')).toBeTruthy();
    expect(onBuyOffer).not.toHaveBeenCalled();

    // Floor 3 Elite spark (`freeEvoTokens: 1`) unlocks Evolve button!
    const withSpark = { ...withTileItem, floor: 4, freeEvoTokens: 1 };
    const viewSpark = render(
      wrap(
        <LabShopView
          run={withSpark}
          funRating={null}
          funTags={[]}
          onRateFight={() => {}}
          onBuyOffer={onBuyOffer}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onOpenEvoModal={() => {}}
          onOpenBuild={() => {}}
          onNextFloor={() => {}}
          onExit={() => {}}
        />
      )
    );
    expect(viewSpark.getByTestId('lab-shop-open-evo')).toBeTruthy();

    // Paid Dare cards (Glass Vow) use Rare Purple rarity color (never red danger!), cost coins (never Free),
    // and NO card renders floating eyebrow tabs ("High Risk", "Fits your build", "Fits your hero", "Board Tile", "Deck", "Kept")!
    const withGlassVowAndLock = {
      ...afterF1,
      coins: 120,
      shop: {
        ...afterF1.shop!,
        offers: [
          { ...afterF1.shop!.offers[0], locked: true, fitsHero: true, synergyCallout: 'Chain synergy' },
          { id: 'offer-glass', kind: 'dare' as const, itemId: 'glass_vow', rarity: 3 as const, price: 22, sold: false },
          { id: 'offer-tile', kind: 'craft' as const, itemId: 'craft-tile-power', rarity: 2 as const, price: 20, sold: false },
          { id: 'offer-sig', kind: 'relic' as const, itemId: 'lucky-dice', rarity: 3 as const, price: 32, signature: true, sold: false },
        ],
      },
    };
    const viewCleanCards = render(
      wrap(
        <LabShopView
          run={withGlassVowAndLock}
          funRating={null}
          funTags={[]}
          onboardingStage={3}
          onRateFight={() => {}}
          onBuyOffer={onBuyOffer}
          onToggleLock={() => {}}
          onReroll={() => {}}
          onOpenEvoModal={() => {}}
          onOpenBuild={() => {}}
          onNextFloor={() => {}}
          onExit={() => {}}
        />
      )
    );
    const cleanText = collectText(viewCleanCards.toJSON());
    expect(cleanText).not.toContain('High Risk');
    expect(cleanText).not.toContain('Fits your build');
    expect(cleanText).not.toContain('Fits your hero');
    expect(cleanText).not.toContain('Made for');
    expect(cleanText).not.toContain('Board Tile');
    expect(cleanText).toContain('Glass Vow');
    // Glass Vow price tag shows 22 coins (NOT "Free")
    expect(collectText(viewCleanCards.getByTestId('lab-shop-price-1'))).toContain('22');
    expect(collectText(viewCleanCards.getByTestId('lab-shop-price-1'))).not.toContain('Free');
    // Glass Vow card uses Rare Purple border (#7C3AED), NEVER red (#B42318 / #DC2626)!
    const glassCardStyle = JSON.stringify(viewCleanCards.getByTestId('lab-shop-offer-1').props.style);
    expect(glassCardStyle).toContain('#7C3AED');
    expect(glassCardStyle).not.toContain('#B42318');
    expect(glassCardStyle).not.toContain('#DC2626');
    // Locked card keeps lock indicator inside its corner price tag (zero floating tab above card)
    expect(viewCleanCards.getByTestId('lab-shop-held-0')).toBeTruthy();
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

  it('dynamically updates "What do these words mean?" from the 4 active Shop cards on buy, reroll, and Buy & Fuse', () => {
    const started = startLabFloor(createLabRunForFighter('Corgi', 1337));
    const baseShopRun = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    const makeRunWithOffers = (
      offers: NonNullable<typeof baseShopRun.shop>['offers'],
      weapons = baseShopRun.weapons
    ) => ({
      ...baseShopRun,
      coins: 200,
      weapons,
      weaponSlots: weapons.map((id, i) => ({ uid: `w-${i}`, id })),
      shop: { ...baseShopRun.shop!, offers },
    });

    const initialOffers: NonNullable<typeof baseShopRun.shop>['offers'] = [
      { id: 'o0', kind: 'craft', itemId: 'craft-sticky-7', rarity: 2, price: 25, sold: false },
      { id: 'o1', kind: 'relic', itemId: 'kintsugi-gold', rarity: 3, price: 36, sold: false },
      { id: 'o2', kind: 'relic', itemId: 'silver-bullet', rarity: 3, price: 36, sold: false },
      { id: 'o3', kind: 'weapon', itemId: 'pinata', rarity: 2, price: 24, sold: false },
    ];

    const screen = render(
      wrap(
        <LabShopView
          run={makeRunWithOffers(initialOffers, ['pinata'])}
          funRating={null}
          funTags={[]}
          onboardingStage={2}
          onRateFight={noop}
          onBuyOffer={noop}
          onToggleLock={noop}
          onReroll={noop}
          onBuyAndFuse={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );

    // Tap "What do these words mean?" to reveal definitions for all 4 active cards (plus Fuse for Piñata self-fuse)
    fireEvent.press(screen.getByTestId('lab-shop-words'));
    const listText1 = collectText(screen.getByTestId('lab-shop-word-list'));
    expect(listText1).toContain('Deck');
    expect(listText1).toContain('Sticky');
    expect(listText1).toContain('Glass card');
    expect(listText1).toContain('All climb');
    expect(listText1).toContain('Elites & Bosses');
    expect(listText1).toContain('Piñata');
    expect(listText1).toContain('Fuse');
    // Unrelated terms not on the 4 cards above must not clutter the list
    expect(listText1).not.toContain('Steel card');
    expect(listText1).not.toContain('Spike trap');

    // Buying card 1 (Kintsugi Gold) removes Glass card & All climb while keeping the remaining 3 cards' words
    const afterBuyOffers = initialOffers.map((o, i) => (i === 1 ? { ...o, sold: true } : o));
    screen.rerender(
      wrap(
        <LabShopView
          run={makeRunWithOffers(afterBuyOffers, ['pinata'])}
          funRating={null}
          funTags={[]}
          onboardingStage={2}
          onRateFight={noop}
          onBuyOffer={noop}
          onToggleLock={noop}
          onReroll={noop}
          onBuyAndFuse={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );
    const listText2 = collectText(screen.getByTestId('lab-shop-word-list'));
    expect(listText2).not.toContain('Glass card');
    expect(listText2).not.toContain('All climb');
    expect(listText2).toContain('Sticky');
    expect(listText2).toContain('Elites & Bosses');
    expect(listText2).toContain('Piñata');

    // Rerolling to 4 new cards swaps the glossary dynamically to match the new 4 cards
    const rerolledOffers: NonNullable<typeof baseShopRun.shop>['offers'] = [
      { id: 'r0', kind: 'relic', itemId: 'smelt-hammer', rarity: 2, price: 24, sold: false },
      { id: 'r1', kind: 'relic', itemId: 'tardigrade-shell', rarity: 2, price: 26, sold: false },
      { id: 'r2', kind: 'relic', itemId: 'harvest-scythe', rarity: 3, price: 38, sold: false },
      { id: 'r3', kind: 'relic', itemId: 'midas-debt', rarity: 3, price: 42, sold: false },
    ];
    screen.rerender(
      wrap(
        <LabShopView
          run={makeRunWithOffers(rerolledOffers, ['blast-powder'])}
          funRating={null}
          funTags={[]}
          onboardingStage={2}
          onRateFight={noop}
          onBuyOffer={noop}
          onToggleLock={noop}
          onReroll={noop}
          onBuyAndFuse={noop}
          onOpenBuild={noop}
          onNextFloor={noop}
          onExit={noop}
        />
      )
    );
    const listText3 = collectText(screen.getByTestId('lab-shop-word-list'));
    expect(listText3).toContain('Blast');
    expect(listText3).toContain('Steel card');
    expect(listText3).toContain('Deck');
    expect(listText3).toContain('Shields');
    expect(listText3).toContain('Spike trap');
    expect(listText3).toContain('Growing card');
    expect(listText3).not.toContain('Sticky');
    expect(listText3).not.toContain('Piñata');
    expect(listText3).not.toContain('Fuse');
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
        shop: { ...baseShopRun.shop!, offers: initialOffers },
      };

      const buyCalls: Array<{ idx: number; streak?: number }> = [];
      const rerollCalls: number[] = [];
      const onAutoBuyStart = jest.fn();

      const ShopHarness: React.FC = () => {
        const [runState, setRunState] = React.useState(liveRun);
        return (
          <LabShopView
            run={runState}
            funRating={null}
            funTags={[]}
            onboardingStage={2}
            onRateFight={noop}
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
      // and opens the Shop Notes ledger below Tools with the newest rationale right at the top!
      fireEvent.press(view.getByTestId('lab-shop-auto-buy'));
      expect(onAutoBuyStart).toHaveBeenCalledTimes(1);
      expect(buyCalls).toEqual([{ idx: 0, streak: 1 }]);
      expect(collectText(view.getByTestId('lab-shop-auto-buy'))).toContain('Stop');
      expect(collectText(view.getByTestId('lab-auto-buy-build-pill'))).toContain('Laser build');
      expect(collectText(view.getByTestId('lab-auto-buy-entry-0'))).toContain('Optic Focus');

      // Beat 1 (t = 500 ms): skips Dare / Bone Dice / dead Sticky Shrapnel and Rolls!
      // Newest entry (Dodged & Rolled) pushes Optic Focus down to index 1!
      React.act(() => { jest.advanceTimersByTime(500); });
      expect(rerollCalls).toHaveLength(1);
      expect(buyCalls).toHaveLength(1);
      expect(collectText(view.getByTestId('lab-auto-buy-entry-0'))).toContain('Dodged & Rolled');
      expect(collectText(view.getByTestId('lab-auto-buy-entry-1'))).toContain('Optic Focus');

      // Beat 2 (t = 1000 ms): buys Northern Lights (idx 0, streak 2) -> now on top at index 0!
      React.act(() => { jest.advanceTimersByTime(500); });
      expect(buyCalls).toEqual([{ idx: 0, streak: 1 }, { idx: 0, streak: 2 }]);
      expect(collectText(view.getByTestId('lab-auto-buy-entry-0'))).toContain('Northern Lights');
      expect(collectText(view.getByTestId('lab-auto-buy-entry-1'))).toContain('Dodged & Rolled');

      // Beat 3 (t = 1500 ms): only 7 coins left -> stops automatically, restores Auto Buy, & shows finish sign-off!
      React.act(() => { jest.advanceTimersByTime(500); });
      expect(collectText(view.getByTestId('lab-shop-auto-buy'))).toContain('Auto Buy');
      expect(collectText(view.getByTestId('lab-auto-buy-ledger-done'))).toMatch(/Floor/);
      expect(liveRun.relics).toContain('optic-focus');
      expect(liveRun.relics).toContain('northern-lights');
      expect(liveRun.relics).not.toContain('bone-dice');
      expect(liveRun.relics).not.toContain('tardigrade-shell');
      expect(liveRun.relics).not.toContain('prism-veil');

      // Dismiss button cleanly hides the receipt slip once finished
      fireEvent.press(view.getByTestId('lab-auto-buy-ledger-dismiss'));
      expect(view.queryByTestId('lab-auto-buy-ledger')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('caps Shop Notes at 3 visible rows by default and expands/collapses all notes on tap', () => {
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
    // Newest entry is on top; 4th entry hidden behind toggle by default
    expect(collectText(view.getByTestId('lab-auto-buy-entry-0'))).toContain('Prism Lens');
    expect(view.queryByTestId('lab-auto-buy-entry-3')).toBeNull();
    expect(collectText(view.getByTestId('lab-auto-buy-ledger-toggle'))).toContain('See all 4 notes');

    // Expand reveals 4th entry; collapse restores top 3 cap
    fireEvent.press(view.getByTestId('lab-auto-buy-ledger-toggle'));
    expect(collectText(view.getByTestId('lab-auto-buy-entry-3'))).toContain('Prism Compass');
    expect(collectText(view.getByTestId('lab-auto-buy-ledger-toggle'))).toContain('Show top 3');

    fireEvent.press(view.getByTestId('lab-auto-buy-ledger-toggle'));
    expect(view.queryByTestId('lab-auto-buy-entry-3')).toBeNull();

    fireEvent.press(view.getByTestId('lab-auto-buy-ledger-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
