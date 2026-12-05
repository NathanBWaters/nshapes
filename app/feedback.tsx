/**
 * Standalone `/feedback` route — directly bookmarkable on phone or desktop
 * browsers, rendering the exact same Feedback Deck reachable from Settings.
 */
import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { isValidFeedbackTargetType, type FeedbackTargetType } from '@/feedback/protocol';

export default function FeedbackRoute() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const initialType: FeedbackTargetType = isValidFeedbackTargetType(params.type)
    ? params.type
    : 'weapon';
  const initialItemId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : undefined;

  return (
    <FeedbackDeckScreen
      initialType={initialType}
      initialItemId={initialItemId}
      onClose={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/');
        }
      }}
    />
  );
}
