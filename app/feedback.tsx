/**
 * Standalone `/feedback` route — directly bookmarkable on phone or desktop
 * browsers, rendering the exact same Feedback Deck reachable from Settings.
 * Automatically opens the Visual & Sound FX Grading Deck when
 * `?type=weapon_fx|board_fx|weapon_sfx|board_sfx`.
 */
import React from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
import {
  isStudioFeedbackTargetType,
  isValidFeedbackTargetType,
  type ItemFeedbackTargetType,
} from '@/feedback/protocol';

export default function FeedbackRoute() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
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
      <FxFeedbackDeckScreen
        initialType={params.type}
        initialItemId={initialItemId}
        onSwitchToItems={() => router.replace('/feedback')}
        onClose={handleClose}
      />
    );
  }

  const initialType: ItemFeedbackTargetType =
    isValidFeedbackTargetType(params.type) && !isStudioFeedbackTargetType(params.type)
      ? params.type
      : 'weapon';

  return (
    <FeedbackDeckScreen
      initialType={initialType}
      initialItemId={initialItemId}
      onSwitchToFx={() => router.replace('/fx-feedback' as Href)}
      onClose={handleClose}
    />
  );
}
