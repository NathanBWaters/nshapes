import { formatClearTime, type SocialReplayResponse } from '../../../src/social/protocol';
import { safeDisplayNameForViewer } from '../../../src/social/username';

const DEFAULT_APP_URL = 'https://trioevo.com';
const FONT = 'system-ui, -apple-system, sans-serif';
const XML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escXml = (str: string): string => str.replace(/[&<>"']/g, ch => XML_ESC[ch]);
const svgText = (x: number, y: number, size: number, weight: number, fill: string, body: string, attrs = '') =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}"${attrs ? ` ${attrs}` : ''}>${body}</text>`;

const OG_W = 1200;
const OG_H = 630;

function formatModeHeadline(replay: SocialReplayResponse): string {
  if (replay.mode === 'summit') {
    if (replay.build.dailyDate) return `STARFALL SUMMIT DAILY · ${replay.build.dailyDate}`;
    const isEndless = replay.scope.startsWith('summit:endless');
    const asc = replay.stats.ascension ? ` · A${replay.stats.ascension}` : '';
    return `STARFALL SUMMIT${isEndless ? ' ENDLESS' : ''}${asc}`;
  }
  const lvl = replay.build.levelId ?? replay.scope.replace(/^adventure:/, '');
  return `ADVENTURE ${lvl}${replay.build.levelName ? ` ${replay.build.levelName}` : ''}`.toUpperCase();
}

// ─── Pure-TypeScript 1200×630 Indexed PNG Rasterizer (Zero Native Deps) ─────

const PALETTE: readonly [number, number, number][] = [
  [28, 25, 23],     // 0: #1C1917 charcoal dark bg
  [44, 36, 30],     // 1: #2C241E warm dark accent
  [244, 239, 230],  // 2: #F4EFE6 paper cream
  [255, 253, 245],  // 3: #FFFDF5 crisp paper white
  [26, 23, 21],     // 4: #1A1715 ink black
  [245, 184, 0],    // 5: #F5B800 storybook gold
  [255, 224, 51],   // 6: #FFE033 bright headline yellow
  [15, 118, 110],   // 7: #0F766E logic teal
  [220, 38, 38],    // 8: #DC2626 impact crimson
  [87, 83, 78],     // 9: #57534E muted stone
  [231, 224, 213],  // 10: #E7E0D5 warm light text
  [54, 48, 42],     // 11: #36302A dark header pill fill
];

/** Compact 5×7 uppercase/symbol bitmap glyphs (7 rows of 5-bit masks). */
const FONT_5X7: Readonly<Record<string, readonly number[]>> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [28, 18, 17, 17, 17, 18, 28], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 6, 8, 16, 31],
  '3': [30, 1, 1, 14, 1, 1, 30], '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [14, 16, 30, 17, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8], '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 1, 14],
  '-': [0, 0, 0, 31, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 4, 4, 8],
  ':': [0, 12, 12, 0, 12, 12, 0], '/': [1, 2, 2, 4, 8, 8, 16], '#': [10, 10, 31, 10, 31, 10, 10],
  '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 6, 4, 0, 4], '&': [12, 18, 20, 8, 21, 18, 13],
  "'": [4, 4, 8, 0, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0], '*': [4, 21, 14, 31, 14, 21, 4],
  '·': [0, 0, 0, 4, 0, 0, 0], '★': [4, 4, 31, 14, 14, 27, 17], '☆': [4, 10, 31, 17, 10, 21, 0],
};

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function adler32(data: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < data.length; i++) {
    a = (a + data[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function zlibStoreUncompressed(raw: Uint8Array): Uint8Array {
  const MAX_BLOCK = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const out = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let pos = 2;
  for (let offset = 0, b = 0; b < numBlocks; b++, offset += MAX_BLOCK) {
    const len = Math.min(MAX_BLOCK, raw.length - offset);
    const isFinal = b === numBlocks - 1 ? 1 : 0;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(offset, offset + len), pos);
    pos += len;
  }
  const view = new DataView(out.buffer);
  view.setUint32(pos, adler32(raw), false);
  return out;
}

async function zlibDeflate(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('deflate');
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      void writer.write(copy).then(() => writer.close());
      const reader = cs.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) { chunks.push(value); total += value.byteLength; }
      }
      const merged = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
      if (merged.byteLength >= 6) return merged;
    } catch { /* fallback below */ }
  }
  return zlibStoreUncompressed(raw);
}

