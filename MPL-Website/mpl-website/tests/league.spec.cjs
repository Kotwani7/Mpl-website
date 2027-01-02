const { test, expect } = require('@playwright/test');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const season = require('../backend/data/season1-import.json');

const widths = [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const origin = 'http://127.0.0.1:4198';
const key = randomUUID();
const headers = { 'x-admin-key': key };
let service, dir;
test.use({
  baseURL: origin, reducedMotion: 'reduce', viewport: { width: 1440, height: 1057 },
  launchOptions: { channel: process.env.MPL_BROWSER || undefined, args: ['--enable-unsafe-swiftshader'] }
});
test.describe.configure({ timeout: 150000 });

test.beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'mpl-test-'));
  service = fork('backend/src/server.js', [], {
    env: { ...process.env, PORT: '4198', NODE_ENV:'production',MPL_STORAGE:'persistent', FRONTEND_ORIGIN: origin,
      ADMIN_API_KEY: key, MPL_DATA_DIR: dir, MPL_UPLOADS_DIR: path.join(dir, 'uploads') },
    silent: true
  });
  // Require this child's listening message before allowing any organiser writes.
  await new Promise((resolve, reject) => {
    service.stdout.on('data', (chunk) => { if (chunk.toString().includes('MPL API listening')) resolve(); });
    service.once('exit', () => reject(new Error('Test server could not start on port 4198.')));
  });
});
test.afterAll(async () => {
  if (service && service.exitCode === null) {
    const exit = once(service, 'exit');
    service.kill();
    await exit;
  }
  if (dir) rmSync(dir, { recursive: true, force: true });
});

let failures;
test.beforeEach(({ page }) => {
  failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') failures.push(message.text()); });
  page.on('response', (res) => { if (res.status() >= 400) failures.push(res.status() + ' ' + res.url()); });
  page.on('requestfailed', (req) => { if (!req.failure()?.errorText.includes('ABORTED')) failures.push(req.url()); });
});
test.afterEach(() => expect(failures).toEqual([]));

async function images(page) {
  const broken = await page.evaluate(async () => {
    const list = [...document.images];
    await Promise.all(list.map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); }));
    return list.filter((img) => !img.naturalWidth).map((img) => img.src);
  });
  expect(broken).toEqual([]);
}

