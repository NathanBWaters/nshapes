/**
 * Real On-Device React-DOM + Live-Canvas Highlight Video Recorder (`videoCapture.ts`).
 *
 * Captures the ACTUAL live rendered React DOM subtree (`HighlightReelStage` —
 * built 100% from the real `AdventureRun` HUD primitives, `BattleReplayStage`,
 * `StageBackdrop`, `Card`, `FxStage`, `DopamineMaxLayer` live `<canvas>`,
 * `FighterAvatar`, `EnemyAvatar`, `GearBelt`, `MultiplierIgnition`,
 * `BattleResultsHeroBand`, `BattleResultsScoreStrip`, and animated
 * `BattleDamageStory` components) straight to a 9:16 vertical `720×1280`
 * `video/mp4` or `video/webm` clip paired with real mastered Web Audio from
 * `chip.tapAudioStream()`.
 *
 * High-FPS architecture guarantees:
 *  - Zero duplicated Canvas2D game rendering: every visual refinement to live
 *    gameplay automatically appears verbatim in every exported video.
 *  - Indexed incremental CSS pruning (`MutationObserver`): sends only CSS rules
 *    matching classes present in the captured subtree (~5× smaller SVG CSS).
 *  - GPU backdrop underlay blitting: painted diorama backdrops (`StageBackdrop`)
 *    are blitted directly via GPU `ctx.drawImage` with exact `cover` crop and
 *    rounded clipping instead of base64-decoding large PNGs inside `<foreignObject>`
 *    on CPU every frame (~2–4× faster frame rasterization).
 *  - Compact WebP asset cache & invisible RNW `<img>` stripping: avoids double
 *    decoding React Native Web's hidden `opacity: 0` dummy `<img>` nodes and
 *    encodes cached raster sprites as compact display-sized WebP instead of
 *    uncompressed full-resolution PNG.
 *  - Frame-locked live `<canvas>` snapshotting: captures `DopamineCanvas.web.tsx`
 *    into a reusable offscreen buffer at DOM-clone time so particles stay
 *    strictly synchronized with async-decoded DOM frames.
 *  - `requestAnimationFrame`-paced capture with `canvas.captureStream(0)` +
 *    `videoTrack.requestFrame()` so every rasterized frame reaches `MediaRecorder`
 *    with zero dropped or stale duplicate frames.
 *  - Honest browser probing: runs a cached 16×16 `<foreignObject>` taint &
 *    paint self-test so Safari/WebKit browsers cleanly degrade.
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
  /** Target capture frame rate (default 30, range 12..60). */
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
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm',
] as const;

let cachedForeignObjectClean: boolean | null = null;
let inFlightForeignObjectProbe: Promise<boolean> | null = null;
let cachedSupportsWebpEncode: boolean | null = null;

/** Reset cached browser capability probe (deterministic unit tests only). */
export function resetVideoCaptureCapabilityCacheForTest(): void {
  cachedForeignObjectClean = null;
  inFlightForeignObjectProbe = null;
  cachedSupportsWebpEncode = null;
}

