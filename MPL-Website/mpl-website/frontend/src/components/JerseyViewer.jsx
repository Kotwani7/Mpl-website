import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getJerseyBoard } from '../lib/jersey-boards';

const sourceBounds = { minX: -1.28, maxX: 1.28, minY: -1.47, maxY: 1.52 };
const origin = new THREE.Vector3(0, 0, 0);

function makeTeamDesignTexture(team, side) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  const base = team.secondaryColor || '#151518';
  const accent = team.color || '#e11d2e';
  const ivory = '#f5f2ec';
  const headingFont = getComputedStyle(document.documentElement).getPropertyValue('--heading').trim() || 'Arial Narrow, sans-serif';
  const bodyFont = getComputedStyle(document.documentElement).getPropertyValue('--body').trim() || 'Arial, sans-serif';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height * 0.88);
  gradient.addColorStop(0, '#ffffff13');
  gradient.addColorStop(0.5, '#08090c08');
  gradient.addColorStop(1, '#00000055');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // A full-width shoulder yoke and paired side panels use the selected club colours.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(canvas.width, 0); ctx.lineTo(canvas.width, canvas.height * 0.13);
  ctx.lineTo(canvas.width * 0.77, canvas.height * 0.16); ctx.lineTo(canvas.width * 0.5, canvas.height * 0.245);
  ctx.lineTo(canvas.width * 0.23, canvas.height * 0.16); ctx.lineTo(0, canvas.height * 0.13); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.moveTo(0, canvas.height * 0.15); ctx.lineTo(canvas.width * 0.14, canvas.height * 0.16);
  ctx.lineTo(canvas.width * 0.34, canvas.height * 0.72); ctx.lineTo(canvas.width * 0.23, canvas.height * 0.77);
  ctx.lineTo(0, canvas.height * 0.43); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(canvas.width, canvas.height * 0.15); ctx.lineTo(canvas.width * 0.86, canvas.height * 0.16);
  ctx.lineTo(canvas.width * 0.66, canvas.height * 0.72); ctx.lineTo(canvas.width * 0.77, canvas.height * 0.77);
  ctx.lineTo(canvas.width, canvas.height * 0.43); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;

  ctx.strokeStyle = `${ivory}55`;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, canvas.height * 0.17); ctx.lineTo(canvas.width * 0.5, canvas.height * 0.285); ctx.lineTo(canvas.width, canvas.height * 0.17); ctx.stroke();
  ctx.strokeStyle = `${accent}8c`;
  ctx.lineWidth = 2;
  for (let x = -canvas.height; x < canvas.width + canvas.height; x += 92) {
    ctx.beginPath(); ctx.moveTo(x, canvas.height); ctx.lineTo(x + canvas.height * 0.55, canvas.height * 0.28); ctx.stroke();
  }

  ctx.textAlign = 'center';
  const shortName = (team.shortName || team.name || 'MPL').toUpperCase();
  const teamName = (team.name || 'Mahakal Premier League').toUpperCase();
  if (side === 'front') {
    ctx.fillStyle = ivory;
    ctx.font = `800 36px ${bodyFont}`;
    ctx.fillText('MAHAKAL PREMIER LEAGUE', canvas.width / 2, canvas.height * 0.33);
    ctx.fillStyle = accent;
    ctx.font = `900 150px ${headingFont}`;
    ctx.strokeStyle = '#08090c'; ctx.lineWidth = 8; ctx.lineJoin = 'round';
    ctx.strokeText(shortName, canvas.width / 2, canvas.height * 0.51, canvas.width * 0.78);
    ctx.fillText(shortName, canvas.width / 2, canvas.height * 0.51, canvas.width * 0.78);
    ctx.fillStyle = ivory;
    ctx.font = `800 34px ${bodyFont}`;
    ctx.fillText(teamName, canvas.width / 2, canvas.height * 0.61, canvas.width * 0.76);
    ctx.fillStyle = `${ivory}cc`;
    ctx.font = `700 22px ${bodyFont}`;
    ctx.fillText('MPL', canvas.width / 2, canvas.height * 0.69);
  } else {
    ctx.fillStyle = `${ivory}dd`;
    ctx.font = `800 32px ${bodyFont}`;
    ctx.fillText('MAHAKAL PREMIER LEAGUE', canvas.width / 2, canvas.height * 0.32);
    ctx.fillStyle = accent;
    ctx.font = `900 178px ${headingFont}`;
    ctx.strokeStyle = '#08090c'; ctx.lineWidth = 9; ctx.lineJoin = 'round';
    ctx.strokeText(shortName, canvas.width / 2, canvas.height * 0.55, canvas.width * 0.78);
    ctx.fillText(shortName, canvas.width / 2, canvas.height * 0.55, canvas.width * 0.78);
    ctx.fillStyle = ivory;
    ctx.font = `800 36px ${bodyFont}`;
    ctx.fillText(teamName, canvas.width / 2, canvas.height * 0.65, canvas.width * 0.76);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function sampleBodyProfile(y) {
  const profile = [
    [-1.47, 0.59, 0.175], [-1.22, 0.61, 0.185], [-0.78, 0.59, 0.19],
    [-0.3, 0.6, 0.2], [0.2, 0.63, 0.21], [0.57, 0.68, 0.22],
    [0.82, 0.75, 0.23], [0.99, 0.7, 0.21], [1.1, 0.48, 0.19], [1.2, 0.285, 0.165]
  ];
  for (let index = 0; index < profile.length - 1; index += 1) {
    const [y0, width0, depth0] = profile[index];
    const [y1, width1, depth1] = profile[index + 1];
    if (y <= y1) {
      const t = THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1);
      const smooth = t * t * (3 - 2 * t);
      return [THREE.MathUtils.lerp(width0, width1, smooth), THREE.MathUtils.lerp(depth0, depth1, smooth)];
    }
  }
  return [0.285, 0.165];
}

