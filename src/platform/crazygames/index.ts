/**
 * CrazyGames HTML5 SDK v3 runtime adapter for TrioEvo.
 *
 * Outside CrazyGames builds (`EXPO_PUBLIC_DISTRIBUTION !== 'crazygames'`), every
 * exported function is a zero-cost synchronous no-op — never waits 7s for `'disabled'`,
 * never accesses `window.CrazyGames`, and introduces zero behavior change on
 * `trioevo.com`, iOS, or Android.
 */
import { setAdAudioMuted, setSdkAudioMuted } from '@/audio';
import { AUDIO_CONFIG_STORAGE_KEY, reloadAudioConfigFromStorage } from '@/audio/config';
import { WARDROBE_STORAGE_KEY, WardrobeStorage } from '@/rig/wardrobeStore';
import { SPOTLIGHT_STORAGE_KEY, SpotlightStorage } from '@/spotlight/storage';
import { setExternalPause, subscribeAppActive, subscribeForegroundActive } from '@/utils/appLifecycle';
import {
  DOPAMINE_MAX_STORAGE_KEY,
  DopamineMaxStorage,
  FIGHT_EFFECTS_STORAGE_KEY,
  FightEffectsStorage,
  SCREEN_FLASH_STORAGE_KEY,
  SCREEN_SHAKE_STORAGE_KEY,
  ScreenFlashStorage,
  ScreenShakeStorage,
} from '@/utils/fxSettingsStorage';
import { HAPTICS_STORAGE_KEY, HapticsStorage } from '@/utils/hapticsStorage';
import { KEYBINDINGS_STORAGE_PREFIX, KeybindingsStorage } from '@/utils/keybindings';
import { ColorblindStorage, MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { TEXT_SIZE_STORAGE_KEY, TextSizeStorage } from '@/utils/textSizeStorage';
import {
  activateCrazyGamesDataSync,
  flushCrazyGamesDataSync,
  resetCrazyGamesDataSync,
} from './dataSync';
import type {
  CrazyGamesAdError,
  CrazyGamesAdOutcome,
  CrazyGamesAdType,
  CrazyGamesEnvironment,
  CrazyGamesGameSettings,
  CrazyGamesGlobal,
  CrazyGamesJoinRoomListener,
  CrazyGamesRoomParams,
  CrazyGamesSdk,
  CrazyGamesSystemInfo,
  CrazyGamesUser,
} from './types';

export * from './types';
export {
  CANONICAL_CLOUD_SAVE_KEYS,
  CRAZYGAMES_DATA_SYNC_DEBOUNCE_MS,
  MAX_CRAZYGAMES_DATA_BYTES,
  flushCrazyGamesDataSync,
  isCanonicalCloudSaveKey,
  isCrazyGamesDataModuleDisabled,
  isCrazyGamesDataSyncActive,
} from './dataSync';

const DEFAULT_INIT_TIMEOUT_MS = 4500;
export const HAPPYTIME_COOLDOWN_MS = 15_000;

/**
 * Compile-time / runtime build gate for CrazyGames distribution.
 * Uses static `process.env.EXPO_PUBLIC_DISTRIBUTION` dot notation so Expo/Metro
 * reliably inlines it during production web exports and Jest tests can toggle it.
 */
export const isCrazyGamesBuild = (): boolean =>
  typeof process !== 'undefined' &&
  Boolean(process.env) &&
  process.env.EXPO_PUBLIC_DISTRIBUTION === 'crazygames';

let sdkInstance: CrazyGamesSdk | null = null;
let environment: CrazyGamesEnvironment = 'uninitialized';
let initPromise: Promise<CrazyGamesEnvironment> | null = null;
let loadingStopped = false;
let gameplayActive = false;
let lastHappytimeAtMs = -Infinity;
let disableChatSetting = false;
let rewardedAdsAvailable = false;
let adInFlight = false;
let cachedUser: CrazyGamesUser | null = null;
let cachedSystemInfo: CrazyGamesSystemInfo | null = null;
let settingsListenerRef: ((s: CrazyGamesGameSettings) => void) | null = null;
let authListenerRef: ((u: CrazyGamesUser | null) => void) | null = null;
let sdkJoinRoomListenerRef: CrazyGamesJoinRoomListener | null = null;
let unsubForegroundFlush: (() => void) | null = null;
let unsubAppActiveFlush: (() => void) | null = null;

const adsAvailabilityListeners = new Set<(available: boolean) => void>();
const chatDisabledListeners = new Set<(disabled: boolean) => void>();
const joinRoomListeners = new Set<CrazyGamesJoinRoomListener>();
const userListeners = new Set<(user: CrazyGamesUser | null) => void>();

const getWindowCrazyGames = (): CrazyGamesSdk | null => {
  if (typeof window === 'undefined') return null;
  const g = (window as unknown as { CrazyGames?: CrazyGamesGlobal }).CrazyGames;
  return g?.SDK ?? null;
};

const isActiveEnv = (env: CrazyGamesEnvironment): boolean =>
  env === 'crazygames' || env === 'local';

const getActiveSdk = (): CrazyGamesSdk | null =>
  isCrazyGamesBuild() && sdkInstance && isActiveEnv(environment) ? sdkInstance : null;

const notifyAdsAvailability = () => {
  const avail = areRewardedAdsAvailable();
  adsAvailabilityListeners.forEach((fn) => {
    try { fn(avail); } catch { /* isolate subscribers */ }
  });
};

const disableRewardedAds = () => {
  if (!rewardedAdsAvailable) return;
  rewardedAdsAvailable = false;
  notifyAdsAvailability();
};

const applyGameSettings = (settings: CrazyGamesGameSettings | null | undefined) => {
  if (!settings) return;
  const nextChatDisabled = Boolean(settings.disableChat);
  if (disableChatSetting !== nextChatDisabled) {
    disableChatSetting = nextChatDisabled;
    chatDisabledListeners.forEach((fn) => {
      try { fn(nextChatDisabled); } catch { /* isolate subscribers */ }
    });
  }
  setSdkAudioMuted(Boolean(settings.muteAudio));
};

const setCachedUser = (user: CrazyGamesUser | null) => {
  cachedUser = user && typeof user.username === 'string' && user.username.trim().length > 0
    ? { username: user.username.trim(), profilePictureUrl: user.profilePictureUrl ?? '' }
    : null;
  userListeners.forEach((fn) => {
    try { fn(cachedUser); } catch { /* isolate subscribers */ }
  });
};

export const getCrazyGamesEnvironment = (): CrazyGamesEnvironment =>
  isCrazyGamesBuild() ? environment : 'disabled';

export const isCrazyGamesSdkReady = (): boolean =>
  isCrazyGamesBuild() && sdkInstance !== null && isActiveEnv(environment);

export const isCrazyGamesChatDisabled = (): boolean =>
  isCrazyGamesSdkReady() && disableChatSetting;

export const subscribeCrazyGamesChatDisabled = (listener: (disabled: boolean) => void): (() => void) => {
  if (!isCrazyGamesBuild()) return () => {};
  chatDisabledListeners.add(listener);
  return () => { chatDisabledListeners.delete(listener); };
};

export const getCrazyGamesSystemInfo = (): CrazyGamesSystemInfo | null =>
  isCrazyGamesSdkReady() ? cachedSystemInfo : null;

export const getCrazyGamesUsername = (): string | null =>
  isCrazyGamesSdkReady() ? (cachedUser?.username ?? null) : null;

export const subscribeCrazyGamesUser = (listener: (user: CrazyGamesUser | null) => void): (() => void) => {
  if (!isCrazyGamesBuild()) return () => {};
  userListeners.add(listener);
  return () => { userListeners.delete(listener); };
};

/**
 * Initialize CrazyGames HTML5 SDK v3, subscribe to settings/room/auth listeners,
 * read initial `muteAudio`/`disableChat`, call `loadingStart()`, check adblock,
 * read `SDK.user.getUser()`, and hydrate cloud saves from `SDK.data`.
 *
 * Strictly gates ALL module accesses (`SDK.game`, `SDK.ad`, `SDK.data`, `SDK.user`)
 * on `environment === 'crazygames' || environment === 'local'` so `'disabled'`
 * never throws. Outside CrazyGames builds, resolves `'disabled'` immediately.
 */
export function initCrazyGamesSdk(opts?: { timeoutMs?: number }): Promise<CrazyGamesEnvironment> {
  if (!isCrazyGamesBuild()) {
    return Promise.resolve('disabled');
  }
  if (initPromise) return initPromise;

  const timeoutMs = Math.max(250, opts?.timeoutMs ?? DEFAULT_INIT_TIMEOUT_MS);

  initPromise = (async (): Promise<CrazyGamesEnvironment> => {
    const sdk = getWindowCrazyGames();
    if (!sdk || typeof sdk.init !== 'function') {
      environment = 'disabled';
      return environment;
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const timedOut = await Promise.race([
        Promise.resolve(sdk.init()).then(() => false),
        new Promise<boolean>((resolve) => {
          timeoutId = setTimeout(() => resolve(true), timeoutMs);
          (timeoutId as unknown as { unref?: () => void })?.unref?.();
        }),
      ]);
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (timedOut) {
        environment = 'disabled';
        return environment;
      }
    } catch {
      if (timeoutId !== null) clearTimeout(timeoutId);
      environment = 'disabled';
      return environment;
    }

    const nextEnv: CrazyGamesEnvironment = sdk.environment ?? 'disabled';
    environment = nextEnv;
    if (!isActiveEnv(nextEnv)) {
      sdkInstance = null;
      rewardedAdsAvailable = false;
      return environment;
    }

    sdkInstance = sdk;
    rewardedAdsAvailable = true;

    // 1. Signal game loading start
    try { sdk.game.loadingStart(); } catch { /* ignore */ }

    // 2. Read initial settings (`muteAudio`, `disableChat`) and subscribe to live updates
    try { applyGameSettings(sdk.game.settings); } catch { /* ignore */ }
    try {
      settingsListenerRef = (newSettings: CrazyGamesGameSettings) => {
        applyGameSettings(newSettings);
      };
      sdk.game.addSettingsChangeListener(settingsListenerRef);
    } catch { /* ignore */ }

    // 3. Read synchronous `SDK.user.systemInfo` safely
    try {
      cachedSystemInfo = sdk.user.systemInfo ?? null;
    } catch {
      cachedSystemInfo = null;
    }

    // 4. Hydrate canonical saves synchronously from `SDK.data` BEFORE `clientReady = true`
    try {
      activateCrazyGamesDataSync(sdk.data, storage, {
        onBoolPrefHydrated: (key, val) => {
          if (key === 'sound_enabled') SoundStorage.set(val);
          else if (key === 'music_enabled') MusicStorage.set(val);
          else if (key === 'colorblind_mode') ColorblindStorage.set(val);
          else if (key === HAPTICS_STORAGE_KEY) HapticsStorage.set(val);
          else if (key === SCREEN_SHAKE_STORAGE_KEY) ScreenShakeStorage.set(val);
          else if (key === SCREEN_FLASH_STORAGE_KEY) ScreenFlashStorage.set(val);
          else if (key === FIGHT_EFFECTS_STORAGE_KEY) FightEffectsStorage.set(val);
          else if (key === DOPAMINE_MAX_STORAGE_KEY) DopamineMaxStorage.set(val);
        },
        onHydrated: (hydratedKeys) => {
          if (hydratedKeys.includes(WARDROBE_STORAGE_KEY)) {
            try { WardrobeStorage.reload(); } catch { /* ignore */ }
          }
          if (hydratedKeys.includes(AUDIO_CONFIG_STORAGE_KEY)) {
            try { reloadAudioConfigFromStorage(); } catch { /* ignore */ }
          }
          if (hydratedKeys.includes(SPOTLIGHT_STORAGE_KEY)) {
            try { SpotlightStorage.reload(); } catch { /* ignore */ }
          }
          if (hydratedKeys.includes(TEXT_SIZE_STORAGE_KEY)) {
            try { TextSizeStorage.reload(); } catch { /* ignore */ }
          }
          if (hydratedKeys.includes(KEYBINDINGS_STORAGE_PREFIX)) {
            try { KeybindingsStorage.reload(); } catch { /* ignore */ }
          }
        },
      });
      // Flush debounced cloud writes immediately when the tab hides, freezes, or pagehides,
      // AND after `subscribeAppActive` listeners (such as `LabMode` mid-fight save) finish persisting.
      if (unsubForegroundFlush) unsubForegroundFlush();
      if (unsubAppActiveFlush) unsubAppActiveFlush();
      unsubForegroundFlush = subscribeForegroundActive((active) => {
        if (!active) flushCrazyGamesDataSync();
      });
      unsubAppActiveFlush = subscribeAppActive((active) => {
        if (!active) flushCrazyGamesDataSync();
      });
    } catch { /* ignore */ }

    // 5. Subscribe to live friend join-room invites
    try {
      if (typeof sdk.game.addJoinRoomListener === 'function') {
        sdkJoinRoomListenerRef = (inviteParams: Record<string, string>) => {
          joinRoomListeners.forEach((fn) => {
            try { fn(inviteParams); } catch { /* isolate subscribers */ }
          });
        };
        sdk.game.addJoinRoomListener(sdkJoinRoomListenerRef);
      }
    } catch { /* ignore */ }

    // 6. Async adblock check (non-blocking; hides rewarded ad buttons cleanly if adblock is active)
    try {
      if (typeof sdk.ad?.hasAdblock === 'function') {
        void Promise.resolve(sdk.ad.hasAdblock())
          .then((blocked) => {
            if (blocked) disableRewardedAds();
          })
          .catch(() => {});
      }
    } catch { /* ignore */ }

    // 7. Async user fetch + auth listener (non-blocking; populates Co-Op username)
    try {
      if (typeof sdk.user?.getUser === 'function') {
        void Promise.resolve(sdk.user.getUser())
          .then((u) => setCachedUser(u))
          .catch(() => {});
      }
      if (typeof sdk.user?.addAuthListener === 'function') {
        authListenerRef = (u) => setCachedUser(u);
        sdk.user.addAuthListener(authListenerRef);
      }
    } catch { /* ignore */ }

    notifyAdsAvailability();
    return environment;
  })();

  return initPromise;
}

/** Idempotent `SDK.game.loadingStop()` — called once after the app mounts its first screen. */
export function markLoadingStopped(): void {
  const sdk = getActiveSdk();
  if (!sdk || loadingStopped) return;
  loadingStopped = true;
  try { sdk.game.loadingStop(); } catch { /* ignore */ }
}

/**
 * Idempotent `SDK.game.gameplayStart()` / `gameplayStop()` toggle.
 * Never double-fires; must NOT be called on tab blur/focus.
 */
export function setGameplayActive(active: boolean): void {
  const sdk = getActiveSdk();
  if (!sdk) return;
  const next = Boolean(active);
  if (gameplayActive === next) return;
  gameplayActive = next;
  try {
    if (next) sdk.game.gameplayStart();
    else sdk.game.gameplayStop();
  } catch { /* ignore */ }
}

/** Throttled `SDK.game.happytime()` (minimum 15s cooldown between bursts). */
export function triggerHappytime(nowMs: number = Date.now()): boolean {
  const sdk = getActiveSdk();
  if (!sdk) return false;
  if (nowMs - lastHappytimeAtMs < HAPPYTIME_COOLDOWN_MS) return false;
  lastHappytimeAtMs = nowMs;
  try {
    sdk.game.happytime();
    return true;
  } catch {
    return false;
  }
}

/** True when rewarded video ads are enabled and not blocked (hides dead buttons on Basic Launch / AdBlock). */
export function areRewardedAdsAvailable(): boolean {
  return isCrazyGamesSdkReady() && rewardedAdsAvailable;
}

export function subscribeAdsAvailability(listener: (available: boolean) => void): () => void {
  if (!isCrazyGamesBuild()) return () => {};
  adsAvailabilityListeners.add(listener);
  return () => { adsAvailabilityListeners.delete(listener); };
}

function requestAdInternal(adType: CrazyGamesAdType): Promise<CrazyGamesAdOutcome> {
  const sdk = getActiveSdk();
  if (!sdk) {
    return Promise.resolve({ completed: false, skipped: true });
  }
  if (adType === 'rewarded' && !rewardedAdsAvailable) {
    return Promise.resolve({ completed: false, errorCode: 'adsDisabled', skipped: true });
  }
  if (adInFlight) {
    return Promise.resolve({ completed: false, skipped: true });
  }

  adInFlight = true;
  // Pause gameplay & timers immediately on requestAd (ad auction may take time).
  // Audio stays unmuted until `adStarted` to prevent jarring dips on unfilled/cooldown responses.
  setGameplayActive(false);
  setExternalPause(true);

  return new Promise<CrazyGamesAdOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: CrazyGamesAdOutcome) => {
      if (settled) return;
      settled = true;
      adInFlight = false;
      setExternalPause(false);
      setAdAudioMuted(false);
      resolve(outcome);
    };

    try {
      sdk.ad.requestAd(adType, {
        adStarted: () => {
          setAdAudioMuted(true);
        },
        adFinished: () => {
          finish({ completed: true });
        },
        adError: (error: CrazyGamesAdError) => {
          const code = error?.code ?? 'other';
          if (code === 'adsDisabled' || code === 'adblock') {
            disableRewardedAds();
          }
          finish({ completed: false, errorCode: code });
        },
      });
    } catch {
      finish({ completed: false, errorCode: 'other' });
    }
  });
}

