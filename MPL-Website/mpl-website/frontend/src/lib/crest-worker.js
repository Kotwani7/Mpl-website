import { renderer } from './crest-renderer';

self.onmessage = ({ data: { canvas, image } }) => {
  const scene = renderer(canvas, image);
  image.close();
  if (!scene) return self.postMessage('unsupported');
  canvas.addEventListener('webglcontextlost', () => self.postMessage('unsupported'));
  self.onmessage = ({ data: { width, height, angle } }) => {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    scene.draw(angle);
    self.postMessage('painted');
  };
  self.postMessage('ready');
};
