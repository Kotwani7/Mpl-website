import * as THREE from 'three';

const { sin, cos, PI } = Math;
const mix = THREE.MathUtils.lerp;
const halfPi = PI / 2;
const neck = .25;
const baseSteps = 48;
const arm = 48;
// Use smaller steps around the placket. Keep identical samples on the
// neckline, shoulder and torso seams without subdividing the whole shirt.
const refined = 4;
const subdivision = 4;
const extra = refined * (subdivision - 1);
const across = baseSteps + extra;
const neckSteps = baseSteps * neck + extra;
function horizontalStep(i) {
  return (i < refined * subdivision ? i / subdivision : i - extra) / baseSteps;
}

function placket(px, py) {
  const margin = Math.min(11.5 - Math.abs(px - 3.5), 304 - py, py - 232);
  if (margin <= 0) return 0;
  const radius = Math.hypot(px - 3.5, Math.min(Math.abs(py - 256), Math.abs(py - 287)));
  return .006 * Math.min(1, margin / 2) + .012 * THREE.MathUtils.smoothstep(5 - radius, 0, 3);
}

// Panel coordinates follow the two 452 × 560 print areas in the supplier's
// board. X is measured outwards from the middle of each shirt, Y from the
// top of the original board. Positive Z faces the front camera.
function neckline(u, face) {
  const a = halfPi * u / neck;
  const front = face === 1;
  return [
    .29 * sin(a), 1.204 - (front ? .198 : .035) * cos(a),
    (front ? .236 : .198) * cos(a), 62 * sin(a),
    front ? 194 + 38 * cos(a) : 193 - 11 * cos(a)
  ];
}

function shoulder(u, face) {
  if (u <= neck) return neckline(u, face);
  const s = (u - neck) / (1 - neck);
  return [.29 + .57 * s, 1.204 - .15 * s - .036 * s ** 4, 0,
    62 + 109 * s, 194 + 39 * s];
}

function body(u, t) {
  const a = u * halfPi;
  const edge = sin(a);
  const taper = sin(t * PI * .84);
  const width = .819 - .056 * taper + .017 * t;
  const bottom = -1.36 + .042 * edge ** 4 + .005 * sin(9 * a);
  const hem = .006 * Math.exp(-((t - .974) ** 2) / .00018);
  const fold = (.008 + .019 * edge ** 2) * sin(t * halfPi) *
    (sin(a * 15 + 2 * t) + .45 * sin(a * 28 - 5 * t)) * edge;
  const z = (.4 - .1 * t - .048 * taper + fold + hem) * cos(a);
  // Give the print its natural proportions across the chest, leaving the
  // narrow side stripes to wrap around the curved part of the torso.
  const halfPrint = 127 + 12 * (1 - t) ** 5;
  const px = halfPrint * edge + 26 * edge * (1 - edge ** 3);
  return [(width + fold + hem) * edge, mix(.335, bottom, t), z, px, 341 + 353 * t];
}

// The armhole is the outer boundary of the yoke. Its exact vertices are
// reused as the first row of each sleeve, including the underarm.
function yoke(u, t, face) {
  const top = shoulder(u, face);
  const pit = body(u, 0);
  const s = 1 - cos(t * halfPi);
  const edge = sin(u * halfPi);
  const round = sin(PI * t);
  const z = mix(top[2], pit[2], sin(t * halfPi)) +
    (.209 * edge ** 5 + .012 * edge ** 2 * sin(12 * t) + .052 * cos(u * halfPi) * t) * round;
  const px = mix(top[3], pit[3], s);
  const py = mix(top[4], pit[4], s);
  // The printed collar is already on the folded leaves. Keep the shirt
  // underneath inside the neckline of the board, clear of the white cutout.
  const inset = face === 1 ? 15 * Math.exp(-(((px - 52) / 15) ** 2)) * (1 - s) ** 3 : 0;
  return [
    mix(top[0], pit[0], s) - .046 * round * edge ** 5,
    mix(top[1], pit[1], s), z,
    px, py + inset
  ];
}

