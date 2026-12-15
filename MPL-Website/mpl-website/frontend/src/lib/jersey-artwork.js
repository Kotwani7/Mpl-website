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

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the artwork.'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

export async function prepareArtwork(file, kind) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPG or WebP image.');
  if (file.size > 4 * 1024 * 1024) throw new Error('Choose a file of 4 MB or less.');
  const image = new Image();
  image.src = await readFile(file);
  try { await image.decode(); }
  catch { throw new Error('The image could not be opened. Export a new PNG, JPG or WebP.'); }
  if (image.naturalWidth * image.naturalHeight > 24000000) throw new Error('Choose an image under 24 megapixels.');
  const source = { fileName: file.name.slice(-180), mimeType: file.type, dataUrl: image.src };
  const mpl = kind === 'board' && Math.abs(image.naturalWidth / image.naturalHeight - 16 / 9) < .01;
  const parts = kind === 'board' ? ['front', 'back'] : [kind];
  return Object.fromEntries(parts.map(part => {
    const crop = mpl ? {
      x: panel[part] / 12.8, y: panel.top / 7.2, width: panel.width / 12.8, height: panel.height / 7.2
    } : kind === 'board' ? { x: part === 'front' ? 0 : 50, y: 0, width: 50, height: 100 }
      : { x: 0, y: 0, width: 100, height: 100 };
    const initial = { ...crop, scale: 100, offsetX: 0, offsetY: 0, angle: 0 };
    return [part, { kind, source, image, mpl, initial, edit: initial }];
  }));
}

function paint(ctx, layer, x, y, width, height) {
  const { image, edit } = layer;
  const w = image.naturalWidth / 100, h = image.naturalHeight / 100;
  const sw = Math.min(edit.width, 100 - edit.x) * w;
  const sh = Math.min(edit.height, 100 - edit.y) * h;
  const fit = layer.kind === 'left' || layer.kind === 'right' ? Math.max : Math.min;
  const scale = fit(width / sw, height / sh) * edit.scale / 100;
  ctx.save();
  ctx.translate(x + width * (.5 + edit.offsetX / 100), y + height * (.5 + edit.offsetY / 100));
  ctx.rotate(edit.angle * Math.PI / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(image, edit.x * w, edit.y * h, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
}

// The same physical arm appears on opposite sides of the front and back
// panels. Reflect the clip, never the lettering inside it.
function paintSleeve(ctx, layer, rightOfImage, mask) {
  ctx.save();
  if (rightOfImage) {
    ctx.translate(panel.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.clip(mask);
  if (rightOfImage) {
    ctx.scale(-1, 1);
    ctx.translate(-panel.width, 0);
  }
  paint(ctx, layer, rightOfImage ? panel.width - 88 : 0, 89, 88, 164);
  ctx.restore();
}

export async function composePanels(layers, board, jersey) {
  const result = {};
  const sleeves = (layers.left || layers.right) && await import('./jersey-geometry');
  for (const side of ['front', 'back']) {
    const base = layers[side];
    if (!base && !layers.left && !layers.right) continue;
    const canvas = document.createElement('canvas');
    canvas.width = panel.width * 2;
    canvas.height = panel.height * 2;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    if (base?.mpl && base.initial === base.edit) {
      drawPanel(ctx, base.image, side);
    } else if (base) {
      paint(ctx, base, 0, 0, canvas.width, canvas.height);
    } else {
      const saved = jersey?.[side + 'ImageUrl'];
      if (saved || board) {
        const image = new Image();
        image.src = saved || board.src;
        await image.decode();
        if (saved) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        else drawPanel(ctx, image, side);
      }
    }
    ctx.scale(2, 2);
    if (layers.left) paintSleeve(ctx, layers.left, side === 'front', sleeves.sleeveOutline(side));
    if (layers.right) paintSleeve(ctx, layers.right, side === 'back', sleeves.sleeveOutline(side));
    result[side] = { fileName: side + '.webp', mimeType: 'image/webp', dataUrl: canvas.toDataURL('image/webp', .96) };
  }
  return result;
}
