import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { NEGATIVE_FUN_TAGS } from '@/analytics/fightEvent';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: { getString: (k: string) => mockKvStore.get(k), set: (k: string, v: string) => mockKvStore.set(k, v), remove: (k: string) => mockKvStore.delete(k) },
}));
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>;

function collectNodes(node: any, out: any[] = []): any[] {
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  if (Array.isArray(node.children)) for (const child of node.children) collectNodes(child, out);
  return out;
}

const assertClampedShrink = (tree: unknown) => {
  const nodes = collectNodes(tree);
  for (const n of nodes) {
    if (n.type === 'Text' && n.props?.numberOfLines) expect((StyleSheet.flatten(n.props?.style) ?? {}).flexShrink).toBeGreaterThan(0);
  }
  return nodes;
};

describe('UI Text Visibility Style-Contract Guardrails', () => {

  it('wraps all 6 negative feedback tag chips cleanly in RoundFunPrompt (default & compact, 375px safe)', () => {
    for (const compact of [false, true]) {
      const view = render(<RoundFunPrompt rating="down" tags={['too_easy', 'bug_in_game']} onChange={noop} compact={compact} testIDPrefix="guard-fun" />);
      const box = StyleSheet.flatten(view.getByTestId('guard-fun-prompt').props.style);
      expect([box.alignSelf, box.maxWidth, box.minWidth]).toEqual(['stretch', '100%', 0]);
      const wrapS = StyleSheet.flatten(view.getByTestId('guard-fun-tags').props.style);
      expect([wrapS.flexDirection, wrapS.flexWrap, wrapS.maxWidth]).toEqual(['row', 'wrap', '100%']);
      expect(NEGATIVE_FUN_TAGS).toHaveLength(6);
      for (const tag of NEGATIVE_FUN_TAGS) {
        expect(StyleSheet.flatten(view.getByTestId(`guard-fun-tag-${tag.id}`).props.style).maxWidth).toBe('100%');
        expect(StyleSheet.flatten(view.getByText(tag.label).props.style).flexShrink).toBeGreaterThan(0);
      }
      view.unmount();
    }
  });
});