function createTorsoPanel(back = false) {
  const rows = 52;
  const columns = 48;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let row = 0; row <= rows; row += 1) {
    const progress = row / rows;
    const baseY = THREE.MathUtils.lerp(sourceBounds.minY, 1.2, progress);
    for (let column = 0; column <= columns; column += 1) {
      const across = column / columns;
      const theta = back ? Math.PI / 2 + across * Math.PI : -Math.PI / 2 + across * Math.PI;
      const [width, depth] = sampleBodyProfile(baseY);
      const foldEnvelope = Math.sin(progress * Math.PI) * Math.sin(across * Math.PI);
      const ripple = foldEnvelope * (Math.sin(baseY * 9 + theta * 5) * 0.009 + Math.sin(baseY * 15 - theta * 7) * 0.004);
      const x = (width + ripple) * Math.sin(theta);
      const y = baseY + Math.sin(theta * 5 + baseY * 8) * foldEnvelope * 0.0025;
      const z = (depth + ripple) * Math.cos(theta) + Math.cos(theta) * Math.sin(baseY * 7 + theta * 4) * foldEnvelope * 0.004;
      positions.push(x, y, z);
      const projectedU = (x - sourceBounds.minX) / (sourceBounds.maxX - sourceBounds.minX);
      const v = (y - sourceBounds.minY) / (sourceBounds.maxY - sourceBounds.minY);
      uvs.push(back ? 1 - projectedU : projectedU, v);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function sleevePoint(side, progress, angle) {
  const [centerX, centerY] = sleeveCenter(side, progress);
  const radius = sleeveRadius(progress);
  const normalX = side * 0.66;
  const normalY = 0.75;
  const radial = radius + Math.sin(progress * 16 + angle * 2) * 0.0025 * (0.35 + progress * 0.65);
  return [
    centerX + radial * Math.cos(angle) * normalX,
    centerY + radial * Math.cos(angle) * normalY,
    radial * Math.sin(angle)
  ];
}

function sleeveCenter(side, progress) {
  return [side * (0.52 + progress * 0.66), 0.96 - progress * 0.54 + Math.sin(progress * Math.PI) * 0.018, 0];
}

function sleeveRadius(progress) {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  // A fuller, rounded sleeve cap tapers gently toward a clean cricket-shirt cuff.
  return 0.235 + Math.sin(t * Math.PI) * 0.075 - t * 0.025;
}

function createSleeveGeometry(side) {
  const rows = 32;
  const columns = 48;
  const positions = [];
  const uvs = [];
  const frontIndices = [];
  const backIndices = [];
  for (let row = 0; row <= rows; row += 1) {
    const progress = row / rows;
    for (let column = 0; column <= columns; column += 1) {
      const angle = (column / columns) * Math.PI * 2;
      const [x, y, z] = sleevePoint(side, progress, angle);
      positions.push(x, y, z);
      const projectedU = (x - sourceBounds.minX) / (sourceBounds.maxX - sourceBounds.minX);
      const v = (y - sourceBounds.minY) / (sourceBounds.maxY - sourceBounds.minY);
      uvs.push(projectedU, v);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      const target = column < columns / 2 ? frontIndices : backIndices;
      target.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex([...frontIndices, ...backIndices]);
  geometry.addGroup(0, frontIndices.length, 0);
  geometry.addGroup(frontIndices.length, backIndices.length, 1);
  geometry.computeVertexNormals();
  return geometry;
}

function useReducedMotionPreference() {
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    if (media.addEventListener) media.addEventListener('change', update);
    else media.addListener?.(update);
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', update);
      else media.removeListener?.(update);
    };
  }, []);
  return reducedMotion;
}

function OrbitControlRig({ controlsRef, reducedMotion }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    controls.minDistance = 3.45;
    controls.maxDistance = 8;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = Math.PI - 0.32;
    controls.target.set(0, 0, 0);
    controls.update();
    controlsRef.current = controls;
    return () => { controlsRef.current = null; controls.dispose(); };
  }, [camera, gl, controlsRef, reducedMotion]);
  useFrame(() => controlsRef.current?.update());
  return null;
}

