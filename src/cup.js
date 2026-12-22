// The opening: a word written in milk, then the cup it is floating in.
import * as T from 'three';
import { Fluid } from './fluid.js';
import { studio, bakeShadow, shadowPlane, SUN } from './studio.js';
import { cupShapes, spoonShape, TABLE } from './shapes.js';

const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * x * (x * (x * 6 - 15) + 10); };

// distance to the edge of the lettering, in text heights, so it can be drawn sharp at any size
function lettering(word) {
  const W = 1536, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = '800 400px "Golos Text"'; if ('letterSpacing' in g) g.letterSpacing = '-12px';
  const m = g.measureText(word), w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, s = Math.min((W - 200) / w, 1);
  g.font = `800 ${400 * s}px "Golos Text"`; if ('letterSpacing' in g) g.letterSpacing = -12 * s + 'px';
  const k = g.measureText(word), bw = k.actualBoundingBoxRight + k.actualBoundingBoxLeft, bh = k.actualBoundingBoxAscent + k.actualBoundingBoxDescent;
  g.fillText(word, (W - bw) / 2 + k.actualBoundingBoxLeft, (H - bh) / 2 + k.actualBoundingBoxAscent);
  const a = g.getImageData(0, 0, W, H).data, n = W * H, INF = 1e12, out = new Float32Array(n), inn = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = a[i * 4 + 3] / 255; out[i] = v >= 1 ? 0 : v <= 0 ? INF : Math.max(.5 - v, 0) ** 2; inn[i] = v <= 0 ? 0 : v >= 1 ? INF : Math.max(v - .5, 0) ** 2; }
  const L = Math.max(W, H), f = new Float64Array(L), v = new Int32Array(L), z = new Float64Array(L + 1);
  const line = (d, o, st, len) => {
    for (let q = 0; q < len; q++) f[q] = d[o + q * st];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) { let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
    for (let q = 0, k = 0; q < len; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[o + q * st] = f[r] + (q - r) * (q - r); }
  };
  for (const d of [out, inn]) { for (let x = 0; x < W; x++) line(d, x, W, H); for (let y = 0; y < H; y++) line(d, y * W, 1, W); }
  const h = new Uint16Array(n); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; h[(H - 1 - y) * W + x] = T.DataUtils.toHalfFloat((Math.sqrt(out[i]) - Math.sqrt(inn[i])) / bw); }
  const t = new T.DataTexture(h, W, H, T.RedFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true;
  return { t, sx: W / bw, sy: H / bw };   // texture size measured in word widths
}

