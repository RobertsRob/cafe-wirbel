// Beans in a roasting drum. Each one is a small body that rolls, piles up and slides back down.
import * as T from 'three';
import { studio } from './studio.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// one coffee bean: domed back, flat face, a seam that wanders a little
function beanShape(seed) {
  const g = new T.SphereGeometry(1, 44, 30), p = g.attributes.position, v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let x = v.x, y = v.y, z = v.z; const long = Math.sign(x) * Math.pow(Math.abs(x), .92);
    x = long * .60; z *= .425 * (1 + .06 * Math.sin(seed + x * 3)); let h = y > 0 ? y * .40 : -Math.pow(-y, .55) * .085;
    if (y < 0) {
      const mid = z - .035 * Math.sin(x * 4.6 + seed), len = 1 - Math.pow(Math.abs(long), 5), groove = Math.exp(-mid * mid / .0022) * len;
      h += groove * .125; h -= .035 * Math.exp(-Math.pow(Math.abs(mid) - .13, 2) / .012) * len;
    }
    h += .010 * Math.sin(x * 9 + seed * 2) * Math.sin(z * 11 + seed);
    p.setXYZ(i, x, h, z);
  }
  g.computeVertexNormals(); return g;
}

const SKIN = [[0, '#9aa083'], [.16, '#a9a77a'], [.34, '#c3a45c'], [.48, '#b07a3a'], [.62, '#7c4720'], [.74, '#562c14'], [.88, '#3a1c0e'], [1, '#25120a']].map(([t, c]) => [t, new T.Color(c)]);
const skin = (t, o) => { t = clamp(t); for (let i = 1; i < SKIN.length; i++) if (t <= SKIN[i][0]) return o.copy(SKIN[i - 1][1]).lerp(SKIN[i][1], (t - SKIN[i - 1][0]) / (SKIN[i][0] - SKIN[i - 1][0])); return o.copy(SKIN.at(-1)[1]); };