function sleeve(t, length, face) {
  const start = yoke(1, t, face);
  const outer = (1 + cos(t * PI)) / 2;
  const end = [1.023 + .39 * outer, .131 + .154 * outer, .185 * sin(PI * t)];
  const roll = sin(length * PI);
  const crease = .008 * sin(PI * t) * sin(8 * t + length * 6) * roll;
  const x = mix(start[0], end[0], length) + (.107 * outer - .011) * roll;
  const y = mix(start[1], end[1], length) + (.122 * outer - .014) * roll;
  const z = mix(start[2], end[2], length) + .014 * roll * sin(PI * t) + crease;
  const py = mix(start[4], 394 - 17 * outer, length);
  const px = mix(start[3], 166 + 54 * outer, length) + 6 * roll;
  // The sleeve sponsors extend past the shirt outline on the front sheet.
  // Include the ends of both marks without extending the rest of the cuff.
  const logo = face === 1 ? THREE.MathUtils.smoothstep(py, 310, 321) * (1 - THREE.MathUtils.smoothstep(py, 340, 350)) : 0;
  const extraWidth = 225 - (171 + 49 * length + 6 * roll);
  return [x, y, z, px + extraWidth * logo * outer ** 2, py];
}

// Stand and folded edge follow the neck opening. The two pointed leaves
// end on either side of the front placket.
function collar(u, t, face, folded) {
  const a = u * halfPi;
  const front = face === 1;
  const base = neckline(u * neck, face);
  const raised = Math.min(1, t * 2);
  const flap = Math.max(0, 2 * t - 1);
  const tip = front ? cos(a) ** 3 : 0;
  // The leaves lie on the curved chest, with a small rolled edge at the
  // fold. Derive their lower edge from the yoke so the points stay on it.
  const edge = yoke(neck + .115 * sin(a) - (front ? .08 : .25) * cos(a), (front ? .53 : .24) * cos(a), face);
  const roll = .016 * sin(PI * flap);
  const x = mix(base[0] + (.021 * tip - .013 * sin(a)) * raised, edge[0], flap) + roll * sin(a);
  const y = mix(base[1] + (.135 - .113 * tip) * raised, edge[1] + .008, flap);
  const z = mix(base[2] + .009 * raised * cos(a), edge[2] + .016 * cos(a), flap) + roll * cos(a);
  // The stand is printed above the neck opening. The front leaves have
  // their own angled stripe, separate from the straight trim on the back.
  if (front && folded) return [x, y, z, 35 + 13 * sin(a) + 16 * flap, 214 - 29 * sin(a) + 10 * flap];
  return [x, y, z, 10 + 33 * sin(a), front ? 180 - 22 * raised : 172 - 24 * raised + 31 * flap];
}

// Trace the same UV perimeter for sleeve-only uploads. The panel canvas
// reflects this outline to put the design on the wearer's opposite arm.
export function sleeveOutline(side) {
  const path = new Path2D();
  const point = (t, length) => {
    const [, , , x, y] = sleeve(t, length, side === 'front' ? 1 : -1);
    path.lineTo(226 - x, y - 143);
  };
  for (let i = 0; i <= arm; i++) point(i / arm, 0);
  for (let j = 1; j <= 32; j++) point(1, j / 32);
  for (let i = arm - 1; i >= 0; i--) point(i / arm, 1);
  for (let j = 31; j >= 0; j--) point(0, j / 32);
  path.closePath();
  return path;
}

