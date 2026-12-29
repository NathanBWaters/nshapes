/**
 * Summit Peak Dev Studio (`/dev/lab`).
 * Strictly development-only (stripped in production via `metro.config.js` blockList & `app/dev/_layout.tsx`).
 * Supports deterministic query params for motion-loop capture & visual QA:
 *   - `?start=true&seed=4242&chest=4`  -> auto-start Floor 1 with Hidden Treasure Chest behind slot 4
 *   - `?view=chest-reveal&seed=4242`   -> floor 1 won with a Treasure Chest: it is opened before the Shop
 *   - `?view=shop|evo|fight|victory|defeat` -> that screen on a climb a bot has really played
 *     (`&floor=5` how far up, `&fighter=Panda|Monkey|Fox`, `&seed=7`); `view=shop` alone is the first Shop
 *   - `?view=demo` -> the demo a new player starts in (`&lesson=shape|both|quiz|weapon` begins there)
 *   - `?view=victory&crew=4` -> the end of a climb with a team
 *   - `&difficulty=standard|challenging|big_brain`, `&unlock=all|none` -> what the climb is played on and with.
 *     `view=victory` pays its prizes for real, into this browser's own progress
 *   - `?view=fight&floor=8&hp=1` -> the foe has that much HP left, so the next Set is the slow-motion finisher
 *   - `?view=fight&floor=6&against=boss_draconis` -> any foe, by its ability or its slug (also `view=shop`)
 *   - `?view=fight&floor=6&seed=39&foe=2000` -> the foe's full health, to see the Set's number at any heat
 *   - `?view=fight&crowd=18` -> every badge on every card of an 18-card board (`&counts=false`: one shape each)
 *   - `?view=fight&states=true` -> Master Plan v3 card showcase: Glass, Steel, Gold, Sticky, all 4 Single-Trait Wilds,
 *     Full Wildcard (½), Oil Slick, Pop-Off Stamps, Retriggers (↻1/↻2), Bomb/Spike Traps, Orchard, Frost, & Top Mat Tabs
 *   - `?view=fight&fighter=Monkey` -> Monkey's Left <-> Right Mirror seam on a live board
 */
import React, { useCallback, useEffect, useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { bootLabCrew, bootLabState, type LabBootState, type LabBootView } from '@/dev/labBoot';
import { LAB_DIFFICULTIES } from '@/lab/difficulty';
import { createEnemyRuntimeState } from '@/lab/enemyEngine';
import type { LabFightRuntimeState } from '@/lab/engine';
import { LabMode } from '@/lab/LabMode';
import type { BoardSlotStamp, LabCard } from '@/lab/types';
import { SpotlightStorage } from '@/spotlight';
import type { AttributeName, CharacterName } from '@/types';
import { FIGHTER_SHORT_NAMES, normalizeCanonicalFighterName } from '@/utils/fighterRoster';

const firstParam = (val?: string | string[]): string | undefined =>
  Array.isArray(val) ? val[0] : val;

const BOOT_VIEWS: readonly LabBootView[] = ['fight', 'shop', 'evo', 'victory', 'defeat', 'demo'];

const SHORT_FIGHTER_MAP: Readonly<Record<string, CharacterName>> = {
  ...Object.fromEntries(
    Object.entries(FIGHTER_SHORT_NAMES).map(([full, short]) => [short.toLowerCase(), full as CharacterName]),
  ),
  fox: 'Sly Fox',
  raccoon: 'Bandit Raccoon',
  turtle: 'Cairn Turtle',
};

const resolveDevFighter = (raw?: string): CharacterName | undefined => {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  return normalizeCanonicalFighterName(trimmed) ?? SHORT_FIGHTER_MAP[trimmed.toLowerCase()];
};

const ALL_FOUR_TRAITS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];