function drawRect(buf: Uint8Array, x: number, y: number, w: number, h: number, colorIdx: number): void {
  const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(OG_W, Math.floor(x + w)), y1 = Math.min(OG_H, Math.floor(y + h));
  for (let py = y0; py < y1; py++) buf.fill(colorIdx, py * OG_W + x0, py * OG_W + x1);
}

function drawBorderedBox(buf: Uint8Array, x: number, y: number, w: number, h: number, fillIdx: number, borderIdx: number, borderW: number): void {
  drawRect(buf, x, y, w, h, borderIdx);
  drawRect(buf, x + borderW, y + borderW, w - borderW * 2, h - borderW * 2, fillIdx);
}

function normalizeBitmapText(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 .,:\/#!?'+&*·★☆-]/g, ' ');
}

function drawText(
  buf: Uint8Array, text: string, x: number, y: number, scale: number, colorIdx: number,
  align: 'left' | 'center' | 'right' = 'left', maxChars = 48,
): void {
  const clean = normalizeBitmapText(text).slice(0, maxChars);
  const charAdvance = 6 * scale;
  const totalW = Math.max(0, clean.length * charAdvance - scale);
  let startX = x;
  if (align === 'center') startX = Math.round(x - totalW / 2);
  else if (align === 'right') startX = Math.round(x - totalW);

  for (let i = 0; i < clean.length; i++) {
    const glyph = FONT_5X7[clean[i]] ?? FONT_5X7[' '];
    const gx = startX + i * charAdvance;
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      if (!bits) continue;
      for (let col = 0; col < 5; col++) {
        if ((bits & (1 << (4 - col))) !== 0) {
          drawRect(buf, gx + col * scale, y + row * scale, scale, scale, colorIdx);
        }
      }
    }
  }
}

/** Generates a standards-compliant 1200×630 raster PNG Open Graph preview card for link unfurls. */
export async function renderReplayOgPng(replay: SocialReplayResponse): Promise<Uint8Array> {
  const pixels = new Uint8Array(OG_W * OG_H);
  pixels.fill(0); // #1C1917 outer frame

  // Outer Storybook paper card with ink border
  drawBorderedBox(pixels, 24, 24, 1152, 582, 2, 4, 6);
  // Dark charcoal header band + gold divider stripe
  drawRect(pixels, 30, 30, 1140, 188, 0);
  drawRect(pixels, 30, 218, 1140, 8, 5);

  const headline = formatModeHeadline(replay);
  const player = safeDisplayNameForViewer(replay.displayName);
  const foe = replay.build.foeName ? `VS ${replay.build.foeName}` : replay.stats.victory ? 'VICTORY' : 'RUN REPLAY';
  const safeStars = Number.isFinite(replay.stats.stars) ? Math.max(0, Math.round(replay.stats.stars)) : 0;
  const maxStars = Math.max(3, Math.min(5, safeStars));
  const starCount = Math.max(0, Math.min(maxStars, safeStars));
  const starsText = replay.mode === 'adventure'
    ? '★'.repeat(starCount) + '☆'.repeat(maxStars - starCount)
    : replay.stats.victory ? 'SUMMIT CONQUERED' : `ACT ${replay.stats.act ?? 1} · FLOOR ${replay.stats.floorsCleared ?? 1}`;

  // Header mode pill + Replay ID badge
  drawBorderedBox(pixels, 64, 52, 500, 40, 11, 5, 2);
  drawText(pixels, headline, 314, 65, 2, 10, 'center', 38);
  drawBorderedBox(pixels, 924, 52, 212, 40, 5, 4, 3);
  drawText(pixels, `REPLAY #${replay.replayId}`, 1030, 65, 2, 4, 'center', 18);

  // Player Name, Fighter/Foe subtitle & Stars
  drawText(pixels, player, 64, 116, 5, 6, 'left', 22);
  drawText(pixels, `${replay.fighter} · ${foe}`, 64, 174, 3, 10, 'left', 40);
  drawText(pixels, starsText, 1136, 134, 4, 5, 'right', 18);

  // 3 Stat Cards
  const statsCards: readonly [number, string, string, number][] = [
    [64, 'DAMAGE / MIN', replay.stats.dpm.toLocaleString('en-US'), 4],
    [432, 'CLEAR TIME', formatClearTime(replay.stats.clearMs), 7],
    [800, 'BIGGEST HIT', replay.stats.biggestHit.toLocaleString('en-US'), 8],
  ];
  for (const [x, label, val, valColor] of statsCards) {
    drawBorderedBox(pixels, x, 256, 336, 164, 3, 4, 4);
    drawText(pixels, label, x + 168, 282, 2, 9, 'center', 18);
    const valScale = val.length > 10 ? 3 : val.length > 7 ? 4 : 5;
    drawText(pixels, val, x + 168, 334, valScale, valColor, 'center', 14);
  }

  // Weapon loadout chips
  drawText(pixels, 'BUILD LOADOUT · WATCH REPLAY, COPY BUILD OR CHALLENGE', 64, 446, 2, 9, 'left', 60);
  const weapons = replay.build.weapons.slice(0, 5);
  weapons.forEach((w, idx) => {
    const wx = 64 + idx * 214;
    const label = w.id.replace(/-/g, ' ').slice(0, 14);
    drawBorderedBox(pixels, wx, 478, 200, 48, 3, 4, 3);
    drawText(pixels, label, wx + 100, 495, 2, 4, 'center', 14);
  });

  // Footer CTA
  drawText(pixels, `TRIOEVO · CAN YOU BEAT ${player}'S RUN?`, 64, 560, 2, 4, 'left', 44);
  drawText(pixels, 'WATCH & CHALLENGE', 1136, 560, 2, 7, 'right', 24);

  // Build filtered scanlines (filter type 0 = None per row)
  const stride = OG_W + 1;
  const rawScanlines = new Uint8Array(stride * OG_H);
  for (let y = 0; y < OG_H; y++) {
    rawScanlines[y * stride] = 0;
    rawScanlines.set(pixels.subarray(y * OG_W, (y + 1) * OG_W), y * stride + 1);
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, OG_W, false);
  ihdrView.setUint32(4, OG_H, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // color type 3 = indexed palette
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = new Uint8Array(PALETTE.length * 3);
  PALETTE.forEach(([r, g, b], i) => { plte[i * 3] = r; plte[i * 3 + 1] = g; plte[i * 3 + 2] = b; });

  const idatData = await zlibDeflate(rawScanlines);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, pngChunk('IHDR', ihdr), pngChunk('PLTE', plte), pngChunk('IDAT', idatData), pngChunk('IEND', new Uint8Array(0))];
  const totalLen = parts.reduce((s, p) => s + p.byteLength, 0);
  const png = new Uint8Array(totalLen);
  let off = 0;
  for (const part of parts) { png.set(part, off); off += part.byteLength; }
  return png;
}

