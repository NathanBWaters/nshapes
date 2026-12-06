/**
 * Real On-Device React-DOM + Live-Canvas Highlight Video Recorder (`videoCapture.ts`).
 *
 * Captures the ACTUAL live rendered React DOM subtree (`HighlightReelStage` —
 * built 100% from the real `BattleReplayStage`, `StageBackdrop`, `Card`,
 * `FxStage`, `DopamineMaxLayer` live `<canvas>`, `FighterAvatar`,
 * `EnemyAvatar`, `GearBelt`, `MultiplierIgnition`, `BattleResultsHeroBand`,
 * `BattleResultsScoreStrip`, and animated `BattleDamageStory` components)
 * straight to a 9:16 vertical `720×1280` `video/mp4` or `video/webm` clip
 * paired with real mastered Web Audio from `chip.tapAudioStream()`.
 *
 * Key guarantees:
 *  - Zero duplicated Canvas2D game rendering: any visual improvement made to
 *    live React gameplay, character rigs, hats, cards, VFX, or graphs
 *    automatically appears verbatim in every exported highlight video.
 *  - Live `<canvas>` compositing: every mounted `<canvas>` descendant (such as
 *    `DopamineCanvas.web.tsx`) is blitted via GPU `ctx.drawImage(srcCanvas, ...)`
 *    in unscaled stage coordinates so 100% of Dopamine Max particles, beams,
 *    and tethers appear in captured frames and exported videos.
 *  - Unscaled layout geometry: reads `offsetWidth`/`offsetHeight` so phone
 *    preview CSS transforms (`scale < 1`) never clip the recorded stage.
 *  - Per-clip asset caching: avoids per-frame DOM `querySelectorAll` asset
 *    re-warming on steady-state frames.
 *  - Honest browser probing: runs a cached 16×16 `<foreignObject>` taint &
 *    paint self-test so Safari/WebKit browsers that taint `<foreignObject>`
 *    cleanly degrade to Interactive Highlight Reel + Share Link + PNG card.
 */
import { Platform } from 'react-native';
import { chip } from '@/audio/chip';

export interface HighlightVideoResult {
  ok: boolean;
  supported: boolean;
  mimeType?: string;
  channel?: 'web_share_file' | 'download' | 'unsupported' | 'cancelled' | 'failed';
  framesCaptured?: number;
  blob?: Blob;
  message: string;
}

export interface VideoCaptureCapability {
  canRecordVideo: boolean;
  canCaptureDomPng: boolean;
  mimeType: string | null;
  reason?: string;
}

export interface LiveElementRecordingOptions {
  /** Live DOM element of the 9:16 React `HighlightReelStage` to capture. */
  element: HTMLElement;
  /** Output video filename base (without extension). */
  fileBaseName?: string;
  /** Output video width in pixels (default 720 for 9:16 HD). */
  width?: number;
  /** Output video height in pixels (default 1280 for 9:16 HD). */
  height?: number;
  /** Target capture frame rate (default 24). */
  fps?: number;
  /** Skip native share/download trigger (useful in automated tests / preview export). */
  skipDelivery?: boolean;
  /** Callback invoked on every captured frame. */
  onFrame?: (framesCaptured: number) => void;
}

export interface LiveElementRecordingHandle {
  stopAndExport: () => Promise<HighlightVideoResult>;
  cancel: () => void;
  getFrameCount: () => number;
  /** Re-warm raster asset cache after an act/clip transition mounts new images. */
  refreshAssets: () => void;
}

const PREFERRED_MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

let cachedForeignObjectClean: boolean | null = null;
let inFlightForeignObjectProbe: Promise<boolean> | null = null;

/** Reset cached browser capability probe (deterministic unit tests only). */
export function resetVideoCaptureCapabilityCacheForTest(): void {
  cachedForeignObjectClean = null;
  inFlightForeignObjectProbe = null;
}

