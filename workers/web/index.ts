/// <reference path="./worker-configuration.d.ts" />

const CANONICAL_HOST = 'trioevo.com';

function redirectPermanent(target: string): Response {
  return new Response(null, {
    status: 301,
    headers: {
      Location: target,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 1. Canonicalize www.trioevo.com -> trioevo.com (preserving path & query params like ?replay=...)
    if (url.hostname === `www.${CANONICAL_HOST}`) {
      const dest = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
      return redirectPermanent(dest);
    }

    // 2. Permanently retire legacy /dojo paths -> clean top-level /guide
    if (url.pathname === '/dojo' || url.pathname.startsWith('/dojo/')) {
      return redirectPermanent(`https://${CANONICAL_HOST}/guide`);
    }

    // 3. Canonicalize legacy .html legal & company links -> clean extensionless URLs
    if (url.pathname === '/about.html') {
      return redirectPermanent(`https://${CANONICAL_HOST}/about`);
    }
    if (url.pathname === '/privacy.html') {
      return redirectPermanent(`https://${CANONICAL_HOST}/privacy`);
    }
    if (url.pathname === '/support.html') {
      return redirectPermanent(`https://${CANONICAL_HOST}/support`);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withSecurityHeaders(assetResponse);
  },
} satisfies ExportedHandler<Env>;