test('league admin protects edits and restores encrypted records and uploads', async ({ page, request }) => {
  for (const path of ['access', 'backup', 'registrations', 'teams', 'players', 'sponsors']) {
    expect((await request.get('/api/admin/' + path)).status()).toBe(401);
  }
  expect((await request.get('/api/admin/access', { headers })).headers()['cache-control']).toContain('no-store');
  const original = await (await request.get('/api/admin/backup', { headers })).body();
  const restore = data => request.post('/api/admin/restore', { headers: { ...headers, 'Content-Type': 'application/octet-stream' }, data });
  await page.setViewportSize({ width: 375, height: 860 });
  await page.route('**/api/ground/registrations', route => route.fulfill({ json: { players: [], stale: false } }));
  await page.goto('/admin');
  await expect(page.getByLabel('Admin tools')).toHaveCount(0);
  await page.getByLabel('Admin key').fill(key);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const panel = page.locator('.admin-panel');
  const tab = name => page.getByLabel('Admin tools').getByRole('button', { name, exact: true }).click();
  await panel.getByLabel('Name', { exact: true }).fill('Temporary Ground Team');
  await panel.getByLabel('Short name').fill('TGT');
  await panel.getByRole('button', { name: 'Save team' }).click();
  await expect(panel.getByText('Temporary Ground Team saved.')).toBeVisible();
  await tab('Players');
  await panel.getByLabel('Name', { exact: true }).fill('Temporary League Player');
  await panel.getByLabel('Squad').selectOption({ label: 'Temporary Ground Team' });
  await panel.getByLabel('Upload photo', { exact: false }).setInputFiles('frontend/public/assets/mpl-nav.webp');
  await panel.getByRole('button', { name: 'Save player' }).click();
  await expect(panel.getByText('Temporary League Player saved.')).toBeVisible();
  const getPlayers = async () => (await request.get('/api/players')).json();
  const player = (await getPlayers()).find(p => p.name === 'Temporary League Player');
  expect(player.profileImage).toMatch(/^\/uploads\//);
  const response = await request.patch('/api/admin/players/' + player.id, { headers, data: { jerseyNumber: 32 } });
  expect((await response.json()).jerseyNumber).toBe(32);
  const teams = (await (await request.get('/api/teams?type=turf')).json()).slice(0, 2);
  const fixture = await request.post('/api/admin/fixtures', { headers, data: {
    type: 'turf', stage: 'Final', matchNo: 1, teamAId: teams[0].id, teamBId: teams[1].id,
    date: '2027-02-17', time: '14:00', venue: 'Test venue', status: 'scheduled'
  } });
  expect(fixture.status()).toBe(201);
  await tab('Sponsors');
  await expect(panel.getByText('Save sponsor')).toBeVisible();
  await tab('Registrations');
  await expect(panel.getByText('No Ground registrations yet.')).toBeVisible();
  await tab('Auction');
  await expect(panel.locator('.auction-console')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await expect(panel.locator('input[type=password]')).toHaveCount(0);
  for (const name of ['Jerseys', 'Fixtures', 'Website', 'Backups']) {
    await tab(name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBe(0);
  }
  const download = page.waitForEvent('download');
  await panel.getByText('Download backup').click();
  const saved = readFileSync(await (await download).path());
  expect(saved.includes('Temporary League Player')).toBe(false);
  expect((await restore(saved.subarray(0, 128))).status()).toBe(400);
  expect((await restore(original)).status()).toBe(204);
  expect((await getPlayers()).some(p => p.id === player.id)).toBe(false);
  expect((await restore(saved)).status()).toBe(204);
  expect((await getPlayers()).find(p => p.id === player.id).jerseyNumber).toBe(32);
  expect((await request.get(player.profileImage)).status()).toBe(200);
  expect((await restore(original)).status()).toBe(204);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Admin key')).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(key);
});

test('Stadium Noir, 12 logos and all page widths', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('mpl-theme', 'midnight'));
  const routes = {
    '/?theme=ivory': '.crest-model[data-ready="true"]', '/tournaments': '.tournament-card', '/ground': '.match-list',
    '/turf': '.match-card', '/teams': '.team-card', '/players': '.player-card', '/leaderboards': '.leaderboard-row',
    '/jerseys': '.jersey-stage canvas', '/auction': '.auction-row-action', '/register': '.registration-form',
    '/sponsors': '.partners-empty', '/matches/s1m-27901599': '.innings-total'
  };
  for (const [route, selector] of Object.entries(routes)) {
    await page.goto(route);
    await page.locator(selector).first().waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'noir');
    await expect(page.locator('.appearance')).toHaveCount(0);
    await images(page);
    if (route === '/teams') {
      const paths = await page.locator('.team-card img').evaluateAll((els) => els.map((el) => el.src));
      expect(new Set(paths).size).toBe(12);
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 768 ? 1068 : 1057 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(overflow, route + ' at ' + width).toBe(0);
      if ([390, 1440].includes(width) && (route.startsWith('/?') || route.startsWith('/matches/'))) {
        await page.screenshot({ path: info.outputPath((route.startsWith('/?') ? 'home-' : 'scorecard-') + width + '.png') });
      }
    }
  }
});

test('all match URLs, scorebook rows, totals and unknown IDs', async ({ request, page }) => {
  expect((await request.get('/api/matches/unknown')).status()).toBe(404);
  const matches = await (await request.get('/api/matches')).json();
  expect(matches.length).toBe(19);
  let innings = 0, batting = 0, bowling = 0;
  for (const match of matches) {
    const url = '/matches/' + match.id;
    const response = await page.goto(url);
    expect(response.ok()).toBe(true);
    await expect(page).toHaveTitle(new RegExp(match.stage));
    const expected = season.innings.filter((item) => item.matchId === match.id);
    await expect(page.locator('.innings')).toHaveCount(expected.length);
    await expect(page.locator('.score-side img')).toHaveCount(2);
    await images(page);
    for (const [index, item] of expected.entries()) {
      await page.locator('.innings-switch button').nth(index).click();
      const section = page.locator('.innings:visible');
      await expect(section.locator('.innings-total b')).toHaveText(item.runs + '/' + item.wickets);
      const bat = season.batting.filter((entry) => entry.inningsId === item.id);
      const bowl = season.bowling.filter((entry) => entry.inningsId === item.id);
      for (const [label, records] of [['Batting', bat], ['Bowling', bowl]]) {
        const rows = section.getByRole('region', { name: label }).locator('tbody tr');
        const fields = label === 'Batting' ? ['runs', 'balls', 'fours', 'sixes', 'strikeRate']
          : ['overs', 'maidens', 'runsConceded', 'wickets', 'economy', 'dotBalls', 'wides', 'noBalls'];
        const values = await rows.evaluateAll((els) => els.map((tr) => [...tr.querySelectorAll('td')].map((td) => Number(td.textContent))));
        expect(values).toEqual(records.map((entry) => fields.map((field) => entry[field])));
      }
      innings++;
      batting += bat.length;
      bowling += bowl.length;
    }
  }
  expect([innings, batting, bowling]).toEqual([40, 264, 194]);
});

