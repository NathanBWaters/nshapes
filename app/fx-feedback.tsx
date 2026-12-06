/**
 * Standalone `/fx-feedback` route — directly bookmarkable on phone or desktop
 * browsers, rendering the looping Visual FX Grading Deck (60 Weapon FX + 43 Board/Event FX).
 */
import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
import { isFxFeedbackTargetType, type FxFeedbackTargetType } from '@/feedback/protocol';

export default function FxFeedbackRoute() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const initialType: FxFeedbackTargetType = isFxFeedbackTargetType(params.type)
    ? params.type
    : 'weapon_fx';
  const initialItemId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : undefined;

  return (
    <FxFeedbackDeckScreen
      initialType={initialType}
      initialItemId={initialItemId}
      onSwitchToItems={() => router.replace('/feedback')}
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