/** Request a CrazyGames midgame ad at natural run breaks (CrazyGames enforces cooldown internally). */
export const requestMidgameAd = (): Promise<CrazyGamesAdOutcome> => requestAdInternal('midgame');

/** Request an opt-in CrazyGames rewarded video ad. Caller MUST grant reward ONLY when `outcome.completed === true`. */
export const requestRewardedAd = (): Promise<CrazyGamesAdOutcome> => requestAdInternal('rewarded');

// ── Co-Op Multiplayer & Invite Helpers ──────────────────────────────────────

export function getCrazyGamesInviteParam(name: string): string | null {
  const sdk = getActiveSdk();
  if (!sdk) return null;
  try {
    if (typeof sdk.game.getInviteParam === 'function') {
      const val = sdk.game.getInviteParam(name);
      if (typeof val === 'string' && val.length > 0) return val;
    }
    const fallback = sdk.game.inviteParams?.[name];
    return typeof fallback === 'string' && fallback.length > 0 ? fallback : null;
  } catch {
    return null;
  }
}

export function isCrazyGamesInstantMultiplayer(): boolean {
  const sdk = getActiveSdk();
  if (!sdk) return false;
  try {
    return Boolean(sdk.game.isInstantMultiplayer);
  } catch {
    return false;
  }
}

