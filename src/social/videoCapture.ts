/**
 * Real On-Device React-DOM + Live-Canvas Highlight Video Recorder (`videoCapture.ts`).
 */
import { Platform } from 'react-native';
import { chip } from '@/audio/chip';
import { blobToDataUrl, downloadBlobWeb, tryWebShare } from './delivery';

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
  element: HTMLElement;
  fileBaseName?: string;
  width?: number;
  height?: number;
  fps?: number;
  skipDelivery?: boolean;
  onFrame?: (framesCaptured: number) => void;
}

export interface LiveElementRecordingHandle {
  stopAndExport: () => Promise<HighlightVideoResult>;
  cancel: () => void;
  getFrameCount: () => number;
  refreshAssets: () => void;
}

export interface RasterizeElementOptions {
  skipAssetWarm?: boolean;
  onUncachedAssets?: () => void;
  canvasPool?: HTMLCanvasElement[];
}

interface BoxRect { x: number; y: number; w: number; h: number }
interface SnapshotCanvasEntry { canvas: HTMLCanvasElement; dx: number; dy: number; dw: number; dh: number; alpha: number }
interface StageBackdropUnderlay {
  img: HTMLImageElement;
  backdropBox: BoxRect;
  stageBox: BoxRect;
  radiusPx: number;
  skyColor: string;
  gutterColor: string;
  baseBgColor: string;
}

const PREFERRED_MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4',
  'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm',
] as const;
const DEFAULT_W = 720;
const DEFAULT_H = 1280;
const DEFAULT_FPS = 30;
const MAX_CAPTURE_FPS = 60;
const MAX_IN_FLIGHT_FRAMES = 3;
const INVALID_XML_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const CSS_CLASS_RE = /\.([a-zA-Z0-9_-]+)/g;
const CSS_URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
const BASE_RESET_CSS = ['*,*::before,*::after{box-sizing:border-box;}', 'html,body{margin:0;padding:0;background:transparent;}'];

let cachedForeignObjectClean: boolean | null = null;
let inFlightForeignObjectProbe: Promise<boolean> | null = null;
let cachedSupportsWebpEncode: boolean | null = null;
let cachedSupportsCanvasCaptureStream: boolean | null = null;

export function resetVideoCaptureCapabilityCacheForTest(): void {
  cachedForeignObjectClean = null;
  inFlightForeignObjectProbe = null;
  cachedSupportsWebpEncode = null;
  cachedSupportsCanvasCaptureStream = null;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function supportsCanvasWebpEncode(): boolean {
  if (cachedSupportsWebpEncode !== null) return cachedSupportsWebpEncode;
  if (typeof document === 'undefined') return (cachedSupportsWebpEncode = false);
  try {
    const c = makeCanvas(2, 2);
    cachedSupportsWebpEncode = typeof c.toDataURL === 'function' && c.toDataURL('image/webp', 0.85).startsWith('data:image/webp');
  } catch {
    cachedSupportsWebpEncode = false;
  }
  return cachedSupportsWebpEncode;
}

export function detectSupportedVideoMimeType(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const MR = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  if (!MR || typeof MR.isTypeSupported !== 'function') return null;
  return PREFERRED_MIME_TYPES.find(mime => { try { return MR.isTypeSupported(mime); } catch { return false; } }) ?? null;
}

const canvasHasCaptureStream = (): boolean => {
  if (cachedSupportsCanvasCaptureStream === null) {
    cachedSupportsCanvasCaptureStream =
      typeof (document.createElement('canvas') as HTMLCanvasElement & { captureStream?: unknown }).captureStream === 'function';
  }
  return cachedSupportsCanvasCaptureStream;
};

export function isOnDeviceVideoCaptureSupported(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof XMLSerializer === 'undefined') return false;
  return cachedForeignObjectClean !== false && Boolean(detectSupportedVideoMimeType()) && canvasHasCaptureStream();
}

export async function probeForeignObjectClean(): Promise<boolean> {
  if (cachedForeignObjectClean !== null) return cachedForeignObjectClean;
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof Image === 'undefined') return (cachedForeignObjectClean = false);
  if (inFlightForeignObjectProbe) return inFlightForeignObjectProbe;

  inFlightForeignObjectProbe = new Promise<boolean>(resolve => {
    try {
      const ctx = makeCanvas(16, 16).getContext('2d');
      if (!ctx || typeof ctx.getImageData !== 'function') { cachedForeignObjectClean = false; resolve(false); return; }
      const img = new Image();
      let settled = false;
      const finish = (ok: boolean) => { if (!settled) { settled = true; cachedForeignObjectClean = ok; resolve(ok); } };
      const timeout = setTimeout(() => finish(false), 1500);
      img.onload = () => {
        clearTimeout(timeout);
        try {
          ctx.clearRect(0, 0, 16, 16);
          ctx.drawImage(img, 0, 0, 16, 16);
          finish(ctx.getImageData(8, 8, 1, 1).data[3] > 0);
        } catch { finish(false); }
      };
      img.onerror = () => { clearTimeout(timeout); finish(false); };
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><foreignObject x="0" y="0" width="16" height="16"><div xmlns="http://www.w3.org/1999/xhtml" style="width:16px;height:16px;background:#16AA98;"></div></foreignObject></svg>';
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch {
      cachedForeignObjectClean = false;
      resolve(false);
    }
  }).finally(() => { inFlightForeignObjectProbe = null; });
  return inFlightForeignObjectProbe;
}