// Turn the cloth under at the open edges. These rows share the actual
// cuff and hem vertices and use the last two pixels of the print.
function turnedEdge(sample, u, t, face) {
  const [x, y, z, px, py] = sample(u, 1, face);
  const r = (1 - cos(t * PI)) / 2;
  const down = .006 * sin(t * PI);
  if (sample === sleeve) {
    return [mix(x, 1.218, .06 * r) + .4 * down, mix(y, .208, .06 * r) - down, z * (1 - .06 * r), px, py - 2 * t];
  }
  return [x * (1 - .014 * r), y - down, z * (1 - .04 * r), px, py - 2 * t];
}

export function createJerseyGeometry(onPanel) {
  const geometry = new THREE.BufferGeometry();
  const vertices = [], uv = [], tint = [], triangles = [];
  const seams = new Map();

  for (const face of [1, -1]) {
    const start = triangles.length;
    const shared = new Map();
    for (const side of [1, -1]) {
      function grid(name, cols, rows, sample, reversed = false) {
        const points = [];
        const turn = name === 'hem' || name === 'cuff';
        for (let j = 0; j <= rows; j++) {
          for (let i = 0; i <= cols; i++) {
            const u = sample === sleeve ? i / cols : horizontalStep(i) / (sample === collar ? neck : 1);
            const folded = name === 'collar';
            const t = sample === collar ? ((folded ? 1 : 0) + j / rows) / 2 : j / rows;
            const [x, y, z, px, py] = turn ? turnedEdge(sample, u, t, face) : sample(u, t, face, folded);
            const onEdge = i === 0 || i === cols || j === 0 || j === rows;
            const key = onEdge && [x * side, y, z].map(n => Math.round(n * 1e6)).join(',');
            // The collar and its stand have independent print boundaries.
            const share = onEdge && sample !== collar;
            let id = share ? shared.get(key) : undefined;
            if (id === undefined) {
              id = vertices.length / 3;
              const relief = face === 1 && sample === yoke ? placket(px * side, py) : 0;
              vertices.push(x * side, y, z * face + relief);
              uv.push(.5 + px * side * face / 452, (703 - py) / 560);
              const fold = Math.exp(-((x - .823) ** 2 * 80 + (y - .34) ** 2 * 32));
              const shadow = sample === yoke ? Math.exp(-(((x - .24) / .13) ** 2 + ((y - .946) / .099) ** 2)) : 0;
              const shade = 1 - .32 * fold - .38 * shadow - (name === 'stand' ? .34 : 0);
              tint.push(shade, shade, shade);
              if (share) shared.set(key, id);
              if (onEdge && Math.abs(z) < 1e-6) {
                if (!seams.has(key)) seams.set(key, []);
                seams.get(key).push(id);
              }
            }
            points.push(id);
            if (!i || !j) continue;
            const p = points.length - 1;
            const a = points[p - cols - 2], b = points[p - cols - 1], c = points[p - 1];
            if ((side === face) !== reversed) triangles.push(a, c, b, b, c, id);
            else triangles.push(a, b, c, b, id, c);
          }
        }
        if (!turn) onPanel?.({ name, face, side, cols, rows, points });
      }
      grid('shoulders', across, arm, yoke);
      grid('torso', across, 64, body);
      grid('sleeve', arm, 32, sleeve, true);
      grid('hem', across, 4, body);
      grid('cuff', arm, 4, sleeve, true);
      // The inside of the upright stand becomes the outside of the fold.
      grid('stand', neckSteps, 6, collar);
      grid('collar', neckSteps, 6, collar);
    }
    geometry.addGroup(start, triangles.length - start, face === 1 ? 0 : 1);
  }
  geometry.setIndex(triangles);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  // Front and back share a physical edge but need distinct print coordinates.
  const normals = geometry.getAttribute('normal');
  const n = new THREE.Vector3(), temp = new THREE.Vector3();
  for (const ids of seams.values()) {
    n.set(0, 0, 0);
    for (const id of ids) n.add(temp.fromBufferAttribute(normals, id));
    n.normalize();
    for (const id of ids) normals.setXYZ(id, n.x, n.y, n.z);
  }
  return geometry;
}
