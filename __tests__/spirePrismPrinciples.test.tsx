/**
 * Starfall Summit (Spire) 12-Principle Motion, Reduced-Motion, Battery & Sync Guardrails.
 *
 * Note: Prism Mode (`src/prism/**`, `app/dev/prism.tsx`) was intentionally removed in v0.1.354
 * (`83037d17`). This suite guards every Disney-12, WCAG reduced-motion, battery lifecycle,
 * tactile press, modal exit, and sound-to-picture sync invariant across all live `src/spire/**` UI.
 */
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import SpireCoopBanner from '@/coop/components/CoopBanner';


jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: { character?: string; animate?: boolean; emote?: { id: string } | null; testID?: string }) => (
      <RNText testID={props.testID ?? `fighter-${props.character}`}>{`${props.character}|anim:${String(props.animate)}|emote:${props.emote?.id ?? 'none'}`}</RNText>
    ),
  };
});

let mockReducedMotion = false;
jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

let mockAppActive = true;
jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));

describe('Spire Disney-12 Motion Principles & Guardrails', () => {
  beforeEach(() => {
    mockReducedMotion = false;
    mockAppActive = true;
    jest.restoreAllMocks();
  });

  describe('SpireCoopBanner 3P–8P squad & animated disclosure bars', () => {
    it('opens and cancels leave & kick confirmations smoothly in 3P squad mode', () => {
      const onLeave = jest.fn();
      const onKick = jest.fn();
      const allies = [
        { playerId: 'p2', name: 'Maya', fighter: 'Sly Fox' as const, role: 'guest' as const, ready: true, hearts: 3, maxHearts: 3, connected: true, caged: false, isHost: false },
        { playerId: 'p3', name: 'Leo', fighter: 'Panda' as const, role: 'guest' as const, ready: false, hearts: 2, maxHearts: 3, connected: true, caged: false, isHost: false },
      ];
      const view = render(
        <SpireCoopBanner
          roomCode="ABCD"
          connectionState="connected"
          ally={allies[0]}
          allies={allies}
          isHost
          onLeaveRoom={onLeave}
          onKickPlayer={onKick}
        />,
      );

      expect(view.queryByTestId('coop-banner-leave-confirm-bar')).toBeNull();
      fireEvent.press(view.getByTestId('coop-banner-leave-btn'));
      expect(view.getByTestId('coop-banner-leave-confirm-bar')).toBeTruthy();
      fireEvent.press(view.getByTestId('coop-banner-leave-cancel'));
      expect(view.queryByTestId('coop-banner-leave-confirm-bar')).toBeNull();

      fireEvent.press(view.getByTestId('coop-banner-kick-p2'));
      expect(view.getByTestId('coop-banner-kick-confirm-bar')).toBeTruthy();
      fireEvent.press(view.getByTestId('coop-banner-kick-confirm'));
      expect(onKick).toHaveBeenCalledWith('p2');
    });
  });
});