export class Beans {
  constructor(canvas, { still = false } = {}) {
    this.c = canvas; this.still = still; this.roast = 0; this.want = 0; this.t = 0; this.hand = null; this.popped = new Set();
    const r = this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.NeutralToneMapping; r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.scene.environment = studio(r, '#b9bcbb'); this.scene.environmentIntensity = .62;
    this.cam = new T.PerspectiveCamera(20, 1, 1, 200);
    const sun = this.sun = new T.DirectionalLight('#fff2df', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 5; this.scene.add(sun, sun.target);
    this.mats = [0, 1, 2].map(() => { const m = new T.MeshPhysicalMaterial({ roughness: .62, clearcoat: .0, clearcoatRoughness: .35 }); m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 bp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nbp = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 bp; float hh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float nn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + 1.), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float gr = nn(bp * vec3(9., 22., 26.)), seam = exp(-pow(bp.z - .035 * sin(bp.x * 4.6), 2.) / .0009) * step(bp.y, .05) * (1. - pow(abs(bp.x / .6), 4.));
        diffuseColor.rgb *= .86 + .26 * gr; diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * .35, vec3(.60, .36, .20), .42), seam * .8);`);
    }; return m; });
    this.make(); this.resize();
  }
  make() {
    const w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight, small = w / h < 1;
    this.small = small; this.R = small ? 6.4 : 12.5; this.D = small ? 2.1 : 2.5; this.n = small ? 230 : 560; this.s = .47;
    const n = this.n, R = this.R; this.x = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.q = Array.from({ length: n }, () => new T.Quaternion().random()); this.w = new Float32Array(n * 3);
    this.vary = Float32Array.from({ length: n }, () => Math.random()); this.size = new Float32Array(n); this.crack = Float32Array.from({ length: n }, () => .60 + Math.random() * .12);
    for (let i = 0; i < n; i++) { const c = i % (small ? 11 : 24), l = Math.floor(i / (small ? 11 : 24)); this.x.set([(c - (small ? 5 : 11.5)) * .8 + Math.random() * .2, -R + 2.4 + l * .30 + Math.random() * .3, (Math.random() - .5) * this.D], i * 3); }
    this.o.set(this.x);
    this.geo = [1.3, 3.1, 5.2].map(beanShape); this.sets = this.geo.map((g, k) => { const m = new T.InstancedMesh(g, this.mats[k], Math.ceil(n / 3)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, new T.Color()); this.scene.add(m); return m; });
    // the drum: a rolled steel band
    this.gap = 0; this.open = false; const half = f => new T.LatheGeometry([[R + .02, -1.9], [R + .02, 1.9], [R + .05, 1.96], [R + .30, 1.96], [R + .33, 1.9], [R + .33, -1.9], [R + .30, -1.96], [R + .05, -1.96], [R + .02, -1.9]].map(p => new T.Vector2(...p)), 160, f, Math.PI);
    const steel = new T.MeshPhysicalMaterial({ color: '#d3d6d7', metalness: 1, roughness: .27, side: T.DoubleSide });
    this.drum = [0, Math.PI].map(f => { const m = new T.Mesh(half(f), steel); m.rotation.x = Math.PI / 2; m.receiveShadow = true; const g = new T.Group(); g.add(m); this.scene.add(g); return g; });
    this.grid = new Map(); this.acc = 0; this.set();
  }
  resize() {
    const w = this.w0 = this.c.clientWidth || innerWidth, h = this.h0 = this.c.clientHeight || innerHeight, a = w / h, tan = Math.tan(this.cam.fov * Math.PI / 360);
    this.r.setPixelRatio(this.low ? .8 : Math.min(devicePixelRatio, w < 800 ? 2 : 1.5)); this.r.setSize(w, h, false);
    const see = this.small ? Math.max(8.8, 18.6 * a) : Math.max(19.5, 12.2 * a), d = see / (2 * tan * a), high = see / a; // width of drum on screen
    this.cam.aspect = a; this.cam.position.set(0, -this.R - .75 + high * .5 + d * .16, d); this.cam.lookAt(0, -this.R - .75 + high * .5 - .1, 0); this.cam.updateProjectionMatrix();
    const s = this.sun, k = see * .56; s.position.set(-9, 6 - this.R + 9, 13); s.target.position.set(0, -this.R + 2, 0); Object.assign(s.shadow.camera, { left: -k, right: k, top: 8, bottom: -7, near: 1, far: 50 }); s.shadow.camera.updateProjectionMatrix();
    this.ray = this.ray || new T.Raycaster(); this.pl = new T.Plane(new T.Vector3(0, 0, 1), -this.D * .3);
  }
  point(x, y) {
    if (x === null) { this.hand = null; return; }
    const b = this.c.getBoundingClientRect(); this.ray.setFromCamera({ x: (x - b.left) / b.width * 2 - 1, y: 1 - (y - b.top) / b.height * 2 }, this.cam);
    const p = this.ray.ray.intersectPlane(this.pl, new T.Vector3()); this.hand = p && [p.x, p.y, p.z];
  }
  step(h, spin) {
    const { n, x, o, w, R, D, size, gap } = this, g = -26 * h * h, damp = .995, cell = 1.0, grid = this.grid; grid.clear();
    for (let i = 0; i < n; i++) {
      const k = i * 3; if (x[k + 1] < -R - 5) { if (this.open) { x[k + 1] = o[k + 1] = -R - 6; o[k] = x[k]; o[k + 2] = x[k + 2]; continue; } x[k] = (Math.random() - .5) * R * .9; x[k + 1] = -R + 9 + Math.random() * 7; x[k + 2] = (Math.random() - .5) * D; o[k] = x[k]; o[k + 1] = x[k + 1] + .05; o[k + 2] = x[k + 2]; }
      for (let j = 0; j < 3; j++) { const v = clamp((x[k + j] - o[k + j]) * damp, -.22, .22); o[k + j] = x[k + j]; x[k + j] += v; } x[k + 1] += g;
      const key = (Math.floor(x[k] / cell) + 64) * 128 + Math.floor(x[k + 1] / cell) + 64; let c = grid.get(key); if (!c) grid.set(key, c = []); c.push(i);
    }
    const turn = spin * h;
    for (let it = 0; it < 4; it++) {
      for (const [key, c] of grid) for (const off of [0, 1, 127, 128, 129]) {
        const e = off ? grid.get(key + off) : c; if (!e) continue;
        for (let a = 0; a < c.length; a++) for (let b = off ? 0 : a + 1; b < e.length; b++) {
          const i = c[a] * 3, j = e[b] * 3, dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2], s = (size[c[a]] + size[e[b]]) * .5, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= s * s || d2 < 1e-9) continue; const d = Math.sqrt(d2), p = (s - d) / d * .47;
          x[i] += dx * p; x[i + 1] += dy * p; x[i + 2] += dz * p; x[j] -= dx * p; x[j + 1] -= dy * p; x[j + 2] -= dz * p;
          // friction between neighbours
          const nx = dx / d, ny = dy / d, nz = dz / d; let rx = (x[i] - o[i]) - (x[j] - o[j]), ry = (x[i + 1] - o[i + 1]) - (x[j + 1] - o[j + 1]), rz = (x[i + 2] - o[i + 2]) - (x[j + 2] - o[j + 2]);
          const rn = rx * nx + ry * ny + rz * nz; rx = (rx - rn * nx) * .11; ry = (ry - rn * ny) * .11; rz = (rz - rn * nz) * .11;
          x[i] -= rx; x[i + 1] -= ry; x[i + 2] -= rz; x[j] += rx; x[j + 1] += ry; x[j + 2] += rz;
          if (!it) { const f = 9; w[i] += (ny * rz - nz * ry) * f; w[i + 1] += (nz * rx - nx * rz) * f; w[i + 2] += (nx * ry - ny * rx) * f; w[j] += (ny * rz - nz * ry) * f; w[j + 1] += (nz * rx - nx * rz) * f; w[j + 2] += (nx * ry - ny * rx) * f; }
        }
      }
      for (let i = 0; i < n; i++) {
        const k = i * 3, r = size[i] * .5, z = D * .5 - r * .3; if (x[k + 2] > z) x[k + 2] = z; else if (x[k + 2] < -z) x[k + 2] = -z;
        const l = Math.hypot(x[k], x[k + 1]);
        if (l > R - r && l < R + .4 && (gap < .01 || Math.abs(Math.atan2(x[k], -x[k + 1])) > gap)) {
          const f = (R - r) / l; x[k] *= f; x[k + 1] *= f; const nx = x[k] / (R - r), ny = x[k + 1] / (R - r), tx = -ny, ty = nx, s = ((x[k] - o[k]) * tx + (x[k + 1] - o[k + 1]) * ty) - turn * R;
          x[k] -= tx * s * .24; x[k + 1] -= ty * s * .24; if (!it) w[k + 2] += -s * 2.4;
        }
        if (this.hand) { const hx = x[k] - this.hand[0], hy = x[k + 1] - this.hand[1], hz = x[k + 2] - this.hand[2], q = 1.05 + r, d = Math.hypot(hx, hy, hz * .8); if (d < q && d > 1e-4) { const p = (q - d) / d * .16; x[k] += hx * p; x[k + 1] += hy * p; x[k + 2] += hz * p * .5; } }
      }
    }
  }
  set() {
    const M = new T.Matrix4(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), t = this.roast, e = new T.Quaternion(), ax = new T.Vector3();
    for (let i = 0; i < this.n; i++) {
      const own = clamp(t + (this.vary[i] - .5) * .10 * ss(.05, .4, t) * (1 - .5 * ss(.8, 1, t))), grow = .92 + .20 * ss(.5, .8, own), k = i * 3; this.size[i] = this.s * 1.36 * grow;
      const w = this.w, l = Math.hypot(w[k], w[k + 1], w[k + 2]); if (l > 1e-5) { ax.set(w[k] / l, w[k + 1] / l, w[k + 2] / l); e.setFromAxisAngle(ax, Math.min(l, .5)); this.q[i].premultiply(e); } w[k] *= .80; w[k + 1] *= .80; w[k + 2] *= .80;
      S.setScalar(grow * (.94 + .12 * this.vary[(i * 7) % this.n])); M.compose(P.set(this.x[k], this.x[k + 1], this.x[k + 2]), this.q[i], S);
      const m = this.sets[i % 3], j = Math.floor(i / 3); m.setMatrixAt(j, M);
      const back = clamp((this.x[k + 2] / this.D + .5)); m.setColorAt(j, skin(own, C).multiplyScalar(.50 + .5 * back + (this.vary[(i * 3) % this.n] - .5) * .16));
    }
    this.sets.forEach((m, k) => { m.count = Math.floor((this.n - k + 2) / 3); m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
    for (const m of this.mats) { m.roughness = .66 - .20 * ss(.6, 1, t); m.clearcoat = .55 * ss(.62, 1, t); }
  }
  pop() { // first crack: beans jump one after another
    for (let i = 0; i < this.n; i++) { const due = this.roast > this.crack[i]; if (due && !this.popped.has(i)) { this.popped.add(i); const k = i * 3; const j = this.small ? .6 : 1; this.o[k + 1] -= (.055 + .085 * Math.random()) * j; this.o[k] -= (Math.random() - .35) * .06; this.w[k] += Math.random() - .5; this.w[k + 2] += Math.random() - .5; } else if (!due && this.roast < this.crack[i] - .04) this.popped.delete(i); }
  }
  frame(dt) {
    this.t += dt; this.roast += (this.want - this.roast) * (this.still ? 1 : 1 - Math.exp(-dt * 5)); this.acc = Math.min(this.acc + dt, 1 / 30);
    const h = 1 / 90; while (this.acc >= h) { this.step(h, .13); this.acc -= h; }
    if (!this.still) this.pop(); this.set(); this.gap += ((this.open ? .62 : 0) - this.gap) * (1 - Math.exp(-dt * (this.open ? 5 : 9))); this.drum[0].rotation.z = this.gap; this.drum[1].rotation.z = -this.gap; this.r.render(this.scene, this.cam);
  }
  settle(n = 240) { for (let i = 0; i < n; i++) { if (i % 4 === 0) this.set(); this.step(1 / 90, .13); } }
}
