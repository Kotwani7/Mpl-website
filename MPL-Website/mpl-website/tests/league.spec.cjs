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

const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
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
    env: { ...process.env, PORT: '4198', NODE_ENV: 'production', FRONTEND_ORIGIN: origin,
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

test('Stadium Noir, 12 logos and all page widths', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('mpl-theme', 'midnight'));
  const routes = {
    '/?theme=ivory': '.crest-motion', '/tournaments': '.tournament-card', '/ground': '.match-list',
    '/turf': '.match-card', '/teams': '.team-card', '/players': '.player-card', '/leaderboards': '.leaderboard-row',
    '/jerseys': '.jersey-preview-prompt', '/auction': '.auction-row-action', '/register': '.registration-form',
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

test('phone navigation, player filters, profiles, leaderboards and auction', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto('/');
  await page.locator('.site-menu-toggle').click();
  await page.locator('#site-menu-panel a[href="/players"]').click();
  await expect(page.locator('.player-card')).toHaveCount(143);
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

test('original two-sided crest, edge views, reduced motion and pause', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('.crest-motion').waitFor();
  const canvas = page.locator('.crest-model canvas');
  const box = await canvas.boundingBox();
  const frame = () => page.screenshot({ clip: box });
  await images(page);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const front = await frame();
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
  await page.getByLabel('Resume crest rotation').click();
  const rotating = await frame();
  await delay(500);
  expect((await frame()).equals(rotating)).toBe(false);
  await page.getByLabel('Pause crest rotation').click();
  await expect(page.getByLabel('Resume crest rotation')).toBeVisible();
  await page.mouse.move(0, 0);
  // Let the last queued WebGL frame reach the compositor before comparing pixels.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await delay(250);
  const paused = await frame();
  await delay(350);
  expect((await frame()).equals(paused)).toBe(true);
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.includes('JerseyViewer')))).toBe(false);
});

test('the crest completes a continuous turn every twelve seconds', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/');
  await page.getByLabel('Pause crest rotation').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.clock.fastForward(16);
  const clip = await page.locator('.crest-model').boundingBox();
  const initial = await page.screenshot({ clip });
  await page.clock.fastForward(3000);
  expect((await page.screenshot({ clip })).equals(initial)).toBe(false);
  await page.clock.fastForward(9000);
  expect((await page.screenshot({ clip })).equals(initial)).toBe(true);
});

