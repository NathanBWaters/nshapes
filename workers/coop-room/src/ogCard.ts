import { formatClearTime, type SocialReplayResponse } from '../../../src/social/protocol';
import { safeDisplayNameForViewer } from '../../../src/social/username';

const DEFAULT_APP_URL = 'https://nathanbwaters.github.io/nshapes';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatModeHeadline(replay: SocialReplayResponse): string {
  if (replay.mode === 'summit') {
    if (replay.build.dailyDate) {
      return `STARFALL SUMMIT DAILY · ${replay.build.dailyDate}`;
    }
    const asc = replay.stats.ascension ? ` · A${replay.stats.ascension}` : '';
    return `STARFALL SUMMIT${asc}`;
  }
  const lvl = replay.build.levelId ?? replay.scope.replace(/^adventure:/, '');
  const name = replay.build.levelName ? ` ${replay.build.levelName}` : '';
  return `ADVENTURE ${lvl}${name}`.toUpperCase();
}

/**
 * Generates a clean 1200×630 Storybook-ink Open Graph SVG preview card
 * for iMessage, Discord, Slack, and X link previews.
 */
export function renderReplayOgSvg(replay: SocialReplayResponse): string {
  const headline = escXml(formatModeHeadline(replay));
  const safeName = safeDisplayNameForViewer(replay.displayName);
  const player = escXml(safeName);
  const fighter = escXml(replay.fighter);
  const foe = escXml(replay.build.foeName ? `vs ${replay.build.foeName}` : replay.stats.victory ? 'VICTORY' : 'RUN REPLAY');
  const stars =
    replay.mode === 'adventure'
      ? '★'.repeat(Math.max(0, Math.min(3, replay.stats.stars))) +
        '☆'.repeat(Math.max(0, 3 - Math.max(0, Math.min(3, replay.stats.stars))))
      : replay.stats.victory
        ? 'SUMMIT CONQUERED'
        : `ACT ${replay.stats.act ?? 1} · FLOOR ${replay.stats.floorsCleared ?? 1}`;
  const dpm = escXml(replay.stats.dpm.toLocaleString('en-US'));
  const fastest = escXml(formatClearTime(replay.stats.clearMs));
  const bigHit = escXml(replay.stats.biggestHit.toLocaleString('en-US'));
  const weaponChips = replay.build.weapons
    .slice(0, 5)
    .map(w => w.id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()))
    .map((label, idx) => {
      const x = 64 + idx * 214;
      return `
        <g transform="translate(${x}, 484)">
          <rect x="0" y="0" width="200" height="46" rx="12" fill="#FFFDF5" stroke="#1A1715" stroke-width="3" />
          <text x="100" y="29" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="800" fill="#1A1715">${escXml(label.slice(0, 18))}</text>
        </g>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1C1917" />
      <stop offset="100%" stop-color="#2C241E" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect x="24" y="24" width="1152" height="582" rx="28" fill="#F4EFE6" stroke="#1A1715" stroke-width="6" />
  <rect x="24" y="24" width="1152" height="198" rx="26" fill="#1C1917" />
  <rect x="24" y="196" width="1152" height="26" fill="#1C1917" />
  <rect x="24" y="218" width="1152" height="8" fill="#F5B800" />

  <!-- Top Pill -->
  <rect x="64" y="54" width="460" height="38" rx="19" fill="rgba(255,253,245,0.14)" stroke="#F5B800" stroke-width="2" />
  <text x="294" y="79" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="17" font-weight="900" letter-spacing="1.5" fill="#FFF7E0">${headline}</text>

  <!-- Right Replay Code Badge -->
  <rect x="944" y="54" width="192" height="38" rx="19" fill="#F5B800" stroke="#1A1715" stroke-width="3" />
  <text x="1040" y="79" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="900" fill="#1A1715">REPLAY #${escXml(replay.replayId)}</text>

  <!-- Player & Fighter Headline -->
  <text x="64" y="148" font-family="system-ui, -apple-system, sans-serif" font-size="48" font-weight="900" fill="#FFE033">${player}</text>
  <text x="64" y="188" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="700" fill="#E7E0D5">${fighter} · ${foe}</text>
  <text x="1136" y="164" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="44" font-weight="900" fill="#F5B800">${escXml(stars)}</text>

  <!-- 3 Stat Cards -->
  <g transform="translate(64, 260)">
    <rect x="0" y="0" width="336" height="164" rx="20" fill="#FFFDF5" stroke="#1A1715" stroke-width="4" />
    <text x="168" y="46" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="800" letter-spacing="1.2" fill="#57534E">DAMAGE / MIN</text>
    <text x="168" y="118" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="56" font-weight="900" fill="#1A1715">${dpm}</text>
  </g>
  <g transform="translate(432, 260)">
    <rect x="0" y="0" width="336" height="164" rx="20" fill="#FFFDF5" stroke="#1A1715" stroke-width="4" />
    <text x="168" y="46" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="800" letter-spacing="1.2" fill="#57534E">CLEAR TIME</text>
    <text x="168" y="118" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="56" font-weight="900" fill="#0F766E">${fastest}</text>
  </g>
  <g transform="translate(800, 260)">
    <rect x="0" y="0" width="336" height="164" rx="20" fill="#FFFDF5" stroke="#1A1715" stroke-width="4" />
    <text x="168" y="46" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="800" letter-spacing="1.2" fill="#57534E">BIGGEST HIT</text>
    <text x="168" y="118" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="56" font-weight="900" fill="#DC2626">${bigHit}</text>
  </g>

  <!-- Build Strip -->
  <text x="64" y="464" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="900" letter-spacing="1.4" fill="#57534E">BUILD LOADOUT · TAP TO WATCH REPLAY, COPY BUILD OR CHALLENGE</text>
  ${weaponChips}

  <!-- Footer CTA -->
  <text x="64" y="576" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="900" fill="#1A1715">NShapes · Can you beat ${player}'s run?</text>
  <text x="1136" y="576" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="800" fill="#0F766E">WATCH &amp; CHALLENGE →</text>
</svg>`;
}

/**
 * Generates an Open Graph HTML landing page at `/r/:replayId` that exposes
 * rich social preview tags and redirects interactive browsers straight into
 * the live NShapes app with `?replay=<id>`.
 */
export function renderReplayShareHtml(
  replay: SocialReplayResponse,
  workerOrigin: string,
  appBaseUrl: string = DEFAULT_APP_URL,
): string {
  const cleanApp = appBaseUrl.replace(/\/+$/, '');
  const targetUrl = `${cleanApp}/?replay=${encodeURIComponent(replay.replayId)}`;
  const ogImg = `${workerOrigin.replace(/\/+$/, '')}/og/${encodeURIComponent(replay.replayId)}`;
  const safeName = safeDisplayNameForViewer(replay.displayName);
  const title = `${safeName} · ${formatModeHeadline(replay)} · ${replay.stats.dpm.toLocaleString('en-US')} DPM`;
  const desc = `${replay.fighter} · Biggest Hit ${replay.stats.biggestHit.toLocaleString('en-US')} · Time ${formatClearTime(replay.stats.clearMs)} — Watch the replay, copy the build, or challenge this exact seed!`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escXml(title)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escXml(title)}" />
  <meta property="og:description" content="${escXml(desc)}" />
  <meta property="og:image" content="${escXml(ogImg)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escXml(title)}" />
  <meta name="twitter:description" content="${escXml(desc)}" />
  <meta name="twitter:image" content="${escXml(ogImg)}" />
  <meta http-equiv="refresh" content="0;url=${escXml(targetUrl)}" />
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #1C1917; color: #FFFDF5; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 460px; background: #F4EFE6; color: #1A1715; border: 4px solid #1A1715; border-radius: 20px; padding: 24px; text-align: center; }
    a.btn { display: inline-block; margin-top: 16px; padding: 12px 22px; background: #F5B800; color: #1A1715; border: 3px solid #1A1715; border-radius: 12px; font-weight: 900; text-decoration: none; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escXml(safeName)}'s NShapes Run</h1>
    <p>${escXml(desc)}</p>
    <a class="btn" href="${escXml(targetUrl)}">Open Replay &amp; Challenge →</a>
  </div>
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
</body>
</html>`;
}