export async function getVideoCaptureCapability(): Promise<VideoCaptureCapability> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return { canRecordVideo: false, canCaptureDomPng: false, mimeType: null, reason: 'On-device DOM video capture is only available on supported Web browsers.' };
  }
  if (typeof XMLSerializer === 'undefined') {
    return { canRecordVideo: false, canCaptureDomPng: false, mimeType: null, reason: 'Browser does not support XMLSerializer for DOM capture.' };
  }
  if (!(await probeForeignObjectClean())) {
    return { canRecordVideo: false, canCaptureDomPng: false, mimeType: null, reason: 'Browser security policy restricts SVG foreignObject canvas capture; share the interactive replay link instead.' };
  }
  const mimeType = detectSupportedVideoMimeType();
  const hasStream = canvasHasCaptureStream();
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
  return { canRecordVideo: true, canCaptureDomPng: true, mimeType };
}

const fastEncodeSvgDataUrl = (svgMarkup: string): string =>
  'data:image/svg+xml;charset=utf-8,' + svgMarkup.replace(/%/g, '%25').replace(/#/g, '%23').replace(/\r?\n/g, ' ');

function iterateReadableCssRules(onRule: (rule: CSSRule & { selectorText?: string }, safeText: string) => void): void {
  if (typeof document === 'undefined' || !document.styleSheets) return;
  for (let i = 0; i < document.styleSheets.length; i++) {
    try {
      const rules = document.styleSheets[i].cssRules;
      if (!rules) continue;
      for (let j = 0; j < rules.length; j++) {
        const rule = rules[j] as CSSRule & { selectorText?: string };
        const text = rule.cssText;
        if (!text || /^\s*@import\b/i.test(text)) continue;
        if (/^\s*@font-face\b/i.test(text) && /url\(\s*['"]?https?:/i.test(text)) continue;
        onRule(rule, text.replace(/\]\]>/g, ']]&gt;'));
      }
    } catch { /* ignore cross-origin stylesheet SecurityError */ }
  }
}

export function collectDocumentStyleCss(): string {
  if (typeof document === 'undefined' || !document.styleSheets) return '';
  const chunks = [...BASE_RESET_CSS];
  iterateReadableCssRules((_rule, safeText) => chunks.push(safeText));
  return chunks.join('\n');
}

function createPrunedStyleCollector(root: HTMLElement) {
  const baseRules = [...BASE_RESET_CSS];
  const byClass = new Map<string, string[]>();
  iterateReadableCssRules((rule, safeText) => {
    if (rule.type === 1 && rule.selectorText) {
      const classes = Array.from(rule.selectorText.matchAll(CSS_CLASS_RE), m => m[1]);
      if (classes.length === 0) baseRules.push(safeText);
      else classes.forEach(cl => { let l = byClass.get(cl); if (!l) byClass.set(cl, (l = [])); l.push(safeText); });
    } else {
      baseRules.push(safeText);
    }
  });

  const seenClasses = new Set<string>();
  const addedRules = new Set<string>(baseRules);
  let css = baseRules.join('\n');

  const ingest = (el: Element) => {
    const cl = el.classList;
    if (!cl?.length) return;
    const extra: string[] = [];
    for (let i = 0; i < cl.length; i++) {
      const name = cl[i];
      if (seenClasses.has(name)) continue;
      seenClasses.add(name);
      byClass.get(name)?.forEach(r => { if (!addedRules.has(r)) { addedRules.add(r); extra.push(r); } });
    }
    if (extra.length > 0) css += '\n' + extra.join('\n');
  };

  const scanSubtree = (node: Element) => { ingest(node); node.querySelectorAll?.('*').forEach(ingest); };
  scanSubtree(root);

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined') {
    try {
      observer = new MutationObserver(mutations => {
        for (const m of mutations) {
          if (m.type === 'attributes' && m.target?.nodeType === 1) ingest(m.target as Element);
          else m.addedNodes?.forEach(n => { if (n.nodeType === 1) scanSubtree(n as Element); });
        }
      });
      observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    } catch { observer = null; }
  }

  return {
    getCss: () => css,
    scanSubtree,
    disconnect: () => { try { observer?.disconnect(); } catch { /* ignore */ } observer = null; },
  };
}

async function resolveAssetToDataUrl(url: string, cache: Map<string, string>, liveImgMap?: Map<string, HTMLImageElement>): Promise<string | null> {
  if (!url || url.startsWith('data:') || url.startsWith('#')) return url || null;
  const cached = cache.get(url);
  if (cached !== undefined) return cached || null;

  const liveImg = liveImgMap?.get(url);
  if (liveImg?.complete && liveImg.naturalWidth > 0 && liveImg.naturalHeight > 0) {
    try {
      const dispW = liveImg.clientWidth || liveImg.offsetWidth || 0;
      const dispH = liveImg.clientHeight || liveImg.offsetHeight || 0;
      const scale = dispW > 0 && dispH > 0 ? Math.min(1, Math.max((dispW * 2) / liveImg.naturalWidth, (dispH * 2) / liveImg.naturalHeight)) : 1;
      const c = makeCanvas(Math.max(16, Math.round(liveImg.naturalWidth * scale)), Math.max(16, Math.round(liveImg.naturalHeight * scale)));
      const g = c.getContext('2d');
      if (g) {
        g.drawImage(liveImg, 0, 0, c.width, c.height);
        const dataUrl = supportsCanvasWebpEncode() ? c.toDataURL('image/webp', 0.85) : c.toDataURL('image/png');
        cache.set(url, dataUrl);
        return dataUrl;
      }
    } catch { /* fall through to fetch */ }
  }

  try {
    if (typeof fetch !== 'function') { cache.set(url, ''); return null; }
    const res = await fetch(url);
    const dataUrl = res.ok ? (await blobToDataUrl(await res.blob())) ?? '' : '';
    cache.set(url, dataUrl);
    return dataUrl || null;
  } catch {
    cache.set(url, '');
    return null;
  }
}

function resolveRelativeAssetKey(rawUrl: string): string | null {
  if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('#') || typeof document === 'undefined' || !document.baseURI) return null;
  try { return new URL(rawUrl, document.baseURI).href; } catch { return null; }
}

