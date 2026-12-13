/**
 * Victory, Rewards & Summit Recap Studio (`/dev/rewards`).
 * Thin Expo Router wrapper around `<RewardsSummitStudioView />`.
 */
import React, { useCallback } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { RewardsSummitStudioView, type RewardsStudioInitialQuery } from '@/dev/RewardsSummitStudioView';

export default function DevRewardsStudio() {
  const params = useLocalSearchParams<RewardsStudioInitialQuery>();
  const handleClose = useCallback(() => router.push('/dev' as Href), []);
  const handleNavigateDev = useCallback(
    (href: '/dev/fx' | '/dev/summit?start=true' | '/dev') => router.push(href as Href),
    [],
  );

  return <RewardsSummitStudioView initialQuery={params} onClose={handleClose} onNavigateDev={handleNavigateDev} />;
}
