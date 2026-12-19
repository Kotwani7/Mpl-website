import fs from 'node:fs';
import path from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import express from 'express';
import { all, getDb, transaction } from './store.js';
import { adminOnly } from './organiser.js';
import { temporary } from './environment.js';

// Parent tables first. Only identifiers defined here or by the local schema can enter SQL.
const tables = [
  'site_settings', 'sponsors', 'tournaments', 'teams', 'players', 'team_jerseys', 'team_jersey_assets',
  'team_jersey_sources', 'player_aliases', 'player_teams', 'matches', 'innings', 'batting_performances',
  'bowling_performances', 'registrations', 'auction_settings', 'auction_team_wallets', 'auction_players',
  'auction_events', 'source_imports', 'live_matches', 'scoring_log', 'jersey_orders', 'payment_history'
];
const maxBytes = 48 * 1024 * 1024;
const filePattern = /^(sponsors|jerseys)\/[a-f0-9-]{36}\.(png|jpe?g|webp|svg)$/;

function exportData(dir, key) {
  const rows = {};
  const files = {};
  for (const table of tables) rows[table] = all('SELECT * FROM ' + table);
  for (const row of rows.team_jersey_sources) row.content = Buffer.from(row.content).toString('base64');
  for (const row of rows.jersey_orders) row.proof = Buffer.from(row.proof).toString('base64');
  const urls = [
    ...rows.sponsors.flatMap(s => [s.image_url, s.banner_image_url]),
    ...rows.teams.map(t => t.logo_url), ...rows.players.map(p => p.profile_image),
    ...rows.team_jerseys.map(j => j.image_url), ...rows.team_jersey_assets.map(j => j.image_url),
    ...rows.site_settings.filter(s => s.key.startsWith('portrait:')).map(s => s.value)
  ];
  for (const url of urls) {
    if (!url?.startsWith('/uploads/')) continue;
    const file = url.slice('/uploads/'.length);
    if (!filePattern.test(file)) throw new Error('Unknown upload');
    files[file] ??= fs.readFileSync(path.join(dir, file), 'base64');
  }
  const content = Buffer.from(JSON.stringify({ version: 2, rows, files }));
  if (content.length > maxBytes * 2) throw new Error('Backup too large');
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', scryptSync(key, salt, 32), iv);
  const encrypted = Buffer.concat([cipher.update(gzipSync(content)), cipher.final()]);
  const result = Buffer.concat([salt, iv, cipher.getAuthTag(), encrypted]);
  if (result.length > maxBytes) throw new Error('Backup too large');
  return result;
}

function restoreData(dir, key, data) {
  const decipher = createDecipheriv('aes-256-gcm', scryptSync(key, data.subarray(0, 16), 32), data.subarray(16, 28));
  decipher.setAuthTag(data.subarray(28, 44));
  const body = Buffer.concat([decipher.update(data.subarray(44)), decipher.final()]);
  const { version, rows, files } = JSON.parse(gunzipSync(body, { maxOutputLength: maxBytes * 2 }).toString());
  if (![1, 2].includes(version) || !rows.teams.length || !rows.site_settings.some(s => s.key === 'site')) throw new Error('Invalid backup');
  if (version === 1) {
    for (const table of ['live_matches', 'scoring_log', 'jersey_orders', 'payment_history']) rows[table] = [];
  }
  if (temporary && (rows.jersey_orders.length || rows.site_settings.some(s => s.key === 'jersey_payment'))) {
    throw Object.assign(new Error('Connect persistent storage before restoring payment settings or receipts.'), { storage: true });
  }
  const created = [];
  try {
    transaction(() => {
      for (const table of [...tables].reverse()) getDb().exec('DELETE FROM ' + table);
      for (const table of tables) {
        const columns = all('PRAGMA table_info(' + table + ')').map(c => c.name);
        const insert = getDb().prepare('INSERT INTO ' + table + ' VALUES (' + columns.map(() => '?').join(',') + ')');
        for (const row of rows[table]) {
          if (table === 'team_jersey_sources') row.content = Buffer.from(row.content, 'base64');
          if (table === 'jersey_orders') row.proof = Buffer.from(row.proof, 'base64');
          insert.run(...columns.map(column => row[column]));
        }
      }
      if (all('PRAGMA foreign_key_check').length) throw new Error('Invalid data');
      for (const [file, value] of Object.entries(files)) {
        if (!filePattern.test(file)) throw new Error('Invalid upload path');
        const target = path.join(dir, file);
        const image = Buffer.from(value, 'base64');
        if (fs.existsSync(target) && fs.readFileSync(target).equals(image)) continue;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, image, { flag: 'wx' });
        created.push(target);
      }
    });
  } catch (error) {
    for (const file of created) fs.rmSync(file, { force: true });
    throw error;
  }
}

export function registerBackupRoutes(app, dir) {
  app.get('/api/admin/backup', adminOnly, (req, res) => {
    try {
      res.attachment('mpl-backup.mpl').send(exportData(dir, req.get('x-admin-key')));
    } catch {
      res.status(422).json({ error: 'Could not back up all records. Check for missing artwork or an oversized backup.' });
    }
  });
  app.post('/api/admin/restore', adminOnly, express.raw({ type: 'application/octet-stream', limit: maxBytes }), (req, res) => {
    try {
      restoreData(dir, req.get('x-admin-key'), req.body);
      res.status(204).end();
    } catch (err) {
      res.status(400).json({ error: err.storage ? err.message : 'Restore failed. Choose a complete MPL backup made with this admin key.' });
    }
  });
}
