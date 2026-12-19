/**
 * Global Victory & Summit Studio Modal Controller + Host (mounted in `app/_layout.tsx`).
 * Lazy-mounted: returns `null` when closed (zero mounted children, zero timers/worklets).
 */
import React, { useRef, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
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
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const lastSessionRef = useRef<{ sessionId: number; initialQuery?: RewardsStudioInitialQuery } | null>(null);
  if (snap.open) lastSessionRef.current = { sessionId: snap.sessionId, initialQuery: snap.initialQuery };
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(snap.open, { travelY: 24, sheet: true });
  const active = snap.open ? snap : lastSessionRef.current;

  if (!rendered || !active) return null;
  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={closeRewardsStudio}
      testID="rewards-studio-host-modal"
    >
      <View style={st.overlay} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.scrim, backdropStyle]} />
        <Animated.View style={[st.panel, panelStyle]}>
          <Animated.View style={[st.content, contentStyle]}>
            <LazyModalBoundary>
              <LazyRewardsSummitStudioView key={active.sessionId} initialQuery={active.initialQuery} onClose={closeRewardsStudio} />
            </LazyModalBoundary>
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1 },
  scrim: { backgroundColor: 'rgba(18, 18, 18, 0.72)' },
  panel: { flex: 1 },
  content: { flex: 1 },
});