function CameraDirector({ view, resetKey, controlsRef, reducedMotion }) {
  const { camera } = useThree();
  const destination = useRef(new THREE.Vector3(0, 0.06, 5.05));
  const moving = useRef(true);
  useEffect(() => {
    if (view === 'back') destination.current.set(0, 0.06, -5.05);
    else if (view === 'side') destination.current.set(5.05, 0.06, 0);
    else destination.current.set(0, 0.06, 5.05);
    if (reducedMotion) {
      camera.position.copy(destination.current);
      controlsRef.current?.target?.set(0, 0, 0);
      controlsRef.current?.update?.();
      moving.current = false;
      return;
    }
    moving.current = true;
  }, [view, resetKey, reducedMotion, camera, controlsRef]);
  useFrame((_, delta) => {
    if (!moving.current) return;
    const blend = 1 - Math.exp(-delta * 4.4);
    camera.position.lerp(destination.current, blend);
    controlsRef.current?.target?.lerp(origin, blend);
    controlsRef.current?.update?.();
    if (camera.position.distanceTo(destination.current) < 0.015) moving.current = false;
  });
  return null;
}

function ShadowBlob() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(128, 64, 4, 128, 64, 62);
    gradient.addColorStop(0, 'rgba(0,0,0,.52)');
    gradient.addColorStop(0.55, 'rgba(0,0,0,.22)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, canvas.width, canvas.height);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return <mesh position={[0, -1.48, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    <planeGeometry args={[2.9, 1.25]} />
    <meshBasicMaterial map={texture} transparent opacity={0.75} depthWrite={false} />
  </mesh>;
}

