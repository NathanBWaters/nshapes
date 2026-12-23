/**
 * Summit Peak Dev Studio (`/dev/lab`).
 * Strictly development-only (stripped in production via `metro.config.js` blockList & `app/dev/_layout.tsx`).
 * Supports deterministic query params for motion-loop capture & visual QA:
 *   - `?start=true&seed=4242&chest=4`  -> auto-start Floor 1 with Hidden Treasure Chest behind slot 4
 *   - `?view=chest-reveal&seed=4242`   -> auto-start Floor 1 with the Hidden Treasure Chest Modal bursting open on frame 0
 */
import React, { useCallback } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { LabMode } from '@/lab/LabMode';
import type { CharacterName } from '@/types';

const firstParam = (val?: string | string[]): string | undefined =>
  Array.isArray(val) ? val[0] : val;

export default function DevLabStudio() {
  const params = useLocalSearchParams<{
    start?: string;
    seed?: string;
    chest?: string;
    view?: string;
    fighter?: string;
  }>();

  const handleExit = useCallback(() => router.push('/dev' as Href), []);

  const view = firstParam(params.view)?.trim();
  const startRaw = firstParam(params.start)?.trim();
  const devOpenChestNow = view === 'chest-reveal';
  const devChestTrigger = view === 'chest-trigger';
  const devStartInShop = view === 'shop';
  const devAutoStart = devOpenChestNow || devChestTrigger || devStartInShop || startRaw === '1' || startRaw === 'true';

  const seedNum = Number(firstParam(params.seed));
  const devSeed = Number.isFinite(seedNum) && seedNum > 0 ? Math.floor(seedNum) : 4242;

  const chestRaw = firstParam(params.chest);
  const chestNum = chestRaw !== undefined ? Number(chestRaw) : NaN;
  const devForceHiddenChestSlot =
    Number.isFinite(chestNum) && chestNum >= 0 && chestNum < 18
      ? Math.floor(chestNum)
      : devChestTrigger
        ? 4
        : undefined;

  const initialFighter = firstParam(params.fighter)?.trim() as CharacterName | undefined;

  return (
    <LabMode
      onExit={handleExit}
      initialFighter={initialFighter}
      devAutoStart={devAutoStart}
      devSeed={devSeed}
      devForceHiddenChestSlot={devForceHiddenChestSlot}
      devOpenChestNow={devOpenChestNow}
      devChestTrigger={devChestTrigger}
      devStartInShop={devStartInShop}
    />
  );
}