test('four-innings final, sharing, profile, print, history and refresh', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.locator('.result-line__scores').click();
  const finalUrl = origin + '/matches/s1m-27901599';
  await expect(page).toHaveURL(finalUrl);
  await page.reload();
  await expect(page.locator('.innings-total b')).toHaveText(['29/8', '40/7', '12/8', '4/0']);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Warriors.*Shambhu/);
  await page.locator('.innings:visible .score-table button').first().click();
  await expect(page.locator('.profile-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Copy link' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(finalUrl);
  await page.evaluate(() => { navigator.share = async ({ url }) => { window.shared = url; }; });
  await page.getByRole('button', { name: 'Share match' }).click();
  expect(await page.evaluate(() => window.shared)).toBe(finalUrl);
  const href = await page.getByText('WhatsApp').first().getAttribute('href');
  expect(decodeURIComponent(href)).toContain(finalUrl);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.innings:visible')).toHaveCount(4);
  await page.emulateMedia({ media: 'screen' });
  await page.goBack();
  await expect(page.locator('.result-line')).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(finalUrl);
  await page.getByText('Turf matches').click();
  await page.locator('.view-more').click();
  await expect(page.locator('.match-card')).toHaveCount(19);
  await page.locator('.match-card').first().click();
  await expect(page).toHaveURL(/matches\/s1m-/);
  await page.locator('.match-ticker__match').first().click();
  await expect(page).toHaveURL(finalUrl);
});

