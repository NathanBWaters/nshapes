/**
 * Comprehensive unit & integration tests for CrazyGames HTML5 SDK v3 adapter,
 * cloud data sync, priority audio mute, external pause lifecycle, ads UX,
 * Co-Op invite/room helpers, wardrobe SecurityError resilience, and analytics gating.
 */
import {
  __resetCrazyGamesSdkForTests,
  areRewardedAdsAvailable,
  CANONICAL_CLOUD_SAVE_KEYS,
  CRAZYGAMES_DATA_SYNC_DEBOUNCE_MS,
  createCrazyGamesInviteLink,
  flushCrazyGamesDataSync,
  getCrazyGamesEnvironment,
  getCrazyGamesInviteParam,
  getCrazyGamesSystemInfo,
  getCrazyGamesUsername,
  HAPPYTIME_COOLDOWN_MS,
  initCrazyGamesSdk,
  isCrazyGamesBuild,
  isCrazyGamesChatDisabled,
  isCrazyGamesDataModuleDisabled,
  isCrazyGamesInstantMultiplayer,
  isCrazyGamesOfflineMode,
  isCrazyGamesSdkReady,
  markLoadingStopped,
  MAX_CRAZYGAMES_DATA_BYTES,
  notifyCrazyGamesLeftRoom,
  requestMidgameAd,
  requestRewardedAd,
  setGameplayActive,
  subscribeAdsAvailability,
  subscribeCrazyGamesChatDisabled,
  subscribeCrazyGamesJoinRoom,
  triggerHappytime,
  updateCrazyGamesRoom,
  type CrazyGamesAdCallbacks,
  type CrazyGamesAdType,
  type CrazyGamesEnvironment,
  type CrazyGamesGameSettings,
  type CrazyGamesJoinRoomListener,
  type CrazyGamesSdk,
  type CrazyGamesSettingsChangeListener,
  type CrazyGamesUser,
} from '@/platform/crazygames';
import {
  band,
  isAudioEffectivelyMuted,
  isSdkAudioMuted,
  setMusicEnabled,
  setSfxEnabled,
  toggleQuickMute,
} from '@/audio';
import { AUDIO_CONFIG_STORAGE_KEY } from '@/audio/config';
import { chip } from '@/audio/chip';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  analyticsEnabled,
} from '@/analytics/posthog';
import { resolveDojoUrl } from '@/components/MainMenu';
import { resolveDefaultCoopDisplayName } from '@/coop/useCoopRoomSession';
import { SUMMIT_PROGRESS_KEY } from '@/lab/progress';
import { LAB_RUN_KEY } from '@/lab/runSave';
import { SOUVENIR_KEY } from '@/lab/souvenirs';
import { WARDROBE_STORAGE_KEY, WardrobeStorage } from '@/rig/wardrobeStore';
import { SPOTLIGHT_STORAGE_KEY } from '@/spotlight/storage';
import {
  __setAppActiveForTests,
  getIsAppActive,
  getIsExternallyPaused,
  getIsForegroundActive,
  setExternalPause,
  subscribeAppActive,
} from '@/utils/appLifecycle';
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
import { KEYBINDINGS_STORAGE_PREFIX } from '@/utils/keybindings';
import { MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { TEXT_SIZE_STORAGE_KEY } from '@/utils/textSizeStorage';

interface MockSdkHarness {
  sdk: CrazyGamesSdk;
  dataStore: Map<string, string>;
  settingsListeners: Set<CrazyGamesSettingsChangeListener>;
  joinRoomListeners: Set<CrazyGamesJoinRoomListener>;
  authListeners: Set<(u: CrazyGamesUser | null) => void>;
  emitSettings: (next: CrazyGamesGameSettings) => void;
  emitJoinRoom: (params: Record<string, string>) => void;
  emitAuth: (user: CrazyGamesUser | null) => void;
  lastAdRequest: { type: CrazyGamesAdType; callbacks: CrazyGamesAdCallbacks } | null;
  calls: {
    init: number;
    loadingStart: number;
    loadingStop: number;
    gameplayStart: number;
    gameplayStop: number;
    happytime: number;
    updateRoom: { roomId?: string; isJoinable?: boolean; inviteParams?: Record<string, string> | null }[];
    leftRoom: number;
    inviteLink: Record<string, string>[];
    requestAd: CrazyGamesAdType[];
  };
}

function createMockCrazyGamesSdk(opts?: {
  environment?: CrazyGamesEnvironment;
  initialSettings?: CrazyGamesGameSettings;
  hasAdblock?: boolean;
  isInstantMultiplayer?: boolean;
  isOfflineMode?: boolean;
  inviteParams?: Record<string, string> | null;
  user?: CrazyGamesUser | null;
  initialData?: Record<string, string>;
  dataModuleDisabled?: boolean;
  throwLimitOnSet?: boolean;
  initDelayMs?: number;
  initReject?: Error;
}): MockSdkHarness {
  const env = opts?.environment ?? 'crazygames';
  const dataStore = new Map<string, string>(Object.entries(opts?.initialData ?? {}));
  const settingsListeners = new Set<CrazyGamesSettingsChangeListener>();
  const joinRoomListeners = new Set<CrazyGamesJoinRoomListener>();
  const authListeners = new Set<(u: CrazyGamesUser | null) => void>();
  let currentSettings: CrazyGamesGameSettings = opts?.initialSettings ?? {
    muteAudio: false,
    disableChat: false,
  };

  const calls = {
    init: 0,
    loadingStart: 0,
    loadingStop: 0,
    gameplayStart: 0,
    gameplayStop: 0,
    happytime: 0,
    updateRoom: [] as { roomId?: string; isJoinable?: boolean; inviteParams?: Record<string, string> | null }[],
    leftRoom: 0,
    inviteLink: [] as Record<string, string>[],
    requestAd: [] as CrazyGamesAdType[],
  };

  const harness: MockSdkHarness = {
    sdk: null as unknown as CrazyGamesSdk,
    dataStore,
    settingsListeners,
    joinRoomListeners,
    authListeners,
    lastAdRequest: null,
    calls,
    emitSettings: (next) => {
      currentSettings = next;
      settingsListeners.forEach((fn) => fn(next));
    },
    emitJoinRoom: (params) => {
      joinRoomListeners.forEach((fn) => fn(params));
    },
    emitAuth: (user) => {
      authListeners.forEach((fn) => fn(user));
    },
  };

  const sdk: CrazyGamesSdk = {
    environment: 'uninitialized',
    init: async () => {
      calls.init += 1;
      if (opts?.initDelayMs) {
        await new Promise((r) => setTimeout(r, opts.initDelayMs));
      }
      if (opts?.initReject) {
        throw opts.initReject;
      }
      (sdk as { environment: CrazyGamesEnvironment }).environment = env;
    },
    game: {
      get settings() { return currentSettings; },
      isInstantMultiplayer: Boolean(opts?.isInstantMultiplayer),
      isOfflineMode: Boolean(opts?.isOfflineMode),
      inviteParams: opts?.inviteParams ?? null,
      loadingStart: () => { calls.loadingStart += 1; },
      loadingStop: () => { calls.loadingStop += 1; },
      gameplayStart: () => { calls.gameplayStart += 1; },
      gameplayStop: () => { calls.gameplayStop += 1; },
      happytime: () => { calls.happytime += 1; },
      addSettingsChangeListener: (fn) => { settingsListeners.add(fn); },
      removeSettingsChangeListener: (fn) => { settingsListeners.delete(fn); },
      inviteLink: (params) => {
        calls.inviteLink.push(params);
        const q = new URLSearchParams(params).toString();
        return `https://www.crazygames.com/game/trioevo?${q}`;
      },
      getInviteParam: (name) => opts?.inviteParams?.[name] ?? null,
      updateRoom: (params) => { calls.updateRoom.push(params); },
      leftRoom: () => { calls.leftRoom += 1; },
      addJoinRoomListener: (fn) => { joinRoomListeners.add(fn); },
      removeJoinRoomListener: (fn) => { joinRoomListeners.delete(fn); },
    },
    ad: {
      requestAd: (adType, callbacks) => {
        calls.requestAd.push(adType);
        harness.lastAdRequest = { type: adType, callbacks };
      },
      hasAdblock: async () => Boolean(opts?.hasAdblock),
    },
    data: {
      getItem: (key) => {
        if (opts?.dataModuleDisabled) throw { code: 'dataModuleDisabled', message: 'Disabled' };
        return dataStore.has(key) ? dataStore.get(key)! : null;
      },
      setItem: (key, value) => {
        if (opts?.dataModuleDisabled) throw { code: 'dataModuleDisabled', message: 'Disabled' };
        if (opts?.throwLimitOnSet) throw { code: 'dataLimitExcedeed', message: '1MB cap' };
        dataStore.set(key, value);
      },
      removeItem: (key) => {
        if (opts?.dataModuleDisabled) throw { code: 'dataModuleDisabled', message: 'Disabled' };
        dataStore.delete(key);
      },
      clear: () => {
        if (opts?.dataModuleDisabled) throw { code: 'dataModuleDisabled', message: 'Disabled' };
        dataStore.clear();
      },
    },
    user: {
      systemInfo: {
        countryCode: 'US',
        locale: 'en-US',
        device: { type: 'desktop' },
        os: { name: 'macOS', version: '14' },
        browser: { name: 'Chrome', version: '124' },
        applicationType: 'web',
      },
      getUser: async () => opts?.user ?? null,
      addAuthListener: (fn) => { authListeners.add(fn); },
      removeAuthListener: (fn) => { authListeners.delete(fn); },
    },
  };

  harness.sdk = sdk;
  return harness;
}

const origDist = process.env.EXPO_PUBLIC_DISTRIBUTION;
const setWindowCrazyGames = (sdk: CrazyGamesSdk | undefined) => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  if (!g.window) g.window = {};
  if (sdk) g.window.CrazyGames = { SDK: sdk };
  else delete g.window.CrazyGames;
};

