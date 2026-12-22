/**
 * Standalone `/fx-feedback` route — directly bookmarkable on phone or desktop
 * browsers, rendering the unified looping Visual FX & Sound FX Grading Deck
 * (60 Weapons + 43 Board/Event FX, each independently gradable for Visuals & SFX
 * with live Battle Music and 5-song selector).
 */
import React, { useEffect } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { LazyScreenBoundary } from '@/utils/lazySplit';
import { LazyFxFeedbackDeckScreen } from '@/utils/lazyRegistry';
import { isStudioFeedbackTargetType, type StudioFeedbackTargetType } from '@/feedback/protocol';

const isDevBuild = () => typeof __DEV__ !== 'undefined' && __DEV__;

export default function FxFeedbackRoute() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const devEnabled = isDevBuild();

  useEffect(() => {
    if (!devEnabled) {
      router.replace('/');
    }
  }, [devEnabled]);

  if (!devEnabled) return null;

  const initialType: StudioFeedbackTargetType = isStudioFeedbackTargetType(params.type)
    ? params.type
    : 'board_fx';
  const initialItemId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : undefined;

  return (
    <LazyScreenBoundary>
      <LazyFxFeedbackDeckScreen
        initialType={initialType}
        initialItemId={initialItemId}
        onSwitchToItems={() => router.replace('/feedback')}
        onOpenFinisherLab={devEnabled ? () => router.push('/dev/fx?focus=finisher' as Href) : undefined}
        onClose={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/');
          }
        }}
      />
    </LazyScreenBoundary>
  );
}
