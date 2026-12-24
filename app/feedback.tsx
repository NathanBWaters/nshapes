/** `/feedback` (dev builds): the Feedback Deck from Settings as a page of its own, so it can be bookmarked. */
import React, { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ITEM_FEEDBACK_TARGET_TYPES } from '@/feedback/protocol';
import { LazyFeedbackDeckScreen } from '@/utils/lazyRegistry';
import { LazyScreenBoundary } from '@/utils/lazySplit';

const DEV = typeof __DEV__ !== 'undefined' && __DEV__;

export default function FeedbackRoute() {
  const { type, id } = useLocalSearchParams<{ type?: string; id?: string }>();
  useEffect(() => { if (!DEV) router.replace('/'); }, []);
  if (!DEV) return null;
  return (
    <LazyScreenBoundary>
      <LazyFeedbackDeckScreen
        initialType={ITEM_FEEDBACK_TARGET_TYPES.find(t => t === type) ?? 'weapon'}
        initialItemId={typeof id === 'string' && id.trim() ? id.trim() : undefined}
        onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
    </LazyScreenBoundary>
  );
}