function JerseySleeves({ frontTexture, backTexture, teamColor }) {
  const sleeves = useMemo(() => [-1, 1].map((side) => ({
    side,
    geometry: createSleeveGeometry(side),
    rotation: (() => {
      const axis = new THREE.Vector3(side * 0.755, -0.656, 0).normalize();
      return new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis));
    })()
  })), []);
  const backSleeveTexture = useMemo(() => {
    const texture = backTexture.clone();
    texture.repeat.x = -1;
    texture.offset.x = 1;
    texture.needsUpdate = true;
    return texture;
  }, [backTexture]);
  useEffect(() => () => sleeves.forEach((sleeve) => sleeve.geometry.dispose()), [sleeves]);
  useEffect(() => () => backSleeveTexture.dispose(), [backSleeveTexture]);
  return sleeves.map(({ side, geometry, rotation }) => {
    const [x, y, z] = sleeveCenter(side, 1);
    const [shoulderX, shoulderY, shoulderZ] = sleeveCenter(side, 0);
    return <group key={side}>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshPhysicalMaterial attach="material-0" map={frontTexture} roughness={0.82} metalness={0} sheen={0.24} sheenColor="#fff4f2" sheenRoughness={0.88} clearcoat={0.055} clearcoatRoughness={0.9} side={THREE.DoubleSide} transparent alphaTest={0.035} />
        <meshPhysicalMaterial attach="material-1" map={backSleeveTexture} roughness={0.82} metalness={0} sheen={0.24} sheenColor="#fff4f2" sheenRoughness={0.88} clearcoat={0.055} clearcoatRoughness={0.9} side={THREE.DoubleSide} transparent alphaTest={0.035} />
      </mesh>
      <mesh position={[x, y, z]} rotation={rotation}>
        <torusGeometry args={[sleeveRadius(1), 0.008, 8, 48]} />
        <meshStandardMaterial color={teamColor} roughness={0.82} />
      </mesh>
      <mesh position={[shoulderX, shoulderY, shoulderZ]} rotation={rotation}>
        <torusGeometry args={[sleeveRadius(0), 0.007, 8, 56]} />
        <meshStandardMaterial color={teamColor} roughness={0.82} />
      </mesh>
    </group>;
  });
}

