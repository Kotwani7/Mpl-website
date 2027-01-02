import { useEffect, useRef } from 'react';

const turnDuration = 12000;

export default function CrestCanvas({ image, rotation, running, onReady, onFail, angleAtTime }) {
  const canvas = useRef(null);
  const animate = useRef(running);
  useEffect(() => {
    animate.current = running;
    rotation.current.invalidate?.();
  }, [running, rotation]);

  useEffect(() => {
    const element = canvas.current;
    const model = rotation.current;
    let frame, worker, scene, start = null, offset = 0;
    let disposed = false, ready = false, painting = false, dirty = false;
    function painted() {
      painting = false;
      if (!ready) { ready = true; onReady(true); }
      if (dirty) invalidate();
    }
    function paint() {
      frame = null;
      if (painting) { dirty = true; return; }
      dirty = false;
      const now = performance.now();
      if (animate.current && angleAtTime) {
        model.angle = angleAtTime();
      } else if (animate.current) {
        if (start === null) {
          start = now;
          offset = model.angle;
        }
        model.angle = offset + ((now - start) % turnDuration) / turnDuration * Math.PI * 2;
      } else start = null;
      // Supersample low-density displays and keep the detail of 3x and 4x phones.
      const scale = Math.min(4, Math.max(2, devicePixelRatio));
      const width = Math.round(element.clientWidth * scale);
      const height = Math.round(element.clientHeight * scale);
      if (worker) {
        painting = true;
        worker.postMessage({ width, height, angle: model.angle });
      } else {
        if (element.width !== width) element.width = width;
        if (element.height !== height) element.height = height;
        scene.draw(model.angle);
        painted();
      }
      if (animate.current) invalidate();
    }
    function invalidate() { frame ??= requestAnimationFrame(paint); }
    const observer = new ResizeObserver(invalidate);
    function begin() {
      model.invalidate = invalidate;
      observer.observe(element);
      window.addEventListener('resize', invalidate);
      invalidate();
    }
    async function init() {
      if (typeof OffscreenCanvas === 'function' && element.transferControlToOffscreen && window.createImageBitmap) {
        const bitmap = await createImageBitmap(image, { premultiplyAlpha: 'premultiply' });
        if (disposed) { bitmap.close(); return; }
        worker = new Worker(new URL('../lib/crest-worker.js', import.meta.url), { type: 'module' });
        worker.onerror = onFail;
        worker.onmessage = ({ data }) => {
          if (data === 'ready') begin();
          else if (data === 'painted') painted();
          else onFail();
        };
        const surface = element.transferControlToOffscreen();
        worker.postMessage({ image: bitmap, canvas: surface }, [bitmap, surface]);
      } else {
        const { renderer } = await import('../lib/crest-renderer');
        if (disposed) return;
        scene = renderer(element, image);
        if (scene) begin();
        else onFail();
      }
    }
    init().catch(() => { if (!disposed) onFail(); });
    element.addEventListener('webglcontextlost', onFail);
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', invalidate);
      cancelAnimationFrame(frame);
      delete model.invalidate;
      element.removeEventListener('webglcontextlost', onFail);
      worker?.terminate();
      scene?.dispose();
    };
  }, [image, rotation, onReady, onFail, angleAtTime]);
  return <canvas ref={canvas} className="crest-canvas" aria-hidden="true" />;
}
