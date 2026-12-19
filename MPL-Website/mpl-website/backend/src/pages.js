import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { all, one } from './store.js';

const pages = new Map([
  ['/', 'Mahakal Premier League | MPL'], ['/teams', 'Teams'], ['/players', 'Players'],
  ['/ground', 'Open Ground'], ['/turf', 'Turf'], ['/tournaments', 'Matches'],
  ['/leaderboards', 'Leaderboards'], ['/jerseys', '3D Jerseys'], ['/auction', 'Auction'],
  ['/sponsors', 'Sponsors'], ['/register', 'Register']
]);
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function registerPages(app, dir, origin, mapMatch) {
  const index = path.join(dir, 'index.html');
  if (!fs.existsSync(index)) return;
  const template = fs.readFileSync(index, 'utf8');
  const defaultDescription = template.match(/<meta name="description" content="([^"]+)"/)?.[1] || 'Mahakal Premier League';
  const send = (res, route, title, description = defaultDescription) => {
    const url = escape(origin + route);
    const safeTitle = escape(title);
    const summary = escape(description);
    const hero = route === '/' ? `
    <link rel="preload" as="image" href="/assets/mpl-stadium-night.webp" fetchpriority="high" />
    <link rel="preload" as="image" href="/assets/mpl-season-2-transparent.png" />` : '';
    res.set('Cache-Control', 'no-cache');
    res.send(template.replace(/<title>.*?<\/title>/, () => `<title>${safeTitle}</title>
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:description" content="${summary}" />
    <meta property="og:image" content="${origin}/assets/mpl-season-2-transparent.png" />
    <meta name="twitter:card" content="summary" />${hero}`)
      .replace(/<meta name="description" content="[^"]+"/, () => `<meta name="description" content="${summary}"`));
  };

  app.use('/assets', express.static(path.join(dir, 'assets'), {
    index: false, redirect: false, maxAge: '1d',
    setHeaders(res, file) {
      if (/-[\w-]{8}\.(?:css|js|woff2?)$/.test(file)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
  }));
  app.get('/robots.txt', (_req, res) => {
    res.type('text').send(`User-agent: *
Disallow: /admin
Disallow: /score/
Disallow: /api/
Sitemap: ${origin}/sitemap.xml
`);
  });
  app.get('/sitemap.xml', (_req, res) => {
    const matches = all("SELECT id FROM matches WHERE status != 'draft' ORDER BY id");
    const paths = [...pages.keys(), ...matches.map(row => '/matches/' + encodeURIComponent(row.id))];
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(route => '<url><loc>' + escape(origin + route) + '</loc></url>').join('\n')}
</urlset>`);
  });
  app.get('/matches/:matchId', (req, res) => {
    const row = one("SELECT * FROM matches WHERE id=? AND status != 'draft'", [req.params.matchId]);
    if (!row) return res.set('X-Robots-Tag', 'noindex').status(404).send(template);
    const match = mapMatch(row);
    send(res, '/matches/' + encodeURIComponent(row.id),
      `${match.teamA.name} v ${match.teamB.name} · ${match.stage} | MPL`,
      [match.season, match.date, match.scoreA, match.scoreB, match.result].filter(Boolean).join(' · '));
  });
  app.get(['/admin', '/admin/players', '/score/:id'], (_req, res) => {
    res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'private, no-store' }).send(template);
  });
  app.get('/index.html', (_req, res) => res.redirect(308, '/'));
  app.get([...pages.keys()], (req, res) => {
    const route = req.path.toLowerCase().replace(/\/+$/, '') || '/';
    const label = pages.get(route);
    send(res, route, route === '/' ? label : label + ' | Mahakal Premier League');
  });
}