export async function warmDomAssetCache(root: HTMLElement, assetCache: Map<string, string>): Promise<void> {
  const urls = new Set<string>();
  const aliases = new Map<string, string[]>();
  const liveImgMap = new Map<string, HTMLImageElement>();

  root.querySelectorAll('img').forEach(img => {
    const rawAttr = img.getAttribute('src') || '';
    const src = img.currentSrc || rawAttr;
    if (!src || src.startsWith('data:')) return;
    urls.add(src);
    liveImgMap.set(src, img);
    if (rawAttr && rawAttr !== src && !rawAttr.startsWith('data:')) {
      const list = aliases.get(src) ?? [];
      if (!list.includes(rawAttr)) list.push(rawAttr);
      aliases.set(src, list);
    }
  });

  root.querySelectorAll<HTMLElement>('[style*="url("]').forEach(node => {
    for (const m of (node.style.backgroundImage || '').matchAll(CSS_URL_RE)) {
      const u = m[2]?.trim();
      if (u && !u.startsWith('data:') && !u.startsWith('#')) urls.add(u);
    }
  });

  if (urls.size === 0) return;
  await Promise.all([...urls].map(async u => {
    const resolved = await resolveAssetToDataUrl(u, assetCache, liveImgMap);
    aliases.get(u)?.forEach(alias => assetCache.set(alias, resolved ?? ''));
  }));
}

function applyCachedAssetsToClone(clone: HTMLElement, assetCache: Map<string, string>): boolean {
  let sawUncached = false;
  const lookup = (rawUrl: string): string | undefined => {
    const direct = assetCache.get(rawUrl);
    if (direct !== undefined) return direct || undefined;
    const abs = resolveRelativeAssetKey(rawUrl);
    const byAbs = abs ? assetCache.get(abs) : undefined;
    if (byAbs !== undefined) return byAbs || undefined;
    sawUncached = true;
    return undefined;
  };

  clone.querySelectorAll('img').forEach(img => {
    if (img.style?.opacity === '0' && typeof img.remove === 'function') { img.remove(); return; }
    const src = img.getAttribute('src') || '';
    if (!src || src.startsWith('data:')) return;
    const cached = lookup(src);
    if (cached) img.setAttribute('src', cached);
    else img.removeAttribute('src');
  });

  clone.querySelectorAll<HTMLElement>('[style*="url("]').forEach(node => {
    const bg = node.style.backgroundImage;
    if (!bg) return;
    node.style.backgroundImage = bg.replace(CSS_URL_RE, (full, _q, rawUrl: string) => {
      const u = rawUrl.trim();
      if (!u || u.startsWith('data:') || u.startsWith('#')) return full;
      const cached = lookup(u);
      return cached ? `url("${cached}")` : 'none';
    });
  });
  return sawUncached;
}