export function isCrazyGamesOfflineMode(): boolean {
  const sdk = getActiveSdk();
  if (!sdk) return false;
  try {
    return Boolean(sdk.game.isOfflineMode);
  } catch {
    return false;
  }
}

export function createCrazyGamesInviteLink(params: Record<string, string>): string | null {
  const sdk = getActiveSdk();
  if (!sdk) return null;
  try {
    const link = sdk.game.inviteLink(params);
    return typeof link === 'string' && link.length > 0 ? link : null;
  } catch {
    return null;
  }
}

export function updateCrazyGamesRoom(params: CrazyGamesRoomParams): void {
  const sdk = getActiveSdk();
  if (!sdk) return;
  try {
    if (typeof sdk.game.updateRoom === 'function') {
      sdk.game.updateRoom(params);
    } else if (params.isJoinable && params.inviteParams && typeof sdk.game.showInviteButton === 'function') {
      sdk.game.showInviteButton(params.inviteParams);
    } else if (params.isJoinable === false && typeof sdk.game.hideInviteButton === 'function') {
      sdk.game.hideInviteButton();
    }
  } catch { /* ignore */ }
}

export function notifyCrazyGamesLeftRoom(): void {
  const sdk = getActiveSdk();
  if (!sdk) return;
  try {
    if (typeof sdk.game.leftRoom === 'function') sdk.game.leftRoom();
    if (typeof sdk.game.hideInviteButton === 'function') sdk.game.hideInviteButton();
  } catch { /* ignore */ }
}