test.describe('mobile menu', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
  test('a tap still navigates after a link loses focus without a target', async ({ page }) => {
    await page.goto('/');
    const toggle = page.locator('.site-menu-toggle');
    const menu = page.locator('#site-menu-panel');
    await toggle.tap();
    await expect(menu).toBeVisible();
    // WebKit can clear focus before dispatching a tap on the next link.
    await menu.locator('a').first().evaluate(link => { link.focus(); link.blur(); });
    await expect(menu).toBeVisible();
    await menu.getByText('3D Jerseys').tap();
    await expect(page).toHaveURL(/\/jerseys$/);
    await expect(menu).toBeHidden();
    await expect(page.locator('.jersey-stage canvas')).toBeVisible();
    await toggle.tap();
    await menu.getByText('Teams').tap();
    await page.locator('.team-card').first().waitFor();
    await page.evaluate(() => window.scrollTo(0, 650));
    await toggle.tap();
    await menu.getByText('Sponsors').tap();
    await expect(page).toHaveURL(/\/sponsors$/);
    await toggle.tap();
    await page.touchscreen.tap(4, 200);
    await expect(menu).toBeHidden();
    await toggle.press('Enter');
    await expect(menu.getByRole('link', { name: 'Home' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(menu.getByRole('link', { name: 'Sponsors' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(menu).toBeHidden();
  });
});

test('Season 1 portraits stay with the completed Turf tournament', async ({ page, request }, info) => {
  const { season1Auction } = await import('../shared/season1-auction.mjs');
  const assigned = season1Auction.filter(p => p.teamId);
  const archiveNames = assigned.filter(p => !p.playerId).map(p => p.name);
  expect(archiveNames).toHaveLength(20);
  expect(season1Auction.length - assigned.length).toBe(60);
  const linked = season1Auction.filter(p => p.playerId);
  const players = await (await request.get('/api/players')).json();
  expect(players).toHaveLength(143);
  expect(new Set(linked.map(p => p.playerId)).size).toBe(linked.length);
  for (const entry of linked) {
    expect(players.find(p => p.id === entry.playerId)).toMatchObject({
      sourceSeason: 'Season 1', type: 'turf', teamId: entry.teamId, profileImage: entry.profileImage
    });
  }
  expect((await (await request.get('/api/auction/summary')).json()).totals.totalPlayers).toBe(143);
  await page.goto('/players');
  await expect(page.locator('.player-avatar img')).toHaveCount(131);
  await images(page);
  const photos = await page.locator('.player-avatar img').evaluateAll(nodes => nodes.map(img => img.getAttribute('src')));
  expect(new Set(photos).size).toBe(131);
  expect(photos.sort()).toEqual(assigned.map(p => p.profileImage).filter(Boolean).sort());
  const archive = page.locator('.auction-archive .player-card strong');
  await expect(archive).toHaveText(archiveNames);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 940 });
    await page.screenshot({ path: info.outputPath('players-' + width + '.png') });
  }
  const search = page.getByRole('searchbox');
  await search.fill('Vansh Kotwani');
  await page.locator('.player-card').click();
  await expect(page.locator('.profile-avatar img')).toHaveAttribute('src', season1Auction.find(p => p.name === 'Vansh Kotwani').profileImage);
  await page.keyboard.press('Escape');
  await search.fill('Lakhan');
  await expect(page.locator('.player-card, .auction-archive')).toHaveCount(0);
  await expect(page.getByText(/No matching players/)).toBeVisible();
  await search.fill('Vinu Valecha');
  await expect(page.locator('.player-avatar')).toHaveText('VV');
  await page.locator('.player-card').click();
  await expect(page.locator('.profile-stats')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/turf');
  await page.locator('.console-tab').filter({ hasText: 'Players' }).click();
  await expect(page.locator('.player-avatar img')).toHaveCount(131);
  await expect(archive).toHaveText(archiveNames);
  await page.locator('.season-select-label select').selectOption('Season 2');
  await expect(page.locator('.player-card, .auction-archive')).toHaveCount(0);
  await expect(page.getByText('Squads to be announced.')).toBeVisible();
});

test('phone navigation, player filters, profiles, leaderboards and auction', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto('/');
  await page.locator('.site-menu-toggle').click();
  await page.locator('#site-menu-panel a[href="/players"]').click();
  await expect(page.locator('.roster-players:not(.auction-archive) .player-card')).toHaveCount(143);
  await page.locator('.roster-team-filter select').selectOption('s1-theroyalwarriors');
  await page.getByRole('searchbox').fill('Praveen Ochani');
  await expect(page.locator('.player-card')).toHaveCount(1);
  await page.locator('.player-card').click();
  await expect(page.locator('.profile-modal')).toContainText('Praveen Ochani');
  await page.keyboard.press('Escape');
  await expect(page.locator('.player-card')).toBeFocused();
  await page.goto('/leaderboards');
  await expect(page.locator('.leaderboard-row')).toHaveCount(10);
  await page.locator('.metric-tabs button').nth(1).click();
  await expect(page.locator('.leaderboard-row')).toHaveCount(10);
  await page.goto('/auction');
  await expect(page.locator('.auction-row-action').first()).toBeDisabled();
  await page.locator('.auction-search input').fill('Praveen Ochani');
  await expect(page.locator('.auction-row-action')).toHaveCount(1);
  await page.locator('.auction-key-field input').fill(key);
  await page.locator('.auction-row-action').click();
  await expect(page.locator('.auction-current-player')).toContainText('Praveen Ochani');
});

test('announced tournament details, season crests and Ground form agree across pages', async ({ page, request }) => {
  await page.route('**/api/ground/registrations', route => route.fulfill({ json: { players: [], stale: false } }));
  const form = 'https://docs.google.com/forms/d/e/1FAIpQLSchWel1b5I3G1FoRBPeEX0OAtLmttyMlbiPNGUyx6f60UDZwg/viewform?usp=publish-editor';
  const editions = await (await request.get('/api/tournaments')).json();
  expect(editions.find(t => t.id === 's2-ground-2027')).toMatchObject({
    startDate: '2027-02-17', endDate: '2027-02-21', venue: 'Navy Ground, Ulhasnagar',
    teamCount: 16, overs: 8, registrationUrl: form
  });
  expect(editions.find(t => t.id === 's1-turf-2026')).toMatchObject({
    venue: 'Seva Sadan Turf, Ulhasnagar', teamCount: 12, overs: 8
  });
  expect(editions.find(t => t.id === 's2-turf-2027').crest).toBeUndefined();
  await page.setViewportSize({ width: 375, height: 840 });
  for (const route of ['/', '/tournaments', '/ground', '/register', '/teams?format=ground']) {
    await page.goto(route);
    const link = page.locator('a[href*="docs.google.com/forms"]');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', form);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(page.locator('main')).toContainText('17–21 February 2027');
    await expect(page.locator('main')).toContainText('16 teams · 8 overs');
    await expect(page.locator('main')).toContainText('Navy Ground, Ulhasnagar');
  }
  await expect(page.locator('.edition-crest')).toHaveAttribute('src', /season-2-ground.webp$/);
  await page.locator('.roster-format-tabs').getByText('Turf').click();
  await expect(page.locator('.edition-crest')).toHaveAttribute('src', /season-1-turf.webp$/);
  await expect(page.locator('.edition-facts')).toContainText('Seva Sadan Turf, Ulhasnagar');
  await expect(page.locator('.edition-facts')).toContainText('12 teams · 8 overs');
  await expect(page.locator('a[href*="docs.google.com/forms"]')).toHaveCount(0);
  await images(page);
});

test('Ground registrations separate squads, match photo rows and work on mobile', async ({ page }) => {
  const players = [
    { name: 'Test Player', sheetRow: 2, photo: '/assets/mpl-nav.webp' },
    { name: 'Test Player', sheetRow: 5, photo: null },
    { name: 'Second Name', sheetRow: 6, photo: null }
  ];
  await page.route('**/api/ground/registrations', route => route.fulfill({ json: { players, stale: false } }));
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto('/teams');
  await expect(page.locator('.ground-player')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ground registrations' }).click();
  await expect(page.locator('.ground-player')).toHaveCount(3);
  await expect(page.locator('.ground-player img')).toHaveCount(1);
  await images(page);
  await expect(page.locator('.ground-player a')).toHaveCount(0);
  await page.getByRole('searchbox').fill('test');
  await expect(page.locator('.ground-player')).toHaveCount(2);
  await page.getByRole('searchbox').fill('unknown');
  await expect(page.getByText('No registered players match your search.')).toBeVisible();
  await page.locator('.roster-format-tabs').getByText('Turf').click();
  await expect(page.locator('.ground-players')).toHaveCount(0);
  await page.goto('/admin/players');
  await expect(page.locator('.ground-player a').nth(0)).toHaveAttribute('href', /&range=B2$/);
  await expect(page.locator('.ground-player a').nth(1)).toHaveAttribute('href', /&range=B5$/);
  await page.getByRole('searchbox').fill('second');
  await expect(page.locator('.ground-player a')).toHaveAttribute('href', /&range=B6$/);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await page.route('**/api/ground/registrations', route => route.fulfill({ json: { players: [], stale: false } }));
  await page.goto('/teams?format=ground');
  await expect(page.locator('.ground-players')).toContainText('No players listed yet.');
});

test('Turf registration stays closed on production seed and validates when enabled', async ({ page, request }) => {
  await page.goto('/register');
  await expect(page.locator('.registration-form')).toContainText('closed');
  expect((await request.post('/api/registrations', { data: {} })).status()).toBe(400);
  expect((await request.patch('/api/admin/site', { headers, data: { registrationOpen: true } })).ok()).toBe(true);
  await page.reload();
  await expect(page.locator('#registration-format')).toHaveCount(0);
  await expect(page.locator('.edition-entry a')).toBeVisible();
  await page.locator('.form-submit').click();
  expect(await page.locator('form.registration-form').evaluate((form) => form.checkValidity())).toBe(false);
  await page.locator('input[type="number"]').fill('12');
  expect(await page.locator('input[type="number"]').evaluate((input) => input.validity.rangeUnderflow)).toBe(true);
});

test('original two-sided crest, edge views, reduced motion without a pause button', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('.crest-model[data-ready="true"]').waitFor();
  const canvas = page.locator('.crest-model canvas');
  await images(page);
  const box = await canvas.boundingBox();
  const frame = () => page.screenshot({ clip: box });
  // A WebGL frame may still be in the compositor after requestAnimationFrame.
  // Establish a stable baseline before checking the full motion-free interval.
  const settledFrame = async () => {
    let last = await frame();
    await expect.poll(async () => {
      const next = await frame();
      const stable = next.equals(last);
      last = next;
      return stable;
    }, { timeout: 4000, intervals: [100] }).toBe(true);
    return last;
  };
  const front = await settledFrame();
  await delay(260);
  expect((await frame()).equals(front)).toBe(true);
  for (const degrees of [0, 90, 180, 270]) {
    if (degrees) {
      await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * .75, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    const capture = await page.screenshot({ clip: box, path: info.outputPath('crest-' + degrees + '.png') });
    if (degrees % 180) expect(capture.length).toBeLessThan(front.length * .35);
    else expect(capture.length).toBeGreaterThan(front.length * .85);
  }
  await expect(page.locator('.season__seal button')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const rotating = await frame();
  await delay(500);
  expect((await frame()).equals(rotating)).toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(0, 0);
  // Let the last queued WebGL frame reach the compositor before comparing pixels.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // A change to the OS preference and the GPU presentation happen asynchronously.
  // Require an entire stable interval, starting only once the preference is active.
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await expect.poll(async () => {
    const paused = await frame();
    await delay(500);
    return (await frame()).equals(paused);
  }, { timeout: 5000 }).toBe(true);
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.includes('JerseyViewer')))).toBe(false);
});

test('the crest completes a continuous turn every twelve seconds', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/');
  await page.locator('.crest-model[data-ready="true"]').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  const clip = await page.locator('.crest-model').boundingBox();
  const sample = async () => page.screenshot({ clip });
  const settledFrame = async () => {
    let frame = await sample();
    await expect.poll(async () => {
      const next = await sample();
      const stable = next.equals(frame);
      frame = next;
      return stable;
    }).toBe(true);
    return frame;
  };
  // The rendering worker runs on real time. Drain its in-flight frame before
  // advancing the frozen clock, or the baseline can predate the clock jump.
  await settledFrame();
  await page.clock.fastForward(16);
  const initial = await settledFrame();
  await page.clock.fastForward(3000);
  await expect.poll(async () => (await sample()).equals(initial)).toBe(false);
  await page.clock.fastForward(9000);
  await expect.poll(async () => (await sample()).equals(initial)).toBe(true);
});

