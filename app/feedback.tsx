/**
 * Standalone `/feedback` route — directly bookmarkable on phone or desktop
 * browsers, rendering the exact same Feedback Deck reachable from Settings.
 * Automatically opens the Visual & Sound FX Grading Deck when
 * `?type=weapon_fx|board_fx|weapon_sfx|board_sfx`.
 */
import React, { useEffect } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { LazyScreenBoundary } from '@/utils/lazySplit';
import { LazyFeedbackDeckScreen, LazyFxFeedbackDeckScreen } from '@/utils/lazyRegistry';
import {
  isStudioFeedbackTargetType,
  isValidFeedbackTargetType,
  type ItemFeedbackTargetType,
} from '@/feedback/protocol';

const isDevBuild = () => typeof __DEV__ !== 'undefined' && __DEV__;

export default function FeedbackRoute() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const devEnabled = isDevBuild();

  useEffect(() => {
    if (!devEnabled) {
      router.replace('/');
    }
  }, [devEnabled]);

  if (!devEnabled) return null;

  const initialItemId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : undefined;

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  if (isStudioFeedbackTargetType(params.type)) {
    return (
      <LazyScreenBoundary>
        <LazyFxFeedbackDeckScreen
          initialType={params.type}
          initialItemId={initialItemId}
          onSwitchToItems={() => router.replace('/feedback')}
          onClose={handleClose}
        />
      </LazyScreenBoundary>
    );
  }

  const initialType: ItemFeedbackTargetType =
    isValidFeedbackTargetType(params.type) && !isStudioFeedbackTargetType(params.type)
      ? params.type
      : 'weapon';

  return (
    <LazyScreenBoundary>
      <LazyFeedbackDeckScreen
        initialType={initialType}
        initialItemId={initialItemId}
        onSwitchToFx={() => router.replace('/fx-feedback' as Href)}
        onClose={handleClose}
      />
    </LazyScreenBoundary>
  );
}
