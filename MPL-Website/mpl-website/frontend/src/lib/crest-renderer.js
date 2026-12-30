const halfDepth = 0.038;

// March the crest alpha mask, including interior contours. Each segment gets one
// continuous gold wall and two narrow bevels instead of 200 overlapping planes.
function buildRim(image) {
  // Sample the rim at display scale while retaining the full-resolution face texture.
  const sourceWidth = image.naturalWidth || image.width;
  const width = Math.min(sourceWidth, 512);
  const height = Math.round(width * (image.naturalHeight || image.height) / sourceWidth);
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const alpha = (x, y) => pixels[4 * (x + width * y) + 3] / 255;
  const vertices = [], normals = [], indices = [];
  const bevel = 0.0025; // Keep the same physical bevel at both texture resolutions.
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
  return { vertices, normals, indices };
}

// The homepage only draws a textured crest and its bevel. Keep the full Three.js
// renderer and orbit controls in the jersey route.
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform vec2 turn;
uniform float aspect;
out vec3 lightNormal;
out vec2 uv;
void main() {
  mat3 spin = mat3(turn.x, 0., -turn.y, 0., 1., 0., turn.y, 0., turn.x);
  vec3 p = spin * position;
  gl_Position = vec4(2. * p.x, 2. * p.y * aspect, -p.z, 1.);
  lightNormal = spin * normal;
  uv = vec2(position.x + .5, .5 - position.y * aspect);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 lightNormal;
in vec2 uv;
uniform sampler2D artwork;
uniform bool face;
out vec4 color;
void main() {
  if (face) {
    color = texture(artwork, uv, -0.5);
    if (color.a < .06) discard;
  } else {
    vec3 n = normalize(lightNormal);
    vec3 key = normalize(vec3(-3., 5., 4.));
    vec3 fill = normalize(vec3(3., 1., -3.));
    float shine = pow(max(dot(reflect(-key, n), vec3(0.,0.,1.)), 0.), 28.);
    float diffuse = .56 + .65 * max(dot(key,n),0.) + .48 * max(dot(fill,n),0.);
    color = vec4(vec3(.94,.63,.25) * diffuse + vec3(.72,.64,.46) * shine, 1.);
  }
}`;

export function renderer(canvas, image) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const aspect = (image.naturalWidth || image.width) / (image.naturalHeight || image.height);
  const { vertices, normals, indices } = buildRim(image);
  const quad = vertices.length / 3;
  for (const y of [-.5 / aspect, .5 / aspect]) {
    for (const x of [-.5, .5]) {
      vertices.push(x, y, halfDepth);
      normals.push(0, 0, 1);
    }
  }
  const buffers = [];
  function buffer(target, values) {
    const handle = gl.createBuffer();
    buffers.push(handle);
    gl.bindBuffer(target, handle);
    gl.bufferData(target, values, gl.STATIC_DRAW);
  }
  for (const [index, values] of [vertices, normals].entries()) {
    buffer(gl.ARRAY_BUFFER, new Float32Array(values));
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 0, 0);
  }
  buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices));
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  // At an angle only the horizontal axis shrinks. Preserve vertical letter detail.
  const filter = gl.getExtension('EXT_texture_filter_anisotropic');
  if (filter) {
    const max = gl.getParameter(filter.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D, filter.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
  }
  const face = gl.getUniformLocation(program, 'face');
  const turn = gl.getUniformLocation(program, 'turn');
  gl.uniform1f(gl.getUniformLocation(program, 'aspect'), aspect);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    draw(angle) {
      const c = Math.cos(angle), s = Math.sin(angle);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(face, 0);
      gl.uniform2f(turn, c, s);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
      gl.uniform1i(face, 1);
      // A half turn presents the same artwork upright on the reverse.
      gl.uniform2f(turn, c >= 0 ? c : -c, c >= 0 ? s : -s);
      gl.drawArrays(gl.TRIANGLE_STRIP, quad, 4);
    },
    dispose() {
      for (const handle of buffers) gl.deleteBuffer(handle);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    }
  };
}