test('WebGL unavailable keeps the home crest and offers a retry without a flat jersey', async ({ page }) => {
  await page.addInitScript(() => {
    // Simulate a device without either WebGL rendering path.
    window.OffscreenCanvas = undefined;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.includes('webgl') ? null : get.call(this, kind, ...args);
    };
  });
  await page.goto('/');
  await page.locator('.franchise').first().waitFor();
  await expect(page.locator('.crest-model img')).toBeVisible();
  await expect(page.locator('.crest-model canvas')).toHaveCount(0);
  await images(page);
  const logos = page.locator('.league-header .league-wordmark img, .crest-model img, .league-footer .league-wordmark img');
  await expect(logos).toHaveCount(3);
  const transforms = () => logos.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).transform));
  expect(await transforms()).toEqual(['none', 'none', 'none']);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const first = await transforms();
  await expect.poll(async () => (await transforms()).every((t, i) => t !== 'none' && t !== first[i])).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(transforms).toEqual(['none', 'none', 'none']);
  await page.goto('/jerseys?team=s1-dariyashahknightriders');
  await expect(page.locator('#jerseys [role="alert"]')).toContainText('WebGL');
  await expect(page.locator('#jerseys img, #jerseys canvas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#jerseys [role="alert"]')).toBeVisible();
});

