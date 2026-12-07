/**
 * Victory, Rewards & Summit Recap Studio (`/dev/rewards`).
 *
 * Thin Expo Router wrapper around `<RewardsSummitStudioView />` so URL deep
 * links (`/dev/rewards?tab=summit&crew=4&modal=reel`, etc.) continue working
 * identically alongside the in-app PWA Settings modal host (`RewardsStudioHost`).
 *
 * URL query presets (optional):
 * - ?tab=adventure|floor|summit
 * - ?preset=star3|star2|star1|unlock|defeat
 * - ?floor=skirmish|elite|boss
 * - ?outcome=victory|defeat
 * - ?crew=1|2|3|4
 * - ?fighter=Sly+Fox
 * - ?outfit=royal|wizard|cyber|equipped|bare
 * - ?modal=reel|photo|unlock
 */
import React, { useCallback } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { RewardsSummitStudioView } from '@/dev/RewardsSummitStudioView';

export default function DevRewardsStudio() {
  const params = useLocalSearchParams<{
    tab?: string;
    preset?: string;
    floor?: string;
    outcome?: string;
    crew?: string;
    fighter?: string;
    outfit?: string;
    modal?: string;
    menu?: string;
  }>();

  const handleClose = useCallback(() => {
    router.push('/dev' as Href);
  }, []);

  const handleNavigateDev = useCallback((href: '/dev/fx' | '/dev/summit?start=true' | '/dev') => {
    router.push(href as Href);
  }, []);

  return (
    <RewardsSummitStudioView
      initialQuery={params}
      onClose={handleClose}
      onNavigateDev={handleNavigateDev}
    />
  );
}
