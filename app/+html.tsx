import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

const TRIOEVO_CRAFT_CSS = `
:root {
  color-scheme: light;
}
html, body {
  background-color: #F3EAD8;
  color: #362920;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
button, [role="button"] {
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
:where(a, button, input, select, textarea, summary, [tabindex], [role="button"]):focus-visible {
  outline: 2px solid #2A2420;
  outline-offset: 3px;
}
.paper-sticker-outline {
  filter:
    drop-shadow(2px 0 0 #FBF8F1)
    drop-shadow(-2px 0 0 #FBF8F1)
    drop-shadow(0 2px 0 #FBF8F1)
    drop-shadow(0 -2px 0 #FBF8F1)
    drop-shadow(1.5px 1.5px 0 #FBF8F1)
    drop-shadow(-1.5px 1.5px 0 #FBF8F1)
    drop-shadow(1.5px -1.5px 0 #FBF8F1)
    drop-shadow(-1.5px -1.5px 0 #FBF8F1)
    drop-shadow(0 3px 4px rgba(54, 41, 32, 0.24));
}
.paper-shadow-soft {
  box-shadow:
    0 4px 10px rgba(54, 41, 32, 0.14),
    0 1px 2px rgba(54, 41, 32, 0.1);
}
.paper-hover-lift {
  translate: 0 0;
}
@media (hover: hover) and (pointer: fine) {
  @media (prefers-reduced-motion: no-preference) {
    .paper-hover-lift {
      transition: translate 120ms cubic-bezier(0.33, 1, 0.68, 1);
    }
    .paper-hover-lift:hover {
      translate: 0 -2px;
    }
  }
}
@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  ::view-transition-group(*),
  ::view-transition-old(*),
  ::view-transition-new(*) {
    animation: none !important;
  }
}
`.trim();

const CRAZYGAMES_SDK_URL = "https://sdk.crazygames.com/crazygames-sdk-v3.js";

/**
 * CrazyGames inline head bootstrap (only emitted when EXPO_PUBLIC_DISTRIBUTION === "crazygames"):
 * 1. Subpath History Guard: locks window.location.pathname to the initial subpath so Expo Router
 *    calls to history.pushState/replaceState("/") never break relative ./_expo/ or ./assets/ URLs.
 * 2. Packed Asset Runtime Resolver: intercepts packed asset URIs across <img>, new Image(),
 *    SVG <image>, CSS backgroundImage/maskImage/WebkitMaskImage/borderImageSource, and fetch(),
 *    loading cg-packs/*.pack on demand via Blob + URL.createObjectURL with zero 404s.
 */
