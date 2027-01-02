/**
 * Card badge rails, 375px visual budget, 4 Single-Trait Wildcards, Material washes, Corner anchors,
 * Dynamic GameBoard sizes (6/9/12/15/18), Board-Slot Mat Tabs, Monkey Mirror Seam & Slot Picker Mode.
 * The drawn pixel overlap check runs in `e2e/card-badges.spec.ts`.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import {
  BADGE_GAP,
  COMPACT_CARD_H,
  STICKER_DEPTH,
  badgeWidth,
  cardBadgeLayout,
  fitBadges,
  foldRail,
  layoutBottomRail,
  layoutTopRail,
  matTabLayout,
} from '@/components/cardBadges';
import Card, { StaticCardFace, type VisualCard } from '@/components/Card';
import { getReachableWithinHops } from '@/components/BoardLinkTethers';
import { STAMP_MARK } from '@/components/cardMarks';
import GameBoard from '@/components/GameBoard';
import { CardCellProvider } from '@/components/cardCell';
import { CARD_MOTION } from '@/components/CardMotion';
import { COLORS } from '@/utils/colors';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const HEIGHTS = [70, 88, 104, COMPACT_CARD_H - 1, COMPACT_CARD_H, 160, 240];

const mkCard = (id: string, over: Partial<VisualCard> = {}): VisualCard => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 2,
  shading: 'solid',
  selected: false,
  ...over,
});

const mkBoardCards = (count: number): VisualCard[] => {
  const shapes: VisualCard['shape'][] = ['oval', 'squiggle', 'diamond'];
  const colors: VisualCard['color'][] = ['red', 'green', 'purple'];
  const shadings: VisualCard['shading'][] = ['solid', 'striped', 'open'];
  return Array.from({ length: count }, (_, idx) => ({
    id: `b-${idx}`,
    shape: shapes[idx % 3],
    color: colors[Math.floor(idx / 3) % 3],
    number: ((idx % 3) + 1) as VisualCard['number'],
    shading: shadings[(idx + Math.floor(idx / 3)) % 3],
    selected: false,
  }));
};

describe('card badge rails', () => {
  it.each([1, 1.15])('keeps every badge inside the room the shapes give up (text ×%s)', textScale => {
    for (const cellH of HEIGHTS) {
      const l = cardBadgeLayout({ cellW: 110, cellH, textScale, hasTop: true, hasBottom: true });
      expect(l.compact).toBe(cellH < COMPACT_CARD_H);
      // The card's own padding (3px) is part of the room on a short card.
      expect(l.edge + l.railH).toBeLessThanOrEqual(l.reserveBottom + 3);
      if (!l.compact) expect(l.railTop + l.railH).toBeLessThanOrEqual(l.reserveTop);
      expect(cellH - l.reserveTop - l.reserveBottom).toBeGreaterThan(cellH * 0.55);
    }
  });

  it('gives a card the same room with or without badges, so a badge never changes the size of a shape', () => {
    for (const cellH of HEIGHTS) {
      const bare = cardBadgeLayout({ cellW: 110, cellH, textScale: 1, hasTop: false, hasBottom: false });
      const full = cardBadgeLayout({ cellW: 110, cellH, textScale: 1, hasTop: true, hasBottom: true });
      expect([bare.reserveTop, bare.reserveBottom]).toEqual([full.reserveTop, full.reserveBottom]);
    }
  });

  it('shows only the badges that fit, and keeps room for the pill that counts the rest', () => {
    expect(fitBadges([20, 20], 42, 3)).toBe(2);
    expect(fitBadges([20, 20, 20], 20 + BADGE_GAP + 26, 3)).toBe(1);
    expect(fitBadges([20, 20, 20], 10, 3)).toBe(0);
    expect(fitBadges([20, 20, 20], 500, 2)).toBe(2);
    expect(badgeWidth('+12', { textScale: 1.15 })).toBeGreaterThan(badgeWidth('+12', { textScale: 1 }));
  });

  it('folds a crowded rail in order: sparkle, coin picture, then the pill', () => {
    const all = { coinW: 34, codesW: 0, holoW: 15, powerW: 28, chipsW: 26 };
    expect(foldRail({ ...all, railW: 120 })).toEqual({ holo: true, coinIcon: true, pill: true });
    expect(foldRail({ ...all, railW: 95 })).toEqual({ holo: false, coinIcon: true, pill: true });
    expect(foldRail({ ...all, railW: 82 })).toEqual({ holo: false, coinIcon: false, pill: true });
    expect(foldRail({ ...all, railW: 60 })).toEqual({ holo: false, coinIcon: false, pill: false });
  });

  it('budgets top rail corners without horizontal overlap across 375px phone widths', () => {
    // Plenty of width: Top-Left + Holo icon + Top-Right all fit cleanly.
    const wide = layoutTopRail({ railW: 108, leftW: 36, rightW: 28, hasHolo: true, holoWordW: 50, holoIconW: 19 });
    expect(wide.showRight).toBe(true);
    expect(wide.showHolo).toBe(true);
    expect(wide.showHoloWord).toBe(false);
    expect(wide.leftUsedW + wide.rightReservedW).toBeLessThanOrEqual(108);

    // Narrow cell: Holo yields first so Top-Left and Top-Right never collide.
    const tight = layoutTopRail({ railW: 72, leftW: 36, rightW: 28, hasHolo: true, holoWordW: 50, holoIconW: 19 });
    expect(tight.showRight).toBe(true);
    expect(tight.showHolo).toBe(false);
    expect(tight.leftUsedW + tight.rightReservedW).toBeLessThanOrEqual(72);

    // Extremely crowded Top-Left: Top-Right gracefully yields to bottom tray.
    const packed = layoutTopRail({ railW: 60, leftW: 48, rightW: 28, hasHolo: false, holoWordW: 50, holoIconW: 19 });
    expect(packed.showRight).toBe(false);
  });

  it('budgets bottom rail corners and keeps mat tabs within STICKER_DEPTH', () => {
    const spacious = layoutBottomRail({ railW: 108, powerW: 28, rightAnchorW: 26, hasLeftChips: true });
    expect(spacious.keepRightAnchor).toBe(true);
    expect(spacious.rightUsedW + spacious.leftAvailableW).toBeLessThanOrEqual(108);

    const cramped = layoutBottomRail({ railW: 72, powerW: 28, rightAnchorW: 26, hasLeftChips: true });
    expect(cramped.keepRightAnchor).toBe(false);
    expect(cramped.leftAvailableW).toBeGreaterThan(26);

    const normalTab = matTabLayout({ compact: false, textScale: 1 });
    const compactTab = matTabLayout({ compact: true, textScale: 1 });
    expect(normalTab.insetDepth).toBeLessThanOrEqual(STICKER_DEPTH);
    expect(compactTab.insetDepth).toBeLessThan(STICKER_DEPTH);
    expect(normalTab.top + normalTab.height).toBe(normalTab.insetDepth);
    expect(compactTab.top + compactTab.height).toBe(compactTab.insetDepth);
  });
});

describe('Card 375px Visual Budget: Materials, Corner Anchors & Border Rule', () => {
  it('enforces borders ONLY for selection across Glass, Steel Dud, Gold Foil, Sticky & Golden Egg states', () => {
    const baseStyle = StyleSheet.flatten(
      render(React.createElement(Card, { card: mkCard('plain'), onClick: jest.fn() })).getByTestId('card-oval-red-2-solid').props.style,
    );
    const states: Partial<VisualCard>[] = [
      { material: 'glass' },
      { material: 'steel' },
      { material: 'gold' },
      { stickyCharges: 2, health: 2 },
      { goldenEgg: true },
      { frozen: 2 },
      { isCrystalLocked: true, crystalHitsLeft: 3 },
      { isWild: true },
      { phantomWildOverlay: true },
    ];
    for (const [i, extra] of states.entries()) {
      const view = render(React.createElement(Card, { card: mkCard(`s-${i}`, extra), onClick: jest.fn() }));
      const st = StyleSheet.flatten(view.getByTestId('card-oval-red-2-solid').props.style);
      expect(st.borderColor).toBe(baseStyle.borderColor);
      expect(st.borderWidth).toBe(baseStyle.borderWidth);
      expect(view.queryByTestId('card-selected-ring')).toBeNull();
      view.unmount();
    }

    // Selected card IS the sole state using selection borders & ring.
    const selView = render(React.createElement(Card, { card: mkCard('sel'), selected: true, onClick: jest.fn() }));
    const selStyle = StyleSheet.flatten(selView.getByTestId('card-oval-red-2-solid').props.style);
    expect(selStyle.borderColor).toBe(COLORS.deepOnyx);
    expect(selView.getByTestId('card-selected-ring')).toBeTruthy();
  });

  it('renders distinct material faces (Glass emerald ×2, Steel ×1.3, Frozen Ice coverplate, Crystal Lock coverplate, Gold Foil 2×¢, Sticky)', () => {
    const glass = render(React.createElement(Card, { card: mkCard('g', { material: 'glass' }), onClick: jest.fn() }));
    expect(glass.getByTestId('card-glass-sheen')).toBeTruthy();
    expect(glass.getByTestId('card-glass-badge')).toBeTruthy();
    const glassCardStyle = StyleSheet.flatten(glass.getByTestId('card-oval-red-2-solid').props.style);

    const steel = render(React.createElement(Card, { card: mkCard('st', { material: 'steel' }), onClick: jest.fn() }));
    expect(steel.getByTestId('card-steel-sheen')).toBeTruthy();
    expect(steel.getByTestId('card-steel-face')).toBeTruthy();
    expect(steel.getByText('×1.3')).toBeTruthy();
    const steelCardStyle = StyleSheet.flatten(steel.getByTestId('card-oval-red-2-solid').props.style);

    const frozen = render(React.createElement(Card, { card: mkCard('fr', { frozen: 2, locked: true }), onClick: jest.fn() }));
    expect(frozen.getByTestId('card-frost-sheen')).toBeTruthy();
    expect(frozen.getByTestId('card-frozen-face')).toBeTruthy();
    expect(frozen.getByTestId('card-frost-badge')).toBeTruthy();
    expect(frozen.getByText('FROZEN')).toBeTruthy();
    expect(frozen.getByText('2 MATCHES')).toBeTruthy();
    // Frozen unmatchable coverplate hides the card's match shapes (no shape SVG Circle/Polygon inside #card-shapes)
    expect(frozen.UNSAFE_queryAllByType('Circle' as never)).toHaveLength(0);
    const frozenCardStyle = StyleSheet.flatten(frozen.getByTestId('card-oval-red-2-solid').props.style);

    const crystal = render(
      React.createElement(Card, { card: mkCard('cr', { isCrystalLocked: true, crystalHitsLeft: 3, locked: true }), onClick: jest.fn() }),
    );
    expect(crystal.getByTestId('card-crystal-sheen')).toBeTruthy();
    expect(crystal.getByTestId('card-crystal-face')).toBeTruthy();
    expect(crystal.getByTestId('card-crystal-badge')).toBeTruthy();
    expect(crystal.getByText('LOCKED')).toBeTruthy();
    expect(crystal.getByText('3 HITS')).toBeTruthy();
    const crystalCardStyle = StyleSheet.flatten(crystal.getByTestId('card-oval-red-2-solid').props.style);

    const gold = render(React.createElement(Card, { card: mkCard('au', { material: 'gold' }), onClick: jest.fn() }));
    expect(gold.getByTestId('card-gold-sheen')).toBeTruthy();
    expect(gold.getByTestId('card-gold-foil-badge')).toBeTruthy();
    expect(gold.getByText('2×¢')).toBeTruthy();
    const goldCardStyle = StyleSheet.flatten(gold.getByTestId('card-oval-red-2-solid').props.style);

    const holo = render(React.createElement(Card, { card: mkCard('ho', { holo: true }), onClick: jest.fn() }));
    expect(holo.getByTestId('card-holo-sheen')).toBeTruthy();
    const holoCardStyle = StyleSheet.flatten(holo.getByTestId('card-oval-red-2-solid').props.style);

    // Every special card background uses its own distinct color family (Glass != Frozen != Steel != Crystal != Gold != Holo).
    const distinctBgs = new Set([
      glassCardStyle.backgroundColor,
      steelCardStyle.backgroundColor,
      frozenCardStyle.backgroundColor,
      crystalCardStyle.backgroundColor,
      goldCardStyle.backgroundColor,
      holoCardStyle.backgroundColor,
    ]);
    expect(distinctBgs.size).toBe(6);

    const sticky = render(React.createElement(Card, { card: mkCard('stk', { stickyCharges: 2 }), onClick: jest.fn() }));
    expect(sticky.getByTestId('card-sticky-badge')).toBeTruthy();
    expect(sticky.getByTestId('card-sticky-drop')).toBeTruthy();
    expect(sticky.getByText('2')).toBeTruthy();

    // If a Glass card is temporarily frozen, Frozen coverplate wins cleanly and hides Glass shapes/badges until thawed.
    const frozenGlass = render(
      React.createElement(Card, { card: mkCard('fg', { material: 'glass', frozen: 2, locked: true }), onClick: jest.fn() }),
    );
    expect(frozenGlass.getByTestId('card-frozen-face')).toBeTruthy();
    expect(frozenGlass.queryByTestId('card-glass-sheen')).toBeNull();
    expect(frozenGlass.queryByTestId('card-glass-badge')).toBeNull();
  });

  it('renders Top-Right Retrigger / Bomb countdown, Bottom-Right Pop-Off Stamps / Orchard, and Bottom-Left Frost / Ball / Phantom', () => {
    const retrig = render(React.createElement(Card, { card: mkCard('r1', { retriggerCount: 2 }), onClick: jest.fn() }));
    expect(retrig.getByTestId('card-retrigger-badge')).toBeTruthy();
    expect(retrig.getByTestId('icon-lorc/cycle')).toBeTruthy();
    expect(retrig.getByText('2')).toBeTruthy();

    const bomb = render(
      React.createElement(Card, { card: mkCard('b1', { isTrapBomb: true }), bombCountdownSec: 18, onClick: jest.fn() }),
    );
    expect(bomb.getByTestId('card-trap-bomb-badge')).toBeTruthy();
    expect(bomb.getByText('18s')).toBeTruthy();

    for (const stamp of ['oil', 'powder', 'prism', 'mirror', 'time_crystal'] as const) {
      const sv = render(React.createElement(Card, { card: mkCard(`st-${stamp}`, { stamps: [stamp] }), onClick: jest.fn() }));
      expect(sv.getByTestId(`card-mark-${STAMP_MARK[stamp]}`)).toBeTruthy();
      sv.unmount();
    }

    const bonsai = render(
      React.createElement(Card, { card: mkCard('bon', { orchardKind: 'bonsai', orchardStacks: 2 }), onClick: jest.fn() }),
    );
    expect(bonsai.getByTestId('card-orchard-badge')).toBeTruthy();
    expect(bonsai.getByText('2/3')).toBeTruthy();

    const frostBallPhantom = render(
      React.createElement(Card, {
        card: mkCard('fbp', { frozen: 2, isGoldenBall: true, phantomWildOverlay: true }),
        onClick: jest.fn(),
      }),
    );
    expect(frostBallPhantom.getByTestId('card-golden-ball-badge')).toBeTruthy();
    expect(frostBallPhantom.getByTestId('card-frost-badge')).toBeTruthy();
  });

  it('renders all 4 Single-Trait Wildcards (Color, Shape, Number with 1·2·3 + fan, Shading) and Full Wildcard ½ badge', () => {
    const wColor = render(
      React.createElement(Card, { card: mkCard('wc'), wildMask: { color: true }, onClick: jest.fn() }),
    );
    expect(wColor.getByTestId('card-wild-color')).toBeTruthy();

    const wShape = render(
      React.createElement(Card, { card: mkCard('ws', { wildMask: { shape: true } }), onClick: jest.fn() }),
    );
    expect(wShape.getByTestId('card-wild-shape')).toBeTruthy();

    const wNum = render(
      React.createElement(Card, { card: mkCard('wn', { wildMask: { number: true } }), onClick: jest.fn() }),
    );
    expect(wNum.getByTestId('card-wild-number')).toBeTruthy();
    expect(wNum.getByTestId('card-wild-number-fan')).toBeTruthy();
    expect(wNum.getByTestId('card-wild-number-badge')).toBeTruthy();
    expect(wNum.getByText('1·2·3')).toBeTruthy();

    const wShade = render(
      React.createElement(Card, { card: mkCard('wsh', { wildMask: { shading: true } }), onClick: jest.fn() }),
    );
    expect(wShade.getByTestId('card-wild-shading')).toBeTruthy();

    const fullWild = render(
      React.createElement(Card, { card: mkCard('fw', { isWild: true }), onClick: jest.fn() }),
    );
    expect(fullWild.getByTestId('card-wild')).toBeTruthy();
    expect(fullWild.getByTestId('card-wild-half-badge')).toBeTruthy();
    expect(fullWild.getByText('½')).toBeTruthy();

    // StaticCardFace renders zero-hook Single-Trait Wildcards & Steel cleanly too.
    const staticWild = render(
      React.createElement(StaticCardFace, { card: mkCard('swf', { wildMask: { number: true }, material: 'glass' }) }),
    );
    expect(staticWild.getByText('1·2·3')).toBeTruthy();
  });
});

describe('GameBoard Dynamic Sizes, Mat Tabs, Mirror Seam & Slot Picker Mode', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([6, 9, 12, 15, 18])('renders %s cards across dynamic rows cleanly on 3 columns', count => {
    const view = render(
      React.createElement(GameBoard, {
        cards: mkBoardCards(count),
        columns: 3,
        activeAttributes: ['shape', 'color', 'number'],
        isPlayerTurn: true,
        onMatch: jest.fn(),
        onInvalidSelection: jest.fn(),
      }),
    );
    const expectedRows = Math.ceil(count / 3);
    for (let r = 0; r < expectedRows; r++) {
      expect(view.getByTestId(`card-row-${r}`)).toBeTruthy();
    }
    expect(view.queryByTestId(`card-row-${expectedRows}`)).toBeNull();
  });

  it('renders Board-Slot Top Mat Tabs (Spot Power, Slot Stamps, Cairn slot 4) and Monkey Mirror seam', () => {
    const cards = mkBoardCards(12);
    const slotPower = Array.from({ length: 12 }, (_, i) => (i === 4 ? 15 : i === 7 ? 8 : 0));
    const slotStamps = Array.from({ length: 12 }, (_, i) => (i === 7 ? 'echo_well' : i === 2 ? 'oil' : 'none')) as (
      | 'none'
      | 'echo_well'
      | 'oil'
    )[];
    const view = render(
      React.createElement(GameBoard, {
        cards,
        columns: 3,
        activeAttributes: ['shape', 'color', 'number'],
        slotPower,
        slotStamps,
        cairnSlot: 4,
        mirrorSeamActive: true,
        onMatch: jest.fn(),
        onInvalidSelection: jest.fn(),
      }),
    );

    // Measure grid so SVG underlays mount cleanly.
    const grid = view.UNSAFE_getAllByProps({ nativeID: 'gameboard-grid' })[0];
    act(() => {
      fireEvent(grid, 'layout', { nativeEvent: { layout: { width: 357, height: 480 } } });
    });

    expect(view.getByTestId('board-slot-mat-tab-4')).toBeTruthy();
    expect(view.getByTestId('board-slot-cairn-4')).toBeTruthy();
    expect(view.getByText('+15')).toBeTruthy();
    expect(view.getByTestId('board-slot-mat-tab-7')).toBeTruthy();
    expect(view.getByTestId('board-slot-mat-tab-2')).toBeTruthy();
    expect(view.getByTestId('board-mirror-seam')).toBeTruthy();
  });

  it('supports Interactive Slot Picker Mode (selectableSlots + onSelectSlot) without SET matching', () => {
    const cards = mkBoardCards(9);
    const onSelectSlot = jest.fn();
    const onMatch = jest.fn();
    const view = render(
      React.createElement(GameBoard, {
        cards,
        columns: 3,
        activeAttributes: ['shape', 'color', 'number'],
        selectableSlots: [1, 4, 7],
        selectedSlotIndex: 4,
        onSelectSlot,
        onMatch,
        onInvalidSelection: jest.fn(),
      }),
    );

    expect(view.getByTestId('board-slot-picker-target-1')).toBeTruthy();
    expect(view.getByTestId('board-slot-picker-target-4')).toBeTruthy();
    expect(view.queryByTestId('board-slot-picker-target-0')).toBeNull();

    // Tapping a selectable slot activates on press release (not pressIn) so modal slot pickers
    // never dismiss mid-gesture and bleed clicks to Shop offers behind the modal.
    const slot1Card = view.getByTestId(`card-${cards[1].shape}-${cards[1].color}-${cards[1].number}-${cards[1].shading}`);
    act(() => {
      fireEvent(slot1Card, 'pressIn');
    });
    expect(onSelectSlot).not.toHaveBeenCalled();
    act(() => {
      fireEvent.press(slot1Card);
    });
    expect(onSelectSlot).toHaveBeenCalledTimes(1);
    expect(onSelectSlot).toHaveBeenCalledWith(1);
    expect(onMatch).not.toHaveBeenCalled();

    // Tapping a non-selectable slot does nothing.
    const slot0Card = view.getByTestId(`card-${cards[0].shape}-${cards[0].color}-${cards[0].number}-${cards[0].shading}`);
    act(() => {
      fireEvent.press(slot0Card);
    });
    expect(onSelectSlot).toHaveBeenCalledTimes(1);
  });

  it('accepts valid Single-Trait Wildcard Sets and ignores taps on Steel Dud cards during normal play', () => {
    jest.useFakeTimers();
    const cards: VisualCard[] = [
      mkCard('c1', { shape: 'oval', color: 'red', number: 1 }),
      mkCard('c2', { shape: 'oval', color: 'green', number: 1 }),
      // Wild Color completes Red + Green + (Wild Color -> Purple)!
      mkCard('c3', { shape: 'oval', color: 'red', number: 1, wildMask: { color: true } }),
      mkCard('st1', { shape: 'diamond', color: 'purple', number: 3, material: 'steel' }),
      mkCard('c5', { shape: 'diamond', color: 'red', number: 2 }),
      mkCard('c6', { shape: 'squiggle', color: 'purple', number: 2 }),
    ];
    const onMatch = jest.fn();
    const onInvalid = jest.fn();
    const view = render(
      React.createElement(GameBoard, {
        cards,
        columns: 3,
        activeAttributes: ['shape', 'color', 'number'],
        isPlayerTurn: true,
        onMatch,
        onInvalidSelection: onInvalid,
      }),
    );

    // Tapping Steel Dud must be ignored (unmatchable).
    act(() => {
      fireEvent(view.getByTestId('card-diamond-purple-3-solid'), 'pressIn');
    });
    expect(view.getByTestId('card-diamond-purple-3-solid').props.accessibilityState?.selected).toBe(false);

    // Selecting the 3 cards including Wild Color commits a valid Set!
    const redOvals = view.getAllByTestId('card-oval-red-1-solid');
    act(() => {
      fireEvent(redOvals[0], 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
      fireEvent(redOvals[1], 'pressIn');
    });
    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });
    expect(onMatch).toHaveBeenCalledTimes(1);
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it('scopes BoardLinkTethers hop preview to 1-hop / 2-hop instead of ∞-hop and filters inactive wildMask traits on 2T boards', () => {
    const chain = [
      { id: 'e0', positionA: 0, positionB: 1, createdAt: 0 },
      { id: 'e1', positionA: 1, positionB: 2, createdAt: 0 },
      { id: 'e2', positionA: 2, positionB: 3, createdAt: 0 },
    ];
    const hop1 = getReachableWithinHops(chain, [0], 1);
    expect([...hop1.reachableSlots].sort()).toEqual([0, 1]);
    expect([...hop1.reachableEdgeIndices].sort()).toEqual([0]);

    const hop2 = getReachableWithinHops(chain, [0], 2);
    expect([...hop2.reachableSlots].sort()).toEqual([0, 1, 2]);
    expect([...hop2.reachableEdgeIndices].sort()).toEqual([0, 1]);

    // 2-trait board (color + shape): inactive shading wildMask should NOT draw card-wild-shading.
    const cards: VisualCard[] = [
      mkCard('w-dead', { wildMask: { shading: true } }),
      ...mkBoardCards(5),
    ];
    const view = render(
      React.createElement(GameBoard, {
        cards,
        columns: 3,
        activeAttributes: ['color', 'shape'],
        onMatch: jest.fn(),
        onInvalidSelection: jest.fn(),
      }),
    );
    expect(view.queryByTestId('card-wild-shading')).toBeNull();
    view.unmount();

    // Card power badge and Gold Foil 2×¢ badge use distinct palettes from Coins and weak BoardSlotMatTab.
    const powerView = render(React.createElement(Card, { card: mkCard('pwr', { bonusPoints: 12 }), onClick: jest.fn() }));
    const powerBg = StyleSheet.flatten(powerView.getByTestId('card-power-badge').props.style).backgroundColor;
    powerView.unmount();

    const coinGoldView = render(React.createElement(Card, { card: mkCard('cg', { material: 'gold', bonusMoney: 4 }), onClick: jest.fn() }));
    const goldBg = StyleSheet.flatten(coinGoldView.getByTestId('card-gold-foil-badge').props.style).backgroundColor;
    const coinBg = StyleSheet.flatten(coinGoldView.getByTestId('card-coin-badge').props.style).backgroundColor;
    coinGoldView.unmount();

    expect(goldBg).not.toBe(coinBg);
    expect(powerBg).not.toBe('#EFECE6');
  });
});

describe('what the foe put on a card', () => {
  const MARKS: [string, Partial<VisualCard>][] = [
    ['card-bombed-chest-badge', { isBombedChest: true, isTrapBomb: true }],
    ['card-trap-bomb-badge', { isTrapBomb: true }],
    ['card-trap-spike-badge', { isTrapSpike: true }],
    ['card-brain-badge', { isBrainCard: true }],
    ['card-gleam-badge', { isGleam: true }],
  ];
  const BUSY: Partial<VisualCard> = { material: 'gold', bonusMoney: 18, bonusPoints: 18, holo: true, retriggers: 2, stamps: ['time_crystal'], marks: 2 } as Partial<VisualCard>;
  it.each(MARKS)('%s is seen on the busiest card, on every phone', (testID, mark) => {
    // [cell width, cell height]: a small phone with 9 and 18 cards, a phone, and a board of 6 tall cards.
    for (const [w, h] of [[92, 94], [92, 64], [110, 88], [110, 120], [110, 200]]) {
      const card = React.createElement(Card, { card: mkCard('busy', { ...BUSY, ...mark }), bombCountdownSec: 'isTrapBomb' in mark ? 24 : null, onClick: () => {} });
      const view = render(React.createElement(CardCellProvider, { w, h }, card));
      expect([w, h, view.queryAllByTestId(testID).length]).toEqual([w, h, 1]);
      view.unmount();
    }
  });
});

describe('Round 3 sole-chip & Greedy Chest B overflow regression + Best spot mat tab', () => {
  it('formats greedy-chest:B (+4352·+384¢) compactly and NEVER collapses a sole chip into +1 at 90x64 demo scale', () => {
    for (const [w, h] of [[90, 64], [104, 76], [72, 60], [110, 120]]) {
      const chestCard = mkCard('gc-b', { orchardKind: 'greedy_chest', chest: 4352, chestCoins: 384 });
      const view = render(
        React.createElement(CardCellProvider, { w, h }, React.createElement(Card, { card: chestCard, onClick: jest.fn() })),
      );
      expect(view.getByTestId('card-orchard-badge')).toBeTruthy();
      expect(view.getByTestId('icon-delapouite/mimic-chest')).toBeTruthy();
      expect(view.queryByTestId('card-state-overflow')).toBeNull();
      expect(view.getByText(/4\.4k.*384¢/)).toBeTruthy();
      view.unmount();
    }
  });

  it('keeps BoardSlotMatTab isBest clean: stacked stone cairn icon + spot number without redundant anvil or dead Best text', () => {
    const cards = mkBoardCards(12);
    const slotPower = Array.from({ length: 12 }, (_, i) => (i === 4 ? 20 : i === 2 ? 6 : 0));
    const view = render(
      React.createElement(GameBoard, {
        cards,
        columns: 3,
        activeAttributes: ['shape', 'color', 'number'],
        slotPower,
        showBestSpot: true,
        onMatch: jest.fn(),
        onInvalidSelection: jest.fn(),
      }),
    );
    const bestTab = view.getByTestId('board-slot-mat-tab-4');
    expect(view.getByTestId('board-slot-best-4')).toBeTruthy();
    expect(view.getByText('+20')).toBeTruthy();
    expect(view.queryByText(/Best/)).toBeNull();
    // Best spot shows stone cairn (`lorc/turtle`), not a redundant second anvil icon beside it
    expect(within(bestTab).getByTestId('icon-lorc/turtle')).toBeTruthy();
    expect(within(bestTab).queryByTestId('icon-lorc/anvil')).toBeNull();
    view.unmount();
  });

  it('compacts Piñata bounty >= 1000 via formatCompactOrchardNum so Lv 3–5 Gilded Jackpot never overflows', () => {
    const lv3Pinata = mkCard('pinata-lv3', { bounty: 1221, health: 1, stickyCharges: 1 });
    const v1 = render(React.createElement(CardCellProvider, { w: 92, h: 74 }, React.createElement(Card, { card: lv3Pinata, onClick: jest.fn() })));
    expect(v1.getByText('+1.2k!')).toBeTruthy();
    v1.unmount();

    const lv5Pinata = mkCard('pinata-lv5', { bounty: 4550, health: 2, stickyCharges: 2 });
    const v2 = render(React.createElement(CardCellProvider, { w: 92, h: 74 }, React.createElement(Card, { card: lv5Pinata, onClick: jest.fn() })));
    expect(v2.getByText('+4.5k (2)')).toBeTruthy();
    v2.unmount();
  });

  it('hides Magnet/Mark/Piñata markFlavor badge behind locked covers (Frozen, Crystal Lock, Steel)', () => {
    const lockedCases: Partial<VisualCard>[] = [
      { marked: true, frozen: 2, locked: true },
      { magnet: true, isCrystalLocked: true, crystalHitsLeft: 3, locked: true },
      { bounty: 40, material: 'steel' },
    ];
    for (const [idx, extra] of lockedCases.entries()) {
      const view = render(React.createElement(Card, { card: mkCard(`locked-mark-${idx}`, extra), onClick: jest.fn() }));
      expect(view.queryByTestId('card-marked-badge')).toBeNull();
      view.unmount();
    }

    const liveMarked = render(React.createElement(Card, { card: mkCard('live-mark', { marked: true }), onClick: jest.fn() }));
    expect(liveMarked.getByTestId('card-marked-badge')).toBeTruthy();
    liveMarked.unmount();
  });

  it('hides coin badges behind locked covers (Steel, Frozen, Crystal Lock) in normal, compact-hazard, and StaticCardFace renders', () => {
    const lockedCases: Partial<VisualCard>[] = [
      { bonusMoney: 4, material: 'steel' },
      { bonusMoney: 4, frozen: 2, locked: true },
      { bonusMoney: 20, isCrystalLocked: true, crystalHitsLeft: 3, locked: true },
    ];
    for (const [idx, extra] of lockedCases.entries()) {
      for (const [w, h] of [[110, 120], [92, 64]]) {
        const view = render(
          React.createElement(
            CardCellProvider,
            { w, h },
            React.createElement(Card, { card: mkCard(`locked-coin-${idx}-${w}`, extra), onClick: jest.fn() }),
          ),
        );
        expect(view.queryByTestId('card-coin-badge')).toBeNull();
        expect(view.queryByText(`+${extra.bonusMoney}`)).toBeNull();
        view.unmount();
      }
      const staticView = render(
        React.createElement(StaticCardFace, { card: mkCard(`static-locked-coin-${idx}`, extra), cellW: 110, cellH: 120 }),
      );
      expect(staticView.queryByText(`+${extra.bonusMoney}`)).toBeNull();
      staticView.unmount();
    }

    const liveCoin = render(React.createElement(Card, { card: mkCard('live-coin', { bonusMoney: 4 }), onClick: jest.fn() }));
    expect(liveCoin.getByTestId('card-coin-badge')).toBeTruthy();
    expect(liveCoin.getByText('+4')).toBeTruthy();
    liveCoin.unmount();

    const staticLiveCoin = render(React.createElement(StaticCardFace, { card: mkCard('static-live-coin', { bonusMoney: 4 }), cellW: 110, cellH: 120 }));
    expect(staticLiveCoin.getByText('+4')).toBeTruthy();
    staticLiveCoin.unmount();
  });

  it('never renders a ghost Sticky badge or sticky a11y text on Orchard cards even with legacy stamps:["sticky"] or stickyCharges', () => {
    const orchards: Partial<VisualCard>[] = [
      { orchardKind: 'greedy_chest', chest: 76, chestCoins: 7, stamps: ['sticky'] },
      { orchardKind: 'chrysalis', orchardStacks: 1, stickyCharges: 2, health: 2, stamps: ['sticky'] },
      { orchardKind: 'bonsai', orchardStacks: 2, stickyCharges: 1, stamps: ['sticky'] },
      { orchardKind: 'piggy_nest', orchardStacks: 1, stamps: ['sticky'] },
      { orchardKind: 'golden_egg', goldenEgg: true, stamps: ['sticky'] },
      { goldenEgg: true, stamps: ['sticky'], stickyCharges: 2 },
    ];
    for (const [idx, extra] of orchards.entries()) {
      const view = render(React.createElement(Card, { card: mkCard(`orchard-no-sticky-${idx}`, extra), onClick: jest.fn() }));
      expect(view.queryByTestId('card-sticky-badge')).toBeNull();
      expect(view.getByTestId('card-oval-red-2-solid').props.accessibilityLabel).not.toMatch(/sticky/i);
      view.unmount();
    }
  });
});
