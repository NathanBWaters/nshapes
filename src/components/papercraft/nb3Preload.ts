/**
 * Deduplicated pre-decode & cache warm-up registry for Nano Banana 3 papercraft
 * UI chrome and seamless craft paper textures.
 *
 * Pre-decodes lightweight, high-frequency UI plates (paper textures, 9-slice panels,
 * buttons, HUD frames, pedestals) in idle batches after first paint so Mobile Safari
 * / WebKit and native iOS paint buttons, tabs, and modals on Frame 1 with zero blank
 * pop-in and zero mid-interaction decode hitches. Heavy per-world terrain backdrops
 * stay lazy-loaded so cold-boot VRAM remains lean.
 */
import { Image, Platform, type ImageSourcePropType } from 'react-native';
import {
  PAPER_MULTIPLY_GRAIN_ASSETS,
  PAPER_TEXTURE_ASSETS,
  resolvePaperTextureUri,
} from '@/utils/paperTextures';
import { NB3_ASSETS } from './nb3Assets';
import { NB3_BATTLE_UI_ASSETS } from './nb3BattleUiAssets';
import { NB3_HUB_ASSETS } from './nb3HubAssets';
import { NB3_SUMMIT_ASSETS } from './nb3SummitAssets';

const PRELOADED_URIS = new Set<string>();
// Retain decoded HTMLImageElement references for critical UI chrome so Safari
// doesn't immediately purge frequently reused 9-slice border-images & paper tiles.
const DECODED_WEB_KEEPALIVE: unknown[] = [];
const MAX_KEEPALIVE = 72;
let criticalWarmupScheduled = false;

/**
 * Deduplicated eager preload + decode for a single papercraft / texture asset.
 * Safe no-op in SSR and Jest environments.
 */
export function preloadNb3Source(source: ImageSourcePropType | undefined): void {
  if (!source) return;
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return;

  const uri = resolvePaperTextureUri(source);
  if (!uri || PRELOADED_URIS.has(uri)) return;
  PRELOADED_URIS.add(uri);

  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof window.Image !== 'function') return;
    try {
      const img = new window.Image();
      img.decoding = 'async';
      img.src = uri;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
      if (DECODED_WEB_KEEPALIVE.length < MAX_KEEPALIVE) {
        DECODED_WEB_KEEPALIVE.push(img);
      }
    } catch {
      // Non-fatal in constrained WebViews
    }
    return;
  }

  if (typeof Image.prefetch === 'function') {
    try {
      void Promise.resolve(Image.prefetch(uri)).catch(() => {});
    } catch {
      // Ignore native prefetch errors
    }
  }
}

/** Deduplicated batch preload for multiple papercraft / texture sources. */
export function preloadNb3Sources(sources: readonly (ImageSourcePropType | undefined)[]): void {
  for (let i = 0; i < sources.length; i++) {
    preloadNb3Source(sources[i]);
  }
}

/**
 * Tier 1: Tiny seamless paper textures & grain overlays (~46.5 KB total across 9 WebPs).
 * Used on every screen via CSS `background-image`.
 */
const TEXTURE_WARMUP_BATCH: readonly ImageSourcePropType[] = [
  PAPER_TEXTURE_ASSETS.cream,
  PAPER_TEXTURE_ASSETS.kraft,
  PAPER_TEXTURE_ASSETS.walnut,
  PAPER_TEXTURE_ASSETS.navy,
  PAPER_TEXTURE_ASSETS.felt,
  PAPER_TEXTURE_ASSETS.corrugated,
  PAPER_TEXTURE_ASSETS.corrugatedVertical,
  ...(PAPER_MULTIPLY_GRAIN_ASSETS.cream ? [PAPER_MULTIPLY_GRAIN_ASSETS.cream] : []),
  ...(PAPER_MULTIPLY_GRAIN_ASSETS.kraft ? [PAPER_MULTIPLY_GRAIN_ASSETS.kraft] : []),
];

/**
 * Tier 2: Above-the-fold Home chrome & high-frequency 9-slice UI plates shared across
 * Home, Map, Briefing, Battle HUD, and Modals (lightweight ~350 KB total).
 */
