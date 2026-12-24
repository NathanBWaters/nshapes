/** Card badges keep to their rails, so none of them can cover a shape. The drawn result is checked in `e2e/card-badges.spec.ts`. */
import { BADGE_GAP, COMPACT_CARD_H, badgeWidth, cardBadgeLayout, fitBadges, foldRail } from '@/components/cardBadges';

const HEIGHTS = [70, 88, 104, COMPACT_CARD_H - 1, COMPACT_CARD_H, 160, 240];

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
});