export function detectSupportedVideoMimeType(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const MR = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  if (!MR || typeof MR.isTypeSupported !== 'function') return null;
  for (const mime of PREFERRED_MIME_TYPES) {
    try {
      if (MR.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported probe
    }
  }
  return null;
}

/**
 * Synchronous capability check for UI controls. Once `probeForeignObjectClean()`
 * has completed in this session, also reflects whether SVG `<foreignObject>`
 * rasterizes without tainting `<canvas>`.
 */
export function isOnDeviceVideoCaptureSupported(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  if (typeof XMLSerializer === 'undefined') return false;
  if (cachedForeignObjectClean === false) return false;
  if (!detectSupportedVideoMimeType()) return false;
  const probe = document.createElement('canvas') as HTMLCanvasElement & {
    captureStream?: (fps?: number) => MediaStream;
  };
  return typeof probe.captureStream === 'function';
}

/**
 * Cached 16×16 offscreen SVG `<foreignObject>` taint & render self-test.
 * Catches Safari/iOS WebKit canvas tainting (`SecurityError` on `getImageData`)
 * or blank `<foreignObject>` paints before advertising MP4/WebM export.
 */
export async function probeForeignObjectClean(): Promise<boolean> {
  if (cachedForeignObjectClean !== null) return cachedForeignObjectClean;
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof Image === 'undefined') {
    cachedForeignObjectClean = false;
    return false;
  }
  if (inFlightForeignObjectProbe) return inFlightForeignObjectProbe;

  inFlightForeignObjectProbe = new Promise<boolean>(resolve => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof ctx.getImageData !== 'function') {
        cachedForeignObjectClean = false;
        resolve(false);
        return;
      }

      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16">' +
        '<foreignObject x="0" y="0" width="16" height="16">' +
        '<div xmlns="http://www.w3.org/1999/xhtml" style="width:16px;height:16px;background:#16AA98;"></div>' +
        '</foreignObject></svg>';
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      const img = new Image();
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        cachedForeignObjectClean = ok;
        resolve(ok);
      };
      const timeout = setTimeout(() => finish(false), 1500);
      img.onload = () => {
        clearTimeout(timeout);
        try {
          ctx.clearRect(0, 0, 16, 16);
          ctx.drawImage(img, 0, 0, 16, 16);
          const pixel = ctx.getImageData(8, 8, 1, 1).data;
          // Non-transparent pixel confirms both untainted canvas readback and active foreignObject paint
          finish(pixel[3] > 0);
        } catch {
          finish(false);
        }
      };
      img.onerror = () => {
        clearTimeout(timeout);
        finish(false);
      };
      img.src = url;
    } catch {
      cachedForeignObjectClean = false;
      resolve(false);
    }
  }).finally(() => {
    inFlightForeignObjectProbe = null;
  });

  return inFlightForeignObjectProbe;
}

/**
 * Honest async capability check combining `MediaRecorder`, `canvas.captureStream`,
 * and `probeForeignObjectClean()` so unsupported browsers degrade gracefully.
 */
export async function getVideoCaptureCapability(): Promise<VideoCaptureCapability> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return {
      canRecordVideo: false,
      canCaptureDomPng: false,
      mimeType: null,
      reason: 'On-device DOM video capture is only available on supported Web browsers.',
    };
  }
  if (typeof XMLSerializer === 'undefined') {
    return {
      canRecordVideo: false,
      canCaptureDomPng: false,
      mimeType: null,
      reason: 'Browser does not support XMLSerializer for DOM capture.',
    };
  }

  const foreignObjectClean = await probeForeignObjectClean();
  if (!foreignObjectClean) {
    return {
      canRecordVideo: false,
      canCaptureDomPng: false,
      mimeType: null,
      reason: 'Browser security policy restricts SVG foreignObject canvas capture; share the interactive replay link instead.',
    };
  }

  const mimeType = detectSupportedVideoMimeType();
  const probe = document.createElement('canvas') as HTMLCanvasElement & {
    captureStream?: (fps?: number) => MediaStream;
  };
  const hasStream = typeof probe.captureStream === 'function';

  if (!mimeType || !hasStream) {
    return {
      canRecordVideo: false,
      canCaptureDomPng: true,
      mimeType,
      reason: !mimeType
        ? 'Browser does not support MediaRecorder video encoding; PNG snapshot & replay link are available.'
        : 'Browser does not support canvas.captureStream; PNG snapshot & replay link are available.',
    };
  }

  return {
    canRecordVideo: true,
    canCaptureDomPng: true,
    mimeType,
  };
}

const DEFAULT_W = 720;
const DEFAULT_H = 1280;
const DEFAULT_FPS = 24;