function JerseyModel({ team, jersey, playerName, playerNumber, showIcon }) {
  const { gl } = useThree();
  const referenceKit = team?.name?.trim().toLocaleLowerCase() === 'db xi';
  const frontUrl = jersey?.frontImageUrl || (referenceKit ? '/assets/jersey/sultan-front.png' : '');
  const backUrl = jersey?.backImageUrl || (referenceKit ? '/assets/jersey/sultan-back.png' : '');
  const [frontLoaded, setFrontLoaded] = useState(null);
  const [backLoaded, setBackLoaded] = useState(null);
  const [backCustomizationTexture, setBackCustomizationTexture] = useState(null);
  const frontPlaceholder = useMemo(() => makeTeamDesignTexture(team, 'front'), [team.id, team.name, team.shortName, team.color, team.secondaryColor]);
  const backPlaceholder = useMemo(() => makeTeamDesignTexture(team, 'back'), [team.id, team.name, team.shortName, team.color, team.secondaryColor]);
  const geometry = useMemo(() => ({ front: createTorsoPanel(), back: createTorsoPanel(true) }), []);
  useEffect(() => () => { geometry.front.dispose(); geometry.back.dispose(); }, [geometry]);

  useEffect(() => {
    let alive = true;
    const loader = new THREE.TextureLoader();
    const pending = [];
    setFrontLoaded(null); setBackLoaded(null);
    const loadSide = (side, url, setTexture) => {
      if (!url) return;
      const texture = loader.load(url, (loaded) => {
        if (!alive) { loaded.dispose(); return; }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.anisotropy = gl.capabilities.getMaxAnisotropy();
        loaded.wrapS = THREE.ClampToEdgeWrapping;
        loaded.wrapT = THREE.ClampToEdgeWrapping;
        setTexture({ url, texture: loaded, image: loaded.image, side });
      }, undefined, () => {});
      pending.push(texture);
    };
    loadSide('front', frontUrl, setFrontLoaded);
    loadSide('back', backUrl, setBackLoaded);
    return () => {
      alive = false;
      pending.forEach((texture) => texture.dispose());
    };
  }, [frontUrl, backUrl, gl]);

  useEffect(() => {
    const normalizedName = playerName.trim().toUpperCase();
    const normalizedNumber = String(playerNumber).trim();
    if (!referenceKit || !backLoaded?.image || (normalizedName === 'VASITA' && normalizedNumber === '22' && showIcon)) {
      setBackCustomizationTexture(null);
      return undefined;
    }
    const image = backLoaded.image;
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth || image.width || 580;
    canvas.height = image.naturalHeight || image.height || 710;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (!showIcon) {
      ctx.fillStyle = '#090a0b';
      ctx.fillRect(canvas.width * 0.305, canvas.height * 0.323, canvas.width * 0.39, canvas.height * 0.09);
    }
    if (normalizedNumber !== '22') {
      const box = { x: canvas.width * 0.305, y: canvas.height * 0.417, width: canvas.width * 0.39, height: canvas.height * 0.168 };
      const numberFill = ctx.createLinearGradient(box.x, box.y, box.x + box.width, box.y + box.height);
      numberFill.addColorStop(0, '#08090a'); numberFill.addColorStop(0.52, '#111112'); numberFill.addColorStop(1, '#08090a');
      ctx.fillStyle = numberFill;
      ctx.fillRect(box.x, box.y, box.width, box.height);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(canvas.height * 0.176)}px Impact, 'Arial Narrow', sans-serif`;
      ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(5, canvas.height * 0.012); ctx.strokeStyle = '#30293f';
      ctx.strokeText(normalizedNumber, canvas.width / 2, canvas.height * 0.502, canvas.width * 0.72);
      ctx.fillStyle = '#fff'; ctx.fillText(normalizedNumber, canvas.width / 2, canvas.height * 0.502, canvas.width * 0.72);
    }
    if (normalizedName !== 'VASITA') {
      const name = normalizedName.slice(0, 18);
      const fontSize = Math.min(49, Math.max(28, 420 / Math.max(name.length, 7)));
      ctx.fillStyle = '#0a0a0b';
      ctx.fillRect(canvas.width * 0.2, canvas.height * 0.655, canvas.width * 0.6, canvas.height * 0.102);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${fontSize}px Arial, sans-serif`;
      ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#343044';
      ctx.strokeText(name, canvas.width / 2, canvas.height * 0.706, canvas.width * 0.72);
      ctx.fillStyle = '#fff'; ctx.fillText(name, canvas.width / 2, canvas.height * 0.706, canvas.width * 0.72);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = gl.capabilities.getMaxAnisotropy();
    setBackCustomizationTexture(texture);
    return () => texture.dispose();
  }, [backLoaded, gl, playerName, playerNumber, referenceKit, showIcon]);

  useEffect(() => () => { frontPlaceholder.dispose(); backPlaceholder.dispose(); }, [frontPlaceholder, backPlaceholder]);
  const frontTexture = frontLoaded?.url === frontUrl ? frontLoaded.texture : frontPlaceholder;
  const backTexture = backCustomizationTexture || (backLoaded?.url === backUrl ? backLoaded.texture : backPlaceholder);

  return <group position={[0, 0, 0]}>
    <mesh geometry={geometry.front} castShadow receiveShadow>
      <meshPhysicalMaterial map={frontTexture} roughness={0.84} metalness={0} sheen={0.26} sheenColor="#fff4f2" sheenRoughness={0.9} clearcoat={0.045} clearcoatRoughness={0.92} side={THREE.DoubleSide} transparent alphaTest={0.035} />
    </mesh>
    <mesh geometry={geometry.back} castShadow receiveShadow>
      <meshPhysicalMaterial map={backTexture} roughness={0.84} metalness={0} sheen={0.26} sheenColor="#fff4f2" sheenRoughness={0.9} clearcoat={0.045} clearcoatRoughness={0.92} side={THREE.DoubleSide} transparent alphaTest={0.035} />
    </mesh>
    <JerseySleeves frontTexture={frontTexture} backTexture={backTexture} teamColor={team.color || '#e11d2e'} />

    <mesh position={[0, 1.185, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.66, 1]}>
      <torusGeometry args={[0.285, 0.055, 14, 56]} />
      <meshStandardMaterial color={team.secondaryColor || '#101013'} roughness={0.88} />
    </mesh>
    <mesh position={[0, 1.154, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.67, 1]}>
      <torusGeometry args={[0.275, 0.008, 8, 56]} />
      <meshStandardMaterial color={team.color || '#e11d2e'} roughness={0.7} />
    </mesh>
    <mesh position={[0, 0.915, 0.211]} castShadow>
      <boxGeometry args={[0.105, 0.38, 0.055]} />
      <meshStandardMaterial color="#090909" roughness={0.9} />
    </mesh>
    {[0.83, 0.97, 1.105].map((y) => <mesh key={y} position={[0, y, 0.247]}>
      <sphereGeometry args={[0.025, 14, 10]} />
      <meshStandardMaterial color={team.color || '#e11d2e'} roughness={0.38} metalness={0.05} />
    </mesh>)}
    <mesh position={[0, -1.43, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.18, 0.36, 1]}>
      <torusGeometry args={[0.5, 0.021, 8, 72]} />
      <meshStandardMaterial color={team.color || '#e11d2e'} roughness={0.78} />
    </mesh>
  </group>;
}

