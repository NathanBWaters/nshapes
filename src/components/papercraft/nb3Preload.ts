import { Image, Platform, type ImageSourcePropType } from 'react-native';
import { PAPER_MULTIPLY_GRAIN_ASSETS, PAPER_TEXTURE_ASSETS, resolvePaperTextureUri } from '@/utils/paperTextures';
import { NB3_ASSETS } from './nb3Assets';
import { NB3_BATTLE_UI_ASSETS } from './nb3BattleUiAssets';
import { NB3_HUB_ASSETS } from './nb3HubAssets';
import { NB3_SUMMIT_ASSETS } from './nb3SummitAssets';

const PRELOADED_URIS = new Set<string>();
/** Bounded LRU keepalive for decoded Web images so hot textures stay crisp without pinning 72+ bitmaps forever. */
export const MAX_NB3_WEB_KEEPALIVE = 24;
const DECODED_WEB_KEEPALIVE = new Map<string, unknown>();
let criticalWarmupScheduled = false;

function touchKeepalive(uri: string, img: unknown): void {
  if (DECODED_WEB_KEEPALIVE.has(uri)) {
    DECODED_WEB_KEEPALIVE.delete(uri);
  } else if (DECODED_WEB_KEEPALIVE.size >= MAX_NB3_WEB_KEEPALIVE) {
    const oldestKey = DECODED_WEB_KEEPALIVE.keys().next().value;
    if (oldestKey !== undefined) DECODED_WEB_KEEPALIVE.delete(oldestKey);
  }
  DECODED_WEB_KEEPALIVE.set(uri, img);
}

export function getNb3WebKeepaliveCount(): number {
  return DECODED_WEB_KEEPALIVE.size;
}

export function clearNb3PreloadCacheForTest(): void {
  PRELOADED_URIS.clear();
  DECODED_WEB_KEEPALIVE.clear();
  criticalWarmupScheduled = false;
}

export function preloadNb3Source(source: ImageSourcePropType | undefined): void {
  if (!source) return;
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID && !(globalThis as { __ALLOW_NB3_PRELOAD_IN_TEST__?: boolean }).__ALLOW_NB3_PRELOAD_IN_TEST__) {
    return;
  }
  const uri = resolvePaperTextureUri(source);
  if (!uri) return;
  if (PRELOADED_URIS.has(uri)) {
    const existing = DECODED_WEB_KEEPALIVE.get(uri);
    if (existing !== undefined) touchKeepalive(uri, existing);
    return;
  }
  PRELOADED_URIS.add(uri);

  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof window.Image !== 'function') return;
    try {
      const img = new window.Image();
      img.decoding = 'async';
      img.src = uri;
      if (typeof img.decode === 'function') img.decode().catch(() => {});
      touchKeepalive(uri, img);
    } catch { /* non-fatal */ }
    return;
  }

  if (typeof Image.prefetch === 'function') {
    try { void Promise.resolve(Image.prefetch(uri)).catch(() => {}); } catch { /* ignore */ }
  }
}

export function preloadNb3Sources(sources: readonly (ImageSourcePropType | undefined)[]): void {
  for (let i = 0; i < sources.length; i++) preloadNb3Source(sources[i]);
}

const TEXTURE_WARMUP_BATCH: readonly (ImageSourcePropType | undefined)[] = [
  PAPER_TEXTURE_ASSETS.cream, PAPER_TEXTURE_ASSETS.kraft, PAPER_TEXTURE_ASSETS.walnut,
  PAPER_TEXTURE_ASSETS.navy, PAPER_TEXTURE_ASSETS.felt, PAPER_TEXTURE_ASSETS.corrugated,
  PAPER_TEXTURE_ASSETS.corrugatedVertical,
  PAPER_MULTIPLY_GRAIN_ASSETS.cream, PAPER_MULTIPLY_GRAIN_ASSETS.kraft,
];