// Strip ASCII control chars invalid in XML 1.0 (keeping tab, LF, CR)
const INVALID_XML_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Extract all readable CSS rules from active document stylesheets once at
 * recording start (captures all `react-native-web` generated styles).
 */
export function collectDocumentStyleCss(): string {
  if (typeof document === 'undefined' || !document.styleSheets) return '';
  const chunks: string[] = [
    '*,*::before,*::after{box-sizing:border-box;}',
    'html,body{margin:0;padding:0;background:transparent;}',
  ];
  for (let i = 0; i < document.styleSheets.length; i++) {
    const sheet = document.styleSheets[i];
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (let j = 0; j < rules.length; j++) {
        const text = rules[j].cssText;
        if (!text) continue;
        // SVG-as-Image blocks external network fetches (@import / remote @font-face)
        if (/^\s*@import\b/i.test(text)) continue;
        if (/^\s*@font-face\b/i.test(text) && /url\(\s*['"]?https?:/i.test(text)) continue;
        chunks.push(text);
      }
    } catch {
      // Ignore cross-origin stylesheet SecurityError
    }
  }
  return chunks.join('\n').replace(/\]\]>/g, ']]&gt;');
}

const CSS_URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/g;

/** Resolve a same-origin raster asset URL into a cached inline data URL. */
async function resolveAssetToDataUrl(
  url: string,
  cache: Map<string, string>,
  liveImgMap?: Map<string, HTMLImageElement>,
): Promise<string | null> {
  if (!url || url.startsWith('data:') || url.startsWith('#')) return url || null;
  const cached = cache.get(url);
  if (cached !== undefined) return cached || null;

  // Fast path: draw an already-loaded live <img> synchronously via offscreen canvas
  const liveImg = liveImgMap?.get(url);
  if (liveImg && liveImg.complete && liveImg.naturalWidth > 0 && liveImg.naturalHeight > 0) {
    try {
      const c = document.createElement('canvas');
      c.width = liveImg.naturalWidth;
      c.height = liveImg.naturalHeight;
      const g = c.getContext('2d');
      if (g) {
        g.drawImage(liveImg, 0, 0);
        const dataUrl = c.toDataURL('image/png');
        cache.set(url, dataUrl);
        return dataUrl;
      }
    } catch {
      // Fall through to fetch
    }
  }

  // Fallback: same-origin fetch -> base64 data URL
  try {
    if (typeof fetch !== 'function' || typeof FileReader === 'undefined') {
      cache.set(url, '');
      return null;
    }
    const res = await fetch(url);
    if (!res.ok) {
      cache.set(url, '');
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    cache.set(url, dataUrl);
    return dataUrl || null;
  } catch {
    cache.set(url, '');
    return null;
  }
}

function resolveRelativeAssetKey(rawUrl: string): string | null {
  if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('#')) return null;
  if (typeof document === 'undefined' || !document.baseURI) return null;
  try {
    return new URL(rawUrl, document.baseURI).href;
  } catch {
    return null;
  }
}

/**
 * Pre-warm `assetCache` for every `<img>` and CSS `background-image: url(...)`
 * currently mounted inside `root` (including React Native Web `<Image>` sprites
 * like `EnemySpriteRig` `.webp` assets and `StageBackdrop` diorama PNGs).
 */
export async function warmDomAssetCache(
  root: HTMLElement,
  assetCache: Map<string, string>,
): Promise<void> {
  const urls = new Set<string>();
  const aliases = new Map<string, string[]>();
  const liveImgMap = new Map<string, HTMLImageElement>();

  const registerAlias = (canonicalUrl: string, rawAttr: string) => {
    if (!rawAttr || rawAttr === canonicalUrl || rawAttr.startsWith('data:')) return;
    const list = aliases.get(canonicalUrl) ?? [];
    if (!list.includes(rawAttr)) list.push(rawAttr);
    aliases.set(canonicalUrl, list);
  };

  const imgs = root.querySelectorAll('img');
  imgs.forEach(img => {
    const rawAttr = img.getAttribute('src') || '';
    const src = img.currentSrc || rawAttr;
    if (src && !src.startsWith('data:')) {
      urls.add(src);
      liveImgMap.set(src, img);
      registerAlias(src, rawAttr);
    }
  });

  const styledNodes = root.querySelectorAll<HTMLElement>('[style*="url("]');
  styledNodes.forEach(node => {
    const bg = node.style.backgroundImage;
    if (!bg) return;
    CSS_URL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CSS_URL_RE.exec(bg)) !== null) {
      const u = m[2]?.trim();
      if (u && !u.startsWith('data:') && !u.startsWith('#')) {
        urls.add(u);
      }
    }
  });

  if (urls.size === 0) return;
  await Promise.all(
    [...urls].map(async u => {
      const resolved = await resolveAssetToDataUrl(u, assetCache, liveImgMap);
      const rawAliases = aliases.get(u);
      if (rawAliases && rawAliases.length > 0) {
        const cachedValue = resolved ?? '';
        for (const alias of rawAliases) {
          assetCache.set(alias, cachedValue);
        }
      }
    }),
  );
}

