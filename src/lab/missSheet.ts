/**
 * Whether a wrong pick stops the game to say why. On for everybody, until somebody says "Don't show this again";
 * Settings turns it back on. Without it the reason is still said, in one short line over the gear (`LabMissNote`).
 */
import { useSyncExternalStore } from 'react';
import type { AttributeName, Card } from '@/types';
import { storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';
import { checkSet, TRAIT_VALUES, type SetLine } from './setCheck';

export const MISS_SHEET_STORAGE_KEY = 'explain_wrong_picks';
export const MissSheetStorage = createBoolPref(storage, MISS_SHEET_STORAGE_KEY, true);
export const useMissSheetOn = (): boolean => useSyncExternalStore(MissSheetStorage.subscribe, MissSheetStorage.get, MissSheetStorage.get);

/** Three cards that were not a Set, kept until the player has read why. */
export interface LabMiss { cards: readonly Card[]; traits: readonly AttributeName[] }

/** Null when the three cards broke no trait: then there is nothing to explain, and nothing is stopped. */
export const missOf = (cards: readonly Card[], traits: readonly AttributeName[]): LabMiss | null =>
  checkSet(cards, traits).some(l => l.verdict === 'broken') ? { cards: [...cards], traits: [...traits] } : null;

/**
 * The two ways a broken trait would have been right: three like the two that matched, or one of each. It is said with the
 * trait alone, never with cards of the board, so it teaches the rule and gives no Set away.
 */
export const waysToFix = (line: SetLine): { same: string[]; different: string[] } => {
  const lone = line.values[line.odd], pair = line.values.find((v, i): v is string => v !== null && i !== line.odd && v !== lone);
  const all = TRAIT_VALUES[line.trait];
  const like = pair ?? all[0];
  return { same: [like, like, like], different: [...all] };
};
