/**
 * Global Victory & Summit Studio Modal Controller + Host (mounted in `app/_layout.tsx`).
 * Lazy-mounted: returns `null` when closed (zero mounted children, zero timers/worklets).
 */
import React, { useSyncExternalStore } from 'react';
import { MotionModal } from '@/components/MotionModal';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyRewardsSummitStudioView } from '@/utils/lazyRegistry';
import type { RewardsStudioInitialQuery } from './RewardsSummitStudioView';

interface RewardsStudioState {
  open: boolean;
  sessionId: number;
  initialQuery?: RewardsStudioInitialQuery;
}

let state: RewardsStudioState = { open: false, sessionId: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
const getSnapshot = () => state;

export function openRewardsStudio(options?: RewardsStudioInitialQuery): void {
  state = { open: true, sessionId: state.sessionId + 1, initialQuery: options };
  emit();
}

export function closeRewardsStudio(): void {
  if (!state.open) return;
  state = { open: false, sessionId: state.sessionId, initialQuery: undefined };
  emit();
}

export const isRewardsStudioOpen = (): boolean => state.open;
export const useRewardsStudioOpen = (): boolean => useSyncExternalStore(subscribe, getSnapshot, getSnapshot).open;

export const RewardsStudioHost: React.FC = () => {
  const { open, sessionId, initialQuery } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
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
        <LazyRewardsSummitStudioView key={sessionId} initialQuery={initialQuery} onClose={closeRewardsStudio} />
      </LazyModalBoundary>
    </MotionModal>
  );
};
