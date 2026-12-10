/**
 * Global Victory & Summit Studio Modal Controller + Host.
 *
 * Mounted once in `app/_layout.tsx` alongside `<StyleStoreHost />` so players
 * in standalone PWAs (with no URL bar) can open the full interactive Victory &
 * Summit Studio straight from `SettingsSheet` without navigating away or
 * touching Expo Router.
 *
 * Lazy-mounted: returns `null` when closed (zero mounted children, zero timers,
 * zero Reanimated worklets, zero startup or battery cost).
 */
import React, { useSyncExternalStore } from 'react';
import { MotionModal } from '@/components/MotionModal';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyRewardsSummitStudioView } from '@/utils/lazyRegistry';
import type { RewardsStudioInitialQuery } from './RewardsSummitStudioView';

type StudioListener = () => void;

interface RewardsStudioState {
  open: boolean;
  sessionId: number;
  initialQuery?: RewardsStudioInitialQuery;
}

let state: RewardsStudioState = { open: false, sessionId: 0 };
const listeners = new Set<StudioListener>();

function emit(): void {
  listeners.forEach(listener => listener());
}

function subscribe(listener: StudioListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): RewardsStudioState {
  return state;
}

/** Open the global Victory & Summit Studio overlay anywhere in the app/PWA. */
export function openRewardsStudio(options?: RewardsStudioInitialQuery): void {
  state = {
    open: true,
    sessionId: state.sessionId + 1,
    initialQuery: options,
  };
  emit();
}

/** Close the global Victory & Summit Studio overlay and return to the underlying screen. */
export function closeRewardsStudio(): void {
  if (!state.open) return;
  state = {
    open: false,
    sessionId: state.sessionId,
    initialQuery: undefined,
  };
  emit();
}

/** Synchronously check whether the global Victory & Summit Studio overlay is open. */
export function isRewardsStudioOpen(): boolean {
  return state.open;
}

/** Subscribe to open/closed state of the global Victory & Summit Studio overlay. */
export function useRewardsStudioOpen(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot).open;
}

/** Global root modal host mounted once inside `app/_layout.tsx`. */
export const RewardsStudioHost: React.FC = () => {
  const { open, sessionId, initialQuery } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );

  if (!open) return null;

  return (
    <MotionModal
      visible={open}
      interactive={open}
      transparent={false}
      onRequestClose={closeRewardsStudio}
      testID="rewards-studio-host-modal"
    >
      <LazyModalBoundary>
        <LazyRewardsSummitStudioView
          key={sessionId}
          initialQuery={initialQuery}
          onClose={closeRewardsStudio}
        />
      </LazyModalBoundary>
    </MotionModal>
  );
};
