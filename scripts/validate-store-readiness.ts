/**
 * Automated App Store & Google Play Store readiness guardrail (`scripts/validate-store-readiness.ts`).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors: string[] = [];
const fail = (msg: string) => errors.push(msg);
const check = (cond: unknown, msg: string) => { if (!cond) fail(msg); };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertPng(relPath: string, expectedW: number, expectedH: number, requireOpaque = false) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return fail(`Missing required PNG asset: ${relPath}`);
  const buf = fs.readFileSync(full);
  if (buf.length < 26 || !buf.subarray(0, 8).equals(PNG_SIG)) return fail(`Invalid PNG header: ${relPath}`);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), colorType = buf.readUInt8(25);
  check(w === expectedW && h === expectedH, `${relPath} must be ${expectedW}x${expectedH}, found ${w}x${h}`);
  if (requireOpaque) check(colorType === 2 || colorType === 0, `${relPath} must be opaque (no alpha channel — Apple ITMS-90717), found PNG colorType=${colorType}`);
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

// 1. App icons, splash, store graphics & screenshots
const REQUIRED_PNGS: [string, number, number, boolean][] = [
  ['assets/icon.png', 1024, 1024, true],
  ['assets/adaptive-icon.png', 1024, 1024, false],
  ['assets/adaptive-icon-monochrome.png', 1024, 1024, false],
  ['assets/splash-icon.png', 1024, 1024, false],
  ['store-assets/google-play/app-icon-512.png', 512, 512, true],
  ['store-assets/google-play/feature-graphic.png', 1024, 500, true],
];
for (const [p, w, h, opaque] of REQUIRED_PNGS) assertPng(p, w, h, opaque);

const SCREENSHOT_SPECS: [string, number, number, number, boolean][] = [
  ['store-assets/screenshots/ios-iphone-6.9', 1320, 2868, 4, true],
  ['store-assets/screenshots/ios-iphone-6.5', 1284, 2778, 4, false],
  ['store-assets/screenshots/ios-ipad-13', 2064, 2752, 4, true],
  ['store-assets/screenshots/android-phone', 1080, 1920, 4, true],
  ['store-assets/screenshots/android-tablet-7', 1200, 1920, 4, false],
  ['store-assets/screenshots/android-tablet-10', 1600, 2560, 4, true],
];
for (const [dir, w, h, minCount, required] of SCREENSHOT_SPECS) {
  const fullDir = path.join(ROOT, dir);
  if (!fs.existsSync(fullDir)) { if (required) fail(`Missing required store screenshot directory: ${dir}`); continue; }
  const pngs = fs.readdirSync(fullDir).filter(f => f.toLowerCase().endsWith('.png')).sort();
  check(pngs.length >= minCount, `${dir} must contain at least ${minCount} PNG screenshots, found ${pngs.length}`);
  for (const f of pngs) assertPng(path.join(dir, f), w, h, true);
}

// 2. Expo app.config.js (evaluated without EXPO_BASE_URL for native store config)
const prevBase = process.env.EXPO_BASE_URL;
delete process.env.EXPO_BASE_URL;
const rawConfig = require(path.join(ROOT, 'app.config.js'));
if (prevBase !== undefined) process.env.EXPO_BASE_URL = prevBase;

const expo = (rawConfig.default ?? rawConfig).expo;
if (!expo) {
  fail('app.config.js must export { expo: ... }');
} else {
  check(expo.userInterfaceStyle === 'light', `app.config.js userInterfaceStyle must be "light", got ${JSON.stringify(expo.userInterfaceStyle)}`);
  check(!expo.experiments?.baseUrl, `app.config.js experiments.baseUrl must NOT be set for native builds when EXPO_BASE_URL is unset (got ${expo.experiments?.baseUrl})`);
  check(expo.runtimeVersion?.policy === 'appVersion', 'app.config.js must configure runtimeVersion: { policy: "appVersion" } for EAS Update');
  check(expo.ios?.bundleIdentifier === 'com.trioevo.app', `ios.bundleIdentifier mismatch: ${expo.ios?.bundleIdentifier}`);
  check(!expo.ios?.supportsTablet || expo.ios?.requireFullScreen === true, 'ios.requireFullScreen must be true when supportsTablet is true and orientation is portrait (prevents Apple ITMS-90474)');
  check(expo.ios?.infoPlist?.ITSAppUsesNonExemptEncryption === false, 'ios.infoPlist.ITSAppUsesNonExemptEncryption must be false');

  const pm = expo.ios?.privacyManifests;
  check(pm && pm.NSPrivacyTracking === false, 'ios.privacyManifests.NSPrivacyTracking must be false');
  check(Array.isArray(pm?.NSPrivacyAccessedAPITypes) && pm.NSPrivacyAccessedAPITypes.length >= 3, 'ios.privacyManifests.NSPrivacyAccessedAPITypes must declare required API reasons (UserDefaults, FileTimestamp, SystemBootTime)');
  if (!Array.isArray(pm?.NSPrivacyCollectedDataTypes)) {
    fail('ios.privacyManifests.NSPrivacyCollectedDataTypes must be an array');
  } else {
    for (const dt of [
      'NSPrivacyCollectedDataTypeProductInteraction',
      'NSPrivacyCollectedDataTypeUserID',
      'NSPrivacyCollectedDataTypeDeviceID',
      'NSPrivacyCollectedDataTypeCrashData',
      'NSPrivacyCollectedDataTypeGameplayContent',
      'NSPrivacyCollectedDataTypeOtherUserContent',
    ]) {
      const entry = pm.NSPrivacyCollectedDataTypes.find((d: Record<string, unknown>) => d?.NSPrivacyCollectedDataType === dt);
      if (!entry) { fail(`ios.privacyManifests.NSPrivacyCollectedDataTypes missing ${dt}`); continue; }
      check(entry.NSPrivacyCollectedDataTypeLinked === false, `${dt} must set NSPrivacyCollectedDataTypeLinked: false`);
      check(entry.NSPrivacyCollectedDataTypeTracking === false, `${dt} must set NSPrivacyCollectedDataTypeTracking: false`);
      check(Array.isArray(entry.NSPrivacyCollectedDataTypePurposes) && entry.NSPrivacyCollectedDataTypePurposes.length > 0, `${dt} must declare at least one NSPrivacyCollectedDataTypePurposes entry`);
    }
  }

  check(expo.android?.package === 'com.trioevo.app', `android.package mismatch: ${expo.android?.package}`);
  check(expo.android?.edgeToEdgeEnabled === true, 'android.edgeToEdgeEnabled must be true for Android 15+ Google Play compliance');
  check(expo.android?.adaptiveIcon?.monochromeImage, 'android.adaptiveIcon.monochromeImage must be configured');
  const blockedPerms: string[] = Array.isArray(expo.android?.blockedPermissions) ? expo.android.blockedPermissions : [];
  for (const perm of ['android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW', 'com.google.android.gms.permission.AD_ID']) {
    check(blockedPerms.includes(perm), `android.blockedPermissions must include ${perm}`);
  }
  check((expo.plugins ?? []).some((p: unknown) => typeof p === 'function' && p.name === 'withAndroidGameCategory'), 'app.config.js plugins must include withAndroidGameCategory to set android:appCategory="game" for Android 16 (API 36) large-screen compliance');

  const audioPlugin = (expo.plugins ?? []).find((p: unknown) => Array.isArray(p) && p[0] === 'react-native-audio-api');
  if (!audioPlugin) {
    fail('app.config.js plugins must configure ["react-native-audio-api", { iosBackgroundMode: false, androidPermissions: [], androidForegroundService: false, enableFFmpeg: false }]');
  } else {
    const o = audioPlugin[1] ?? {};
    check(o.iosBackgroundMode === false, 'react-native-audio-api plugin must set iosBackgroundMode: false (Apple rejects unused UIBackgroundModes audio)');
    check(o.androidForegroundService === false, 'react-native-audio-api plugin must set androidForegroundService: false');
    check(Array.isArray(o.androidPermissions) && o.androidPermissions.length === 0, 'react-native-audio-api plugin must set androidPermissions: []');
    check(o.enableFFmpeg === false, 'react-native-audio-api plugin must set enableFFmpeg: false (prevents unused FFmpeg native .so libs)');
  }
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  check(pkgJson['react-native-audio-api']?.enableFFmpeg === false, 'package.json must set "react-native-audio-api": { "enableFFmpeg": false }');
}

// 3. eas.json
const easPath = path.join(ROOT, 'eas.json');
if (!fs.existsSync(easPath)) {
  fail('Missing eas.json');
} else {
  try {
    const eas = JSON.parse(fs.readFileSync(easPath, 'utf8'));
    check(eas.cli?.appVersionSource === 'remote', 'eas.json cli.appVersionSource should be "remote"');
    for (const p of ['development', 'preview', 'production']) check(eas.build?.[p], `eas.json missing build.${p} profile`);
    check(eas.build?.production?.autoIncrement === true, 'eas.json build.production.autoIncrement must be true');
    check(eas.build?.production?.channel === 'production', 'eas.json build.production.channel must be "production"');
    check(eas.build?.production?.environment === 'production', 'eas.json build.production.environment must be "production"');
    check(eas.build?.production?.env?.NODE_ENV === 'production', 'eas.json build.production.env.NODE_ENV must be "production" (strips /dev/* routes)');
    check(eas.build?.preview?.env?.NODE_ENV === 'production', 'eas.json build.preview.env.NODE_ENV must be "production" (strips /dev/* routes)');
    check(Boolean(eas.build?.production?.ios?.image), 'eas.json build.production.ios.image must pin an Xcode 26 / SDK 54 build image (e.g. "sdk-54")');
    check(eas.build?.production?.android?.buildType === 'app-bundle', 'eas.json build.production.android.buildType must be "app-bundle" (.aab)');
    check(eas.submit?.production, 'eas.json missing submit.production');
  } catch (err) {
    fail(`eas.json is not valid JSON: ${String(err)}`);
  }
}

// 3b. .easignore secret & bloat guardrail (EAS replaces .gitignore with .easignore!)
const easIgnorePath = path.join(ROOT, '.easignore');
if (!fs.existsSync(easIgnorePath)) {
  fail('Missing .easignore');
} else {
  const easIgnore = fs.readFileSync(easIgnorePath, 'utf8');
  for (const requiredPattern of ['.env*', 'node_modules/', 'workers/', 'google-service-account.json', '*.p8', '*.p12']) {
    check(easIgnore.includes(requiredPattern), `.easignore must exclude ${requiredPattern} (EAS replaces .gitignore with .easignore)`);
  }
}

// 4-7. Legal/docs files, .ogg check, monospace font check, and /dev/* stripping
for (const reqFile of ['public/about/index.html', 'public/privacy.html', 'public/support.html', 'docs/store/app-store-connect.md', 'docs/store/google-play-console.md', 'docs/store/RELEASE_GUIDE.md', '.github/workflows/mobile-release.yml']) {
  const full = path.join(ROOT, reqFile);
  check(fs.existsSync(full) && fs.statSync(full).size >= 200, `Missing or incomplete required store file: ${reqFile}`);
}
for (const copyFile of ['public/privacy.html', 'public/support.html', 'docs/store/app-store-connect.md', 'docs/store/google-play-console.md']) {
  const text = fs.readFileSync(path.join(ROOT, copyFile), 'utf8');
  check(!/Berry Pink|orange, blue, and pink/i.test(text), `${copyFile} must use Orange, Blue, Purple (never "Pink" / "Berry Pink")`);
}
const oggFiles = walkFiles(path.join(ROOT, 'assets')).filter(f => f.endsWith('.ogg'));
check(!oggFiles.length, `Found iOS-incompatible .ogg files in assets/: ${oggFiles.map(f => path.relative(ROOT, f)).join(', ')}`);

for (const file of walkFiles(path.join(ROOT, 'src')).filter(f => /\.(ts|tsx)$/.test(f))) {
  if (!file.endsWith(path.join('utils', 'fonts.ts')) && /fontFamily:\s*['"]monospace['"]/.test(fs.readFileSync(file, 'utf8'))) {
    fail(`Hardcoded fontFamily: 'monospace' in ${path.relative(ROOT, file)} — use MONO_FONT from '@/utils/fonts'`);
  }
}
const devLayout = fs.readFileSync(path.join(ROOT, 'app/dev/_layout.tsx'), 'utf8');
check(devLayout.includes('__DEV__') && devLayout.includes('Redirect'), 'app/dev/_layout.tsx must guard !__DEV__ with <Redirect href="/" />');
const metroCfg = fs.readFileSync(path.join(ROOT, 'metro.config.js'), 'utf8');
check(metroCfg.includes('blockList') && metroCfg.includes('dev'), 'metro.config.js must blockList app/dev/* in production builds');

if (errors.length) {
  console.error('✖ Store readiness validation failed:\n' + errors.map(e => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log('✓ Store readiness validation passed (App Store & Google Play checks OK)');