/**
 * Replace external `<img>` and inline `background-image: url(...)` in a cloned
 * DOM tree using `assetCache`. Returns `true` if any uncached URL was seen so
 * callers can trigger a background `warmDomAssetCache` without per-frame scans.
 */
function applyCachedAssetsToClone(clone: HTMLElement, assetCache: Map<string, string>): boolean {
  let sawUncached = false;
  const lookupCached = (rawUrl: string): string | undefined => {
    const direct = assetCache.get(rawUrl);
    if (direct !== undefined) return direct || undefined;
    const abs = resolveRelativeAssetKey(rawUrl);
    if (abs) {
      const byAbs = assetCache.get(abs);
      if (byAbs !== undefined) return byAbs || undefined;
    }
    sawUncached = true;
    return undefined;
  };

  const imgs = clone.querySelectorAll('img');
  imgs.forEach(img => {
    const src = img.getAttribute('src') || '';
    if (!src || src.startsWith('data:')) return;
    const cached = lookupCached(src);
    if (cached) {
      img.setAttribute('src', cached);
    } else {
      img.removeAttribute('src');
    }
  });

  const styledNodes = clone.querySelectorAll<HTMLElement>('[style*="url("]');
  styledNodes.forEach(node => {
    const bg = node.style.backgroundImage;
    if (!bg) return;
    const replaced = bg.replace(CSS_URL_RE, (full, _quote, rawUrl: string) => {
      const u = rawUrl.trim();
      if (!u || u.startsWith('data:') || u.startsWith('#')) return full;
      const cached = lookupCached(u);
      return cached ? `url("${cached}")` : 'none';
    });
    node.style.backgroundImage = replaced;
  });

  return sawUncached;
}

/**
 * Measure the unscaled CSS layout box of `element` so ancestor preview scaling
 * (`transform: scale(<1)`) on small phone viewports NEVER clips the captured
 * 360×640 stage!
 */
export function measureUnscaledElementSize(element: HTMLElement): { width: number; height: number } {
  const offW = element.offsetWidth || element.clientWidth || 0;
  const offH = element.offsetHeight || element.clientHeight || 0;
  if (offW > 0 && offH > 0) {
    return { width: Math.round(offW), height: Math.round(offH) };
  }
  const rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null;
  return {
    width: Math.max(1, Math.round(rect?.width || 360)),
    height: Math.max(1, Math.round(rect?.height || 640)),
  };
}

/**
 * Build a self-contained SVG `<foreignObject>` markup document from a live
 * React DOM element (preserving all Reanimated inline `transform`/`opacity`
 * values, all `react-native-svg` characters/cards/VFX/charts, and all inlined
 * enemy sprite & backdrop images).
 */
export function serializeElementToSvgMarkup(
  element: HTMLElement,
  cachedCss: string,
  assetCache: Map<string, string>,
): { svgMarkup: string; width: number; height: number; hasUncachedAssets: boolean } {
  const { width: srcW, height: srcH } = measureUnscaledElementSize(element);

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.width = `${srcW}px`;
  clone.style.height = `${srcH}px`;
  clone.style.margin = '0';
  clone.style.transform = 'none';
  clone.style.position = 'relative';
  clone.style.left = '0';
  clone.style.top = '0';

  const hasUncachedAssets = applyCachedAssetsToClone(clone, assetCache);

  const serializer = new XMLSerializer();
  const xhtml = serializer.serializeToString(clone).replace(INVALID_XML_CHARS_RE, '');

  const svgMarkup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${srcW}" height="${srcH}" viewBox="0 0 ${srcW} ${srcH}">` +
    `<style><![CDATA[${cachedCss}]]></style>` +
    `<foreignObject x="0" y="0" width="${srcW}" height="${srcH}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${srcW}px;height:${srcH}px;margin:0;padding:0;overflow:hidden;">` +
    xhtml +
    `</div></foreignObject></svg>`;

  return { svgMarkup, width: srcW, height: srcH, hasUncachedAssets };
}

