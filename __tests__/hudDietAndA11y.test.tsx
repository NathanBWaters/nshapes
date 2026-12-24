import React from 'react';
import { StyleSheet,Text,type StyleProp,type ViewStyle } from 'react-native';
import { act,render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MIN_READABLE_FONT_PX,TextSizeStorage,scaleText,useTextScale } from '@/utils/textSizeStorage';

jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/Icon', () => {
  const R = require('react'), { View } = require('react-native');
  const M = ({ name }: { name: string }) => R.createElement(View, { testID: `icon-${name}`, accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: M, Icon: M };
});
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView(true));
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('sized'));
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } };
const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>;
const runCbs = { onFinish: noop, onQuit: noop, onRestart: noop, onCoachMarkSeen: noop };
const prevCbs = { onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };

const assertMinFontFloor = (root: ReturnType<typeof render>, minPx = MIN_READABLE_FONT_PX) => {
  const texts = root.UNSAFE_queryAllByType(Text);
  expect(texts.length).toBeGreaterThan(0);
  const violations: string[] = [];
  for (const node of texts) {
    const flat = StyleSheet.flatten(node.props.style);
    if (flat && typeof flat.fontSize === 'number' && flat.fontSize < minPx) {
      violations.push(`fontSize=${flat.fontSize} on "${String(node.props.children).slice(0, 30)}"`);
    }
  }
  expect(violations).toEqual([]);
};

const effectiveHitSize = (
  style: StyleProp<ViewStyle>,
  hitSlop?: { top?: number; bottom?: number; left?: number; right?: number } | number,
  fallbackW = 0,
  fallbackH = 0
) => {
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const w = typeof flat.width === 'number' ? flat.width : typeof flat.minWidth === 'number' ? flat.minWidth : fallbackW;
  const h = typeof flat.height === 'number' ? flat.height : typeof flat.minHeight === 'number' ? flat.minHeight : fallbackH;
  const slop = typeof hitSlop === 'number'
    ? { top: hitSlop, bottom: hitSlop, left: hitSlop, right: hitSlop }
    : { top: hitSlop?.top ?? 0, bottom: hitSlop?.bottom ?? 0, left: hitSlop?.left ?? 0, right: hitSlop?.right ?? 0 };
  return { width: w + slop.left + slop.right, height: h + slop.top + slop.bottom, bottomSlop: slop.bottom };
};

describe('Wave 5 Lane B: HUD Diet, Thumb-Zone Safety, Typography, Tap Targets & Jargon Cleanup', () => {
  beforeEach(() => { TextSizeStorage.set('normal'); });

  it('[UI-16] TextSizeStorage persists normal/large scale and useTextScale reacts live', () => {
    expect([TextSizeStorage.get(), TextSizeStorage.getScale(), scaleText(10, 1.0), scaleText(14, 1.15)]).toEqual(['normal', 1.0, 11, 16]);
    const Probe: React.FC = () => <Text testID="scale-probe">{useTextScale().toFixed(2)}</Text>;
    const view = render(<Probe />);
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.00');
    act(() => { TextSizeStorage.set('large'); });
    expect([TextSizeStorage.get(), TextSizeStorage.getScale()]).toEqual(['large', 1.15]);
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.15');
    act(() => { TextSizeStorage.set('normal'); });
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.00');
  });
});