/** Generates a 1200×630 Storybook-ink SVG card (served on `/og/:replayId.svg` or `?format=svg`). */
export function renderReplayOgSvg(replay: SocialReplayResponse): string {
  const headline = escXml(formatModeHeadline(replay));
  const player = escXml(safeDisplayNameForViewer(replay.displayName));
  const foe = escXml(replay.build.foeName ? `vs ${replay.build.foeName}` : replay.stats.victory ? 'VICTORY' : 'RUN REPLAY');
  const safeStars = Number.isFinite(replay.stats.stars) ? Math.max(0, Math.round(replay.stats.stars)) : 0;
  const maxStars = Math.max(3, Math.min(5, safeStars));
  const starCount = Math.max(0, Math.min(maxStars, safeStars));
  const stars = replay.mode === 'adventure'
    ? '★'.repeat(starCount) + '☆'.repeat(maxStars - starCount)
    : replay.stats.victory ? 'SUMMIT CONQUERED' : `ACT ${replay.stats.act ?? 1} · FLOOR ${replay.stats.floorsCleared ?? 1}`;

  const statCards = (
    [
      [64, 'DAMAGE / MIN', escXml(replay.stats.dpm.toLocaleString('en-US')), '#1A1715'],
      [432, 'CLEAR TIME', escXml(formatClearTime(replay.stats.clearMs)), '#0F766E'],
      [800, 'BIGGEST HIT', escXml(replay.stats.biggestHit.toLocaleString('en-US')), '#DC2626'],
    ] as const
  ).map(([x, label, val, fill]) =>
    `<g transform="translate(${x}, 260)"><rect x="0" y="0" width="336" height="164" rx="20" fill="#FFFDF5" stroke="#1A1715" stroke-width="4" />` +
    svgText(168, 46, 18, 800, '#57534E', label, 'text-anchor="middle" letter-spacing="1.2"') +
    svgText(168, 118, 56, 900, fill, val, 'text-anchor="middle"') + '</g>',
  ).join('\n  ');

  const weaponChips = replay.build.weapons.slice(0, 5).map((w, idx) => {
    const label = escXml(w.id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).slice(0, 18));
    return `<g transform="translate(${64 + idx * 214}, 484)"><rect x="0" y="0" width="200" height="46" rx="12" fill="#FFFDF5" stroke="#1A1715" stroke-width="3" />${svgText(100, 29, 16, 800, '#1A1715', label, 'text-anchor="middle"')}</g>`;
  }).join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1C1917" /><stop offset="100%" stop-color="#2C241E" /></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect x="24" y="24" width="1152" height="582" rx="28" fill="#F4EFE6" stroke="#1A1715" stroke-width="6" />
  <rect x="24" y="24" width="1152" height="198" rx="26" fill="#1C1917" /><rect x="24" y="196" width="1152" height="26" fill="#1C1917" /><rect x="24" y="218" width="1152" height="8" fill="#F5B800" />
  <rect x="64" y="54" width="460" height="38" rx="19" fill="rgba(255,253,245,0.14)" stroke="#F5B800" stroke-width="2" />
  ${svgText(294, 79, 17, 900, '#FFF7E0', headline, 'text-anchor="middle" letter-spacing="1.5"')}
  <rect x="944" y="54" width="192" height="38" rx="19" fill="#F5B800" stroke="#1A1715" stroke-width="3" />
  ${svgText(1040, 79, 16, 900, '#1A1715', `REPLAY #${escXml(replay.replayId)}`, 'text-anchor="middle"')}
  ${svgText(64, 148, 48, 900, '#FFE033', player)}
  ${svgText(64, 188, 24, 700, '#E7E0D5', `${escXml(replay.fighter)} · ${foe}`)}
  ${svgText(1136, 164, 44, 900, '#F5B800', escXml(stars), 'text-anchor="end"')}
  ${statCards}
  ${svgText(64, 464, 16, 900, '#57534E', 'BUILD LOADOUT · TAP TO WATCH REPLAY, COPY BUILD OR CHALLENGE', 'letter-spacing="1.4"')}
  ${weaponChips}
  ${svgText(64, 576, 22, 900, '#1A1715', `TrioEvo · Can you beat ${player}'s run?`)}
  ${svgText(1136, 576, 20, 800, '#0F766E', 'WATCH &amp; CHALLENGE →', 'text-anchor="end"')}
