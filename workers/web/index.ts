/// <reference path="./worker-configuration.d.ts" />

const CANONICAL_HOST = 'trioevo.com';
const LEGACY_HTML = new Map([['/about.html', '/about'], ['/privacy.html', '/privacy'], ['/support.html', '/support']]);

const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://api.trioevo.com https://trioevo.com",
  "media-src 'self' data: blob: https://api.trioevo.com https://render.trioevo.com",
  "connect-src 'self' https://api.trioevo.com wss://api.trioevo.com https://render.trioevo.com https://us.i.posthog.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://api.trioevo.com",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy': WEB_CSP,
};

const redirect = (Location: string, status: 301 | 302 = 301): Response =>
  new Response(null, {
    status,
    headers: {
      Location,
      'Cache-Control': 'public, max-age=3600',
      'Strict-Transport-Security': SECURITY_HEADERS['Strict-Transport-Security'],
      'X-Content-Type-Options': 'nosniff',
    },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { hostname, pathname, search } = new URL(request.url);
    if (hostname === `www.${CANONICAL_HOST}`) return redirect(`https://${CANONICAL_HOST}${pathname}${search}`);
    if (pathname === '/dojo' || pathname.startsWith('/dojo/')) return redirect(`https://${CANONICAL_HOST}/guide`);
    // The daily puzzle was retired with the old modes. 302, not 301: a daily climb may come back to this address.
    if (pathname === '/daily-trio-puzzle' || pathname.startsWith('/daily-trio-puzzle/')) return redirect(`https://${CANONICAL_HOST}/guide`, 302);
    const cleanHtml = LEGACY_HTML.get(pathname);
    if (cleanHtml) return redirect(`https://${CANONICAL_HOST}${cleanHtml}${search}`);

    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      headers.set(k, v);
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },
} satisfies ExportedHandler<Env>;
