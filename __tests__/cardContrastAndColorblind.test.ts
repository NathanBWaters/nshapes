/**
 * Verification suite for [UI-08..12] and [UI-14]: WCAG 2.1 contrast, Viénot 1999 CVD distances,
 * dark-stock luminance stagger, 1:1 Colorblind O/B/P & W/M/D propagation, double-stroke selection & badge zones.
 */
import { cardBadgeLayout } from '@/components/cardBadges';
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import Card, { CARD_HAZARD_ICON_SIZE, CardBoardProvider, MAX_VISIBLE_STATE_CHIPS, SNARE_ROTATION } from '@/components/Card';
import { SettingsSheet } from '@/components/SettingsSheet';
import { GearChips, gearModifiers, wantedLabel } from '@/adventure/components/GearChips';
import HudInspector from '@/adventure/components/HudInspector';
import { parryCounterMeta } from '@/adventure/data/parry';
import { computeLiveGuidance, describeSingleCardTraits, describeValidSetWhy, evaluateTripleTraits, explainInvalidPick, predictThirdCard } from '@/adventure/coach';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createNewSave } from '@/adventure/progress';
import { COLORS } from '@/utils/colors';
import { CARD_PALETTES, COLORBLIND_COLOR_CODES, COLORBLIND_COLOR_LABELS, cardBgPatternMeta, cardColorCode, cardColorHex, cardColorLabel, formatChallengeText } from '@/utils/cardColors';
import { CARD_DARK_COLORS, CARD_LIGHT_COLORS, CARD_STOCK_BACKGROUND, formatParryCounterMeta } from '@/utils/cardVisuals';
import { BACKGROUND_COLORS } from '@/utils/gameConfig';
import { ColorblindStorage, storage } from '@/utils/storage';
import { mkCard as baseMkCard, walkJson, type JsonTreeNode } from './testUtils/audioFxTestHarness';
import type { Card as CardType, Color } from '@/types';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => {
  const R = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name, size, color }: { name: string; size?: number; color?: string }) =>
    R.createElement(View, { testID: `mock-icon-${name}`, accessibilityLabel: `icon-${name}`, iconSize: size, iconColor: color });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

