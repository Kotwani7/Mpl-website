import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createRosterReader, parseRoster, registerGroundRoutes } from '../backend/src/groundRegistrations.js';

const row = (index, name, photo = '') =>
  '<tr><th id="1380005321R' + index + '"></th><td>' + name + '</td><td>' + photo + '</td></tr>';
const table = rows => '<table><tbody>' + row(0, 'Registered player', 'Public photo') + rows + '</tbody></table>';
const src = 'https://docs.google.com/sheets-images-rt/abcdef_-5=w170-h89';

test('only names and approved cell thumbnails cross the public boundary', () => {
  const data = table(row(1, 'O&#39;Neil', '<img src="' + src + '">') + row(2, ' ') +
    row(3, 'person@example.com') + row(4, 'O&#39;Neil', '<img src="https://example.org/image">') +
    row(5, '9876543210') + row(6, 'अमित', 'https://drive.google.com/private'));
  assert.deepEqual(parseRoster(data), [
    { sheetRow: 2, name: "O'Neil", photo: src },
    { sheetRow: 5, name: "O'Neil", photo: null },
    { sheetRow: 7, name: 'अमित', photo: null }
  ]);
  assert.deepEqual(parseRoster(table('')), []);
  assert.throws(() => parseRoster(table('').replace('Registered player', 'Timestamp')));
  assert.throws(() => parseRoster(table(row(1, '#REF!'))));
  assert.throws(() => parseRoster('<html>Sign in</html>'));
});

test('concurrent requests share a sync, stale data expires and recovery replaces it', async () => {
  let time = 0, calls = 0, offline = false;
  const read = createRosterReader(async () => {
    calls++;
    if (offline) throw new Error('Unavailable');
    return [];
  }, () => time);
  await Promise.all([read(), read()]);
  assert.equal(calls, 1);
  offline = true;
  time = 61000;
  assert.equal((await read()).stale, true);
  time = 302000;
  assert.equal(await read(), null);
  offline = false;
  time += 16000;
  assert.deepEqual(await read(), { players: [], stale: false });
});

test('only listed photos resolve and removing a photo revokes its endpoint', async t => {
  const app = express();
  let data = { players: [{ name: 'Sample Player', sheetRow: 2, photo: src, private: 'hidden' }], stale: false };
  let reads = 0;
  registerGroundRoutes(app, null, async () => data, async url => {
    assert.equal(url, src);
    reads++;
    return { type: 'image/png', bytes: Buffer.from('test') };
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const request = path => fetch('http://127.0.0.1:' + server.address().port + path);
  const endpoint = '/api/ground/registrations';
  const { players } = await (await request(endpoint)).json();
  assert.deepEqual(Object.keys(players[0]).sort(), ['name', 'photo', 'sheetRow']);
  assert.match(players[0].photo, /^\/api\/ground\/portraits\//);
  await Promise.all([request(players[0].photo), request(players[0].photo)]);
  assert.equal(reads, 1);
  assert.equal((await request('/api/ground/portraits/' + 'a'.repeat(24))).status, 404);
  data.players = [];
  assert.equal((await request(players[0].photo)).status, 404);
  data = null;
  assert.equal((await request(endpoint)).status, 503);
});
