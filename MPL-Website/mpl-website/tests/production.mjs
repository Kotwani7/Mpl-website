// Read-only checks against the public site. Run after a release with npm run verify:live.
import assert from 'node:assert/strict';

const origin = 'https://mahakalpremierleague.com';
const request = async (path, status = 200, options = {}) => {
  const response = await fetch(new URL(path, origin), {
    ...options, redirect: 'manual', signal: AbortSignal.timeout(30000)
  });
  assert.equal(response.status, status, path + ' returned ' + response.status);
  return response;
};

for (const scheme of ['http://', 'https://']) {
  for (const host of ['mahakalpremierleague.com', 'www.mahakalpremierleague.com']) {
    const url = scheme + host;
    if (url === origin) continue;
    const path = '/teams?format=ground';
    const redirect = await request(url + path, 308);
    assert.equal(redirect.headers.get('location'), origin + path);
    await redirect.body?.cancel();
  }
}
const healthResponse = await request('/api/health');
const expectedRevision = process.argv[2];
if (expectedRevision) {
  assert.match(expectedRevision, /^[0-9a-f]{40}$/, 'Supply a full Git commit ID');
  assert.equal(healthResponse.headers.get('x-mpl-revision'), expectedRevision,
    'The live service is not serving the expected Git commit');
  console.log('Verified live revision ' + expectedRevision);
}
const health = await healthResponse.json();
assert.equal(health.database, 'connected');
assert.equal(health.status, 'ok');
const robots = await (await request('/robots.txt')).text();
assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/im);
for (const path of ['/admin', '/score/', '/api/']) assert.ok(robots.includes('Disallow: ' + path));
const sitemap = await (await request('/sitemap.xml')).text();
const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
assert.ok(pages.includes(origin + '/'));
assert.ok(pages.includes(origin + '/jerseys'));
assert.equal(new Set(pages).size, pages.length);
const titles = new Set(), descriptions = new Set();
for (const url of pages) {
  assert.equal(new URL(url).origin, origin);
  assert.doesNotMatch(url, /\/(admin|score|api)\//);
  const page = await request(url);
  assert.ok(page.headers.has('strict-transport-security'));
  assert.ok(page.headers.has('content-security-policy'));
  assert.doesNotMatch(page.headers.get('x-robots-tag') || '', /noindex/);
  const html = await page.text();
  assert.doesNotMatch(html, /<meta\b[^>]*noindex/i, url);
  const title = html.match(/<title>(.+?)<\/title>/)?.[1];
  const description = html.match(/name="description" content="([^"]+)"/)?.[1];
  assert.ok(title && !titles.has(title), 'Missing or duplicate title at ' + url);
  assert.ok(description && !descriptions.has(description), 'Missing or duplicate description at ' + url);
  titles.add(title);
  descriptions.add(description);
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), url);
  assert.doesNotMatch(html, /onrender\.com/i);
}
const admin = await request('/admin');
assert.match(admin.headers.get('x-robots-tag'), /noindex/);
await admin.body?.cancel();
for (const name of ['access', 'backup', 'registrations', 'orders', 'orders.xlsx', 'live', 'sponsors']) {
  const blocked = await request('/api/admin/' + name, 401);
  assert.match(blocked.headers.get('cache-control'), /no-store/);
  await blocked.body?.cancel();
}
const denied = await request('/api/site', 403, { headers: { Origin: 'https://example.org' } });
await denied.body?.cancel();
const stream = await request('/api/live/stream');
assert.match(stream.headers.get('content-type'), /text\/event-stream/);
const reader = stream.body.getReader();
assert.match(new TextDecoder().decode((await reader.read()).value), /retry:/);
await reader.cancel();
console.log('Verified HTTPS redirects, ' + pages.length + ' public pages, private access controls and live updates.');
console.log(health.counts);
