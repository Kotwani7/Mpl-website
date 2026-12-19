import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('previous SQLite layout upgrades in place and never repopulates deleted sponsors', async () => {
  const dir = mkdtempSync(join(tmpdir(),'mpl-schema-'));
  process.env.MPL_DATA_DIR = dir;
  process.env.MPL_UPLOADS_DIR = join(dir,'uploads');
  const { initStore, getDb, closeStore, all, one } = await import('../backend/src/store.js');
  try {
    await initStore();
    const archive = () => all('SELECT * FROM innings ORDER BY id');
    const historical = archive();
    assert.equal(historical.length,40);
    assert.equal(one('SELECT count(*) n FROM sponsors').n,3);
    // Construct the pre-upgrade schema using only this test's seeded database.
    getDb().exec(`DROP TABLE payment_history;
      DROP TABLE jersey_orders;
      DROP TABLE scoring_log;
      DROP TABLE live_matches;
      DELETE FROM sponsors;
      DELETE FROM site_settings WHERE key='demo_partners_seeded';
      INSERT INTO sponsors(id,name,image_url) VALUES ('fixture','Saved partner','/assets/logo.png');`);
    closeStore();
    const migrated = await initStore();
    assert.equal(migrated.seeded,false);
    assert.deepEqual(archive(),historical);
    for (const name of ['payment_history','jersey_orders','scoring_log','live_matches']) {
      assert.equal(one('SELECT count(*) n FROM '+name).n,0);
    }
    assert.deepEqual(all('SELECT id FROM sponsors'),[{id:'fixture'}]);
    getDb().exec("DELETE FROM sponsors WHERE id='fixture'");
    closeStore();
    await initStore();
    assert.equal(one('SELECT COUNT(*) n FROM sponsors').n,0);
    assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
  } finally {
    closeStore();
    rmSync(dir,{recursive:true,force:true});
  }
});
