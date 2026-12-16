/**
 * Co-Op Server URL Resolution (HTTP + WebSocket endpoints across Web, Expo, E2E, and Hermes).
 */
import { normalizeRoomCode, type CoopFighterName } from './protocol';

export const DEFAULT_PROD_COOP_SERVER = 'https://api.trioevo.com';

export type CoopServerConfigSource = 'explicit' | 'query' | 'env' | 'default';

export interface CoopServerConfig {
  httpBaseUrl: string;
  wsBaseUrl: string;
  source: CoopServerConfigSource;
}

export interface CoopWsUrlParams {
  code: string;
  playerId: string;
  name: string;
  fighter?: CoopFighterName;
  sessionToken?: string;
  joinOnly?: boolean;
}

/** Normalize any `http(s)://` or `ws(s)://` URL into matching HTTP + WS base origins. */
export function normalizeCoopServerBase(rawUrl: string): { httpBaseUrl: string; wsBaseUrl: string } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(candidate);
    candidate = `${isLocal ? 'http' : 'https'}://${candidate}`;
  }

  try {
    // Normalize ws(s) -> http(s) before parsing so React Native's URL polyfill extracts host & pathname.
    const schemeMatch = candidate.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
    const rawScheme = schemeMatch ? `${schemeMatch[1].toLowerCase()}:` : '';
    const isSecure = rawScheme === 'https:' || rawScheme === 'wss:';
    if (!isSecure && rawScheme !== 'http:' && rawScheme !== 'ws:') return null;

    const parsed = new URL(candidate.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://'));
    if (!parsed.host) return null;

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      httpBaseUrl: `${isSecure ? 'https:' : 'http:'}//${parsed.host}${cleanPath}`,
      wsBaseUrl: `${isSecure ? 'wss:' : 'ws:'}//${parsed.host}${cleanPath}`,
    };
  } catch {
    return null;
  }
}

/** Read `?coopServer=...` from the current browser URL when running on Web. */
export function readCoopServerFromQuery(search?: string): string | null {
  const rawSearch =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined' && typeof window.location?.search === 'string'
        ? window.location.search
        : '';
  if (!rawSearch) return null;
  try {
    const value = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch)
      .get('coopServer')
      ?.trim();
    return value || null;
  } catch {
    return null;
  }
}

/** Resolve Co-Op server URLs in priority order: explicit -> query -> env -> production default. */
export function resolveCoopServerConfig(options?: {
  explicitServerUrl?: string;
  querySearch?: string;
  envUrl?: string;
}): CoopServerConfig {
  const envUrl =
    typeof options?.envUrl === 'string'
      ? options.envUrl.trim()
      : typeof process !== 'undefined' && typeof process.env?.EXPO_PUBLIC_COOP_WS_URL === 'string'
        ? process.env.EXPO_PUBLIC_COOP_WS_URL.trim()
        : '';

  const candidates: readonly [string | null | undefined, CoopServerConfigSource][] = [
    [options?.explicitServerUrl?.trim(), 'explicit'],
    [readCoopServerFromQuery(options?.querySearch), 'query'],
    [envUrl, 'env'],
  ];

  for (const [raw, source] of candidates) {
    if (!raw) continue;
    const normalized = normalizeCoopServerBase(raw);
    if (normalized) return { ...normalized, source };
  }

  return { ...normalizeCoopServerBase(DEFAULT_PROD_COOP_SERVER)!, source: 'default' };
}

export function buildCoopHttpUrl(config: CoopServerConfig, path: string): string {
  return `${config.httpBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

export function buildCoopWsUrl(config: CoopServerConfig, params: CoopWsUrlParams): string {
  const code = normalizeRoomCode(params.code);
  if (!code) throw new Error('Please enter a valid 4-letter room code.');
  const query = new URLSearchParams({ playerId: params.playerId, name: params.name });
  if (params.fighter) query.set('fighter', params.fighter);
  if (params.sessionToken) query.set('sessionToken', params.sessionToken);
  if (params.joinOnly) query.set('joinOnly', '1');
  return `${config.wsBaseUrl}/room/${encodeURIComponent(code)}/ws?${query.toString()}`;
}
