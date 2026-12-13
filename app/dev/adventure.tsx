import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import AdventureMode from '@/adventure/AdventureMode';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { LEVELS } from '@/adventure/data/levels';
import { UPGRADES } from '@/adventure/data/upgrades';
import { createMaxedSave, createNewSave, createSaveBefore, openPaths } from '@/adventure/progress';
import type { AdventureSave } from '@/adventure/types';
import { resolveDevFighter, useDevSpotlightMode } from '@/dev/studioUi';

/** Dev Adventure Page (/dev/adventure) with save/level/weapons/fighter/seed/rescue/tutorial params. */
export default function DevAdventure() {
  const params = useLocalSearchParams<{
    save?: string; level?: string; weapons?: string; fighter?: string; seed?: string;
    keys?: string; revealed?: string; rescue?: string;
    tutorial?: string; tutorialPrompt?: string; autoplay?: string; intro?: string; guides?: string;
  }>();
  useDevSpotlightMode(params.guides === 'true' || params.guides === '1');

  const leaveKeysReady = params.keys === 'ready' || Boolean(params.rescue);
  let initialSave: AdventureSave | undefined =
    params.save === 'maxed' ? createMaxedSave()
    : params.save === 'fresh' ? createNewSave()
    : params.save?.startsWith('before:') ? createSaveBefore(params.save.slice('before:'.length), { leaveKeysReady })
    : undefined;

  const devLevelId = params.level && LEVELS.some(l => l.id === params.level) ? params.level : undefined;
  const devFighterTutorial = resolveDevFighter(params.tutorial);
  const devTutorialPrompt = resolveDevFighter(params.tutorialPrompt);
  const devSeed = params.seed?.trim() && Number.isFinite(Number(params.seed)) ? Number(params.seed) : undefined;

  if (initialSave && (params.revealed === 'true' || params.revealed === '1')) {
    initialSave = {
      ...initialSave,
      revealedPaths: [...new Set([...initialSave.revealedPaths, ...openPaths(initialSave).map(l => l.id)])],
    };
  }

  if (initialSave && (params.weapons !== undefined || params.fighter)) {
    const next: AdventureSave = { ...initialSave };
    const matchedFighter = resolveDevFighter(params.fighter);
    if (matchedFighter) {
      next.selectedFighter = matchedFighter;
      if (!next.unlockedFighters.includes(matchedFighter)) next.unlockedFighters = [...next.unlockedFighters, matchedFighter];
    }
    if (params.weapons !== undefined) {
      const validIds = new Set(ALL_ARMORY_WEAPON_IDS);
      const list = params.weapons.split(',').map(s => s.trim()).filter(id => id.length > 0 && validIds.has(id));
      next.armory = [...new Set([...next.armory, ...list])];
      next.charms = list;
      if (list.length >= 4) next.stars = { ...next.stars, '1-10': Math.max(1, next.stars['1-10'] ?? 0) };
      if (list.length >= 5) next.stars = { ...next.stars, '2-10': Math.max(1, next.stars['2-10'] ?? 0) };
      if (list.length >= 6) {
        const beltMax = UPGRADES.find(u => u.id === 'charm_belt')?.costs.length ?? 1;
        next.upgrades = { ...next.upgrades, charm_belt: Math.max(next.upgrades.charm_belt ?? 0, beltMax) };
      }
    }
    initialSave = next;
  }

  return (
    <View style={{ flex: 1 }}>
      <AdventureMode
        initialSave={initialSave}
        autoPlayer={params.autoplay === 'true'}
        coldOpen={params.intro !== 'false'}
        devRescueKeyId={params.rescue || undefined}
        devFighterTutorial={devFighterTutorial}
        devTutorialPrompt={devTutorialPrompt}
        devLevelId={devLevelId}
        devSeed={devSeed}
        onExit={() => router.replace('/')}
      />
    </View>
  );
}