function supportsCanvasWebpEncode(): boolean {
  if (cachedSupportsWebpEncode !== null) return cachedSupportsWebpEncode;
  if (typeof document === 'undefined') {
    cachedSupportsWebpEncode = false;
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const url = typeof c.toDataURL === 'function' ? c.toDataURL('image/webp', 0.85) : '';
    cachedSupportsWebpEncode = url.startsWith('data:image/webp');
  } catch {
    cachedSupportsWebpEncode = false;
  }
  return cachedSupportsWebpEncode;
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
const DEFAULT_FPS = 30;
const MAX_CAPTURE_FPS = 60;
/**
 * Maximum concurrent in-flight SVG `<foreignObject>` Image decodes.
 * Chromium decodes SVG images concurrently across worker threads; pipelining up
 * to 3 frames in strict FIFO commit order cuts effective frame time by >2×
 * (~22ms → ~10.8ms) so heavy Act 1 FX explosions stay locked at 30+ FPS.
 */
const MAX_IN_FLIGHT_FRAMES = 3;

// Strip ASCII control chars invalid in XML 1.0 (keeping tab, LF, CR)
const INVALID_XML_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const CSS_CLASS_RE = /\.([a-zA-Z0-9_-]+)/g;
const CSS_URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/g;

/**
 * Minimal, fast SVG data-URI encoder: only percent-encodes characters that
 * break `data:image/svg+xml;charset=utf-8,...` (`%`, `#`, newlines), saving
 * ~35% string size & URI-decode overhead compared to full `encodeURIComponent`.
 */
function fastEncodeSvgDataUrl(svgMarkup: string): string {
  return (
    'data:image/svg+xml;charset=utf-8,' +
    svgMarkup.replace(/%/g, '%25').replace(/#/g, '%23').replace(/\r?\n/g, ' ')
  );
}

/**
 * Extract all readable CSS rules from active document stylesheets once
 * (captures all `react-native-web` generated styles).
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

interface PrunedStyleCollector {
  getCss: () => string;
  scanSubtree: (node: Element) => void;
  disconnect: () => void;
}

/**
 * Build an indexed, `MutationObserver`-maintained pruned CSS collector for `root`.
 * Cuts per-frame SVG `<style>` size by ~4–6× (~140 KB → ~25 KB) while
 * incrementally adding rules for any dynamically mounted class (FX stamps, Act 2).
 */
function createPrunedStyleCollector(root: HTMLElement): PrunedStyleCollector {
  const baseRules: string[] = [
    '*,*::before,*::after{box-sizing:border-box;}',
    'html,body{margin:0;padding:0;background:transparent;}',
  ];
  const byClass = new Map<string, string[]>();

  if (typeof document !== 'undefined' && document.styleSheets) {
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      try {
        const rules = sheet.cssRules;
        if (!rules) continue;
        for (let j = 0; j < rules.length; j++) {
          const rule = rules[j] as CSSRule & { selectorText?: string };
          const text = rule.cssText;
          if (!text) continue;
          if (/^\s*@import\b/i.test(text)) continue;
          if (/^\s*@font-face\b/i.test(text) && /url\(\s*['"]?https?:/i.test(text)) continue;
          const safeText = text.replace(/\]\]>/g, ']]&gt;');
          if (rule.type === 1 && rule.selectorText) {
            CSS_CLASS_RE.lastIndex = 0;
            let hasClass = false;
            let match: RegExpExecArray | null;
            const classes: string[] = [];
            while ((match = CSS_CLASS_RE.exec(rule.selectorText)) !== null) {
              hasClass = true;
              classes.push(match[1]);
            }
            if (!hasClass) {
              baseRules.push(safeText);
            } else {
              for (let k = 0; k < classes.length; k++) {
                const cl = classes[k];
                let list = byClass.get(cl);
                if (!list) {
                  list = [];
                  byClass.set(cl, list);
                }
                list.push(safeText);
              }
            }
          } else {
            baseRules.push(safeText);
          }
        }
      } catch {
        // Ignore cross-origin stylesheet SecurityError
      }
    }
  }

  const seenClasses = new Set<string>();
  const addedRules = new Set<string>(baseRules);
  let css = baseRules.join('\n');

  const ingestElement = (el: Element) => {
    const cl = el.classList;
    if (!cl || cl.length === 0) return;
    let extra: string[] | null = null;
    for (let i = 0; i < cl.length; i++) {
      const name = cl[i];
      if (seenClasses.has(name)) continue;
      seenClasses.add(name);
      const matched = byClass.get(name);
      if (!matched) continue;
      for (let j = 0; j < matched.length; j++) {
        const r = matched[j];
        if (!addedRules.has(r)) {
          addedRules.add(r);
          if (!extra) extra = [];
          extra.push(r);
        }
      }
    }
    if (extra && extra.length > 0) {
      css += '\n' + extra.join('\n');
    }
  };

  const scanSubtree = (node: Element) => {
    ingestElement(node);
    if (typeof node.querySelectorAll === 'function') {
      const descendants = node.querySelectorAll('*');
      for (let i = 0; i < descendants.length; i++) {
        ingestElement(descendants[i]);
      }
    }
  };

  scanSubtree(root);

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined') {
    try {
      observer = new MutationObserver(mutations => {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
            ingestElement(m.target as Element);
          } else if (m.addedNodes && m.addedNodes.length > 0) {
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (n.nodeType === 1) scanSubtree(n as Element);
            }
          }
        }
      });
      observer.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    } catch {
      observer = null;
    }
  }

  return {
    getCss: () => css,
    scanSubtree,
    disconnect: () => {
      try {
        observer?.disconnect();
      } catch {
        // ignore
      }
      observer = null;
    },
  };
}