export class Cup {
  constructor(canvas, { still = false } = {}) {
    this.still = still; this.c = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.0; r.setClearColor(0, 0);
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(30, 1, .1, 60);
    const ground = getComputedStyle(document.documentElement).getPropertyValue('--yellow').trim() || '#f5b81c';
    this.scene.environment = studio(r, ground); this.scene.environmentIntensity = .82;
    const key = new T.DirectionalLight('#fff1dc', 1.15); key.position.set(...SUN); this.scene.add(key);
    const china = new T.MeshPhysicalMaterial({ color: '#f6f3ed', roughness: .30, clearcoat: 1, clearcoatRoughness: .06 });
    // at the very outline the surface looks away from the camera: turn it back a little so the edge stays light
    const edge = s => { s.fragmentShader = s.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nvec3 vd = normalize(vViewPosition); float nv = dot(normal, vd); if (nv < .16) { normal = normalize(normal + vd * (.16 - nv)); clearcoatNormal = normal; }'); };
    china.onBeforeCompile = edge;
    const { cup, saucer, handle } = cupShapes(), g = new T.Group();
    this.mug = new T.Mesh(cup, china); const ear = new T.Mesh(handle, china); ear.rotation.y = -.62;
    const plate = new T.Mesh(saucer, china.clone());
    const spoon = new T.Mesh(spoonShape(), new T.MeshPhysicalMaterial({ color: '#d9d7d2', metalness: 1, roughness: .16 }));
    spoon.scale.setScalar(.84); spoon.position.set(.14, -1.035, 1.13); spoon.rotation.set(.10, .07, -.045);
    g.add(this.mug, ear, plate, spoon); this.scene.add(g); g.updateMatrixWorld(true);
    this.scene.add(shadowPlane(bakeShadow(r, [this.mug, ear, plate, spoon], TABLE, 5), TABLE, 5, '#7a3d00', .92));
    // the saucer catches the shadow of the cup and the spoon
    const own = bakeShadow(r, [this.mug, ear, spoon], -1.2, 2);
    plate.material.onBeforeCompile = s => { edge(s);
      s.uniforms.own = { value: own };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wp; uniform sampler2D own;')
        .replace('#include <opaque_fragment>', 'float sh = texture2D(own, vec2(wp.x, -wp.z) * .25 + .5).r * step(-1.32, wp.y); outgoingLight *= mix(vec3(1.), vec3(.40,.30,.20), clamp(sh * .95, 0., 1.));\n#include <opaque_fragment>');
    };
    this.fluid = still ? null : new Fluid(r);
    const l = lettering('Wirbel');
    this.u = { disp: { value: null }, txt: { value: l.t }, ts: { value: new T.Vector2(l.sx, l.sy) }, ww: { value: 1.2 }, tw: { value: 0 }, spin: { value: 0 }, px: { value: .002 }, vel: { value: null }, wet: { value: 0 } };
    const none = new T.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true; this.u.disp.value = this.u.vel.value = none; this.none = none;
    this.scene.add(this.coffee = new T.Mesh(new T.CircleGeometry(1.0, 160), this.liquid())); this.coffee.rotation.x = -Math.PI / 2;
    this.p = 0; this.want = 0; this.t = 0; this.turn = 0; this.ray = new T.Raycaster(); this.flat = new T.Plane(new T.Vector3(0, 1, 0), 0);
    this.resize();
  }
  liquid() {
    const m = new T.MeshPhysicalMaterial({ color: '#fff', roughness: .42, clearcoat: .8, clearcoatRoughness: .10, envMapIntensity: 1 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 lp; varying vec3 lt, lb;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nlp = position.xy; lt = normalMatrix * vec3(1.,0.,0.); lb = normalMatrix * vec3(0.,1.,0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 lp; varying vec3 lt, lb; uniform sampler2D disp, txt, vel; uniform vec2 ts; uniform float ww, tw, spin, wet;
        vec2 from(vec2 x){ vec2 q = x - texture2D(disp, x * .5 + .5).xy; float r = length(q), a = tw * exp(-r * 2.1) + spin; float c = cos(a), n = sin(a); return mat2(c, -n, n, c) * q; }
        float milkD(vec2 q){ vec2 t = q / (ww * ts) + .5; vec2 c = clamp(t, .004, .996); return texture2D(txt, c).r * ww + length((t - c) * ww * ts); }
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + 1.), f.x), f.y); }
        float fbm(vec2 p){ float a = .5, v = 0.; for (int i = 0; i < 5; i++) { v += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return v; }
        float rise(float d){ float k = clamp(-d / .020, 0., 1.); return k * k * (3. - 2. * k); }`)
        .replace('#include <color_fragment>', `
        vec2 q = from(lp); float d = milkD(q) + (vn(q * 13.) - .5) * .0022, aa = max(fwidth(d), 1e-5), rr = length(lp);
        float milk = smoothstep(aa * .75 + .0016, -aa * .75 - .0016, d);
        float haze = exp(-max(d, 0.) * 130.) * .55 + exp(-max(d, 0.) * 22.) * .10;
        float ql = length(q), sa = 7.5 * exp(-ql * 1.9), sc = cos(sa), sn = sin(sa); vec2 s1 = mat2(sc, -sn, sn, sc) * q + vec2(vn(q * 5.), vn(q * 5. + 9.)) * .05;
        float n = fbm(s1 * 2.2 + 7.), n2 = vn(s1 * vec2(5., 8.) + n * 3.) * .62 + vn(s1 * vec2(12., 19.) + n * 4. + 5.) * .38, fine = vn(q * 210.) * .5 + vn(q * 95. + 4.) * .5;
        vec3 deep = vec3(.052, .013, .0035), crema = vec3(.185, .058, .0125), pale = vec3(.40, .165, .043);
        vec3 col = mix(deep, crema, smoothstep(.18, .82, n * .55 + n2 * .45)); col = mix(col, pale, smoothstep(.50, .95, n2) * .34); col *= .93 + .14 * fine;
        col = mix(col, pale, haze * (1. - milk) * .85);
        col = mix(col, pale * 1.05, smoothstep(.93, .992, rr) * .55);
        vec3 cream = mix(vec3(.86, .66, .42), vec3(1.06, .985, .865), clamp(-d / .009, 0., 1.)) * (.98 + .04 * fine);
        col = mix(col, cream, milk);
        col *= 1. - .30 * smoothstep(.55, 1.05, dot(lp, normalize(vec2(-1., .8))) ) * smoothstep(.80, 1., rr);
        diffuseColor.rgb = col;`)
        .replace('#include <normal_fragment_maps>', `
        float e = .0045; float h0 = rise(d);
        vec2 nb = vec2(rise(milkD(from(lp + vec2(e, 0.)))) - h0, rise(milkD(from(lp + vec2(0., e)))) - h0) / e * .0018;
        vec2 w0 = texture2D(vel, lp * .5 + .5).xy; float o = .012;
        vec2 wv = vec2(texture2D(vel, (lp + vec2(o, 0.)) * .5 + .5).x - texture2D(vel, (lp - vec2(o, 0.)) * .5 + .5).x, texture2D(vel, (lp + vec2(0., o)) * .5 + .5).x - texture2D(vel, (lp - vec2(0., o)) * .5 + .5).x) / o;
        vec2 rim = lp / max(rr, 1e-4) * smoothstep(.955, 1., rr) * -.55;
        vec2 gr = nb + clamp(wv * .035, -.10, .10) + rim;
        normal = normalize(normal - normalize(lt) * gr.x - normalize(lb) * gr.y);`)
        .replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normal;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.34, .5, milk);');
    };
    return m;
  }
  resize() {
    const w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight; this.w = w; this.h = h; this.a = w / h;
    this.r.setPixelRatio(this.low ? .8 : Math.min(devicePixelRatio, w < 800 ? 2 : 1.75)); this.r.setSize(w, h, false);
    const tan = Math.tan(this.cam.fov * Math.PI / 360), hd = Math.hypot(1, this.a);
    this.near = .965 / (tan * hd); this.vis = 2 * .965 * this.a / hd;
    this.word = this.vis * (this.a > 1 ? .80 : .90);
    // how far back, and where on screen the cup comes to rest
    this.side = this.a > 1.05; const wide = this.side ? .565 : 1.06;
    this.far = 3.56 / (wide * 2 * tan * this.a);
    if (!this.side) this.far = Math.max(this.far, 3.56 / (.62 * 2 * tan));
  }
  place(p) {
    const out = ease(0, 1, p), tilt = ease(.12, 1, p) * (this.side ? 52 : 46) * Math.PI / 180;
    const d = this.near * Math.pow(this.far / this.near, out), ty = -.45 * out, c = this.cam;
    c.position.set(0, ty + d * Math.cos(tilt), d * Math.sin(tilt)); c.up.set(0, Math.sin(tilt), -Math.cos(tilt)); c.lookAt(0, ty, 0);
    const k = ease(.1, 1, p), ox = this.side ? -.195 * k : 0, oy = this.side ? .015 * k : -.21 * k;
    c.aspect = this.a; c.setViewOffset(this.w, this.h, ox * this.w, oy * this.h, this.w, this.h); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  at(x, y) { // screen point to the coffee surface
    const b = this.c.getBoundingClientRect(); this.ray.setFromCamera({ x: (x - b.left) / b.width * 2 - 1, y: 1 - (y - b.top) / b.height * 2 }, this.cam);
    const p = this.ray.ray.intersectPlane(this.flat, new T.Vector3()); return p && [p.x, -p.z];
  }
  move(x, y, dt) {
    if (!this.fluid) return; const q = this.at(x, y); if (!q) return; const l = this.last; this.last = [...q, this.t];
    if (!l || this.t - l[2] > .12 || Math.hypot(...q) > 1.05) return;
    const k = 1 / Math.max(this.t - l[2], .012); let fx = (q[0] - l[0]) * k * .55, fy = (q[1] - l[1]) * k * .55; const s = Math.hypot(fx, fy); if (s > 2.4) { fx *= 2.4 / s; fy *= 2.4 / s; }
    if (s > .02) this.fluid.stir(l[0], l[1], q[0], q[1], fx * .5, fy * .5);
  }
  frame(dt) {
    this.t += dt; const f = this.still ? 1 : 1 - Math.exp(-dt * 9); this.p += (this.want - this.p) * f; if (Math.abs(this.want - this.p) < 1e-4) this.p = this.want;
    const intro = this.still ? 0 : 15 * Math.pow(1 - clamp((this.t - .25) / 3.4), 3.2), s = ease(.02, .85, this.p);
    this.turn = this.still ? 0 : (this.turn + dt * .16 * ease(.5, 1, this.p)) % 6.28319; const back = this.turn > 3.14159 ? this.turn - 6.28319 : this.turn;
    this.u.ww.value = mix(this.word, 1.42, s); this.u.tw.value = intro * 1.25 + 11 * s; this.u.spin.value = -back * ease(.1, .5, this.p) - .25 * s;
    if (this.fluid) {
      if (!this.ghost && this.t > 5.2 && !this.last && this.p < .05) this.ghost = this.t;
      if (this.ghost && this.t - this.ghost < 1.5) { // one slow stir by itself, so it is clear that it can be stirred
        const g = t => { const k = ease(0, 1.5, t); return [(-.62 + 1.24 * k) * this.vis * .5, Math.sin(k * 6.6) * .17]; }, a = g(this.t - this.ghost), b = g(this.t - this.ghost + dt);
        this.fluid.stir(a[0], a[1], b[0], b[1], (b[0] - a[0]) / dt * .10, (b[1] - a[1]) / dt * .10, .075);
      }
      this.fluid.step(Math.min(dt, 1 / 40)); this.u.disp.value = this.fluid.d[0].texture; this.u.vel.value = this.fluid.v[0].texture;
    }
    this.place(this.p); this.r.render(this.scene, this.cam);
  }
}