test('Turf and Ground rails filter independently and open squads', async ({ page }) => {
  await page.route('**/api/ground/registrations', route => route.fulfill({ json: { players: [], stale: false } }));
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/');
  const turf = page.getByRole('region', { name: 'Turf teams' });
  const ground = page.getByRole('region', { name: 'Ground teams' });
  await expect(turf.locator('.franchise')).toHaveCount(12);
  await expect(ground).toContainText('Ground teams to be announced.');
  await ground.getByText('All teams').click();
  await expect(page).toHaveURL(/teams\?format=ground$/);
  await expect(page.locator('.roster-format-tabs [aria-pressed=true]')).toHaveText('Open Ground');
  await expect(page.locator('.team-card')).toHaveCount(0);
  // Use the existing teams in a browser-only fixture. Never change league records.
  await page.route('**/api/teams', async route => {
    const response = await route.fetch();
    const teams = await response.json();
    await route.fulfill({ response, json: teams.map((team, i) => ({
      ...team, type: i < 4 ? 'ground' : i < 8 ? 'both' : 'turf'
    })) });
  });
  await page.goto('/');
  await expect(turf.locator('.franchise')).toHaveCount(8);
  await expect(ground.locator('.franchise')).toHaveCount(8);
  await ground.getByRole('button', { name: 'Next Ground teams' }).click();
  await expect.poll(() => ground.locator('.franchises__rail').evaluate(row => row.scrollLeft)).toBeGreaterThan(0);
  expect(await turf.locator('.franchises__rail').evaluate(row => row.scrollLeft)).toBe(0);
  const buttons = turf.locator('.franchise');
  await buttons.first().press('ArrowRight');
  await expect(buttons.nth(1)).toBeFocused();
  const name = await buttons.nth(1).innerText();
  await page.keyboard.press('Enter');
  await expect(page.locator('.roster-team-filter option:checked')).toHaveText(name);
  await page.goBack();
  await turf.getByText('All teams').click();
  await expect(page.locator('.team-card')).toHaveCount(8);
});