const CHROME_WARMUP_BATCH: readonly ImageSourcePropType[] = [
  // Home hero chrome
  NB3_ASSETS.homeShadowboxFrame,
  NB3_ASSETS.homeTitleLogo,
  NB3_ASSETS.homeSubtitleRibbon,
  NB3_ASSETS.homeCardSummit,
  NB3_ASSETS.homeCardFreeplay,
  NB3_ASSETS.homePillRoguelike,
  NB3_ASSETS.homeTileTrophy,
  NB3_ASSETS.homeTileBook,
  NB3_ASSETS.homeTileJester,
  NB3_ASSETS.homeTileGear,
  NB3_ASSETS.homeIconSwords,
  NB3_ASSETS.homeIconSummit,
  NB3_ASSETS.homeIconTarget,
  // Map pedestals & frequent buttons
  NB3_ASSETS.mapPedestalCream,
  NB3_ASSETS.mapPedestalGold,
  NB3_ASSETS.mapPedestalLocked,
  NB3_ASSETS.mapPlayBtnGold,
  NB3_ASSETS.mapCoachNote,
  NB3_ASSETS.mapIconBack,
  NB3_ASSETS.mapIconStar,
  NB3_ASSETS.mapIconStarEmpty,
  // Battle HUD & Briefing shared 9-slice shells
  NB3_BATTLE_UI_ASSETS.briefingClipboardShell,
  NB3_BATTLE_UI_ASSETS.briefingSheetCream,
  NB3_BATTLE_UI_ASSETS.briefingHeaderSage,
  NB3_BATTLE_UI_ASSETS.briefingWeaponCard,
  NB3_BATTLE_UI_ASSETS.briefingWeaponCardSelected,
  NB3_BATTLE_UI_ASSETS.briefingGoalCard,
  NB3_BATTLE_UI_ASSETS.briefingFightPlaque,
  NB3_BATTLE_UI_ASSETS.briefingFightStapled,
  NB3_BATTLE_UI_ASSETS.briefingCloseBtn,
  NB3_BATTLE_UI_ASSETS.battlePauseBtn,
  NB3_BATTLE_UI_ASSETS.battleHpFrame,
  NB3_BATTLE_UI_ASSETS.battleHudPill,
  // Shared Hub cards, tabs, pills & modal headers (StyleStore, Leaderboard, Camp, Summit)
  NB3_HUB_ASSETS.cardCream,
  NB3_HUB_ASSETS.cardEquipped,
  NB3_HUB_ASSETS.cardLocked,
  NB3_HUB_ASSETS.pillGold,
  NB3_HUB_ASSETS.pillTeal,
  NB3_HUB_ASSETS.tabGold,
  NB3_HUB_ASSETS.tabDark,
  NB3_HUB_ASSETS.wardrobeHeaderGold,
  NB3_HUB_ASSETS.wardrobeSwatchTray,
  NB3_HUB_ASSETS.wardrobeShadowboxFrame,
  NB3_HUB_ASSETS.lbHeaderGold,
  NB3_HUB_ASSETS.lbFooterRiveted,
  NB3_HUB_ASSETS.lbCodeTape,
  NB3_HUB_ASSETS.workbenchHeader,
  NB3_SUMMIT_ASSETS.hubCtaGold,
  NB3_SUMMIT_ASSETS.ascCard,
  NB3_SUMMIT_ASSETS.briefingFrame,
];

/** Immediately warms all Tier 1 textures and Tier 2 shared UI chrome. */
export function preloadCriticalPapercraftAssets(): void {
  preloadNb3Sources(TEXTURE_WARMUP_BATCH);
  preloadNb3Sources(CHROME_WARMUP_BATCH);
}

/**
 * Schedules a one-time post-load idle warm-up on Web:
 *  - Tier 1 (`46.5 KB` seamless paper textures visible on Frame 1) warms immediately.
 *  - Tier 2 (off-screen Map / Briefing / Battle / Hub / Summit 9-slice chrome) waits
 *    until `>= 2,600ms` AFTER `window` `'load'` and trickles in tiny 8-image slices so
 *    cold-boot Home's visible images and `enemy-thumbs-pose0.webp` NEVER get starved on 4G!
 */
export function scheduleCriticalPapercraftWarmup(): void {
  if (criticalWarmupScheduled) return;
  if (Platform.OS !== 'web') return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return;
  criticalWarmupScheduled = true;

  // Paper textures are tiny (46.5 KB total) and visible on Frame 1 — warm immediately.
  preloadNb3Sources(TEXTURE_WARMUP_BATCH);

  const ric = (
    window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;

  const SLICE_SIZE = 8;
  const startTrickle = () => {
    let offset = 0;
    const step = () => {
      if (offset >= CHROME_WARMUP_BATCH.length) return;
      const chunk = CHROME_WARMUP_BATCH.slice(offset, offset + SLICE_SIZE);
      offset += SLICE_SIZE;
      preloadNb3Sources(chunk);
      if (offset < CHROME_WARMUP_BATCH.length) {
        window.setTimeout(() => {
          if (typeof ric === 'function') {
            ric(step, { timeout: 1200 });
          } else {
            step();
          }
        }, 320);
      }
    };

    window.setTimeout(() => {
      if (typeof ric === 'function') {
        ric(step, { timeout: 1500 });
      } else {
        step();
      }
    }, 2600);
  };

  if (document.readyState === 'complete') {
    startTrickle();
  } else {
    window.addEventListener('load', startTrickle, { once: true });
  }
}
