/**
 * The climb you are in the middle of, kept on this device so you can quit at any moment and come back.
 *
 * A fight is saved once, as it was when the floor began: coming back puts you at the start of that floor, with the same
 * board and a full clock. A shop is saved on every change. One climb at a time, solo only (a co-op room keeps its own).
 */
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { LAB_FIGHTER_PASSIVES, LAB_RELIC_MAP, LAB_WEAPON_MAP } from './catalog';
import type { LabFightState, LabRunState } from './types';

export const LAB_RUN_KEY = 'lab_run';
const VERSION = 1;

export interface SavedLabRun { run: LabRunState; fight: LabFightState | null; }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Only a climb this build can really play: every item in it still exists, and a fight comes with its board. */
function readable(v: unknown): SavedLabRun | null {
  if (!isObject(v) || v.v !== VERSION || !isObject(v.run)) return null;
  const run = v.run as unknown as LabRunState, fight = (v.fight ?? null) as LabFightState | null;
  if (typeof run.runId !== 'string' || !Number.isFinite(run.floor) || !Array.isArray(run.weapons) || !Array.isArray(run.relics)) return null;
  if (!LAB_FIGHTER_PASSIVES.some(f => f.fighter === run.fighter)) return null;
  if (!run.weapons.every(id => LAB_WEAPON_MAP.has(id)) || !run.relics.every(id => LAB_RELIC_MAP.has(id))) return null;
  if (run.weaponSlots !== undefined) {
    if (!Array.isArray(run.weaponSlots) || !run.weaponSlots.every(s => isObject(s) && typeof s.uid === 'string' && typeof s.id === 'string' && LAB_WEAPON_MAP.has(s.id))) {
      return null;
    }
  }
  if (run.deck !== undefined && !Array.isArray(run.deck)) return null;
  if (run.cairnSlot !== undefined && (!Number.isFinite(run.cairnSlot) || run.cairnSlot < 0 || run.cairnSlot >= 18)) return null;
  const runExtra = run as unknown as Record<string, unknown>;
  if (runExtra.dareRuntime !== undefined && !isObject(runExtra.dareRuntime)) return null;
  if (fight) {
    const fightExtra = fight as unknown as Record<string, unknown>;
    if (fightExtra.deckState !== undefined && !isObject(fightExtra.deckState)) return null;
    if (fightExtra.enemyRuntime !== undefined && !isObject(fightExtra.enemyRuntime)) return null;
    if (fightExtra.dareRuntime !== undefined && !isObject(fightExtra.dareRuntime)) return null;
  }
  if (run.phase === 'fight') return fight && Array.isArray(fight.board) && fight.board.length > 0 && fight.status === 'playing' ? { run, fight } : null;
  // With a chest to open, the Shop is not stocked yet.
  if (run.phase === 'shop') return run.shop || run.pendingTreasure ? { run, fight: null } : null;
  return run.phase === 'victory' || run.phase === 'defeat' ? { run, fight } : null;
}

/** Can this climb go on? A lost one with no tries left cannot. */
export const labRunGoesOn = (run: LabRunState): boolean =>
  run.phase === 'fight' || run.phase === 'shop' || run.phase === 'victory' || (run.phase === 'defeat' && (run.retriesLeft ?? 0) > 0);

export function saveLabRun(run: LabRunState, fight: LabFightState | null): void {
  if (!labRunGoesOn(run)) { clearLabRun(); return; }
  try { storage.set(LAB_RUN_KEY, JSON.stringify({ v: VERSION, run, fight: run.phase === 'shop' ? null : fight })); } catch { /* a full disk must not stop the climb */ }
}

export function loadLabRun(): SavedLabRun | null {
  try { return readable(JSON.parse(storage.getString(LAB_RUN_KEY) ?? 'null')); } catch { return null; }
}

export function clearLabRun(): void { safeStorageRemove(storage, LAB_RUN_KEY); }