const V3_STATE_SLOT_POWER: readonly number[] = [14, 10, 0, 8, 25, 6, 0, 12, 0, 0, 0, 0, 0, 0, 0];
const V3_STATE_SLOT_STAMPS: readonly BoardSlotStamp[] = [
  'echo_well', 'none', 'none', 'none', 'cairn', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none', 'none',
];
const V3_STATE_CARDS: readonly Omit<LabCard, 'id' | 'selected'>[] = [
  { shape: 'diamond', color: 'green', number: 3, shading: 'solid', material: 'glass', bonusPoints: 18 },
  { shape: 'diamond', color: 'red', number: 2, shading: 'solid', material: 'gold', bonusMoney: 8, isBrainCard: true },
  { shape: 'squiggle', color: 'purple', number: 1, shading: 'open', material: 'steel' },
  { shape: 'oval', color: 'red', number: 2, shading: 'striped', frozen: 2, locked: true, bonusPoints: 15 },
  { shape: 'diamond', color: 'purple', number: 3, shading: 'solid', isCrystalLocked: true, crystalHitsLeft: 3, locked: true },
  { shape: 'squiggle', color: 'green', number: 2, shading: 'striped', holo: true, retriggerCount: 1, stamps: ['prism'] },
  { shape: 'oval', color: 'red', number: 1, shading: 'solid', isWild: true, holo: false },
  { shape: 'diamond', color: 'green', number: 1, shading: 'solid', goldenEgg: true, orchardKind: 'golden_egg', orchardStacks: 3, stamps: ['mirror'] },
  { shape: 'oval', color: 'purple', number: 2, shading: 'open', isGleam: true },
  { shape: 'diamond', color: 'red', number: 2, shading: 'striped', stickyCharges: 2, health: 2, stamps: ['sticky', 'oil'] },
  { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid', wildMask: { number: true }, retriggerCount: 2, stamps: ['retrigger'] },
  { shape: 'oval', color: 'green', number: 1, shading: 'solid', wildMask: { shading: true }, stamps: ['powder'] },
  { shape: 'oval', color: 'red', number: 2, shading: 'solid', material: 'glass', wildMask: { color: true } },
  { shape: 'diamond', color: 'purple', number: 3, shading: 'open', isTrapBomb: true },
  { shape: 'oval', color: 'red', number: 3, shading: 'open', isTrapSpike: true, stamps: ['time_crystal'] },
];

/** Enriches `?view=fight&states=true` with all Master Plan v3 card states, traps, wilds, oil slick, and Top Mat Tabs. */
const applyV3StatesShowcase = (boot: LabBootState): LabBootState => {
  if (!boot.fight) return boot;
  const rtFight = boot.fight as LabFightRuntimeState;
  const board: LabCard[] = V3_STATE_CARDS.map((spec, i) => ({
    ...spec,
    id: `state-${i}`,
    selected: false,
  }));
  const baseEnemyRt =
    rtFight.enemyRuntime ??
    createEnemyRuntimeState(rtFight.enemy, boot.run.difficulty ?? 'challenging');
  const enemyRuntime = {
    ...baseEnemyRt,
    activeBombs: [{ slot: 13, cardId: 'state-13', armedAtMs: rtFight.elapsedMs, fuseMs: 14_000 }],
  };
  const nextFight: LabFightRuntimeState = {
    ...rtFight,
    board,
    hiddenChestSlot: null,
    connections: [],
    slotPower: [...V3_STATE_SLOT_POWER],
    boardSlotStamps: [...V3_STATE_SLOT_STAMPS],
    cairnSlot: 4,
    oiledSlots: [9],
    activeAttributes: [...ALL_FOUR_TRAITS],
    baseAttributes: [...ALL_FOUR_TRAITS],
    enemyRuntime,
  };
  return {
    ...boot,
    run: {
      ...boot.run,
      slotPower: [...V3_STATE_SLOT_POWER, ...boot.run.slotPower.slice(V3_STATE_SLOT_POWER.length)],
      boardSlotStamps: [
        ...V3_STATE_SLOT_STAMPS,
        ...(boot.run.boardSlotStamps ?? []).slice(V3_STATE_SLOT_STAMPS.length),
      ],
    },
    fight: nextFight,
  };
};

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
    against?: string;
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

  const initialFighter = resolveDevFighter(firstParam(params.fighter));

  const lesson = firstParam(params.lesson);
  const against = firstParam(params.against);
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
  const devLearn = firstParam(params.learn) === 'true';

  const bootKey = [
    bootView ?? (devOpenChestNow ? 'chest-reveal' : devAutoStart ? 'start' : 'setup'),
    initialFighter ?? '',
    devSeed,
    floor ?? '',
    crowd ?? '',
    crowdCounts ? '1' : '0',
    states ? '1' : '0',
    foeHp ?? '',
    foeMax ?? '',
    difficulty ?? '',
    unlock ?? '',
    crew,
    lesson ?? '',
    against ?? '',
    devForceHiddenChestSlot ?? '',
    devLearn ? '1' : '0',
  ].join(':');

  const [devBootEntry, setDevBootEntry] = useState<{ key: string; boot: LabBootState } | undefined>();
  // Not while rendering: a climb that was won pays its prizes, and the wardrobe redraws.
  useEffect(() => {
    if (!bootView) { setDevBootEntry(undefined); return; }
    if (
      bootView === 'shop' &&
      !devLearn &&
      ((floor ?? 2) >= 3 || difficulty === 'challenging' || difficulty === 'big_brain' || unlock === 'all')
    ) {
      SpotlightStorage.markSeen('lab_shop_intro');
    }
    const base = bootLabState(bootView, {
      fighter: initialFighter ?? 'Orange Tabby',
      seed: devSeed,
      floor,
      crowd,
      crowdCounts,
      states,
      difficulty,
      unlock,
      lesson,
      against,
    });
    const decorated = bootView === 'fight' && states ? applyV3StatesShowcase(base) : base;
    const withCrew = crew > 1 ? { ...decorated, crew: bootLabCrew(decorated.run, crew) } : decorated;
    const finalBoot = withCrew.fight && (foeHp || foeMax)
      ? {
          ...withCrew,
          fight: {
            ...withCrew.fight,
            foeHp: foeHp ?? foeMax ?? withCrew.fight.foeHp,
            foeMaxHp: foeMax ?? withCrew.fight.foeMaxHp,
          },
        }
      : withCrew;
    setDevBootEntry({ key: bootKey, boot: finalBoot });
  }, [bootKey, bootView, devLearn, initialFighter, devSeed, floor, crowd, crowdCounts, states, foeHp, foeMax, difficulty, unlock, crew, lesson, against]);

  if (bootView && devBootEntry?.key !== bootKey) return null;
  return (
    <LabMode
      key={bootKey}
      onExit={handleExit}
      initialFighter={initialFighter}
      devAutoStart={devAutoStart}
      devSeed={devSeed}
      devForceHiddenChestSlot={devForceHiddenChestSlot}
      devOpenChestNow={devOpenChestNow}
      devBoot={bootView ? devBootEntry?.boot : undefined}
      devLearn={devLearn}
    />
  );
}
