// Rebuild from the original transparent crests, never from a previous pass.
// The source revision is kept in Git, so deployment needs no extra assets.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

const teams = new URL('./public/assets/team-logos/', import.meta.url);
// Caption, top at centre, bottom at centre, half-width, curve rise (1024 px).
const ribbons = {
  abs: ['ABS RHINOS', 649, 809, 402, 43],
  axi: ['AKSHU XI', 629, 798, 445, 51],
  cxi: ['CHINTAMANI XI', 595, 803, 462, 56],
  dbxi: ['DB XI', 611, 804, 444, 54],
  dkr: ['DARIYASHAH|KNIGHT RIDERS', 599, 797, 478, 55],
  dxi: ['DARDA XI', 614, 803, 416, 53],
  msx: ['MOKSHA SPORTS XI', 629, 801, 486, 45],
  nw: ['NANYA WARRIORS', 603, 801, 484, 51],
  pt: ['PUNJABI TITANS', 598, 802, 485, 53],
  stxi: ['SITARAM XI', 567, 801, 425, 58],
  sxi: ['SHAMBHU XI', 635, 805, 443, 45],
  trw: ['THE ROYAL WARRIORS', 589, 795, 485, 50]
};

const browser = await chromium.launch({ channel: process.env.MPL_BROWSER || undefined });
try {
  const page = await browser.newPage();
  for (const [code, ribbon] of Object.entries(ribbons)) {
    const file = code + '.webp';
    const source = execFileSync('git', ['show', '16787a4201a87b224aa82a2f63f2633901c94699:MPL-Website/mpl-website/frontend/public/assets/team-logos/' + file]);
    const variants = await page.evaluate(async ({ data, ribbon }) => {
      const [caption, top, bottom, radius, rise] = ribbon;
      const original = new Image();
      original.src = 'data:image/webp;base64,' + data;
      await original.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(original, 0, 0);
      ctx.translate(512, 0);
      const mid = (top + bottom) / 2;
      const ribbonPath = new Path2D();
      ribbonPath.moveTo(-radius, top + rise);
      ribbonPath.quadraticCurveTo(0, top - rise, radius, top + rise);
      ribbonPath.quadraticCurveTo(radius - 28, mid + rise, radius - 6, bottom + rise);
      ribbonPath.quadraticCurveTo(0, bottom - rise, -radius + 6, bottom + rise);
      ribbonPath.quadraticCurveTo(-radius + 28, mid + rise, -radius, top + rise);
      ribbonPath.closePath();
      const gradient = (start, end, colors) => {
        const g = ctx.createLinearGradient(start, 0, end, 0);
        colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
        return g;
      };
      ctx.fillStyle = gradient(-radius, radius, ['#070607','#282628','#090809','#19181b','#090809','#282628','#070607']);
      ctx.fill(ribbonPath);
      ctx.lineJoin = 'round';
      const gold = gradient(-radius, radius, ['#9b530d','#ffdf81','#fffad1','#c57f25','#ffe499','#fff6b3','#ba7415','#fff5bf','#ba6614']);
      for (const [width, color] of [[22, '#481e06'], [16, gold], [3, '#fff3ad']]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke(ribbonPath);
      }

      const lines = caption.split('|');
      const safeWidth = 2 * (radius - 34) * .84;
      const lineHeight = (bottom - top - 36) / lines.length;
      const capHeight = lineHeight * (lines.length > 1 ? .83 : .76);
      for (const [index, line] of lines.entries()) {
        let size = Math.floor(capHeight / .79);
        let tracking, total, metrics;
        do {
          ctx.font = size + 'px Impact, sans-serif';
          metrics = Array.from(line, ch => ctx.measureText(ch));
          tracking = size * .032;
          total = metrics.reduce((sum, glyph) => sum + glyph.width, 0) + tracking * (line.length - 1);
          if (total <= safeWidth) break;
          size--;
        } while (size > 28);
        const height = ctx.measureText('H').actualBoundingBoxAscent;
        const centre = mid + (index - (lines.length - 1) / 2) * lineHeight;
        let x = -total / 2;
        for (const [i, glyph] of metrics.entries()) {
          const cx = x + glyph.width / 2;
          ctx.save();
          ctx.translate(cx, centre + rise * (cx / radius) ** 2);
          ctx.rotate(Math.atan(2 * rise * cx / radius ** 2));
          ctx.textAlign = 'center';
          const ink = ctx.createLinearGradient(0, -height / 2, 0, height / 2);
          ink.addColorStop(0, '#fffceb');
          ink.addColorStop(.6, '#ffe4a0');
          ink.addColorStop(1, '#dfa345');
          ctx.fillStyle = '#010102';
          ctx.fillText(line[i], 1, height / 2 + 5);
          ctx.fillStyle = ink;
          ctx.fillText(line[i], 0, height / 2);
          ctx.restore();
          x += glyph.width + tracking;
        }
      }
      const results = [];
      for (const width of [1024, 512, 256, 128]) {
        const target = document.createElement('canvas');
        target.width = target.height = width;
        const out = target.getContext('2d');
        out.imageSmoothingQuality = 'high';
        out.drawImage(canvas, 0, 0, width, width);
        results.push([width, target.toDataURL('image/webp', .96).split(',')[1]]);
      }
      return results;
    }, { ribbon, data: source.toString('base64') });
    for (const [width, data] of variants) {
      const destination = width === 1024 ? teams : new URL(width + '/', teams);
      await mkdir(destination, { recursive: true });
      await writeFile(new URL(file, destination), Buffer.from(data, 'base64'));
    }
  }
} finally {
  await browser.close();
}
