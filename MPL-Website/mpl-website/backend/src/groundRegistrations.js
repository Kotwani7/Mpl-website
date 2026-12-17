import { DomUtils, parseDocument } from 'htmlparser2';
import { createHash } from 'node:crypto';

// Only the published Players tab. Never fetch the private Form responses workbook here.
const feed = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSx_7tlsr9xt30o3_OrGKjNFmjzJljZzJFp7Iz5wyQjvepB5EchOPL6PhuL1DmCe2Fhw_VOjwJeUG0A/pubhtml/sheet?headers=false&gid=1380005321';
const { getElementsByTagName, textContent } = DomUtils;

export function parseRoster(html) {
  const rows = getElementsByTagName('tr', parseDocument(html)).filter(row =>
    row.children.some(cell => cell.name === 'th' && /^1380005321R\d+$/.test(cell.attribs.id)));
  const cells = row => row.children.filter(node => node.name === 'td');
  const headings = rows.length ? cells(rows[0]).map(textContent) : [];
  if (headings.length !== 2 || headings[0] !== 'Registered player' || headings[1] !== 'Public photo') {
    throw new Error('Unexpected player sheet headings');
  }

  const players = [];
  for (const row of rows.slice(1)) {
    const columns = cells(row);
    if (columns.length !== 2) throw new Error('Unexpected player sheet columns');
    const name = textContent(columns[0]).normalize('NFC').trim().replace(/\s+/g, ' ');
    if (name.startsWith('#') || name === 'CHECK HEADERS') throw new Error('Player sheet unavailable');
    if (!/^\p{L}[\p{L}\p{M} .’'\u200c\u200d-]{0,63}$/u.test(name)) continue;
    // Keep the actual sheet row, including gaps and duplicate names, for photo editing.
    const header = row.children.find(node => node.name === 'th');
    const sheetRow = Number(header.attribs.id.split('R')[1]) + 1;
    const src = getElementsByTagName('img', columns[1])[0]?.attribs.src;
    const photo = /^https:\/\/docs\.google\.com\/sheets-images-rt\/[A-Za-z0-9_=-]+$/.test(src) ? src : null;
    players.push({ sheetRow, name, photo });
  }
  return players;
}

async function readBody(response, limit) {
  if (!response.ok) throw new Error('Google request failed');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('Response too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function fetchPlayers() {
  const response = await fetch(feed + '&single=true&v=' + Date.now(), {
    signal: AbortSignal.timeout(8000), redirect: 'error', cache: 'no-store'
  });
  return parseRoster((await readBody(response, 6 * 1024 * 1024)).toString('utf8'));
}

// Share one Google request between visitors. A failed sync must never look like zero registrations.
export function createRosterReader(read = fetchPlayers, now = Date.now) {
  let players, pending, updated, retryAt = 0;
  return async () => {
    if (now() >= retryAt) {
      pending ??= read().then(rows => {
        players = rows;
        updated = now();
        retryAt = updated + 60000;
      }).catch(() => {
        retryAt = now() + 15000;
      }).finally(() => { pending = null; });
      await pending;
    }
    if (!players || now() - updated > 300000) return null;
    return { players, stale: now() - updated >= 60000 };
  };
}

// The Sheets image redirect is marked same-site. Resolve it here, never from a client-supplied URL.
async function fetchPortrait(src) {
  const options = { signal: AbortSignal.timeout(8000), redirect: 'manual' };
  let response = await fetch(src, options);
  if (response.status === 302) {
    const target = new URL(response.headers.get('location'));
    if (!/^https:\/\/lh\d+(-rt)?\.googleusercontent\.com$/.test(target.origin)) throw new Error('Unexpected image origin');
    response = await fetch(target, options);
  }
  const type = response.headers.get('content-type');
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) throw new Error('Invalid portrait');
  return { type, bytes: await readBody(response, 512 * 1024) };
}

// Signed image links rotate. Keep URLs stable across syncs and separate namesakes by sheet row.
function portraitId({ sheetRow, name }) {
  return createHash('sha256').update(sheetRow + ':' + name).digest('hex').slice(0, 24);
}

export function registerGroundRoutes(app, store, readRoster = createRosterReader(), loadImage = fetchPortrait) {
  const cache = new Map();
  if (store) app.patch('/api/admin/ground/portraits/:row', store.adminOnly, async (req, res) => {
    const roster = await readRoster();
    const player = roster?.players.find(p => p.sheetRow === Number(req.params.row) && p.name === req.body?.name);
    if (!player || roster.stale) return res.status(409).json({ error: 'Refresh the registration list and check the player.' });
    const url = req.body.photo;
    if (url !== '' && (typeof url !== 'string' || !/^\/uploads\/sponsors\/[a-f0-9-]{36}\.(jpeg|png|webp)$/.test(url))) {
      return res.status(400).json({ error: 'Choose a player photo.' });
    }
    const key = 'portrait:' + portraitId(player);
    if (url) store.run('INSERT OR REPLACE INTO site_settings(key,value) VALUES (?,?)', [key, url]);
    else store.run('DELETE FROM site_settings WHERE key=?', [key]);
    res.status(204).end();
  });
  app.get('/api/ground/registrations', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const roster = await readRoster();
    if (!roster) return res.status(503).json({ error: 'Ground registrations are temporarily unavailable.' });
    const version = Math.floor(Date.now() / 120000);
    const photos = new Map(store?.all("SELECT key, value FROM site_settings WHERE key LIKE 'portrait:%'").map(row => [row.key, row.value]));
    const players = roster.players.map(player => ({
      sheetRow: player.sheetRow, name: player.name,
      photo: photos.get('portrait:' + portraitId(player)) || (player.photo ? '/api/ground/portraits/' + portraitId(player) + '?v=' + version : null)
    }));
    res.json({ players, stale: roster.stale });
  });

  app.get('/api/ground/portraits/:id', async (req, res) => {
    const id = req.params.id;
    if (!/^[0-9a-f]{24}$/.test(id)) return res.sendStatus(404);
    const roster = await readRoster();
    const player = roster?.players.find(p => p.photo && portraitId(p) === id);
    if (!player) return res.sendStatus(404);
    try {
      const item = cache.get(id);
      if (!item || Date.now() >= item.expires) {
        if (cache.size >= 128) cache.delete(cache.keys().next().value);
        cache.set(id, { image: loadImage(player.photo), expires: Date.now() + 60000 });
      }
      const { type, bytes } = await cache.get(id).image;
      res.set('Cache-Control', 'public, max-age=60').type(type).send(bytes);
    } catch {
      cache.delete(id);
      res.sendStatus(502);
    }
  });
}