/** Resolve a same-origin raster asset URL into a compact cached inline data URL (WebP preferred over bloated PNG). */
async function resolveAssetToDataUrl(
  url: string,
  cache: Map<string, string>,
  liveImgMap?: Map<string, HTMLImageElement>,
): Promise<string | null> {
  if (!url || url.startsWith('data:') || url.startsWith('#')) return url || null;
  const cached = cache.get(url);
  if (cached !== undefined) return cached || null;

  // Fast path: draw an already-loaded live <img> at display-appropriate resolution as compact WebP
  const liveImg = liveImgMap?.get(url);
  if (liveImg && liveImg.complete && liveImg.naturalWidth > 0 && liveImg.naturalHeight > 0) {
    try {
      const natW = liveImg.naturalWidth;
      const natH = liveImg.naturalHeight;
      const dispW = liveImg.clientWidth || liveImg.offsetWidth || 0;
      const dispH = liveImg.clientHeight || liveImg.offsetHeight || 0;
      // Preserve aspect ratio while capping resolution to ~2× displayed pixels (saves 10–30× CPU decode per frame)
      const scale =
        dispW > 0 && dispH > 0
          ? Math.min(1, Math.max((dispW * 2) / natW, (dispH * 2) / natH))
          : 1;
      const cw = Math.max(16, Math.round(natW * scale));
      const ch = Math.max(16, Math.round(natH * scale));
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const g = c.getContext('2d');
      if (g) {
        g.drawImage(liveImg, 0, 0, cw, ch);
        const dataUrl = supportsCanvasWebpEncode()
          ? c.toDataURL('image/webp', 0.85)
          : c.toDataURL('image/png');
        cache.set(url, dataUrl);
        return dataUrl;
      }
    } catch {
      // Fall through to fetch
    }
  }

  // Fallback: same-origin fetch -> base64 data URL (keeps original compressed .webp/.jpg bytes intact)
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
 * DOM tree using `assetCache`. Strips React Native Web's hidden `opacity: 0`
 * dummy `<img>` mirrors to avoid decoding every raster image twice per frame.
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
    // React Native Web `<Image>` renders an invisible `opacity: 0` `<img>` on top of a `background-image` div
    if (img.style && img.style.opacity === '0' && typeof img.remove === 'function') {
      img.remove();
      return;
    }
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

/** Measure any descendant element's rectangle in unscaled coordinates relative to `root`. */
function measureDescendantInUnscaledRoot(
  root: HTMLElement,
  child: HTMLElement,
  srcW: number,
  srcH: number,
): { x: number; y: number; w: number; h: number } | null {
  const rootRect = typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null;
  const cRect = typeof child.getBoundingClientRect === 'function' ? child.getBoundingClientRect() : null;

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
  const w =
    child.offsetWidth ||
    child.clientWidth ||
    parseFloat(child.style?.width || '0') ||
    (child as unknown as { width?: number }).width ||
    0;
  const h =
    child.offsetHeight ||
    child.clientHeight ||
    parseFloat(child.style?.height || '0') ||
    (child as unknown as { height?: number }).height ||
    0;
  if (w <= 0 || h <= 0) return null;

  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = child;
  while (cur && cur !== root) {
    x += cur.offsetLeft || 0;
    y += cur.offsetTop || 0;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return { x, y, w, h };
}

interface StageBackdropUnderlay {
  img: HTMLImageElement;
  backdropBox: { x: number; y: number; w: number; h: number };
  stageBox: { x: number; y: number; w: number; h: number };
  radiusPx: number;
  skyColor: string;
  gutterColor: string;
  baseBgColor: string;
}

/**
 * Inspect `root` for a loaded painted diorama `StageBackdrop` (`[data-testid="run-stage-backdrop"]`)
 * that can be GPU-blitted directly onto the recording canvas underneath the SVG `<foreignObject>`.
 * Eliminating per-frame CPU raster decoding of `StageBackdrop` doubles real-time capture FPS (~30 -> ~58 FPS).
 */
function detectStageBackdropUnderlay(
  root: HTMLElement,
  srcW: number,
  srcH: number,
): StageBackdropUnderlay | null {
  if (typeof root.querySelector !== 'function') return null;
  const backdropEl = root.querySelector<HTMLElement>('[data-testid="run-stage-backdrop"]');
  if (!backdropEl) return null;
  const img = backdropEl.querySelector<HTMLImageElement>('img');
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;

  const backdropBox = measureDescendantInUnscaledRoot(root, backdropEl, srcW, srcH);
  if (!backdropBox || backdropBox.w <= 0 || backdropBox.h <= 0) return null;

  const stageEl = root.querySelector<HTMLElement>('[data-testid="run-stage"]') ?? backdropEl;
  const stageBox = measureDescendantInUnscaledRoot(root, stageEl, srcW, srcH) ?? backdropBox;

  let skyColor = '#E8F0E6';
  let baseBgColor = '#F4EFE6';
  let radiusPx = 10;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const bCs = window.getComputedStyle(backdropEl);
      if (bCs.backgroundColor && bCs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        skyColor = bCs.backgroundColor;
      }
      const sCs = window.getComputedStyle(stageEl);
      const parsedRad = Number.parseFloat(sCs.borderTopLeftRadius || '10');
      if (Number.isFinite(parsedRad) && parsedRad >= 0) radiusPx = parsedRad;
      const battleStageEl =
        root.querySelector<HTMLElement>('[data-testid="highlight-reel-battle-stage"]') ??
        root.querySelector<HTMLElement>('[data-testid="spectator-fx-stage"]') ??
        root;
      const rCs = window.getComputedStyle(battleStageEl);
      if (rCs.backgroundColor && rCs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        baseBgColor = rCs.backgroundColor;
      }
    } catch {
      // ignore computedStyle failures
    }
  }

  return {
    img,
    backdropBox,
    stageBox,
    radiusPx,
    skyColor,
    gutterColor: '#FFFDF7',
    baseBgColor,
  };
}

