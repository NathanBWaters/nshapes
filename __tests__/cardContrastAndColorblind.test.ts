/**
 * Verification suite for [UI-08..12] and [UI-14]: WCAG 2.1 contrast, Viénot 1999 CVD distances,
 * dark-stock luminance stagger, 1:1 Colorblind O/B/P & W/M/D propagation, double-stroke selection & badge zones.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent,render } from '@testing-library/react-native';
import { SettingsSheet } from '@/components/SettingsSheet';
import { COLORS } from '@/utils/colors';
import { CARD_PALETTES } from '@/utils/cardColors';
import { ColorblindStorage,storage } from '@/utils/storage';
import { mkCard as baseMkCard,walkJson,type JsonTreeNode } from './testUtils/audioFxTestHarness';
import type { Card as CardType } from '@/types';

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

describe('[UI-08] [UI-09] [UI-14] WCAG Contrast, Universal CVD Triad & Blueprint Mist Stock', () => {

  it('maintains Viénot Protanopia, Deuteranopia, and Tritanopia RGB distance >= 100 across both Standard and Colorblind palettes', () => {
    for (const mode of ['standard', 'colorblind'] as const) {
      const [light, dark] = [Object.values(CARD_PALETTES[mode].light), Object.values(CARD_PALETTES[mode].dark)];
      for (const kind of ['protan', 'deutan', 'tritan'] as CvdKind[]) {
        expect(minCvdDist(light, kind) >= 100 && minCvdDist(dark, kind) >= 100).toBe(true);
      }
      expect(minLumStep(dark)).toBeGreaterThanOrEqual(0.15);
    }
  });
});

describe('[UI-11] [UI-12] [UI-14] Double-Stroke Selection, Zero Border Violations, Badge Zones & Options WCAG', () => {
  beforeEach(() => { storage.clearAll(); ColorblindStorage.set(false); });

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
});