// eslint-disable-next-line trioevo-copy/no-set-term -- inline CrazyGames bootstrap JS (new Set() / Map.set())
const CRAZYGAMES_BOOTSTRAP_JS = String.raw`
(function () {
  if (typeof window === 'undefined') return;

  // 1. Subpath History Guard
  var initHref = window.location.href;
  var initUrl = new URL(initHref);
  var initPath = initUrl.pathname;
  var baseUrl = new URL('./', initHref).href;
  window.__CG_BASE_URL__ = baseUrl;
  window.__CG_INIT_PATH__ = initPath;

  function guardHistoryUrl(url) {
    if (url === undefined || url === null || url === '') {
      return initPath + window.location.search + window.location.hash;
    }
    try {
      var target = new URL(String(url), window.location.href);
      if (target.origin !== initUrl.origin || target.pathname !== initPath) {
        var search = target.search || window.location.search;
        var hash = target.hash || '';
        return initPath + search + hash;
      }
      return target.pathname + target.search + target.hash;
    } catch (_e) {
      return initPath + window.location.search + window.location.hash;
    }
  }

  if (window.history) {
    var origPush = window.history.pushState;
    var origReplace = window.history.replaceState;
    if (typeof origPush === 'function') {
      window.history.pushState = function (state, title, url) {
        return origPush.call(this, state, title, guardHistoryUrl(url));
      };
    }
    if (typeof origReplace === 'function') {
      window.history.replaceState = function (state, title, url) {
        return origReplace.call(this, state, title, guardHistoryUrl(url));
      };
    }
  }

  // 2. Packed Asset Runtime Resolver
  var origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  var packFiles = [];
  var packKeys = [];
  var packEntries = new Map();
  var packPromises = new Map();
  var loadedPacks = new Set();
  var blobCache = new Map();
  var blobUrlCache = new Map();

  function mimeFor(key) {
    var dot = key.lastIndexOf('.');
    var ext = dot !== -1 ? key.slice(dot + 1).toLowerCase() : '';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'png') return 'image/png';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'svg') return 'image/svg+xml';
    if (ext === 'gif') return 'image/gif';
    return 'application/octet-stream';
  }

  function registerPacks(manifest) {
    if (!manifest || !Array.isArray(manifest.packs)) return;
    for (var i = 0; i < manifest.packs.length; i++) {
      var group = manifest.packs[i];
      if (!Array.isArray(group) || group.length < 3) continue;
      var fileName = group[0];
      var prefix = group[1] || '';
      var items = group[2];
      var packIdx = packFiles.length;
      packFiles.push(fileName);
      var keys = [];
      packKeys.push(keys);
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        var key = prefix + it[0];
        packEntries.set(key, [packIdx, it[1], it[2]]);
        keys.push(key);
      }
    }
  }
  window.__CG_REGISTER_PACKS__ = registerPacks;

  function matchPackedKey(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string' || packEntries.size === 0) return null;
    var s = rawUrl.trim();
    if (!s || s.indexOf('blob:') === 0 || s.indexOf('data:') === 0 || s.indexOf('javascript:') === 0) {
      return null;
    }
    var q = s.indexOf('?');
    if (q !== -1) s = s.slice(0, q);
    var h = s.indexOf('#');
    if (h !== -1) s = s.slice(0, h);
    var direct = s.indexOf('./') === 0 ? s.slice(2) : s.indexOf('/') === 0 ? s.slice(1) : s;
    if (packEntries.has(direct)) return direct;
    if (s.indexOf(baseUrl) === 0) {
      var rel = s.slice(baseUrl.length);
      if (packEntries.has(rel)) return rel;
    }
    var idx = s.indexOf('/assets/');
    if (idx !== -1) {
      var sub = s.slice(idx + 1);
      if (packEntries.has(sub)) return sub;
    }
    return null;
  }

  function ensurePack(packIdx) {
    if (loadedPacks.has(packIdx)) return Promise.resolve();
    var existing = packPromises.get(packIdx);
    if (existing) return existing;
    if (!origFetch) return Promise.reject(new Error('fetch unavailable'));
    var packUrl = baseUrl + 'cg-packs/' + packFiles[packIdx];
    var p = origFetch(packUrl)
      .then(function (res) {
        if (!res.ok) throw new Error('Pack HTTP ' + res.status + ': ' + packUrl);
        return res.arrayBuffer();
      })
      .then(function (buf) {
        var keys = packKeys[packIdx];
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          var meta = packEntries.get(k);
          if (!meta) continue;
          var slice = new Uint8Array(buf, meta[1], meta[2]);
          blobCache.set(k, new Blob([slice], { type: mimeFor(k) }));
        }
        loadedPacks.add(packIdx);
      })
      .catch(function (err) {
        packPromises.delete(packIdx);
        throw err;
      });
    packPromises.set(packIdx, p);
    return p;
  }

  function resolveBlob(key) {
    var cached = blobCache.get(key);
    if (cached) return Promise.resolve(cached);
    var meta = packEntries.get(key);
    if (!meta) return Promise.reject(new Error('Unknown packed asset: ' + key));
    return ensurePack(meta[0]).then(function () {
      var b = blobCache.get(key);
      if (!b) throw new Error('Missing unpacked blob: ' + key);
      return b;
    });
  }

  function getOrCreateBlobUrl(key) {
    var existing = blobUrlCache.get(key);
    if (existing) return existing;
    var b = blobCache.get(key);
    if (!b) return null;
    var u = URL.createObjectURL(b);
    blobUrlCache.set(key, u);
    return u;
  }

  function resolveBlobUrl(key) {
    var fast = getOrCreateBlobUrl(key);
    if (fast) return Promise.resolve(fast);
    return resolveBlob(key).then(function () {
      var u = getOrCreateBlobUrl(key);
      if (!u) throw new Error('Unable to create blob URL: ' + key);
      return u;
    });
  }

  window.__CG_PACKS__ = {
    entryCount: function () { return packEntries.size; },
    packCount: function () { return packFiles.length; },
    loadedPackCount: function () { return loadedPacks.size; },
    loadedBlobCount: function () { return blobUrlCache.size; },
    isPacked: function (url) { return matchPackedKey(url) !== null; },
    resolveUrl: function (url) {
      var k = matchPackedKey(url);
      return k ? resolveBlobUrl(k) : Promise.resolve(url);
    },
  };

  // 2a. Patch window.fetch for packed assets (e.g. photo capture / direct fetch)
  if (origFetch) {
    window.fetch = function (input, init) {
      var raw = typeof input === 'string'
        ? input
        : input && typeof input === 'object' && typeof input.url === 'string'
          ? input.url
          : '';
      var key = raw ? matchPackedKey(raw) : null;
      if (key) {
        return resolveBlob(key).then(function (blob) {
          return new Response(blob, {
            status: 200,
            statusText: 'OK',
            headers: { 'Content-Type': blob.type || mimeFor(key) },
          });
        });
      }
      return origFetch(input, init);
    };
  }

  // 2b. Patch HTMLImageElement.prototype.src (covers new Image().src and direct el.src =)
  var imgProto = typeof HTMLImageElement !== 'undefined' ? HTMLImageElement.prototype : null;
  var origImgSrcDesc = imgProto ? Object.getOwnPropertyDescriptor(imgProto, 'src') : null;
  if (imgProto && origImgSrcDesc && origImgSrcDesc.set) {
    Object.defineProperty(imgProto, 'src', {
      configurable: true,
      enumerable: origImgSrcDesc.enumerable,
      get: origImgSrcDesc.get,
      set: function (val) {
        var seq = (this.__cgSrcSeq || 0) + 1;
        this.__cgSrcSeq = seq;
        var key = matchPackedKey(val);
        if (!key) {
          origImgSrcDesc.set.call(this, val);
          return;
        }
        var fast = getOrCreateBlobUrl(key);
        if (fast) {
          origImgSrcDesc.set.call(this, fast);
          return;
        }
        var el = this;
        resolveBlobUrl(key).then(
          function (blobUrl) {
            if (el.__cgSrcSeq === seq) origImgSrcDesc.set.call(el, blobUrl);
          },
          function () {
            if (el.__cgSrcSeq === seq) {
              try { el.dispatchEvent(new Event('error')); } catch (_e) {}
            }
          }
        );
      },
    });
  }

  // CSS url(...) rewriting helper
  var CSS_URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
  function inspectCssUrls(value) {
    if (!value || typeof value !== 'string' || value.indexOf('url(') === -1 || packEntries.size === 0) {
      return null;
    }
    var needed = [];
    var hasPacked = false;
    CSS_URL_RE.lastIndex = 0;
    var m;
    while ((m = CSS_URL_RE.exec(value)) !== null) {
      var k = matchPackedKey(m[2]);
      if (k) {
        hasPacked = true;
        if (!getOrCreateBlobUrl(k)) needed.push(k);
      }
    }
    if (!hasPacked) return null;
    var build = function () {
      return value.replace(CSS_URL_RE, function (full, _q, raw) {
        var k = matchPackedKey(raw);
        if (!k) return full;
        var u = getOrCreateBlobUrl(k);
        return u ? 'url("' + u + '")' : full;
      });
    };
    if (needed.length === 0) return { ready: true, value: build() };
    return { ready: false, keys: needed, build: build };
  }

  // 2c. Patch Element.prototype.setAttribute / setAttributeNS / removeAttribute
  //     (covers React <img src>, SVG <image href / xlink:href>, and inline style attributes)
  var elProto = typeof Element !== 'undefined' ? Element.prototype : null;
  if (elProto) {
    var origSetAttr = elProto.setAttribute;
    var origSetAttrNS = elProto.setAttributeNS;
    var origRemoveAttr = elProto.removeAttribute;

    elProto.removeAttribute = function (name) {
      var lower = String(name).toLowerCase();
      if (this.tagName === 'IMG' && lower === 'src') {
        this.__cgSrcSeq = (this.__cgSrcSeq || 0) + 1;
      } else if (lower === 'href' || lower === 'xlink:href') {
        this.__cgHrefSeq = (this.__cgHrefSeq || 0) + 1;
      }
      return origRemoveAttr.call(this, name);
    };

    elProto.setAttribute = function (name, value) {
      var lower = String(name).toLowerCase();
      if (this.tagName === 'IMG' && lower === 'src') {
        var seq = (this.__cgSrcSeq || 0) + 1;
        this.__cgSrcSeq = seq;
        var key = matchPackedKey(value);
        if (!key) return origSetAttr.call(this, name, value);
        var fast = getOrCreateBlobUrl(key);
        if (fast) return origSetAttr.call(this, name, fast);
        var imgEl = this;
        resolveBlobUrl(key).then(
          function (blobUrl) {
            if (imgEl.__cgSrcSeq === seq) origSetAttr.call(imgEl, name, blobUrl);
          },
          function () {
            if (imgEl.__cgSrcSeq === seq) {
              try { imgEl.dispatchEvent(new Event('error')); } catch (_e) {}
            }
          }
        );
        return;
      }
      if (
        (this.localName === 'image' || this.tagName === 'image' || this.tagName === 'IMAGE') &&
        (lower === 'href' || lower === 'xlink:href')
      ) {
        var hSeq = (this.__cgHrefSeq || 0) + 1;
        this.__cgHrefSeq = hSeq;
        var hKey = matchPackedKey(value);
        if (!hKey) return origSetAttr.call(this, name, value);
        var hFast = getOrCreateBlobUrl(hKey);
        if (hFast) return origSetAttr.call(this, name, hFast);
        var svgImg = this;
        resolveBlobUrl(hKey).then(function (blobUrl) {
          if (svgImg.__cgHrefSeq === hSeq) origSetAttr.call(svgImg, name, blobUrl);
        }, function () {});
        return;
      }
      if (lower === 'style' && typeof value === 'string' && value.indexOf('url(') !== -1) {
        var sSeq = (this.__cgStyleAttrSeq || 0) + 1;
        this.__cgStyleAttrSeq = sSeq;
        var info = inspectCssUrls(value);
        if (!info) return origSetAttr.call(this, name, value);
        if (info.ready) return origSetAttr.call(this, name, info.value);
        var styledEl = this;
        Promise.all(info.keys.map(resolveBlobUrl)).then(function () {
          if (styledEl.__cgStyleAttrSeq === sSeq) origSetAttr.call(styledEl, name, info.build());
        }, function () {});
        return;
      }
      return origSetAttr.call(this, name, value);
    };

    if (typeof origSetAttrNS === 'function') {
      elProto.setAttributeNS = function (ns, name, value) {
        var lower = String(name).toLowerCase();
        if (
          (this.localName === 'image' || this.tagName === 'image' || this.tagName === 'IMAGE') &&
          (lower === 'href' || lower === 'xlink:href' || lower.slice(-5) === ':href')
        ) {
          var hSeq = (this.__cgHrefSeq || 0) + 1;
          this.__cgHrefSeq = hSeq;
          var hKey = matchPackedKey(value);
          if (!hKey) return origSetAttrNS.call(this, ns, name, value);
          var hFast = getOrCreateBlobUrl(hKey);
          if (hFast) return origSetAttrNS.call(this, ns, name, hFast);
          var svgImg = this;
          resolveBlobUrl(hKey).then(function (blobUrl) {
            if (svgImg.__cgHrefSeq === hSeq) origSetAttrNS.call(svgImg, ns, name, blobUrl);
          }, function () {});
          return;
        }
        return origSetAttrNS.call(this, ns, name, value);
      };
    }
  }

  // 2d. Patch CSSStyleDeclaration (covers react-native-web <Image> backgroundImage,
  //     Nb3Image tinted kraft WebkitMaskImage/maskImage, and NineSlicePlate borderImageSource)
  var cssProto = typeof CSSStyleDeclaration !== 'undefined' ? CSSStyleDeclaration.prototype : null;
  if (cssProto && typeof cssProto.setProperty === 'function') {
    var origSetProp = cssProto.setProperty;
    var origGetPropVal = cssProto.getPropertyValue;
    var styleSeqMap = new WeakMap();

    function nextStyleSeq(styleObj, propKey) {
      var rec = styleSeqMap.get(styleObj);
      if (!rec) {
        rec = Object.create(null);
        styleSeqMap.set(styleObj, rec);
      }
      rec[propKey] = (rec[propKey] || 0) + 1;
      return rec[propKey];
    }

    function isStyleSeq(styleObj, propKey, seq) {
      var rec = styleSeqMap.get(styleObj);
      return rec ? rec[propKey] === seq : false;
    }

    function applyCssProp(styleObj, kebab, val, priority, nativeSetter) {
      var seq = nextStyleSeq(styleObj, kebab);
      var info = inspectCssUrls(val);
      if (!info) {
        if (nativeSetter && !priority) nativeSetter.call(styleObj, val);
        else origSetProp.call(styleObj, kebab, val, priority || '');
        return;
      }
      if (info.ready) {
        if (nativeSetter && !priority) nativeSetter.call(styleObj, info.value);
        else origSetProp.call(styleObj, kebab, info.value, priority || '');
        return;
      }
      // Clear any previous image immediately without issuing a 404 for the packed path
      if (nativeSetter && !priority) nativeSetter.call(styleObj, '');
      else origSetProp.call(styleObj, kebab, '', priority || '');
      Promise.all(info.keys.map(resolveBlobUrl)).then(function () {
        if (!isStyleSeq(styleObj, kebab, seq)) return;
        var resolved = info.build();
        if (nativeSetter && !priority) nativeSetter.call(styleObj, resolved);
        else origSetProp.call(styleObj, kebab, resolved, priority || '');
      }, function () {});
    }

    cssProto.setProperty = function (propName, value, priority) {
      var kebab = String(propName).toLowerCase();
      if (
        kebab === 'background-image' ||
        kebab === 'mask-image' ||
        kebab === '-webkit-mask-image' ||
        kebab === 'border-image-source' ||
        (typeof value === 'string' && value.indexOf('url(') !== -1)
      ) {
        applyCssProp(this, kebab, value == null ? '' : String(value), priority || '', null);
        return;
      }
      return origSetProp.call(this, propName, value, priority);
    };

    var propHost = (typeof CSS2Properties !== 'undefined' && CSS2Properties.prototype) || cssProto;
    var cssPropPairs = [
      ['backgroundImage', 'background-image'],
      ['maskImage', 'mask-image'],
      ['webkitMaskImage', '-webkit-mask-image'],
      ['WebkitMaskImage', '-webkit-mask-image'],
      ['borderImageSource', 'border-image-source'],
    ];
    for (var pi = 0; pi < cssPropPairs.length; pi++) {
      (function (camel, kebab) {
        var desc = Object.getOwnPropertyDescriptor(propHost, camel) || Object.getOwnPropertyDescriptor(cssProto, camel);
        var origGet = desc && desc.get;
        var origSet = desc && desc.set;
        try {
          Object.defineProperty(propHost, camel, {
            configurable: true,
            enumerable: desc ? desc.enumerable : true,
            get: function () {
              return origGet ? origGet.call(this) : origGetPropVal.call(this, kebab);
            },
            set: function (v) {
              applyCssProp(this, kebab, v == null ? '' : String(v), '', origSet);
            },
          });
        } catch (_e) {}
      })(cssPropPairs[pi][0], cssPropPairs[pi][1]);
    }
  }
})();
`.trim();