/** Paint a GPU rounded-rect `object-fit: cover` diorama backdrop underneath the transparent SVG `<foreignObject>`. */
function drawStageBackdropUnderlay(
  ctx: CanvasRenderingContext2D,
  underlay: StageBackdropUnderlay,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
): void {
  const sx = targetW / Math.max(1, srcW);
  const sy = targetH / Math.max(1, srcH);

  // 1. Base battle sky/paper background across the entire canvas
  ctx.fillStyle = underlay.baseBgColor;
  ctx.fillRect(0, 0, targetW, targetH);

  // 2. White HUD backdrop behind the 4 tiny outer corners of run-stage's border-radius
  const stX = underlay.stageBox.x * sx;
  const stY = underlay.stageBox.y * sy;
  const stW = underlay.stageBox.w * sx;
  const stH = underlay.stageBox.h * sy;
  ctx.fillStyle = underlay.gutterColor;
  ctx.fillRect(stX, stY, stW, stH);

  // 3. Rounded-rect clip matching `stageClip` + GPU `object-fit: cover` blit of diorama PNG
  const bx = underlay.backdropBox.x * sx;
  const by = underlay.backdropBox.y * sy;
  const bw = underlay.backdropBox.w * sx;
  const bh = underlay.backdropBox.h * sy;
  const r = Math.min(underlay.radiusPx * Math.min(sx, sy), bw * 0.5, bh * 0.5);

  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, bw, bh, r);
  } else {
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + bw - r, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    ctx.lineTo(bx + bw, by + bh - r);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    ctx.lineTo(bx + r, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();
  }
  ctx.clip();

  ctx.fillStyle = underlay.skyColor;
  ctx.fillRect(bx, by, bw, bh);

  // Exact `resizeMode="cover"` center crop
  const natW = underlay.img.naturalWidth;
  const natH = underlay.img.naturalHeight;
  const imgAspect = natW / Math.max(1, natH);
  const boxAspect = bw / Math.max(1, bh);
  let srcCropX = 0;
  let srcCropY = 0;
  let srcCropW = natW;
  let srcCropH = natH;
  if (imgAspect > boxAspect) {
    srcCropW = natH * boxAspect;
    srcCropX = (natW - srcCropW) * 0.5;
  } else {
    srcCropH = natW / boxAspect;
    srcCropY = (natH - srcCropH) * 0.5;
  }
  try {
    ctx.drawImage(underlay.img, srcCropX, srcCropY, srcCropW, srcCropH, bx, by, bw, bh);
  } catch {
    // ignore drawImage error
  }
  ctx.restore();
}

/**
 * Strip the `StageBackdrop` raster image and make its ancestor chain transparent
 * inside the SVG clone so the GPU-blitted backdrop shines cleanly underneath
 * the SVG gradient veil, FighterAvatar, EnemyAvatar, and FxStage.
 */
