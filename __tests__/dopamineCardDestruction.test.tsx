import React from 'react';
import { render } from '@testing-library/react-native';
import { FX_BUDGET } from '@/adventure/fx/script';
import {
  bounceDelta1D,
  bounceSpinSign,
  CARD_DESTRUCTION_STYLES,
  cardLaunchScaleForDamage,
  clampDestructionMs,
  DESTRUCTION_STYLE_SPECS,
  FINISHING_BLOW_CARD_DAMAGE_MULT,
  isCardDestructionStyle,
  type CardDestructionStyle,
  type DestructionMode,
} from '@/adventure/fx/dopamineMax/destructionStyles';
import {
  DopamineCardDestruction,
  evalInfernoBurnFraction,
} from '@/adventure/fx/dopamineMax/DopamineCardDestruction';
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

  it('preserves signature choreography constants and boosted screen-shoot trajectories across headline styles', () => {
    const slice = DESTRUCTION_STYLE_SPECS['slice-diagonal'];
    expect(slice.mode).toBe('split-halves');
    expect(Math.round(slice.hitFreezeShare * slice.budgetMs)).toBe(24);
    expect(slice.motion.pieceSpreadX).toBeGreaterThanOrEqual(55);
    expect(slice.motion.pieceSpreadY).toBeGreaterThanOrEqual(40);

    expect(DESTRUCTION_STYLE_SPECS['shatter-blast'].mode).toBe('quad-shatter');
    expect(DESTRUCTION_STYLE_SPECS['frost-shatter'].mode).toBe('quad-shatter');
    expect(DESTRUCTION_STYLE_SPECS['frost-shatter'].crackPattern).toBe('hex');
    expect(DESTRUCTION_STYLE_SPECS['pinata-confetti'].mode).toBe('quad-shatter');
    expect(DESTRUCTION_STYLE_SPECS['botanical-bloom'].mode).toBe('quad-shatter');
    expect(DESTRUCTION_STYLE_SPECS['prism-vaporise'].mode).toBe('scanline-bands');
    expect(DESTRUCTION_STYLE_SPECS['chrono-rewind'].mode).toBe('scanline-bands');
    expect(DESTRUCTION_STYLE_SPECS['mirror-fracture'].mode).toBe('split-halves');
    expect(DESTRUCTION_STYLE_SPECS['vortex-abyss'].mode).toBe('split-halves');
    expect(DESTRUCTION_STYLE_SPECS['magnet-collapse'].mode).toBe('split-halves');

    // Signature exaggeration & rotation beats preserved
    expect(DESTRUCTION_STYLE_SPECS['pinata-confetti'].motion.anticipationScaleX).toBeCloseTo(1.24, 2);
    expect(DESTRUCTION_STYLE_SPECS['sonic-bass'].motion.anticipationScaleX).toBeCloseTo(1.38, 2);
    expect(DESTRUCTION_STYLE_SPECS['sonic-bass'].motion.anticipationScaleY).toBeCloseTo(0.32, 2);
    expect(DESTRUCTION_STYLE_SPECS['chrono-rewind'].motion.endRotateDeg).toBe(-135);
    expect(DESTRUCTION_STYLE_SPECS['vortex-abyss'].motion.endRotateDeg).toBe(210);
    expect(DESTRUCTION_STYLE_SPECS['vortex-abyss'].motion.pieceRotateDeg).toBe(110);
    expect(DESTRUCTION_STYLE_SPECS['magnet-collapse'].motion.pieceRotateDeg).toBe(110);

    // Pinball / chain / sonic whole-card screen-shoot velocities stay in 140..240 px base & 180..360° tumble
    for (const shootStyle of ['pinball-ricochet', 'chain-yank', 'sonic-bass'] as const) {
      const m = DESTRUCTION_STYLE_SPECS[shootStyle].motion;
      const baseDist = Math.hypot(m.endTranslateX, m.endTranslateY);
      expect(baseDist).toBeGreaterThanOrEqual(140);
      expect(baseDist).toBeLessThanOrEqual(240);
      expect(Math.abs(m.endRotateDeg)).toBeGreaterThanOrEqual(180);
      expect(Math.abs(m.endRotateDeg)).toBeLessThanOrEqual(360);
    }
  });

  it('scales physical card launch logarithmically with damage across 0 / 30 / 100 / 1000 / 10000 / 20000+', () => {
    expect(cardLaunchScaleForDamage(undefined)).toBe(1.0);
    expect(cardLaunchScaleForDamage(-15)).toBe(1.0);
    expect(cardLaunchScaleForDamage(Number.NaN)).toBe(1.0);
    expect(cardLaunchScaleForDamage(0)).toBe(1.0);
    expect(cardLaunchScaleForDamage(30)).toBe(1.0);

    const s100 = cardLaunchScaleForDamage(100);
    const s1000 = cardLaunchScaleForDamage(1000);
    const s10000 = cardLaunchScaleForDamage(10000);
    const s20000 = cardLaunchScaleForDamage(20000);

    expect(s100).toBeCloseTo(1.4078, 3);
    expect(s1000).toBeCloseTo(2.1878, 3);
    expect(s10000).toBeCloseTo(2.9678, 3);
    expect(s20000).toBe(3.1);
    expect(cardLaunchScaleForDamage(100000)).toBe(3.1);

    // Strictly monotonic increase from 30 -> 100 -> 1,000 -> 10,000 -> cap
    expect(s100).toBeGreaterThan(1.0);
    expect(s1000).toBeGreaterThan(s100);
    expect(s10000).toBeGreaterThan(s1000);
    expect(s20000).toBeGreaterThan(s10000);

    // At 1,000-10,000 dmg, torn halves/quarters/bands shoot violently across the screen (180-360+ px)
    expect(DESTRUCTION_STYLE_SPECS['slice-diagonal'].motion.pieceSpreadX * s1000).toBeGreaterThanOrEqual(180);
    expect(DESTRUCTION_STYLE_SPECS['shatter-blast'].motion.quadDx[1] * s10000).toBeGreaterThanOrEqual(250);
    expect(Math.abs(DESTRUCTION_STYLE_SPECS['prism-vaporise'].motion.bandDx[2] * s10000)).toBeGreaterThanOrEqual(300);

    // Finishing blow simulates 5× damage for card piece launch velocity
    expect(FINISHING_BLOW_CARD_DAMAGE_MULT).toBe(5);
    expect(cardLaunchScaleForDamage(30, true)).toBeCloseTo(cardLaunchScaleForDamage(150, false), 5);
    expect(cardLaunchScaleForDamage(100, true)).toBeCloseTo(cardLaunchScaleForDamage(500, false), 5);
    expect(cardLaunchScaleForDamage(500, true)).toBeCloseTo(cardLaunchScaleForDamage(2500, false), 5);
    expect(cardLaunchScaleForDamage(100, true)).toBeGreaterThan(cardLaunchScaleForDamage(100, false));
    expect(cardLaunchScaleForDamage(10000, true)).toBe(3.1);
  });

  it('reflects card piece deltas cleanly off screen edges in O(1) via bounceDelta1D and bounceSpinSign', () => {
    const bound = 375;
    const half = 48;

    // 1. In-bounds passthrough (zero bounce)
    expect(bounceDelta1D(180, 40, half, bound)).toBe(40);
    expect(bounceSpinSign(180, 40, half, bound)).toBe(1);

    // 2. Right/bottom edge reflection stays strictly inside [half, bound - half] and flips spin
    const rightReflected = bounceDelta1D(300, 120, half, bound, 0.78);
    expect(300 + rightReflected).toBeLessThanOrEqual(bound - half);
    expect(300 + rightReflected).toBeGreaterThanOrEqual(half);
    // Expected: maxPos=327, target=420, excess=93 -> pos = 327 - 93*0.78 = 254.46 -> delta = -45.54
    expect(rightReflected).toBeCloseTo(-45.54, 2);
    expect(bounceSpinSign(300, 120, half, bound)).toBe(-1);

    // 3. Left/top edge reflection stays strictly inside [half, bound - half] and flips spin
    const leftReflected = bounceDelta1D(80, -140, half, bound, 0.78);
    expect(80 + leftReflected).toBeGreaterThanOrEqual(half);
    expect(80 + leftReflected).toBeLessThanOrEqual(bound - half);
    // Expected: minPos=48, target=-60, excess=108 -> pos = 48 + 108*0.78 = 132.24 -> delta = +52.24
    expect(leftReflected).toBeCloseTo(52.24, 2);
    expect(bounceSpinSign(80, -140, half, bound)).toBe(-1);

    // 4. Extreme 10K velocity double-rebound stays safely inside stage bounds
    const extremeRight = bounceDelta1D(300, 900, half, bound, 0.78);
    expect(300 + extremeRight).toBeGreaterThanOrEqual(half);
    expect(300 + extremeRight).toBeLessThanOrEqual(bound - half);

    const extremeLeft = bounceDelta1D(80, -900, half, bound, 0.78);
    expect(80 + extremeLeft).toBeGreaterThanOrEqual(half);
    expect(80 + extremeLeft).toBeLessThanOrEqual(bound - half);

    // 5. Degenerate/zero bound falls back cleanly to raw delta
    expect(bounceDelta1D(100, 50, half, 0)).toBe(50);
    expect(bounceSpinSign(100, 50, half, 0)).toBe(1);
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

  it('renders InfernoCharDestruction bottom-up center-out burn front, char soot mask, and rising embers', () => {
    // Burn curve starts at bottom (0), crosses mid-card (~0.5+), and finishes at top (1) cleanly
    expect(evalInfernoBurnFraction(0)).toBe(0);
    const midBurn = evalInfernoBurnFraction(0.35);
    expect(midBurn).toBeGreaterThan(0.45);
    expect(midBurn).toBeLessThan(0.85);
    expect(evalInfernoBurnFraction(0.84)).toBe(1);
    expect(evalInfernoBurnFraction(1)).toBe(1);

    const utils = render(
      <DopamineCardDestruction
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        styleKind="inferno-char"
        primaryColor="#F97316"
        secondaryColor="#FACC15"
        coreColor="#FFFDF5"
        damage={1000}
        ms={160}
        broken={true}
      />,
    );

    expect(utils.getByTestId('inferno-burn-front').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('inferno-char-mask').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('inferno-embers').props.pointerEvents).toBe('none');
    expect(utils.getAllByTestId('card-diamond-red-2-solid')).toHaveLength(1);
    utils.unmount();

    // Reduced motion omits dynamic burn front & plays crisp static opacity crossfade
    const reduced = render(
      <DopamineCardDestruction
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        styleKind="inferno-char"
        primaryColor="#F97316"
        secondaryColor="#FACC15"
        coreColor="#FFFDF5"
        damage={10000}
        ms={160}
        broken={true}
        reduced={true}
      />,
    );
    expect(reduced.queryByTestId('inferno-burn-front')).toBeNull();
    expect(reduced.getAllByTestId('card-diamond-red-2-solid')).toHaveLength(1);
    reduced.unmount();
  });

  it.each(['pinball-ricochet', 'chain-yank', 'sonic-bass'] as const)(
    'renders PinballShootDestruction speed streaks and launched card body for %s across high damage',
    styleKind => {
      const utils = render(
        <DopamineCardDestruction
          rect={SAMPLE_RECT}
          card={SAMPLE_CARD}
          styleKind={styleKind}
          primaryColor="#FFE033"
          secondaryColor="#22D3EE"
          coreColor="#FFFDF5"
          damage={10000}
          ms={FX_BUDGET.ghostBreakMs.shatter}
          broken={true}
        />,
      );

      expect(utils.getByTestId('pinball-speed-streaks').props.pointerEvents).toBe('none');
      expect(utils.getByTestId('pinball-shot-card').props.pointerEvents).toBe('none');
      expect(utils.getAllByTestId('card-diamond-red-2-solid')).toHaveLength(1);
      utils.unmount();
    },
  );

  it.each(['vortex-abyss', 'magnet-collapse'] as const)(
    'renders VortexTearDestruction 2 opposing twisted halves and vortex/dipole core for %s',
    styleKind => {
      const utils = render(
        <DopamineCardDestruction
          rect={SAMPLE_RECT}
          card={SAMPLE_CARD}
          styleKind={styleKind}
          primaryColor="#DC2626"
          secondaryColor="#7C3AED"
          coreColor="#FFFDF5"
          damage={1000}
          ms={FX_BUDGET.ghostBreakMs.shatter}
          broken={true}
        />,
      );

      expect(utils.getByTestId('vortex-half-a').props.pointerEvents).toBe('none');
      expect(utils.getByTestId('vortex-half-b').props.pointerEvents).toBe('none');
      expect(utils.getByTestId('vortex-tear-core').props.pointerEvents).toBe('none');
      expect(utils.getAllByTestId('card-diamond-red-2-solid')).toHaveLength(2);
      utils.unmount();
    },
  );

  it('fans 3 staggered translucent card ghosts outward in EchoRippleDestruction', () => {
    const utils = render(
      <DopamineCardDestruction
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        styleKind="echo-ripple"
        primaryColor="#A78BFA"
        secondaryColor="#38BDF8"
        coreColor="#FFFDF5"
        damage={1000}
        ms={FX_BUDGET.ghostBreakMs.shatter}
        broken={true}
      />,
    );

    expect(utils.getByTestId('echo-ghost-1').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('echo-ghost-2').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('echo-ghost-3').props.pointerEvents).toBe('none');
    expect(utils.getAllByTestId('card-diamond-red-2-solid')).toHaveLength(1);
    utils.unmount();
  });

  it('respects suppressEmbeddedIcon=true while preserving standalone default icon rendering', () => {
    const standalone = render(
      <DopamineCardDestruction
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        styleKind="shatter-blast"
        primaryColor="#EF4444"
        secondaryColor="#FACC15"
        coreColor="#FFFDF5"
        icon="lorc/bright-explosion"
        damage={1000}
        ms={FX_BUDGET.ghostBreakMs.shatter}
        broken={true}
      />,
    );
    expect(standalone.getByTestId('weapon-icon-stamp')).toBeTruthy();
    standalone.unmount();

    const suppressed = render(
      <DopamineCardDestruction
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        styleKind="shatter-blast"
        primaryColor="#EF4444"
        secondaryColor="#FACC15"
        coreColor="#FFFDF5"
        icon="lorc/bright-explosion"
        damage={1000}
        suppressEmbeddedIcon={true}
        ms={FX_BUDGET.ghostBreakMs.shatter}
        broken={true}
      />,
    );
    expect(suppressed.queryByTestId('weapon-icon-stamp')).toBeNull();
    // Physical card destruction still executes cleanly with all 4 quadrants
    expect(suppressed.getAllByTestId('card-diamond-red-2-solid')).toHaveLength(4);
    suppressed.unmount();
  });

  it.each(['slice-diagonal', 'shatter-blast', 'prism-vaporise', 'pinball-ricochet'] as const)(
    'renders %s cleanly with isFinishingBlow=true and edgeBounce=true inside viewport stage bounds',
    styleKind => {
      const utils = render(
        <DopamineCardDestruction
          rect={SAMPLE_RECT}
          stageRect={SAMPLE_RECT}
          stageSize={{ w: 375, h: 700 }}
          card={SAMPLE_CARD}
          styleKind={styleKind}
          primaryColor="#EF4444"
          secondaryColor="#FACC15"
          coreColor="#FFFDF5"
          damage={1000}
          isFinishingBlow={true}
          edgeBounce={true}
          ms={FX_BUDGET.ghostBreakMs.shatter}
          broken={true}
        />,
      );
      expect(utils.getByTestId(`dopamine-destruct-${styleKind}`).props.pointerEvents).toBe('none');
      utils.unmount();
    },
  );
});
