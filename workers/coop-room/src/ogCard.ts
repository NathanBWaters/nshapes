import { formatClearTime, type SocialReplayResponse } from '../../../src/social/protocol';
import { safeDisplayNameForViewer } from '../../../src/social/username';

const DEFAULT_APP_URL = 'https://trioevo.com';
const FONT = 'system-ui, -apple-system, sans-serif';
const XML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escXml = (str: string): string => str.replace(/[&<>"']/g, ch => XML_ESC[ch]);
const svgText = (x: number, y: number, size: number, weight: number, fill: string, body: string, attrs = '') =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}"${attrs ? ` ${attrs}` : ''}>${body}</text>`;

function formatModeHeadline(replay: SocialReplayResponse): string {
  if (replay.mode === 'summit') {
    return replay.build.dailyDate
      ? `STARFALL SUMMIT DAILY · ${replay.build.dailyDate}`
      : `STARFALL SUMMIT${replay.stats.ascension ? ` · A${replay.stats.ascension}` : ''}`;
  }
  const lvl = replay.build.levelId ?? replay.scope.replace(/^adventure:/, '');
  return `ADVENTURE ${lvl}${replay.build.levelName ? ` ${replay.build.levelName}` : ''}`.toUpperCase();
}

/** Generates a 1200×630 Storybook-ink Open Graph SVG preview card for link previews. */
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

/** Generates an Open Graph HTML landing page at `/r/:replayId` that redirects to `?replay=<id>`. */
export function renderReplayShareHtml(replay: SocialReplayResponse, workerOrigin: string, appBaseUrl = DEFAULT_APP_URL): string {
  const idEnc = encodeURIComponent(replay.replayId);
  const targetUrl = `${appBaseUrl.replace(/\/+$/, '')}/?replay=${idEnc}`;
  const safeName = safeDisplayNameForViewer(replay.displayName);
  const title = escXml(`${safeName} · ${formatModeHeadline(replay)} · ${replay.stats.dpm.toLocaleString('en-US')} DPM`);
  const desc = escXml(`${replay.fighter} · Biggest Hit ${replay.stats.biggestHit.toLocaleString('en-US')} · Time ${formatClearTime(replay.stats.clearMs)} — Watch the replay, copy the build, or challenge this exact seed!`);
  const [escTarget, escImg] = [escXml(targetUrl), escXml(`${workerOrigin.replace(/\/+$/, '')}/og/${idEnc}`)];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${title}</title>
  <meta property="og:type" content="website" /><meta property="og:title" content="${title}" /><meta property="og:description" content="${desc}" />
  <meta property="og:image" content="${escImg}" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" /><meta name="twitter:title" content="${title}" /><meta name="twitter:description" content="${desc}" /><meta name="twitter:image" content="${escImg}" />
  <meta http-equiv="refresh" content="0;url=${escTarget}" />
  <style>body{margin:0;font-family:${FONT};background:#1C1917;color:#FFFDF5;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}.card{max-width:460px;background:#F4EFE6;color:#1A1715;border:4px solid #1A1715;border-radius:20px;padding:24px;text-align:center}a.btn{display:inline-block;margin-top:16px;padding:12px 22px;background:#F5B800;color:#1A1715;border:3px solid #1A1715;border-radius:12px;font-weight:900;text-decoration:none}</style>
</head><body><div class="card"><h1>${escXml(safeName)}'s TrioEvo Run</h1><p>${desc}</p><a class="btn" href="${escTarget}">Open Replay &amp; Challenge →</a></div>
<script>window.location.replace(${JSON.stringify(targetUrl)});</script></body></html>`;
}