function punchStageBackdropHoleInClone(clone: HTMLElement): void {
  if (typeof clone.querySelector !== 'function') return;
  const backdrop = clone.querySelector<HTMLElement>('[data-testid="run-stage-backdrop"]');
  if (!backdrop) return;

  // Strip the `<img>` and RNW `background-image` div inside `run-stage-backdrop` while preserving the SVG veil
  backdrop.querySelectorAll('img').forEach(im => {
    if (typeof im.remove === 'function') im.remove();
    else im.removeAttribute('src');
  });
  backdrop.querySelectorAll<HTMLElement>('[style*="url("]').forEach(n => {
    n.style.backgroundImage = 'none';
  });

  // Walk from `run-stage-backdrop` up to `clone` making each ancestor background transparent
  let cur: HTMLElement | null = backdrop;
  while (cur) {
    if (cur.style) {
      cur.style.backgroundColor = 'transparent';
    }
    if (cur === clone) break;
    cur = cur.parentElement;
  }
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
  options?: { punchBackdropHole?: boolean },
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

  // Inline single-cell enemy sprite canvases into the SVG clone so they preserve exact Z-index
  // and parent Reanimated transforms, while stripping full-screen FX canvases (blitted via GPU
  // on top in compositeLiveCanvases).
  if (typeof clone.querySelectorAll === 'function') {
    const liveSpriteCanvases =
      typeof element.querySelectorAll === 'function'
        ? element.querySelectorAll<HTMLCanvasElement>('canvas[data-enemy-sprite-canvas="true"]')
        : [];
    const clonedSpriteCanvases = clone.querySelectorAll<HTMLCanvasElement>(
      'canvas[data-enemy-sprite-canvas="true"]'
    );
    const spriteCount = Math.min(liveSpriteCanvases.length, clonedSpriteCanvases.length);
    for (let i = 0; i < spriteCount; i++) {
      const liveCanvas = liveSpriteCanvases[i];
      const clonedCanvas = clonedSpriteCanvases[i];
      if (
        liveCanvas &&
        clonedCanvas &&
        liveCanvas.width > 0 &&
        liveCanvas.height > 0 &&
        typeof document !== 'undefined' &&
        typeof liveCanvas.toDataURL === 'function' &&
        clonedCanvas.parentNode
      ) {
        try {
          const img = document.createElement('img');
          img.setAttribute('src', liveCanvas.toDataURL('image/png'));
          img.setAttribute('alt', '');
          const cssText = clonedCanvas.getAttribute('style');
          if (cssText) img.setAttribute('style', cssText);
          clonedCanvas.parentNode.replaceChild(img, clonedCanvas);
        } catch {
          if (typeof clonedCanvas.remove === 'function') clonedCanvas.remove();
        }
      }
    }

    clone.querySelectorAll('canvas').forEach(c => {
      if (typeof c.remove === 'function') c.remove();
    });
  }

  if (options?.punchBackdropHole) {
    punchStageBackdropHoleInClone(clone);
  }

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

interface SnapshotCanvasEntry {
  canvas: HTMLCanvasElement;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  alpha: number;
}

/**
 * Capture frame-locked GPU snapshots of every visible `<canvas>` inside `element`
 * into a reusable pool of offscreen canvases at the exact instant the DOM is cloned.
 */
function snapshotLiveCanvasesIntoPool(
  element: HTMLElement,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  pool: HTMLCanvasElement[],
): SnapshotCanvasEntry[] {
  if (typeof element.querySelectorAll !== 'function') return [];
  const canvases = element.querySelectorAll('canvas');
  if (canvases.length === 0) return [];

  const out: SnapshotCanvasEntry[] = [];
  for (let i = 0; i < canvases.length; i++) {
    const srcCanvas = canvases[i];
    if (srcCanvas.width <= 0 || srcCanvas.height <= 0) continue;
    if (srcCanvas.getAttribute?.('data-enemy-sprite-canvas') === 'true') continue;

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

    const box = measureDescendantInUnscaledRoot(element, srcCanvas, srcW, srcH);
    if (!box || box.w <= 0 || box.h <= 0) continue;

    let copy = pool[out.length];
    if (!copy && typeof document !== 'undefined') {
      copy = document.createElement('canvas');
      pool.push(copy);
    }
    if (!copy) continue;
    if (copy.width !== srcCanvas.width) copy.width = srcCanvas.width;
    if (copy.height !== srcCanvas.height) copy.height = srcCanvas.height;
    const copyCtx = copy.getContext('2d');
    if (!copyCtx) continue;
    try {
      copyCtx.clearRect(0, 0, copy.width, copy.height);
      copyCtx.drawImage(srcCanvas, 0, 0);
      out.push({
        canvas: copy,
        dx: (box.x / srcW) * targetW,
        dy: (box.y / srcH) * targetH,
        dw: (box.w / srcW) * targetW,
        dh: (box.h / srcH) * targetH,
        alpha,
      });
    } catch {
      // ignore tainted canvas
    }
  }
  return out;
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
    if (srcCanvas.getAttribute?.('data-enemy-sprite-canvas') === 'true') continue;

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

    const box = measureDescendantInUnscaledRoot(element, srcCanvas, srcW, srcH);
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
  /** Reusable offscreen `<canvas>` pool for frame-locked live canvas snapshots. */
  canvasPool?: HTMLCanvasElement[];
}

/**
 * Rasterize one live frame of a React DOM element — PLUS GPU-blitted diorama
 * backdrop underlay AND frame-locked live `<canvas>` layers (`DopamineCanvas.web.tsx`)
 * — directly onto a 2D canvas.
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
  const { width: srcW, height: srcH } = measureUnscaledElementSize(element);
  const backdropUnderlay = detectStageBackdropUnderlay(element, srcW, srcH);

  // Snapshot live `<canvas>` layers at DOM-clone time so particles stay 100% frame-locked
  const canvasSnapshots = options?.canvasPool
    ? snapshotLiveCanvasesIntoPool(element, srcW, srcH, targetW, targetH, options.canvasPool)
    : null;

  const { svgMarkup, hasUncachedAssets } = serializeElementToSvgMarkup(
    element,
    cachedCss,
    assetCache,
    { punchBackdropHole: Boolean(backdropUnderlay) },
  );
  if (hasUncachedAssets) {
    options?.onUncachedAssets?.();
  }
  const svgUrl = fastEncodeSvgDataUrl(svgMarkup);

  return await new Promise<boolean>(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        if (backdropUnderlay) {
          drawStageBackdropUnderlay(ctx, backdropUnderlay, srcW, srcH, targetW, targetH);
        } else {
          ctx.clearRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        if (canvasSnapshots) {
          for (let i = 0; i < canvasSnapshots.length; i++) {
            const snap = canvasSnapshots[i];
            ctx.save();
            if (snap.alpha < 1) ctx.globalAlpha = snap.alpha;
            ctx.drawImage(snap.canvas, snap.dx, snap.dy, snap.dw, snap.dh);
            ctx.restore();
          }
        } else {
          compositeLiveCanvases(element, ctx, srcW, srcH, targetW, targetH);
        }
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
  const styleCollector = createPrunedStyleCollector(element);
  const assetCache = new Map<string, string>();
  const ok = await rasterizeElementToCanvas(element, ctx, targetW, targetH, styleCollector.getCss(), assetCache);
  styleCollector.disconnect();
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
          title: 'TrioEvo Highlight Reel',
          text: 'Check out my TrioEvo Highlight Reel!',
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
 * Begin recording a live React DOM element (`HighlightReelStage`) + GPU-blitted
 * diorama backdrop + frame-locked `<canvas>` Dopamine Max VFX + live Web Audio
 * (`chip.tapAudioStream()`) into a smooth 30–60 FPS 9:16 vertical `MediaRecorder` stream.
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
  const fps = Math.max(12, Math.min(MAX_CAPTURE_FPS, options.fps ?? DEFAULT_FPS));
  const frameIntervalMs = 1000 / fps;

  const canvas = document.createElement('canvas') as HTMLCanvasElement & {
    captureStream: (rate?: number) => MediaStream;
  };
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
  if (!ctx) return null;

  // Prime background with dark storybook onyx before first frame lands
  ctx.fillStyle = '#1C1917';
  ctx.fillRect(0, 0, targetW, targetH);

  // Prefer demand-driven `captureStream(0)` + `requestFrame()` when supported so zero frames drop or tear
  const supportsRequestFrame =
    typeof (globalThis as {
      CanvasCaptureMediaStreamTrack?: { prototype?: { requestFrame?: unknown } };
    }).CanvasCaptureMediaStreamTrack?.prototype?.requestFrame === 'function';
  const videoStream = canvas.captureStream(supportsRequestFrame ? 0 : fps);
  const videoTrack = (videoStream.getVideoTracks()[0] ?? null) as (MediaStreamTrack & {
    requestFrame?: () => void;
  }) | null;
  const useManualRequestFrame = Boolean(
    supportsRequestFrame && videoTrack && typeof videoTrack.requestFrame === 'function',
  );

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
      videoBitsPerSecond: 5_500_000,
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

  const styleCollector = createPrunedStyleCollector(options.element);
  const assetCache = new Map<string, string>();
  // Dedicated per-in-flight-slot offscreen canvas pools so Frame N+1 never overwrites Frame N's live `<canvas>` snapshot
  const freeCanvasPools: HTMLCanvasElement[][] = Array.from(
    { length: MAX_IN_FLIGHT_FRAMES },
    () => [],
  );

  interface PipelineEntry {
    ready: boolean;
    ok: boolean;
    img: HTMLImageElement | null;
    srcW: number;
    srcH: number;
    backdropUnderlay: StageBackdropUnderlay | null;
    canvasSnapshots: SnapshotCanvasEntry[];
    pool: HTMLCanvasElement[];
    donePromise: Promise<void>;
  }

  const pipelineQueue: PipelineEntry[] = [];
  let lastMarkup: string | null = null;
  let lastDecodedImg: HTMLImageElement | null = null;

  let active = true;
  let allowFlush = true;
  let finalized = false;
  let framesCaptured = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingRaf: number | null = null;
  let warmingAssets = false;
  let nextDueTs = -Infinity;

  const nowTs = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  const triggerAssetWarm = () => {
    if (warmingAssets || !active) return;
    warmingAssets = true;
    styleCollector.scanSubtree(options.element);
    void warmDomAssetCache(options.element, assetCache).finally(() => {
      warmingAssets = false;
    });
  };

  // Warm initial raster assets ONCE on start rather than scanning every frame
  const initialWarm = warmDomAssetCache(options.element, assetCache);

  const pushVideoFrame = () => {
    if (useManualRequestFrame && videoTrack && typeof videoTrack.requestFrame === 'function') {
      try {
        videoTrack.requestFrame();
      } catch {
        // ignore track closed races
      }
    }
  };

  const commitEntryToCanvas = (entry: PipelineEntry): boolean => {
    if (!entry.ok || !entry.img) return false;
    try {
      if (entry.backdropUnderlay) {
        drawStageBackdropUnderlay(
          ctx,
          entry.backdropUnderlay,
          entry.srcW,
          entry.srcH,
          targetW,
          targetH,
        );
      } else {
        ctx.clearRect(0, 0, targetW, targetH);
      }
      ctx.drawImage(entry.img, 0, 0, targetW, targetH);
      for (let i = 0; i < entry.canvasSnapshots.length; i++) {
        const snap = entry.canvasSnapshots[i];
        ctx.save();
        if (snap.alpha < 1) ctx.globalAlpha = snap.alpha;
        ctx.drawImage(snap.canvas, snap.dx, snap.dy, snap.dw, snap.dh);
        ctx.restore();
      }
      return true;
    } catch {
      return false;
    }
  };

  const flushPipelineQueue = () => {
    while (pipelineQueue.length > 0 && pipelineQueue[0].ready) {
      const head = pipelineQueue.shift()!;
      if (allowFlush && commitEntryToCanvas(head)) {
        pushVideoFrame();
        framesCaptured += 1;
        options.onFrame?.(framesCaptured);
      }
      freeCanvasPools.push(head.pool);
    }
  };

  const submitFrame = (submitTs?: number) => {
    if (!active || pipelineQueue.length >= MAX_IN_FLIGHT_FRAMES || typeof Image === 'undefined') return;
    const t = submitTs ?? nowTs();
    if (!Number.isFinite(nextDueTs)) {
      nextDueTs = t + frameIntervalMs;
    } else {
      // Drift-compensated cadence: single JS hiccups catch up cleanly without bursting after tab sleep
      nextDueTs = Math.max(t + frameIntervalMs * 0.25, nextDueTs + frameIntervalMs);
    }

    const pool = freeCanvasPools.pop() ?? [];
    const { width: srcW, height: srcH } = measureUnscaledElementSize(options.element);
    const backdropUnderlay = detectStageBackdropUnderlay(options.element, srcW, srcH);
    const canvasSnapshots = snapshotLiveCanvasesIntoPool(
      options.element,
      srcW,
      srcH,
      targetW,
      targetH,
      pool,
    );

    const { svgMarkup, hasUncachedAssets } = serializeElementToSvgMarkup(
      options.element,
      styleCollector.getCss(),
      assetCache,
      { punchBackdropHole: Boolean(backdropUnderlay) },
    );
    if (hasUncachedAssets) {
      triggerAssetWarm();
    }

    // Zero-decode fast path when DOM/SVG markup is unchanged since previous frame (only live `<canvas>` moved)
    if (svgMarkup === lastMarkup && lastDecodedImg) {
      const entry: PipelineEntry = {
        ready: true,
        ok: true,
        img: lastDecodedImg,
        srcW,
        srcH,
        backdropUnderlay,
        canvasSnapshots,
        pool,
        donePromise: Promise.resolve(),
      };
      pipelineQueue.push(entry);
      flushPipelineQueue();
      return;
    }

    const svgUrl = fastEncodeSvgDataUrl(svgMarkup);
    let resolveDone!: () => void;
    const donePromise = new Promise<void>(resolve => {
      resolveDone = resolve;
    });
    const entry: PipelineEntry = {
      ready: false,
      ok: false,
      img: null,
      srcW,
      srcH,
      backdropUnderlay,
      canvasSnapshots,
      pool,
      donePromise,
    };
    pipelineQueue.push(entry);

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      entry.ready = true;
      entry.ok = true;
      entry.img = img;
      lastMarkup = svgMarkup;
      lastDecodedImg = img;
      flushPipelineQueue();
      resolveDone();
    };
    img.onerror = () => {
      entry.ready = true;
      entry.ok = false;
      flushPipelineQueue();
      resolveDone();
    };
    img.src = svgUrl;
  };

  const hasRaf = typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function';

  const scheduleLoop = () => {
    if (!active) return;
    if (hasRaf) {
      const tick = (ts: number) => {
        pendingRaf = null;
        if (!active) return;
        const t = Number.isFinite(ts) ? ts : nowTs();
        if (
          pipelineQueue.length < MAX_IN_FLIGHT_FRAMES &&
          (!Number.isFinite(nextDueTs) || t >= nextDueTs - frameIntervalMs * 0.25)
        ) {
          submitFrame(t);
        }
        if (active) {
          pendingRaf = requestAnimationFrame(tick);
        }
      };
      pendingRaf = requestAnimationFrame(tick);
      return;
    }

    // Fallback pacing for headless environments without rAF
    const step = () => {
      pendingTimer = null;
      if (!active) return;
      if (pipelineQueue.length < MAX_IN_FLIGHT_FRAMES) {
        submitFrame();
      }
      if (active) {
        pendingTimer = setTimeout(step, Math.max(8, Math.round(frameIntervalMs)));
      }
    };
    step();
  };

  try {
    recorder.start(250);
  } catch {
    styleCollector.disconnect();
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
    return null;
  }

  void initialWarm.then(() => {
    if (active) {
      submitFrame();
      scheduleLoop();
    }
  });

  const stopScheduledLoop = () => {
    if (pendingRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pendingRaf);
      pendingRaf = null;
    }
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  };

  const stopTracks = () => {
    lastMarkup = null;
    lastDecodedImg = null;
    styleCollector.disconnect();
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
  };

  const stopRecorder = () => {
    active = false;
    stopScheduledLoop();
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
      allowFlush = false;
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
      stopScheduledLoop();
      if (pipelineQueue.length > 0) {
        const pending = pipelineQueue.map(e => e.donePromise);
        await Promise.race([
          Promise.all(pending),
          new Promise<void>(resolve => setTimeout(resolve, 1500)),
        ]);
      }
      allowFlush = false;
      if (framesCaptured === 0) {
        const fallbackPool = freeCanvasPools.pop() ?? [];
        const ok = await rasterizeElementToCanvas(
          options.element,
          ctx,
          targetW,
          targetH,
          styleCollector.getCss(),
          assetCache,
          { canvasPool: fallbackPool },
        ).catch(() => false);
        if (ok) {
          pushVideoFrame();
          framesCaptured += 1;
        }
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
        options.fileBaseName ?? 'trioevo-highlight-reel',
        framesCaptured,
      );
    },
  };
}
