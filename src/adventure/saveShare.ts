/**
 * Portable Checksummed Save Backup Codes for Adventure Mode & Starfall Summit.
 *
 * Format: `NSHAPES1:<CHECKSUM>:<BASE64URL>`
 * Pure-JS UTF-8 + base64url + 32-bit FNV-1a checksum codec so exports & restores
 * work identically across React Native (Hermes), Web, and Node/Jest without
 * relying on browser-only `btoa` or Node-only `Buffer`.
 */
import type { AdventureSave } from './types';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { fnv1a32 } from '@/utils/prng';
import {
  backupAdventureSaveBeforeOverwrite,
  hydrateAdventureSave,
  loadAdventureSave,
  writeAdventureSave,
} from './save';
import type { SpireMeta, SpireRun } from '@/spire/types';
import {
  backupSpireStorageBeforeOverwrite,
  hydrateSpireMeta,
  hydrateSpireRun,
  loadSpireMeta,
  loadSpireRun,
  writeSpireMeta,
  writeSpireRun,
} from '@/spire/save';
import { SpotlightStorage, sanitizeSpotlightState } from '@/spotlight/storage';
import type { SpotlightPersistedState } from '@/spotlight/types';

export const SAVE_BACKUP_PREFIX = 'NSHAPES1';

/** Deterministic 6-character base36 FNV-1a checksum over the base64url payload. */
export const computeBackupChecksum = (payload: string): string =>
  fnv1a32(payload).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);

export interface FullSaveBackupPayload {
  v: 1;
  adventure: AdventureSave;
  spireMeta: SpireMeta;
  spireRun: SpireRun | null;
  spotlight?: SpotlightPersistedState;
}

export type DecodeFullSaveResult =
  | {
      ok: true;
      adventure: AdventureSave;
      spireMeta: SpireMeta;
      spireRun: SpireRun | null;
      spotlight?: SpotlightPersistedState;
    }
  | { ok: false; error: string };

/** Encode Adventure Mode progress + Starfall Summit meta (+ optional active climb & spotlight state) into a checksummed code. */
export const encodeFullSaveBackup = (
  adventure: AdventureSave,
  spireMeta: SpireMeta,
  spireRun: SpireRun | null = null,
  spotlight?: SpotlightPersistedState
): string => {
  const payload: FullSaveBackupPayload = {
    v: 1,
    adventure,
    spireMeta,
    spireRun,
    ...(spotlight ? { spotlight: sanitizeSpotlightState(spotlight) } : {}),
  };
  const b64 = encodeBase64Url(JSON.stringify(payload));
  const checksum = computeBackupChecksum(b64);
  return `${SAVE_BACKUP_PREFIX}:${checksum}:${b64}`;
};

/** Decode, verify checksum, and hydrate an `NSHAPES1:` Save Backup Code without writing storage. */
export const decodeFullSaveBackup = (rawCode: string): DecodeFullSaveResult => {
  if (!rawCode || typeof rawCode !== 'string') {
    return { ok: false, error: 'Backup code is empty.' };
  }
  const trimmed = rawCode.trim().replace(/\s+/g, '');
  const parts = trimmed.split(':');
  if (parts.length !== 3 || parts[0] !== SAVE_BACKUP_PREFIX) {
    return { ok: false, error: 'Unrecognized backup code format (expected NSHAPES1:...).' };
  }
  const [, checksum, b64] = parts;
  if (!b64) {
    return { ok: false, error: 'Backup code payload is empty.' };
  }
  const expected = computeBackupChecksum(b64);
  if (checksum.toUpperCase() !== expected) {
    return { ok: false, error: 'Backup code checksum mismatch — check for missing or altered characters.' };
  }
  const json = decodeBase64Url(b64);
  if (!json) {
    return { ok: false, error: 'Backup code contains invalid base64 characters.' };
  }
  try {
    const parsed = JSON.parse(json) as Partial<FullSaveBackupPayload>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) {
      return { ok: false, error: 'Unsupported backup code version.' };
    }
    const adventure = hydrateAdventureSave(parsed.adventure);
    if (!adventure) {
      return { ok: false, error: 'Backup code contains an invalid Adventure save.' };
    }
    const spireMeta = hydrateSpireMeta(parsed.spireMeta);
    if (!spireMeta) {
      return { ok: false, error: 'Backup code contains invalid Starfall Summit career data.' };
    }
    let spireRun: SpireRun | null = null;
    if (parsed.spireRun !== null && parsed.spireRun !== undefined) {
      spireRun = hydrateSpireRun(parsed.spireRun);
      if (!spireRun) {
        return { ok: false, error: 'Backup code contains an invalid Starfall Summit climb.' };
      }
    }
    const spotlight =
      parsed.spotlight && typeof parsed.spotlight === 'object' && !Array.isArray(parsed.spotlight)
        ? sanitizeSpotlightState(parsed.spotlight)
        : undefined;
    return { ok: true, adventure, spireMeta, spireRun, ...(spotlight ? { spotlight } : {}) };
  } catch {
    return { ok: false, error: 'Backup code JSON could not be parsed.' };
  }
};

/** Export current live Adventure Mode + Starfall Summit saves (and Spotlight progress) into a portable checksummed Backup Code. */
export const exportFullSaveBackup = (): string =>
  encodeFullSaveBackup(loadAdventureSave(), loadSpireMeta(), loadSpireRun(), SpotlightStorage.get());

/**
 * Validate and restore a portable Backup Code into MMKV storage.
 * Never mutates storage if validation or checksum fails; backs up the existing
 * saves before overwriting so restores are reversible.
 */
export const importFullSaveBackup = (rawCode: string): DecodeFullSaveResult => {
  const decoded = decodeFullSaveBackup(rawCode);
  if (!decoded.ok) return decoded;
  backupAdventureSaveBeforeOverwrite();
  backupSpireStorageBeforeOverwrite();
  writeAdventureSave(decoded.adventure);
  writeSpireMeta(decoded.spireMeta);
  writeSpireRun(decoded.spireRun);
  if (decoded.spotlight) {
    SpotlightStorage.restore(decoded.spotlight);
  }
  return decoded;
};
