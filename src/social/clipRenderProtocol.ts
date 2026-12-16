/**
 * Shared Protocol & Dimension Solver for Server-Side 60 FPS Clip Rendering.
 * Pure TypeScript shared between Client, Worker proxy, and Container renderer.
 */
import type { FrozenWardrobeSnapshot, SocialBuildSnapshot, SocialReplayBundle, SocialRunStats } from './protocol';

export type ClipRenderFormat = 'vertical' | 'match';

export interface ClipRenderRequest {
  replayBundle: SocialReplayBundle; replayId?: string | null; displayName?: string;
  mode?: 'adventure' | 'summit'; stars?: number; won?: boolean;
  stats?: SocialRunStats; build?: SocialBuildSnapshot; wardrobe?: FrozenWardrobeSnapshot | null;
  format?: ClipRenderFormat; viewportWidth?: number; viewportHeight?: number; fps?: number; appBaseUrl?: string;
}

export interface ResolvedClipViewport {
  format: ClipRenderFormat; cssWidth: number; cssHeight: number;
  dpr: number; outputWidth: number; outputHeight: number; fps: number;
}

export const VERTICAL_CLIP_CSS_W = 450;
export const VERTICAL_CLIP_CSS_H = 800;
export const VERTICAL_CLIP_DPR = 1.6;
export const VERTICAL_CLIP_OUT_W = 720;
export const VERTICAL_CLIP_OUT_H = 1280;
export const DEFAULT_CLIP_FPS = 60;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const toEven = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

export function resolveClipViewport(input: {
  format?: ClipRenderFormat | null; viewportWidth?: number | null; viewportHeight?: number | null; fps?: number | null;
}): ResolvedClipViewport {
  const fps = Math.round(clamp(Number(input.fps) || DEFAULT_CLIP_FPS, 24, 60));
  const rawW = Number(input.viewportWidth);
  const rawH = Number(input.viewportHeight);
  if (input.format !== 'match' || !Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW < 200 || rawH < 200) {
    return {
      format: 'vertical', cssWidth: VERTICAL_CLIP_CSS_W, cssHeight: VERTICAL_CLIP_CSS_H,
      dpr: VERTICAL_CLIP_DPR, outputWidth: VERTICAL_CLIP_OUT_W, outputHeight: VERTICAL_CLIP_OUT_H, fps,
    };
  }
  const longestRaw = Math.max(Math.round(rawW), Math.round(rawH));
  const scale = longestRaw > 1280 ? 1280 / longestRaw : 1;
  const cssWidth = clamp(Math.round(Math.round(rawW) * scale), 320, 1280);
  const cssHeight = clamp(Math.round(Math.round(rawH) * scale), 320, 1280);
  const longestCss = Math.max(cssWidth, cssHeight);
  const dpr = longestCss <= 640 ? 2 : longestCss <= 900 ? 1.5 : 1;
  const [rawOutW, rawOutH] = [cssWidth * dpr, cssHeight * dpr];
  const outScale = Math.max(rawOutW, rawOutH) > 1280 ? 1280 / Math.max(rawOutW, rawOutH) : 1;
  return { format: 'match', cssWidth, cssHeight, dpr, outputWidth: toEven(rawOutW * outScale), outputHeight: toEven(rawOutH * outScale), fps };
}

export function buildClipCacheKey(
  replayId: string,
  vp: Pick<ResolvedClipViewport, 'format' | 'outputWidth' | 'outputHeight' | 'fps'>,
  contentHash?: string,
): string {
  const safeId = replayId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 24) || 'CLIP';
  const safeHash = contentHash?.trim()
    ? contentHash.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    : '';
  const keyPart = safeHash ? `${safeId}-${safeHash}` : safeId;
  return `clip-v2-${keyPart}-${vp.format}-${vp.outputWidth}x${vp.outputHeight}-${vp.fps}fps.mp4`;
}