export function measureUnscaledElementSize(element: HTMLElement): { width: number; height: number } {
  const offW = element.offsetWidth || element.clientWidth || 0;
  const offH = element.offsetHeight || element.clientHeight || 0;
  if (offW > 0 && offH > 0) return { width: Math.round(offW), height: Math.round(offH) };
  const rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null;
  return { width: Math.max(1, Math.round(rect?.width || 360)), height: Math.max(1, Math.round(rect?.height || 640)) };
}

function measureDescendantInUnscaledRoot(root: HTMLElement, child: HTMLElement, srcW: number, srcH: number): BoxRect | null {
  const rootRect = root.getBoundingClientRect?.() ?? null;
  const cRect = child.getBoundingClientRect?.() ?? null;
  if (rootRect && cRect && rootRect.width > 0 && rootRect.height > 0 && cRect.width > 0 && cRect.height > 0) {
    const sx = rootRect.width / srcW;
    const sy = rootRect.height / srcH;
    return { x: (cRect.left - rootRect.left) / sx, y: (cRect.top - rootRect.top) / sy, w: cRect.width / sx, h: cRect.height / sy };
  }
  const w = child.offsetWidth || child.clientWidth || parseFloat(child.style?.width || '0') || (child as unknown as { width?: number }).width || 0;
  const h = child.offsetHeight || child.clientHeight || parseFloat(child.style?.height || '0') || (child as unknown as { height?: number }).height || 0;
  if (w <= 0 || h <= 0) return null;
  let x = 0;
  let y = 0;
  for (let cur: HTMLElement | null = child; cur && cur !== root; cur = cur.offsetParent as HTMLElement | null) {
    x += cur.offsetLeft || 0;
    y += cur.offsetTop || 0;
  }
  return { x, y, w, h };
}

function detectStageBackdropUnderlay(root: HTMLElement, srcW: number, srcH: number): StageBackdropUnderlay | null {
  const backdropEl = root.querySelector?.<HTMLElement>('[data-testid="run-stage-backdrop"]');
  const img = backdropEl?.querySelector<HTMLImageElement>('img');
  if (!backdropEl || !img?.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  const backdropBox = measureDescendantInUnscaledRoot(root, backdropEl, srcW, srcH);
  if (!backdropBox || backdropBox.w <= 0 || backdropBox.h <= 0) return null;

  const stageEl = root.querySelector<HTMLElement>('[data-testid="run-stage"]') ?? backdropEl;
  const stageBox = measureDescendantInUnscaledRoot(root, stageEl, srcW, srcH) ?? backdropBox;
  let skyColor = '#E8F0E6';
  let baseBgColor = '#F4EFE6';
  let radiusPx = 10;

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const bgOf = (el: HTMLElement) => { const bg = window.getComputedStyle(el).backgroundColor; return bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : null; };
      skyColor = bgOf(backdropEl) ?? skyColor;
      const parsedRad = Number.parseFloat(window.getComputedStyle(stageEl).borderTopLeftRadius || '10');
      if (Number.isFinite(parsedRad) && parsedRad >= 0) radiusPx = parsedRad;
      const battleStageEl =
        root.querySelector<HTMLElement>('[data-testid="highlight-reel-battle-stage"]') ??
        root.querySelector<HTMLElement>('[data-testid="spectator-fx-stage"]') ??
        root;
      baseBgColor = bgOf(battleStageEl) ?? baseBgColor;
    } catch { /* ignore */ }
  }
  return { img, backdropBox, stageBox, radiusPx, skyColor, gutterColor: '#FFFDF7', baseBgColor };
}

function drawStageBackdropUnderlay(ctx: CanvasRenderingContext2D, u: StageBackdropUnderlay, srcW: number, srcH: number, targetW: number, targetH: number): void {
  const sx = targetW / Math.max(1, srcW);
  const sy = targetH / Math.max(1, srcH);
  ctx.fillStyle = u.baseBgColor;
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.fillStyle = u.gutterColor;
  ctx.fillRect(u.stageBox.x * sx, u.stageBox.y * sy, u.stageBox.w * sx, u.stageBox.h * sy);

  const [bx, by, bw, bh] = [u.backdropBox.x * sx, u.backdropBox.y * sy, u.backdropBox.w * sx, u.backdropBox.h * sy];
  const r = Math.min(u.radiusPx * Math.min(sx, sy), bw * 0.5, bh * 0.5);
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, by, bw, bh, r);
  } else {
    ctx.moveTo(bx + r, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
    ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
    ctx.arcTo(bx, by + bh, bx, by, r);
    ctx.arcTo(bx, by, bx + bw, by, r);
    ctx.closePath();
  }
  ctx.clip();
  ctx.fillStyle = u.skyColor;
  ctx.fillRect(bx, by, bw, bh);

  const natW = u.img.naturalWidth;
  const natH = u.img.naturalHeight;
  const boxAspect = bw / Math.max(1, bh);
  const wider = natW / Math.max(1, natH) > boxAspect;
  const cropW = wider ? natH * boxAspect : natW;
  const cropH = wider ? natH : natW / boxAspect;
  try { ctx.drawImage(u.img, (natW - cropW) * 0.5, (natH - cropH) * 0.5, cropW, cropH, bx, by, bw, bh); } catch { /* ignore */ }
  ctx.restore();
}

