/**
 * Turns a piece of the screen into a picture you can share or save (web). The browser draws a copy of the element from
 * an SVG, which may not load anything, so every picture the element uses is written into the copy first.
 */
import { Platform, Share } from 'react-native';
import { blobToDataUrl, downloadBlobWeb, tryWebShare } from './webDelivery';

const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const CSS_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/g;

const dataUrl = async (url: string, cache: Map<string, string>): Promise<string> => {
  if (!url || url.startsWith('data:') || url.startsWith('#')) return url;
  const full = new URL(url, document.baseURI).href;
  const had = cache.get(full);
  if (had !== undefined) return had;
  let out = '';
  try { const res = await fetch(full); if (res.ok) out = (await blobToDataUrl(await res.blob())) ?? ''; } catch { /* leave it out of the photo */ }
  cache.set(full, out);
  return out;
};

const inlineUrls = async (css: string, cache: Map<string, string>): Promise<string> => {
  const urls = [...css.matchAll(CSS_URL)].map(m => m[2].trim());
  const got = new Map(await Promise.all(urls.map(async u => [u, await dataUrl(u, cache)] as const)));
  return css.replace(CSS_URL, (_all, _q, u: string) => `url("${got.get(u.trim()) ?? ''}")`);
};

/** The page's own rules. Another site's sheet (Google Fonts) cannot be read, which is why words are drawn apart. */
function pageCss(): string {
  const rules = ['*,*::before,*::after{box-sizing:border-box}'];
  for (const sheet of [...document.styleSheets]) {
    try { rules.push(...[...sheet.cssRules].map(r => r.cssText).filter(t => !/^@(font-face|import)/.test(t))); } catch { /* another site's */ }
  }
  return rules.join('\n').replace(/\]\]>/g, ']]&gt;');
}

interface Word { text: string; x: number; y: number; font: string; color: string; shadow: string }

/**
 * Where every word stands, in the photo's own pixels. The SVG cannot use the page's fonts, but the canvas can, so the
 * words are left out of the copy and drawn on top.
 */
function wordsIn(element: HTMLElement, width: number): Word[] {
  const box = element.getBoundingClientRect(), scale = width / box.width, zoom = width / element.offsetWidth;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), words: Word[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('svg')) continue;
    const css = getComputedStyle(parent), px = parseFloat(css.fontSize) * zoom;
    for (const m of (node.textContent ?? '').matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      // The first word on a new line: Safari counts the empty end of the line above too, so only the part with ink.
      const r = [...range.getClientRects()].find(x => x.width > 0);
      if (r) words.push({ text: m[0], x: (r.left - box.left) * scale, y: (r.top + r.height / 2 - box.top) * scale, font: `${css.fontWeight} ${px}px ${css.fontFamily}`, color: css.color, shadow: css.textShadow });
    }
  }
  return words;
}