function JerseyFallback({ team }) {
  const board = getJerseyBoard(team);
  return <div className="jersey-webgl-fallback" role="group" aria-label={`Static kit preview for ${team?.name || 'MPL team'}`}>
    {board ? <img src={board.src} alt={`Front and back jersey artwork for ${team.name}`} decoding="async" /> : <div className="jersey-webgl-fallback__colours" style={{ '--team-color': team?.color || '#C47F58', '--team-secondary': team?.secondaryColor || '#5C9788' }} aria-hidden="true"><span>{team?.shortName || 'MPL'}</span></div>}
    <div><strong>{team?.name || 'MPL team kit'}</strong><p>The interactive preview isn’t available in this browser. This team kit artwork is still available to view.</p></div>
  </div>;
}

export default function JerseyViewer({ team, jersey, playerName = 'VASITA', playerNumber = '22', showIcon = true }) {
  const [view, setView] = useState('front');
  const [resetKey, setResetKey] = useState(0);
  const controlsRef = useRef(null);
  const reducedMotion = useReducedMotionPreference();
  if (!team) return <div className="jersey-stage jersey-stage--empty">Choose a team to preview its kit.</div>;
  const referenceKit = team.name?.trim().toLocaleLowerCase() === 'db xi';
  const hasCustomFront = Boolean(jersey?.frontImageUrl);
  const hasCustomBack = Boolean(jersey?.backImageUrl);
  const designStatus = referenceKit && !hasCustomFront
    ? 'DB XI REFERENCE DESIGN'
    : hasCustomFront && hasCustomBack
      ? 'CUSTOM TEAM DESIGN'
      : hasCustomFront || hasCustomBack
        ? `CUSTOM ${hasCustomFront ? 'FRONT' : 'BACK'} · TEAM DESIGN`
        : 'TEAM COLOUR DESIGN';
  const chooseView = (side) => setView(side);
  return <div className="jersey-stage">
    <Canvas fallback={<JerseyFallback team={team} />} shadows dpr={[1, 1.25]} camera={{ position: [0, 0.06, 5.05], fov: 34 }} gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}>
      <hemisphereLight args={['#f4f1ed', '#171014', 1.35]} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[-3.5, 4.8, 4.5]} intensity={2.6} castShadow shadow-mapSize={[512, 512]} />
      <directionalLight position={[3.8, 1.2, 3.5]} intensity={1.55} color="#fff4f2" />
      <pointLight position={[1.8, 1.5, -2.5]} intensity={7} color="#C47F58" distance={9} />
      <JerseyModel team={team} jersey={jersey} playerName={playerName} playerNumber={playerNumber} showIcon={showIcon} />
      <ShadowBlob />
      <OrbitControlRig controlsRef={controlsRef} reducedMotion={reducedMotion} />
      <CameraDirector view={view} resetKey={resetKey} controlsRef={controlsRef} reducedMotion={reducedMotion} />
    </Canvas>
    <span className="jersey-stage__hint">DRAG OR TOUCH TO ROTATE · SCROLL OR PINCH TO ZOOM</span>
    <span className="jersey-stage__stamp">MPL / FABRIC MODEL</span>
    <div className="jersey-stage__views" role="group" aria-label="Jersey camera controls">
      <button type="button" className={view === 'front' ? 'is-active' : ''} aria-pressed={view === 'front'} onClick={() => chooseView('front')}>FRONT</button>
      <button type="button" className={view === 'back' ? 'is-active' : ''} aria-pressed={view === 'back'} onClick={() => chooseView('back')}>BACK</button>
      <button type="button" className={view === 'side' ? 'is-active' : ''} aria-pressed={view === 'side'} onClick={() => chooseView('side')}>SIDE</button>
      <button type="button" onClick={() => { setView('front'); setResetKey((value) => value + 1); }}>RESET</button>
    </div>
    <span className="jersey-stage__uploaded" role="status">{designStatus}</span>
  </div>;
}
