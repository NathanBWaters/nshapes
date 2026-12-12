import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import type { CharacterName } from '@/types';
import AdventureMode from '@/adventure/AdventureMode';
import { SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { FIGHTERS } from '@/adventure/data/fighters';
import { LEVELS } from '@/adventure/data/levels';
import { UPGRADES } from '@/adventure/data/upgrades';
import { createMaxedSave, createNewSave, createSaveBefore, openPaths } from '@/adventure/progress';
import type { AdventureSave } from '@/adventure/types';
import { normalizeFighterName } from '@/utils/fighterMigration';

/**
 * Dev Adventure Page (/dev/adventure)
 *
 * URL params:
 * - ?save=maxed  — everything unlocked, 3★ everywhere, 50k coins (not persisted until you play)
 * - ?save=fresh  — brand new save
 * - ?save=before:1-4 — ★★★ on every main level before 1-4, so 1-4 is next (any main level id works)
 * - ?level=5-4   — jump straight into a live fight for that level id
 * - ?weapons=a,b — equip exact Armory weapon ids (ensures armory, World boss slots & charm_belt capacity)
 * - ?fighter=Sly+Fox — pick starting fighter
 * - ?seed=4242   — deterministic fight seed (with ?level=...)
 * - ?keys=ready  — with save=before:X-Y, leave reached Golden Rescue Keys unclaimed on the map
 * - ?replayFrom=1-1 — rewind `lastSeenMapLevelId` to replay the world-healing catch-up journey (`none` = from start)
 * - ?rescue=key-1 — open the Friend Rescue modal directly for that Golden Key
 * - ?tutorial=Sly+Fox — jump straight into a fighter's Practice Mode mechanics tutorial
 * - ?tutorialPrompt=Sly+Fox — open the optional Fighter Tutorial prompt modal directly
 * - ?autoplay=true — the board plays itself (for watching flows end to end)
 * - ?intro=false — a fresh save opens on the map instead of the story and the first fight
 */
export default function DevAdventure() {
  const params = useLocalSearchParams<{
    save?: string;
    level?: string;
    weapons?: string;
    fighter?: string;
    seed?: string;
    keys?: string;
    replayFrom?: string;
    revealed?: string;
    rescue?: string;
    tutorial?: string;
    tutorialPrompt?: string;
    autoplay?: string;
    intro?: string;
    guides?: string;
  }>();
  const spotlight = useSpotlightOptional();
  const setSpotlightAuto = spotlight?.setAutoEnabled;
  const dismissSpotlight = spotlight?.dismissTransient;
  const devGuidesOn = params.guides === 'true' || params.guides === '1';

  useEffect(() => {
    if (!setSpotlightAuto || !dismissSpotlight) return;
    if (devGuidesOn) {
      SpotlightStorage.resetAll();
      setSpotlightAuto(true);
    } else {
      setSpotlightAuto(false);
    }
    return () => {
      dismissSpotlight();
      setSpotlightAuto(true);
    };
  }, [setSpotlightAuto, dismissSpotlight, devGuidesOn]);
  const leaveKeysReady = params.keys === 'ready' || Boolean(params.rescue);
  let initialSave: AdventureSave | undefined =
    params.save === 'maxed' ? createMaxedSave()
    : params.save === 'fresh' ? createNewSave()
    : params.save?.startsWith('before:') ? createSaveBefore(params.save.slice('before:'.length), { leaveKeysReady })
    : undefined;

  const devLevelId = params.level && LEVELS.some(l => l.id === params.level) ? params.level : undefined;
  const resolveFighterParam = (raw?: string): CharacterName | undefined => {
    if (!raw || !raw.trim()) return undefined;
    const normalized = normalizeFighterName(raw.trim());
    return FIGHTERS.find(f => f.name.toLowerCase() === normalized.toLowerCase())?.name as CharacterName | undefined;
  };
  const devFighterTutorial = resolveFighterParam(params.tutorial);
  const devTutorialPrompt = resolveFighterParam(params.tutorialPrompt);
  if (initialSave && (params.replayFrom !== undefined || params.revealed === 'true' || params.revealed === '1')) {
    const next: AdventureSave = { ...initialSave };
    if (params.replayFrom !== undefined) {
      const rf = params.replayFrom.trim();
      next.lastSeenMapLevelId = rf === '' || rf === 'none' || rf === '0' ? null : rf;
    }
    if (params.revealed === 'true' || params.revealed === '1') {
      next.revealedPaths = [...new Set([...next.revealedPaths, ...openPaths(next).map(l => l.id)])];
    }
    initialSave = next;
  }
  const devSeed =
    params.seed !== undefined && params.seed.trim() !== '' && Number.isFinite(Number(params.seed))
      ? Number(params.seed)
      : undefined;

  if (initialSave && (params.weapons !== undefined || params.fighter)) {
    const next: AdventureSave = { ...initialSave };
    if (params.fighter) {
      const normalized = normalizeFighterName(params.fighter.trim());
      const match = FIGHTERS.find(f => f.name.toLowerCase() === normalized.toLowerCase());
      if (match) {
        next.selectedFighter = match.name as CharacterName;
        if (!next.unlockedFighters.includes(match.name)) {
          next.unlockedFighters = [...next.unlockedFighters, match.name];
        }
      }
    }
    if (params.weapons !== undefined) {
      const validIds = new Set(ALL_ARMORY_WEAPON_IDS);
      const list = params.weapons
        .split(',')
        .map(s => s.trim())
        .filter(id => id.length > 0 && validIds.has(id));
      next.armory = [...new Set([...next.armory, ...list])];
      next.charms = list;
      if (list.length >= 4) {
        next.stars = { ...next.stars, '1-10': Math.max(1, next.stars['1-10'] ?? 0) };
      }
      if (list.length >= 5) {
        next.stars = { ...next.stars, '2-10': Math.max(1, next.stars['2-10'] ?? 0) };
      }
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
