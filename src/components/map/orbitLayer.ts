/**
 * The world's satellites and aircraft as one WebGL layer (runs inside the map page, so this is its source text).
 *  - The app sends where each one is now and where it will be `dt` later, twice a minute; the graphics chip glides them in between.
 *    Nothing is worked out per frame in JavaScript, and thousands cost about as much as one.
 *  - On the globe they fly at their real height above the ground, and the Earth hides those behind it. Close to the ground, and on
 *    the flat map, they sit on the point they are over: from there a true height would put most of them off the screen.
 *  - Aircraft are drawn here too, because the map's own icon layer checks ten thousand of them for overlaps on every redraw.
 */
export const ORBIT_LAYER = String.raw`
const RE = 6371.0088, orbits = { t0: 0, dt: 1, ids: [], a: new Float32Array(0), b: new Float32Array(0), dirty: false };
const air = { ids: [], a: new Float32Array(0), b: new Float32Array(0), dirty: false };
const track = { p: new Float32Array(0), dirty: false };
let view = null; // the matrices of the last frame, for finding what was tapped
let orbitsOk = false;
// lon, lat, height (km) -> the axes MapLibre uses for its globe (radius 1)
function vec(out, i, lon, lat, h) {
  const r = Math.PI / 180, k = 1 + h / RE, c = Math.cos(lat * r) * k;
  out[i] = Math.sin(lon * r) * c; out[i + 1] = Math.sin(lat * r) * k; out[i + 2] = Math.cos(lon * r) * c;
}
function setOrbits(o) {
  const n = o.ids.length, a = new Float32Array(n * 3), b = new Float32Array(n * 3), p = o.p;
  for (let i = 0; i < n; i++) { const k = i * 6; vec(a, i * 3, p[k], p[k + 1], p[k + 2]); vec(b, i * 3, p[k + 3], p[k + 4], p[k + 5]); }
  Object.assign(orbits, { t0: o.t0, dt: o.dt, ids: o.ids, a, b, dirty: true });
  if (orbitsOk) map.triggerRepaint(); else flatOrbits();
}
// rows of [icao, lat, lon, track]: where each aircraft is, and a point a little way ahead of it
function setAir(rows) {
  const n = rows.length, a = new Float32Array(n * 3), b = new Float32Array(n * 3), r = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = rows[i], la = Math.max(-89, Math.min(89, x[1])); vec(a, i * 3, x[2], la, 0);
    vec(b, i * 3, x[2] + 0.2 * Math.sin(x[3] * r) / Math.cos(la * r), la + 0.2 * Math.cos(x[3] * r), 0);
  }
  Object.assign(air, { ids: rows.map((x) => 'air-' + x[0]), a, b, dirty: true });
  map.triggerRepaint();
}
function setTrack(pts) {
  const n = pts.length, out = [];
  for (let i = 1; i < n; i++) {
    const a = [0, 0, 0], b = [0, 0, 0]; vec(a, 0, pts[i - 1].lon, pts[i - 1].lat, pts[i - 1].alt || 0); vec(b, 0, pts[i].lon, pts[i].lat, pts[i].alt || 0);
    for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) out.push(a[j] + (b[j] - a[j]) * k / 4);
  }
  track.p = new Float32Array(out); track.dirty = true;
}
const lift = (z) => Math.max(0, Math.min(1, (6 - z) / 2));
const progress = () => Math.max(0, Math.min(2, (Date.now() - orbits.t0) / orbits.dt));
const VS = '#version 300 es\n' + [
  'in vec3 a_a; in vec3 a_b;',
  'uniform mat4 u_globe, u_flat; uniform float u_round, u_p, u_lift, u_size, u_selSize, u_plane; uniform int u_sel; uniform vec3 u_eye; uniform vec2 u_view;',
  'out float v_sel; out float v_px; out vec2 v_turn;',
  'vec2 merc(vec3 n) { float y = clamp(n.y, -0.9962, 0.9962); return vec2(0.5 + atan(n.x, n.z) / 6.283185307, 0.5 - 0.5 * log((1.0 + y) / (1.0 - y)) / 6.283185307); }',
  'void main() {',
  '  float p = u_plane > 0.5 ? 0.0 : u_p, r = mix(length(a_a), length(a_b), p); vec3 n = normalize(mix(a_a, a_b, p));',
  '  bool sel = gl_VertexID == u_sel; v_sel = sel ? 1.0 : 0.0; v_px = sel ? u_selSize : u_size; gl_PointSize = v_px; v_turn = vec2(1.0, 0.0);',
  '  vec4 ahead;',
  '  if (u_round > 0.5) {',
  '    vec3 q = n * mix(1.0, r, u_lift); gl_Position = u_globe * vec4(q, 1.0); ahead = u_globe * vec4(a_b, 1.0);',
  // behind the Earth: beyond the horizon for things on the ground, and for those above it when the line from the eye passes through the globe
  '    vec3 d = q - u_eye; float t = -dot(u_eye, d) / dot(d, d); vec3 m = u_eye + t * d;',
  '    if (dot(n, u_eye) < 1.0 && (u_plane > 0.5 || (t < 0.999 && t > 0.0 && dot(m, m) < 0.999))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
  '  } else {',
  '    vec2 a = merc(n), b = merc(normalize(a_b)); b.x -= floor(b.x - a.x + 0.5);',
  '    gl_Position = u_flat * vec4(a, 0.0, 1.0); ahead = u_flat * vec4(b, 0.0, 1.0);',
  '  }',
  // an aircraft points at where it will be, wherever the map or the globe has turned that to
  '  if (u_plane > 0.5) { vec2 w = (ahead.xy / ahead.w - gl_Position.xy / gl_Position.w) * u_view; if (dot(w, w) > 0.0) v_turn = normalize(w).yx; }',
  '  gl_Position.z = 0.0;', // never cut off by the far or near end of the map's view
  '}'].join('\n');
const FS = '#version 300 es\n' + [
  'precision highp float; in float v_sel; in float v_px; in vec2 v_turn; uniform vec4 u_color, u_ring; uniform float u_plane; uniform sampler2D u_icon; out vec4 o;',
  'void main() {',
  '  vec2 c = gl_PointCoord - 0.5;',
  '  if (u_plane > 0.5) { vec2 q = vec2(v_turn.x * c.x + v_turn.y * c.y, v_turn.x * c.y - v_turn.y * c.x) + 0.5; o = texture(u_icon, q) * u_color.a; return; }',
  '  float d = length(c) * v_px, r = v_px * 0.5, edge = v_sel > 0.5 ? 5.0 : 1.4;',
  '  float a = 1.0 - smoothstep(r - 1.0, r, d); if (a <= 0.0) discard;',
  '  vec4 rim = v_sel > 0.5 ? u_ring : vec4(0.0, 0.0, 0.0, 0.55);',
  '  vec4 k = mix(u_color, rim, smoothstep(r - edge - 1.0, r - edge, d)); o = vec4(k.rgb * k.a, k.a) * a;',
  '}'].join('\n');
const rgba = (s) => { const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); g.fillStyle = s; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255]; };
const orbitLayer = () => ({
  id: 'orbits', type: 'custom', renderingMode: '2d',
  onAdd(m, gl) {
    orbitsOk = false;
    if (!(window.WebGL2RenderingContext && gl instanceof WebGL2RenderingContext)) return;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    try {
      const p = this.prog = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(p, 0, 'a_a'); gl.bindAttribLocation(p, 1, 'a_b'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      this.u = {}; ['u_globe', 'u_flat', 'u_round', 'u_p', 'u_lift', 'u_size', 'u_selSize', 'u_sel', 'u_eye', 'u_plane', 'u_view', 'u_icon', 'u_color', 'u_ring'].forEach((k) => { this.u[k] = gl.getUniformLocation(p, k); });
      const set = (n) => { const vao = gl.createVertexArray(), buf = []; gl.bindVertexArray(vao);
        for (let i = 0; i < 2; i++) { const b = n === 1 ? buf[0] || gl.createBuffer() : gl.createBuffer(); buf[i] = b; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); }
        gl.bindVertexArray(null); return { vao, buf }; };
      this.sats = set(2); this.line = set(1); this.planes = set(2);
      const img = planeIcon(state.colors.plane); this.icon = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.icon);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_2D, null);
      this.sat = rgba(state.colors.sat); this.accent = rgba(state.colors.accent);
      orbits.dirty = track.dirty = air.dirty = true; orbitsOk = true;
    } catch (e) { console.warn('orbit layer', e); }
  },
  onRemove(m, gl) { if (this.prog) gl.deleteProgram(this.prog); if (this.icon) gl.deleteTexture(this.icon); [this.sats, this.line, this.planes].forEach((s) => { if (s) { gl.deleteVertexArray(s.vao); s.buf.forEach((b) => gl.deleteBuffer(b)); } }); orbitsOk = false; },
  render(gl, args) {
    const sats = state && state.scope === 'world' && orbits.ids.length > 0;
    if (!orbitsOk || (!sats && !air.ids.length)) { view = null; return; }
    const d = args.defaultProjectionData, round = d.projectionTransition > 0.5, z = map.getZoom(), px = map.getPixelRatio(), u = this.u;
    // the plane that cuts the visible cap off the globe also says where the eye is: along its normal, one over its distance away
    const k = d.clippingPlane, len = Math.hypot(k[0], k[1], k[2]) || 1, far = len / Math.max(1e-6, Math.abs(k[3]));
    const eye = [k[0] / len * far, k[1] / len * far, k[2] / len * far];
    const put = (b, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); };
    if (orbits.dirty) { put(this.sats.buf[0], orbits.a); put(this.sats.buf[1], orbits.b); orbits.dirty = false; }
    if (air.dirty) { put(this.planes.buf[0], air.a); put(this.planes.buf[1], air.b); air.dirty = false; }
    if (track.dirty) { put(this.line.buf[0], track.p); track.dirty = false; }
    gl.useProgram(this.prog); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(u.u_globe, false, d.mainMatrix); gl.uniformMatrix4fv(u.u_flat, false, round ? d.fallbackMatrix : (d.projectionTransition > 0 ? d.fallbackMatrix : d.mainMatrix));
    gl.uniform1f(u.u_round, round ? 1 : 0); gl.uniform1f(u.u_lift, lift(z)); gl.uniform3fv(u.u_eye, eye); gl.uniform4fv(u.u_ring, this.accent);
    const el = map.getContainer(); gl.uniform2f(u.u_view, el.clientWidth, el.clientHeight);
    if (air.ids.length) {
      const at = (stops) => { let i = 1; while (i < stops.length - 1 && z > stops[i][0]) i++; const [a, b] = [stops[i - 1], stops[i]], k = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * k; };
      gl.uniform1f(u.u_plane, 1); gl.uniform1i(u.u_sel, -1); gl.uniform1f(u.u_size, 24 * px * at([[0, 0.14], [1.5, 0.22], [4, 0.45], [7, 0.62]]));
      gl.uniform4f(u.u_color, 0, 0, 0, at([[0, 0.6], [2, 0.8], [5, 0.95]])); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.icon); gl.uniform1i(u.u_icon, 0);
      gl.bindVertexArray(this.planes.vao); gl.drawArrays(gl.POINTS, 0, air.ids.length);
    }
    gl.uniform1f(u.u_plane, 0);
    if (sats && round && track.p.length) {
      gl.uniform4fv(u.u_color, [this.accent[0], this.accent[1], this.accent[2], 0.8]); gl.uniform1f(u.u_p, 0); gl.uniform1i(u.u_sel, -1); gl.uniform1f(u.u_size, 4 * px);
      gl.bindVertexArray(this.line.vao); gl.drawArrays(gl.POINTS, 0, track.p.length / 3);
    }
    if (sats) {
    const base = z < 1 ? 5 : z < 7 ? 5 + (z - 1) * 0.75 : 9.5;
    gl.uniform4fv(u.u_color, this.sat); gl.uniform1f(u.u_p, progress()); gl.uniform1i(u.u_sel, orbits.ids.indexOf(state.selSat)); gl.uniform1f(u.u_size, base * px); gl.uniform1f(u.u_selSize, 17 * px);
    gl.bindVertexArray(this.sats.vao); gl.drawArrays(gl.POINTS, 0, orbits.ids.length);
    }
    gl.bindVertexArray(null);
    view = { sats, m: Array.from(d.mainMatrix), round, eye, lift: lift(z) };
  },
});
// where satellite i is now: a direction from the Earth's centre, and how far out
function orbitNow(i) {
  const p = progress(), a = orbits.a, b = orbits.b, k = i * 3, v = [0, 1, 2].map((j) => a[k + j] + (b[k + j] - a[k + j]) * p), n = Math.hypot(v[0], v[1], v[2]);
  const r = Math.hypot(a[k], a[k + 1], a[k + 2]) * (1 - p) + Math.hypot(b[k], b[k + 1], b[k + 2]) * p;
  return { v: v.map((x) => x / n), r };
}
const lonLat = (v) => [Math.atan2(v[0], v[2]) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, v[1]))) * 180 / Math.PI];
/** the satellite drawn nearest to a point on the screen, within a fingertip; if there is none, the aircraft */
const orbitAt = (pt) => (view && view.sats && nearest(pt, orbits.ids, orbitNow)) || nearest(pt, air.ids, (i) => ({ v: [air.a[i * 3], air.a[i * 3 + 1], air.a[i * 3 + 2]], r: 1 }));
function nearest(pt, ids, where) {
  if (!view || !orbitsOk) return null;
  const el = map.getContainer(), W = el.clientWidth, H = el.clientHeight, m = view.m, e = view.eye;
  let best = null, near = 18;
  for (let i = 0; i < ids.length; i++) {
    const s = where(i); let x, y;
    if (view.round) {
      const p = s.v.map((c) => c * (1 + (s.r - 1) * view.lift)), w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w <= 0) continue;
      x = ((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * W; y = (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * H;
      if (Math.hypot(x - pt.x, y - pt.y) >= near) continue;
      const d = p.map((c, j) => c - e[j]), t = -(e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), q = e.map((c, j) => c + t * d[j]);
      if (s.v[0] * e[0] + s.v[1] * e[1] + s.v[2] * e[2] < 1 && t > 0 && t < 0.999 && (s.r === 1 || q[0] * q[0] + q[1] * q[1] + q[2] * q[2] < 0.999)) continue;
    } else { const q = map.project(lonLat(s.v)); x = q.x; y = q.y; }
    const far = Math.hypot(x - pt.x, y - pt.y);
    if (far < near) { near = far; best = ids[i]; }
  }
  return best;
}
// without WebGL 2 the same satellites go on the ground as ordinary dots
function flatOrbits() {
  if (orbitsOk || !map.getSource('world')) return;
  const on = state.scope === 'world';
  map.getSource('world').setData({ type: 'FeatureCollection', features: on ? orbits.ids.map((id, i) => ({ type: 'Feature', properties: { id, sel: id === state.selSat }, geometry: { type: 'Point', coordinates: lonLat(orbitNow(i).v) } })) : [] });
}
// Redrawing: only as often as anything would be seen to move (a satellite covers a third of a pixel a second when the whole
// Earth is in view), and not at all while the map is hidden.
(function tick() {
  let wait = 500;
  if (state && state.live && state.scope === 'world' && orbits.ids.length && !document.hidden) {
    if (orbitsOk) { map.triggerRepaint(); wait = 1000 / Math.max(2, Math.min(20, 0.4 * Math.pow(2, map.getZoom()))); } else { flatOrbits(); wait = 2000; }
  }
  setTimeout(tick, wait);
})();
`;