function punchStageBackdropHoleInClone(clone: HTMLElement): void {
  const backdrop = clone.querySelector?.<HTMLElement>('[data-testid="run-stage-backdrop"]');
  if (!backdrop) return;
  backdrop.querySelectorAll('img').forEach(im => (typeof im.remove === 'function' ? im.remove() : im.removeAttribute('src')));
  backdrop.querySelectorAll<HTMLElement>('[style*="url("]').forEach(n => { n.style.backgroundImage = 'none'; });
  for (let cur: HTMLElement | null = backdrop; cur; cur = cur === clone ? null : cur.parentElement) {
    if (cur.style) cur.style.backgroundColor = 'transparent';
  }
}

export function serializeElementToSvgMarkup(
  element: HTMLElement,
  cachedCss: string,
  assetCache: Map<string, string>,
  options?: { punchBackdropHole?: boolean },
): { svgMarkup: string; width: number; height: number; hasUncachedAssets: boolean } {
  const { width: srcW, height: srcH } = measureUnscaledElementSize(element);
  const clone = element.cloneNode(true) as HTMLElement;
  Object.assign(clone.style, { width: `${srcW}px`, height: `${srcH}px`, margin: '0', transform: 'none', position: 'relative', left: '0', top: '0' });

  if (typeof clone.querySelectorAll === 'function') {
    const liveSprites = element.querySelectorAll?.<HTMLCanvasElement>('canvas[data-enemy-sprite-canvas="true"]') ?? [];
    const clonedSprites = clone.querySelectorAll<HTMLCanvasElement>('canvas[data-enemy-sprite-canvas="true"]');
    for (let i = 0; i < Math.min(liveSprites.length, clonedSprites.length); i++) {
      const [live, cloned] = [liveSprites[i], clonedSprites[i]];
      if (live.width > 0 && live.height > 0 && typeof document !== 'undefined' && typeof live.toDataURL === 'function' && cloned.parentNode) {
        try {
          const img = document.createElement('img');
          img.setAttribute('src', live.toDataURL('image/png'));
          img.setAttribute('alt', '');
          const cssText = cloned.getAttribute('style');
          if (cssText) img.setAttribute('style', cssText);
          cloned.parentNode.replaceChild(img, cloned);
        } catch { cloned.remove?.(); }
      }
    }
    clone.querySelectorAll('canvas').forEach(c => c.remove?.());
  }

  if (options?.punchBackdropHole) punchStageBackdropHoleInClone(clone);
  const hasUncachedAssets = applyCachedAssetsToClone(clone, assetCache);
  const xhtml = new XMLSerializer().serializeToString(clone).replace(INVALID_XML_RE, '');
  const svgMarkup =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${srcW}" height="${srcH}" viewBox="0 0 ${srcW} ${srcH}">` +
    `<style><![CDATA[${cachedCss}]]></style><foreignObject x="0" y="0" width="${srcW}" height="${srcH}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${srcW}px;height:${srcH}px;margin:0;padding:0;overflow:hidden;">${xhtml}</div></foreignObject></svg>`;
  return { svgMarkup, width: srcW, height: srcH, hasUncachedAssets };
}

function drawAlphaCanvas(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, dx: number, dy: number, dw: number, dh: number, alpha: number): boolean {
  try {
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.drawImage(src, dx, dy, dw, dh);
    ctx.restore();
    return true;
  } catch {
    try { ctx.restore(); } catch { /* ignore */ }
    return false;
  }
}

function forEachVisibleFxCanvas(
  element: HTMLElement, srcW: number, srcH: number, targetW: number, targetH: number,
  cb: (src: HTMLCanvasElement, dx: number, dy: number, dw: number, dh: number, alpha: number) => void,
): void {
  if (typeof element.querySelectorAll !== 'function') return;
  for (const src of Array.from(element.querySelectorAll('canvas'))) {
    if (src.width <= 0 || src.height <= 0 || src.getAttribute?.('data-enemy-sprite-canvas') === 'true') continue;
    let alpha = 1;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        const cs = window.getComputedStyle(src);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const op = Number.parseFloat(cs.opacity);
        if (Number.isFinite(op)) { if (op <= 0) continue; alpha = Math.max(0, Math.min(1, op)); }
      } catch { /* ignore */ }
    }
    const box = measureDescendantInUnscaledRoot(element, src, srcW, srcH);
    if (box && box.w > 0 && box.h > 0) {
      cb(src, (box.x / srcW) * targetW, (box.y / srcH) * targetH, (box.w / srcW) * targetW, (box.h / srcH) * targetH, alpha);
    }
  }
}

