/**
 * Summit Peak Dev Studio (`/dev/lab`).
 * Strictly development-only (stripped in production via `metro.config.js` blockList & `app/dev/_layout.tsx`).
 * Supports deterministic query params for motion-loop capture & visual QA:
 *   - `?start=true&seed=4242&chest=4`  -> auto-start Floor 1 with Hidden Treasure Chest behind slot 4
 *   - `?view=chest-reveal&seed=4242`   -> floor 1 won with a Treasure Chest: it is opened before the Shop
 *   - `?view=shop|evo|fight|victory|defeat` -> that screen on a climb a bot has really played
 *     (`&floor=5` how far up, `&fighter=Panda`, `&seed=7`); `view=shop` alone is the first Shop
 *   - `?view=demo` -> the demo a new player starts in (`&lesson=shape|both|quiz|weapon` begins there)
 *   - `?view=victory&crew=4` -> the end of a climb with a team
 *   - `&difficulty=standard|challenging|big_brain`, `&unlock=all|none` -> what the climb is played on and with.
 *     `view=victory` pays its prizes for real, into this browser's own progress
 *   - `?view=fight&floor=8&hp=1` -> the foe has that much HP left, so the next Set is the slow-motion finisher
 *   - `?view=fight&floor=6&seed=39&foe=2000` -> the foe's full health, to see the Set's number at any heat
 *   - `?view=fight&crowd=18` -> every badge on every card of an 18-card board (`&counts=false`: one shape each)
 *   - `?view=fight&states=true` -> one card in each state a card can be in
 */
import React, { useCallback, useEffect, useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { bootLabCrew, bootLabState, type LabBootState, type LabBootView } from '@/dev/labBoot';
import { LabMode } from '@/lab/LabMode';
import { LAB_DIFFICULTIES } from '@/lab/difficulty';
import type { CharacterName } from '@/types';

const firstParam = (val?: string | string[]): string | undefined =>
  Array.isArray(val) ? val[0] : val;

const BOOT_VIEWS: readonly LabBootView[] = ['fight', 'shop', 'evo', 'victory', 'defeat', 'demo'];

export default function DevLabStudio() {
  const params = useLocalSearchParams<{
    start?: string;
    seed?: string;
    chest?: string;
    view?: string;
    fighter?: string;
    floor?: string;
    crowd?: string;
    counts?: string;
    states?: string;
    hp?: string;
    foe?: string;
    difficulty?: string;
    unlock?: string;
    crew?: string;
    learn?: string;
    lesson?: string;
  }>();

  const handleExit = useCallback(() => router.push('/dev' as Href), []);

  const view = firstParam(params.view)?.trim();
  const startRaw = firstParam(params.start)?.trim();
  const devOpenChestNow = view === 'chest-reveal';
  const bootView = BOOT_VIEWS.find(v => v === view);
  const devAutoStart = devOpenChestNow || startRaw === '1' || startRaw === 'true';

  const seedNum = Number(firstParam(params.seed));
  const devSeed = Number.isFinite(seedNum) && seedNum > 0 ? Math.floor(seedNum) : 4242;

  const chestRaw = firstParam(params.chest);
  const chestNum = chestRaw !== undefined ? Number(chestRaw) : NaN;
  const devForceHiddenChestSlot =
    Number.isFinite(chestNum) && chestNum >= 0 && chestNum < 18
      ? Math.floor(chestNum)
      : undefined;

  const initialFighter = firstParam(params.fighter)?.trim() as CharacterName | undefined;

  const lesson = firstParam(params.lesson);
  const floorNum = Number(firstParam(params.floor));
  const floor = Number.isFinite(floorNum) && floorNum > 0 ? Math.floor(floorNum) : bootView === 'shop' ? 2 : undefined;
  const crowd = Number(firstParam(params.crowd)) || undefined;
  const crowdCounts = firstParam(params.counts) !== 'false';
  const states = firstParam(params.states) === 'true';
  const foeHp = Number(firstParam(params.hp)) || undefined;
  const foeMax = Number(firstParam(params.foe)) || undefined;
  const difficulty = LAB_DIFFICULTIES.find(d => d.id === firstParam(params.difficulty))?.id;
  const unlockRaw = firstParam(params.unlock);
  const unlock = unlockRaw === 'all' || unlockRaw === 'none' ? unlockRaw : undefined;
  const crew = Math.min(8, Number(firstParam(params.crew)) || 0);
  const [devBoot, setDevBoot] = useState<LabBootState>();
  // Not while rendering: a climb that was won pays its prizes, and the wardrobe redraws.
  useEffect(() => {
    if (!bootView) { setDevBoot(undefined); return; }
    const base = bootLabState(bootView, { fighter: initialFighter ?? 'Orange Tabby', seed: devSeed, floor, crowd, crowdCounts, states, difficulty, unlock, lesson });
    const boot = crew > 1 ? { ...base, crew: bootLabCrew(base.run, crew) } : base;
    setDevBoot(boot.fight && (foeHp || foeMax)
      ? { ...boot, fight: { ...boot.fight, foeHp: foeHp ?? foeMax ?? boot.fight.foeHp, foeMaxHp: foeMax ?? boot.fight.foeMaxHp } } : boot);
  }, [bootView, initialFighter, devSeed, floor, crowd, crowdCounts, states, foeHp, foeMax, difficulty, unlock, crew, lesson]);

  if (bootView && !devBoot) return null;
  return (
    <LabMode
      onExit={handleExit}
      initialFighter={initialFighter}
      devAutoStart={devAutoStart}
      devSeed={devSeed}
      devForceHiddenChestSlot={devForceHiddenChestSlot}
      devOpenChestNow={devOpenChestNow}
      devBoot={devBoot}
      devLearn={firstParam(params.learn) === 'true'}
    />
  );
}