test('WebGL unavailable keeps the original PNG', async ({ page }) => {
  await page.addInitScript(() => {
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
  await page.goto('/jerseys?team=s1-dariyashahknightriders');
  await page.getByText('Load 3D preview').click();
  await expect(page.locator('.jersey-flat img')).toHaveAttribute('src', /achal-1.jpg$/);
  await page.getByLabel('Back name').fill('RAJ');
  await expect(page.locator('.jersey-flat canvas')).toHaveAttribute('aria-label', /RAJ · 1$/);
  await page.getByText('Reset print').click();
  await expect(page.locator('.jersey-flat img')).toHaveAttribute('src', /achal-1.jpg$/);
  await page.getByText('Blank template', { exact: true }).click();
  await expect(page.locator('.jersey-flat img')).toHaveAttribute('src', /mpl-panel-guide.svg$/);
});

test('Turf and Ground rails filter independently and open squads', async ({ page }) => {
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

test('every Season 1 squad has a distinct full-resolution board and working templates', async ({ page, request }) => {
  await page.goto('/jerseys');
  const select = page.getByLabel('Choose team');
  await expect(select.locator('option')).toHaveCount(12);
  const teams = await select.locator('option').evaluateAll(options => options.map(o => o.value));
  const boards = new Set();
  const image = page.locator('.jersey-preview-prompt img');
  for (const id of teams) {
    await select.selectOption(id);
    const { src, width, height } = await image.evaluate(async img => {
      await img.decode();
      return { src: img.getAttribute('src'), width: img.naturalWidth, height: img.naturalHeight };
    });
    expect([width, height]).toEqual([1280, 720]);
    if (id === 's1-dariyashahknightriders') expect(src).toBe('/assets/jersey/teams/dariyashah-knight-riders-achal-1.jpg');
    boards.add(src);
  }
  expect(boards.size).toBe(12);
  const urls = await page.locator('#jerseys a[download]').evaluateAll(links => links.map(a => a.href));
  expect(urls).toHaveLength(8);
  for (const url of urls) {
    const res = await request.get(url);
    expect(res.ok()).toBe(true);
    if (url.endsWith('.glb')) {
      const bytes = await res.body();
      expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
      expect(bytes.readUInt32LE(8)).toBe(bytes.length);
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(gltf.materials.map(m => m.name)).toEqual(['Front', 'Back']);
    } else {
      expect(await res.text()).toMatch(/^<svg /);
    }
  }
});

test('lazy jersey viewer and camera controls on desktop and mobile', async ({ page }) => {
  await page.goto('/jerseys');
  await expect(page.locator('.jersey-preview-prompt')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByText('Load 3D preview').click();
  await expect(page.locator('.jersey-stage canvas')).toBeVisible();
  await page.getByLabel('Choose team').selectOption('s1-dariyashahknightriders');
  await expect(page.locator('.jersey-stage__uploaded')).toHaveText('Team artwork');
  await expect(page.locator('.jersey-board summary')).toContainText('ACHAL · #1');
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
  await page.getByRole('button', { name: 'Personalise jersey' }).click();
  const name = page.getByLabel('Back name');
  const number = page.getByLabel('Jersey number');
  const back = page.locator('.jersey-stage__views').getByText('BACK');
  const status = page.locator('.jersey-stage__uploaded');
  await expect(name).toBeFocused();
  await expect(back).toHaveAttribute('aria-pressed', 'true');
  await expect(status).toHaveText('Team artwork');
  const canvas = page.locator('.jersey-stage canvas');
  const frame = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return canvas.screenshot();
  };
  const original = await frame();
  await page.getByRole('button', { name: 'Rotate automatically' }).click();
  await name.fill('Vansh');
  await expect(status).toContainText('VANSH · 1');
  await expect(back).toHaveAttribute('aria-pressed', 'true');
  await number.fill('0x7');
  await expect(number).toHaveValue('07');
  await expect(status).toContainText('VANSH · 07');
  expect((await frame()).equals(original)).toBe(false);
  await page.getByRole('button', { name: 'Reset print' }).click();
  await expect(status).toHaveText('Team artwork');
  expect((await frame()).equals(original)).toBe(true);
  await page.setViewportSize({ width: 320, height: 780 });
  await number.fill('1008');
  await name.fill('SINGH');
  const select = page.getByLabel('Choose team');
  for (const id of await select.locator('option').evaluateAll(options => options.map(o => o.value))) {
    await select.selectOption(id);
    await expect(status).toContainText('SINGH · 1008');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await page.getByText('Blank template', { exact: true }).click();
  await expect(status).toHaveText('Blank template');
  await page.getByText('Team design', { exact: true }).click();
  await expect(status).toContainText('SINGH · 1008');
  await page.reload();
  await expect(name).toHaveValue('');
  await expect(number).toHaveValue('');
  expect(writes).toEqual([]);
});

test('preview, adjust, discard and publish kit originals with organiser access', async ({ page, request }) => {
  const team = 's1-dariyashahknightriders';
  const endpoint = '/api/admin/teams/' + team + '/jersey';
  const board = 'frontend/public/assets/jersey/teams/dariyashah-knight-riders-achal-1.jpg';
  expect((await request.post(endpoint, { data: {} })).status()).toBe(401);
  expect((await request.post(endpoint, { headers, data: {
    fileName: 'invalid.png', mimeType: 'image/png', dataUrl: 'data:image/png;base64,' + 'A'.repeat(120)
  } })).status()).toBe(400);
  await page.goto('/jerseys');
  await page.getByLabel('Choose team').selectOption(team);
  await page.getByText('Preview or upload artwork').click();
  await page.getByLabel('MPL design board').setInputFiles(board);
  await expect(page.locator('.jersey-stage__uploaded')).toHaveText('Unsaved preview');
  await expect(page.getByText('Save selected sides')).toBeDisabled();
  await page.getByRole('slider', { name: /Scale/ }).fill('120');
  await page.getByRole('slider', { name: /Rotation/ }).fill('15');
  await page.getByRole('slider', { name: /Crop width/ }).fill('28');
  await page.getByText('Reset adjustments').click();
  await expect(page.getByRole('slider', { name: /Scale/ })).toHaveValue('100');
  await page.getByText('Discard preview').click();
  await expect(page.locator('.jersey-stage__uploaded')).toHaveText('Team artwork');
  await page.getByLabel('Front panel', { exact: true }).setInputFiles('frontend/public/assets/jersey/sultan-front.png');
  await page.getByLabel('Back panel', { exact: true }).setInputFiles('frontend/public/assets/jersey/sultan-back.png');
  await expect(page.locator('.jersey-stage__uploaded')).toHaveText('Unsaved preview');
  await expect(page.getByLabel('Editing').locator('option')).toHaveCount(2);
  await page.getByText('Discard preview').click();
  await page.getByLabel('MPL design board').setInputFiles(board);
  await page.getByLabel('Left sleeve').setInputFiles('frontend/public/assets/team-logos/256/dkr.webp');
  await page.getByLabel('Right sleeve').setInputFiles('frontend/public/assets/mpl-season-2-transparent.png');
  await page.getByLabel('Organiser access key').fill(key);
  await page.getByText('Save selected sides').click();
  await expect(page.getByText('Artwork saved for Dariyashah Knight Riders.')).toBeVisible();
  const db = new DatabaseSync(path.join(dir, 'mpl.sqlite'), { readOnly: true });
  try {
    const originals = db.prepare('SELECT part,content FROM team_jersey_sources WHERE team_id=?').all(team);
    expect(originals).toHaveLength(3);
    expect(Buffer.from(originals.find(row => row.part === 'board').content).equals(readFileSync(board))).toBe(true);
  } finally { db.close(); }
  await page.reload();
  await expect(page.locator('.kit-panels img')).toHaveCount(2);
  const published = await (await request.get('/api/jerseys/' + team)).json();
  await expect(page.locator('.kit-panels img').first()).toHaveAttribute('src', published.frontImageUrl);
  await page.getByLabel('Choose team').selectOption('s1-dardaxi');
  await expect(page.locator('.jersey-preview-prompt img')).toHaveAttribute('src', /darda-xi-icon.jpg$/);
  await page.getByLabel('Choose team').selectOption(team);
  await expect(page.locator('.kit-panels img').last()).toHaveAttribute('src', published.backImageUrl);
});

test('protected sponsor artwork, ordering, four-second interval, keyboard and swipe', async ({ page, request }, info) => {
  expect((await request.get('/api/admin/sponsors')).status()).toBe(401);
  await page.goto('/sponsors');
  await expect(page.locator('.partners-empty')).toBeVisible();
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
  await expect(page.locator('.partners-empty')).toBeVisible();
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
