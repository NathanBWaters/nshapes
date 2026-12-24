/**
 * Something follows you home from every climb: a living thing to wear (`src/heroes/living.ts`).
 * A climb that fell on floor 3 or higher brings one, once, however it is retried. A climb that reached the top lets
 * you pick your styles instead (`progress.ts`).
 */
import { PEAK_SOUVENIRS, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import type { LabRunState } from './types';

export const SOUVENIR_KEY = 'lab_souvenirs';
export const SOUVENIR_FLOOR = 3;

type Climb = Pick<LabRunState, 'runId' | 'seed' | 'phase' | 'floor'>;
interface Brought { runId: string; keys: WardrobeAssetKey[]; }

export function souvenirsDue(run: Climb): number {
  return run.phase === 'defeat' && run.floor >= SOUVENIR_FLOOR ? 1 : 0;
}

function lastBrought(): Brought | null {
  try {
    const b = JSON.parse(storage.getString(SOUVENIR_KEY) ?? 'null') as Brought | null;
    return b && typeof b.runId === 'string' && Array.isArray(b.keys) ? b : null;
  } catch { return null; }
}

/** Unlocks what this climb has earned and has not had yet, and says what that was. */
export function bringHomeSouvenirs(run: Climb): WardrobeAssetKey[] {
  const last = lastBrought(), had = last?.runId === run.runId ? last.keys : [];
  const due = souvenirsDue(run) - had.length;
  if (due <= 0) return [];
  const owned = WardrobeStorage.getUnlockedAssets(), left = PEAK_SOUVENIRS.filter((k) => !owned.has(k)), got: WardrobeAssetKey[] = [];
  for (let i = 0; i < due && left.length > 0; i++) got.push(...left.splice(Math.abs(run.seed * 31 + had.length + i * 7) % left.length, 1));
  if (got.length === 0) return got;
  storage.set(SOUVENIR_KEY, JSON.stringify({ runId: run.runId, keys: [...had, ...got] } satisfies Brought));
  return WardrobeStorage.unlockAssets(got);
}
