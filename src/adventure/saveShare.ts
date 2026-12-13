/** Portable checksummed Save Backup Codes (`NSHAPES1:<CHECKSUM>:<BASE64URL>`) for Adventure & Summit. */
import type { AdventureSave } from './types';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { fnv1a32 } from '@/utils/prng';
import {
  backupAdventureSaveBeforeOverwrite, hydrateAdventureSave, loadAdventureSave, writeAdventureSave,
} from './save';
import type { SpireMeta, SpireRun } from '@/spire/types';
import {
  backupSpireStorageBeforeOverwrite, hydrateSpireMeta, hydrateSpireRun,
  loadSpireMeta, loadSpireRun, writeSpireMeta, writeSpireRun,
} from '@/spire/save';
import { SpotlightStorage, sanitizeSpotlightState } from '@/spotlight/storage';
import type { SpotlightPersistedState } from '@/spotlight/types';

export const SAVE_BACKUP_PREFIX = 'NSHAPES1';

export const computeBackupChecksum = (payload: string): string =>
  fnv1a32(payload).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);

export interface FullSaveBackupPayload {
  v: 1; adventure: AdventureSave; spireMeta: SpireMeta; spireRun: SpireRun | null;
  spotlight?: SpotlightPersistedState;
}

export type DecodeFullSaveResult =
  | { ok: true; adventure: AdventureSave; spireMeta: SpireMeta; spireRun: SpireRun | null; spotlight?: SpotlightPersistedState }
  | { ok: false; error: string };

const fail = (error: string): DecodeFullSaveResult => ({ ok: false, error });

export const encodeFullSaveBackup = (
  adventure: AdventureSave,
  spireMeta: SpireMeta,
  spireRun: SpireRun | null = null,
  spotlight?: SpotlightPersistedState
): string => {
  const payload: FullSaveBackupPayload = {
    v: 1, adventure, spireMeta, spireRun,
    ...(spotlight ? { spotlight: sanitizeSpotlightState(spotlight) } : {}),
  };
  const b64 = encodeBase64Url(JSON.stringify(payload));
  return `${SAVE_BACKUP_PREFIX}:${computeBackupChecksum(b64)}:${b64}`;
};

export const decodeFullSaveBackup = (rawCode: string): DecodeFullSaveResult => {
  if (!rawCode || typeof rawCode !== 'string') return fail('Backup code is empty.');
  const parts = rawCode.trim().replace(/\s+/g, '').split(':');
  if (parts.length !== 3 || parts[0] !== SAVE_BACKUP_PREFIX) {
    return fail('Unrecognized backup code format (expected NSHAPES1:...).');
  }
  const [, checksum, b64] = parts;
  if (!b64) return fail('Backup code payload is empty.');
  if (checksum.toUpperCase() !== computeBackupChecksum(b64)) {
    return fail('Backup code checksum mismatch — check for missing or altered characters.');
  }
  const json = decodeBase64Url(b64);
  if (!json) return fail('Backup code contains invalid base64 characters.');
  try {
    const parsed = JSON.parse(json) as Partial<FullSaveBackupPayload>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return fail('Unsupported backup code version.');
    const adventure = hydrateAdventureSave(parsed.adventure);
    if (!adventure) return fail('Backup code contains an invalid Adventure save.');
    const spireMeta = hydrateSpireMeta(parsed.spireMeta);
    if (!spireMeta) return fail('Backup code contains invalid Starfall Summit career data.');
    let spireRun: SpireRun | null = null;
    if (parsed.spireRun !== null && parsed.spireRun !== undefined) {
      spireRun = hydrateSpireRun(parsed.spireRun);
      if (!spireRun) return fail('Backup code contains an invalid Starfall Summit climb.');
    }
    const spotlight =
      parsed.spotlight && typeof parsed.spotlight === 'object' && !Array.isArray(parsed.spotlight)
        ? sanitizeSpotlightState(parsed.spotlight)
        : undefined;
    return { ok: true, adventure, spireMeta, spireRun, ...(spotlight ? { spotlight } : {}) };
  } catch {
    return fail('Backup code JSON could not be parsed.');
  }
};

export const exportFullSaveBackup = (): string =>
  encodeFullSaveBackup(loadAdventureSave(), loadSpireMeta(), loadSpireRun(), SpotlightStorage.get());

export const importFullSaveBackup = (rawCode: string): DecodeFullSaveResult => {
  const decoded = decodeFullSaveBackup(rawCode);
  if (!decoded.ok) return decoded;
  backupAdventureSaveBeforeOverwrite();
  backupSpireStorageBeforeOverwrite();
  writeAdventureSave(decoded.adventure);
  writeSpireMeta(decoded.spireMeta);
  writeSpireRun(decoded.spireRun);
  if (decoded.spotlight) SpotlightStorage.restore(decoded.spotlight);
  return decoded;
};
