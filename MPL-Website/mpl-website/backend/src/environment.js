import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
// Free Render instances can serve the archive and preview scoring. Never accept
// payments or private receipts there. A custom domain doesn't provide storage.
const hosted = Boolean(process.env.RENDER || process.env.RENDER_EXTERNAL_HOSTNAME);
export const temporary = hosted && !(process.env.MPL_DATA_DIR?.startsWith('/var/data/') &&
  process.env.MPL_UPLOADS_DIR?.startsWith('/var/data/'));
