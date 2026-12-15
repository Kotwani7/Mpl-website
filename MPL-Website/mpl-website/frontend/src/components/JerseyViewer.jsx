import { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, Pause, RotateCw } from 'lucide-react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getJerseyBoard } from '../lib/jersey-boards';
import { createJerseyGeometry } from '../lib/jersey-geometry';
import { drawPanel, panel } from '../lib/jersey-artwork';

const views = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
const fabric = '#deded9';

// Some browsers expose WebGL2RenderingContext even when no GPU context can
// be created. Probe on demand, then release the small test context.
function supportsPreview() {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch { return false; }
}

function changeBackPrint(ctx, name, number, icon) {
  // These print boxes belong only to the supplied VASITA 22 board.
  ctx.save();
  ctx.scale(ctx.canvas.width / panel.width, ctx.canvas.height / panel.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const print = (label, y, width, height) => {
    const x = panel.width / 2;
    ctx.fillStyle = '#040305';
    ctx.fillRect(x - width / 2, y - height / 2, width, height);
    ctx.font = '900 ' + Math.round(height * .95) + 'px Impact, Arial, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#30293f';
    ctx.strokeText(label, x, y, width - 10);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x, y, width - 10);
  };
  if (!icon) print('', 204, 142, 48);
  if (number !== '22') print(number, 297, 132, 119);
  if (name !== 'VASITA') print(name, 391, 202, 51);
  ctx.restore();
}

function usePanel(url, board, side, print) {
  const [source, setSource] = useState(null);
  const src = url || board;
  useEffect(() => {
    if (!src) return;
    const image = new Image();
    image.onload = () => setSource({ src, image });
    image.onerror = () => setSource({ src, error: true });
    image.src = src;
    return () => { image.onload = image.onerror = null; };
  }, [src]);

  const image = src && source?.src === src ? source.image : null;
  const texture = useMemo(() => {
    if (!image) return null;
    const canvas = document.createElement('canvas');
    canvas.width = panel.width * 2;
    canvas.height = panel.height * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = fabric;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (url) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    else drawPanel(ctx, image, side);
    if (!url && print) changeBackPrint(ctx, print.name, print.number, print.icon);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }, [image, url, side, print]);
  useEffect(() => () => texture?.dispose(), [texture]);
  return { texture, loading: src && source?.src !== src, failed: src && source?.src === src && source.error };
}

// A shared height map adds fine knitted ribs and stitched hems without
// tinting the team's artwork. Mipmaps soften the weave at normal distance.
function fabricRelief() {
  const fabric = document.createElement('canvas');
  fabric.width = 2 * panel.width;
  fabric.height = 2 * panel.height;
  const ctx = fabric.getContext('2d');
  const tile = document.createElement('canvas');
  tile.width = tile.height = 8;
  const thread = tile.getContext('2d');
  thread.fillStyle = '#808080';
  thread.fillRect(0, 0, 8, 8);
  thread.strokeStyle = '#a8a8a8';
  thread.lineWidth = 1.5;
  thread.stroke(new Path2D('M0 0L4 4L8 0 M0 4L4 8L8 4'));
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(0, 0, fabric.width, fabric.height);
  ctx.scale(2, 2);
  ctx.strokeStyle = '#f8f8f8';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 1]);
  ctx.stroke(new Path2D('M90 541H362 M90 544H362 M0 226L66 247 M386 247L452 226'));
  return new THREE.CanvasTexture(fabric);
}

function Shirt({ front, back }) {
  const geometry = useMemo(createJerseyGeometry, []);
  const weave = useMemo(fabricRelief, []);
  useEffect(() => () => { geometry.dispose(); weave.dispose(); }, [geometry, weave]);
  return <>
    <mesh geometry={geometry}>
      {[front, back].map((map, i) => <meshStandardMaterial key={i + (map ? 'printed' : 'plain')}
        attach={'material-' + i} map={map} color={map ? '#ffffff' : fabric}
        vertexColors bumpMap={weave} bumpScale={.0015} roughness={.91} metalness={0} />)}
    </mesh>
    <mesh geometry={geometry}>
      <meshStandardMaterial side={THREE.BackSide} color={front || back ? '#252528' : '#94938e'} roughness={1} />
    </mesh>
  </>;
}

function CameraRig({ view, revision, rotating, setRotating, setAligned }) {
  const { camera, gl, size, invalidate } = useThree();
  const motion = useRef(null);
  const controls = useRef(null);
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.enablePan = false;
    orbit.minDistance = 3.1;
    orbit.minPolarAngle = Math.PI * .2;
    orbit.maxPolarAngle = Math.PI * .8;
    orbit.autoRotateSpeed = 1.4;
    orbit.addEventListener('start', () => {
      motion.current = null;
      setRotating(false);
      setAligned(false);
    });
    orbit.addEventListener('change', invalidate);
    controls.current = orbit;
    return () => orbit.dispose();
  }, [camera, gl, invalidate, setRotating, setAligned]);

  useEffect(() => {
    controls.current.autoRotate = rotating;
    if (rotating) {
      motion.current = null;
      invalidate();
    }
  }, [rotating, invalidate]);

  useEffect(() => {
    const orbit = controls.current;
    if (!size.width || !size.height) return;
    const distance = Math.max(5.3, 5.4 * size.height / size.width);
    orbit.maxDistance = distance * 1.65;
    setAligned(true);
    const target = new THREE.Spherical(distance, Math.PI / 2 - .065, views[view]);
    if (!revision || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      motion.current = null;
      camera.position.setFromSpherical(target);
      orbit.update();
    } else {
      const start = new THREE.Spherical().setFromVector3(camera.position);
      const angle = target.theta - start.theta;
      target.theta = start.theta + Math.atan2(Math.sin(angle), Math.cos(angle));
      motion.current = { start, target, elapsed: 0 };
    }
    invalidate();
  }, [camera, view, revision, size.width, size.height, invalidate, setAligned]);

  useFrame((_, dt) => {
    if (rotating) {
      controls.current.update(Math.min(dt, .06));
      invalidate();
      return;
    }
    const move = motion.current;
    if (!move) return;
    move.elapsed += Math.min(dt, .06);
    const progress = Math.min(1, move.elapsed / .48);
    const interpolate = (k) => THREE.MathUtils.lerp(move.start[k], move.target[k], 1 - (1 - progress) ** 3);
    camera.position.setFromSphericalCoords(interpolate('radius'), interpolate('phi'), interpolate('theta'));
    controls.current.update();
    if (progress === 1) motion.current = null;
    else invalidate();
  });
  return null;
}

class PreviewBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function FlatPreview({ board, front, back, team }) {
  return <div className="jersey-flat">
    {front || back ? <div>{[front, back].map((src, i) => src && <img key={i} src={src} alt={i ? 'Back design' : 'Front design'} />)}</div>
      : <img src={board || '/assets/jersey/mpl-panel-guide.svg'} alt={board ? team.name + ' jersey artwork' : 'Blank jersey template'} />}
    <p>3D is unavailable on this device. Showing the flat artwork.</p>
  </div>;
}

export default function JerseyViewer({ team, jersey, draft, blank, playerName, playerNumber, showIcon }) {
  const [view, setView] = useState('front');
  const [revision, setRevision] = useState(0);
  const [aligned, setAligned] = useState(true);
  const [rotating, setRotating] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const stage = useRef(null);
  useEffect(() => {
    const sync = () => setExpanded(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const [unavailable, setUnavailable] = useState(() => !supportsPreview());
  const board = !blank && getJerseyBoard(team)?.src;
  const frontUrl = !blank && (draft.front?.dataUrl || jersey?.frontImageUrl);
  const backUrl = !blank && (draft.back?.dataUrl || jersey?.backImageUrl);
  const print = useMemo(() => team?.id === 's1-dbxi' ? {
    name: playerName.trim().toUpperCase() || 'VASITA', number: playerNumber || '22', icon: showIcon
  } : null, [team?.id, playerName, playerNumber, showIcon]);
  const front = usePanel(!unavailable && frontUrl, !unavailable && board, 'front');
  const back = usePanel(!unavailable && backUrl, !unavailable && board, 'back', print);
  const choose = (side) => {
    setRotating(false);
    setView(side);
    setRevision((n) => n + 1);
  };
  const fallback = <FlatPreview team={team} front={frontUrl} back={backUrl} board={board} />;
  let status = board ? 'Team artwork' : 'Blank template';
  if (frontUrl || backUrl) status = draft.front || draft.back ? 'Unsaved preview' : 'Saved artwork';
  if (!board && Boolean(frontUrl) !== Boolean(backUrl)) status += frontUrl ? ' · Blank back' : ' · Blank front';
  if (front.loading || back.loading) status = 'Loading artwork…';
  if (front.failed || back.failed) status = 'Could not load the ' + (front.failed ? 'front' : 'back') + ' artwork.';
  if (unavailable) return fallback;
  return <PreviewBoundary fallback={fallback}>
    <div className="jersey-stage" ref={stage}>
      <Canvas frameloop="demand" fallback={fallback} dpr={[1, 2]} camera={{ position: [0, .33, 5.3], fov: 34 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', () => setUnavailable(true), { once: true })}>
        <hemisphereLight args={['#ffffff', '#858493', 1.16]} />
        <directionalLight position={[-3.5, 5, 4]} intensity={2.15} />
        <directionalLight position={[3, 2.5, -4]} intensity={2.2} />
        <directionalLight position={[5, 1, 2]} intensity={.75} />
        <Shirt front={front.texture} back={back.texture} />
        <CameraRig view={view} revision={revision} rotating={rotating} setRotating={setRotating} setAligned={setAligned} />
      </Canvas>
      <div className="jersey-stage__tools">
        <button type="button" aria-label={rotating ? 'Pause rotation' : 'Rotate automatically'}
          aria-pressed={rotating} onClick={() => { setAligned(false); setRotating(!rotating); }}>
          {rotating ? <Pause size={18} /> : <RotateCw size={18} />}
        </button>
        <span>Drag to rotate · Pinch or scroll to zoom</span>
        {document.fullscreenEnabled && <button type="button" aria-label={expanded ? 'Exit fullscreen' : 'Enter fullscreen'}
          onClick={() => (expanded ? document.exitFullscreen() : stage.current.parentElement.requestFullscreen()).catch(() => setExpanded(false))}>
          {expanded ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>}
      </div>
      <div className="jersey-stage__views" role="group" aria-label="Jersey camera controls">
        {Object.keys(views).map((side) => <button type="button" key={side} className={aligned && view === side ? 'is-active' : ''}
          aria-pressed={aligned && view === side} onClick={() => choose(side)}>{side.toUpperCase()}</button>)}
        <button type="button" onClick={() => choose('front')}>RESET</button>
      </div>
      <span className="jersey-stage__uploaded" role="status">{status}</span>
    </div>
  </PreviewBoundary>;
}
