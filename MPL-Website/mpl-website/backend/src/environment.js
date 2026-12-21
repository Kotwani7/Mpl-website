import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const env = process.env;
if (env.NODE_ENV !== 'production') {
  dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
}
export const production = env.NODE_ENV === 'production';
export const temporary = production && env.MPL_STORAGE !== 'persistent';
export const publicOrigin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin : '';
export const measurementId = /^G-[A-Z0-9]+$/.test(env.GA4_MEASUREMENT_ID || '') ? env.GA4_MEASUREMENT_ID : '';
if (production && publicOrigin && !publicOrigin.startsWith('https://')) {
  throw new Error('PUBLIC_ORIGIN must use HTTPS in production.');
}

// Refuse to seed an ephemeral replacement if the production volume is detached.
if (production && env.RAILWAY_SERVICE_ID) {
  const mount = env.RAILWAY_VOLUME_MOUNT_PATH;
  if (temporary || mount !== '/data' || !fs.existsSync(mount) ||
      env.MPL_DATA_DIR !== '/data/database' || env.MPL_UPLOADS_DIR !== '/data/uploads' ||
      !publicOrigin || !env.ADMIN_API_KEY || env.ADMIN_API_KEY.length < 32) {
    throw new Error('Check the production volume, storage paths, public origin and organiser key.');
  }
}
if (production && !temporary) {
  const { MPL_DATA_DIR: db, MPL_UPLOADS_DIR: uploads } = env;
  if (!db || !uploads || !path.isAbsolute(db) || !path.isAbsolute(uploads) ||
      path.resolve(db) === path.resolve(uploads) || path.resolve(db).startsWith(path.resolve(uploads) + path.sep)) {
    throw new Error('Use absolute paths and keep the database outside the public uploads directory.');
  }
}