function drawWords(ctx: CanvasRenderingContext2D, words: readonly Word[], zoom: number): void {
  for (const w of words) {
    ctx.save();
    ctx.font = w.font;
    ctx.fillStyle = w.color;
    const m = ctx.measureText(w.text), y = w.y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    const shade = /^(rgba?\([^)]*\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/.exec(w.shadow);
    if (shade) { ctx.shadowColor = shade[1]; ctx.shadowOffsetX = Number(shade[2]) * zoom; ctx.shadowOffsetY = Number(shade[3]) * zoom; ctx.shadowBlur = Number(shade[4]) * zoom; }
    ctx.fillText(w.text, w.x, y);
    ctx.restore();
  }
}

export async function takePhoto(element: HTMLElement, width: number, height: number, background: string): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof XMLSerializer === 'undefined') return null;
  const w = element.offsetWidth, h = element.offsetHeight;
  if (!w || !h) return null;
  const cache = new Map<string, string>();
  const clone = element.cloneNode(true) as HTMLElement;
  Object.assign(clone.style, { width: `${w}px`, height: `${h}px`, margin: '0', transform: 'none' });
  // The copy has other fonts, so its boxes would come out other sizes: each keeps the size it has on screen.
  const live = [...element.querySelectorAll<HTMLElement>('div')], copy = [...clone.querySelectorAll<HTMLElement>('div')];
  live.forEach((el, i) => { if (!el.closest('svg')) Object.assign(copy[i].style, { width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, maxWidth: 'none', flex: 'none' }); });
  const words = wordsIn(element, width), css = pageCss();
  await Promise.all([
    ...[...clone.querySelectorAll('img')].map(async img => {
      // React Native Web keeps an unseen copy of each picture for its alt text; the seen one is a CSS background.
      if (img.style.opacity === '0') { img.remove(); return; }
      img.src = await dataUrl(img.getAttribute('src') ?? '', cache);
      img.removeAttribute('srcset');
    }),
    ...[...clone.querySelectorAll<SVGImageElement>('image')].map(async img => {
      const src = img.getAttribute('href') ?? img.getAttribute('xlink:href');
      if (src) { img.setAttribute('href', await dataUrl(src, cache)); img.removeAttribute('xlink:href'); }
    }),
    ...[...clone.querySelectorAll<HTMLElement>('[style*="url("]')].map(async node => {
      if (node.style.backgroundImage.includes('url(')) node.style.backgroundImage = await inlineUrls(node.style.backgroundImage, cache);
    }),
  ]);
  const xhtml = new XMLSerializer().serializeToString(clone).replace(BAD_XML, '');
  // The copy is made bigger by CSS, never by the SVG's viewBox: Safari leaves everything positioned inside a
  // foreignObject at its own size, so the whole scene ended up small in the top left corner.
  const bigger = `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;transform-origin:0 0;transform:scale(${width / w},${height / h})">${xhtml}</div>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><style><![CDATA[${css} *{color:transparent !important;text-shadow:none !important}]]></style><foreignObject width="${width}" height="${height}">${bigger}</foreignObject></svg>`;
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  // Safari can decode the picture before its embedded images are ready: a second draw a moment later has them.
  ctx.drawImage(picture, 0, 0, width, height);
  await new Promise(r => { setTimeout(r, 60); });
  ctx.drawImage(picture, 0, 0, width, height);
  drawWords(ctx, words, width / w);
  return new Promise(resolve => { canvas.toBlob(resolve, 'image/png'); });
}

export interface PhotoWords { title: string; text: string; fileName: string }

/** Captures a React Native view ref into a temporary PNG `file://` URI on iOS/Android via `react-native-view-shot`. */
export async function takeNativePhoto(
  viewRef: unknown,
  width: number,
  height: number,
): Promise<string | null> {
  if (Platform.OS === 'web' || !viewRef) return null;
  try {
    const mod = require('react-native-view-shot') as {
      captureRef?: (target: unknown, opts?: Record<string, unknown>) => Promise<string>;
    };
    if (typeof mod.captureRef !== 'function') return null;
    const uri = await mod.captureRef(viewRef, {
      format: 'png',
      quality: 1,
      width,
      height,
      result: 'tmpfile',
    });
    return typeof uri === 'string' && uri.length > 0 ? uri : null;
  } catch {
    return null;
  }
}

export const savePhoto = (blob: Blob, words: PhotoWords): string =>
  downloadBlobWeb(blob, words.fileName, 10_000) ? 'Saved!' : 'Could not save it. Try a screenshot.';

/** The phone's own share sheet when there is one, otherwise the file is saved. Says what happened. */
export async function sharePhoto(blob: Blob | null, words: PhotoWords, nativeUri?: string): Promise<string | null> {
  if (Platform.OS !== 'web') {
    const res = await Share.share(
      nativeUri
        ? { title: words.title, message: words.text, url: nativeUri }
        : { title: words.title, message: words.text },
    );
    return res.action === Share.sharedAction ? 'Shared!' : null;
  }
  if (!blob) return 'Could not share it. Try a screenshot.';
  const file = typeof File !== 'undefined' ? new File([blob], words.fileName, { type: 'image/png' }) : undefined;
  const out = file ? await tryWebShare({ title: words.title, text: words.text, file }) : 'unavailable';
  if (out === 'shared') return 'Shared!';
  return out === 'cancelled' ? null : savePhoto(blob, words);
}
