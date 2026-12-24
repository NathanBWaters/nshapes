/** What a shared link can ask for: a hero (`?fighter=`) and a co-op room (`?coop=`, `?coopServer=`). */
import type { CharacterName } from '@/types';
import { COOP_CODE_LENGTH, normalizeRoomCode } from '@/coop/protocol';
import { normalizeCanonicalFighterName } from './fighterRoster';

export const SHARE_BASE_URL = 'https://trioevo.com';

/** A room code as typed or linked: exactly the right length, or nothing. */
export const readRoomCode = (raw?: string | null): string | undefined => {
  const code = raw?.trim().toUpperCase() ?? '';
  return code.length === COOP_CODE_LENGTH ? normalizeRoomCode(code) ?? undefined : undefined;
};

/** The link that brings a friend straight into the room. */
export const coopInviteUrl = (code: string, baseUrl: string = SHARE_BASE_URL, coopServer?: string | null): string =>
  `${baseUrl.replace(/\/+$/, '')}/?coop=${encodeURIComponent(code)}${coopServer?.trim() ? `&coopServer=${encodeURIComponent(coopServer.trim())}` : ''}`;

export interface ShareLink { fighter?: CharacterName; coop?: string; coopServer?: string }

export const parseShareLink = (params: { fighter?: string; coop?: string; coopServer?: string }): ShareLink => {
  const fighter = normalizeCanonicalFighterName(params.fighter?.replace(/[-_+]/g, ' '));
  const coop = readRoomCode(params.coop);
  const coopServer = params.coopServer?.trim();
  return { ...(fighter ? { fighter } : {}), ...(coop ? { coop } : {}), ...(coopServer ? { coopServer } : {}) };
};
