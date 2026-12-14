import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, SRGBColorSpace, Texture } from 'three';

const halfDepth = 0.038;
const turnPerSecond = Math.PI * 2 / 12;

// March the PNG alpha mask, including interior contours. Each segment gets one
// continuous gold wall and two narrow bevels instead of 200 overlapping planes.
function buildRim(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const alpha = (x, y) => pixels[4 * (x + width * y) + 3] / 255;
  const vertices = [], normals = [], indices = [];
  const bevel = 1.6 / width;
  function edgePoint(x, y) {
    // A small sampling radius smooths the lighting on diagonal edges.
    const u = Math.round(x), v = Math.round(y);
    let nx = 0, ny = 0;
    for (let d = -2; d <= 2; d++) {
      nx += alpha(u - 2, v + d) - alpha(u + 2, v + d);
      ny += alpha(u + d, v + 2) - alpha(u + d, v - 2);
    }
    const length = Math.hypot(nx, ny) || 1;
    nx /= length;
    ny /= length;
    for (const [z, offset, nz] of profile) {
      vertices.push((x + 0.5) / width - 0.5 + offset * nx, (height / 2 - y - 0.5) / width + offset * ny, z);
      normals.push(nx, ny, nz);
    }
  }
  const profile = [
    [-halfDepth, -bevel, -1.3], [-halfDepth + bevel, 0, -0.15],
    [halfDepth - bevel, 0, 0.15], [halfDepth, -bevel, 1.3]
  ];
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const a = alpha(x, y), b = alpha(x + 1, y), c = alpha(x + 1, y + 1), d = alpha(x, y + 1);
      if (Math.min(a, b, c, d) >= 0.5 || Math.max(a, b, c, d) < 0.5) continue;
      const edges = [];
      if ((a < 0.5) !== (b < 0.5)) edges.push([x + (0.5 - a) / (b - a), y]);
      if ((b < 0.5) !== (c < 0.5)) edges.push([x + 1, y + (0.5 - b) / (c - b)]);
      if ((c < 0.5) !== (d < 0.5)) edges.push([x + (0.5 - d) / (c - d), y + 1]);
      if ((d < 0.5) !== (a < 0.5)) edges.push([x, y + (0.5 - a) / (d - a)]);
      for (let i = 0; i < edges.length; i += 2) {
        let base = vertices.length / 3;
        edgePoint(...edges[i]);
        edgePoint(...edges[i + 1]);
        // Orient the triangles toward the outside of the mask on either side.
        const dx = edges[i + 1][0] - edges[i][0], dy = edges[i + 1][1] - edges[i][1];
        const outward = dy * normals[base * 3] + dx * normals[base * 3 + 1] > 0;
        for (let j = 0; j < 3; j++, base++) {
          const k = base + 4;
          if (outward) indices.push(base, base + 1, k, k, base + 1, k + 1);
          else indices.push(base, k, base + 1, k, k + 1, base + 1);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

function Emblem({ image, running, rotation, onReady, onFail }) {
  const group = useRef();
  const last = useRef(null);
  const { invalidate, gl, size, camera } = useThree();
  const rim = useMemo(() => buildRim(image), [image]);
  const texture = useMemo(() => {
    const map = new Texture(image);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }, [image]);

  useLayoutEffect(() => {
    camera.zoom = size.width;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate]);
  useEffect(() => {
    const model = rotation.current;
    model.invalidate = invalidate;
    gl.domElement.addEventListener('webglcontextlost', onFail);
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', onFail);
      delete model.invalidate;
    };
  }, [rotation, invalidate, gl, onFail]);
  useEffect(() => () => { texture.dispose(); rim.dispose(); }, [texture, rim]);
  useLayoutEffect(() => { last.current = null; invalidate(); }, [running, invalidate]);
  const readyFrame = useRef(null);
  useEffect(() => () => {
    cancelAnimationFrame(readyFrame.current);
    readyFrame.current = null;
  }, []);
  useFrame(() => {
    const now = performance.now();
    if (running && last.current !== null) rotation.current.angle += (now - last.current) / 1000 * turnPerSecond;
    last.current = now;
    group.current.rotation.y = rotation.current.angle;
    // Keep the PNG visible through shader compilation and the first WebGL paint.
    if (readyFrame.current === null) readyFrame.current = requestAnimationFrame(() => onReady(true));
    if (running) invalidate();
  });

  return <group ref={group}>
    <mesh geometry={rim}>
      <meshPhongMaterial color="#db963c" specular="#ffe9b5" shininess={28} side={DoubleSide} />
    </mesh>
    {[1, -1].map((side) => <mesh key={side} position-z={side * halfDepth} rotation-y={side === 1 ? 0 : Math.PI}>
      <planeGeometry args={[1, image.naturalHeight / image.naturalWidth]} />
      <meshBasicMaterial map={texture} transparent alphaTest={0.06} toneMapped={false} />
    </mesh>)}
  </group>;
}

export default function CrestCanvas(props) {
  return <Canvas orthographic camera={{ position: [0, 0, 2], near: 0.1, far: 5 }}
    className="crest-canvas" aria-hidden="true" frameloop="demand" flat
    gl={{ alpha: true, antialias: true }} dpr={[1, matchMedia('(max-width: 760px)').matches ? 1.5 : 2]}>
    <ambientLight intensity={0.7} color="#ffe1a0" />
    <directionalLight position={[-3, 5, 4]} color="#fff6df" intensity={2.5} />
    <directionalLight position={[3, 1, -3]} color="#ffcf7e" intensity={2.7} />
    <directionalLight position={[0, -1, 4]} color="#fff1ce" intensity={1.1} />
    <Emblem {...props} />
  </Canvas>;
}