export function subscribeCrazyGamesJoinRoom(listener: CrazyGamesJoinRoomListener): () => void {
  if (!isCrazyGamesBuild()) return () => {};
  joinRoomListeners.add(listener);
  return () => { joinRoomListeners.delete(listener); };
}

/** Flush cloud saves & reset all internal SDK adapter state (for deterministic Jest tests). */
export function __resetCrazyGamesSdkForTests(): void {
  if (sdkInstance && isActiveEnv(environment)) {
    try {
      if (settingsListenerRef) sdkInstance.game.removeSettingsChangeListener?.(settingsListenerRef);
      if (sdkJoinRoomListenerRef) sdkInstance.game.removeJoinRoomListener?.(sdkJoinRoomListenerRef);
      if (authListenerRef) sdkInstance.user.removeAuthListener?.(authListenerRef);
    } catch { /* ignore */ }
  }
  if (unsubForegroundFlush) {
    unsubForegroundFlush();
    unsubForegroundFlush = null;
  }
  if (unsubAppActiveFlush) {
    unsubAppActiveFlush();
    unsubAppActiveFlush = null;
  }
  flushCrazyGamesDataSync();
  resetCrazyGamesDataSync();
  setSdkAudioMuted(false);
  setAdAudioMuted(false);
  setExternalPause(false);
  sdkInstance = null;
  environment = 'uninitialized';
  initPromise = null;
  loadingStopped = false;
  gameplayActive = false;
  lastHappytimeAtMs = -Infinity;
  disableChatSetting = false;
  rewardedAdsAvailable = false;
  adInFlight = false;
  cachedUser = null;
  cachedSystemInfo = null;
  settingsListenerRef = null;
  authListenerRef = null;
  sdkJoinRoomListenerRef = null;
  adsAvailabilityListeners.clear();
  chatDisabledListeners.clear();
  joinRoomListeners.clear();
  userListeners.clear();
}
