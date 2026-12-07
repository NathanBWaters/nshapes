/**
 * Standalone `/fx-feedback` route — directly bookmarkable on phone or desktop
 * browsers, rendering the unified looping Visual FX & Sound FX Grading Deck
 * (60 Weapons + 43 Board/Event FX, each independently gradable for Visuals & SFX
 * with live Battle Music and 6-song selector).
 */
import React from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
import { isStudioFeedbackTargetType, type StudioFeedbackTargetType } from '@/feedback/protocol';

export default function FxFeedbackRoute() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const initialType: StudioFeedbackTargetType = isStudioFeedbackTargetType(params.type)
    ? params.type
    : 'weapon_fx';
  const initialItemId = typeof params.id === 'string' && params.id.trim() ? params.id.trim() : undefined;

  return (
    <FxFeedbackDeckScreen
      initialType={initialType}
      initialItemId={initialItemId}
      onSwitchToItems={() => router.replace('/feedback')}
      onOpenFinisherLab={() => router.push('/dev/fx?focus=finisher' as Href)}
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
