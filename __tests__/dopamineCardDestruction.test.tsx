import React from 'react';
import { render } from '@testing-library/react-native';
import { FX_BUDGET } from '@/adventure/fx/script';
import {
  CARD_DESTRUCTION_STYLES,
  clampDestructionMs,
  DESTRUCTION_STYLE_SPECS,
  isCardDestructionStyle,
  type CardDestructionStyle,
  type DestructionMode,
} from '@/adventure/fx/dopamineMax/destructionStyles';
import { DopamineCardDestruction } from '@/adventure/fx/dopamineMax/DopamineCardDestruction';
import type { Rect } from '@/adventure/fx/types';
import type { Card } from '@/types';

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

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

const EXPECTED_STYLES: readonly CardDestructionStyle[] = [
  'slice-diagonal',
  'shatter-blast',
  'prism-vaporise',
  'inferno-char',
  'pinball-ricochet',
  'frost-shatter',
  'pinata-confetti',
  'chain-yank',
  'magnet-collapse',
  'mirror-fracture',
  'vortex-abyss',
  'coin-mint',
  'chrono-rewind',
  'echo-ripple',
  'sonic-bass',
  'botanical-bloom',
];

const SAMPLE_CARD: Card = {
  id: 'card-test-1',
  shape: 'diamond',
  color: 'red',
  number: 2,
  shading: 'solid',
  background: 'white',
  selected: true,
  isHint: true,
  onFire: true,
};

const SAMPLE_RECT: Rect = { x: 24, y: 120, w: 96, h: 124 };

describe('DESTRUCTION_STYLE_SPECS choreography catalog', () => {
  it('defines all 16 exact CardDestructionStyle specs with unique overlays and valid modes', () => {
    expect(CARD_DESTRUCTION_STYLES).toEqual(EXPECTED_STYLES);
    expect(Object.keys(DESTRUCTION_STYLE_SPECS).sort()).toEqual([...EXPECTED_STYLES].sort());

    const overlays = new Set<string>();
    const modes = new Set<DestructionMode>();

    for (const styleKind of EXPECTED_STYLES) {
      expect(isCardDestructionStyle(styleKind)).toBe(true);
      const spec = DESTRUCTION_STYLE_SPECS[styleKind];
      expect(spec.id).toBe(styleKind);
      expect(spec.label.length).toBeGreaterThan(0);
      expect(['split-halves', 'quad-shatter', 'scanline-bands', 'single-body']).toContain(spec.mode);
      expect(['diagonal', 'radial', 'hex', 'mirror', 'none']).toContain(spec.crackPattern);

      // Every destruction strictly fits inside FX_BUDGET.ghostBreakMs.shatter (0 ms added to FX_BUDGET!)
      expect(spec.budgetMs).toBeGreaterThan(0);
      expect(spec.budgetMs).toBeLessThanOrEqual(FX_BUDGET.ghostBreakMs.shatter);

      // Pure normalized [0..1] timing invariants
      expect(spec.hitFreezeShare).toBeGreaterThanOrEqual(0);
      expect(spec.hitFreezeShare).toBeLessThanOrEqual(0.35);
      expect(spec.timings.impactEndT).toBeGreaterThanOrEqual(0);
      expect(spec.timings.impactEndT).toBeLessThanOrEqual(spec.timings.fadeStartT);
      expect(spec.timings.fadeStartT).toBeLessThanOrEqual(1);
      expect(spec.timings.overlayFadeT).toBeGreaterThan(0);
      expect(spec.timings.overlayFadeT).toBeLessThanOrEqual(1);

      // Unmistakably unique overlay per style
      overlays.add(spec.overlay);
      modes.add(spec.mode);
    }

    expect(overlays.size).toBe(16);
    expect(modes).toEqual(new Set(['split-halves', 'quad-shatter', 'scanline-bands', 'single-body']));
    expect(isCardDestructionStyle('unknown-style')).toBe(false);
  });

  it('preserves signature choreography constants across headline styles', () => {
    const slice = DESTRUCTION_STYLE_SPECS['slice-diagonal'];
    expect(slice.mode).toBe('split-halves');
    expect(Math.round(slice.hitFreezeShare * slice.budgetMs)).toBe(24);
    expect(slice.motion.pieceSpreadX).toBe(24);
    expect(slice.motion.pieceSpreadY).toBe(14);

    expect(DESTRUCTION_STYLE_SPECS['shatter-blast'].mode).toBe('quad-shatter');
    expect(DESTRUCTION_STYLE_SPECS['frost-shatter'].mode).toBe('quad-shatter');
    expect(DESTRUCTION_STYLE_SPECS['frost-shatter'].crackPattern).toBe('hex');
    expect(DESTRUCTION_STYLE_SPECS['prism-vaporise'].mode).toBe('scanline-bands');
    expect(DESTRUCTION_STYLE_SPECS['mirror-fracture'].mode).toBe('split-halves');
    expect(DESTRUCTION_STYLE_SPECS['pinata-confetti'].motion.anticipationScaleX).toBeCloseTo(1.24, 2);
    expect(DESTRUCTION_STYLE_SPECS['sonic-bass'].motion.anticipationScaleX).toBeCloseTo(1.38, 2);
    expect(DESTRUCTION_STYLE_SPECS['sonic-bass'].motion.anticipationScaleY).toBeCloseTo(0.32, 2);
    expect(DESTRUCTION_STYLE_SPECS['chrono-rewind'].motion.endRotateDeg).toBe(-135);
    expect(DESTRUCTION_STYLE_SPECS['vortex-abyss'].motion.endRotateDeg).toBe(210);
  });

  it('clamps requested durations strictly within FX_BUDGET.ghostBreakMs', () => {
    expect(clampDestructionMs(160, false)).toBe(160);
    expect(clampDestructionMs(240, false)).toBe(FX_BUDGET.ghostBreakMs.shatter);
    expect(clampDestructionMs(240, true)).toBe(FX_BUDGET.ghostBreakMs.throw);
    expect(clampDestructionMs(999, true)).toBe(FX_BUDGET.ghostBreakMs.throw);
    expect(clampDestructionMs(12, false)).toBe(48);
    expect(clampDestructionMs(0, false)).toBe(FX_BUDGET.ghostBreakMs.shatter);
    expect(clampDestructionMs(Number.NaN, true)).toBe(FX_BUDGET.ghostBreakMs.throw);
  });
});