function snapshotLiveCanvasesIntoPool(
  element: HTMLElement, srcW: number, srcH: number, targetW: number, targetH: number, pool: HTMLCanvasElement[],
): SnapshotCanvasEntry[] {
  const out: SnapshotCanvasEntry[] = [];
  forEachVisibleFxCanvas(element, srcW, srcH, targetW, targetH, (src, dx, dy, dw, dh, alpha) => {
    let copy = pool[out.length];
    if (!copy && typeof document !== 'undefined') pool.push((copy = document.createElement('canvas')));
    if (!copy) return;
    if (copy.width !== src.width) copy.width = src.width;
    if (copy.height !== src.height) copy.height = src.height;
    const g = copy.getContext('2d');
    if (!g) return;
    try {
      g.clearRect(0, 0, copy.width, copy.height);
      g.drawImage(src, 0, 0);
      out.push({ canvas: copy, dx, dy, dw, dh, alpha });
    } catch { /* ignore tainted canvas */ }
  });
  return out;
}

export function compositeLiveCanvases(
  element: HTMLElement, ctx: CanvasRenderingContext2D, srcW: number, srcH: number, targetW: number, targetH: number,
): number {
  let drawn = 0;
  forEachVisibleFxCanvas(element, srcW, srcH, targetW, targetH, (src, dx, dy, dw, dh, alpha) => {
    if (drawAlphaCanvas(ctx, src, dx, dy, dw, dh, alpha)) drawn += 1;
  });
  return drawn;
}

function paintCompositedFrame(
  ctx: CanvasRenderingContext2D, img: HTMLImageElement, underlay: StageBackdropUnderlay | null,
  srcW: number, srcH: number, targetW: number, targetH: number,
  snapshots: SnapshotCanvasEntry[] | null, fallbackElement?: HTMLElement,
): boolean {
  try {
    if (underlay) drawStageBackdropUnderlay(ctx, underlay, srcW, srcH, targetW, targetH);
    else ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    if (snapshots) snapshots.forEach(s => drawAlphaCanvas(ctx, s.canvas, s.dx, s.dy, s.dw, s.dh, s.alpha));
    else if (fallbackElement) compositeLiveCanvases(fallbackElement, ctx, srcW, srcH, targetW, targetH);
    return true;
  } catch {
    return false;
  }
}

export async function rasterizeElementToCanvas(
  element: HTMLElement, ctx: CanvasRenderingContext2D, targetW: number, targetH: number,
  cachedCss: string, assetCache: Map<string, string>, options?: RasterizeElementOptions,
): Promise<boolean> {
  if (!options?.skipAssetWarm) await warmDomAssetCache(element, assetCache);
  const { width: srcW, height: srcH } = measureUnscaledElementSize(element);
  const underlay = detectStageBackdropUnderlay(element, srcW, srcH);
  const snapshots = options?.canvasPool ? snapshotLiveCanvasesIntoPool(element, srcW, srcH, targetW, targetH, options.canvasPool) : null;
  const { svgMarkup, hasUncachedAssets } = serializeElementToSvgMarkup(element, cachedCss, assetCache, { punchBackdropHole: Boolean(underlay) });
  if (hasUncachedAssets) options?.onUncachedAssets?.();

  return new Promise<boolean>(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(paintCompositedFrame(ctx, img, underlay, srcW, srcH, targetW, targetH, snapshots, element));
    img.onerror = () => resolve(false);
    img.src = fastEncodeSvgDataUrl(svgMarkup);
  });
}

export async function captureElementPngBlob(element: HTMLElement, width?: number, height?: number): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof XMLSerializer === 'undefined') return null;
  const unscaled = measureUnscaledElementSize(element);
  const targetW = width ?? Math.max(unscaled.width * 2, DEFAULT_W);
  const targetH = height ?? Math.max(unscaled.height * 2, Math.round((targetW * unscaled.height) / Math.max(1, unscaled.width)));
  const canvas = makeCanvas(targetW, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const styleCollector = createPrunedStyleCollector(element);
  const ok = await rasterizeElementToCanvas(element, ctx, targetW, targetH, styleCollector.getCss(), new Map());
  styleCollector.disconnect();
  if (!ok) return null;
  return new Promise<Blob | null>(resolve => { try { canvas.toBlob(b => resolve(b), 'image/png'); } catch { resolve(null); } });
}

