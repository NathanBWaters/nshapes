/**
 * Shared Protocol & Dimension Solver for Server-Side 60 FPS Clip Rendering
 * (Cloudflare Container + Local Mac Runner).
 *
 * Used identically by:
 *  - Client (`src/social/clipRenderClient.ts` & `ReplayTheaterModal.tsx`)
 *  - Full-bleed render route (`app/clip-render.tsx`)
 *  - Cloudflare Worker proxy (`workers/coop-room/src/index.ts`)
 *  - Dual Mac / Cloudflare 60 FPS renderer (`workers/clip-renderer/`)
 */
import type {
  FrozenWardrobeSnapshot,
  SocialBuildSnapshot,
  SocialReplayBundle,
  SocialRunStats,
} from './protocol';

/**
 * Output aspect/dimension mode:
 * - `'vertical'` (default): 9:16 TikTok / Instagram Reels / Shorts (`405×720` CSS @ 2× → `720×1280` HD)
 * - `'match'`: matches the user's actual gameplay screen viewport & orientation (e.g. wide desktop or tall phone)
 */
export type ClipRenderFormat = 'vertical' | 'match';

export interface ClipRenderRequest {
  replayBundle: SocialReplayBundle;
  replayId?: string | null;
  displayName?: string;
  mode?: 'adventure' | 'summit';
  stars?: number;
  won?: boolean;
  stats?: SocialRunStats;
  build?: SocialBuildSnapshot;
  wardrobe?: FrozenWardrobeSnapshot | null;
  /** Default `'vertical'` (9:16 TikTok / Instagram Reels). `'match'` preserves user's screen proportions. */
  format?: ClipRenderFormat;
  /** User's actual CSS viewport width (used when `format === 'match'`). */
  viewportWidth?: number;
  /** User's actual CSS viewport height (used when `format === 'match'`). */
  viewportHeight?: number;
  /** Target video frame rate (default `60`). */
  fps?: number;
  /** Optional explicit app origin override (only honored for trusted/local origins). */
  appBaseUrl?: string;
}

export interface ResolvedClipViewport {
  format: ClipRenderFormat;
  /** CSS viewport width passed to Playwright Chromium (`1.0×` unscaled real `AdventureRun`). */
  cssWidth: number;
  /** CSS viewport height passed to Playwright Chromium (`1.0×` unscaled real `AdventureRun`). */
  cssHeight: number;
  /** Browser `deviceScaleFactor` used for crisp Retina text & vector rendering. */
  dpr: number;
  /** Final even-pixel MP4 output width (H.264 yuv420p requires even dimensions). */
  outputWidth: number;
  /** Final even-pixel MP4 output height. */
  outputHeight: number;
  /** Target frame rate (clamped `24..60`, default `60`). */
  fps: number;
}

/** Default 9:16 TikTok / Instagram Reels CSS viewport (`450×800` exact 9:16 @ 1.6× = crisp `720×1280` with full room for 18-card World 5 boss boards). */
export const VERTICAL_CLIP_CSS_W = 450;
export const VERTICAL_CLIP_CSS_H = 800;
export const VERTICAL_CLIP_DPR = 1.6;
export const VERTICAL_CLIP_OUT_W = 720;
export const VERTICAL_CLIP_OUT_H = 1280;
export const DEFAULT_CLIP_FPS = 60;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const toEven = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/**
 * Compute deterministic CSS viewport, DPR, and H.264-compatible even output pixel
 * dimensions for either `'vertical'` (9:16 Reels/TikTok) or `'match'` (user screen).
 */
export function resolveClipViewport(input: {
  format?: ClipRenderFormat | null;
  viewportWidth?: number | null;
  viewportHeight?: number | null;
  fps?: number | null;
}): ResolvedClipViewport {
  const format: ClipRenderFormat = input.format === 'match' ? 'match' : 'vertical';
  const fps = Math.round(clamp(Number(input.fps) || DEFAULT_CLIP_FPS, 24, 60));

  if (format === 'vertical') {
    return {
      format: 'vertical',
      cssWidth: VERTICAL_CLIP_CSS_W,
      cssHeight: VERTICAL_CLIP_CSS_H,
      dpr: VERTICAL_CLIP_DPR,
      outputWidth: VERTICAL_CLIP_OUT_W,
      outputHeight: VERTICAL_CLIP_OUT_H,
      fps,
    };
  }

  const rawW = Number(input.viewportWidth);
  const rawH = Number(input.viewportHeight);
  if (!Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW < 200 || rawH < 200) {
    return {
      format: 'vertical',
      cssWidth: VERTICAL_CLIP_CSS_W,
      cssHeight: VERTICAL_CLIP_CSS_H,
      dpr: VERTICAL_CLIP_DPR,
      outputWidth: VERTICAL_CLIP_OUT_W,
      outputHeight: VERTICAL_CLIP_OUT_H,
      fps,
    };
  }

  // Clamp CSS viewport to sensible real-game bounds while preserving aspect ratio
  const maxCss = 1280;
  const minCss = 320;
  let cssW = Math.round(rawW);
  let cssH = Math.round(rawH);
  if (Math.max(cssW, cssH) > maxCss) {
    const scale = maxCss / Math.max(cssW, cssH);
    cssW = Math.round(cssW * scale);
    cssH = Math.round(cssH * scale);
  }
  cssW = clamp(cssW, minCss, maxCss);
  cssH = clamp(cssH, minCss, maxCss);

  // Pick Retina DPR (2× for phones/tablets, 1.5×/1× for wide desktop so max output side <= 1280px)
  const maxOut = 1280;
  const longestCss = Math.max(cssW, cssH);
  const dpr = longestCss <= 640 ? 2 : longestCss <= 900 ? 1.5 : 1;
  const rawOutW = cssW * dpr;
  const rawOutH = cssH * dpr;
  const outScale = Math.max(rawOutW, rawOutH) > maxOut ? maxOut / Math.max(rawOutW, rawOutH) : 1;

  return {
    format: 'match',
    cssWidth: cssW,
    cssHeight: cssH,
    dpr,
    outputWidth: toEven(rawOutW * outScale),
    outputHeight: toEven(rawOutH * outScale),
    fps,
  };
}

/** Deterministic cache key for Edge Cache / R2 clip deduplication. */
export function buildClipCacheKey(
  replayId: string,
  vp: Pick<ResolvedClipViewport, 'format' | 'outputWidth' | 'outputHeight' | 'fps'>,
): string {
  const safeId = replayId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase() || 'CLIP';
  return `clip-v2-${safeId}-${vp.format}-${vp.outputWidth}x${vp.outputHeight}-${vp.fps}fps.mp4`;
}