</svg>`;
}

/** Generates an Open Graph HTML landing page at `/r/:replayId` that redirects to `?replay=<id>` with a raster PNG `og:image`. */
export function renderReplayShareHtml(replay: SocialReplayResponse, workerOrigin: string, appBaseUrl = DEFAULT_APP_URL): string {
  const idEnc = encodeURIComponent(replay.replayId);
  const targetUrl = `${appBaseUrl.replace(/\/+$/, '')}/?replay=${idEnc}`;
  const safeName = safeDisplayNameForViewer(replay.displayName);
  const title = escXml(`${safeName} · ${formatModeHeadline(replay)} · ${replay.stats.dpm.toLocaleString('en-US')} DPM`);
  const desc = escXml(`${replay.fighter} · Biggest Hit ${replay.stats.biggestHit.toLocaleString('en-US')} · Time ${formatClearTime(replay.stats.clearMs)} — Watch the replay, copy the build, or challenge this exact seed!`);
  const [escTarget, escImg] = [escXml(targetUrl), escXml(`${workerOrigin.replace(/\/+$/, '')}/og/${idEnc}.png`)];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${title}</title>
  <meta property="og:type" content="website" /><meta property="og:title" content="${title}" /><meta property="og:description" content="${desc}" />
  <meta property="og:image" content="${escImg}" /><meta property="og:image:type" content="image/png" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" /><meta name="twitter:title" content="${title}" /><meta name="twitter:description" content="${desc}" /><meta name="twitter:image" content="${escImg}" />
  <meta http-equiv="refresh" content="0;url=${escTarget}" />
  <style>body{margin:0;font-family:${FONT};background:#1C1917;color:#FFFDF5;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}.card{max-width:460px;background:#F4EFE6;color:#1A1715;border:4px solid #1A1715;border-radius:20px;padding:24px;text-align:center}a.btn{display:inline-block;margin-top:16px;padding:12px 22px;background:#F5B800;color:#1A1715;border:3px solid #1A1715;border-radius:12px;font-weight:900;text-decoration:none}</style>
</head><body><div class="card"><h1>${escXml(safeName)}'s TrioEvo Run</h1><p>${desc}</p><a class="btn" href="${escTarget}">Open Replay &amp; Challenge →</a></div>
<script>window.location.replace(${JSON.stringify(targetUrl)});</script></body></html>`;
}