export async function deliverVideoBlob(blob: Blob, mimeType: string, fileBaseName: string, framesCaptured: number): Promise<HighlightVideoResult> {
  const fileName = `${fileBaseName.replace(/[^a-zA-Z0-9_-]/g, '-')}.${mimeType.includes('mp4') ? 'mp4' : 'webm'}`;
  const base = { supported: Platform.OS === 'web', mimeType, framesCaptured, blob };
  if (Platform.OS !== 'web') {
    return {
      ok: false, ...base, supported: false, channel: 'unsupported',
      message: 'Video file downloads are available on Web — tap Share Link to share this replay on mobile!',
    };
  }
  if (typeof File !== 'undefined') {
    const shareRes = await tryWebShare({ title: 'TrioEvo Highlight Reel', text: 'Check out my TrioEvo Highlight Reel!', file: new File([blob], fileName, { type: mimeType }) });
    if (shareRes === 'shared') return { ok: true, ...base, channel: 'web_share_file', message: 'Shared highlight video!' };
    if (shareRes === 'cancelled') return { ok: false, ...base, channel: 'cancelled', message: 'Video share cancelled.' };
  }
  return downloadBlobWeb(blob, fileName, 1000)
    ? { ok: true, ...base, channel: 'download', message: `Saved ${fileName}!` }
    : { ok: false, ...base, channel: 'failed', message: 'Could not save highlight video on this browser.' };
}

