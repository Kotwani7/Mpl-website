// Run with node frontend/scripts/export-jersey.mjs after changing the mesh.
import { writeFile } from 'node:fs/promises';
import { DoubleSide, Mesh, MeshStandardMaterial } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createJerseyGeometry } from '../src/lib/jersey-geometry.js';
import { panel } from '../src/lib/jersey-artwork.js';

const output = new URL('../public/assets/jersey/', import.meta.url);
const save = (file, data) => writeFile(new URL('mpl-' + file, output), data);
const grids = [];
const geometry = createJerseyGeometry(grid => grids.push(grid));
const names = ['Front', 'Back'];
const materials = names.map(name => new MeshStandardMaterial({
  name, color: '#deded9', roughness: .91, side: DoubleSide, vertexColors: true
}));
const shirt = new Mesh(geometry, materials);
shirt.name = 'Blank polo';
shirt.scale.setScalar(.27); // glTF uses metres

// Three's binary exporter expects the browser's FileReader API.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const glb = await new GLTFExporter().parseAsync(shirt, { binary: true });
await save('blank.glb', new Uint8Array(glb));

// Trace the actual UV boundaries, with optional interior isolines. There
// are two independent materials, each with a complete 452 × 560 panel.
const uv = geometry.getAttribute('uv');
const range = n => Array.from({ length: n + 1 }, (_, i) => i);
const round = n => Math.round(n * 10) / 10;
const colors = { torso: '#f8f6ed', shoulders: '#eceae3', sleeve: '#cddddf', collar: '#eaca8d', stand: '#ebdcbc' };
function trace({ name, side, cols, rows, points }, wire) {
  const at = (x, y) => {
    const i = points[y * (cols + 1) + x];
    return round(uv.getX(i) * panel.width) + ',' + round((1 - uv.getY(i)) * panel.height);
  };
  const horizontal = y => range(cols).map(x => at(x, y));
  const vertical = x => range(rows).map(y => at(x, y));
  const outline = [...horizontal(0), ...vertical(cols), ...horizontal(rows).reverse(), ...vertical(0).reverse()];
  const id = (side === 1 ? 'left-' : 'right-') + name;
  const lines = wire ? [...range(rows).filter(i => i % 4 === 0).map(horizontal),
    ...range(cols).filter(i => i % 4 === 0).map(vertical)] : [];
  return `<g data-panel="${id}">
    <path fill="${colors[name]}" d="M${outline.join(' ')}Z"/>${lines.length ? '\n    <path fill="none" stroke-width=".35" d="M' + lines.map(row => row.join(' ')).join(' M') + '"/>' : ''}
  </g>`;
}

function svg(width, height, title, contents) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>${title}</title>
  <g stroke="#475462" stroke-width=".8" stroke-linejoin="round">${contents}</g>
</svg>\n`;
}

const faces = [1, -1];
for (const face of faces) {
  const name = face === 1 ? 'front' : 'back';
  const paths = grids.filter(g => g.face === face).map(g => trace(g, false)).join('\n');
  await save(name + '.svg', svg(panel.width, panel.height, name + ' artwork', paths));
}
for (const [file, title, include] of [
  ['panel-guide', 'Front and back artwork', () => true],
  ['uv', 'UV layout', () => true],
  ['left-sleeve', 'Left sleeve', g => g.name === 'sleeve' && g.side === 1],
  ['right-sleeve', 'Right sleeve', g => g.name === 'sleeve' && g.side === -1],
  ['collar', 'Collar and stand', g => ['stand', 'collar'].includes(g.name)]
]) {
  const paths = faces.map((face, i) => {
    const x = face === 1 ? panel.front : panel.back;
    const parts = grids.filter(g => g.face === face && include(g)).map(g => trace(g, file === 'uv')).join('\n');
    return `<g transform="translate(${x} ${panel.top})">
      <text x="226" y="-46" text-anchor="middle" font-family="sans-serif" font-size="22" stroke="none" fill="#394453">${names[i]}</text>
      <rect width="452" height="560" fill="none" stroke-dasharray="4 6"/>
      ${parts}
    </g>`;
  });
  await save(file + '.svg', svg(1280, 720, title, '<rect width="1280" height="720" fill="white" stroke="none"/>' + paths.join('\n')));
}