describe('CrazyGames HTML5 SDK v3 integration', () => {
  beforeEach(() => {
    delete process.env.EXPO_PUBLIC_DISTRIBUTION;
    __resetCrazyGamesSdkForTests();
    storage.clearAll();
    __setAppActiveForTests(true);
    setExternalPause(false);
    setMusicEnabled(true);
    setSfxEnabled(true);
    chip.setSpeakerOutputMuted(null);
    setWindowCrazyGames(undefined);
    __resetAnalyticsForTests();
  });

  afterEach(() => {
    jest.useRealTimers();
    __resetCrazyGamesSdkForTests();
    setWindowCrazyGames(undefined);
    if (origDist === undefined) delete process.env.EXPO_PUBLIC_DISTRIBUTION;
    else process.env.EXPO_PUBLIC_DISTRIBUTION = origDist;
  });

  it('is a zero-cost synchronous no-op outside CrazyGames builds and never touches window.CrazyGames', async () => {
    expect(isCrazyGamesBuild()).toBe(false);
    const throwingWindowSdk = {
      get environment() { throw new Error('must not touch outside CrazyGames'); },
      init: jest.fn(() => { throw new Error('must not call init'); }),
    } as unknown as CrazyGamesSdk;
    setWindowCrazyGames(throwingWindowSdk);

    const env = await initCrazyGamesSdk();
    expect(env).toBe('disabled');
    expect(isCrazyGamesSdkReady()).toBe(false);
    expect(areRewardedAdsAvailable()).toBe(false);
    expect(getCrazyGamesInviteParam('coop')).toBeNull();
    expect(isCrazyGamesInstantMultiplayer()).toBe(false);
    expect(isCrazyGamesOfflineMode()).toBe(false);
    expect(createCrazyGamesInviteLink({ coop: 'ABCD' })).toBeNull();
    expect(getCrazyGamesUsername()).toBeNull();
    expect(getCrazyGamesSystemInfo()).toBeNull();

    // All lifecycle & ad calls safely no-op without throwing
    markLoadingStopped();
    setGameplayActive(true);
    setGameplayActive(false);
    expect(triggerHappytime()).toBe(false);
    updateCrazyGamesRoom({ roomId: 'ABCD', isJoinable: true });
    notifyCrazyGamesLeftRoom();

    const midRes = await requestMidgameAd();
    expect(midRes).toEqual({ completed: false, skipped: true });
    const rewRes = await requestRewardedAd();
    expect(rewRes).toEqual({ completed: false, skipped: true });
  });

  it('gates all module accesses when SDK resolves to disabled environment (never throws)', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const disabledSdk: CrazyGamesSdk = {
      environment: 'uninitialized',
      init: async () => {
        (disabledSdk as { environment: CrazyGamesEnvironment }).environment = 'disabled';
      },
      get game(): never { throw new Error('SDK.game throws in disabled env'); },
      get ad(): never { throw new Error('SDK.ad throws in disabled env'); },
      get data(): never { throw new Error('SDK.data throws in disabled env'); },
      get user(): never { throw new Error('SDK.user throws in disabled env'); },
    };
    setWindowCrazyGames(disabledSdk);

    const env = await initCrazyGamesSdk();
    expect(env).toBe('disabled');
    expect(getCrazyGamesEnvironment()).toBe('disabled');
    expect(isCrazyGamesSdkReady()).toBe(false);
    expect(areRewardedAdsAvailable()).toBe(false);
    markLoadingStopped();
    setGameplayActive(true);
    expect(triggerHappytime()).toBe(false);
  });

  it('respects init timeout guard and falls back cleanly to disabled', async () => {
    jest.useFakeTimers();
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({ initDelayMs: 10_000 });
    setWindowCrazyGames(h.sdk);

    const p = initCrazyGamesSdk({ timeoutMs: 300 });
    jest.advanceTimersByTime(350);
    const env = await p;
    expect(env).toBe('disabled');
    expect(isCrazyGamesSdkReady()).toBe(false);
  });

  it('initializes in crazygames/local envs, ensures idempotent loadingStop/gameplayStart/Stop, and throttles happytime by 15s', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({
      environment: 'local',
      user: { username: 'PixelCat', profilePictureUrl: 'https://img.test/cat.png' },
    });
    setWindowCrazyGames(h.sdk);

    const env = await initCrazyGamesSdk();
    expect(env).toBe('local');
    expect(isCrazyGamesSdkReady()).toBe(true);
    expect(h.calls.init).toBe(1);
    expect(h.calls.loadingStart).toBe(1);
    expect(getCrazyGamesSystemInfo()?.device?.type).toBe('desktop');

    // Flush microtasks for async getUser()
    await Promise.resolve();
    expect(getCrazyGamesUsername()).toBe('PixelCat');

    // Idempotent loadingStop
    markLoadingStopped();
    markLoadingStopped();
    expect(h.calls.loadingStop).toBe(1);

    // Idempotent gameplayStart / gameplayStop
    setGameplayActive(false); // already false -> no-op
    expect(h.calls.gameplayStop).toBe(0);
    setGameplayActive(true);
    setGameplayActive(true);
    expect(h.calls.gameplayStart).toBe(1);
    setGameplayActive(false);
    setGameplayActive(false);
    expect(h.calls.gameplayStop).toBe(1);

    // Throttled happytime (min 15s cooldown)
    const t0 = 1_000_000;
    expect(triggerHappytime(t0)).toBe(true);
    expect(triggerHappytime(t0 + HAPPYTIME_COOLDOWN_MS - 1)).toBe(false);
    expect(triggerHappytime(t0 + HAPPYTIME_COOLDOWN_MS)).toBe(true);
    expect(h.calls.happytime).toBe(2);
  });

  it('enforces SDK.game.settings.muteAudio top priority over in-game toggles & quick mute', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({
      initialSettings: { muteAudio: true, disableChat: true },
    });
    setWindowCrazyGames(h.sdk);

    await initCrazyGamesSdk();
    expect(isCrazyGamesChatDisabled()).toBe(true);
    expect(isSdkAudioMuted()).toBe(true);
    expect(chip.isSpeakerOutputMuted).toBe(true);
    expect(isAudioEffectivelyMuted()).toBe(true);

    // Even if in-game toggles or speaker override try to unmute, SDK mute wins!
    chip.setSpeakerOutputMuted(false);
    setMusicEnabled(true);
    setSfxEnabled(true);
    expect(toggleQuickMute()).toBe(true);
    expect(chip.isSpeakerOutputMuted).toBe(true);
    expect(isAudioEffectivelyMuted()).toBe(true);

    // Platform unmutes via live settings change listener
    h.emitSettings({ muteAudio: false, disableChat: false });
    expect(isCrazyGamesChatDisabled()).toBe(false);
    expect(isSdkAudioMuted()).toBe(false);
    expect(chip.isSpeakerOutputMuted).toBe(false);
    expect(isAudioEffectivelyMuted()).toBe(false);

    // Quick mute toggles cleanly once platform mute is off
    expect(toggleQuickMute()).toBe(true);
    expect(isAudioEffectivelyMuted()).toBe(true);
    expect(MusicStorage.get()).toBe(false);
    expect(SoundStorage.get()).toBe(false);

    expect(toggleQuickMute()).toBe(false);
    expect(isAudioEffectivelyMuted()).toBe(false);
    expect(MusicStorage.get()).toBe(true);
    expect(SoundStorage.get()).toBe(true);
  });

  it('pauses immediately on requestAd, mutes ONLY in adStarted, preserves SDK mute priority, and grants reward ONLY in adFinished', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({ initialSettings: { muteAudio: false, disableChat: false } });
    setWindowCrazyGames(h.sdk);
    await initCrazyGamesSdk();

    const activeTransitions: boolean[] = [];
    const unsubActive = subscribeAppActive((a) => activeTransitions.push(a));
    const haltSpy = jest.spyOn(band, 'halt');
    const suspendSpy = jest.spyOn(chip, 'suspend');
    chip.setSpeakerOutputMuted(false);
    setGameplayActive(true);
    haltSpy.mockClear();
    suspendSpy.mockClear();

    // 1. Midgame ad happy path
    const midPromise = requestMidgameAd();
    expect(getIsExternallyPaused()).toBe(true);
    expect(getIsAppActive()).toBe(false);
    expect(getIsForegroundActive()).toBe(true);
    expect(h.calls.gameplayStop).toBe(1);
    // Audio MUST NOT mute or suspend before adStarted (no jarring dips on unfilled/cooldown/adsDisabled!)
    expect(chip.isAdAudioMuted).toBe(false);
    expect(chip.isSpeakerOutputMuted).toBe(false);
    expect(haltSpy).not.toHaveBeenCalled();
    expect(suspendSpy).not.toHaveBeenCalled();

    // Ad starts -> now audio mutes & suspends
    h.lastAdRequest!.callbacks.adStarted();
    expect(chip.isAdAudioMuted).toBe(true);
    expect(chip.isSpeakerOutputMuted).toBe(true);
    expect(haltSpy).toHaveBeenCalledTimes(1);
    expect(suspendSpy).toHaveBeenCalledTimes(1);

    // Ad finishes -> unpauses & unmutes
    h.lastAdRequest!.callbacks.adFinished();
    const midOutcome = await midPromise;
    expect(midOutcome).toEqual({ completed: true });
    expect(getIsExternallyPaused()).toBe(false);
    expect(getIsAppActive()).toBe(true);
    expect(chip.isAdAudioMuted).toBe(false);
    expect(chip.isSpeakerOutputMuted).toBe(false);
    expect(activeTransitions).toEqual([false, true]);
    haltSpy.mockRestore();
    suspendSpy.mockRestore();

    // 2. Rewarded ad error preserves SDK muteAudio=true and disables rewarded availability on adsDisabled (Basic Launch)
    h.emitSettings({ muteAudio: true, disableChat: false });
    const availEvents: boolean[] = [];
    const unsubAvail = subscribeAdsAvailability((a) => availEvents.push(a));
    expect(areRewardedAdsAvailable()).toBe(true);

    const rewPromise = requestRewardedAd();
    expect(getIsExternallyPaused()).toBe(true);
    h.lastAdRequest!.callbacks.adError({ code: 'adsDisabled', message: 'Basic Launch' });
    const rewOutcome = await rewPromise;
    expect(rewOutcome).toEqual({ completed: false, errorCode: 'adsDisabled' });
    expect(getIsExternallyPaused()).toBe(false);
    expect(getIsAppActive()).toBe(true);
    // SDK mute priority preserved after ad ends!
    expect(chip.isAdAudioMuted).toBe(false);
    expect(chip.isSpeakerOutputMuted).toBe(true);
    // Rewarded buttons hide cleanly on adsDisabled
    expect(areRewardedAdsAvailable()).toBe(false);
    expect(availEvents).toEqual([false]);

    // Subsequent rewarded request skips immediately without calling SDK
    const callsBefore = h.calls.requestAd.length;
    const skippedRes = await requestRewardedAd();
    expect(skippedRes).toEqual({ completed: false, errorCode: 'adsDisabled', skipped: true });
    expect(h.calls.requestAd.length).toBe(callsBefore);

    unsubActive();
    unsubAvail();
  });

  it('disables rewarded ad availability when SDK.ad.hasAdblock() returns true', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({ hasAdblock: true });
    setWindowCrazyGames(h.sdk);
    const seen: boolean[] = [];
    const unsub = subscribeAdsAvailability((a) => seen.push(a));

    await initCrazyGamesSdk();
    await Promise.resolve();
    expect(areRewardedAdsAvailable()).toBe(false);
    expect(seen).toContain(false);
    unsub();
  });

  it('hydrates canonical saves & all boolean prefs from SDK.data on boot, flushes on background/pagehide, excludes analytics, and caps size < 900 KB', async () => {
    jest.useFakeTimers();
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';

    // Every real exported save/pref storage key constant MUST be covered by CANONICAL_CLOUD_SAVE_KEYS
    for (const key of [
      SUMMIT_PROGRESS_KEY,
      LAB_RUN_KEY,
      SOUVENIR_KEY,
      WARDROBE_STORAGE_KEY,
      KEYBINDINGS_STORAGE_PREFIX,
      SPOTLIGHT_STORAGE_KEY,
      AUDIO_CONFIG_STORAGE_KEY,
      TEXT_SIZE_STORAGE_KEY,
      HAPTICS_STORAGE_KEY,
      SCREEN_SHAKE_STORAGE_KEY,
      SCREEN_FLASH_STORAGE_KEY,
      FIGHT_EFFECTS_STORAGE_KEY,
      DOPAMINE_MAX_STORAGE_KEY,
    ]) {
      expect(CANONICAL_CLOUD_SAVE_KEYS.has(key)).toBe(true);
    }

    const h = createMockCrazyGamesSdk({
      initialData: {
        [SUMMIT_PROGRESS_KEY]: '{"heroes":["Orange Tabby","Sly Fox"]}',
        [LAB_RUN_KEY]: '{"v":1,"run":{"floor":2}}',
        [SOUVENIR_KEY]: '["crown"]',
        sound_enabled: 'false',
        music_enabled: 'false',
        [HAPTICS_STORAGE_KEY]: 'false',
        [SCREEN_SHAKE_STORAGE_KEY]: 'false',
        [SCREEN_FLASH_STORAGE_KEY]: 'false',
        [FIGHT_EFFECTS_STORAGE_KEY]: 'false',
        [DOPAMINE_MAX_STORAGE_KEY]: 'false',
      },
    });
    setWindowCrazyGames(h.sdk);

    await initCrazyGamesSdk();
    // Hydrated before clientReady flips
    expect(storage.getString(SUMMIT_PROGRESS_KEY)).toBe('{"heroes":["Orange Tabby","Sly Fox"]}');
    expect(storage.getString(LAB_RUN_KEY)).toBe('{"v":1,"run":{"floor":2}}');
    expect(storage.getString(SOUVENIR_KEY)).toBe('["crown"]');
    expect(SoundStorage.get()).toBe(false);
    expect(MusicStorage.get()).toBe(false);
    expect(HapticsStorage.get()).toBe(false);
    expect(ScreenShakeStorage.get()).toBe(false);
    expect(ScreenFlashStorage.get()).toBe(false);
    expect(FightEffectsStorage.get()).toBe(false);
    expect(DopamineMaxStorage.get()).toBe(false);

    // Canonical writes mirror debounced; analytics & heavy non-canonical keys are excluded
    storage.set(SOUVENIR_KEY, '["crown","star"]');
    storage.set('analytics_queue', '[{"event":"ignored"}]');
    storage.set('analytics_local_history', '[{"big":true}]');
    expect(h.dataStore.get(SOUVENIR_KEY)).toBe('["crown"]');

    jest.advanceTimersByTime(CRAZYGAMES_DATA_SYNC_DEBOUNCE_MS + 50);
    expect(h.dataStore.get(SOUVENIR_KEY)).toBe('["crown","star"]');
    expect(h.dataStore.has('analytics_queue')).toBe(false);
    expect(h.dataStore.has('analytics_local_history')).toBe(false);

    // Foreground background/pagehide flushes pending debounced writes immediately (no 600ms wait)
    storage.set(LAB_RUN_KEY, '{"v":1,"run":{"floor":3}}');
    expect(h.dataStore.get(LAB_RUN_KEY)).toBe('{"v":1,"run":{"floor":2}}');
    __setAppActiveForTests(false);
    expect(h.dataStore.get(LAB_RUN_KEY)).toBe('{"v":1,"run":{"floor":3}}');
    __setAppActiveForTests(true);

    // Deletes mirror cleanly
    storage.remove(SOUVENIR_KEY);
    flushCrazyGamesDataSync();
    expect(h.dataStore.has(SOUVENIR_KEY)).toBe(false);

    // Oversized write (> 900 KB) is skipped cleanly without throwing
    const hugePayload = 'x'.repeat(MAX_CRAZYGAMES_DATA_BYTES + 10_000);
    storage.set(LAB_RUN_KEY, hugePayload);
    flushCrazyGamesDataSync();
    expect(h.dataStore.get(LAB_RUN_KEY)).toBe('{"v":1,"run":{"floor":3}}');
  });

  it('notifies chat-disabled subscribers when SDK.game.settings.disableChat changes', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({ initialSettings: { muteAudio: false, disableChat: false } });
    setWindowCrazyGames(h.sdk);
    const changes: boolean[] = [];
    const unsub = subscribeCrazyGamesChatDisabled((d) => changes.push(d));

    await initCrazyGamesSdk();
    expect(isCrazyGamesChatDisabled()).toBe(false);

    h.emitSettings({ muteAudio: false, disableChat: true });
    expect(isCrazyGamesChatDisabled()).toBe(true);

    h.emitSettings({ muteAudio: false, disableChat: false });
    expect(isCrazyGamesChatDisabled()).toBe(false);
    expect(changes).toEqual([true, false]);
    unsub();
  });

  it('catches dataModuleDisabled and dataLimitExcedeed without throwing', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const disabledHarness = createMockCrazyGamesSdk({ dataModuleDisabled: true });
    setWindowCrazyGames(disabledHarness.sdk);
    await initCrazyGamesSdk();
    expect(isCrazyGamesDataModuleDisabled()).toBe(true);
    expect(() => {
      storage.set('summit_progress', '{"v":1}');
      flushCrazyGamesDataSync();
    }).not.toThrow();

    __resetCrazyGamesSdkForTests();
    const limitHarness = createMockCrazyGamesSdk({ throwLimitOnSet: true });
    setWindowCrazyGames(limitHarness.sdk);
    await initCrazyGamesSdk();
    expect(() => {
      storage.set('summit_progress', '{"v":2}');
      flushCrazyGamesDataSync();
    }).not.toThrow();
  });

  it('supports CrazyGames Co-Op invites, instant multiplayer, offline mode, room sync, join listener, and username defaults', async () => {
    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    const h = createMockCrazyGamesSdk({
      isInstantMultiplayer: true,
      isOfflineMode: false,
      inviteParams: { coop: 'WXYZ' },
      user: { username: 'SummitHero', profilePictureUrl: '' },
    });
    setWindowCrazyGames(h.sdk);
    await initCrazyGamesSdk();
    await Promise.resolve();

    expect(getCrazyGamesInviteParam('coop')).toBe('WXYZ');
    expect(isCrazyGamesInstantMultiplayer()).toBe(true);
    expect(isCrazyGamesOfflineMode()).toBe(false);
    expect(createCrazyGamesInviteLink({ coop: 'ABCD' })).toBe(
      'https://www.crazygames.com/game/trioevo?coop=ABCD',
    );

    updateCrazyGamesRoom({ roomId: 'ABCD', isJoinable: true, inviteParams: { coop: 'ABCD' } });
    updateCrazyGamesRoom({ roomId: 'ABCD', isJoinable: false, inviteParams: null });
    notifyCrazyGamesLeftRoom();
    expect(h.calls.updateRoom).toEqual([
      { roomId: 'ABCD', isJoinable: true, inviteParams: { coop: 'ABCD' } },
      { roomId: 'ABCD', isJoinable: false, inviteParams: null },
    ]);
    expect(h.calls.leftRoom).toBe(1);

    const joinedRooms: Record<string, string>[] = [];
    const unsub = subscribeCrazyGamesJoinRoom((p) => joinedRooms.push(p));
    h.emitJoinRoom({ coop: 'JKLM' });
    expect(joinedRooms).toEqual([{ coop: 'JKLM' }]);
    unsub();

    // Co-Op display name defaults to CrazyGames username when no custom social name is set
    expect(resolveDefaultCoopDisplayName(undefined, null, 'Orange Tabby')).toBe('SummitHero');
    expect(
      resolveDefaultCoopDisplayName(undefined, { hasCustomName: true, displayName: 'CustomName' }, 'Orange Tabby'),
    ).toBe('CustomName');
  });

  it('disables PostHog analytics on CrazyGames builds while preserving normal builds', () => {
    __enableAnalyticsForTests();
    expect(analyticsEnabled()).toBe(true);

    process.env.EXPO_PUBLIC_DISTRIBUTION = 'crazygames';
    expect(analyticsEnabled()).toBe(false);
    expect(resolveDojoUrl()).toBe('');

    delete process.env.EXPO_PUBLIC_DISTRIBUTION;
    expect(analyticsEnabled()).toBe(true);
    expect(resolveDojoUrl()).toContain('guide');
  });

  it('survives throwing window.localStorage SecurityError in wardrobeStore', () => {
    const g = globalThis as unknown as { window?: Record<string, unknown> };
    const origWindow = g.window;
    const throwingWindow = {};
    Object.defineProperty(throwingWindow, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError: The operation is insecure.');
      },
    });
    g.window = throwingWindow;
    try {
      expect(() => WardrobeStorage.reload()).not.toThrow();
      expect(() => WardrobeStorage.get('Orange Tabby')).not.toThrow();
      expect(() => WardrobeStorage.resetAll()).not.toThrow();
    } finally {
      g.window = origWindow;
    }
  });
});