export function startLiveElementVideoRecording(options: LiveElementRecordingOptions): LiveElementRecordingHandle | null {
  const mimeType = detectSupportedVideoMimeType();
  if (!mimeType || !isOnDeviceVideoCaptureSupported()) return null;

  const targetW = options.width ?? DEFAULT_W;
  const targetH = options.height ?? DEFAULT_H;
  const fps = Math.max(12, Math.min(MAX_CAPTURE_FPS, options.fps ?? DEFAULT_FPS));
  const frameIntervalMs = 1000 / fps;

  const canvas = makeCanvas(targetW, targetH) as HTMLCanvasElement & { captureStream: (rate?: number) => MediaStream };
  const ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1C1917';
  ctx.fillRect(0, 0, targetW, targetH);

  const supportsReqFrame =
    typeof (globalThis as { CanvasCaptureMediaStreamTrack?: { prototype?: { requestFrame?: unknown } } })
      .CanvasCaptureMediaStreamTrack?.prototype?.requestFrame === 'function';
  const videoStream = canvas.captureStream(supportsReqFrame ? 0 : fps);
  const videoTrack = (videoStream.getVideoTracks()[0] ?? null) as (MediaStreamTrack & { requestFrame?: () => void }) | null;
  const useManualReqFrame = Boolean(supportsReqFrame && typeof videoTrack?.requestFrame === 'function');
  const audioTap = chip.tapAudioStream();
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(
      new MediaStream([...videoStream.getVideoTracks(), ...(audioTap ? audioTap.stream.getAudioTracks() : [])]),
      { mimeType, videoBitsPerSecond: 5_500_000 },
    );
  } catch {
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
    return null;
  }

  recorder.ondataavailable = ev => { if (ev.data?.size > 0) chunks.push(ev.data); };
  let resolveStop!: (blob: Blob) => void;
  let stopSettled = false;
  const finishStop = () => { if (!stopSettled) { stopSettled = true; resolveStop(new Blob(chunks, { type: mimeType })); } };
  const stopPromise = new Promise<Blob>(resolve => { resolveStop = resolve; recorder.onstop = finishStop; recorder.onerror = finishStop; });

  const styleCollector = createPrunedStyleCollector(options.element);
  const assetCache = new Map<string, string>();
  const freeCanvasPools: HTMLCanvasElement[][] = Array.from({ length: MAX_IN_FLIGHT_FRAMES }, () => []);
  interface PipelineEntry {
    ready: boolean; ok: boolean; img: HTMLImageElement | null;
    srcW: number; srcH: number; underlay: StageBackdropUnderlay | null;
    snapshots: SnapshotCanvasEntry[]; pool: HTMLCanvasElement[]; donePromise: Promise<void>;
  }
  const pipelineQueue: PipelineEntry[] = [];
  let [lastMarkup, lastDecodedImg]: [string | null, HTMLImageElement | null] = [null, null];
  let [active, allowFlush, finalized, warmingAssets] = [true, true, false, false];
  let framesCaptured = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingRaf: number | null = null;
  let nextDueTs = -Infinity;

  const nowTs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
  const triggerAssetWarm = () => {
    if (warmingAssets || !active) return;
    warmingAssets = true;
    styleCollector.scanSubtree(options.element);
    void warmDomAssetCache(options.element, assetCache).finally(() => { warmingAssets = false; });
  };
  const pushVideoFrame = () => {
    if (useManualReqFrame && typeof videoTrack?.requestFrame === 'function') { try { videoTrack.requestFrame(); } catch { /* ignore */ } }
  };

  const flushPipelineQueue = () => {
    while (pipelineQueue.length > 0 && pipelineQueue[0].ready) {
      const h = pipelineQueue.shift()!;
      if (allowFlush && h.ok && h.img && paintCompositedFrame(ctx, h.img, h.underlay, h.srcW, h.srcH, targetW, targetH, h.snapshots)) {
        pushVideoFrame();
        framesCaptured += 1;
        options.onFrame?.(framesCaptured);
      }
      freeCanvasPools.push(h.pool);
    }
  };

  const submitFrame = (submitTs?: number) => {
    if (!active || pipelineQueue.length >= MAX_IN_FLIGHT_FRAMES || typeof Image === 'undefined') return;
    const t = submitTs ?? nowTs();
    nextDueTs = Number.isFinite(nextDueTs) ? Math.max(t + frameIntervalMs * 0.25, nextDueTs + frameIntervalMs) : t + frameIntervalMs;
    const pool = freeCanvasPools.pop() ?? [];
    const { width: srcW, height: srcH } = measureUnscaledElementSize(options.element);
    const underlay = detectStageBackdropUnderlay(options.element, srcW, srcH);
    const snapshots = snapshotLiveCanvasesIntoPool(options.element, srcW, srcH, targetW, targetH, pool);
    const { svgMarkup, hasUncachedAssets } = serializeElementToSvgMarkup(options.element, styleCollector.getCss(), assetCache, { punchBackdropHole: Boolean(underlay) });
    if (hasUncachedAssets) triggerAssetWarm();

    if (svgMarkup === lastMarkup && lastDecodedImg) {
      pipelineQueue.push({ ready: true, ok: true, img: lastDecodedImg, srcW, srcH, underlay, snapshots, pool, donePromise: Promise.resolve() });
      flushPipelineQueue();
      return;
    }
    let resolveDone!: () => void;
    const entry: PipelineEntry = { ready: false, ok: false, img: null, srcW, srcH, underlay, snapshots, pool, donePromise: new Promise<void>(r => { resolveDone = r; }) };
    pipelineQueue.push(entry);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { entry.ready = true; entry.ok = true; entry.img = img; lastMarkup = svgMarkup; lastDecodedImg = img; flushPipelineQueue(); resolveDone(); };
    img.onerror = () => { entry.ready = true; flushPipelineQueue(); resolveDone(); };
    img.src = fastEncodeSvgDataUrl(svgMarkup);
  };

  const scheduleLoop = () => {
    if (!active) return;
    if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
      const tick = (ts: number) => {
        pendingRaf = null;
        if (!active) return;
        const t = Number.isFinite(ts) ? ts : nowTs();
        if (pipelineQueue.length < MAX_IN_FLIGHT_FRAMES && (!Number.isFinite(nextDueTs) || t >= nextDueTs - frameIntervalMs * 0.25)) submitFrame(t);
        if (active) pendingRaf = requestAnimationFrame(tick);
      };
      pendingRaf = requestAnimationFrame(tick);
      return;
    }
    const step = () => {
      pendingTimer = null;
      if (!active) return;
      if (pipelineQueue.length < MAX_IN_FLIGHT_FRAMES) submitFrame();
      if (active) pendingTimer = setTimeout(step, Math.max(8, Math.round(frameIntervalMs)));
    };
    step();
  };

  const stopTracks = () => {
    lastMarkup = null;
    lastDecodedImg = null;
    styleCollector.disconnect();
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
  };
  const stopScheduledLoop = () => {
    if (pendingRaf !== null && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(pendingRaf); pendingRaf = null; }
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
  };
  const stopRecorder = () => {
    active = false;
    stopScheduledLoop();
    if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { finishStop(); } }
    else finishStop();
  };

  try {
    recorder.start(250);
  } catch {
    stopTracks();
    return null;
  }
  void warmDomAssetCache(options.element, assetCache).then(() => { if (active) { submitFrame(); scheduleLoop(); } });

  return {
    getFrameCount: () => framesCaptured,
    refreshAssets: triggerAssetWarm,
    cancel: () => {
      if (finalized) return;
      finalized = true;
      allowFlush = false;
      stopRecorder();
      stopTracks();
    },
    stopAndExport: async (): Promise<HighlightVideoResult> => {
      if (finalized) return { ok: false, supported: true, channel: 'cancelled', framesCaptured, message: 'Recording already closed.' };
      finalized = true;
      active = false;
      stopScheduledLoop();
      if (pipelineQueue.length > 0) {
        await Promise.race([Promise.all(pipelineQueue.map(e => e.donePromise)), new Promise<void>(r => setTimeout(r, 1500))]);
      }
      allowFlush = false;
      if (framesCaptured === 0) {
        const ok = await rasterizeElementToCanvas(options.element, ctx, targetW, targetH, styleCollector.getCss(), assetCache, {
          canvasPool: freeCanvasPools.pop() ?? [],
        }).catch(() => false);
        if (ok) { pushVideoFrame(); framesCaptured += 1; }
      }
      stopRecorder();
      const blob = await stopPromise;
      stopTracks();
      if (blob.size === 0) return { ok: false, supported: true, mimeType, channel: 'failed', framesCaptured, message: 'Captured clip was empty.' };
      if (options.skipDelivery) return { ok: true, supported: true, mimeType, channel: 'download', framesCaptured, blob, message: 'Highlight video recorded!' };
      return deliverVideoBlob(blob, mimeType, options.fileBaseName ?? 'trioevo-highlight-reel', framesCaptured);
    },
  };
}