type CvdKind = 'protan' | 'deutan' | 'tritan';
const VIENOT: Record<CvdKind, readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const hexToRgb = (hex: string): [number, number, number] => { const c = hex.replace('#', ''); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; };
const srgbToLin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const linToSrgb = (v: number) => { const c = Math.max(0, Math.min(1, v)); return (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255; };
const luminance = (hex: string) => { const [r, g, b] = hexToRgb(hex).map(srgbToLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrastRatio = (a: string, b: string) => { const [l1, l2] = [luminance(a), luminance(b)]; return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
const minCvdDist = (hexes: readonly string[], kind: CvdKind) => {
  const sims = hexes.map(h => {
    const [r, g, b] = hexToRgb(h).map(srgbToLin);
    return VIENOT[kind].map(row => linToSrgb(row[0] * r + row[1] * g + row[2] * b));
  });
  let min = Infinity;
  for (let i = 0; i < sims.length; i++) for (let j = i + 1; j < sims.length; j++) min = Math.min(min, Math.hypot(sims[i][0] - sims[j][0], sims[i][1] - sims[j][1], sims[i][2] - sims[j][2]));
  return min;
};
const minLumStep = (hexes: readonly string[]) => { const l = hexes.map(luminance).sort((a, b) => a - b); return Math.min(...l.slice(1).map((v, i) => v - l[i])); };
const mkCard = (over: Partial<CardType> = {}): CardType => baseMkCard('c-1', 'oval', 'red', 2, over);
const styleOf = (v: ReturnType<typeof render>, id: string) => StyleSheet.flatten(v.getByTestId(id).props.style) ?? {};
const renderCard = (over: Partial<CardType> = {}, extra: Partial<React.ComponentProps<typeof Card>> = {}, bgAttr = false) => {
  const el = React.createElement(Card, { card: mkCard(over), onClick: () => {}, ...extra });
  return render((bgAttr ? React.createElement(CardBoardProvider, { overlay: { backgroundAttributeActive: true }, clockMs: null }, el) : el) as React.ReactElement);
};

describe('[UI-08] [UI-09] [UI-14] WCAG Contrast, Universal CVD Triad & Blueprint Mist Stock', () => {
  it('uses Blueprint Mist #E2ECF7 (synchronized with cardVisuals) and keeps >=3.0:1 graphical contrast on every card stock', () => {
    expect([BACKGROUND_COLORS, BACKGROUND_COLORS]).toEqual([{ white: '#FFFFFF', beige: '#E2ECF7', charcoal: '#383838' }, CARD_STOCK_BACKGROUND]);
    const mistLum = luminance(BACKGROUND_COLORS.beige);
    expect(mistLum > 0.8 && mistLum < 0.86).toBe(true);
    // Colorblind palette is a distinct Okabe-Ito-inspired high-contrast palette (not identical to standard)
    expect(CARD_PALETTES.colorblind.light).not.toEqual(CARD_PALETTES.standard.light);
    expect(CARD_PALETTES.colorblind.dark).not.toEqual(CARD_PALETTES.standard.dark);
    for (const cb of [false, true]) {
      const pal = CARD_PALETTES[cb ? 'colorblind' : 'standard'];
      for (const c of ['red', 'green', 'purple'] as Color[]) {
        const [lightHex, darkHex] = [cardColorHex(c, 'white', cb), cardColorHex(c, 'charcoal', cb)];
        expect([lightHex, darkHex]).toEqual([pal.light[c], pal.dark[c]]);
        if (!cb) expect([lightHex, darkHex]).toEqual([CARD_LIGHT_COLORS[c], CARD_DARK_COLORS[c]]);
        expect(contrastRatio(lightHex, BACKGROUND_COLORS.white) >= 3.0 && contrastRatio(lightHex, BACKGROUND_COLORS.beige) >= 3.0 && contrastRatio(darkHex, BACKGROUND_COLORS.charcoal) >= 3.0).toBe(true);
      }
    }
  });

  it('maintains Viénot Protanopia, Deuteranopia, and Tritanopia RGB distance >= 100 across both Standard and Colorblind palettes', () => {
    for (const mode of ['standard', 'colorblind'] as const) {
      const [light, dark] = [Object.values(CARD_PALETTES[mode].light), Object.values(CARD_PALETTES[mode].dark)];
      for (const kind of ['protan', 'deutan', 'tritan'] as CvdKind[]) {
        expect(minCvdDist(light, kind) >= 100 && minCvdDist(dark, kind) >= 100).toBe(true);
      }
      expect(minLumStep(dark)).toBeGreaterThanOrEqual(0.15);
    }
  });

  it('verifies >=4.5:1 WCAG AA contrast for all white-on-surface button tokens and high-contrast double-stroke selection', () => {
    expect([COLORS.tealSurface, COLORS.redSurface, COLORS.orangeSurface]).toEqual(['#246960', '#C93B36', '#C24E1A']);
    for (const [fg, bg, min] of [
      ['#FFFFFF', COLORS.tealSurface, 4.5], ['#FFFFFF', COLORS.redSurface, 4.5], ['#FFFFFF', COLORS.orangeSurface, 4.5],
      [COLORS.deepOnyx, BACKGROUND_COLORS.white, 15], [COLORS.deepOnyx, BACKGROUND_COLORS.beige, 14],
      [COLORS.deepOnyx, COLORS.actionYellow, 11], [COLORS.actionYellow, BACKGROUND_COLORS.charcoal, 7],
    ] as const) expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

describe('[UI-10] End-to-End 1:1 Colorblind Propagation (Orange (O) / Blue (B) / Purple (P) & 5th Attribute W/M/D)', () => {
  beforeEach(() => { storage.clearAll(); ColorblindStorage.set(false); });
  afterEach(() => { ColorblindStorage.set(false); });

  it('aligns labels, single-letter codes, parry metadata, GearChips, and challenge copy 1:1', () => {
    expect([COLORBLIND_COLOR_CODES, COLORBLIND_COLOR_LABELS]).toEqual([{ red: 'O', green: 'B', purple: 'P' }, { red: 'orange', green: 'blue', purple: 'purple' }]);
    const expected: Record<Color, { label: string; code: string; cbHex: string; stdHex: string }> = {
      red: { label: 'orange', code: 'O', cbHex: CARD_PALETTES.colorblind.light.red, stdHex: CARD_LIGHT_COLORS.red },
      green: { label: 'blue', code: 'B', cbHex: CARD_PALETTES.colorblind.light.green, stdHex: CARD_LIGHT_COLORS.green },
      purple: { label: 'purple', code: 'P', cbHex: CARD_PALETTES.colorblind.light.purple, stdHex: CARD_LIGHT_COLORS.purple },
    };
    for (const c of ['red', 'green', 'purple'] as Color[]) {
      const e = expected[c];
      const [parry, fmt] = [parryCounterMeta({ kind: 'color', color: c }, true), formatParryCounterMeta({ kind: 'color', color: c }, true)];
      expect([
        cardColorLabel(c, true), cardColorLabel(c, false), cardColorCode(c, true), cardColorHex(c, 'white', true),
        parry.shortLabel, parry.color, fmt.shortLabel, fmt.color, wantedLabel('color', c, true), wantedLabel('color', c, false),
      ]).toEqual([e.label, e.label, e.code, e.cbHex, `ALL ${e.label.toUpperCase()} (${e.code})`, e.cbHex, `ALL ${e.label.toUpperCase()} (${e.code})`, e.stdHex, `${e.label} (${e.code})`, e.label]);
      expect(parry.explain.toLowerCase()).toContain(`${e.label} (${e.code.toLowerCase()})`);
    }
    expect(parryCounterMeta({ kind: 'color', color: 'green' }, false).shortLabel).toBe('ALL BLUE');
    for (const [attr, val, cb, out] of [['shape', 'oval', false, 'circles'], ['shape', 'diamond', false, 'triangles'], ['shape', 'squiggle', false, 'bolts'], ['background', 'beige', true, 'mist (M) backs'], ['background', 'charcoal', true, 'dark (D) backs']] as const) expect(wantedLabel(attr, val, cb)).toBe(out);
    for (const [text, cb, out] of [['Make 2 all-orange Sets', true, 'Make 2 all-orange (O) Sets'], ['Make 2 all-blue Sets', true, 'Make 2 all-blue (B) Sets'], ['Make 2 all-purple Sets', true, 'Make 2 all-purple (P) Sets'], ['Make 2 all-pink Sets', true, 'Make 2 all-purple (P) Sets'], ['Make 2 all-orange Sets', false, 'Make 2 all-orange Sets']] as const) expect(formatChallengeText(text, cb)).toBe(out);
  });

  it('propagates Orange/Blue/Purple & Circle/Triangle/Bolt through all coach.ts helpers and live guidance', () => {
    const [c1, c2, c3Bad, c3Good] = [
      mkCard({ id: 'a', shape: 'diamond', color: 'red', number: 1 }), mkCard({ id: 'b', shape: 'oval', color: 'red', number: 2 }),
      mkCard({ id: 'c', shape: 'squiggle', color: 'green', number: 3 }), mkCard({ id: 'd', shape: 'squiggle', color: 'red', number: 3 }),
    ];
    expect([
      explainInvalidPick([c1, c2, c3Bad], ['shape', 'color'], 'Orange Tabby', true),
      describeValidSetWhy([c1, c2, c3Good], ['shape', 'color'], true),
      evaluateTripleTraits([c1, c2, c3Bad], ['shape', 'color'], true)[0].label,
      describeSingleCardTraits(c3Bad, ['shape', 'color'], true)[0].detail,
    ]).toEqual(['Almost! Color was 2 orange + 1 blue.', 'All orange, all different shapes.', 'Color: 2 orange + 1 blue', 'blue']);
    const pred = predictThirdCard([c1, c2], ['shape', 'color'], [c1, c2, c3Good], true)!;
    expect([pred.neededSummary, pred.pills[0].label, pred.pills[1].label]).toEqual(['an orange bolt', 'Color: same → orange', 'Shape: different → bolt']);

    const run = createRun(getLevel('1-1'), createNewSave(), { seed: 42 });
    expect(computeLiveGuidance(run, { colorblind: true })!.message).not.toMatch(/\b(red|green|pink)\b/i);
    const twoPicked = computeLiveGuidance(run, { colorblind: true, selectedCount: 2, selectedCards: run.board.slice(0, 2) })!;
    expect(twoPicked.message).not.toMatch(/\b(red|green|pink)\b/i);
    expect(twoPicked.message).toMatch(/\b(orange|blue|purple)\b/i);
  });

  it('renders Card O/B/P badge, Colorblind accessibilityLabel, 5th-attribute W/M/D tags, and hue-neutral locked overlays', () => {
    ColorblindStorage.set(true);
    const blueMist = renderCard({ color: 'green', background: 'beige', bonusMoney: 2 }, {}, true);
    expect(blueMist.getByTestId('card-colorblind-badge')).toHaveTextContent('B');
    expect(blueMist.getByTestId('card-bg-code-badge')).toHaveTextContent('M');
    expect(blueMist.getByTestId('card-coin-badge')).toHaveTextContent('+2');
    expect([Boolean(blueMist.getByTestId('card-mist-pattern')), Boolean(blueMist.getByTestId('card-bg-pattern')), styleOf(blueMist, 'card-top-left-row').flexDirection, Boolean(blueMist.getByLabelText(/2 blue solid circle on mist \(M\)/))]).toEqual([true, true, 'row', true]);
    blueMist.unmount();

    const orangeDark = renderCard({ color: 'red', background: 'charcoal' }, {}, true);
    expect(orangeDark.getByTestId('card-colorblind-badge')).toHaveTextContent('O');
    expect(orangeDark.getByTestId('card-bg-code-badge')).toHaveTextContent('D');
    expect([Boolean(orangeDark.getByTestId('card-bg-pattern')), cardBgPatternMeta('charcoal', true).pattern, cardBgPatternMeta('beige', true).pattern, cardBgPatternMeta('white', true).pattern]).toEqual([true, 'diagonal-hatch', 'dots', 'none']);
    orangeDark.unmount();

    for (const locked of [{ id: 'cursed', locked: true, cursedUntil: 9000 }, { id: 'frozen', locked: true, frozen: 2 }]) {
      const view = renderCard(locked);
      expect([styleOf(view, 'card-locked').backgroundColor, Boolean(view.getByTestId('card-locked-badge'))]).toEqual([undefined, true]);
      view.unmount();
    }
  });

  it('propagates live Colorblind labels & verified hexes into GearChips and HudInspector parry view', () => {
    ColorblindStorage.set(true);
    const baseRun = createRun(getLevel('2-9'), { ...createNewSave(), armory: ['bounty-poster'], charms: ['bounty-poster'] }, { seed: 7, features: new Set(['hearts', 'gear']) });
    const run = { ...baseRun, gear: { ...baseRun.gear, bounty: { attribute: 'color' as const, value: 'green', left: 2 } } };

    const chips = render(React.createElement(GearChips, { run, mods: gearModifiers(run) }));
    expect(chips.getByTestId('run-bounty-chip')).toHaveTextContent('Marked: blue (B) · 2');
    expect(styleOf(chips, 'run-bounty-color-dot').backgroundColor).toBe(CARD_PALETTES.colorblind.light.green);
    chips.unmount();

    const inspector = render(React.createElement(HudInspector, { target: { kind: 'foe' }, run, shownHp: run.foeHp, challenge: { text: 'Make 2 all-blue Sets', met: false, failed: false }, onClose: () => {} }));
    expect(inspector.getByText(/COUNTER: ALL BLUE \(B\)/)).toBeTruthy();
    inspector.unmount();
  });
});

describe('[UI-11] [UI-12] [UI-14] Double-Stroke Selection, Zero Border Violations, Badge Zones & Options WCAG', () => {
  beforeEach(() => { storage.clearAll(); ColorblindStorage.set(false); });

  it('renders high-contrast double-stroke selection border + checkmark pip and removes all 4 border-rule violations', () => {
    const sel = renderCard({ selected: true });
    expect([styleOf(sel, 'card-oval-red-2-solid').borderColor, styleOf(sel, 'card-selected-ring').borderColor]).toEqual([COLORS.deepOnyx, COLORS.actionYellow]);
    expect(sel.getByTestId('card-selected-check')).toHaveTextContent('✓');
    sel.unmount();

    const bomb = renderCard({ hasBomb: true, bombTimer: 4, hasCountdown: true, countdownTimer: 3 });
    expect([styleOf(bomb, 'card-oval-red-2-solid-bomb-countdown').borderColor, styleOf(bomb, 'card-timer-bomb').backgroundColor]).toEqual([COLORS.slateCharcoal, COLORS.redSurface]);
    bomb.unmount();

    const slot = renderCard({}, { mirrorSlot: true, tightropeSlot: true });
    for (const id of ['card-mirror-frame', 'card-tightrope-frame']) {
      const s = styleOf(slot, id);
      expect([s.borderWidth, s.borderColor, s.width]).toEqual([undefined, undefined, 14]);
    }
    slot.unmount();
  });

  it('separates armor health pips from top-right HOLO badge, enforces WCAG contrast & zero outer border violation on Card.holo/Card.marked, and caps bottom-left hazard chips to 2 + overflow', () => {
    expect([MAX_VISIBLE_STATE_CHIPS, CARD_HAZARD_ICON_SIZE >= 14, contrastRatio('#FFFFFF', '#7C3AED') >= 4.5]).toEqual([2, true, true]);
    for (const c of ['red', 'green', 'purple'] as Color[]) expect(contrastRatio(CARD_LIGHT_COLORS[c], '#FAF5FF')).toBeGreaterThanOrEqual(3.0);

    const view = renderCard({ health: 3, holo: true, hasBomb: true, bombTimer: 9, snare: 'right', onFire: true, magnet: true, twinOf: 'other-card' });
    const [root, holoStyle] = [styleOf(view, 'card-oval-red-2-solid-bomb'), styleOf(view, 'card-holo-badge')];
    expect([root.borderColor, root.backgroundColor, Boolean(view.getByTestId('card-holo-sheen')), view.queryByTestId('card-health-badge'), view.queryByTestId('card-evolution-catalyst')]).toEqual([COLORS.slateCharcoal, '#FAF5FF', true, null, null]);
    // The badge sits in the top rail, which the shapes keep clear of (`cardBadges.ts`).
    const rail = cardBadgeLayout({ textScale: 1, hasTop: true, hasBottom: true });
    expect({ top: holoStyle.top, height: holoStyle.height, backgroundColor: holoStyle.backgroundColor }).toEqual({ top: rail.railTop, height: rail.railH, backgroundColor: '#7C3AED' });
    expect(rail.railTop + rail.railH).toBeLessThanOrEqual(rail.reserveTop);
    expect(view.getByTestId('card-holo-badge')).toHaveTextContent('HOLO');
    expect(view.getByTestId('card-timer-bomb')).toBeTruthy();
    expect(view.getByTestId('card-state-overflow')).toHaveTextContent('+4');
    expect(view.getByTestId('mock-icon-delapouite/plain-arrow').props.iconSize).toBeGreaterThanOrEqual(14);
    view.unmount();

    const sticky = renderCard({ health: 3, holo: true });
    expect([sticky.queryByTestId('card-health-badge'), sticky.getByTestId('mock-icon-delapouite/sticky-boot').props.iconSize >= 14]).toEqual([null, true]);
    expect(sticky.getByTestId('card-sticky-badge')).toHaveTextContent('×3');
    expect(sticky.getByTestId('card-holo-badge')).toHaveTextContent('HOLO');
    sticky.unmount();

    const marked = renderCard({ background: 'beige', holo: true, marked: true });
    const mRoot = styleOf(marked, 'card-oval-red-2-solid');
    expect([mRoot.backgroundColor, mRoot.borderColor !== '#7C3AED', Boolean(marked.getByTestId('card-marked-badge')), marked.getByTestId('mock-icon-lorc/archery-target').props.iconSize >= 14, Boolean(marked.getByLabelText(/holo card.*marked/))])
      .toEqual([BACKGROUND_COLORS.beige, true, true, true, true]);
    marked.unmount();
  });

  it('uses WCAG-AA tealSurface / redSurface tokens and plain-English O/B/P & W/M/D colorblind copy in SettingsSheet', () => {
    const view = render(React.createElement(SettingsSheet, { visible: true, onClose: () => {} }));
    expect(view.getByText(/O\/B\/P color & W\/M\/D stock \(White, Mist, Dark\)/)).toBeTruthy();
    expect(view.getByTestId('settings-colorblind-legend')).toHaveTextContent(/W = White .* M = Mist .* D = Dark/);
    let foundTeal = false;
    walkJson(view.toJSON() as JsonTreeNode, n => {
      if (n.type !== 'View') return;
      const bg = (StyleSheet.flatten(n.props?.style as never) as { backgroundColor?: string } | undefined)?.backgroundColor;
      if (bg === COLORS.tealSurface || bg === '#1B6B62') foundTeal = true;
    });
    expect(foundTeal).toBe(true);
    fireEvent.press(view.getByTestId('options-reset-game'));
    expect(styleOf(view, 'options-reset-confirm').backgroundColor).toBe(COLORS.redSurface);
    view.unmount();
  });

  it('rotates snare arrows relative to the upward-pointing plain-arrow sticker for all four directions', () => {
    expect(SNARE_ROTATION).toEqual({ up: '0deg', right: '90deg', down: '180deg', left: '-90deg' });
    for (const [dir, expectedRotate] of Object.entries(SNARE_ROTATION) as [NonNullable<CardType['snare']>, string][]) {
      const view = renderCard({ snare: dir });
      const badge = view.getByTestId('card-snare-badge');
      const rotatedWrap = badge.children[0] as { props?: { style?: unknown } };
      expect(StyleSheet.flatten(rotatedWrap.props?.style as never)).toMatchObject({
        transform: [{ rotate: expectedRotate }],
      });
      view.unmount();
    }
  });
});
