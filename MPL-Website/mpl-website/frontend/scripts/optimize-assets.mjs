// Generate delivery copies from the originals. Never recompress uploads or resize the UV boards.
import sharp from 'sharp';
import { mkdir, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../public/assets/', import.meta.url));
const crest = 'mpl-season-2-transparent.png';
const totals = new Map();

async function save(source, target, pipeline, group) {
  const output = path.join(root, target);
  await mkdir(path.dirname(output), { recursive: true });
  const { size } = await pipeline.toFile(output);
  if (!group) return;
  const row = totals.get(group) || { original: 0, optimized: 0 };
  row.original += (await stat(path.join(root, source))).size;
  row.optimized += size;
  totals.set(group, row);
}

const logo = sharp(path.join(root, crest));
for (const size of [16, 32, 180, 192, 512]) {
  const image = logo.clone().trim({ threshold: 4 }).resize(size, size, {
    fit: 'contain', background: size === 180 ? '#111214' : 'transparent'
  });
  if (size === 180) image.flatten({ background: '#111214' });
  if (size <= 32) image.sharpen({ sigma: 0.5 });
  await save(crest, 'icons/mpl-' + size + '.png', image.png({ palette: true, effort: 10 }));
}
await save(crest, 'mpl-crest.webp', logo.webp({ quality: 93, effort: 6 }), 'Rotating crest');

for (const width of [128, 256, 512]) {
  for (const file of await readdir(path.join(root, 'team-logos', String(width)))) {
    if (!file.endsWith('.webp')) continue;
    const source = 'team-logos/' + width + '/' + file;
    const image = sharp(path.join(root, 'team-logos', file)).resize(width, width, { fit: 'contain', background: 'transparent' });
    await save(source, source.replace('.webp', '.avif'), image.avif({ quality: 70, effort: 5 }), 'Responsive team crests');
  }
}

for (const file of await readdir(path.join(root, 'jersey/teams'))) {
  if (!file.endsWith('.jpg')) continue;
  const source = 'jersey/teams/' + file;
  const image = sharp(path.join(root, source)).avif({ quality: 70, effort: 5 });
  await save(source, source.replace('.jpg', '.avif'), image, 'Jersey artwork');
}
console.table(Object.fromEntries(totals));