test('the 3D viewer opens directly and loads all 12 kits without artwork or template controls', async ({ page }) => {
  const textures = new Set();
  page.on('response', response => {
    if (response.ok() && response.url().includes('/assets/jersey/teams/')) textures.add(response.url());
  });
  await page.goto('/jerseys');
  const select = page.getByLabel('Choose team');
  await expect(select.locator('option')).toHaveCount(12);
  await expect(page.locator('#jerseys img, #jerseys details, #jerseys a[download], #jerseys input[type=file]')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name:'Print “ICON” on my jersey' })).toBeChecked();
  await expect(page.locator('#jerseys input, #jerseys select')).toHaveCount(4);
  await expect(page.locator('.jersey-stage canvas')).toBeVisible();
  for (const option of await select.locator('option').evaluateAll(list => list.map(o => ({ id: o.value, name: o.text })))) {
    await select.selectOption(option.id);
    await expect(page.locator('.kit-feedback')).toContainText(option.name);
    await expect(page.locator('.jersey-stage')).toHaveAttribute('aria-busy', 'false');
  }
  expect(textures.size).toBe(12);
  expect([...textures].some(url => url.endsWith('achal-1.avif'))).toBe(true);
});

test('jersey camera controls on desktop and mobile', async ({ page }) => {
  await page.goto('/jerseys');
  await expect(page.locator('.jersey-stage canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Rotate automatically' }).click();
  await page.getByRole('button', { name: 'Pause rotation' }).click();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const side of ['BACK', 'LEFT', 'RIGHT', 'FRONT']) {
      const control = page.locator('.jersey-stage__views').getByText(side);
      await control.click();
      await expect(control).toHaveAttribute('aria-pressed', 'true');
    }
    await page.locator('.jersey-stage__views').getByText('RESET').click();
  }
});

test('personalised back follows the selected kit and resets without publishing', async ({ page }) => {
  const writes = [];
  page.on('request', req => { if (req.method() !== 'GET') writes.push(req.url()); });
  await page.goto('/jerseys?team=s1-dariyashahknightriders');
  const name = page.getByLabel('Player name');
  const number = page.getByLabel('Jersey number');
  const back = page.locator('.jersey-stage__views').getByText('BACK');
  const status = page.locator('.kit-feedback');
  await back.click();
  await expect(back).toHaveAttribute('aria-pressed', 'true');
  await expect(status).toContainText('ACHAL · 1');
  const canvas = page.locator('.jersey-stage canvas');
  const frame = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return canvas.screenshot();
  };
  // The print texture is regenerated when the web font arrives. Capture a
  // settled baseline and allow a WebGL repaint before comparing the reset.
  await page.evaluate(() => document.fonts.ready.then(() => true));
  let original = await frame();
  await expect.poll(async () => {
    const next = await frame();
    const stable = next.equals(original);
    original = next;
    return stable;
  }).toBe(true);
  await page.getByRole('button', { name: 'Rotate automatically' }).click();
  await name.fill('Vansh');
  await expect(status).toContainText('VANSH · 1');
  await expect(back).toHaveAttribute('aria-pressed', 'true');
  await number.fill('0x7');
  await expect(number).toHaveValue('07');
  await expect(status).toContainText('VANSH · 07');
  expect((await frame()).equals(original)).toBe(false);
  await page.getByRole('button', { name: 'Reset print' }).click();
  await expect(status).toContainText('ACHAL · 1');
  await expect.poll(async () => (await frame()).equals(original)).toBe(true);
  await page.setViewportSize({ width: 320, height: 780 });
  await number.fill('1008');
  await name.fill('SINGH');
  const select = page.getByLabel('Choose team');
  for (const id of await select.locator('option').evaluateAll(options => options.map(o => o.value))) {
    await select.selectOption(id);
    await expect(status).toContainText('SINGH · 1008');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await page.reload();
  await expect(name).toHaveValue('');
  await expect(number).toHaveValue('');
  expect(writes).toEqual([]);
});

