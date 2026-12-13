/// <reference path="./worker-configuration.d.ts" />

const CANONICAL_HOST = 'trioevo.com';
const LEGACY_HTML = new Map([['/about.html', '/about'], ['/privacy.html', '/privacy'], ['/support.html', '/support']]);
const redirectPermanent = (Location: string): Response =>
  new Response(null, { status: 301, headers: { Location, 'Cache-Control': 'public, max-age=3600' } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { hostname, pathname, search } = new URL(request.url);
    if (hostname === `www.${CANONICAL_HOST}`) return redirectPermanent(`https://${CANONICAL_HOST}${pathname}${search}`);
    if (pathname === '/dojo' || pathname.startsWith('/dojo/')) return redirectPermanent(`https://${CANONICAL_HOST}/guide`);
    const cleanHtml = LEGACY_HTML.get(pathname);
    if (cleanHtml) return redirectPermanent(`https://${CANONICAL_HOST}${cleanHtml}`);

    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },
} satisfies ExportedHandler<Env>;
