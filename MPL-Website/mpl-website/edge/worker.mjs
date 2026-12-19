// Keep releases atomic. Railway serves the HTML matching the current Vite bundle.
// Cache only public, versioned assets. Forward uploads, backups and live scores as streams.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const primary = new URL(env.PUBLIC_ORIGIN);
    if (url.hostname === 'www.' + primary.hostname || url.protocol !== 'https:') {
      return Response.redirect(primary.origin + url.pathname + url.search, 308);
    }
    if (!env.MPL_PROXY_KEY) return new Response('Origin unavailable', { status: 503 });
    const target = new URL(env.ORIGIN);
    target.pathname = url.pathname;
    target.search = url.search;
    const headers = new Headers(request.headers);
    for (const name of ['host', 'cookie', 'forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto']) {
      headers.delete(name);
    }
    headers.set('x-mpl-ip', request.headers.get('CF-Connecting-IP') || '');
    headers.set('x-mpl-proxy', env.MPL_PROXY_KEY);
    const asset = request.method === 'GET' && url.pathname.startsWith('/assets/') &&
      !headers.has('x-admin-key') && !headers.has('x-scorer-key') && !headers.has('authorization');
    const response = await fetch(target, {
      method: request.method, headers, body: request.body, redirect: 'manual',
      ...(asset ? { cf: { cacheEverything: true } } : { cache: 'no-store' })
    });
    const result = new Response(response.body, response);
    if (url.hostname !== primary.hostname) result.headers.set('X-Robots-Tag', 'noindex');
    // Keep the app's CSP intact. Never inject third-party scripts into the admin UI.
    if (result.headers.get('content-type')?.includes('text/html')) {
      result.headers.set('Cache-Control', 'private, no-store, no-transform');
    }
    return result;
  }
};