describe('DopamineCardDestruction component', () => {
  it.each(EXPECTED_STYLES)(
    'renders %s cleanly when broken=false, broken=true, and reduced=true with pointerEvents="none"',
    styleKind => {
      const baseProps = {
        rect: SAMPLE_RECT,
        card: SAMPLE_CARD,
        styleKind,
        primaryColor: '#EF4444',
        secondaryColor: '#FACC15',
        coreColor: '#FFFDF5',
        ms: 160,
      };

      // 1. Unbroken covering state
      const unbroken = render(<DopamineCardDestruction {...baseProps} broken={false} />);
      const unbrokenRoot = unbroken.getByTestId(`dopamine-destruct-${styleKind}`);
      expect(unbrokenRoot.props.pointerEvents).toBe('none');
      unbroken.unmount();

      // 2. Active physical destruction state
      const breaking = render(<DopamineCardDestruction {...baseProps} broken={true} />);
      const breakingRoot = breaking.getByTestId(`dopamine-destruct-${styleKind}`);
      expect(breakingRoot.props.pointerEvents).toBe('none');
      // All breaking layers stay pointerEvents="none" so newly dealt cards underneath are immediately tappable
      const treeJson = breaking.toJSON() as { children?: { props?: { pointerEvents?: string } }[] } | null;
      expect(treeJson).toBeTruthy();
      for (const child of treeJson?.children ?? []) {
        if (child && typeof child === 'object' && child.props && 'pointerEvents' in child.props) {
          expect(child.props.pointerEvents).toBe('none');
        }
      }
      // Verify physical card-piece counts per destruction mode
      const renderedCards = breaking.getAllByTestId('card-diamond-red-2-solid');
      const spec = DESTRUCTION_STYLE_SPECS[styleKind];
      const expectedPieces =
        spec.mode === 'quad-shatter'
          ? 4
          : spec.mode === 'scanline-bands'
            ? 3
            : spec.mode === 'split-halves'
              ? 2
              : 1;
      expect(renderedCards.length).toBe(expectedPieces);
      breaking.unmount();

      // 3. Reduced-motion crisp opacity crossfade state (single card, zero spatial split)
      const reduced = render(<DopamineCardDestruction {...baseProps} broken={true} reduced={true} />);
      const reducedRoot = reduced.getByTestId(`dopamine-destruct-${styleKind}`);
      expect(reducedRoot.props.pointerEvents).toBe('none');
      expect(reduced.getAllByTestId('card-diamond-red-2-solid').length).toBe(1);
      reduced.unmount();
    },
  );

  it('transitions cleanly from unbroken to broken and handles throw durations & tiny rects', () => {
    const utils = render(
      <DopamineCardDestruction
        rect={{ x: 0, y: 0, w: 0, h: 0 }}
        card={SAMPLE_CARD}
        styleKind="slice-diagonal"
        primaryColor="#38BDF8"
        secondaryColor="#0284C7"
        coreColor="#FFFDF5"
        inkColor="#161412"
        ms={240}
        broken={false}
      />,
    );
    expect(utils.getByTestId('dopamine-destruct-slice-diagonal').props.pointerEvents).toBe('none');

    utils.rerender(
      <DopamineCardDestruction
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        styleKind="slice-diagonal"
        primaryColor="#38BDF8"
        secondaryColor="#0284C7"
        coreColor="#FFFDF5"
        inkColor="#161412"
        ms={240}
        broken={true}
      />,
    );
    expect(utils.getByTestId('dopamine-destruct-slice-diagonal').props.pointerEvents).toBe('none');
    utils.unmount();
  });
});