/**
 * Compute a descendant `<canvas>` rectangle in unscaled coordinates relative to `root`.
 * Dividing screen-space `getBoundingClientRect()` deltas by `(rootRect.width / srcW)`
 * cancels out any ancestor CSS `transform: scale(previewScale)` cleanly.
 */
function measureCanvasInUnscaledRoot(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  srcW: number,
  srcH: number,
): { x: number; y: number; w: number; h: number } | null {
  const rootRect = typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null;
  const cRect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;

  if (rootRect && cRect && rootRect.width > 0 && rootRect.height > 0 && cRect.width > 0 && cRect.height > 0) {
    const scaleX = rootRect.width / srcW;
    const scaleY = rootRect.height / srcH;
    return {
      x: (cRect.left - rootRect.left) / scaleX,
      y: (cRect.top - rootRect.top) / scaleY,
      w: cRect.width / scaleX,
      h: cRect.height / scaleY,
    };
  }

  // Fallback for environments where getBoundingClientRect returns zeros (e.g. jsdom)
  const w = canvas.offsetWidth || canvas.clientWidth || parseFloat(canvas.style.width || '0') || canvas.width;
  const h = canvas.offsetHeight || canvas.clientHeight || parseFloat(canvas.style.height || '0') || canvas.height;
  if (w <= 0 || h <= 0) return null;

  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = canvas;
  while (cur && cur !== root) {
    x += cur.offsetLeft || 0;
    y += cur.offsetTop || 0;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return { x, y, w, h };
}

/**
 * Composite every live mounted `<canvas>` descendant inside `element` (such as
 * `DopamineCanvas.web.tsx`'s 2D weapon board particle/tether/beam canvas)
 * directly onto `ctx` via GPU-accelerated `ctx.drawImage(srcCanvas, ...)`.
 *
 * Returns the number of live `<canvas>` layers composited.
 */
export function compositeLiveCanvases(
  element: HTMLElement,
  ctx: CanvasRenderingContext2D,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
): number {
  const canvases = element.querySelectorAll('canvas');
  if (canvases.length === 0) return 0;

  let drawn = 0;
  for (let i = 0; i < canvases.length; i++) {
    const srcCanvas = canvases[i];
    if (srcCanvas.width <= 0 || srcCanvas.height <= 0) continue;

    let alpha = 1;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        const cs = window.getComputedStyle(srcCanvas);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const parsedOpacity = Number.parseFloat(cs.opacity);
        if (Number.isFinite(parsedOpacity)) {
          if (parsedOpacity <= 0) continue;
          alpha = Math.max(0, Math.min(1, parsedOpacity));
        }
      } catch {
        // ignore style probe errors
      }
    }

    const box = measureCanvasInUnscaledRoot(element, srcCanvas, srcW, srcH);
    if (!box || box.w <= 0 || box.h <= 0) continue;

    const dx = (box.x / srcW) * targetW;
    const dy = (box.y / srcH) * targetH;
    const dw = (box.w / srcW) * targetW;
    const dh = (box.h / srcH) * targetH;

    try {
      ctx.save();
      if (alpha < 1) ctx.globalAlpha = alpha;
      ctx.drawImage(srcCanvas, dx, dy, dw, dh);
      ctx.restore();
      drawn += 1;
    } catch {
      try {
        ctx.restore();
      } catch {
        // ignore
      }
    }
  }
  return drawn;
}

export interface RasterizeElementOptions {
  /** Skip per-frame `warmDomAssetCache` scan (recording loop warms per-clip/on-demand instead). */
  skipAssetWarm?: boolean;
  /** Invoked if an uncached `<img>` or background URL was encountered during serialization. */
  onUncachedAssets?: () => void;
}

/**
 * Rasterize one live frame of a React DOM element — PLUS all mounted live
 * `<canvas>` layers (`DopamineCanvas.web.tsx`) — directly onto a 2D canvas.
 */