const CHROME_WARMUP_BATCH: readonly ImageSourcePropType[] = [
  NB3_ASSETS.homeShadowboxFrame, NB3_ASSETS.homeTitleLogo, NB3_ASSETS.homeSubtitleRibbon,
  NB3_ASSETS.homeCardSummit, NB3_ASSETS.homeCardFreeplay, NB3_ASSETS.homePillRoguelike,
  NB3_ASSETS.homeTileTrophy, NB3_ASSETS.homeTileBook, NB3_ASSETS.homeTileJester, NB3_ASSETS.homeTileGear,
  NB3_ASSETS.homeIconSwords, NB3_ASSETS.homeIconSummit, NB3_ASSETS.homeIconTarget,
  NB3_ASSETS.mapPedestalCream, NB3_ASSETS.mapPedestalGold, NB3_ASSETS.mapPedestalLocked,
  NB3_ASSETS.mapPlayBtnGold, NB3_ASSETS.mapCoachNote, NB3_ASSETS.mapIconBack,
  NB3_ASSETS.mapIconStar, NB3_ASSETS.mapIconStarEmpty,
  NB3_BATTLE_UI_ASSETS.briefingClipboardShell, NB3_BATTLE_UI_ASSETS.briefingSheetCream,
  NB3_BATTLE_UI_ASSETS.briefingHeaderSage, NB3_BATTLE_UI_ASSETS.briefingWeaponCard,
  NB3_BATTLE_UI_ASSETS.briefingWeaponCardSelected, NB3_BATTLE_UI_ASSETS.briefingGoalCard,
  NB3_BATTLE_UI_ASSETS.briefingFightPlaque, NB3_BATTLE_UI_ASSETS.briefingFightStapled,
  NB3_BATTLE_UI_ASSETS.briefingCloseBtn, NB3_BATTLE_UI_ASSETS.battlePauseBtn,
  NB3_BATTLE_UI_ASSETS.battleHpFrame, NB3_BATTLE_UI_ASSETS.battleHudPill,
  NB3_HUB_ASSETS.cardCream, NB3_HUB_ASSETS.cardEquipped, NB3_HUB_ASSETS.cardLocked,
  NB3_HUB_ASSETS.pillGold, NB3_HUB_ASSETS.pillTeal, NB3_HUB_ASSETS.tabGold, NB3_HUB_ASSETS.tabDark,
  NB3_HUB_ASSETS.wardrobeHeaderGold, NB3_HUB_ASSETS.wardrobeSwatchTray, NB3_HUB_ASSETS.wardrobeShadowboxFrame,
  NB3_HUB_ASSETS.lbHeaderGold, NB3_HUB_ASSETS.lbFooterRiveted, NB3_HUB_ASSETS.lbCodeTape,
  NB3_HUB_ASSETS.workbenchHeader,
  NB3_SUMMIT_ASSETS.hubCtaGold, NB3_SUMMIT_ASSETS.ascCard, NB3_SUMMIT_ASSETS.briefingFrame,
];

export function preloadCriticalPapercraftAssets(): void {
  preloadNb3Sources(TEXTURE_WARMUP_BATCH);
  preloadNb3Sources(CHROME_WARMUP_BATCH);
}

export function scheduleCriticalPapercraftWarmup(): void {
  if (criticalWarmupScheduled || Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return;
  criticalWarmupScheduled = true;

  preloadNb3Sources(TEXTURE_WARMUP_BATCH);
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  const runIdle = (fn: () => void, delay: number, timeout: number) =>
    window.setTimeout(() => (typeof ric === 'function' ? ric(fn, { timeout }) : fn()), delay);

  const startTrickle = () => {
    let offset = 0;
    const step = () => {
      if (offset >= CHROME_WARMUP_BATCH.length) return;
      preloadNb3Sources(CHROME_WARMUP_BATCH.slice(offset, offset + 8));
      offset += 8;
      if (offset < CHROME_WARMUP_BATCH.length) runIdle(step, 320, 1200);
    };
    runIdle(step, 2600, 1500);
  };

  if (document.readyState === 'complete') startTrickle();
  else window.addEventListener('load', startTrickle, { once: true });
}
