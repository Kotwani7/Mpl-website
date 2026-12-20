import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { all, one } from './store.js';

import { pages, resolvePage, metadata } from '../../shared/pages.mjs';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function registerPages(app, dir, origin, mapMatch) {
  const index = path.join(dir, 'index.html');
  if (!fs.existsSync(index)) return;
  const template = fs.readFileSync(index, 'utf8');
  const send = (res, page, match) => {
    const { path, title, description } = metadata(page, match);
    const url = path && escape(origin + path);
    const safeTitle = escape(title);
    const summary = escape(description);
    const hero = page.id === 'home' ? `
    <link rel="preload" as="image" href="/assets/mpl-stadium-night.webp" fetchpriority="high" />
    <link rel="preload" as="image" href="/assets/mpl-crest.webp" fetchpriority="high" />` : '';
    if (!path) res.set('X-Robots-Tag', 'noindex, nofollow');
    if (page.id === 'missing') res.status(404);
    res.set('Cache-Control', path ? 'no-cache' : 'private, no-store');
    const location = path ? `<link rel="canonical" href="${url}" />
    <meta property="og:url" content="${url}" />` : '<meta name="robots" content="noindex, nofollow" />';
    res.send(template.replace(/<title>.*?<\/title>/, () => `<title>${safeTitle}</title>
    ${location}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Mahakal Premier League" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${summary}" />
    <meta property="og:image" content="${escape(origin)}/assets/icons/mpl-512.png" />
    <meta name="twitter:card" content="summary" />${hero}`)
      .replace(/<meta name="description" content="[^"]+"/, () => `<meta name="description" content="${summary}"`)
      .replace('<div id="root"', () => `<div id="root" data-page="${page.id}"`));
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
    const paths = [...pages.map(page => page.path), ...matches.map(row => '/matches/' + encodeURIComponent(row.id))];
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(route => '<url><loc>' + escape(origin + route) + '</loc></url>').join('\n')}
</urlset>`);
  });
  app.get('/index.html', (_req, res) => res.redirect(308, '/'));
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || /^\/(api|assets|uploads)(\/|$)/i.test(req.path)) return next();
    if (req.path === '/favicon.ico') return res.redirect(302, '/assets/icons/mpl-32.png');
    const page = resolvePage(req.path);
    if (page.id !== 'scorecard') return send(res, page);
    const row = one("SELECT * FROM matches WHERE id=? AND status != 'draft'", [page.matchId]);
    return row ? send(res, page, mapMatch(row)) : send(res, { id: 'missing' });
  });
}