export async function rasterizeElementToCanvas(
  element: HTMLElement,
  ctx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number,
  cachedCss: string,
  assetCache: Map<string, string>,
  options?: RasterizeElementOptions,
): Promise<boolean> {
  if (!options?.skipAssetWarm) {
    await warmDomAssetCache(element, assetCache);
  }
  const { svgMarkup, width: srcW, height: srcH, hasUncachedAssets } = serializeElementToSvgMarkup(
    element,
    cachedCss,
    assetCache,
  );
  if (hasUncachedAssets) {
    options?.onUncachedAssets?.();
  }
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  return await new Promise<boolean>(resolve => {
    const img = new Image();
    img.decoding = 'sync';
    img.onload = () => {
      try {
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        // Composite live `<canvas>` layers (e.g. Dopamine Max particles/beams/tethers) in exact unscaled stage coords
        compositeLiveCanvases(element, ctx, srcW, srcH, targetW, targetH);
        resolve(true);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = svgUrl;
  });
}

/** Capture a single high-resolution PNG snapshot directly from a live React DOM element (+ live `<canvas>` layers). */
export async function captureElementPngBlob(
  element: HTMLElement,
  width?: number,
  height?: number,
): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof XMLSerializer === 'undefined') {
    return null;
  }
  const unscaled = measureUnscaledElementSize(element);
  const targetW = width ?? Math.max(unscaled.width * 2, DEFAULT_W);
  const targetH = height ?? Math.max(unscaled.height * 2, Math.round((targetW * unscaled.height) / Math.max(1, unscaled.width)));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const css = collectDocumentStyleCss();
  const assetCache = new Map<string, string>();
  const ok = await rasterizeElementToCanvas(element, ctx, targetW, targetH, css, assetCache);
  if (!ok) return null;
  return await new Promise<Blob | null>(resolve => {
    try {
      canvas.toBlob(b => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/** Share a recorded video Blob via native Web Share API (`files`) or direct download. */
export async function deliverVideoBlob(
  blob: Blob,
  mimeType: string,
  fileBaseName: string,
  framesCaptured: number,
): Promise<HighlightVideoResult> {
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const safeBase = fileBaseName.replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName = `${safeBase}.${ext}`;

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && typeof nav.share === 'function' && typeof File !== 'undefined' && typeof nav.canShare === 'function') {
    try {
      const file = new File([blob], fileName, { type: mimeType });
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          title: 'NShapes Highlight Reel',
          text: 'Check out my NShapes Highlight Reel!',
          files: [file],
        });
        return {
          ok: true,
          supported: true,
          mimeType,
          channel: 'web_share_file',
          framesCaptured,
          blob,
          message: 'Shared highlight video!',
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          supported: true,
          mimeType,
          channel: 'cancelled',
          framesCaptured,
          blob,
          message: 'Video share cancelled.',
        };
      }
      // Fall through to download
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return {
      ok: true,
      supported: true,
      mimeType,
      channel: 'download',
      framesCaptured,
      blob,
      message: `Saved ${fileName}!`,
    };
  } catch {
    return {
      ok: false,
      supported: true,
      mimeType,
      channel: 'failed',
      framesCaptured,
      blob,
      message: 'Could not save highlight video on this browser.',
    };
  }
}

/**
 * Begin recording a live React DOM element (`HighlightReelStage`) + live
 * `<canvas>` Dopamine Max VFX + live Web Audio (`chip.tapAudioStream()`) into
 * a 9:16 vertical `MediaRecorder` stream.
 *
 * Call `handle.stopAndExport()` once the real React reel choreography finishes
 * to finalize and share/download the clip, or `handle.cancel()` on unmount.
 */
export function startLiveElementVideoRecording(
  options: LiveElementRecordingOptions,
): LiveElementRecordingHandle | null {
  const mimeType = detectSupportedVideoMimeType();
  if (!mimeType || !isOnDeviceVideoCaptureSupported()) return null;

  const targetW = options.width ?? DEFAULT_W;
  const targetH = options.height ?? DEFAULT_H;
  const fps = Math.max(12, Math.min(30, options.fps ?? DEFAULT_FPS));
  const frameIntervalMs = Math.round(1000 / fps);

  const canvas = document.createElement('canvas') as HTMLCanvasElement & {
    captureStream: (rate?: number) => MediaStream;
  };
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Prime background with dark storybook onyx before first frame lands
  ctx.fillStyle = '#1C1917';
  ctx.fillRect(0, 0, targetW, targetH);

  const videoStream = canvas.captureStream(fps);
  const audioTap = chip.tapAudioStream();
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioTap) {
    tracks.push(...audioTap.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(tracks);

  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 4_000_000,
    });
  } catch {
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
    return null;
  }

  recorder.ondataavailable = ev => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let resolveStop!: (blob: Blob) => void;
  let stopSettled = false;
  const finishStop = () => {
    if (stopSettled) return;
    stopSettled = true;
    resolveStop(new Blob(chunks, { type: mimeType }));
  };

  const stopPromise = new Promise<Blob>(resolve => {
    resolveStop = resolve;
    recorder.onstop = finishStop;
    recorder.onerror = finishStop;
  });

  const cachedCss = collectDocumentStyleCss();
  const assetCache = new Map<string, string>();
  let active = true;
  let finalized = false;
  let framesCaptured = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlightFrame: Promise<boolean> | null = null;
  let warmingAssets = false;
  let assetsPrimed = false;

  const triggerAssetWarm = () => {
    if (warmingAssets || !active) return;
    warmingAssets = true;
    void warmDomAssetCache(options.element, assetCache).finally(() => {
      warmingAssets = false;
      assetsPrimed = true;
    });
  };

  // Warm initial raster assets ONCE on start rather than scanning every frame
  const initialWarm = warmDomAssetCache(options.element, assetCache).finally(() => {
    assetsPrimed = true;
  });

  const scheduleNext = () => {
    if (!active) return;
    const t0 = performance.now();
    inFlightFrame = rasterizeElementToCanvas(
      options.element,
      ctx,
      targetW,
      targetH,
      cachedCss,
      assetCache,
      {
        skipAssetWarm: assetsPrimed,
        onUncachedAssets: triggerAssetWarm,
      },
    )
      .then(ok => {
        if (ok && active) {
          framesCaptured += 1;
          options.onFrame?.(framesCaptured);
        }
        return ok;
      })
      .finally(() => {
        inFlightFrame = null;
        if (!active) return;
        const elapsed = performance.now() - t0;
        const wait = Math.max(4, frameIntervalMs - elapsed);
        pendingTimer = setTimeout(scheduleNext, wait);
      });
  };

  try {
    recorder.start(150);
  } catch {
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
    return null;
  }

  void initialWarm.then(() => {
    if (active) scheduleNext();
  });

  const stopTracks = () => {
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
  };

  const stopRecorder = () => {
    active = false;
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        finishStop();
      }
    } else {
      finishStop();
    }
  };

  return {
    getFrameCount: () => framesCaptured,
    refreshAssets: () => {
      triggerAssetWarm();
    },
    cancel: () => {
      if (finalized) return;
      finalized = true;
      stopRecorder();
      stopTracks();
    },
    stopAndExport: async (): Promise<HighlightVideoResult> => {
      if (finalized) {
        return {
          ok: false,
          supported: true,
          channel: 'cancelled',
          framesCaptured,
          message: 'Recording already closed.',
        };
      }
      finalized = true;
      active = false;
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      if (inFlightFrame) {
        await inFlightFrame.catch(() => false);
      }
      if (framesCaptured === 0) {
        const ok = await rasterizeElementToCanvas(
          options.element,
          ctx,
          targetW,
          targetH,
          cachedCss,
          assetCache,
        ).catch(() => false);
        if (ok) framesCaptured += 1;
      }
      stopRecorder();
      const blob = await stopPromise;
      stopTracks();
      if (blob.size === 0) {
        return {
          ok: false,
          supported: true,
          mimeType,
          channel: 'failed',
          framesCaptured,
          message: 'Captured clip was empty.',
        };
      }
      if (options.skipDelivery) {
        return {
          ok: true,
          supported: true,
          mimeType,
          channel: 'download',
          framesCaptured,
          blob,
          message: 'Highlight video recorded!',
        };
      }
      return await deliverVideoBlob(
        blob,
        mimeType,
        options.fileBaseName ?? 'nshapes-highlight-reel',
        framesCaptured,
      );
    },
  };
}
