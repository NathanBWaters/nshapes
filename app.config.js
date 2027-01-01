const { withAndroidManifest } = require('@expo/config-plugins');
const pkg = require('./package.json');

const WEB_BASE_URL = process.env.EXPO_BASE_URL || '';
const IS_WEB_SUBPATH = Boolean(WEB_BASE_URL);
// Public EAS project UUID returned by `npx eas-cli init`.
// Paste it here (recommended) or configure `EAS_PROJECT_ID` via `eas env:create`
// so remote EAS Build cloud workers always bake `updates.url` into store binaries.
const DEFAULT_EAS_PROJECT_ID = '';
const EAS_PROJECT_ID = (
  process.env.EAS_PROJECT_ID ||
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
  DEFAULT_EAS_PROJECT_ID
).trim();

if (process.env.EAS_BUILD === 'true' && !EAS_PROJECT_ID) {
  throw new Error(
    'EAS_PROJECT_ID is unset on the EAS Build worker — expo-updates OTA would be silently disabled! ' +
      'Paste your public EAS project UUID into DEFAULT_EAS_PROJECT_ID in app.config.js (recommended) ' +
      'or run: eas env:create --name EAS_PROJECT_ID --value <uuid> --environment production --visibility plaintext'
  );
}

/**
 * Declares `android:appCategory="game"` on `<application>` so Android 16 (API 36)
 * preserves our portrait orientation lock on large screens / foldables and enables
 * Android Game Mode optimizations.
 */
function withAndroidGameCategory(config) {
  return withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application?.$) {
      application.$['android:appCategory'] = 'game';
    }
    return mod;
  });
}

const STORE_VERSION = '1.0.0';
const PRIVACY_POLICY_URL = 'https://trioevo.com/privacy';
const SUPPORT_URL = 'https://trioevo.com/support';

export default {
  expo: {
    name: 'TrioEvo',
    slug: 'trioevo',
    version: STORE_VERSION,
    orientation: 'portrait',
    icon: './assets/icon.png',
    scheme: 'trioevo',
    userInterfaceStyle: 'light',
    newArchEnabled: true,
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: {
      fallbackToCacheTimeout: 0,
      checkAutomatically: 'ON_LOAD',
      ...(EAS_PROJECT_ID ? { url: `https://u.expo.dev/${EAS_PROJECT_ID}` } : {}),
    },
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#103260',
    },
    ios: {
      supportsTablet: true,
      requireFullScreen: true,
      bundleIdentifier: 'com.trioevo.app',
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        CFBundleAllowMixedLocalizations: false,
      },
      privacyManifests: {
        NSPrivacyTracking: false,
        NSPrivacyTrackingDomains: [],
        NSPrivacyCollectedDataTypes: [
          {
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeProductInteraction',
            NSPrivacyCollectedDataTypeLinked: false,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAnalytics',
            ],
          },
          {
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeUserID',
            NSPrivacyCollectedDataTypeLinked: false,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              'NSPrivacyCollectedDataTypePurposeAnalytics',
            ],
          },
          {
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeDeviceID',
            NSPrivacyCollectedDataTypeLinked: false,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              'NSPrivacyCollectedDataTypePurposeAnalytics',
            ],
          },
          {
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeCrashData',
            NSPrivacyCollectedDataTypeLinked: false,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
          {
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeGameplayContent',
            NSPrivacyCollectedDataTypeLinked: false,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
          {
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeOtherUserContent',
            NSPrivacyCollectedDataTypeLinked: false,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
        ],
        NSPrivacyAccessedAPITypes: [
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
            NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
          },
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
            NSPrivacyAccessedAPITypeReasons: ['C617.1'],
          },
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
            NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
          },
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
            NSPrivacyAccessedAPITypeReasons: ['E174.1'],
          },
        ],
      },
    },
    android: {
      package: 'com.trioevo.app',
      edgeToEdgeEnabled: true,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        monochromeImage: './assets/adaptive-icon-monochrome.png',
        backgroundColor: '#103260',
      },
      blockedPermissions: [
        'android.permission.RECORD_AUDIO',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.SYSTEM_ALERT_WINDOW',
        'com.google.android.gms.permission.AD_ID',
      ],
    },
    web: {
      bundler: 'metro',
      output: 'static',
      favicon: './assets/favicon.png',
      icon: './assets/icon.png',
      name: 'TrioEvo',
      shortName: 'TrioEvo',
      description: 'Spot 3-card trios, set off huge chain reactions, and climb Summit Peak in a fast pattern-matching roguelike.',
      backgroundColor: '#F3EAD8',
      themeColor: '#F3EAD8',
      display: 'standalone',
      orientation: 'portrait',
      startUrl: IS_WEB_SUBPATH ? `${WEB_BASE_URL.replace(/\/$/, '')}/` : '/',
      scope: IS_WEB_SUBPATH ? `${WEB_BASE_URL.replace(/\/$/, '')}/` : '/',
    },
    plugins: [
      ['expo-router', { asyncRoutes: { web: true } }],
      'expo-asset',
      [
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          imageWidth: 200,
          resizeMode: 'contain',
          backgroundColor: '#103260',
        },
      ],
      [
        'react-native-audio-api',
        {
          iosBackgroundMode: false,
          androidPermissions: [],
          androidForegroundService: false,
          enableFFmpeg: false,
        },
      ],
      withAndroidGameCategory,
    ],
    extra: {
      privacyPolicyUrl: PRIVACY_POLICY_URL,
      supportUrl: SUPPORT_URL,
      storeVersion: STORE_VERSION,
      buildVersion: pkg.version,
      ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
    },
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
      ...(IS_WEB_SUBPATH ? { baseUrl: WEB_BASE_URL } : {}),
    },
  },
};
