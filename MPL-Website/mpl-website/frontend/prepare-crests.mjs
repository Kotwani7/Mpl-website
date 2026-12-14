// Run manually after replacing an approved team crest. Deployment uses the checked-in derivatives.
import { chromium } from '@playwright/test';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const assets = new URL('./public/assets/', import.meta.url);
const teams = new URL('team-logos/', assets);
const browser = await chromium.launch({ channel: process.env.MPL_BROWSER || undefined });
try {
  const page = await browser.newPage();
  async function resize(input, output, width) {
    const data = (await readFile(input)).toString('base64');
    const encoded = await page.evaluate(async ({ data, width }) => {
      const img = new Image();
      img.src = 'data:image/' + (data.startsWith('iVBOR') ? 'png' : 'webp') + ';base64,' + data;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.round(img.height * width / img.width);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, canvas.height);
      return canvas.toDataURL('image/webp', 0.94).split(',')[1];
    }, { data, width });
    await writeFile(output, Buffer.from(encoded, 'base64'));
  }

  const originals = (await readdir(teams)).filter((file) => file.endsWith('.webp'));
  for (const width of [128, 256]) {
    const dest = new URL(width + '/', teams);
    await mkdir(dest, { recursive: true });
    for (const file of originals) await resize(new URL(file, teams), new URL(file, dest), width);
  }
  await resize(new URL('mpl-season-2-transparent.png', assets), new URL('mpl-nav.webp', assets), 128);
} finally {
  await browser.close();
}
