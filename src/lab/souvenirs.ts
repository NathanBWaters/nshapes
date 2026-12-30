/**
 * A climb that fell on floor 3 or higher still brings something to wear, once, however it is retried: a piece of the
 * climber's own looks (`looks.ts`), easiest look first, up to the difficulty they climbed at. Never the star of a look:
 * that, and the rest of it, is what a win is for.
 */
import type { WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import { safeStorageSetWithRescue } from '@/utils/storageQuota';
import { labDifficulty } from './difficulty';
import { looksUpTo } from './looks';
import { reportLabStorageError } from './runSave';
import type { LabRunState } from './types';

export const SOUVENIR_KEY = 'lab_souvenirs';
export const SOUVENIR_FLOOR = 3;

type Climb = Pick<LabRunState, 'runId' | 'seed' | 'phase' | 'floor' | 'fighter' | 'difficulty'>;
interface Brought { runId: string; keys: WardrobeAssetKey[]; }

export const souvenirDue = (run: Climb): boolean => run.phase === 'defeat' && run.floor >= SOUVENIR_FLOOR;

function lastBrought(): Brought | null {
  try {
    const b = JSON.parse(storage.getString(SOUVENIR_KEY) ?? 'null') as Brought | null;
    return b && typeof b.runId === 'string' && Array.isArray(b.keys) ? b : null;
  } catch { return null; }
}

/** What this climb could still bring: the easiest look that has something left, without its star, only things to wear. */
export function souvenirsLeft(run: Pick<Climb, 'fighter' | 'difficulty'>): WardrobeAssetKey[] {
  const owned = WardrobeStorage.getUnlockedAssets();
  for (const look of looksUpTo(run.fighter, labDifficulty(run.difficulty).id)) {
    const left = look.pieces.slice(1).filter(k => k.startsWith('cosmetic:') && !owned.has(k));
    if (left.length > 0) return left;
  }
  return [];
}

/** Unlocks what this climb has earned and has not had yet, and says what that was. */
export function bringHomeSouvenir(run: Climb): WardrobeAssetKey | null {
  if (!souvenirDue(run) || lastBrought()?.runId === run.runId) return null;
  const left = souvenirsLeft(run);
  if (left.length === 0) return null;
  const got = left[Math.abs(run.seed * 31) % left.length];
  const res = safeStorageSetWithRescue(
    storage,
    SOUVENIR_KEY,
    JSON.stringify({ runId: run.runId, keys: [got] } satisfies Brought),
  );
  if (!res.ok) reportLabStorageError('bringHomeSouvenir', res.error);
  WardrobeStorage.unlockAssets([got]);
  return got;
}