export default function Root({ children }: PropsWithChildren) {
  const isCrazyGames = process.env.EXPO_PUBLIC_DISTRIBUTION === "crazygames";

  if (isCrazyGames) {
    return (
      <html lang="en">
        <head>
          <meta charSet="utf-8" />
          <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
          <meta
            name="viewport"
            content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content"
          />
          <meta name="theme-color" content="#F3EAD8" />

          {/* CrazyGames HTML5 SDK v3 MUST load in <head> before any game scripts */}
          <script src={CRAZYGAMES_SDK_URL} />

          {/* Subpath History Guard + Packed Asset Runtime Resolver BEFORE Expo loads */}
          <script id="cg-runtime-bootstrap" dangerouslySetInnerHTML={{ __html: CRAZYGAMES_BOOTSTRAP_JS }} />

          <style id="trioevo-craft-css" dangerouslySetInnerHTML={{ __html: TRIOEVO_CRAFT_CSS }} />

          <ScrollViewStyleReset />
        </head>
        <body style={{ backgroundColor: "#F3EAD8" }}>
          {children}
          <noscript>
            <main style={{ maxWidth: 680, margin: "40px auto", padding: "0 20px", fontFamily: "system-ui, sans-serif", color: "#362920" }}>
              <h1>TrioEvo</h1>
              <p>Enable JavaScript to play TrioEvo.</p>
            </main>
          </noscript>
        </body>
      </html>
    );
  }

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content"
        />

        {/* Page <title> is populated via expo-router/head in app/_layout.tsx so static HTML emits a single non-empty <title> */}
        <meta
          name="description"
          content="Spot 3-card trios, trigger huge chain reactions, and climb Summit Peak in a fast pattern-matching roguelike."
        />
        <link rel="canonical" href="https://trioevo.com/" />

        {/* Open Graph social preview */}
        <meta property="og:title" content="TrioEvo — Pattern-Matching Roguelike" />
        <meta
          property="og:description"
          content="Spot 3-card trios, trigger huge chain reactions, and climb Summit Peak in a fast pattern-matching roguelike."
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="TrioEvo" />
        <meta property="og:url" content="https://trioevo.com/" />
        <meta property="og:image" content="https://trioevo.com/link-card.jpg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta
          property="og:image:alt"
          content="TrioEvo: a cat, a panda and an axolotl throw three cards at a three-headed dragon. Find 3 cards. Beat the boss!"
        />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="TrioEvo — Pattern-Matching Roguelike" />
        <meta
          name="twitter:description"
          content="Spot 3-card trios, trigger huge chain reactions, and climb Summit Peak in a fast pattern-matching roguelike."
        />
        <meta name="twitter:image" content="https://trioevo.com/link-card.jpg" />

        <link rel="manifest" href="/manifest.json" />

        {/* Apple touch icons for iOS */}
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="TrioEvo" />

        {/* Theme color for mobile browsers */}
        <meta name="theme-color" content="#F3EAD8" />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "VideoGame",
              name: "TrioEvo",
              url: "https://trioevo.com/",
              image: "https://trioevo.com/link-card.jpg",
              description:
                "TrioEvo is a 100% free, offline-first pattern-matching roguelike for Web, iOS, and Android. Spot 3-card trios to trigger your weapons, build with 38 weapons and 153 items, and climb Summit Peak as one of 15 animal heroes, alone or in online Co-Op for up to 8.",
              genre: ["Puzzle", "Roguelike", "Card Game"],
              playMode: ["SinglePlayer", "CoOp", "MultiPlayer"],
              operatingSystem: "Web, iOS, Android",
              applicationCategory: "Game",
              accessibilityFeature: ["colorblindSafePalette", "highContrastDisplay"],
              offers: {
                "@type": "Offer",
                price: "0",
                priceCurrency: "USD",
              },
              author: {
                "@type": "Organization",
                name: "PlayAid LLC",
                url: "https://trioevo.com/about",
                duns: "150143418",
              },
              publisher: {
                "@type": "Organization",
                name: "PlayAid LLC",
                url: "https://trioevo.com/about",
                duns: "150143418",
              },
            }),
          }}
        />

        <style id="trioevo-craft-css" dangerouslySetInnerHTML={{ __html: TRIOEVO_CRAFT_CSS }} />

        <ScrollViewStyleReset />
      </head>
      <body style={{ backgroundColor: "#F3EAD8" }}>
        {children}
        <noscript>
          <main style={{ maxWidth: 680, margin: "40px auto", padding: "0 20px", fontFamily: "system-ui, sans-serif", color: "#362920" }}>
            <h1>TrioEvo by PlayAid LLC</h1>
            <p>
              TrioEvo is a free, offline-first pattern-matching roguelike developed and published by
              PlayAid LLC (San Francisco, California). Enable JavaScript to play TrioEvo directly in
              your browser, or explore our pages below:
            </p>
            <p>
              <a href="/about">About PlayAid LLC</a> &middot;{" "}
              <a href="/guide">TrioEvo Game Guide</a> &middot;{" "}
              <a href="/support">Player Support &amp; FAQ</a> &middot;{" "}
              <a href="/privacy">Privacy Policy</a>
            </p>
          </main>
        </noscript>
      </body>
    </html>
  );
}