test('organiser API preserves original files and published panels load only as 3D textures', async ({ page, request }) => {
  const team = 's1-dariyashahknightriders';
  const endpoint = '/api/admin/teams/' + team + '/jersey';
  const board = 'frontend/public/assets/jersey/teams/dariyashah-knight-riders-achal-1.jpg';
  expect((await request.post(endpoint, { data: {} })).status()).toBe(401);
  expect((await request.post(endpoint, { headers, data: {
    fileName: 'invalid.png', mimeType: 'image/png', dataUrl: 'data:image/png;base64,' + 'A'.repeat(120)
  } })).status()).toBe(400);
  const asset = (file, mimeType) => ({
    fileName: path.basename(file), mimeType,
    dataUrl: 'data:' + mimeType + ';base64,' + readFileSync(file).toString('base64')
  });
  const response = await request.post(endpoint, { headers, data: {
    front: asset('frontend/public/assets/jersey/sultan-front.png', 'image/png'),
    back: asset('frontend/public/assets/jersey/sultan-back.png', 'image/png'),
    originals: {
      board: asset(board, 'image/jpeg'),
      left: asset('frontend/public/assets/team-logos/256/dkr.webp', 'image/webp'),
      right: asset('frontend/public/assets/mpl-season-2-transparent.png', 'image/png')
    }
  } });
  expect(response.status()).toBe(201);
  const db = new DatabaseSync(path.join(dir, 'mpl.sqlite'), { readOnly: true });
  try {
    const originals = db.prepare('SELECT part,content FROM team_jersey_sources WHERE team_id=?').all(team);
    expect(originals).toHaveLength(3);
    expect(Buffer.from(originals.find(row => row.part === 'board').content).equals(readFileSync(board))).toBe(true);
  } finally { db.close(); }
  const published = await (await request.get('/api/jerseys/' + team)).json();
  const requests = new Set();
  page.on('response', res => { if (res.ok()) requests.add(new URL(res.url()).pathname); });
  await page.goto('/jerseys?team=' + team);
  await expect(page.locator('.kit-feedback')).toContainText('Dariyashah Knight Riders');
  expect(requests.has(published.frontImageUrl)).toBe(true);
  expect(requests.has(published.backImageUrl)).toBe(true);
  await expect(page.locator('#jerseys img')).toHaveCount(0);
  await expect(page.locator('.jersey-stage canvas')).toBeVisible();
});

test('protected sponsor artwork, ordering, four-second interval, keyboard and swipe', async ({ page, request }, info) => {
  expect((await request.get('/api/admin/sponsors')).status()).toBe(401);
  await page.goto('/sponsors');
  await expect(page.locator('.partners-empty')).toContainText('Partners to be announced');
  await page.getByText('Organiser access').click();
  await page.getByLabel('Organiser key').fill(key);
  await page.getByText('Manage sponsors').click();
  const form = page.locator('.sponsor-admin');
  await form.getByLabel('Name', { exact: true }).fill('Test artwork A');
  await form.getByLabel('Verified website').fill('https://example.org/');
  await form.getByLabel('Display order').fill('2');
  await form.locator('[type=file]').setInputFiles({
    name: 'test.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text x="30" y="45" fill="white">Test only</text></svg>')
  });
  await form.getByText('Save sponsor').click();
  await expect(form.getByRole('status')).toContainText('hidden');
  await expect(page.locator('.partners-empty')).toContainText('Partners to be announced');
  await form.getByLabel('Show on website').check();
  await form.getByText('Save sponsor').click();
  await expect(form.getByRole('status')).toContainText('visible');
  await images(page);
  const second = await request.post('/api/admin/sponsors', { headers, data: {
    name: 'Test artwork B', tier: 'Title Sponsor', displayOrder: 1, slideKind: 'banner',
    bannerImageUrl: '/assets/mpl-season-2-transparent.png', active: true
  } });
  expect(second.status()).toBe(201);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.mouse.move(1, 1);
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.goto('/');
  const spot = page.locator('.partner-spot');
  const slide = spot.locator('.sponsor-slide');
  await expect(slide).toContainText('Test artwork B');
  await page.clock.fastForward(4500);
  await expect(slide).toContainText('Test artwork B');
  await spot.getByLabel('Play sponsor slideshow').click();
  await page.clock.fastForward(3999);
  await expect(slide).toContainText('Test artwork B');
  await page.clock.fastForward(1);
  await expect(slide).toContainText('Test artwork A');
  await expect(slide.locator('a')).toHaveAttribute('href', 'https://example.org/');
  await spot.getByLabel('Pause sponsor slideshow').click();
  await page.clock.fastForward(4500);
  await expect(slide).toContainText('Test artwork A');
  await images(page);
  await page.screenshot({ path: info.outputPath('sponsor-mobile.png') });
  await spot.locator('.sponsor-motion-control').press('ArrowRight');
  await expect(slide).toContainText('Test artwork B');
  await spot.evaluate((el) => {
    for (const [type, x] of [['touchstart', 200], ['touchend', 60]]) {
      const touch = new Touch({ identifier: 1, target: el, clientX: x, clientY: 60 });
      el.dispatchEvent(new TouchEvent(type, { changedTouches: [touch], bubbles: true }));
    }
  });
  await expect(slide).toContainText('Test artwork A');
});
