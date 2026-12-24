/**
 * One code that carries everything a player has (`TRIOEVO2:<checksum>:<text>`): the climb they are in, what their
 * climbs have won, the wardrobe, the guides they have seen and their keys. Settings copies it out and reads it back in.
 *
 * It holds the saved text of each store as it is, and every store checks its own text when it loads, so a new store
 * needs one line here and nothing else.
 */
import { WARDROBE_STORAGE_KEY, WardrobeStorage } from '@/rig/wardrobeStore';
import { SpotlightStorage } from '@/spotlight/storage';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { KEYBINDINGS_STORAGE_PREFIX, KeybindingsStorage } from '@/utils/keybindings';
import { fnv1a32 } from '@/utils/prng';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { PLAYED_BEFORE_KEYS, resetSummitProgress, SUMMIT_PROGRESS_KEY } from './progress';
import { clearLabRun, LAB_RUN_KEY } from './runSave';
import { SOUVENIR_KEY } from './souvenirs';

const PREFIX = 'TRIOEVO2';
const OLD_PREFIXES: readonly string[] = ['TRIOEVO1', 'NSHAPES1'];
/** What the player had before the last code was read in, so a wrong code can be taken back. */
const BEFORE_KEY = 'summit_before_restore';
const STORES: readonly string[] = [SUMMIT_PROGRESS_KEY, LAB_RUN_KEY, SOUVENIR_KEY, WARDROBE_STORAGE_KEY, KEYBINDINGS_STORAGE_PREFIX];

type Saved = Record<string, string>;
export type BackupResult = { ok: true } | { ok: false; error: string };
const no = (error: string): BackupResult => ({ ok: false, error });
const checksum = (text: string): string => fnv1a32(text).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);

const readAll = (): Saved => {
  const out: Saved = {};
  for (const key of STORES) { const v = storage.getString(key); if (v) out[key] = v; }
  return out;
};
const writeAll = (saved: Saved): void => {
  for (const key of STORES) { if (saved[key]) storage.set(key, saved[key]); else safeStorageRemove(storage, key); }
  WardrobeStorage.reload();
  KeybindingsStorage.set(KeybindingsStorage.get());
};
const isSaved = (v: unknown): v is Saved =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.entries(v).every(([k, x]) => STORES.includes(k) && typeof x === 'string');

export function exportBackup(): string {
  const text = encodeBase64Url(JSON.stringify({ saved: readAll(), guides: SpotlightStorage.get() }));
  return `${PREFIX}:${checksum(text)}:${text}`;
}

export function importBackup(code: string): BackupResult {
  const [prefix, sum, text, ...rest] = code.replace(/\s+/g, '').split(':');
  if (!prefix) return no('Paste your backup code first.');
  if (OLD_PREFIXES.includes(prefix)) return no('This code is from the old Adventure game. It cannot be used in Summit Peak.');
  if (prefix !== PREFIX || rest.length > 0) return no('This is not a TrioEvo backup code.');
  if (!text || !sum || sum.toUpperCase() !== checksum(text)) return no('Part of the code is missing. Copy the whole code and try again.');
  try {
    const got = JSON.parse(decodeBase64Url(text) ?? '') as { saved?: unknown; guides?: unknown };
    if (!isSaved(got.saved) || !got.saved[SUMMIT_PROGRESS_KEY]) return no('There is no saved game in this code.');
    storage.set(BEFORE_KEY, JSON.stringify(readAll()));
    writeAll(got.saved);
    if (got.guides && typeof got.guides === 'object') SpotlightStorage.restore(got.guides as never);
    return { ok: true };
  } catch { return no('This code could not be read. Copy the whole code and try again.'); }
}

export const canUndoImport = (): boolean => { try { return Boolean(storage.getString(BEFORE_KEY)); } catch { return false; } };

export function undoImport(): BackupResult {
  try {
    const before = JSON.parse(storage.getString(BEFORE_KEY) ?? 'null') as unknown;
    if (!isSaved(before)) return no('There is nothing to go back to.');
    writeAll(before);
    safeStorageRemove(storage, BEFORE_KEY);
    return { ok: true };
  } catch { return no('Your earlier game could not be read.'); }
}

/** Start again as a new player: Start opens the demo. The wardrobe and guides are reset by Settings, which shows them. */
export function eraseSummit(): void {
  clearLabRun();
  resetSummitProgress();
  for (const key of [BEFORE_KEY, ...PLAYED_BEFORE_KEYS]) safeStorageRemove(storage, key);
}
