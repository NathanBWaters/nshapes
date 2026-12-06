import Constants from 'expo-constants';

export const DEFAULT_PRIVACY_POLICY_URL = 'https://nathanbwaters.github.io/nshapes/privacy.html';
export const DEFAULT_SUPPORT_URL = 'https://nathanbwaters.github.io/nshapes/support.html';
export const DISCORD_URL = 'https://discord.gg/JFkUmp54Sp';
export const DEFAULT_STORE_VERSION = '1.0.0';

interface StoreExtraConfig {
  privacyPolicyUrl?: unknown;
  supportUrl?: unknown;
  storeVersion?: unknown;
  buildVersion?: unknown;
}

const isHttpUrl = (val: unknown): val is string =>
  typeof val === 'string' && /^https?:\/\/\S+$/i.test(val.trim());

const isNonEmptyString = (val: unknown): val is string =>
  typeof val === 'string' && val.trim().length > 0;

export interface ResolvedStoreConfig {
  privacyPolicyUrl: string;
  supportUrl: string;
  storeVersion: string;
  buildVersion?: string;
}

/**
 * Resolves Privacy Policy, Support, and Store Version from `app.config.js`
 * (`expo.extra.*`) at runtime, falling back cleanly to canonical store defaults
 * in Jest/Node or web environments without an Expo manifest.
 */
export function getStoreConfig(
  expoConfigOverride?: { version?: unknown; extra?: StoreExtraConfig | null } | null,
): ResolvedStoreConfig {
  const cfg = expoConfigOverride !== undefined ? expoConfigOverride : Constants?.expoConfig;
  const extra = (cfg?.extra ?? undefined) as StoreExtraConfig | undefined;
  return {
    privacyPolicyUrl: isHttpUrl(extra?.privacyPolicyUrl)
      ? extra.privacyPolicyUrl.trim()
      : DEFAULT_PRIVACY_POLICY_URL,
    supportUrl: isHttpUrl(extra?.supportUrl)
      ? extra.supportUrl.trim()
      : DEFAULT_SUPPORT_URL,
    storeVersion: isNonEmptyString(extra?.storeVersion)
      ? extra.storeVersion.trim()
      : isNonEmptyString(cfg?.version)
        ? cfg.version.trim()
        : DEFAULT_STORE_VERSION,
    ...(isNonEmptyString(extra?.buildVersion) ? { buildVersion: extra.buildVersion.trim() } : {}),
  };
}

const initialConfig = getStoreConfig();

export const PRIVACY_POLICY_URL = initialConfig.privacyPolicyUrl;
export const SUPPORT_URL = initialConfig.supportUrl;
export const STORE_VERSION = initialConfig.storeVersion;
