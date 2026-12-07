import React from 'react';
import { render } from '@testing-library/react-native';
import type { Card } from '@/types';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergy';
import {
  CardMorphGlyph,
  SYNERGY_CARD_MORPHS,
  resolveCardExitMorph,
} from '@/adventure/fx/cardMorphs';
import { CardMorphPop, Ghost } from '@/adventure/fx/visuals';
import { FX_BUDGET, scriptFor, scriptHoldMs } from '@/adventure/fx/script';
import type { RunEvent } from '@/adventure/types';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
}));

const BASE_CARD: Card = {
  id: 'card-1',
  shape: 'diamond',
  color: 'red',
  number: 2,
  shading: 'solid',
  selected: false,
};

describe('Disney-style 30-node Synergy Card Exit Morphs', () => {
  it('defines metadata and renders a valid comic-ink SVG glyph for all 30 SYNERGY_ATTR_IDS', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(30);
    for (const id of SYNERGY_ATTR_IDS) {
      const spec = SYNERGY_CARD_MORPHS[id];
      expect(spec).toBeDefined();
      expect(spec.id).toBe(id);
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.accent).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(spec.bgTint).toMatch(/^#[0-9A-Fa-f]{6}$/);

      const view = render(<CardMorphGlyph synergy={id} size={64} />);
      expect(view.toJSON()).not.toBeNull();
    }
  });

  it('resolves explicit event types, card modifiers, weapon synergy profiles, and keyword fallbacks', () => {
    expect(resolveCardExitMorph({ type: 'fire' })).toBe('burn');
    expect(resolveCardExitMorph({ type: 'blast' })).toBe('destruction');
    expect(resolveCardExitMorph({ type: 'laser' })).toBe('destruction');
    expect(resolveCardExitMorph({ type: 'ricochet' })).toBe('destruction');
    expect(resolveCardExitMorph({ type: 'pinata_break' })).toBe('marks');
    expect(resolveCardExitMorph({ type: 'coins' })).toBe('coins');
    expect(resolveCardExitMorph({ type: 'link_burst' })).toBe('links');
    expect(resolveCardExitMorph({ type: 'grace' })).toBe('graces');
    expect(resolveCardExitMorph({ type: 'hint' })).toBe('hints');
    expect(resolveCardExitMorph({ type: 'heal' })).toBe('vitality');
    expect(resolveCardExitMorph({ type: 'hot_streak_hit' })).toBe('streaks');
    expect(resolveCardExitMorph({ type: 'trap_sprung' })).toBe('hazards');
    expect(resolveCardExitMorph({ type: 'parry' })).toBe('parries');
    expect(resolveCardExitMorph({ type: 'perfect_parry' })).toBe('parries');
    expect(resolveCardExitMorph({ type: 'rainbow' })).toBe('prism');
    expect(resolveCardExitMorph({ type: 'echo' })).toBe('echoes');
    expect(resolveCardExitMorph({ type: 'grow' })).toBe('field_size');

    // Card state modifiers
    expect(resolveCardExitMorph({ type: 'hit' }, { ...BASE_CARD, onFire: true })).toBe('burn');
    expect(resolveCardExitMorph({ type: 'hit' }, { ...BASE_CARD, holo: true })).toBe('holo');
    expect(resolveCardExitMorph({ type: 'hit' }, { ...BASE_CARD, marked: true })).toBe('marks');
    expect(resolveCardExitMorph({ type: 'hit' }, { ...BASE_CARD, bonusMoney: 5 })).toBe('coins');
    expect(resolveCardExitMorph({ type: 'hit' }, { ...BASE_CARD, frozen: 2 })).toBe('hazards');

    // Weapon Synergy Graph fallback
    expect(resolveCardExitMorph({ type: 'hit', source: 'w0:flint-spark#0' }, BASE_CARD)).toBe('burn');
    expect(resolveCardExitMorph({ type: 'hit' }, BASE_CARD, 'blast-powder')).toBe('destruction');

    // Plain hit with no modifier or weapon stays pure (null)
    expect(resolveCardExitMorph({ type: 'hit' }, BASE_CARD)).toBeNull();
  });

  it('renders morph overlays on Ghost and CardMorphPop without exceeding FX_BUDGET', () => {
    const rect = { x: 16, y: 200, w: 88, h: 108 };
    const ghostView = render(
      <Ghost
        rect={rect}
        card={BASE_CARD}
        broken
        how="shatter"
        color="#DC2626"
        morphSynergy="destruction"
      />,
    );
    expect(ghostView.getByTestId('fx-ghost')).toBeTruthy();
    expect(ghostView.getByTestId('fx-card-morph-destruction')).toBeTruthy();

    // When a weapon breaks a card in Classic mode, Ghost renders the weapon's own <WeaponArtwork> SVG
    const weaponGhostView = render(
      <Ghost
        rect={rect}
        card={BASE_CARD}
        broken
        how="shatter"
        color="#DC2626"
        morphSynergy="destruction"
        weaponName="Blast Powder"
        weaponRarity="rare"
      />,
    );
    expect(weaponGhostView.getByTestId('fx-card-morph-weapon-artwork').props.accessibilityLabel).toBe('Blast Powder');
    weaponGhostView.unmount();

    const popView = render(<CardMorphPop rect={rect} synergy="burn" />);
    expect(popView.getByTestId('fx-card-morph-pop-burn')).toBeTruthy();

    // Confirm FX_BUDGET ceilings remain intact (0 ms added to cascade or board settle)
    const events: RunEvent[] = [
      { id: 1, type: 'hit', amount: 14, slots: [0, 1, 2], cards: [BASE_CARD, BASE_CARD, BASE_CARD] },
      { id: 2, type: 'fire', amount: 2, slots: [3, 4], source: 'w0:flint-spark#0' },
      { id: 3, type: 'hit', amount: 8, text: 'Burn', slots: [3, 4], cards: [BASE_CARD, BASE_CARD], source: 'w0:flint-spark#0' },
      { id: 4, type: 'blast', amount: 18, text: '3', slots: [5, 6, 7], cards: [BASE_CARD, BASE_CARD, BASE_CARD], source: 'w1:blast-powder#0' },
    ];
    const script = scriptFor(events, {
      weapons: [
        { id: 'flint-spark', name: 'Flint Spark' },
        { id: 'blast-powder', name: 'Blast Powder' },
      ],
    });
    expect(scriptHoldMs(script)).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
    expect(FX_BUDGET.ghostBreakMs.shatter + FX_BUDGET.ghostSlackMs).toBeLessThanOrEqual(FX_BUDGET.maxBoardSettleMs);
  });
});
