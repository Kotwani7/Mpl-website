import { panel } from './jersey-artwork';

// Supplier panel coordinates, measured between the sponsor rows. Extend a
// narrow strip of that kit's fabric over only the lettering being replaced.
function clearLettering(ctx, y, width, height) {
  const x = (panel.width - width) / 2;
  const sx = ctx.canvas.width / panel.width, sy = ctx.canvas.height / panel.height;
  ctx.drawImage(ctx.canvas, x * sx, (y - 6) * sy, width * sx, 4 * sy, x, y, width, height);
}

function lettering(ctx, value, y, maxWidth, height, darkInk) {
  if (!value) return;
  ctx.save();
  ctx.font = '700 120px Teko, Impact, sans-serif';
  const metrics = ctx.measureText(value);
  const top = metrics.actualBoundingBoxAscent;
  const bottom = metrics.actualBoundingBoxDescent;
  const width = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
  if (width > 0 && top + bottom > 0) {
    const scale = height / (top + bottom);
    ctx.translate(panel.width / 2, y);
    ctx.scale(Math.min(scale, maxWidth / width), scale);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 / scale;
    ctx.strokeStyle = darkInk ? '#fff' : '#13111b';
    ctx.fillStyle = darkInk ? '#070709' : '#fff';
    const x = metrics.actualBoundingBoxLeft - width / 2;
    ctx.strokeText(value, x, (top - bottom) / 2);
    ctx.fillText(value, x, (top - bottom) / 2);
  }
  ctx.restore();
}

export function drawBackPrint(ctx, { name, number, original, icon }) {
  ctx.save();
  ctx.scale(ctx.canvas.width / panel.width, ctx.canvas.height / panel.height);
  // Clean the supplier panel below the sponsors before composing the optional print.
  if (original) {
    // Copy the original print to its own layer so switching it on preserves
    // the supplier's letterforms and fabric exactly, even before fonts load.
    const sx = ctx.canvas.width / panel.width, sy = ctx.canvas.height / panel.height;
    const layer = icon && ctx.getImageData(143 * sx, 180 * sy, 166 * sx, 48 * sy);
    clearLettering(ctx, 180, 166, 48);
    if (layer) ctx.putImageData(layer, 143 * sx, 180 * sy);
  } else if (icon) lettering(ctx, 'ICON', 204, 112, 35, false);
  // Keep the original number and name until personalised.
  if (original?.number && number) clearLettering(ctx, 239, original.number.length > 2 ? 166 : 116, 122);
  if (original?.name && name) {
    // Follow the curved boundary with the dark lower panel at both corners.
    ctx.save();
    ctx.clip(new Path2D('M137 368H315V408L306 418H146L137 408Z'));
    clearLettering(ctx, 368, 178, 50);
    ctx.restore();
  }
  lettering(ctx, number, 299, 170, 105, original?.darkInk);
  lettering(ctx, name, 392, 172, 35, original?.darkInk);
  ctx.restore();
}
