/**
 * Official CrazyGames HTML5 SDK v3 TypeScript definitions.
 * Matches `https://sdk.crazygames.com/crazygames-sdk-v3.d.ts`.
 */

export type CrazyGamesEnvironment = 'uninitialized' | 'crazygames' | 'local' | 'disabled';

export type CrazyGamesDeviceType = 'mobile' | 'tablet' | 'desktop';

export type CrazyGamesApplicationType = 'google_play_store' | 'apple_store' | 'pwa' | 'web';

export interface CrazyGamesSystemInfo {
  countryCode: string;
  locale: string;
  device?: { type: CrazyGamesDeviceType };
  os?: { name?: string; version?: string };
  browser?: { name?: string; version?: string };
  applicationType?: CrazyGamesApplicationType;
}

export interface CrazyGamesSdkError {
  code: string;
  message: string;
}

export interface CrazyGamesGameSettings {
  muteAudio: boolean;
  disableChat: boolean;
}

export type CrazyGamesSettingsChangeListener = (newSettings: CrazyGamesGameSettings) => void;

export type CrazyGamesJoinRoomListener = (inviteParams: Record<string, string>) => void;

export interface CrazyGamesRoomParams {
  roomId?: string;
  isJoinable?: boolean;
  inviteParams?: Record<string, string> | null;
}

export type CrazyGamesAdType = 'midgame' | 'rewarded';

export type CrazyGamesAdErrorCode = 'adsDisabled' | 'unfilled' | 'adblock' | 'adCooldown' | 'other';

export interface CrazyGamesAdError {
  code: CrazyGamesAdErrorCode;
  message: string;
}

export interface CrazyGamesAdCallbacks {
  adStarted: () => void;
  adFinished: () => void;
  adError: (error: CrazyGamesAdError) => void;
}

export interface CrazyGamesUser {
  username: string;
  profilePictureUrl: string;
}

export interface CrazyGamesGameModule {
  readonly settings: CrazyGamesGameSettings;
  readonly isInstantMultiplayer: boolean;
  readonly isOfflineMode?: boolean;
  readonly inviteParams: Record<string, string> | null;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  reportGameCompletedPercentage?(percentage: number): void;
  setGameContext?(context: Record<string, unknown> | null): void;
  clearGameContext?(): void;
  addSettingsChangeListener(listener: CrazyGamesSettingsChangeListener): void;
  removeSettingsChangeListener(listener: CrazyGamesSettingsChangeListener): void;
  inviteLink(params: Record<string, string>): string;
  getInviteParam(name: string): string | null;
  updateRoom?(params: CrazyGamesRoomParams): void;
  leftRoom?(): void;
  addJoinRoomListener?(listener: CrazyGamesJoinRoomListener): void;
  removeJoinRoomListener?(listener: CrazyGamesJoinRoomListener): void;
  showInviteButton?(params: Record<string, string>): string;
  hideInviteButton?(): void;
}

export interface CrazyGamesAdModule {
  requestAd(adType: CrazyGamesAdType, callbacks: CrazyGamesAdCallbacks): void;
  hasAdblock(): Promise<boolean>;
}

export interface CrazyGamesDataModule {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
}

export interface CrazyGamesUserModule {
  readonly systemInfo: CrazyGamesSystemInfo;
  readonly isUserAccountAvailable?: boolean;
  getUser(): Promise<CrazyGamesUser | null>;
  addAuthListener?(listener: (user: CrazyGamesUser | null) => void): void;
  removeAuthListener?(listener: (user: CrazyGamesUser | null) => void): void;
}

export interface CrazyGamesSdk {
  readonly environment: CrazyGamesEnvironment;
  init(): Promise<void>;
  readonly game: CrazyGamesGameModule;
  readonly ad: CrazyGamesAdModule;
  readonly data: CrazyGamesDataModule;
  readonly user: CrazyGamesUserModule;
}

export interface CrazyGamesGlobal {
  SDK?: CrazyGamesSdk;
}

export interface CrazyGamesAdOutcome {
  completed: boolean;
  errorCode?: CrazyGamesAdErrorCode;
  skipped?: boolean;
}
