/**
 * Co-Op Server URL Resolution (HTTP + WebSocket endpoints across Web, Expo, E2E, and Hermes).
 */
import { normalizeRoomCode, type CoopFighterName, type CoopRoomMode } from './protocol';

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
  mode?: CoopRoomMode;
  joinOnly?: boolean;
}

const TRUSTED_PROD_HOSTS = new Set(['api.trioevo.com', 'trioevo.com', 'www.trioevo.com']);
const DEV_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const defaultAllowDevLocal = (): boolean => typeof __DEV__ !== 'undefined' && Boolean(__DEV__);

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
    if (!parsed.host || parsed.username || parsed.password) return null;

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      httpBaseUrl: `${isSecure ? 'https:' : 'http:'}//${parsed.host}${cleanPath}`,
      wsBaseUrl: `${isSecure ? 'wss:' : 'ws:'}//${parsed.host}${cleanPath}`,
    };
  } catch {
    return null;
  }
}

/** Strict origin allowlist for untrusted URL query params (`?coopServer=`, `?directorRenderer=`, `?clipRenderer=`). */
export function isTrustedCoopServerOrigin(rawUrl: string, allowDevLocal = defaultAllowDevLocal()): boolean {
  const normalized = normalizeCoopServerBase(rawUrl);
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized.httpBaseUrl);
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    const isProdHost = TRUSTED_PROD_HOSTS.has(host) || (host.endsWith('.trioevo.com') && host.length > '.trioevo.com'.length);
    if (isProdHost) return parsed.protocol === 'https:';
    if (allowDevLocal && DEV_LOCAL_HOSTS.has(host)) return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    return false;
  } catch {
    return false;
  }
}

/** Read allowlisted `?coopServer=...` from the current browser URL when running on Web. */
export function readCoopServerFromQuery(search?: string, allowDevLocal = defaultAllowDevLocal()): string | null {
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
    if (!value || !isTrustedCoopServerOrigin(value, allowDevLocal)) return null;
    return value;
  } catch {
    return null;
  }
}

/** Resolve Co-Op server URLs in priority order: explicit -> allowlisted query -> env -> production default. */
export function resolveCoopServerConfig(options?: {
  explicitServerUrl?: string;
  querySearch?: string;
  envUrl?: string;
  allowDevLocal?: boolean;
}): CoopServerConfig {
  const envUrl =
    typeof options?.envUrl === 'string'
      ? options.envUrl.trim()
      : typeof process !== 'undefined' && typeof process.env?.EXPO_PUBLIC_COOP_WS_URL === 'string'
        ? process.env.EXPO_PUBLIC_COOP_WS_URL.trim()
        : '';

  const candidates: readonly [string | null | undefined, CoopServerConfigSource][] = [
    [options?.explicitServerUrl?.trim(), 'explicit'],
    [readCoopServerFromQuery(options?.querySearch, options?.allowDevLocal), 'query'],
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
  if (params.mode) query.set('mode', params.mode);
  if (params.joinOnly) query.set('joinOnly', '1');
  return `${config.wsBaseUrl}/room/${encodeURIComponent(code)}/ws?${query.toString()}`;
}
