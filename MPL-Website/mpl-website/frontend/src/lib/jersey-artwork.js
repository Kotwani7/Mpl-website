// All supplier sheets in the catalogue use the same 1280 × 720 layout.
// Coordinates exclude the sheet title, order count and neighbouring kit.
export const panel = { width: 452, height: 560, top: 143, front: 100, back: 559 };

export function drawPanel(ctx, image, side) {
  const sx = image.naturalWidth / 1280;
  const sy = image.naturalHeight / 720;
  ctx.drawImage(image, panel[side] * sx, panel.top * sy, panel.width * sx, panel.height * sy,
    0, 0, ctx.canvas.width, ctx.canvas.height);

  // Both front sleeve marks break the outline on the supplier boards. Bleed
  // adjacent fabric into just the paper around them for the curved side view.
  if (side !== 'front') return;
  ctx.save();
  ctx.scale(ctx.canvas.width / panel.width, ctx.canvas.height / panel.height);
  ctx.translate(0, -panel.top);
  ctx.clip(new Path2D(
    'M0 306H16L14 315H5L2 319V324L0 327Z M0 331L5 334L10 337L8 349H0Z ' +
    'M452 306H436L439 321L444 326H452Z M452 330L449 334L451 344L445 346L446 353H452Z'
  ));
  ctx.drawImage(image, 130 * sx, 270 * sy, 17 * sx, 44 * sy, 0, 305, 18, 50);
  ctx.drawImage(image, 505 * sx, 270 * sy, 17 * sx, 44 * sy, 434, 305, 18, 50);
  ctx.restore();
}
