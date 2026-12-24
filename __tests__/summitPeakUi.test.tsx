/**
 * Summit Peak — Engine-Driven UI Integration & Adventure Consolidation Tests.
 *
 * Verifies:
 *  1. Main Menu promotes Summit Peak (`menu-lab`) as flagship roguelike & hides legacy Starfall Summit.
 *  2. Setup screen displays SUMMIT PEAK, 15 fighters (1:1 roster), and Solo / 2–8P Co-Op switcher.
 *  3. Battle screen renders shared Adventure Mode stage (`StageBackdrop`, `HpBar`, `GameBoard`) & Gear Rail.
 *  4. Breakdown Menu embeds TrioEvo's shared `<BattleDamageStory>` Weapon Damage Graph + match receipts.
 *  5. Shop View renders NB3 `<WeaponArtIcon>`, dynamic `medic-pouch` Heal, & Co-Op ready-up + Coin Gift.
 *  6. Zero legacy `"Contraption"` or third-party trademark strings appear anywhere in rendered UI.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import MainMenu from '@/components/MainMenu';
import { LabMode } from '@/lab/LabMode';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabBoardOverlay, LabHiddenChestUnderlay } from '@/lab/LabChainOverlay';
import { LabEvoModal } from '@/lab/LabEvoModal';
import { LabShopView } from '@/lab/LabShopView';
import { LabTreasureChestModal } from '@/lab/LabTreasureChestModal';
import { getLabFighterPassive, LAB_FIGHTER_PASSIVES } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin,
  createLabRunForFighter,
  createLabTreasurePreview,
  generateLabShop,
  resolveLabMatch,
  startLabFloor,
} from '@/lab/engine';
import { allSets } from '@/adventure/engine/sets';
import { resolveLabCoopVfxSource, serializeLabBuildForCoop } from '@/lab/useCoopLab';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText, noop } from './testUtils/coopSpireTestHarness';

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
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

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
  it('promotes Summit Peak on Main Menu and hides legacy Starfall Summit', () => {
    const onSelectLab = jest.fn();
    const screen = render(
      wrap(
        <MainMenu
          onSelectAdventure={noop}
          onSelectLab={onSelectLab}
          onSelectOptions={noop}
        />
      )
    );

    const text = collectText(screen.toJSON());
    expect(text).toContain('Summit Peak');
    expect(text).toContain('ROGUELIKE');
    expect(text).not.toContain('CONTRAPTION LAB');
    expect(text).not.toMatch(BANNED_TRADEMARK);
    expect(screen.queryByTestId('menu-spire')).toBeNull();
    expect(screen.getByTestId('menu-lab')).toBeTruthy();

    fireEvent.press(screen.getByTestId('menu-lab'));
    expect(onSelectLab).toHaveBeenCalledTimes(1);
  });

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

    // Selecting March Hare updates the 1:1 loadout preview (Crit starter weapon)
    fireEvent.press(screen.getByTestId(`lab-fighter-${getLabFighterPassive('March Hare').id}`));
    expect(screen.getByTestId('lab-hero-loadout')).toBeTruthy();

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
  });

  it('renders visual-first Shop with unified top-right Coin Purse, top-right prices, plain-English copy, Lock Mode & Co-Op controls', () => {
    let run = createLabRunForFighter('Axolotl', 9001);
    run = { ...run, coins: 120, hearts: 2, relics: [...run.relics, 'medic-pouch'] };
    const started = startLabFloor(run);
    run = started.run;
    const wonFight = { ...started.fight, status: 'won' as const, foeHp: 0 };
    const shopRun = advanceAfterLabFloorWin(run, wonFight);
    expect(shopRun.shop).not.toBeNull();

    const onCoopGift = jest.fn();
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
          onHeal={noop}
          onOpenEvoModal={onOpenEvoModal}
          onNextFloor={onNextFloor}
          onOpenBuild={noop}
          onOpenBreakdown={noop}
          onExit={noop}
          isCoop
          coopNextFloorLabel="READY FOR FLOOR 2 (1/2)"
          coopNextFloorActive={false}
          onSendShopGift={onCoopGift}
          shopGiftSent={false}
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
    // Medic Pouch boosts Shop Heal to +3 ♥
    expect(shopText).toContain('+3 ♥');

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

    // Co-Op Shop Gift button works
    const giftBtn = screen.getByTestId('lab-shop-gift-ally');
    fireEvent.press(giftBtn);
    expect(onCoopGift).toHaveBeenCalledTimes(1);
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
          onHeal={() => {}}
          onReorderWeapon={onReorder}
          onOpenBuild={() => {}}
          onOpenBreakdown={() => {}}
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
          onHeal={() => {}}
          onReorderWeapon={onReorder}
          onOpenBuild={() => {}}
          onOpenBreakdown={() => {}}
          onNextFloor={() => {}}
          onExit={() => {}}
        />
      )
    );
    expect(view2.getByTestId('lab-shop-understudy-status')).toBeTruthy();
    expect(collectText(view2.toJSON())).toContain('← COPIES Blast Powder');
  });
});
